// Pubbi: stands at the end of the chat, shows what is going on (mood) and gives the notifications in his bubble.
// Editor and Terminal view, an open dialog or a scrolled-up chat: the normal toasts and the bell card do it instead.
const botSin = Math.sin, PAUSED = {}, BOTN = []; // pid → limit ends (unix s); notifications in the bubble now
let BOTM = 'Idle', BOTP = null, BOTLOOK = [0, 0], BOTBLINK = 0, BOTPOKE = 0, BOTLIST = false, BOTALL = false, BOTEND = true, BOTERR = 0, BOTDONE = 0, BOTYOURS = 0, BOTTALK = [0, 0], BOTKEY = 0, BOTSEEN = Date.now(), BOTHTML = null, BOTWAS = '', BOTTOLD = 0, BOTHOV = false;
const botOn = () => LOOK.bot !== false && typeof cur !== 'undefined' && !!cur && !$('log').classList.contains('term') && !$('main').classList.contains('edit');
const botEl = () => $('onbbot') || $('botsvg'); // onboarding: he stands there
const botVisible = () => { if (!botOn() || $('onb') || $('botrow').hidden || document.querySelector('dialog[open]')) return false;
  const l = $('log').getBoundingClientRect(), r = $('botsvg').getBoundingClientRect(); return r.height > 0 && r.top + r.height / 2 < l.bottom && r.bottom > l.top; };
// h = which hands he uses now (left, right): the others are not shown; hands = [x, y]; eye = open | up | focus | wide | happy | sad | closed; t in seconds
const botPen = t => { const q = (t * .6) % 4.6, n = Math.floor(q), f = q % 1; return n > 3 ? [150, 138] : [106 + 40 * f + botSin(t * 23) * 2, 140 + n * 2 + botSin(t * 29) * 2.5]; };
const BOTMOOD = {
  Idle: {eye: 'open', f: t => [botSin(t * 2) * 2.4, -3, [40, 154 + botSin(t * 2 + 1) * 5], [230, 122 + botSin(t * 2 + 2) * 5]]},
  Listening: {eye: 'open', f: t => [botSin(t * 2) * 1.2, 5, [42, 154], [222, 66 + botSin(t * 3) * 3]]},
  Thinking: {h: [0, 1], eye: 'up', f: t => [botSin(t * 1.6) * 2, -5 + botSin(t * 1.6) * 2, [42, 154], [152 + botSin(t * 5) * 3, 162 + botSin(t * 5) * 3]]},
  Speaking: {eye: 'open', talk: 1, f: t => [botSin(t * 2.4) * 2.4, -2, [36, 148], [230, 112 + botSin(t * 4) * 8]]},
  Noting: {h: [1, 1], eye: 'open', pad: 1, f: t => [-9 + botSin(t * 2), 2, [80, 186], botPen(t)]},
  Working: {h: [1, 1], eye: 'focus', keys: 1, f: t => [-10 + Math.abs(botSin(t * 9)), botSin(t * 4.5), [86 + botSin(t * 3) * 10, 190 - Math.max(0, botSin(t * 18)) * 20], [166 + botSin(t * 3.7) * 10, 190 - Math.max(0, -botSin(t * 18)) * 20]]},
  Asking: {h: [0, 1], eye: 'open', f: t => [botSin(t * 2.4) * 2.4, -2, [36, 148], [230, 112 + botSin(t * 4) * 8]]},
  Yours: {h: [0, 1], eye: 'wide', point: 1, f: t => [botSin(t * 3) * 2, 3, [40, 152], [234 + botSin(t * 6) * 6, 92]]},
  Done: {h: [1, 1], eye: 'happy', stars: 1, f: t => [-Math.abs(botSin(t * 5)) * 11, botSin(t * 5) * 3.6, [32, 40 + botSin(t * 10) * 9], [220, 36 - botSin(t * 10) * 9]]},
  Stuck: {h: [0, 1], eye: 'sad', f: t => [4 + botSin(t), -5, [54, 168], [196, 34 + botSin(t * 4) * 3]]},
  Asleep: {eye: 'closed', zz: 1, f: t => [6 + botSin(t * 1.2) * 2.4, -7, [54, 174], [196, 172]]},
  News: {h: [0, 1], eye: 'happy', f: t => [botSin(t * 2.4) * 2.4, 2, [40, 152], [230, 78 + botSin(t * 8) * 12]]}};
