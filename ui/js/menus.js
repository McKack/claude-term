// ---- popover menus ----
let MENU_A = null, MENU_T = 0, MENU_TUI = false; // #218 anchor of the open menu: clicking it again closes (outside mousedown already did) instead of reopening
function menuAt(anchor, items) {
  if (anchor === MENU_A && Date.now() - MENU_T < 400) return;
  closeMenu(); MENU_A = anchor; MENU_TUI = !!anchor.closest?.('#dock') && $('log').classList.contains('term'); // #312 composer popovers in term view = text-mode
  buildMenu(items, anchor.getBoundingClientRect(), false);
  setTimeout(() => document.addEventListener('mousedown', outside), 0);
}
// item: '-' | {and: text} (divider with a word) | {label, hint, icon, check, run, sub (indented), hot (accent hint), title (caption, not clickable), items (› submenu on hover)}
let TWOX = 0; // where the two-column panel was asked for: it opens centred there
function buildMenu(items, r, side, level = 0) {
  document.querySelectorAll('.menu').forEach(x => +x.dataset.level >= level && x.remove());
  const m = document.createElement('div');
  m.className = MENU_TUI ? 'menu tui' : 'menu glass'; m.dataset.level = level; m.popover = 'manual'; // top layer, opened last → over Settings/dialogs
  const sdc = items.find(it => it.side); // a column of its own on the left: side(element) fills it
  m.innerHTML = (sdc ? '<div class="mmain">' : '') + items.map((it, i) => it.side ? '' : it === '-' ? '<hr>' : it.search !== undefined ? `<input type="search" class="msearch" placeholder="${esc(it.search)}" value="${esc(it.value || '')}">` : it.and ? `<div class="mand">${esc(it.and)}</div>` : it.title ? `<div class="mcap">${esc(it.title)}</div>` : `<button data-i="${i}"${it.sub || it.hot ? ` class="${it.sub ? 'sub' : ''}${it.hot ? ' hot' : ''}"` : ''}${it.off ? ' disabled' : ''}>${it.check !== undefined ? `<span class="chk">${it.check ? icon('check') : ''}</span>${it.icon ? icon(it.icon) : ''}` : it.icon ? icon(it.icon) : ''}
    <span class="grow">${esc(it.label)}${it.hint ? `<small>${esc(it.hint)}</small>` : ''}</span>${(it.acts || []).map((a, j) => `<span class="mact${a.label ? ' lab' : ''}${a.items ? '' : ' fix'}" data-a="${j}" title="${esc(a.tip)}">${icon(a.icon)}${a.label ? `${esc(a.label)}${a.items ? icon('down') : ''}` : ''}</span>`).join('')}${it.items ? `<span class="mchev">${icon('chev')}</span>` : ''}</button>`).join('') + (sdc ? '</div><div class="acard mside"></div>' : '');
  if (sdc) { m.classList.add('two'); sdc.side(m.lastElementChild); }
  // inside the anchor's modal (else the topmost one): a menu in a modal under another one is inert, so nothing in it clicks
  (MENU_A?.closest?.('dialog:modal') || [...document.querySelectorAll('dialog:modal')].pop() || document.body).appendChild(m); m.showPopover();
  if (sdc) drawTimes(); m.style.maxHeight = innerHeight - 16 + 'px'; m.style.overflowY = 'auto';
  const h = m.offsetHeight, w = m.offsetWidth;
  // below the anchor, else above; neither fits → beside it (left when the anchor is in the right half, else right),
  // so the menu never lands under the pointer; always kept 8px inside the window
  const below = r.bottom + 6 + h <= innerHeight - 8, above = r.top - 6 - h >= 8;
  if (!side && r.left === r.right && r.top === r.bottom) { // right-click point: a corner sits on the pointer, flipped near an edge
    const fl = r.left + w > innerWidth - 8, up = r.top + h > innerHeight - 8 && r.top - h >= 8;
    m.style.left = Math.max(8, fl ? r.left - w : r.left) + 'px';
    m.style.top = Math.max(8, Math.min(up ? r.top - h : r.top, innerHeight - h - 8)) + 'px';
    m.classList.add(up ? 'sup' : 'sdown');
  } else if (side || (!below && !above)) {
    const two = side && level === 1 && !!document.querySelector('.menu.two'), left = two ? false /* over its other column */ : side ? r.right + w + 4 > innerWidth - 8 : (r.left + r.right) / 2 > innerWidth / 2;
    m.style.left = Math.max(8, left ? r.left - w - 4 : Math.min(r.right + 4, innerWidth - w - 8)) + 'px'; if (side) m.classList.add(left ? 'outl' : 'outr');
    m.style.top = Math.max(8, Math.min(side ? r.top - 5 : r.top + r.height / 2 - h / 2, innerHeight - h - 8)) + 'px';
  } else {
    m.style.left = Math.max(8, Math.min(sdc ? (TWOX || (r.left + r.right) / 2) - w / 2 : r.left, innerWidth - w - 8)) + 'px';
    if (below) m.style.top = r.bottom + 6 + 'px'; else m.style.bottom = innerHeight - r.top + 6 + 'px'; // grows away from its anchor
  }
  if (!level) MENU_A?.classList?.toggle('mup', !side && !below && above); // #450 chevron flips when the menu sits above
  const sr = m.querySelector('.msearch'), si = items.find(it => it.search !== undefined); // search box: typing rebuilds the menu, Enter picks the first result
  if (sr) { sr.oninput = () => si.input(sr.value); sr.onkeydown = e => { if (e.key === 'Enter') m.querySelector('hr ~ button[data-i]')?.click();
    if (e.key === 'Escape') { e.preventDefault(); const a = MENU_A; closeMenu(); a?.focus?.(); } }; }
  m.querySelectorAll('[data-i]').forEach(b => { const it = items[b.dataset.i];
    b.onmouseenter = () => it.items ? buildMenu(it.items, b.getBoundingClientRect(), true, level + 1) : document.querySelectorAll('.menu').forEach(x => +x.dataset.level > level && !x.dataset.click && x.remove()); // click-opened: stays till a click/another submenu
    // acts = click-only dropdowns (hover ones overlapped each other); labelled act → opens below it like a select
    b.onclick = e => { const a = e.target.closest('.mact'); if (a) return buildMenu(it.acts[a.dataset.a].items, a.getBoundingClientRect(), !it.acts[a.dataset.a].label, level + 1).dataset.click = 1;
      if (it.run) { closeMenu(); it.run(); } else if (it.items) buildMenu(it.items, b.getBoundingClientRect(), true, level + 1); }; });
  return m;
}
const outside = e => { if (!e.target.closest('.menu')) closeMenu(); };
let CTXP = null, CTXD = false; // #390 pending editable right-click / Rust holds a spelling deferral (closed w/o pick → release it)
function closeMenu() { if (CTXD) setTimeout(() => CTXD && (CTXD = false, call('ctx_pick', {id: -1}))); if (document.querySelector('.menu')) MENU_T = Date.now(); document.querySelectorAll('.menu').forEach(x => x.remove()); document.querySelectorAll('.mup').forEach(x => x.classList.remove('mup')); document.removeEventListener('mousedown', outside); }
// #450 every <select> opens the app menu, never the native square popup; pick → value + 'change' (inline onchange keeps working)
// optgroup → › submenu (ticked when it holds the current value); keyboard ↑↓ still steps the value natively (no popup)
function selMenu(s) { const o2i = o => ({label: o.text, hint: o.dataset.tag, check: o.selected, off: o.disabled, run: () => { s.value = o.value; s.dispatchEvent(new Event('change', {bubbles: true})); }});
  const it = [...s.children].flatMap(c => c.tagName === 'OPTGROUP' ? [{label: c.label, check: [...c.children].some(o => o.selected), items: [...c.children].map(o2i)}] : c.hidden ? [] : [o2i(c)]);
  s.focus(); menuAt(s, it); const m = document.querySelector('.menu'); if (m) m.style.minWidth = s.offsetWidth + 'px'; }
