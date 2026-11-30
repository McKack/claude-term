//! Commands: settings, catalog, accounts, gcloud, gh, network Mac, folders, Claude settings.
use crate::*;

#[tauri::command]
pub(crate) async fn settings(st: St<'_>) -> R<Value> {
    if st.cfg.lock().unwrap().catalog.is_empty() {
        refresh_catalog(st.clone()).await?;
    }
    let gh = tauri::async_runtime::spawn_blocking(store::gh_users).await.map_err(|e| e.to_string())?;
    let cfg = st.cfg.lock().unwrap();
    Ok(json!({"catalog": cfg.catalog, "off": cfg.off, "gh_users": gh}))
}

#[tauri::command]
pub(crate) async fn refresh_catalog(st: St<'_>) -> R<Value> {
    let dir = st.plugin_dir.clone();
    let (paths, old) = { let c = st.cfg.lock().unwrap(); (c.projects.iter().map(|p| p.path.clone()).collect::<Vec<_>>(), c.catalog.clone()) };
    let items = tauri::async_runtime::spawn_blocking(move || store::catalog(&dir, &paths, &old)).await.map_err(|e| e.to_string())?;
    let mut cfg = st.cfg.lock().unwrap();
    cfg.catalog = items;
    store::save(&cfg);
    Ok(json!(cfg.catalog))
}

/// #213 Extensions › Find: search skills.sh (skills) | MCP registry (servers). Raw JSON → UI maps it.
#[tauri::command]
pub(crate) async fn ext_find(kind: String, q: String) -> R<Value> {
    let u = if kind == "skill" { "https://skills.sh/api/search?limit=20&q=" } else { "https://registry.modelcontextprotocol.io/v0/servers?limit=30&search=" };
    let url = format!("{u}{}", q.bytes().map(|c| if c.is_ascii_alphanumeric() || b"-_.".contains(&c) { (c as char).to_string() } else { format!("%{c:02X}") }).collect::<String>());
    tauri::async_runtime::spawn_blocking(move || ureq::get(&url).call().map_err(|e| e.to_string())?.into_string().map_err(|e| e.to_string()))
        .await.map_err(|e| e.to_string())?
        .and_then(|s| serde_json::from_str(&s).map_err(|e| e.to_string()))
}

/// Skills installed from their source follow it: the skills CLI re-fetches every global skill that changed upstream.
#[tauri::command]
pub(crate) async fn ext_update() -> R<()> {
    let home = dirs::home_dir().unwrap_or_default().to_string_lossy().to_string();
    tauri::async_runtime::spawn_blocking(move || {
        let o = store::run("npx", &["-y", "skills", "update", "-g", "-y"], Some(&home), &[]);
        if o.ok { Ok(()) } else { Err(o.stderr.chars().rev().take(300).collect::<Vec<_>>().into_iter().rev().collect()) }
    }).await.map_err(|e| e.to_string())?
}

/// #213 install user-wide. skill: a = "owner/repo", b = skill id → `npx skills add` (Claude Code only, copied ∵ Windows
/// symlinks need admin). mcp: a = name, b = http(s) url (remote) | npm package (stdio via npx). Names from the web → validated.
#[tauri::command]
pub(crate) async fn ext_add(kind: String, a: String, b: String) -> R<()> {
    let ok = regex::Regex::new(r"^@?[A-Za-z0-9_][A-Za-z0-9_./:@-]*$").unwrap();
    if !ok.is_match(&a) || !(ok.is_match(&b) || b.starts_with("https://") && !b.contains(char::is_whitespace)) { return Err("odd name, not installing".into()); }
    let home = dirs::home_dir().unwrap_or_default().to_string_lossy().to_string();
    tauri::async_runtime::spawn_blocking(move || {
        let o = if kind == "skill" {
            store::run("npx", &["-y", "skills", "add", &a, "-s", &b, "-g", "-a", "claude-code", "--copy", "-y"], Some(&home), &[])
        } else {
            let name = a.rsplit('/').next().unwrap_or(&a).to_string(); // registry names are reverse-DNS "io.github.x/name"
            if b.starts_with("http") { store::run("claude", &["mcp", "add", "-s", "user", "--transport", "http", &name, &b], Some(&home), &[]) }
            else { // Windows: npx is a .cmd shim → cmd /c (what `claude mcp add` itself asks for)
                let mut c = vec!["mcp", "add", "-s", "user", &name, "--"];
                if cfg!(windows) { c.extend(["cmd", "/c"]); }
                c.extend(["npx", "-y", &b]);
                store::run("claude", &c, Some(&home), &[]) }
        };
        if o.ok { return Ok(()); }
        // CLI spinners → strip ANSI, keep the tail (the actual error is last)
        let t = regex::Regex::new(r"\x1b\[[0-9;?]*[A-Za-z]").unwrap().replace_all(&format!("{}{}", o.stdout, o.stderr), "").trim().to_string();
        let c: Vec<char> = t.chars().collect();
        Err(c[c.len().saturating_sub(300)..].iter().collect())
    }).await.map_err(|e| e.to_string())?
}

/// scope: "global", an account id (defaults for new projects) or "project:<id>".
#[tauri::command]
pub(crate) fn set_off(st: St, item: String, off: bool, scope: String) {
    let quiet = item.starts_with("ghorg:"); // a repo-list preference: no session needs it
    let mut cfg = st.cfg.lock().unwrap();
    let list = if scope == "global" {
        Some(&mut cfg.off)
    } else if let Some(pid) = scope.strip_prefix("project:") {
        cfg.projects.iter_mut().find(|p| p.id == pid).map(|p| &mut p.off)
    } else {
        cfg.accounts.iter_mut().find(|a| a.id == scope).map(|a| &mut a.off)
    };
    if let Some(l) = list {
        l.retain(|i| i != &item);
        if off {
            l.push(item);
        }
    }
    store::save(&cfg);
    if quiet { return; }
    let live = st.live.lock().unwrap();
    for (pid, l) in live.iter() {
        if scope == "global" || scope == format!("project:{pid}") {
            l.inbox.front(vec![Input::Reconnect]);
        }
    }
}

/// The picker's result: exactly these connections/skills for a project (`project:<id>`) or an account's new projects.
#[tauri::command]
pub(crate) fn set_items(st: St, scope: String, items: Vec<String>) {
    let mut cfg = st.cfg.lock().unwrap();
    if let Some(pid) = scope.strip_prefix("project:") {
        if let Some(p) = cfg.projects.iter_mut().find(|p| p.id == pid) {
            p.on = Some(items);
        }
        if let Some(l) = st.live.lock().unwrap().get(pid) {
            l.inbox.front(vec![Input::Reconnect]);
        }
    } else if let Some(a) = cfg.accounts.iter_mut().find(|a| a.id == scope) {
        a.on = Some(items);
    }
    store::save(&cfg);
}

#[tauri::command]
pub(crate) fn update_account(st: St, id: String, changes: Value) {
    let mut cfg = st.cfg.lock().unwrap();
    if let Some(a) = cfg.accounts.iter_mut().find(|a| a.id == id) {
        let mut v = json!(a);
        for (k, val) in changes.as_object().cloned().unwrap_or_default() {
            if ["nick", "limits", "relay", "model", "effort", "min_score"].contains(&k.as_str()) {
                v[k] = val;
            }
        }
        if let Ok(n) = serde_json::from_value(v) {
            *a = n;
        }
    }
    store::save(&cfg);
    // a new model or effort only reaches running sessions on (re)connect, so restart those on this account
    if changes.get("model").is_some() || changes.get("effort").is_some() {
        let pids: Vec<String> = cfg.projects.iter().filter(|p| p.account == id).map(|p| p.id.clone()).collect();
        for (pid, l) in st.live.lock().unwrap().iter() { if pids.contains(pid) { l.inbox.front(vec![claude::Input::Reconnect]); } }
    }
}

