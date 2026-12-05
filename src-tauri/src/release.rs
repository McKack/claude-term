//! Commands: updates, releases, staging, disk, Apple signing, website, release checks, secrets.
use crate::*;

// ---- updates: Pubbi's own GitHub releases; via gh when signed in (the repo may be private), else plain HTTPS ----
pub(crate) const REPO: &str = "McKack/pubbi";
pub(crate) fn latest_release() -> Value {
    match store::gh_users().first() {
        Some(u) => store::gh_json(&["api", &format!("repos/{REPO}/releases/latest")], u, None),
        None => ureq::get(&format!("https://api.github.com/repos/{REPO}/releases/latest")).set("User-Agent", "Pubbi")
            .call().ok().and_then(|r| r.into_string().ok()).and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default(),
    }
}
/// "0.2.0" > "0.1.9"; non-numbers count as 0
pub(crate) fn newer(a: &str, b: &str) -> bool {
    let v = |s: &str| s.trim_start_matches('v').split('.').map(|x| x.parse::<u32>().unwrap_or(0)).collect::<Vec<_>>();
    v(a) > v(b)
}
#[tauri::command]
pub(crate) async fn update_check(st: St<'_>) -> R<Value> {
    { let mut cfg = st.cfg.lock().unwrap(); cfg.update_at = store::now() as u64; store::save(&cfg); }
    tauri::async_runtime::spawn_blocking(|| {
        let r = latest_release();
        let tag = r["tag_name"].as_str().unwrap_or("");
        json!({"current": env!("CARGO_PKG_VERSION"), "latest": tag, "newer": !tag.is_empty() && newer(tag, env!("CARGO_PKG_VERSION")),
               "url": r["html_url"], "notes": r["body"]})
    }).await.map_err(|e| e.to_string())
}
/// Windows: fetch the release's *-setup.exe, start it, quit (the installer replaces this exe). Elsewhere the page opens the release.
#[tauri::command]
pub(crate) async fn update_run(app: AppHandle) -> R<()> {
    let exe = tauri::async_runtime::spawn_blocking(|| -> R<std::path::PathBuf> {
        let r = latest_release();
        let tag = r["tag_name"].as_str().ok_or("no release")?;
        let dir = std::env::temp_dir().join("clauracle-update");
        let _ = std::fs::create_dir_all(&dir);
        let asset = r["assets"].as_array().into_iter().flatten().find(|a| a["name"].as_str().map_or(false, |n| n.ends_with("-setup.exe"))).ok_or("no installer in the release")?;
        let path = dir.join(asset["name"].as_str().unwrap_or("setup.exe"));
        if let Some(u) = store::gh_users().first() {
            let d = dir.to_string_lossy();
            let o = store::run("gh", &["release", "download", tag, "-R", REPO, "-p", "*-setup.exe", "-D", &d, "--clobber"], None, &store::gh_env(u));
            if !o.ok { return Err(o.stderr.trim().to_string()); }
        } else {
            let resp = ureq::get(asset["browser_download_url"].as_str().unwrap_or("")).call().map_err(|e| e.to_string())?;
            let mut f = std::fs::File::create(&path).map_err(|e| e.to_string())?;
            std::io::copy(&mut resp.into_reader(), &mut f).map_err(|e| e.to_string())?;
        }
        // GitHub lists each asset's sha256: a partial, corrupted or swapped download never runs.
        // ponytail: certutil = Windows only, which is the only place this runs; a real signature check needs a signing key
        let want = asset["digest"].as_str().and_then(|d| d.strip_prefix("sha256:")).ok_or("the release lists no checksum for the installer")?.to_lowercase();
        let o = store::run("certutil", &["-hashfile", &path.to_string_lossy(), "SHA256"], None, &[]);
        let got: String = o.stdout.lines().nth(1).unwrap_or("").chars().filter(|c| c.is_ascii_hexdigit()).collect::<String>().to_lowercase();
        if got != want {
            let _ = std::fs::remove_file(&path);
            return Err("the downloaded installer does not match the release's checksum: not started".into());
        }
        Ok(path)
    }).await.map_err(|e| e.to_string())??;
    std::process::Command::new(exe).spawn().map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
pub(crate) async fn release(st: St<'_>, pid: String, tag: String, files: Vec<String>, main: Option<bool>, sha: Option<String>) -> R<String> {
    let p = st.project(&pid).ok_or("no such project")?;
    let ci = st.cfg.lock().unwrap().ci_builds;
    tauri::async_runtime::spawn_blocking(move || store::release(&p.path, &p.gh, &tag, &files, ci, main.unwrap_or(false), sha.as_deref())).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn stage(st: St<'_>, pid: String, action: String, v: Option<String>, files: Option<Vec<String>>) -> R<Value> {
    let p = st.project(&pid).ok_or("no such project")?;
    tauri::async_runtime::spawn_blocking(move || store::stage(&p.path, &action, v.as_deref().unwrap_or(""), &files.unwrap_or_default())).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn disk(st: St<'_>, pid: String) -> R<Value> {
    let p = st.project(&pid).ok_or("no such project")?;
    tauri::async_runtime::spawn_blocking(move || json!(store::caches(&p.path).into_iter()
        .map(|(d, n)| json!({"dir": d, "size": n})).collect::<Vec<_>>())).await.map_err(|e| e.to_string())
}
#[tauri::command]
pub(crate) async fn disk_clean(st: St<'_>, pid: String, dirs: Vec<String>) -> R<u64> {
    let p = st.project(&pid).ok_or("no such project")?;
    tauri::async_runtime::spawn_blocking(move || store::clean(&p.path, &dirs)).await.map_err(|e| e.to_string())
}

/// One Storage Janitor pass with this config's projects (busy ones left alone) and the sessions Pubbi resumes.
pub(crate) fn janitor_pass(st: &State) -> u64 {
    let (ps, keep): (Vec<(String, bool)>, Vec<String>) = {
        let c = st.cfg.lock().unwrap();
        (c.projects.iter().map(|p| (p.path.clone(), p.working)).collect(),
         c.projects.iter().flat_map(|p| [p.session.clone(), p.prev_session.clone()]).flatten().collect())
    };
    store::janitor(&ps, &keep)
}
/// The `/janitor` command: the same pass as the timer, now. Bytes freed.
#[tauri::command]
pub(crate) async fn janitor(st: St<'_>) -> R<u64> {
    let st = st.inner().clone();
    tauri::async_runtime::spawn_blocking(move || janitor_pass(&st)).await.map_err(|e| e.to_string())
}

pub(crate) fn apple_dir(pid: &str) -> R<std::path::PathBuf> {
    let d = store::home().join("apple").join(pid);
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}

pub(crate) fn ssl(args: &[&str]) -> R<String> {
    let o = store::run("openssl", args, None, &[]);
    if o.ok { Ok(o.stdout) } else { Err(format!("openssl: {}", o.stderr.trim())) }
}

/// Where a setup step writes its keys: a saved developer account (`dev`, Settings > Accounts) or else the project's .env.
pub(crate) fn keys_file(st: &St, pid: &str, dev: &Option<String>) -> R<std::path::PathBuf> {
    match dev.as_deref().filter(|d| !d.is_empty()) {
        Some(d) => store::dev_file(d).ok_or_else(|| "bad account id".to_string()),
        None => Ok(std::path::Path::new(&st.project(pid).ok_or("no such project")?.path).join(".env")),
    }
}
/// Working folder of the signing key: per developer account, or per project for older setups.
fn apple_of(pid: &str, dev: &Option<String>) -> R<std::path::PathBuf> {
    apple_dir(&dev.as_deref().filter(|d| !d.is_empty()).map_or(pid.to_string(), |d| format!("dev-{d}")))
}

/// Signing request; reuses an existing key (a new key would orphan a cert already made from the old one).
/// Email = project's (or the global) git email (Apple rewrites the subject anyway → no prompt). Copied to Downloads so
/// Apple's upload dialog finds it at once; returns that copy's path.
#[tauri::command(async)]
pub(crate) fn apple_csr(st: St, pid: String, dev: Option<String>) -> R<String> {
    let cwd = st.project(&pid).map(|p| p.path);
    let d = apple_of(&pid, &dev)?;
    let (key, csr) = (d.join("devid.key"), d.join("devid.csr"));
    if !key.is_file() || !csr.is_file() {
        let email = store::run("git", &["config", "user.email"], cwd.as_deref(), &[]).stdout.trim().replace(['/', '='], "");
        let email = if email.is_empty() { "dev@example.com".into() } else { email };
        ssl(&["req", "-new", "-newkey", "rsa:2048", "-nodes", "-keyout", &key.to_string_lossy(), "-out", &csr.to_string_lossy(),
              "-subj", &format!("/emailAddress={email}/CN=Developer ID")])?;
    }
    let Some(dl) = dirs::download_dir() else { return Ok(csr.to_string_lossy().into()) };
    let out = dl.join("devid.csr");
    std::fs::copy(&csr, &out).map_err(|e| e.to_string())?;
    Ok(out.to_string_lossy().into())
}

/// Newest .cer in Downloads made after our key (= the one Apple just gave for our CSR), if any. UI polls this.
#[tauri::command(async)]
pub(crate) fn apple_cer_find(pid: String, dev: Option<String>) -> Option<String> {
    let since = std::fs::metadata(apple_of(&pid, &dev).ok()?.join("devid.key")).ok()?.modified().ok()?;
    std::fs::read_dir(dirs::download_dir()?).ok()?.flatten()
        .filter(|e| e.path().extension().is_some_and(|x| x.eq_ignore_ascii_case("cer")))
        .filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path())))
        .filter(|(t, _)| *t > since).max().map(|(_, p)| p.to_string_lossy().into())
}

/// Newest App Store Connect API key in Downloads (Apple names it AuthKey_<key id>.p8) → (key id, key text). `since` (unix secs) = only one downloaded after it.
#[tauri::command(async)]
pub(crate) fn apple_p8_find(since: Option<f64>) -> Option<(String, String)> {
    let from = std::time::UNIX_EPOCH + std::time::Duration::from_secs_f64(since.filter(|s| s.is_finite()).unwrap_or(0.0).clamp(0.0, 1e11));
    let (_, p) = std::fs::read_dir(dirs::download_dir()?).ok()?.flatten()
        .filter(|e| e.file_name().to_str().is_some_and(|n| n.starts_with("AuthKey_") && n.ends_with(".p8")))
        .filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path()))).filter(|(t, _)| *t >= from).max()?;
    let id = p.file_stem()?.to_str()?.trim_start_matches("AuthKey_").to_string();
    Some((id, std::fs::read_to_string(&p).ok()?.trim().to_string()))
}

