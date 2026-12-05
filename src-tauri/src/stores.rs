//! Store uploads: Google Play, App Store Connect and Steam, with the keys the project's developer accounts put in its .env.
//! Texts and screenshots live in the repo under store/ (fastlane's file names), reviewed and versioned like code:
//!   store/play/<lang>/{title,short_description,full_description,release_notes}.txt and screenshots/*.png|jpg
//!   store/appstore/<locale>/{name,subtitle,description,keywords,promotional_text,release_notes}.txt and screenshots/*.png
//!   store/steam/app_build.vdf (optional: else made from STEAM_APP_ID and store/steam/content/ or the newest Windows build)
//! Nothing goes public: Play gets an internal testing release, Apple a build plus the texts of the version being prepared
//! (submitting for review stays yours), Steam a build on no branch (setting it live stays yours).
use crate::*;
use std::path::{Path, PathBuf};
use std::time::Duration;

const KEYS: [(&str, &[&str]); 3] = [("play", &["PLAY_SERVICE_ACCOUNT_JSON"]), ("appstore", &["ASC_KEY_ID", "ASC_ISSUER_ID", "ASC_PRIVATE_KEY"]),
    ("steam", &["STEAM_APP_ID", "STEAM_BUILD_USER", "STEAM_BUILD_PASSWORD"])];

fn txt(d: &Path, n: &str) -> Option<String> {
    std::fs::read_to_string(d.join(n)).ok().map(|t| t.trim().to_string()).filter(|t| !t.is_empty())
}
/// Language folders of one store, sorted.
fn langs(d: &Path) -> Vec<(String, PathBuf)> {
    let mut v: Vec<(String, PathBuf)> = std::fs::read_dir(d).into_iter().flatten().flatten().filter(|e| e.path().is_dir())
        .filter_map(|e| Some((e.file_name().to_str()?.to_string(), e.path()))).filter(|(n, _)| n.contains('-') || n.len() == 2).collect();
    v.sort();
    v
}
fn shots(d: &Path) -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = std::fs::read_dir(d.join("screenshots")).into_iter().flatten().flatten().map(|e| e.path())
        .filter(|p| p.extension().and_then(|x| x.to_str()).is_some_and(|x| ["png", "jpg", "jpeg"].contains(&x.to_lowercase().as_str()))).collect();
    v.sort();
    v
}
fn env_of(p: &store::Project) -> Vec<(String, String)> {
    store::env_parse(store::env_text(&Path::new(&p.path).join(".env")).unwrap_or_default().trim_start_matches('\u{feff}'))
}
fn get<'a>(env: &'a [(String, String)], k: &str) -> R<&'a str> {
    env.iter().find(|(x, v)| x == k && !v.trim().is_empty()).map(|(_, v)| v.trim()).ok_or(format!("{k} isn't in the project's .env yet"))
}
fn newest(root: &str, ext: &[&str]) -> Option<PathBuf> {
    store::builds(root).into_iter().filter_map(|b| b["path"].as_str().map(PathBuf::from))
        .find(|p| p.extension().and_then(|x| x.to_str()).is_some_and(|x| ext.contains(&x.to_lowercase().as_str())))
}
fn ledger() -> PathBuf { store::home().join("store-uploads.json") }

