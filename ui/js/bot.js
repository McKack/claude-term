// Pubbi: stands at the end of the chat, shows what is going on (mood) and gives the notifications in his bubble.
// Editor and Terminal view, an open dialog or a scrolled-up chat: the normal toasts and the bell card do it instead.
const botSin = Math.sin, PAUSED = {}, BOTN = []; // pid → limit ends (unix s); notifications in the bubble now
let BOTM = 'Idle', BOTP = null, BOTLOOK = [0, 0], BOTBLINK = 0, BOTPOKE = 0, BOTLIST = false, BOTALL = false, BOTEND = true, BOTERR = 0, BOTDONE = 0, BOTYOURS = 0, BOTTALK = [0, 0], BOTKEY = 0, BOTSEEN = Date.now(), BOTHTML = null, BOTWAS = '', BOTTOLD = 0, BOTHOV = false;
const botOn = () => LOOK.bot !== false && typeof cur !== 'undefined' && !!cur;
const botEl = () => $('onbbot') || $('botsvg'); // onboarding: he stands there
const botVisible = () => { if (!botOn() || $('onb') || $('botrow').hidden || document.querySelector('dialog[open]')) return false;
  const l = $('log').getBoundingClientRect(), r = $('botsvg').getBoundingClientRect(); return r.height > 0 && r.top + r.height / 2 < l.bottom && r.bottom > l.top; };
// h = which hands he uses now (left, right): the others are not shown; hands = [x, y]; eye = open | up | focus | wide | happy | worry | closed; t in seconds
const botPen = t => { const q = (t * .6) % 4.6, n = Math.floor(q), f = q % 1; return n > 3 ? [150, 138] : [106 + 40 * f + botSin(t * 23) * 2, 140 + n * 2 + botSin(t * 29) * 2.5]; };
const BOTMOOD = {
  Idle: {eye: 'open', f: t => [botSin(t * 2) * 2.4, -3, [40, 154 + botSin(t * 2 + 1) * 5], [230, 122 + botSin(t * 2 + 2) * 5]]},
  Listening: {eye: 'open', f: t => [botSin(t * 2) * 1.2, 5, [42, 154], [222, 66 + botSin(t * 3) * 3]]},
  Thinking: {h: [0, 1], eye: 'up', f: t => [botSin(t * 1.6) * 2, -5 + botSin(t * 1.6) * 2, [42, 154], [152 + botSin(t * 5) * 3, 162 + botSin(t * 5) * 3]]},
  Speaking: {eye: 'open', talk: 1, f: t => [botSin(t * 2.4) * 2.4, -2, [36, 148], [230, 112 + botSin(t * 4) * 8]]},
  Noting: {h: [1, 1], eye: 'open', pad: 1, f: t => [-9 + botSin(t * 2), 2, [80, 186], botPen(t)]},
  Working: {h: [.72, .72], eye: 'focus', keys: 1, f: t => { const l = botType(t, 0), r = botType(t, 1); return [-10 + (l[2] >= 0 || r[2] >= 0 ? 2 : 0), botSin(t * 2.2) * 1.5, l.slice(0, 2), r.slice(0, 2)]; }},
  Asking: {h: [0, 1], eye: 'open', f: t => [botSin(t * 2.4) * 2.4, -2, [36, 148], [230, 112 + botSin(t * 4) * 8]]},
  Yours: {h: [0, 1], eye: 'wide', point: 1, f: t => [botSin(t * 3) * 2, 3, [40, 152], [234 + botSin(t * 6) * 6, 92]]},
  Done: {h: [1, 1], eye: 'happy', stars: 1, f: t => [-Math.abs(botSin(t * 5)) * 11, botSin(t * 5) * 3.6, [32, 40 + botSin(t * 10) * 9], [220, 36 - botSin(t * 10) * 9]]},
  Nervous: {h: [.8, .8], eye: 'worry', sweat: 1, f: t => [2 + botSin(t * 31) * 1.1, botSin(t * 27) * 1.3, [104 + botSin(t * 24) * 3, 146 + botSin(t * 19) * 3], [150 - botSin(t * 22) * 3, 146 - botSin(t * 17) * 3]]},
  Asleep: {eye: 'closed', zz: 1, f: t => [6 + botSin(t * 1.2) * 2.4, -7, [54, 174], [196, 172]]},
  News: {h: [0, 1], eye: 'happy', f: t => [botSin(t * 2.4) * 2.4, 2, [40, 152], [230, 78 + botSin(t * 8) * 12]]}};
