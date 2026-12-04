// Own window bar where the native title bar is off (tauri.windows.conf.json). ponytail: Windows only; macOS and Linux keep theirs.
let APPVER = ''; window.__TAURI__?.app.getVersion().then(v => { APPVER = v; }).catch(() => {});
const WIN = () => window.__TAURI__.window.getCurrentWindow();
if (/Windows/.test(navigator.userAgent)) { const wb = document.getElementById('wbar'), mx = document.getElementById('wmax'); wb.hidden = false; let t;
  const sync = async () => { const m = await WIN().isMaximized(); if (m === wb.classList.contains('max')) return; wb.classList.toggle('max', m);
    mx.title = m ? 'Restore Down' : 'Maximize'; mx.firstChild.firstChild.setAttribute('href', m ? '#i-wrest' : '#i-wmax'); };
  addEventListener('resize', () => { clearTimeout(t); t = setTimeout(sync, 60); }); sync(); // one check after the size settles, not one per drag step
  const act = () => wb.classList.toggle('off', !document.hasFocus()); addEventListener('focus', act); addEventListener('blur', act);
  // a modal dialog makes everything under it dead: the window must still move, minimise and close (presses there land on the dialog's backdrop)
  const over = e => { const d = e.target; if (!d.matches?.('dialog:modal') || e.clientY >= wb.offsetHeight) return null; const r = d.getBoundingClientRect(); if (e.clientY >= r.top && e.clientX >= r.left && e.clientX <= r.right) return null;
    return [...wb.querySelectorAll(':scope > button')].find(b => { const q = b.getBoundingClientRect(); return e.clientX >= q.left && e.clientX < q.right; }) || wb; };
  addEventListener('pointerdown', e => { const b = over(e); if (!b || e.button) return; e.preventDefault(); e.stopPropagation(); if (b === wb) WIN().startDragging(); }, true);
  addEventListener('click', e => { const b = over(e); if (!b) return; e.preventDefault(); e.stopPropagation(); if (b !== wb) b.click(); }, true);
  // right-click = the OS window menu, Always on Top first
  wb.oncontextmenu = async e => { if (e.target.closest('#head button, #branch')) return; e.preventDefault(); e.stopPropagation(); const w = WIN(), m = await w.isMaximized(), top = await w.isAlwaysOnTop();
    menuAt({getBoundingClientRect: () => ({left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY, height: 0})}, [
      {label: 'Always on Top', check: top, run: () => w.setAlwaysOnTop(!top)}, '-',
      ...(m ? [{label: 'Restore', run: () => w.unmaximize()}] : []),
      {label: 'Move', off: m, run: () => call('win_sys', {size: false})}, {label: 'Size', off: m, run: () => call('win_sys', {size: true})},
      {label: 'Minimize', run: () => w.minimize()}, {label: 'Maximize', off: m, run: () => w.maximize()}, '-',
      {label: 'Close', hint: 'Alt+F4', run: () => w.close()}]); }; }
const T = window.__TAURI__, call = (cmd, args) => { const t = performance.now(), r = T.core.invoke(cmd, args); if (/^(state|open_project|use_project)$/.test(cmd)) r.then(() => { const ms = Math.round(performance.now() - t); if (ms > 1500) T.core.invoke('slow_note', {cmd, ms}); }, () => {}); return r; }; // a slow start leaves a line in stalls.log
let S = {projects: [], accounts: [], usage: {}, busy: []}, cur = null, ghUsers = [], SET = null, tab = 'gh', page = 'ai', mp = null;
const ctx = (() => { try { return JSON.parse(localStorage.ctx || '{}'); } catch { return {}; } })();
const saveCtx = () => { try { localStorage.ctx = JSON.stringify(ctx); localStorage.tok = JSON.stringify(TOK); } catch {} };
// token estimates per pid: now = context tokens (get_context_usage), drop = Σ context cleared by clear-continue,
// saved += what each finished turn would re-read without the clears: the cleared context, but no more than fits the window
// (a full window gets compacted, it never re-reads everything ever cleared). ponytail: per turn, not per API call → low-ball
const TOK = (() => { try { const t = JSON.parse(localStorage.tok || '{}');
  for (const k in t) if (!t[k].v) t[k] = {now: t[k].now || 0, drop: 0, saved: 0, v: 2}; /* old totals added every clear ever, every turn: reset */ return t; } catch { return {}; } })();