/// What each store would get, without sending anything: missing key names (never values), texts and screenshots per
/// language, the build file, and the last upload of this project.
#[tauri::command(async)]
pub(crate) fn store_info(st: St, pid: String) -> R<Value> {
    let p = st.project(&pid).ok_or("no such project")?;
    let (root, env) = (Path::new(&p.path).join("store"), env_of(&p));
    let last: Value = std::fs::read_to_string(ledger()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    let mut out = json!({"version": release::version_of(Path::new(&p.path)).map(|v| v.0)});
    for (s, keys) in KEYS {
        let ls: Vec<Value> = langs(&root.join(s)).iter().map(|(l, d)| json!({"lang": l,
            "texts": std::fs::read_dir(d).into_iter().flatten().flatten().filter(|e| e.path().extension().is_some_and(|x| x == "txt")).count(), "shots": shots(d).len()})).collect();
        let file = match s { "play" => newest(&p.path, &["aab", "apk"]), "appstore" => newest(&p.path, &["ipa"]), _ => steam_content(&p).ok().map(|c| c.0) };
        out[s] = json!({"miss": keys.iter().filter(|k| get(&env, k).is_err()).collect::<Vec<_>>(), "langs": ls,
            "file": file.as_ref().and_then(|f| f.file_name()).map(|n| n.to_string_lossy()), "last": last[&pid][s]});
    }
    Ok(out)
}

/// Upload to one store ("play" | "appstore" | "steam"); progress lines go to the page as `store_up`. `code` = a Steam Guard code.
#[tauri::command(async)]
pub(crate) fn store_upload(app: AppHandle, st: St, pid: String, store: String, code: Option<String>) -> R<String> {
    let p = st.project(&pid).ok_or("no such project")?;
    let env = env_of(&p);
    let say = |t: &str| claude::emit(&app, "store_up", json!({"pid": pid, "store": store, "t": t}));
    let v = release::version_of(Path::new(&p.path)).map(|v| v.0).unwrap_or_default();
    let done = match store.as_str() {
        "play" => play_up(&p, &env, &say)?,
        "appstore" => asc_up(&st, &p, &env, &say)?,
        "steam" => steam_up(&p, &env, code.as_deref(), &v, &say)?,
        _ => return Err(format!("unknown store {store}")),
    };
    let mut l: Value = std::fs::read_to_string(ledger()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(json!({}));
    l[&pid][&store] = json!({"v": v, "t": store::now() as u64, "what": done});
    let _ = std::fs::write(ledger(), l.to_string());
    Ok(done)
}

// ---- HTTP ----
trait SendJson { fn send_json(self, v: Value) -> Result<ureq::Response, ureq::Error>; }
impl SendJson for ureq::Request { // ureq's json feature isn't on: a string with the type set
    fn send_json(self, v: Value) -> Result<ureq::Response, ureq::Error> { self.set("Content-Type", "application/json").send_string(&v.to_string()) }
}
fn req(method: &str, url: &str, tok: &str) -> ureq::Request {
    ureq::request(method, url).timeout(Duration::from_secs(900)).set("Authorization", &format!("Bearer {tok}"))
}
/// Response → JSON (empty body = null); a refusal → the store's own message.
fn js(who: &str, r: Result<ureq::Response, ureq::Error>) -> R<Value> {
    match r {
        Ok(r) => { let t = r.into_string().map_err(|e| e.to_string())?; if t.trim().is_empty() { Ok(Value::Null) } else { serde_json::from_str(&t).map_err(|e| e.to_string()) } }
        Err(ureq::Error::Status(c, r)) => {
            let v: Value = r.into_string().ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
            let m = v["error"]["message"].as_str().or(v["errors"][0]["detail"].as_str()).or(v["error_description"].as_str()).unwrap_or("");
            Err(match c { 401 => format!("{who} refused the key: check the account in Settings ({m})"), 403 => format!("{who} says the key may not do this: {m}"), _ => format!("{who} answered {c}: {m}") }.trim_end_matches([' ', '(', ')', ':']).to_string())
        }
        Err(e) => Err(format!("{who} can't be reached: {e}")),
    }
}
fn mime(p: &Path) -> &'static str { if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("png")) { "image/png" } else { "image/jpeg" } }
fn read(p: &Path) -> R<Vec<u8>> { std::fs::read(p).map_err(|e| format!("{}: {e}", p.display())) }
fn md5(p: &Path) -> R<String> {
    let o = store::run("openssl", &["dgst", "-md5", "-r", &p.to_string_lossy()], None, &[]);
    o.stdout.split_whitespace().next().filter(|h| o.ok && h.len() == 32).map(String::from).ok_or("openssl is needed for the file checksum".into())
}

// ---- Google Play (Android Publisher API v3, one edit = one commit) ----
fn play_token(sa: &str) -> R<String> {
    let k: Value = serde_json::from_str(sa).map_err(|_| "PLAY_SERVICE_ACCOUNT_JSON isn't a service account key: make it again in Settings")?;
    let (email, pem) = (k["client_email"].as_str().ok_or("the service account key has no email")?, k["private_key"].as_str().ok_or("the service account key has no private key")?);
    let now = store::now() as u64;
    let head = json!({"alg": "RS256", "typ": "JWT"}).to_string();
    let body = json!({"iss": email, "scope": "https://www.googleapis.com/auth/androidpublisher", "aud": "https://oauth2.googleapis.com/token", "iat": now, "exp": now + 3600}).to_string();
    let msg = format!("{}.{}", setup::b64url(head.as_bytes()), setup::b64url(body.as_bytes()));
    let sig = setup::ssl_sign(pem, &msg).map_err(|e| e.unwrap_or_else(|| "the service account's private key isn't readable".into()))?;
    let r = ureq::post("https://oauth2.googleapis.com/token").timeout(Duration::from_secs(30))
        .send_form(&[("grant_type", "urn:ietf:params:oauth:grant-type:jwt-bearer"), ("assertion", &format!("{msg}.{}", setup::b64url(&sig)))]);
    js("Google", r)?["access_token"].as_str().map(String::from).ok_or("Google gave no access token".into())
}

fn play_up(p: &store::Project, env: &[(String, String)], say: &dyn Fn(&str)) -> R<String> {
    let pkg = bundle(p).ok_or("no package name in the project config (Tauri identifier, Capacitor appId or Expo android.package)")?;
    let file = newest(&p.path, &["aab", "apk"]);
    let ls = langs(&Path::new(&p.path).join("store/play"));
    if file.is_none() && ls.is_empty() { return Err("nothing to send: no .aab or .apk built and no store/play texts".into()); }
    say("Signing in to Google Play…");
    let tok = play_token(get(env, "PLAY_SERVICE_ACCOUNT_JSON")?)?;
    let api = format!("https://androidpublisher.googleapis.com/androidpublisher/v3/applications/{pkg}/edits");
    let up = format!("https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/{pkg}/edits");
    let edit = js("Google Play", req("POST", &api, &tok).send_string("{}"))
        .map_err(|e| if e.contains("404") || e.contains("not found") { format!("Google Play has no app {pkg} yet, or the service account isn't invited to it: {e}") } else { e })?["id"]
        .as_str().ok_or("Google Play opened no edit")?.to_string();
    let mut said = vec![];
    let r = (|| -> R<()> {
        let mut vc = None;
        if let Some(f) = &file {
            say(&format!("Sending {} to Google Play…", f.file_name().unwrap_or_default().to_string_lossy()));
            let kind = if f.extension().is_some_and(|x| x == "aab") { "bundles" } else { "apks" };
            let v = js("Google Play", req("POST", &format!("{up}/{edit}/{kind}?uploadType=media"), &tok).set("Content-Type", "application/octet-stream").send_bytes(&read(f)?))?;
            vc = Some(v["versionCode"].as_i64().ok_or("Google Play returned no version code")?);
            said.push(format!("build {}", vc.unwrap_or_default()));
        }
        for (lang, d) in &ls {
            let mut a = json!({"language": lang});
            for (k, f) in [("title", "title.txt"), ("shortDescription", "short_description.txt"), ("fullDescription", "full_description.txt")] { if let Some(t) = txt(d, f) { a[k] = json!(t); } }
            if a.as_object().is_some_and(|o| o.len() > 1) {
                say(&format!("Sending the {lang} texts…"));
                js("Google Play", req("PATCH", &format!("{api}/{edit}/listings/{lang}"), &tok).send_json(a))?;
                said.push(format!("{lang} texts"));
            }
            let s = shots(d);
            if !s.is_empty() {
                say(&format!("Sending {} {lang} screenshots…", s.len()));
                js("Google Play", req("DELETE", &format!("{api}/{edit}/listings/{lang}/phoneScreenshots"), &tok).call())?;
                for f in &s { js("Google Play", req("POST", &format!("{up}/{edit}/listings/{lang}/phoneScreenshots?uploadType=media"), &tok).set("Content-Type", mime(f)).send_bytes(&read(f)?))?; }
                said.push(format!("{} {lang} screenshots", s.len()));
            }
        }
        if let Some(vc) = vc {
            let notes: Vec<Value> = ls.iter().filter_map(|(l, d)| Some(json!({"language": l, "text": txt(d, "release_notes.txt")?}))).collect();
            let track = |status: &str| js("Google Play", req("PUT", &format!("{api}/{edit}/tracks/internal"), &tok)
                .send_json(json!({"track": "internal", "releases": [{"versionCodes": [vc.to_string()], "status": status, "releaseNotes": notes}]})));
            match track("completed") {
                Err(e) if e.to_lowercase().contains("draft") => { track("draft")?; said.push("a draft internal testing release (the app is still a draft in Play Console)".into()); }
                r => { r?; said.push("internal testing".into()); }
            }
        }
        say("Saving the changes in Google Play…");
        js("Google Play", req("POST", &format!("{api}/{edit}:commit"), &tok).send_string("")).map(|_| ())
    })();
    if r.is_err() { let _ = req("DELETE", &format!("{api}/{edit}"), &tok).call(); } // an open edit blocks the next one
    r?;
    Ok(format!("Google Play: {}", said.join(", ")))
}

/// The app's ID from its config: Tauri identifier, Capacitor appId, Expo android.package / ios.bundleIdentifier.
fn bundle(p: &store::Project) -> Option<String> {
    let j = |f: &str| std::fs::read_to_string(Path::new(&p.path).join(f)).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()).unwrap_or_default();
    [j("src-tauri/tauri.conf.json")["identifier"].clone(), j("capacitor.config.json")["appId"].clone(), j("app.json")["expo"]["android"]["package"].clone(), j("app.json")["expo"]["ios"]["bundleIdentifier"].clone()]
        .into_iter().find_map(|v| v.as_str().map(String::from))
}

// ---- App Store Connect (API v1; the build through Build Uploads, texts and screenshots on the version being prepared) ----
fn asc_up(_st: &St, p: &store::Project, env: &[(String, String)], say: &dyn Fn(&str)) -> R<String> {
    let (kid, iss, pem) = (get(env, "ASC_KEY_ID")?, get(env, "ASC_ISSUER_ID")?, get(env, "ASC_PRIVATE_KEY")?);
    let tok = || setup::asc_token(kid, iss, pem, store::now() as u64);
    let a = |method: &str, path: &str| -> R<ureq::Request> { Ok(req(method, &format!("https://api.appstoreconnect.apple.com/v1/{path}"), &tok()?)) };
    let bid = bundle(p).ok_or("no Bundle ID in the project config")?;
    say("Finding the app in App Store Connect…");
    let app = js("Apple", a("GET", &format!("apps?filter[bundleId]={bid}&limit=1"))?.call())?["data"][0]["id"].as_str().map(String::from)
        .ok_or(format!("App Store Connect has no app with the Bundle ID {bid} yet: make it there first (Apps › +)"))?;
    let (ipa, ls) = (newest(&p.path, &["ipa"]), langs(&Path::new(&p.path).join("store/appstore")));
    if ipa.is_none() && ls.is_empty() { return Err("nothing to send: no .ipa built and no store/appstore texts".into()); }
    let mut said = vec![];
    let mut ver = release::version_of(Path::new(&p.path)).map(|v| v.0);
    if let Some(f) = &ipa {
        let (short, build) = ipa_versions(f)?;
        say(&format!("Sending {} ({short} build {build}) to Apple…", f.file_name().unwrap_or_default().to_string_lossy()));
        let bu = js("Apple", a("POST", "buildUploads")?.send_json(json!({"data": {"type": "buildUploads", "attributes": {"cfBundleShortVersionString": short, "cfBundleVersion": build, "platform": "IOS"},
            "relationships": {"app": {"data": {"type": "apps", "id": app}}}}})))?["data"]["id"].as_str().ok_or("Apple opened no build upload")?.to_string();
        let bytes = read(f)?;
        let fr = js("Apple", a("POST", "buildUploadFiles")?.send_json(json!({"data": {"type": "buildUploadFiles", "attributes": {"assetType": "ASSET", "fileName": f.file_name().unwrap_or_default().to_string_lossy(),
            "fileSize": bytes.len(), "uti": "com.apple.ipa"}, "relationships": {"buildUpload": {"data": {"type": "buildUploads", "id": bu}}}}})))?;
        put_ops(&fr["data"]["attributes"]["uploadOperations"], &bytes)?;
        let id = fr["data"]["id"].as_str().ok_or("Apple gave no file id")?;
        js("Apple", a("PATCH", &format!("buildUploadFiles/{id}"))?.send_json(json!({"data": {"type": "buildUploadFiles", "id": id,
            "attributes": {"uploaded": true, "sourceFileChecksums": {"file": {"hash": md5(f)?, "algorithm": "MD5"}}}}})))?;
        said.push(format!("build {short} ({build}), Apple processes it before TestFlight shows it"));
        ver = Some(short);
    }
    if !ls.is_empty() {
        // the version being prepared, or a new one for this version number
        const EDIT: [&str; 5] = ["PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED", "REJECTED", "METADATA_REJECTED", "INVALID_BINARY"];
        let vs = js("Apple", a("GET", &format!("apps/{app}/appStoreVersions?filter[platform]=IOS&limit=20"))?.call())?;
        let open = vs["data"].as_array().into_iter().flatten().find(|v| ["appVersionState", "appStoreState"].iter().any(|k| v["attributes"][k].as_str().is_some_and(|s| EDIT.contains(&s))));
        let vid = match open { Some(v) => v["id"].as_str().unwrap_or("").to_string(), None => {
            let vs = ver.clone().ok_or("no version number to make the App Store version with")?;
            say(&format!("Making version {vs} in App Store Connect…"));
            js("Apple", a("POST", "appStoreVersions")?.send_json(json!({"data": {"type": "appStoreVersions", "attributes": {"platform": "IOS", "versionString": vs},
                "relationships": {"app": {"data": {"type": "apps", "id": app}}}}})))?["data"]["id"].as_str().unwrap_or("").to_string() } };
        let locs = js("Apple", a("GET", &format!("appStoreVersions/{vid}/appStoreVersionLocalizations?limit=50"))?.call())?;
        let info = js("Apple", a("GET", &format!("apps/{app}/appInfos"))?.call())?["data"].as_array().into_iter().flatten()
            .find(|i| !["READY_FOR_DISTRIBUTION", "READY_FOR_SALE"].iter().any(|s| i["attributes"]["state"] == *s || i["attributes"]["appStoreState"] == *s)).and_then(|i| i["id"].as_str().map(String::from));
        let infol = match &info { Some(i) => js("Apple", a("GET", &format!("appInfos/{i}/appInfoLocalizations?limit=50"))?.call())?, None => Value::Null };
        for (lang, d) in &ls {
            say(&format!("Sending the {lang} texts…"));
            let mut at = json!({});
            for (k, f) in [("description", "description.txt"), ("keywords", "keywords.txt"), ("promotionalText", "promotional_text.txt"), ("whatsNew", "release_notes.txt")] { if let Some(t) = txt(d, f) { at[k] = json!(t); } }
            let have = locs["data"].as_array().into_iter().flatten().find(|l| l["attributes"]["locale"] == lang.as_str()).and_then(|l| l["id"].as_str().map(String::from));
            let send = |at: &Value| -> R<Value> { match &have {
                Some(id) => js("Apple", a("PATCH", &format!("appStoreVersionLocalizations/{id}"))?.send_json(json!({"data": {"type": "appStoreVersionLocalizations", "id": id, "attributes": at}}))),
                None => { let mut at = at.clone(); at["locale"] = json!(lang); js("Apple", a("POST", "appStoreVersionLocalizations")?.send_json(json!({"data": {"type": "appStoreVersionLocalizations", "attributes": at,
                    "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": vid}}}}}))) } } };
            // a first version has no "What's New": send the rest without it
            let r = match send(&at) { Err(e) if e.contains("whatsNew") => { at.as_object_mut().map(|o| o.remove("whatsNew")); send(&at)? } r => r? };
            let lid = have.clone().or(r["data"]["id"].as_str().map(String::from)).ok_or("Apple gave no localization id")?;
            let mut nat = json!({});
            for (k, f) in [("name", "name.txt"), ("subtitle", "subtitle.txt")] { if let Some(t) = txt(d, f) { nat[k] = json!(t); } }
            if let (Some(i), false) = (&info, nat.as_object().is_some_and(|o| o.is_empty())) {
                match infol["data"].as_array().into_iter().flatten().find(|l| l["attributes"]["locale"] == lang.as_str()).and_then(|l| l["id"].as_str()) {
                    Some(id) => js("Apple", a("PATCH", &format!("appInfoLocalizations/{id}"))?.send_json(json!({"data": {"type": "appInfoLocalizations", "id": id, "attributes": nat}})))?,
                    None => { nat["locale"] = json!(lang); js("Apple", a("POST", "appInfoLocalizations")?.send_json(json!({"data": {"type": "appInfoLocalizations", "attributes": nat,
                        "relationships": {"appInfo": {"data": {"type": "appInfos", "id": i}}}}})))? }
                };
            }
            said.push(format!("{lang} texts"));
            let s = shots(d);
            if s.is_empty() { continue; }
            let mut by: Vec<(&str, Vec<&PathBuf>)> = vec![];
            for f in &s {
                let ty = shot_type(png_wh(f)).ok_or(format!("{}: not an App Store screenshot size (PNG, e.g. 1290 × 2796 for iPhone or 2048 × 2732 for iPad)", f.file_name().unwrap_or_default().to_string_lossy()))?;
                match by.iter_mut().find(|b| b.0 == ty) { Some(b) => b.1.push(f), None => by.push((ty, vec![f])) }
            }
            let sets = js("Apple", a("GET", &format!("appStoreVersionLocalizations/{lid}/appScreenshotSets"))?.call())?;
            for (ty, fs) in by {
                say(&format!("Sending {} {lang} screenshots…", fs.len()));
                let sid = match sets["data"].as_array().into_iter().flatten().find(|x| x["attributes"]["screenshotDisplayType"] == ty).and_then(|x| x["id"].as_str()) {
                    Some(id) => { // the repo is the source: the old ones go
                        for old in js("Apple", a("GET", &format!("appScreenshotSets/{id}/appScreenshots"))?.call())?["data"].as_array().into_iter().flatten().filter_map(|x| x["id"].as_str()) {
                            js("Apple", a("DELETE", &format!("appScreenshots/{old}"))?.call())?;
                        }
                        id.to_string() }
                    None => js("Apple", a("POST", "appScreenshotSets")?.send_json(json!({"data": {"type": "appScreenshotSets", "attributes": {"screenshotDisplayType": ty},
                        "relationships": {"appStoreVersionLocalization": {"data": {"type": "appStoreVersionLocalizations", "id": lid}}}}})))?["data"]["id"].as_str().unwrap_or("").to_string(),
                };
                for f in &fs {
                    let bytes = read(f)?;
                    let r = js("Apple", a("POST", "appScreenshots")?.send_json(json!({"data": {"type": "appScreenshots", "attributes": {"fileName": f.file_name().unwrap_or_default().to_string_lossy(), "fileSize": bytes.len()},
                        "relationships": {"appScreenshotSet": {"data": {"type": "appScreenshotSets", "id": sid}}}}})))?;
                    put_ops(&r["data"]["attributes"]["uploadOperations"], &bytes)?;
                    let id = r["data"]["id"].as_str().ok_or("Apple gave no screenshot id")?;
                    js("Apple", a("PATCH", &format!("appScreenshots/{id}"))?.send_json(json!({"data": {"type": "appScreenshots", "id": id, "attributes": {"uploaded": true, "sourceFileChecksum": md5(f)?}}})))?;
                }
            }
            said.push(format!("{} {lang} screenshots", s.len()));
        }
    }
    Ok(format!("App Store Connect: {}", said.join(", ")))
}