/// Apple's .cer + our key → .p12 → .env (APPLE_CERTIFICATE base64, password, signing identity, team id). Returns the identity.
#[tauri::command(async)]
pub(crate) fn apple_p12(st: St, pid: String, cer: String, dev: Option<String>) -> R<String> {
    let env = keys_file(&st, &pid, &dev)?;
    let d = apple_of(&pid, &dev)?;
    let s = |x: &str| d.join(x).to_string_lossy().into_owned();
    if !d.join("devid.key").is_file() { return Err("make the signing request first".into()); }
    ssl(&["x509", "-inform", "DER", "-in", &cer, "-out", &s("devid.pem")])
        .or_else(|_| ssl(&["x509", "-in", &cer, "-out", &s("devid.pem")]))?; // .cer is DER; PEM accepted too
    let subj = ssl(&["x509", "-in", &s("devid.pem"), "-noout", "-subject", "-nameopt", "sep_multiline,utf8"])?;
    let field = |k: &str| subj.lines().find_map(|l| l.trim().strip_prefix(k)).unwrap_or("").to_string();
    let (cn, team) = (field("CN="), field("OU="));
    if !cn.starts_with("Developer ID Application") {
        return Err(format!("that's a \"{cn}\" certificate: make a Developer ID Application one"));
    }
    let pw = ssl(&["rand", "-hex", "16"])?.trim().to_string();
    let args = |legacy| { let mut a = vec!["pkcs12", "-export", "-inkey"]; if legacy { a.insert(2, "-legacy"); } a };
    let (k, pem, p12, pass) = (s("devid.key"), s("devid.pem"), s("devid.p12"), format!("pass:{pw}"));
    let rest = ["-in", pem.as_str(), "-out", p12.as_str(), "-passout", pass.as_str()];
    // -legacy (OpenSSL 3) ∵ macOS `security import` can't read its default AES p12; OpenSSL 1.x has no flag → retry without
    ssl(&[args(true).as_slice(), &[k.as_str()], &rest].concat()).or_else(|_| ssl(&[args(false).as_slice(), &[k.as_str()], &rest].concat()))?;
    let b64 = ssl(&["base64", "-A", "-in", &p12])?.trim().to_string();
    store::env_put(&env, &[("APPLE_CERTIFICATE", Some(b64.as_str())), ("APPLE_CERTIFICATE_PASSWORD", Some(pw.as_str())), ("APPLE_SIGNING_IDENTITY", Some(cn.as_str())), ("APPLE_TEAM_ID", Some(team.as_str()))])?;
    if let Some(p) = st.project(&pid).filter(|_| dev.as_deref().unwrap_or("").is_empty()) {
        if store::git_ignored(&p.path, ".env") == Some(false) { env_ignore(st, pid, ".env".into())?; }
    }
    Ok(cn)
}

/// Does this project build for macOS (a CI workflow mentions macos, or it's a Tauri app)? → Build tab offers Mac signing.
#[tauri::command(async)]
pub(crate) fn ships_mac(st: St, pid: String) -> R<bool> {
    let root = std::path::PathBuf::from(st.project(&pid).ok_or("no such project")?.path);
    Ok(root.join("src-tauri/tauri.conf.json").is_file() || std::fs::read_dir(root.join(".github/workflows")).into_iter().flatten().flatten()
        .any(|e| std::fs::read_to_string(e.path()).is_ok_and(|t| t.to_lowercase().contains("macos"))))
}

/// Bundle ID (= Apple App ID) from the project's config: Tauri `identifier`, Capacitor `appId`, Expo ios.bundleIdentifier.
/// {id, file, suggest}: suggest = com.<repo owner>.<repo name> (never from the email domain), for the user to accept/edit.
#[tauri::command(async)]
pub(crate) fn bundle_id(st: St, pid: String) -> R<serde_json::Value> {
    let p = st.project(&pid).ok_or("no such project")?;
    let root = std::path::PathBuf::from(&p.path);
    let j = |f: &str| std::fs::read_to_string(root.join(f)).ok().and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok()).unwrap_or_default();
    // ponytail: JSON configs only; Xcode pbxproj / Info.plist / Gradle when a project needs them
    let found = [("src-tauri/tauri.conf.json", j("src-tauri/tauri.conf.json")["identifier"].clone()), ("capacitor.config.json", j("capacitor.config.json")["appId"].clone()),
        ("app.json", j("app.json")["expo"]["ios"]["bundleIdentifier"].clone())].into_iter().find_map(|(f, v)| v.as_str().map(|s| (f, s.to_string())));
    let url = store::run("git", &["remote", "get-url", "origin"], Some(&p.path), &[]).stdout;
    let seg = |s: &str| s.to_lowercase().chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').collect::<String>();
    let mut parts = url.trim().trim_end_matches(".git").rsplit(['/', ':']);
    let (name, owner) = (parts.next().map(seg).unwrap_or_default(), parts.next().map(seg).unwrap_or_default());
    // app name: last part of the current ID (keeps the name when the repo or folder has another) → repo name → folder
    let name = found.as_ref().and_then(|f| f.1.rsplit('.').next().map(seg)).filter(|s| !s.is_empty())
        .unwrap_or(if name.is_empty() { seg(&root.file_name().unwrap_or_default().to_string_lossy()) } else { name });
    // #40: website domain (pubbi.arctim.no) wins → reversed (no.arctim.pubbi); a bare domain gets the app name appended
    let dom: Vec<String> = p.site["domain"].as_str().unwrap_or("").split('.').map(seg).filter(|s| !s.is_empty()).rev().collect();
    let suggest = if dom.len() >= 3 { dom.join(".") } else if dom.len() == 2 { format!("{}.{name}", dom.join(".")) }
        else if owner.is_empty() { format!("com.example.{name}") } else { format!("com.{owner}.{name}") };
    Ok(serde_json::json!({"id": found.as_ref().map(|f| &f.1), "file": found.as_ref().map(|f| f.0), "suggest": suggest}))
}

/// #164 Management API with the account's token → the project's URL + keys in .env. `want`: None = only the Supabase project named like this
/// folder (or the one in .env); Some("") = also the only one there is; Some(ref) = that one.
pub(crate) fn supabase_fill(p: &store::Project, tok: &str, want: Option<&str>) -> R<String> {
    let envp = std::path::Path::new(&p.path).join(".env");
    let tok = format!("Bearer {tok}");
    let api = |path: &str| -> R<Value> { ureq::get(&format!("https://api.supabase.com/v1/{path}")).timeout(std::time::Duration::from_secs(20)).set("Authorization", &tok)
        .call().map_err(|e| match e { ureq::Error::Status(401 | 403, _) => "Supabase refused the token: connect the account again".to_string(), ureq::Error::Status(c, _) => format!("Supabase answered {c}"), _ => "Supabase couldn't be reached".into() })?
        .into_string().map_err(|e| e.to_string()).and_then(|t| serde_json::from_str(&t).map_err(|e| e.to_string())) };
    let ps = api("projects")?;
    let ps = ps.as_array().cloned().unwrap_or_default();
    let env = store::env_parse(&store::env_text(&envp).unwrap_or_default());
    let named = want.filter(|w| !w.is_empty()).map(String::from);
    let old = env.iter().find(|(k, _)| k == "SUPABASE_URL").and_then(|(_, u)| u.split("//").nth(1)?.split('.').next().map(String::from)).filter(|r| !r.is_empty());
    let dir = std::path::Path::new(&p.path).file_name().unwrap_or_default().to_string_lossy().to_lowercase();
    let of = |r: &str| ps.iter().find(|x| x["id"] == r || x["ref"] == r);
    let pr = match &named {
        Some(r) => of(r),
        None => old.as_deref().and_then(of).or(if ps.len() == 1 && want.is_some() { ps.first() } else { None })
            .or_else(|| ps.iter().find(|x| x["name"].as_str().is_some_and(|n| n.to_lowercase() == dir))),
    }.ok_or_else(|| if ps.is_empty() { "make a Supabase project first".to_string() } else { // ponytail: no create here (needs org, region, db password)
        format!("several projects ({}): fill SUPABASE_URL with the one to use", ps.iter().filter_map(|x| x["name"].as_str()).collect::<Vec<_>>().join(", ")) })?;
    let r = pr["id"].as_str().filter(|r| r.chars().all(|c| c.is_ascii_alphanumeric())).ok_or("project without id")?;
    let keys = api(&format!("projects/{r}/api-keys?reveal=true"))?;
    // the old pair by name, else the new kind (publishable, secret)
    let key = |n: &str, t: &str| keys.as_array().and_then(|a| a.iter().find(|k| k["name"] == n).or_else(|| a.iter().find(|k| k["type"] == t))).and_then(|k| k["api_key"].as_str()).map(String::from).ok_or(format!("no {n} key yet: the project may still be starting"));
    let (anon, svc) = (key("anon", "publishable")?, key("service_role", "secret")?);
    let url = format!("https://{r}.supabase.co");
    store::env_put(&envp, &[("SUPABASE_URL", Some(url.as_str())), ("SUPABASE_ANON_KEY", Some(anon.as_str())), ("SUPABASE_SERVICE_ROLE_KEY", Some(svc.as_str()))])?;
    Ok(format!("SUPABASE_URL + keys ({})", pr["name"].as_str().unwrap_or(r)))
}

