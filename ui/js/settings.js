// ---- settings: Accounts (AI + GitHub) | Projects | Build | Extensions | Agents | Appearance | Notifications ----
// #38 order: who + what | what Pubbi gets + Pubbi itself (divider before cx)
// #59: GitHub folded into Accounts; old page keys still open their new home
const PAGES = {ai: ['user', 'Accounts'], projects: ['folder', 'Projects'], build: ['hammer', 'Build &amp; Release'], cx: ['plug', 'Extensions'], agents: ['bot', 'Agents'], look: ['sliders', 'Appearance'], notify: ['bell', 'Notifications']};
let AGENTS = null;
// GitHub accounts / catalog changed: drop the cache and load again
const reloadSettings = p => { SET = null; return openSettings(p); };
async function openSettings(p) {
  const same = !p || p === page; // re-render of the same tab keeps its scroll
  if (p) page = {gh: 'ai'}[p] || p;
  if (p === 'gh') return addAcct(['GitHub']); // #168 alias lands on its section
  if (!$('dlg').open) dlg(`<div style="padding:20px">${skel(30, 'b100', 'b100', 'b100', 70, 'b100', 'b100')}<small class="dim">The first time asks Claude Code which connections it has</small></div>`, 'prefs');
  if (!SET || !AGENTS) [SET, AGENTS] = await Promise.all([call('settings'), call('agents')]);
  else if (same) await refresh(); // after a change: state is a cheap in-process read
  ghUsers = SET.gh_users;
  const scroll = $('dlg').querySelector('.body')?.scrollTop;
  dlg(`<div class="tbar">${Object.entries(PAGES).map(([k, [ic, l]]) => `${k === 'cx' ? '<i class="rsep"></i>' : ''}<button class="${k === page ? 'on' : ''}" onclick="openSettings('${k}')">${icon(ic)}${l}</button>`).join('')}
      <button class="ib x" title="Close" onclick="closeDlg()">${icon('x')}</button></div>
    <div class="body"><div class="row stitle"><h2 class="grow">${PAGES[page][1]}</h2><input type="search" class="ssearch" placeholder="Search settings" onfocus="sidxFill()" oninput="sSug(this)" onkeydown="if (event.key === 'Enter') document.querySelector('.menu [data-i]')?.click()"><datalist id="sidx"></datalist></div>
    ${SPG[page]()}</div>
    <div class="sfoot"><button class="ib" title="Restart Pubbi: sessions, running turns and unsent input all come back" onclick="call('restart')">${icon('loop')}</button><button class="ib" title="Shut down Pubbi" onclick="call('quit')">${icon('power')}</button><select id="sjump" title="Jump to a section" onchange="sjumpGo(this)"></select><span class="row grow">${(FOOT[page] || (() => ''))()}</span><button class="btn ghost" onclick="closeDlg()">Done</button></div>`, 'prefs');
  if (same && scroll) $('dlg').querySelector('.body').scrollTop = scroll;
  if (page === 'ai') relaySort();
  sjumpFill(); setTimeout(sjumpFill, 1500); // ponytail: 2nd pass ∵ some pages fill sections async
}
// #420 title-row search: native <datalist> of every page's labels (pages rendered into an inert <template> on focus); pick → open page + jumpTo
const SPG = {look: () => lookPage(), projects: () => projectsPage(), build: () => buildPage(), cx: () => cxPage(), agents: () => ccAgents() + agentsPage(), ai: () => aiPage(), notify: () => notifyPage()};
const SSEL = '.opt-row .grow > div:first-child, .label, .grid2 > span:nth-child(odd), summary b';
const sTxt = e => [...e.childNodes].filter(n => n.nodeName !== 'BUTTON').map(n => n.textContent).join('').replace(/\s+/g, ' ').trim();
function sidxFill() { const dl = $('sidx'); if (!dl || dl.options.length) return; const seen = new Set();
  dl.innerHTML = Object.entries(SPG).flatMap(([k, f]) => { const t = document.createElement('template'); try { t.innerHTML = f(); } catch { return []; }
    return [...t.content.querySelectorAll(SSEL)].map(sTxt).filter(x => x.length > 1 && x.length < 60 && !seen.has(k + x) && seen.add(k + x))
      .map(x => `<option value="${esc(x + ' | ' + PAGES[k][1].replace('&amp;', '&'))}"></option>`); }).join(''); }
// #450 suggestions = app menu (native datalist popup = square WebView box); datalist stays the index
function sSug(i) { sidxFill(); const q = i.value.trim().toLowerCase(); if (!q) return closeMenu();
  const m = [...$('sidx').options].map(o => o.value).filter(v => v.toLowerCase().includes(q)).slice(0, 12);
  if (!m.length) return closeMenu(); MENU_T = 0; menuAt(i, m.map(v => ({label: v, run: () => { i.value = v; sFind(i); }}))); }
function sFind(i) { const m = i.value.match(/^(.*) \| ([^|]+)$/), k = m && Object.keys(PAGES).find(k => PAGES[k][1].replace('&amp;', '&') === m[2]); i.value = '';
  if (k) openSettings(k).then(() => jumpTo(() => [...$('dlg').querySelectorAll('.prefs .body ' + SSEL.split(', ').join(', .prefs .body '))].find(e => sTxt(e) === m[1]))); }
// #215 footer: Jump to = the page's section titles (folds + secs), live from the DOM; FOOT[page] = contextual actions
const sjumpEls = () => [...$('dlg').querySelectorAll('.prefs .body :is(details.fold, section.sec)')].filter(e => !e.parentElement.closest('details.fold, section.sec'));
function sjumpFill() { const s = $('sjump'); if (!s) return;
  // #219: sections inside an account card → <optgroup> under its name (els stay contiguous per card ∴ index order holds)
  let g = null; s.innerHTML = '<option value="">Jump to…</option>' + sjumpEls().map((e, i) => { const a = e.parentElement.closest('details.acct'), o = `<option value="${i}">${esc(e.querySelector('.label')?.textContent.trim() || '')}</option>`;
    const pre = a === g ? '' : (g ? '</optgroup>' : '') + (a ? `<optgroup label="${esc(a.querySelector('summary b')?.textContent.trim() || '')}">` : ''); g = a; return pre + o; }).join('') + (g ? '</optgroup>' : '');
  s.hidden = s.options.length < 3; }
function sjumpGo(s) { const el = sjumpEls()[s.value]; s.value = ''; if (el) jumpTo(() => el); }
const FOOT = {ai: () => `<button class="btn" onclick="onbOpen('redo')">Redo onboarding…</button><button class="btn" onclick="onbOpen('demo')">Demo onboarding…</button>`, projects: () => mp ? `<button class="btn rpdf" onclick="repPdf(null, mp)">${icon('cal')}7-day report (.pdf)</button><button class="btn" onclick="removeProject()">Remove project</button>` : ''};
// Pubbi's own (Ponytail, always on) + a separately installed ponytail plugin (duplicate of it): never offered
const builtin = id => /^skill:(clauracle|ponytail):/.test(id);
// what a project/account has on; one from before allow-lists (`on` null) has everything but its `off`
const onOf = x => x.on ?? SET.catalog.map(i => i.id).filter(id => !x.off.includes(id));
// global rows switch an item off everywhere; scoped rows (account id | project:<id>) pick it for that one
const cxItems = (kind, scope) => SET.catalog.filter(i => i.kind === kind && (scope === 'global' || (!SET.off.includes(i.id) && !builtin(i.id))));
const cxCount = (kind, scope, x) => { const xs = cxItems(kind, scope);
  return `${xs.filter(i => scope === 'global' ? !SET.off.includes(i.id) : onOf(x).includes(i.id)).length}/${xs.length}`; };
// settings section that folds; title + "on/total" pill; key unique per page/scope
// All/None pair, one look everywhere (#55: label style, like the sub-section ones); kind 'cx' = mcp + skill
const cxKinds = k => k === 'cx' ? ['mcp', 'skill'] : [k];
const cxAB = (kind, scope) => cxKinds(kind).flatMap(k => cxItems(k, scope)).length > 1
  ? ['All', 'None'].map(l => `<button class="btn sm" onclick="event.preventDefault(); cxAll(this, '${kind}', '${esc(scope)}', ${l === 'All'})">${l}</button>`).join('') : '';
const cxFold = (key, title, kind, scope, x) => fold(key, title, `<div class="box">${cxList(kind, scope, x)}</div>`, cxCount(kind, scope, x), cxAB(kind, scope), scope === 'global');
// #32: Connections + Skills = one fold, a sub-section each (own All/None) + All/None for both; pill = both summed
const cxGroup = (key, title, scope, x) => { const n = ['mcp', 'skill'].map(k => cxCount(k, scope, x).split('/').map(Number));
  return fold(key, title, [['mcp', 'Connections'], ['skill', 'Skills']].map(([k, l]) => `<div class="cxsub">${sec(l, `<div class="box">${cxList(k, scope, x)}</div>`, cxAB(k, scope))}</div>`).join(''), `${n[0][0] + n[1][0]}/${n[0][1] + n[1][1]}`, cxAB('cx', scope) + (scope === 'global' ? `<button class="ib" title="Rescan Claude Code" onclick="cxRescan(this)">${icon('refresh')}</button>` : ''), scope === 'global' || !(n[0][0] + n[1][0])); }; // #257 per project/account: open only while nothing is picked
// fold pill = on/total of its switches, redrawn in place (toggles don't re-render the page)
const cxLive = el => { const d = el.closest('details.fold'), xs = [...d.querySelectorAll('.sc .sw input')], p = d.querySelector(':scope > summary .pill');
  if (p) p.textContent = `${xs.filter(c => c.checked).length}/${xs.length}`; };
async function cxAll(el, kind, scope, on) {
  const ids = cxKinds(kind).flatMap(k => cxItems(k, scope)).map(i => i.id);
  if (scope === 'global') { for (const id of ids) if (SET.off.includes(id) === on) await setGlobalOff(id, !on); }
  else {
    const x = scope.startsWith('project:') ? P(scope.slice(8)) : S.accounts.find(a => a.id === scope);
    await call('set_items', {scope, items: onOf(x).filter(i => !ids.includes(i)).concat(on ? ids : [])}); await refresh();
  }
  const d = el.closest('.cxsub') || el.closest('details.fold'); d.querySelectorAll('.sw input').forEach(c => c.checked = on); cxLive(d);
}
// MCP status from `claude mcp list` (note); not connected → how to fix: claude.ai connectors sign in on claude.ai
// (CLI can't run their OAuth headless), others via /mcp in an interactive CLI. Rescan after.
const cxBad = i => i.kind === 'mcp' && !/^connected$/i.test(i.note);
const cxNote = i => esc(i.note) + (!cxBad(i) ? '' : /^claude\.ai /.test(i.label)
  ? `, <a href="#" data-url="https://claude.ai/settings/connectors">Authenticate</a>, then Rescan` : ', sign it in with /mcp in Claude Code, then Rescan');
const cxList = (kind, scope, x) => (scope.startsWith('project:') && kind === 'mcp' && cxItems(kind, scope).some(i => cxBad(i) && onOf(x).includes(i.id))
  ? `<p class="hint">${icon('info')} Some picked connections aren't connected: Pubbi can't use them until they are.</p>` : '') + cxItems(kind, scope).map(i =>
  optRow(esc(i.label), cxNote(i), scope === 'global' ? sw(!SET.off.includes(i.id), `cxLive(this); setGlobalOff('${esc(i.id)}', !this.checked)`)
    : sw(onOf(x).includes(i.id), `cxLive(this); toggleOn('${esc(scope)}', '${esc(i.id)}', this.checked)`))).join('')
  || empty('Nothing found yet', `<button class="btn sm" title="Ask Claude Code again for its connections and skills" onclick="cxRescan(this)">${icon('loop')}Rescan</button>`);
const cxRescan = b => { b.disabled = true; b.title = 'Asking Claude Code…'; if (!b.classList.contains('ib')) b.innerHTML = '<span class="spin"></span>Asking Claude Code…'; call('refresh_catalog').then(() => reloadSettings()); };
function setGlobalOff(id, off) {
  SET.off = SET.off.filter(i => i !== id).concat(off ? [id] : []);
  return call('set_off', {item: id, off, scope: 'global'});
}
async function toggleOn(scope, id, checked) {
  const x = scope.startsWith('project:') ? P(scope.slice(8)) : S.accounts.find(a => a.id === scope);
  const on = onOf(x).filter(i => i !== id);
  if (checked) on.push(id);
  await call('set_items', {scope, items: on}); await refresh();
}
// the picker: nothing on unless ticked (a shared machine can have plenty that isn't for this account/project)
async function pickItems(scope, title, pre) {
  SET ||= await call('settings');
  const all = SET.catalog.filter(i => !SET.off.includes(i.id) && !builtin(i.id));
  if (!all.length) return;
  const row = i => optRow(esc(i.label), esc(i.note), `<label class="sw"><input type="checkbox" value="${esc(i.id)}" ${pre.includes(i.id) ? 'checked' : ''}><i></i></label>`);
  const part = (k, l) => { const xs = all.filter(i => i.kind === k); return xs.length ? `<div class="label" style="margin-top:12px">${l}</div><div class="box" style="max-height:210px;overflow:auto;margin-bottom:0">${xs.map(row).join('')}</div>` : ''; };
  const tick = f => document.querySelectorAll('#dlg input[type=checkbox]').forEach(c => c.checked = f(c.value));
  let last = []; try { last = JSON.parse(localStorage.lastPick || '[]'); } catch {} // per computer, last Save of any picker
  dlg(`<h2>${esc(title)}${infoI('Only what you switch on loads for this project.')}</h2>
    <p class="row" style="margin:10px 0 0">${last.length ? `<button class="btn sm" id="pickLast" title="${esc(last.length + ' items')}">${icon('loop')}Use last settings</button>` : ''}
      <button class="btn ghost sm" id="pickAll">All</button><button class="btn ghost sm" id="pickNone">None</button></p>
    ${part('mcp', 'Connections')}${part('skill', 'Skills')}${part('plugin', 'Plugins & mods (hooks, their own tools; also on when one of their skills is ticked)')}
    <div class="btns"><button class="btn ghost" id="pickCancel">Cancel</button><button class="btn primary" id="pickSave">Save</button></div>`);
  $('pickAll').onclick = () => tick(() => true); $('pickNone').onclick = () => tick(() => false);
  if ($('pickLast')) $('pickLast').onclick = () => tick(v => last.includes(v));
  $('pickCancel').onclick = closeDlg;
  if (!await new Promise(res => { $('pickSave').onclick = () => res(true); $('pickCancel').addEventListener('click', () => res(false)); })) return;
  const items = [...document.querySelectorAll('#dlg input[type=checkbox]:checked')].map(c => c.value);
  try { localStorage.lastPick = JSON.stringify(items); } catch {}
  await call('set_items', {scope, items});
  closeDlg(); await refresh();
}
const askConn = p => pickItems('project:' + p.id, `What can Pubbi use in ${p.name}?`, p.on || []);
// #586 every added project goes through the setup wizard (AI, main model, agents, build), then its connections
const askProject = p => projWiz(p.id);
// projects from before allow-lists: ask once, ticked as they are now
const asked = {};
async function askLegacy(pid) {
  const p = P(pid);
  if (!p || p.on != null || asked[pid]) return;
  asked[pid] = true;
  SET ||= await call('settings');
  pickItems('project:' + pid, `Choose what Pubbi can use in ${p.name}`, onOf(p));
}
/* #213 Extensions › Find & install: skills.sh (skills) | MCP registry (servers) → ext_add (user-wide) → rescan → picked for
   the open project at once (allow-lists: else installed-but-off). EXF = last search, kept while Settings reopens. */
const EXF = {k: 'skill', q: '', r: null, busy: {}};
// registry entry → [install arg, why not]: remote http w/o required headers | npm pkg w/o required env; else just a link
const mcpHow = s => { const r = (s.remotes || []).find(r => r.type === 'streamable-http' && !(r.headers || []).some(h => h.isRequired));
  if (r) return [r.url]; const n = (s.packages || []).find(p => p.registryType === 'npm' && !(p.environmentVariables || []).some(e => e.isRequired));
  return n ? [n.identifier] : [null, 'needs keys or setup: see its page']; };
function extRows() {
  const r = EXF.r; if (!r) return EXF.q ? skel(60, 'b100') : '<p class="dim">Search the skills directory or the MCP registry and install what you find.</p>';
  if (r.err) return `<p class="err">${esc(r.err)}</p>`;
  if (!r.length) return '<p class="dim">Nothing found. Try another word.</p>';
  const have = new Set(SET.catalog.map(i => i.label.toLowerCase()));
  return `<div class="box">${r.map((x, i) => optRow(x.url ? `<a href="#" data-url="${esc(x.url)}">${esc(x.name)}</a>` : esc(x.name), esc(x.note),
    have.has(x.name.toLowerCase()) ? '<span class="dim">Installed</span>' : !x.a ? `<span class="dim" title="${esc(x.why)}">Manual</span>`
    : `<button class="btn sm" ${EXF.busy[i] ? 'disabled' : ''} onclick="extAdd(${i}, this)">${EXF.busy[i] ? 'Installing…' : icon('plus') + 'Install'}</button>`)).join('')}</div>`;
}
const extDraw = () => { const el = $('exr'); if (el) el.innerHTML = extRows(); };
async function extFind() {
  EXF.k = $('exk').value; EXF.q = $('exq').value.trim(); EXF.r = null; EXF.busy = {}; if (!EXF.q) return extDraw(); extDraw();
  try { const j = await call('ext_find', {kind: EXF.k, q: EXF.q});
    EXF.r = EXF.k === 'skill' ? (j.skills || []).map(x => ({name: x.name, note: `${x.source} | ${(x.installs || 0).toLocaleString()} installs`, a: x.source, b: x.skillId, url: 'https://skills.sh/' + x.id}))
      : (j.servers || []).filter(x => x._meta?.['io.modelcontextprotocol.registry/official']?.isLatest !== false).map(({server: s}) => { const [b, why] = mcpHow(s);
          return {name: s.name.split('/').pop(), note: s.description || '', a: b && s.name, b, why, url: s.repository?.url || s.websiteUrl}; });
  } catch (e) { EXF.r = {err: String(e)}; }
  extDraw();
}
async function extAdd(i, btn) {
  const x = EXF.r[i], before = new Set(SET.catalog.map(c => c.id)); EXF.busy[i] = 1; extDraw();
  try { await call('ext_add', {kind: EXF.k, a: x.a, b: x.b});
    const cat = await call('refresh_catalog'), add = cat.map(c => c.id).filter(id => !before.has(id)), p = P();
    if (p && add.length) await call('set_items', {scope: 'project:' + p.id, items: [...new Set([...onOf(p), ...add])]});
    toast(`${x.name} installed${p && add.length ? ', on for ' + p.name : ''}`, 'ok'); await reloadSettings('cx');
  } catch (e) { delete EXF.busy[i]; extDraw(); toast(`${x.name}: ${e}`, 'err'); }
}
function cxPage() {
  return `${fold('g-find', 'Find &amp; install', `<p class="row"><select id="exk">${options({skill: 'Skills', mcp: 'Connections (MCP)'}, EXF.k)}</select>
      <input id="exq" class="grow" placeholder="Search, e.g. pdf, postgres, figma" value="${esc(EXF.q)}" onkeydown="if(event.key==='Enter')extFind()">
      <button class="btn" onclick="extFind()">${icon('search')}Search</button></p><div id="exr">${extRows()}</div>`, EXF.q ? 1 : 0)}
    ${cxGroup('g-cx', 'Connections &amp; Skills' + infoI('Everything your Claude Code has. Switch something off here and no project gets it.'), 'global')}${cxFold('g-plugin', 'Plugins & mods', 'plugin', 'global')}
    <p class="hint">Build toolchains (Node, Rust, WSL, Xcode…): <a href="#" onclick="event.preventDefault(); openSettings('build')">Settings › Build &amp; Release</a></p>`;
}
/* #146 Settings › Build & Release: app-wide build options. Mac signing = per-project service → shown for the open project.
   Network Mac = macHtml (#147 SSH; build/deps/signing #148–#150). */