// the star of the app mark (#i-logo: body and the two eyes), about 200 units wide here, its curves drifting a little; w = how strong
const BOTD = [...document.querySelectorAll('#i-logo path')].map(p => p.getAttribute('d')), BOTFIT = 'translate(126 98) scale(.41) translate(-250 -258)';
// the body's points made absolute (the mark is one M and relative curves), around the middle
const BOTPTS = (() => { const n = BOTD[0].match(/-?\d*\.?\d+/g).map(Number), p = [[n[0] - 250, n[1] - 258]]; let [x, y] = n;
  for (let i = 2; i + 5 < n.length; i += 6) { for (const j of [0, 2, 4]) p.push([x + n[i + j] - 250, y + n[i + j + 1] - 258]); x += n[i + 4]; y += n[i + 5]; } return p; })();
const botBlob = (t, w) => { const f = BOTPTS.map(([x, y]) => { const q = Math.atan2(y, x), k = .41 * (1 + w * (.022 * botSin(2 * q + t * .7) + .012 * botSin(q * 3 - t * .55 + 2) + .012 * botSin(q + t * .9))); return (126 + x * k).toFixed(1) + ' ' + (98 + y * k).toFixed(1); });
  return 'M' + f[0] + 'C' + f.slice(1).join(' ') + 'Z'; };
// the eyes say everything by height, tilt and place; open = the mark's own
const botEyes = (k, gx, gy) => [110, 167].map((x0, i) => { const s = i ? 1 : -1, x = x0 + gx * 1.6, y = 92 + gy * 1.4 + (k === 'up' ? -14 : 0), box = (w, h, r) => `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${Math.min(w, h) / 2}" class="be" transform="rotate(${r} ${x} ${y})"/>`;
  if (k === 'open') return `<path d="${BOTD[i + 1]}" class="be" transform="translate(${(gx * 1.6).toFixed(1)} ${(gy * 1.4).toFixed(1)}) ${BOTFIT}"/>`;
  return k === 'happy' ? `<path d="M${x - 13} ${y + 8}q13 -22 26 0" class="bl"/>` : k === 'closed' ? box(28, 8, 0) : k === 'focus' ? box(19, 30, s * 6) : k === 'sad' ? box(19, 34, -s * 10) : k === 'wide' ? box(22, 46, gx * .7) : box(19, 36, -5 + gx * .9 + (k === 'up' ? 4 : 0)); }).join('');