/// #161 website host setup done by code instead of the user: ghpages = Pages on w/ Actions source (gh api);
/// cfpages = CLOUDFLARE_ACCOUNT_ID from the token; netlify = new site → NETLIFY_SITE_ID; #164 services supabase/firebase too. → value shown/filled.
#[tauri::command(async)]
pub(crate) fn site_auto(st: St, pid: String, host: String) -> R<String> {
    let p = st.project(&pid).ok_or("no such project")?;
    let (p, host) = match host.strip_suffix('2') { Some(h) => (site_second(&p)?, h.to_string()), None => (p, host) }; // the same step for the second address
    let envp = std::path::Path::new(&p.path).join(".env");
    let text = store::env_text(&envp).unwrap_or_default();
    let get = |k: &str| store::env_parse(&text).into_iter().find(|(x, v)| x == k && !v.is_empty()).map(|(_, v)| v).ok_or(format!("fill {k} first"));
    let fill = |k: &str, v: &str| store::env_put(&envp, &[(k, Some(v))]).map(|_| v.to_string()); // fresh read ∵ text is from before the API call
    let err = |e: ureq::Error| match e { ureq::Error::Status(c, r) => format!("{c}: {}", r.into_string().unwrap_or_default()), e => e.to_string() };
    match host.as_str() {
        "ghpages" => { // POST = create; 409 = exists → PUT switches its source to Actions
            let env = store::gh_env(&p.gh);
            let a = ["-f", "build_type=workflow"];
            let o = store::run("gh", &[&["api", "-X", "POST", "repos/{owner}/{repo}/pages"], &a[..]].concat(), Some(&p.path), &env);
            let d = p.site["domain"].as_str().unwrap_or("");
            if o.ok && d.is_empty() { return Ok("on".into()); }
            let cname = format!("cname={d}"); // Pages built by Actions ignores a CNAME file
            let b: &[&str] = if d.is_empty() { &[] } else { &["-f", &cname] };
            let o2 = store::run("gh", &[&["api", "-X", "PUT", "repos/{owner}/{repo}/pages"], &a[..], b].concat(), Some(&p.path), &env);
            if o2.ok { Ok("on".into()) } else { Err(format!("{} {}", o.stderr.trim(), o2.stderr.trim())) }
        }
        "cfpages" => {
            let v: Value = ureq::get("https://api.cloudflare.com/client/v4/accounts").set("Authorization", &format!("Bearer {}", get("CLOUDFLARE_API_TOKEN")?))
                .call().map_err(err)?.into_string().ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
            // ponytail: first account; several → user edits the key
            fill("CLOUDFLARE_ACCOUNT_ID", v["result"][0]["id"].as_str().ok_or("token sees no account: give it Account › Cloudflare Pages: Edit")?)
        }
        "netlify" => {
            let v: Value = ureq::post("https://api.netlify.com/api/v1/sites").set("Authorization", &format!("Bearer {}", get("NETLIFY_AUTH_TOKEN")?))
                .set("Content-Type", "application/json").send_string("{}").map_err(err)?.into_string().ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
            fill("NETLIFY_SITE_ID", v["id"].as_str().ok_or("Netlify returned no site id")?)
        }
        "stripe" => { // #163 webhook endpoint on the website address → STRIPE_WEBHOOK_SECRET (secret only in the create response)
            let d = p.site["domain"].as_str().filter(|d| !d.is_empty()).ok_or("set the website address under Website first")?;
            let url = format!("https://{d}/api/stripe/webhook"); // ponytail: fixed path; the AI wires its handler there
            let ev = ["checkout.session.completed", "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted", "invoice.payment_failed"];
            let mut form = vec![("url", url.as_str())];
            form.extend(ev.iter().map(|e| ("enabled_events[]", *e)));
            let v: Value = ureq::post("https://api.stripe.com/v1/webhook_endpoints").set("Authorization", &format!("Bearer {}", get("STRIPE_SECRET_KEY")?))
                .send_form(&form).map_err(err)?.into_string().ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
            fill("STRIPE_WEBHOOK_SECRET", v["secret"].as_str().ok_or("Stripe returned no signing secret")?).map(|_| format!("STRIPE_WEBHOOK_SECRET ({url})"))
        }
        "sshkey" => { // #166 deploy key → .env; → pubkey (UI copies it for the panel)
            let name = std::path::Path::new(&p.path).file_name().unwrap_or_default().to_string_lossy().to_string();
            store::deploy_key(&envp, &format!("clauracle-deploy-{name}"))
        }
        "supabase" => supabase_fill(&p, &connect::key_for(&st, &pid, "supabase").map_or_else(|| get("SUPABASE_ACCESS_TOKEN"), Ok)?, Some("")),
        "firebase" => { // #164 Firebase Management API w/ the project's gcloud account: addFirebase if needed → web app → its config
            if p.gcp.is_empty() { return Err("pick the Google Cloud project under the Google service first".into()); }
            let g = p.gcp.clone();
            let _ = store::gcloud(&["services", "enable", "firebase.googleapis.com"], &p.gaccount, &g); // already on → no-op
            let o = store::run("gcloud", &["auth", "print-access-token"], None, &store::gcloud_env(&p.gaccount, ""));
            if !o.ok { return Err(format!("gcloud: {}", o.stderr.trim())); }
            let tok = format!("Bearer {}", o.stdout.trim());
            let fb = |m: &str, path: &str, body: Option<&str>| -> R<Value> {
                let rq = ureq::request(m, &format!("https://firebase.googleapis.com/v1beta1/{path}")).set("Authorization", &tok).set("x-goog-user-project", &g);
                let rs = match body { Some(b) => rq.set("Content-Type", "application/json").send_string(b), None => rq.call() };
                rs.map_err(err)?.into_string().map_err(|e| e.to_string()).and_then(|t| serde_json::from_str(&t).map_err(|e| e.to_string()))
            };
            // long-running op → poll ≤60s
            let wait = |mut v: Value| -> R<Value> {
                for _ in 0..30 {
                    if v["done"] == true { return if v["error"].is_null() { Ok(v["response"].clone()) } else { Err(v["error"]["message"].as_str().unwrap_or("failed").into()) }; }
                    std::thread::sleep(std::time::Duration::from_secs(2));
                    v = fb("GET", v["name"].as_str().ok_or("no operation name")?, None)?;
                }
                Err("Firebase took too long: try again in a minute".into())
            };
            let apps = match fb("GET", &format!("projects/{g}/webApps"), None) {
                Ok(v) => v,
                Err(e) if e.starts_with("404") || e.starts_with("403") => { wait(fb("POST", &format!("projects/{g}:addFirebase"), Some("{}"))?)?; Value::Null }
                Err(e) => return Err(e),
            };
            let id = match apps["apps"][0]["appId"].as_str() {
                Some(a) => a.to_string(),
                None => wait(fb("POST", &format!("projects/{g}/webApps"), Some(&serde_json::json!({"displayName": g}).to_string()))?)?["appId"].as_str().ok_or("no app id")?.to_string(),
            };
            let c = fb("GET", &format!("projects/{g}/webApps/{id}/config"), None)?;
            let s = |k: &str| c[k].as_str().unwrap_or("").to_string();
            let kv = [("FIREBASE_API_KEY", s("apiKey")), ("FIREBASE_AUTH_DOMAIN", s("authDomain")), ("FIREBASE_PROJECT_ID", s("projectId")), ("FIREBASE_APP_ID", s("appId"))];
            store::env_put(&envp, &kv.iter().map(|(k, v)| (*k, Some(v.as_str()))).collect::<Vec<_>>())?;
            Ok("Firebase web config".into())
        }
        // DirectAdmin over its API (Login Key, no SSH) + DNS on Cloudflare, the way arctim.no sites are set up
        "dasub" | "dadomain" => { // subdomain on the server (skipped when it exists) → SITE_PATH; dadomain first adds the domain itself (its own button)
            let (d, zone) = match da_site(&p, &get) {
                Err(e) if host == "dadomain" && e.contains("isn't under any domain") => {
                    let d = p.site["domain"].as_str().unwrap_or("").to_string();
                    let (zone, _) = dns_zone(&d)?.ok_or_else(|| no_dns(&d))?;
                    da(&get, "CMD_API_DOMAIN", &[("action", "create"), ("domain", &zone), ("ubandwidth", "unlimited"), ("uquota", "unlimited"), ("ssl", "ON"), ("php", "ON")])?;
                    (d, zone)
                }
                r => r?,
            };
            if d != zone {
                let sub = &d[..d.len() - zone.len() - 1];
                if !da_list(&da(&get, &format!("CMD_API_SUBDOMAINS?domain={zone}"), &[])?).iter().any(|s| s == sub) {
                    da(&get, "CMD_API_SUBDOMAINS", &[("action", "create"), ("domain", &zone), ("subdomain", sub)])?;
                }
            } // ponytail: new DirectAdmin layout (own docroot); older subdomains living in <zone>/public_html/<sub> need SITE_PATH edited by hand
            fill("SITE_PATH", &format!("/domains/{d}/public_html"))
        }
        "cfdns" | "dadns" => { // DNS record for the website address on Cloudflare or DirectAdmin (#602: any host, or none: the target is typed). DNS only, so the host can get its certificate
            let d = p.site["domain"].as_str().filter(|d| !d.is_empty()).ok_or("set the website address first")?.to_string();
            let (ty, content) = site_target(&p, &get)?;
            let added = format!("{d} → {content}");
            if host == "dadns" {
                let (d, zone) = da_site(&p, &get)?;
                let (_, ns) = dns_zone(&zone)?.ok_or_else(|| no_dns(&zone))?;
                let text = da(&get, &format!("CMD_API_DNS_CONTROL?domain={zone}"), &[])?.to_lowercase();
                if !ns.iter().any(|n| text.contains(n)) { return Err(dns_elsewhere(&zone, &ns, "DirectAdmin")); }
                let there = doh(&d, ty)?;
                if there.contains(&content) { return Ok(format!("{d} → {content} (already there)")); }
                if !there.is_empty() { return Err(format!("{d} already points to {}: change or delete that record in DirectAdmin first", there.join(", "))); }
                let name = if d == zone { format!("{d}.") } else { d[..d.len() - zone.len() - 1].to_string() };
                let value = if ty == "A" { content } else { format!("{content}.") };
                da(&get, "CMD_API_DNS_CONTROL", &[("action", "add"), ("domain", &zone), ("type", ty), ("name", &name), ("value", &value)])?;
                return Ok(added + &here_note(&d));
            }
            let tok = get("CLOUDFLARE_API_TOKEN")?;
            let cf = |tok: &str, m: &str, path: &str, body: Option<Value>| -> R<Value> {
                let rq = ureq::request(m, &format!("https://api.cloudflare.com/client/v4/{path}")).set("Authorization", &format!("Bearer {tok}"));
                let rs = match body { Some(b) => rq.set("Content-Type", "application/json").send_string(&b.to_string()), None => rq.call() };
                // a refused token: say which rights it lacks instead of Cloudflare's JSON
                rs.map_err(|e| match e { ureq::Error::Status(401 | 403, _) => format!("Cloudflare refused this token for {d}: it needs Zone > DNS > Edit and Zone > Zone > Read on that zone. Edit the token at Cloudflare (or make a new one and update the Cloudflare account), then try again."), e => err(e) })?.into_string().map_err(|e| e.to_string()).and_then(|t| serde_json::from_str(&t).map_err(|e| e.to_string()))
            };
            // the zone = the longest tail of the address that is a zone on this account (app.example.com → example.com)
            let find = |tok: &str| -> R<Option<Value>> {
                for z in dns_zones(&d) {
                    let r = cf(tok, "GET", &format!("zones?name={z}"), None).map_err(|e| if e.starts_with("Cloudflare refused") { e } else { format!("Cloudflare: {e} (the token needs Zone › DNS › Edit and Zone › Zone › Read)") })?;
                    if r["result"][0]["id"].is_string() { return Ok(Some(r["result"][0].clone())); }
                }
                Ok(None)
            };
            let Some(zone) = find(&tok)? else {
                let devs: Vec<_> = st.cfg.lock().unwrap().devs.iter().filter(|a| a.kind == "cloudflare").cloned().collect();
                let has = |id: &str| setup::dev_file_keys(id).iter().any(|(k, v)| k == "CLOUDFLARE_API_TOKEN" && !v.is_empty() && *v != tok && matches!(find(v), Ok(Some(_))));
                if let Some(a) = devs.iter().find(|a| has(&a.id)) { return Err(format!("{d} is on your Cloudflare account {}: use that account in this project, then try again", a.name)); }
                return Err(match dns_zone(&d)? {
                    None => no_dns(&d),
                    Some((z, ns)) if ns.iter().all(|n| n.ends_with(".ns.cloudflare.com")) => format!("{z} is on Cloudflare, but not on this project's Cloudflare account (or its token can't see it): add the account that has it"),
                    Some((z, ns)) => dns_elsewhere(&z, &ns, "Cloudflare"),
                });
            };
            let zid = zone["id"].as_str().unwrap_or("");
            let r = cf(&tok, "GET", &format!("zones/{zid}/dns_records?name={d}"), None)?;
            // mail and verification records (MX, TXT) may share the name
            let old = r["result"].as_array().and_then(|a| a.iter().find(|x| matches!(x["type"].as_str(), Some("A" | "AAAA" | "CNAME"))));
            if let Some(x) = old.filter(|x| !(x["type"] == ty && x["content"] == content.as_str())) {
                return Err(format!("{d} already has a {} record to {}: change or delete it in Cloudflare first", x["type"].as_str().unwrap_or("?"), x["content"].as_str().unwrap_or("?")));
            }
            if old.is_none() { cf(&tok, "POST", &format!("zones/{zid}/dns_records"), Some(serde_json::json!({"type": ty, "name": d, "content": content, "ttl": 1, "proxied": false, "comment": "Pubbi website"})))?; }
            if zone["status"].as_str().is_some_and(|s| s != "active") { // the record only counts once the registrar points at Cloudflare
                let ns: Vec<&str> = zone["name_servers"].as_array().map(|a| a.iter().filter_map(|x| x.as_str()).collect()).unwrap_or_default();
                return Err(format!("The record is on Cloudflare, but {} doesn't use Cloudflare yet: where the domain was bought, set its nameservers to {}", zone["name"].as_str().unwrap_or(&d), ns.join(" and ")));
            }
            Ok(if old.is_some() { format!("{d} → {content} (already there)") } else { added } + &here_note(&d))
        }
        "dadeploy" => site_upload(&p),
        "dassl" => { // Let's Encrypt for the whole domain, every name that resolves; only once the new name answers
            let (d, zone) = da_site(&p, &get)?;
            let live = |n: &str| doh(n, "A").is_ok_and(|x| !x.is_empty());
            if !live(&d) { return Err(format!("{d} doesn't answer in DNS yet: do the DNS service's steps, or try again in a few minutes")); }
            if site_agent().get(&format!("https://{d}/")).call().map(|_| true).unwrap_or_else(|e| matches!(e, ureq::Error::Status(..))) {
                return Ok(format!("https://{d} (already has a valid certificate)"));
            }
            let subs = da_list(&da(&get, &format!("CMD_API_SUBDOMAINS?domain={zone}"), &[])?);
            let mut names: Vec<String> = [zone.clone(), format!("www.{zone}")].into_iter().chain(subs.iter().map(|s| format!("{s}.{zone}"))).filter(|n| live(n)).collect();
            if !names.contains(&d) { names.push(d.clone()); }
            let sel: Vec<(String, String)> = names.iter().enumerate().map(|(i, n)| (format!("le_select{i}"), n.clone())).collect();
            let mut form = vec![("domain", zone.as_str()), ("action", "save"), ("type", "create"), ("request", "letsencrypt"), ("name", zone.as_str()), ("keysize", "secp384r1"), ("encryption", "sha256")];
            form.extend(sel.iter().map(|(k, v)| (k.as_str(), v.as_str())));
            da(&get, "CMD_API_SSL", &form)?;
            Ok(format!("HTTPS for {} names", names.len()))
        }
        _ => Err("nothing to automate for this host".into()),
    }
}

