// ---- branches: header pill → switch / new (type/name) / push, as the project's gh account ----
const BTYPES = ['feature', 'fix', 'chore', 'docs', 'refactor', ''];
async function branchMenu(el) {
  const b = await call('git_do', {pid: cur, action: 'list', arg: ''});
  menuAt(el, [...b.branches.map(n => ({check: n === b.current, label: n, run: () => n !== b.current && gitDo('switch', n)})), '-',
    {icon: 'plus', label: 'New branch…', hint: 'feature/, fix/, chore/…', run: newBranch},
    {icon: 'up', label: `Push ${b.current}`, hint: P().gh ? `to GitHub as @${P().gh}` : 'to origin', run: () => gitDo('push', '')}]);
}
async function gitDo(action, arg) {
  if (busy[cur] && action !== 'push') return addEntry(cur, {kind: 'err', text: 'Wait for the turn to finish before switching branches.'});
  const pid = cur;
  try { await call('git_do', {pid, action, arg}); addEntry(pid, {kind: 'note', text: action === 'push' ? 'Pushed' : `On branch ${arg}`}); }
  catch (e) { addEntry(pid, {kind: 'err', text: String(e)}); }
  const b = await call('git_do', {pid, action: 'list', arg: ''});
  if (pid === cur) $('branch').textContent = b.current;
}
function newBranch() {
  dlg(`<h2>New branch</h2><p class="row"><select id="nbType">${BTYPES.map(t => `<option value="${t}">${t ? t + '/' : '(no prefix)'}</option>`).join('')}</select>
    <input id="nbName" class="grow" placeholder="short-name" onkeydown="if(event.key==='Enter')makeBranch()"></p>
    <div class="btns"><button class="btn ghost" onclick="closeDlg()">Cancel</button><button class="btn primary" onclick="makeBranch()">Create and switch</button></div>`);
  $('nbName').focus();
}
function makeBranch() {
  const slug = $('nbName').value.trim().toLowerCase().replace(/[^a-z0-9._/-]+/g, '-').replace(/^[-/.]+|[-/.]+$/g, '');
  const t = $('nbType').value;
  if (!slug) return;
  closeDlg(); gitDo('new', (t ? t + '/' : '') + slug);
}

// ---- the log: chat or terminal ----
// Chat is the only view: the Edit view, its editor, terminal and shell were removed 2026-12-04 (the user's call)
try { delete localStorage.view; } catch {} // the old Chat/Edit choice
// a new file: Pubbi makes it, asked in plain words (the box gets the start of the sentence)
const askFile = () => { const p = $('prompt'); p.value = 'Make a new file called '; grow(); p.focus(); p.setSelectionRange(p.value.length, p.value.length); };
function applyView() { requestAnimationFrame(() => grow()); simLay(); }
// t.lint shape [{l, s, m}]; the Code tab's lint (#392)
const LINTX = /^(json|m?js|cjs|jsx|tsx?|py|rs|html?)$/;
async function lintOf(rel, tx) { const ext = rel.split('.').pop().toLowerCase(); let r = [];
  if (ext === 'json') { try { JSON.parse(tx); } catch (e) { const m = e.message, p = +(/position (\d+)/.exec(m) || [])[1]; r = [{l: +(/line (\d+)/.exec(m) || [])[1] || (p >= 0 ? tx.slice(0, p).split('\n').length : 1), s: 'e', m}]; } }
  else { let x = ext, s = tx;
    if (/^html?$/.test(ext)) { x = 'js'; /* inline <script> bodies kept, every other char blanked, newlines kept ∴ line numbers match */
      s = tx.replace(/<script\b([^>]*)>([\s\S]*?)(?=<\/script>)|[^\n]/gi, (m, at, body) => body === undefined || /\bsrc=|type=["']?(?!module|text\/javascript)/i.test(at) ? m.replace(/[^\n]/g, '') : (/type=["']?module/i.test(at) && (x = 'mjs'), m.slice(0, m.length - body.length).replace(/[^\n]/g, '') + body)); }
    try { r = await call('lint', {pid: cur, rel, text: s, ext: x}); } catch { r = []; } }
  return r; }
// a setting of the Code tab (wrap, format, lint): saved, then the tab redrawn (re = rebuild; zoom only restyles)
function evSet(k, v, re = true) { if (k) UI[k] = v; try { localStorage.ui = JSON.stringify(UI); } catch {} if (re && tab === 'code') drawRight(); }
/* #393 one zoom control [−] N% [+]: ± snap to next multiple of 10 (66 → 70 → 80), drag on % = 1%/px, dblclick = 100%. get/set = JS exprs (set gets p = absolute %) ∵ bars re-render mid-drag */
const zStep = (p, d) => d > 0 ? Math.floor(p / 10 + 1e-6) * 10 + 10 : Math.ceil(p / 10 - 1e-6) * 10 - 10;
const zoomCtl = (get, set, tip = '') => `<span class="zctl"><button class="ib" title="Zoom out" onclick="(p => ${set})(zStep(${get}, -1))">${icon('minus')}</button><span class="zp" data-tip="Drag left/right to zoom${tip} | double-click: 100%" onpointerdown="zDrag(event, () => ${get}, p => ${set})" ondblclick="(p => ${set})(100)">${(0, eval)(get)}%</span><button class="ib" title="Zoom in" onclick="(p => ${set})(zStep(${get}, 1))">${icon('plus')}</button></span>`;
/* #399 ONE drag model for every divider/handle: press → move(ev) follows pointer x/y wherever it is (window listeners + capture)
   → stops on release/cancel/lost capture/buttons 0/window blur/pointer outside the window. cap false = handle re-renders mid-drag (capture would drop).
   Handle gets .on (hover-style highlight) + body.dragging (cursor = handle's, no text select, iframes inert); tooltip hidden for the drag */
function dragOn(e, move, end, cap = true) { if (e.button) return; e.preventDefault(); hideTip(); const g = e.currentTarget, cur = getComputedStyle(g).cursor; let done = false;
  if (cap) try { g.setPointerCapture(e.pointerId); } catch {}
  const out = ev => ev.clientX < 0 || ev.clientY < 0 || ev.clientX >= innerWidth || ev.clientY >= innerHeight;
  const mv = ev => !ev.buttons || out(ev) ? stop() : move(ev), K = ['pointerup', 'pointercancel', 'blur'];
  const stop = () => { if (done) return; done = true; removeEventListener('pointermove', mv); K.forEach(k => removeEventListener(k, stop)); g.removeEventListener('lostpointercapture', stop);
    g.classList.remove('on'); document.body.classList.remove('dragging'); document.body.style.cursor = ''; end?.(); };
  addEventListener('pointermove', mv); K.forEach(k => addEventListener(k, stop)); if (cap) g.addEventListener('lostpointercapture', stop);
  g.classList.add('on'); document.body.classList.add('dragging'); document.body.style.cursor = cur; }
function zDrag(e, get, set) { const x0 = e.clientX, p0 = get(); dragOn(e, ev => set(p0 + Math.round(ev.clientX - x0)), null, false); }
// icoFit: bs = buttons in collapse order (first = drops its label first); stops once tight() is false
function icoFit(bs, tight) { bs.forEach(b => b.classList.remove('ic')); for (const b of bs) { if (!tight()) return; b.classList.add('ic'); } }
// #332 What next? presets: one line, labels drop from the last preset back, primary (Build) last; term view = [text] buttons, no icons ∴ skipped
function readyFit() { const r = $('readytext'); if (!r.querySelector('.btn') || $('log').classList.contains('term') || r.classList.contains('full')) return; const t = () => r.scrollWidth > r.clientWidth; r.classList.remove('wrap'); icoFit([...r.querySelectorAll('.btn')].reverse(), t); r.classList.toggle('wrap', t()); } // icons still too wide → wrap
{ new ResizeObserver(() => readyFit()).observe($('readytext')); }
// DH = last visible dock height → --dh keeps the floating side panels clear of the composer
let DH = 0; new ResizeObserver(() => { const h = $('dock').offsetHeight; if (h) { DH = h; document.body.style.setProperty('--dh', h + 'px'); } }).observe($('dock'));
function drawLog() {
  const box = document.createElement('div'), l = logs[cur] || [];
  box.className = 'col';
  if (!l.length) box.innerHTML = `<div id="empty" style="margin-top:16vh">${crew()}<p>What should we work on in <b>${esc(P().name)}</b>?</p></div>`;
  l.forEach(e => put(box, e));
  if (live[cur]) box.appendChild(liveEl(cur));
  // manual clear-continue: questions show only after the Continue (spec), never next to a waiting Continue; N? pill opens them any time
  if (P().questions.length && !hiddenQs[cur] && (qsOpen[cur] || P().cont === 'auto' || P().cont === 'off')) box.appendChild(qsKeep(cur));
  const lg = $('log'), same = drawLog.pid === cur, stick = !same || atEnd(), top = lg.scrollTop; drawLog.pid = cur;
  const f = document.activeElement?.closest?.('.card.qs') && document.activeElement, sel = f && [f.selectionStart, f.selectionEnd];
  if (!same) folReset();
  lg.replaceChildren(box, $('skel'), $('botrow'), $('qr'), FPAD);
  if (f?.isConnected) { f.focus({preventScroll: true}); if (sel?.[0] != null) f.setSelectionRange(...sel); } // moved card = blurred → typing goes on
  if (stick) toEnd(true); else lg.scrollTop = top; // redraw while scrolled up: stay put (no jump)
}
// follow new output only when within 50px of the bottom; else count it on the ↓ button (click/scroll down = back to following)
/* The chat follows its end smoothly (simple view). New content pushes the rest up in a glide; content that goes away (a thought, the ready replies,
   a step) leaves its room behind (FPAD) so nothing falls back down. The next content fills that room; what is left closes slowly once it is quiet. */
const FPAD = Object.assign(document.createElement('div'), {id: 'fpad'}), FOL = {on: true, n: 0, c: 0, top: 0, pad: 0, raf: 0, t: 0, quiet: 0};
const folOn = () => document.body.classList.contains('simple') && !!cur, folCalm = () => LOOK.motion === false || matchMedia('(prefers-reduced-motion: reduce)').matches;
function folPad(h) { FOL.pad = Math.max(0, h); FPAD.style.height = FOL.pad + 'px'; }
function folReset() { cancelAnimationFrame(FOL.raf); Object.assign(FOL, {on: true, raf: 0, n: 0, c: 0}); folPad(0); }
const folMax = () => { const l = $('log'); return Math.max(0, l.scrollHeight - l.clientHeight); };
function folSet(y) { const l = $('log'); l.scrollTop = y; FOL.top = y; FOL.mine = l.scrollTop; }
function folGo() { if (!FOL.raf) { FOL.t = performance.now(); FOL.raf = requestAnimationFrame(folStep); } }
function folStep(now) { FOL.raf = 0; if (!FOL.on || !folOn()) return; FOL.raf = -1; folFix(); FOL.raf = 0; /* a change of this very frame first */ const l = $('log'), dt = Math.min(60, Math.max(8, now - FOL.t)); FOL.t = now;
  // the room left behind closes: once nothing came for 2.5 s and no work runs (a big one sooner)
  if (FOL.pad && (FOL.pad > 260 || now - FOL.quiet > 2500)) folPad(FOL.pad - Math.max(.4, FOL.pad * (1 - Math.exp(-dt / 350))));
  const max = folMax(); if (Math.abs(l.scrollTop - FOL.mine) > 2 && l.scrollTop < max - 2) return; // someone else scrolled
  const d = max - FOL.top; folSet(Math.abs(d) < .6 || d < 0 || d > l.clientHeight * 1.5 || folCalm() ? max : FOL.top + Math.max(.5, d * (1 - Math.exp(-dt / 110))));
  if (FOL.top < max || FOL.pad && (FOL.pad > 260 || now - FOL.quiet > 2500)) FOL.raf = requestAnimationFrame(folStep); else if (FOL.pad) { clearTimeout(FOL.wait); FOL.wait = setTimeout(folGo, 400); } }
// something changed its height (seen before it is painted)
function folFix() { if (!folOn()) { if (FOL.pad) folPad(0); FOL.n = 0; return; }
  const l = $('log'), n = FPAD.offsetTop, c = l.clientHeight, was = FOL.n, dn = n - was, dc = c - FOL.c; FOL.n = n; FOL.c = c;
  if (!was || !FOL.on || dn < -c || folCalm()) { if (FOL.on) { if (!was || folCalm()) folPad(0); folSet(folMax()); } return; }
  if (!dn && !dc) return;
  FOL.quiet = performance.now(); folPad(FOL.pad - dn + Math.max(0, dc)); folSet(Math.min(FOL.top, folMax())); folGo(); }
// the kept room never shows as a place to scroll to: whatever of it is out of view goes at once (no jump: it is below the visible part)
$('log').addEventListener('scroll', () => { if (!FOL.pad) return; const l = $('log'), keep = Math.max(0, l.scrollTop + l.clientHeight - FPAD.offsetTop); if (FOL.pad > keep + 1) folPad(keep); }, {passive: true});
{ const ro = new ResizeObserver(folFix), see = () => { ro.disconnect(); ro.observe($('log')); [...$('log').children].forEach(x => x !== FPAD && ro.observe(x)); };
  new MutationObserver(see).observe($('log'), {childList: true}); $('log').append(FPAD); see();
  const off = () => { cancelAnimationFrame(FOL.raf); FOL.raf = 0; };
  $('log').addEventListener('wheel', e => { if (e.deltaY < 0 && folOn() && folMax() > 2) { off(); FOL.on = false; } }, {passive: true});
  $('log').addEventListener('pointerdown', e => { if (e.target === $('log')) { off(); FOL.on = false; } }); // the scrollbar
  $('log').addEventListener('scroll', () => { const l = $('log'); if (!folOn() || FOL.on && Math.abs(l.scrollTop - FOL.mine) < 2) return;
    FOL.top = FOL.mine = l.scrollTop; const end = folMax() - l.scrollTop < 50; if (end && !FOL.on && !FOL.raf) { FOL.on = true; folGo(); } else if (!end) { FOL.on = false; off(); } }, {passive: true}); }
const atEnd = () => { if (folOn()) return FOL.on; const l = $('log'); return l.scrollHeight - l.scrollTop - l.clientHeight < 50; };
let unseen = 0;
function toEnd(stick, n = 0) {
  const l = $('log'), j = $('jump');
  if (stick) { if (folOn()) { if (!FOL.on) { FOL.on = true; FOL.top = FOL.mine = l.scrollTop; } folFix(); folGo(); } else l.scrollTop = l.scrollHeight; unseen = 0; j.hidden = true; return; }
  unseen += n; j.hidden = false; jumpTxt(); /* no count: Working pill updates inflate it */
}
// #251 jump pill = the live middle status while busy (Working pill's text), else New!
function jumpTxt() { const j = $('jump'), w = busy[cur] && !$('workpill').hidden; j.classList.toggle('on', w); j.lastChild.textContent = w ? $('worktext').textContent : unseen ? 'New!' : ''; }
$('log').addEventListener('scroll', () => { const j = $('jump'), e = atEnd(); if (e && !j.hidden) { unseen = 0; j.hidden = true; } else if (!e && j.hidden && busy[cur]) { j.hidden = false; jumpTxt(); } }, {passive: true}); // #251 scrolled up mid-turn → status pill floats at the bottom
// #424 log shrinks (composer grew: thumbs, more lines) → scrollTop stays ∴ last msg slid under the dock fade; was at end → stay at end
{ let wasEnd = true; $('log').addEventListener('scroll', () => { wasEnd = atEnd(); }, {passive: true}); new ResizeObserver(() => { if (wasEnd && !folOn()) $('log').scrollTop = $('log').scrollHeight; }).observe($('log')); }
// #327 term grid: every block child of .col padded (margin-bottom) to a whole 20px row ∴ next block starts on a row; inline notes skipped (line box = 20px already)
const LH = 20; // the composer's row height
new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.isConnected) linkify(n); }).observe($('log'), {childList: true, subtree: true});
// Claude's reply right after a failed tool: a code-picked lead-in line above it and a closing phrase after it.
// Picked by a hash of the reply, so a redraw shows the same words.
const OOPS = ['Whoops! My bad!', 'Uh-oh!', 'My mistake, sorry!', 'Oh no!', 'Oops!', 'Ah, that went wrong.', 'Hmm, that didn\'t work.', 'Oh dear!', 'Sorry about that!', 'Well, that\'s not right.'],
  OOPS_END = ['I\'ll try to avoid this mistake in the future.', 'I\'ll try not to do this again.', 'I\'ll avoid this issue next time.', 'Noted for next time.', 'I\'ll be more careful with this.', 'Lesson learned.'],
  OOPS_PERM = ['I\'ll try another method...', 'I\'ll try another tool...', 'I\'ll try another way...', 'I\'ll see if I can work around this...'],
  PERM_RX = /permission|denied|not allowed|haven't granted|EACCES|EPERM|not permitted/i;
