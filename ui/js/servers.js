// ---- local web servers (Rust servers.rs): which project one belongs to, stopped when nobody has used the project for a while ----
const SRVIDLE = 30 * 60e3, SRVWARN = 5 * 60e3, SRVKEEP = new Set(), SRVTOLD = {}, SRVUSED = {}; // keys kept by the user; key → when told; pid → last use
let SRVL = [], SRVAT = 0, SRVQ = null;
const srvKey = s => `${s.pid} ${s.port} ${s.root}`;
const srvUse = pid => { if (pid) SRVUSED[pid] = Date.now(); };
// the list, at most 20 s old (one PowerShell a second long on Windows)
const servers = () => SRVQ || (Date.now() - SRVAT < 20000 ? Promise.resolve(SRVL) : SRVQ = call('servers').catch(() => []).then(l => { SRVL = l; SRVAT = Date.now(); SRVQ = null; return l; }));
const srvStop = s => call('server_stop', {pid: s.pid, port: s.port, root: s.root}).finally(() => SRVAT = 0);
const localPort = u => +(/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::(\d+))?/.exec(u || '') || [])[1] || 0;
// from before this start = the notice at startup; its session closed since = a notice first. What to do about one server now: '' | tell (the user's own: a notice first) | stop
function srvNext(s, now, used) {
  if (s.by === 'other' || s.by === 'left' && s.start * 1000 < SRVBOOT || SRVKEEP.has(srvKey(s)) || now - Math.max(used, s.start * 1000) < SRVIDLE) { delete SRVTOLD[srvKey(s)]; return ''; }
  if (s.by === 'ai') return 'stop';
  const t = SRVTOLD[srvKey(s)]; return !t ? 'tell' : now - t >= SRVWARN ? 'stop' : '';
}
// in use = a turn or build runs, or the user moves or types while the project is open (its Browser tab included)
let SRVHAND = Date.now();
for (const e of ['pointermove', 'keydown']) addEventListener(e, () => SRVHAND = Date.now(), {passive: true});
let SRVLOOK = Date.now();
async function srvTick() { if (S.check) return;
  const now = Date.now();
  for (const p of S.projects) if (busy[p.id] || builds[p.id]?.busy) srvUse(p.id);
  const web = !document.hidden && tab === 'web' && !RC() && webUrl[cur]; // a pointer over the page itself isn't seen here
  if (cur && now - SRVHAND < (web ? 2 * 3600e3 : 120e3)) srvUse(cur);
  // nothing can be due while every project was used lately; after that one look each 5 minutes
  if (now - SRVLOOK < SRVWARN || S.projects.every(p => now - (SRVUSED[p.id] || 0) < SRVIDLE)) return;
  SRVLOOK = now;
  for (const s of await servers()) {
    const p = P(s.pid), what = p && srvNext(s, now, SRVUSED[s.pid] || SRVBOOT), name = p && `${p.name}'s server (port ${s.port})`;
    if (what === 'tell') { SRVTOLD[srvKey(s)] = now; toast(`${name} has not been used for 30 minutes. It stops in 5.`, 'info', ['Keep it', () => SRVKEEP.add(srvKey(s))], true, null, s.pid); }
    if (what === 'stop') srvStop(s).then(() => toast(`Stopped ${name}: not used for 30 minutes`, 'info', null, true, null, s.pid)).catch(() => {});
  }
}
const SRVBOOT = Date.now();
setInterval(() => srvTick().catch(() => {}), 60000);
// servers an earlier run or a closed session left behind: asked once per start, never stopped unasked
setTimeout(async () => { if (S.check) return;
  const l = (await servers()).filter(s => s.by === 'left' && P(s.pid)); if (!l.length) return;
  const since = s => s.start ? ' since ' + new Date(s.start * 1000).toLocaleString([], {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}) : '';
  toast(`Still running from earlier: ${l.map(s => `${P(s.pid).name} (port ${s.port}${since(s)})`).join(', ')}`, 'warn',
    [l.length > 1 ? 'Stop them' : 'Stop it', () => Promise.allSettled(l.map(srvStop)).then(r => { const bad = r.filter(x => x.status === 'rejected').length; toast(bad ? `${bad} could not be stopped: ${r.find(x => x.reason).reason}` : 'Stopped', bad ? 'err' : 'ok'); })], true, null, l[0].pid);
}, 15000);
