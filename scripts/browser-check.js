// The `browser` tool in the real app: serves a test page, drives it as a local page and as a foreign site (this PC's LAN address).
// Usage: cargo build --manifest-path src-tauri/Cargo.toml, then  node scripts/browser-check.js
const http = require("http"), os = require("os"), path = require("path"), {spawn} = require('child_process');
const KEY = 'sk_test_' + 'a1B2c3D4e5F6g7H8'; // made up
const html = `<!doctype html><title>Check</title><h1>Hello</h1><button onclick="document.title='clicked'">Plain</button>
<input placeholder="Nick" oninput="out.textContent='typed ' + this.value"><p id="out"></p><input type="password" placeholder="Pass" value="hunter2">
<button onclick="done.textContent='PAID'">Pay now</button><p id="done"></p><a href="/key">Key page</a><a href="/tab" target="_blank">New tab</a><a href="http://tauri.localhost/" target="_blank">New app</a><a href="http://tauri.localhost/">App</a>
<button style="position:fixed;left:0;top:300px">Covered</button><div id="lid" style="position:fixed;left:0;top:280px;width:300px;height:80px;background:#ddd"></div>
<form method="post"><input name="q" placeholder="Post"><button>Go on</button></form><button onclick="done.textContent='MADE'">Create new secret key</button>
<script>console.error('boom'); document.cookie = 'who=' + location.hostname</script>`;
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(q.method === 'POST' ? 'POSTED' : q.url === '/key' ? `<title>Key</title><p>Your key ${KEY}</p>` : html); });
srv.listen(0, '0.0.0.0', () => {
  const port = srv.address().port, lan = Object.values(os.networkInterfaces()).flat().find(i => i.family === 'IPv4' && !i.internal)?.address;
  const L = `http://localhost:${port}/`, F = `http://${lan}:${port}/`;
  const js = `(async () => {
    const pid = 'livecheck', T = async (action, o = {}) => { const r = await call('browser_try', {pid, a: {action, ...o}}); return r[0].text ?? r[0].mimeType + ' ' + r[0].data.length; };
    const ref = (t, n) => +(t.match(new RegExp('\\\\[(\\\\d+)\\\\] \\\\w+ "' + n)) || [])[1], out = [], ok = (n, c, x) => out.push((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ': ' + String(x).slice(0, 400)));
    let t = await T('open', {url: '${L}'}); ok('open and read', /Hello/.test(t) && ref(t, 'Plain') >= 0, t); ok('password value not shown', !t.includes('hunter2'), t); ok('console count', /1 console/.test(t), t);
    ok('console text', /boom/.test(await T('console')), 'no boom');
    let r = await T('click', {ref: ref(t, 'Plain')}); ok('click', /^clicked "Plain"[\\s\\S]*clicked </.test(r), r);
    r = await T('type', {ref: ref(t, 'Nick'), text: 'Sam'}); ok('type', /typed Sam/.test(r), r);
    r = await T('click', {ref: ref(t, 'Covered')}); ok('covered is told', /#lid covers it/.test(r), r);
    r = await T('eval', {js: '1 + 1'}); ok('eval local', r === '2', r);
    const t0 = Date.now(); r = await T('shot'); ok('screenshot (' + (Date.now() - t0) + ' ms, tab closed)', /^image\\/jpeg \\d{4,}/.test(r), r);
    r = await T('click', {ref: ref(t, 'Pay now')}); ok('local Pay is allowed', /PAID/.test(r), r);
    r = await T('open', {url: 'http://tauri.localhost/'}); ok('app page refused', /Failed/.test(r), r);
    t = await T('read'); r = await T('click', {ref: ref(t, 'App')}); ok('link to app page goes nowhere', /localhost:${port}/.test(r), r);
    t = await T('read'); r = await T('click', {ref: ref(t, 'New app')}); ok('new-tab link to app page goes nowhere', /localhost:${port}\\/>/.test(r), r);
    r = await T('click', {ref: ref(t, 'New tab')}); await new Promise(r => setTimeout(r, 800)); r = await T('read'); ok('new-tab link opens here', /localhost:${port}\\/tab>/.test(r), r);
    const allow = (yes) => new Promise(done => { const end = Date.now() + 8000, i = setInterval(() => { for (const k in logs) for (const e of logs[k]) if (e.kind === 'ask' && e.pid === pid && !e.sent) { e.sent = 1; clearInterval(i); call('answer_ask', {id: e.id, answer: {allow: yes}}); done(e.tool); } if (Date.now() > end) { clearInterval(i); done('no ask'); } }, 100); });
    let a = allow(false); r = await T('open', {url: '${F}'}); ok('foreign site asks', (await a) === 'Browser ${lan}', await a); ok('denied stays out', /Failed/.test(r), r);
    a = allow(true); t = await T('open', {url: '${F}'}); await a; ok('allowed opens', /Hello/.test(t), t);
    r = await T('click', {ref: ref(t, 'Pay now')}); ok('Pay refused', /is the user's: "Pay now"/.test(r), r);
    r = await T('click', {ref: ref(t, 'Create new secret key')}); ok('Create key refused', /is the user's/.test(r), r);
    r = await T('type', {ref: ref(t, 'Pass'), text: 'x'}); ok('password field refused', /is the user's/.test(r), r);
    r = await T('type', {ref: ref(t, 'Post'), text: 'x'}); r = await T('key', {key: 'Enter'}); ok('Enter in a post form refused', /is the user's/.test(r), r);
    r = await T('click', {ref: ref(t, 'Go on')}); ok('post form button refused', /is the user's/.test(r), r);
    t = await T('read'); ok('nothing was paid or made', !/PAID|MADE|POSTED/.test(t), t); ok('eval refused', /Failed/.test(await T('eval', {js: '1'})), '');
    r = await T('click', {ref: ref(t, 'Plain')}); ok('plain button still works', /^clicked "Plain"/.test(r), r);
    r = await T('click', {ref: ref(t, 'Key page')}); ok('key hidden from text', /secret hidden/.test(r) && !r.includes('${KEY}'), r);
    r = await T('shot'); ok('no picture of a key', /no picture/.test(r), r);
    r = await T('back'); ok('back', true);
    await T('open', {url: '${L}'}); const c1 = await T('eval', {js: 'document.cookie'}); const c2 = JSON.stringify(await call('browser_try', {pid: 'livechecktwo', a: {action: 'open', url: '${L}key'}}).then(() => call('browser_try', {pid: 'livechecktwo', a: {action: 'eval', js: 'document.cookie'}}))); ok('own cookies per project', /who/.test(c1) && !/who/.test(c2), c1 + c2);
    await call('web_view', {pid, url: '${L}', rect: [50, 100, 500, 400], zoom: 1, nav: false}); await new Promise(r => setTimeout(r, 600)); r = await T('shot'); ok('screenshot with the tab open', /^image/.test(r), r);
    await call('web_view', {pid, url: '${L}', rect: null, zoom: 1, nav: false}); r = await T('shot'); ok('and after closing it', /^image/.test(r), r);
    for (const p of [pid, 'livechecktwo']) await call('remove_project', {pid: p});
    NOTES = NOTES.filter(n => n.pid !== pid); notesSave(); // the page shares the real list
    return out.join('\\n'); })()`;
  const p = spawn(process.execPath, [path.join(__dirname, 'live.js'), js], {stdio: 'inherit', windowsHide: true});
  p.on('exit', c => { srv.close(); process.exit(c); });
});