function oops(el, e, err) {
  const m = el.querySelector('.msg.claude'), h = parseInt(sugKey(e.text + (e.ts || '')), 36) >>> 0, pick = a => a[h % a.length];
  if (!m) return;
  m.insertAdjacentHTML('afterbegin', `<p class="oops">${esc(pick(OOPS))}</p>`);
  if (/\?\s*$/.test(e.text)) return; // asks the user something: no "I'll try" promise after it
  const end = esc(pick(PERM_RX.test(err) ? OOPS_PERM : OOPS_END)), p = m.lastElementChild;
  p?.tagName === 'P' && p.className !== 'oops' ? p.insertAdjacentHTML('beforeend', `<span class="oops"> ${end}</span>`) : m.insertAdjacentHTML('beforeend', `<p class="oops">${end}</p>`);
}
// Group thread (setting UI.gt): what Pubbi and its helper agents say to each other in one turn = one row.
// Out: Agent/Task prompts and SendMessage; back: the agent's result. ids maps call ids, agent ids and names to the agent type.
const GT_RE = /^(Task|Agent|SendMessage)$/;
const gtName = n => n === 'Pubbi' ? n : roleOf({name: n});
const gtAv = n => n === 'Pubbi' ? '<svg class="av"><use href="#i-logo"/></svg>' : face(AGENTS?.find(a => a.name === n)?.face || n, 16);
// who can be @-mentioned: Pubbi plus every enabled agent ('' type = Pubbi)
const gtNames = () => { const off = SET?.off || [];
  return [['Pubbi', ''], ...[...(S.agents_on ? (AGENTS || []).filter(a => a.on) : []), ...(CCAG || []).filter(a => !off.includes('agent:' + a.name))].map(a => [roleOf(a), a.name])]; };