const tk = pid => TOK[pid] ||= {now: 0, drop: 0, saved: 0, v: 2};
const kt = n => n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : Math.round(n / 1e3) + 'k';
// AI-button cost: one read of the current context + the prompt (chars/4); tool calls repeat it → "+"
const estTok = (txt = '') => `≈ ${kt(tk(cur).now + txt.length / 4 + 2e3)}+ tokens (current context + prompt)`;
const hand = {}, team = {}, logs = {}, busy = {}, live = {}, builds = {}, hiddenQs = {}, qsOpen = {}, atts = {}, texts = {}, queue = {};
let draftsLoaded = false;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon = n => `<svg class="i"><use href="#i-${n}"/></svg>`;
const P = (id = cur) => S.projects.find(p => p.id === id);
const nick = id => (S.accounts.find(a => a.id === id) || {nick: id}).nick;
// #216 named by what they do (clearing between tasks = how, always on); context-limit handover = AI card slider, every mode
const MODES = {off: ['Just chat', 'No task list: tasks run only when you ask'], manual: ['One at a time', 'Finishes a task, then waits for your Start'],
  auto: ['Keep going', 'Works through the task list, fresh context per task, until a limit, a question or an empty list'], auto_answer: ['Keep going + answer', 'Like Keep going, and answers what it can itself; holds only real decisions']};
/* AI providers Claude Code can run on: each serves an Anthropic-compatible endpoint (url). key = where to get an API key,
   m = model every Claude Code role uses ('' = the provider maps Claude's names itself). Account.provider holds the key. */
