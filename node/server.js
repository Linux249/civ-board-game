#!/usr/bin/env node
/* Eiland – Server zum Selbsthosten. Keine Abhängigkeiten, nur Node.js ab Version 18.
   Er liefert die Seite aus (index.html im selben Ordner) und hält die Online-Tische synchron.
   Was erlaubt ist (Namen, Plätze, mehrere Partien pro Person), entscheidet tische.js, gemeinsam mit dem Cloudflare-Worker.

     GET    /api/health                 Lebenszeichen ({ push: öffentlicher Schlüssel für Push-Nachrichten })
     POST   /api/me                     { name, pw }: anmelden, mit neu: true ein Konto anlegen; liefert { id, name, pw: ob es eins gibt, token }
     GET    /api/me                     wer bin ich, und an welchen Tischen sitze ich gerade
     DELETE /api/me                     abmelden; ein Name ohne Passwort wird dabei frei
     GET    /api/ruhm[/MONAT[/LÄNGE]]   Bestenliste: { n, top, ich, monate }; MONAT: JJJJ-MM oder alle, LÄNGE: 1 bis 3
     GET    /api/archiv[/KENNUNG]       eigene beendete Partien: { partien: [{ id, meta }] } oder eine davon: { meta, state }; DELETE nimmt sie aus dem eigenen Archiv
     GET    /api/tables                 aktuelle Spiele: offene Tische und laufende Partien (nur Kopfdaten)
     GET    /api/tables/CODE            ein Tisch: { meta, state }
     POST   /api/tables                 { x, n, frist, len }: Tisch eröffnen; len: Partielänge 1 bis 3; frist: Sekunden je Zug, 0 ohne Countdown
     POST   /api/tables/CODE/act        { t: 'join' | 'leave' | 'clan' | 'start' | 'takeover' | 'ki' | 'dissolve', … }
     PUT    /api/tables/CODE/state      { s, rev, by, round, over, ki, auto }: neuer Spielstand, nur wenn rev größer ist als der gespeicherte (ki, auto: siehe Bedenkzeit in tische.js)
     POST   /api/push[/aus|/gesehen]    Push-Nachrichten auf diesem Gerät an- und abschalten (siehe push.js)
     GET    /api/stream[?code=CODE]     Server-Sent Events: Spieleliste oder ein Tisch, bei jeder Änderung neu

   Zuschauen darf jeder. Alles andere braucht den Schlüssel aus der Anmeldung (Kopfzeile „Authorization: Bearer …“).
   Passwörter liegen nur gehasht in der Ablage (siehe tische.js). Namen aus der Zeit davor gelten in ihrem Browser weiter,
   bis dort ein Passwort festgelegt ist.

   Umgebungsvariablen: PORT (8080), DATA_DIR (./data), ALLOW_ORIGIN (leer; Adresse einer woanders
   gehosteten Seite, die diesen Server nutzen darf). */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
if (!globalThis.crypto) globalThis.crypto = require('crypto').webcrypto;      // Node 18
const Tische = require('./tische.js'), Push = require('./push.js');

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
let usersDirty = false, ruhmDirty = false, pushDirty = false;