function gtPut(box, e) {
  let t = box._gt;
  if (e.kind === 'tool' && !e.parent && GT_RE.test(toolName(e))) {
    if (!t) { t = box._gt = {ms: [], ids: new Map(), el: document.createElement('div')}; t.el.className = 'gthread' + (e.old ? ' old' : '');
      t.el.innerHTML = `<button class="gth" onclick="this.parentElement.classList.toggle('open')"></button><div class="gtb"><div class="gml"></div>`
        + `<div class="gtr"><input class="grow" placeholder="Reply to Pubbi, or @name for an agent" onkeydown="if(event.key==='Enter')gtSend(this)"><button class="ib" data-tip="Send" onclick="gtSend(this.previousElementSibling)">${icon('reply')}</button></div><div class="gtat"></div></div>`;
      box.appendChild(t.el); }
    const d = e.detail || {}, sm = toolName(e) === 'SendMessage', type = sm ? t.ids.get(d.to) || d.to || 'agent' : d.subagent_type || 'general-purpose';
    t.ms.push({from: 'Pubbi', to: type, text: sm ? String(d.message ?? d.content ?? '') : d.prompt || d.description || '', ts: e.ts});
    if (e.id) t.ids.set(e.id, sm ? '' : type); // '' = a SendMessage call: its result is only a delivery note
    if (d.name) t.ids.set(d.name, type);
    gtDraw(t); return true;
  }
  if (!e.result_of || !t?.ids.has(e.result_of)) return false;
  const type = t.ids.get(e.result_of), txt = e.text || '', aid = txt.match(/agentId:\s*(\w+)/)?.[1];
  if (aid && type) t.ids.set(aid, type);
  if (type && (e.kind === 'err' || !/^Async agent launched/.test(txt))) { t.ms.push({from: type, to: 'Pubbi', text: txt.replace(/\n*agentId:[\s\S]*$/, '').trim(), err: e.kind === 'err', ts: e.ts}); gtDraw(t); }
  return true;
}
function gtDraw(t) {
  const who = [...new Set(t.ms.flatMap(m => [m.from, m.to]))].filter(n => n !== 'Pubbi');
  t.el.querySelector('.gth').innerHTML = `<span class="gtav">${['Pubbi', ...who].map(gtAv).join('')}</span><b>${esc(['Pubbi', ...who].map(gtName).join(', '))}</b>`
    + `<span class="pill dim">${t.ms.length} message${t.ms.length === 1 ? '' : 's'}</span>${icon('chev')}`;
  t.el.querySelector('.gml').innerHTML = t.ms.map(m => `<div class="gm${m.err ? ' err' : ''}">${m.from === 'Pubbi' ? gtAv(m.from) : `<span data-ag="${esc(m.from)}">${gtAv(m.from)}</span>`}<div class="grow"><div class="cm"><b${m.from === 'Pubbi' ? '' : ` data-ag="${esc(m.from)}"`}>${esc(gtName(m.from))}</b><span>${esc(tm(m.ts))}</span></div>`
    + `<div class="gmt" onclick="event.target.closest('a,button') || getSelection().toString() || this.classList.toggle('full')"><span class="at">@${esc(gtName(m.to))}</span> ${md(m.text)}</div></div></div>`).join('');
  t.el.querySelector('.gtat').innerHTML = ['Pubbi', ...who].map(n => `<button class="btn ghost sm" onclick="gtAt(this, '${esc(gtName(n))}')">@${esc(gtName(n))}</button>`).join('');
}
const gtAt = (b, n) => { const i = b.closest('.gtb').querySelector('input'); const o = gtNames().map(x => x[0]).find(r => i.value.startsWith('@' + r + ' '));
  i.value = '@' + n + ' ' + (o ? i.value.slice(o.length + 2) : i.value); i.focus(); };
// a reply goes through the normal send path (filing, queue, mid-turn); "@Agent text" asks Pubbi to pass it on
function gtSend(inp) {
  let v = inp.value.trim(); if (!v) return;
  const m = gtNames().find(([r]) => v.toLowerCase().startsWith('@' + r.toLowerCase()));
  if (m) { const rest = v.slice(m[0].length + 1).trim(); v = m[1] ? `To the ${m[1]} agent (SendMessage if it still runs, else start it): ${rest}` : rest; }
  if (!v) return;
  inp.value = ''; sayNow(v);
}
function sayNow(v) {
  const k = $('prompt').value, ka = atts[cur], ed = editing[cur]; // the composer's own draft stays put
  delete editing[cur]; atts[cur] = []; $('prompt').value = v; send();
  $('prompt').value = k; atts[cur] = ka; if (ed) editing[cur] = ed; grow(); drawAtts(); keepDraft();
}
// consecutive tool lines share one compact group in chat view; the same call again bumps "×N" on its line; click → what it did
function put(box, e) {
  if (e.part === 'preview' && e.old) return; // an earlier session's preview
  if (e.kind === 'user') box._gt = null; // a new turn starts a new thread
  if (UI.gt && gtPut(box, e)) return;
  const el = entry(e);
  if (!el) return;
  if (e.kind === 'tool') {
    // a run of tool calls = one terminal window; tabs: shell commands, then one per file / other tool; the newest shows
    // (until a tab is clicked); its lines = each call, click one → just that call's details/output
    let g = box.lastElementChild;
    if (!g?.classList.contains('tools') || !!g._old !== !!e.old) { g = document.createElement('div'); g.className = 'tools termcard' + (e.old ? ' old' : ''); g._old = e.old; g._tabs = new Map();
      if (!box.lastElementChild?.matches('.crow.claude')) { // #189 card opens Claude's turn → its avatar/name row sits above it (fixed; no jump)
        const h = chatRow('claude', document.createDocumentFragment(), e.ts || (e.old ? '' : new Date().toISOString())); h.classList.add('thead');
        const a = document.createElement('span'); a.className = 'tav'; a.append(h.firstElementChild); h.prepend(a); box.appendChild(h); }
      box.appendChild(g); hatch(box, g); }
    const d = e.detail || {}, name = toolName(e), sh = /^(Bash|PowerShell)$/.test(name) && typeof d.command === 'string',
      f = d.file_path || d.notebook_path, key = sh ? 'sh' : f ? 'f:' + f : 't:' + name;
    let t = g._tabs.get(key);
    if (!t) g._tabs.set(key, t = {label: sh ? name : f ? shortPath(f).split(/[\\/]/).pop() : name, title: f ? shortPath(f) : name, es: []});
    t.es.push(e); (g._all ||= []).push(e); g._last = key; if (!g._pin) g._on = key;
    if (name === 'Read' && /\.(png|jpe?g|gif|webp|bmp)$/i.test(f || '')) (box._shots ||= []).includes(f) || box._shots.push(f);
    return drawAct(g);
  }
  if (e.kind === 'err') { // #107: red dot + bold "what → tool failed" (most recent tool call), else "Error"
    const g = box.lastElementChild?.classList.contains('tools') && box.lastElementChild, t = g && g._tabs.get(g._last);
    el.innerHTML = `<span class="et"${t ? ` title="${esc(t.title)}"` : ''}><span class="edot"></span>${t ? esc(toolName(t.es.at(-1))) + ' failed' : 'Error'}</span><span class="eo"></span>`;
    el.lastChild.append(e.text); el._err = e.text; el.classList.toggle('step', !!e.result_of); // of one step: never shown in the simple view
    if (t) { el.classList.add('efold'); el.firstChild.onclick = () => el.classList.toggle('open'); } // a failed tool starts collapsed to its title
  }
  if (e.kind === 'claude') { const pv = box.querySelector('.qpin')?.previousElementSibling || box.lastElementChild; if (pv?._err != null) oops(el, e, pv._err); }
  if (e.kind === 'claude' && box._shots?.length) { // images Claude read since its last message → thumbs on this one
    const imgs = box._shots.map(f => ({path: f, name: f.split(/[\\/]/).pop().replace(/^[0-9a-f]{8,}-(?!\d+\.\w+$)/, '')})); box._shots = []; // #239 att_save = <id>-<attachment stem>.<ext> → show the attachment's own name
    const th = document.createElement('div'); th.className = 'thumbs read'; el.querySelector('.msg')?.prepend(th);
    th.innerHTML = `<span class="tcap">Looked at ${imgs.map(x => esc(x.name)).join(', ')} while working</span>`; // #333 caption ∵ bare thumb read as "this message is about that image"
    imgs.forEach((x, k) => { const im = document.createElement('img'); im.title = x.path; th.append(im);
      shotUrl(x.path).then(u => { x.url = im.src = u; }, () => im.remove());
      im.onclick = () => openViewer(imgs.filter(y => y.url), imgs.filter(y => y.url).indexOf(x), null); });
  }
  const tg = box.lastElementChild;
  if (e.kind === 'claude' && tg?.classList.contains('tools')) { // right after a terminal card → a reply to it: curved arrow + what ran
    const t = tg._tabs.get(tg._last), d = t.es.at(-1).detail || {}, r = document.createElement('div');
    r.className = 'rto'; r.title = 'Reply to ' + t.label + ': ' + ((d.command || '').split('\n')[0] || d.file_path || d.pattern || t.title);
    r.innerHTML = icon('reply'); // the card sits right above: no repeated header text
    r.onclick = () => { tg.scrollIntoView({block: 'nearest', behavior: 'smooth'}); tg.classList.remove('flash'); void tg.offsetWidth; tg.classList.add('flash'); };
    el.classList.add('reply'); el.querySelector('.msg.claude')?.prepend(r);
  }
  if (el.classList.contains('crow')) { // same speaker right above → no second avatar/name; #204 after a card/reply note = new bubble → own head
    const prev = box.lastElementChild;
    if (prev?.classList.contains('crow') && prev.classList.contains(e.kind) && !prev.matches('.reply, .thead')) el.classList.add('cont');
  }
  if (e.old) el.classList.add('old');
  const qs = box.querySelector('.qpin');
  if (el._txt) { const pv = qs ? qs.previousElementSibling : box.lastElementChild; // #463 same plain note again right after → one row "×N", time range on its head
    if (pv?._txt === el._txt) { pv.dataset.n = '×' + (pv._n = (pv._n || 1) + 1); const h = pv._head || pv;
      if (e.ts && h._t0) h.dataset.ts = h._t0 === tm(e.ts) ? h._t0 : `${h._t0} – ${tm(e.ts)}`; return; } }
  if (e.kind === 'note') { // #363 status notes in a row = one stack: head shows "first – last" time, See report moves to the bottom
    const pv = qs ? qs.previousElementSibling : box.lastElementChild;
    if (pv?.matches('.msg.note')) { const h = pv._head || pv; el._head = h; el.classList.add('nrun'); delete el.dataset.ts;
      if (e.ts && h._t0) h.dataset.ts = h._t0 === tm(e.ts) ? h._t0 : `${h._t0} – ${tm(e.ts)}`;
      const rb = pv.querySelector('.btn[onclick^="repOpen"]'); if (rb && !el.dataset.rid) { el.dataset.rid = pv.dataset.rid; el.append(' ', rb); } }
    else el._t0 = el.dataset.ts; }
  qs ? box.insertBefore(el, qs) : box.appendChild(el);
  if (e.kind !== 'user' && !box._swap) hatch(box, el);
}
// live log + skeleton showing: the new row grows out of the Working… pill, and the skeleton respawns below it
function hatch(box, el) {
  const s = $('skel').firstElementChild;
  if (!box.isConnected || $('skel').hidden) return;
  $('skelts').textContent = tm(new Date().toISOString()); // skeleton's time = the latest post
  el.classList.add('born'); s.classList.remove('respawn'); void s.offsetWidth; s.classList.add('respawn');
  workTick(); // #189 new head row → skeleton drops its avatar now, not on the next 1s tick
}
// file → blob URL, cached per path (ponytail: never revoked; fine for a session's handful of screenshots)
const SHOTS = new Map();
const shotUrl = f => SHOTS.get(f) || (SHOTS.set(f, call('read_image', {path: f}).then(b => URL.createObjectURL(new Blob([b])))
  .catch(e => { SHOTS.delete(f); throw e; })), SHOTS.get(f));
