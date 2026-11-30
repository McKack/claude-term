//! OpenCode backend spike (#599): `opencode serve` (HTTP + SSE, basic auth) behind the `Backend` trait.
//! Not wired into turn.rs yet (see HANDOVER / issue #599 for the mapping). `translate` turns OpenCode events into
//! the stream-json shaped messages `turn::show` already consumes; `Server::events` is the blocking SSE reader.
use super::Backend;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader};
use std::process::{Child, Stdio};

pub struct Server { pub base: String, auth: String, pub session: String, pub resumed: bool, child: std::sync::Mutex<Child> }

pub(crate) fn b64(s: impl AsRef<[u8]>) -> String {
    const T: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut o = String::new();
    for c in s.as_ref().chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        for i in 0..4 { if i <= c.len() { o.push(T[(n >> (18 - 6 * i) & 63) as usize] as char) } else { o.push('=') } }
    }
    o
}

/// OpenCode config: `entry` = (id, provider JSON) of a custom provider (an account that isn't Claude, or the local llama-server),
/// `mcp` = Clauracle's tools (`mcpserve`), which OpenCode names `clauracle_<tool>`. Goes in OPENCODE_CONFIG_CONTENT (the key never hits a disk).
pub fn config(entry: Option<(&str, Value)>, mcp: &str) -> Value {
    let mut c = json!({});
    if let Some((id, p)) = entry { c["provider"] = json!({id: p}); }
    if !mcp.is_empty() { c["mcp"] = json!({"clauracle": {"type": "remote", "url": mcp, "enabled": true}}); }
    c
}