// ---------- Speicherung: eine JSON-Datei je Tisch, dazu nutzer.json, ruhm.json und push.json ----------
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
const PUSH = path.join(DATA, 'push.json'), push = { geheim: {}, abos: {}, rufe: {} };      // Schlüssel, Geräte und vorgemerkte Nachrichten, siehe push.js
try { Object.assign(push, JSON.parse(fs.readFileSync(PUSH, 'utf8'))); } catch (e) { if (e.code !== 'ENOENT') console.error('push.json ist nicht lesbar, Geräte melden sich neu an:', e.message); }
const ARCHIV = path.join(DATA, 'archiv'), archiv = new Map();      // beendete Partien: id → { id, at, uids, meta }; der Spielstand bleibt in der Datei
fs.mkdirSync(ARCHIV, { recursive: true });
const archivDatei = id => path.join(ARCHIV, id + '.json'), liesArchiv = id => JSON.parse(fs.readFileSync(archivDatei(id), 'utf8'));
function schreibArchiv(e) { fs.writeFileSync(archivDatei(e.id) + '.tmp', JSON.stringify(e)); fs.renameSync(archivDatei(e.id) + '.tmp', archivDatei(e.id)); archiv.set(e.id, { id: e.id, at: e.at, uids: e.uids, meta: e.meta }); }
for (const f of fs.readdirSync(ARCHIV)) if (f.endsWith('.json')) try { const { id, at, uids, meta } = liesArchiv(f.slice(0, -5)); if (id === f.slice(0, -5) && Array.isArray(uids) && meta) archiv.set(id, { id, at, uids, meta }); } catch (e) { console.error('Archiv nicht lesbar:', f, e.message); }
function flush() {
  if (pushDirty) try { fs.writeFileSync(PUSH + '.tmp', JSON.stringify(push), { mode: 0o600 }); fs.renameSync(PUSH + '.tmp', PUSH); pushDirty = false; } catch (e) { console.error('Speichern fehlgeschlagen: push.json', e.message); }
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
  for (const code of Tische.raeume(db, now)) notify(code);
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
  archivVon: uid => [...archiv.values()].filter(e => e.uids.includes(uid)).sort((a, b) => b.at - a.at),
  archivEins(id, uid) { const e = archiv.get(id); return e && e.uids.includes(uid) ? liesArchiv(id) : null; },
  saveArchiv: schreibArchiv,
  dropArchiv(id, uid) {
    const e = archiv.get(id); if (!e) return;
    const uids = uid ? e.uids.filter(u => u !== uid) : [];
    if (uids.length) return schreibArchiv(Object.assign(liesArchiv(id), { uids }));
    archiv.delete(id); fs.rmSync(archivDatei(id), { force: true });
  },
  archivZahl: () => archiv.size,
  archivAlt: () => [...archiv.values()].reduce((a, b) => (b.at < a.at ? b : a)).id,
  geheim: k => push.geheim[k] || null, setzeGeheim(k, v) { push.geheim[k] = v; pushDirty = true; },
  abos: uid => Object.values(push.abos).filter(a => a.uid === uid), saveAbo(a) { push.abos[a.endpoint] = a; pushDirty = true; }, dropAbo(e) { delete push.abos[e]; pushDirty = true; },
  ruf: code => push.rufe[code] || null, rufe: () => Object.values(push.rufe), saveRuf(r) { push.rufe[r.code] = r; pushDirty = true; }, dropRuf(code) { delete push.rufe[code]; pushDirty = true; },
};

// ---------- Push-Nachrichten ----------
let laeutet = false;
setInterval(async () => {
  if (laeutet) return;
  laeutet = true;
  try { await Push.laeuten(db, Date.now()); } catch (e) { console.error('Push:', e); }
  laeutet = false;
}, 2000).unref();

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
  if (parts[0] === 'health') {
    let push; try { push = (await Push.schluessel(db)).pub; } catch (e) { console.error('Push:', e); }      // ohne Schlüssel läuft das Spiel normal, nur ohne Nachrichten
    return send(res, 200, { ok: true, name: 'eiland', push });
  }
  if (parts[0] === 'stream' && m === 'GET') {
    const code = url.searchParams.get('code');
    if (code && !CODE.test(code)) return send(res, 400, { error: 'eingabe' });
    return openStream(req, res, code || '*');
  }
  const body = m === 'POST' || m === 'PUT' ? await readBody(req) : null;
  const token = String(req.headers.authorization || '').replace(/^Bearer /, '');
  if (parts[0] === 'push') { const p = await Push.handle(db, { method: m, parts, body, token, now: Date.now() }); return send(res, p.status, p.body); }
  const r = await Tische.handle(db, { method: m, parts, body, token, now: Date.now() });
  if (r.table) { try { Push.pruefe(db, r.table, Date.now()); } catch (e) { console.error('Push:', e); } notify(r.table); }
  if (r.list) notify('*');
  return send(res, r.status, r.body);
}

const PAGE = path.join(__dirname, 'index.html');
// Was die Seite neben sich braucht, damit sie sich installieren lässt und Nachrichten anzeigt; erzeugt aus quellen/app
const APP = { 'sw.js': 'text/javascript; charset=utf-8', 'manifest.webmanifest': 'application/manifest+json; charset=utf-8', 'icon-180.png': 'image/png', 'icon-192.png': 'image/png', 'icon-512.png': 'image/png', 'badge.png': 'image/png' };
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
  const datei = url.pathname.split('/').pop();
  if (req.method === 'GET' && Object.hasOwn(APP, datei)) return fs.readFile(path.join(__dirname, 'app', datei), (err, buf) => { res.writeHead(err ? 404 : 200, { 'content-type': err ? 'text/plain' : APP[datei], 'cache-control': 'no-cache' }); res.end(err ? 'Nicht gefunden' : buf); });
  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Nicht gefunden');
}).listen(PORT, () => console.log(`Eiland läuft auf Port ${PORT}, Tische in ${DATA}`));