/// Drag on the AI accounts page: the new order, which is also the priority inside each relay.
#[tauri::command]
pub(crate) fn order_accounts(st: St, ids: Vec<String>) {
    let mut cfg = st.cfg.lock().unwrap();
    cfg.accounts.sort_by_key(|a| ids.iter().position(|i| *i == a.id).unwrap_or(usize::MAX));
    store::save(&cfg);
}

#[tauri::command]
pub(crate) fn set_default_account(st: St, id: String) {
    let mut cfg = st.cfg.lock().unwrap();
    cfg.default_account = id;
    store::save(&cfg);
}

#[tauri::command]
pub(crate) async fn claude_login(app: AppHandle, st: St<'_>, nick: String) -> R<Value> {
    let a2 = app.clone();
    let token = tauri::async_runtime::spawn_blocking(move || {
        store::setup_token(|url| emit(&a2, "login_url", json!({"url": url})))
    }).await.map_err(|e| e.to_string())??;
    claude_add_token(st, nick, token, None, None, None, None)
}

#[tauri::command(async)]
pub(crate) fn claude_add_token(st: St, nick: String, token: String, base_url: Option<String>, provider: Option<String>, model: Option<String>, api: Option<String>) -> R<Value> {
    let (base, api, model) = (base_url.unwrap_or_default(), api.unwrap_or_default(), model.unwrap_or_default());
    if provider.as_deref() == Some("opencode") {
        // OpenCode's free model needs no key
    } else if !base.is_empty() {
        // local servers (Ollama, LM Studio…) take any key
        if !base.trim().starts_with("http") || token.trim().is_empty() && !base.contains("://localhost") && !base.contains("://127.0.0.1") {
            return Err("Needs an http(s) base URL and an API key.".into());
        }
    } else if !store::token_ok(&token) && !store::api_key_ok(&token) {
        return Err("That doesn't look like a token from `claude setup-token` (sk-ant-oat…) or a Claude Console API key (sk-ant-api…).".into());
    }
    let mut cfg = st.cfg.lock().unwrap();
    let a = store::add_account(&mut cfg, &nick, if token.trim().is_empty() { "none" } else { &token }, &base, &provider.unwrap_or_default(), &model, &api);
    store::save(&cfg);
    Ok(json!(a))
}

#[tauri::command(async)]
pub(crate) fn claude_remove(st: St, id: String) {
    let mut cfg = st.cfg.lock().unwrap();
    let pids: Vec<String> = cfg.projects.iter().filter(|p| p.account == id).map(|p| p.id.clone()).collect();
    store::remove_account(&mut cfg, &id);
    store::save(&cfg);
    drop(cfg);
    // their sessions kept running on the removed account's token until some later reconnect
    for (pid, l) in st.live.lock().unwrap().iter() { if pids.contains(pid) { l.inbox.front(vec![claude::Input::Reconnect]); } }
}

#[tauri::command]
pub(crate) fn set_notify(st: St, notify: Value) {
    let mut cfg = st.cfg.lock().unwrap();
    if let Ok(n) = serde_json::from_value(notify) {
        cfg.notify = n;
    }
    store::save(&cfg);
}

#[tauri::command(async)]
pub(crate) fn test_notify(app: AppHandle, st: St) {
    claude::notify(&app, &st, "", "Clauracle", "Notifications work.");
}

#[tauri::command(async)]
pub(crate) fn os_perms() -> bool { store::perms_probe() }

#[tauri::command(async)]
pub(crate) fn deps() -> Value { store::deps() }

#[tauri::command]
pub(crate) async fn install(what: String) -> R<()> {
    tauri::async_runtime::spawn_blocking(move || match what.as_str() {
        "gh" => store::install_gh(), "gcloud" => store::install_gcloud(), _ => store::install_claude() })
        .await.map_err(|e| e.to_string())?
}

/// #167 one-click fix for what UI missOf() spotted in a tool result. Names come from tool output → validated, never a shell.
#[tauri::command]
pub(crate) async fn fix_missing(st: St<'_>, pid: String, kind: String, name: String, feat: Option<String>, pkg: Option<String>) -> R<()> {
    let dir = st.project(&pid).ok_or("no such project")?.path;
    let ok = regex::Regex::new(r"^@?[A-Za-z0-9_][A-Za-z0-9_./-]*$").unwrap();
    if [Some(&name), feat.as_ref(), pkg.as_ref()].into_iter().flatten().any(|s| !ok.is_match(s)) { return Err("odd name, not installing".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        let o = match kind.as_str() {
            "cargo" => { // root crate or a Tauri app's src-tauri
                let m = ["Cargo.toml", "src-tauri/Cargo.toml"].iter().map(|f| std::path::Path::new(&dir).join(f)).find(|f| f.exists()).ok_or("no Cargo.toml")?;
                store::run("cargo", &["add", &name, "--features", feat.as_deref().unwrap_or_default(), "--manifest-path", &m.to_string_lossy()], Some(&dir), &[])
            }
            "npm" => store::run("npm", &["install", &name], Some(&dir), &[]),
            "pip" => store::run(if cfg!(windows) { "python" } else { "python3" }, &["-m", "pip", "install", &name], Some(&dir), &[]),
            "tool" => match name.as_str() {
                "gh" => return store::install_gh(), "gcloud" => return store::install_gcloud(), "claude" => return store::install_claude(),
                _ => { let p = pkg.ok_or("no package known")?;
                    if cfg!(windows) { store::run("winget", &["install", "-e", "--id", &p, "--accept-package-agreements", "--accept-source-agreements"], None, &[]) }
                    else if cfg!(target_os = "macos") { store::run("brew", &["install", &p], None, &[]) }
                    else { return Err(format!("install {name} with your package manager")) } } // ponytail: apt needs sudo
            },
            _ => return Err("unknown kind".into()),
        };
        if o.ok { Ok(()) } else { Err(format!("{}{}", o.stderr.trim(), o.stdout.lines().last().unwrap_or_default())) }
    }).await.map_err(|e| e.to_string())?
}

// ---- Google Cloud ----

/// Everything the Cloud tab shows, fetched in parallel (each gcloud call takes a second or two).
#[tauri::command]
pub(crate) async fn gcloud_info(st: St<'_>, pid: String) -> R<Value> {
    let p = st.project(&pid).ok_or("no such project")?;
    if store::which("gcloud").is_none() {
        return Ok(json!({"installed": false}));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let (a, g) = (p.gaccount.as_str(), p.gcp.as_str());
        let r = |x: Result<Value, String>| x.unwrap_or_else(|e| json!({"error": e}));
        std::thread::scope(|s| {
            let accounts = s.spawn(|| r(store::gcloud(&["auth", "list"], "", "")));
            let projects = s.spawn(|| r(store::gcloud(&["projects", "list"], a, "")));
            let billing = s.spawn(|| r(store::gcloud(&["billing", "accounts", "list"], a, "")));
            let (apis, linked) = if g.is_empty() { (Value::Null, Value::Null) } else {
                let apis = s.spawn(|| r(store::gcloud(&["services", "list", "--enabled"], a, g)));
                let linked = r(store::gcloud(&["billing", "projects", "describe", g], a, ""));
                (apis.join().unwrap_or_default(), linked)
            };
            json!({"installed": true, "accounts": accounts.join().unwrap_or_default(),
                   "projects": projects.join().unwrap_or_default(), "billing": billing.join().unwrap_or_default(),
                   "apis": apis, "linked": linked})
        })
    }).await.map_err(|e| e.to_string())
}