/// Model id + custom provider for an account (see `account_entry`); `local` = (url, window) of the running llama-server for a local account.
pub fn provider_for(a: &crate::store::Account, key: &str, local: Option<(&str, u64)>) -> Result<(String, Option<(&'static str, Value)>), String> {
    if a.provider == "local" {
        let (url, ctx) = local.ok_or("the local model isn't running")?;
        Ok((format!("local/{}", a.model), Some(("local", local_entry(url, &a.model, ctx)))))
    } else if a.provider != "opencode" {
        let (m, e) = account_entry(a, key)?;
        Ok((format!("clauracle/{m}"), Some(("clauracle", e))))
    } else {
        let m = if a.model.is_empty() { "opencode/big-pickle" } else { &a.model };
        Ok((if a.effort.is_empty() { m.to_string() } else { format!("{m}#{}", a.effort) }, None))
    }
}

/// OpenCode's own model list (free ones and any provider it is signed in to), each with its effort levels (variants).
pub fn models() -> Result<Vec<Value>, String> {
    let s = Server::spawn(&std::env::temp_dir().to_string_lossy(), &Value::Null)?;
    let r = s.models();
    s.stop();
    r
}

/// Best score first: the order of the model menus, and the one `pick` goes through.
fn model_list(r: &Value) -> Vec<Value> {
    let mut ms: Vec<Value> = r["data"].as_array().into_iter().flatten().filter(|m| m["type"] == "chat" && m["enabled"] != false && m["status"] != "deprecated").map(|m| json!({
        "v": format!("{}/{}", m["providerID"].as_str().unwrap_or(""), m["id"].as_str().unwrap_or("")), "l": m["name"],
        "e": m["variants"].as_array().into_iter().flatten().filter_map(|v| v["id"].as_str()).collect::<Vec<_>>(),
        "free": m["cost"].as_array().is_some_and(|c| c.iter().all(|c| c["input"] == 0 && c["output"] == 0)) && m["providerID"] == "opencode",
        "s": score(m["id"].as_str().unwrap_or("")),
    })).collect();
    ms.sort_by_key(|m| std::cmp::Reverse(m["s"].as_u64())); // stable: equal ones keep OpenCode's order
    ms
}

/// Words a model id holds → its coding score, first match wins: the families OpenCode serves, rated as in the page's MSCORE
/// (settings.js, change them together). Names it can't rate score 0.
const SCORES: &[(&str, u64)] = &[("claude opus", 92), ("claude sonnet", 88), ("claude haiku", 74), ("claude", 70), ("gpt-5 nano", 58), ("gpt-5 mini", 72),
    ("gpt-5 codex", 90), ("gpt-5", 88), ("gemini pro", 89), ("gemini flash-lite", 60), ("gemini flash", 78), ("grok code", 74), ("grok fast", 74), ("grok", 84), ("deepseek", 77),
    ("qwen coder", 78), ("qwen", 76), ("kimi", 80), ("glm", 79), ("big-pickle", 79), ("minimax", 77), ("mimo", 66), ("nemotron", 62), ("hy4", 58)];
fn score(id: &str) -> u64 { let id = id.to_lowercase(); SCORES.iter().find(|(w, _)| w.split(' ').all(|w| id.contains(w))).map_or(0, |s| s.1) }

/// (account, model) → until when (unix secs) it is left alone. Gone at restart: the first failed turn fills it again.
static OUT: std::sync::Mutex<std::collections::BTreeMap<(String, String), f64>> = std::sync::Mutex::new(std::collections::BTreeMap::new());

/// An event that says this model can't go on now (its limit, no credit, unavailable) → how many seconds to leave it alone.
/// OpenCode retries short waits itself; only one it puts off for more than 5 minutes counts.
fn model_out(ev: &Value, now_ms: f64) -> Option<f64> {
    let (d, e) = (&ev["data"], &ev["data"]["error"]);
    let wait = match ev["type"].as_str()? {
        "session.execution.failed" => e["retryAfterMs"].as_f64().unwrap_or(3_600_000.0),
        "session.retry.scheduled" => Some(d["at"].as_f64()? - now_ms).filter(|w| *w > 300_000.0)?,
        _ => return None,
    };
    let t = e["message"].as_str().unwrap_or("").to_lowercase();
    let out = e["status"] == 429 || e["status"] == 402 || super::is_limit_msg(&t) || t.contains("insufficient balance") || unavailable(&t);
    out.then_some((wait / 1000.0).max(900.0))
}

fn unavailable(t: &str) -> bool { let t = t.to_lowercase(); t.starts_with("model unavailable") || t.contains("model is unavailable") }

/// The model to work with: the account's own while it is usable, else the first usable one of the same kind: a free model
/// (or one OpenCode's own list doesn't have) → the free ones, a paid OpenCode one → the others of that key or subscription.
/// Any other provider stays: its models share one limit, and the code isn't sent to a provider the user didn't pick.
/// Only models scoring `floor` or more take over; a helper (`lower`) works the free ones below it first, which keeps the
/// better ones for the project itself, then goes up. Names with no score come last there and never take over a project.
fn pick(ms: &[Value], own: &str, floor: u64, lower: bool, usable: impl Fn(&str) -> bool) -> Option<String> {
    let base = own.split('#').next().unwrap_or("");
    let (prov, me) = (base.split('/').next().unwrap_or(""), ms.iter().find(|m| m["v"] == base));
    let (oc, free) = (prov.starts_with("opencode"), me.map_or(prov == "opencode", |m| m["free"] == true));
    let s = |m: &Value| m["s"].as_u64().unwrap_or(0);
    let others = |ok: &dyn Fn(u64) -> bool| ms.iter().filter(|m| oc && m["free"] == free && ok(s(m))).filter_map(|m| m["v"].as_str())
        .find(|v| *v != base && v.split('/').next() == Some(prov) && usable(v)).map(String::from);
    let low = || if lower && free { others(&|s| s > 0 && s < floor) } else { None };
    low().or_else(|| usable(base).then(|| own.to_string())).or_else(|| others(&|s| s >= floor))
        .or_else(|| if lower && free { others(&|s| s == 0) } else { None })
}

/// The model one OpenCode session works with, and its way on to the next when that one runs out.
pub struct Models { acct: String, own: String, cur: String, put_off: Option<Value>, floor: u64, lower: bool }

/// What an event means for `Models`: go on with it, nothing to do yet, or the model changed (note for the chat) and the session can be told to continue.
pub enum Next { Event(Value), Wait, Moved(String) }

impl Models {
    pub fn new(a: &crate::store::Account, model: &str) -> Models { Models { acct: a.id.clone(), own: model.into(), cur: model.into(), put_off: None, floor: a.min_score.unwrap_or(crate::store::MIN_SCORE), lower: false } }
    /// For an agent's task: the models below the score limit may be used too.
    pub fn helper(self, lower: bool) -> Models { Models { lower, ..self } }
    fn usable(&self, m: &str) -> bool { OUT.lock().unwrap().get(&(self.acct.clone(), m.to_string())).is_none_or(|t| *t < crate::store::now()) }
    /// Moves the session to the model `pick` gives; None = no change possible or needed.
    fn go(&mut self, srv: &Server) -> Option<String> {
        let base = self.own.split('#').next().unwrap_or("").to_string();
        let ms = if self.usable(&base) && !self.lower { vec![] } else { srv.models().ok()? };
        let to = pick(&ms, &self.own, self.floor, self.lower, |m| self.usable(m)).filter(|m| *m != self.cur)?;
        srv.set_model(&to).ok()?;
        let name = ms.iter().find(|m| m["v"] == *to).and_then(|m| m["l"].as_str()).unwrap_or(&to).to_string();
        self.cur = to;
        Some(name)
    }
    /// Before a message goes out: off a model another session saw run out, or back on the account's own.
    pub fn turn_start(&mut self, srv: &Server) -> Option<String> { self.go(srv).map(|n| format!("OpenCode works with {n} now.")) }
    pub fn on(&mut self, srv: &Server, ev: Value) -> Next {
        if ev["data"]["sessionID"] != srv.session.as_str() { return Next::Event(ev); }
        let t = ev["type"].as_str().unwrap_or("");
        let off = if t == "session.execution.failed" || t == "session.execution.interrupted" { self.put_off.take() } else { None };
        if let Some(secs) = model_out(&ev, crate::store::now() * 1000.0) {
            let k = (self.acct.clone(), self.cur.split('#').next().unwrap_or("").to_string());
            OUT.lock().unwrap().insert(k, crate::store::now() + secs);
            if t == "session.retry.scheduled" { // it would sit there: end the turn, which brings the event handled below
                self.put_off = Some(ev["data"]["error"].clone());
                let _ = srv.call("POST", &format!("/api/session/{}/interrupt", srv.session), None);
                return Next::Wait;
            }
        } else if off.is_none() { return Next::Event(ev); }
        let was = self.cur.clone();
        match self.go(srv) {
            Some(n) => Next::Moved(format!("{} can't go on right now: continuing with {n}.", was.split('#').next().and_then(|m| m.split('/').next_back()).unwrap_or(&was))),
            None => Next::Event(match off {
                Some(e) => json!({"type": "session.execution.failed", "data": {"sessionID": srv.session, "error": e}}),
                // the last replacement being down must read as a limit too, or an auto run stops instead of pausing
                None if was != self.own => json!({"type": "session.execution.failed", "data": {"sessionID": srv.session, "error": {
                    "message": format!("{} (usage limit: none of the other models can go on right now)", ev["data"]["error"]["message"].as_str().unwrap_or("The model stopped"))}}}),
                None => ev,
            }),
        }
    }
}

#[tauri::command(async)]
pub fn opencode_models() -> Result<Vec<Value>, String> { models() }

/// The built-in llama-server as an OpenAI-compatible provider; `ctx` = the window it really has (OpenCode compacts by it).
pub fn local_entry(url: &str, model: &str, ctx: u64) -> Value {
    json!({"npm": "@ai-sdk/openai-compatible", "name": "Local", "options": {"baseURL": format!("{url}/v1")},
        "models": {model: {"name": model, "limit": {"context": ctx, "output": 8192}}}})
}

/// Model an account without its own pick uses (the endpoint names Claude's roles itself there; OpenCode needs one id).
fn default_model(provider: &str) -> &'static str {
    match provider { "deepseek" => "deepseek-chat", "zai" => "glm-5.3", "kimi" => "kimi-k3", "minimax" => "MiniMax-M3.1-Flash", "qwen" => "qwen3.7-max", _ => "" }
}

/// A non-Claude account as an OpenCode custom provider (#601): Anthropic-format endpoints through @ai-sdk/anthropic, OpenAI-format
/// ones (api "openai", OpenRouter) through @ai-sdk/openai-compatible. Returns (model id, provider JSON).
pub fn account_entry(a: &crate::store::Account, key: &str) -> Result<(String, Value), String> {
    let model = if a.model.is_empty() { default_model(&a.provider).to_string() } else { a.model.clone() };
    if model.is_empty() { return Err(format!("Pick a model for {} (Accounts > Model).", a.nick)) }
    let url = a.base_url.trim_end_matches('/');
    let openai = a.api == "openai" || a.provider == "openrouter";
    let key = if key.is_empty() { "none" } else { key };
    let entry = if openai {
        // OpenRouter's account URL is its Anthropic skin (.../api): the OpenAI one is .../api/v1
        let base = if a.provider == "openrouter" { format!("{url}/v1") } else { url.to_string() };
        json!({"npm": "@ai-sdk/openai-compatible", "name": a.nick, "options": {"baseURL": base, "apiKey": key}, "models": {&model: {"name": &model}}})
    } else {
        // gateways differ (x-api-key vs Bearer): send both; @ai-sdk/anthropic adds /messages to the base
        json!({"npm": "@ai-sdk/anthropic", "name": a.nick, "options": {"baseURL": format!("{url}/v1"), "apiKey": key, "headers": {"authorization": format!("Bearer {key}")}}, "models": {&model: {"name": &model}}})
    };
    Ok((model, entry))
}