const TICON = {Edit: 'new', MultiEdit: 'new', Write: 'file', NotebookEdit: 'new', Read: 'doc', Grep: 'search', Glob: 'search', LS: 'folder'};
// inside the project → relative; elsewhere the full path
const shortPath = f => { const r = (P()?.path || '').replace(/[\\/]+$/, ''); return r && f.toLowerCase().startsWith(r.toLowerCase()) ? f.slice(r.length + 1) : f; };
// Pubbi's own process: handover files and its MCP tools (shown as the pill instead)
const isProcess = e => e.kind === 'tool' && (/^mcp__clauracle__/.test(e.text) || /(^|[\\/])(HANDOVER|CHANGES|PLAN)\.md$/i.test(e.detail?.file_path || ''));
function entry(e) {
  if (e.kind === 'ask') return askCard(e);
  if (e.kind === 'answered') return answeredCard(e);
  if (e.kind === 'part') return partRow(e);
  if (isProcess(e)) return null;
  if (e.kind === 'claude' && /^No response requested\.?$/.test(e.text.trim())) return null; // Claude's filler after a restart call
  if ((e.kind === 'out' || e.kind === 'think')) return null;
  if (e.kind === 'note' && /^Queue is empty/.test(e.text)) return null; // #363 noise in the status stack; still in logs (stop reason, line ~3545)
  const d = document.createElement('div');
  d.className = 'msg ' + e.kind;
  if (e.kind === 'user' && e.images?.length) { // older entries: url strings; newer: {url, name}
    const imgs = e.images.map((x, k) => typeof x === 'string' ? {url: x, name: `image ${k + 1}`} : x);
    d.innerHTML = `<div class="thumbs">${imgs.map(x => `<img src="${x.url}" title="${esc(x.name)}">`).join('')}</div>`;
    d.querySelectorAll('.thumbs img').forEach((im, k) => im.onclick = () => openViewer(imgs, k, null));
    d.insertAdjacentHTML('beforeend', refPills(bare(e.text), [...imgs.map(x => x.name), ...fnames(e.text)]) + filedTags(e));
  }
  else if (e.kind === 'claude') d.innerHTML = md(e.text) + (e.cmd ? cmdOpts(e.cmd, e.text) : '');
  else if (e.kind === 'user') { d.innerHTML = refPills(bare(e.text), fnames(e.text)) + filedTags(e); userChips(d); }
  else if (e.pill) d.innerHTML = `<span class="npill${e.rb ? ' on' : builds[cur]?.busy && e === logs[cur]?.findLast(x => x.pill && !x.rb) ? ' on' : ''}">${icon(e.pill)}${esc(e.text)}</span>`; // #244 Thinking-pill look; shimmer while its build runs (#247 rb = report being written)
  else { d.textContent = e.kind === 'note' ? plainNote(e.text) : e.text; if (e.kind === 'note' && !e.act && !e.rid) d._txt = e.text; } // #463 _txt = collapsible repeat key
  if (e.kind === 'user' && e.texts?.length) { // big pastes stay chips in the bubble (texts saved in the log entry → open after a restart too)
    d.insertAdjacentHTML('beforeend', `<div class="tpills">${e.texts.map((x, k) => `<button class="rpill tchip" data-k="${k}">${icon('doc')}${esc(stem(x.name))} | ${tsize(x.text)}</button>`).join('')}</div>`);
    d.querySelectorAll('.tpills .tchip').forEach(b => b.onclick = () => textView(stem(e.texts[+b.dataset.k].name), e.texts[+b.dataset.k].text)); }
  // #169 ticks after the chain: as its own if, its `else` overwrote md() replies with plain text
  if (e.kind === 'user' && e.st) USEREL.set(e, d); // #248 tick sits after the timestamp (row head), not in the bubble
  if (e.kind === 'note' && e.ts) d.dataset.ts = tm(e.ts); // shown above via CSS ::before
  if (e.rid) d.dataset.rid = e.rid;
  if (e.act === 'pdf') { d.insertAdjacentHTML('beforeend', ` <button class="btn sm">${icon('pdf')}${esc(e.file.split(/[\\/]/).pop())}</button>`); d.lastElementChild.onclick = () => openPdf(e.file); }
  if (e.fix?.label) { d.insertAdjacentHTML('beforeend', ` <button class="btn sm">${esc(e.fix.label)}</button>`); d.lastElementChild.onclick = () => fixGo(e.fix.url); }
  if (e.kind === 'note' && NOTEACT[e.act]) d.insertAdjacentHTML('beforeend', ` <button class="btn sm" onclick="${NOTEACT[e.act][1]}">${NOTEACT[e.act][0]}</button>`);
  if ((e.kind !== 'user' && e.kind !== 'claude')) return d;
  if (e.kind === 'claude') d.querySelectorAll(':not(pre) > code').forEach(fileChip);
  const row = chatRow(e.kind, d, e.ts); rxDraw(row, e); if (e.kind === 'user' && e.st) row.querySelector('.cm').insertAdjacentHTML('beforeend', tickHtml(e));
  return row;
}
// reactions: thumbs on Pubbi's messages (told to the AI once, with the next message; a thumbs down at once while it works), Pubbi's own on the user's (tool `react`; filed as a task = thumbs up)
function rxDraw(row, e) {
  const cb = row.querySelector('.cb'); cb.querySelector('.rx')?.remove();
  if (e.kind === 'claude') { if (e.cmd || !e.ts) return;
    cb.insertAdjacentHTML('beforeend', `<span class="rx">${['up', 'down'].map(k => `<button class="${k}${e.re === k ? ' on' : ''}" data-rx="${k}" aria-pressed="${e.re === k}" title="${k === 'up' ? 'Good, more like this' : 'Not like this'}">${icon('thumb')}</button>`).join('')}</span>`);
    cb.lastElementChild.onclick = ev => { const k = ev.target.closest('[data-rx]')?.dataset.rx; if (k) rxSet(row, e, k); }; }
  else { const r = e.re || (filedTags(e) ? '👍' : ''); if (r) cb.insertAdjacentHTML('beforeend', `<span class="rx mine" title="${e.re ? 'From Pubbi' : 'On the task list'}">${esc(r)}</span>`); }
  row.classList.toggle('reacted', !!cb.querySelector('.rx :is(.on), .rx.mine'));
}
function rxSet(row, e, k) { const pid = cur; if (e.re === k) delete e.re; else e.re = k; rxDraw(row, e); saveLog(pid);
  if (e.re === 'down' && busy[pid] && !RESTARTING) { const es = rxNew(pid), t = rxTxt(es); call('send_mid', {pid, text: t.trim(), work: null}).then(ok => ok && rxTold(pid, es), () => {}); } }
const rxNew = pid => (logs[pid] || []).slice(-200).filter(e => e.kind === 'claude' && (e.re || '') !== (e.reT || '')).map(e => [e, e.re]);
const rxTxt = es => es.length ? `\n\n(Reactions from the user to your earlier messages, only a signal: don't answer them, adjust. ${es.map(([e, r]) => `${r === 'up' ? 'Thumbs up: more like this' : r === 'down' ? 'Thumbs down: not like this' : 'Took the reaction back'}, on "${bare(e.text).trim().replace(/\s+/g, ' ').slice(0, 160)}"`).join('; ')})` : '';
const rxTold = (pid, es) => { if (!es.length) return; es.forEach(([e, r]) => { if (r) e.reT = r; else delete e.reT; }); saveLog(pid); };
// Pubbi's reaction: on the user's newest message
function rxFrom(pid, emoji) { const e = (logs[pid] || []).findLast(x => x.kind === 'user' && !x.cont && !/^(Continue: |Carry on with the next task)/.test(x.text)); if (!e) return; e.re = emoji; saveLog(pid);
  const row = pid === cur && USEREL.get(e)?.closest('.crow'); if (row) rxDraw(row, e); }
