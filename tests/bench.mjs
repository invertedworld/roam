/* Serves the test bench, and has the page reload itself when a source file is saved: node tests/bench.mjs [port]
   HOST=0.0.0.0 lets other devices on the network open it. */
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { watch } from 'node:fs'; import { extname, join, normalize } from 'node:path';
const root = new URL('..', import.meta.url).pathname, port = +(process.argv[2] || 8142), host = process.env.HOST || '127.0.0.1', open = new Set();
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
http.createServer(async (q, r) => {
  const p = normalize(decodeURIComponent(q.url.split('?')[0])); if (p === '/changes') { r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); r.write(':\n\n'); open.add(r); q.on('close', () => open.delete(r)); return; } if (p === '/') { r.writeHead(302, { location: '/tests/bench.html' }); r.end(); return; }
  try { if (/(^|\/)\./.test(p)) throw 0; const b = await readFile(join(root, p)); r.writeHead(200, { 'content-type': T[extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(port, host, () => console.log(`The test bench is at http://localhost:${port}/`));
let t = 0; for (const d of ['js', 'tests']) watch(join(root, d), { recursive: true }, (_, f) => { if (!/\.(js|html)$/.test(f || '')) return; clearTimeout(t); t = setTimeout(() => { for (const r of open) r.write('data: changed\n\n'); }, 200); });