/// gcloud's browser sign-in; the new account joins `gcloud auth list` (gcloud keeps the credentials).
#[tauri::command]
pub(crate) async fn gcloud_login() -> R<()> {
    tauri::async_runtime::spawn_blocking(|| {
        let o = store::run("gcloud", &["auth", "login", "--brief", "--update-adc=false"], None, &[]);
        if o.ok { Ok(()) } else { Err(o.stderr.trim().lines().last().unwrap_or("sign-in failed").to_string()) }
    }).await.map_err(|e| e.to_string())?
}

/// Signed-in Google accounts for the Accounts page (no project needed); null when gcloud is missing.
#[tauri::command]
pub(crate) async fn gcloud_accounts() -> R<Value> {
    if store::which("gcloud").is_none() { return Ok(Value::Null); }
    tauri::async_runtime::spawn_blocking(|| store::gcloud(&["auth", "list"], "", "")).await.map_err(|e| e.to_string())?
}

/// Project actions: create a Cloud project, switch an API on/off, link billing.
#[tauri::command]
pub(crate) async fn gcloud_do(st: St<'_>, pid: String, action: String, arg: String, on: Option<bool>) -> R<Value> {
    let p = st.project(&pid).ok_or("no such project")?;
    let (a, g) = (p.gaccount.clone(), p.gcp.clone());
    tauri::async_runtime::spawn_blocking(move || match action.as_str() {
        "create" => store::gcloud(&["projects", "create", &arg, &format!("--name={arg}")], &a, ""),
        "api" => store::gcloud(&["services", if on.unwrap_or(true) { "enable" } else { "disable" }, &arg], &a, &g),
        "billing" => store::gcloud(&["billing", "projects", "link", &g, &format!("--billing-account={arg}")], &a, ""),
        _ => Err("unknown action".into()),
    }).await.map_err(|e| e.to_string())?
}

// ---- GitHub ----

