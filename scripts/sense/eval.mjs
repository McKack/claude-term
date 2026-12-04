// Tunes the understanding step offline: HMS's Transformers.js 3.5.1 and its local copy of multilingual-e5-small (same files Pubbi fetches)
import { pipeline, env } from 'file:///D:/Dev/local/hms/assistant-eval/node_modules/@huggingface/transformers/dist/transformers.node.mjs';
import fs from 'fs';
env.localModelPath = 'D:/Dev/local/hms/assistant-eval/models/'; env.allowRemoteModels = false;
const T = JSON.parse(fs.readFileSync(new URL('./targets.json', import.meta.url)));
const pipe = await pipeline('feature-extraction', 'multilingual-e5-small', {dtype: 'q8'});
const vec = async xs => (await pipe(xs.map(x => 'query: ' + x), {pooling: 'mean', normalize: true})).tolist();
const tv = await vec(T.targets.map(t => t.d));
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const rank = v => tv.map((t, i) => [dot(v, t), i]).sort((a, b) => b[0] - a[0]);
const GUARD = /\b(page|site|website|header|footer|hero|modal|landing|button|bug|error|fix|function|component|css|html|test|mobile|code|readme|feature|section|screen|slow|broken|crash|crashes|freezes|why|nettside|siden|forsiden|knapp|knappen|feil|fiks|koden|hvorfor|tester)s?\b/i;
const pos = T.pos, neg = T.neg;
const pv = await vec(pos.map(p => p[0])), nv = await vec(neg);
const P = pv.map((v, i) => ({q: pos[i][0], want: pos[i][1], r: rank(v)})), N = nv.map((v, i) => ({q: neg[i], r: rank(v)}));
let best = null;
for (let th = .80; th <= .92; th += .005) for (const gap of [0, .005, .01, .015, .02, .03]) {
  const ok = x => !GUARD.test(x.q) && !T.targets[x.r[0][1]].id.startsWith('ai:') && x.r[0][0] >= th && x.r[0][0] - x.r[1][0] >= gap;
  const hit = P.filter(x => ok(x) && T.targets[x.r[0][1]].id === x.want).length, wrong = P.filter(x => ok(x) && T.targets[x.r[0][1]].id !== x.want).length, fa = N.filter(ok).length;
  const score = hit - 3 * wrong - 4 * fa; // a wrong card costs a click; a held coding ask costs more
  if (!best || score > best.score) best = {th: +th.toFixed(3), gap, hit, wrong, fa, score}; }
console.log('best', JSON.stringify(best), `of ${P.length} pos, ${N.length} neg`);
const ok = x => !GUARD.test(x.q) && !T.targets[x.r[0][1]].id.startsWith('ai:') && x.r[0][0] >= best.th && x.r[0][0] - x.r[1][0] >= best.gap;
for (const x of P) console.log(ok(x) ? (T.targets[x.r[0][1]].id === x.want ? 'HIT ' : 'WRONG') : 'miss ', x.r[0][0].toFixed(3), x.q, '->', T.targets[x.r[0][1]].id, x.want === T.targets[x.r[0][1]].id ? '' : '(want ' + x.want + ')');
for (const x of N) console.log(ok(x) ? 'FALSE' : 'ok   ', x.r[0][0].toFixed(3), x.q, '->', T.targets[x.r[0][1]].id);