// round, about 164 units wide; w = how much the outline wobbles: almost not at rest, an uneven blob while he works
const botBlob = (t, w) => { const N = 14, a = .012 * w, p = Array.from({length: N}, (_, i) => { const q = i / N * 2 * Math.PI, r = 84 * (1 + a * (.55 * botSin(2 * q + t * 1.3) + .3 * botSin(3 * q - t * 1.7 + 1) + .25 * botSin(5 * q + t * 2.3 + 2)));
    return [126 + Math.cos(q) * r, 98 + Math.sin(q) * r]; }), g = i => p[(i + N) % N], f = n => n.toFixed(1);
  return 'M' + f(p[0][0]) + ' ' + f(p[0][1]) + p.map((_, i) => { const [a0, b0] = g(i - 1), [a1, b1] = g(i), [a2, b2] = g(i + 1), [a3, b3] = g(i + 2);
    return `C${f(a1 + (a2 - a0) / 6)} ${f(b1 + (b2 - b0) / 6)} ${f(a2 - (a3 - a1) / 6)} ${f(b2 - (b3 - b1) / 6)} ${f(a2)} ${f(b2)}`; }).join('') + 'Z'; };
// Pubbi is the app icon (assets/icon.svg): a round body and two tall rounded eyes. Drawn as a ball: the eyes sit on its front at ±28°
// and he turns (yaw) and nods (pitch), so an eye near the edge narrows and slides out of sight behind him. Rest = the icon's pose (yaw 22).
const BOTR = 84, BOTYAW0 = 22, rad = d => d * Math.PI / 180;
// where a point on him (lon, lat in degrees) lands now → [x, y, how wide it looks 0..1, how tall it looks, in front]
const botAt = (lon, lat, yaw, pitch) => { const a = rad(lon + yaw), b = rad(lat), p = rad(pitch), x = Math.cos(b) * Math.sin(a), y0 = Math.sin(b), z0 = Math.cos(b) * Math.cos(a),
  y = y0 * Math.cos(p) - z0 * Math.sin(p), z = y0 * Math.sin(p) + z0 * Math.cos(p), c = Math.cos(a);
  return [126 + BOTR * x, 98 + BOTR * y, c > 0 ? c ** .6 : 0, Math.max(.3, Math.sqrt(Math.max(0, 1 - y * y))) ** .5, z > .02]; };
// the eyes say everything by height, tilt and shape; open = the icon's own (25 × 39, corners 6)
const botEyes = (k, yaw, pitch) => [-28, 28].map(lon => { const s = lon > 0 ? 1 : -1, [x, y, fx, fy, front] = botAt(lon, k === 'up' ? -24 : -14, yaw, pitch);
  if (!front || fx < .04) return '';
  const at = (r = 0) => `transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${r}) scale(${fx.toFixed(3)} ${fy.toFixed(3)})"`, box = (w, h, r = 0, c = 6.4) => `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${Math.min(c, w / 2, h / 2)}" class="be" ${at(r)}/>`;
  return k === 'happy' ? `<path d="M-14 7q14 -22 28 0" class="bl" ${at()}/>` : k === 'closed' ? box(30, 7) : k === 'focus' ? box(24, 30, s * 6) : k === 'worry' ? box(22, 34, -s * 14, 11) : k === 'wide' ? box(29, 47, 0, 10) : box(25.5, 38.6, k === 'up' ? -4 : 0); }).join('');
// how he moves: springs, so a turn overshoots and settles; a fast turn makes him dip and squash, a new mood makes him hop; now and then a full turn
const BOTS = {yaw: BOTYAW0, vy: 0, pitch: 0, vp: 0, dip: 0, vd: 0, spin: 0, t: 0, next: 0, mood: '', gl: [0, 0], glNext: 0, shake: 0};
// clicked: squished, then he shakes his head (no, no, no) for a second
const botShake = t => { const q = BOTS.shake - t; return q > 0 && q < 1.1 ? botSin(q * 19) * 34 * Math.min(1, q * 2.5) : 0; };
const botSpin = (n = 1) => { BOTS.spin += 360 * n * (Math.random() < .5 ? 1 : -1); BOTS.vd -= 60; };
function botMove(t, yawGoal, pitchGoal, still) { const S = BOTS, dt = Math.min(.05, Math.max(0, t - S.t)); S.t = t;
  if (still) { Object.assign(S, {yaw: yawGoal, pitch: pitchGoal, vy: 0, vp: 0, dip: 0, vd: 0, spin: 0}); return S; }
  if (S.mood !== BOTM) { if (S.mood) S.vd -= 110; S.mood = BOTM; } // a little hop into the new mood
  if (/Idle|Listening/.test(BOTM) && t > S.next) { if (S.next) botSpin(); S.next = t + 18 + Math.random() * 24; }
  // nobody pointing for a while: he looks around by himself, now here, now there
  const idle = /Idle|Listening|Asking|News/.test(BOTM) && Date.now() - BOTSEEN > 4000;
  if (!idle) S.gl = [0, 0]; else if (t > S.glNext) { S.gl = Math.random() < .3 ? [0, 0] : [(Math.random() * 2 - 1) * 70, (Math.random() * 2 - 1) * 12]; S.glNext = t + 2.2 + Math.random() * 3.5; }
  pitchGoal += S.gl[1];
  const goal = yawGoal + S.gl[0] + S.spin, spring = (x, v, g, k, c) => v + (k * (g - x) - c * v) * dt;
  S.vy = spring(S.yaw, S.vy, goal, 38, 7.5); S.yaw += S.vy * dt;
  S.vp = spring(S.pitch, S.vp, pitchGoal, 60, 9); S.pitch += S.vp * dt;
  S.vd = spring(S.dip, S.vd, Math.min(12, Math.abs(S.vy) * .025), 110, 9); S.dip += S.vd * dt;
  if (S.spin && Math.abs(S.yaw - goal) < 2 && Math.abs(S.vy) < 20) { S.yaw -= S.spin; S.spin = 0; } // the turn is over: back to the same angle, unwound
  return S; }
