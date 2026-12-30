/* Eiland auf Cloudflare: ein Worker liefert die Seite aus (statische Datei in ./public) und reicht
   alles unter /api/ an ein einziges Durable Object weiter. Dieses hält die Online-Tische in seiner
   eingebauten SQLite-Ablage und meldet Änderungen über WebSockets an alle verbundenen Geräte.

   Was erlaubt ist (Namen, Plätze, mehrere Partien pro Person), entscheidet tische.js, gemeinsam mit dem Node-Server.

     GET    /api/health                 Lebenszeichen ({ ws: true }: Änderungen kommen per WebSocket; push: öffentlicher Schlüssel für Push-Nachrichten; anbieter: eingerichtete Anmeldungen)
     POST   /api/me                     { name, pw }: anmelden, mit neu: true ein Konto anlegen; liefert { id, name, pw: ob es eins gibt, token }
     GET    /api/me                     wer bin ich, und an welchen Tischen sitze ich gerade
     POST   /api/me/extern              { verbinden | name, alt }: Anmeldung über Google oder GitHub einlösen (siehe anbieter.js); ohne Konto kommt { neu: true, art, vorschlag }
     *      /api/auth/…                 Anmeldung beim Anbieter, übernimmt Auth.js
     DELETE /api/me                     abmelden; ein Name ohne Passwort wird dabei frei
     GET    /api/ruhm[/MONAT[/LÄNGE]]   Bestenliste: { n, top, ich, monate }; MONAT: JJJJ-MM oder alle, LÄNGE: 1 bis 3
     GET    /api/archiv[/KENNUNG]       eigene beendete Partien: { partien: [{ id, meta }] } oder eine davon: { meta, state }; DELETE nimmt sie aus dem eigenen Archiv
     GET    /api/tables                 aktuelle Spiele: offene Tische und laufende Partien (nur Kopfdaten)
     GET    /api/tables/CODE            ein Tisch: { meta, state }
     POST   /api/tables                 { x, n, frist, len }: Tisch eröffnen; len: Partielänge 1 bis 3; frist: Sekunden je Zug, 0 ohne Countdown
     POST   /api/tables/CODE/act        { t: 'join' | 'leave' | 'clan' | 'start' | 'takeover' | 'ki' | 'dissolve', … }
     PUT    /api/tables/CODE/state      { s, rev, by, round, over, ki, auto }: neuer Spielstand, nur wenn rev größer ist als der gespeicherte (ki, auto: siehe Bedenkzeit in tische.js)
     POST   /api/push[/aus|/gesehen]    Push-Nachrichten auf diesem Gerät an- und abschalten (siehe push.js)
     GET    /api/stream[?code=CODE]     WebSocket: Spieleliste oder ein Tisch, bei jeder Änderung neu

   Zuschauen darf jeder. Alles andere braucht den Schlüssel aus der Anmeldung (Kopfzeile „Authorization: Bearer …“).
   Passwörter liegen nur gehasht in der Ablage (siehe tische.js). Namen aus der Zeit davor gelten in ihrem Browser weiter,
   bis dort ein Passwort festgelegt ist. */
import { DurableObject } from 'cloudflare:workers';
import Tische from './tische.js';
import Push from './push.js';
import { anbieter, anmelden, ausweis, eingeloest } from './anbieter.js';

const CODE = Tische.CODE, MAX_BODY = 600 * 1024;
const json = (status, body, extra) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return env.TABLES.get(env.TABLES.idFromName('eiland')).fetch(request);   // ein Objekt für alle Tische
    return env.ASSETS.fetch(request);
  },
};

