// Parts = the app's own controls inside the chat log (entry {kind: 'part', part, text}; the AI's `show` tool asks for one by key).
// They are the project wizard's pages without their heading, so a control exists once. The keys are PARTS in control.rs too.
const PARTS = {ai: ['Which AI works on this project', () => PW_AI()], model: ['Main AI', () => PW_MAIN()], agents: ['Helper agents', () => PW_AGENTS()],
  build: ['Build and run', p => buildRows(p)], // ≠ PW_BUILD: that one asks the AI by itself each time it is drawn
  setup: ['What kind of project this is', () => PW_SETUP()],
  accounts: ['Your other accounts', () => `<div class="idcards">${otherCards()}<button class="btn" onclick="otherAdd(this)">${icon('plus')}GitHub, Google…</button></div>`],
  look: ['How Pubbi looks', () => lookPage()], notify: ['Notifications', () => notifyPage()],
  confirm: ['Press to confirm', null], connect: ['Connect an account', null]}; // drawn by doHtml, conHtml
// confirm buttons, a fixed list: action → (project, entry) → {ic, label, what: exactly what happens, why: can't be pressed, go: () => promise of the result line}
const stepDo = (k, ic, label, done) => p => { const c = p.build[k]; return {ic, label, cmd: c !== 'clauracle:site', unset: !c, what: c === 'clauracle:site' ? `uploads site/ to ${p.site?.domain || 'the server'}` : c, why: !c ? `No ${k} command is set` : bBusy(p.id) ? 'A build is running' : '',
  go: async () => { if (!await call('run_step', {pid: p.id, step: k})) throw 'failed, see the Build tab'; return done; }}; };
// a held message goes out after all: through send() as if typed, the box keeps what was typed meanwhile
function heldSend(pid, u, t) { if (pid !== cur || editing[cur]) throw 'open its project first'; if (u) unEntry(pid, u); const keep = [$('prompt').value, atts[cur]];
  $('prompt').value = t; atts[cur] = []; send(true); $('prompt').value = keep[0]; atts[cur] = keep[1] || []; grow(); drawAtts(); keepDraft(); }