function buildPage() {
  setTimeout(depsFill);
  const p = P(), mac = p && macSigned(p), keys = RELC[cur]?.c?.sign || [],
    go = 'macPick()';
  setTimeout(cloudFill);
  return sec('Cloud building' + infoI('Builds the platforms this computer can\'t, on a provider\'s computers. All of them run the project\'s GitHub Actions workflow, so the project must be on GitHub; a provider other than GitHub only changes which computers run it.'), `<div class="box" id="set-ci">${cloudHtml()}</div>`)
    + `
    ${fold('g-deps', 'Dependencies (this computer, WSL for Linux)' + infoI('Tools this computer needs to build the platforms your projects pick.'),`<div id="depsBox">${skel(90, 60, 'b100', 'b100', 'b100')}</div>`, 0, `<button class="ib" title="Check again" onclick="DEPSC=null; depsFill()">${icon('loop')}</button>`)}
    ${sec('Mac signing (Apple Developer ID)', `<div class="box">${p ? optRow(esc(p.name), !mac ? 'Not set up: Mac builds stay unsigned' : keys.includes('APPLE_SIGNING_IDENTITY') ? 'Keys in .env: ' + keys.join(', ') : 'Set up | signing keys not in .env yet',
      `<button class="btn sm" onclick="closeDlg(); ${go}">${icon('apple')}${mac ? 'Open' : 'Set up'}</button>`) : empty('Open a project to set up its Mac signing', startProj)}</div>`)}
    ${sec('Network Mac' + infoI('Build, sign and notarize macOS apps on a Mac on your network over SSH.'), macHtml())}`;
}
/* Cloud building: providers that run GitHub Actions jobs (DEVK with `cloud`), shown once an account that supports it is added.
   Which one a project uses is read from and written to its workflow files (Rust ci_runner). */
const CLOUD = () => Object.entries(DEVK).filter(([, k]) => k.cloud);
const cloudAdd = () => addAcct([...(ghUsers?.length ? [] : ['GitHub']), ...CLOUD().map(([, k]) => k.name)]);
const CLOUDR = {};
function cloudHtml() {
  const p = P(), r = CLOUDR[cur], own = CLOUD().filter(([id]) => (S.devs || []).some(d => d.kind === id));
  if (!ghUsers?.length && !own.length) return empty('Add Cloud Building providers in the Accounts tab to enable Cloud Building in this section', `<button class="btn primary big" onclick="cloudAdd()">${icon('cloud')}Add a provider</button>`);
  const opt = {github: 'GitHub', ...Object.fromEntries(own.map(([id, k]) => [id, k.name]))};
  if (r?.now && !opt[r.now]) opt[r.now] = DEVK[r.now]?.name || r.now;
  return optRow('Build in the cloud', 'Lets GitHub Actions build the platforms this computer can\'t. Free for public projects, private ones use your minutes.', sw(S.ci_builds, `call('set_ci_builds', {on: this.checked}).then(refresh)`))
    + (!p ? '' : optRow(`${esc(p.name)} builds on`, !r ? 'Looking…' : r.err ? esc(r.err) : !r.files ? 'No workflow in this project yet' : own.length ? 'Changes the computers named in its workflow. Commit and push it to take effect.' : 'Add another provider to choose it here',
      r?.files ? `<select onchange="cloudPick(this)">${options(opt, r.now)}</select>` : r && !r.err ? `<button class="btn sm" onclick="closeDlg(); rightTab('build')">Open Build &amp; Release</button>` : ''))
    + own.map(([, k]) => optRow(k.name, k.cloud, `<button class="btn sm" data-url="${k.url}">Open</button>`)).join('')
    + optRow('More providers', 'Blacksmith, Namespace, Depot and others', `<button class="btn sm" onclick="cloudAdd()">${icon('plus')}Add</button>`);
}
const cloudDraw = () => { if ($('set-ci')) $('set-ci').innerHTML = cloudHtml(); };
function cloudFill() { const pid = cur; if (!P() || !ghUsers?.length) return;
  call('ci_runner', {pid, to: null}).then(r => CLOUDR[pid] = r, e => CLOUDR[pid] = {err: String(e)}).then(cloudDraw); }
async function cloudPick(s) { const pid = cur, to = s.value; s.disabled = true;
  try { const r = CLOUDR[pid] = await call('ci_runner', {pid, to}); delete RELC[pid];
    toast(`${P(pid).name} builds on ${to === 'github' ? 'GitHub' : DEVK[to].name} now: ${r.changed} place${r.changed === 1 ? '' : 's'} changed in its workflow. Commit and push it.`, 'ok'); }
  catch (e) { toast(String(e), 'err'); }
  cloudDraw(); }
/* #147 Network Mac: guided SSH setup (#160 one-click key install). Auth = ssh keys (BatchMode) → nothing secret saved. MACT = last test (kept, no auto re-run). */
let MACT = null;
const macIn = (k, ph) => `<input id="mac-${k}" value="${esc(S.mac?.[k] || '')}" placeholder="${ph}" onchange="macSave()" style="width:100%">`;
function macHtml() {
  const t = MACT, chk = (n, v, hint) => optRow(n, v ? esc(v) : hint, v ? `<span class="ok">${icon('check')}</span>` : `<span class="faint">missing</span>`);
  return `<div class="box" id="set-mac">
    ${optRow('1. Turn on Remote Login on the Mac', 'System Settings › General › Sharing › Remote Login', '')}
    ${S.mac?.host && !MACF ? optRow('2. SSH login', esc(macTo()) + (t?.ok ? ', key login works' : ''), `<button class="btn sm" onclick="MACF=1; $('set-mac').outerHTML = macHtml()">Change</button>`)
      : optRow('2. Set up SSH', 'The Mac\'s name or IP and your login. The password is not saved.',
        `<div style="display:flex;flex-direction:column;gap:6px;width:260px"><input id="macf-host" value="${esc(S.mac?.host || '')}" placeholder="mac-mini.local">
          <div style="display:flex;gap:6px"><input id="macf-user" value="${esc(S.mac?.user || '')}" placeholder="Mac username" style="width:100%"><input id="macf-pw" type="password" placeholder="Mac password" style="width:100%" onkeydown="event.key === 'Enter' && macKey()"></div>
          <button class="btn sm" id="macKeyBtn" onclick="macKey()">${icon('key')}Set up SSH</button></div>`)}
    ${optRow('3. Build folder on the Mac', 'Empty = ~/clauracle-build', `<div style="width:260px">${macIn('dir', '~/clauracle-build')}</div>`)}
    ${optRow('4. Test connection', t ? (t.ok ? esc(t.os) : '<span class="err">' + esc(t.err || 'Failed') + '</span>') : 'Logs in with your key and checks the build tools',
      `<button class="btn sm" id="macTestBtn" onclick="macTest()" ${S.mac?.host ? '' : 'disabled'}>${icon('loop')}Test</button>`)}
    ${t?.ok ? (t.xcode ? chk('Xcode tools', t.xcode) : optRow('Xcode tools', "Opens Apple's installer on the Mac: click Install there, then Test again", `<button class="btn sm" onclick="macXcode(this)">${icon('apple')}Install</button>`)) + chk('Rust', t.rust, 'Set up installs it') + chk('Node.js', t.node, 'Set up installs it')
      + optRow('5. Build tools', MACS.ok ? '<span class="ok">Ready: Node.js, Rust + both Mac targets</span>' : 'Installs what is missing (Homebrew node, rustup, Apple silicon + Intel targets). Safe to rerun.',
        `<button class="btn sm" onclick="macSetup()" ${MACS.busy ? 'disabled' : ''}>${MACS.busy ? '<span class="spin"></span>Installing…' : icon('hammer') + 'Set up'}</button>`)
      + (MACS.lines.length ? `<div id="mac-log" class="mono dim" style="font-size:var(--fs-sm);max-height:10em;overflow:auto;white-space:pre-wrap;margin:4px 0">${MACS.lines.map(macLn).join('')}</div>` : '') : ''}</div>`;
}
/* #148 Set up = store::mac_setup over ssh; lines stream in via event mac_setup (STEP/WARN/ERR prefixes styled), re-tests at end. */
const MACS = {busy: false, ok: false, lines: []};
const macLn = l => { const m = /^(STEP|WARN|ERR|DONE) ?(.*)/.exec(l) || [0, '', l];
  return `<div${m[1] === 'ERR' ? ' class="err"' : m[1] === 'WARN' ? ' style="color:var(--crab)"' : m[1] === 'STEP' ? ' style="color:var(--text)"' : ''}>${esc(m[1] === 'DONE' ? 'Done' : m[2])}</div>`; };
function macLine(l) { MACS.lines.push(l); const g = $('mac-log'); if (!g) return $('set-mac') && ($('set-mac').outerHTML = macHtml());
  g.insertAdjacentHTML('beforeend', macLn(l)); g.scrollTop = g.scrollHeight; }
async function macSetup() {
  Object.assign(MACS, {busy: true, ok: false, lines: []}); $('set-mac').outerHTML = macHtml();
  MACS.ok = await call('mac_setup', {mac: S.mac}).catch(e => (macLine('ERR ' + e), false)); MACS.busy = false;
  toast(MACS.ok ? 'Mac build tools ready' : 'Mac setup failed: see Settings › Build & Release', MACS.ok ? 'ok' : 'err');
  await macTest();
}
/* #160 Set up SSH: lib mac_key = ssh-keygen if needed + key → authorized_keys (password once, askpass) + saves cfg.mac → Test. MACF = form open. */
let MACF = 0;
const macTo = () => (S.mac.user ? S.mac.user + '@' : '') + S.mac.host;
async function macKey() {
  const b = $('macKeyBtn'), mac = {host: $('macf-host').value.trim(), user: $('macf-user').value.trim(), dir: S.mac?.dir || ''}, pw = $('macf-pw').value;
  if (!mac.host || !pw) return toast('Enter the Mac name and password', 'warn');
  b.disabled = true; b.innerHTML = '<span class="spin"></span>Setting up…';
  try { await call('mac_key', {mac, pw}); S.mac = mac; MACF = 0; MACS.ok = false; MACS.lines = []; $('set-mac').outerHTML = macHtml(); await macTest(); }
  catch (e) { toast('SSH setup failed: ' + e, 'err'); b.disabled = false; b.innerHTML = icon('key') + 'Set up SSH'; }
}
async function macXcode(b) {
  b.disabled = true; await call('mac_xcode', {mac: S.mac}).then(() => toast('Click Install in the dialog on the Mac, then Test again', 'info'), e => toast('Xcode install: ' + e, 'err'));
  b.disabled = false;
}
async function macSave() {
  S.mac = {...S.mac, dir: $('mac-dir').value.trim()}; MACT = null; MACS.ok = false; MACS.lines = [];
  await call('set_mac', {mac: S.mac}); $('set-mac').outerHTML = macHtml();
}
async function macTest() {
  const b = $('macTestBtn'); if (b) { b.disabled = true; b.innerHTML = '<span class="spin"></span>Testing…'; }
  MACT = await call('mac_test', {mac: S.mac}).catch(e => ({ok: false, err: String(e)}));
  $('set-mac') && ($('set-mac').outerHTML = macHtml());
}
/* Dependencies (#28): toolchains for local builds of the picked target platforms (store::deps, 60s cache). Missing → AI installs it
   in the current project's session (official installer/package manager) or the download page. Other OSes build in CI (#27). */
const DEPS = {node: ['Node.js', [], 'https://nodejs.org/en/download'], rust: ['Rust', [], 'https://rustup.rs'],
  jdk: ['Java JDK 17+', ['android'], 'https://adoptium.net'], android_sdk: ['Android SDK', ['android'], 'https://developer.android.com/studio'],
  android_ndk: ['Android NDK', ['android'], 'https://developer.android.com/ndk/downloads'], xcode: ['Xcode', ['macos', 'ios'], 'https://developer.apple.com/xcode/'],
  webkit: ['WebKitGTK 4.1 dev', ['linux'], 'https://v2.tauri.app/start/prerequisites/#linux'],
  wsl: ['WSL with Ubuntu (+ Node.js, Rust, WebKitGTK 4.1 dev inside)', ['linux'], 'https://learn.microsoft.com/windows/wsl/install']}; /* #131 */
let DEPSC = null;
const depsGet = async () => (DEPSC && Date.now() - DEPSC.t < 60e3) ? DEPSC.d : (DEPSC = {d: await call('deps').catch(() => ({})), t: Date.now()}).d;
// missing deps for project p's picked targets (only ids this OS reports)
async function depsFill() {
  const d = await depsGet(), box = $('depsBox'); if (!box) return;
  const want = new Set(S.projects.flatMap(p => p.targets || []));
  box.innerHTML = `<div class="box">`
    + Object.keys(DEPS).filter(k => k in d).map(k => { const [n, ts, url] = DEPS[k], need = ts.filter(t => want.has(t));
      return optRow(esc(n), d[k] ? 'Installed' : (ts.length ? (need.length ? 'Needed for ' + need.map(tgtName).join(', ') : 'Only for ' + ts.map(tgtName).join(', ')) : 'Not found'),
        d[k] ? `<span class="ok">${icon('check')}</span>` : `${cur ? `<button class="btn sm" onclick="depsAi('${k}')">${icon('sparkle')}Install with AI</button>` : ''}<button class="btn ghost sm" data-url="${url}">Download</button>`).replace('class="opt-row"', `class="opt-row" data-dep="${k}"`); }).join('') + '</div>';
}
async function depsAi(k) {
  const [n, ts] = DEPS[k], text = `Install ${n} on this computer${ts.length ? ` (to build for ${ts.map(tgtName).join(', ')})` : ''}: official installer or package manager, per user if possible, set any env vars it needs, then check it's found. Ask me before large downloads.`;
  if (!await sure(`Ask Claude in ${P().name}?\n\n${text}\n${estTok()}`)) return;
  closeDlg(); DEPSC = null; sendNow(cur, {text, atts: []});
}
// Custom agents: the user's own; each gets a random face seed on creation, clicking the face rolls a new one
function agentsPage() {
  return '<div data-f="g-own">' + sec('Custom agents' + infoI('Agents you write yourself. Switched off = none of them is given to Pubbi.'),
    (AGENTS.length ? optRow('Give custom agents to Pubbi', '', sw(S.agents_on, 'call(\'set_agents\', {agents: AGENTS, on: this.checked}).then(() => openSettings())')) : '')
    + `<div style="${S.agents_on ? '' : 'opacity:.5'}">` + (AGENTS.length ? '' : empty('No custom agents yet', `<button class="btn sm" onclick="agentAdd()">${icon('plus')}Add agent</button>`)) + AGENTS.map((a, i) => `<div class="agent"><div class="row"><button class="ib agface" title="Roll another face" onclick="agentSet(${i}, 'face', agentSeed())">${face(a.face || a.name, 26)}</button>${sw(a.on, `agentSet(${i}, 'on', this.checked)`)}<input class="mono" value="${esc(a.name)}" style="width:160px" onchange="agentSet(${i}, 'name', this.value.trim())">
        ${agPickCard(a.name.trim())}
        <span class="grow"></span><button class="ib" title="Remove agent" onclick="agentDel(${i})">${icon('trash')}</button></div>
      <input value="${esc(a.description)}" placeholder="When Pubbi should use it" onchange="agentSet(${i}, 'description', this.value)">
      <textarea placeholder="Its instructions" onchange="agentSet(${i}, 'prompt', this.value)">${esc(a.prompt)}</textarea></div>`).join('')
    + `</div>`, AGENTS.length ? agentAddBtn() : '') + '</div>'
    + sec('Chat', optRow('Group thread', 'What Pubbi and its agents say to each other shows in the chat as one thread you can reply in', sw(UI.gt, 'UI.gt = this.checked; layout(); cur && drawLog()')));
}
/* #407 Claude Code's own agents (built-ins, ~/.claude/agents, plugins): CCAG ← "commands" event (CLI initialize `agents`);
   off = global cfg.off "agent:<name>" → Rust denies Agent(name)/Task(name); session reconnects (set_off) */
const AGHIDE = /^(statusline-setup|output-style-setup)$/; // Claude Code's set-up agents (status line, output style): never listed
// one list per project: a project's own .claude/agents must not show up in the others
let CCAGS = {}; try { CCAGS = JSON.parse(localStorage.ccags || '{}'); } catch {}
// not connected yet (or no project open): only the agents every known project has, i.e. built-ins and ~/.claude/agents
Object.defineProperty(globalThis, 'CCAG', {get: () => { const ls = Object.values(CCAGS);
  return (CCAGS[cur] || (ls.length ? ls.reduce((a, b) => a.filter(x => b.some(y => y.name === x.name))) : undefined))?.filter(a => !AGHIDE.test(a.name)); }});
// an agent a skill brought along (named after it, e.g. impeccable-documenter): listed in its own group, off until switched on
// ponytail: matched by name against your own skills only; a skill that lives only in a project's folder isn't in the catalog
const agSkill = a => (SET?.catalog || []).find(i => i.kind === 'skill' && !i.label.includes(':') && a.name.startsWith(i.label + '-'))?.label;
// called with the project's previous and new agent lists: skill agents it hasn't listed before start switched off
async function agSkillOff(pid, prev, now) { const p = P(pid); if (!p) return; SET ||= await call('settings');
  const seen = new Set((prev || []).map(a => a.name)), xs = now.filter(a => !seen.has(a.name) && agSkill(a)).map(a => a.name);
  const off = agOffOf(p); if (!xs.some(n => !off.includes(n))) return;
  await call('update_project', {pid, changes: {agents_off: [...new Set([...off, ...xs])]}}); await refresh(); }
// rows for one agent list: main agents first, then one section per skill that brought agents
const agRows = (xs, row) => { const own = xs.filter(a => !agSkill(a)), by = {}; xs.filter(agSkill).forEach(a => (by[agSkill(a)] ||= []).push(a));
  return [agGroups(own).map(row).join(''), ...Object.entries(by).map(([k, l]) => `<div class="label" style="margin-top:12px">From the ${esc(k)} skill</div>` + agGroups(l).map(row).join(''))].join(''); };
function ccAgents() {
  const own = new Set(AGENTS.map(a => a.name.trim())), off = SET.off.filter(i => i.startsWith('agent:')).map(i => i.slice(6));
  // a switched-off name some project reports but this list lacks is that project's own agent: listed on its page only
  const known = new Set(Object.values(CCAGS).flat().map(a => a.name));
  const xs = [...(CCAG || []).filter(a => !own.has(a.name)), ...off.filter(n => !AGHIDE.test(n) && !known.has(n) && !(CCAG || []).some(a => a.name === n)).map(name => ({name}))];
  return sec('Pubbi agents' + infoI('The fixed agents your AI provider brings (built-in, its agents folder, plugins). These are the defaults a new project starts with; each project keeps its own in Settings > Projects > Agents. Switched off = Pubbi can\'t start it.'),
    optRow('Auto-deploy agents' + infoI('While Pubbi works on its task, later tasks that touch other files go to the agent that fits them, up to two at a time.'), '', sw(S.agents_auto, "call('set_agents', {agents: AGENTS, auto: this.checked}).then(() => openSettings())"))
    + optRow(`<span class="row" style="gap:8px">${face('The Manager', 24)}<b>The Manager</b></span>`, QUOTE['The Manager'],
        agPickCard('manager'))
    + agRows(xs, g => { const a = g[0], names = esc(JSON.stringify(g.map(x => x.name))); // one row per role name; its switch covers every agent behind it
      return optRow(`<span class="row" style="gap:8px">${face(a.name, 24)}<b>${esc(roleOf(a))}</b></span>`, esc(QUOTE[roleOf(a)] || agBrief(g.find(x => x.description)?.description)),
        agModelBtn(g) + sw(g.some(x => !off.includes(x.name)), `agentsSet(${names}, this.checked)`)); })
      || empty('Listed once a project\'s session has started', `<button class="btn sm" onclick="closeDlg()">Back to the project</button>`));
}
/* agent model: its default, another Claude tier (haiku, sonnet, opus) plus effort, or another of the project's AIs (acct:<id>, any provider):
   then the session hands its work to that AI through the delegate tool (store::relay_agent). An old relay: pick is shown as the default. */