// talking = separate shapes that cut from one to the next, 9 a second
const BOTSAID = ['', [22, 20], [30, 9], [13, 13], '', [20, 12], [22, 20], '', [13, 13], [30, 9], [22, 20], '', '', [20, 12], [13, 13], [22, 20], ''];
const botMouth = t => { const m = BOTSAID[Math.floor(t * 9) % BOTSAID.length]; return m ? `<rect x="${140 - m[0] / 2}" y="${132 - m[1] / 2}" width="${m[0]}" height="${m[1]}" rx="${Math.min(...m) / 2}" class="be"/>` : ''; };
const botPencil = (x, y) => `<g transform="translate(${x} ${y}) rotate(52) translate(0 10)"><rect x="-6" y="-50" width="12" height="46" fill="#ffb84d"/><rect x="1" y="-50" width="5" height="46" fill="#f09a2e"/><path d="M-6 -50v-5a6 6 0 0 1 12 0v5Z" fill="#ff8f9c"/><path d="M1 -50v-10.500a6 6 0 0 1 5 5.500v5Z" fill="#ec7585"/></g>`;
const BOTPAD = '<g transform="rotate(-3 126 176)"><rect x="90" y="139" width="72" height="20" rx="4" fill="#fff"/><rect x="82" y="144" width="88" height="68" rx="10" fill="#d98e4a"/><path d="M82 188q50 14 88 -14v28a10 10 0 0 1 -10 10h-68a10 10 0 0 1 -10 -10Z" fill="#c67d3c"/><rect x="109" y="134" width="34" height="15" rx="6" fill="#5c6390"/><path d="M109 143h34a6 6 0 0 1 -6 6h-22a6 6 0 0 1 -6 -6Z" fill="#494f78"/></g>';
// the keyboard faces the bot: space row on his side, keys stand up from the board
const botKeys = (l, r) => { let s = '<rect x="42" y="172" width="168" height="46" rx="10" fill="#23263c"/><rect x="42" y="172" width="168" height="41" rx="10" fill="#363b5a"/>';
  for (let j = 0; j < 3; j++) for (let i = 0; i < 10; i++) { if (!j && i > 2 && i < 8) continue; const x = 49.5 + i * 15.6, y = 176 + j * 12, w = !j && i === 2 ? 91 : 12.6, hit = [l, r].some(h => h[1] > 185 && h[0] > x - 9 && h[0] < x + w + 9);
    s += `<rect x="${x}" y="${y + 3}" width="${w}" height="8" rx="3" fill="#565d8c"/><rect x="${x}" y="${y + (hit ? 2.5 : 0)}" width="${w}" height="8" rx="3" fill="${hit ? '#c4caff' : '#8c94c4'}"/>`; } return s; };
function botDraw(t) {
  const m = BOTMOOD[BOTM], [gy, gt, gl, gr] = m.f(t * .7), goal = [gy, gt, ...gl, ...gr, ...(m.h || [0, 0])], still = !LOOK.motion || matchMedia('(prefers-reduced-motion: reduce)').matches;
  BOTP = BOTP && !still ? BOTP.map((v, i) => v + (goal[i] - v) * .25) : goal;
  const [y, tilt, lx, ly, rx, ry, hl, hr] = BOTP, poke = BOTPOKE > t, prop = m.keys || m.pad, dy = prop ? 0 : y, look = m.zz ? [0, 2] : prop ? [BOTLOOK[0] * .25, 2] : BOTLOOK, sq = poke ? 1 - botSin((BOTPOKE - t) * 16) * .08 : 1;
  const hand = (x, yy, n, p) => n < .05 ? '' : `<g transform="translate(${x.toFixed(1)} ${yy.toFixed(1)}) scale(${n.toFixed(2)})" class="bh">${p ? '<path d="M0 -20h24a7 7 0 0 1 0 14H0Z"/>' : ''}<circle r="20"/></g>`;
  const eye = t < BOTBLINK && m.eye !== 'happy' ? 'closed' : m.eye, STAR = 'M0 -13Q2 -2 13 0Q2 2 0 13Q-2 2 -13 0Q-2 -2 0 -13Z';
  botEl().innerHTML = `<ellipse cx="126" cy="206" rx="${72 + y * .8}" ry="7" fill="currentColor" opacity=".13"/>
    <g transform="translate(0 ${y.toFixed(1)}) rotate(${tilt.toFixed(1)} 126 100) translate(126 165) scale(${2 - sq} ${sq}) translate(-126 -165)"><path d="${botBlob(poke ? t * 5 : t, poke ? 3.5 : 1)}" class="bb"/>${botEyes(eye, look[0], look[1])}${m.talk && !still ? botMouth(t) : ''}</g>
    ${m.pad ? botPencil(rx, ry) + hand(rx, ry, hr) + BOTPAD + hand(lx, ly, hl) : (m.keys ? botKeys([lx, ly], [rx, ry]) : '') + hand(lx, ly + dy, hl) + hand(rx, ry + dy, hr, m.point)}
    ${m.stars ? [[40, -18, 1.1], [214, -24, .8], [126, -30, .7]].map(([x, yy, s], i) => `<path d="${STAR}" class="bb" transform="translate(${x} ${yy + botSin(t * 4 + i) * 6}) scale(${s + botSin(t * 6 + i) * .15})"/>`).join('') : ''}${m.zz && !still ? [0, 1, 2].map(i => { const q = (t * .3 + i / 3) % 1; return `<text x="${206 + q * 34}" y="${40 - q * 56}" font-size="${16 + q * 16}" font-weight="800" class="bb" opacity="${1 - q}">z</text>`; }).join('') : ''}`;
}
// what he shows now: the most important thing first
function botMood() {
  const now = Date.now(), p = P(), l = (logs[cur] || []).slice(-60);
  if (BOTLIST || BOTN.length) return 'News';
  if (BOTYOURS > now) return 'Yours';
  if (busy[cur] && l.some(e => e.kind === 'ask' && !e.done && !e.old && !e.denied) || p?.questions?.length && !busy[cur]) return 'Asking';
  if (triaging[cur] || !$('handpill').hidden) return 'Noting';
  if (busy[cur]) { const n = (live[cur] || '').length; if (n !== BOTTALK[0]) BOTTALK = [n, n ? now : 0];
    return now - BOTTALK[1] < 900 ? 'Speaking' : /^Running/.test(doing[cur]?.text || '') ? 'Working' : 'Thinking'; }
  if (BOTERR > now) return 'Stuck';
  if (BOTDONE > now) return 'Done';
  if (RESTARTING || (PAUSED[cur] || 0) > now / 1e3) return 'Asleep';
  if (now - BOTKEY < 2500) return 'Listening';
  return now - BOTSEEN > 6e5 ? 'Asleep' : 'Idle';
}
// "Running: Edit src/app.js" → "Editing app.js": what it means, not the tool's name
const botDoing = s => { const [, tool, rest] = s.match(/^Running: (?:↳ )?(\S+)\s*(.*)$/) || [, '', s], file = rest.split(/[\\/]/).pop().trim(), w = {Read: ['Reading', file], Edit: ['Editing', file], MultiEdit: ['Editing', file], Write: ['Writing', file], NotebookEdit: ['Editing', file],
    Grep: ['Searching the code', ''], Glob: ['Looking through the files', ''], WebFetch: ['Reading a web page', ''], WebSearch: ['Searching the web', ''], Task: ['A helper is on it', ''], Agent: ['A helper is on it', ''], Bash: ['Running', rest], PowerShell: ['Running', rest], TodoWrite: ['Planning', ''], Skill: ['Using the skill', rest]}[tool]
    || (/browser/.test(tool) ? ['Using the Browser tab', ''] : /^mcp__/.test(tool) ? ['Using', tool.split('__')[1].replace(/_/g, ' ')] : ['Working', '']);
  return w[1] ? `${w[0]} ${w[1]}` : w[0]; };