// rules first (task 5): a message that says the same as an open task is held, the user picks: add it there, or file it as new
const DSTOP = new Set('the a an and or but to of in on for with at by from is are be it this that these those my our your me we you i please can could would should will just also too some any all into out up so then than there here make let get have has do does did now new'.split(' '));
const dWords = t => new Set(t.toLowerCase().replace(/#\d+/g, '').split(/[^a-z0-9]+/).filter(w => w.length > 2 && !DSTOP.has(w)).map(w => w.replace(/(?:ing|ed|es|s)$/, '')).filter(w => w.length > 2));
// the open task it repeats: nearly all of the task's words in the message, and the message mostly those words; null = none
function dupOf(pid, t) { const m = dWords(t); if (m.size < 2) return null;
  const xs = [...issueOn(pid) ? teamTasks(pid).filter(x => x.number && !x.local).map(x => ({n: x.number, title: x.title})) : [], ...(S.queues?.[pid] || []).map(q => ({n: +(q.match(/^GitHub issue #(\d+):/)?.[1] || 0), title: q.replace(/^GitHub issue #\d+:\s*/, '').split('\n')[0]}))];
  let best = null; for (const x of xs) { const w = dWords(x.title); if (w.size < 2) continue; const k = [...w].filter(y => m.has(y)).length, s = Math.min(k / w.size, k / m.size * 1.6);
    if (k >= 2 && k / w.size >= .75 && k / m.size >= .5 && (!best || s > best.s)) best = {...x, s}; }
  return best; }
const DUPNOTE = (x) => `\n\n(Pubbi: the user says this is the same as the task "${x.title}"${x.n ? ` (#${x.n})` : ''}, not a new one: don't file it; add anything new in it to that task.)`;
function dupHold(pid, t, x) { const e = {kind: 'user', text: t, st: 'queue', held: 1}; addEntry(pid, e);
  addEntry(pid, {kind: 'part', part: 'confirm', action: 'dup', n: x.n, title: x.title, said: t, text: 'Is this the same task?'}); toEnd(true); }
const DOS = {dup: (p, e) => { const u = (logs[p.id] || []).findLast(y => y.held && y.text === e.said), name = e.n ? `#${e.n}` : 'that task';
    return {ic: 'check', label: `Add to ${name}`, what: `It sounds like ${name}: ${e.title}`, why: u ? '' : 'Gone',
      go: async () => { const m = {text: e.said + DUPNOTE(e), atts: []}; delete u.held; if (busy[p.id] || RESTARTING) { (queue[p.id] ||= []).push(m); QB.set(m, u); if (p.id === cur) drawQueue(); } else sendNow(p.id, m, u); return `Added to ${name}`; },
      alt: {label: "It's new", go: async () => (heldSend(p.id, u, e.said), 'Sent as a new task')}}; },
  sense: (p, e) => { const u = (logs[p.id] || []).findLast(y => y.held && y.text === e.said), x = SENSE_T.find(y => y[0] === e.to);
    return {ic: 'sliders', label: 'Open it', what: x ? senseName(x) : '', why: u && x ? '' : 'Gone',
      go: async () => { delete u.held; u.st = 'read'; u.rule = true; saveLog(p.id); senseGo(x); return 'Opened'; },
      alt: {label: 'Send to the AI', go: async () => (heldSend(p.id, u, e.said), 'Sent to the AI')}}; },
  theme: (p, e) => { const d = e.theme === 'dark', now = LOOK.theme === e.theme || LOOK.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches === d;
    return {ic: 'sliders', label: d ? 'Make it dark' : 'Make it light', what: `The whole app turns ${d ? 'dark' : 'light'}. You can change it back in Settings, under Appearance`, why: now ? `It is ${d ? 'dark' : 'light'} already` : '',
      go: async () => { LOOK.theme = e.theme; try { localStorage.look = JSON.stringify(LOOK); } catch {} applyLook(); bubsDraw(); return d ? 'Dark now' : 'Light now'; }}; },
  run: stepDo('run', 'play', 'Run', 'Started'), build: stepDo('build', 'hammer', 'Build', 'Built'), deploy: stepDo('deploy', 'up', 'Deploy', 'Deployed'),
  push: (p, e) => { const g = DOGIT.get(e); return {ic: 'up', label: 'Push', what: g?.[0] ? `${g[0]} to GitHub${p.gh ? ' as @' + p.gh : ''}${g[1]}` : '', why: !g ? 'Looking…' : !g[0] ? 'No branch to push' : g[2] ? `${g[0]} is already on GitHub` : '',
    go: async () => { const b = await call('git_do', {pid: p.id, action: 'list', arg: ''}); if (b.current !== g[0]) throw 'the branch changed, look again'; await call('git_do', {pid: p.id, action: 'push', arg: ''}); return 'Pushed ' + g[0]; }}; },
  service: (p, e) => { const s = Object.hasOwn(SERVICES, e.service) && SERVICES[e.service]; return {ic: 'plus', label: s ? 'Add ' + s.name : 'Add', what: s ? `${s.note || s.name} on this project, with its setup steps` : '', why: !s ? 'Pubbi has no such service' : svcOf(p).includes(e.service) ? s.name + ' is already on' : '',
    go: async () => { await call('update_project', {pid: p.id, changes: {services: [...new Set([...svcOf(P(p.id)), ...(e.service === 'firebase' ? ['google'] : []), e.service])]}}); await refresh(); if (p.id === cur) drawRight(); return 'Added ' + s.name; }}; }};
const doOf = (e, pid) => P(pid) && Object.hasOwn(DOS, e.action) ? DOS[e.action](P(pid), e) : null;
const DOGIT = new Map(), DOBUSY = new Set(); // entry → [branch, how much] for a push; entries being done now
// connecting a service's account (Rust connect.rs): pid → {kind, step, have} while it runs; account → {agent, live}
const CONNECTS = {stripe: {name: 'Stripe', keys: {STRIPE_PUBLISHABLE_KEY: 'Publishable key', STRIPE_SECRET_KEY: 'Secret key', STRIPE_AGENT_KEY: 'Agent key'}, agent: 'STRIPE_AGENT_KEY', can: 'make products, prices and links'},
  supabase: {name: 'Supabase', keys: {SUPABASE_ACCESS_TOKEN: 'Access token'}, agent: 'SUPABASE_ACCESS_TOKEN', can: 'make the database and its tables'},
  vercel: {name: 'Vercel', keys: {VERCEL_TOKEN: 'Token'}, agent: 'VERCEL_TOKEN', can: 'put the site online'},
  cloudflare: {name: 'Cloudflare', keys: {CLOUDFLARE_API_TOKEN: 'API token'}, agent: 'CLOUDFLARE_API_TOKEN', can: 'set up DNS and hosting'},
  resend: {name: 'Resend', keys: {RESEND_AGENT_KEY: 'Key for Pubbi'}, agent: 'RESEND_AGENT_KEY', can: 'set up domains and emails'}};
const CON = {}; let CONI = {};
const conAcct = (kind, pid) => (S.devs || []).find(d => d.kind === kind && (P(pid)?.devs || []).includes(d.id));
const conInfo = (id, c) => { if (!CONI[id]) { CONI[id] = {}; Promise.all([call('dev_keys', {id}), call('svc_live', {id})]).then(([k, live]) => { CONI[id] = {agent: k.some(([x, v]) => x === c.agent && v), live}; partsDraw(); }, () => setTimeout(() => delete CONI[id], 5000)); } return CONI[id]; };
const chatConnect = kind => { closeDlg(); addEntry(cur, {kind: 'part', part: 'connect', service: kind, text: `Connect ${CONNECTS[kind].name} to ${P().name}`}); toEnd(true); };
function conHtml(e, pid) { const c = Object.hasOwn(CONNECTS, e.service) && CONNECTS[e.service]; if (!c || !P(pid)) return '';
  if (e.did) return doHtml(e, pid);
  const run = CON[pid], btn = (what, ic, label, main) => `<button class="btn${main ? ' primary' : ''}" data-do="${esc(what)}">${icon(ic)}${esc(label)}</button>`;
  if (run) return run.kind !== e.service ? '<small class="dim">Another account is being connected in this project</small>'
    : `<div class="row"><span class="spin"></span><b class="grow">${esc(run.step || 'Opening ' + c.name + '…')}</b></div><div class="row" style="flex-wrap:wrap">${Object.entries(c.keys).map(([k, n]) => `<span class="pill dim">${(run.have || []).includes(k) ? icon('check') : ''}${n}</span>`).join('')}</div>
      <div class="btnrow">${Object.keys(c.keys).length > 1 && Object.keys(c.keys).every(k => k === c.agent || (run.have || []).includes(k)) ? btn('skip', 'go', 'Skip the agent key') : ''}${btn('stop', 'x', 'Stop')}</div>`;
  const d = conAcct(e.service, pid), i = d && conInfo(d.id, c), all = (S.devs || []).filter(x => x.kind === e.service);
  if (!d) return `${all.length ? `<div class="btnrow">${all.map((x, n) => btn('use:' + x.id, 'check', 'Use ' + x.name, !n)).join('')}</div>` : ''}
    <div class="btnrow">${btn('in', 'key', all.length ? `Another ${c.name} account` : `I have a ${c.name} account`, !all.length)}${btn('up', 'plus', `Make a ${c.name} account`)}</div>
    <small class="dim">I open the page and point at your steps. Email, password and terms are yours; I take the ${Object.keys(c.keys).length > 1 ? 'test keys' : 'key'} from there and no AI sees ${Object.keys(c.keys).length > 1 ? 'them' : 'it'}. Saved once, for every project.</small>`;
  if (i.agent == null) return skel(40, 'b100');
  if (!i.agent) return `<div class="btnrow">${btn('in', 'key', `Let the AI work in ${d.name}`, true)}</div><small class="dim">${Object.keys(c.keys).length > 1 ? 'Its keys are saved. One more, a restricted agent key you make,' : 'A key you make there'} lets the AI ${c.can} by itself.</small>`;
  if (i.live && !(P(pid).live || []).includes(d.id)) return `<div class="btnrow">${btn('live:' + d.id, 'key', `Allow live ${c.name} here`)}</div><small class="dim">${esc(d.name)} has live keys: the AI could read real customers and, when you allow each one, change real things.</small>`;
  return `<div class="row">${icon('check')}<span class="grow">${esc(d.name)} is connected${i.live ? ', live' : ''}</span></div>`;
}
async function conPress(e, pid, what) { const c = CONNECTS[e.service]; if (!c || !P(pid)) return; const [w, id] = what.split(/:(.*)/);
  if (w === 'stop' || w === 'skip') return call('svc_say', {pid, what: w});
  if (CON[pid] || e.did) return; let did;
  try {
    if (w === 'use') { if (!(S.devs || []).some(x => x.id === id && x.kind === e.service)) throw 'that account is gone'; await devUseIn(pid, id); did = {ok: true, text: `Using ${S.devs.find(x => x.id === id).name}`}; }
    else if (w === 'live') { await call('update_project', {pid, changes: {live: [...new Set([...(P(pid).live || []), id])]}}); did = {ok: true, text: 'Live is allowed here. Each change still asks you'}; }
    else if (w === 'in' || w === 'up') { CON[pid] = {kind: e.service, have: []}; partsDraw(); const r = await call('svc_connect', {pid, kind: e.service, signup: w === 'up'});
      did = {ok: true, text: `${r.name} is connected${r.agent ? '' : ', without an agent key'}${r.note ? '. ' + r.note : ''}`}; }
    else return;
  } catch (x) { did = {ok: false, text: String(x?.message || x).slice(0, 300)}; }
  delete CON[pid]; CONI = {}; if (did.ok) delete YSTEP[pid]; await refresh(); e.did = {...did, at: Date.now()}; saveLog(pid); partsDraw();
  if (did.ok && e.ai) call('svc_tell', {pid, kind: e.service});
}
function doHtml(e, pid) {
  if (e.did) return `<div class="row">${icon(e.did.ok ? 'check' : 'x')}<span class="grow" style="overflow-wrap:anywhere">${esc(e.did.text)}</span><small class="dim">${new Date(e.did.at).toTimeString().slice(0, 5)}</small>${e.did.ok ? '' : '<button class="btn sm" data-do="again">Try again</button>'}</div>`;
  if (e.action === 'push' && !DOGIT.has(e)) { DOGIT.set(e, null); Promise.all(['list', 'status'].map(x => call('git_do', {pid, action: x, arg: ''})))
    .then(([b, s]) => DOGIT.set(e, [b.current, s.upstream ? `, ${s.ahead} commit${s.ahead === 1 ? '' : 's'}` : ', a new branch there', s.upstream && !s.ahead])).catch(() => DOGIT.set(e, ['', ''])).then(partsDraw); }
  const a = doOf(e, pid), on = DOBUSY.has(e); if (!a) return '';
  return `<div class="row"><button class="btn primary" data-do="go" data-what="${esc(a.what || '')}" ${a.why || on ? 'disabled' : ''}>${on ? '<span class="spin"></span>' : icon(a.ic)}${esc(a.label)}</button>
    <small class="${a.cmd && a.what ? 'mono ' : ''}dim grow" style="overflow-wrap:anywhere">${esc(on ? a.what : a.why || a.what)}</small>${a.unset ? `<button class="btn sm" onclick="openManager('${pid}'); jumpTo('[data-f=p-build]')">Set it</button>` : ''}${a.alt && !on ? `<button class="btn" data-do="alt" data-what="${esc(a.what || '')}">${esc(a.alt.label)}</button>` : ''}</div>`;
}
// only for what the button said when it was pressed
async function doPress(e, pid, what, alt) {
  const a = doOf(e, pid); if (!a || a.why || DOBUSY.has(e) || e.did) return;
  if ((a.what || '') !== what) { partsDraw(); return toast('This changed meanwhile: look again before you press', 'info', null, false); }
  DOBUSY.add(e); partsDraw();
  let did; try { did = {ok: true, text: await (alt && a.alt ? a.alt.go : a.go)()}; } catch (x) { did = {ok: false, text: `${a.label}: ${String(x?.message || x).slice(0, 300)}`}; }
  DOBUSY.delete(e); DOGIT.delete(e); e.did = {...did, at: Date.now()}; saveLog(pid); partsDraw();
}
// a setting put into the chat by the user (composer's + menu)
const chatPart = k => { closeDlg(); addEntry(cur, {kind: 'part', part: k, text: PARTS[k][0]}); toEnd(true); };
// rules first (task 5): a short ask about the app itself Pubbi answers here, no AI. Changes are never made here: the setting is shown, the user presses it
let SIDX = null; // every settings label and its page, made once
function sIndex() { if (SIDX?.length) return SIDX; const seen = new Set();
  return SIDX = Object.entries(SPG).flatMap(([k, f]) => { const t = document.createElement('template'); try { t.innerHTML = f(); } catch { return []; }
    return [...t.content.querySelectorAll(SSEL)].map(sTxt).filter(x => x.length > 1 && x.length < 60 && !seen.has(k + x) && seen.add(k + x)).map(l => ({l, k})); }); }
const SWORD = {color: 'accent', colour: 'accent', colours: 'accent', colors: 'accent', size: 'scale', zoom: 'scale', bigger: 'scale', smaller: 'scale', typeface: 'font', mode: 'theme', dark: 'theme', light: 'theme', sounds: 'sound', alerts: 'notifications'};
const SSTOP = new Set(['the', 'a', 'an', 'my', 'your', 'setting', 'settings', 'option', 'options', 'to', 'for', 'of', 'in', 'app', 'pubbi']);
// best label for the words: all words in it (word starts), shortest wins; null = none
function sMatch(q) { const w = q.toLowerCase().split(/[^a-z0-9]+/).filter(x => x && !SSTOP.has(x)).map(x => SWORD[x] || x); if (!w.length) return null;
  const hit = sIndex().filter(({l}) => { const s = l.toLowerCase(); return w.every(x => new RegExp('\\b' + x.replace(/s$/, '')).test(s)); });
  return hit.sort((a, b) => a.l.length - b.l.length)[0] || null; }
const PAGEW = {accounts: 'ai', account: 'ai', projects: 'projects', project: 'projects', build: 'build', release: 'build', extensions: 'cx', connections: 'cx', skills: 'cx', agents: 'agents', appearance: 'look', look: 'look', notifications: 'notify'};
const RULES = [
  [/^(?:open |show |go to )?(?:the )?(?:settings|preferences)$/, () => (openSettings(), 'Here are the settings.')],
  [/^(?:open |show |go to )(?:the )?(accounts?|projects?|extensions|connections|skills|appearance|look|notifications)(?: settings| page| tab)?$/, m => (openSettings(PAGEW[m[1]]), 'Here you go.')],
  [/^(?:open |show |go to )?(?:the )?(build|release|agents)(?: (?:and|&) release)? settings$/, m => (openSettings(PAGEW[m[1]]), 'Here you go.')],
  [/^(?:(?:make it|switch to|turn on|use|go) )?(dark|light)(?: mode| theme)?$/, m => (addEntry(cur, {kind: 'part', part: 'confirm', action: 'theme', theme: m[1], text: `Want it ${m[1]}?`}), '')],
  [/^(?:connect|add|set up|link|sign (?:in|up) (?:to|for)|make an? (?:new )?)\s*(?:my |an? )?(stripe|supabase|vercel|cloudflare|resend)(?: account)?$/, m => cur ? (chatConnect(m[1]), '') : null],
  [/^(?:change|switch) (?:the )?(?:theme|look|colou?rs?)$/, () => (chatPart('look'), '')],
  [/^(?:change |set up |turn off |turn on )?(?:the )?notifications?$/, () => (chatPart('notify'), '')],
  [/^(?:where(?:'s| is| are| can i find| do i find)|find|how do i (?:change|set|turn (?:on|off)))\s+(.+)$/, m => { const h = sMatch(m[1]); if (!h) return null;
    // "find…" is often about the code: only with the word setting, or a setting's exact name
    if (/^find/.test(m[0]) && !/\b(?:setting|option)s?\b/.test(m[1]) && h.l.toLowerCase() !== m[1].replace(/^(?:the|my) /, '')) return null;
    setGo(h.k, h.l);
    return `Here it is: ${h.l}, under ${PAGES[h.k][1].replace('&amp;', '&')}.`; }, 'set'],
  // the header panels and side lists: opened, never toggled shut
  [/^(?:open |show |show me |go to |see )?(?:the |my )?(tasks?|task list|to-?dos?|builds?|build status|agents|helpers|github|repo(?:sitory)?|issues|pull requests|code|browser|preview|files|notes)(?: list| panel| tab)?$/, m => {
    const w = m[1], r = /^(?:tasks?|task list|to-?dos?)$/.test(w) ? 'gh' : /^build/.test(w) ? 'build' : /^(?:agents|helpers)$/.test(w) ? 'agents' : /^(?:github|repo|issues|pull)/.test(w) ? 'github' : w === 'code' ? 'code' : /^(?:browser|preview)$/.test(w) ? 'web' : '';
    if (r) { if (r === 'web' ? !(webSimple() && webUp()) : RC() || tab !== r) barR(r); } else if (LC() || sideTab() !== w) barL(w);
    return ''; }]];
const rulesNorm = t => t.toLowerCase().replace(/^(?:hey |hi )?(?:pubbi[,!]?\s*)?(?:(?:can|could|would) you |please )?/, '').replace(/\s*(?:please|for me|thanks)?\s*[?.!]*\s*$/, '').trim();
// true = handled here: the words go in the chat as said, Pubbi's line after, nothing goes to the AI
function rulesDo(t) { if (t.length > 70 || t.includes('\n')) return false; const n = rulesNorm(t);
  for (const [re, go] of RULES) { const m = n.match(re); if (!m) continue;
    if (RULES.find(r => r[0] === re)[2] === 'set' && !SET) return false; // the index needs the settings once; the AI answers until then
    const pid = cur, e = {kind: 'user', text: t, st: 'read', rule: true}; addEntry(pid, e);
    const say = go(m); if (say === null) { unEntry(pid, e); return false; }
    if (say) addEntry(pid, {kind: 'claude', text: say, rule: true}); drawLog(); return true; }
  return false; }
// !command (as in Claude Code): run once in the project folder; the output shows here and goes to the AI with the next message
const BANGS = {}, FENCE = '```';
async function bangDo(pid, cmd) {
  addEntry(pid, {kind: 'user', text: '!' + cmd, st: 'read', rule: true});
  const e = {kind: 'claude', text: 'Running `' + cmd.replace(/`/g, "'") + '`…', rule: true}; addEntry(pid, e); drawLog();
  let r; try { r = await call('bang', {pid, cmd}); } catch (x) { r = {out: String(x), code: -1}; }
  const out = (r.out || '').replaceAll(FENCE, "'''"), shown = out.length > 4000 ? '…\n' + out.slice(-4000) : out;
  e.text = (r.late ? 'Stopped after 2 minutes (for a server, use a run step: it keeps going).' : r.code ? `That ended with an error (code ${r.code}).` : 'Done.')
    + (shown ? `\n${FENCE}\n${shown}\n${FENCE}` : ' It printed nothing.');
  (BANGS[pid] ||= []).push(`$ ${cmd}\n${out.slice(-6000)}${r.code ? `\n(exit code ${r.code})` : ''}`); saveLog(pid); if (pid === cur) drawLog(); }
// what the user ran since the last message, for the AI (then cleared)
const bangTxt = pid => { const b = BANGS[pid]; if (!b?.length) return ''; delete BANGS[pid];
  return `\n\n(The user ran these commands in the project folder before this message; the output is below.)\n${FENCE}\n${b.join('\n\n')}\n${FENCE}`; };
// Settings opened at one setting (its label as the page shows it)
const setGo = (k, l) => openSettings(k).then(() => l && jumpTo(() => [...$('dlg').querySelectorAll('.prefs .body ' + SSEL.split(', ').join(', .prefs .body '))].find(e => sTxt(e) === l)));
// understanding (task 5, after the rules): a small model in the page (multilingual-e5-small through Transformers.js, as in HMS) says
// which setting or panel a short ask is about. It never acts: Pubbi asks "did you mean…?", the user opens it or sends it to the AI.
// Tuned offline on 45 everyday asks and 30 project asks (hit 28, wrong 0, held project asks 0): SENSE_TH, SENSE_GAP. In the app: hit 27, 12 ms an ask; first load downloads 118 MB.
// The "ai:" targets stand for project work: when one of them is nearest, the message goes to the AI.
const TF_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/transformers.min.js', SENSE_TH = .84, SENSE_GAP = .02;
const SGUARD = /\b(?:page|site|website|header|footer|hero|modal|landing|button|bug|error|fix|function|component|css|html|test|mobile|code|readme|feature|section|screen|slow|broken|crash|crashes|freezes|why|nettside|siden|forsiden|knapp|knappen|feil|fiks|koden|hvorfor|tester)s?\b/i;
const SENSE_T = [ // [id, what it means in plain words, where: 'page|Label' or 'panel:x']
  ['theme', "dark mode or light mode, the app's colours, night theme", 'look|Theme'], ['font', "the app's font, typeface and letters, serif or monospace", 'look|Font'],
  ['accent', "the app's main highlight colour, pink or blue accent colour", 'look|Accent'], ['scale', "make the app's text and everything bigger or smaller, zoom, text size", 'look|UI scale'],
  ['corners', "rounded or square corners on the app's buttons and boxes", 'look|Corners'], ['anim', "turn the app's animations and motion on or off", 'look|Animations'],
  ['glass', "blur and see-through glass behind the app's menus", 'look|Frosted glass'], ['bot', 'show or hide Pubbi, the little character in the chat', 'look|Show in the chat'],
  ['projfolder', 'the folder on my computer where Pubbi keeps my projects', 'projects|Projects folder'], ['perm', 'what the AI may do without asking me first, permissions and approvals', 'projects|Permissions'],
  ['push', 'push to GitHub automatically after each reply', 'projects|Push after each reply'], ['env', 'keep my secret keys and .env file away from the AI', 'projects|Keep .env away from Pubbi'],
  ['credit', 'credit line for Claude in git commits, co-author', 'projects|Credit Claude in commits'], ['buildcmd', 'the command Pubbi uses to build my project', 'projects|Build'],
  ['runcmd', 'the command Pubbi uses to run or start my project', 'projects|Run'], ['deploy', 'how my project is deployed, published or uploaded to a server', 'projects|Deploy'],
  ['macsign', 'signing Mac apps with an Apple Developer ID', 'build|Mac signing (Apple Developer ID)'], ['cloudbuild', 'build my project in the cloud for other systems', 'build|Cloud building'],
  ['conns', "the AI's connections, MCP servers, tools and integrations", 'cx|Connections'], ['skills', "the AI's skills, turn skills on or off", 'cx|Skills'],
  ['install', 'find and install new connections or skills for the AI', 'cx|Find & install'], ['agents', "Pubbi's helper agents that work alongside the main AI", 'agents|Pubbi agents'],
  ['customagents', 'my own custom agents', 'agents|Custom agents'], ['aiacct', 'add or change an AI account, sign in to Claude, an API key or subscription', 'ai|AI providers'],
  ['limits', 'AI usage limits, how much I can use per day or week', 'ai|Limits'], ['models', 'the folder where downloaded local AI models are stored', 'ai|Models folder'],
  ['nick', 'the name Pubbi calls me, my nickname', 'ai|Nickname'], ['notify', 'notifications, sounds and alerts, notifications on my phone', 'notify|'],
  ['p:tasks', 'show my task list, my to-do list, what is left to do', 'panel:gh'], ['p:build', "show the build progress and the build's output", 'panel:build'],
  ['p:github', 'show the GitHub repository, issues and pull requests', 'panel:github'], ['p:web', 'show the browser with a preview of my site', 'panel:web'],
  ['p:files', "show the project's files", 'side:files'], ['p:notes', 'show my notes and notepad', 'side:notes'], ['p:code', 'show the code editor', 'panel:code'],
  ...['change the design of my website or app, its pages, buttons and text', 'fix a bug or an error in my code', 'add a new feature to my project', 'explain or review my code',
    'build, deploy or push my project now', 'write or change files in my project', 'answer a general question', 'yes, no, thanks, a short reply in the conversation'].map((d, i) => ['ai:' + i, d, ''])];
// the same targets in Norwegian: extra rows, same place (tuned together: hit 34/55, wrong 0, held project asks 0/38)
for (const [id, d] of Object.entries({theme: 'mørk eller lys modus, mørkt eller lyst tema, nattmodus', font: 'skrifttypen i appen, bokstavene', accent: 'hovedfargen i appen, rosa eller blå',
  scale: 'større eller mindre tekst i appen, zoom, tekststørrelse', corners: 'runde eller firkantede hjørner i appen', anim: 'skru animasjoner og bevegelse i appen av eller på',
  bot: 'vis eller skjul Pubbi, den lille figuren i chatten', projfolder: 'mappen på datamaskinen der Pubbi lagrer prosjektene mine', perm: 'hva AI-en får gjøre uten å spørre meg, tillatelser',
  env: 'hold de hemmelige nøklene og .env-filen unna AI-en', aiacct: 'legg til eller endre en AI-konto, logg inn på Claude, API-nøkkel', limits: 'hvor mye AI jeg kan bruke, grenser per dag eller uke',
  nick: 'navnet Pubbi kaller meg', notify: 'lyd og lyder, skru av lyden, varsler på mobilen', 'p:tasks': 'vis oppgavelisten min, hva som gjenstår', 'p:build': 'vis hvordan byggingen går',
  'p:files': 'vis filene i prosjektet', 'p:notes': 'vis notatene mine'})) SENSE_T.push([id, d, SENSE_T.find(x => x[0] === id)[2]]);
['endre designet på nettsiden eller appen min', 'fiks en feil i koden min', 'legg til en ny funksjon i prosjektet', 'ja, nei, takk, et kort svar'].forEach((d, i) => SENSE_T.push(['ai:no' + i, d, '']));
const PANELN = {gh: 'your task list', build: 'the build', github: 'GitHub', web: 'the browser', code: 'the code', files: 'your files', notes: 'your notes'};
const senseName = x => { const [w, v] = x[2].split(/[|:]/); return x[2].includes('|') ? (v ? `${v}, under ${PAGES[w][1].replace('&amp;', '&')}` : PAGES[w][1]) : PANELN[v]; };
function senseGo(x) { const [w, v] = x[2].split(/[|:]/); if (x[2].includes('|')) return setGo(w, v);
  if (w === 'side') { if (LC() || sideTab() !== v) barL(v); } else if (v === 'web' ? !(webSimple() && webUp()) : RC() || tab !== v) barR(v); }
const SENSE = {st: 'off'}; // off | loading | ready | failed; pipe, tv = the targets' vectors
async function senseLoad() { if (SENSE.st !== 'off') return SENSE.ready; SENSE.st = 'loading';
  return SENSE.ready = (async () => { try { const T = await import(TF_URL); T.env.allowLocalModels = false;
    SENSE.pipe = await T.pipeline('feature-extraction', 'Xenova/multilingual-e5-small', {dtype: 'q8'});
    SENSE.tv = await senseVec(SENSE_T.map(x => x[1])); SENSE.st = 'ready'; return true; }
  catch (e) { SENSE.st = 'failed'; console.warn('understanding model:', e); return false; } })(); }
const senseVec = async xs => (await SENSE.pipe(xs.map(x => 'query: ' + x), {pooling: 'mean', normalize: true})).tolist();
// the target a short ask means, or null (unsure, project work, not loaded)
async function senseOf(t) { if (SENSE.st !== 'ready' || SGUARD.test(t)) return null; const [v] = await senseVec([t]);
  const r = SENSE.tv.map((w, i) => [w.reduce((s, x, j) => s + x * v[j], 0), i]).sort((a, b) => b[0] - a[0]);
  const x = SENSE_T[r[0][1]]; return !x[0].startsWith('ai:') && r[0][0] >= SENSE_TH && r[0][0] - r[1][0] >= SENSE_GAP ? x : null; }
// send(): a short ask while the model is ready. Held a moment; a match becomes the card, anything else is sent as typed
async function senseAsk(pid, t) { let x = null; try { x = await senseOf(t); } catch {}
  if (!x) return heldSend(pid, null, t);
  addEntry(pid, {kind: 'user', text: t, st: 'queue', held: 1}); addEntry(pid, {kind: 'part', part: 'confirm', action: 'sense', to: x[0], said: t, text: 'Did you mean this?'}); toEnd(true); }
setTimeout(() => { if (!S.check) (window.requestIdleCallback || (f => f()))(() => senseLoad()); }, 20000); // first run downloads it (118 MB), then it is cached
// page function's HTML → {t: heading, p: the line under it, rest}
function pageSplit(html) { const t = document.createElement('template'); t.innerHTML = html;
  const h = t.content.querySelector('h1'), p = h?.nextElementSibling?.matches('p.dim') ? h.nextElementSibling : null, r = {t: h?.innerHTML || '', p: p?.innerHTML || ''};
  h?.remove(); p?.remove(); t.content.querySelector('.ologo')?.remove(); r.rest = t.innerHTML.trim(); return r; }
function partHtml(k, pid) { const p = P(pid), f = PARTS[k]?.[1]; if (!p || !f) return '';
  if (k === 'accounts' && !SET) { partHtml.s ||= call('settings').then(x => { SET ||= x; ghUsers = SET.gh_users; partHtml.s = null; }); return skel(60, 'b100'); }
  const w = WIZP, m = mp; WIZP = mp = pid; try { return pageSplit(f(p)).rest; } finally { WIZP = w; mp = m; } }
// a live part in the chat and no settings window: a change made there redraws it instead of opening Settings
const inPart = () => !$('onb') && !$('dlg').open && !!$('log').querySelector('.part .pbody');
function partRow(e) {
  if (e.part === 'preview') { const d = document.createElement('div'); d.className = 'msg claude part pv';
    if (webSimple()) { if (PVFLOAT) d.innerHTML = `<div class="ptext">The preview floats over the app.</div><button class="btn sm" onclick="prevFloat(false)">${icon('wrest')}Put it back here</button>`; else d.append(PVBOX); if (PVBOX.dataset.pid !== cur) { PVBOX.dataset.pid = cur; PVBOX.replaceChildren(); requestAnimationFrame(drawWeb); } } // one box, moved along
    else d.innerHTML = `<div class="ptext">${esc(e.text)}</div><button class="btn sm" onclick="webShow()">${icon('globe')}Open</button>`;
    return chatRow('claude', d, e.ts); }
  const d = document.createElement('div'); d.className = 'msg claude part';
  d.innerHTML = `<div class="ptext">${esc(e.text || PARTS[e.part]?.[0] || 'Settings')}</div>`;
  if (e.old && e.did) d.insertAdjacentHTML('beforeend', `<small class="dim">${esc(e.did.text)}</small>`);
  if (!e.old && PARTS[e.part]) { // an earlier session's part is only its line
    const b = document.createElement('div'); b.className = 'pbody'; b.dataset.part = e.part; b.dataset.pid = cur; d.append(b);
    if (e.part === 'confirm' || e.part === 'connect') { b._e = e; b.addEventListener('click', ev => { const x = ev.target.closest('[data-do]'); if (!x || !ev.isTrusted) return; // a real press: a script's click is not trusted
      if (x.dataset.do === 'again') { delete e.did; partsDraw(); } else (e.part === 'connect' ? conPress(e, b.dataset.pid, x.dataset.do) : doPress(e, b.dataset.pid, x.dataset.what, x.dataset.do === 'alt')).finally(() => partFill(b)); }); }
    // the controls act on `mp` (the project Settings shows): make it this part's project before any of them runs
    for (const ev of ['pointerdown', 'click', 'change', 'focusin']) b.addEventListener(ev, () => mp = b.dataset.pid, true);
    if (Date.now() - Date.parse(e.ts) < 1000) { d.classList.add('typing'); d.insertAdjacentHTML('afterbegin', botDots); setTimeout(() => { const end = BOTEND; d.classList.remove('typing'); if (!end) return; toEnd(true); if (d.offsetHeight > $('log').clientHeight * .7) { FOL.on = false; d.scrollIntoView({block: 'start', behavior: 'smooth'}); } /* a tall one: from its top */ }, 300); }
    partFill(b); }
  return chatRow('claude', d, e.ts);
}
function partFill(b) { const h = b._e ? (b._e.part === 'connect' ? conHtml : doHtml)(b._e, b.dataset.pid) : partHtml(b.dataset.part, b.dataset.pid); if (b._h === h || b._h && b.matches(':focus-within') && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) return; b._h = h; b.innerHTML = h; }
const partsDraw = () => { if (cur && !document.hidden) [...$('log').querySelectorAll('.part .pbody')].filter((b, i, l) => i >= l.length - 4 || b._e && !b._e.did).forEach(partFill); };
setInterval(partsDraw, 1000);