// the simple view says the status lines in plain words (only what is shown: the log keeps the text other code looks for)
const PLAIN = [[/^Resumed session$/, 'Picking up where we left off'], [/^Fresh session(, continued from the plan)?$/, 'A fresh start, with a clear head'], [/^Resumed after a restart$/, 'Back after a restart'],
  [/^Pubbi restarted mid-turn: resuming.*/, 'Pubbi restarted and carries on'], [/^A limit reset: resuming\.?$/, 'The limit is over, carrying on'], [/^Limit hit mid-task: carrying on\.?$/, 'Reached a limit, carrying on'],
  [/^Writing the handover, then the context gets cleared\.?$/, 'Noting where we are, then a fresh start'], [/^Pushed (\d+) commits?\b.*/, 'Saved to GitHub'], [/^Committed and pushed$/, 'Saved to GitHub'], [/^Pushed$/, 'Saved to GitHub'],
  [/^Auto-push failed: /, 'Could not save to GitHub: '], [/^Smart build: no build\/run step set yet.*/, 'I do not know how to build this yet, set it up in the project settings'], [/^Smart build: .*…$/, 'Building…']];
const plainNote = t => { if (!document.body.classList.contains('simple')) return t; const r = PLAIN.find(([x]) => x.test(t)); return r ? t.replace(r[0], r[1]) : t; };
// a file of the project named in a message = a coloured chip that opens it
const CHIPC = {image: '#e0679b', doc: '#d9a13b', code: '#5b9bf0'};
const FILE_RE = /^(?:[a-z]:[\\/])?(?:[\w.@ -]+[\\/])*[\w@-][\w.@-]*\.(?:png|jpe?g|gif|webp|bmp|svg|ico|md|txt|pdf|docx?|csv|log|js|mjs|cjs|ts|tsx|jsx|rs|py|go|java|c|cpp|h|cs|rb|php|html?|css|scss|json|toml|ya?ml|sh|ps1|kt|swift|vue|svelte|astro|sql|gd|tscn|lua|xml)(?::\d+(?:-\d+)?)?$/i;
function fileChip(c) { const t = (c.dataset.f || c.textContent).trim(); if (!FILE_RE.test(t) || /^(node|next|nuxt|vue|three|react|express|d3)\.js$/i.test(t)) return;
  const n = t.replace(/:\d+(-\d+)?$/, '').replace(/\\/g, '/'), k = /\.(png|jpe?g|gif|webp|bmp|svg|ico)$/i.test(n) ? 'image' : /\.(md|txt|pdf|docx?|csv|log)$/i.test(n) ? 'doc' : 'code', pid = cur;
  const name = c.dataset.f ? c.textContent : n.split('/').pop(); c.className = 'fchip'; c.style.setProperty('--cc', CHIPC[k]); c.title = 'Open ' + n; c.innerHTML = `${icon(fIcon(n))}<span>${esc(name)}</span>`;
  c.onclick = () => pid === cur && openFile(/^([a-z]:|\/)/i.test(n) ? n : P().path.replace(/[\\/]+$/, '') + '/' + n.replace(/^\.\//, '')); }
// file names in the user's own message become the same chips (the text itself stays as it was sent)
function userChips(d) { for (const n of [...d.childNodes]) { if (n.nodeType !== 3) continue; const parts = n.data.split(/(\s+)/); if (!parts.some(x => FILE_RE.test(x.replace(/^["'(]+|["'),.;:!?]+$/g, '')))) continue;
  n.replaceWith(...parts.flatMap(x => { const t = x.replace(/^["'(]+|["'),.;:!?]+$/g, ''), i = x.indexOf(t); if (!t || !FILE_RE.test(t)) return [x]; const c = document.createElement('code'); c.textContent = t; fileChip(c); return [x.slice(0, i), c, x.slice(i + t.length)]; })); } }
// note buttons (#170 Built! / Build failed): label, handler (cur = the project shown)
/* a Run, Build or Deploy press: the button spins until the step is under way (Run: until the project prints its address, at most 25 s), then a toast says how it went */
const RUNWAIT = {};
async function stepGo(btn, step, pid = cur) {
  if (btn?.disabled) return; const h = btn?.innerHTML, busy = {run: 'Starting…', deploy: 'Deploying…', build: 'Building…'}[step] || 'Working…';
  if (btn) { btn.disabled = true; btn.innerHTML = `<i class="spin"></i>${busy}`; }
  try {
    const seen = step === 'run' && new Promise(res => { const t = setTimeout(() => res(''), 25e3); RUNWAIT[pid] = l => { const u = l.match(URL_RX)?.[0]; if (u) { clearTimeout(t); res(u); } }; });
    const ok = await call('run_step', {pid, step});
    if (!ok) toast(`The ${step} step didn't start: see its output in Build & Release.`, 'err', ['See output', () => rightTab('build')]);
    else if (seen) { const u = await seen; toast(u ? `The project is running at ${u}.` : 'The project started but printed no address yet: see its output in Build & Release.', u ? 'ok' : 'warn'); }
    else toast({deploy: 'Deployed.', build: 'Built.'}[step] || 'Done.', 'ok');
  } catch (e) { toast(`The ${step} step failed: ${e}`, 'err'); }
  delete RUNWAIT[pid]; if (btn?.isConnected) { btn.disabled = false; btn.innerHTML = h; }
}
const NOTEACT = {run: [icon('play') + 'Run', "stepGo(this, 'run')"], restart: ['Restart into it', "call('restart_into', {pid: cur})"], rep: [icon('list') + 'See report', 'repOpen(this.parentElement.dataset.rid)'], out: ['See output', "rightTab('build'); setTimeout(() => $('buildOut')?.scrollIntoView({block: 'nearest'}))"]};
// chat look: avatar (Pubbi's icon | your GitHub picture) + name | time over the bubble
const tm = ts => { const d = ts ? new Date(ts) : null; if (!d || isNaN(d)) return '';
  const t = d.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
  return d.toDateString() === new Date().toDateString() ? t : d.toLocaleDateString([], {day: 'numeric', month: 'short'}) + ', ' + t; };
// #418 message ID = 4 base36 chars of FNV-1a(ts + kind): stable across reloads (log keeps ts), no stored field. ponytail: 1.7M space, collisions per project ≈ never
const mid = (ts, kind) => { let h = 2166136261; for (const c of ts + kind) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0).toString(36).slice(-4).padStart(4, '0'); };
const midEntry = (pid, id) => (logs[pid] || []).findLast(e => e.ts && mid(e.ts, e.kind === 'user' ? 'user' : 'claude') === id); // ≠ user → 'claude' ∵ a .thead row's ts = its first tool entry's
function midRef(id) { const el = $('prompt'), v = el.value, s = el.selectionStart ?? v.length, e = el.selectionEnd ?? s, r = `#[${id}]`; // reply ref, like attRef; #427 #[id] (was @[^id]: ^ read as "the one above"; #N alone = task)
  el.setRangeText((s && !/\s/.test(v[s - 1]) ? ' ' : '') + r + (e < v.length && /\s/.test(v[e]) ? '' : ' '), s, e, 'end'); el._pv = el.value; el.focus(); grow(); keepDraft(); }
function midJump(id) { const el = $('log').querySelector(`.crow[data-mid="${id}"]`); if (!el) return toast('That message is no longer in the history', 'info');
  el.scrollIntoView({behavior: 'smooth', block: 'center'}); el.classList.remove('jumphl'); void el.offsetWidth; el.classList.add('jumphl'); }
// sent text: "@[^id]" alone means nothing to Claude → quote what it points at (first 400 chars)
const midTxt = (pid, t) => [...new Set([...t.matchAll(/(?:#|@\[\^)\[?(\w{4})\]/g)].map(m => m[1]))].map(id => { const e = midEntry(pid, id);
  return e ? `\n\n(#[${id}] = reply reference to ${e.kind === 'user' ? 'my' : 'your'} earlier message: "${bare(e.text).trim().slice(0, 400).replace(/\n+/g, ' ')}${e.text.length > 400 ? '…' : ''}")` : ''; }).join('');
// a speech bubble is one line drawn to its size: corners and tail keep their shape, only the straight sides grow (simple view; the user's is mirrored by CSS)
const TAIL = '<svg class="tail" aria-hidden="true"><path class="t1"/><path class="t0"/></svg>'; // with its tail, and without (not the last of a run)
function bubPath(w, h, tail, o = 1) { const R = w - o, B = h - o, sq = LOOK.corners === 'square', k = h < 60 ? .85 : 1, r = sq ? 3 : Math.min(22, h / 2 - o), l = !tail ? r : sq ? 3 : Math.max(2, Math.min(22, (h - 2 * o - 23 * k) / 2)), c = (...n) => 'c' + n.map(x => x * k).join(' ');
  return `M${o + l} ${o}H${R - r}a${r} ${r} 0 0 1 ${r} ${r}V${B - r}a${r} ${r} 0 0 1 ${-r} ${r}H${o + l}a${l} ${l} 0 0 1 ${-l} ${-l}` + (tail ? `V${B - l}v${-k}${c(-1, -4, -6, -3, -11, -3)}${c(-4, 0, -4, -3, -1, -5)}${c(7, -4, 12, -8, 12, -14)}` : '') + `V${o + l}a${l} ${l} 0 0 1 ${l} ${-l}Z`; }
function bubDraw(m) { const own = m.id === 'composer', s = own ? $('ctail') : m.parentNode?.querySelector(':scope > .tail'), w = m.offsetWidth, h = m.offsetHeight; if (!s || !w || !document.body.classList.contains('simple')) return;
  s.style.cssText = `left:${own ? -m.clientLeft : m.offsetLeft}px;top:${own ? -m.clientTop : m.offsetTop}px;width:${w}px;height:${h}px`; s.firstChild.setAttribute('d', bubPath(w, h, 1)); s.lastChild.setAttribute('d', bubPath(w, h, 0)); }
const BUBS = new ResizeObserver(es => es.forEach(e => bubDraw(e.target)));
const bubsDraw = () => { if (typeof botOutline !== 'function') return; /* at startup bot.js isn't loaded yet; it draws itself */ document.querySelectorAll('#log .crow .msg').forEach(bubDraw); bubDraw($('composer')); document.querySelectorAll('#botbub, .botbub').forEach(b => botOutline(b)); }; // the view or the corners changed, not the size
function chatRow(kind, inner, ts) {
  const w = document.createElement('div'), me = P()?.gh, id = ts && mid(ts, kind);
  w.className = 'crow ' + kind; if (id) w.dataset.mid = id;
  w.innerHTML = (kind === 'claude' ? '<svg class="av"><use href="#i-logo"/></svg>' : me ? avGh(me) : `<span class="av" style="background:var(--accent)">${icon('user')}</span>`)
    + `<div class="cb"><div class="cm"><b>${kind === 'claude' ? 'Pubbi' : esc(S.you?.nick || me || 'You')}</b>${ts ? `<span>${esc(tm(ts))}</span>` : ''}${id ? `<button class="mid" data-tip="Reply to this message (adds #[${id}] to your message)" onclick="midRef('${id}')">#${id}</button>` : ''}</div></div>`;
  const cb = w.querySelector('.cb'); cb.append(inner); cb.insertAdjacentHTML('afterbegin', TAIL); const m = cb.querySelector(':scope > .msg'); if (m) BUBS.observe(m);
  return w;
}
// ponytail: shell colouring by regex (strings, $vars, -flags, | ; && operators, # comments, command words); not a parser
function shHi(src) {
  const re = /("(?:[^"\\]|\\.)*"?|'[^']*'?)|(\$\{[^}]*\}|\$[\w:]+)|((?<=\s)--?[A-Za-z][\w-]*)|(\|\||&&|[|;])|((?:^|(?<=\s))#[^\n]*)/g;
  let out = '', i = 0, cmd = true; // cmd: the next bare word starts a command
  const plain = t => { const m = cmd && /^(\s*)(\S+)/.exec(t);
    if (!m) return esc(t); cmd = false; return esc(m[1]) + `<span class="sh-c">${esc(m[2])}</span>` + esc(t.slice(m[0].length)); };
  for (const m of src.matchAll(re)) {
    out += plain(src.slice(i, m.index)); i = m.index + m[0].length;
    const k = m[1] ? 's' : m[2] ? 'v' : m[3] ? 'f' : m[4] ? 'o' : 'm';
    out += `<span class="sh-${k}">${esc(m[0])}</span>`;
    if (k === 'o') cmd = true; else if (k !== 'm') cmd = false;
  }
  return out + plain(src.slice(i));
}
const toolName = e => e.text.replace(/^↳ /, '').split(' ')[0];
// one line per call: shell → prompt + coloured command; else icon, tool, short gist (pattern / ±lines / …)
function actLine(e) {
  const d = e.detail || {}, n = toolName(e), lc = s => (s || '').split('\n').length;
  if (typeof d.command === 'string') return `<span class="sh-p">${n === 'PowerShell' ? 'PS&gt;' : '$'}</span> ${shHi(d.command)}`;
  const gist = 'old_string' in d ? (([r, a]) => `−${r} +${a}`)(dstat(d.old_string, d.new_string)) : Array.isArray(d.edits) ? `${d.edits.length} edits`
    : typeof d.content === 'string' ? `${lc(d.content)} lines` : d.pattern || d.query || d.url || d.description || d.prompt || (d.offset ? `from line ${d.offset}` : '');
  return `${TICON[n] ? icon(TICON[n]) : icon('term')} <span class="sh-c">${esc(n)}</span>${fpath(d)} <span class="sh-m">${esc(String(gist).slice(0, 200))}</span>`;
}
const fpath = d => (d = d.file_path || d.notebook_path || d.path) ? ` <span class="sh-s">${esc(d)}</span>` : ''; // full path on file rows, like the preview
// consecutive calls of one tool (outside the shell tab) = one row: Edit ±lines summed, ×N; click → all their diffs
function runLine(es) {
  if (es.length === 1) return actLine(es[0]);
  const n = toolName(es[0]), ds = es.map(e => e.detail || {});
  const st = ds.every(d => 'old_string' in d) && ds.map(d => dstat(d.old_string, d.new_string)), gist = st ? `−${st.reduce((s, x) => s + x[0], 0)} +${st.reduce((s, x) => s + x[1], 0)}` : '';
  return `${TICON[n] ? icon(TICON[n]) : icon('term')} <span class="sh-c">${esc(n)}</span>${fpath(ds[0])} <span class="sh-m">${gist}</span> <small class="sh-m">×${es.length}</small>`;
}
// a closed card in the simple view: what was done, in words
function actSum(g) { const all = [...g._tabs.values()].flatMap(t => t.es), of = rx => all.filter(e => rx.test(toolName(e))), names = l => [...new Set(l.map(e => (e.detail?.file_path || e.detail?.notebook_path || '').split(/[\\/]/).pop()).filter(Boolean))];
  const ed = names(of(/^(Edit|MultiEdit|Write|NotebookEdit)$/)), rd = of(/^(Read|Grep|Glob)$/).length, sh = of(/^(Bash|PowerShell)$/).length, web = of(/browser|^Web/).length, rest = all.length - of(/^(Edit|MultiEdit|Write|NotebookEdit|Read|Grep|Glob|Bash|PowerShell)$|browser|^Web/).length;
  const s = [ed.length && `changed ${ed.length > 3 ? ed.length + ' files' : ed.join(', ')}`, rd && 'looked through the project', sh && (sh > 1 ? `ran ${sh} commands` : 'ran a command'), web && 'used the web', rest && !ed.length && !rd && !sh && !web && 'did some work'].filter(Boolean).join(', ');
  return s.charAt(0).toUpperCase() + s.slice(1); }
// the simple view shows a run of work as a few plain step lines, a star ticks each one; the newest is open while Pubbi works
const STEPDONE = {Reading: 'Read', Editing: 'Edited', Writing: 'Wrote', Running: 'Ran', Planning: 'Made a plan', Working: 'Worked', 'Searching the code': 'Searched the code', 'Looking through the files': 'Looked through the files',
  'Reading a web page': 'Read a web page', 'Searching the web': 'Searched the web', 'A helper is on it': 'A helper worked on it', 'Using the skill': 'Used the skill', 'Using the Browser tab': 'Used the Browser tab', Using: 'Used'};
function stepsHtml(g) { const s = [];
  for (const e of g._all || []) { const d = e.detail || {}, n = toolName(e), arg = (d.file_path || d.notebook_path || (typeof d.command === 'string' ? d.command.split('\n')[0].slice(0, 48) : '') || '').toString();
    const t = botDoing(`Running: ${n} ${arg}`), v = Object.keys(STEPDONE).sort((a, b) => b.length - a.length).find(k => t.startsWith(k)) || '', o = t.slice(v.length).trim(), l = s.at(-1);
    if (l && l.v === v && (!o || !l.o.includes(o))) { if (o) l.o.push(o); } else if (!l || l.v !== v) s.push({v, o: o ? [o] : []}); }
  const now = busy[cur] && !g._old && !g.nextElementSibling, more = s.length - 5, row = (x, on) => `<span class="step${on ? ' now' : ''}"><svg class="tk" viewBox="0 0 512 512"><use href="#i-logo"/></svg>${esc(on ? x.v : STEPDONE[x.v] || x.v)}${x.o.length ? ' <b>' + esc(x.o.slice(0, 3).join(', ') + (x.o.length > 3 ? ` and ${x.o.length - 3} more` : '')) + '</b>' : ''}</span>`;
  return `<div class="steps">${more > 0 ? `<span class="step">${more} earlier step${more > 1 ? 's' : ''}</span>` : ''}${s.slice(-5).map((x, i, a) => row(x, now && i === a.length - 1)).join('')}</div>`; }
function drawAct(g) {
  const on = g._tabs.get(g._on), last = on.es.at(-1), runs = [], n = [...g._tabs.values()].reduce((s, t) => s + t.es.length, 0); // n: entries in the whole card, shown as +N while collapsed
  on.es.forEach(e => { const r = runs.at(-1); g._on !== 'sh' && r && toolName(r[0]) === toolName(e) ? r.push(e) : runs.push([e]); });
  g.innerHTML = `<div class="tbar"><i></i><i></i><i></i><span class="ttabs">${[...g._tabs].map(([k, t]) =>
      `<button data-k="${esc(k)}" class="${k === g._on ? 'on' : ''}" title="${esc(t.title)}">${esc(t.label)}${t.es.length > 1 ? `<small>×${t.es.length}</small>` : ''}</button>`).join('')}</span>
    ${g._on === 'sh' ? '<button class="cp" title="Copy the last command">Copy</button>' : ''}<span class="tsum">${esc(actSum(g))}</span><button class="tx" title="${g._open ? 'Collapse' : 'Show all lines'}">${icon('chev')}</button></div>
    <div class="tl">${runs.map((es, i) => `<div data-i="${i}" title="${esc(es[0].detail?.description || 'Details')}"><span class="lt">${runLine(es)}</span>${i === runs.length - 1 && n > 1 ? `<small class="more">+${n}</small>` : ''}</div>`).join('')}</div>`;
  g.classList.toggle('open', !!g._open);
  g.querySelector('.tbar').onclick = e => { if (!e.target.closest('.ttabs button, .cp')) { g._open = !g._open; drawAct(g); } };
  g.querySelectorAll('.ttabs button').forEach(b => b.onclick = () => { g._on = b.dataset.k; g._pin = true; drawAct(g); });
  g.querySelectorAll('.tl > div').forEach(r => { r._es = runs[+r.dataset.i]; r.onclick = () => toolDlg(r._es, on.title); }); // _es: right-click menu
  if (busy[cur]) workTick(); // rebuilt rows → running ones get their shimmer back now, not on the next tick
  const cp = g.querySelector('.cp');
  if (cp) cp.onclick = () => { navigator.clipboard.writeText(last.detail.command); cp.textContent = 'Copied'; setTimeout(() => cp.textContent = 'Copy', 1200); };
  const tl = g.querySelector('.tl'); tl.scrollTop = tl.scrollHeight;
  // scroll only the tab strip; ≠ scrollIntoView ∵ that also scrolls #log → yanked a scrolled-up reader down on every tool update
  const ts = g.querySelector('.ttabs'), ob = ts.querySelector('.on');
  if (ob) { const a = ts.getBoundingClientRect(), b = ob.getBoundingClientRect();
    if (b.left < a.left) ts.scrollLeft += b.left - a.left; else if (b.right > a.right) ts.scrollLeft += b.right - a.right; }
  g.insertAdjacentHTML('beforeend', stepsHtml(g));
}
// ponytail: diff = common head/tail lines as context, the middle as -/+ blocks (no LCS); enough for Edit's small hunks
// [removed, added] line counts, same head/tail trim as diff() → the row's −/+ matches what the diff shows
function dstat(a = '', b = '') {
  const x = a ? a.split('\n') : [], y = b ? b.split('\n') : [];
  let h = 0, t = 0;
  while (h < x.length && h < y.length && x[h] === y[h]) h++;
  while (t < x.length - h && t < y.length - h && x[x.length - 1 - t] === y[y.length - 1 - t]) t++;
  return [x.length - h - t, y.length - h - t];
}
function diff(a = '', b = '') {
  const x = a ? a.split('\n') : [], y = b ? b.split('\n') : [];
  let h = 0, t = 0;
  while (h < x.length && h < y.length && x[h] === y[h]) h++;
  while (t < x.length - h && t < y.length - h && x[x.length - 1 - t] === y[y.length - 1 - t]) t++;
  const row = (c, l) => `<span class="${c}">${c === 'ctx' ? ' ' : c === 'del' ? '-' : '+'} ${esc(l)}\n</span>`;
  return `<pre class="diff">${[...x.slice(0, h).map(l => row('ctx', l)), ...x.slice(h, x.length - t).map(l => row('del', l)),
    ...y.slice(h, y.length - t).map(l => row('add', l)), ...x.slice(x.length - t).map(l => row('ctx', l))].join('')}</pre>`;
}
function toolDlg(es, title = es[0].text) {
  const body = es.map(e => (e => { const t = e.text.replace(/^↳ /, '').split(' ')[0];
    return `<div class="faint mono row" style="font-size:var(--fs-sm);gap:6px">${TICON[t] ? icon(TICON[t]) : icon('term')}<span style="overflow-wrap:anywhere;min-width:0">${esc(e.text)}</span></div>`; })(e) + (d => {
    if ('old_string' in d) return diff(d.old_string, d.new_string);
    if (Array.isArray(d.edits)) return d.edits.map(x => diff(x.old_string, x.new_string)).join('');
    if (typeof d.content === 'string') return diff('', d.content);
    // a command: coloured, then its output (the tool result paired by id, live sessions only)
    const out = e.id && (logs[cur] || []).find(x => x.result_of === e.id);
    if (typeof d.command === 'string') return `<pre class="diff termout">${shHi(d.command)}</pre>` + (out ? `<pre class="diff ${out.kind === 'err' ? 'errout' : ''}">${esc(out.text)}</pre>` : '');
    return `<pre class="diff">${esc(JSON.stringify(d, null, 2))}</pre>`; })(e.detail || {})).join('');
  // #247 in the File viewer; plain text = what Save as…/Copy write (call, then command + output | new text | args)
  const text = es.map(e => { const d = e.detail || {}, out = e.id && (logs[cur] || []).find(x => x.result_of === e.id);
    return e.text + '\n' + (typeof d.command === 'string' ? d.command + (out ? '\n\n' + out.text : '') : 'new_string' in d ? d.new_string : Array.isArray(d.edits) ? d.edits.map(x => x.new_string).join('\n…\n') : typeof d.content === 'string' ? d.content : JSON.stringify(d, null, 2)); }).join('\n\n');
  fileView({name: (title.split(/[\\/]/).pop().replace(/[^\w.-]+/g, '_').slice(0, 60) || 'output') + '.txt', text, html: body});
}
/* #214 task report: code-built from the log when a turn that called mcp__clauracle__ready ends (no AI tokens).
   Slice = entries since the last report note (old ones too ∵ a task can span handovers). Worked = Σ gaps ≤ 10m.
   REPS[rid] = memory copy; disk copy 7 days (report_save/get) → 7-day PDF. ponytail: diffs cut at 4k chars each. */
const REPS = {}, REPBUSY = {}, REPGAP = 600e3;
const workMs = l => { let s = 0, p = 0; for (const e of l) { const t = Date.parse(e.ts); if (!t) continue; if (p && t > p) s += Math.min(t - p, REPGAP); p = t; } return s; };
function repDone(pid) {
  const l = logs[pid] || [], i = l.findLastIndex(e => e.act === 'rep'), sl = l.slice(i + 1);
  // #237 ready's tool row isn't logged (only its "Armed." result) → match either, else no report ever showed
  if (!sl.some(e => e.kind === 'tool' ? /^mcp__clauracle__ready/.test(e.text) : /^Armed\. When this turn ends/.test(e.text || ''))) return;
  const res = new Map(sl.filter(e => e.result_of).map(e => [e.result_of, e])), cut = s => (s || '').slice(0, 4000);
  const ops = sl.filter(e => e.kind === 'tool' && !isProcess(e)).map(e => { const r = res.get(e.id), d = e.detail || {}, f = d.file_path || d.notebook_path;
    return {t: toolName(e), text: e.text.replace(/^↳ /, '').slice(0, 300), cmd: typeof d.command === 'string' ? d.command.slice(0, 600) : '', ts: e.ts,
      ok: r?.kind !== 'err', err: r?.kind === 'err' ? r.text.slice(0, 800) : '', out: r && r.kind !== 'err' ? r.text.slice(0, 300) : '', f: f ? relOf(pid, f) : '',
      d: 'old_string' in d ? [[cut(d.old_string), cut(d.new_string)]] : Array.isArray(d.edits) ? d.edits.map(x => [cut(x.old_string), cut(x.new_string)]) : typeof d.content === 'string' ? [['', cut(d.content)]] : null}; });
  const now = new Date().toISOString(), segs = [];
  for (const e of sl) { if (e.kind === 'user' || !segs.length) segs.push({ts: e.ts, title: e.kind === 'user' ? bare(e.text).split('\n')[0].slice(0, 120) : 'Started', l: []}); segs.at(-1).l.push(e); }
  for (const s of segs) s.ts ||= s.l.find(e => e.ts)?.ts || now; // #245 restored transcript tool rows carry no ts → first dated entry, not "now"
  const segOut = segs.map((s, k) => { const c = s.l.filter(e => e.kind === 'tool').map(e => e.detail?.command || '').join('\n'), fs = new Set(s.l.map(e => e.detail?.file_path).filter(Boolean));
    return {ts: s.ts, end: segs[k + 1]?.ts || now, title: s.title, ms: workMs(s.l), n: s.l.filter(e => e.kind === 'tool' && !isProcess(e)).length, files: fs.size,
      closed: [...c.matchAll(/gh issue close (\d+)/g)].map(m => +m[1]), filed: [...s.l.filter(e => e.result_of && e.kind !== 'err').map(e => e.text).join('\n').matchAll(/\/issues\/(\d+)\s*$/gm)].map(m => +m[1])}; });
  const rid = Date.now(), rep = {id: rid, project: P(pid)?.name, t0: sl.find(e => e.ts)?.ts || now, t1: now, ms: Math.max(workMs(sl), 60e3) /* dur() floors */, ops, segs: segOut,
    notes: sl.filter(e => e.kind === 'note' && e.ts).map(e => ({ts: e.ts, text: e.text}))}; // #363 status notes → timeline; later ones in the same run appended by addEntry
  REPS[rid] = rep; call('report_save', {pid, rep}).catch(() => {});
  addEntry(pid, {kind: 'note', text: `Done! Worked for ${dur(rep.ms)}.`, act: 'rep', rid, ts: now});
}
async function repOpen(rid, tb = 'done') {
  const pid = cur, r = REPS[rid] ||= await call('report_get', {pid, id: +rid}).catch(() => null);
  if (!r) return toast("That report is older than 7 days, or wasn't saved.", 'warn');
  const ok = r.ops.filter(o => o.ok), bad = r.ops.filter(o => !o.ok), files = {};
  for (const o of r.ops) if (o.f && o.d) (files[o.f] ||= {n: 0, d: [], w: o.t === 'Write'}).d.push(...o.d), files[o.f].n++;
  const closed = r.segs.flatMap(s => s.closed), counts = {}; ok.filter(o => !o.cmd).forEach(o => counts[o.t] = (counts[o.t] || 0) + 1);
  const tile = (n, l, i) => `<div class="rtile" title="${n} ${l}">${icon(i)}<b>${n}</b></div>`;
  const body = tb === 'done' ? `<div class="rtiles">${tile(dur(r.ms), 'worked', 'timer')}${tile(ok.filter(o => o.cmd).length, 'commands', 'term')}${tile(Object.keys(files).length, 'files', 'file')}${tile(closed.length, 'issues closed', 'check')}</div>
      ${ok.filter(o => o.cmd).map(o => `<div class="rrow">${icon('check')}<code class="grow">${esc(o.cmd.split('\n')[0])}</code><small class="faint">${tm(o.ts)}</small></div>`).join('') || '<p class="dim">No commands run.</p>'}
      ${Object.keys(counts).length ? `<p class="faint" style="margin:6px 0">${Object.entries(counts).map(([t, n]) => `${esc(t)} ×${n}`).join(' | ')}</p>` : ''}
      ${Object.keys(files).length ? `<h3>Files touched</h3><div class="rfiles">${Object.entries(files).map(([f, x]) => `<button class="btn sm" data-rf="${esc(f)}">${icon(x.w ? 'file' : 'new')}${esc(f.split('/').pop())}${x.n > 1 ? ` <span class="pill">×${x.n}</span>` : ''}</button>`).join('')}</div><div id="rdiff"></div>` : ''}`
    : tb === 'fail' ? bad.map((o, k) => { const m = missOf(o.err); return `<div class="rfail">${icon('warn')}<div class="grow" style="min-width:0"><code>${esc((o.cmd || o.text).split('\n')[0])}</code>
        <pre class="diff errout">${esc(o.err.trim().split('\n').slice(-6).join('\n'))}</pre><div class="row" style="gap:6px;justify-content:flex-end;margin-top:10px">${m ? `<button class="btn sm primary" data-fix="${k}">${esc(m.label)}</button>` : ''}<button class="btn sm" data-ask="${k}">${icon('chat')}Ask Pubbi to fix</button></div></div></div>`; }).join('') || `<p class="dim">${icon('check')} Nothing failed.</p>`
    : `<div class="rtl">${[...r.segs.map(s => [s.ts, `<div class="rstep"><small class="mono faint">${tm(s.ts)}</small><i></i><div class="grow" style="min-width:0"><b>${esc(s.title)}</b>
        <div class="faint" style="font-size:var(--fs-sm)">${s.n} steps | ${s.files} files${s.closed.map(n => ` | <span class="pill dim">closed #${n}</span>`).join('')}${s.filed.map(n => ` | <span class="pill dim">filed #${n}</span>`).join('')}</div></div><small>${dur(s.ms)}</small></div>`]),
        ...(r.notes || []).map(n => [n.ts, `<div class="rstep"><small class="mono faint">${tm(n.ts)}</small><i></i><span class="grow dim" style="font-size:var(--fs-sm)">${esc(n.text)}</span></div>`])] /* #363 status notes */
        .sort((a, b) => Date.parse(a[0]) - Date.parse(b[0])).map(x => x[1]).join('')}
        <div class="rstep tot"><small class="mono faint">${tm(r.t1)}</small><i></i><b class="grow">Done</b><b>${dur(r.ms)}</b></div></div>`;
  const tabs = [['done', 'check', 'Completed', ok.length], ['fail', 'warn', 'Failed', bad.length], ['tl', 'clock', 'Timeline', '']];
  dlg(`<div class="rhead"><h2>Done! Worked for ${dur(r.ms)}</h2><small class="dim">${esc(r.project || '')} | ${tm(r.t0)} – ${tm(r.t1)}</small>
      <div class="seg" style="margin-top:10px">${tabs.map(([k, i, l, n]) => `<button class="${k === tb ? 'on' : ''}" data-rt="${k}">${icon(i)}${l}${n !== '' ? ` <span class="pill dim">${n}</span>` : ''}</button>`).join('')}</div></div>
    <div class="dscroll wrap rbody">${body}</div>
    <div class="btns"><button class="btn rpdf" onclick="repPdf('${rid}')">${icon('sparkle')}Write a detailed report (.pdf)</button><button class="btn rpdf" onclick="repPdf()">${icon('cal')}Write a 7-day report (.pdf)</button><span class="grow"></span><button class="btn ghost" onclick="closeDlg()">Close</button></div>`, 'small-dlg wide');
  const d = $('dlg'); repBtns();
  d.querySelectorAll('[data-rt]').forEach(b => b.onclick = () => repOpen(rid, b.dataset.rt));
  d.querySelectorAll('[data-rf]').forEach(b => b.onclick = () => { d.querySelectorAll('[data-rf]').forEach(x => x.classList.toggle('on', x === b)); $('rdiff').innerHTML = `<p class="mono faint" style="margin:10px 0 4px">${esc(b.dataset.rf)}</p>` + files[b.dataset.rf].d.map(([a, z]) => diff(a, z)).join(''); });
  d.querySelectorAll('[data-fix]').forEach(b => b.onclick = async () => { const m = missOf(bad[b.dataset.fix].err); b.disabled = true; toast(m.label + '…');
    try { await call('fix_missing', {pid, kind: m.k, name: m.n, feat: m.f || null, pkg: m.pkg || null}); toast('Done: ' + m.label, 'ok'); DEPSC = null; } catch (e) { toast(String(e), 'err'); b.disabled = false; } });
  d.querySelectorAll('[data-ask]').forEach(b => b.onclick = () => { const o = bad[b.dataset.ask]; closeDlg(); putPrompt(`This failed during the last task; fix it:\n${o.cmd || o.text}\n${o.err.trim().split('\n').slice(-6).join('\n')}`); });
}
const repBtns = () => document.querySelectorAll('.rpdf').forEach(b => { b.disabled = !!REPBUSY[cur]; b.classList.toggle('busy', !!REPBUSY[cur]); });
async function repPdf(rid, pid = cur) { // rid = that task, none = 7-day (#413: task = code-built HTML, 7-day = Sonnet), buttons off meanwhile (any window)
  if (REPBUSY[pid]) return; REPBUSY[pid] = true; repBtns();
  // #247 chat pill (shimmers while REPBUSY) → turns into "Report ready!" + (pdf icon) filename → File viewer
  const e = {kind: 'note', text: rid ? 'Writing the detailed report…' : 'Writing the 7-day report…', pill: 'pdf', rb: 1}; addEntry(pid, e);
  try { const f = await call('report_pdf', {pid, rep: rid ? REPS[rid] : null}); Object.assign(e, {text: 'Report ready!', pill: null, act: 'pdf', file: f});
    if (pid === cur && !$('dlg').open) openPdf(f); else toast('Report ready: ' + f.split(/[\\/]/).pop(), 'ok', ['Open', () => openPdf(f)], true, () => openPdf(f)); }
  catch (x) { Object.assign(e, {text: 'Report failed: ' + String(x).slice(0, 200), pill: 'warn'}); toast(String(x), 'err'); }
  delete e.rb; delete REPBUSY[pid]; repBtns(); saveLog(pid); if (pid === cur) drawLog();
}
// streaming text: #live is the bubble (deltas rewrite it); its row goes when the full entry lands
function liveEl(pid) { const d = document.createElement('div'); d.className = 'msg claude'; d.id = 'live'; d.innerHTML = md(live[pid]);
  return chatRow('claude', d, new Date().toISOString()); }
function addEntry(pid, e) {
  if (hand[pid] === true && !['err', 'ask', 'answered', 'part'].includes(e.kind)) return; // a handover turn: only the pill shows
  // writing plan/handover/changes = wrapping up → "Preparing plan…"; reading them (every fresh start) ≠ that, and real work after ends it
  const wrap = isProcess(e) && (/^mcp__clauracle__(?!browser|show|react|delegate|ui\b)/.test(e.text) || /^(Edit|MultiEdit|Write)\b/.test(toolName(e)));
  if (busy[pid] && (wrap ? !hand[pid] : e.kind === 'tool' && !isProcess(e) && hand[pid] === 'soft')) { hand[pid] = wrap ? 'soft' : false; if (pid === cur) drawChrome(); }
  e.ts ||= new Date().toISOString(); // all kinds: #214 report timeline/worked time
  (logs[pid] ||= []).push(e); saveLog(pid);
  if (e.kind === 'note' && !e.act) { const l = logs[pid], i = l.findLastIndex(x => x.act === 'rep'), r = i >= 0 && REPS[l[i].rid]; // #363 notes right after Done (commit, stage…) = same work run → into its report
    if (r && l.slice(i + 1).every(x => x.kind === 'note')) { (r.notes ||= []).push({ts: e.ts, text: e.text}); r.t1 = e.ts; call('report_save', {pid, rep: r}).catch(() => {}); } }
  if (e.kind === 'tool' && /^(Edit|MultiEdit|Write|NotebookEdit)\b/.test(toolName(e)) && (e.detail?.file_path || e.detail?.notebook_path)) {
    (EDITS[pid] ||= {})[relOf(pid, e.detail.file_path || e.detail.notebook_path)] = Date.now(); if (pid === cur) badgeFiles();
  }
  if (pid !== cur) return;
  if (e.kind === 'err') BOTERR = Date.now() + (e.result_of ? 4500 : 8000); // Pubbi gets nervous
  const log = $('log'), box = log.querySelector('.col'), stick = atEnd();
  box.querySelector('#empty')?.remove(); const lv = $('live'); (lv?.closest('.crow') || lv)?.remove();
  box._swap = !!lv && e.kind === 'claude'; put(box, e); box._swap = false; // final text replacing the streamed one: hatched already
  if (live[pid]) box.appendChild(liveEl(pid));
  toEnd(stick, 1);
}

