#!/usr/bin/env node
/* Eiland – Server zum Selbsthosten. Keine Abhängigkeiten, nur Node.js ab Version 18.
   Er liefert die Seite aus (index.html im selben Ordner) und hält die Online-Tische synchron.
   Was erlaubt ist (Namen, Plätze, eine Partie pro Person), entscheidet tische.js, gemeinsam mit dem Cloudflare-Worker.

     GET    /api/health                 Lebenszeichen
     POST   /api/me                     { name, pw }: anmelden, mit neu: true ein Konto anlegen; liefert { id, name, pw: ob es eins gibt, token }
     GET    /api/me                     wer bin ich, und an welchem Tisch sitze ich gerade
     DELETE /api/me                     abmelden; ein Name ohne Passwort wird dabei frei
     GET    /api/ruhm[/MONAT[/LÄNGE]]   Bestenliste: { n, top, ich, monate }; MONAT: JJJJ-MM oder alle, LÄNGE: 1 bis 3
     GET    /api/tables                 aktuelle Spiele: offene Tische und laufende Partien (nur Kopfdaten)
     GET    /api/tables/CODE            ein Tisch: { meta, state }
     POST   /api/tables                 { x, n, frist, len }: Tisch eröffnen; len: Partielänge 1 bis 3; frist: Sekunden je Zug, 0 ohne Countdown
     POST   /api/tables/CODE/act        { t: 'join' | 'leave' | 'clan' | 'start' | 'takeover' | 'ki' | 'dissolve', … }
     PUT    /api/tables/CODE/state      { s, rev, by, round, over, ki, auto }: neuer Spielstand, nur wenn rev größer ist als der gespeicherte (ki, auto: siehe Bedenkzeit in tische.js)
     GET    /api/stream[?code=CODE]     Server-Sent Events: Spieleliste oder ein Tisch, bei jeder Änderung neu

   Zuschauen darf jeder. Alles andere braucht den Schlüssel aus der Anmeldung (Kopfzeile „Authorization: Bearer …“).
   Passwörter liegen nur gehasht in der Ablage (siehe tische.js). Namen aus der Zeit davor gelten in ihrem Browser weiter,
   bis dort ein Passwort festgelegt ist.

   Umgebungsvariablen: PORT (8080), DATA_DIR (./data), ALLOW_ORIGIN (leer; Adresse einer woanders
   gehosteten Seite, die diesen Server nutzen darf). */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
if (!globalThis.crypto) globalThis.crypto = require('crypto').webcrypto;      // Node 18
const Tische = require('./tische.js');

const PORT = +process.env.PORT || 8080;
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const ORIGIN = process.env.ALLOW_ORIGIN || '';
const MAX_BODY = 600 * 1024, MAX_STREAMS = 4000;
const CODE = Tische.CODE;

const tables = new Map();          // code → { meta, state }
const streams = new Map();         // code oder '*' → Set(res)
const users = new Map();           // id → { id, name, key, token, seen, pw }
const byToken = new Map(), byKey = new Map();
const ruhm = new Map();            // id → { b: Bilanz (siehe erfolge.js), token }
const dirty = new Set();
let usersDirty = false, ruhmDirty = false;

// ---------- Speicherung: eine JSON-Datei je Tisch, dazu nutzer.json und ruhm.json ----------
fs.mkdirSync(DATA, { recursive: true });
for (const f of fs.readdirSync(DATA)) {
  const code = f.replace(/\.json$/, '');
  if (!f.endsWith('.json') || !CODE.test(code)) continue;
  try { const t = JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); if (t && t.meta && t.meta.code === code && Number.isInteger(t.meta.round)) tables.set(code, { meta: t.meta, state: t.state || null }); } catch (_) {}
}
const USERS = path.join(DATA, 'nutzer.json');
const addUser = u => { users.set(u.id, u); byToken.set(u.token, u); byKey.set(u.key, u); };
try { for (const u of JSON.parse(fs.readFileSync(USERS, 'utf8'))) addUser(u); } catch (_) {}
const RUHM = path.join(DATA, 'ruhm.json');
try { for (const r of JSON.parse(fs.readFileSync(RUHM, 'utf8'))) ruhm.set(r.b.id, r); } catch (e) { if (e.code !== 'ENOENT') { console.error('ruhm.json ist nicht lesbar und wird zur Seite gelegt:', e.message); try { fs.renameSync(RUHM, RUHM + '.defekt'); } catch (_) {} } }
function flush() {
  if (ruhmDirty) try { fs.writeFileSync(RUHM + '.tmp', JSON.stringify([...ruhm.values()]), { mode: 0o600 }); fs.renameSync(RUHM + '.tmp', RUHM); ruhmDirty = false; } catch (e) { console.error('Speichern fehlgeschlagen: ruhm.json', e.message); }
  if (usersDirty) try { fs.writeFileSync(USERS + '.tmp', JSON.stringify([...users.values()]), { mode: 0o600 }); fs.renameSync(USERS + '.tmp', USERS); usersDirty = false; } catch (e) { console.error('Speichern fehlgeschlagen: nutzer.json', e.message); }
  for (const code of dirty) {
    const file = path.join(DATA, code + '.json'), t = tables.get(code);
    try {
      if (!t) { fs.rmSync(file, { force: true }); continue; }
      fs.writeFileSync(file + '.tmp', JSON.stringify(t));
      fs.renameSync(file + '.tmp', file);        // nie eine halb geschriebene Datei hinterlassen
    } catch (e) { console.error('Speichern fehlgeschlagen:', code, e.message); }
  }
  dirty.clear();
}
setInterval(flush, 1500).unref();
function prune() {
  const now = Date.now();
  for (const [code, t] of tables) if (Tische.expired(t.meta, now)) { tables.delete(code); dirty.add(code); notify(code); }
  notify('*');
}
setInterval(prune, 6 * 3600e3).unref();
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { flush(); process.exit(0); });

