//! .env files: find, parse, write.
use super::*;

pub(crate) fn find_file(dir: &Path, name: &str) -> Option<PathBuf> {
    for e in std::fs::read_dir(dir).ok()?.flatten() {
        let p = e.path();
        if p.is_dir() {
            if let Some(f) = find_file(&p, name) {
                return Some(f);
            }
        } else if p.file_name().map_or(false, |n| n == name) && p.parent().map_or(false, |d| d.ends_with("bin")) {
            return Some(p);
        }
    }
    None
}

// ---- .env files: keys are shown, values stay masked in the UI until revealed ----

pub fn env_files(dir: &str) -> Vec<String> {
    let mut f: Vec<String> = std::fs::read_dir(dir).into_iter().flatten().flatten()
        .map(|e| e.file_name().to_string_lossy().to_string())
        .filter(|n| n == ".env" || n.starts_with(".env.")).collect();
    f.sort();
    f
}

/// KEY=value pairs in file order; comments and blank lines are kept on write.
pub fn env_parse(text: &str) -> Vec<(String, String)> {
    text.lines().filter_map(|l| {
        let l = l.trim().trim_start_matches("export ");
        if l.starts_with('#') { return None; }
        let (k, v) = l.split_once('=')?;
        let v = v.trim();
        let v = if v.len() >= 2 && v.starts_with('"') && v.ends_with('"') {
            unescape(&v[1..v.len() - 1])
        } else if v.len() >= 2 && v.starts_with('\'') && v.ends_with('\'') {
            v[1..v.len() - 1].to_string()
        } else {
            v.to_string()
        };
        Some((k.trim().to_string(), v))
    }).collect()
}

/// #129 local signing: .env keys the bundler reads → build/deploy step env. tauri build on macOS imports APPLE_CERTIFICATE
/// into a temp keychain (or uses APPLE_SIGNING_IDENTITY from the login keychain) + notarizes w/ APPLE_ID/PASSWORD/TEAM_ID
/// or APPLE_API_*; Windows signs via tauri.conf signCommand/certificateThumbprint, AZURE_* feed trusted-signing-cli.
/// Empty values dropped (empty APPLE_CERTIFICATE would make tauri fail instead of skip).
pub fn sign_env(dir: &str) -> Vec<(String, String)> {
    let text = std::fs::read_to_string(std::path::Path::new(dir).join(".env")).unwrap_or_default();
    env_parse(&text).into_iter().filter(|(k, v)| !v.is_empty()
        && (k.starts_with("APPLE_") || k.starts_with("AZURE_") || k.starts_with("TAURI_SIGNING_") || k.starts_with("WINDOWS_CERTIFICATE"))).collect()
}

pub(crate) fn unescape(s: &str) -> String {
    let (mut out, mut it) = (String::new(), s.chars());
    while let Some(c) = it.next() {
        if c != '\\' {
            out.push(c);
            continue;
        }
        match it.next() {
            Some('n') => out.push('\n'),
            Some(o) => out.push(o),
            None => out.push('\\'),
        }
    }
    out
}

/// Set (Some) or delete (None) one key, keeping everything else in the file as it was.
/// temp + rename in the same dir: a crash mid-write never leaves a truncated file (settings.json, .env)
pub fn write_atomic(path: &std::path::Path, data: &[u8]) -> std::io::Result<()> {
    let tmp = path.with_extension(format!("{}clauracle-tmp", path.extension().map(|e| e.to_string_lossy().to_string() + ".").unwrap_or_default()));
    std::fs::write(&tmp, data)?;
    std::fs::rename(&tmp, path).inspect_err(|_| { let _ = std::fs::remove_file(&tmp); })
}

/// .env keys set from a FRESH read right before writing (callers used text read before a slow network call → lost edits)
pub fn env_put(path: &std::path::Path, kv: &[(&str, Option<&str>)]) -> Result<(), String> {
    let mut t = match env_text(path) {
        Ok(t) => t,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => String::new(),
        Err(e) => return Err(format!("{} can't be read, not changed: {e}", path.display())), // never overwrite what we couldn't read
    };
    for (k, v) in kv { t = env_set(&t, k, *v); }
    if let Some(s) = dev_slot(path) { return kc_put(&s, &t); }
    write_atomic(path, t.as_bytes()).map_err(|e| e.to_string())
}