/// Apple's upload operations: each one a part of the file to PUT (or what `method` says) with its own headers.
fn put_ops(ops: &Value, bytes: &[u8]) -> R<()> {
    for op in ops.as_array().ok_or("Apple gave no upload operations")? {
        let (off, len) = (op["offset"].as_u64().unwrap_or(0) as usize, op["length"].as_u64().unwrap_or(bytes.len() as u64) as usize);
        let part = bytes.get(off..off.saturating_add(len).min(bytes.len())).ok_or("Apple asked for a part past the file's end")?;
        let mut r = ureq::request(op["method"].as_str().unwrap_or("PUT"), op["url"].as_str().ok_or("upload operation without url")?).timeout(Duration::from_secs(900));
        for h in op["requestHeaders"].as_array().into_iter().flatten() { if let (Some(n), Some(v)) = (h["name"].as_str(), h["value"].as_str()) { r = r.set(n, v); } }
        r.send_bytes(part).map_err(|e| format!("sending a part to Apple failed: {e}"))?;
    }
    Ok(())
}

/// Width and height of a PNG (0, 0 = not a PNG).
fn png_wh(f: &Path) -> (u32, u32) {
    use std::io::Read;
    let mut b = [0u8; 24];
    std::fs::File::open(f).and_then(|mut h| h.read_exact(&mut b)).map_or((0, 0), |_| if &b[1..4] == b"PNG" {
        (u32::from_be_bytes(b[16..20].try_into().unwrap()), u32::from_be_bytes(b[20..24].try_into().unwrap())) } else { (0, 0) })
}
/// App Store screenshot slot for a size, either way up. ponytail: the iPhone and 13" iPad sizes; Watch, TV and Mac when asked
fn shot_type((w, h): (u32, u32)) -> Option<&'static str> {
    Some(match (w.min(h), w.max(h)) {
        (1320, 2868) | (1290, 2796) | (1260, 2736) => "APP_IPHONE_67",
        (1284, 2778) | (1242, 2688) => "APP_IPHONE_65",
        (1206, 2622) | (1179, 2556) => "APP_IPHONE_61",
        (1242, 2208) => "APP_IPHONE_55",
        (2064, 2752) | (2048, 2732) => "APP_IPAD_PRO_3GEN_129",
        _ => return None,
    })
}

