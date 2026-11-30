//! Local web servers running out of the projects' folders: which project, who started them, ending one (ui/js/servers.js).
use crate::*;
use std::collections::HashMap;

struct Proc { ppid: u32, start: u64, name: String, cmd: String }
#[derive(Debug, PartialEq, Clone)]
struct Server { pid: String, port: u16, root: u32, start: u64, by: &'static str }

const RUNTIMES: [&str; 13] = ["node", "python", "python3", "py", "deno", "bun", "php", "ruby", "java", "dotnet", "hugo", "perl", "uvicorn"];
const SHELLS: [&str; 10] = ["cmd", "bash", "sh", "zsh", "fish", "dash", "powershell", "pwsh", "npm", "npx"];
fn runtime(n: &str) -> bool { RUNTIMES.contains(&n) || n.starts_with("python3.") }

/// `cmd` names something in the folder `dir` (both / and \, any case, Git Bash's /d/ for d:/).
fn names(cmd: &str, dir: &str) -> bool {
    let norm = |s: &str| { let mut s = s.to_lowercase().replace('\\', "/"); while s.contains("//") { s = s.replace("//", "/"); } s };
    let (c, d) = (norm(cmd), norm(dir).trim_end_matches('/').to_string());
    let msys = match d.as_bytes() { [l, b':', ..] => format!("/{}{}", *l as char, &d[2..]), _ => d.clone() };
    !d.is_empty() && [d, msys].iter().any(|d| c.match_indices(d.as_str()).any(|(i, _)| c[i + d.len()..].chars().next().is_none_or(|x| "/\"' ;&|".contains(x))))
}

/// by: ai = an AI session of this Pubbi, user = Run or the Terminal of this Pubbi, left = whoever started it is gone,
/// other = runs inside another program (an editor, the user's own terminal or CLI): never ended from here.
fn classify(procs: &HashMap<u32, Proc>, listen: &[(u16, u32)], projects: &[(String, String)], me: u32) -> Vec<Server> {
    let mut out: Vec<Server> = vec![];
    for &(port, id) in listen {
        let Some(p) = procs.get(&id).filter(|p| runtime(&p.name)) else { continue };
        // up through runtimes and shells: the server itself, what started it
        let (mut chain, mut at, mut above) = (vec![(id, p)], p, None);
        while let Some(up) = procs.get(&at.ppid).filter(|u| u.start <= at.start && at.ppid > 1 && chain.len() < 20) {
            if at.ppid == me || !(runtime(&up.name) || SHELLS.contains(&up.name.as_str())) { above = Some(at.ppid); break }
            chain.push((at.ppid, up)); at = up;
        }
        let by = match above {
            None => "left",
            Some(a) if a == me => "user",
            Some(a) => {
                let (mut a, mut ai, mut n) = (a, false, 0);
                loop { // an AI's CLI, and ours above it?
                    if a == me { break if ai { "ai" } else { "user" } }
                    let Some(u) = procs.get(&a).filter(|_| n < 20) else { break "other" };
                    ai |= u.name == "claude" || u.name == "opencode";
                    a = u.ppid; n += 1;
                }
            }
        };
        let Some((pid, _)) = projects.iter().filter(|(_, d)| chain.iter().any(|(_, c)| names(&c.cmd, d))).max_by_key(|(_, d)| d.len()) else { continue };
        // end from the topmost real program down: a shell above it can be the user's Terminal and ends by itself
        let root = chain.iter().rev().find(|(_, c)| runtime(&c.name)).map_or(id, |c| c.0);
        let s = Server { pid: pid.clone(), port, root, start: p.start, by };
        if !out.iter().any(|o| o.port == port && o.pid == s.pid) { out.push(s); }
    }
    out
}

#[cfg(windows)]
fn look() -> (HashMap<u32, Proc>, Vec<(u16, u32)>) {
    // one PowerShell, about a second: netstat has no command lines
    const PS: &str = r#"[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-NetTCPConnection -State Listen | ForEach-Object { "L`t$($_.LocalPort)`t$($_.OwningProcess)" }
Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,CommandLine,CreationDate | ForEach-Object { $t = if ($_.CreationDate) { [long]($_.CreationDate.ToUniversalTime() - [datetime]'1970-01-01').TotalSeconds } else { 0 }; "P`t$($_.ProcessId)`t$($_.ParentProcessId)`t$t`t$($_.Name)`t$(($_.CommandLine + '') -replace '\s+', ' ')" }"#;
    let t = store::command(std::path::Path::new("powershell")).args(["-NoProfile", "-NonInteractive", "-Command", PS]).output().map(|o| String::from_utf8_lossy(&o.stdout).into_owned()).unwrap_or_default();
    let (mut procs, mut listen) = (HashMap::new(), vec![]);
    for l in t.lines() {
        let f: Vec<&str> = l.splitn(6, '\t').collect();
        match f[..] {
            ["L", port, id] => if let (Ok(p), Ok(i)) = (port.parse(), id.trim().parse()) { listen.push((p, i)) },
            ["P", id, pp, t, name, cmd] => if let Ok(i) = id.parse() {
                procs.insert(i, Proc { ppid: pp.parse().unwrap_or(0), start: t.parse().unwrap_or(0), name: name.to_lowercase().trim_end_matches(".exe").into(), cmd: cmd.into() });
            },
            _ => {}
        }
    }
    (procs, listen)
}
#[cfg(not(windows))]
fn look() -> (HashMap<u32, Proc>, Vec<(u16, u32)>) {
    let run = |c: &str, a: &[&str]| std::process::Command::new(c).args(a).output().map(|o| String::from_utf8_lossy(&o.stdout).into_owned()).unwrap_or_default();
    let mut procs: HashMap<u32, Proc> = run("ps", &["-axo", "pid=,ppid=,command="]).lines().filter_map(|l| {
        let mut f = l.split_whitespace();
        let (id, pp) = (f.next()?.parse().ok()?, f.next()?.parse().ok()?);
        let cmd = f.collect::<Vec<_>>().join(" ");
        let name = cmd.split(' ').next()?.rsplit('/').next()?.to_lowercase();
        Some((id, Proc { ppid: pp, start: 0, name, cmd }))
    }).collect();
    let mut listen = vec![];
    let mut id = 0u32;
    for l in run("lsof", &["-nP", "-iTCP", "-sTCP:LISTEN", "-Fpn"]).lines() {
        if let Some(p) = l.strip_prefix('p') { id = p.parse().unwrap_or(0) }
        else if let Some(p) = l.strip_prefix('n').and_then(|n| n.rsplit(':').next()?.parse().ok()) { listen.push((p, id)) }
    }
    // the folder it runs in counts as named
    let ids: Vec<String> = listen.iter().filter(|(_, i)| procs.get(i).is_some_and(|p| runtime(&p.name))).map(|(_, i)| i.to_string()).collect();
    if !ids.is_empty() {
        for l in run("lsof", &["-a", "-p", &ids.join(","), "-d", "cwd", "-Fpn"]).lines() {
            if let Some(p) = l.strip_prefix('p') { id = p.parse().unwrap_or(0) }
            else if let (Some(d), Some(p)) = (l.strip_prefix('n'), procs.get_mut(&id)) { p.cmd += &format!(" {d}"); }
        }
    }
    (procs, listen)
}

fn now_running(st: &Arc<State>) -> Vec<Server> {
    let projects: Vec<_> = st.cfg.lock().unwrap().projects.iter().map(|p| (p.id.clone(), p.path.clone())).collect();
    let (procs, listen) = look();
    classify(&procs, &listen, &projects, std::process::id())
}

#[tauri::command(async)]
pub(crate) fn servers(st: St) -> Vec<Value> {
    now_running(&st).into_iter().map(|s| json!({"pid": s.pid, "port": s.port, "root": s.root, "start": s.start, "by": s.by})).collect()
}

/// Looks again first: the process must still be that project's server, and nobody else's.
#[tauri::command(async)]
pub(crate) fn server_stop(st: St, pid: String, port: u16, root: u32) -> R<()> {
    let s = now_running(&st).into_iter().find(|s| s.pid == pid && s.port == port && s.root == root).ok_or("it isn't running any more")?;
    if s.by == "other" { return Err("another program on this computer runs it: stop it there".into()) }
    kill_tree(s.root);
    Ok(())
}

#[cfg(test)]
#[test]
fn servers_are_told_apart() {
    let p = |ppid, start, name: &str, cmd: &str| Proc { ppid, start, name: name.into(), cmd: cmd.into() };
    let w = r#"node "D:\Dev\me\wealth\node_modules\.bin\\..\expo\bin\cli" start"#;
    let procs: HashMap<u32, Proc> = [
        (1000, p(1, 1, "pubbi", "pubbi.exe")), (1001, p(1000, 2, "claude", r"claude --add-dir D:\Dev\me\app")),
        (10, p(11, 5, "node", w)), (11, p(12, 5, "cmd", "cmd /c expo")), (12, p(13, 5, "node", "npm run web")), (13, p(14, 5, "bash", "bash npm run web")), // 14 is gone
        (20, p(21, 9, "node", r"node D:\Dev\me\app\node_modules\vite")), (21, p(1001, 8, "bash", "bash -c x")), // the AI's
        (30, p(31, 9, "node", r"node d:/dev/me/app/s.js")), (31, p(1000, 8, "bash", "bash")), // Terminal
        (40, p(41, 9, "node", r"node D:\Dev\me\app\s.js")), (41, p(42, 8, "cmd", "cmd")), (42, p(1, 1, "windowsterminal", "wt")), // the user's own
        (50, p(1001, 9, "node", "node C:/x/playwright-mcp")), // an MCP server of the session: no project
        (60, p(1, 9, "postgres", r"postgres D:\Dev\me\app")), (70, p(10, 3, "node", r"node D:\Dev\me\app2\s.js")), // not app, and older than its reused parent id
        (80, p(81, 9, "python3.12", "python3.12 -m http.server")), (81, p(1001, 8, "bash", "bash -c 'cd /d/Dev/me/app && python'")),
    ].into_iter().collect();
    let pr = [("W", r"D:\Dev\me\wealth"), ("A", r"D:\Dev\me\app")].map(|(a, b)| (a.to_string(), b.to_string()));
    let l = [(3000, 10), (5173, 20), (4000, 30), (4001, 40), (9000, 50), (5432, 60), (7000, 70), (8000, 80)];
    let got: Vec<_> = classify(&procs, &l, &pr, 1000).into_iter().map(|s| (s.pid, s.port, s.root, s.by)).collect();
    let s = String::from;
    assert_eq!(got, [(s("W"), 3000, 12, "left"), (s("A"), 5173, 20, "ai"), (s("A"), 4000, 30, "user"), (s("A"), 4001, 40, "other"), (s("A"), 8000, 80, "ai")]);
}

/// Against this computer: cargo test servers_live -- --ignored --nocapture
#[cfg(test)]
#[test]
#[ignore]
fn servers_live() {
    let t = std::time::Instant::now();
    let (p, l) = look();
    println!("{} processes, {} listening, {:?}", p.len(), l.len(), t.elapsed());
    assert!(p.contains_key(&std::process::id()) && !l.is_empty());
}
