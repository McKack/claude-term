// Parts = the app's own controls inside the chat log (entry {kind: 'part', part, text}; the AI's `show` tool asks for one by key).
// They are the project wizard's pages without their heading, so a control exists once. The keys are PARTS in control.rs too.
const PARTS = {ai: ['Which AI works on this project', () => PW_AI()], model: ['Main AI', () => PW_MAIN()], agents: ['Helper agents', () => PW_AGENTS()],
  build: ['Build and run', p => buildRows(p)], // ≠ PW_BUILD: that one asks the AI by itself each time it is drawn
  setup: ['What kind of project this is', () => PW_SETUP()],
  accounts: ['Your other accounts', () => `<div class="idcards">${otherCards()}<button class="btn" onclick="otherAdd(this)">${icon('plus')}GitHub, Google…</button></div>`]};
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
  const d = document.createElement('div'); d.className = 'msg claude part';
  d.innerHTML = `<div class="ptext">${esc(e.text || PARTS[e.part]?.[0] || 'Settings')}</div>`;
  if (view !== 'chat') return d; // terminal view: the line only
  if (!e.old && PARTS[e.part]) { // an earlier session's part is only its line
    const b = document.createElement('div'); b.className = 'pbody'; b.dataset.part = e.part; b.dataset.pid = cur; d.append(b);
    // the controls act on `mp` (the project Settings shows): make it this part's project before any of them runs
    for (const ev of ['pointerdown', 'click', 'change', 'focusin']) b.addEventListener(ev, () => mp = b.dataset.pid, true);
    if (Date.now() - Date.parse(e.ts) < 1000) { d.classList.add('typing'); d.insertAdjacentHTML('afterbegin', botDots); setTimeout(() => { const end = BOTEND; d.classList.remove('typing'); if (end) toEnd(true); }, 300); }
    partFill(b); }
  return chatRow('claude', d, e.ts);
}
function partFill(b) { const h = partHtml(b.dataset.part, b.dataset.pid); if (b._h === h || b._h && b.matches(':focus-within') && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) return; b._h = h; b.innerHTML = h; }
const partsDraw = () => { if (cur && !document.hidden) [...$('log').querySelectorAll('.part .pbody')].slice(-4).forEach(partFill); };
setInterval(partsDraw, 1000);