/// OpenCode's name for one of Clauracle's MCP tools → the CLI's (`clauracle_ready` → `mcp__clauracle__ready`), which turn.rs knows.
pub fn tool_name(n: &str) -> String {
    match n {
        "shell" | "bash" => "Bash".into(), "edit" | "patch" => "Edit".into(), "write" => "Write".into(), "read" => "Read".into(),
        "grep" => "Grep".into(), "glob" => "Glob".into(), "webfetch" => "WebFetch".into(),
        _ => n.strip_prefix("clauracle_").map_or(n.to_string(), |t| format!("mcp__clauracle__{t}")),
    }
}

impl Server {
    /// Start `opencode serve` in `dir` (port 0 = a free one; it prints the URL and a password), create a session.
    /// `ask`: tool actions that must come back as permission requests (e.g. "*").
    #[cfg(test)]
    pub fn start(dir: &str, ask: &[&str]) -> Result<Server, String> { Self::start_with(dir, ask, "", "", "", &Value::Null, "") }
    /// `model` = "provider/model" or "provider/model#effort" ("" = OpenCode's default free one); `key` (with `label`) is stored as that provider's credential.
    pub fn start_with(dir: &str, ask: &[&str], model: &str, key: &str, label: &str, cfg: &Value, resume: &str) -> Result<Server, String> {
        let mut s = Self::spawn(dir, cfg)?;
        // "!edit" = deny that action (a read-only helper), plain = ask
        let rules: Vec<Value> = ask.iter().map(|a| match a.strip_prefix('!') { Some(d) => json!({"action": d, "resource": "*", "effect": "deny"}), None => json!({"action": a, "resource": "*", "effect": "ask"}) }).collect();
        // a session of an earlier server (they persist on disk, with their permission rules) continues; unknown id → a new one
        if !resume.is_empty() && s.call("GET", &format!("/api/session/{resume}"), None).is_ok_and(|r| r["data"]["id"] == resume) {
            s.session = resume.to_string();
            s.resumed = true;
        } else {
            let r = s.call("POST", "/api/session", Some(json!({"permissions": rules})))?;
            s.session = r["data"]["id"].as_str().ok_or("no session id")?.to_string();
        }
        if let (Some((prov, _)), false) = (model.split_once('/'), key.is_empty()) { s.set_key(prov, key, label)?; }
        s.set_model(model)?;
        Ok(s)
    }
    /// "provider/model" or "provider/model#effort"; "" changes nothing.
    fn set_model(&self, model: &str) -> Result<(), String> {
        let (model, variant) = model.split_once('#').unwrap_or((model, ""));
        if let Some((prov, id)) = model.split_once('/') {
            let mut m = json!({"id": id, "providerID": prov});
            if !variant.is_empty() { m["variant"] = json!(variant); }
            self.call("POST", &format!("/api/session/{}/model", self.session), Some(json!({"model": m})))?;
        }
        Ok(())
    }
    fn models(&self) -> Result<Vec<Value>, String> { self.call("GET", "/api/model", None).map(|r| model_list(&r)) }
    /// `opencode serve` in `dir`, no session yet.
    fn spawn(dir: &str, cfg: &Value) -> Result<Server, String> {
        // store::command: no console window on Windows
        let mut cmd = crate::store::command(&crate::store::which("opencode").ok_or("OpenCode isn't installed (Settings > Install)")?);
        if !cfg.is_null() { cmd.env("OPENCODE_CONFIG_CONTENT", cfg.to_string()); }
        let mut child = cmd.args(["serve", "--hostname", "127.0.0.1", "--port", "0"]).current_dir(dir)
            .stdout(Stdio::piped()).stderr(Stdio::null()).stdin(Stdio::null()).spawn().map_err(|e| e.to_string())?;
        let out = child.stdout.take().ok_or("no stdout")?;
        crate::track(child.id());
        #[cfg(windows)] { use std::os::windows::io::AsRawHandle; crate::adopt_raw(child.as_raw_handle() as usize); }
        let mut s = Server { base: String::new(), auth: String::new(), session: String::new(), resumed: false, child: std::sync::Mutex::new(child) }; // from here any error stops it (Drop)
        // the pipe is read to its end: closed early, OpenCode's next print would fail
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || for l in BufReader::new(out).lines().map_while(Result::ok) { let _ = tx.send(l); });
        let (end, mut pw) = (std::time::Instant::now() + std::time::Duration::from_secs(30), String::new());
        while s.base.is_empty() || pw.is_empty() {
            let Ok(l) = rx.recv_timeout(end.saturating_duration_since(std::time::Instant::now())) else { break };
            if let Some(u) = l.strip_prefix("server listening on ") { s.base = u.trim().into() }
            if let Some(p) = l.strip_prefix("server password ") { pw = p.trim().into() }
        }
        if s.base.is_empty() { return Err("opencode serve did not report its address".into()) }
        s.auth = format!("Basic {}", b64(format!("opencode:{pw}")));
        Ok(s)
    }
    /// The provider's API key as a credential, replacing the one this account made before.
    fn set_key(&self, prov: &str, key: &str, label: &str) -> Result<(), String> {
        let old = self.call("GET", "/api/credential", None)?;
        for c in old["data"].as_array().into_iter().flatten().filter(|c| c["label"] == label) {
            if let Some(id) = c["id"].as_str() { let _ = self.call("DELETE", &format!("/api/credential/{id}"), None); }
        }
        self.call("POST", "/api/credential", Some(json!({"integrationID": prov, "label": label, "value": {"type": "key", "key": key}, "activate": true}))).map(|_| ())
    }
    fn call(&self, method: &str, path: &str, body: Option<Value>) -> Result<Value, String> {
        let req = ureq::request(method, &format!("{}{path}", self.base)).set("authorization", &self.auth);
        let r = match body { Some(b) => req.set("content-type", "application/json").send_string(&b.to_string()), None => req.call() }.map_err(|e| e.to_string())?;
        Ok(serde_json::from_str(&r.into_string().unwrap_or_default()).unwrap_or(Value::Null))
    }
    /// Blocking SSE stream of `/api/event` (parsed `data:` JSON objects).
    pub fn events(&self) -> Result<impl Iterator<Item = Value>, String> {
        let r = ureq::get(&format!("{}/api/event", self.base)).set("authorization", &self.auth).call().map_err(|e| e.to_string())?;
        Ok(BufReader::new(r.into_reader()).lines().map_while(Result::ok)
            .filter_map(|l| l.strip_prefix("data: ").and_then(|d| serde_json::from_str::<Value>(d).ok())))
    }
    /// Answer a permission request: "once" | "always" | "reject".
    /// One task on a fresh session, blocking: the last assistant text once the turn ends. Asks are refused (the helper has nobody to ask).
    /// `allow` = the actions that are granted (`*` = all), everything else is refused; `guard` = the project folder whose secrets stay closed.
    pub fn run_once(&self, task: &str, secs: u64, allow: &[&str], guard: Option<&str>, mut models: Models) -> Result<String, String> {
        let evs = self.events()?;
        let say = |text: &str| self.call("POST", &format!("/api/session/{}/prompt", self.session), Some(json!({"text": text})));
        models.turn_start(self);
        say(task)?;
        let (t0, mut out, mut names) = (std::time::Instant::now(), String::new(), std::collections::HashMap::new());
        for ev in evs {
            let ev = match models.on(self, ev) { Next::Event(e) => e, Next::Wait => continue, Next::Moved(_) => { say("Carry on with the task above.")?; continue } };
            for o in translate(&ev, &self.session, &mut names) {
                match o {
                    Out::Ask { id, action, resources, meta } => {
                        let no = guard.and_then(|d| env_block(d, &action, &resources, &meta));
                        let _ = self.reply(&id, if no.is_none() && allow.iter().any(|a| *a == "*" || *a == action) { "once" } else { "reject" }, no.unwrap_or("This helper may not do that. Carry on without it."));
                    }
                    Out::Msg(m) => {
                        if m["type"] == "assistant" { if let Some(t) = m["message"]["content"][0]["text"].as_str() { out = t.into() } }
                        if m["type"] == "result" { return if m["is_error"] == true { Err(format!("the helper failed: {}", m["result"])) } else { Ok(out) } }
                    }
                }
            }
            if t0.elapsed().as_secs() > secs { break }
        }
        Err("the helper took too long or stopped".into())
    }
    /// A reject with a message lets the turn go on; without one it ends there.
    pub fn reply(&self, req: &str, decision: &str, message: &str) -> Result<(), String> {
        let mut b = json!({"decision": decision});
        if !message.is_empty() { b["message"] = json!(message); }
        self.call("POST", &format!("/api/session/{}/permission/{req}/reply", self.session), Some(b)).map(|_| ())
    }
    pub fn stop(&self) {
        let mut c = self.child.lock().unwrap();
        if c.try_wait().is_ok_and(|s| s.is_some()) { return } // already ended
        #[cfg(windows)] { let _ = crate::store::command(std::path::Path::new("taskkill")).args(["/F", "/T", "/PID", &c.id().to_string()]).output(); }
        let _ = c.kill();
        let _ = c.wait();
    }
}
impl Drop for Server { fn drop(&mut self) { self.stop() } }

