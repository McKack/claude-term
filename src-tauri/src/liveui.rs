// Dogfooding without rebuilds: when ~/.clauracle/live-ui names a ui/ folder, the page is served from that folder
// instead of the copy built into the exe, and a saved change shows at once (.css swaps in place, anything else reloads).
// Checks and test homes never use it. Release users have no such file, so nothing changes for them.
use std::{borrow::Cow, path::{Path, PathBuf}, time::{Duration, SystemTime}};
use tauri::utils::assets::{AssetKey, AssetsIter, CspHash};
use tauri::{Assets, Manager, Runtime};

pub fn dir() -> Option<PathBuf> {
    if crate::store::test_home().is_some() { return None; }
    let p = PathBuf::from(std::fs::read_to_string(crate::store::home().join("live-ui")).ok()?.trim());
    p.join("index.html").is_file().then_some(p)
}

struct Nothing;
impl<R: Runtime> Assets<R> for Nothing {
    fn get(&self, _: &AssetKey) -> Option<Cow<'_, [u8]>> { None }
    fn iter(&self) -> Box<AssetsIter<'_>> { Box::new(std::iter::empty()) }
    fn csp_hashes(&self, _: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> { Box::new(std::iter::empty()) }
}

struct Disk<R: Runtime> { dir: PathBuf, inner: Box<dyn Assets<R>> }
impl<R: Runtime> Assets<R> for Disk<R> {
    fn setup(&self, app: &tauri::App<R>) { self.inner.setup(app) }
    fn get(&self, k: &AssetKey) -> Option<Cow<'_, [u8]>> {
        let rel = k.as_ref().trim_start_matches('/');
        if rel.split(['/', '\\']).any(|s| s == "..") { return self.inner.get(k); }
        std::fs::read(self.dir.join(rel)).ok().map(Cow::Owned).or_else(|| self.inner.get(k))
    }
    fn iter(&self) -> Box<AssetsIter<'_>> { self.inner.iter() }
    fn csp_hashes(&self, p: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> { self.inner.csp_hashes(p) }
}

/// Serve the page from `dir`; files missing there still come from the built-in copy.
pub fn serve<R: Runtime>(c: &mut tauri::Context<R>, dir: PathBuf) {
    let inner = c.set_assets(Box::new(Nothing));
    c.set_assets(Box::new(Disk { dir, inner }));
}

/// Newest change time of the folder's .css files and of everything else.
fn stamps(d: &Path, out: &mut (SystemTime, SystemTime)) {
    for e in std::fs::read_dir(d).into_iter().flatten().flatten() {
        let p = e.path();
        if p.is_dir() { stamps(&p, out); continue; }
        let Ok(t) = e.metadata().and_then(|m| m.modified()) else { continue };
        let slot = if p.extension().is_some_and(|x| x == "css") { &mut out.0 } else { &mut out.1 };
        if t > *slot { *slot = t; }
    }
}

pub fn watch<R: Runtime>(app: tauri::AppHandle<R>, dir: PathBuf) {
    std::thread::spawn(move || {
        let now = |d: &Path| { let mut s = (SystemTime::UNIX_EPOCH, SystemTime::UNIX_EPOCH); stamps(d, &mut s); s };
        let mut last = now(&dir);
        loop {
            std::thread::sleep(Duration::from_millis(500));
            let mut seen = now(&dir);
            if seen == last { continue; }
            loop { std::thread::sleep(Duration::from_millis(300)); let s = now(&dir); if s == seen { break; } seen = s; } // wait until the saves settle
            let js = if seen.1 != last.1 { "sessionStorage.liveUi = 1; location.reload()" }
                else { "document.querySelectorAll('link[rel=stylesheet]').forEach(l => { const u = new URL(l.href); u.searchParams.set('t', Date.now()); l.href = u; }); toast('The look was updated from your changes.', 'ok', null, false)" };
            if let Some(w) = app.get_webview("main") { let _ = w.eval(js); } // #81: never get_webview_window
            last = seen;
        }
    });
}