// talking = separate shapes that cut from one to the next, 9 a second
const BOTSAID = ['', [22, 20], [30, 9], [13, 13], '', [20, 12], [22, 20], '', [13, 13], [30, 9], [22, 20], '', '', [20, 12], [13, 13], [22, 20], ''];
const botMouth = (t, yaw, pitch) => { const m = BOTSAID[Math.floor(t * 9) % BOTSAID.length], [x, y, fx, fy, front] = botAt(0, 24, yaw, pitch);
  return m && front && fx > .04 ? `<rect x="${-m[0] / 2}" y="${-m[1] / 2}" width="${m[0]}" height="${m[1]}" rx="${Math.min(...m) / 2}" class="be" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${fx.toFixed(3)} ${fy.toFixed(3)})"/>` : ''; };
const botPencil = (x, y) => `<g transform="translate(${x} ${y}) rotate(52) translate(0 10)"><rect x="-6" y="-50" width="12" height="46" fill="#ffb84d"/><rect x="1" y="-50" width="5" height="46" fill="#f09a2e"/><path d="M-6 -50v-5a6 6 0 0 1 12 0v5Z" fill="#ff8f9c"/><path d="M1 -50v-10.500a6 6 0 0 1 5 5.500v5Z" fill="#ec7585"/></g>`;
const BOTPAD = '<g transform="rotate(-3 126 176)"><rect x="90" y="139" width="72" height="20" rx="4" fill="#fff"/><rect x="82" y="144" width="88" height="68" rx="10" fill="#d98e4a"/><path d="M82 188q50 14 88 -14v28a10 10 0 0 1 -10 10h-68a10 10 0 0 1 -10 -10Z" fill="#c67d3c"/><rect x="109" y="134" width="34" height="15" rx="6" fill="#5c6390"/><path d="M109 143h34a6 6 0 0 1 -6 6h-22a6 6 0 0 1 -6 -6Z" fill="#494f78"/></g>';
// the keyboard faces the bot: a few chunky keys, the big space bar on his side. [x, y, width], space first
const BOTKB = [[78, 176, 96], [49, 176, 24], [179, 176, 24], ...[0, 1, 2, 3, 4, 5].map(i => [49 + i * 26, 197, 24])], BOTSIDE = [[1, 3, 4, 5], [2, 6, 7, 8]]; // the keys each hand reaches, besides space
// every press its own key, by chance; space comes up most. A hand moves over, presses, lifts → [x, y, the key held down or -1]
const botRnd = n => { const v = botSin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
const botType = (t, hand) => { const q = t * 3.6 + hand * .5, n = Math.floor(q), f = q % 1, c = botRnd(n * 2 + hand), k = c < .34 ? 0 : BOTSIDE[hand][Math.floor((c - .34) / .66 * 4)], [x, y, w] = BOTKB[k], rest = botRnd(n * 2 + hand + 500) < .14, dn = !rest && f > .45 && f < .85;
  return [k ? x + w / 2 : hand ? 150 : 102, y - (dn ? 5 : rest ? 14 : 20), dn ? k : -1]; };
const botKeys = held => '<rect x="38" y="168" width="176" height="54" rx="15" fill="#23263c"/><rect x="38" y="168" width="176" height="48" rx="15" fill="#363b5a"/>'
  + BOTKB.map(([x, y, w], i) => { const d = held.includes(i); return `<rect x="${x}" y="${y + 3}" width="${w}" height="14" rx="6" fill="#565d8c"/><rect x="${x}" y="${y + (d ? 3 : -1)}" width="${w}" height="14" rx="6" fill="${d ? '#c4caff' : '#8c94c4'}"/>`; }).join('');
function botDraw(t) {
  const m = BOTMOOD[BOTM], [gy, gt, gl, gr] = m.f(t * .7), bell = NUNREAD > 0 && !BOTLIST, held = bell && !m.keys && !m.pad && !m.sweat, goal = [gy, gt, ...(held ? [36, 40 - Math.abs(botSin(t * 5)) * 7 * Math.max(0, botSin(t * 1.1))] : gl), ...gr, held ? 1 : m.h?.[0] || 0, m.h?.[1] || 0], still = !LOOK.motion || matchMedia('(prefers-reduced-motion: reduce)').matches;
  BOTP = BOTP && !still ? BOTP.map((v, i) => v + (goal[i] - v) * (m.keys ? .5 : .25)) : goal;
  const [y, tilt, lx, ly, rx, ry, hl, hr] = BOTP, poke = BOTPOKE > t, prop = m.keys || m.pad, dy = prop ? 0 : y, look = m.zz ? [0, 2] : m.sweat ? [botSin(t * 2.3) > 0 ? 6 : -6, 1] : prop ? [BOTLOOK[0] * .25, 2] : BOTLOOK, sq = poke ? 1 - .22 * Math.cos((.9 - BOTPOKE + t) * 14) * Math.exp(-(.9 - BOTPOKE + t) * 4) : 1 /* clicked: flat at once, then wobbles back */;
  const hand = (x, yy, n, p) => n < .05 ? '' : `<g transform="translate(${x.toFixed(1)} ${yy.toFixed(1)}) scale(${n.toFixed(2)})" class="bh">${p === 'up' ? '<path d="M-1 -10V-27a8.5 8.5 0 0 1 17 0V-10Z" transform="rotate(14)"/>' : p ? '<path d="M0 -20h24a7 7 0 0 1 0 14H0Z"/>' : ''}<circle r="20"/></g>`;
  const eye = t < BOTBLINK && m.eye !== 'happy' ? 'closed' : m.eye, STAR = 'M0 -13Q2 -2 13 0Q2 2 0 13Q-2 2 -13 0Q-2 -2 0 -13Z';
  // news: his left hand up, finger raised for attention; red dots (the count) rise from the fingertip like bubbles and fade
  const num = (x, yy) => `<circle cx="${x}" cy="${yy}" r="18" fill="#e5484d"/><text x="${x}" y="${yy + 7}" text-anchor="middle" font-size="20" font-weight="800" fill="#fff">${NUNREAD > 9 ? '9+' : NUNREAD}</text>`;
  const bub = (x, yy) => { const q = still ? .3 : (t % 4.5) / 2.8; if (q > 1) return ''; const a = q < .12 ? q / .12 : 1 - ((q - .12) / .88) ** 1.6, r = 25 + q * 5, bx = x + botSin(q * 7) * 9 * q, by2 = yy - 24 - q * 56; // one dot at a time, every 4.5 s
    return `<g opacity="${a.toFixed(2)}"><circle cx="${bx.toFixed(1)}" cy="${by2.toFixed(1)}" r="${r.toFixed(1)}" fill="#e5484d"/><text x="${bx.toFixed(1)}" y="${(by2 + r * .38).toFixed(1)}" text-anchor="middle" font-size="${(r * 1.1).toFixed(1)}" font-weight="800" fill="#fff">${NUNREAD > 9 ? '9+' : NUNREAD}</text></g>`; };
  // he turns toward what he looks at (cursor: up to ±63°), nods with it; dips and leans into a fast turn, then springs back
  const lk = /^(Thinking|Working|Noting|Speaking|Listening)$/.test(BOTM) ? .3 : 1 /* busy: a glance at you, not a chase */, S = botMove(t, BOTYAW0 + look[0] * lk * (look[0] > 0 ? 4.5 : 9) /* he rests turned right: half as far that way */, -look[1] * lk * 3.5, still), by = y + S.dip, sy = sq * (1 - S.dip * .007), lean = tilt + Math.max(-7, Math.min(7, S.vy * .012));
  const el = botEl(), body = botBlob(poke ? t * 5 : t, poke ? 6 : m.keys || m.pad || m.sweat || BOTM === 'Thinking' ? 5 : 1), clip = 'bc-' + el.id;
  el.innerHTML = `<ellipse cx="126" cy="206" rx="${(72 + by * .8 - S.dip).toFixed(1)}" ry="7" fill="currentColor" opacity=".13"/>
    <g transform="translate(0 ${by.toFixed(1)}) rotate(${lean.toFixed(1)} 126 100) translate(126 182) scale(${(2 - sy).toFixed(3)} ${sy.toFixed(3)}) translate(-126 -182)"><clipPath id="${clip}"><path d="${body}"/></clipPath><path d="${body}" class="bb"/><g clip-path="url(#${clip})">${botEyes(eye, S.yaw + botShake(t), S.pitch)}${m.talk && !still ? botMouth(t, S.yaw + botShake(t), S.pitch) : ''}</g></g>
    ${m.pad ? botPencil(rx, ry) + hand(rx, ry, hr) + BOTPAD + hand(lx, ly, hl) + (bell ? num(186, 26) : '') : (m.keys ? botKeys([0, 1].map(h => botType(t * .7, h)[2])) : '') + hand(lx, ly + dy, hl, held && 'up') + (held ? bub(lx + 16, ly + dy - 34) : bell ? num(186, 26) : '') + hand(rx, ry + dy, hr, m.point)}
    ${m.sweat && !still ? [[62, 28, 0], [196, 36, .5]].map(([x, yy, o]) => { const q = (t * .8 + o) % 1; return `<path d="M0 -11C6 -2 8 2 8 6a8 8 0 0 1 -16 0C-8 2 -6 -2 0 -11Z" fill="#7cc4ff" transform="translate(${x + (x < 126 ? -10 : 10) * q} ${yy + q * 46})" opacity="${1 - q * q}"/>`; }).join('') : ''}${m.stars ? [[40, -18, 1.1], [214, -24, .8], [126, -30, .7]].map(([x, yy, s], i) => `<path d="${STAR}" class="bs" transform="translate(${x} ${yy + botSin(t * 4 + i) * 6}) scale(${s + botSin(t * 6 + i) * .15})"/>`).join('') : ''}${m.zz && !still ? [0, 1].map(i => { const q = (t * .25 + i / 2) % 1; return `<text x="${196 + q * 30}" y="${52 - q * 50}" font-size="${40 + q * 22}" font-weight="800" class="bb" opacity="${1 - q}">z</text>`; }).join('') : ''}`;
}
// an error of the app or of the whole turn (not of one step, the AI handles those) that nothing came after: he says so
const botTrouble = () => { const l = (logs[cur] || []).slice(-30), i = l.findLastIndex(e => e.kind === 'user' || e.kind === 'claude' || e.kind === 'err' && !e.result_of), e = l[i]; return e?.kind === 'err' && !e.old && !e.seen ? e : null; };
// a mood stays 3 s and a new one must last a moment itself: quick changes are skipped, the newest one follows.
// What the user asked for or must see (News, Asking, Yours) comes and goes at once
const BOTANIM = /^(Idle|Listening|Thinking|Speaking|Noting|Working|Done|Nervous|Asleep)$/; let BOTSINCE = 0, BOTWANT = ['', 0], BOTPID = '';
function botNext(now) { const w = botMood(); if (w !== BOTWANT[0]) BOTWANT = [w, now];
  if (w === BOTM) return; const soft = BOTANIM.test(w) && BOTANIM.test(BOTM) && BOTPID === cur;
  if (soft && (now - BOTSINCE < 3000 || BOTM !== 'Idle' && now - BOTWANT[1] < 500)) return;
  BOTM = w; BOTSINCE = now; BOTPID = cur; }
// what he shows now: the most important thing first
function botMood() {
  const now = Date.now(), p = P(), l = (logs[cur] || []).slice(-60);
  if (BOTLIST || BOTN.length) return 'News';
  if (BOTYOURS > now) return 'Yours';
  if (busy[cur] && l.some(e => e.kind === 'ask' && !e.done && !e.old && !e.denied) || p?.questions?.length && !busy[cur]) return 'Asking';
  if (!$('handpill').hidden) return 'Noting';
  if (BOTERR > now || !busy[cur] && botTrouble()) return 'Nervous';
  if (busy[cur]) { const n = (live[cur] || '').length; if (n !== BOTTALK[0]) BOTTALK = [n, n ? now : 0];
    return now - BOTTALK[1] < 900 ? 'Speaking' : /^Running/.test(doing[cur]?.text || '') ? 'Working' : 'Thinking'; }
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
// what he thinks while he works (simple view): never part of the log. Thinking uses its own, Working all of them
const THINKS = `Hmm...|Maybe...|What if I...|Let me think...|I wonder...|Wait a moment...|So if this is here...|Interesting...|Where was that again?|How about...|Or the other way around?|Let me see...|Now, why is that?|That could work...|There must be a nicer way...|One thing at a time...
Ah! Now I see!|Aha!|Oh, I have an idea!|But what about...|First this, then that...|What would be best here?|Let me look at it again...|Is it that simple?|Almost got it...|It is on the tip of my tongue...|Okay, think, think...|Something is missing...|What did I learn last time?|That reminds me of something...
If I turn it around...|Who put that there? Oh, me.|Big picture first...|Small steps...|Let me sleep on it. Just kidding!|Curious...|And then...|Right, right...|Which one is it?|Could it be...`.split(/[|\n]/);
const WORKS = [...THINKS, ...`This goes here...|Next I should...|Oh, that works!|This is clever...|A little more to the left...|Tap, tap, tap...|There we go!|Neat!|And one of these...|Just a bit more...|Looking good!|Let me tidy this up...|Better double-check that...|Nice and cozy...|Ooh, shiny!|So satisfying...
This bit is fun...|Piece by piece...|Now the tricky part...|Easy does it...|Carefully, carefully...|Where did I put that?|Found it!|That fits!|Snip, snip...|A dash of this...|A pinch of that...|Oh, I like that!|Getting somewhere!|Hold on tight...|Space bar, my favorite!|Let me try that...
Does it still work? Yes!|Much better...|I am on a roll!|Hum-de-dum...|Click, clack...|Almost there...|That will make them smile...|One more time...|Let me polish that...|Up it goes...|And now, the finishing touch...|Beep boop... kidding!|No peeking yet...|That was quick!|Not bad, not bad...|Keep going, little star...`.split(/[|\n]/)];
const WHOOPS = `Whoops, that didn't work!|Oh dear...|Uh-oh...|That was not supposed to happen...|Hmm, not like that...|Oopsie!|Okay, another way then...|Ouch!|Who tripped over that? Me...|Yikes!|Let me fix that...|Nobody saw that, right?|Back up a little...|Oh no, no, no...|Try again, try again...|Well, now I know how not to...|Eek!|That tickled... in a bad way.|Wrong button!|Don't panic, don't panic...`.split('|');
let BOTTH = {t: '', k: '', end: 0}; const BOTTHS = []; // the thought now; the last ones (not again so soon)
function botThought(k) { const now = Date.now(), e = k === 'Nervous', id = e ? 'e' + BOTERR : '';
  if (BOTTH.k !== id || BOTTH.end < now && !e) { const all = (e ? WHOOPS : k === 'Working' ? WORKS : THINKS).filter(x => !BOTTHS.includes(x));
    BOTTH = {t: all[Math.floor(Math.random() * all.length)], k: id, end: now + 3500 + Math.random() * 2500}; BOTTHS.push(BOTTH.t); if (BOTTHS.length > 12) BOTTHS.shift(); }
  return esc(BOTTH.t); }
// a thought = a cloud, with two little ones on the way to him
function cloudPath(w, h) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', bubPath(w, h, 0, 6)); const len = p.getTotalLength(), n = Math.max(8, Math.round(len / 23)), r = (len / n * .56).toFixed(1);
  const at = i => { const q = p.getPointAtLength(len * (i % n) / n); return `${q.x.toFixed(1)} ${q.y.toFixed(1)}`; }, dot = (x, y, s) => `M${x - s} ${y}a${s} ${s} 0 1 1 ${2 * s} 0a${s} ${s} 0 1 1 ${-2 * s} 0Z`;
  return 'M' + at(0) + Array.from({length: n}, (_, i) => `A${r} ${r} 0 0 1 ${at(i + 1)}`).join('') + 'Z' + dot(-12, h - 12, 5.5) + dot(-25, h - 5, 3.5); }
const botDots = '<span class="bdots" role="img" aria-label="Thinking"><i></i><i></i><i></i></span>';
// entries hold text only (esc); buttons are wired by index
function botNotes() { const all = BOTLIST ? NOTES : BOTN, show = BOTALL ? all.slice(0, 12) : all.slice(0, 3); window.BOTSHOW = show;
  if (!all.length) return '<b>All caught up.</b> I tell you when something comes in.';
  return (BOTLIST ? `<div class="row bnh"><b class="grow">Notifications</b><button class="ib" title="Close" data-b="x">${icon('x')}</button></div>` : '') + show.map((n, i) => { const [ic, c] = TOASTK[n.kind] || TOASTK.info, go = n.act || n.go || n.pid && n.pid !== cur && P(n.pid);
    return `<div class="bn"><span style="color:${c}">${icon(ic)}</span><span class="grow">${esc(n.text)}${n.pid && P(n.pid) && n.pid !== cur ? `<small class="dim">${esc(P(n.pid).name)}</small>` : ''}</span>${go ? `<button class="btn sm" data-b="${i}">${n.act ? esc(n.act[0]) : 'Open'}</button>` : ''}</div>`; }).join('')
    + (all.length > 3 ? `<button class="btn ghost sm" data-b="all">${BOTALL ? 'Show fewer' : `Show ${Math.min(all.length, 12) - 3} more`}</button>` : '') + (BOTLIST ? '<button class="btn ghost sm" data-b="card">All notifications</button>' : ''); }
function botText() { const sim = document.body.classList.contains('simple');
  if (BOTM === 'News') return botNotes();
  if (BOTM === 'Yours') return '<b>This step is yours.</b> I point at it in the page and see when it is done.';
  if (BOTM === 'Asking') { const n = P()?.questions?.length; return n && !$('log').querySelector('.card.qpin') ? `<b>${n} question${n > 1 ? 's' : ''} for you.</b> <button class="btn sm" data-b="qs">Show</button>` : 'I need your answer above.'; }
  if (BOTM === 'Noting') return esc($('handpill').textContent);
  if (BOTM === 'Nervous') { const e = !busy[cur] && botTrouble(), f = e && fixOf(e.text); return e ? `<b>${esc(f?.text || 'Oh no, something went wrong.')}</b> <span class="row" style="gap:6px; margin-top:8px">${f?.url ? `<button class="btn sm primary" data-b="efix">${esc(f.label)}</button>` : ''}<button class="btn sm" data-b="eshow">What happened?</button><button class="btn ghost sm" data-b="eok">OK</button></span>` : sim && busy[cur] ? botThought(BOTM) : ''; }
  if (BOTM === 'Working') return sim ? botThought(BOTM) : esc(botDoing(doing[cur]?.text || ''));
  if (BOTM === 'Thinking') return sim ? botThought(BOTM) : botDots;
  if (BOTM === 'Done') return '<b class="ok">Done!</b>';
  if (RESTARTING && BOTM === 'Asleep') return 'Back in a moment.';
  if (BOTM === 'Asleep' && PAUSED[cur] > Date.now() / 1e3) return `Resting until ${new Date(PAUSED[cur] * 1e3).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}.${P()?.cont?.startsWith('auto') ? ' I carry on by myself then.' : ''}`;
  return '';
}
// one outline drawn to its size: corners and tail keep their shape, only the straight sides grow
function botOutline(b = $('botbub')) { const w = b.offsetWidth, h = b.offsetHeight; if (!w || !h) return;
  b.firstElementChild.firstElementChild.setAttribute('d', b.classList.contains('cloud') ? cloudPath(w, h) : bubPath(w, h, 1));
  if (BOTEND && b.id) toEnd(true); }
// what the user could say next, as ready replies on their side of the chat (simple view; the other views keep the ribbon over the composer)
function botReplies(sim) { const q = $('qr'), next = nextUp(cur), say = (l, js) => `<button title="Pubbi suggests this: press to send it" onclick="${js}">${icon('sparkle')}${esc(l)}</button>`;
  const h = !sim || busy[cur] || logs[cur]?.at(-1)?.part === 'preview' || $('ready').hidden || $('prompt').value ? '' : contQ[cur] ? '' : next.length ? say(`Go on with “${next[0].length > 70 ? next[0].slice(0, 68) + '…' : next[0]}”`, 'contClick(cur)')
    : say(nextStep(P())[0], nextStep(P())[2]) + [['Give me ideas', 2], ['Look for problems', 0], ['Test it', 1]].map(([l, i]) => say(l, `askNext(${i})`)).join('');
  if (q._h === h) return; const end = atEnd(); q._h = q.innerHTML = h; q.hidden = !h; if (end) toEnd(true); }
function botTick() {
  document.documentElement.classList.toggle('nobot', LOOK.bot === false);
  if ($('onbbot')) { BOTM = Date.now() - BOTTOLD < 1400 ? 'Speaking' : ONB === OPG.length - 1 ? 'Done' : 'Listening'; return; }
  const on = botOn(); $('botrow').hidden = !on; document.documentElement.classList.toggle('hasbot', on);
  if (!on) return;
  const now = Date.now(); if (!BOTHOV) for (let i = BOTN.length; i--;) if (BOTN[i].end < now) BOTN.splice(i, 1);
  const b = busy[cur] ? cur : ''; if (BOTWAS && BOTWAS === cur && !b) { BOTDONE = now + 5000; BOTYOURS = 0; } BOTWAS = b; // a turn of this project just ended
  botNext(now); $('botsvg').setAttribute('aria-label', BOTM === 'Working' ? 'Pubbi: ' + botDoing(doing[cur]?.text || '') : 'Pubbi: ' + BOTM.toLowerCase()); const h = botText(), me = P()?.gh, av = me ? avGh(me) : `<span class="av" style="background:var(--you)">${icon('user')}</span>`, sim = document.body.classList.contains('simple');
  if ($('meav')._h !== av) $('meav').innerHTML = $('meav')._h = av;
  const spk = sim && !h && !!$('log').firstElementChild.lastElementChild?.matches('.crow.claude'); // nothing of his own to say: he stands beside his newest message
  if ($('botrow').classList.contains('spk') !== spk) { const end = atEnd(); $('botrow').classList.toggle('spk', spk); if (end) toEnd(true); }
  botReplies(sim);
  if (h === BOTHTML) return;
  const th = h && sim && busy[cur] && /^(Working|Thinking|Nervous)$/.test(BOTM); $('bottext').setAttribute('aria-live', th ? 'off' : 'polite');
  BOTHTML = h; $('bottext').innerHTML = h; $('botbub').classList.toggle('off', !h); $('botbub').classList.toggle('cloud', !!th); botOutline();
}
// toast() hands its message over; false = he can't be seen, the toast shows as before
function botSay(n, ms) { botTick(); if (!botVisible()) return false;
  const o = BOTN.findIndex(x => x.text === n.text); if (o >= 0) BOTN.splice(o, 1);
  BOTN.unshift(Object.assign(n, {end: Date.now() + ms})); BOTN.length = Math.min(BOTN.length, 12); n.seen = 0; BOTALL = false; botTick(); return true; }
// his bell, or he himself while it lists: false = he can't be seen
function botBell() { if (!botVisible()) return false; BOTLIST = !BOTLIST; BOTALL = false; BOTN.length = 0; if (BOTLIST) { NUNREAD = 0; NOTES.forEach(n => n.seen = 1); notesSave(); drawGbar(); } botTick(); return true; }
$('botrow').addEventListener('click', e => { const b = e.target.closest('[data-b]')?.dataset.b;
  if (!b) { if (e.target.closest('#botsvg')) { if (NUNREAD || BOTLIST) return botBell(); BOTPOKE = performance.now() / 1e3 + .9; BOTS.shake = BOTPOKE + .25; BOTSEEN = Date.now(); } return; }
  if (b[0] === 'e') { const e = botTrouble(); if (e) b === 'efix' ? fixGo(fixOf(e.text).url) : b === 'eshow' ? textView('What happened', e.text) : (e.seen = 1, BOTERR = 0, saveLog(cur)); return botTick(); }
  if (b === 'x') BOTLIST = false; else if (b === 'all') BOTALL = !BOTALL; else if (b === 'card') { BOTLIST = false; gCard($('botsvg'), 'notes'); }
  else if (b === 'qs') { hiddenQs[cur] = false; qsOpen[cur] = true; drawLog(); }
  else { const n = BOTSHOW[+b], i = BOTN.indexOf(n); if (i >= 0) BOTN.splice(i, 1); BOTLIST = false; n.act ? n.act[1]() : n.go ? n.go() : toProj(n.pid); }
  botTick(); });
$('botbub').addEventListener('pointerenter', () => BOTHOV = true);
$('botbub').addEventListener('pointerleave', () => { BOTHOV = false; BOTN.forEach(n => n.end = Math.max(n.end, Date.now() + 2500)); });
$('log').addEventListener('scroll', () => BOTEND = atEnd());
$('prompt').addEventListener('input', () => BOTKEY = BOTSEEN = Date.now());
addEventListener('pointermove', e => { BOTSEEN = Date.now(); if (!botOn() && !$('onbbot')) return; const r = botEl().getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2, l = Math.hypot(dx, dy) || 1, n = Math.min(1, l / 200); BOTLOOK = [dx / l * 7 * n, dy / l * 6 * n]; });
new ResizeObserver(() => botOutline()).observe($('botbub')); BUBS.observe($('composer')); addEventListener('resize', () => { const s = document.querySelector('#onb .osay'); if (s) botOutline(s); });
setInterval(() => BOTBLINK = performance.now() / 1e3 + .13, 3600);
setInterval(botTick, 300); botTick();
// shortcut: 30 drawings a second, 12 while idle or asleep, none when he can't be seen or motion is off (then one per mood)
let botLast = 0, botDrawn = '';
(function loop(ms) { requestAnimationFrame(loop); if (document.hidden || !botOn() && !$('onbbot')) return;
  if (!LOOK.motion) { if (botDrawn !== BOTM + NUNREAD) { botDrawn = BOTM + NUNREAD; botDraw(.6); } return; } botDrawn = '';
  if (ms - botLast < (/Idle|Asleep/.test(BOTM) && !NUNREAD && BOTPOKE < ms / 1e3 && BOTS.shake < ms / 1e3 && !BOTS.spin && Math.abs(BOTS.vy) + Math.abs(BOTS.vd) < 6 ? 80 : 32) || !$('onbbot') && !botVisible() && ms - botLast < 1000) return; botLast = ms; botDraw(ms / 1e3); })(performance.now());