/// (CFBundleShortVersionString, CFBundleVersion) from the .ipa's Info.plist (bsdtar reads zips; unzip where tar is GNU).
fn ipa_versions(ipa: &Path) -> R<(String, String)> {
    let d = std::env::temp_dir().join(format!("clauracle-ipa-{}", store::new_id()));
    let _ = std::fs::create_dir_all(&d);
    let ds = d.to_string_lossy().into_owned();
    let o = store::run("tar", &["-xf", &ipa.to_string_lossy(), "-C", &ds, "Payload/*.app/Info.plist"], None, &[]);
    if !o.ok { store::run("unzip", &["-o", "-q", &ipa.to_string_lossy(), "Payload/*.app/Info.plist", "-d", &ds], None, &[]); }
    let plist = std::fs::read_dir(d.join("Payload")).into_iter().flatten().flatten().map(|e| e.path().join("Info.plist")).find(|p| p.is_file()).and_then(|p| std::fs::read(p).ok());
    let _ = std::fs::remove_dir_all(&d);
    let kv = plist_strings(&plist.ok_or("no Info.plist found in the .ipa")?);
    let g = |k: &str| kv.iter().find(|x| x.0 == k).map(|x| x.1.clone()).ok_or(format!("the .ipa's Info.plist has no {k}"));
    Ok((g("CFBundleShortVersionString")?, g("CFBundleVersion")?))
}