const botDots = '<span class="bdots" role="img" aria-label="Thinking"><i></i><i></i><i></i></span>';
// entries hold text only (esc); buttons are wired by index
function botNotes() { const all = BOTLIST ? NOTES : BOTN, show = BOTALL ? all.slice(0, 12) : all.slice(0, 3); window.BOTSHOW = show;
  if (!all.length) return '<b>All caught up.</b> I tell you when something comes in.';
  return (BOTLIST ? `<div class="row bnh"><b class="grow">Notifications</b><button class="ib" title="Close" data-b="x">${icon('x')}</button></div>` : '') + show.map((n, i) => { const [ic, c] = TOASTK[n.kind] || TOASTK.info, go = n.act || n.go || n.pid && n.pid !== cur && P(n.pid);
    return `<div class="bn"><span style="color:${c}">${icon(ic)}</span><span class="grow">${esc(n.text)}${n.pid && P(n.pid) && n.pid !== cur ? `<small class="dim">${esc(P(n.pid).name)}</small>` : ''}</span>${go ? `<button class="btn sm" data-b="${i}">${n.act ? esc(n.act[0]) : 'Open'}</button>` : ''}</div>`; }).join('')
    + (all.length > 3 ? `<button class="btn ghost sm" data-b="all">${BOTALL ? 'Show fewer' : `Show ${Math.min(all.length, 12) - 3} more`}</button>` : '') + (BOTLIST ? '<button class="btn ghost sm" data-b="card">All notifications</button>' : ''); }
