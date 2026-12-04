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
const DOS = {run: stepDo('run', 'play', 'Run', 'Started'), build: stepDo('build', 'hammer', 'Build', 'Built'), deploy: stepDo('deploy', 'up', 'Deploy', 'Deployed'),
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
    <small class="${a.cmd && a.what ? 'mono ' : ''}dim grow" style="overflow-wrap:anywhere">${esc(on ? a.what : a.why || a.what)}</small>${a.unset ? `<button class="btn sm" onclick="openManager('${pid}'); jumpTo('[data-f=p-build]')">Set it</button>` : ''}</div>`;
}
// only for what the button said when it was pressed
async function doPress(e, pid, what) {
  const a = doOf(e, pid); if (!a || a.why || DOBUSY.has(e) || e.did) return;
  if ((a.what || '') !== what) { partsDraw(); return toast('This changed meanwhile: look again before you press', 'info', null, false); }
  DOBUSY.add(e); partsDraw();
  let did; try { did = {ok: true, text: await a.go()}; } catch (x) { did = {ok: false, text: `${a.label}: ${String(x?.message || x).slice(0, 300)}`}; }
  DOBUSY.delete(e); DOGIT.delete(e); e.did = {...did, at: Date.now()}; saveLog(pid); partsDraw();
}
// a setting put into the chat by the user (composer's + menu)
const chatPart = k => { closeDlg(); addEntry(cur, {kind: 'part', part: k, text: PARTS[k][0]}); toEnd(true); };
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
  if (e.part === 'preview' && view === 'chat') { const d = document.createElement('div'); d.className = 'msg claude part pv';
    if (webSimple()) { d.append(PVBOX); if (PVBOX.dataset.pid !== cur) { PVBOX.dataset.pid = cur; PVBOX.replaceChildren(); requestAnimationFrame(drawWeb); } } // one box, moved along
    else d.innerHTML = `<div class="ptext">${esc(e.text)}</div><button class="btn sm" onclick="webShow()">${icon('globe')}Open</button>`;
    return chatRow('claude', d, e.ts); }
  const d = document.createElement('div'); d.className = 'msg claude part';
  d.innerHTML = `<div class="ptext">${esc(e.text || PARTS[e.part]?.[0] || 'Settings')}</div>`;
  if (view !== 'chat') return d; // terminal view: the line only
  if (e.old && e.did) d.insertAdjacentHTML('beforeend', `<small class="dim">${esc(e.did.text)}</small>`);
  if (!e.old && PARTS[e.part]) { // an earlier session's part is only its line
    const b = document.createElement('div'); b.className = 'pbody'; b.dataset.part = e.part; b.dataset.pid = cur; d.append(b);
    if (e.part === 'confirm' || e.part === 'connect') { b._e = e; b.addEventListener('click', ev => { const x = ev.target.closest('[data-do]'); if (!x || !ev.isTrusted) return; // a real press: a script's click is not trusted
      if (x.dataset.do === 'again') { delete e.did; partsDraw(); } else (e.part === 'connect' ? conPress(e, b.dataset.pid, x.dataset.do) : doPress(e, b.dataset.pid, x.dataset.what)).finally(() => partFill(b)); }); }
    // the controls act on `mp` (the project Settings shows): make it this part's project before any of them runs
    for (const ev of ['pointerdown', 'click', 'change', 'focusin']) b.addEventListener(ev, () => mp = b.dataset.pid, true);
    if (Date.now() - Date.parse(e.ts) < 1000) { d.classList.add('typing'); d.insertAdjacentHTML('afterbegin', botDots); setTimeout(() => { const end = BOTEND; d.classList.remove('typing'); if (!end) return; toEnd(true); if (d.offsetHeight > $('log').clientHeight * .7) { FOL.on = false; d.scrollIntoView({block: 'start', behavior: 'smooth'}); } /* a tall one: from its top */ }, 300); }
    partFill(b); }
  return chatRow('claude', d, e.ts);
}
function partFill(b) { const h = b._e ? (b._e.part === 'connect' ? conHtml : doHtml)(b._e, b.dataset.pid) : partHtml(b.dataset.part, b.dataset.pid); if (b._h === h || b._h && b.matches(':focus-within') && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) return; b._h = h; b.innerHTML = h; }
const partsDraw = () => { if (cur && !document.hidden) [...$('log').querySelectorAll('.part .pbody')].filter((b, i, l) => i >= l.length - 4 || b._e && !b._e.did).forEach(partFill); };
setInterval(partsDraw, 1000);
