// The project's one change file: docs/CHANGELOG.md (CHANGELOG.md at the root when a project already keeps it there).
// One short user-facing line per change under "## Unreleased", newest first; a release turns that heading into "## <version>".
use std::path::{Path, PathBuf};

pub fn change_file(dir: &str) -> PathBuf {
    let (docs, root) = (Path::new(dir).join("docs/CHANGELOG.md"), Path::new(dir).join("CHANGELOG.md"));
    if !docs.is_file() && root.is_file() { root } else { docs }
}

/// The bullets of one section: `## <v>` (with or without a "v"), or `## Unreleased` when v is "".
fn section<'a>(text: &'a str, v: &str) -> Vec<&'a str> {
    let v = v.trim_start_matches('v');
    let head = |l: &str| l.strip_prefix("## ").map(|h| { let h = h.split_whitespace().next().unwrap_or("").trim_start_matches('v'); if v.is_empty() { h.eq_ignore_ascii_case("unreleased") } else { h == v } });
    text.lines().skip_while(|l| head(l) != Some(true)).skip(1).take_while(|l| !l.starts_with("## ")).filter(|l| l.trim_start().starts_with("- ")).collect()
}

/// What changed lately: the newest `n` lines of the change file (its first section with any), else an old CHANGES.md.
pub fn changes_done(dir: &str, n: usize) -> Vec<String> {
    let text = std::fs::read_to_string(change_file(dir)).unwrap_or_default();
    let mut out: Vec<&str> = vec![];
    for l in text.lines() {
        if l.starts_with("## ") && !out.is_empty() { break; }
        if let Some(x) = l.trim_start().strip_prefix("- ") { out.push(x); }
    }
    let old = if out.is_empty() { std::fs::read_to_string(Path::new(dir).join("CHANGES.md")).unwrap_or_default() } else { String::new() };
    if out.is_empty() { out = old.lines().filter_map(|l| l.trim_start().strip_prefix("- ")).collect(); }
    out.into_iter().take(n).map(|l| l.split_once(": ").filter(|(d, _)| d.len() <= 12 && d.starts_with("20")).map_or(l, |(_, rest)| rest).to_string()).collect() // drop a "2026-11-04: " prefix
}

/// Release notes for version v: its own section, else what is under Unreleased. None = nothing written (GitHub makes notes).
pub fn change_notes(dir: &str, v: &str) -> Option<String> {
    let text = std::fs::read_to_string(change_file(dir)).ok()?;
    let s = section(&text, v);
    let s = if s.is_empty() { section(&text, "") } else { s };
    (!s.is_empty()).then(|| s.join("\n"))
}

/// After a release: "## Unreleased" becomes "## <v>" and a fresh empty Unreleased goes above it. Nothing to do = Ok(false).
pub fn change_ship(dir: &str, v: &str) -> std::io::Result<bool> {
    let f = change_file(dir);
    let Ok(text) = std::fs::read_to_string(&f) else { return Ok(false) };
    let v = v.trim_start_matches('v');
    if section(&text, "").is_empty() || !section(&text, v).is_empty() { return Ok(false); }
    let Some(i) = text.lines().position(|l| l.strip_prefix("## ").is_some_and(|h| h.trim().eq_ignore_ascii_case("unreleased"))) else { return Ok(false) };
    let out: Vec<String> = text.lines().enumerate().flat_map(|(n, l)| if n == i { vec!["## Unreleased".into(), String::new(), format!("## {v}")] } else { vec![l.to_string()] }).collect();
    super::write_atomic(&f, (out.join("\n") + "\n").as_bytes()).map(|_| true)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn change_file_sections() {
        let d = std::env::temp_dir().join("pubbi-changes-test");
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(d.join("docs")).unwrap();
        let ds = d.to_str().unwrap();
        assert!(change_file(ds).ends_with("docs/CHANGELOG.md"));
        std::fs::write(d.join("CHANGES.md"), "# Changes\n\n- 2026-11-04: Newest: thing\n- Older\n").unwrap();
        assert_eq!(changes_done(ds, 3), ["Newest: thing", "Older"]); // old file until the new one has lines
        std::fs::write(d.join("docs/CHANGELOG.md"), "# Changelog\n\n## Unreleased\n- New A\n- New B\n\n## 0.2.0\n- Old C\n").unwrap();
        assert_eq!(changes_done(ds, 3), ["New A", "New B"]);
        assert_eq!(change_notes(ds, "v0.2.0").unwrap(), "- Old C");
        assert_eq!(change_notes(ds, "0.3.0").unwrap(), "- New A\n- New B");
        assert!(change_ship(ds, "v0.3.0").unwrap());
        let t = std::fs::read_to_string(d.join("docs/CHANGELOG.md")).unwrap();
        assert!(t.contains("## Unreleased\n\n## 0.3.0\n- New A"), "{t}");
        assert!(!change_ship(ds, "0.3.0").unwrap()); // nothing left under Unreleased
        assert!(changes_done(ds, 1) == ["New A"]); // empty Unreleased: the newest version's lines
        let _ = std::fs::remove_dir_all(&d);
    }
}
