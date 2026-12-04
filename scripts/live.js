// Check a change in the real app: starts the debug build, runs JS expressions in its page, prints each result, closes it.
// Usage: cargo build --manifest-path src-tauri/Cargo.toml, then  node scripts/live.js "<expr>" ["<expr>" …]
// No expression = smoke test (the page script loaded). An argument "shot:<file.png>" saves a screenshot instead. Never touches the mouse, keyboard or an installed Pubbi.
// Runs in the project Pubbi Test (D:\Dev\local\pubbi-test; `cur` is it), and goes back to the project that was open. --here = stay in the open project.
// Runs a copy with its own settings (~/.pubbi-test), also while the user's Pubbi is open. --real = the user's own settings, only while it is closed.
// Careful with --real: this is the user's real config. send() or task_do "new"/"ask" with a task files a real GitHub issue.
const TEST = 'D:\\Dev\\local\\pubbi-test';
const {spawn} = require('child_process'), path = require('path');
const real = process.argv.includes('--real'), here = process.argv.includes('--here'), exprs = process.argv.slice(2).filter(a => !['--here', '--real'].includes(a)), PORT = 9333;
if (!exprs.length) exprs.push("typeof send + ' ' + typeof fileAsk + ' ' + S.projects.length + ' projects'");
// Shells started by Claude Code carry CLAUDE* and NO_COLOR; the app must not inherit them
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|NO_COLOR$)/.test(k)));
env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=' + PORT + ' --disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows --disable-renderer-backgrounding'; env.PUBBI_CHECK = '1'; if (!real) env.PUBBI_HOME = path.join(require('os').homedir(), '.pubbi-test'); // off the screen, still drawn. ponytail: Windows (WebView2) only
const app = spawn(path.join(__dirname, '../src-tauri/target/debug/pubbi.exe'), ['--debug'], {env, stdio: 'ignore', windowsHide: true});
let gone = false; app.on('exit', () => gone = true);
const kill = (...f) => { try { spawn('taskkill', [...f, '/PID', String(app.pid)], {stdio: 'ignore', windowsHide: true}); } catch {} };
// a closed window saves localStorage, a killed one loses the last seconds (up to a minute): close it, kill it only if it stays
const quit = async code => { process.exitCode = code; kill(); for (let i = 0; i < 24 && !gone; i++) await sleep(250); if (!gone) { console.log('(had to kill the app: late settings may be lost)'); kill('/F', '/T'); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  let page;
  for (let i = 0; i < 60 && !page; i++) { // up to 30 s for the window
    await sleep(500);
    try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(t => t.type === 'page' && !/^devtools/.test(t.url)); } catch {}
  }
  if (!page) throw new Error('the app did not open a page in 30 s');
  const ws = new WebSocket(page.webSocketDebuggerUrl), wait = {};
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  const broken = new Set(); // a page script that failed to load: say so, else every check fails for an unclear reason
  ws.onmessage = m => { const d = JSON.parse(m.data), x = d.method === 'Runtime.exceptionThrown' && d.params.exceptionDetails; wait[d.id]?.(d.result);
    if (x && /SyntaxError|ReferenceError/.test(x.exception?.description || x.text) && /\/js\//.test(x.url || '')) broken.add(`${x.url.split('/').pop()}: ${(x.exception?.description || x.text).slice(0, 90)}`); };
  ws.send(JSON.stringify({id: 9999, method: 'Runtime.enable'}));
  const run = (id, expression) => new Promise(ok => { wait[id] = ok;
    ws.send(JSON.stringify({id, method: 'Runtime.evaluate', params: {expression, awaitPromise: true, returnByValue: true}})); });
  // the page script ends with refresh(): wait until it has filled the state
  for (let i = 0; i < 40; i++) { if ((await run(1000 + i, "typeof S === 'object' && !!S.projects?.length")).result?.value) break; await sleep(500);
    if (i === 6 && !real) await run(2000, `(async () => { localStorage.onb = 1; $('onb')?.remove(); const p = await call('add_project', {path: ${JSON.stringify(TEST)}}); await call('update_project', {pid: p.id, changes: {name: 'Pubbi Test', issues: false, push: false, build: {...p.build, run: 'npm start', build: 'npm run build', after: ''}}}); await refresh(); })()`); } // first run of the copy
  if (broken.size) { console.error('live check stopped, page script broken: ' + [...broken].join(' | ')); ws.close(); return quit(1); }
  let bad = 0;
  if (!here) { // a check must never land in one of the user's real projects
    const t = (await run(3000, "(async () => { const t = S.projects.find(p => p.path.endsWith('pubbi-test')); if (!t) return 'none'; window.__was = cur; if (cur !== t.id) await openProject(t.id); return cur === t.id ? 'ok' : 'not opened'; })()")).result?.value;
    if (t !== 'ok') { console.error('live check stopped: the Pubbi Test project is ' + t + ' (use --here to run in the open project)'); ws.close(); return quit(1); }
  }
  for (const [i, e] of exprs.entries()) {
    if (e.startsWith('shot:')) { // shot:<file.png> saves a screenshot of the window as it is now
      const r = await new Promise(ok => { wait[i + 1] = ok; ws.send(JSON.stringify({id: i + 1, method: 'Page.captureScreenshot', params: {format: 'png'}})); });
      require('fs').writeFileSync(e.slice(5), Buffer.from(r.data, 'base64')); console.log('saved ' + e.slice(5)); continue;
    }
    const r = await run(i + 1, e);
    if (r.exceptionDetails) { bad = 1; console.log('ERROR', r.exceptionDetails.exception?.description || r.exceptionDetails.text); }
    else console.log(typeof r.result.value === 'string' ? r.result.value : JSON.stringify(r.result.value));
  }
  if (!here) await run(3001, "window.__was && window.__was !== cur && P(window.__was) && openProject(window.__was).then(() => 1)");
  ws.close(); quit(bad);
})().catch(e => { console.error('live check failed:', e.message); quit(1); });