document.addEventListener('mousedown', e => { const s = e.target.closest?.('select:not([multiple],[size])'); if (!s || e.button || s.disabled) return; e.preventDefault(); if (MENU_A === s && document.querySelector('.menu')) return closeMenu(); selMenu(s); }, true);
document.addEventListener('keydown', e => { const s = e.target; if (s.tagName !== 'SELECT' || s.multiple || !(e.key === ' ' || e.key === 'Enter' || e.altKey && /^Arrow(Down|Up)$/.test(e.key) || e.key === 'F4')) return; e.preventDefault(); selMenu(s); }, true);
// input[data-list] = combo box: its <datalist> (id in data-list) opens in the app menu, typing filters, any typed value stays
// Fuzzy match: the letters of q in order inside t; returns the number of skipped letters (lower = better), -1 = no match
function fuzzy(q, t) { let at = -1, gaps = 0; for (const c of q.replace(/\s+/g, '')) { const j = t.indexOf(c, at + 1); if (j < 0) return -1; if (at >= 0) gaps += j - at - 1; at = j; } return gaps; }
let FREEONLY = false; // model picker "Free only", for this run
/* Model lists (options carry data-g maker, data-s score) get a search box, a Free only toggle when some are free,
   Top picks (best of each maker) and a › submenu per maker; a search lists every match, hidden low-score ones included. Plain lists stay a filtered list. */