/// Top-level string values of a property list, binary (bplist00) or XML.
fn plist_strings(b: &[u8]) -> Vec<(String, String)> {
    if !b.starts_with(b"bplist00") {
        let t = String::from_utf8_lossy(b);
        let re = regex::Regex::new(r"<key>([^<]+)</key>\s*<string>([^<]*)</string>").unwrap();
        return re.captures_iter(&t).map(|c| (c[1].to_string(), c[2].to_string())).collect();
    }
    (|| -> Option<Vec<(String, String)>> {
        let t = b.get(b.len().checked_sub(32)?..)?;
        let be = |s: &[u8]| s.iter().fold(0usize, |a, &x| a.wrapping_shl(8) | x as usize);
        let (os, rs, top, ot) = (t[6] as usize, t[7] as usize, be(&t[16..24]), be(&t[24..32]));
        let off = |i: usize| b.get(ot + i * os..ot + (i + 1) * os).map(be);
        let len = |p: usize| -> Option<(usize, usize)> { // (count, payload start)
            let m = (*b.get(p)? & 0xF) as usize;
            if m != 0xF { return Some((m, p + 1)); }
            let ib = *b.get(p + 1)?;
            if ib >> 4 != 1 { return None; }
            let k = 1usize << (ib & 0xF);
            Some((be(b.get(p + 2..p + 2 + k)?), p + 2 + k))
        };
        let s = |i: usize| -> Option<String> { let p = off(i)?; let (c, st) = len(p)?; match b.get(p)? >> 4 {
            5 => Some(String::from_utf8_lossy(b.get(st..st + c)?).into_owned()),
            6 => Some(String::from_utf16_lossy(&b.get(st..st + 2 * c)?.chunks(2).map(|x| u16::from_be_bytes([x[0], x[1]])).collect::<Vec<_>>())),
            _ => None } };
        let p = off(top)?;
        if b.get(p)? >> 4 != 0xD { return None; }
        let (c, st) = len(p)?;
        let r = |j: usize| b.get(st + j * rs..st + (j + 1) * rs).map(be);
        Some((0..c).filter_map(|j| Some((s(r(j)?)?, s(r(c + j)?)?))).collect())
    })().unwrap_or_default()
}