/// Record the website address needs: (type, content). A typed target wins (IPv4 → A, a name → CNAME); else the host knows it
/// (DirectAdmin: A to the server, found by `da_ip`; Vercel and GitHub Pages: their CNAME); else the user has to type it.
fn dns_target(host: &str, typed: &str, owner: &str, da_ip: &dyn Fn() -> R<String>) -> R<(&'static str, String)> {
    let t = typed.trim().trim_end_matches('.');
    if !t.is_empty() { return Ok(if t.parse::<std::net::Ipv4Addr>().is_ok() { ("A", t.to_string()) } else { ("CNAME", t.to_string()) }); }
    match host {
        "directadmin" => da_ip().map(|ip| ("A", ip)),
        "vercel" => Ok(("CNAME", "cname.vercel-dns.com".into())),
        "ghpages" if !owner.is_empty() => Ok(("CNAME", format!("{}.github.io", owner.to_lowercase()))),
        _ => Err("type where the address should point (an IP address or a host name) under DNS › Points to".into()),
    }
}

fn site_target(p: &store::Project, get: &dyn Fn(&str) -> R<String>) -> R<(&'static str, String)> {
    dns_target(p.site["host"].as_str().unwrap_or(""), p.site["target"].as_str().unwrap_or(""), &p.owner, &|| {
        let host = get("DA_URL")?.split("//").last().unwrap_or("").split([':', '/']).next().unwrap_or("").to_string();
        Ok(std::net::ToSocketAddrs::to_socket_addrs(&(host.as_str(), 443)).map_err(|e| format!("can't resolve {host}: {e}"))?
            .find(|a| a.is_ipv4()).ok_or(format!("{host} has no IPv4 address"))?.ip().to_string())
    })
}

/// The project with its second address (the app beside the website) as the address: on this repository's GitHub Pages
/// unless a target is typed.
fn site_second(p: &store::Project) -> R<store::Project> {
    let s = |k: &str| p.site[k].as_str().unwrap_or("");
    if s("domain2").is_empty() { return Err("no second address".into()); }
    if s("target2").is_empty() && s("host") == "ghpages" { return Err("GitHub Pages holds one address, and the website has it: type where the second one points".into()); }
    let host = if s("target2").is_empty() { "ghpages" } else { "" };
    Ok(store::Project { site: serde_json::json!({"domain": s("domain2"), "host": host, "target": s("target2")}), ..p.clone() })
}

fn site_env(p: &store::Project) -> impl Fn(&str) -> R<String> {
    let env = store::env_parse(&store::env_text(&std::path::Path::new(&p.path).join(".env")).unwrap_or_default());
    move |k| env.iter().find(|(x, v)| x == k && !v.is_empty()).map(|(_, v)| v.clone()).ok_or(format!("fill {k} first"))
}

/// What is already in place, whoever set it up. up = [DNS record, HTTPS] of the website address, then of the second one;
/// to = the record each of them needs, where that is known.
#[tauri::command(async)]
pub(crate) fn site_live(st: St, pid: String) -> R<Value> {
    let p = st.project(&pid).ok_or("no such project")?;
    let get = site_env(&p);
    let one = |p: &store::Project| -> R<(bool, bool, Option<String>)> {
        let d = p.site["domain"].as_str().filter(|d| !d.is_empty()).ok_or("no website address")?;
        let https = || site_agent().get(&format!("https://{d}/")).call().map(|_| true).unwrap_or_else(|e| matches!(e, ureq::Error::Status(..)));
        match site_target(p, &get) {
            Ok((ty, to)) => { let dns = doh(d, ty)?.contains(&to.to_lowercase()); Ok((dns, dns && https(), Some(format!("{ty} {to}")))) }
            Err(_) => { let up = !doh(d, "A")?.is_empty() && https(); Ok((up, up, None)) } // where it should point isn't known: a working site counts
        }
    };
    let a = one(&p)?;
    let b = site_second(&p).and_then(|p| one(&p)).unwrap_or_default();
    Ok(serde_json::json!({"up": [a.0, a.1, b.0, b.1], "to": [a.2, b.2]}))
}

/// Deploy step value that means: Pubbi uploads site/ itself, no script in the project.
pub(crate) const SITE_STEP: &str = "clauracle:site";

