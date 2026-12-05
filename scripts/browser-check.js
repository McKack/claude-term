// The `browser` tool in the real app: serves a test page, drives it as a local page and as a foreign site (this PC's LAN address).
// Usage: cargo build --manifest-path src-tauri/Cargo.toml, then  node scripts/browser-check.js
const fs = require("fs"), http = require("http"), os = require("os"), path = require("path"), {spawn} = require('child_process');
const TK = 'clk_' + 'q7W2e9R4t6Y1u3I5o8P0aa', CP = 'ABC' + 'd3f4g5h6j7k8l9m1n2p3q'; // made up, for `take`
const KEY = 'sk_test_' + 'a1B2c3D4e5F6g7H8'; // made up
const html = `<!doctype html><title>Check</title><h1>Hello</h1><button onclick="document.title='clicked'">Plain</button>
<input placeholder="Nick" oninput="out.textContent='typed ' + this.value"><p id="out"></p><input type="password" placeholder="Pass" value="hunter2">
<button onclick="done.textContent='PAID'">Pay now</button><p id="done"></p><a href="/key">Key page</a><a href="/tab" target="_blank">New tab</a><a href="http://tauri.localhost/" target="_blank">New app</a><a href="http://tauri.localhost/">App</a>
<button style="position:fixed;left:0;top:300px">Covered</button><div id="lid" style="position:fixed;left:0;top:280px;width:300px;height:80px;background:#ddd"></div>
<form method="post"><input name="q" placeholder="Post"><button>Go on</button></form><button onclick="done.textContent='MADE'">Create new secret key</button>
<script>console.error('boom'); document.cookie = 'who=' + location.hostname</script>`;
const P = {'/darklit': '<title>Dark</title><body style="background:#15131a;color:#eee"><button id="go">Go on</button></body>',
  '/login': '<title>Login</title><form><input type="email" name="email" placeholder="Email"><input type="password" value=""></form>',
  '/copylit': `<title>Lit</title><div><div>Publishable key</div><button id="no">Copy</button></div><div style="margin-top:900px"><div>Copy key</div><code>ABC...</code><button id="yes" aria-label="Reveal copy key" onclick="this.remove()">Reveal</button></div>`,
  '/takelate': `<title>Late</title><p>wait</p><script>setTimeout(() => document.body.append('Your key ${TK}'), 4000)</script>`,
  '/loginlate': '<title>Login</title><form><input type="password"></form><script>setTimeout(() => document.forms[0].remove(), 4000)</script>',
  '/keynames': `<title>Names</title><button>Create restricted key</button><button>${TK}</button><button>Code 123456</button><input value="typed-secret-1" placeholder="Name it">`,
  '/register': '<title>Reg</title><form><input type="email" name="email"></form>',
  '/agent': '<title>Agent</title><div><div>Restricted keys</div><button id="old">Reveal restricted key</button></div><button id="sec">Create secret key</button><button id="mk">Create restricted key</button>',
  '/take': `<title>Take</title><p>Your key ${TK}</p>`, '/copy': `<title>Copy</title><p id="k">${CP}</p><script>setTimeout(() => { getSelection().selectAllChildren(k); dispatchEvent(new ClipboardEvent('copy', {bubbles: true})); }, 5000)</script>`};