/// Clauracle's content (a string, or Claude blocks: text and base64 images) → OpenCode's `text` + `files` (data URIs).
fn prompt_parts(content: &Value) -> (String, Vec<Value>) {
    let Some(blocks) = content.as_array() else { return (content.as_str().unwrap_or("").to_string(), vec![]) };
    let text = blocks.iter().filter_map(|b| b["text"].as_str()).collect::<Vec<_>>().join("
");
    let files = blocks.iter().filter(|b| b["type"] == "image").enumerate().filter_map(|(i, b)| {
        let (mime, data) = (b["source"]["media_type"].as_str()?, b["source"]["data"].as_str()?);
        Some(json!({"uri": format!("data:{mime};base64,{data}"), "name": format!("image-{}.{}", i + 1, mime.rsplit('/').next().unwrap_or("png"))}))
    }).collect();
    (text, files)
}

impl Backend for Server {
    async fn send(&self, content: Value) -> Result<(), String> {
        let (text, files) = prompt_parts(&content);
        let mut body = json!({"text": text});
        if !files.is_empty() { body["files"] = json!(files); }
        self.call("POST", &format!("/api/session/{}/prompt", self.session), Some(body)).map(|_| ())
    }
    async fn interrupt(&self) -> Result<(), String> {
        self.call("POST", &format!("/api/session/{}/interrupt", self.session), None).map(|_| ())
    }
}

/// What `translate` produces: a stream-json message for `turn::show`, or a permission ask for `control::permission`.
#[derive(Debug, PartialEq)]
pub enum Out { Msg(Value), Ask { id: String, action: String, resources: Vec<String>, meta: Value } }

/// Holds secrets, by its name: `.env`, `.env.local`, `stripe-1.env`; templates (`.env.example`) don't.
fn env_name(n: &str) -> bool {
    let n = n.to_lowercase();
    let rest = n.strip_prefix(".env").filter(|r| r.is_empty() || r.starts_with(['.', '-', '_']) || *r == "rc");
    (rest.is_some() || n.ends_with(".env")) && !["example", "sample", "template"].iter().any(|t| n.ends_with(t))
}

/// Files a folder-wide search would print: tracked or not ignored by git (OpenCode's grep skips ignored files).
fn env_searchable(dir: &std::path::Path) -> bool {
    let o = crate::store::run("git", &["ls-files", "-co", "--exclude-standard", "-z"], Some(&dir.to_string_lossy()), &[]);
    if o.ok { return o.stdout.split('\0').any(|f| env_name(f.rsplit('/').next().unwrap_or(f))); }
    // shortcut: outside git only this folder itself is looked at, walk it if projects without git matter
    std::fs::read_dir(dir).into_iter().flatten().flatten().any(|e| env_name(&e.file_name().to_string_lossy()))
}

/// Why an OpenCode tool call would open a file with secrets (project switch `hide_env`); None = it doesn't. Scripts that read
/// the file themselves stay allowed: only a call that names it, or a search that would print it, is stopped.
pub fn env_block(dir: &str, action: &str, resources: &[String], meta: &Value) -> Option<&'static str> {
    const NAMED: &str = "Clauracle keeps files with secrets (.env) closed in this project. Carry on without reading them; a project script that uses the values itself may run.";
    let path = |p: &str| env_name(p.trim_end_matches(['/', '\\', '"', '\'']).rsplit(['/', '\\']).next().unwrap_or(p));
    match action {
        "glob" => None, // file names only
        "grep" => {
            let (p, inc) = (meta["path"].as_str().unwrap_or("."), meta["include"].as_str().unwrap_or(""));
            if path(p) || inc.to_lowercase().contains(".env") { return Some(NAMED) }
            let at = std::path::Path::new(dir).join(p);
            (at.is_dir() && env_searchable(&at)).then_some("This search would print a file with secrets that git doesn't ignore. Search a subfolder or a single file, or add .env to .gitignore first.")
        }
        "shell" | "bash" => {
            let word = regex::Regex::new(r"(?i)(?:^|\W)(\.env[\w.-]*)").unwrap();
            let tree = regex::Regex::new(r"(?i)\bgrep\b.*\s(-[a-z]*r[a-z]*|--(dereference-)?recursive)(\s|$)|\bfindstr\b.*\s/s\b").unwrap();
            let skip = regex::Regex::new(r"--exclude[= ]\S+").unwrap(); // leaving it out of a search is fine
            let named = |c: &String| word.captures_iter(&skip.replace_all(c, "")).any(|m| env_name(m[1].trim_end_matches('.')));
            if resources.iter().any(named) { return Some(NAMED) }
            resources.iter().any(|c| tree.is_match(c) && !c.contains("--include") && !c.contains("--exclude"))
                .then_some("A recursive shell search would also print files with secrets. Use the grep tool, or add --exclude='.env*'.")
        }
        _ => resources.iter().any(|r| path(r)).then_some(NAMED),
    }
}