const PROVS = {claude: {l: 'Claude', i: 'claude'},
  opencode: {l: 'OpenCode', i: 'cloud', oc: 1, free: 1, tag: 'free models, no key', h: 'OpenCode’s free models (Big Pickle by default): no account and no key. Pick the model and effort on the account once it is added.'},
  openrouter: {l: 'OpenRouter', i: 'cloud', url: 'https://openrouter.ai/api', key: 'https://openrouter.ai/settings/keys', free: 1, tag: 'free models', or: ':free', h: 'Free models (ending in :free) with a free account; also GPT, Gemini, Llama and more, pay as you go.'},
  deepseek: {l: 'DeepSeek', i: 'cloud', url: 'https://api.deepseek.com/anthropic', key: 'https://platform.deepseek.com/api_keys', h: 'Low-cost pay as you go; DeepSeek picks its model for each Claude role.'},
  zai: {l: 'GLM (Z.ai)', i: 'cloud', url: 'https://api.z.ai/api/anthropic', key: 'https://z.ai/manage-apikey/apikey-list', m: 'glm-5.3', h: 'GLM Coding Plan subscription or pay as you go.'},
  kimi: {l: 'Kimi', i: 'cloud', url: 'https://api.moonshot.ai/anthropic', key: 'https://platform.kimi.ai/console/api-keys', m: 'kimi-k3', h: 'Kimi models from Moonshot, pay as you go.'},
  minimax: {l: 'MiniMax', i: 'cloud', url: 'https://api.minimax.io/anthropic', key: 'https://platform.minimax.io', m: 'MiniMax-M3.1-Flash', h: 'MiniMax plan or pay as you go.'},
  qwen: {l: 'Qwen', i: 'cloud', url: 'https://dashscope-intl.aliyuncs.com/apps/anthropic', key: 'https://modelstudio.console.alibabacloud.com/?tab=playground#/api-key', m: 'qwen3.7-max', h: 'Qwen from Alibaba Model Studio, pay as you go (international region key).'},
  // OpenAI-format endpoints (oai): OpenCode talks to them directly (api "openai"); model ids suggested from OpenRouter's list without the vendor prefix
  chatgpt: {l: 'ChatGPT (OpenAI)', i: 'cloud', url: 'https://api.openai.com/v1', oai: 1, key: 'https://platform.openai.com/api-keys', or: 'openai/', h: 'OpenAI GPT models with an OpenAI API key, pay as you go. ChatGPT subscription sign-in is not supported.'},
  grok: {l: 'Grok (xAI)', i: 'cloud', url: 'https://api.x.ai/v1', oai: 1, key: 'https://console.x.ai', or: 'x-ai/', h: 'xAI Grok models with an xAI API key, pay as you go.'},
  gemini: {l: 'Gemini (Google)', i: 'cloud', url: 'https://generativelanguage.googleapis.com/v1beta/openai', oai: 1, key: 'https://aistudio.google.com/apikey', or: 'google/gemini', free: 1, tag: 'free tier', h: 'Google Gemini models with a Gemini API key; free tier available.'},
  ollama: {l: 'Ollama', i: 'monitor', url: 'http://localhost:11434/v1', oai: 1, nokey: 1, tag: 'local + cloud', h: 'Models in Ollama: local ones run on this computer for free; cloud ones (names ending in -cloud) run on Ollama’s servers after ollama signin, free tier with hourly limits. No key needed here. Start Ollama and pull a model first (ollama pull <model>).'},
  local: {l: 'This computer', i: 'monitor', local: 1, tag: 'free, offline', h: 'Runs a free open model on this computer: no account, no key, works offline once downloaded. Smaller models are faster but less capable.'},
  custom: {l: 'Custom', i: 'plug', h: 'Any endpoint that speaks the Anthropic or the OpenAI API: a gateway, LiteLLM, vLLM, LM Studio, a local server.'}};
