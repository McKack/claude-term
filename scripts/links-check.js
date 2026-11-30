// Check the chat's address finder (urlsIn in ui/js/core.js): node scripts/links-check.js
const s = require('fs').readFileSync(require('path').join(__dirname, '../ui/js/core.js'), 'utf8'), A = require('assert');
const a = s.indexOf('const URL_RX'), f = new Function(s.slice(a, s.indexOf('function linkify')) + ';return urlsIn')();
const t = x => f(x).map(u => u[2]);
A.deepEqual(t('see https://a.no/x?y=1&z=2#q, and (http://b.no).'), ['https://a.no/x?y=1&z=2#q', 'http://b.no']);
A.deepEqual(t('https://en.wikipedia.org/wiki/A_(b) **https://c.no** [x](https://d.no)'), ['https://en.wikipedia.org/wiki/A_(b)', 'https://c.no', 'https://d.no']);
A.deepEqual(t('localhost:3000/a, 127.0.0.1:80 www.vg.no!'), ['http://localhost:3000/a', 'http://127.0.0.1:80', 'http://www.vg.no']);
A.deepEqual(t('https:// http://. localhost file.rs:30 {https://e.no}'), ['https://e.no']);
console.log('links ok');