// ---------- Ablage für tische.js ----------
const db = {
  metas: () => [...tables.values()].map(t => t.meta),
  table: code => tables.get(code) || null,
  saveTable(code, meta, state) { tables.set(code, { meta, state }); dirty.add(code); },
  dropTable(code) { tables.delete(code); dirty.add(code); },
  userByToken: t => byToken.get(t) || null, userByKey: k => byKey.get(k) || null, userCount: () => users.size, users: () => [...users.values()],
  saveUser(u) { addUser(u); usersDirty = true; },
  dropUser(id) { const u = users.get(id); if (!u) return; users.delete(id); byToken.delete(u.token); byKey.delete(u.key); usersDirty = true; },
  user: id => users.get(id) || null,
  ruhm: id => (ruhm.has(id) ? ruhm.get(id).b : null),
  ruhmByToken(t) { for (const r of ruhm.values()) if (r.token === t) return r.b; return null; },
  ruhmAlle: () => [...ruhm.values()].map(r => r.b),
  saveRuhm(b, token) { ruhm.set(b.id, { b, token: token === undefined && ruhm.has(b.id) ? ruhm.get(b.id).token : token }); ruhmDirty = true; },
  dropRuhm(id) { if (ruhm.delete(id)) ruhmDirty = true; },
};

// ---------- Server-Sent Events ----------
const listBody = () => ({ tables: Tische.listOf(db.metas(), Date.now()) });
const tableBody = code => { const t = tables.get(code); return { meta: t ? t.meta : null, state: t ? t.state : null, now: Date.now() }; };
function notify(key) {
  const set = streams.get(key);
  if (!set) return;
  const data = 'data: ' + JSON.stringify(key === '*' ? listBody() : tableBody(key)) + '\n\n';
  for (const res of set) res.write(data);
}
function openStream(req, res, key) {
  let total = 0; for (const s of streams.values()) total += s.size;
  if (total >= MAX_STREAMS) return send(res, 503, { error: 'Zu viele Verbindungen' });
  res.writeHead(200, { ...cors(), 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no' });
  res.write('retry: 2000\n\ndata: ' + JSON.stringify(key === '*' ? listBody() : tableBody(key)) + '\n\n');
  if (!streams.has(key)) streams.set(key, new Set());
  streams.get(key).add(res);
  const beat = setInterval(() => res.write(': ok\n\n'), 25000);       // hält die Verbindung durch Proxys offen
  req.on('close', () => { clearInterval(beat); const s = streams.get(key); if (s) { s.delete(res); if (!s.size) streams.delete(key); } });
}

// ---------- HTTP ----------
const cors = () => (ORIGIN ? { 'access-control-allow-origin': ORIGIN, 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS', 'access-control-allow-headers': 'content-type,authorization', vary: 'origin' } : {});
function send(res, status, body) {
  res.writeHead(status, { ...cors(), 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { reject(new Error('zu groß')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

async function api(req, res, url) {
  const parts = url.pathname.replace(/^.*\/api\//, '').split('/').filter(Boolean), m = req.method;
  if (m === 'OPTIONS') { res.writeHead(204, cors()); return res.end(); }
  if (parts[0] === 'health') return send(res, 200, { ok: true, name: 'eiland' });
  if (parts[0] === 'stream' && m === 'GET') {
    const code = url.searchParams.get('code');
    if (code && !CODE.test(code)) return send(res, 400, { error: 'eingabe' });
    return openStream(req, res, code || '*');
  }
  const body = m === 'POST' || m === 'PUT' ? await readBody(req) : null;
  const token = String(req.headers.authorization || '').replace(/^Bearer /, '');
  const r = await Tische.handle(db, { method: m, parts, body, token, now: Date.now() });
  if (r.table) notify(r.table);
  if (r.list) notify('*');
  return send(res, r.status, r.body);
}

const PAGE = path.join(__dirname, 'index.html');
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.includes('/api/')) return api(req, res, url).catch(e => { if (!res.headersSent) send(res, 400, { error: String(e.message || e) }); else res.end(); });
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html'))) {
    return fs.readFile(PAGE, (err, buf) => {
      if (err) { res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('index.html fehlt neben server.js'); }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
      res.end(buf);
    });
  }
  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Nicht gefunden');
}).listen(PORT, () => console.log(`Eiland läuft auf Port ${PORT}, Tische in ${DATA}`));