const D = path.join(os.tmpdir(), 'clauracle-take-check'); fs.rmSync(D, {recursive: true, force: true}); fs.mkdirSync(D);
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(P[q.url] ? P[q.url] : q.method === 'POST' ? 'POSTED' : q.url === '/key' ? `<title>Key</title><p>Your key ${KEY}</p>` : html); });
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
    r = await T('eval', {js: '[!!window.__clcur, getComputedStyle(document.documentElement).getPropertyValue("--x") === "", !!window.__clframe].join()'}); ok('Pubbi cursor and the frame are in the page', r === '"true,true,true"', r);
    const long = 'x'.repeat(400); r = await T('type', {ref: ref(t, 'Nick'), text: long}); ok('long text typed whole', r.includes('typed ' + long), r.slice(0, 80));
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
    r = await T('click', {ref: ref(t, 'Key page')}); ok('key hidden from text', /A key is on this page/.test(r) && !r.includes('${KEY}'), r);
    r = await T('shot'); ok('no picture of a key', /no picture/.test(r), r);
    for (const w of ['sk_test_a', 'zzz']) { r = await T('wait', {text: w}); ok('wait tells nothing on a key page: ' + w, /A key is on this page/.test(r), r); }
    r = await T('click', {ref: 0}); ok('click refused on a key page', /A key is on this page/.test(r), r);
    r = await T('take', {key: 'STRIPE_SECRET_KEY'}); ok('take refuses a foreign page', /only taken from dashboard.stripe.com/.test(r), r);
    r = await T('take', {key: 'PATH'}); ok('take refuses unknown names', /take. knows/.test(r) && !/CLCHECK/.test(r), r);
    r = await T('open', {url: '${F}take'}); ok('shown key seals the page', /A key is on this page/.test(r) && !r.includes('${TK}'), r);
    r = await T('take', {key: 'CLCHECK_KEY'}); ok('shown key taken', /CLCHECK_KEY is in .env/.test(r) && !r.includes('${TK}'), r);
    r = await T('open', {url: '${F}copy'}); ok('copy page: shape hidden', !r.includes('${CP}') && /hidden/.test(r), r);
    r = await T('shot'); ok('no picture of a copy page', /no picture/.test(r), r);
    const lit = () => call('browser_try', {pid, a: {action: 'lit'}}).then(r => r[0].text), told = [], un = await window.__TAURI__.event.listen('clauracle', e => { if (e.payload.event === 'webyours') told.push(e.payload.data); });
    await T('open', {url: '${F}login'}); r = await T('wait', {text: 'zzz', ms: 2500}); ok('sign-in is highlighted', /INPUT email .*sign in here/.test(await lit()), await lit()); ok('and told once', told.filter(x => /^sign in to/.test(x.label)).length === 1, JSON.stringify(told)); ok('waiting goes on', /points at it|keeps watching/.test(r), r);
    await T('open', {url: '${F}copylit'}); r = await T('take', {key: 'CLCHECK_COPY', ms: 2500}); ok('the right Reveal is highlighted', /BUTTON yes .*press to show the key/.test(await lit()), await lit()); ok('in view', / in$/.test(await lit()), await lit());
    ok('take says it is lit', told.some(x => x.take && x.lit && /CLCHECK_COPY/.test(x.label)), JSON.stringify(told));
    await T('open', {url: '${F}register'}); await T('wait', {text: 'zzz', ms: 1500}); ok('sign-up says so', /make your account here/.test(await lit()) && told.some(x => /^make your account at/.test(x.label)), await lit());
    await T('open', {url: '${F}agent'}); await T('take', {key: 'CLCHECK_AGENT_KEY', ms: 1500}); ok('agent key: its create button', /BUTTON mk .*make a key for Pubbi/.test(await lit()), await lit());
    r = await T('take', {key: 'STRIPE_AGENT_KEY'}); ok('agent key never taken to .env', /never goes in .env/.test(r), r);
    r = await T('open', {url: '${F}keynames'}); r = await T('outline'); ok('outline: names only', /Create restricted key/.test(r) && /Name it/.test(r) && !/${TK}|123456|typed-secret/.test(r), r);
    r = await T('point', {ref: 0, text: 'press this one'}); ok('point', /BUTTON .*press this one/.test(await lit()), await lit());
    ok('light page: dark Pubbi', !(await lit()).includes('[dark]'), await lit());
    await T('open', {url: '${F}darklit'}); r = await T('point', {ref: 0, text: 'press this one'}); ok('dark page: light Pubbi', (await lit()).includes('[dark]'), await lit());
    const seen = [], ud = await window.__TAURI__.event.listen('clauracle', e => { if (e.payload.event === 'webdone') seen.push(e.payload.data.text); }), till = async rx => { for (let i = 0; i < 24 && !seen.some(x => rx.test(x)); i++) await new Promise(r => setTimeout(r, 500)); return seen.some(x => rx.test(x)); };
    await T('open', {url: '${F}loginlate'}); r = await T('wait', {text: 'zzz', ms: 1500}); ok('wait says he keeps watching', /keeps watching/.test(r), r); ok('sees the sign-in is done', await till(/signed in/), seen.join());
    await T('open', {url: '${F}takelate'}); r = await T('take', {key: 'CLCHECK_KEY', ms: 1500}); ok('take says he keeps watching', /keeps watching/.test(r), r); ok('takes the key later by himself', await till(/CLCHECK_KEY is in .env/) && !seen.join().includes('${TK}'), seen.join());
    await T('open', {url: '${F}takelate'}); await T('take', {key: 'CLCHECK_KEY', ms: 1000}); seen.length = 0; await T('open', {url: '${F}login'}); await new Promise(r => setTimeout(r, 4000)); ok('a new call ends the watch', !seen.length, seen.join()); ud(); un(); await T('open', {url: '${F}copy'});
    r = await T('take', {key: 'CLCHECK_COPY'}); ok('copied key taken', /CLCHECK_COPY is in .env/.test(r) && !r.includes('${CP}'), r);
    r = await T('open', {url: '${L}take'}); ok('taken key hidden on a local page too', !r.includes('${TK}') && /hidden/.test(r), r);
    r = await T('shot'); ok('no picture of it there', /no picture/.test(r), r);
    r = await T('eval', {js: 'document.body.innerText'}); ok('and from eval', !r.includes('${TK}') && /hidden/.test(r), r);
    r = await T('open', {url: '${F}'}); r = await T('back'); ok('back', true);
    await T('open', {url: '${L}'}); const c1 = await T('eval', {js: 'document.cookie'}); const c2 = JSON.stringify(await call('browser_try', {pid: 'livechecktwo', a: {action: 'open', url: '${L}key'}}).then(() => call('browser_try', {pid: 'livechecktwo', a: {action: 'eval', js: 'document.cookie'}}))); ok('own cookies per project', /who/.test(c1) && !/who/.test(c2), c1 + c2);
    await call('web_view', {pid, url: '${L}', rect: [50, 100, 500, 400], zoom: 1, nav: false}); await new Promise(r => setTimeout(r, 600)); r = await T('shot'); ok('screenshot with the tab open', /^image/.test(r), r);
    await call('web_view', {pid, url: '${L}', rect: null, zoom: 1, nav: false}); r = await T('shot'); ok('and after closing it', /^image/.test(r), r);
    for (const p of [pid, 'livechecktwo']) await call('remove_project', {pid: p});
    NOTES = NOTES.filter(n => n.pid !== pid); notesSave(); // the page shares the real list
    return out.join('\\n'); })()`;
  const p = spawn(process.execPath, [path.join(__dirname, 'live.js'), js], {stdio: 'inherit', windowsHide: true});
  p.on('exit', c => { srv.close(); const e = fs.existsSync(D + '/.env') ? fs.readFileSync(D + '/.env', 'utf8') : ''; fs.rmSync(D, {recursive: true, force: true});
    console.log(e.trim() === `CLCHECK_KEY=${TK}\nCLCHECK_COPY=${CP}` ? 'ok   .env holds both keys, nothing else' : 'FAIL .env: ' + e.replace(/=.*/g, '=...')); process.exit(c); });
});
