// 在家裡網路提供看板圖片給 Kindle 下載：只回應 GET /dash.png，其他路徑一律 404。
// 用法：node src/serve.js [--port 8080] [--file out/dash.png]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const port = Number(arg('port', 8080));
const file = path.resolve(ROOT, arg('file', 'out/dash.png'));

http.createServer((req, res) => {
  const ok = (req.method === 'GET' || req.method === 'HEAD') && req.url.split('?')[0] === '/dash.png';
  if (!ok) { res.writeHead(404).end(); return; }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(503).end(); return; }
    res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': buf.length, 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : buf);
    console.log(new Date().toISOString(), req.socket.remoteAddress, req.method, req.url, buf.length);
  });
}).listen(port, () => console.log(`serving ${file} on :${port}/dash.png`));