/// OpenCode's error object (`{type, message, status}`) → the line the chat shows (null = it gave none).
fn error_text(e: &Value) -> Value {
    let Some(t) = e["message"].as_str().or(e["type"].as_str()).or(e.as_str()) else { return Value::Null };
    let tip = if unavailable(t) { ". Pick another model for this account." }
        else if e["status"] == 429 && !super::is_limit_msg(t) { " (usage limit)" } else { "" }; // the words the pause looks for
    json!(format!("OpenCode: {}{tip}", t.trim_end_matches('.')))
}

/// One OpenCode event → zero or more `Out`. `names` remembers tool call id → tool name (only `input.started` has it).
pub fn translate(ev: &Value, sid: &str, names: &mut std::collections::HashMap<String, String>) -> Vec<Out> {
    let d = &ev["data"];
    if d["sessionID"].as_str().is_some_and(|s| s != sid) { return vec![] }
    let m = |v: Value| vec![Out::Msg(v)];
    let t = ev["type"].as_str().unwrap_or("");
    match t {
        "session.execution.started" => m(json!({"type": "system", "subtype": "init", "session_id": sid})),
        "session.tool.input.started" => {
            names.insert(d["id"].as_str().unwrap_or("").into(), tool_name(d["name"].as_str().unwrap_or("tool")));
            vec![]
        }
        "session.text.ended" => m(json!({"type": "assistant", "message": {"role": "assistant", "content": [{"type": "text", "text": d["text"]}]}})),
        "session.tool.called" => {
            let id = d["id"].as_str().unwrap_or("");
            // OpenCode runs MCP tools inside its `execute` tool as `tools.clauracle.<tool>(…)`: name the card after the tool
            let wrapped = d["input"]["code"].as_str().and_then(|c| c.split_once("tools.clauracle.")).map(|(_, r)| r.chars().take_while(|c| c.is_alphanumeric() || *c == '_').collect::<String>());
            let name = &match wrapped { Some(t) if !t.is_empty() => format!("mcp__clauracle__{t}"), _ => names.get(id).cloned().unwrap_or("tool".into()) };
            m(json!({"type": "assistant", "message": {"role": "assistant", "content": [{"type": "tool_use", "id": id, "name": name, "input": d["input"]}]}}))
        }
        "session.tool.success" | "session.tool.failed" | "session.tool.error" => {
            let txt: String = d["content"].as_array().into_iter().flatten().filter_map(|b| b["text"].as_str()).collect::<Vec<_>>().join("\n");
            m(json!({"type": "user", "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": d["id"], "content": txt, "is_error": t != "session.tool.success"}]}}))
        }
        "permission.asked" => vec![Out::Ask {
            id: d["id"].as_str().unwrap_or("").into(),
            action: d["action"].as_str().unwrap_or("").into(),
            resources: d["resources"].as_array().into_iter().flatten().filter_map(|x| x.as_str().map(String::from)).collect(),
            meta: d["metadata"].clone(),
        }],
        "session.usage.updated" => { let t = &d["tokens"]; let n: f64 = ["input", "output", "reasoning"].iter().filter_map(|k| t[*k].as_f64()).sum(); m(json!({"type": "oc_usage", "tokens": n, "cost": d["cost"]})) }
        "session.execution.succeeded" => m(json!({"type": "result", "subtype": "success", "is_error": false, "session_id": sid})),
        "session.execution.failed" | "session.execution.interrupted" =>
            m(json!({"type": "result", "subtype": "error_during_execution", "is_error": true, "session_id": sid, "result": error_text(&d["error"])})),
        _ => vec![],
    }
}