function listMenu(i, q = '', fromSearch) { q = q.trim().toLowerCase();
  const all = [...($(i.dataset.list)?.options || [])], scored = all.some(o => o.dataset.g), anyFree = all.some(o => 'free' in o.dataset);
  const item = o => ({label: o.value, hint: [o.dataset.s > 0 && 'score ' + o.dataset.s, o.label !== o.value && o.label].filter(Boolean).join(' | '), check: o.value === i.value, run: () => { i.value = o.value; i.dispatchEvent(new Event('change', {bubbles: true})); }});
  const byScore = (a, b) => (b.dataset.s || 0) - (a.dataset.s || 0);
  let os = all.filter(o => !(FREEONLY && scored && !('free' in o.dataset)));
  if (q) os = os.map(o => [o, fuzzy(q, `${o.dataset.g || ''}/${o.value}`.toLowerCase())]).filter(x => x[1] >= 0).sort((a, b) => a[1] - b[1] || byScore(a[0], b[0])).map(x => x[0]).slice(0, 60);
  else if (scored) os = os.filter(o => !('hide' in o.dataset));
  if (!scored) { if (!os.length) return closeMenu(); MENU_T = 0; menuAt(i, os.map(item)); }
  else {
    const groups = Map.groupBy(os, o => o.dataset.g), head = [{search: 'Search models', value: q, input: v => listMenu(i, v, true)},
      ...anyFree ? [{label: 'Free only', check: FREEONLY, run: () => { FREEONLY = !FREEONLY; listMenu(i, q, true); }}] : [], '-'];
    const body = !os.length ? [{title: 'No match'}] : q || os.length <= 12 || groups.size < 2 ? os.sort(q ? () => 0 : byScore).map(item)
      : [{title: 'Top picks'}, ...[...groups.values()].map(l => l.toSorted(byScore)[0]).sort(byScore).slice(0, 8).map(item), '-',
        ...[...groups].sort((a, b) => a[0].localeCompare(b[0])).map(([g, l]) => ({label: g, hint: l.length + (l.length > 1 ? ' models' : ' model'), check: l.some(o => o.value === i.value), items: l.sort(byScore).map(item)}))];
    MENU_T = 0; menuAt(i, [...head, ...body]);
    const s = document.querySelector('.menu .msearch'); if (s && (fromSearch || !q)) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
  }
  const m = document.querySelector('.menu'); if (m) m.style.minWidth = i.offsetWidth + 'px'; }