const AGDEF = {apprentice: 'haiku', mentor: 'sonnet', master: 'opus', manager: 'haiku'}, TIER = {haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus'};
const agPlug = g => g.map(x => x.name.match(/^clauracle:(\w+)$/)?.[1]).find(n => AGDEF[n]);
// an agent's own model when nothing is picked: Pubbi's tiers, a custom agent's tier, else whatever its definition says
const agDefL = n => TIER[AGDEF[n] || AGENTS.find(a => a.name.trim() === n)?.model] || (AGENTS.some(a => a.name.trim() === n) ? 'Same as session' : 'Its own model');
// the pick as an AI card (same look as the project's AI cards): icon, kind on top, name below, chevron
// #586 pid = the project's own picks (None = Settings > Agents, copied on its first change); no pid = the defaults for new projects
const agM = pid => (pid && P(pid)?.agent_models) || S.agent_models || {}, agE = pid => (pid && P(pid)?.agent_effort) || S.agent_effort || {};
const agRedraw = () => $('onb') || inPart() ? onbDraw() : openSettings();
// ns = every agent behind the row: they share its pick
async function agSave(pid, ns, model, effort) {
  if (!pid) { for (const name of ns) await call('set_agent_model', {name, model, effort}); return refresh().then(agRedraw); }
  const m = {...agM(pid)}, e = {...agE(pid)};
  for (const n of ns) { if (model) m[n] = model; else delete m[n]; if (effort === '') delete e[n]; else if (effort != null) e[n] = effort; }
  return call('update_project', {pid, changes: {agent_models: m, agent_effort: e}}).then(refresh).then(agRedraw); }
// AIs an agent may run on besides its own Claude model. Same rule as Rust (store::proj_cfg, tasks.rs): switched on for the project, not the
// session's own; the Manager also takes local models and the session's own AI when that isn't Claude. No pid (defaults) = every account.
const agAccts = (n, pid) => S.accounts.filter(x => { const p = P(pid), own = pid && x.id === p?.account;
  return n === 'manager' && isLocal(x) || (!pid || aiSet(p).includes(x.id)) && (!own || n === 'manager' && prov(x) !== PROVS.claude); });
const agAcct = v => v.split('#')[0], agMod = v => v.split('#').slice(1).join('#'); // acct:<id>#<model>
const agModL = m => m.split('/').pop();
// the row's pick: the first of its agents that has one
const agHas = (o, ns) => ns.map(n => o[n]).find(Boolean) || '';
function agPickCard(n, pid = '', ns = [n]) { const v = agHas(agM(pid), ns), ef = agHas(agE(pid), ns);
  const la = v.startsWith('acct:') && agAccts(n, pid).find(a => 'acct:' + a.id === agAcct(v));
  const [ic, top, name] = TIER[v] ? ['claude', 'Claude', TIER[v]] : la ? [prov(la).i, isLocal(la) ? 'Local' : prov(la).l, la.nick + (agMod(v) ? ', ' + (TIER[agMod(v)] || agModL(agMod(v))) : '')] : ['claude', 'Default', agDefL(n)];
  return acard(ic, esc(top), name + (ef ? ', ' + EFFORTS[ef] : ''),`onclick="agModelMenu(this, ${esc(JSON.stringify(n))}, '${pid}', ${esc(JSON.stringify(ns))})"`).replace('class="idcard', 'class="idcard pick').replace(/<\/button>$/, icon('down') + '</button>'); }
const agModelBtn = (g, pid) => agPickCard(agPlug(g) || g[0].name, pid, g.map(x => x.name.replace(/^clauracle:(?=(apprentice|mentor|master)$)/, '')));
// the anchor's spot, kept: a re-render replaces the button, the menu reopens where it was
const anchorOf = b => { const r = b.getBoundingClientRect(); return {getBoundingClientRect: () => r}; };
/* the composer's own AI picker (aiMenu), for an agent: the AIs switched on for the project, then Model and Effort of the pick. The session's
   own Claude account = no account pick, just a Claude tier; any other AI = acct:<id>, with #<model> when a model is picked too. */
async function agModelMenu(b, n, pid = '', ns = [n]) { const v = agHas(agM(pid), ns), ef = agHas(agE(pid), ns), as = agAccts(n, pid), at = anchorOf(b);
  const own = pid && S.accounts.find(a => a.id === P(pid)?.account && prov(a) === PROVS.claude), la = as.find(a => 'acct:' + a.id === agAcct(v)), mo = la ? agMod(v) : '';
  const isC = a => prov(a) === PROVS.claude, again = () => agModelMenu(at, n, pid, ns), save = (model, effort) => agSave(pid, ns, model, effort).then(again);
  const base = la ? 'acct:' + la.id : '', pickM = m => save(base + (m ? '#' + m : ''), '');
  const tiers = (def, cur, run) => [{label: def, check: !cur, run: () => run('')}, ...Object.entries(TIER).map(([k, l]) => ({label: l, check: cur === k, run: () => run(k)}))];
  const oc = la?.provider === 'opencode' ? await ocModels() : [];
  const model = !la ? {hint: TIER[v] || agDefL(n), items: tiers(agDefL(n) + ' (default)', TIER[v] ? v : '', k => save(k))}
    : isC(la) ? {hint: TIER[mo] || (n === 'manager' ? 'Haiku' : 'Default'), items: tiers(n === 'manager' ? 'Haiku (default)' : 'Default', mo, pickM)}
    : oc.length ? {hint: agModL(mo || la.model || OCDEF), items: oc.map(x => ({check: x.v === (mo || la.model || OCDEF), label: x.l, hint: ocHint(x), run: () => pickM(x.v)}))} : null;
  const tail = [...(model ? ['-', {icon: 'sparkle', label: 'Model', ...model}] : []),
    ...(n === 'manager' || la ? [] : [{icon: 'brain', label: 'Effort', hint: EFFORTS[ef], items: Object.entries(EFFORTS).map(([k, l]) => ({label: l, check: ef === k, run: () => save(v, k)}))}]),
    '-', ...(!pid ? [{title: 'Used in projects that have it switched on'}] : $('onb') ? [] : [{icon: 'gear', label: 'Choose this project\'s AIs…', run: () => { openManager(pid); jumpTo('[data-f=p-acct]'); }}])];
  aiMenu(b, !la ? own ? 'acct:' + own.id : '' : isC(la) || oc.length ? base : v, (x, r) => { const a = S.accounts.find(y => 'acct:' + y.id === agAcct(x));
    // a Recent row of a Claude account carries the model it ran with; agents take its tier
    if (!x || a === own) return save(TIER[r?.m] ? r.m : '', r && n !== 'manager' ? r.e || '' : undefined);
    return ollamaReady(a.provider, agMod(x)).then(() => save(x + (TIER[r?.m] ? '#' + r.m : ''), ''), e => sure(String(e), 'OK', '')); },
    {solo: true, only: [...(own ? [own.id] : []), ...as.map(a => a.id)], keep: true, tail, tiers: own ? [] : [{label: 'The session\'s Claude account', v: '', icon: 'claude'}]}); }
/* One account/model picker: search, Recent (last 3 picks), then Accounts › (tiers on the session's own account first), Relays ›,
   Cloud › provider › its accounts + models scoring MINPICK or more, Local ›. Values: tier | acct:<id> | acct:<id>#<model> | relay:<name>.
   Anything in a relay carries the relay's name as a faded hint. o: tiers (top of Accounts), solo (relay members only under Relays), only (just these account ids, no groups or downloads), tail (items at the bottom), keep (picks don't change Recent). */
const MINPICK = 65, isLocal = a => !!prov(a).local || a.provider === 'ollama' && !/[:-]cloud$/.test(a.model || '');
// Recent rows: {v, m, e} (m/e = model and effort used with a Claude account); older entries were plain values
const aiRecent = () => { try { return JSON.parse(localStorage.aiRecent || '[]').map(r => typeof r === 'string' ? {v: r} : r); } catch { return []; } };
const aiUsed = (v, x = {}) => { try { localStorage.aiRecent = JSON.stringify([{v, ...x}, ...aiRecent().filter(r => r.v !== v)].slice(0, 3)); } catch {} };
// slow lists (what providers offer, what is on this computer): the last answer is used at once, also after a restart, and renewed behind it when older than age
const SWR = {}, swrPut = (k, v) => { Object.assign(SWR[k] ||= {}, {v, at: Date.now()}); try { localStorage['swr:' + k] = JSON.stringify({v, at: SWR[k].at}); } catch {} return v; };
function swr(k, fn, age = 36e5) { let c = SWR[k]; if (!c) { try { c = JSON.parse(localStorage['swr:' + k]); } catch {} c = SWR[k] = c || {}; }
  if (!c.p && (c.v === undefined || Date.now() - c.at > age)) c.p = fn().then(v => swrPut(k, v)).finally(() => c.p = null);
  if (c.v === undefined) return c.p; c.p?.catch(() => {}); return Promise.resolve(c.v); }
// without the drives: asking every drive wakes sleeping disks (seconds)
const localModels = () => swr('local', () => call('local_models', {drives: false})).catch(() => ({models: []}));
// all of the picker's lists, ahead of time: well after startup, then now and then
const aiWarm = () => { if (S.check) return; localModels(); for (const k of new Set(S.accounts.map(a => a.provider))) modelsFor(k).catch(() => {}); };
setTimeout(aiWarm, 12000); setInterval(aiWarm, 18e5);
async function aiMenu(b, cur, pick, o = {}, q = '') { q = q.trim().toLowerCase(); const tiers = o.tiers || [], mine = a => o.only ? o.only.includes(a.id) : !o.solo || !a.relay;
  // a downloaded local model is added as an account when picked (instant: the file is there)
  const go = (v, r) => v.startsWith('local:') ? call('local_add', {nick: v.split(':')[2], model: v.split(':')[1]}).then(a => refresh().then(() => go('acct:' + a.id)), e => sure(String(e), 'OK', ''))
    : (o.keep || aiUsed(v, r || o.mx?.(v)), pick(v, r));
  const it = x => ({...x, check: cur === x.v, run: () => go(x.v)});
  const acct = a => it({label: a.nick, v: 'acct:' + a.id, hint: [a.model?.split('/').pop(), a.relay].filter(Boolean).join(' | '), icon: prov(a).i});
  const claude = S.accounts.filter(a => prov(a) === PROVS.claude && mine(a)), local = S.accounts.filter(a => isLocal(a) && mine(a)), cloud = S.accounts.filter(a => prov(a) !== PROVS.claude && !isLocal(a) && mine(a));
  const ks = [...new Set(cloud.map(a => a.provider))], ms = await Promise.all(ks.map(k => modelsFor(k).catch(() => []))), lm = await localModels();
  const dl = o.only ? [] : lm.models.filter(m => m.have && m.fits && !S.accounts.some(a => a.provider === 'local' && a.model === m.id))
    .map(m => it({label: m.name, v: `local:${m.id}:${m.name}`, hint: 'downloaded', icon: 'monitor'}));
  const locals = [...local.map(acct), ...(local.length && dl.length ? ['-'] : []), ...dl];
  const provs = ks.map((k, i) => { const as = cloud.filter(a => a.provider === k), own = new Set(as.map(a => a.model));
    const more = ms[i].filter(m => m.s >= MINPICK && !m.hide && !own.has(m.v)).map(m => it({label: m.v.split('/').pop(), v: `acct:${as[0].id}#${m.v}`, hint: m.l, icon: 'cloud'}));
    return {label: PROVS[k]?.l || k, icon: 'cloud', items: [...as.map(acct), ...(more.length ? ['-', ...more] : [])]}; });
  const relays = o.only ? [] : [...new Set(S.accounts.map(a => a.relay).filter(Boolean))].map(r => { const k = S.accounts.filter(a => a.relay === r).length; return it({label: r, v: 'relay:' + r, hint: `${k} model${k === 1 ? '' : 's'}`, icon: 'sparkle'}); });
  const accts = [...tiers.map(it), ...(tiers.length && claude.length ? ['-'] : []), ...claude.map(acct)];
  const all = [...accts, ...relays, ...provs.flatMap(p => p.items), ...locals].filter(x => x !== '-');
  // an empty group is left out (e.g. every cloud account sits in a relay); Manage accounts at the bottom adds them
  const sub = (label, items, x = {}) => items.length ? [{label, check: items.some(x => x.check), items, ...x}] : [];
  const hits = q && all.map(x => [x, fuzzy(q, (x.label + ' ' + (x.hint || '')).toLowerCase())]).filter(x => x[1] >= 0).sort((a, b) => a[1] - b[1]).map(x => x[0]);
  const recent = aiRecent().map(r => { const x = all.find(y => y.v === r.v); return x && (r.m == null ? x
    : {...x, hint: [mName(r.m), r.e && EFFORTS[r.e], x.hint].filter(Boolean).join(' | '), check: false, run: () => go(r.v, r)}); }).filter(Boolean);
  if (o.side) b = $('aisel') || b; // redrawn meanwhile
  MENU_T = 0; menuAt(b, [...(o.side ? [{side: aiSide}] : []), {search: 'Search accounts and models', value: q, input: v => aiMenu(b, cur, pick, o, v)}, '-', ...(q ? (hits.length ? hits : [{title: 'No match'}])
    : [...(recent.length ? [{title: 'Recent'}, ...recent, '-'] : []), ...sub('Accounts', accts), ...sub('Groups', relays),
       ...sub('Cloud', provs, {check: provs.some(p => p.items.some(x => x.check))}), ...sub('Local', locals), ...(o.tail || [])])]);
  const s = document.querySelector('.menu .msearch'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }
async function agentsSet(names, on) { for (const n of names) if (SET.off.includes('agent:' + n) === on) await setGlobalOff('agent:' + n, !on); }
const agentSeed = () => Math.random().toString(36).slice(2, 10);
const agentAdd = () => { AGENTS.push({name: 'helper', model: 'haiku', description: '', prompt: '', on: true, face: agentSeed()}); saveAgents(); };
const agentAddBtn = () => `<button class="ib" title="Add custom agent" onclick="agentAdd()">${icon('plus')}</button>`;
async function agentDel(i) {
  if (await sure(`Remove the agent "${AGENTS[i].name}"?\n\nIts instructions are deleted.`, 'Remove', 'Cancel', undefined, true)) { AGENTS.splice(i, 1); saveAgents(); }
}
const agentSet = (i, k, v) => { AGENTS[i][k] = v; saveAgents(); };
const saveAgents = () => call('set_agents', {agents: AGENTS}).then(() => openSettings());
// You: nickname (name on your chat messages; never used to address you) and interests/prefs (→ ~/.clauracle/you.md, read by the AI only when needed)
const YOU_TAGS = ['Web apps', 'Websites', 'Mobile apps', 'Desktop apps', 'Games', 'Game engines', 'Backend & APIs', 'DevOps & cloud', 'CLI tools',
  'Machine learning', 'Data & analytics', 'Embedded & hardware', 'Security', 'Open source', 'Art & design', '3D', 'Music & audio', 'Video', 'Writing', 'Automation'];
const you = (ch) => call('set_you', {you: {...{nick: '', tags: [], prefs: ''}, ...S.you, ...ch}}).then(refresh).then(() => openSettings('ai'));
const youTag = t => you({tags: S.you?.tags?.includes(t) ? S.you.tags.filter(x => x !== t) : [...(S.you?.tags || []), t]});
const youFind = el => { const q = el.value.trim().toLowerCase();
  el.closest('.you').querySelectorAll('.chips .pill:not(.on)').forEach(c => c.hidden = !!q && !c.textContent.toLowerCase().includes(q)); };
function youHtml() {
  const y = S.you || {}, tags = y.tags || [], all = [...new Set([...tags, ...YOU_TAGS])];
  return fold('a-you', 'You' + infoI('Optional. The nickname labels your own messages in the chat. Pubbi reads interests and preferences only when a choice depends on your taste.'), `<div class="you">    <div class="grid2"><span>Nickname</span><input value="${esc(y.nick || '')}" placeholder="${esc(P()?.gh || 'e.g. Kim')} (default: your GitHub name)" onchange="you({nick: this.value})">
      <span>Interests</span><div><input placeholder="Search or add your own (Enter)" style="width:100%;margin-bottom:6px" oninput="youFind(this)" onkeydown="if (event.key === 'Enter' && this.value.trim()) youTag(this.value.trim())">
        <div class="chips">${all.map(t => `<span class="pill${tags.includes(t) ? ' on' : ''}" onclick="youTag(${esc(JSON.stringify(t))})">${esc(t)}</span>`).join('')}</div></div>
      <span>Preferences</span><textarea style="width:100%;min-height:60px;font-size:var(--fs)" placeholder="e.g. TypeScript over JS, short answers, explain like I'm new to Rust, dark UIs" onchange="you({prefs: this.value})">${esc(y.prefs || '')}</textarea>
    </div></div>`, [y.nick, tags.length && tags.length + ' interests', y.prefs && 'preferences'].filter(Boolean).join(' | ') || 'optional', '', false);
}
/* #257 Accounts 1-2-3 while setup is missing (AI login + GitHub); step 3 (You) optional → never keeps it up */
function acctSteps() {
  const st = [[S.accounts.length > 0, 'Sign in to Claude', `<div class="btnrow"><button class="btn sm" onclick="addAcctDlg()">${icon('plus')}Add account</button></div>`],
    [ghUsers.length > 0, 'Add a GitHub account', `<div class="btnrow">${S.gh ? `<button class="ib" title="Add a GitHub account" onclick="jumpTo('[data-f=a-gh]'); addGh()">${icon('plus')}</button>` : `<button class="btn primary" onclick="install('gh', this).then(() => reloadSettings())">Install the GitHub CLI</button>`}</div>`],
    [!!(S.you?.nick || S.you?.tags?.length), 'Tell Pubbi about you (optional)', `<div class="btnrow"><button class="btn" onclick="jumpTo('[data-f=a-you]')">Open You</button></div>`]];
  if (st[0][0] && st[1][0]) return '';
  return `<ol class="stepper" style="margin-bottom:14px">${st.map(([ok, t, body], i) => `<li class="${ok ? 'done' : ''}"><span class="sn">${ok ? icon('check') : i + 1}</span><b>${t}</b>${ok ? '' : body}</li>`).join('')}</ol>`;
}
/* #383 relays (was "pool"): accounts in one relay take over from each other at their limits. ≥1 relay → outer sections
   (.relay > .rl[data-r]) + "Not in a relay"; drag (Sortable, handle summary) between them → acct relay. RLS = section names this
   render (handlers use the index ∵ names in attrs need escaping); RNEW = added but still empty (UI-only, gone at restart). */
let RLS = [], RNEW = [];
const relays = () => [...new Set([...S.accounts.map(a => a.relay).filter(Boolean), ...RNEW])];
function relayAdd() { const all = relays(); let n = all.length + 1; while (all.includes('Group ' + n)) n++; RNEW.push('Group ' + n); openSettings(); }
async function relayRename(i, v) { const old = RLS[i]; v = v.trim(); if (!v || v === old) return openSettings();
  RNEW = RNEW.map(r => r === old ? v : r);
  for (const a of S.accounts.filter(a => a.relay === old)) await call('update_account', {id: a.id, changes: {relay: v}});
  openSettings(); }
const relayDrop = i => { RNEW = RNEW.filter(r => r !== RLS[i]); openSettings(); };
const relaySort = () => $('dlg').querySelectorAll('.rl').forEach(l => Sortable.create(l, {group: 'relay', draggable: '.acct', handle: 'summary', animation: 150, forceFallback: true, /* #564 ∵ Tauri's file-drop eats HTML5 DnD (as qSortable); clone stays in the <dialog>, not body (top layer would hide it) */
  onEnd: e => { const ids = [...$('dlg').querySelectorAll('.rl > .acct')].map(x => x.dataset.id); // DOM order = priority inside each relay
    (e.from !== e.to ? call('update_account', {id: e.item.dataset.id, changes: {relay: RLS[e.to.dataset.r] || ''}}) : Promise.resolve())
      .then(() => call('order_accounts', {ids})).then(() => openSettings()); }}));
function aiPage() {
  RLS = relays();
  const meter = (v, l) => v == null ? '' : `<small class="dim">${l} <span class="bar"><i style="width:${v}%"></i></span> ${v}%</small>`;
  const row = (a, n) => { const u = S.usage[a.id] || {}, sub = [a.id === 'Main' ? 'Claude Code login' : a.base_url ? esc(prov(a) === PROVS.claude ? a.base_url : prov(a).l + (a.model ? ' | ' + a.model : '')) : 'setup-token', !n && a.id === S.default_account && 'default'].filter(Boolean).join(' | ');
    return `<details class="acct" data-id="${esc(a.id)}"><summary>${n ? `<span class="ord" title="Order in this group">#${n}</span>` : ''}
      ${icon(prov(a).i)}<span class="who"><small>${sub}</small><b>${esc(a.nick)}</b></span>
      <span class="um">${localUse(u) ? `<small class="dim">${icon('clock')} ${localUse(u)}</small>` : meter(u.five_hour, '5h') + meter(u.seven_day, 'week') || '<small class="dim">No usage yet</small>'}</span></summary>
      <div><div class="grid2">
        <span>Name</span><input value="${esc(a.nick)}" onchange="this.value.trim() && acct('${esc(a.id)}', {nick:this.value.trim()})">
        <span>Limits</span><span class="row wrap">5-hour <input type="number" min="1" max="100" value="${a.limits.five_hour}" style="width:70px" onchange="acct('${esc(a.id)}', {limits:{...limitsOf('${esc(a.id)}'), five_hour:+this.value}})">%
          weekly <input type="number" min="1" max="100" value="${a.limits.seven_day}" style="width:70px" onchange="acct('${esc(a.id)}', {limits:{...limitsOf('${esc(a.id)}'), seven_day:+this.value}})">%</span>
        <span></span><small class="dim" style="margin-top:-6px">Auto mode switches account or pauses here; held questions show then.</small>
        <span>Group</span><span class="row"><input class="grow" value="${esc(a.relay)}" placeholder="None (type a new group name)" onchange="acct('${esc(a.id)}', {relay:this.value.trim()})">
          ${RLS.length ? `<button class="ib" title="Pick a group" onclick="relayMenu(this, '${esc(a.id)}')">${icon('chev')}</button>` : ''}</span>
        ${a.provider === 'opencode' ? `<span>Model</span><span><button class="selbtn" onclick="ocCard(this, '${esc(a.id)}')">${esc(ownModel({account: a.id}))}</button></span>
          <span>Lowest score${infoI('When this model runs out, a project moves on to this account\'s other models with this score or more, best first, then to the next account of its group. Lower ones are only used for agents and helper tasks, which take them first so the better ones last longer.')}</span><span><input type="number" min="0" max="100" value="${a.min_score ?? 75}" style="width:70px" onchange="acct('${esc(a.id)}', {min_score: Math.max(0, Math.min(100, Math.round(+this.value) || 0))})"></span>`
          : a.provider && a.provider !== 'claude' && !prov(a).local ? `<span>Model</span><span><input class="mono" style="width:100%" data-list="am-${esc(a.id.replace(/\W/g, '_'))}" autocomplete="off" value="${esc(a.model || '')}" placeholder="Empty = the provider maps Claude's models" onfocus="acctModels(this, '${esc(a.provider)}')" onchange="acctModel('${esc(a.id)}', '${esc(a.provider)}', this.value.trim())"><datalist id="am-${esc(a.id.replace(/\W/g, '_'))}"></datalist></span>` : ''}
      </div>
      ${cxGroup('a-cx', 'Connections &amp; Skills for new projects', a.id, a)}${cxFold('a-plugin', 'Plugins & mods for new projects', 'plugin', a.id, a)}
      <div class="btns"><button class="btn" onclick="csAcct('${esc(a.id)}')">${icon('sliders')}Advanced AI settings</button><span class="grow"></span>${n || a.id === S.default_account ? '' : `<button class="btn" onclick="call('set_default_account', {id:'${esc(a.id)}'}).then(() => openSettings())">Make default</button>`}
        ${a.id === 'Main' ? '' : `<button class="btn ghost" onclick="rmClaude('${esc(a.id)}')">Remove</button>`}</div></div></details>`; };
  const list = !RLS.length ? `<div class="accts">${S.accounts.map(a => row(a)).join('')}</div>` :[...RLS, ''].map((r, i) => { const as = S.accounts.filter(a => (a.relay || '') === r);
    return `<div class="relay"><div class="rh">${r ? `<input class="rname" value="${esc(r)}" title="Rename this group" onchange="relayRename(${i}, this.value)">` : '<b>Not in a group</b>'}
      <small class="dim">${as.length} account${as.length === 1 ? '' : 's'}${r && as.length > 1 ? ', first with room is used' : ''}</small><span class="grow"></span>${r && !as.length ? `<button class="ib" title="Remove this empty group" onclick="relayDrop(${i})">${icon('trash')}</button>` : ''}</div>
      <div class="accts rl" data-r="${r ? i : ''}">${as.map((a, k) => row(a, r && k + 1)).join('')}</div></div>`; }).join('');
  return acctSteps() + youHtml() + sec('AI providers' + infoI('Accounts in one group take over from each other when one hits its limit, in their order, never an account of another group and none without a group. An OpenCode account goes through its own models first, models on this computer come last: the first one with room is used, and a backup hands back as soon as an account above it has room again. Add other providers or a model on this computer to a group to use them as backups.' + (RLS.length ? ' Drag an account by its title to reorder it or move it to another group.' : '')),
    list + `<div class="grid2" style="grid-template-columns:120px 1fr">
      <span>Models folder</span><span class="row"><input id="lmDir" class="grow mono" value="${esc(S.local_dir || '')}" onchange="localDir(this.value.trim())"><button class="btn" onclick="localDir()">Choose…</button></span>
      <span></span><small class="dim" style="margin-top:-6px">Downloaded local models and their engine go here (several GB each). Empty = default.</small></div>`, `<button class="btn sm" title="Add group" onclick="relayAdd()">${icon('plus')}Group</button><button class="btn sm" title="Add account" onclick="addAcctDlg()">${icon('plus')}Account</button>`)
    + devFoundHtml() + `${fold('a-gh', 'All other accounts and services' + infoI('GitHub, Google, developer accounts (Apple, Google Play, Steam), cloud building (Blacksmith, Namespace…) and shared services (Vercel, Supabase, Stripe, DirectAdmin, Cloudflare). Projects pick theirs in the project manager, and one account can serve any number of projects.'),
      `<div class="idcards accts">${otherCards() || empty('No other accounts yet', `<button class="ib" title="Add an account" onclick="otherAdd(this)">${icon('plus')}</button>`)}</div><p id="ghMsg" class="hint"></p>`,
      new Set(ghUsers).size + (GACC || []).length + (S.devs || []).length || '', `<button class="ib" title="Add an account" onclick="event.preventDefault(); otherAdd(this)">${icon('plus')}</button>`, true)}
    ${fold('a-habits', 'How you work' + infoI('What you usually make and where it goes. Decides which accounts onboarding asks for, and pre-fills new projects.'), habitsHtml(), '', '', false)}
    ${fold('a-lessons', 'Lessons' + infoI('Never-again rules, one per line. Every session in every project gets them.'), `    <textarea id="lessons" class="mono" style="width:100%;min-height:90px;font-size:var(--fs-sm)" placeholder="e.g. tauri build: cargo on PATH same cmd, else 'cargo metadata' fails"
      onchange="call('set_lessons', {lessons: this.value.split('\\n')}).then(refresh)">${esc((S.lessons || []).join('\n'))}</textarea>`, (S.lessons || []).filter(Boolean).length || '', '', false)}`;
}
const limitsOf = id => S.accounts.find(a => a.id === id).limits;
// own dropdown ∵ native <datalist> popup = off-style WebView box; typing a new name stays in the input
const relayMenu = (el, id) => { const cur = S.accounts.find(a => a.id === id).relay || '';
  menuAt(el, ['', ...relays()].map(p => ({label: p || 'None', check: p === cur, run: () => acct(id, {relay: p})}))); };
const acct = (id, changes) => call('update_account', {id, changes}).then(() => openSettings());
/* Account cards: provider icon, provider name, account name under it. Same card on the Accounts page, in the first-run
   setup and as the project's palette. GACC = Google accounts from gcloud, loaded once per run (null = not yet, false = no gcloud). */
let GACC = null;
const gAccts = () => GACC !== null ? Promise.resolve(GACC)
  : call('gcloud_accounts').then(r => GACC = r === null ? false : (Array.isArray(r) ? r.map(a => a.account) : []), () => GACC = []);
const acard = (ic, prov, name, attrs = '', on, tail = '') => `<button class="idcard${on ? ' on' : ''}" ${attrs}>${icon(ic)}<span><small>${prov}</small><b>${esc(name)}</b></span>${tail}</button>`;
// after an account is added or removed: redraw wherever it happened (setup overlay or Settings)
// keys in a project's .env that no saved account holds (Rust dev_found: names only, never values), offered as one-click imports; scanned once per run
let FOUND = null;
function devFoundHtml() {
  if (!FOUND) FOUND = call('dev_found', {kinds: Object.entries(DEVK).map(([k, v]) => [k, v.keys])})
    .then(r => { FOUND = r; const el = $('devFound'); if (el) el.outerHTML = devFoundHtml(); }, () => FOUND = []);
  const xs = Array.isArray(FOUND) ? FOUND : [];
  const what = f => f.ssh ? `${esc(f.names[0])} <span class="dim">${esc(f.who)}, from your SSH config</span>` : `${DEVK[f.kind].name} ${f.keys.length > 1 ? 'keys' : 'key'} <span class="dim">found in ${esc(((n) => n.slice(0, 3).join(', ') + (n.length > 3 ? ` and ${n.length - 3} more` : ''))([...new Set(f.names)]))}</span>`;
  return `<div id="devFound">${xs.length ? fold('a-rec', 'Recommended imports' + infoI('Logins Pubbi found on this computer: keys in your projects and servers in your SSH config. Import saves one as an account here, so every project can pick it.'),
    xs.map((f, i) => `<div class="row" style="gap:8px;margin:0 0 8px">${icon(DEVK[f.kind].ic)}<span class="grow">${f.ssh ? `<small class="dim">${DEVK[f.kind].name}</small> ` : ''}${what(f)}</span>`
      + `<button class="btn sm" onclick="devImport(${i})">Import</button></div>`).join(''), xs.length, '', true) : ''}</div>`;
}
async function devImport(i) { const f = FOUND[i];
  try { await call('dev_import', {kind: f.kind, keys: f.keys, pids: f.pids, name: f.names[0], ssh: f.ssh || null}); FOUND = null; await refresh(); acctDraw();
    toast(f.ssh ? `${f.names[0]} saved as an SSH server account` : `${DEVK[f.kind].name} saved as an account, used by ${f.names.join(', ')}`, 'ok'); }
  catch (e) { toast(String(e), 'err'); } }
const acctDraw = async () => { if (!$('onb') && !inPart()) return reloadSettings(); SET = await call('settings'); ghUsers = SET.gh_users; await refresh(); onbDraw(); };
function otherCards() {
  if (GACC === null) gAccts().then(() => $('onb') ? onbDraw() : page === 'ai' && $('dlg').open && openSettings());
  return [...new Set(ghUsers)].map(ghCard)
    .concat((GACC || []).map(a => acard('google', 'Google', a, 'title="Signed in through gcloud"')), (S.devs || []).map(devCard)).join('');
}
// GitHub card: same open-in-place card as the AI accounts; repo count + last activity fetched once per app run
const GHA = {};
function ghCard(u) {
  if (!GHA[u]) GHA[u] = call('gh_account', {user: u}).then(r => { GHA[u] = r || {}; document.querySelectorAll(`.acct[data-gh="${u}"]`).forEach(d => d.outerHTML = ghCard(u)); }, () => GHA[u] = {});
  const a = GHA[u] instanceof Promise ? null : GHA[u], e = esc(u), org = !SET.off.includes('ghorg:' + u);
  const info = !a ? '<small class="dim">Loading…</small>' : [a.repos != null && `${a.repos} repo${a.repos === 1 ? '' : 's'}`, a.last && 'active ' + new Date(a.last).toLocaleDateString(undefined, {day: 'numeric', month: 'short'}),
    a.orgs?.length && `${a.orgs.length} org${a.orgs.length === 1 ? '' : 's'}`].filter(Boolean).map(t => `<small class="dim">${t}</small>`).join('') || '<small class="dim">No details</small>';
  return `<details class="acct" data-gh="${e}"><summary>${icon('gh')}<span class="who"><small>GitHub${a?.name ? ' | ' + esc(a.name) : ''}</small><b>@${e}</b></span><span class="um">${info}</span></summary>
    <div><div class="grid2"><span>Organizations</span><span>${a?.orgs?.length ? a.orgs.map(o => `<span class="pill dim">${esc(o)}</span>`).join(' ') : '<span class="hint">None</span>'}</span>
      <span>Organization repos</span><label class="row"><input type="checkbox" ${org ? 'checked' : ''} onchange="setGlobalOff('ghorg:${e}', !this.checked); delete REPOS['${e}']"> Show them when cloning a repo</label></div>
      <div class="btns"><button class="btn" data-url="https://github.com/${e}">Open profile</button><button class="btn ghost" onclick="rmGh('${e}')">Log out</button></div></div></details>`;
}
/* Developer accounts and shared services: keys saved once (Rust dev_save), copied into a project's .env when it picks the card (dev_use).
   svc = the project's Services that use them; added to the project with the account. */
const DEVK = {
  apple: {name: 'Apple Developer', ic: 'apple', svc: ['appstore'], url: 'https://developer.apple.com/account',
    keys: ['APPLE_TEAM_ID', 'APPLE_ID', 'APPLE_PASSWORD', 'APPLE_SIGNING_IDENTITY', 'APPLE_CERTIFICATE', 'APPLE_CERTIFICATE_PASSWORD', 'ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_PRIVATE_KEY']},
  play: {name: 'Google Play', ic: 'android', svc: ['play'], url: 'https://play.google.com/console', keys: ['PLAY_SERVICE_ACCOUNT_JSON']},
  steam: {name: 'Steam', ic: 'monitor', svc: ['steam'], url: 'https://partner.steamgames.com/', keys: ['STEAM_WEB_API_KEY', 'STEAM_BUILD_USER', 'STEAM_BUILD_PASSWORD']},
  // shared services: one account's keys serve many projects (per-app keys like a webhook secret stay in the project)
  vercel: {name: 'Vercel', ic: 'cloud', svc: ['vercel'], url: 'https://vercel.com/account/tokens', keys: ['VERCEL_TOKEN'], hint: 'Hosting'},
  supabase: {name: 'Supabase', ic: 'layers', svc: ['supabase'], url: 'https://supabase.com/dashboard/account/tokens', keys: ['SUPABASE_ACCESS_TOKEN'], hint: 'Database'},
  stripe: {name: 'Stripe', ic: 'shield', svc: ['stripe'], url: 'https://dashboard.stripe.com/apikeys', keys: ['STRIPE_PUBLISHABLE_KEY', 'STRIPE_SECRET_KEY', 'STRIPE_AGENT_KEY'], hint: 'Payments'},
  resend: {name: 'Resend', ic: 'chat', svc: ['resend'], url: 'https://resend.com/api-keys', keys: ['RESEND_AGENT_KEY'], hint: 'Email'},
  // web hosting over the DirectAdmin API (Login Key); DNS on Cloudflare is its own service (#602)
  directadmin: {name: 'DirectAdmin', ic: 'globe', svc: ['website'], url: 'https://docs.directadmin.com/directadmin/customizing-workflow/api-all-about.html#creating-a-login-key', keys: ['DA_URL', 'DA_USER', 'DA_KEY'], hint: 'Web hosting'},
  cloudflare: {name: 'Cloudflare', ic: 'cloud', svc: ['dns'], url: CF_TOKEN_URL, keys: ['CLOUDFLARE_API_TOKEN'], hint: 'DNS'},
  // cloud building: the provider's GitHub App runs the jobs, so there is no key, only where it is switched on. `cloud` = what it offers (Nov 2026)
  blacksmith: {name: 'Blacksmith', ic: 'cloud', svc: [], url: 'https://app.blacksmith.sh', keys: ['BLACKSMITH_ORG'], hint: '3000 free minutes a month', cloud: '3000 free Linux minutes a month (Windows counts 2x, macOS 20x). Organizations only.'},
  namespace: {name: 'Namespace', ic: 'cloud', svc: [], url: 'https://cloud.namespace.so/workspace/ghrunners', keys: ['NAMESPACE_ORG'], hint: '30-day trial', cloud: 'Linux, Windows and macOS. Paid after a 30-day trial.'},
  depot: {name: 'Depot', ic: 'cloud', svc: [], url: 'https://depot.dev/sign-up', keys: ['DEPOT_ORG'], hint: '7-day trial', cloud: 'Linux, Windows and macOS. $20 a month with 2000 minutes, 7-day trial. Organizations only.'},
  warpbuild: {name: 'WarpBuild', ic: 'cloud', svc: [], url: 'https://app.warpbuild.com', keys: ['WARPBUILD_ORG'], hint: 'Paid per minute', cloud: 'Linux, Windows and macOS, paid per minute.'},
  avrea: {name: 'Avrea', ic: 'cloud', svc: [], url: 'https://console.avrea.com/', keys: ['AVREA_ORG'], hint: 'Linux, $12 free a month', cloud: 'Linux only: the other platforms stay on GitHub. $12 credit a month. Organizations only.'},
  ubicloud: {name: 'Ubicloud', ic: 'cloud', svc: [], url: 'https://console.ubicloud.com', keys: ['UBICLOUD_ORG'], hint: 'Linux, $2.50 free a month', cloud: 'Linux only: the other platforms stay on GitHub. $2.50 credit a month, card required.'},
  // a server reached over SSH (cPanel, Plesk, a VPS): Pubbi makes the deploy key and installs it with the password
  ssh: {name: 'SSH server', ic: 'term', svc: ['website'], url: '', keys: ['SITE_SSH_HOST', 'SITE_SSH_USER', 'SITE_SSH_PRIVATE_KEY', 'SITE_SSH_PUBLIC_KEY'], hint: 'Web hosting over SSH'}};
/* The account dialog walks through these steps: t title, how = where to click and what to copy, url = the page to open,
   keys = the fields this step fills, x = Pubbi's own setup buttons (the CLI tools and Downloads do the work), check = test the token (Rust dev_check). */
const DEVGUIDE = {
  apple: [{t: 'Find your Team ID', how: 'Sign in at Apple Developer and copy the <b>Team ID</b> from Membership details.', url: 'https://developer.apple.com/account#MembershipDetailsCard', keys: ['APPLE_TEAM_ID']},
    {t: 'Signing certificate', how: 'Make signing request saves <span class="mono">devid.csr</span> in Downloads and opens Apple: pick <b>Developer ID Application</b>, G2 Sub-CA, upload the file and download the certificate. Pubbi picks it up from Downloads and fills the fields.',
      x: () => `<span class="row"><button class="btn sm primary" onclick="devCsr()">Make signing request</button><button class="btn sm" onclick="devCer()">Load .cer…</button></span>`, keys: ['APPLE_SIGNING_IDENTITY', 'APPLE_CERTIFICATE', 'APPLE_CERTIFICATE_PASSWORD']},
    {t: 'App-specific password', how: 'In Sign-In and Security › <b>App-Specific Passwords</b>, add one named Pubbi. Fill in your Apple ID email and paste the password.', url: 'https://account.apple.com/account/manage', keys: ['APPLE_ID', 'APPLE_PASSWORD']},
    {t: 'App Store Connect API key', how: 'Get the key opens Apple: Integrations › Team Keys › <b>+</b>, access App Manager, then <b>Download</b> the .p8 (Apple offers it once). Pubbi picks it up from Downloads and fills two fields. Then copy the <b>Issuer ID</b> shown above the keys.',
      x: () => `<span class="row"><button class="btn sm primary" onclick="devAsc()">Get the key</button><button class="btn sm" onclick="devP8()">Load newest .p8 from Downloads</button></span>`, keys: ['ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_PRIVATE_KEY'], check: 1}],
  play: [{t: 'Make the service account', how: 'Pick a Google account and its Cloud project: Pubbi makes the account with gcloud and saves its JSON key here.',
      x: () => { setTimeout(devGcp); return `<span class="row"><select id="dkGacc" class="grow" onchange="devGcpList()"></select><button class="ib" title="Add a Google account" onclick="devGLogin(this)">${icon('plus')}</button><select id="dkGcp" class="grow"></select><button class="btn sm primary" onclick="devPlay()">Make service account</button></span>`; }, keys: ['PLAY_SERVICE_ACCOUNT_JSON']},
    {t: 'Invite it in Play Console', how: 'Users and permissions › <b>Invite new users</b>: paste the email from step 1 (it is copied) and give it the release rights.', url: 'https://play.google.com/console/users-and-permissions'}],
  steam: [{t: 'Make a Web API key', how: 'In Users &amp; Permissions › <b>Manage Groups</b>, open your group and click <b>Create WebAPI Key</b>, then copy it.', url: 'https://partner.steamgames.com/pub/groups/', keys: ['STEAM_WEB_API_KEY']},
    {t: 'Add a build account', how: 'Builds go up through a Steam account of their own: make one, add it in Users &amp; Permissions with <b>Edit App Metadata</b> and <b>Publish App Changes To Steam</b>, then type its login here. Steam asks for a Steam Guard code once.', url: 'https://partner.steamgames.com/pub/groups/', keys: ['STEAM_BUILD_USER', 'STEAM_BUILD_PASSWORD']}],
  vercel: [{t: 'Make a token', how: 'Click <b>Create Token</b>, name it Pubbi, pick your team as scope and <b>No expiration</b>, then copy the token (shown once).', url: 'https://vercel.com/account/tokens', keys: ['VERCEL_TOKEN'], check: 1}],
  supabase: [{t: 'Sign in to Supabase', how: 'Sign in, or make a free account. Your projects are linked later, per project, with this token.', url: 'https://supabase.com/dashboard/sign-in'},
    {t: 'Make an access token', how: 'Click <b>Generate new token</b>, name it Pubbi, then copy the token that starts with <span class="mono">sbp_</span> (shown once).', url: 'https://supabase.com/dashboard/account/tokens', keys: ['SUPABASE_ACCESS_TOKEN'], check: 1}],
  stripe: [{t: 'Open your API keys', how: 'Sign in to the Stripe dashboard. The <b>Test mode</b> switch at the top picks test or live keys.', url: 'https://dashboard.stripe.com/apikeys'},
    {t: 'Copy both keys', how: 'Copy the <b>Publishable key</b> (<span class="mono">pk_</span>), then click Reveal on the <b>Secret key</b> (<span class="mono">sk_</span>) and copy it.', keys: ['STRIPE_PUBLISHABLE_KEY', 'STRIPE_SECRET_KEY'], check: 1},
    {t: 'Agent key (optional)', how: 'Lets the AI make products, prices and links. <b>Create restricted key</b>, choose access for an AI agent, then copy the key that starts with <span class="mono">rk_</span>. Kept in the keychain, never in a project.', keys: ['STRIPE_AGENT_KEY']}],
  resend: [{t: 'Make a key for Pubbi', how: 'Click <b>Create API Key</b>, name it Pubbi, choose <b>Full access</b>, then copy it (shown once). Kept in the keychain; each app gets its own key that can only send.', url: 'https://resend.com/api-keys', keys: ['RESEND_AGENT_KEY'], check: 1}],
  directadmin: [{t: 'Your panel', how: 'The address you sign in to DirectAdmin at, with its port (e.g. <span class="mono">https://server.example.com:2222</span>), and your user name.', keys: ['DA_URL', 'DA_USER']},
    {t: 'Make a Login Key', how: 'In the panel: Account Manager › <b>Login Keys</b> › Create, allow the <span class="mono">CMD_API_*</span> commands, then copy the key.', url: 'https://docs.directadmin.com/directadmin/customizing-workflow/api-all-about.html#creating-a-login-key', keys: ['DA_KEY']}],
  cloudflare: [{t: 'Make a DNS token', how: 'The page opens with DNS edit rights filled in: click <b>Continue to summary</b>, then <b>Create Token</b> and copy it (shown once).', url: CF_TOKEN_URL, keys: ['CLOUDFLARE_API_TOKEN'], check: 1}],
  ssh: [{t: 'Your server', how: 'The address and user name from your host\'s welcome email or control panel (cPanel: <b>SSH Access</b>).', keys: ['SITE_SSH_HOST', 'SITE_SSH_USER']},
    {t: 'Deploy key', how: 'Pubbi makes the key and copies the public part: add it in the hosting panel, or install it here with the server password (used once, not saved).',
      x: () => `<span class="row"><button class="btn sm primary" onclick="devSshKey()">Make deploy key</button></span><span class="row" style="margin-top:6px"><input id="dkPw" type="password" placeholder="Server password" class="grow"><button class="btn sm" onclick="devSshInstall()">Install key</button></span>`, keys: ['SITE_SSH_PRIVATE_KEY', 'SITE_SSH_PUBLIC_KEY']}]};
for (const [id, k] of Object.entries(DEVK)) if (k.cloud) DEVGUIDE[id] = [{t: `Switch ${k.name} on for GitHub`, how: `Sign in with GitHub and install ${k.name}'s GitHub App where your projects are. ${k.cloud}`, url: k.url},
  {t: 'Where it is on', how: 'The GitHub organization (or account) you installed it for.', keys: k.keys}];
// no account yet: where to make one (shown first in the account dialog)
const DEVNEW = {stripe: 'https://dashboard.stripe.com/register', vercel: 'https://vercel.com/signup', supabase: 'https://supabase.com/dashboard/sign-up', cloudflare: 'https://dash.cloudflare.com/sign-up', resend: 'https://resend.com/signup',
  play: 'https://play.google.com/console/signup', apple: 'https://developer.apple.com/programs/enroll/', steam: 'https://partner.steamgames.com/newpartner/'};
// a step's number turns into a check once all its fields are filled
const devTick = () => document.querySelectorAll('#dlg2 .stepper > li[data-keys]').forEach((li, i) => { const ks = li.dataset.keys.split(' ').filter(Boolean);
  li.querySelector('.sn').innerHTML = ks.length && ks.every(x => $('dk-' + x)?.value.trim()) ? icon('check') : li.dataset.n; });
async function devCheck(b) {
  const kind = $('dlg2').dataset.kind; b.disabled = true; devWait('Checking…');
  try { devWait(await call('dev_check', {kind, keys: DEVK[kind].keys.map(x => [x, $('dk-' + x).value])})); devErr(''); } catch (e) { devWait(''); devErr(e); }
  b.disabled = false;
}
// in a step: pick a saved account of this kind for the open project, or add one (saved, then used right away)
const devFor = (el, kind) => menuAt(el, [...(S.devs || []).filter(d => d.kind === kind).map(d => ({label: d.name, icon: DEVK[kind].ic, run: () => devUseIn(cur, d.id)})),
  ...((S.devs || []).some(d => d.kind === kind) ? ['-'] : []), {label: `New ${DEVK[kind].name} login…`, icon: 'plus', run: () => devDlg(kind, '', cur)}]);
// the open project's saved account of this kind as a dropdown: pick another, or set up a new one
const devSel = (kind, svc) => { const d = (S.devs || []).find(x => x.kind === kind && (P(cur)?.devs || []).includes(x.id));
  return `<button class="selbtn" onclick="devFor(this, '${kind}')">${d ? esc(d.name) : `Pick ${DEVK[kind].name} account…`}</button>${d && svc && guideOf(svc, svcMiss(svc)) === kind ? `<button class="btn sm" onclick="svcGet('${svc}')">${icon('key')}Get the keys</button>` : ''}`; };
async function devUseIn(pid, id) {
  const p = P(pid), d = S.devs.find(x => x.id === id), k = DEVK[d.kind];
  try { const n = await call('dev_use', {pid, id});
    await call('update_project', {pid, changes: {devs: [...(p.devs || []).filter(x => S.devs.find(y => y.id === x)?.kind !== d.kind), id], services: [...new Set([...svcOf(p), ...k.svc])]}});
    await refresh(); toast(`${d.name}: ${n} key${n === 1 ? '' : 's'} copied to ${p.name}'s .env`, 'ok'); if (pid === cur) { if ($('svcBox')) openSettings(); drawRight(); } }
  catch (e) { toast(String(e), 'err'); }
}
const DEVKEYS = {}; // id → Set of filled key names, read once per run (values never kept in the page)
const devLong = k => /PRIVATE_KEY|JSON|CERTIFICATE$/.test(k);
function devCard(d) {
  const k = DEVK[d.kind]; if (!k) return '';
  if (!DEVKEYS[d.id]) DEVKEYS[d.id] = call('dev_keys', {id: d.id}).then(r => { DEVKEYS[d.id] = new Set(r.filter(([, v]) => v).map(([x]) => x));
    document.querySelectorAll(`.acct[data-dev="${d.id}"]`).forEach(x => x.outerHTML = devCard(d)); }, () => DEVKEYS[d.id] = new Set());
  const have = DEVKEYS[d.id] instanceof Set ? DEVKEYS[d.id] : null, e = esc(d.id), n = S.projects.filter(p => (p.devs || []).includes(d.id)).length;
  const info = [have ? `${k.keys.filter(x => have.has(x)).length}/${k.keys.length} keys` : 'Loading…', `${n} project${n === 1 ? '' : 's'}`].map(t => `<small class="dim">${t}</small>`).join('');
  return `<details class="acct" data-dev="${e}"><summary>${icon(k.ic)}<span class="who"><small>${k.name}</small><b>${esc(d.name)}</b></span><span class="um">${info}</span></summary>
    <div><div class="grid2" style="grid-template-columns:auto 1fr">${k.keys.map(x => `<span class="mono">${x}</span><span>${have?.has(x) ? `<span class="pill dim">${icon('check')}Saved</span>` : '<span class="hint">Not set</span>'}</span>`).join('')}</div>
      <div class="btns"><button class="btn" onclick="devDlg('${d.kind}', '${e}')">${icon('key')}Edit keys…</button>${k.url ? `<button class="btn" data-url="${k.url}">Open ${k.name}</button>` : ''}<span class="grow"></span><button class="btn ghost" onclick="devRm('${e}')">Remove</button></div></div></details>`;
}
async function devDlg(kind, id = '', use = '') { // use = project id that takes the account right after Save
  const k = DEVK[kind], d = S.devs.find(x => x.id === id), vals = Object.fromEntries(id ? await call('dev_keys', {id}).catch(() => []) : []);
  const inp = x => devLong(x) ? `<textarea id="dk-${x}" class="mono" rows="2" style="width:100%">${esc(vals[x] || '')}</textarea>` : `<input id="dk-${x}" class="mono" type="${/_ORG$/.test(x) ? 'text' : 'password'}" value="${esc(vals[x] || '')}">`;
  const dl = $('dlg2'), g = DEVGUIDE[kind] || [], rest = k.keys.filter(x => !g.some(s => s.keys?.includes(x)));
  const steps = [...g, ...(rest.length ? [{t: g.length ? 'Other keys' : 'Keys', keys: rest}] : [])];
  dl.innerHTML = `<div class="small-dlg"><h2>${d ? 'Edit' : 'Add'} ${k.name} account${infoI('Saved once on this computer. A project that picks this account in Settings › Projects › Accounts gets these keys in its .env.')}</h2>
    ${field('Name', `<input id="dkName" value="${esc(d?.name || '')}" placeholder="e.g. My studio">`)}
    ${!d && DEVNEW[kind] ? `<p class="dim">No ${k.name} account yet? <button class="btn sm" data-url="${DEVNEW[kind]}">${icon('plus')}Make one</button></p>` : ''}
    <ol class="stepper" style="margin-top:14px" oninput="devTick()">${steps.map((s, i) => `<li data-n="${i + 1}" data-keys="${(s.keys || []).join(' ')}"><span class="sn">${i + 1}</span><b>${s.t}</b>
      ${s.how ? `<div class="under">${s.how}</div>` : ''}${s.url ? `<div class="btnrow"><button class="btn sm" data-url="${esc(s.url)}">${icon('globe')}Open ${esc(new URL(s.url).host.replace(/^www\./, ''))}</button></div>` : ''}
      ${s.x ? `<div class="btnrow">${s.x()}</div>` : ''}${(s.keys || []).map(x => field(`<span class="mono">${x}</span>`, inp(x))).join('')}
      ${s.check ? `<div class="btnrow"><button class="btn sm" onclick="devCheck(this)">${icon('check')}Check it works</button></div>` : ''}</li>`).join('')}</ol>
    <p id="dkWait" class="dim" style="font-size:var(--fs)"></p><p id="dkMsg" class="err" style="font-size:var(--fs)"></p>
    <div class="btns">${S.projects.length ? `<button class="btn ghost" title="Fill the fields from a project's .env" onclick="devFrom(this, '${kind}')">${icon('copy')}From a project…</button>` : ''}<button class="btn ghost" title="Fill the fields from a .env file, like a login file another tool saved" onclick="devFile('${kind}')">${icon('folder')}From a file…</button><span class="grow"></span>
      <button class="btn ghost" onclick="$('dlg2').close()">Cancel</button><button class="btn primary" onclick="devSave('${kind}', $('dlg2').dataset.id, '${esc(use)}')">Save</button></div></div>`;
  dl.dataset.id = id; dl.dataset.kind = kind; dlgShell(dl.firstElementChild); devTick(); dl.showModal(); $('dkName').focus();
}
const devFrom = (el, kind) => menuAt(el, S.projects.map(p => ({label: p.name, run: async () => {
  const files = await call('env_list', {pid: p.id}).catch(e => ($('dkMsg').textContent = e, [])), kv = Object.fromEntries(files.flatMap(f => f.keys).filter(([, v]) => v));
  const got = DEVK[kind].keys.filter(x => kv[x] && $('dk-' + x)).map(x => $('dk-' + x).value = kv[x]);
  devTick(); $('dkMsg').textContent = got.length ? '' : `${p.name} has none of these keys in its .env`; }})));
async function devFile(kind) {
  const f = await T.dialog.open({title: 'File with the keys (.env style: KEY=value)'}); if (!f) return;
  try { const kv = Object.fromEntries((await call('env_read', {path: f})).filter(([, v]) => v));
    const got = DEVK[kind].keys.filter(x => kv[x] && $('dk-' + x)).map(x => $('dk-' + x).value = kv[x]);
    devTick(); $('dkMsg').textContent = got.length ? '' : `That file has none of ${DEVK[kind].keys.join(', ')}`; }
  catch (e) { $('dkMsg').textContent = e; }
}
async function devSave(kind, id, use = '') {
  const name = $('dkName').value.trim(); if (!name) return $('dkMsg').textContent = 'Give it a name';
  try { const d = await call('dev_save', {id, kind, name, keys: DEVK[kind].keys.map(x => [x, $('dk-' + x).value])}); delete DEVKEYS[d.id]; $('dlg2').close(); await devSpread(d.id); await refresh();
    if (use) devUseIn(use, d.id); else acctDraw(); }
  catch (e) { $('dkMsg').textContent = e; }
}
// projects using the account get its new keys too: set up once, every project follows
const devSpread = id => Promise.all(S.projects.filter(p => (p.devs || []).includes(id)).map(p => call('dev_use', {pid: p.id, id}).catch(() => 0)));
// setup buttons write into the saved account: save the fields first (a new account gets its id here)
async function devEnsure() {
  const dl = $('dlg2'), kind = dl.dataset.kind, name = $('dkName').value.trim() || DEVK[kind].name; $('dkName').value = name; $('dkMsg').textContent = '';
  const d = await call('dev_save', {id: dl.dataset.id, kind, name, keys: DEVK[kind].keys.map(x => [x, $('dk-' + x).value])});
  dl.dataset.id = d.id; return d.id;
}
// what a setup step wrote into the account, back into the fields (Save would otherwise clear it)
async function devReload(id) { (await call('dev_keys', {id})).forEach(([k, v]) => $('dk-' + k) && ($('dk-' + k).value = v)); delete DEVKEYS[id]; devTick(); await devSpread(id); }
const devErr = e => $('dkMsg').textContent = e, devWait = t => $('dkWait').textContent = t;
async function devCsr() {
  try { const id = await devEnsure(), f = await call('apple_csr', {pid: '', dev: id}); T.opener.openUrl(APPLE_CERTS);
    devWait(`${f} is ready. Watching Downloads for the certificate…`); const t0 = Date.now();
    const t = setInterval(async () => { // stops on find, dialog closed or 20 min
      if (!$('dlg2').open || $('dlg2').dataset.id !== id || Date.now() - t0 > 20 * 60e3) return clearInterval(t);
      const c = await call('apple_cer_find', {pid: '', dev: id}).catch(() => null); if (c) { clearInterval(t); devCerLoad(id, c); } }, 3000); }
  catch (e) { devErr(e); }
}
async function devCer() {
  try { const id = await devEnsure(), c = await call('apple_cer_find', {pid: '', dev: id}).catch(() => null)
      || await T.dialog.open({filters: [{name: 'Certificate', extensions: ['cer', 'pem', 'crt']}]});
    if (c) devCerLoad(id, c); }
  catch (e) { devErr(e); }
}
async function devCerLoad(id, cer) { try { const who = await call('apple_p12', {pid: '', cer, dev: id}); await devReload(id); devWait('Signing certificate loaded: ' + who); } catch (e) { devErr(e); } }
async function devP8() {
  const r = await call('apple_p8_find').catch(() => null); if (!r) return devErr('No AuthKey_….p8 in Downloads yet: make the key at Apple and download it');
  devP8Load(r);
}
function devP8Load([id, key]) {
  $('dk-ASC_KEY_ID').value = id; $('dk-ASC_PRIVATE_KEY').value = key; devTick(); devErr('');
  devWait(`Key ${id} loaded. ${$('dk-ASC_ISSUER_ID').value ? 'Press Check it works.' : 'Now paste the Issuer ID (shown above the keys at Apple), then press Check it works.'}`); $('dk-ASC_ISSUER_ID').focus();
}
// opens Apple's key page and takes the .p8 downloaded after that (an older one may belong to something else)
function devAsc() {
  const dl = $('dlg2'), at = dl.firstElementChild, t0 = Date.now(); T.opener.openUrl('https://appstoreconnect.apple.com/access/integrations/api'); devErr(''); devWait('Watching Downloads for the new key…');
  clearInterval(devAsc.t);
  const t = devAsc.t = setInterval(async () => { // stops on find, dialog closed or redrawn, or 20 min
    if (!dl.open || dl.firstElementChild !== at || Date.now() - t0 > 20 * 60e3) return clearInterval(t);
    const r = await call('apple_p8_find', {since: t0 / 1000}).catch(() => null);
    if (r && devAsc.t === t && dl.firstElementChild === at) { clearInterval(t); devAsc.t = 0; devP8Load(r); } }, 3000);
}
// Google accounts from gcloud, then that account's Cloud projects (the open project's own one picked first)
async function devGcp() {
  const a = await gAccts(); if (!$('dkGacc')) return;
  if (a === false) return $('dkWait').innerHTML = `Google Play service accounts are made with Google's gcloud CLI. <button class="btn sm" onclick="install('gcloud', this).then(ok => ok && (GACC = null, devGcp()))">Install gcloud</button>`;
  if (!a.length) return $('dkWait').innerHTML = `No Google account signed in to gcloud yet. <button class="btn sm" onclick="devGLogin(this)">Sign in to Google</button>`;
  $('dkGacc').innerHTML = options(Object.fromEntries(a.map(x => [x, x])), a.includes(P(cur)?.gaccount) ? P(cur).gaccount : a[0]); devWait(''); devGcpList();
}
async function devGLogin(b) {
  b.disabled = true; devWait('Finish signing in in your browser…');
  try { await call('gcloud_login'); GACC = null; devGcp(); } catch (e) { devWait(''); devErr(e); }
}
async function devGcpList() {
  $('dkGcp').innerHTML = '<option value="">Loading projects…</option>';
  const r = await call('gcloud_projects', {account: $('dkGacc').value}).catch(e => (devErr(e), []));
  $('dkGcp').innerHTML = options({'': 'Cloud project…', ...Object.fromEntries((Array.isArray(r) ? r : []).map(x => [x.projectId, `${x.name} (${x.projectId})`]))}, P(cur)?.gcp || '');
}
async function devPlay() {
  if (!$('dkGcp').value) return devErr('Pick the Google Cloud project first');
  try { devWait('Making the service account…'); const id = await devEnsure(), email = await call('play_sa', {id, account: $('dkGacc').value, gcp: $('dkGcp').value});
    await devReload(id); copy(email); devErr(''); devWait(`${email} copied: invite it in Play Console › Users and permissions, with release rights`); }
  catch (e) { devWait(''); devErr(e); }
}
async function devSshKey() {
  try { const id = await devEnsure(), k = await call('dev_sshkey', {id}); await devReload(id); copy(k); devWait('Public key copied: add it in the hosting panel, or install it below with the server password'); }
  catch (e) { devErr(e); }
}
async function devSshInstall() {
  try { const id = await devEnsure(); await call('site_key_install', {pid: '', pw: $('dkPw').value, dev: id}); $('dkPw').value = ''; devWait('Deploy key installed on the server'); }
  catch (e) { devErr(e); }
}
async function devRm(id) { if (await sure('Remove this developer account? Projects keep the keys already in their .env.', 'Remove', 'Cancel', undefined, true)) { await call('dev_remove', {id}); delete DEVKEYS[id]; await refresh(); acctDraw(); } }
const otherAdd = el => menuAt(el, [{label: 'GitHub', run: () => S.gh ? addGh() : install('gh', el).then(ok => ok && acctDraw())},
  {label: 'Google', run: () => GACC === false ? install('gcloud', el).then(ok => ok && (GACC = null, acctDraw())) : gAdd()}, '-',
  ...Object.entries(DEVK).filter(([, k]) => !k.cloud).map(([kind, k]) => ({label: k.name, icon: k.ic, hint: k.hint || 'Developer account', run: () => devDlg(kind)})),
  {title: 'Cloud building'}, ...CLOUD().map(([kind, k]) => ({label: k.name, icon: k.ic, hint: k.hint, run: () => devDlg(kind)}))]);
// shows where an account is added: Accounts page, the section, the cursor opens its + menu, the fitting entries light up
const addAcct = async names => { folds['a-gh'] = true; await openSettings('ai');
  for (let i = 0; i < 60 && GACC === null; i++) await pwait(100); // the Google accounts arriving redraw the page: the menu would go with it
  await pwait(200); return guide([{at: '[data-f=a-gh] > summary .ib[title="Add an account"]', click: 1},
  {mark: () => [...document.querySelectorAll('.menu button')].filter(b => names.includes(b.querySelector('.grow')?.firstChild?.textContent.trim()))}]); };
async function gAdd() { toast('Finish signing in to Google in your browser…', 'info');
  try { await call('gcloud_login'); GACC = null; acctDraw(); } catch (e) { toast(String(e), 'err'); } }
/* First-run setup: one step per slide, sliding sideways, Next at the bottom right. Everything a session would otherwise
   ask for on the fly is asked here once. Shown once per computer (localStorage onb), only while there are no projects yet.
   Settings > Accounts opens it again: 'redo' (same steps, filled from before) or 'demo' (example data, nothing saved). */
let ONB = 0, ONOTE = null, OMODE = '', OPERM = false, OPG = [];
const odemo = () => OMODE === 'demo', onbDemo = () => toast('Demo: nothing is saved.', 'info');
// macOS: every OS prompt answered before Continue, so none interrupts the work later
// #586 the first project is required: Next waits until there is one
const onbGate = () => !odemo() && (HOST === 'macos' && OMODE !== 'proj' && ONB === 1 && !(ONOTE && OPERM) || OPG[ONB] === ONB_PROJ && !S.projects.length);
const ONB_PERM = () => `<h1>Permissions</h1><p class="dim">Asked now, so nothing pops up while you work.${HOST === 'macos' && !odemo() ? ' Answer each before you continue.' : ''}</p>
    <h3>Notifications</h3><div class="box">${optRow('Desktop notifications', 'When a question needs you or a limit pauses the work', ONOTE === 'granted'
      ? `<span class="pill">${icon('check')}Allowed</span>` : ONOTE ? `<span class="pill">Off</span>` : `<button class="btn primary" onclick="onbNotify()">Allow</button>`)}</div>
    ${HOST === 'macos' ? `<h3>Keychain and folders</h3><div class="box">${optRow('Keychain, Desktop, Documents, Downloads', 'Sign-in tokens live in the keychain; projects often live in these folders. Choose Always allow or OK.', OPERM
      ? `<span class="pill">${icon('check')}Done</span>` : `<button class="btn primary" onclick="onbPerms()">Allow</button>`)}</div>`
      : `<h3>Keychain</h3><p class="dim">Sign-ins are kept in your system keychain. If asked, choose Always allow.</p>`}`;
const ONB_NICK = () => `<h1>What should we call you?</h1><p class="dim">Optional. The nickname labels your own messages in the chat.</p>
    <input id="onick" style="width:100%" value="${esc(odemo() ? 'Alex' : S.you?.nick || (OMODE ? ghUsers?.[0] || '' : ''))}" placeholder="Nickname (default: your GitHub name)"${odemo() ? '' : ` onchange="call('set_you', {you: {...{nick: '', tags: [], prefs: ''}, ...S.you, nick: this.value}}).then(refresh)"`}>`;
/* #586 project setup wizard: the same pages in onboarding (right after the first project) and for every project added later
   (projWiz). They work on WIZP (the project just made), else the open project; saving goes through setM (redraws the wizard). */
let WIZP = '';
const wizP = () => P(WIZP) || P(mp) || S.projects[0];
const wizDemo = h => `<h1>${h}</h1><p class="dim">Set up here for your first project.</p>`;
const ONB_PROJ = () => { const p = !odemo() && S.projects.length && wizP(), b = (f, ic, l) => `<button class="btn" onclick="${odemo() ? 'onbDemo()' : `onbProj(${f})`}">${icon(ic)}${l}</button>`;
  return `<h1>${OMODE === 'proj' ? 'Your project' : 'Your first project'}</h1><p class="dim">Needed to go on. The next pages set it up.</p>
    ${p ? `<div class="box">${optRow(`<b>${esc(p.name)}</b>`, esc(p.path), `<span class="pill dim">${icon('check')}Ready</span>`)}</div>`
      : `<div class="box">${optRow('Local project', 'Only on this computer; publish it to GitHub any time', `<input id="onbName" value="My Project" style="width:170px" onkeydown="if(event.key==='Enter')onbLocal()">`)}</div>
    <div class="btnrow"><button class="btn primary" onclick="${odemo() ? 'onbDemo()' : 'onbLocal()'}">${icon('plus')}Create</button>${b('addProject', 'folder', 'Open folder')}${b('openClone', 'gh', 'Clone from GitHub')}</div>`}`; };
async function onbLocal() {
  try { const p = await call('new_local', {name: $('onbName')?.value.trim() || 'My Project'}); await refresh(); WIZP = mp = p.id; await openProject(p.id); onbGo(1); }
  catch (e) { toast(String(e), 'err'); }
}
const PW_AI = () => { if (odemo() || !wizP()) return wizDemo('Which AI works on it'); const p = wizP(); mp = p.id;
  return `<h1>Which AI works on ${esc(p.name)}</h1><p class="dim">Switch on one or more. Several of the same group take over from each other in order when one runs out.</p>
    <div class="idcards">${aiCards(p).join('')}<button class="btn" onclick="addAcctDlg()">${icon('plus')}Add AI account</button></div>`; };
const PW_MAIN = () => { if (odemo() || !wizP()) return wizDemo('Main AI'); const p = wizP(), a = S.accounts.find(x => x.id === p.account), m = p.model || '';
  const opt = (l, v) => l.map(([k, t]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('');
  return `<h1>Main AI</h1><p class="dim">What ${esc(p.name)}'s own agent thinks with. Helper agents can use others (next page).</p>
    <div class="box">${a && (a.model || prov(a) !== PROVS.claude) ? optRow('Model', 'Set by the account', `<b>${esc(ownModel(p) || prov(a).l)}</b>`)
      : optRow('Model', '', `<select onchange="setM({model: this.value})">${opt(mList().map(([k, t]) => [k, t]), m)}</select>`)
      + optRow('Effort', 'Higher thinks longer and uses more of your limits', `<select onchange="setM({effort: this.value})">${opt(effOf(m).map(k => [k, EFFORTS[k] || k]), p.effort || '')}</select>`)}</div>`; };
const PW_AGENTS = () => { if (odemo() || !wizP()) return wizDemo('Agents'); const p = wizP();
  return `<h1>Agents</h1><p class="dim">Helpers ${esc(p.name)}'s agent hands work to, and the AI each one uses. For this project only.</p>${projAgents(p)}`; };
const PW_BUILD = () => { if (odemo() || !wizP()) return wizDemo('Build and run'); const p = wizP();
  if (BAI[p.id] == null && !p.build.build && !p.build.run) buildAi(p.id);
  return `<h1>Build and run</h1><p class="dim">The AI reads ${esc(p.name)}'s files for these. Change anything that looks wrong.</p>${buildRows(p)}`; };
// #604 which of your usual setups is this: #603 answers pre-filled, one change allowed; "Use this setup" copies the result into the project (services, host, DNS, platforms, saved logins' keys)
const WIZS = {}; // pid → draft answers (the project keeps its own copy once applied)
const wizH = p => WIZS[p.id] ||= {...hab(), makes: [...(hab().makes || [])], release: [...(hab().release || [])], applied: 0};
const wizSet = ch => { Object.assign(wizH(wizP()), ch, {applied: 0}); onbDraw(); };
const wizTog = (k, v, on) => { const a = wizH(wizP())[k] || []; wizSet({[k]: on ? [...new Set([...a, v])] : a.filter(x => x !== v)}); };
const wizSum = h => { const m = (h.makes || []).map(k => HMAKE[k]).filter(Boolean), w = (h.makes || []).includes('websites');
  return [m.join(', '), w && h.web && h.web !== 'none' ? 'on ' + HWEB[h.web].replace(/^A /, 'a ') : '', w && h.domains === 'cloudflare' ? 'DNS on Cloudflare' : '', habApps(h) && (h.release || []).length ? 'for ' + h.release.map(tgtName).join(', ') : ''].filter(Boolean).join(', ') || 'Nothing picked'; };
async function wizApply() { const p = wizP(), h = wizH(p), web = (h.makes || []).includes('websites'), sv = [], ch = {};
  if (web && h.web && h.web !== 'none') { sv.push('website'); ch.site = {...siteOf(p), host: h.web, dns: h.domains === 'cloudflare' ? 'cloudflare' : h.domains === 'other' ? 'manual' : siteOf(p).dns}; }
  if (web && h.domains === 'cloudflare') sv.push('dns');
  if (habApps(h)) { ch.targets = h.release || []; if ((h.release || []).some(x => x === 'ios' || x === 'macos')) sv.push('appstore'); if ((h.release || []).includes('android')) sv.push('play'); }
  try { await call('update_project', {pid: p.id, changes: {...ch, services: [...new Set([...svcOf(p), ...sv])]}}); await refresh();
    for (const [k] of habNeeds(h)) { const d = k !== 'gh' && (S.devs || []).find(x => x.kind === k); if (d) await devUseIn(p.id, d.id); }
    h.applied = 1; onbDraw(); } catch (e) { toast(String(e), 'err'); } }
const PW_SETUP = () => { if (odemo() || !wizP()) return wizDemo('Your usual setup'); const p = wizP(), h = wizH(p), n = habNeeds(h).filter(([k]) => k !== 'gh'), miss = n.filter(([k]) => !(S.devs || []).some(d => d.kind === k));
  return `<h1>Is this one of your usual setups?</h1><p class="dim">${esc(p.name)}: <b>${esc(wizSum(h))}</b>. Change what is different, then use it. ${esc(p.name)} keeps its own copy: Settings changes later don't alter it.</p>${habitsHtml(h, 'wizSet', 'wizTog')}
    <div class="btnrow"><button class="btn primary" onclick="wizApply()"${h.applied ? ' disabled' : ''}>${icon('check')}${h.applied ? 'Applied' : 'Use this setup'}</button></div>
    ${h.applied ? `<p class="hint">Services added: ${esc(svcOf(P(p.id)).map(i => SERVICES[i].name).join(', ') || 'none')}.${miss.length ? ` Still to sign in (Settings > Accounts): ${esc(miss.map(([k]) => DEVK[k].name).join(', '))}.` : ''}</p>` : ''}`; };
const PW = [PW_AI, PW_MAIN, PW_AGENTS, PW_SETUP, PW_BUILD];
const PW_DONE = () => `${icon('check').replace('class="i"', 'class="i ologo"')}<h1>${esc(wizP()?.name || 'Project')} is set up</h1><p class="dim">Next you pick what Pubbi may use in it. All of this stays under Settings > Projects.</p>`;
function projWiz(pid) { WIZP = mp = pid; onbOpen('proj', [ONB_PROJ, ...PW, PW_DONE]); }
// #586 agents for one project: switch + AI per role (Pubbi's own roles until a session has listed the CLI's agents)
const agOffOf = p => p.agents_off ?? (SET?.off || []).filter(i => i.startsWith('agent:')).map(i => i.slice(6));
const agListed = () => { const l = (CCAG || []).filter(a => !AGHIDE.test(a.name)); return l.length ? l : ['apprentice', 'mentor', 'master'].map(k => ({name: 'clauracle:' + k})); };
function projAgents(p) {
  if (!AGENTS || !SET) { projAgents.p ||= Promise.all([AGENTS || call('agents'), SET || call('settings')]).then(([a, s]) => { AGENTS = a; SET = s; projAgents.p = null; $('onb') ? onbDraw() : page === 'projects' && $('dlg').open && openSettings('projects'); }); return skel(60, 'b100', 60); }
  const off = agOffOf(p);
  return `<div class="box">${optRow(`<span class="row" style="gap:8px">${face('The Manager', 24)}<b>The Manager</b></span>`, QUOTE['The Manager'], agPickCard('manager', p.id))}`
    + agRows(agListed(), g => { const a = g[0], names = esc(JSON.stringify(g.map(x => x.name)));
      return optRow(`<span class="row" style="gap:8px">${face(a.name, 24)}<b>${esc(roleOf(a))}</b></span>`, esc(QUOTE[roleOf(a)] || agBrief(g.find(x => x.description)?.description)),
        agModelBtn(g, p.id) + sw(g.some(x => !off.includes(x.name)), `agentsSetP('${p.id}', ${names}, this.checked)`)); }) + '</div>'; }
async function agentsSetP(pid, names, on) { const o = new Set(agOffOf(P(pid))); names.forEach(n => on ? o.delete(n) : o.add(n));
  await call('update_project', {pid, changes: {agents_off: [...o]}}); await refresh(); agRedraw(); }
// #586 build steps by AI (build_ai reads the project's files); BAI[pid] = 'busy' | {t: message, err}
const BAI = {};
function buildRows(p) { const s = BAI[p.id], busy = s === 'busy';
  return (busy ? `<div class="box">${skel(70, 50, 60)}</div><p class="hint">Reading the project…</p>`
    : `<div class="grid2" style="margin-top:0">${[['build', 'Build', 'npm run build'], ['run', 'Run', 'npm run dev'], ['deploy', 'Deploy', 'npm run deploy'], ['local', 'Local build', 'Same as Build']]
      .map(([k, l, ph]) => `<span>${l}</span><input class="mono" value="${esc(p.build[k] || '')}" placeholder="${ph}" onchange="call('update_project', {pid: '${p.id}', changes: {build: {...P('${p.id}').build, ${k}: this.value}}}).then(refresh)">`).join('')}</div>`
      + (s?.t ? `<p class="${s.err ? 'err' : 'hint'}">${esc(s.t)}</p>` : ''))
    + `<div class="btnrow"><button class="btn" onclick="buildAi('${p.id}', 1)"${busy ? ' disabled' : ''}>${icon('sparkle')}${s ? 'Detect again' : 'Detect'} with AI</button></div>`; }
async function buildAi(pid, force) { if (BAI[pid] === 'busy') return; BAI[pid] = 'busy';
  const redraw = () => { $('onb') ? onbDraw() : page === 'projects' && $('dlg').open && openSettings('projects'); if (tab === 'build' && pid === cur) drawRight(); };
  setTimeout(redraw);
  try { const g = await call('build_ai', {pid}), o = P(pid).build, ks = ['build', 'run', 'deploy', 'local'];
    const add = Object.fromEntries(ks.filter(k => g[k] && (force || !o[k])).map(k => [k, g[k]]));
    if (Object.keys(add).length) await call('update_project', {pid, changes: {build: {...o, ...add}}});
    BAI[pid] = ks.some(k => g[k]) ? {} : {t: 'Nothing to build yet. Detect again once the project has files, or type the commands in.'}; }
  catch (e) { BAI[pid] = {t: String(e), err: 1}; }
  await refresh(); redraw(); }
// #603 habits: what the user makes and where it goes. App-wide (config.habits), plain questions, no AI; Settings > Accounts keeps them editable, #604 pre-fills a new project's wizard
const HABD = {makes: ['websites', 'apps'], web: 'directadmin', domains: 'cloudflare', release: ['windows', 'android']}; // demo answers
const hab = () => odemo() ? HABD : S.habits || {};
const HMAKE = {websites: 'Websites', apps: 'Apps', games: 'Games', tools: 'Tools and scripts'};
const HWEB = {directadmin: 'A web hotel with DirectAdmin', cpanel: 'A web hotel with cPanel', ssh: 'My own server', ghpages: 'GitHub Pages', netlify: 'Netlify', vercel: 'Vercel', none: 'Nowhere yet'};
const HDOM = {cloudflare: 'Cloudflare', other: 'Another company', none: 'I have no domain yet'};
async function habSet(ch) { if (odemo()) { Object.assign(HABD, ch); return onbDraw(); }
  await call('set_habits', {habits: {...hab(), ...ch}}); await refresh(); $('onb') || inPart() ? onbDraw() : reloadSettings(); }
const habTog = (k, v, on) => { const a = hab()[k] || []; return habSet({[k]: on ? [...new Set([...a, v])] : a.filter(x => x !== v)}); };
const habApps = h => (h.makes || []).some(x => x === 'apps' || x === 'games');
function habitsHtml(h = hab(), set = 'habSet', tog = 'habTog') { const m = h.makes || [];
  return `<h3>What do you usually make?</h3><div class="box">${Object.entries(HMAKE).map(([k, l]) => optRow(l, '', sw(m.includes(k), `${tog}('makes', '${k}', this.checked)`))).join('')}</div>`
    + (m.includes('websites') ? field('Where do your websites usually live?', `<select onchange="${set}({web: this.value})">${options({'': 'Pick…', ...HWEB}, h.web || '')}</select>`)
      + field('Who handles your domains?', `<select onchange="${set}({domains: this.value})">${options({'': 'Pick…', ...HDOM}, h.domains || '')}</select>`) : '')
    + (habApps(h) ? `<h3>Where do you release apps?</h3><div class="box">${TGT.flatMap(g => g[2]).map(([id, , n, d]) => optRow(n, d, sw((h.release || []).includes(id), `${tog}('release', '${id}', this.checked)`))).join('')}</div>` : ''); }
// accounts these answers need: [DEVK kind | 'gh', why]
function habNeeds(h = hab()) { const r = h.release || [], web = (h.makes || []).includes('websites'), n = [];
  if (web && h.web === 'directadmin') n.push(['directadmin', 'Your web hotel']);
  if (web && h.web === 'vercel') n.push(['vercel', 'Hosting']);
  if (web && h.web === 'ghpages') n.push(['gh', 'GitHub Pages']);
  if (web && h.domains === 'cloudflare') n.push(['cloudflare', 'Your domains']);
  if (habApps(h) && (r.includes('ios') || r.includes('macos'))) n.push(['apple', 'App Store and signing']);
  if (habApps(h) && r.includes('android')) n.push(['play', 'Google Play']);
  return n; }
const ONB_HAB = () => `<h1>How do you work?</h1><p class="dim">These pick the accounts to set up and pre-fill new projects. Change them later in Settings > Accounts.</p>${habitsHtml()}`;
const ONB_NEED = () => { const n = habNeeds(), h = hab(), web = (h.makes || []).includes('websites');
  const card = ([k, why]) => { const have = k === 'gh' ? [...new Set(ghUsers || [])].map(ghCard) : odemo() ? [acard(DEVK[k]?.ic || 'gh', DEVK[k]?.name || 'GitHub', 'Example')] : (S.devs || []).filter(d => d.kind === k).map(devCard);
    return `<h3>${esc(k === 'gh' ? 'GitHub' : DEVK[k].name)} <span class="pill dim">${esc(why)}</span></h3><div class="idcards">${have.join('')}<button class="btn" onclick="${odemo() ? 'onbDemo()' : k === 'gh' ? 'otherAdd(this)' : `devDlg('${k}')`}">${icon('plus')}${have.length ? 'Add another' : 'Add'}</button></div>`; };
  const ssh = web && ['cpanel', 'ssh', 'netlify'].includes(h.web) ? `<p class="hint">${h.web === 'netlify' ? 'Netlify takes a token per project: its Services in Settings > Projects walk you through it.' : 'A server login uses an SSH key made per project: its Services in Settings > Projects walk you through it.'}</p>` : '';
  return `<h1>Accounts you need</h1><p class="dim">Only what your answers call for. Skip anything for now: Settings > Accounts adds them later.</p>`
    + (n.length ? n.map(card).join('') : '<div class="box"><p class="dim">Nothing more to add. Add your answers on the previous page and the matching accounts show up here.</p></div>') + ssh; };
const ONBS = [
  () => `${icon('logo').replace('class="i"', 'class="i ologo"')}<h1>${odemo() ? 'Onboarding demo' : 'Welcome to Pubbi'}</h1><p class="dim">${odemo() ? 'Example data in every step. Click around and press Next any time: nothing you do here is saved.'
    : 'Build websites, software and games with Claude Code and GitHub. A few steps and you are ready; you can change all of it later in Settings.'}</p>`,
  ...(HOST === 'macos' ? [ONB_PERM, ONB_NICK] : [ONB_NICK, ONB_PERM]),
  () => `<h1>Your accounts</h1><p class="dim">Sign in once here. Each project then picks which of these it uses.</p>
    <h3>AI accounts <span class="pill">Required</span></h3><div class="idcards">${odemo() ? acard('claude', 'Claude', 'Personal') + acard('claude', 'Claude', 'Work')
      : S.accounts.map(a => acard(prov(a).i, prov(a).l, a.nick)).join('')}<button class="btn" onclick="${odemo() ? 'onbDemo()' : 'addAcctDlg()'}">${icon('plus')}Add AI account</button></div>
    <h3>Other accounts <span class="pill">GitHub recommended</span></h3><div class="idcards">${odemo() ? acard('gh', 'GitHub', '@octocat') + acard('google', 'Google', 'alex@example.com')
      : otherCards()}<button class="btn" onclick="${odemo() ? 'onbDemo()' : 'otherAdd(this)'}">${icon('plus')}GitHub, Google…</button></div><p id="ghMsg" class="hint"></p>`,
  ONB_HAB, ONB_NEED, ONB_PROJ, ...PW,
  () => `${icon('check').replace('class="i"', 'class="i ologo"')}<h1>${odemo() ? 'End of the demo' : "You're set"}</h1><p class="dim">${odemo() ? 'That was every step. Redo onboarding in Settings > Accounts sets things up for real.'
    : 'Next you pick what Pubbi may use in your project. Accounts, agents and build settings stay under Settings.'}</p>`];
function onbOpen(mode = '', pages = ONBS) {
  if ($('onb')) return;
  if ($('dlg').open) closeDlg();
  ONB = mode === 'proj' ? 1 : 0; OMODE = mode; OPERM = false; ONOTE = null; OPG = pages; if (mode !== 'proj') WIZP = '';
  document.body.insertAdjacentHTML('beforeend', `<div id="onb"><div class="otrack"></div><div class="obar"><button class="btn ghost" id="oskip" onclick="onbEnd()">${mode === 'demo' ? 'End demo' : mode === 'proj' ? 'Skip' : mode ? 'Close' : 'Skip setup'}</button>
    ${mode === 'demo' ? '<span class="pill">Demo, nothing is saved</span>' : ''}<span class="grow"></span><span class="odots"></span><span class="grow"></span><button class="btn ghost" id="oback" onclick="onbGo(-1)">Back</button><button class="btn primary" id="onext" onclick="onbGo(1)"></button></div></div>`);
  if (!SET) call('settings').then(x => { SET ||= x; ghUsers = SET.gh_users; onbDraw(); }).catch(() => {});
  if (mode !== 'demo' && mode !== 'proj') T.notification?.isPermissionGranted?.().then(ok => { ONOTE = ok ? 'granted' : null; onbDraw(); }).catch(() => {});
  $('onb').classList.add('typing'); onbDraw(); // he starts to speak; after a click he never makes you wait
  setTimeout(() => { $('onb')?.classList.remove('typing'); const s = document.querySelector('#onb .osay'); if (s) botOutline(s); }, 300);
}
function onbDraw() {
  const o = $('onb'); if (!o) return partsDraw(); // the same controls inside the chat
  const w = $('wbar'); o.style.top = (w && !w.hidden ? w.offsetHeight : 0) + 'px'; // the own title bar stays usable
  // a conversation: steps done so far (one line each), then Pubbi says the current one above its controls
  const pg = OPG.map(f => pageSplit(f())), c = pg[ONB], tr = o.querySelector('.otrack'), same = tr._n === ONB, top = tr.scrollTop; tr._n = ONB;
  if (!same) BOTTOLD = Date.now();
  tr.innerHTML = `<div class="ocol${same ? '' : ' new'}">${pg.slice(1, ONB).map((x, i) => `<button class="opast" onclick="ONB = ${i + 1}; onbDraw()">${icon('check')}<span class="grow">${x.t}</span><span class="dim">Change</span></button>`).join('')}
    <div class="obot"><svg id="onbbot" viewBox="-30 -44 300 260" aria-hidden="true"></svg><div class="osay botbub"><svg class="botshape" aria-hidden="true"><path/></svg><div><b>${c.t}</b>${c.p ? `<p>${c.p}</p>` : ''}</div>${botDots}</div></div>
    ${c.rest ? `<div class="ocard">${c.rest}</div>` : ''}</div>`;
  tr.scrollTop = same ? top : tr.querySelector('.obot').offsetTop - 80; botOutline(tr.querySelector('.osay')); botTick(); botDraw(performance.now() / 1e3);
  o.querySelector('.odots').innerHTML = OPG.map((_, i) => `<i class="${i === ONB ? 'on' : ''}"></i>`).join('');
  const pj = OPG.indexOf(ONB_PROJ); // first run: no way past the project step without a project
  $('oback').hidden = ONB <= (OMODE === 'proj' ? 1 : 0); $('oskip').hidden = ONB === OPG.length - 1 || !odemo() && OMODE !== 'proj' && !S.projects.length && pj > -1 && ONB >= pj;
  $('onext').textContent = ONB < OPG.length - 1 ? 'Next' : odemo() ? 'End demo' : OMODE === 'proj' || WIZP ? 'Pick connections' : 'Finish onboarding!';
  $('onext').disabled = onbGate();
}
const onbGo = d => { if (d > 0 && onbGate()) return; if (ONB + d >= OPG.length) return onbEnd(); ONB = Math.max(0, ONB + d); onbDraw(); };
// a project set up here (made in onboarding, or the add flow's wizard) goes on to its connections
function onbEnd() { if (!odemo() && OMODE !== 'proj') try { localStorage.onb = 1; } catch {}
  const p = !odemo() && P(WIZP); WIZP = ''; OMODE = ''; $('onb')?.remove(); if (p) askConn(p); }
// Open folder / Clone from onboarding: the add flow runs its own wizard
function onbProj(f) { WIZP = ''; onbEnd(); f(); }
async function onbNotify() {
  if (odemo()) { ONOTE = 'granted'; return onbDraw(); }
  ONOTE = await (T.notification?.requestPermission?.() ?? Promise.resolve('granted')).catch(() => 'denied');
  if (ONOTE === 'granted') call('test_notify'); else toast('Notifications are off. Turn them on for Pubbi in your system settings.', 'info');
  onbDraw();
}
// a refused prompt still counts as answered: the gate waits for an answer, not a yes
async function onbPerms() { await call('os_perms').catch(() => false); OPERM = true; onbDraw(); }
// Appearance: per computer (localStorage), applied before anything draws
const ACCENTS = {Pubbi: ['#c93f74', '#f66994'], Mono: ['#000000', '#ffffff'], Indigo:['#4f5bd5', '#8b93ff'], Blue: ['#2563eb', '#6ea8fe'], Teal: ['#0f8b80', '#3cc9b9'], Green: ['#2b8a3e', '#69db7c'],
  Orange: ['#c8613f', '#e8916f'], Pink: ['#c2255c', '#f783ac'], Graphite: ['#4a4a50', '#b8b8c0']};
let LOOK = {theme: 'system', accent: 'Pubbi', tint: '', tintPct: 30, corners: 'soft', font: 'sans-serif', scale: 110, glass: true, motion: true, bot: true};
// the stylesheet's surface colours per theme (light, dark), the base the tint mixes into; keep in sync with :root
const SURF = [{'--bg': '#faf2e5', '--side': '#f4eadb', '--card': '#fffdf8', '--line': '#e6dccb', '--line2': '#d6cab6', '--hover': '#f1e7d6', '--code': '#f4ebdd', '--text': '#1a1a1a', '--dim': '#6d6460', '--faint': '#a39a92'},
  {'--bg': '#1c1920', '--side': '#211d25', '--card': '#26222b', '--line': '#3a3440', '--line2': '#4a4350', '--hover': '#2f2a35', '--code': '#211d25', '--text': '#f3ece2', '--dim': '#b5aba2', '--faint': '#7d746e'}];
const MONO = [{'--bg': '#fff', '--side': '#fff', '--card': '#fff', '--line': '#bbb', '--line2': '#000', '--hover': '#e8e8e8', '--code': '#f2f2f2', '--text': '#000', '--dim': '#222', '--faint': '#555'},
  {'--bg': '#000', '--side': '#000', '--card': '#000', '--line': '#444', '--line2': '#fff', '--hover': '#1c1c1c', '--code': '#0d0d0d', '--text': '#fff', '--dim': '#ddd', '--faint': '#aaa'}];
// tint weight per colour: dark theme = contrast-like (darks stay dark, lines + text take the colour); light = surfaces
const TINT_W = [{'--text': .25, '--dim': .4, '--faint': .5},
  {'--bg': .3, '--side': .35, '--code': .3, '--card': .5, '--hover': .6, '--line': 1.1, '--line2': 1.3, '--text': 1.2, '--dim': 1.4, '--faint': 1.3}];
// presets (LOOKS) = theme + accent + tint only (scale/glass/motion stay per computer); user's own in localStorage.presets
const PRESET_KEYS = ['theme', 'accent', 'tint', 'tintPct', 'corners', 'font'];
const PRE_DEF = {corners: 'soft', font: 'sans-serif'}; // key missing in a preset → this
const LOOKS = {Default: {theme: 'system', accent: 'Pubbi', tint: '', tintPct: 30, corners: 'soft'},
  'Classic Claude': {theme: 'system', accent: 'Orange', tint: 'Orange', tintPct: 25, corners: 'soft', font: 'serif'},
  'The Matrix': {theme: 'dark', accent: 'Mono', tint: 'Green', tintPct: 100, corners: 'square', font: 'monospace'},
  Paper: {theme: 'light', accent: 'Mono', tint: '', tintPct: 30, corners: 'square'}, Midnight: {theme: 'dark', accent: 'Indigo', tint: 'Indigo', tintPct: 60, corners: 'soft'},
  Synthwave: {theme: 'dark', accent: 'Pink', tint: 'Indigo', tintPct: 80, corners: 'round'}, Ember: {theme: 'dark', accent: 'Orange', tint: 'Orange', tintPct: 45, corners: 'soft'},
  Seaside: {theme: 'light', accent: 'Teal', tint: 'Blue', tintPct: 35, corners: 'round'}};
let MYPRE = {}; try { MYPRE = JSON.parse(localStorage.presets || '{}'); } catch {}
const savePre = () => { try { localStorage.presets = JSON.stringify(MYPRE); } catch {} };
const preMatch = () => Object.entries({...LOOKS, ...MYPRE}).find(([, v]) => PRESET_KEYS.every(k => (k === 'tintPct' && !v.tint) || (v[k] ?? PRE_DEF[k] ?? '') === (LOOK[k] ?? '')))?.[0]; // no tint → amount irrelevant
function presetItems() {
  const m = preMatch(), item = ([n, v]) => ({check: m === n, label: n, run: () => setLook({...PRE_DEF, ...v, preset: n})});
  const mine = Object.entries(MYPRE).map(([n, v]) => ({...item([n, v]), acts: [{icon: 'x', tip: 'Delete', items: [{label: `Delete ${n}`, run: () => { delete MYPRE[n]; savePre(); inPart() ? partsDraw() : openSettings('look'); }}]}]}));
  return [{title: 'Presets'}, ...Object.entries(LOOKS).map(item), ...(mine.length ? ['-', {title: 'Yours'}, ...mine] : []),
    ...(!m && MYPRE[LOOK.preset] ? ['-', {icon: 'plus', label: 'Save as new preset…', run: presetSave}] : [])];
}
function presetSave(name) {
  if (typeof name === 'string') { MYPRE[name] = Object.fromEntries(PRESET_KEYS.map(k => [k, LOOK[k]])); savePre(); return setLook({preset: name}); }
  dlg(`<h2>Save preset</h2><input id="preName" style="width:100%" placeholder="Name" onkeydown="if(event.key==='Enter')preOk()">
    <p id="preMsg" class="err" style="font-size:var(--fs)"></p><div class="btns"><button class="btn ghost" onclick="closeDlg()">Cancel</button><button class="btn primary" onclick="preOk()">Save</button></div>`);
  $('preName').focus();
}
function preOk() { const n = $('preName').value.trim();
  if (!n || LOOKS[n]) return $('preMsg').textContent = n ? 'That name is a built-in preset' : 'Give it a name';
  closeDlg(); presetSave(n); }
const TINT_MAX = 40; // ponytail: 40% real mix at the slider's 100%; raise if people want louder tints
try { Object.assign(LOOK, JSON.parse(localStorage.look || '{}')); } catch {}
if ((LOOK.v || 0) < 2) { Object.assign(LOOK, {v: 2, accent: 'Pubbi', tint: '', font: 'sans-serif', corners: 'soft', preset: 'Default'}); try { localStorage.look = JSON.stringify(LOOK); } catch {} } // the new look, once
const darkMq = matchMedia('(prefers-color-scheme: dark)');
function applyLook() {
  const h = document.documentElement, dark = LOOK.theme === 'dark' || (LOOK.theme === 'system' && darkMq.matches);
  h.dataset.theme = dark ? 'dark' : 'light';
  const a = ACCENTS[LOOK.accent]?.[dark ? 1 : 0];
  for (const [k, v] of Object.entries(LOOK.accent === 'Pubbi' || !a ? {} : {'--accent': a, '--accent2': `color-mix(in srgb, ${a} 85%, ${dark ? '#fff' : '#000'})`,
    '--soft': `color-mix(in srgb, ${a} ${dark ? 22 : 10}%, var(--bg))`})) h.style.setProperty(k, v);
  if (LOOK.accent === 'Pubbi') ['--accent', '--accent2', '--soft'].forEach(k => h.style.removeProperty(k));
  const mono = LOOK.accent === 'Mono'; h.classList.toggle('mono', mono);
  ['square', 'round'].forEach(c => h.classList.toggle('c-' + c, LOOK.corners === c));
  h.classList.toggle('f-serif', LOOK.font === 'serif'); h.classList.toggle('f-mono', LOOK.font === 'monospace');
  // theme tint: surfaces mixed with a colour; slider 100% = TINT_MAX real mix, so text stays readable
  const t = ACCENTS[LOOK.tint]?.[dark ? 1 : 0], m = (LOOK.tintPct ?? 30) * TINT_MAX / 100;
  for (const [k, base] of Object.entries((mono ? MONO : SURF)[dark ? 1 : 0])) t && m ? h.style.setProperty(k, `color-mix(in srgb, ${t} ${Math.min(90, m * (TINT_W[dark ? 1 : 0][k] ?? 1))}%, ${base})`) : h.style.removeProperty(k);
  // fixed-colour parts (terminal cards, terminal view) read these
  if (t && m) { h.style.setProperty('--tint', t); h.style.setProperty('--tintm', m * .6 + '%'); } else ['--tint', '--tintm'].forEach(k => h.style.removeProperty(k));
  h.classList.toggle('noglass', !LOOK.glass); h.classList.toggle('nomotion', !LOOK.motion);
  zoom(LOOK.scale);
  const tb = $('themeBtn'); if (tb) { tb.innerHTML = icon(dark ? 'sun' : 'moon'); tb.dataset.tip = dark ? 'Light mode' : 'Dark mode'; }
}
// header switch: the opposite of what shows now (leaves "follow the system")
function themeFlip() { LOOK.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; try { localStorage.look = JSON.stringify(LOOK); } catch {} applyLook(); bubsDraw(); if ($('dlg')?.open && page === 'look') openSettings('look'); }
// on top of the OS display scaling (CSS px are already DPI-independent), so 110% looks the same on any screen
const zoom = pct => call('set_zoom', {scale: pct / 100}).catch(() => {});
function setLook(c) { Object.assign(LOOK, c); try { localStorage.look = JSON.stringify(LOOK); } catch {} applyLook(); bubsDraw(); inPart() ? partsDraw() : openSettings('look'); }
darkMq.addEventListener('change', applyLook);
const choice = (key, opts) => `<span class="seg">${opts.map(o => `<button class="${LOOK[key] === o ? 'on' : ''}" onclick="setLook({${key}:'${o}'})">${o[0].toUpperCase() + o.slice(1)}</button>`).join('')}</span>`;
function lookPage() {
  const dk = document.documentElement.dataset.theme === 'dark' ? 1 : 0, pm = preMatch(), mine = !pm && MYPRE[LOOK.preset];
  return sec('Look', `<div class="box">${optRow('Theme', '', choice('theme', ['system', 'light', 'dark']))}
    ${optRow('Preset', 'Theme, accent, tint, corners and font together', `<span class="row" style="gap:6px">${pm ? '' : `<button class="btn sm" onclick="presetSave(${mine ? 'LOOK.preset' : ''})">${mine ? `Update ${esc(LOOK.preset)}` : 'Save as preset'}</button>`}
      <button class="selbtn" onclick="menuAt(this, presetItems())">${esc(pm || 'Custom')}</button></span>`)}
    ${optRow('Corners', '', choice('corners', ['square', 'soft', 'round']))}
    ${optRow('Font', '', choice('font', ['sans-serif', 'serif', 'monospace']))}
    ${optRow('Accent', LOOK.accent === 'Mono' ? 'Mono: pure black and white, high contrast' : esc(LOOK.accent || 'Pubbi'), `<span class="row" style="gap:8px">${Object.entries(ACCENTS).map(([n, c]) => `<button class="swatch ${LOOK.accent === n ? 'on' : ''}" title="${n}" style="background:${c[dk]}" onclick="setLook({accent:'${n}'})"></button>`).join('')}</span>`)}
    ${optRow('Theme tint', 'Colours the whole app a little', `<span style="display:flex;flex-direction:column;gap:8px"><span class="row" style="gap:8px"><button class="swatch ${!LOOK.tint ? 'on' : ''}" title="None" style="background:var(--bg);display:grid;place-items:center;color:var(--faint)" onclick="setLook({tint:''})">${icon('x')}</button>${Object.entries(ACCENTS).filter(([n]) => n !== 'Mono').map(([n, c]) => `<button class="swatch ${LOOK.tint === n ? 'on' : ''}" title="${n}" style="background:${c[dk]}" onclick="setLook({tint:'${n}'})"></button>`).join('')}</span>
      ${LOOK.tint ? `<span class="row" style="gap:8px"><input type="range" min="5" max="100" step="5" value="${LOOK.tintPct}" style="flex:1;padding:0;border:0;background:none" title="Amount"
        oninput="LOOK.tintPct=+this.value; this.nextElementSibling.textContent=this.value+'%'; applyLook()" onchange="setLook({tintPct:+this.value})"><b style="width:40px;text-align:right">${LOOK.tintPct}%</b></span>` : ''}</span>`)}
    ${optRow('UI scale', 'Scales text and everything else together, on top of Windows display scaling',
      `<span class="row" style="gap:10px"><input type="range" min="80" max="150" step="5" value="${LOOK.scale}" style="width:160px;padding:0;border:0;background:none"
        oninput="this.nextElementSibling.textContent=this.value+'%'" onchange="setLook({scale:+this.value})"><b style="width:40px">${LOOK.scale}%</b>
        <button class="btn sm" onclick="setLook({scale:100})">Reset</button></span>`)}</div>`)
    + sec('Pubbi', `<div class="box">${optRow('Show in the chat', 'Says what is going on and gives the notifications. Off brings back the Working pill and pop-up messages', sw(LOOK.bot !== false, 'setLook({bot:this.checked})'))}</div>`)
    + sec('Performance', `<div class="box">${optRow('Frosted glass', 'Blur behind menus and dialogs. Off is lighter to draw', sw(LOOK.glass, 'setLook({glass:this.checked})'))}
    ${optRow('Animations', 'Shimmer, pulses and fades', sw(LOOK.motion, 'setLook({motion:this.checked})'))}</div>`);
}
function notifyPage() {
  const n = S.notify;
  return sec('Desktop' + infoI('When questions need you in auto mode, or the loop pauses at a limit.'), `<div class="box">${optRow('Desktop notifications', '', sw(n.desktop, 'saveNotify({desktop:this.checked})'))}</div>`)
    + sec('Phone' + infoI('Install the free ntfy app (ntfy.sh) and subscribe to this topic. Anyone who knows the topic can read the pushes.'), `<div class="row"><input id="topic" class="grow sel mono" value="${esc(n.ntfy)}" placeholder="Off" onchange="saveNotify({ntfy:this.value.trim()})">
      <button class="btn sm" onclick="$('topic').value='clauracle-'+crypto.randomUUID().slice(0,13); saveNotify({ntfy:$('topic').value})">Generate</button>
      <button class="btn sm" onclick="call('test_notify')">${icon('bell')}Send a test</button></div>
      <p class="hint">Get the app at <a href="#" data-url="https://ntfy.sh" style="color:var(--accent)">ntfy.sh</a>.</p>`)
    + sec('Updates', `<div class="box">${optRow('Check for updates', (APPVER ? `You have ${APPVER}. ` : '') + (S.update_at ? `Last checked ${gago(S.update_at * 1e3)}` : 'Not checked yet'),
      `<span class="row" style="gap:6px"><span class="seg">${[[0, 'Never'], [24, 'Every 24h'], [168, 'Weekly'], [720, 'Monthly']].map(([h, t]) => `<button class="${S.update_every === h ? 'on' : ''}" onclick="call('set_update_every', {hours: ${h}}).then(refresh).then(() => inPart() ? partsDraw() : openSettings())">${t}</button>`).join('')}</span>
      <button class="btn sm" onclick="this.disabled = true; checkUpdate(true).then(() => inPart() ? partsDraw() : openSettings())">Check now</button></span>`)}</div>`);
}
const saveNotify = c => call('set_notify', {notify: {...S.notify, ...c}}).then(refresh);
// Claude Code settings files (user / project / project-local): permissions lists, defaultMode, env; raw JSON fallback.
// ponytail: whole-file write after a fresh read per edit; a CLI write in between the read and the click is lost (rare).
// #29: opened per AI account from Accounts (modal in dlg2); scope account:<id> = ~/.clauracle/account-<id>.json, layered via --settings
let CS = {scope: 'user'};
function csAcct(id) {
  const d = $('dlg2'), a = S.accounts.find(x => x.id === id);
  d.innerHTML = `<div class="small-dlg" style="width:min(640px,92vw)"><h2>Advanced AI settings: ${esc(a.nick)}</h2>
    <div id="csBody">${skel(40, 'b100', 'b100', 'b100', 'b100')}</div><div class="btns"><button class="btn ghost" onclick="$('dlg2').close()">Close</button></div></div>`;
  dlgShell(d.firstElementChild); d.showModal(); CS = {scope: 'account:' + id, acct: id}; csLoad();
}
async function csLoad(scope = CS.scope) {
  if ((scope === 'project' || scope === 'local') && !cur) scope = 'account:' + CS.acct;
  const acct = CS.acct, a = S.accounts.find(x => x.id === acct);
  CS = {scope, acct, ...await call('claude_settings', {scope, pid: cur || ''})};
  const j = CS.json, perm = j?.permissions || {}, el = $('csBody'); if (!el) return;
  const sc = {['account:' + acct]: `${a?.nick || acct} only (Pubbi sessions on this account)`, user: 'Every account (+ plain claude in a terminal)',
    ...(cur ? {project: `${P().name}: shared (committed)`, local: `${P().name}: only you (not committed)`} : {})};
  const list = k => sec({allow: 'Allow without asking', ask: 'Always ask', deny: 'Never allow'}[k], `<div class="row" style="flex-wrap:wrap;gap:6px">${(perm[k] || []).map((r, i) => `<span class="pill mono">${esc(r)} <a style="cursor:pointer" title="Remove" onclick="csEdit(j => j.permissions.${k}.splice(${i}, 1))">${icon('trash')}</a></span>`).join('') || '<span class="hint">None yet: add a rule below.</span>'}</div>
    <div class="row" style="margin-top:6px"><input class="grow mono" placeholder="e.g. Bash(npm test:*), Read(./src/**), WebFetch(domain:github.com)"
      onkeydown="if (event.key === 'Enter' && this.value.trim()) csAdd('${k}', this.value.trim())"><button class="ib" title="Add" onclick="const v = this.previousElementSibling.value.trim(); if (v) csAdd('${k}', v)">${icon('plus')}</button></div>`);
  const env = Object.entries(j?.env || {});
  el.innerHTML = sec('Claude Code settings' + infoI('Claude Code settings for permissions and environment.'), `<div class="row"><select class="grow" onchange="csLoad(this.value)">${options(sc, scope)}</select></div>
    <p class="faint mono" style="font-size:var(--fs-sm)">${esc(CS.path)}</p>`) + `
    ${j ? sec('Default permission mode', `<select onchange="csEdit(j => this.value ? j.permissions.defaultMode = this.value : delete j.permissions.defaultMode)">${options({'': 'Not set', default: 'Ask', acceptEdits: 'Accept edits', plan: 'Plan', auto: 'Auto (classifier)', dontAsk: "Don't ask (deny unless allowed)", bypassPermissions: 'Bypass (no checks)'}, perm.defaultMode || '')}</select>`)
      + ['allow', 'ask', 'deny'].map(list).join('')
      + sec('Environment variables', `<div class="box">${env.map(([k, v]) => optRow(`<span class="mono">${esc(k)}</span>`, '', `<input class="mono" value="${esc(String(v))}" onchange="csEdit(j => j.env['${esc(k)}'] = this.value)"><button class="ib" title="Remove" onclick="csEdit(j => delete j.env['${esc(k)}'])">${icon('trash')}</button>`)).join('') || '<p class="hint">None yet: add one below.</p>'}</div>
      <div class="row"><input id="csEk" class="mono" placeholder="NAME" style="width:180px"><input id="csEv" class="grow mono" placeholder="value">
        <button class="ib" title="Add" onclick="const k = $('csEk').value.trim(); if (k) csEdit(j => (j.env ||= {})[k] = $('csEv').value)">${icon('plus')}</button></div>`)
    : '<p class="warn">This file is not valid JSON. Fix it below; nothing else here writes to it until it parses.</p>'}
    ${fold('cs-raw', 'Raw JSON', `<textarea id="csRaw" class="mono" style="width:100%;min-height:220px">${esc(CS.text)}</textarea>
      <p class="row"><button class="btn" onclick="csRaw()">Save JSON</button><span id="csMsg" class="hint"></span></p>`)}`;
}
// one edit = fresh read → change → write → redraw; refuses while the file doesn't parse
async function csEdit(fn) {
  const r = await call('claude_settings', {scope: CS.scope, pid: cur || ''});
  if (!r.json) return toast('Settings file is not valid JSON: fix it in Raw JSON', 'warn');
  r.json.permissions ||= {};
  fn(r.json);
  for (const k of ['allow', 'ask', 'deny']) if (r.json.permissions[k]?.length === 0) delete r.json.permissions[k];
  if (!Object.keys(r.json.permissions).length) delete r.json.permissions;
  if (r.json.env && !Object.keys(r.json.env).length) delete r.json.env;
  await call('claude_settings_set', {scope: CS.scope, pid: cur || '', value: r.json});
  csLoad();
}
const csAdd = (k, rule) => csEdit(j => { const a = j.permissions[k] ||= []; if (!a.includes(rule)) a.push(rule); });
async function csRaw() {
  let v; try { v = JSON.parse($('csRaw').value); } catch (e) { return $('csMsg').textContent = 'Not valid JSON: ' + e.message; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return $('csMsg').textContent = 'Must be a JSON object { … }';
  await call('claude_settings_set', {scope: CS.scope, pid: cur || '', value: v}); csLoad();
}
// Add account: a small window over Settings; one grouped picker (category → provider), the body shows only that method
function addAcctDlg() {
  const d = $('dlg2'), opt = ([k, x]) => `<option value="${k}"${x.tag ? ` data-tag="${x.tag}"` : ''}>${esc(x.l)}</option>`, cloud = Object.entries(PROVS).filter(([, x]) => !x.local && x !== PROVS.claude);
  d.innerHTML = `<div class="small-dlg"><h2>Add an AI account</h2>
    <select id="pvSel" style="width:100%" onchange="provPick(this.value)">
      <optgroup label="Claude"><option value="claude">Sign in (subscription)</option><option value="ctoken">Paste a setup-token</option><option value="ckey">API key (Claude Console)</option></optgroup>
      <optgroup label="Cloud">${cloud.map(opt).join('')}</optgroup>
      <optgroup label="Local model">${Object.entries(PROVS).filter(([, x]) => x.local).map(opt).join('')}</optgroup></select>
    <input id="nick" style="width:100%;margin-top:10px" placeholder="Name (optional), e.g. Work">
    <div id="pvBox" style="margin-top:10px"></div>
    <p id="loginMsg" class="hint"></p><div class="btns"><button class="btn ghost" onclick="$('dlg2').close()">Cancel</button></div></div>`;
  dlgShell(d.firstElementChild); provPick('claude'); d.showModal(); $('nick').focus(); // opened after Settings → the topmost modal, so it's the active one
}
async function addOpenCode() { try { await call('claude_add_token', {nick: $('nick').value, token: '', provider: 'opencode'}); $('dlg2').close(); await askNewAccount(); } catch (e) { $('loginMsg').textContent = e; } }
let PV = ''; // picked provider
function provPick(k) { PV = k; $('loginMsg').textContent = '';
  const b = $('pvBox'), full = 'style="width:100%;justify-content:center"';
  if (k === 'claude') return b.innerHTML = `<button class="btn primary" ${full} onclick="addClaude()">Sign in with Claude</button>`;
  if (k === 'ctoken') return b.innerHTML = `<p class="hint">Run <code>claude setup-token</code> in a terminal and paste the token it prints.</p>
    <div class="row"><input id="token" class="grow mono" placeholder="sk-ant-oat01-…"><button class="btn primary" onclick="pasteClaude()">Add</button></div>`;
  if (k === 'ckey') return b.innerHTML = `<p class="hint">Pay as you go with a key from the Claude Console; billed per token, not from a subscription. <a href="#" data-url="https://platform.claude.com/settings/keys">Get an API key</a></p>
    <div class="row"><input id="token" type="password" class="grow mono" placeholder="sk-ant-api03-…"><button class="btn primary" onclick="pasteClaude()">Add</button></div>`;
  const x = PROVS[k];
  if (x.oc) return b.innerHTML = `<p class="hint">${esc(x.h)}</p><button class="btn primary" ${full} onclick="addOpenCode()">Add OpenCode</button>`;
  b.innerHTML = `<p class="hint">${esc(x.h)}${x.key ? ` <a href="#" data-url="${x.key}">${x.free ? 'Get a free API key' : 'Get an API key'}</a>` : ''}</p>` + (x.local ? '<div id="pvLocal"></div>' : `
    ${k === 'custom' ? '<select id="pvApi" style="width:100%;margin-bottom:6px"><option value="">Speaks the Anthropic API (/v1/messages)</option><option value="openai">Speaks the OpenAI API (/chat/completions)</option></select>' : ''}
    <input id="baseUrl" class="mono" style="width:100%"${x.url ? ' hidden' : ''} placeholder="Base URL, e.g. https://gateway.example.com or http://localhost:1234/v1">
    <div class="row" style="margin-top:6px"><input id="apiKey" type="password" class="grow mono" placeholder="${x.nokey ? 'API key (not needed)' : 'API key'}"><button class="btn primary" onclick="pasteClaude(1)">Add</button></div>`);
  if (x.local) return localList();
  $('baseUrl').value = x.url || ''; $('apiKey').focus(); }
// Size in billions of parameters = the largest "<n>b" in the name ("550b-a55b" = 550); 0 = unknown.
const sizeB = n => Math.max(0, ...[...n.matchAll(/(?<![a-z\d.])(\d+(?:\.\d+)?)b(?![a-z\d])/gi)].map(m => +m[1]));
/* [pattern on the model id, maker, coding/agent score 0-100]; first match wins. Small sizes are capped (a 9B "qwen3.5" is not a 400B one).
   ponytail: rough estimates from public leaderboards (2026-11), like the local list in local.rs and SCORES in opencode.rs; refresh when new families come out. */
const MSCORE = [[/claude.*opus/, 'Anthropic', 92], [/claude.*sonnet/, 'Anthropic', 88], [/claude.*haiku/, 'Anthropic', 74], [/claude/, 'Anthropic', 70],
  [/gpt-5.*nano/, 'OpenAI', 58], [/gpt-5.*mini/, 'OpenAI', 72], [/gpt-5.*codex/, 'OpenAI', 90], [/gpt-5/, 'OpenAI', 88], [/gpt-oss.*120b/, 'OpenAI', 70], [/gpt-oss/, 'OpenAI', 64], [/gpt-4\.1(?!-n)/, 'OpenAI', 62], [/gpt|\bo[134]\b/, 'OpenAI', 55],
  [/gemini.*flash-lite/, 'Google', 60], [/gemini-[3-9].*pro/, 'Google', 89], [/gemini-[3-9].*flash/, 'Google', 78], [/gemini-2\.5-pro/, 'Google', 74], [/gemini-2\.5-flash/, 'Google', 63], [/gemini|gemma/, 'Google', 55],
  [/grok.*(code|fast|mini)/, 'xAI', 74], [/grok-[4-9]/, 'xAI', 84], [/grok/, 'xAI', 58],
  [/deepseek.*(v3\.[1-9]|v[4-9]|r[12])/, 'DeepSeek', 77], [/deepseek/, 'DeepSeek', 60],
  [/qwen.*coder/, 'Qwen', 78], [/qwen3\.[5-9]|qwen3-max|qwen3\.\d-max|qwen3-235b/, 'Qwen', 76], [/qwen/, 'Qwen', 58],
  [/kimi-k2|moonshot/, 'Moonshot', 80], [/glm-(4\.[5-9]|[5-9])/, 'Z.ai', 79], [/glm/, 'Z.ai', 58], [/minimax-m[2-9]/, 'MiniMax', 77], [/minimax/, 'MiniMax', 58],
  [/devstral/, 'Mistral', 66], [/codestral|mistral-(large|medium)/, 'Mistral', 64], [/mistral|ministral|magistral/, 'Mistral', 52],
  [/llama-4/, 'Meta', 58], [/llama/, 'Meta', 45], [/nemotron/, 'NVIDIA', 62], [/mimo/, 'Xiaomi', 66], [/ernie/, 'Baidu', 58], [/hunyuan/, 'Tencent', 58]];
const MINSCORE = 60; // the browse list shows models above this; search finds the rest
function mscore(id) { const n = id.toLowerCase(), r = MSCORE.find(([p]) => p.test(n)), b = sizeB(n);
  const vendor = r?.[1] || (id.includes('/') ? id.split('/')[0].replace(/^./, c => c.toUpperCase()) : 'Other');
  return {g: vendor, f: MSCORE.indexOf(r), s: r ? Math.min(r[2], !b ? 100 : b < 10 ? 50 : b < 30 ? 64 : 100) : 0}; }
/* Models a provider offers, for the model combo boxes: [{v, l, g maker, s score, free, hide}]. Ollama: pulled ones (always listed) + its cloud catalog;
   OpenRouter: every tool model, free/paid; others: OpenRouter's list under their vendor prefix. Cloud models at or below MINSCORE are hidden from browsing, not from search. */
function modelsFor(k) { const x = PROVS[k] || {};
  if (k === 'opencode') return ocModels().then(ms => ms.map(m => ({v: m.v, l: m.free ? 'free' : m.v.split('/')[0], g: m.v.split('/')[0], s: 100})));
  if (k === 'ollama') return swr('ollama', () => call('ollama_models'), 6e5).then(ms => ms.map(([n, c]) => { const m = mscore(n); return {v: n, l: c ? 'cloud' : 'local', s: m.s, g: c ? m.g : 'Local', hide: c && m.s <= MINSCORE}; }));
  if (!x.or) return Promise.resolve([]);
  // ':batch', image and audio variants aren't for coding chat
  return swr('or', () => fetch('https://openrouter.ai/api/v1/models').then(r => r.json()).then(j => j.data.filter(m => m.supported_parameters?.includes('tools') && !/:batch$|-(image|audio|tts)/.test(m.id)).sort((a, b) => b.created - a.created).map(m => ({id: m.id, free: m.id.endsWith(':free') || +m.pricing?.prompt === 0 && +m.pricing?.completion === 0}))), 216e5).catch(() => [])
    // newest first, so the 3 newest of a family (one MSCORE row, free and paid apart) are browsed; older ones only through search
    .then(all => { const seen = {}; return (x.or[0] === ':' ? all : all.filter(m => m.id.startsWith(x.or))).map(m => { const s = mscore(m.id), n = seen[s.f + '' + m.free] = (seen[s.f + '' + m.free] || 0) + 1;
      return {v: x.oai ? m.id.split('/').pop() : m.id, l: x.or[0] === ':' ? (m.free ? 'free' : 'paid') : '', g: s.g, s: s.s, free: m.free, hide: s.s <= MINSCORE || s.f >= 0 && n > 3}; }); }); }
const modelOpts = ms => ms.map(m => `<option value="${esc(m.v)}"${m.l ? ` label="${m.l}"` : ''}${m.g ? ` data-g="${esc(m.g)}" data-s="${m.s}"` : ''}${m.free ? ' data-free' : ''}${m.hide ? ' data-hide' : ''}>`).join('');
// an Ollama cloud model has to be pulled before the local Ollama serves it
const ollamaReady = (k, m) => k === 'ollama' && /[:-]cloud$/.test(m) ? call('ollama_pull', {model: m}) : Promise.resolve();
// account card Model box: list filled on first focus, then opened if still focused
function acctModels(i, k) { const dl = $(i.dataset.list); if (dl.options.length) return; modelsFor(k).then(ms => { dl.innerHTML = modelOpts(ms); if (document.activeElement === i) listMenu(i); }); }
/* OpenCode accounts: model and effort from OpenCode's own list (a model's variants are its effort levels), kept on the account.
   Returns the Model › and Effort › menu items; done() redraws whatever showed them. */
// OpenCode's own (free) models first, then the providers it is signed in to; best score first in both (Rust model_list)
const ocHint = x => [x.s && 'score ' + x.s, x.free ? 'free' : x.v.split('/')[0]].filter(Boolean).join(' | ');
const ocModels = () => swr('oc', () => call('opencode_models').then(ms => ms.sort((a, b) => b.v.startsWith('opencode/') - a.v.startsWith('opencode/'))), 216e5).catch(() => []);
async function ocItems(id, done, hot) { const a = S.accounts.find(x => x.id === id), ms = await ocModels(), m = a.model || OCDEF, ef = a.effort || '';
  const set = ch => call('update_account', {id, changes: ch}).then(refresh).then(done), lv = ms.find(x => x.v === m)?.e || [];
  return [{icon: 'sparkle', label: 'Model', hint: ms.find(x => x.v === m)?.l || m.split('/').pop(), hot, items: ms.length ? ms.map(x => ({check: x.v === m, label: x.l, hint: ocHint(x),
      run: () => set({model: x.v === OCDEF ? '' : x.v, ...(ef && !x.e.includes(ef) ? {effort: ''} : {})})})) : [{title: 'OpenCode did not list its models'}]},
    {icon: 'brain', label: 'Effort', hint: EFF_S[ef] || effName(ef), hot, items: lv.length ? ['', ...lv].map(k => ({check: ef === k, label: k ? effName(k) : 'Default', run: () => set({effort: k})}))
      : [{title: 'This model has one effort level'}]}];
}
const ocCard = async (b, id) => menuAt(b, await ocItems(id, () => openSettings()));
const acctModel = (id, k, m) => ollamaReady(k, m).then(() => acct(id, {model: m}), e => sure(String(e), 'OK', ''));
// Built-in local models: the ones this computer runs first, highest score first, too-big ones dimmed below;
// suggested = highest score that fits the GPU (fast), else RAM
async function localList() {
  const r = swrPut('local', await call('local_models', {drives: true})), fast = r.models.filter(m => m.need <= (r.vram || r.ram));
  const best = fast.reduce((a, m) => !a || m.score > a.score ? m : a, null)?.id;
  r.models.sort((a, b) => (b.id === best) - (a.id === best) || b.fits - a.fits || (a.fits ? b.score - a.score : a.need - b.need));
  if (!$('pvLocal')) return; // another method was picked meanwhile
  const be = {cuda: 'NVIDIA (CUDA)', vulkan: 'Vulkan', metal: 'Apple (Metal)', cpu: 'none, runs on the CPU'}[r.backend] || r.backend;
  $('pvLocal').innerHTML = `<div class="sysd"><div><small>Memory</small><b>${r.ram} GB</b></div><div><small>Graphics memory</small><b>${r.vram ? r.vram + ' GB' : '–'}</b><small>${esc(be)}</small></div><div><small>CPU threads</small><b>${r.cpu || '?'}</b></div>
    ${r.npu ? `<div data-tip="llama.cpp's NPU support slows down sharply on long prompts, and coding sessions send 32k tokens. Models run on the ${r.backend === 'cpu' ? 'CPU' : 'graphics card'} instead."><small>NPU</small><b>${esc(r.npu)}</b><small>not used</small></div>` : ''}
    ${(r.drives || []).map(v => `<div><small>Drive ${esc(v.name)}</small><b>${v.free} GB free</b><span class="ubar"><i style="width:${v.total ? Math.round(100 - v.free * 100 / v.total) : 0}%"></i></span><small>of ${v.total} GB</small></div>`).join('')}</div>
    <div class="row" style="margin:8px 0"><input id="lmDir2" class="grow mono" value="${esc(r.dir)}" title="Where models are saved" onchange="localDir(this.value.trim())"><button class="btn" onclick="localDir()">Browse…</button></div>`
    + r.models.map(m => `<div class="row" style="margin-top:4px"><span class="grow${m.fits ? '' : ' dim'}">${esc(m.name)} <small class="dim">${m.gb} GB${m.fits ? ` | score ${m.score}` : ` | needs ${m.need} GB memory`}${m.id === best ? ' | suggested' : ''}</small></span>
      <button class="btn${m.id === best ? ' primary' : ''}" data-lm onclick="localAdd('${m.id}')">${m.have ? 'Add' : 'Download'}</button></div>`).join('');
}
async function localDir(d) { d ??= await T.dialog.open({directory: true, title: 'Folder for local models'}); if (d == null) return; await call('local_dir_set', {dir: d}); await refresh(); if ($('pvLocal')) localList(); else if ($('lmDir')) openSettings('ai'); }
async function localAdd(id) {
  const bs = document.querySelectorAll('[data-lm]'); bs.forEach(b => b.disabled = true); $('loginMsg').textContent = 'Starting…';
  try { await call('local_add', {nick: $('nick').value, model: id}); $('dlg2').close(); await askNewAccount(); } catch (e) { $('loginMsg').textContent = e; bs.forEach(b => b.disabled = false); }
}
async function addClaude() {
  $('loginMsg').textContent = 'Starting claude setup-token…';
  try { await call('claude_login', {nick: $('nick').value}); $('dlg2').close(); await askNewAccount(); } catch (e) { $('loginMsg').textContent = e; }
}
async function pasteClaude(custom) {
  try { await call('claude_add_token', custom ? {nick: $('nick').value, token: $('apiKey').value, baseUrl: $('baseUrl').value.trim(), provider: PV === 'custom' ? 'claude' : PV, model: PROVS[PV]?.m || '', api: PROVS[PV]?.oai ? 'openai' : $('pvApi')?.value || ''} : {nick: $('nick').value, token: $('token').value});$('dlg2').close(); await askNewAccount(); } catch (e) { $('loginMsg').textContent = e; }
}
async function askNewAccount() {
  const known = S.accounts.map(a => a.id);
  await refresh();
  const a = S.accounts.find(x => !known.includes(x.id));
  if (a) await pickItems(a.id, `What should ${a.nick}'s new projects get?`, []);
  acctDraw();
}
async function rmClaude(id) { if (await sure('Remove this account? Its projects fall back to Main.', 'Remove', 'Cancel', undefined, true)) { await call('claude_remove', {id}); openSettings(); } }
async function addGh() { $('ghMsg').textContent = 'Waiting for gh…'; const ok = await call('gh_login').catch(e => ($('ghMsg').textContent = e, false)); if (ok) acctDraw(); }
async function rmGh(u) { if (await sure(`Log @${u} out of gh?`, 'Log out', 'Cancel', undefined, true)) { await call('gh_logout', {user: u}); acctDraw(); } }