/// site/ → SITE_PATH through the DirectAdmin file manager: each folder, parents first, in batches.
pub(crate) fn site_upload(p: &store::Project) -> R<String> {
    let (get, root) = (site_env(p), std::path::Path::new(&p.path).join("site"));
    let base = get("SITE_PATH")?.trim_end_matches('/').to_string();
    if !root.join("index.html").is_file() { return Err("there is no site/index.html in this project yet: make the website first".into()); }
    let mut todo = vec![(root, base)];
    let mut sent = 0;
    while let Some((dir, dest)) = todo.pop() {
        let mut files = vec![];
        for e in std::fs::read_dir(&dir).map_err(|e| e.to_string())? {
            let e = e.map_err(|e| e.to_string())?;
            let (name, t) = (e.file_name().to_string_lossy().into_owned(), e.file_type().map_err(|e| e.to_string())?);
            if name.starts_with('.') && !matches!(name.as_str(), ".htaccess" | ".well-known") { continue; } // secrets and editor files stay here
            if name.contains(['"', '\r', '\n']) { return Err(format!("can't upload a file named {name}")); }
            if t.is_dir() {
                let _ = da(&get, "CMD_API_FILE_MANAGER", &[("action", "folder"), ("path", &dest), ("name", &name)]); // one that exists answers with an error
                todo.push((e.path(), format!("{dest}/{name}")));
            } else if t.is_file() { files.push((name, e.path())); }
        }
        files.sort();
        for part in files.chunks(10) {
            let line = format!("clauracle{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_nanos());
            let mut body = vec![];
            for (k, v) in [("action", "upload"), ("overwrite", "yes"), ("path", dest.as_str())] {
                body.extend(format!("--{line}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n").bytes());
            }
            for (i, (name, f)) in part.iter().enumerate() {
                body.extend(format!("--{line}\r\nContent-Disposition: form-data; name=\"file{}\"; filename=\"{name}\"\r\nContent-Type: application/octet-stream\r\n\r\n", i + 1).bytes());
                body.extend(std::fs::read(f).map_err(|e| format!("{name}: {e}"))?);
                body.extend(b"\r\n");
            }
            body.extend(format!("--{line}--\r\n").bytes());
            let t = da_send(&get, "POST", "CMD_API_FILE_MANAGER", |r| r.set("Content-Type", &format!("multipart/form-data; boundary={line}")).send_bytes(&body))?;
            if !t.contains("error=0") { return Err(format!("DirectAdmin didn't take the files for {dest}: {}", t.chars().take(200).collect::<String>())); }
            sent += part.len();
        }
    }
    Ok(format!("{sent} files from site/"))
}

/// Candidate zones for an address, longest first (never a bare TLD): a.b.example.com → a.b.example.com, b.example.com, example.com
fn dns_zones(d: &str) -> Vec<String> {
    let l: Vec<&str> = d.split('.').collect();
    // shortcut: only the common two-part endings (co.uk), a public suffix list when others turn up
    let sld = |z: &[&str]| z.len() == 2 && z[1].len() == 2 && matches!(z[0], "co" | "com" | "org" | "net" | "gov" | "ac" | "edu");
    (0..l.len().saturating_sub(1)).filter(|i| !sld(&l[*i..])).map(|i| l[i..].join(".")).collect()
}

/// Answers of one record type over HTTPS, never the computer's resolver: a lookup there before the record exists
/// makes the router say "doesn't exist" for up to 30 minutes after it does. Empty = no such record.
fn doh(name: &str, ty: &str) -> R<Vec<String>> {
    let t = ureq::AgentBuilder::new().timeout(std::time::Duration::from_secs(8)).build()
        .get(&format!("https://cloudflare-dns.com/dns-query?name={name}&type={ty}")).set("Accept", "application/dns-json").call()
        .map_err(|e| format!("can't look up {name}: {e}"))?.into_string().map_err(|e| e.to_string())?;
    Ok(doh_parse(&t, ty))
}
fn doh_parse(t: &str, ty: &str) -> Vec<String> {
    let n = match ty { "A" => 1, "NS" => 2, "CNAME" => 5, _ => 28 };
    let v: Value = serde_json::from_str(t).unwrap_or_default();
    v["Answer"].as_array().map(|a| a.iter().filter(|x| x["type"] == n).filter_map(|x| x["data"].as_str()).map(|x| x.trim_end_matches('.').to_lowercase()).collect()).unwrap_or_default()
}

/// A project's own address that has no DNS record yet: why it must not be looked up on this computer now.
#[tauri::command(async)]
pub(crate) fn site_early(st: St, url: String) -> Option<String> {
    let own: Vec<String> = st.cfg.lock().unwrap().projects.iter().flat_map(|p| ["domain", "domain2"].map(|k| p.site[k].as_str().unwrap_or("").to_string())).collect();
    early_of(&own, &url)
}
fn early_of(own: &[String], url: &str) -> Option<String> {
    static UP: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(vec![]); // seen with a record: not asked again
    let h = url.parse::<tauri::Url>().ok()?.host_str()?.to_lowercase();
    if !own.contains(&h) || UP.lock().unwrap().contains(&h) { return None }
    if doh(&h, "A").ok()?.is_empty() && doh(&h, "AAAA").ok()?.is_empty() {
        return Some(format!("{h} has no DNS record yet. Opened now, this network would remember it as missing for up to 30 minutes: do the project's DNS steps first"));
    }
    UP.lock().unwrap().push(h);
    None
}

/// Real lookups over HTTPS: cargo test early_live -- --ignored
#[cfg(test)]
#[test]
#[ignore]
fn early_live() {
    let own = ["pubbi.arctim.no", "no-such-name-7341.example.com"].map(String::from);
    assert_eq!(early_of(&own, "https://pubbi.arctim.no/privacy/"), None);
    assert!(early_of(&own, "https://no-such-name-7341.example.com/").unwrap().contains("no DNS record yet"));
    assert_eq!(early_of(&own, "https://other-missing-7341.example.com/"), None, "not a project's own address");
}

/// After the record is made: does this computer see it too? Asked only once the record is public (an early look is what makes it miss).
fn here_note(d: &str) -> String {
    use std::net::ToSocketAddrs;
    for _ in 0..5 {
        if doh(d, "A").is_ok_and(|a| !a.is_empty()) {
            return if (d, 443).to_socket_addrs().is_ok() { String::new() }
                else { ". It is in place, but this network still remembers it as missing: up to 30 minutes here, it works elsewhere now".into() };
        }
        std::thread::sleep(std::time::Duration::from_secs(2));
    }
    ". It is made but not public yet: wait a few minutes before opening it".into()
}

/// The registered domain of an address and the nameservers it uses; None = it has none.
fn dns_zone(d: &str) -> R<Option<(String, Vec<String>)>> {
    for z in dns_zones(d) {
        let ns = doh(&z, "NS")?;
        if !ns.is_empty() { return Ok(Some((z, ns))); }
    }
    Ok(None)
}
fn no_dns(d: &str) -> String {
    format!("{d} has no working domain behind it: {} isn't registered, or its nameservers aren't set up", dns_zones(d).pop().unwrap_or(d.into()))
}
fn dns_elsewhere(zone: &str, ns: &[String], at: &str) -> String {
    let who = if ns.iter().any(|n| n.ends_with(".ns.cloudflare.com")) { "Pick Cloudflare under DNS instead".into() }
        else { format!("If that is your web hotel, pick DirectAdmin under DNS. Else pick \"I do it myself\" and add the record there, or move the domain's nameservers to {at}") };
    format!("{zone} gets its DNS from {}, so a record on {at} would not count. {who}", ns.join(" and "))
}

/// Agent for the project's own website: names are looked up with `doh` (the computer's resolver only if that can't be reached).
fn site_agent() -> ureq::Agent {
    ureq::AgentBuilder::new().timeout(std::time::Duration::from_secs(10)).resolver(|addr: &str| -> std::io::Result<Vec<std::net::SocketAddr>> {
        use std::net::{IpAddr, ToSocketAddrs};
        let (h, port) = addr.rsplit_once(':').and_then(|(h, p)| Some((h, p.parse::<u16>().ok()?))).unwrap_or((addr, 443));
        if h.parse::<IpAddr>().is_ok() || !h.contains('.') { return Ok(addr.to_socket_addrs()?.collect()); }
        let Ok(mut ips) = doh(h, "A") else { return Ok(addr.to_socket_addrs()?.collect()) };
        if ips.is_empty() { ips = doh(h, "AAAA").unwrap_or_default(); }
        Ok(ips.iter().filter_map(|x| Some((x.parse::<IpAddr>().ok()?, port).into())).collect())
    }).build()
}

/// The website address and the DirectAdmin domain it belongs to (the domain itself or a subdomain of it).
fn da_site(p: &store::Project, get: &dyn Fn(&str) -> R<String>) -> R<(String, String)> {
    let d = p.site["domain"].as_str().filter(|d| !d.is_empty()).ok_or("set the website address first")?.to_string();
    let doms = da_list(&da(get, "CMD_API_SHOW_DOMAINS", &[])?);
    let zone = doms.iter().filter(|z| d == **z || d.ends_with(&format!(".{z}"))).max_by_key(|z| z.len()).cloned()
        .ok_or(format!("{d} isn't under any domain on this DirectAdmin account ({})", doms.join(", ")))?;
    Ok((d, zone))
}

/// One DirectAdmin API call with the Login Key: GET without a form, POST with one. Error replies (error=1) → their text.
fn da(get: &dyn Fn(&str) -> R<String>, cmd: &str, form: &[(&str, &str)]) -> R<String> {
    if form.is_empty() { da_send(get, "GET", cmd, |r| r.call()) } else { da_send(get, "POST", cmd, |r| r.send_form(form)) }
}
fn da_send(get: &dyn Fn(&str) -> R<String>, method: &str, cmd: &str, send: impl FnOnce(ureq::Request) -> Result<ureq::Response, ureq::Error>) -> R<String> {
    let (url, user, key) = (get("DA_URL")?, get("DA_USER")?, get("DA_KEY")?);
    let auth = format!("Basic {}", b64e(format!("{user}:{key}").as_bytes()));
    let rq = ureq::AgentBuilder::new().timeout(std::time::Duration::from_secs(if method == "GET" { 90 } else { 300 })).build()
        .request(method, &format!("{}/{cmd}", url.trim_end_matches('/'))).set("Authorization", &auth);
    let t = send(rq)
        .map_err(|e| match e { ureq::Error::Status(401, _) => "DirectAdmin refused the login: check DA_USER and DA_KEY".into(), e => format!("DirectAdmin: {e}") })?
        .into_string().map_err(|e| e.to_string())?;
    if t.trim_start().starts_with('<') { return Err("DirectAdmin answered with a web page: check DA_URL (address with port, like https://host:2222)".into()); }
    let kv: Vec<(String, String)> = t.split(['&', '\n']).filter_map(|x| x.split_once('=')).map(|(k, v)| (pct(k), pct(v))).collect();
    if kv.iter().any(|(k, v)| k == "error" && v == "1") {
        let f = |n: &str| kv.iter().find(|(k, _)| k == n).map(|(_, v)| v.trim().to_string()).unwrap_or_default();
        return Err(format!("DirectAdmin: {} {}", f("text"), f("details")).trim().to_string());
    }
    Ok(t)
}

/// `list[]=a&list[]=b` (raw or %-encoded) → [a, b]
fn da_list(t: &str) -> Vec<String> {
    t.split(['&', '\n']).filter_map(|x| x.split_once('=')).filter(|(k, _)| pct(k) == "list[]").map(|(_, v)| pct(v)).filter(|v| !v.is_empty()).collect()
}

fn pct(s: &str) -> String {
    let b = s.as_bytes(); let mut o = Vec::with_capacity(b.len()); let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'+' => o.push(b' '),
            b'%' if i + 2 < b.len() && std::str::from_utf8(&b[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok()).is_some() => {
                o.push(u8::from_str_radix(std::str::from_utf8(&b[i + 1..i + 3]).unwrap(), 16).unwrap()); i += 2; }
            c => o.push(c),
        }
        i += 1;
    }
    String::from_utf8_lossy(&o).into_owned()
}

fn b64e(b: &[u8]) -> String {
    const A: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    b.chunks(3).flat_map(|c| {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        (0..4).map(move |i| if i <= c.len() { A[(n >> (18 - 6 * i) & 63) as usize] as char } else { '=' })
    }).collect()
}