const prov = a => PROVS[a?.provider] || PROVS.claude;
// web search/fetch: Anthropic's own API only (server-side tool); other endpoints don't run it. A relay can if any member can
const webOk = a => prov(a) === PROVS.claude && (!a.base_url || /anthropic\.com/.test(a.base_url));
const webFor = id => { const a = S.accounts.find(x => x.id === id); return !a || (a.relay ? S.accounts.filter(x => x.relay === a.relay) : [a]).some(webOk); };
const MODELS = {'': 'Default', fable: 'Fable', opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku'};
const EFFORTS = {'': 'Default', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max'};
// #280 the CLI's own /model list (initialize answer `models`), cached ∴ menus work before the 1st connect; MODELS = fallback.
// rows [value ('' = CLI default, no --model), name, description, effort levels|null]
let CMODELS = (() => { try { return JSON.parse(localStorage.cmodels || 'null'); } catch { return null; } })();
const mList = () => CMODELS?.length ? CMODELS.map(x => [x.value === 'default' ? '' : x.value, x.value === 'default' ? 'Default' : x.displayName, x.description || '', x.supportedEffortLevels || null])
  : Object.entries(MODELS).map(([k, l]) => [k, l, '', null]);
const mName = k => mList().find(x => x[0] === (k || ''))?.[1] || MODELS[k] || k;
// the model an account pins (local, OpenRouter…: model/effort picks don't apply there), short name; else null
// OpenCode accounts: tokens used instead of limit windows (Rust usage: day_k, week_k)
const localUse = u => u.day_k == null ? '' : `${u.day_k}k tokens in 24 h | ${u.week_k}k in 7 days`;
const OCDEF = 'opencode/big-pickle', effName = k => EFFORTS[k] || k.replace(/^./, c => c.toUpperCase());
const ownModel = p => { const a = S.accounts.find(a => a.id === p.account), m = a?.model || (a?.provider === 'opencode' ? OCDEF : '');
  return m ? m.split('/').pop() + (a.effort ? ' | ' + (EFF_S[a.effort] || effName(a.effort)) : '') : null; };
const effOf = k => ['', ...(mList().find(x => x[0] === (k || ''))?.[3] || Object.keys(EFFORTS).filter(Boolean))];
// short forms for the status row; full names in the menus. PERMS order = level 1..4 (least → most freedom)
const EFF_S = {'': 'Def', low: 'Low', medium: 'Med', high: 'Hi', xhigh: 'Hi+', max: 'Max'};
const PERMS = {plan: 'Plan only', default: 'Ask first', acceptEdits: 'Accept edits', auto: 'Auto (classifier)', bypassPermissions: 'Bypass'};
const permN = m => Object.keys(PERMS).indexOf(m) + 1 || '?';
const PERM_C = ['', '#4ade80', '#60a5fa', '#c084fc', '#fb923c']; // #300 RPG rarity by level 1–5: common grey (default) → uncommon green → rare blue → epic purple → legendary orange
const PERM_S = {plan: 'Plan', default: 'Ask', acceptEdits: 'Edits', auto: 'Auto', bypassPermissions: 'Bypass'}; // #116 status label; number when narrow (.lb hidden)

// ponytail: tiny markdown (fences, inline code, bold, headings, lists, links); a library when tables matter
function md(src) {
  return src.split(/```([^\n]*)\n?/).map((part, i, a) => i % 2 ? '' /* fence lang */ : i % 4 ? (a[i - 1].trim() === 'tasks' ? sugCards(part) : `<pre><code>${esc(part)}</code></pre>`) :
    esc(part).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="#" data-url="$2">$1</a>')
      .replace(/\[([^\]\n]+)\]\(((?![a-z]+:\/\/)[^)\s<>"&]+\.\w+(?::\d+)?)\)/gi, '<code data-f="$2">$1</code>')
      .replace(/^#{1,4} (.*)$/gm, '<b>$1</b>')
      .replace(/(?:^[ \t]*(?:[-*]|\d+[.)]) .*(?:\n|$))+/gm, l => `<div class="tlist">${l.trim().split('\n').map(x => tli(x.replace(/^\s*(?:[-*]|\d+[.)]) /, ''))).join('')}</div>\n`)
      .split(/\n{2,}/).map(p => p.trim() && (p.startsWith('<div class="tlist"') ? p : `<p>${p.trim().replace(/\n/g, '<br>')}</p>`)).join('')).join('');
}
/* #371 document markdown (Notes tab, Code tab/File viewer for .md): headings, lists (+ [ ]/[x]), quotes, hr, tables, fences (hiCode colour), inline code/bold/italic/strike/links/images.
   ponytail: line-based, no nested lists/quotes beyond indent → margin; add a real parser only if docs need it. Check: node scripts/mddoc-check.js */
function mdDoc(src) {
  const inl = s => { const cs = []; return esc(s).replace(/`([^`]+)`/g, (m, c) => `\0${cs.push(c) - 1}\0`)
    .replace(/!\[([^\]]*)\]\((https?:[^)\s]+)\)/g, '<img alt="$1" src="$2">').replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="#" data-url="$2">$1</a>')
    .replace(/\*\*(.+?)\*\*|__(.+?)__/g, '<b>$1$2</b>').replace(/(^|[^\w*])[*_]([^*_\s][^*_]*?)[*_](?![\w*])/g, '$1<i>$2</i>').replace(/~~(.+?)~~/g, '<s>$1</s>').replace(/&lt;u&gt;(.+?)&lt;\/u&gt;/g, '<u>$1</u>')
    .replace(/\0(\d+)\0/g, (m, i) => `<code>${cs[i]}</code>`); };
  const L = src.replace(/\r/g, '').split('\n'), out = []; let i = 0;
  while (i < L.length) { const l = L[i]; let m;
    if ((m = l.match(/^\s*(```|~~~)\s*(\S*)/))) { const b = []; while (++i < L.length && !L[i].trim().startsWith(m[1])) b.push(L[i]); i++;
      out.push(`<div class="code" data-lang="${esc(m[2])}"><pre style="padding:8px 12px">${hiCode(b.join('\n'), (m[2] || 'txt').toLowerCase()).join('\n')}</pre></div>`); continue; }
    if ((m = l.match(/^(#{1,6})\s+(.*?)\s*#*$/))) { out.push(`<h${m[1].length}>${inl(m[2])}</h${m[1].length}>`); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
    if (/^\s*>/.test(l)) { const b = []; while (i < L.length && /^\s*>/.test(L[i])) b.push(L[i++].replace(/^\s*>\s?/, '')); out.push(`<blockquote>${mdDoc(b.join('\n'))}</blockquote>`); continue; }
    if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|[\s:|-]+\|\s*$/.test(L[i + 1] || '')) { const row = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => inl(c.trim()));
      const h = row(l); i += 2; const rs = []; while (i < L.length && /^\s*\|/.test(L[i])) rs.push(row(L[i++]));
      out.push(`<table><tr>${h.map(c => `<th>${c}</th>`).join('')}</tr>${rs.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`); continue; }
    if (/^\s*([-*+]|\d+[.)])\s/.test(l)) { const ol = /^\s*\d/.test(l), it = [];
      while (i < L.length && (m = L[i].match(/^(\s*)([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?(.*)$/))) { i++;
        it.push(`<li style="margin-left:${Math.floor(m[1].length / 2) * 18}px"${m[3] ? ' class="task"' : ''}>${m[3] ? `<input type="checkbox" disabled${/x/i.test(m[3]) ? ' checked' : ''}> ` : ''}${inl(m[4])}</li>`); }
      out.push(`<${ol ? 'ol' : 'ul'}>${it.join('')}</${ol ? 'ol' : 'ul'}>`); continue; }
    if (!l.trim()) { i++; continue; }
    const p = []; while (i < L.length && L[i].trim() && !/^(\s*(```|~~~|>|[-*+]\s|\d+[.)]\s|\|)|#{1,6}\s)/.test(L[i])) p.push(L[i++]);
    if (!p.length) p.push(L[i++]);
    out.push(`<p>${p.map(inl).join('<br>')}</p>`); }
  return out.join('');
}
// one task row everywhere (chat lists, Plan tab, Next pill, team tasks): h = HTML; checkable only when `on` (onchange code)
const tli = (h, {done, on, cls = '', tip, end = '', lead} = {}) => `<div class="ti ${cls}"${tip ? ` title="${esc(tip)}"` : ''}>${lead /* face of the agent working on it */ || (/\bsug\b/.test(cls) ? icon('sparkle') /* AI suggestion mark ≠ checkbox */ : `<input type="checkbox"${done ? ' checked' : ''}${on ? ` onchange="${on}"` : ' disabled'}>`)}<span class="tt">${h}</span>${end}</div>`; // end: unclamped tail (buttons)
// #93 question answers: ```tasks fence ("- Title: summary" lines) → cards w/ Accept|Dismiss switch (re-click clears) + Note;
// Confirm files accepted ones (unpicked = dismissed). State per fence content hash, localStorage ∴ survives reload/redraw
const SUGS = (() => { try { return JSON.parse(localStorage.sugs || '{}'); } catch { return {}; } })();
const saveSugs = () => { const k = Object.keys(SUGS); k.slice(0, -300).forEach(x => delete SUGS[x]); /* newest 300 ∵ grew forever */ try { localStorage.sugs = JSON.stringify(SUGS); } catch {} };
const sugKey = code => [...code].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7).toString(36);
// #337: unanswered ```tasks fences of the old session → re-posted after "Fresh session" ∴ the card stays in view
const sugPend = es => es.filter(x => x.kind === 'claude' && !x.old).flatMap(x => [...(x.text || '').matchAll(/```tasks[^\n]*\n?([\s\S]*?)```/g)])
  .filter(m => !SUGS[sugKey(m[1])]?.done).map(m => ({kind: 'claude', text: '```tasks\n' + m[1] + '```', ts: new Date().toISOString()}));
function sugCards(code) {
  const t = code.split('\n').map(l => l.match(/^\s*(?:[-*]|\d+[.)])\s+(.+)/)?.[1]).filter(Boolean);
  if (!t.length) return '';
  const k = sugKey(code);
  SUGS[k] ||= {t, p: {}, n: {}};
  return `<div class="sugs" data-k="${k}">${sugBox(k)}</div>`;
}
function sugBox(k) {
  const s = SUGS[k], done = s.done, any = Object.keys(s.p).length;
  const b = (i, v, l) => `<button class="btn sm${s.p[i] === v ? ' on' : ''}" onclick="sugPick(this, ${i}, '${v}')">${l}</button>`;
  return s.t.map((t, i) => { const off = done ? !done[i] : s.p[i] === 'd';
    return tli(esc(t) + (done?.[i] ? ` <span class="pill dim">#${done[i]}</span>` : ''), {cls: 'sug' + (off ? ' completed' : ''), end: done ? '' : b(i, 'a', 'Accept') + b(i, 'd', 'Dismiss')})
      + (done ? '' : `<input class="sugnote" placeholder="Note (optional)" value="${esc(s.n[i] || '')}" oninput="SUGS['${k}'].n[${i}]=this.value; saveSugs()">`); }).join('')
    + (done ? '' : `<div class="btns"><button class="btn sm primary" onclick="sugGo(this)">${any ? 'Confirm' : 'Dismiss all'}</button></div>`);
}
function sugPick(el, i, v) { const box = el.closest('.sugs'), s = SUGS[box.dataset.k];
  if (s.p[i] === v) delete s.p[i]; else s.p[i] = v; saveSugs(); box.innerHTML = sugBox(box.dataset.k); }
async function sugGo(el) {
  const box = el.closest('.sugs'), k = box.dataset.k, s = SUGS[k], done = {}, pid = cur; // pid fixed ∵ switching mid-loop filed into the other project
  el.disabled = true;
  for (const [i, t] of s.t.entries()) if (s.p[i] === 'a') { const n = (s.n[i] || '').trim();
    try { done[i] = +(String(await call('task_do', {pid, action: 'new', arg: t + (n ? `\n\nNote: ${n}` : '')})).match(/\/issues\/(\d+)/)?.[1] || 0) || (issueOn(pid) ? '?' : 'queued'); }
    catch (e) { toast(`Couldn't file "${t}": ${e}`, 'warn'); } }
  s.done = done; saveSugs(); box.innerHTML = sugBox(k); pollTeam();
}
document.addEventListener('click', e => { const r = e.target.closest('.ti'); if (r && !e.target.closest('input,a,button') && !getSelection().toString()) r.classList.toggle('open'); });
// shell cmd → parts at ; && || | newline OUTSIDE quotes (same as claude::split_cmd; sed 's/a;b/' stays one part)
function splitCmd(c) {
  const out = []; let cur = '', q = '';
  for (let k = 0; k < c.length; k++) { const ch = c[k];
    if (q) { cur += ch; if (ch === q) q = ''; else if (ch === '\\' && q === '"') cur += c[++k] ?? ''; continue; }
    if (ch === '\\') { cur += ch + (c[++k] ?? ''); continue; }
    if (ch === "'" || ch === '"') { q = ch; cur += ch; continue; }
    const two = c.slice(k, k + 2);
    if (two === '&&' || two === '||') { out.push(cur); cur = ''; k++; continue; }
    if (ch === ';' || ch === '|' || ch === '\n') { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur); return out.map(s => s.trim()).filter(Boolean);
}
// app dialogs instead of WebView2's Win7-looking confirm()/alert(); opened last → on top of dlg/dlg2. Esc = cancel.
// html: body as HTML (already escaped) instead of text's rest
let SURE = Promise.resolve(); // one at a time
const sure = (...a) => (SURE = SURE.then(() => sure1(...a)));
function sure1(text, ok = 'OK', cancel = 'Cancel', html, danger) { // danger: the OK button removes or discards something
  const d = $('dlgc'), [head, ...rest] = String(text).split('\n\n'), body = html ?? (rest.length ? esc(rest.join('\n\n')) : '');
  d.innerHTML = `<div class="small-dlg"><h2 style="white-space:pre-wrap">${esc(head)}</h2>${body ? `<p class="hint" style="white-space:pre-wrap">${body}</p>` : ''}
    <div class="btns">${cancel ? `<button class="btn ghost" value="">${esc(cancel)}</button>` : ''}<button class="btn ${danger ? 'danger' : 'primary'}" value="1">${esc(ok)}</button></div></div>`;
  dlgShell(d.firstElementChild);
  return new Promise(res => { d.onclose = () => res(d.returnValue === '1'); d.returnValue = '';
    d.querySelectorAll('button').forEach(b => b.onclick = () => d.close(b.value)); d.showModal(); d.querySelector(danger ? '.ghost, .danger' : '.primary').focus(); }); // danger: Enter lands on Cancel
}
const say = text => sure(String(text), 'OK', '');
document.addEventListener('click', e => { const u = e.target.closest('[data-url]')?.dataset.url; if (u && (e.ctrlKey || !e.target.closest('[contenteditable=true]'))) { /* in an editor a click places the caret; Ctrl+click opens */ e.preventDefault(); e.altKey && cur && /^https?:/.test(u) ? webOpen(u) : siteGo(u); } });
// a project's own address without a DNS record yet stays shut (Rust site_early says why)
const siteGo = async u => { const why = S.projects?.some(p => p.site?.domain && u.includes(p.site.domain) || p.site?.domain2 && u.includes(p.site.domain2)) && await call('site_early', {url: u}).catch(() => null); why ? toast(why, 'warn') : T.opener.openUrl(u); };
// plain addresses in the chat become links: [start, shown text, url] per address
const URL_RX = /\bhttps?:\/\/[^\s<>"'`|]+|\bwww\.[\w-]+\.[^\s<>"'`|]+|\b(?:localhost|127\.0\.0\.1):\d+[^\s<>"'`|]*/gi;
const urlsIn = s => [...s.matchAll(URL_RX)].map(m => { let u = m[0];
  // punctuation after the address is not part of it, a closing bracket only when it was opened inside
  for (let c; (c = u.at(-1)), /[.,;:!?*~]/.test(c) || c === ')' && u.split(')').length > u.split('(').length || c === ']' && u.split(']').length > u.split('[').length || c === '}';) u = u.slice(0, -1);
  return [m.index, u, /^https?:/i.test(u) ? u : 'http://' + u]; }).filter(x => !/^https?:\/*$/i.test(x[1]));
function linkify(el) {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), ns = [];
  for (let n = el.nodeType === 3 ? el : w.nextNode(); n; n = w.nextNode()) ns.push(n);
  for (const n of ns) { const us = urlsIn(n.data); // .tl: one-line tool rows, a click there opens the details
    if (!us.length || n.parentElement?.closest('a, button, textarea, select, [contenteditable=true], [data-url], .tl')) continue;
    const f = document.createDocumentFragment(); let at = 0;
    for (const [i, t, u] of us) { const a = document.createElement('a'); a.href = '#'; a.className = 'lnk'; a.dataset.url = u; a.textContent = t; f.append(n.data.slice(at, i), a); at = i + t.length; }
    f.append(n.data.slice(at)); n.replaceWith(f); }
}

