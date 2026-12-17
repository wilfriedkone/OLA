/**
 * Serveur de DÉMONSTRATION (développement uniquement, jamais en production).
 * Une seule adresse pour tout voir :
 *   /            page d'accueil avec les liens et les accès de démonstration
 *   /pompiste/   app pompiste (version web)
 *   /client/     app client (version web)
 *   /sms         derniers SMS « envoyés » (les codes de connexion), lus dans le journal du serveur
 *   /v1, /health transmis au serveur OLA STATION
 *
 * Usage : node tools/demo/server.js <port> <port-du-serveur-api> <fichier-journal-api>
 * En conteneur (deploy/demo) : variables API_HOST, API_PORT, SMS_LOG_FILE et WEB_DIR
 * (dossier contenant pompiste/, client/ et admin/).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.argv[2] ?? process.env.PORT ?? 8080);
const API_HOST = process.env.API_HOST ?? '127.0.0.1';
const API_PORT = Number(process.argv[3] ?? process.env.API_PORT ?? 3000);
const API_LOG = process.argv[4] ?? process.env.SMS_LOG_FILE;
const ROOT = path.resolve(__dirname, '../..');
const WEB = process.env.WEB_DIR;
const APPS = WEB
  ? { '/pompiste/': path.join(WEB, 'pompiste'), '/client/': path.join(WEB, 'client'), '/admin/': path.join(WEB, 'admin') }
  : { '/pompiste/': path.join(ROOT, 'app_pompiste/build/web'), '/client/': path.join(ROOT, 'app_client/build/web'), '/admin/': path.join(ROOT, 'admin/out') };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm',
  '.png': 'image/png', '.otf': 'font/otf', '.ttf': 'font/ttf', '.css': 'text/css', '.ico': 'image/x-icon', '.symbols': 'text/plain' };

const page = (title, body) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:24px 16px;background:#F4F5F0;color:#13201A}main{max-width:520px;margin:auto}
h1{font-size:26px;margin:0 0 6px}a.app{display:block;padding:18px;margin:12px 0;border-radius:16px;background:#0B5D4B;color:#fff;text-decoration:none;font-weight:700;font-size:18px}
a.app.client{background:#F2A516;color:#13201A}.card{background:#fff;border-radius:14px;padding:14px 16px;margin:12px 0}code{font-size:16px;font-weight:700}
.sms{background:#fff;border-radius:12px;padding:12px 14px;margin:8px 0}.code{font-size:22px;font-weight:800;letter-spacing:2px;color:#0B5D4B}.muted{color:#4A5A52;font-size:14px}</style></head><body><main>${body}</main></body></html>`;

function home(res) {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(page('OLA STATION démo', `
<h1>OLA STATION · démonstration</h1><p class="muted">Station Ola Latrie de test. Prix, points et cadeaux d'exemple.</p>
<a class="app" href="/pompiste/">App pompiste →</a>
<div class="card"><b>Pompistes</b><br>Yao : code <code>104</code>, PIN <code>2580</code><br>Mariam : code <code>105</code>, PIN <code>3691</code></div>
<a class="app client" href="/client/">App client →</a>
<div class="card"><b>Clientes et clients de test</b> (code secret <code>4827</code>)<br>Awa : <code>07 08 45 12 12</code><br>Kouadio : <code>05 66 77 88 99</code><br>Ou inscrivez un nouveau numéro.</div>
<a class="app" style="background:#13201A" href="/admin/">Back-office du gérant →</a>
<div class="card"><b>Gérant</b> : <code>07 00 00 01 00</code>, mot de passe <code>Gerant-Latrie-2026</code></div>
<a class="app" style="background:#2B6CB0" href="/sms">Codes SMS reçus →</a>
<p class="muted">Les SMS ne partent pas encore pour de vrai : les codes de connexion s'affichent sur la page « Codes SMS ».</p>`));
}

function sms(res) {
  let lines = [];
  try {
    lines = fs.readFileSync(API_LOG, 'utf8').replace(/\x1b\[[0-9;]*m/g, '').split('\n').filter((l) => l.includes('[SMS]') || l.includes('SMS')).filter((l) => l.includes('→'));
  } catch {}
  const items = lines.slice(-15).reverse().map((l) => {
    const m = l.match(/→ (\+\d+) : (.*)$/);
    if (!m) return '';
    const code = m[2].match(/code est (\d{6})/);
    const local = m[1].replace(/^\+225/, '').replace(/(\d{2})(?=\d)/g, '$1 ');
    return `<div class="sms"><div class="muted">${local}</div>${code ? `<div class="code">${code[1]}</div>` : ''}<div>${m[2].replace(/</g, '&lt;')}</div></div>`;
  });
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(page('Codes SMS', `<p><a href="/">← Accueil</a></p><h1>Codes SMS reçus</h1><p class="muted">Les plus récents en haut. Rechargez la page après avoir demandé un code.</p>${items.join('') || '<p>Aucun SMS pour le moment.</p>'}`));
}

function proxy(req, res) {
  const up = http.request({ host: API_HOST, port: API_PORT, path: req.url, method: req.method, headers: req.headers }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers);
    r.pipe(res);
  });
  up.on('error', () => {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ code: 'SERVER_DOWN', message: 'Serveur OLA indisponible.' }));
  });
  req.pipe(up);
}

function serveApp(prefix, dir, req, res) {
  let rel = decodeURIComponent(req.url.split('?')[0].slice(prefix.length)) || 'index.html';
  let file = path.join(dir, rel);
  // Site statique Next.js : /passages/ → passages/index.html
  if (file.startsWith(dir) && fs.existsSync(file) && fs.statSync(file).isDirectory() && fs.existsSync(path.join(file, 'index.html'))) file = path.join(file, 'index.html');
  if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dir, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}

http.createServer((req, res) => {
  const url = req.url ?? '/';
  if (url.startsWith('/v1/') || url.startsWith('/health')) return proxy(req, res);
  if (url === '/' || url === '/index.html') return home(res);
  if (url.startsWith('/sms')) return sms(res);
  for (const [prefix, dir] of Object.entries(APPS)) {
    if (url === prefix.slice(0, -1)) { res.writeHead(302, { Location: prefix }); return res.end(); }
    if (url.startsWith(prefix)) return serveApp(prefix, dir, req, res);
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Page introuvable');
}).listen(PORT, () => console.log(`Démo OLA STATION : http://localhost:${PORT}/`));