#[cfg(test)]
mod da_tests {
    use super::{dns_target, dns_zones};
    #[test]
    fn dns_targets() {
        let ip = || Ok("1.2.3.4".to_string());
        assert_eq!(dns_target("directadmin", "", "", &ip).unwrap(), ("A", "1.2.3.4".into()));
        assert_eq!(dns_target("directadmin", "9.9.9.9", "", &ip).unwrap(), ("A", "9.9.9.9".into()), "typed wins");
        assert_eq!(dns_target("", "me.github.io.", "", &ip).unwrap(), ("CNAME", "me.github.io".into()));
        assert_eq!(dns_target("vercel", "", "", &ip).unwrap().1, "cname.vercel-dns.com");
        assert!(dns_target("netlify", "", "", &ip).is_err() && dns_target("", "", "", &ip).is_err() && dns_target("ghpages", "", "", &ip).is_err());
        assert_eq!(dns_target("ghpages", "", "Me", &ip).unwrap(), ("CNAME", "me.github.io".into()));
        assert_eq!(dns_zones("a.b.example.com"), ["a.b.example.com", "b.example.com", "example.com"]);
        assert_eq!(dns_zones("app.example.co.uk"), ["app.example.co.uk", "example.co.uk"]);
        assert_eq!(dns_zones("nrk.no"), ["nrk.no"]);
        let t = r#"{"Status":0,"Answer":[{"type":5,"data":"Example.com."},{"type":1,"data":"1.2.3.4"}]}"#;
        assert_eq!(super::doh_parse(t, "A"), ["1.2.3.4"]);
        assert_eq!(super::doh_parse(t, "CNAME"), ["example.com"]);
        assert!(super::doh_parse(r#"{"Status":3}"#, "NS").is_empty());
        let e = |n: &str, at| super::dns_elsewhere("example.com", &[n.to_string()], at);
        assert!(e("a.ns.cloudflare.com", "DirectAdmin").contains("Pick Cloudflare"));
        assert!(e("ns1.host.no", "Cloudflare").contains("ns1.host.no") && e("ns1.host.no", "Cloudflare").contains("DirectAdmin"));
    }
    #[test]
    fn da_helpers() {
        assert_eq!(super::da_list("list[]=caldar&list[]=heiby"), ["caldar", "heiby"]);
        assert_eq!(super::da_list("list%5B%5D=arctim.no\n"), ["arctim.no"]);
        assert_eq!(super::pct("Cannot+create%3A+exists"), "Cannot create: exists");
        assert_eq!(super::pct("100%"), "100%");
        assert_eq!(super::b64e(b"user:key"), "dXNlcjprZXk=");
        assert_eq!(super::b64e(b"ab"), "YWI=");
        assert_eq!(super::b64e(b"abc"), "YWJj");
    }

    #[test]
    fn second_address() {
        let p = |v| crate::store::Project { site: v, owner: "Me".into(), ..Default::default() };
        let of = |v| super::site_second(&p(v)).and_then(|p| super::site_target(&p, &|_| Err("".into())));
        assert_eq!(of(serde_json::json!({"host": "directadmin", "domain": "a.no", "target": "1.1.1.1", "domain2": "app.a.no"})).unwrap().1, "me.github.io");
        assert_eq!(of(serde_json::json!({"host": "ghpages", "domain2": "app.a.no", "target2": "2.2.2.2"})).unwrap(), ("A", "2.2.2.2".into()));
        assert!(of(serde_json::json!({"host": "ghpages", "domain2": "app.a.no"})).is_err(), "Pages holds one address");
        assert!(of(serde_json::json!({"domain": "a.no"})).is_err());
    }

    /// Against a stand-in server: which requests go out, parents first, nothing hidden but .htaccess.
    #[test]
    fn upload_site() {
        use std::io::{Read, Write};
        let dir = std::env::temp_dir().join(format!("clauracle-site-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("site/privacy")).unwrap();
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        for (f, t) in [(".env", format!("DA_URL=http://{}\nDA_USER=u\nDA_KEY=k\nSITE_PATH=/domains/a.no/public_html/\n", l.local_addr().unwrap())),
            ("site/index.html", "home".into()), ("site/.env", "S=1".into()), ("site/.htaccess", "x".into()), ("site/privacy/index.html", "priv".into())] { std::fs::write(dir.join(f), t).unwrap(); }
        let h = std::thread::spawn(move || (0..3).map(|_| {
            let (mut s, _) = l.accept().unwrap();
            let (mut b, mut buf) = (vec![], [0u8; 4096]);
            loop {
                let n = s.read(&mut buf).unwrap(); b.extend(&buf[..n]);
                let t = String::from_utf8_lossy(&b).into_owned();
                let len = t.lines().find_map(|x| x.to_lowercase().strip_prefix("content-length: ").map(|x| x.trim().parse::<usize>().unwrap())).unwrap_or(0);
                if t.find("\r\n\r\n").is_some_and(|i| b.len() >= i + 4 + len) || n == 0 { break; }
            }
            s.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 7\r\nConnection: close\r\n\r\nerror=0").unwrap();
            String::from_utf8_lossy(&b).into_owned()
        }).collect::<Vec<_>>());
        let p = crate::store::Project { path: dir.to_string_lossy().into(), ..Default::default() };
        let r = super::site_upload(&p).unwrap();
        let q = h.join().unwrap();
        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(r, "3 files from site/");
        assert!(q[0].contains("action=folder") && q[0].contains("name=privacy"), "{}", q[0]);
        assert!(q[1].contains("\r\n\r\nhome\r\n") && q[1].contains("filename=\".htaccess\"") && !q[1].contains("S=1"), "{}", q[1]);
        assert!(q[2].contains("\r\n\r\n/domains/a.no/public_html/privacy\r\n") && q[2].contains("priv"), "{}", q[2]);
    }

    /// Public lookups only: CLAURACLE_DNS_SITE=<an address that is live>
    #[test]
    #[ignore]
    fn dns_live() {
        let d = std::env::var("CLAURACLE_DNS_SITE").unwrap();
        let (zone, ns) = super::dns_zone(&d).unwrap().unwrap();
        println!("{d}: zone {zone} ns {ns:?} a {:?}", super::doh(&d, "A"));
        assert!(super::dns_zone("www.clauracle-not-registered-7391.no").unwrap().is_none());
        let codes = super::site_check(vec![format!("https://{d}/"), format!("https://{d}/privacy"), format!("https://nope-7391.{zone}/")]);
        println!("{codes:?}");
        assert_eq!(codes, [200, 200, 0]);
    }

    /// Read-only against a real server: CLAURACLE_DA_ENV=<file with DA_URL/DA_USER/DA_KEY> CLAURACLE_DA_SITE=<an address on it>
    #[test]
    #[ignore]
    fn da_live() {
        let kv = crate::store::env_parse(&std::fs::read_to_string(std::env::var("CLAURACLE_DA_ENV").unwrap()).unwrap());
        let get = |k: &str| kv.iter().find(|(x, _)| x == k).map(|(_, v)| v.clone()).ok_or(format!("no {k}"));
        let p = crate::store::Project { site: serde_json::json!({"domain": std::env::var("CLAURACLE_DA_SITE").unwrap()}), ..Default::default() };
        let (d, zone) = super::da_site(&p, &get).unwrap();
        let subs = super::da_list(&super::da(&get, &format!("CMD_API_SUBDOMAINS?domain={zone}"), &[]).unwrap());
        println!("site {d} zone {zone} subdomains {subs:?}");
        assert!(super::da(&get, "CMD_API_NOPE", &[]).is_err());
    }
}

/// #166 plain SSH/VPS: deploy pubkey → SITE_SSH_USER@SITE_SSH_HOST's authorized_keys w/ one password login (never stored).
#[tauri::command(async)]
pub(crate) fn site_key_install(st: St, pid: String, pw: String, dev: Option<String>) -> R<()> {
    let env = store::env_parse(&store::env_text(&keys_file(&st, &pid, &dev)?).unwrap_or_default());
    let get = |k: &str| env.iter().find(|(x, v)| x == k && !v.is_empty()).map(|(_, v)| v.clone()).ok_or(format!("fill {k} first"));
    let (host, user, k) = (get("SITE_SSH_HOST")?, get("SITE_SSH_USER")?, get("SITE_SSH_PUBLIC_KEY")?);
    store::ssh_key_install(&format!("{user}@{host}"), &k, &pw).map_err(|e| e.replace("{who}", "SSH"))
}

/// #40: HTTP status per URL (0 = unreachable); the release check uses it for /privacy + /terms being live.
#[tauri::command(async)]
pub(crate) fn site_check(urls: Vec<String>) -> Vec<u16> {
    let a = site_agent();
    urls.iter().map(|u| match a.get(u).set("User-Agent", "Pubbi").call() {
        Ok(r) => r.status(), Err(ureq::Error::Status(c, _)) => c, Err(_) => 0 }).collect()
}

pub(crate) fn version_of(root: &std::path::Path) -> Option<(String, &'static str)> {
    ["src-tauri/tauri.conf.json", "package.json", "Cargo.toml", "src-tauri/Cargo.toml", "pyproject.toml"].into_iter().find_map(|f| {
        let t = std::fs::read_to_string(root.join(f)).ok()?;
        let v = if f.ends_with(".json") { serde_json::from_str::<Value>(&t).ok()?["version"].as_str()?.to_string() } else { toml_version(&t)? };
        // tauri.conf "version": "../package.json" = path ref → not a version, try the next file
        v.starts_with(|c: char| c.is_ascii_digit()).then_some((v, f))
    })
}
/// PNG size from the IHDR header (bytes 16..24: width, height BE) → shorter side; 0 = unreadable
pub(crate) fn png_px(f: &std::path::Path) -> u32 {
    use std::io::Read;
    let mut b = [0u8; 24];
    std::fs::File::open(f).and_then(|mut h| h.read_exact(&mut b)).map_or(0, |_| if &b[1..4] == b"PNG" { u32::from_be_bytes(b[16..20].try_into().unwrap()).min(u32::from_be_bytes(b[20..24].try_into().unwrap())) } else { 0 })
}
pub(crate) fn toml_version(t: &str) -> Option<String> {
    t.lines().find_map(|l| l.trim().strip_prefix("version")?.trim_start().strip_prefix('=')?.trim().strip_prefix('"')?.split('"').next().map(String::from))
}

/// #360 checklist Fix/Run = headless `claude -p` in the project (no chat turn) → its final text. Edits auto-accepted;
/// shell limited to git/gh/npm/cargo (CI prompts push). ponytail: no live progress, UI spins till it returns.
#[tauri::command(async)]
pub(crate) fn rel_fix(st: St, pid: String, prompt: String) -> R<String> {
    let p = st.project(&pid).ok_or("project removed")?;
    let env: Vec<(String, String)> = store::gh_env(&p.gh).into_iter().chain(store::gcloud_env(&p.gaccount, &p.gcp)).collect();
    claude_p(&st, &p, &["--permission-mode", "acceptEdits", "--allowedTools", "Read,Write,Edit,Glob,Grep,Bash(git:*),Bash(gh:*),Bash(npm:*),Bash(npx:*),Bash(cargo:*)"],
        std::path::Path::new(&p.path), env, &prompt)
}

/// Release wizard facts, plain checks, no AI: files present, version vs last tag, git clean, last CI run, Mac secrets.
#[tauri::command]
pub(crate) async fn release_check(st: St<'_>, pid: String) -> R<Value> {
    let p = st.project(&pid).ok_or("no such project")?;
    tauri::async_runtime::spawn_blocking(move || {
        let root = std::path::PathBuf::from(&p.path);
        let ls = |d: std::path::PathBuf| -> Vec<(String, std::path::PathBuf)> { std::fs::read_dir(d).into_iter().flatten().flatten().map(|e| (e.file_name().to_string_lossy().to_uppercase(), e.path())).collect() };
        let files = ls(root.clone());
        // GitHub finds README and the community files in .github/, the root and docs/ (that order); LICENSE only counts at the root
        let docs: Vec<_> = ls(root.join(".github")).into_iter().chain(files.iter().cloned()).chain(ls(root.join("docs"))).collect();
        let has = |pre: &[&str]| files.iter().any(|(n, _)| pre.iter().any(|x| n.starts_with(x)));
        // #264 licence id guessed from the file text → preselect on Confirm. ponytail: first-match keywords, not SPDX matching
        let lic_f = files.iter().find(|(n, _)| ["LICENSE", "LICENCE", "COPYING"].iter().any(|x| n.starts_with(x))).map(|(_, f)| f);
        let lic_id = lic_f.and_then(|f| std::fs::read_to_string(f).ok()).map_or("", |t| lic_guess(&t));
        let lic_file = lic_f.and_then(|f| f.file_name()).map(|n| n.to_string_lossy().to_string()); // #363 row label = real name
        let readme = docs.iter().find(|(n, _)| n.starts_with("README")).and_then(|(_, f)| std::fs::read_to_string(f).ok()).map_or(0, |t| t.lines().count());
        let ver = version_of(&root);
        let git = |a: &[&str]| store::run("git", a, Some(&p.path), &[]);
        // #119: highest version tag incl. remote ones (gh release create tags on GitHub only → describe saw v0.1.1 after v0.1.2)
        let _ = store::run("git", &["fetch", "-q", "--tags"], Some(&p.path), &store::gh_env(&p.gh));
        let tag = git(&["tag", "--list", "v[0-9]*", "--sort=-v:refname"]);
        let tag = store::Out { stdout: tag.stdout.lines().next().unwrap_or("").to_string(), ok: tag.ok && !tag.stdout.trim().is_empty(), ..tag };
        // #237 release icon source: SVG wins, else biggest PNG (px = shorter side); px None = vector / can't tell (ico, Android res dir)
        let icon = ["assets/icon.svg", "src-tauri/icons/icon.svg", "icon.svg", "public/favicon.svg", "src-tauri/icons/icon.png", "assets/icon.png", "icon.png", "public/favicon.ico", "app/src/main/res"]
            .iter().filter(|f| root.join(f).exists()).map(|f| (*f, if f.ends_with(".png") { Some(png_px(&root.join(f))) } else if f.ends_with(".svg") { None } else { Some(0) }))
            .max_by_key(|(_, px)| px.unwrap_or(u32::MAX));
        let remote = store::repo_of(&p.path).is_some();
        // target platforms the CI workflows build (#27): plain text match on runner/target names. ponytail: no YAML parse
        let wf: String = std::fs::read_dir(root.join(".github/workflows")).into_iter().flatten().flatten()
            .filter_map(|e| std::fs::read_to_string(e.path()).ok()).collect::<Vec<_>>().join("\n").to_lowercase();
        let ci_os: Vec<&str> = [("windows", "windows-"), ("macos", "macos-"), ("linux", "ubuntu-"), ("linux", "ubicloud-"), ("ios", "ios"), ("android", "android")]
            .into_iter().filter(|(_, k)| wf.contains(k)).map(|(t, _)| t).collect();
        // #123: last run; failed → first job annotation as `why` (billing/spending-limit refusals show only there)
        let mut ci = if remote { store::gh_json(&["run", "list", "--limit", "1", "--json", "databaseId,conclusion,status,workflowName,url,headBranch"], &p.gh, Some(&p.path)).get(0).cloned() } else { None };
        if let Some(r) = ci.as_mut().filter(|r| r["conclusion"] == "failure") {
            let id = r["databaseId"].to_string();
            let job = store::run("gh", &["run", "view", &id, "--json", "jobs", "--jq", ".jobs[0].databaseId"], Some(&p.path), &store::gh_env(&p.gh)).stdout.trim().to_string();
            if !job.is_empty() {
                let why = store::run("gh", &["api", &format!("repos/{{owner}}/{{repo}}/check-runs/{job}/annotations"), "--jq", ".[0].message // \"\""], Some(&p.path), &store::gh_env(&p.gh)).stdout.trim().to_string();
                // #133 billing block → exact budgets page (user vs org). ponytail: no user budget API ∴ link, not fix-in-app
                let w = why.to_lowercase();
                if ["spending limit", "billing", "payment", "budget"].iter().any(|k| w.contains(k)) {
                    if let Some((owner, _)) = store::repo_of(&p.path) {
                        r["bill"] = json!(if owner.eq_ignore_ascii_case(&p.gh) { "https://github.com/settings/billing/budgets".to_string() }
                                          else { format!("https://github.com/organizations/{owner}/settings/billing/budgets") });
                    }
                }
                r["why"] = json!(why);
            }
        }
        // #350 README stale = untouched since the last tag while code changed after it. ponytail: commit times, no content check
        let ct = |a: &[&str]| git(a).stdout.trim().parse::<u64>().unwrap_or(0);
        let tag_t = if tag.ok { ct(&["log", "-1", "--format=%ct", tag.stdout.trim()]) } else { 0 };
        let code_t = store::code_time(&p.path);
        // an uncommitted edit counts as updated: the Fix writes README without committing it
        let readme_old = tag_t > 0 && code_t > tag_t && ct(&["log", "-1", "--format=%ct", "--", "README*", "docs/README*", ".github/README*"]) < tag_t
            && git(&["status", "--porcelain", "--", "README*", "docs/README*", ".github/README*"]).stdout.trim().is_empty();
        let deps = lic_deps(&root, &p.license); // #412
        let cmiss = credits_miss(&root, &deps);
        json!({"deps": deps, "credits_miss": cmiss, "readme": readme, "readme_old": readme_old, "credits": has(&["CREDITS"]), "ci_os": ci_os, "license": has(&["LICENSE", "LICENCE", "COPYING"]), "lic_id": lic_id, "lic_file": lic_file,"changelog": store::change_file(&p.path).is_file() || has(&["CHANGELOG", "HISTORY", "RELEASES"]),
               "version": ver.as_ref().map(|v| &v.0), "vfile": ver.as_ref().map(|v| v.1), "tag": if tag.ok { tag.stdout.trim() } else { "" },
               "clean": git(&["status", "--porcelain"]).stdout.trim().is_empty(), "icon": icon.map(|i| i.0), "icon_px": icon.and_then(|i| i.1), "remote": remote, "code_t": code_t,
               "ci": ci, "sign": store::sign_env(&p.path).into_iter().map(|(k, _)| k).collect::<Vec<_>>()})
    }).await.map_err(|e| e.to_string())
}

/// #128 Actions usage this month for the repo owner (user or org) via the billing usage report. Needs the token's `user`
/// scope (org: admin) → `{scope}` when missing. ponytail: no budget/spending-limit API for users → UI links the billing page.
#[tauri::command(async)]
pub(crate) fn actions_usage(st: St, pid: String, year: u32, month: u32) -> R<Value> {
    let p = st.project(&pid).ok_or("no such project")?;
    let (owner, _) = store::repo_of(&p.path).ok_or("not on GitHub")?;
    let me = owner.eq_ignore_ascii_case(&p.gh);
    let base = if me { format!("users/{owner}") } else { format!("organizations/{owner}") };
    let env = store::gh_env(&p.gh);
    let o = store::run("gh", &["api", &format!("{base}/settings/billing/usage?year={year}&month={month}")], None, &env);
    if !o.ok {
        let e = format!("{}{}", o.stdout, o.stderr);
        if e.contains("scope") || e.contains("404") || e.contains("403") { return Ok(json!({"owner": owner, "org": !me, "scope": true, "why": e.lines().last().unwrap_or("").trim()})); }
        return Err(e.trim().to_string());
    }
    let v: Value = serde_json::from_str(&o.stdout).unwrap_or_default();
    Ok(json!({"owner": owner, "org": !me, "plan": if me { store::run("gh", &["api", "user", "--jq", ".plan.name"], None, &env).stdout.trim().to_string() } else { String::new() },
              "u": actions_sum(&v)}))
}

/// usageItems → {min, sku: {name: minutes}, gross, net} for product "actions" (minutes rows only for min/sku).
pub(crate) fn actions_sum(v: &Value) -> Value {
    let (mut min, mut gross, mut net, mut sku) = (0.0, 0.0, 0.0, serde_json::Map::new());
    for i in v["usageItems"].as_array().into_iter().flatten().filter(|i| i["product"].as_str().is_some_and(|s| s.eq_ignore_ascii_case("actions"))) {
        gross += i["grossAmount"].as_f64().unwrap_or(0.0);
        net += i["netAmount"].as_f64().unwrap_or(0.0);
        if i["unitType"].as_str().is_some_and(|s| s.eq_ignore_ascii_case("minutes")) {
            let q = i["quantity"].as_f64().unwrap_or(0.0);
            min += q;
            let k = i["sku"].as_str().unwrap_or("?").trim_start_matches("Actions ").to_string();
            let e = sku.entry(k).or_insert(json!(0.0));
            *e = json!(e.as_f64().unwrap_or(0.0) + q);
        }
    }
    json!({"min": min, "sku": sku, "gross": gross, "net": net})
}

#[test]
pub(crate) fn actions_sum_adds_minutes_per_sku() {
    let v = json!({"usageItems": [
        {"product": "actions", "sku": "Actions Linux", "unitType": "Minutes", "quantity": 100.0, "grossAmount": 0.8, "netAmount": 0.0},
        {"product": "actions", "sku": "Actions Linux", "unitType": "Minutes", "quantity": 20.0, "grossAmount": 0.16, "netAmount": 0.0},
        {"product": "actions", "sku": "Actions macOS 3-core", "unitType": "Minutes", "quantity": 5.0, "grossAmount": 0.4, "netAmount": 0.4},
        {"product": "actions", "sku": "Actions storage", "unitType": "GigabyteHours", "quantity": 9.0, "grossAmount": 0.1, "netAmount": 0.1},
        {"product": "git_lfs", "sku": "LFS", "unitType": "Minutes", "quantity": 7.0, "grossAmount": 1.0, "netAmount": 1.0}]});
    let s = actions_sum(&v);
    assert_eq!(s["min"], 125.0);
    assert_eq!(s["sku"]["Linux"], 120.0);
    assert!((s["net"].as_f64().unwrap() - 0.5).abs() < 1e-9);
}

/// Page → the `ui` self-test tool's waiting call (claude::ui_tool).
#[tauri::command(async)]
pub(crate) fn ui_reply(id: u64, text: String) {
    let mut w = claude::UI_WAIT.lock().unwrap();
    if let Some(i) = w.iter().position(|(n, _)| *n == id) { let _ = w.remove(i).1.send(text); }
}

/// Release panel "Set version": swaps the version in every version file that exists (first `version` key/line only,
/// formatting kept). Cargo.lock follows on the next cargo build.
#[tauri::command(async)]
pub(crate) fn version_set(st: St, pid: String, v: String) -> R<Vec<String>> {
    if v.is_empty() || !v.chars().all(|c| c.is_ascii_alphanumeric() || ".-+".contains(c)) { return Err("bad version".into()); }
    let root = std::path::PathBuf::from(&st.project(&pid).ok_or("no such project")?.path);
    let mut done = vec![];
    for f in ["src-tauri/tauri.conf.json", "package.json", "Cargo.toml", "src-tauri/Cargo.toml", "pyproject.toml"] {
        let Ok(t) = std::fs::read_to_string(root.join(f)) else { continue };
        if let Some(n) = swap_version(&t, &v) { std::fs::write(root.join(f), n).map_err(|e| e.to_string())?; done.push(f.to_string()); }
    }
    if done.is_empty() { Err("no version found (tauri.conf.json / package.json / Cargo.toml / pyproject.toml)".into()) } else { Ok(done) }
}
/// json: first `"version": "x"`; toml: first line `version = "x"` (= [package] in practice). None = no version there.
pub(crate) fn swap_version(t: &str, v: &str) -> Option<String> {
    let at = t.find("\"version\"").or_else(|| t.split_inclusive('\n').scan(0, |o, l| { let s = *o; *o += l.len(); Some((s, l)) }) /* ≠ lines(): +1 was off by one per CRLF */
        .find(|(_, l)| l.starts_with("version") && l[7..].trim_start().starts_with('=')).map(|(s, _)| s))?;
    let q1 = at + t[at..].find(['=', ':'])? + 1;
    let q1 = q1 + t[q1..].find('"')? + 1;
    let q2 = q1 + t[q1..].find('"')?;
    Some(format!("{}{v}{}", &t[..q1], &t[q2..]))
}
#[cfg(test)]
#[test]
pub(crate) fn swap_version_works() {
    assert_eq!(swap_version("{\n  \"name\": \"a\",\n  \"version\": \"0.1.0\"\n}", "0.1.1").unwrap(), "{\n  \"name\": \"a\",\n  \"version\": \"0.1.1\"\n}");
    assert_eq!(swap_version("[package]\nname = \"x\"\nversion = \"0.1.0\"\n[dependencies]\nfoo = { version = \"1\" }", "0.2.0").unwrap(),
               "[package]\nname = \"x\"\nversion = \"0.2.0\"\n[dependencies]\nfoo = { version = \"1\" }");
    assert!(swap_version("[workspace]\nmembers = []", "1.0.0").is_none());
}
#[cfg(test)]
#[test]
pub(crate) fn png_px_reads_header() {
    let d = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
    assert_eq!(png_px(&d.join("icons/32x32.png")), 32);
    assert_eq!(png_px(&d.join("Cargo.toml")), 0);
}

/// Writes a new bundle ID into the config file it was found in (string swap keeps formatting).
#[tauri::command(async)]
pub(crate) fn bundle_id_set(st: St, pid: String, id: String) -> R<()> {
    let ok = id.split('.').count() >= 2 && id.split('.').all(|s| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-'));
    if !ok { return Err("use reverse-domain form: letters, digits, - and dots, like com.you.app".into()); }
    let cur = bundle_id(st.clone(), pid.clone())?;
    let (Some(old), Some(file)) = (cur["id"].as_str(), cur["file"].as_str()) else { return Err("no config with a bundle ID (tauri.conf.json identifier / capacitor appId / app.json)".into()) };
    let path = std::path::Path::new(&st.project(&pid).ok_or("no such project")?.path).join(file);
    let text = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
    std::fs::write(&path, text.replacen(&format!("\"{old}\""), &format!("\"{id}\""), 1)).map_err(|e| e.to_string())
}

/// Names of the repo's GitHub Actions secrets.
#[tauri::command(async)]
pub(crate) fn gh_secrets(st: St, pid: String) -> R<Vec<String>> {
    let p = st.project(&pid).ok_or("no such project")?;
    let v = store::gh_json(&["secret", "list", "--json", "name"], &p.gh, Some(&p.path));
    Ok(v.as_array().ok_or("gh couldn't list secrets (no repo / no access?)")?.iter().filter_map(|x| x["name"].as_str().map(String::from)).collect())
}

/// .env values of `keys` → repo secrets, via a temp dotenv file (no values on command lines), deleted right after.
#[tauri::command(async)]
pub(crate) fn gh_secrets_set(st: St, pid: String, keys: Vec<String>) -> R<usize> {
    let p = st.project(&pid).ok_or("no such project")?;
    let text = store::env_text(&std::path::Path::new(&p.path).join(".env")).unwrap_or_default();
    let vals: Vec<(String, String)> = store::env_parse(&text).into_iter().filter(|(k, v)| keys.contains(k) && !v.is_empty()).collect();
    if vals.is_empty() { return Err("none of those keys have a value in .env".into()); }
    let tmp = apple_dir(&pid)?.join("secrets.env");
    std::fs::write(&tmp, vals.iter().map(|(k, v)| format!("{k}={v}\n")).collect::<String>()).map_err(|e| e.to_string())?;
    let o = store::run("gh", &["secret", "set", "-f", &tmp.to_string_lossy()], Some(&p.path), &store::gh_env(&p.gh));
    let _ = std::fs::remove_file(&tmp);
    if o.ok { Ok(vals.len()) } else { Err(o.stderr.trim().to_string()) }
}

// ---- code view ----

// ---- cloud building: which provider's computers a project's workflow names ----

/// (id, [Linux, Windows, macOS] labels, "" = not offered: that platform goes to GitHub; only for organizations)
const RUNNERS: [(&str, [&str; 3], bool); 7] = [
    ("github", ["ubuntu-latest", "windows-latest", "macos-latest"], false),
    ("blacksmith", ["blacksmith-2vcpu-ubuntu-2404", "blacksmith-2vcpu-windows-2025", "blacksmith-6vcpu-macos-latest"], true),
    ("namespace", ["nscloud-ubuntu-24.04-amd64-2x4", "nscloud-windows-2022-amd64-2x4", "nscloud-macos-tahoe-arm64-6x14"], false),
    ("depot", ["depot-ubuntu-24.04", "depot-windows-2025", "depot-macos-latest"], true),
    ("warpbuild", ["warp-ubuntu-latest-x64-2x", "warp-windows-2025-x64-4x", "warp-macos-26-arm64-6x"], false),
    ("avrea", ["avrea-ubuntu-latest", "", ""], true),
    ("ubicloud", ["ubicloud-standard-2", "", ""], false),
];

/// The workflow text with its runner labels moved to provider `to` → (text, how many changed). Every mention moves, so a
/// condition like `matrix.os == 'macos-latest'` still fits. GitHub's odd sizes and architectures (-arm, -large) stay, and
/// what is on GitHub already keeps its exact version there.
fn runner_swap(text: &str, to: &[&str; 3]) -> (String, usize) {
    let known: Vec<(usize, &str)> = RUNNERS.iter().skip(1).flat_map(|r| r.1.iter().copied().enumerate()).filter(|(_, l)| !l.is_empty()).collect();
    let alt = known.iter().map(|(_, l)| regex::escape(l)).collect::<Vec<_>>().join("|");
    let re = regex::Regex::new(&format!(r"(^|[^\w.-])({alt}|ubuntu-(?:latest|\d\d\.\d\d)|windows-(?:latest|20\d\d)|macos-(?:latest|\d\d))([\w.-]*)")).unwrap();
    let mut n = 0;
    let mut out = text.to_string();
    for _ in 0..2 { // two labels with one character between them share it
        out = re.replace_all(&out, |c: &regex::Captures| {
            let own = known.iter().find(|(_, k)| *k == &c[2]);
            let os = own.map_or(match &c[2][..1] { "u" => 0, "w" => 1, _ => 2 }, |(i, _)| *i);
            let new = if to[os].is_empty() { RUNNERS[0].1[os] } else { to[os] };
            if !c[3].is_empty() || new == &c[2] || own.is_none() && new == RUNNERS[0].1[os] { return c[0].to_string(); }
            n += 1;
            format!("{}{new}", &c[1])
        }).into_owned();
    }
    (out, n)
}

/// The provider of the project's workflow jobs; `to` moves them there (the files change, nothing is committed).
#[tauri::command(async)]
pub(crate) fn ci_runner(st: St, pid: String, to: Option<String>) -> R<Value> {
    let p = st.project(&pid).ok_or("no such project")?;
    let dir = std::path::Path::new(&p.path).join(".github/workflows");
    let mut files: Vec<(std::path::PathBuf, String)> = std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path())
        .filter(|f| f.extension().is_some_and(|x| x == "yml" || x == "yaml"))
        .filter_map(|f| std::fs::read_to_string(&f).ok().map(|t| (f, t))).collect();
    let mut changed = 0;
    if let Some(to) = to {
        let r = RUNNERS.iter().find(|r| r.0 == to).ok_or("unknown provider")?;
        if r.2 { // GitHub says whose repo it is; unreadable → not blocked
            if let Some((owner, _)) = store::repo_of(&p.path) {
                if store::gh_json(&["api", &format!("users/{owner}")], &p.gh, None)["type"] == "User" {
                    return Err(format!("This provider only works in GitHub organizations, and {owner} is a personal account. Move the repo to an organization first (on GitHub: Settings, Transfer ownership)."));
                }
            }
        }
        for (f, t) in files.iter_mut() {
            let (new, n) = runner_swap(t, &r.1);
            if n > 0 { store::write_atomic(f, new.as_bytes()).map_err(|e| e.to_string())?; *t = new; changed += n; }
        }
    }
    let all: String = files.iter().map(|(_, t)| t.as_str()).collect::<Vec<_>>().join("\n");
    let now = RUNNERS.iter().skip(1).find(|r| r.1.iter().any(|l| !l.is_empty() && all.contains(l))).map_or("github", |r| r.0);
    Ok(json!({"files": files.len(), "now": now, "changed": changed}))
}

#[test]
fn runner_labels_move_and_come_back() {
    let wf = "os: [windows-latest, macos-latest,ubuntu-22.04]\nif: matrix.os == 'macos-latest'\ntarget: x86_64-pc-windows-msvc\nruns-on: ubuntu-24.04-arm\nname: app-windows-latest\r\n";
    let of = |id: &str| RUNNERS.iter().find(|r| r.0 == id).unwrap().1;
    let (b, n) = runner_swap(wf, &of("blacksmith"));
    assert_eq!(n, 4);
    assert_eq!(b, "os: [blacksmith-2vcpu-windows-2025, blacksmith-6vcpu-macos-latest,blacksmith-2vcpu-ubuntu-2404]\nif: matrix.os == 'blacksmith-6vcpu-macos-latest'\ntarget: x86_64-pc-windows-msvc\nruns-on: ubuntu-24.04-arm\nname: app-windows-latest\r\n");
    let (u, _) = runner_swap(&b, &of("ubicloud"));
    assert!(u.contains("ubicloud-standard-2") && u.contains("[windows-latest, macos-latest,") && !u.contains("blacksmith"), "Linux only: the rest goes to GitHub");
    let (g, n) = runner_swap(&b, &of("github"));
    assert!(n == 4 && g.contains("os: [windows-latest, macos-latest,ubuntu-latest]") && !g.contains("blacksmith"), "{g}");
    assert_eq!(runner_swap(wf, &of("github")), (wf.to_string(), 0), "a pinned version stays");
    for r in &RUNNERS[1..] { let (t, _) = runner_swap(&runner_swap(wf, &r.1).0, &of("github")); for l in r.1 { assert!(l.is_empty() || !t.contains(l), "{}: {t}", r.0); } }
}