export class Tables extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('DROP TABLE IF EXISTS tables');            // Tische aus der Zeit vor den Benutzernamen passen zu niemandem mehr
    this.sql.exec('CREATE TABLE IF NOT EXISTS tische (code TEXT PRIMARY KEY, meta TEXT NOT NULL, state TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, key TEXT NOT NULL UNIQUE, token TEXT NOT NULL UNIQUE, seen INTEGER NOT NULL)');
    const spalten = this.sql.exec('PRAGMA table_info(users)').toArray().map(c => c.name);
    for (const s of ['pw', 'google', 'github']) if (!spalten.includes(s)) this.sql.exec(`ALTER TABLE users ADD COLUMN ${s} TEXT`);      // Hash des Passworts, Kennung bei Google, Kennung bei GitHub; alles null: Name aus der Zeit vor den Passwörtern
    this.sql.exec('CREATE TABLE IF NOT EXISTS ruhm (id TEXT PRIMARY KEY, token TEXT, daten TEXT NOT NULL)');      // Bilanz je Person, siehe erfolge.js
    this.sql.exec('CREATE TABLE IF NOT EXISTS push_abos (endpoint TEXT PRIMARY KEY, uid TEXT NOT NULL, daten TEXT NOT NULL)');      // Geräte mit Push-Nachrichten, siehe push.js
    this.sql.exec('CREATE TABLE IF NOT EXISTS push_rufe (code TEXT PRIMARY KEY, daten TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS push_geheim (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS archiv (id TEXT PRIMARY KEY, at INTEGER NOT NULL, meta TEXT NOT NULL, state TEXT NOT NULL)');      // beendete Partien zum Nachschauen, siehe tische.js
    this.sql.exec('CREATE TABLE IF NOT EXISTS archiv_wer (uid TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY (uid, id))');
    this.sql.exec('CREATE INDEX IF NOT EXISTS archiv_id ON archiv_wer (id)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS archiv_at ON archiv (at)');
    // Lebenszeichen der Geräte beantwortet Cloudflare selbst, ohne das Objekt zu wecken.
    try { ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); } catch (_) {}
    const all = (q, ...a) => this.sql.exec(q, ...a).toArray(), one = (q, ...a) => all(q, ...a)[0] || null, bilanz = r => r && JSON.parse(r.daten), daten = bilanz;
    this.db = {
      metas: () => all('SELECT meta FROM tische').map(r => JSON.parse(r.meta)),
      table: code => { const r = one('SELECT meta, state FROM tische WHERE code = ?', code); return r && { meta: JSON.parse(r.meta), state: r.state ? JSON.parse(r.state) : null }; },
      saveTable: (code, meta, state) => { all('INSERT OR REPLACE INTO tische (code, meta, state) VALUES (?, ?, ?)', code, JSON.stringify(meta), state ? JSON.stringify(state) : null); },
      dropTable: code => { all('DELETE FROM tische WHERE code = ?', code); },
      userByToken: t => one('SELECT * FROM users WHERE token = ?', t),
      userByKey: k => one('SELECT * FROM users WHERE key = ?', k),
      userByExtern: (art, id) => (art === 'google' ? one('SELECT * FROM users WHERE google = ?', id) : one('SELECT * FROM users WHERE github = ?', id)),
      userCount: () => one('SELECT COUNT(*) AS n FROM users').n,
      users: () => all('SELECT * FROM users'),
      saveUser: u => { all('INSERT OR REPLACE INTO users (id, name, key, token, seen, pw, google, github) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', u.id, u.name, u.key, u.token, u.seen, u.pw || null, u.google || null, u.github || null); },
      dropUser: id => { all('DELETE FROM users WHERE id = ?', id); },
      user: id => one('SELECT * FROM users WHERE id = ?', id),
      ruhm: id => bilanz(one('SELECT daten FROM ruhm WHERE id = ?', id)),
      ruhmByToken: t => bilanz(one('SELECT daten FROM ruhm WHERE token = ?', t)),
      ruhmAlle: () => all('SELECT daten FROM ruhm').map(bilanz),
      saveRuhm: (b, token) => { if (token === undefined) all('UPDATE ruhm SET daten = ? WHERE id = ?', JSON.stringify(b), b.id); else all('INSERT OR REPLACE INTO ruhm (id, token, daten) VALUES (?, ?, ?)', b.id, token, JSON.stringify(b)); },
      dropRuhm: id => { all('DELETE FROM ruhm WHERE id = ?', id); },
      archivVon: uid => all('SELECT a.id, a.at, a.meta FROM archiv_wer w JOIN archiv a ON a.id = w.id WHERE w.uid = ? ORDER BY a.at DESC', uid).map(r => ({ id: r.id, at: r.at, meta: JSON.parse(r.meta) })),
      archivEins: (id, uid) => { const r = one('SELECT a.meta, a.state FROM archiv_wer w JOIN archiv a ON a.id = w.id WHERE w.uid = ? AND w.id = ?', uid, id); return r && { meta: JSON.parse(r.meta), state: JSON.parse(r.state) }; },
      saveArchiv: e => { all('INSERT OR REPLACE INTO archiv (id, at, meta, state) VALUES (?, ?, ?, ?)', e.id, e.at, JSON.stringify(e.meta), JSON.stringify(e.state)); for (const uid of e.uids) all('INSERT OR IGNORE INTO archiv_wer (uid, id) VALUES (?, ?)', uid, e.id); },
      dropArchiv: (id, uid) => { if (uid) all('DELETE FROM archiv_wer WHERE id = ? AND uid = ?', id, uid); else all('DELETE FROM archiv_wer WHERE id = ?', id); if (!one('SELECT 1 FROM archiv_wer WHERE id = ? LIMIT 1', id)) all('DELETE FROM archiv WHERE id = ?', id); },
      archivZahl: () => one('SELECT COUNT(*) AS n FROM archiv').n,
      archivAlt: () => one('SELECT id FROM archiv ORDER BY at LIMIT 1').id,
      geheim: k => { const r = one('SELECT v FROM push_geheim WHERE k = ?', k); return r && r.v; },
      setzeGeheim: (k, v) => { all('INSERT OR REPLACE INTO push_geheim (k, v) VALUES (?, ?)', k, v); },
      abos: uid => all('SELECT daten FROM push_abos WHERE uid = ?', uid).map(daten),
      saveAbo: a => { all('INSERT OR REPLACE INTO push_abos (endpoint, uid, daten) VALUES (?, ?, ?)', a.endpoint, a.uid, JSON.stringify(a)); },
      dropAbo: e => { all('DELETE FROM push_abos WHERE endpoint = ?', e); },
      ruf: code => daten(one('SELECT daten FROM push_rufe WHERE code = ?', code)),
      rufe: () => all('SELECT daten FROM push_rufe').map(daten),
      saveRuf: r => { all('INSERT OR REPLACE INTO push_rufe (code, daten) VALUES (?, ?)', r.code, JSON.stringify(r)); },
      dropRuf: code => { all('DELETE FROM push_rufe WHERE code = ?', code); },
    };
  }

  tableBody(code) { return JSON.stringify(Object.assign(this.db.table(code) || { meta: null, state: null }, { now: Date.now() })); }
  listBody() { return JSON.stringify({ tables: Tische.listOf(this.db.metas(), Date.now()) }); }
  send(tag, body) { for (const ws of this.ctx.getWebSockets(tag)) try { ws.send(body); } catch (_) {} }

  /** Stellt den Wecker auf die nächste fällige Push-Nachricht. */
  async wecken() { const at = Push.faellig(this.db); if (at != null) await this.ctx.storage.setAlarm(Math.max(at, Date.now() + 500)); }
  async alarm() { try { await Push.laeuten(this.db, Date.now()); } catch (e) { console.error('Push:', e); } await this.wecken(); }

  async fetch(request) {
    const url = new URL(request.url), parts = url.pathname.replace(/^\/api\//, '').split('/').filter(Boolean), method = request.method;
    if (parts[0] === 'health') {
      let push; try { push = (await Push.schluessel(this.db)).pub; } catch (e) { console.error('Push:', e); }      // ohne Schlüssel läuft das Spiel normal, nur ohne Nachrichten
      return json(200, { ok: true, name: 'eiland', ws: true, push, anbieter: anbieter(this.env) });
    }
    if (parts[0] === 'auth') return anmelden(request, this.env, this.db);
    if (parts[0] === 'stream') {
      const code = url.searchParams.get('code');
      if (code && !CODE.test(code)) return json(400, { error: 'eingabe' });
      if (request.headers.get('Upgrade') !== 'websocket') return json(426, { error: 'websocket' });
      const pair = new WebSocketPair(), client = pair[0], server = pair[1];
      this.ctx.acceptWebSocket(server, [code ? 't:' + code : 'list']);       // ruht mit, wenn das Objekt ruht
      server.send(code ? this.tableBody(code) : this.listBody());
      return new Response(null, { status: 101, webSocket: client });
    }
    const body = method === 'POST' || method === 'PUT' ? await readJson(request) : null;
    if (body === undefined) return json(400, { error: 'eingabe', text: 'Anfrage unlesbar oder zu groß.' });
    const token = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
    if (parts[0] === 'push') { const p = await Push.handle(this.db, { method, parts, body, token, now: Date.now() }); await this.wecken(); return json(p.status, p.body); }
    const extern = parts[0] === 'me' && parts[1] === 'extern' ? await ausweis(request, this.env, this.db) : null;
    const r = await Tische.handle(this.db, { method, parts, body, token, now: Date.now(), extern });
    if (r.table) try { Push.pruefe(this.db, r.table, Date.now()); await this.wecken(); } catch (e) { console.error('Push:', e); }
    if (r.table) this.send('t:' + r.table, this.tableBody(r.table));
    if (r.list) this.send('list', this.listBody());
    return json(r.status, r.body, extern && r.body.token ? { 'set-cookie': eingeloest(request) } : null);
  }

  webSocketMessage() {}                                   // die Geräte senden nur Lebenszeichen
  webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch (_) {} }
  webSocketError() {}
}

async function readJson(request) {
  try {
    const text = await request.text();
    return text.length > MAX_BODY ? undefined : JSON.parse(text || 'null');
  } catch (_) { return undefined; }
}