document.addEventListener('mousedown', e => { const i = e.target.closest?.('input[data-list]'); if (!i || e.button) return; if (MENU_A === i && document.querySelector('.menu')) return closeMenu(); setTimeout(() => listMenu(i)); }, true);
document.addEventListener('input', e => e.target.matches?.('input[data-list]') && listMenu(e.target, e.target.value));
document.addEventListener('keydown', e => { if (e.target.matches?.('input[data-list]') && e.key === 'ArrowDown' && !document.querySelector('.menu')) { e.preventDefault(); listMenu(e.target); } }, true);
// right-click: own menu on chat msgs, tool rows, Files tree, projects; WebView default only in inputs / over a selection
const copy = t => navigator.clipboard.writeText(t);
const absOf = rel => { const b = P().path.replace(/[\\/]+$/, ''), s = b.includes('\\') ? '\\' : '/'; return b + s + rel.replace(/\//g, s); };
function quote(t) { const ta = $('prompt'); ta.value = (ta.value.trim() ? ta.value.replace(/\s*$/, '\n\n') : '') + t.trim().replace(/^/gm, '> ') + '\n\n';
  ta.dispatchEvent(new Event('input')); ta.focus(); }
document.addEventListener('contextmenu', e => {
  const t = e.target, sel = String(getSelection()).trim(), at = items => { e.preventDefault(); menuAt({getBoundingClientRect: () => ({left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY, height: 0})}, items); };
  // A row with a "more" button: right-click opens that same menu
  const more = t.closest('.att')?.querySelector('.amore');
  if (more) { e.preventDefault(); more.click(); return; }
  const ed = t.closest('input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=file]), textarea, [contenteditable]:not([contenteditable=false])');
  if (ed) { // #253 own Cut/Copy/Paste/Select all; menu click steals focus → refocus + restore the saved selection before each edit
    const ce = !('value' in ed), ro = ed.readOnly || ed.disabled, pw = ed.type === 'password';
    let s = 0, en = 0; try { s = ed.selectionStart; en = ed.selectionEnd; } catch {} // number/email inputs throw
    const rg = ce && getSelection().rangeCount ? getSelection().getRangeAt(0).cloneRange() : null;
    const txt = ce ? sel : (ed.value || '').slice(s, en), back = () => { ed.focus(); if (rg) { getSelection().removeAllRanges(); getSelection().addRange(rg); } else try { ed.setSelectionRange(s, en); } catch {} };
    const its = [txt && !ro && !pw && {icon: 'x', label: 'Cut', run: () => { copy(txt); back(); document.execCommand('delete'); }},
      txt && !pw && {icon: 'copy', label: 'Copy', run: () => copy(txt)},
      !ro && {icon: 'clip', label: 'Paste', run: () => navigator.clipboard.readText().then(v => { back(); document.execCommand('insertText', false, v); }).catch(err => toast('Paste blocked: ' + err, 'err'))},
      {icon: 'list', label: 'Select all', run: () => { ed.focus(); ce ? document.execCommand('selectAll') : ed.select(); }}].filter(Boolean);
    if (HOST !== 'windows' || ro || pw) return at(its);
    // #390 Windows: let WebView2 see it → Rust ctxmenu event brings spelling items (shown on top); ≤300ms or our plain menu
    clearTimeout(CTXP?.t); const p = CTXP = {show: sp => { CTXP = null; at(sp.length ? [...sp.map(s => ({icon: /dictionar/i.test(s.l) ? 'plus' : 'check', label: s.l,
      run: () => { CTXD = 0; back(); call('ctx_pick', {id: s.id}); }})), '-', ...its] : its); CTXD = sp.length > 0; }};
    p.t = setTimeout(() => CTXP === p && p.show([]), 300); return;
  }
  const a = t.closest('a[href], [data-url]'), url = a && (a.dataset.url || a.href), img = t.closest('img');
  const media = [url && (a.dataset.url || !/^(javascript|#)/.test(a.getAttribute('href') || '')) && {icon: 'globe', label: 'Open link', run: () => siteGo(url)}, url && cur && /^https?:/.test(url) && {icon: 'globe', label: 'Open in the Browser tab', hint: 'Alt+click', run: () => webOpen(url)}, url && {icon: 'copy', label: 'Copy link', run: () => copy(url)},
    img && {icon: 'image', label: 'Copy image', run: () => fetch(img.src).then(r => r.blob()).then(b => createImageBitmap(b)).then(bm => { const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0);
      return new Promise(r => c.toBlob(r)); }).then(b => navigator.clipboard.write([new ClipboardItem({'image/png': b})])).then(() => toast('Image copied', 'ok'), err => toast('Copy failed: ' + err, 'err'))}, // → png ∵ clipboard only takes image/png
    img && /^https?:/.test(img.src) && {icon: 'doc', label: 'Copy image address', run: () => copy(img.src)}].filter(Boolean);
  let items;
  const msg = t.closest('.msg'), tool = t.closest('.tl > div'), file = t.closest('#files .tree > div[data-p]'), proj = t.closest('.hproj[data-id]'), vt = t.closest('.vtext');
  const ag = t.closest('.atrow, .gar')?.querySelector('[data-ag]') || t.closest('[data-ag]'), chg = cur && t.closest('[data-f=changes] .keys > div');
  if (ag) items = [{icon: 'clock', label: 'Activity log', run: () => agentLog(ag.dataset.ag)}];
  else if (chg) { const p = chg.textContent.trim().replace(/^"|"$/g, '').split(' -> ').pop(); // porcelain path, renames as "old -> new"
    items = [{icon: 'file', label: 'Open file', run: () => openFile(absOf(p))}, {icon: 'folder', label: 'Show in folder', run: () => T.opener.revealItemInDir(absOf(p)).catch(alert)},
      {icon: 'doc', label: 'Copy path', run: () => copy(absOf(p))}, {icon: 'doc', label: 'Copy relative path', run: () => copy(p)}]; }
  else if (vt) items = [sel && {icon: 'copy', label: 'Copy', run: () => copy(sel)}, // #282 file viewer: Select all = its text only (not the whole page)
    {icon: 'list', label: 'Select all', run: () => { const r = document.createRange(); r.selectNodeContents(vt); getSelection().removeAllRanges(); getSelection().addRange(r); }}].filter(Boolean);
  else if (tool?._es) { const d = tool._es[0].detail || {}, f = d.file_path || d.notebook_path || d.path;
    items = [typeof d.command === 'string' && {icon: 'doc', label: 'Copy command', run: () => copy(d.command)},
      f && {icon: 'doc', label: 'Copy path', run: () => copy(f)}, f && {icon: 'file', label: 'Open file', run: () => openFile(f)},
      {icon: 'term', label: 'Details', run: () => tool.click()}].filter(Boolean); }
  else if (msg) { const txt = sel || msg.innerText;
    items = [{icon: 'doc', label: sel ? 'Copy selection' : 'Copy message', run: () => copy(txt)}, {icon: 'reply', label: 'Quote in prompt', run: () => quote(txt)}]; }
  else if (file) { const p = file.dataset.p, dir = /^filesGo/.test(file.getAttribute('onclick'));
    items = [{icon: dir ? 'folder' : 'file', label: 'Open', run: () => file.click()}, {icon: 'folder', label: 'Show in folder', run: () => T.opener.revealItemInDir(absOf(p)).catch(alert)},
      {icon: 'doc', label: 'Copy path', run: () => copy(absOf(p))}, {icon: 'doc', label: 'Copy relative path', run: () => copy(p)}]; }
  else if (proj) { const id = proj.dataset.id;
    items = [{icon: 'folder', label: 'Open', run: () => openProject(id)}, {icon: 'gear', label: 'Settings', run: () => openManager(id)},
      {icon: 'folder', label: 'Show in folder', run: () => T.opener.revealItemInDir(P(id).path).catch(alert)}, '-',
      {icon: 'x', label: 'Remove from Pubbi', run: () => { mp = id; removeProject(); }}]; }
  if (!items && sel) items = [{icon: 'copy', label: 'Copy', run: () => copy(sel)}];
  // #404 empty space in a tab body → that tab's menu (same as its tab button / … button)
  if (!items && !media.length) items = t.closest('#rbody') && cur && TABREF[tab] ? tabItems(tab) : t.closest('#files') ? sideItems()
    : t.closest('#empty') ? addItems() : null;
  items = [...media, ...(media.length && items ? ['-'] : []), ...(items || [])];
  items.length ? at(items) : e.preventDefault(); // nowhere useful → no menu (never the WebView's)
});
const addItems = () => [{icon: 'plus', label: 'New project', hint: 'Local for now; publish to GitHub later', run: newLocal},
  {icon: 'folder', label: 'Open folder', run: addProject}, {icon: 'gh', label: 'Clone from GitHub', run: openClone}];
function newLocal() {
  dlg(`<h2>New project${infoI('A folder in ' + S.projects_dir + '/local, only on this computer. Publish it to GitHub any time from the GitHub tab.')}</h2>
    <input id="nlName" style="width:100%" placeholder="Name" onkeydown="if(event.key==='Enter')makeLocal()"><p id="nlMsg" class="err" style="font-size:var(--fs)"></p>
    <div class="btns"><button class="btn ghost" onclick="closeDlg()">Cancel</button><button class="btn primary" onclick="makeLocal()">Create</button></div>`);
  $('nlName').focus();
}
async function makeLocal() {
  try { const p = await call('new_local', {name: $('nlName').value}); closeDlg(); await refresh(); await openProject(p.id); askProject(P(p.id)); }
  catch (e) { $('nlMsg').textContent = e; }
}
/* Composer › Skills: Pubbi's own picks on top (Ponytail = the project's switch; Impeccable = one-click install from its
   source, Apache-2.0 by Paul Bakaus, so it stays current), then one folder per source for every other skill.
   A tick = on for this project. Own skills with a shared first word (hyperframes-…) get a folder of their own. */
// kind + name = how the catalog lists it; a, b = ext_add arguments (skill: repo, skill id; mcp: server name, npm package).
// auto = installs itself on first run; the rest install on a click (Godot only makes sense with Godot on the machine).
// Unslop's choices = the skill's own commands and styles (project setting `unslop`; its rule: turn.rs unslop_rule)
const UNSLOP = {'': ['Off', 'Never runs by itself'], scan: ['Scan', 'Quick check of the code, changes nothing'], review: ['Review', 'Full diagnosis with a score, changes nothing'],
  treat: ['Treat', 'Fixes what looks AI-made, keeps your look'], 'style:material-you': ['Treat as Material You', 'Android apps, Material 3'],
  'style:ios-native': ['Treat as iOS native', 'iPhone and iPad apps'], 'style:monochrome': ['Treat as Monochrome', 'Black and white, for tools'],
  'style:editorial': ['Treat as Editorial', 'Serif headlines, for reading']};
// pick = the levels of sw (menu instead of a switch), def = the one a click-to-install picks.
// sw = a project switch the row flips instead of the allow-list (Ponytail is added to every prompt while on); more = skills installed along with it.
const APPSKILLS = [
  {kind: 'skill', name: 'ponytail', label: 'Ponytail', icon: 'feather', hint: 'The simplest code that works', a: 'DietrichGebert/ponytail', b: 'ponytail', auto: 1, sw: 'ponytail',
    more: ['ponytail-audit', 'ponytail-debt', 'ponytail-gain', 'ponytail-help', 'ponytail-review']},
  {kind: 'skill', name: 'unslop-anything', label: 'Unslop', icon: 'eye', hint: 'After UI work: finds and fixes what looks AI-made', a: 'erkamyaman/unslop-anything', b: 'unslop-anything', auto: 1, sw: 'unslop', pick: UNSLOP, def: 'treat'},
  {kind: 'skill', name: 'impeccable', label: 'Impeccable', icon: 'brush', hint: 'Design polish, critique and audit', a: 'pbakaus/impeccable', b: 'impeccable', auto: 1},
  {kind: 'skill', name: 'verification-before-completion', label: 'Verify before done', icon: 'check2', hint: 'Superpowers: run the check before saying it works', a: 'obra/superpowers', b: 'verification-before-completion', auto: 1},
  {kind: 'mcp', name: 'playwright', label: 'Playwright', icon: 'monitor', hint: 'Opens the site it built, clicks through it, takes screenshots', a: 'playwright', b: '@playwright/mcp@latest', auto: 1},
  {kind: 'mcp', name: 'context7', label: 'Context7', icon: 'doc', hint: 'Current library docs on demand', a: 'context7', b: '@upstash/context7-mcp@latest', auto: 1},
  {kind: 'mcp', name: 'godot', label: 'Godot', icon: 'play', hint: 'Run and debug Godot projects', a: 'godot', b: '@coding-solo/godot-mcp@latest'}];
const appItem = a => SET.catalog.find(i => i.kind === a.kind && i.label === a.name); // the one installed from its source, never a copy inside a plugin
const skillOn = (p, id) => onOf(p).includes(id);
async function skillSet(ids, on) { const p = P(), items = on ? [...new Set([...onOf(p), ...ids])] : onOf(p).filter(x => !ids.includes(x));
  p.on = items; await call('set_items', {scope: 'project:' + p.id, items}); drawChrome(); }
async function skillGet(a) { toast(`Installing ${a.label}…`, 'info');
  try { const before = new Set(SET.catalog.map(c => c.id)); for (const b of [a.b, ...(a.more || [])]) await call('ext_add', {kind: a.kind, a: a.a, b});
    SET.catalog = await call('refresh_catalog'); const add = SET.catalog.map(c => c.id).filter(id => !before.has(id));
    if (a.sw) await setP({[a.sw]: a.def ?? true}); else if (add.length) await skillSet(add, true); toast(`${a.label} installed, on for ${P().name}`, 'ok'); }
  catch (e) { toast(`${a.label}: ${e}`, 'err'); } }
function skillItems() { const p = P(), last = i => i.label.split(':').pop(), sk = SET.catalog.filter(i => i.kind === 'skill' && !SET.off.includes(i.id));
  const row = i => ({check: skillOn(p, i.id), label: last(i), run: () => skillSet([i.id], !skillOn(p, i.id))});
  const own = APPSKILLS.map(a => { const i = appItem(a), sw = a.pick ? {check: !!p[a.sw], hot: !!p[a.sw], run: undefined, items: Object.entries(a.pick).map(([k, [label, hint]]) => ({check: (p[a.sw] || '') === k, label, hint, run: () => setP({[a.sw]: k})}))} : a.sw && {check: !!p[a.sw], run: () => setP({[a.sw]: !p[a.sw]})};
    return i && !SET.off.includes(i.id) ? {...row(i), ...sw, icon: a.icon, label: a.label, hint: a.pick?.[p[a.sw] || '-']?.[0] || a.hint} : {check: false, icon: 'plus', label: a.label, hint: a.hint + '. Click to install', run: () => skillGet(a)}; });
  const rest = sk.filter(i => !builtin(i.id) && !APPSKILLS.some(a => a.kind === 'skill' && last(i) === a.name)), stem = i => i.label.split('-')[0];
  const folder = i => i.label.includes(':') ? i.label.split(':')[0] : rest.filter(x => !x.label.includes(':') && stem(x) === stem(i)).length > 1 ? stem(i) : 'Your skills';
  const groups = {}; rest.forEach(i => (groups[folder(i)] ||= []).push(i));
  return [{title: 'Pubbi'}, ...own, ...(rest.length ? ['-'] : []),
    ...Object.keys(groups).sort((a, b) => (a === 'Your skills') - (b === 'Your skills') || a.localeCompare(b))
      .map(k => { const n = groups[k].filter(i => skillOn(p, i.id)).length; return {check: n > 0, icon: 'folder', label: k, hint: `${n} of ${groups[k].length} on`, hot: n > 0, items: groups[k].map(row)}; }),
    '-', {check: false, icon: 'search', label: 'Find more skills…', run: () => openSettings('cx').then(() => jumpTo('[data-f=g-find]'))}]; }
async function skillMenu(btn) { if (!cur) return; SET ||= await call('settings'); menuAt(btn, skillItems()); }
const moreItems = () => [{label: 'Add files', icon: 'clip', run: pickFiles}, {label: 'Skills', icon: 'tools', run: () => skillMenu($('composer'))}, '-',
  {label: 'Start fresh', hint: 'Pubbi notes where you are, then begins again with a clear head', icon: 'eraser', run: () => call('prepare_handover', {pid: cur})}, {label: 'When a task is done', icon: 'loop', items: contItems()},
  {label: 'Settings here', hint: 'Shown in the chat, changed right there', icon: 'sliders', items: ['look', 'notify', 'ai', 'model', 'agents', 'build', 'accounts'].map(k => ({label: PARTS[k][0], run: () => chatPart(k)}))},
  ...($('tWeb').hidden ? [] : [{label: 'Search the web', icon: 'globe', check: S.web !== false, run: () => $('tWeb').click()}])]; // simple view: the composer's other tools
const contItems = () =>Object.entries(MODES).map(([k, [l, h]]) => ({check: P().cont === k, label: l, hint: h, run: () => setP({cont: k})}));

let READY, SCACHE = 0; // READY = the first state; a copy of the state is kept, so Home shows at once next time
async function refresh() {
  S = await call('state');
  const first = !draftsLoaded;
  if (Date.now() - SCACHE > 6e4) { SCACHE = Date.now(); try { localStorage.state = JSON.stringify({...S, busy: []}); } catch {} }
  if (first) { // unsent input from before a close, crash or restart
    draftsLoaded = true;
    for (const [pid, d] of Object.entries(S.drafts || {})) { texts[pid] = d.text || ''; atts[pid] = d.atts || [];
      // filing = sent mid-gh-call when the app died; one with an id gets the note for what gh already did (filed, triaged, or not) so it is never filed twice
      for (const m of d.filing || []) if (m.id) { m.text += await askNote(pid, m); delete m.id; }
      queue[pid] = [...(d.filing || []), ...(d.queue || [])]; if (d.editing) editing[pid] = d.editing; }
    askLost();
    for (const id of S.busy) busy[id] = true; // first load only: a later refresh resolving after status busy:false re-set it → stuck Working, queue never flushed
  }
  drawProjects();
  if (P()) drawChrome(); else drawHome();
  if (first) Object.keys(queue).forEach(flushQueue); // held across a restart with no resumed turn: busy:false never comes → send now (after drawChrome: idle bar known)
}
// Pubbi and two friends (Home, every fresh chat): the round mark in other colours, plumper. [colour, dark, turn, plump, eyes, size]
const CREW = [['#f66994', '#472052', 0, 26, 'happy', 84], ['var(--pbody)', 'var(--peye)', 0, 0, 'open', 116], ['#c5dc7a', '#2e3a12', 0, 18, 'wide', 84]];
const starSvg = ([c, d, r, fat, eye, w], i) => { const [body, ...eyes] = [...document.querySelectorAll('#i-logo path')].map(p => p.getAttribute('d'));
  const face = eye === 'open' ? eyes.map(e => `<path d="${e}" style="fill:${d}"/>`).join('') : [205, 305].map(x => eye === 'happy' ? `<path d="M${x - 32} 262q32 -54 64 0" fill="none" style="stroke:${d}" stroke-width="26" stroke-linecap="round"/>` : `<ellipse cx="${x}" cy="246" rx="25" ry="40" style="fill:${d}"/><circle cx="${x + 8}" cy="230" r="9" fill="#fff"/>`).join('');
  return `<svg viewBox="-20 -20 552 552" width="${w}" height="${w}" style="animation-delay:${-i * .9}s" aria-hidden="true"><path d="${body}" style="fill:${c};stroke:${c}" stroke-width="${fat}" stroke-linejoin="round" transform="rotate(${r} 250 258)"/>${face}</svg>`; };
const crew = () => `<div class="crew">${CREW.map(starSvg).join('')}</div>`;
const recent = () => [...S.projects].sort((a, b) => b.used - a.used);
// home: Active = working now or finished < 1 min ago (cooldown), then back to Recent; the Working… state shows on its row
const lastBusy = {}, ACTIVE_MS = 60000, isActive = p => busy[p.id] || Date.now() - (lastBusy[p.id] || 0) < ACTIVE_MS;
let HOMEALL = false; // the recent list: three, or all
const homeRow = (p, i) => `<button class="hproj${i ? '' : ' first'}" data-id="${p.id}" onclick="this.classList.add('opening'); openProject('${p.id}')" title="${esc(p.path)}"><span class="dot ${busy[p.id] ? 'busy' : p.ready ? 'ready' : ''}"></span>
    <span class="grow"><b>${esc(p.name)}</b><small>${esc(nick(p.account))}${p.gh ? ' | @' + esc(p.gh) : ''}${p.shared ? ' | ' + esc(p.owner) + "'s" : ''}</small></span>${p.questions.length ? `<span class="pill">${p.questions.length}?</span>` : ''}${isActive(p) ? `<span class="pill">${busy[p.id] ? 'Working…' : 'Done'}</span>` : ''}${icon('chev')}</button>`;
function drawHome() {
  const box = $('log').querySelector('.col'), l = recent(), act = l.filter(isActive);
  $('skel').hidden = true; // the Working… skeleton belongs to an open project, not home
  clearTimeout(drawHome.t); if (act.some(p => !busy[p.id])) drawHome.t = setTimeout(() => !cur && drawHome(), 5000);
  const h = `<div id="empty" class="homep">${crew()}<h2 class="brandname">Pubbi</h2>
    <p>${l.length ? 'Pick up where you left off, or start something new.' : 'Open a folder or clone a GitHub repo. Each project keeps its own GitHub account, AI account, connections, build and .env.'}</p>
    ${l.length ? `<div class="recent">${(HOMEALL ? l : l.slice(0, 3)).map(homeRow).join('')}${l.length > 3 ? `<button class="hmore" onclick="HOMEALL = !HOMEALL; drawHome()">${HOMEALL ? 'Show fewer' : `Show ${l.length - 3} more...`}</button>` : ''}</div>` : ''}
    <div class="hbtns"><button class="btn big primary" onclick="newLocal()">${icon('plus')}New project</button><button class="btn big" onclick="addProject()">${icon('folder')}Open folder</button><button class="btn big" onclick="openClone()">${icon('gh')}Clone from GitHub</button></div>
    <p id="missing">${[S.claude === false && `Claude Code isn't installed. <button class="btn" onclick="install('claude', this)">Install Claude Code</button>`,
    S.gh === false && `GitHub features need the GitHub CLI. <button class="btn" onclick="install('gh', this)">Install gh</button>`].filter(Boolean).join('<br><br>')}</p></div>`;
  if (box._h !== h || !box.querySelector('.homep')) box.innerHTML = box._h = h; // only when changed: the stars keep moving
}
function goHome() { cur = null; simLay(); layout(); drawSide(); $('branch').hidden = $('dock').hidden = $('right').hidden = true; drawProjects(); requestAnimationFrame(() => { $('log').scrollTop = 0; }); }
// the project's name in the header: switch, add, its settings
function projMenu(q) { const b = $('pname'), l = recent().filter(p => p.name.toLowerCase().includes((q || '').toLowerCase())); if (q != null) MENU_T = 0;
  const say = p => busy[p.id] ? 'Working' : p.questions.length ? `${p.questions.length} question${p.questions.length > 1 ? 's' : ''} for you` : p.ready ? 'Ready to continue' : p.shared ? `${p.owner}'s` : '';
  menuAt(b, [...(S.projects.length > 8 ? [{search: 'Find a project', value: q || '', input: projMenu}, '-'] : []), ...(l.length ? l.map(p => ({label: p.name, hint: say(p), check: p.id === cur, run: () => p.id !== cur && openProject(p.id)})) : [{title: q ? 'No match' : 'No projects yet'}]),
    '-', ...addItems(), '-', ...(cur ? [{icon: 'gear', label: `Settings of ${P().name}`, run: () => openManager(cur)}] : []), {icon: 'bell', label: 'Notifications', hint: NUNREAD ? NUNREAD + ' new' : '', run: () => gCard(b, 'notes')}, {icon: 'home', label: 'All projects', run: goHome}]);
  const s = document.querySelector('.menu .msearch'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }
async function install(what, btn) {
  btn.disabled = true; btn.textContent = 'Installing…';
  try { await call('install', {what}); } catch (e) { btn.textContent = 'Failed: ' + e; return false; }
  refresh();
  return true;
}