// Developer account keys (Settings > Accounts) live in the OS keychain, never on disk: a path from dev_file() only names them.
// Windows keeps at most 2560 bytes an entry and a signing certificate is bigger, so the text is split over entries
// "<slot>#0", "#1"…, and "<slot>#n" holds how many. An older plain file is moved in on its first read, checked, then deleted.
fn dev_slot(path: &Path) -> Option<String> {
    let stem = path.file_stem()?.to_string_lossy();
    (path.parent()? == home().join("dev") && path.extension()? == "env").then(|| format!("devfile:{stem}"))
}
fn kc(name: &str) -> Option<keyring::Entry> { keyring::Entry::new(keyring_name(), name).ok() }
fn kc_get(s: &str) -> Option<String> {
    let n: usize = kc(&format!("{s}#n"))?.get_password().ok()?.parse().ok()?;
    (0..n).map(|i| kc(&format!("{s}#{i}"))?.get_password().ok()).collect()
}
/// Writes the text in pieces (at most 1000 UTF-16 units each: Windows stores UTF-16), reads it back, then drops pieces an older, longer text left.
fn kc_put(s: &str, t: &str) -> Result<(), String> {
    let old: usize = kc(&format!("{s}#n")).and_then(|e| e.get_password().ok()).and_then(|n| n.parse().ok()).unwrap_or(0);
    let (mut parts, mut cur, mut units) = (vec![], String::new(), 0);
    for c in t.chars() { if units + c.len_utf16() > 1000 { parts.push(std::mem::take(&mut cur)); units = 0; } cur.push(c); units += c.len_utf16(); }
    if !cur.is_empty() { parts.push(cur); }
    let set = |k: String, v: &str| kc(&k).ok_or("no keychain".to_string())?.set_password(v).map_err(|e| format!("the keychain refused the key: {e}"));
    for (i, p) in parts.iter().enumerate() { set(format!("{s}#{i}"), p)?; }
    set(format!("{s}#n"), &parts.len().to_string())?;
    if kc_get(s).as_deref() != Some(t) { return Err("the keychain didn't keep the keys".into()); }
    for i in parts.len()..old { if let Some(e) = kc(&format!("{s}#{i}")) { let _ = e.delete_credential(); } }
    Ok(())
}
/// A .env file's text; a developer account's from the keychain (moving an older plain file in first).
pub fn env_text(path: &Path) -> std::io::Result<String> {
    let Some(s) = dev_slot(path) else { return std::fs::read_to_string(path) };
    if let Some(t) = kc_get(&s) { return Ok(t); }
    let t = std::fs::read_to_string(path)?;
    if kc_put(&s, &t).is_ok() { let _ = std::fs::remove_file(path); } // only once the keychain holds the same text
    Ok(t)
}
/// A removed developer account: its keys go from the keychain (and an older plain file from disk).
pub fn dev_drop(path: &Path) {
    let _ = std::fs::remove_file(path);
    let Some(s) = dev_slot(path) else { return };
    let n: usize = kc(&format!("{s}#n")).and_then(|e| e.get_password().ok()).and_then(|n| n.parse().ok()).unwrap_or(0);
    for k in (0..n).map(|i| format!("{s}#{i}")).chain([format!("{s}#n")]) { if let Some(e) = kc(&k) { let _ = e.delete_credential(); } }
}

pub fn env_set(text: &str, key: &str, value: Option<&str>) -> String {
    let quote = |v: &str| if v.chars().any(|c| c.is_whitespace() || "#\"'\\$".contains(c)) {
        format!("\"{}\"", v.replace('\\', "\\\\").replace('"', "\\\"").replace('\n', "\\n"))
    } else { v.to_string() };
    let mut found = false;
    let mut out: Vec<String> = text.lines().filter_map(|l| {
        let t = l.trim().trim_start_matches("export ");
        if t.split_once('=').map_or(false, |(k, _)| k.trim() == key) && !t.starts_with('#') {
            found = true;
            return value.map(|v| format!("{key}={}", quote(v)));
        }
        Some(l.to_string())
    }).collect();
    if !found {
        if let Some(v) = value { out.push(format!("{key}={}", quote(v))); }
    }
    out.join("\n") + "\n"
}

/// Developer account keys in the keychain: a certificate-sized text split and joined again, a shorter one drops the extra pieces,
/// an older plain file moves in, removal clears it. Runs against the test keychain name ("pubbi-test"), so it sets PUBBI_HOME
/// for the whole process: run it alone (`cargo test dev_keys_in_keychain -- --ignored`).
#[test]
#[ignore]
fn dev_keys_in_keychain() {
    let home = std::env::temp_dir().join(format!("pubbi-kc-{}", std::process::id()));
    std::fs::create_dir_all(home.join("dev")).unwrap();
    std::env::set_var("PUBBI_HOME", &home);
    let f = dev_file("kctest-1").unwrap();
    let big: String = (0..4200).map(|i| ['a', 'é', '\n', '😀', 'Z'][i % 5]).collect(); // longer than one Windows entry, with UTF-16 pairs
    env_put(&f, &[("APPLE_CERTIFICATE", Some(big.as_str())), ("APPLE_TEAM_ID", Some("ABC123"))]).unwrap();
    assert!(!f.exists(), "nothing on disk");
    let got = env_parse(&env_text(&f).unwrap());
    assert_eq!(got.iter().find(|(k, _)| k == "APPLE_CERTIFICATE").unwrap().1, big);
    let s = dev_slot(&f).unwrap();
    let n = |s: &str| kc(&format!("{s}#n")).unwrap().get_password().unwrap().parse::<usize>().unwrap();
    let many = n(&s);
    assert!(many > 3);
    env_put(&f, &[("APPLE_CERTIFICATE", None)]).unwrap(); // shorter: the extra pieces go
    assert_eq!(n(&s), 1);
    assert!(kc(&format!("{s}#{}", many - 1)).unwrap().get_password().is_err());
    assert_eq!(env_parse(&env_text(&f).unwrap()), vec![("APPLE_TEAM_ID".to_string(), "ABC123".to_string())]);
    dev_drop(&f);
    assert!(kc_get(&s).is_none());
    // an older plain file moves in on its first read, then is gone from disk
    let g = dev_file("kctest-2").unwrap();
    std::fs::write(&g, "VERCEL_TOKEN=abc\n").unwrap();
    assert_eq!(env_parse(&env_text(&g).unwrap()), vec![("VERCEL_TOKEN".to_string(), "abc".to_string())]);
    assert!(!g.exists());
    assert_eq!(env_parse(&env_text(&g).unwrap()), vec![("VERCEL_TOKEN".to_string(), "abc".to_string())]);
    dev_drop(&g);
    assert!(kc_get(&dev_slot(&g).unwrap()).is_none());
    let _ = std::fs::remove_dir_all(&home);
}
