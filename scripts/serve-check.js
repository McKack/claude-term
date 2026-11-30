// Check how a started local server is recognised (srvUrls, srvPort, SERVE_RX in ui/js/tasks.js): node scripts/serve-check.js
const s = require('fs').readFileSync(require('path').join(__dirname, '../ui/js/tasks.js'), 'utf8'), A = require('assert');
const {srvUrls, srvPort, SERVE_RX} = new Function(s.slice(s.indexOf('const SERVE_RX'), s.indexOf('const srvStart')) + ';return {srvUrls, srvPort, SERVE_RX}')();
A.deepEqual(srvUrls('  Local:   http://localhost:\x1b[1m5173\x1b[22m/'), ['http://localhost:5173/']);
A.deepEqual(srvUrls('Serving HTTP on :: port 8000 (http://[::]:8000/) ...'), ['http://localhost:8000/']);
A.deepEqual(srvUrls('* Running on http://127.0.0.1:5000. Network: http://192.168.1.4:5000/'), ['http://127.0.0.1:5000']);
A.deepEqual(srvUrls('open `localhost:3000/a?b=1`, or **http://0.0.0.0:80/x**'), ['http://localhost:3000/a?b=1', 'http://localhost:80/x']);
A.deepEqual(srvUrls('listening on localhost, file:30'), []);
for (const c of ['npm run dev', 'cd a && pnpm dev --port 4000', 'npx vite', 'python -m http.server 8931', 'python manage.py runserver', 'npx -y serve .', 'node server.js &', 'go run .', 'next dev']) A.ok(SERVE_RX.test(c), c);
for (const c of ['npm run build', 'npx vite build', 'cargo test', 'git status', 'npm install vite-plugin', 'npm test']) A.ok(!SERVE_RX.test(c), c);
A.equal(srvPort('python -m http.server 8931'), '8931');
A.equal(srvPort('next dev -p 4000'), '4000');
A.equal(srvPort('npm run dev'), undefined);
console.log('serve ok');