#[tauri::command]
pub(crate) async fn gh_login(app: AppHandle, scopes: Option<String>) -> R<bool> { // #128 scopes e.g. "user" → re-login adds them
    store::forget_gh_users();
    tauri::async_runtime::spawn_blocking(move || {
        use std::io::BufRead;
        let gh = store::which("gh").ok_or("gh isn't installed")?;
        let mut child = store::command(&gh)
            .args(["auth", "login", "--web", "-h", "github.com", "-p", "https", "--skip-ssh-key"]).args(scopes.iter().flat_map(|s| ["-s", s.as_str()]))
            .env("GH_BROWSER", "echo").env("BROWSER", "echo")
            .stdin(std::process::Stdio::piped()).stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::piped())
            .spawn().map_err(|e| e.to_string())?;
        // without a terminal gh prints the one-time code and polls
        let re = regex::Regex::new(r"one-time code: (\w{4}-\w{4})").unwrap();
        for out in [child.stderr.take().map(|o| Box::new(o) as Box<dyn std::io::Read + Send>),
                    child.stdout.take().map(|o| Box::new(o) as Box<dyn std::io::Read + Send>)].into_iter().flatten() {
            let (app, re) = (app.clone(), re.clone());
            std::thread::spawn(move || {
                for l in std::io::BufReader::new(out).lines().map_while(Result::ok) {
                    if let Some(c) = re.captures(&l) {
                        emit(&app, "gh_code", json!({"code": &c[1], "url": "https://github.com/login/device"}));
                    }
                }
            });
        }
        let ok = child.wait().map(|s| s.success()).unwrap_or(false);
        store::forget_gh_users(); // again ∵ a gh_users() during the login re-cached the old list
        Ok(ok)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn gh_logout(user: String) -> bool {
    store::forget_gh_users();
    let ok = tauri::async_runtime::spawn_blocking(move || store::run("gh", &["auth", "logout", "-h", "github.com", "-u", &user], None, &[]).ok)
        .await.unwrap_or(false);
    store::forget_gh_users(); // again: see gh_login
    ok
}

#[tauri::command]
pub(crate) fn set_update_every(st: St, hours: u32) {
    let mut cfg = st.cfg.lock().unwrap();
    cfg.update_every = Some(hours);
    store::save(&cfg);
}

#[tauri::command]
pub(crate) fn set_ci_builds(st: St, on: bool) {
    let mut cfg = st.cfg.lock().unwrap();
    cfg.ci_builds = on;
    store::save(&cfg);
}

#[tauri::command]
pub(crate) fn set_mac(st: St, mac: store::NetMac) {
    let mut cfg = st.cfg.lock().unwrap();
    cfg.mac = mac;
    store::save(&cfg);
}

/// #148 install Mac build deps over SSH; progress lines → event `mac_setup` {line}; returns ok.
#[tauri::command]
pub(crate) async fn mac_setup(app: AppHandle, mac: store::NetMac) -> bool {
    tauri::async_runtime::spawn_blocking(move || store::mac_setup(&mac, |l| emit(&app, "mac_setup", json!({"line": l})))).await.unwrap_or(false)
}

/// #160 Set up SSH: key + authorized_keys via password once, then save cfg.mac (dir kept).
#[tauri::command]
pub(crate) async fn mac_key(st: St<'_>, mac: store::NetMac, pw: String) -> Result<(), String> {
    let m = mac.clone();
    tauri::async_runtime::spawn_blocking(move || store::mac_key_setup(&m, &pw)).await.map_err(|e| e.to_string())??;
    let mut cfg = st.cfg.lock().unwrap();
    cfg.mac = mac;
    store::save(&cfg);
    Ok(())
}

#[tauri::command]
pub(crate) async fn mac_xcode(mac: store::NetMac) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || store::mac_xcode(&mac)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn mac_test(mac: store::NetMac) -> serde_json::Value {
    tauri::async_runtime::spawn_blocking(move || store::mac_test(&mac)).await.unwrap_or_default()
}

#[tauri::command]
pub(crate) fn set_projects_dir(st: St, dir: String) {
    let mut cfg = st.cfg.lock().unwrap();
    cfg.projects_dir = dir;
    store::save(&cfg);
}

/// #35: where a folder belongs under the projects root (<owner>/<repo> or local/<name>).
#[tauri::command(async)]
pub(crate) fn place_of(st: St, path: String) -> String {
    let root = store::projects_root(&st.cfg.lock().unwrap());
    store::place_of(&root, &path).to_string_lossy().into()
}

/// #35/#36: projects found under `dir` ("" = projects root): path, where it belongs, and its project id if added.
#[tauri::command(async)]
pub(crate) fn scan_folder(st: St, dir: String) -> Vec<Value> {
    let root = store::projects_root(&st.cfg.lock().unwrap());
    let base = if dir.trim().is_empty() { root.clone() } else { std::path::PathBuf::from(dir.trim()) };
    let ps: Vec<(String, String)> = st.cfg.lock().unwrap().projects.iter().map(|p| (p.id.clone(), p.path.clone())).collect();
    store::scan_projects(&base).into_iter().map(|d| {
        let s = d.to_string_lossy().to_string();
        let t = store::place_of(&root, &s);
        let pid = ps.iter().find(|(_, p)| store::same_path(std::path::Path::new(p), &d)).map(|x| x.0.clone());
        json!({"path": s, "name": d.file_name().map(|n| n.to_string_lossy().to_string()), "target": t.to_string_lossy(), "placed": store::same_path(&t, &d), "project": pid})
    }).collect()
}

/// #35: move a folder; if it's a project: refused mid-turn, its session is closed first (Windows locks a running cwd),
/// path updated after. The page reopens it.
#[tauri::command]
pub(crate) async fn move_folder(st: St<'_>, from: String, to: String) -> R<String> {
    let pid = st.cfg.lock().unwrap().projects.iter().find(|p| store::same_path(std::path::Path::new(&p.path), std::path::Path::new(&from))).map(|p| (p.id.clone(), p.working));
    if let Some((pid, working)) = &pid {
        if *working { return Err("a turn is running in this project: move it when it's idle".into()); }
        if let Some(l) = st.live.lock().unwrap().remove(pid) { l.inbox.front(vec![Input::Reconnect]); } // loop ends (like remove_project)
        claude::stop_run(pid);
        tokio::time::sleep(std::time::Duration::from_millis(1500)).await; // child exits, releases the folder
    }
    let (f, t) = (std::path::PathBuf::from(&from), std::path::PathBuf::from(&to));
    let dep = t.parent().is_some_and(|p| p.file_name().is_some_and(|n| n == "dependencies"));
    let (f2, t2) = (f.clone(), t.clone());
    tauri::async_runtime::spawn_blocking(move || store::move_dir(&f2, &t2)).await.map_err(|e| e.to_string())??;
    // #51 SDKs: link left at the old path ∵ PATH/JAVA_HOME/ANDROID_HOME point there. Windows junction = no admin needed
    if dep {
        #[cfg(windows)] { let _ = store::run("cmd", &["/c", "mklink", "/J", &from, &to], None, &[]); }
        #[cfg(unix)] { let _ = std::os::unix::fs::symlink(&t, &f); }
    }
    if let Some((pid, _)) = pid { st.with_project(&pid, |p| p.path = to.clone()); }
    Ok(to)
}

/// A new, local-only project: <root>/local/<name> (publish it to GitHub later from the GitHub tab).
#[tauri::command(async)]
pub(crate) fn new_local(st: St, name: String) -> R<Value> {
    let name = name.trim();
    if name.is_empty() || name.contains(['/', '\\', ':']) || name.starts_with('.') {
        return Err("Use a plain folder name".into());
    }
    let mut cfg = st.cfg.lock().unwrap();
    let dir = store::projects_root(&cfg).join("local").join(name);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let p = store::new_project(&mut cfg, &dir.to_string_lossy(), None, None);
    store::save(&cfg);
    Ok(json!(p))
}

#[tauri::command]
pub(crate) async fn gh_info(st: St<'_>, pid: String) -> R<Value> {
    let p = st.project(&pid).ok_or("no such project")?;
    tauri::async_runtime::spawn_blocking(move || {
        let f = "number,title,url,author";
        json!({"repo": store::gh_json(&["repo", "view", "--json", "nameWithOwner,url"], &p.gh, Some(&p.path)),
               "git": store::git_do(&p.path, &p.gh, "status", "").unwrap_or_default(),
               "builds": store::builds(&p.path),
               "release": store::gh_json(&["release", "view", "--json", "tagName,url,publishedAt,assets"], &p.gh, Some(&p.path)),
               "prs": store::gh_json(&["pr", "list", "--json", f], &p.gh, Some(&p.path)),
               "issues": store::gh_json(&["issue", "list", "--search", "-label:clauracle", "--json", f], &p.gh, Some(&p.path)), // clauracle ones = the task list
               "remote": store::repo_of(&p.path).is_some(), "users": store::gh_users()})
    }).await.map_err(|e| e.to_string())
}

/// Local project → new GitHub repo; the project then runs as that gh account.
#[tauri::command]
pub(crate) async fn publish_repo(st: St<'_>, pid: String, user: String, name: String, private: bool) -> R<String> {
    let p = st.project(&pid).ok_or("no such project")?;
    let u = user.clone();
    let url = tauri::async_runtime::spawn_blocking(move || store::publish(&p.path, &u, &name, private))
        .await.map_err(|e| e.to_string())??;
    let who = detect(&st, st.project(&pid).ok_or("no such project")?.path).await;
    let mut cfg = st.cfg.lock().unwrap();
    if let Some(p) = cfg.projects.iter_mut().find(|p| p.id == pid) {
        p.gh = user;
    }
    mark(&mut cfg, &pid, who.as_ref());
    store::save(&cfg);
    Ok(url)
}

/// Team view, polled by the page: open `clauracle` issues + other people's PRs touching my files.
#[tauri::command]
pub(crate) async fn team(st: St<'_>, pid: String) -> R<Value> {
    let p = st.project(&pid).ok_or("no such project")?;
    tauri::async_runtime::spawn_blocking(move || {
        if store::repo_of(&p.path).is_none() {
            return json!({"repo": false});
        }
        let (tasks, conflicts) = std::thread::scope(|s| {
            let t = s.spawn(|| store::tasks(&p.path, &p.gh));
            (t.join().unwrap_or_default(), store::conflicts(&p.path, &p.gh))
        });
        json!({"repo": true, "me": p.gh, "tasks": tasks, "conflicts": conflicts})
    }).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) async fn git_do(st: St<'_>, pid: String, action: String, arg: String) -> R<Value> {
    let p = st.project(&pid).ok_or("no such project")?;
    tauri::async_runtime::spawn_blocking(move || store::git_do(&p.path, &p.gh, &action, &arg)).await.map_err(|e| e.to_string())?
}

/// In-app browser: one child webview "web" laid over the Browser tab's placeholder. Profile dir ~/.clauracle/browser,
/// shared by all projects ∴ logins persist + are shared. rect None → hide. nav → load url (else only move/resize).
/// No IPC for it: capabilities need `remote.urls` for external pages. Its navigations → event `weburl` (address bar).
#[tauri::command(async)]
pub(crate) fn web_view(app: AppHandle, url: String, rect: Option<[f64; 4]>, zoom: f64, nav: bool) -> R<()> {
    use tauri::{LogicalPosition as P, LogicalSize as Z};
    let e = |e: tauri::Error| e.to_string();
    // one call at a time: a resize while the first call still creates the view must not create a second one
    static ONE: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _one = ONE.lock().unwrap_or_else(|p| p.into_inner());
    let wv = app.get_webview("web");
    let Some([x, y, w, h]) = rect else { return wv.map_or(Ok(()), |v| v.hide().map_err(e)) };
    let u: tauri::Url = url.parse().map_err(|_| "bad address")?;
    if !matches!(u.scheme(), "http" | "https") { return Err("http(s) links only".into()); }
    let v = match wv {
        Some(v) => {
            v.set_position(P::new(x, y)).map_err(e)?;
            v.set_size(Z::new(w, h)).map_err(e)?;
            if nav { v.navigate(u).map_err(e)?; }
            v
        }
        None => {
            let a = app.clone();
            let b = tauri::webview::WebviewBuilder::new("web", tauri::WebviewUrl::External(u))
                .data_directory(dirs::home_dir().unwrap_or_default().join(".clauracle/browser"))
                .on_navigation(move |u| { emit(&a, "weburl", json!(u.as_str())); true });
            app.get_window("main").ok_or("no main window")?.add_child(b, P::new(x, y), Z::new(w, h)).map_err(e)?
        }
    };
    v.set_zoom(zoom).map_err(e)?;
    v.show().map_err(e)
}

/// Claude settings file: scope user = ~/.claude/settings.json, project/local = <proj>/.claude/settings(.local).json.
pub(crate) fn cs_file(st: &St, scope: &str, pid: &str) -> R<std::path::PathBuf> {
    let dir = |p: &str| std::path::PathBuf::from(p).join(".claude");
    if let Some(id) = scope.strip_prefix("account:") {
        if !st.cfg.lock().unwrap().accounts.iter().any(|a| a.id == id) { return Err("no such account".into()); }
        return store::account_settings(id).ok_or_else(|| "bad account id".into());
    }
    Ok(match scope {
        "user" => dirs::home_dir().ok_or("no home")?.join(".claude"),
        "project" | "local" => dir(&st.project(pid).ok_or("no such project")?.path),
        _ => return Err("bad scope".into()),
    }.join(if scope == "local" { "settings.local.json" } else { "settings.json" }))
}

/// Settings editor: read → {path, text, json}; missing file = {}. Unparsable → json null + raw text (editor shows raw, never overwrites silently).
#[tauri::command]
pub(crate) fn claude_settings(st: St, scope: String, pid: String) -> R<Value> {
    let f = cs_file(&st, &scope, &pid)?;
    let txt = std::fs::read_to_string(&f).unwrap_or_else(|_| "{}".into());
    let v: Option<Value> = serde_json::from_str(txt.trim_start_matches('\u{feff}')).ok().filter(Value::is_object);
    Ok(json!({"path": f.to_string_lossy(), "text": txt.trim_start_matches('\u{feff}'), "json": v}))
}

/// Settings editor: write a whole object (key order kept: serde_json preserve_order). Non-object → refused.
#[tauri::command]
pub(crate) fn claude_settings_set(st: St, scope: String, pid: String, value: Value) -> R<()> {
    if !value.is_object() { return Err("settings must be a JSON object".into()); }
    let f = cs_file(&st, &scope, &pid)?;
    std::fs::create_dir_all(f.parent().unwrap()).map_err(|e| e.to_string())?;
    store::write_atomic(&f, (serde_json::to_string_pretty(&value).unwrap() + "\n").as_bytes()).map_err(|e| e.to_string())?; // crash mid-write ≠ truncated ~/.claude/settings.json
    // account file is read at spawn → its sessions reconnect after the current reply (user/project files: the CLI reads them live)
    if let Some(id) = scope.strip_prefix("account:") {
        let pids: Vec<String> = st.cfg.lock().unwrap().projects.iter().filter(|p| p.account == id).map(|p| p.id.clone()).collect();
        for (pid, l) in st.live.lock().unwrap().iter() { if pids.contains(pid) { l.inbox.front(vec![claude::Input::Reconnect]); } }
    }
    Ok(())
}

/// Phone preview: does host:port accept a TCP connection (dev server bound to 0.0.0.0, not only localhost)?
#[tauri::command]
pub(crate) async fn reach(host: String, port: u16) -> bool {
    use std::net::ToSocketAddrs;
    tauri::async_runtime::spawn_blocking(move || (host.as_str(), port).to_socket_addrs().ok().and_then(|mut a| a.next())
        .is_some_and(|a| std::net::TcpStream::connect_timeout(&a, std::time::Duration::from_millis(600)).is_ok()))
        .await.unwrap_or(false)
}

/// Does this local address answer with a web page? Waits up to 20 s: a dev server prints its address before it is ready.
#[tauri::command]
pub(crate) async fn serves(url: String) -> bool {
    let local = url.parse::<tauri::Url>().is_ok_and(|u| matches!(u.host_str(), Some("localhost" | "127.0.0.1")));
    local && tauri::async_runtime::spawn_blocking(move || {
        let end = std::time::Instant::now() + std::time::Duration::from_secs(20);
        loop {
            if let Ok(r) = ureq::get(&url).set("Accept", "text/html").timeout(std::time::Duration::from_secs(10)).call() { return r.content_type() == "text/html" }
            if std::time::Instant::now() > end { return false }
            std::thread::sleep(std::time::Duration::from_millis(500));
        }
    }).await.unwrap_or(false)
}

/// Start page for the in-app browser: the browser profile's homepage (or first startup page) from its Preferences.
#[tauri::command(async)]
pub(crate) fn homepage(exe: String, profile: String) -> String {
    store::browsers().iter().find(|b| b["exe"] == exe.as_str())
        .and_then(|b| std::fs::read_to_string(std::path::Path::new(b["data"].as_str()?).join(if profile.is_empty() { "Default" } else { &profile }).join("Preferences")).ok())
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .and_then(|p| p["homepage"].as_str().or(p["session"]["startup_urls"][0].as_str()).map(String::from))
        .filter(|u| u.starts_with("http")).unwrap_or_default()
}

// ---- developer accounts: keys saved once, copied into each project that picks the account ----

/// New (id "") or edited account. Empty values remove that key from the account.
#[tauri::command]
pub(crate) fn dev_save(st: St, id: String, kind: String, name: String, keys: Vec<(String, String)>) -> R<store::DevAcct> {
    let mut cfg = st.cfg.lock().unwrap();
    let id = if id.is_empty() {
        (1..).map(|i| format!("{kind}-{i}")).find(|c| !cfg.devs.iter().any(|d| &d.id == c)).unwrap()
    } else { id };
    let path = store::dev_file(&id).ok_or("bad account id")?;
    std::fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
    let kv: Vec<(&str, Option<&str>)> = keys.iter().map(|(k, v)| (k.as_str(), Some(v.trim()).filter(|v| !v.is_empty()))).collect();
    store::env_put(&path, &kv)?;
    let d = store::DevAcct { id: id.clone(), kind, name: name.trim().into() };
    match cfg.devs.iter_mut().find(|x| x.id == id) { Some(x) => *x = d.clone(), None => cfg.devs.push(d.clone()) }
    store::save(&cfg);
    Ok(d)
}

#[tauri::command]
pub(crate) fn dev_keys(id: String) -> Vec<(String, String)> {
    store::dev_file(&id).and_then(|p| std::fs::read_to_string(p).ok()).map(|t| store::env_parse(&t)).unwrap_or_default()
}

/// KEY=value pairs of a file the user picked (Add account › From a file…); only the parsed pairs go back.
#[tauri::command]
pub(crate) fn env_read(path: String) -> R<Vec<(String, String)>> {
    std::fs::read_to_string(&path).map(|t| store::env_parse(t.trim_start_matches('\u{feff}'))).map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) fn dev_remove(st: St, id: String) {
    let mut cfg = st.cfg.lock().unwrap();
    cfg.devs.retain(|d| d.id != id);
    for p in cfg.projects.iter_mut() { p.devs.retain(|d| d != &id); }
    store::save(&cfg);
    if let Some(p) = store::dev_file(&id) { let _ = std::fs::remove_file(p); }
}

/// The two numbers of an ECDSA signature (DER, as openssl writes it), 32 bytes each, as a token carries them.
fn ec_raw(der: &[u8]) -> Option<Vec<u8>> {
    let mut at = 2;
    let mut out = vec![];
    for _ in 0..2 {
        if *der.get(at)? != 2 { return None }
        let n = *der.get(at + 1)? as usize;
        let v = der.get(at + 2..at + 2 + n)?;
        let v = &v[v.iter().take_while(|b| **b == 0).count()..];
        if v.len() > 32 { return None }
        out.extend(std::iter::repeat(0).take(32 - v.len()).chain(v.iter().copied()));
        at += 2 + n;
    }
    Some(out)
}

/// App Store Connect token (ES256, 5 minutes), signed by openssl like the Mac signing files.
fn asc_token(kid: &str, issuer: &str, pem: &str, now: u64) -> R<String> {
    let url = |b: &[u8]| crate::claude::opencode::b64(b).replace('+', "-").replace('/', "_").replace('=', "");
    let head = json!({"alg": "ES256", "kid": kid, "typ": "JWT"}).to_string();
    let body = json!({"iss": issuer, "iat": now, "exp": now + 300, "aud": "appstoreconnect-v1"}).to_string();
    let msg = format!("{}.{}", url(head.as_bytes()), url(body.as_bytes()));
    // openssl reads the key from a file only: a folder of its own, removed right after
    let d = std::env::temp_dir().join(format!("clauracle-asc-{}-{}", std::process::id(), store::new_id()));
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    #[cfg(unix)] { use std::os::unix::fs::PermissionsExt; let _ = std::fs::set_permissions(&d, std::fs::Permissions::from_mode(0o700)); }
    let f = |n: &str| d.join(n).to_string_lossy().into_owned();
    let sign = || -> R<Vec<u8>> {
        std::fs::write(f("key"), pem.replace("\\n", "\n").trim().to_string() + "\n").map_err(|e| e.to_string())?;
        std::fs::write(f("msg"), &msg).map_err(|e| e.to_string())?;
        let o = store::run("openssl", &["dgst", "-sha256", "-sign", &f("key"), "-out", &f("sig"), &f("msg")], None, &[]);
        if !o.ok { return Err(if o.stderr.contains("not found") { "openssl isn't installed, so the key can't be checked here".into() } else { "ASC_PRIVATE_KEY isn't a readable .p8 key: load it again".to_string() }) }
        ec_raw(&std::fs::read(f("sig")).map_err(|e| e.to_string())?).ok_or("ASC_PRIVATE_KEY isn't an App Store Connect key".into())
    };
    let r = sign();
    let _ = std::fs::remove_dir_all(&d);
    Ok(format!("{msg}.{}", url(&r?)))
}

#[test]
fn asc_token_signs() {
    let d = std::env::temp_dir().join(format!("clauracle-asct-{}", std::process::id()));
    std::fs::create_dir_all(&d).unwrap();
    let k = d.join("k.pem").to_string_lossy().into_owned();
    let made = store::run("openssl", &["genpkey", "-algorithm", "EC", "-pkeyopt", "ec_paramgen_curve:P-256", "-out", &k], None, &[]);
    let pem = std::fs::read_to_string(&k).unwrap_or_default();
    std::fs::remove_dir_all(&d).ok();
    if !made.ok { return } // no openssl on this computer
    for p in [pem.clone(), pem.replace('\n', "\\n")] { // a .env may hold the line breaks written out
        let t = asc_token("KID", "iss", &p, 1000).unwrap();
        let parts: Vec<&str> = t.split('.').collect();
        assert!(parts.len() == 3 && parts[2].len() == 86 && !t.contains(['=', '+', '/']), "{t}"); // 64 bytes
    }
    assert!(asc_token("KID", "iss", "nonsense", 1000).is_err());
    let (mut der, mut want) = (vec![0x30, 0x45, 2, 33, 0], vec![0xff; 32]);
    der.extend([0xff; 32]); der.extend([2, 2, 1, 2]); // a padded number and a short one
    want.extend([0; 30]); want.extend([1, 2]);
    assert_eq!(ec_raw(&der), Some(want));
    assert_eq!(ec_raw(&der[..20]), None);
}

/// Tries the token typed in the account dialog against the service's API → what it can see, or why it was refused.
#[tauri::command(async)]
pub(crate) fn dev_check(kind: String, keys: Vec<(String, String)>) -> R<String> {
    let get = |k: &str| keys.iter().find(|(x, _)| x == k).map(|(_, v)| v.trim().to_string()).filter(|v| !v.is_empty()).ok_or(format!("fill {k} first"));
    let api = |url: &str, key: &str| -> R<Value> {
        ureq::get(url).set("Authorization", &format!("Bearer {}", get(key)?)).call()
            .map_err(|e| match e { ureq::Error::Status(401 | 403, _) => "the service refused this key: copy it again".to_string(), ureq::Error::Status(c, _) => format!("the service answered {c}"), e => e.to_string() })?
            .into_string().map_err(|e| e.to_string()).and_then(|t| serde_json::from_str(&t).map_err(|e| e.to_string()))
    };
    match kind.as_str() {
        "supabase" => { let v = api("https://api.supabase.com/v1/projects", "SUPABASE_ACCESS_TOKEN")?;
            let n: Vec<&str> = v.as_array().map(|a| a.iter().filter_map(|p| p["name"].as_str()).collect()).unwrap_or_default();
            Ok(if n.is_empty() { "Works. No projects yet: make one at supabase.com/dashboard".into() } else { format!("Works. Projects: {}", n.join(", ")) }) }
        "vercel" => { let v = api("https://api.vercel.com/v2/user", "VERCEL_TOKEN")?; Ok(format!("Works. Signed in as {}", v["user"]["username"].as_str().unwrap_or("?"))) }
        "stripe" => { let v = api("https://api.stripe.com/v1/balance", "STRIPE_SECRET_KEY")?; Ok(format!("Works, {} mode", if v["livemode"] == true { "live" } else { "test" })) }
        "cloudflare" => { let v = api("https://api.cloudflare.com/client/v4/user/tokens/verify", "CLOUDFLARE_API_TOKEN")?; Ok(format!("Works. Token is {}", v["result"]["status"].as_str().unwrap_or("?"))) }
        "apple" => {
            let t = asc_token(&get("ASC_KEY_ID")?, &get("ASC_ISSUER_ID")?, &get("ASC_PRIVATE_KEY")?, store::now() as u64)?;
            let v: Value = ureq::get("https://api.appstoreconnect.apple.com/v1/apps?limit=10&fields[apps]=name").timeout(std::time::Duration::from_secs(20)).set("Authorization", &format!("Bearer {t}")).call()
                .map_err(|e| match e {
                    ureq::Error::Status(401, _) => "Apple refused these three: check the Issuer ID, and that the .p8 is a Team Key made under Integrations (a Sign in with Apple key has the same file name)".to_string(),
                    ureq::Error::Status(403, _) => "Apple knows this key but it may not list apps: give it App Manager access, or accept a pending agreement in App Store Connect".to_string(),
                    ureq::Error::Status(c, _) => format!("Apple answered {c}"), e => e.to_string() })?
                .into_string().map_err(|e| e.to_string()).and_then(|t| serde_json::from_str(&t).map_err(|e| e.to_string()))?;
            let n: Vec<&str> = v["data"].as_array().into_iter().flatten().filter_map(|a| a["attributes"]["name"].as_str()).collect();
            Ok(if n.is_empty() { "Works. No apps in App Store Connect yet".into() } else { format!("Works. Apps: {}", n.join(", ")) }) }
        _ => Err("no check for this account".into()),
    }
}

/// Deploy key for a saved server login (ssh-keygen, kept in the account; again = the same key) → its public key.
#[tauri::command(async)]
pub(crate) fn dev_sshkey(id: String) -> R<String> {
    store::deploy_key(&store::dev_file(&id).ok_or("bad account id")?, &format!("clauracle-{id}"))
}

/// Cloud projects one Google account can see (the Google Play account dialog picks one).
#[tauri::command(async)]
pub(crate) fn gcloud_projects(account: String) -> R<Value> {
    store::gcloud(&["projects", "list"], &account, "")
}

/// Google Play service account for a saved Google Play account: made in the picked Cloud project (gcloud), its JSON key
/// (compact, one line) saved in the account. Returns the email to invite in Play Console (no API for that).
#[tauri::command(async)]
pub(crate) fn play_sa(id: String, account: String, gcp: String) -> R<String> {
    if gcp.is_empty() { return Err("pick the Google Cloud project first".into()); }
    let file = store::dev_file(&id).ok_or("bad account id")?;
    let _ = store::gcloud(&["services", "enable", "androidpublisher.googleapis.com"], &account, &gcp);
    if let Err(e) = store::gcloud(&["iam", "service-accounts", "create", "clauracle-play", "--display-name=Google Play releases"], &account, &gcp) {
        if !e.contains("already exists") { return Err(format!("gcloud: {e}")); }
    }
    let email = format!("clauracle-play@{gcp}.iam.gserviceaccount.com");
    let tmp = std::env::temp_dir().join(format!("clauracle-play-{}.json", std::process::id()));
    let r = store::gcloud(&["iam", "service-accounts", "keys", "create", &tmp.to_string_lossy(), &format!("--iam-account={email}")], &account, &gcp)
        .and_then(|_| std::fs::read_to_string(&tmp).map_err(|e| e.to_string()));
    let _ = std::fs::remove_file(&tmp); // private key: never leave it in temp
    let key: Value = serde_json::from_str(&r.map_err(|e| format!("gcloud: {e}"))?).map_err(|e| e.to_string())?;
    store::env_put(&file, &[("PLAY_SERVICE_ACCOUNT_JSON", Some(key.to_string().as_str()))])?;
    Ok(email)
}

/// Keys of a kind (`kinds` = the page's DEVK: kind, its key names) sitting in a project's .env that no saved account
/// holds yet → [{kind, keys, pids, names}], one entry per distinct set of values. Values never leave Rust.
// shortcut: only project .env files; CLI logins (wrangler, vercel, netlify) keep OAuth tokens in their own formats, add them when asked
pub(crate) fn dev_scan(cfg: &store::Config, kinds: &[(String, Vec<String>)]) -> Vec<Value> {
    let saved: Vec<(String, Vec<(String, String)>)> = cfg.devs.iter().map(|d| (d.kind.clone(), dev_keys(d.id.clone()))).collect();
    let mut found: Vec<(String, Vec<(String, String)>, Vec<String>, Vec<String>)> = vec![];
    for p in &cfg.projects {
        let Ok(t) = std::fs::read_to_string(std::path::Path::new(&p.path).join(".env")) else { continue };
        let env = store::env_parse(t.trim_start_matches('\u{feff}'));
        for (kind, keys) in kinds {
            let have: Vec<(String, String)> = keys.iter().filter_map(|k| env.iter().find(|(x, v)| x == k && !v.trim().is_empty()).map(|(x, v)| (x.clone(), v.trim().to_string()))).collect();
            let mine = |id: &String| cfg.devs.iter().any(|d| &d.id == id && &d.kind == kind);
            if have.is_empty() || p.devs.iter().any(mine) { continue; }
            if saved.iter().any(|(k, kv)| k == kind && have.iter().all(|h| kv.contains(h))) { continue; }
            match found.iter_mut().find(|f| &f.0 == kind && f.1 == have) {
                Some(f) => { f.2.push(p.id.clone()); f.3.push(p.name.clone()); }
                None => found.push((kind.clone(), have, vec![p.id.clone()], vec![p.name.clone()])),
            }
        }
    }
    found.into_iter().map(|(kind, kv, pids, names)| json!({"kind": kind, "keys": kv.iter().map(|(k, _)| k).collect::<Vec<_>>(), "pids": pids, "names": names})).collect()
}

/// Servers in an ssh `config` (concrete Host names, not git hosts) → (alias, SSH server account keys). The key pair is the
/// host's IdentityFile or the first default one; a passphrase-protected key is left out (Clauracle can't use it unattended).
// shortcut: Port, ProxyJump and Include are ignored; a server on another port needs SITE_SSH_HOST edited by hand
pub(crate) fn ssh_hosts(dir: &std::path::Path) -> Vec<(String, Vec<(String, String)>)> {
    let Ok(t) = std::fs::read_to_string(dir.join("config")) else { return vec![] };
    let mut hosts: Vec<(String, std::collections::HashMap<String, String>)> = vec![];
    let mut cur: Vec<usize> = vec![];
    for l in t.lines().map(str::trim).filter(|l| !l.is_empty() && !l.starts_with('#')) {
        let (k, v) = l.split_once(|c: char| c.is_whitespace() || c == '=').map(|(k, v)| (k.to_lowercase(), v.trim_start_matches(|c: char| c.is_whitespace() || c == '=').trim().trim_matches('"').to_string())).unwrap_or_default();
        match k.as_str() {
            "host" => { cur = v.split_whitespace().filter(|h| !h.contains(['*', '?', '!'])).map(|h| { hosts.push((h.to_string(), Default::default())); hosts.len() - 1 }).collect(); }
            "match" => cur.clear(),
            _ => for &i in &cur { hosts[i].1.entry(k.clone()).or_insert_with(|| v.clone()); },
        }
    }
    let home = dir.parent().map(|p| p.to_path_buf()).unwrap_or_default();
    let usable = |pk: &str| { let body: String = pk.lines().filter(|l| !l.starts_with("-----")).collect();
        if pk.contains("OPENSSH PRIVATE KEY") { body.starts_with("b3BlbnNzaC1rZXktdjEAAAAABG5vbmU") } else { !pk.contains("ENCRYPTED") } }; // "openssh-key-v1" + cipher "none"
    hosts.into_iter().filter_map(|(alias, o)| {
        let host = o.get("hostname").cloned().unwrap_or_else(|| alias.clone());
        if ["github.com", "gitlab.com", "bitbucket.org", "ssh.dev.azure.com"].iter().any(|g| host.eq_ignore_ascii_case(g)) { return None; }
        let mut kv = vec![("SITE_SSH_HOST".to_string(), host)];
        if let Some(u) = o.get("user") { kv.push(("SITE_SSH_USER".into(), u.clone())); }
        let ids: Vec<std::path::PathBuf> = match o.get("identityfile") {
            Some(f) => vec![f.strip_prefix("~/").or_else(|| f.strip_prefix("~\\")).map_or_else(|| std::path::PathBuf::from(f), |r| home.join(r))],
            None => ["id_ed25519", "id_ecdsa", "id_rsa"].iter().map(|n| dir.join(n)).collect(),
        };
        if let Some((pk, pubk)) = ids.iter().find_map(|f| Some((std::fs::read_to_string(f).ok()?, std::fs::read_to_string(f.with_extension(match f.extension() { Some(e) => format!("{}.pub", e.to_string_lossy()), None => "pub".into() })).ok()))) {
            if usable(&pk) {
                kv.push(("SITE_SSH_PRIVATE_KEY".into(), pk.trim_end().to_string()));
                if let Some(p) = pubk { kv.push(("SITE_SSH_PUBLIC_KEY".into(), p.trim().to_string())); }
            }
        }
        Some((alias, kv))
    }).collect()
}
fn ssh_dir() -> std::path::PathBuf { dirs::home_dir().unwrap_or_default().join(".ssh") }

#[tauri::command(async)]
pub(crate) fn dev_found(st: St, kinds: Vec<(String, Vec<String>)>) -> Vec<Value> {
    let cfg = st.cfg.lock().unwrap().clone();
    let mut f = dev_scan(&cfg, &kinds);
    // servers from ~/.ssh/config that no saved SSH server account points at yet
    let have: Vec<String> = cfg.devs.iter().filter(|d| d.kind == "ssh").flat_map(|d| dev_keys(d.id.clone())).filter(|(k, _)| k == "SITE_SSH_HOST").map(|(_, v)| v.to_lowercase()).collect();
    for (alias, kv) in ssh_hosts(&ssh_dir()) {
        let get = |k: &str| kv.iter().find(|(x, _)| x == k).map(|(_, v)| v.clone()).unwrap_or_default();
        if have.contains(&get("SITE_SSH_HOST").to_lowercase()) { continue; }
        let who = if get("SITE_SSH_USER").is_empty() { get("SITE_SSH_HOST") } else { format!("{}@{}", get("SITE_SSH_USER"), get("SITE_SSH_HOST")) };
        f.push(json!({"kind": "ssh", "keys": kv.iter().map(|(k, _)| k).collect::<Vec<_>>(), "pids": [], "names": [alias], "ssh": alias, "who": who}));
    }
    f
}

/// Saves the keys found in the first of `pids`' .env as a new account of `kind`, picked by all of `pids`.
#[tauri::command]
pub(crate) fn dev_import(st: St, kind: String, keys: Vec<String>, pids: Vec<String>, name: String, ssh: Option<String>) -> R<store::DevAcct> {
    // an ssh config server (ssh = its Host name), or keys from the first project's .env
    let env = match &ssh {
        Some(a) => ssh_hosts(&ssh_dir()).into_iter().find(|(x, _)| x == a).map(|(_, kv)| kv).ok_or("that server is no longer in your ssh config")?,
        None => { let p = st.project(pids.first().ok_or("no project")?).ok_or("no such project")?;
            store::env_parse(std::fs::read_to_string(std::path::Path::new(&p.path).join(".env")).map_err(|e| e.to_string())?.trim_start_matches('\u{feff}')) }
    };
    let kv: Vec<(String, String)> = keys.iter().filter_map(|k| env.iter().find(|(x, _)| x == k).cloned()).collect();
    if kv.is_empty() { return Err("those keys are no longer in the project's .env".into()); }
    let d = dev_save(st.clone(), String::new(), kind, name, kv)?;
    let mut cfg = st.cfg.lock().unwrap();
    for p in cfg.projects.iter_mut().filter(|p| pids.contains(&p.id)) { if !p.devs.contains(&d.id) { p.devs.push(d.id.clone()); } }
    store::save(&cfg);
    Ok(d)
}

/// Copy the account's keys into the project's .env (they win over what is there). Returns how many were written.
#[tauri::command]
pub(crate) fn dev_use(st: St, pid: String, id: String) -> R<usize> {
    let p = st.project(&pid).ok_or("no such project")?;
    let keys = dev_keys(id);
    let kv: Vec<(&str, Option<&str>)> = keys.iter().filter(|(_, v)| !v.is_empty()).map(|(k, v)| (k.as_str(), Some(v.as_str()))).collect();
    if !kv.is_empty() { store::env_put(&std::path::Path::new(&p.path).join(".env"), &kv)?; }
    Ok(kv.len())
}

#[test]
fn dev_scan_groups_and_skips() {
    let d = std::env::temp_dir().join(format!("clauracle-devscan-{}", std::process::id()));
    let mut cfg = store::Config::default();
    for (i, env) in ["CLOUDFLARE_API_TOKEN=t1\nDA_URL=https://h:2222\nDA_USER=u\n", "CLOUDFLARE_API_TOKEN=\"t1\"\n", "CLOUDFLARE_API_TOKEN=t1\n"].iter().enumerate() {
        let p = d.join(format!("p{i}")); std::fs::create_dir_all(&p).unwrap(); std::fs::write(p.join(".env"), env).unwrap();
        cfg.projects.push(store::Project { id: format!("p{i}"), name: format!("P{i}"), path: p.to_string_lossy().into(), ..Default::default() });
    }
    cfg.devs.push(store::DevAcct { id: "zz-none-cloudflare".into(), kind: "cloudflare".into(), name: "x".into() });
    cfg.projects[2].devs.push("zz-none-cloudflare".into()); // already picked an account of that kind
    let kinds = vec![("cloudflare".to_string(), vec!["CLOUDFLARE_API_TOKEN".to_string()]), ("directadmin".to_string(), vec!["DA_URL".into(), "DA_USER".into(), "DA_KEY".into()])];
    let f = dev_scan(&cfg, &kinds);
    std::fs::remove_dir_all(&d).ok();
    assert_eq!(f.len(), 2, "{f:?}");
    assert_eq!(f[0], json!({"kind": "cloudflare", "keys": ["CLOUDFLARE_API_TOKEN"], "pids": ["p0", "p1"], "names": ["P0", "P1"]}));
    assert_eq!(f[1]["keys"], json!(["DA_URL", "DA_USER"]));
}

#[test]
fn ssh_hosts_reads_config() {
    let d = std::env::temp_dir().join(format!("clauracle-ssh-{}", std::process::id())).join(".ssh");
    std::fs::create_dir_all(&d).unwrap();
    std::fs::write(d.join("config"), "# mine\nHost web prod\n  HostName example.org\n  User deploy\n  IdentityFile ~/.ssh/site\nHost github.com\n  User git\nHost *\n  User nobody\nHost locked\n  IdentityFile ~/.ssh/locked\n").unwrap();
    std::fs::write(d.join("site"), "-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQ\n-----END OPENSSH PRIVATE KEY-----\n").unwrap();
    std::fs::write(d.join("site.pub"), "ssh-ed25519 AAAA me\n").unwrap();
    std::fs::write(d.join("locked"), "-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAACmFlczI1Ni1jdHI\n-----END OPENSSH PRIVATE KEY-----\n").unwrap();
    let h = ssh_hosts(&d);
    std::fs::remove_dir_all(d.parent().unwrap()).ok();
    let names: Vec<&str> = h.iter().map(|(a, _)| a.as_str()).collect();
    assert_eq!(names, ["web", "prod", "locked"], "git hosts and wildcards are skipped");
    let k = |i: usize| h[i].1.iter().map(|(k, v)| format!("{k}={}", v.lines().next().unwrap_or(""))).collect::<Vec<_>>().join(" ");
    assert_eq!(k(0), "SITE_SSH_HOST=example.org SITE_SSH_USER=deploy SITE_SSH_PRIVATE_KEY=-----BEGIN OPENSSH PRIVATE KEY----- SITE_SSH_PUBLIC_KEY=ssh-ed25519 AAAA me");
    assert_eq!(k(2), "SITE_SSH_HOST=locked", "a passphrase-protected key is left out");
}