function botText() {
  if (BOTM === 'News') return botNotes();
  if (BOTM === 'Yours') return '<b>This step is yours.</b> I point at it in the page and see when it is done.';
  if (BOTM === 'Asking') { const n = P()?.questions?.length; return n && !$('log').querySelector('.card.qpin') ? `<b>${n} question${n > 1 ? 's' : ''} for you.</b> <button class="btn sm" data-b="qs">Show</button>` : 'I need your answer above.'; }
  if (BOTM === 'Noting') return $('handpill').hidden ? 'Writing that down.' : esc($('handpill').textContent);
  if (BOTM === 'Working') return esc(botDoing(doing[cur]?.text || ''));
  if (BOTM === 'Thinking') return botDots;
  if (BOTM === 'Done') return '<b class="ok">Done!</b>';
  if (RESTARTING && BOTM === 'Asleep') return 'Back in a moment.';
  if (BOTM === 'Asleep' && PAUSED[cur] > Date.now() / 1e3) return `Resting until ${new Date(PAUSED[cur] * 1e3).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}.${P()?.cont?.startsWith('auto') ? ' I carry on by myself then.' : ''}`;
  return '';
}
// one outline drawn to its size: corners and tail keep their shape, only the straight sides grow
function botOutline(b = $('botbub')) { const w = b.offsetWidth, h = b.offsetHeight; if (!w || !h) return;
  const o = 1, R = w - o, B = h - o, r = Math.min(LOOK.corners === 'square' ? 2 : 18, (h - 26) / 2);
  b.firstElementChild.firstElementChild.setAttribute('d', `M${o + r} ${o}H${R - r}a${r} ${r} 0 0 1 ${r} ${r}V${B - r}a${r} ${r} 0 0 1 ${-r} ${r}H${o + r}a${r} ${r} 0 0 1 ${-r} ${-r}V${B - r}v-1c-1 -4 -6 -3 -11 -3c-4 0 -4 -3 -1 -5c7 -4 12 -8 12 -14V${o + r}a${r} ${r} 0 0 1 ${r} ${-r}Z`);
  if (BOTEND && b.id) $('log').scrollTop = $('log').scrollHeight; }
// what the user could say next, as ready replies on their side of the chat (simple view; the other views keep the ribbon over the composer)
function botReplies(sim) { const q = $('qr'), next = nextUp(cur), say = (l, js) => `<button onclick="${js}">${esc(l)}</button>`;
  const h = !sim || busy[cur] || logs[cur]?.at(-1)?.part === 'preview' || triaging[cur] || $('ready').hidden || $('prompt').value ? '' : contQ[cur] ? '' : next.length ? say(`Go on with “${next[0].length > 70 ? next[0].slice(0, 68) + '…' : next[0]}”`, 'contClick(cur)')
    : say(nextStep(P())[0], nextStep(P())[2]) + [['Give me ideas', 2], ['Look for problems', 0], ['Test it', 1]].map(([l, i]) => say(l, `askNext(${i})`)).join('');
  if (q._h === h) return; const end = atEnd(); q._h = q.innerHTML = h; q.hidden = !h; if (end) toEnd(true); }