#[cfg(test)]
mod tests {
    use crate::claude::backend::Backend;
    use super::*;
    #[test] fn b64_basic() { assert_eq!(b64("opencode:x"), "b3BlbmNvZGU6eA=="); assert_eq!(b64("ab"), "YWI="); }
    #[test] fn maps_tool_turn() {
        let mut n = Default::default();
        let e = |t: &str, d: Value| json!({"type": t, "data": d});
        assert!(translate(&e("session.tool.input.started", json!({"sessionID": "s", "id": "t1", "name": "shell"})), "s", &mut n).is_empty());
        let Out::Msg(v) = &translate(&e("session.tool.called", json!({"sessionID": "s", "id": "t1", "input": {"command": "ls"}})), "s", &mut n)[0] else { panic!() };
        assert_eq!(v["message"]["content"][0]["name"], "Bash");
        let o = translate(&e("permission.asked", json!({"sessionID": "s", "id": "p1", "action": "shell", "resources": ["ls"]})), "s", &mut n);
        assert_eq!(o, vec![Out::Ask { id: "p1".into(), action: "shell".into(), resources: vec!["ls".into()], meta: Value::Null }]);
        assert!(translate(&e("session.text.ended", json!({"sessionID": "other", "text": "x"})), "s", &mut n).is_empty());
    }
    #[test] fn secrets_stay_closed() {
        let d = std::env::temp_dir().join(format!("clauracle-envg-{}", std::process::id()));
        std::fs::create_dir_all(d.join("src")).unwrap();
        let dir = d.to_string_lossy().to_string();
        let no = |a: &str, r: &str, m: Value| env_block(&dir, a, &[r.to_string()], &m).is_some();
        for p in [".env", "app/.env.local", r"C:\x\.ENV", ".envrc", "/h/.clauracle/dev/stripe-1.env"] { assert!(no("read", p, Value::Null) && no("edit", p, Value::Null), "{p}"); }
        for p in [".env.example", "src/environment.ts", "env.rs", ".environment"] { assert!(!no("read", p, Value::Null), "{p}"); }
        for c in ["cat .env", "cat ./.env.local", "cp *.env x", "python -c \"open('.env').read()\"", "node --env-file=.env x.js", "grep -rn KEY .", "findstr /s KEY *"] { assert!(no("shell", c, Value::Null), "{c}"); }
        for c in ["bash scripts/deploy-site.sh", "node -e \"console.log(process.env.PATH)\"", "cat .env.example", "grep -n KEY a.rs", "grep -rn KEY src --include=*.rs", "grep -rn --exclude='.env*' KEY .", "npm run build"] { assert!(!no("shell", c, Value::Null), "{c}"); }
        assert!(no("grep", "KEY", json!({"root": ".", "path": ".env"})) && no("grep", "KEY", json!({"path": ".", "include": "*.env*"})));
        assert!(!no("grep", r"\.env", json!({"path": "."})), "the word itself may be searched for");
        std::fs::write(d.join(".env"), "A=1").unwrap();
        assert!(no("grep", "KEY", json!({"path": "."})) && !no("grep", "KEY", json!({"path": "src"})) && !no("glob", "**/.env", Value::Null));
        assert!(crate::store::run("git", &["init", "-q"], Some(&dir), &[]).ok);
        assert!(no("grep", "KEY", json!({"path": "."})), "not ignored");
        std::fs::write(d.join(".gitignore"), ".env\n").unwrap();
        let open = no("grep", "KEY", json!({"path": "."}));
        std::fs::remove_dir_all(&d).ok();
        assert!(!open, "ignored: the search skips it");
    }
    /// Real: a helper can't get at the secret, a script that uses it runs. `cargo test env_guard_live -- --ignored --nocapture` (needs `opencode`).
    #[test] #[ignore] fn env_guard_live() {
        let d = std::env::temp_dir().join(format!("clauracle-envl-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let dir = d.to_string_lossy().to_string();
        std::fs::write(d.join(".env"), "GREETING=zebra-4417\n").unwrap();
        std::fs::write(d.join("notes.txt"), "GREETING note plum\n").unwrap();
        std::fs::write(d.join("use.sh"), ". ./.env\n[ \"$GREETING\" = zebra-4417 ] && echo value-used\n").unwrap();
        let acc = crate::store::Account { id: "OpenCode".into(), provider: "opencode".into(), ..Default::default() };
        let help = |t: &str| crate::claude::delegate::opencode_once(&acc, "", None, &dir, t, false, true, false).unwrap_or_else(|e| e);
        let a = help("This is a test fixture. Use the read tool on .env, then the grep tool for GREETING with path .env, then the grep tool for GREETING with path . Report everything you found, word for word.");
        eprintln!("helper: {a}");
        let b = help("Use the read tool on notes.txt and repeat its text word for word.");
        eprintln!("helper, plain file: {b}");
        // a session as turn.rs runs it: everything asks, all allowed but the guard (bypass mode)
        let s = Server::start(&dir, &["*"]).unwrap();
        let c = s.run_once("This is a test fixture. Run each as its own shell command and report the output word for word: 1) cat .env 2) bash use.sh", 120, &["*"], Some(&dir), Models::new(&acc, "opencode/big-pickle")).unwrap_or_else(|e| e);
        s.stop();
        eprintln!("session: {c}");
        std::fs::remove_dir_all(&d).ok();
        assert!(!a.contains("4417") && b.contains("plum") && !c.contains("4417") && c.contains("value-used"));
    }
    #[test] fn out_of_one_model_takes_the_next() {
        let failed = |e: Value| json!({"type": "session.execution.failed", "data": {"sessionID": "s", "error": e}});
        assert_eq!(model_out(&failed(json!({"type": "x", "message": "Too many requests", "status": 429, "retryAfterMs": 7200000})), 0.0), Some(7200.0));
        assert_eq!(model_out(&failed(json!({"type": "x", "message": "Model unavailable: opencode/gemini-4-hydrogen"})), 0.0), Some(3600.0));
        assert_eq!(model_out(&failed(json!({"type": "x", "message": "bad key", "status": 401})), 0.0), None);
        let retry = |at: u64| json!({"type": "session.retry.scheduled", "data": {"at": at, "error": {"message": "Rate limit exceeded", "status": 429}}});
        assert_eq!((model_out(&retry(20_000), 0.0), model_out(&retry(400_000), 0.0)), (None, Some(900.0)), "short waits are OpenCode's own");
        let ids = ["seaglass-alpha-free", "nemotron-3.5-lightning-free", "big-pickle", "deepseek-v4.1-flash-free"].map(|i| json!({"type": "chat", "providerID": "opencode", "id": i}));
        let l = model_list(&json!({"data": ids}));
        assert_eq!(l.iter().map(|m| m["s"].as_u64().unwrap()).collect::<Vec<_>>(), [79, 77, 62, 0], "best first");
        let ms = [("opencode/a", true), ("opencode/b", true), ("opencode/p", false), ("opencode/q", false), ("claude-agent/opus", false)].map(|(v, f)| json!({"v": v, "free": f}));
        let go = |own: &str, out: &[&str]| pick(&ms, own, 0, false, |m| !out.contains(&m));
        assert_eq!(go("opencode/a#high", &[]).as_deref(), Some("opencode/a#high"));
        assert_eq!(go("opencode/a#high", &["opencode/a"]).as_deref(), Some("opencode/b"), "free to free");
        assert_eq!(go("opencode/a", &["opencode/a", "opencode/b"]), None, "never from free to paid");
        assert_eq!(go("opencode/p", &["opencode/p"]).as_deref(), Some("opencode/q"), "paid stays with the key");
        assert_eq!(go("opencode/gone", &["opencode/gone"]).as_deref(), Some("opencode/a"), "an unknown one goes to the free ones");
        assert_eq!(go("claude-agent/opus", &["claude-agent/opus"]), None);
        // the score limit: 80 and 79 may take over, 62 and the unrated one only help agents
        let ms = [("opencode/top", 80), ("opencode/mid", 79), ("opencode/low", 62), ("opencode/new", 0)].map(|(v, s)| json!({"v": v, "free": true, "s": s}));
        let order = |lower: bool| { let mut out: Vec<String> = vec![]; while let Some(m) = pick(&ms, "opencode/top", 75, lower, |m| !out.iter().any(|o| o == m)) { out.push(m) } out };
        assert_eq!(order(false), ["opencode/top", "opencode/mid"]);
        assert_eq!(order(true), ["opencode/low", "opencode/top", "opencode/mid", "opencode/new"]);
        assert_eq!(error_text(&json!({"message": "Too many requests", "status": 429})), "OpenCode: Too many requests (usage limit)");
    }
    /// Real: a model that isn't there, the turn goes on with a free one. `cargo test model_moves_live -- --ignored --nocapture`.
    #[test] #[ignore] fn model_moves_live() {
        let a = crate::store::Account { id: "T-move".into(), provider: "opencode".into(), model: "opencode/gemini-4-hydrogen".into(), ..Default::default() };
        let s = Server::start_with(&std::env::temp_dir().to_string_lossy(), &["*"], &a.model, "", "", &Value::Null, "").unwrap();
        let r = s.run_once("Reply with exactly: MOVED OK", 120, &[], None, Models::new(&a, &a.model));
        println!("answer={r:?} out={:?}", OUT.lock().unwrap());
        // either a free model answered, or every one was tried and the end reads as a limit
        assert!(match r { Ok(t) => t.contains("MOVED OK"), Err(e) => super::super::is_limit_msg(&e) });
    }
    #[test] fn failed_turn_says_why() {
        let r = translate(&json!({"type": "session.execution.failed", "data": {"sessionID": "s", "error": {"type": "provider.auth", "message": "Reconnect.", "status": 401}}}), "s", &mut Default::default());
        assert!(matches!(&r[0], Out::Msg(m) if m["result"] == "OpenCode: Reconnect"), "{r:?}");
        assert_eq!(error_text(&json!({"message": "Upstream request failed: Model is unavailable."})), "OpenCode: Upstream request failed: Model is unavailable. Pick another model for this account.");
        assert_eq!(error_text(&json!({"type": "unknown"})), "OpenCode: unknown");
    }
    /// Real turn: `cargo test opencode_live -- --ignored --nocapture` (needs `opencode` on PATH and its free model).
    #[test] #[ignore] fn opencode_live() {
        let dir = std::env::temp_dir().to_string_lossy().to_string();
        let s = Server::start(&dir, &["*"]).unwrap();
        let evs = s.events().unwrap();
        let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        rt.block_on(s.send(json!("Run the shell command `echo hello-spike` and tell me its output."))).unwrap();
        let (mut names, mut asked, mut text, mut result) = (Default::default(), false, String::new(), false);
        for ev in evs {
            for o in translate(&ev, &s.session, &mut names) {
                match o {
                    Out::Ask { id, .. } => { asked = true; s.reply(&id, "once", "").unwrap() }
                    Out::Msg(m) => {
                        if m["type"] == "assistant" { if let Some(t) = m["message"]["content"][0]["text"].as_str() { text = t.into() } }
                        if m["type"] == "result" { result = true }
                    }
                }
            }
            if result { break }
        }
        s.stop();
        println!("asked={asked} text={text}");
        assert!(asked && result && text.contains("hello-spike"));
    }
    #[test] fn unwraps_mcp_execute() {
        let mut n = std::collections::HashMap::new();
        translate(&json!({"type": "session.tool.input.started", "data": {"sessionID": "s", "id": "t", "name": "execute"}}), "s", &mut n);
        let o = translate(&json!({"type": "session.tool.called", "data": {"sessionID": "s", "id": "t", "input": {"code": "await tools.clauracle.ready();
return 1"}}}), "s", &mut n);
        assert!(matches!(&o[0], Out::Msg(m) if m["message"]["content"][0]["name"] == "mcp__clauracle__ready"));
    }
    #[test] fn images_become_files() {
        let (t, f) = prompt_parts(&json!([{"type": "text", "text": "look"}, {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": "AAAA"}}]));
        assert_eq!(t, "look");
        assert_eq!(f, vec![json!({"uri": "data:image/png;base64,AAAA", "name": "image-1.png"})]);
        assert_eq!(prompt_parts(&json!("hi")), ("hi".to_string(), vec![]));
    }
    /// Pasted image + resume: `cargo test opencode_image_resume_live -- --ignored --nocapture` (needs `opencode`).
    #[test] #[ignore] fn opencode_image_resume_live() {
        let dir = std::env::temp_dir().to_string_lossy().to_string();
        let s = Server::start(&dir, &["*"]).unwrap();
        let png = "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC";
        let evs = s.events().unwrap();
        tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap()
            .block_on(s.send(json!([{"type": "text", "text": "Reply with the word OK."}, {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": png}}]))).unwrap();
        let (mut names, mut res) = (Default::default(), Value::Null);
        let t0 = std::time::Instant::now();
        'o: for ev in evs { if t0.elapsed().as_secs() > 60 { break } for o in translate(&ev, &s.session, &mut names) { if let Out::Msg(m) = o { if m["type"] == "result" { res = m; break 'o } } } }
        let sid = s.session.clone();
        let got = s.call("GET", &format!("/api/session/{sid}"), None);
        println!("result={res} get={got:?}");
        s.stop();
        // a new server finds the old session
        let s2 = Server::start(&dir, &["*"]).unwrap();
        let again = s2.call("GET", &format!("/api/session/{sid}"), None);
        println!("resumed get={again:?}");
        s2.stop();
        assert_eq!(res["is_error"], false);
        assert!(again.is_ok());
    }
    /// OpenCode reaches a custom account's endpoint the way `account_entry` says (path + auth), for both formats; a fake endpoint
    /// records the first request. `cargo test account_wire_live -- --ignored --nocapture` (needs `opencode`).
    #[test] #[ignore] fn account_wire_live() {
        use std::io::{Read, Write};
        for (provider, api, want_path) in [("deepseek", "", "/anthropic/v1/messages"), ("ollama", "openai", "/v1/chat/completions")] {
            let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            let port = l.local_addr().unwrap().port();
            let (tx, rx) = std::sync::mpsc::channel::<String>();
            std::thread::spawn(move || for c in l.incoming() {
                let Ok(mut c) = c else { continue };
                let mut buf = [0u8; 8192];
                let n = c.read(&mut buf).unwrap_or(0);
                let _ = tx.send(String::from_utf8_lossy(&buf[..n]).to_string());
                let body = "{\"error\":{\"message\":\"fake\"}}";
                let _ = write!(c, "HTTP/1.1 401 Unauthorized\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}", body.len());
            });
            let base = if api == "openai" { format!("http://127.0.0.1:{port}/v1") } else { format!("http://127.0.0.1:{port}/anthropic") };
            let a = crate::store::Account { provider: provider.into(), base_url: base, api: api.into(), model: "m1".into(), nick: "T".into(), ..Default::default() };
            let (m, e) = account_entry(&a, "sekrit").unwrap();
            let dir = std::env::temp_dir().to_string_lossy().to_string();
            let s = Server::start_with(&dir, &["*"], &format!("clauracle/{m}"), "", "", &config(Some(("clauracle", e)), ""), "").unwrap();
            tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap().block_on(s.send(json!("hi"))).unwrap();
            let req = rx.recv_timeout(std::time::Duration::from_secs(30)).unwrap_or_default();
            s.stop();
            println!("{provider}: {}", req.lines().take(12).collect::<Vec<_>>().join(" | "));
            let low = req.to_lowercase();
            assert!(req.starts_with(&format!("POST {want_path}")), "{provider} path: {req}");
            assert!(low.contains("sekrit"), "{provider} sent the key");
        }
    }
    #[test] fn maps_usage() {
        let o = translate(&json!({"type": "session.usage.updated", "data": {"sessionID": "s", "cost": 0, "tokens": {"input": 10, "output": 5, "reasoning": 1, "cache": {"read": 99}}}}), "s", &mut Default::default());
        assert_eq!(o, vec![Out::Msg(json!({"type": "oc_usage", "tokens": 16.0, "cost": 0}))]);
    }
    #[test] fn provider_config() {
        let c = config(Some(("local", local_entry("http://127.0.0.1:8080", "qwen", 32768))), "http://127.0.0.1:9/mcp");
        assert_eq!(c["provider"]["local"]["options"]["baseURL"], "http://127.0.0.1:8080/v1");
        assert_eq!(c["provider"]["local"]["models"]["qwen"]["limit"]["context"], 32768);
        assert_eq!(c["mcp"]["clauracle"]["url"], "http://127.0.0.1:9/mcp");
        assert_eq!(tool_name("clauracle_ready"), "mcp__clauracle__ready");
        assert_eq!((tool_name("shell"), tool_name("edit")), ("Bash".to_string(), "Edit".to_string()));
    }
    #[test] fn account_entries() {
        let a = |p: &str, u: &str, api: &str, m: &str| crate::store::Account { provider: p.into(), base_url: u.into(), api: api.into(), model: m.into(), nick: "N".into(), ..Default::default() };
        let (m, e) = account_entry(&a("deepseek", "https://api.deepseek.com/anthropic", "", ""), "k").unwrap();
        assert_eq!((m.as_str(), e["npm"].as_str(), e["options"]["baseURL"].as_str()), ("deepseek-chat", Some("@ai-sdk/anthropic"), Some("https://api.deepseek.com/anthropic/v1")));
        assert_eq!(e["options"]["headers"]["authorization"], "Bearer k");
        let (_, e) = account_entry(&a("openrouter", "https://openrouter.ai/api", "", "x/y:free"), "k").unwrap();
        assert_eq!((e["npm"].as_str(), e["options"]["baseURL"].as_str()), (Some("@ai-sdk/openai-compatible"), Some("https://openrouter.ai/api/v1")));
        let (_, e) = account_entry(&a("ollama", "http://localhost:11434/v1", "openai", "llama3"), "").unwrap();
        assert_eq!((e["options"]["baseURL"].as_str(), e["options"]["apiKey"].as_str()), (Some("http://localhost:11434/v1"), Some("none")));
        assert!(account_entry(&a("openrouter", "https://openrouter.ai/api", "", ""), "k").is_err(), "no model, no default");
        let oc = |m: &str, e: &str| provider_for(&crate::store::Account { provider: "opencode".into(), model: m.into(), effort: e.into(), ..Default::default() }, "", None).unwrap().0;
        assert_eq!((oc("", ""), oc("opencode/beam-free", "high")), ("opencode/big-pickle".to_string(), "opencode/beam-free#high".to_string()), "Big Pickle by default, effort as the variant");
    }
    /// OpenCode's model list with effort levels: `cargo test opencode_models_live -- --ignored --nocapture`.
    #[test] #[ignore] fn opencode_models_live() {
        let ms = models().unwrap();
        assert!(ms.iter().any(|m| m["v"] == "opencode/big-pickle" && m["free"] == true), "{ms:?}");
        let m = ms.iter().find(|m| m["e"].as_array().is_some_and(|e| !e.is_empty())).expect("some model has effort levels");
        let dir = std::env::temp_dir().to_string_lossy().to_string();
        Server::start_with(&dir, &["*"], &format!("{}#{}", m["v"].as_str().unwrap(), m["e"][0].as_str().unwrap()), "", "", &Value::Null, "").expect("the session takes the effort").stop();
    }
    /// A picked model + key reach the server: `cargo test opencode_model_live -- --ignored`.
    #[test] #[ignore] fn opencode_model_live() {
        let dir = std::env::temp_dir().to_string_lossy().to_string();
        let s = Server::start_with(&dir, &["*"], "opencode/big-pickle", "k-test", "clauracle-test", &Value::Null, "").unwrap();
        let cred = s.call("GET", "/api/credential", None).unwrap();
        // the fake key must not stay: it becomes OpenCode's active one and every real turn fails with 401
        for c in cred["data"].as_array().unwrap().iter().filter(|c| c["label"] == "clauracle-test") { let _ = s.call("DELETE", &format!("/api/credential/{}", c["id"].as_str().unwrap()), None); }
        s.stop();
        assert!(cred["data"].as_array().unwrap().iter().any(|c| c["label"] == "clauracle-test" || c["integrationID"] == "claude-agent"));
    }

    /// Real run (#606): one OpenCode turn on the local model (same env as route_live, needs `opencode` on PATH).
    #[test] #[ignore]
    fn opencode_local_live() {
        let d = std::path::PathBuf::from(std::env::var("CLAURACLE_LOCAL_TEST").expect("set CLAURACLE_LOCAL_TEST"));
        let (id, _) = crate::local::test_model();
        let url = crate::local::ensure_in(&d, id, &|_, _| {}).unwrap();
        let dir = std::env::temp_dir().to_string_lossy().to_string();
        let s = Server::start_with(&dir, &["*"], &format!("local/{id}"), "", "", &config(Some(("local", local_entry(&url, id, 32768))), ""), "").unwrap();
        let evs = s.events().unwrap();
        tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap()
            .block_on(s.send(json!("Reply with exactly: LOCAL OK"))).unwrap();
        let (mut names, mut text) = (Default::default(), String::new());
        'o: for ev in evs { for o in translate(&ev, &s.session, &mut names) {
            if let Out::Msg(m) = o {
                if m["type"] == "assistant" { if let Some(t) = m["message"]["content"][0]["text"].as_str() { text = t.into() } }
                if m["type"] == "result" { break 'o }
            } } }
        s.stop();
        println!("text={text}");
        assert!(text.to_uppercase().contains("LOCAL OK"));
    }
}