// ---- Steam (steamcmd with the build account; no public API takes builds) ----
/// What goes to Steam: store/steam/content/, else the newest Windows .zip (unpacked) or the folder of a built game .exe.
fn steam_content(p: &store::Project) -> R<(PathBuf, bool)> {
    let own = Path::new(&p.path).join("store/steam/content");
    if own.is_dir() { return Ok((own, false)); }
    let f = newest(&p.path, &["zip", "exe"]).ok_or("nothing to send: put the game's files in store/steam/content, or build a Windows .zip")?;
    if f.extension().is_some_and(|x| x.eq_ignore_ascii_case("zip")) { return Ok((f, true)); }
    // an installer (Tauri/NSIS/MSI bundle) isn't the game itself
    if f.components().any(|c| c.as_os_str() == "bundle") || f.file_name().is_some_and(|n| n.to_string_lossy().to_lowercase().contains("setup")) {
        return Err("the newest Windows build is an installer: put the game's files in store/steam/content, or build a .zip of them".into());
    }
    Ok((f.parent().unwrap_or(Path::new(".")).to_path_buf(), false))
}

fn steamcmd(say: &dyn Fn(&str)) -> R<PathBuf> {
    if let Some(p) = store::which("steamcmd") { return Ok(p); }
    let d = store::home().join("steamcmd");
    let exe = d.join(if cfg!(windows) { "steamcmd.exe" } else { "steamcmd.sh" });
    if exe.is_file() { return Ok(exe); }
    say("Getting Valve's steamcmd…");
    let (url, arc) = if cfg!(windows) { ("https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip", "steamcmd.zip") }
        else if cfg!(target_os = "macos") { ("https://steamcdn-a.akamaihd.net/client/installer/steamcmd_osx.tar.gz", "steamcmd.tgz") }
        else { ("https://steamcdn-a.akamaihd.net/client/installer/steamcmd_linux.tar.gz", "steamcmd.tgz") };
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    let mut body = vec![];
    use std::io::Read;
    ureq::get(url).timeout(Duration::from_secs(120)).call().map_err(|e| format!("steamcmd download: {e}"))?.into_reader().read_to_end(&mut body).map_err(|e| e.to_string())?;
    std::fs::write(d.join(arc), &body).map_err(|e| e.to_string())?;
    let o = store::run("tar", &["-xf", arc], Some(&d.to_string_lossy()), &[]);
    let _ = std::fs::remove_file(d.join(arc));
    if !o.ok || !exe.is_file() { return Err(format!("steamcmd didn't unpack: {}", o.stderr.trim())); }
    Ok(exe)
}