function botTick() {
  document.documentElement.classList.toggle('nobot', LOOK.bot === false);
  if ($('onbbot')) { BOTM = Date.now() - BOTTOLD < 1400 ? 'Speaking' : ONB === OPG.length - 1 ? 'Done' : 'Listening'; return; }
  const on = botOn(); $('botrow').hidden = !on; document.documentElement.classList.toggle('hasbot', on);
  if (!on) return;
  const now = Date.now(); if (!BOTHOV) for (let i = BOTN.length; i--;) if (BOTN[i].end < now) BOTN.splice(i, 1);
  const b = busy[cur] ? cur : ''; if (BOTWAS && BOTWAS === cur && !b) { BOTDONE = now + 5000; BOTYOURS = 0; } BOTWAS = b; // a turn of this project just ended
  BOTM = botMood(); const h = botText(), me = P()?.gh, av = me ? avGh(me) : `<span class="av" style="background:var(--you)">${icon('user')}</span>`, sim = document.body.classList.contains('simple');
  if ($('meav')._h !== av) $('meav').innerHTML = ($('meav')._h = av) + TAIL;
  const spk = sim && !h && !!$('log').firstElementChild.lastElementChild?.matches('.crow.claude'); // nothing of his own to say: he stands beside his newest message
  if ($('botrow').classList.contains('spk') !== spk) { const end = atEnd(); $('botrow').classList.toggle('spk', spk); if (end) toEnd(true); }
  botReplies(sim);
  if (h === BOTHTML) return;
  BOTHTML = h; $('bottext').innerHTML = h; $('botbub').classList.toggle('off', !h); botOutline();
}
// toast() hands its message over; false = he can't be seen, the toast shows as before
function botSay(n, ms) { botTick(); if (!botVisible()) return false;
  const o = BOTN.findIndex(x => x.text === n.text); if (o >= 0) BOTN.splice(o, 1);
  BOTN.unshift(Object.assign(n, {end: Date.now() + ms})); BOTN.length = Math.min(BOTN.length, 12); n.seen = 0; BOTALL = false; botTick(); return true; }
// the bell: false = the bell card opens instead
function botBell() { if (!botVisible()) return false; BOTLIST = !BOTLIST; BOTALL = false; BOTN.length = 0; if (BOTLIST) { NUNREAD = 0; NOTES.forEach(n => n.seen = 1); notesSave(); drawGbar(); } botTick(); return true; }
$('botrow').addEventListener('click', e => { const b = e.target.closest('[data-b]')?.dataset.b;
  if (!b) { if (e.target.closest('#botsvg')) { BOTPOKE = performance.now() / 1e3 + .6; BOTSEEN = Date.now(); } return; }
  if (b === 'x') BOTLIST = false; else if (b === 'all') BOTALL = !BOTALL; else if (b === 'card') { BOTLIST = false; gCard($('gbell'), 'notes'); }
  else if (b === 'qs') { hiddenQs[cur] = false; qsOpen[cur] = true; drawLog(); }
  else { const n = BOTSHOW[+b], i = BOTN.indexOf(n); if (i >= 0) BOTN.splice(i, 1); BOTLIST = false; n.act ? n.act[1]() : n.go ? n.go() : toProj(n.pid); }
  botTick(); });
$('botbub').addEventListener('pointerenter', () => BOTHOV = true);
$('botbub').addEventListener('pointerleave', () => { BOTHOV = false; BOTN.forEach(n => n.end = Math.max(n.end, Date.now() + 2500)); });
$('log').addEventListener('scroll', () => BOTEND = atEnd());
$('prompt').addEventListener('input', () => BOTKEY = BOTSEEN = Date.now());
addEventListener('pointermove', e => { BOTSEEN = Date.now(); if (!botOn() && !$('onbbot')) return; const r = botEl().getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2, l = Math.hypot(dx, dy) || 1, n = Math.min(1, l / 200); BOTLOOK = [dx / l * 7 * n, dy / l * 6 * n]; });
new ResizeObserver(() => botOutline()).observe($('botbub')); addEventListener('resize', () => { const s = document.querySelector('#onb .osay'); if (s) botOutline(s); });
setInterval(() => BOTBLINK = performance.now() / 1e3 + .13, 3600);
setInterval(botTick, 300); botTick();
// shortcut: 30 drawings a second, 12 while idle or asleep, none when he can't be seen or motion is off (then one per mood)
let botLast = 0, botDrawn = '';
(function loop(ms) { requestAnimationFrame(loop); if (document.hidden || !botOn() && !$('onbbot')) return;
  if (!LOOK.motion) { if (botDrawn !== BOTM) { botDrawn = BOTM; botDraw(.6); } return; } botDrawn = '';
  if (ms - botLast < (/Idle|Asleep/.test(BOTM) && BOTPOKE < ms / 1e3 ? 80 : 32) || !$('onbbot') && !botVisible() && ms - botLast < 1000) return; botLast = ms; botDraw(ms / 1e3); })(performance.now());