fn vdf_esc(s: &str) -> String { s.replace('\\', "\\\\").replace('"', "\\\"") }
fn app_build(app: &str, depot: &str, desc: &str, content: &Path, out: &Path) -> String {
    format!("\"AppBuild\"\n{{\n\t\"AppID\" \"{app}\"\n\t\"Desc\" \"{}\"\n\t\"ContentRoot\" \"{}\"\n\t\"BuildOutput\" \"{}\"\n\t\"Depots\"\n\t{{\n\t\t\"{depot}\"\n\t\t{{\n\t\t\t\"FileMapping\"\n\t\t\t{{\n\t\t\t\t\"LocalPath\" \"*\"\n\t\t\t\t\"DepotPath\" \".\"\n\t\t\t\t\"recursive\" \"1\"\n\t\t\t}}\n\t\t}}\n\t}}\n}}\n",
        vdf_esc(desc), vdf_esc(&content.to_string_lossy()), vdf_esc(&out.to_string_lossy()))
}

fn steam_up(p: &store::Project, env: &[(String, String)], code: Option<&str>, v: &str, say: &dyn Fn(&str)) -> R<String> {
    let (app, user, pw) = (get(env, "STEAM_APP_ID")?, get(env, "STEAM_BUILD_USER")?, get(env, "STEAM_BUILD_PASSWORD")?);
    let tmp = std::env::temp_dir().join(format!("clauracle-steam-{}", store::new_id()));
    std::fs::create_dir_all(tmp.join("out")).map_err(|e| e.to_string())?;
    let r = (|| -> R<String> {
        let own = Path::new(&p.path).join("store/steam/app_build.vdf");
        let vdf = if own.is_file() { own } else {
            let (mut content, zip) = steam_content(p)?;
            if zip {
                say("Unpacking the build…");
                let _ = std::fs::create_dir_all(tmp.join("content"));
                let o = store::run("tar", &["-xf", &content.to_string_lossy(), "-C", &tmp.join("content").to_string_lossy()], None, &[]);
                if !o.ok { return Err(format!("the .zip didn't unpack: {}", o.stderr.trim())); }
                content = tmp.join("content");
            }
            // Steam's convention: the first depot is the app ID + 1
            let depot = get(env, "STEAM_DEPOT_ID").map(String::from).unwrap_or_else(|_| app.parse::<u64>().map(|a| (a + 1).to_string()).unwrap_or_default());
            let f = tmp.join("app_build.vdf");
            std::fs::write(&f, app_build(app, &depot, &format!("Pubbi upload {v}"), &content, &tmp.join("out"))).map_err(|e| e.to_string())?;
            f
        };
        let exe = steamcmd(say)?;
        say("Sending the build to Steam…");
        // ponytail: the password is a command-line argument (steamcmd takes no other way unattended); visible to this user's own process list only
        let two = code.is_some_and(|c| c.starts_with("2fa:"));
        let c = code.map(|c| c.trim_start_matches("2fa:").trim().to_string()).filter(|c| !c.is_empty());
        let mut args: Vec<String> = vec![];
        if let (Some(c), true) = (&c, two) { args.extend(["+set_steam_guard_code".into(), c.clone()]); }
        args.extend(["+login".into(), user.into(), pw.into()]);
        if let (Some(c), false) = (&c, two) { args.push(c.clone()); }
        args.extend(["+run_app_build".into(), vdf.to_string_lossy().into_owned(), "+quit".into()]);
        let o = store::run(&exe.to_string_lossy(), &args.iter().map(String::as_str).collect::<Vec<_>>(), None, &[]);
        let all = format!("{}\n{}", o.stdout, o.stderr);
        if all.contains("Two-factor") || all.contains("two-factor") { return Err("steam_guard:2fa".into()); }
        if all.contains("Steam Guard") || all.contains("AccountLogonDenied") { return Err("steam_guard:mail".into()); }
        if all.contains("Invalid Password") || all.contains("InvalidPassword") { return Err("Steam refused STEAM_BUILD_USER and STEAM_BUILD_PASSWORD: check them in Settings".into()); }
        if let Some(l) = all.lines().find(|l| l.contains("Successfully finished AppID") || l.contains("Successfully finished appID")) {
            let bid = l.split("BuildID").nth(1).map(|s| s.trim_matches(|c: char| !c.is_ascii_digit()).to_string()).unwrap_or_default();
            return Ok(format!("Steam: build {bid} uploaded, not live: set it live on a branch in Steamworks › Builds").replace("build  ", "build "));
        }
        Err(format!("steamcmd: {}", all.lines().rev().find(|l| l.contains("ERROR") || l.contains("FAILED") || l.contains("Error")).unwrap_or("the upload didn't finish").trim()))
    })();
    let _ = std::fs::remove_dir_all(&tmp);
    r
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn plist_reads_binary_and_xml() {
        // dict {CFBundleVersion: "45", CFBundleShortVersionString: "1.2.3"}: objects 0 dict, 1-2 keys, 3-4 values; 1-byte offsets and refs
        let mut b = b"bplist00".to_vec();
        let mut offs = vec![b.len()];
        b.extend([0xD2, 1, 2, 3, 4]);
        for s in ["CFBundleVersion", "CFBundleShortVersionString", "45", "1.2.3"] {
            offs.push(b.len());
            if s.len() < 15 { b.push(0x50 | s.len() as u8); } else { b.extend([0x5F, 0x10, s.len() as u8]); }
            b.extend(s.as_bytes());
        }
        let ot = b.len();
        b.extend(offs.iter().map(|&o| o as u8));
        b.extend([0, 0, 0, 0, 0, 0, 1, 1]);
        b.extend(5u64.to_be_bytes()); b.extend(0u64.to_be_bytes()); b.extend((ot as u64).to_be_bytes());
        let kv = plist_strings(&b);
        assert_eq!(kv, vec![("CFBundleVersion".into(), "45".into()), ("CFBundleShortVersionString".into(), "1.2.3".into())]);
        let x = plist_strings(b"<plist><dict><key>CFBundleVersion</key>\n<string>7</string></dict></plist>");
        assert_eq!(x, vec![("CFBundleVersion".into(), "7".into())]);
        assert!(plist_strings(b"bplist00junk").is_empty());
    }
    #[test]
    fn shot_sizes_and_vdf() {
        assert_eq!(shot_type((2796, 1290)), Some("APP_IPHONE_67"));
        assert_eq!(shot_type((2048, 2732)), Some("APP_IPAD_PRO_3GEN_129"));
        assert_eq!(shot_type((1000, 1000)), None);
        let v = app_build("480", "481", "Pubbi upload 1.0", Path::new("C:\\game"), Path::new("C:\\out"));
        assert!(v.contains("\"AppID\" \"480\"") && v.contains("\"481\"") && v.contains("C:\\\\game") && !v.contains("SetLive"), "{v}");
    }
}
