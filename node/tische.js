/* Erzeugt von quellen/build.py. Bitte nur quellen/src/erfolge.js und tische.js ändern. */
/* Eiland – Erfolge und Ruhm über mehrere Partien. Ohne DOM, ohne Speicher und ohne Regel-Engine: Alles wird aus dem
   Endstand einer Partie gelesen. Dieselbe Datei läuft in der Seite (Partien an diesem Gerät) und auf beiden Servern
   (Online-Partien); build.py setzt sie dort vor tische.js.

   Bilanz einer Person: { id, name, at, p: Partien, s: Siege, g: dabei besiegte Gegner, k: erfüllte Siegkarten,
     serie, lang: längste Siegesserie, clans: { clan: [Partien, Siege] }, max: { erfolg: Bestwert }, erf: { erfolg: Zeitpunkt },
     teil: { 'JJJJ-MM': { länge: [p, s, g, k] } }, dieselben Zahlen je Monat und Partielänge (1 kurz, 2 normal, 3 lang, 0 unbekannt) }
   Der Ruhm wird immer aus der Bilanz berechnet und nie gespeichert, die Formel lässt sich also später ändern. */
const EilandRuhm = (() => {
'use strict';
const CLANS = ['morgenflut', 'hainbund', 'erzsippe', 'kornmark', 'sturmwacht', 'sternleser'];
const VERLAUF = { felder: 0, staedte: 1, wunder: 3, sieg: 4 };      // Plätze in g.stat.rows, siehe EilandStat.KEYS
const ja = b => (b ? 1 : 0);
/* wert(f, b) liefert den Stand nach einer Partie (f: Fakten der Partie, b: Bilanz einschließlich dieser Partie).
   Erreicht er das Ziel, ist der Erfolg geschafft. „laufend“ zählt über mehrere Partien, sonst gilt der beste Wert einer Partie. */
const ERFOLGE = [
  { id: 'lehre', name: 'Angelandet', text: 'Schließe die Einführung ab und spiele danach eine Partie zu Ende.', ic: 'v-feld', ziel: 1, geraet: true, wert: f => ja(f.lehre) },
  { id: 'sieg1', name: 'Erste Krone', text: 'Gewinne eine Partie.', ic: 'v-krone', ziel: 1, laufend: true, wert: (f, b) => b.s },
  { id: 'sieg10', name: 'Zehn Kronen', text: 'Gewinne zehn Partien.', ic: 'v-krone', ziel: 10, laufend: true, wert: (f, b) => b.s },
  { id: 'serie3', name: 'Rückenwind', text: 'Gewinne drei Partien in Folge.', ic: 'v-welle', ziel: 3, laufend: true, wert: (f, b) => b.lang },
  { id: 'treu10', name: 'Inselkundig', text: 'Spiele zehn Partien zu Ende.', ic: 'v-fest', ziel: 10, laufend: true, wert: (f, b) => b.p },
  { id: 'clans6', name: 'Sechs Banner', text: 'Gewinne mit jedem der sechs Clans.', ic: 'v-sieg', ziel: 6, laufend: true, wert: (f, b) => CLANS.filter(c => b.clans[c] && b.clans[c][1] > 0).length },
  { id: 'runde4', name: 'Voller Tisch', text: 'Gewinne gegen mindestens drei Gegner.', ic: 'v-buendnis', ziel: 1, wert: f => ja(f.sieg && f.gegner >= 3) },
  { id: 'schwer', name: 'Schachmatt', text: 'Besiege einen schweren KI-Gegner.', ic: 'v-kampf', ziel: 1, geraet: true, wert: f => ja(f.sieg && f.schwer) },
  { id: 'blitz', name: 'Sturmschritt', text: 'Gewinne in höchstens 14 Runden. Kurze Partien zählen nicht.', ic: 'v-schritt', ziel: 1, wert: f => ja(f.sieg && !f.kurz && f.runden <= 14) },
  { id: 'knapp', name: 'Um Haaresbreite', text: 'Gewinne, während einem Gegner nur noch eine Siegkarte fehlt.', ic: 'v-sieg', ziel: 1, wert: f => ja(f.sieg && f.knapp) },
  { id: 'aufholen', name: 'Aufholjagd', text: 'Gewinne, obwohl du zur Halbzeit bei den Siegkarten hinten lagst.', ic: 'u-vor', ziel: 1, wert: f => ja(f.sieg && f.hinten) },
  { id: 'alle5', name: 'Fünf von fünf', text: 'Erfülle in Neuland alle fünf Siegkarten.', ic: 'v-sieg', ziel: 5, wert: f => (f.x ? f.karten : 0) },
  { id: 'frieden', name: 'Ohne Klinge', text: 'Gewinne, ohne ein einziges Mal anzugreifen.', ic: 'v-buendnis', ziel: 1, wert: f => ja(f.sieg && f.chronik && !f.angriffe) },
  { id: 'reich30', name: 'Weites Land', text: 'Besitze am Ende 30 Felder.', ic: 'v-feld', ziel: 30, wert: f => f.felder },
  { id: 'stadt6', name: 'Städtebund', text: 'Besitze am Ende 6 Städte.', ic: 'v-stadt', ziel: 6, wert: f => f.staedte },
  { id: 'wunder4', name: 'Wunderwerk', text: 'Besitze am Ende 4 Weltwunder.', ic: 'v-wunder', ziel: 4, wert: f => f.wunder },
  { id: 'wissen40', name: 'Sternenklar', text: 'Rücke in einer Partie 40 Schritte auf der Wissensscheibe vor.', ic: 'v-wissen', ziel: 40, wert: f => f.wissen },
  { id: 'jagd5', name: 'Plünderschreck', text: 'Vertreibe in einer Partie 5 Plünderer.', ic: 'p-barb', ziel: 5, wert: f => f.jagd },
  { id: 'klinge7', name: 'Klingensturm', text: 'Gewinne in einer Partie 7 Angriffe.', ic: 'v-kampf', ziel: 7, wert: f => f.gewonnen },
  { id: 'wall5', name: 'Felsenfest', text: 'Wehre in einer Partie 5 Angriffe ab.', ic: 'v-schutz', ziel: 5, wert: f => f.abgewehrt },
  { id: 'nebel3', name: 'Nebelspäher', text: 'Entdecke in einer Partie 3 Gebiete im Nebel.', ic: 'v-nebel', ziel: 3, wert: f => f.entdeckt },
  { id: 'glueck', name: 'Glückskind', text: 'Würfle im Schnitt mindestens 4,5 bei 6 oder mehr Würfen.', ic: 'v-wuerfel', ziel: 1, wert: f => ja(f.wuerfe >= 6 && f.schnitt >= 4.5) },
  { id: 'pech', name: 'Jetzt erst recht', text: 'Gewinne mit einem Würfelschnitt unter 3 bei 6 oder mehr Würfen.', ic: 'v-wuerfel', ziel: 1, wert: f => ja(f.sieg && f.wuerfe >= 6 && f.schnitt < 3) },
];
const NACH = Object.fromEntries(ERFOLGE.map(e => [e.id, e]));

const zahl = (v, hi = 1e6) => (Number.isInteger(v) && v >= 0 ? Math.min(v, hi) : 0);
const zeit = v => (Number.isFinite(v) && v > 0 ? v : 0);
const obj = v => (v && typeof v === 'object' ? v : {});

// ---------- Monate und Partielängen ----------
const FELDER = ['p', 's', 'g', 'k'], MONAT = /^20\d\d-(0[1-9]|1[0-2])$/;
const uhrzeit = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit' });
/** Der Monat zu einem Zeitpunkt, für alle nach deutscher Zeit: 'JJJJ-MM'. */
function monat(at) { const t = Object.fromEntries(uhrzeit.formatToParts(at).map(x => [x.type, x.value])); return `${t.year}-${t.month}`; }
/* Bis hierher gab es nur Partien normaler Länge. Und alle Bilanzen ohne „teil“ begannen im Dezember 2026. */
const LAENGEN_AB = Date.parse('2026-12-28T20:11:46Z'), ERSTER = '2026-12';
/** Ordnet eine Bilanz ohne „teil“ ein, so weit es sicher ist; andere: schon bekannte Anteile [länge, [p, s, g, k]], der Rest ist dann normal. */
function altesTeil(o, andere) {
  const sum = FELDER.map(k => zahl(o[k])), at = zeit(o.at);
  if (!sum[0] || monat(at) !== ERSTER) return {};
  const m = {};
  for (const [len, w] of andere || []) { const a = m[len] || (m[len] = [0, 0, 0, 0]); w.forEach((x, i) => { x = Math.min(x, sum[i]); a[i] += x; sum[i] -= x; }); }
  if (sum[0]) m[andere || at < LAENGEN_AB ? 2 : 0] = sum;
  return { [ERSTER]: m };
}
function teile(o) {
  if (!o.teil) return altesTeil(o);
  const t = {};
  for (const m of Object.keys(obj(o.teil)).filter(k => MONAT.test(k)).sort().slice(-240)) for (const len of [0, 1, 2, 3]) {
    const w = obj(o.teil[m])[len];
    if (Array.isArray(w) && zahl(w[0])) (t[m] || (t[m] = {}))[len] = FELDER.map((_, i) => zahl(w[i]));
  }
  return t;
}
/** Die Zahlen { p, s, g, k } für einen Monat und eine Länge; ohne Angabe über alle. */
function sicht(b, mon, len) {
  if (!mon && !len) return { p: b.p, s: b.s, g: b.g, k: b.k };
  const r = { p: 0, s: 0, g: 0, k: 0 };
  for (const m of mon ? [mon] : Object.keys(b.teil)) for (const l of len ? [len] : [0, 1, 2, 3]) { const w = obj(b.teil[m])[l]; if (w) FELDER.forEach((k, i) => { r[k] += w[i]; }); }
  return r;
}
/** Alle Monate, in denen jemand gespielt hat, dazu der laufende; der neueste zuerst. */
const monate = (list, now) => [...new Set([monat(now), ...list.flatMap(b => Object.keys(b.teil))])].sort().reverse();
/** Bringt eine Bilanz aus Speicher oder Netz in eine verlässliche Form; eine fehlende ergibt eine leere. */
function bilanz(o, id, name) {
  o = obj(o);
  const b = { id: String(id != null ? id : o.id || '').slice(0, 80), name: String(name != null ? name : o.name || '').slice(0, 18), at: zeit(o.at), clans: {}, max: {}, erf: {}, teil: teile(o) };
  for (const k of ['p', 's', 'g', 'k', 'serie', 'lang']) b[k] = zahl(o[k]);
  for (const c of CLANS) { const v = obj(o.clans)[c]; if (Array.isArray(v)) b.clans[c] = [zahl(v[0]), zahl(v[1])]; }
  for (const e of ERFOLGE) { const m = zahl(obj(o.max)[e.id]), t = zeit(obj(o.erf)[e.id]); if (m) b.max[e.id] = m; if (t) b.erf[e.id] = t; }
  return b;
}
/** 3 Ruhm je besiegtem Gegner, dazu 1 je erfüllter Siegkarte. Gilt für eine Bilanz wie für eine sicht(). */
const ruhm = b => 3 * b.g + b.k;
/** Rangliste für einen Monat und eine Länge: nur wer dort gespielt hat, die Besten zuerst. */
const ordnen = (list, mon, len) => list.map(b => [b, sicht(b, mon, len)]).filter(([, x]) => x.p > 0 || (!mon && !len)).sort(([a, x], [b, y]) => ruhm(y) - ruhm(x) || y.s - x.s || x.p - y.p || a.at - b.at).map(([b]) => b);

/** Ist das ein lesbarer Endstand? */
function zuEnde(g) {
  return !!g && g.phase === 'over' && Array.isArray(g.players) && g.players.length >= 2 && g.players.length <= 5 && g.players.every(p => p && typeof p === 'object') && Number.isInteger(g.winner) && g.winner >= 0 && g.winner < g.players.length;
}
/** Liest aus dem Endstand, was Platz i geleistet hat. gegner: wie viele andere mitgespielt haben. */
function fakten(g, i, gegner) {
  const p = g.players[i], karten = q => (Array.isArray(q.done) ? q.done.slice(0, 5).filter(Boolean).length : 0), need = g.x === true ? 4 : 3;
  const st = obj(g.stat), q = obj(Array.isArray(st.p) && st.p[i]), rows = (Array.isArray(st.rows) ? st.rows : []).filter(r => r && Array.isArray(r.v) && Array.isArray(r.v[i]));
  const last = rows.length ? rows[rows.length - 1].v[i] : [], mid = rows.length > 3 ? rows[rows.length >> 1].v : null, wuerfe = zahl(q.rolls);
  return {
    clan: CLANS.includes(p.clan) ? p.clan : CLANS[0], sieg: g.winner === i, gegner, x: g.x === true, kurz: g.len === 1, len: [1, 2, 3].includes(g.len) ? g.len : 2, runden: zahl(g.round, 9999), karten: karten(p), schwer: false, lehre: false,      // die letzten beiden trägt nur die Seite nach
    knapp: g.players.some((o, j) => j !== i && karten(o) >= need - 1),
    hinten: !!mid && mid.some((v, j) => j !== i && Array.isArray(v) && zahl(v[VERLAUF.sieg]) > zahl(mid[i][VERLAUF.sieg])),
    chronik: rows.length > 0 && st.from === 1, angriffe: zahl(q.won) + zahl(q.lost), gewonnen: zahl(q.won, 9999), abgewehrt: zahl(q.held, 9999),
    felder: zahl(last[VERLAUF.felder], 999), staedte: zahl(last[VERLAUF.staedte], 99), wunder: zahl(last[VERLAUF.wunder], 99), wissen: zahl(q.steps, 9999),
    jagd: zahl(p.kills, 999), entdeckt: zahl(p.explored, 99), wuerfe, schnitt: wuerfe ? zahl(q.dice) / wuerfe : 0,
  };
}
/** Trägt eine Partie in die Bilanz ein. Liefert den Ruhm dieser Partie und die neuen Erfolge. */
function verbuche(b, f, now, geraet) {
  const vorher = ruhm(b), c = b.clans[f.clan] || (b.clans[f.clan] = [0, 0]), neu = [];
  const mon = monat(now), t = b.teil[mon] || (b.teil[mon] = {}), w = t[f.len] || (t[f.len] = [0, 0, 0, 0]);
  [1, ja(f.sieg), f.sieg ? f.gegner : 0, f.karten].forEach((x, i) => { w[i] += x; });
  b.at = now; b.p++; b.k += f.karten; c[0]++;
  if (f.sieg) { b.s++; b.g += f.gegner; c[1]++; b.serie++; b.lang = Math.max(b.lang, b.serie); } else b.serie = 0;
  for (const e of ERFOLGE) {
    if (e.geraet && !geraet) continue;
    const w = Math.min(e.ziel, e.wert(f, b));
    if (w > (b.max[e.id] || 0)) b.max[e.id] = w;
    if (w >= e.ziel && !b.erf[e.id]) { b.erf[e.id] = now; neu.push(e.id); }
  }
  return { plus: ruhm(b) - vorher, neu };
}
/** Prüft ein Ergebnis je Platz, wie es am Tisch hängt: [{ seat, plus, neu }]. */
const ergebnis = a => (Array.isArray(a) ? a : []).slice(0, 5).filter(r => r && Number.isInteger(r.seat) && r.seat >= 0 && r.seat < 5).map(r => ({ seat: r.seat, plus: zahl(r.plus, 999), neu: (Array.isArray(r.neu) ? r.neu : []).filter(id => typeof id === 'string' && Object.hasOwn(NACH, id)).slice(0, ERFOLGE.length) }));

return { ERFOLGE, NACH, MONAT, bilanz, altesTeil, ruhm, sicht, monat, monate, ordnen, zuEnde, fakten, verbuche, ergebnis };
})();
/* Eiland – Tischregeln: Anmeldung mit Benutzername und Passwort oder über Google und GitHub, Plätze, mehrere Partien pro Person.
   Ohne DOM und ohne Speicher. Dieselbe Datei läuft im Cloudflare-Worker, im Node-Server und in der Seite
   (dort für die Claude-Ablage). build.py kopiert sie an alle drei Stellen; geändert wird nur diese hier.
   Davor steht immer erfolge.js (EilandRuhm): Endet eine Partie, trägt handle() sie in die Bestenliste ein.

   Tisch (meta): { v, code, host, x, n, seats: [{uid, name, clan, ki?} | null], status: 'lobby' | 'play' | 'over', round, rev, at,
                   dran: Platz, auf den die Partie gerade wartet, null oder fehlend: keiner,
                   frist: Sekunden Bedenkzeit je Zug, 0 oder fehlend: ohne Countdown; uhr: siehe „Bedenkzeit“,
                   len: Partielänge 1 kurz, 2 normal (auch fehlend), 3 lang; wirkt nur auf die Siegziele,
                   form: Inselform, fehlt bei der gewohnten Insel; sturm: true, wenn alle gemeinsam gegen die Plünderer spielen, szene: krone oder vulkan,
                   ruhm: nach dem Ende [{ seat, plus, neu }], was die Partie jedem gebracht hat }
   Ein KI-Gegner sitzt mit uid KI und seiner Stufe ki (1 leicht, 2 normal, 3 schwer) am Tisch; seine Züge rechnen die Geräte der Mitspieler.
   Verlässt jemand eine laufende Partie, bleibt der Platz mit uid FREI stehen und kann neu besetzt werden. */
const EilandTische = (() => {
'use strict';
const CODE = /^[A-Z2-9]{4,6}$/, FREI = '-', KI = 'ki';
const CLANS = ['morgenflut', 'hainbund', 'erzsippe', 'kornmark', 'sturmwacht', 'sternleser'];
const FORMEN = ['insel', 'inseln', 'lagune', 'fjorde'];
const SZENEN = Object.assign(Object.create(null), { krone: { x: true }, vulkan: {} });      // wie in engine.js; x: nur mit Neuland
const R = EilandRuhm;
const MAX_STATE = 400000, MAX_TABLES = 500, MAX_USERS = 5000, LIST = 100, MAX_PARTIEN = 10, MAX_RUHM = 2000, TOP = 50, MAX_ARCHIV = 500, MAX_ARCHIV_ALLE = 20000;      // MAX_ARCHIV: aufgehobene Partien je Person
const H = 36e5, DAY = 24 * H, NAME_IDLE = 7 * DAY, KONTO_IDLE = 365 * DAY;      // Namen ohne Passwort stammen aus der Zeit davor und verfallen; Konten nur, wenn der Platz ausgeht
const TTL = { lobby: DAY, over: 2 * DAY, play: 30 * DAY };

const HTTP = { name: 409, konto: 404, passwort: 403, warten: 429, partie: 409, voll: 409, stand: 409, anmelden: 401, extern: 403, verbunden: 409, verboten: 403, weg: 404, viele: 507 };
function fail(code, text, extra) { throw Object.assign(new Error(text), { code, extra }); }
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const copy = o => JSON.parse(JSON.stringify(o));
function random(n, abc) { return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(n)), b => abc[b % abc.length]).join(''); }   // abc hat 16 oder 32 Zeichen, daher ohne Schieflage
const newCode = () => random(4, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');

// ---------- Namen ----------
function cleanName(raw) {
  const name = String(raw == null ? '' : raw).normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._'-]{1,17}$/u.test(name) || name.length > 18) fail('eingabe', 'Der Name braucht 2 bis 18 Zeichen: Buchstaben, Ziffern, Leerzeichen, Punkt oder Strich.');
  return name;
}
const nameKey = name => name.toLowerCase();

// ---------- Google und GitHub ----------
/* Ein Konto (u) trägt je Anbieter dessen Kennung: u.google, u.github. Wer sich dort angemeldet hat, stellt der Server fest (extern: { art, id, vorschlag }). */
const ANBIETER = { google: 'Google', github: 'GitHub' };
/** Ob ein Name fest jemandem gehört. Sonst stammt er aus der Zeit vor den Passwörtern und kann verfallen. */
const fest = u => !!(u.pw || u.google || u.github);

// ---------- Passwörter ----------
/* Gespeichert wird nie das Passwort, nur „pbkdf2$Runden$Salz$Hash“. Mehr als 100000 Runden lässt die Cloudflare-Laufzeit nicht zu. */
const RUNDEN = 100000, HEX = '0123456789abcdef';
const cleanPw = raw => (typeof raw === 'string' && raw.length <= 200 ? raw.normalize('NFKC') : '');
async function hashPw(pw, salz, runden) {
  const enc = new TextEncoder(), c = globalThis.crypto.subtle, key = await c.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await c.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salz), iterations: runden }, key, 256);
  return `pbkdf2$${runden}$${salz}$${Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('')}`;
}
async function okPw(pw, soll) {
  const t = soll.split('$'), ist = await hashPw(pw, t[2], +t[1]);
  let d = ist.length ^ soll.length; for (let i = 0; i < soll.length; i++) d |= ist.charCodeAt(i) ^ soll.charCodeAt(i);      // vergleicht immer alles, damit die Dauer nichts verrät
  return d === 0;
}
// Wer raten will, wird je Name gebremst: nach 8 Fehlversuchen eine Minute Pause.
const fehl = new Map();
function bremse(key, now) {
  const f = fehl.get(key);
  if (f && now - f.at > 6e4) fehl.delete(key);
  else if (f && f.n >= 8) fail('warten', 'Zu viele Fehlversuche. Bitte warte eine Minute.');
}
function fehlversuch(key, now) {
  if (fehl.size > 2000) for (const [k, f] of fehl) if (now - f.at > 6e4) fehl.delete(k);
  const f = fehl.get(key); fehl.set(key, { n: (f ? f.n : 0) + 1, at: now });
}
/** Rechnet vorab, was dauert. route() läuft danach in einem Stück und prüft, dass sich das Konto inzwischen nicht geändert hat. */
async function vorab(db, { method, parts, body, now }) {
  if (parts[0] !== 'me' || parts[1] || method !== 'POST' || !isObj(body)) return null;
  const key = nameKey(cleanName(body.name)), pw = cleanPw(body.pw);
  if (body.neu === true) {
    if (pw.length < 6) fail('eingabe', 'Das Passwort braucht mindestens 6 Zeichen.');
    return { hash: await hashPw(pw, random(32, HEX), RUNDEN) };
  }
  const u = db.userByKey(key);
  if (!u || !u.pw) return null;
  bremse(key, now); fehlversuch(key, now);                 // zählt zuerst als Fehlversuch, damit gleichzeitige Anfragen nicht an der Bremse vorbeikommen
  const ok = await okPw(pw, u.pw);
  if (ok) fehl.delete(key);
  return { soll: u.pw, ok };
}

// ---------- Plätze ----------
const sits = (m, uid) => m.seats.some(s => s && s.uid === uid);
/** Alle Tische, an denen jemand gerade sitzt (wartend oder in laufender Partie). */
const ownTables = (metas, uid) => (uid ? metas.filter(m => m.status !== 'over' && sits(m, uid)) : []);
/** Die Obergrenze hält Platz für andere frei, denn auch die Zahl aller Tische ist begrenzt. */
function assertFree(metas, user, except) {
  if (ownTables(metas.filter(m => m.code !== except), user.id).length >= MAX_PARTIEN) fail('partie', `Du sitzt schon an ${MAX_PARTIEN} Tischen, mehr geht nicht gleichzeitig. Beende oder verlasse zuerst eine Partie.`);
}
const expired = (m, now) => now - (Number(m.at) || 0) > (TTL[m.status] || TTL.play);

function create(code, opt, user, now) {
  const x = !!opt && opt.x === true, n = opt && opt.n, frist = (opt && opt.frist) || 0, len = (opt && opt.len) || 2, form = (opt && opt.form) || 'insel', szene = (opt && opt.szene) || null;
  if (!Number.isInteger(n) || n < 2 || n > (x ? 5 : 4)) fail('eingabe', 'Diese Platzzahl gibt es nicht.');
  if (frist && !FRISTEN.includes(frist)) fail('eingabe', 'Diese Bedenkzeit gibt es nicht.');
  if (![1, 2, 3].includes(len)) fail('eingabe', 'Diese Partielänge gibt es nicht.');
  if (!FORMEN.includes(form)) fail('eingabe', 'Diese Inselform gibt es nicht.');
  if (szene && (!SZENEN[szene] || opt.sturm === true)) fail('eingabe', 'Dieses Szenario gibt es nicht.');
  if (szene && SZENEN[szene].x && !x) fail('eingabe', 'Dieses Szenario braucht Neuland.');
  const seats = Array(n).fill(null);
  seats[0] = { uid: user.id, name: user.name, clan: CLANS[0] };
  return { v: 1, code, host: user.id, x, n, seats, status: 'lobby', round: 0, rev: 0, at: now, frist, len, ...(form !== 'insel' ? { form } : {}), ...(opt && opt.sturm === true ? { sturm: true } : {}), ...(szene ? { szene } : {}) };
}

// ---------- Bedenkzeit ----------
/* uhr: { zug: 'Runde:Platz', wer: Platz, der handeln muss, eigen: ob es sein eigener Zug ist, bis: Ablauf (Serverzeit), rest: was dem Zug nach einer
          Rückfrage an andere bleibt, ki: wie oft die KI schon eingesprungen ist, fuer: für welchen Platz zuletzt }
   Ein Zug hat eine Frist, egal aus wie vielen Schritten er besteht. Muss zwischendurch jemand anderes antworten (Verteidigung, Marker, Regierungsform),
   bekommt er höchstens eine Minute, und die Uhr des Zugs steht so lange.
   Läuft sie ab, spielt irgendein Gerät am Tisch mit der KI weiter und schickt das Ergebnis mit auto: true. Der Server braucht dafür keine Regeln, er prüft
   nur die Zeit. Sitzt niemand vor dem Tisch, geschieht das, sobald wieder jemand mit Platz kommt; die nächste Frist beginnt erst dann. */
const FRISTEN = [120, 300, 600], RUECKFRAGE = 6e4, MIN_REST = 15000;
/** Wer laut Spielstand handeln muss; entspricht actor() in engine.js, das es auf den Servern nicht gibt. */
function amZug(text) {
  let g = null; try { g = JSON.parse(text); } catch (_) {}
  if (!isObj(g) || !Number.isInteger(g.turn) || g.phase === 'over') return null;
  const q = Array.isArray(g.queue) && g.queue[0], c = g.res && g.res.combat;
  const wer = ['token', 'upgrade', 'gov', 'sage'].includes(g.phase) ? q && q.pid : g.phase === 'resolve' && c && c.stage === 'def' ? c.def : g.turn;
  return Number.isInteger(wer) ? { zug: g.round + ':' + g.turn, wer, eigen: wer === g.turn && g.cont !== 'afterEvent' } : null;
}
const dauer = (m, eigen) => (eigen ? m.frist * 1000 : Math.min(RUECKFRAGE, m.frist * 1000));
/** Hält nach einem neuen Spielstand fest, wer dran ist, und stellt die Uhr. Liefert, ob sich an ihr etwas geändert hat. */
function stelle(m, text, now, auto) {
  const z = amZug(text); m.dran = z ? z.wer : null;
  if (!m.frist) return false;
  const u = m.uhr || null, ki = (u ? u.ki : 0) + (auto ? 1 : 0), fuer = auto ? u.wer : u ? u.fuer : null;
  if (!z) { m.uhr = null; return !!u; }
  if (u && !auto && u.zug === z.zug && u.wer === z.wer && u.eigen === z.eigen) return false;
  const gleich = u && u.zug === z.zug, uebrig = !gleich ? null : u.eigen ? (auto ? 0 : Math.max(MIN_REST, u.bis - now)) : u.rest;      // wessen Zug abgelaufen ist, für den spielt die KI ihn auch nach einer Rückfrage zu Ende
  m.uhr = Object.assign({}, z, { bis: now + (z.eigen && uebrig != null ? uebrig : dauer(m, z.eigen)), rest: z.eigen ? null : uebrig, ki, fuer });
  return true;
}
/** Der Platz, auf den gewartet wird, wechselt den Besitzer: Wer einsteigt, bekommt die volle Zeit; auf einen leeren Platz wartet niemand lange. */
function platzwechsel(m, alt, now) {
  const u = m.uhr, s = u && m.seats[u.wer], o = u && alt.seats[u.wer];
  if (!s || !o || s.uid === o.uid) return;
  u.bis = s.uid === FREI ? Math.min(u.bis, now + RUECKFRAGE) : now + dauer(m, u.eigen);
}
/** Führt eine Tisch-Aktion aus. Liefert den neuen Tisch, oder null, wenn er sich damit auflöst. */
function act(meta, a, user, now) {
  const m = copy(meta), i = a && a.seat, host = m.host === user.id;
  switch (a && a.t) {
    case 'join': {
      if (sits(m, user.id)) return m;
      if (m.status === 'over') fail('stand', 'Diese Partie ist schon zu Ende.');
      const open = s => (m.status === 'lobby' ? !s : !!s && s.uid === FREI);
      const k = Number.isInteger(i) ? i : m.seats.findIndex(open);
      if (k < 0 || k >= m.seats.length || !open(m.seats[k])) fail('voll', Number.isInteger(i) ? 'Der Platz ist gerade vergeben worden.' : 'An diesem Tisch ist kein Platz mehr frei.');
      const used = m.seats.filter(Boolean).map(s => s.clan);
      m.seats[k] = { uid: user.id, name: user.name, clan: m.status === 'lobby' ? CLANS.find(c => !used.includes(c)) : m.seats[k].clan };
      break;
    }
    case 'leave': {
      if (!sits(m, user.id)) return m;
      if (m.status === 'over') return m;
      m.seats = m.seats.map(s => (s && s.uid === user.id ? (m.status === 'lobby' ? null : Object.assign(s, { uid: FREI })) : s));
      const next = m.seats.find(s => s && s.uid !== FREI && !s.ki);
      if (!next) return null;
      if (host) m.host = next.uid;
      break;
    }
    case 'clan': {
      const s = host && Number.isInteger(i) && m.seats[i] && m.seats[i].ki ? m.seats[i] : m.seats.find(o => o && o.uid === user.id);      // die Tischleitung wählt auch für die KI
      if (!s || m.status !== 'lobby') fail('verboten', 'Den Clan wählst du an deinem Platz, bevor die Partie beginnt.');
      if (!CLANS.includes(a.clan)) fail('eingabe', 'Diesen Clan gibt es nicht.');
      if (m.seats.some(o => o && o !== s && o.clan === a.clan)) fail('voll', 'Dieser Clan ist schon vergeben.');
      s.clan = a.clan;
      break;
    }
    case 'start': {
      if (!host) fail('verboten', 'Nur wer den Tisch eröffnet hat, startet die Partie.');
      if (m.status !== 'lobby' || a.rev !== m.rev) fail('stand', 'Am Tisch hat sich gerade etwas geändert. Bitte starte noch einmal.');
      m.seats = m.seats.filter(Boolean); m.n = m.seats.length;
      if (m.n < 2) fail('stand', 'Es fehlt noch ein zweiter Clan.');
      m.status = 'play'; m.round = 1;
      if (a.state) stelle(m, a.state.s, now);
      break;
    }
    case 'takeover': {
      if (!host || m.status !== 'play') fail('verboten', 'Nur wer den Tisch leitet, übernimmt fremde Plätze.');
      if (!Number.isInteger(i) || !m.seats[i]) fail('eingabe', 'Diesen Platz gibt es nicht.');
      m.seats[i].uid = user.id; delete m.seats[i].ki;
      break;
    }
    case 'ki': {      // KI-Gegner setzen, Stufe ändern oder (stufe 0) entfernen; in laufender Partie nur auf Plätzen, die niemand mehr hat
      if (!host) fail('verboten', 'KI-Gegner setzt nur, wer den Tisch leitet.');
      if (m.status === 'over') fail('stand', 'Diese Partie ist schon zu Ende.');
      if (!Number.isInteger(i) || i < 0 || i >= m.seats.length || ![0, 1, 2, 3].includes(a.stufe)) fail('eingabe', 'Diesen KI-Gegner gibt es nicht.');
      const s = m.seats[i], lobby = m.status === 'lobby';
      if (!(s ? s.ki || s.uid === FREI : lobby)) fail('voll', 'Der Platz ist gerade vergeben worden.');
      if (!a.stufe) { if (s && s.ki) { if (lobby) m.seats[i] = null; else m.seats[i] = { uid: FREI, name: '', clan: s.clan }; } break; }
      const used = m.seats.filter(Boolean).map(o => o.clan);
      m.seats[i] = { uid: KI, name: '', clan: s ? s.clan : CLANS.find(c => !used.includes(c)), ki: a.stufe };
      break;
    }
    case 'dissolve': {
      if (!host || m.status !== 'lobby') fail('verboten', 'Auflösen kann den Tisch nur, wer ihn leitet, und nur vor dem Start.');
      return null;
    }
    default: fail('eingabe', 'Unbekannte Aktion.');
  }
  platzwechsel(m, meta, now);
  m.rev = (m.rev | 0) + 1; m.at = now;
  return m;
}
/** Prüft einen neuen Spielstand gegen die Uhr. ki im Spielstand: bis zu welchem Eingreifen der KI das Gerät den Tisch kennt. */
function pruefeUhr(m, st, now) {
  const ki = m.uhr ? m.uhr.ki : 0;
  if ((st.auto === true || Number.isInteger(st.ki)) && st.ki !== ki) fail('stand', 'Die Zeit war abgelaufen, die KI hat den Zug beendet.');
  if (st.auto === true && !(m.uhr && now >= m.uhr.bis)) fail('stand', 'Die Zeit ist noch nicht abgelaufen.');
}
/** Trägt einen neuen Spielstand in die Kopfdaten ein (Runde, Spielende, Uhr). */
function progress(meta, st, now) {
  const m = copy(meta), round = Number.isInteger(st.round) && st.round > 0 && st.round < 10000 ? st.round : m.round | 0, over = st.over === true;
  const vorher = m.dran == null ? null : m.dran, neueRunde = round !== (m.round | 0);
  m.round = round; m.at = now;
  if (over) m.status = 'over';
  const uhr = stelle(m, st.s, now, st.auto === true), news = neueRunde || over || m.dran !== vorher;      // die Spieleliste zeigt, wer dran ist
  if (news) m.rev = (m.rev | 0) + 1;
  return { meta: m, news, uhr };
}
function okState(s) {
  return isObj(s) && typeof s.s === 'string' && s.s.length <= MAX_STATE && Number.isInteger(s.rev) && s.rev >= 0 && typeof s.by === 'string' && s.by.length <= 40;
}
const packState = (s, now) => ({ s: s.s, rev: s.rev, by: s.by, at: now });
const listOf = (metas, now) => metas.filter(m => m.status !== 'over' && !expired(m, now)).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, LIST);

// ---------- Angriffe ----------
const TAT_ART = ['token', 'city', 'fort', 'cap', 'town', 'army', 'car', 'bund', 'lava', 'krone'];
/** Eine Tat gegen einen Clan (g.taten in engine.js) in einem Satz an den Betroffenen. name: Angreifer, null für Plünderer. */
function tatSatz(t, name) {
  if (t.art === 'lava') return t.f ? 'Lava hat dein Feld verschüttet' : t.a ? 'Lava hat deine Armee vertrieben' : 'Lava hat deinen Händler vertrieben';
  if (t.art === 'krone') return `${name} hat deinen Händler überfallen und ein Bruchstück der Krone erbeutet`;
  if (name == null) return t.art === 'cap' ? 'Plünderer haben deine Hauptstadt überfallen' : t.art === 'city' ? 'Plünderer haben deine Stadt zerstört' : t.art === 'car' ? 'Plünderer haben deinen Händler vertrieben'
    : t.ab ? 'Dein befestigtes Feld hat Plünderern standgehalten' : 'Plünderer haben dein Feld überrannt';
  const was = { token: 'dein Feld', city: 'deine Stadt', fort: 'deine Festung', cap: 'deine Hauptstadt', town: 'deinen Freien Ort', army: 'deine Armee' }[t.art];
  if (t.ab) return `${name} hat ${was} angegriffen und verloren`;
  if (t.kr) return `${name} hat deine Hauptstadt geplündert und ein Bruchstück der Krone erbeutet`;
  return t.art === 'bund' ? `${name} hat einen Freien Ort erobert, mit dem du verbündet warst` : `${name} hat ${was} ${t.art === 'cap' ? 'geplündert' : t.art === 'army' ? 'geschlagen' : 'erobert'}`;
}
/** Liest g.taten aus einem Spielstand, dem man nicht trauen kann; n: Zahl der Clans. */
function taten(l, n) {
  const pid = v => Number.isInteger(v) && v >= 0 && v < n;
  return (Array.isArray(l) ? l : []).slice(-40).filter(t => isObj(t) && Number.isInteger(t.id) && t.id > 0 && t.id < 1e9 && pid(t.an) && (t.von === null || pid(t.von)) && t.von !== t.an && TAT_ART.includes(t.art));
}

// ---------- Archiv ----------
/* Beendete Partien bleiben für alle, die am Ende am Tisch saßen, zum Nachschauen liegen; der Tisch selbst verschwindet nach zwei Tagen.
   Eintrag: { id, at, uids, meta, state }; meta dazu: sieger: Platz oder null, ende: 'sieg' oder 'niederlage' in der gemeinsamen Partie.
   Am Tisch steht danach meta.archiv, damit nichts doppelt hineinkommt. Eine Partie, die einen Monat lang niemand anrührt, kommt mit ihrem letzten Stand hinein. */
const ARCHIV_ID = /^[A-Z2-9]{4,6}-[a-z0-9]{6,12}$/;
function archivieren(db, meta, state, now) {
  const uids = [...new Set(meta.seats.filter(s => s && s.uid !== FREI && !s.ki).map(s => s.uid))];
  if (!state || meta.archiv || !uids.length) return;
  let g = null; try { g = JSON.parse(state.s); } catch (_) {}
  if (!isObj(g)) return;
  const id = `${meta.code}-${now.toString(36)}`, kopf = copy(meta); delete kopf.uhr; delete kopf.dran;
  kopf.sieger = Number.isInteger(g.winner) && meta.seats[g.winner] ? g.winner : null;
  if (isObj(g.sturm) && ['sieg', 'niederlage'].includes(g.sturm.ende)) kopf.ende = g.sturm.ende;
  for (const uid of uids) { const l = db.archivVon(uid); for (const e of l.slice(MAX_ARCHIV - 1)) db.dropArchiv(e.id, uid); }
  if (db.archivZahl() >= MAX_ARCHIV_ALLE) db.dropArchiv(db.archivAlt());
  db.saveArchiv({ id, at: meta.at || now, uids, meta: kopf, state });
  meta.archiv = id;
}
/** Das Archiv darf nie einen Zug oder das Aufräumen aufhalten. */
function insArchiv(db, meta, state, now) { try { archivieren(db, meta, state, now); } catch (e) { console.error('Nicht archiviert:', meta.code, e); } }
/** Löscht abgelaufene Tische und liefert ihre Codes. */
function raeume(db, now) {
  const weg = db.metas().filter(m => expired(m, now));
  for (const m of weg) { if (m.status !== 'lobby') { const t = db.table(m.code); insArchiv(db, t.meta, t.state, now); } db.dropTable(m.code); }
  return weg.map(m => m.code);
}
/** Mit einem Konto verschwindet auch sein Zugang zum Archiv. */
function dropUser(db, id) { for (const e of db.archivVon(id)) db.dropArchiv(e.id, id); db.dropUser(id); }

// ---------- Bestenliste ----------
/** Trägt eine beendete Partie bei allen ein, die am Ende am Tisch sitzen. Sie zählt nur, wenn das mindestens zwei Personen sind. */
function werten(db, meta, text, now) {
  let g = null; try { g = JSON.parse(text); } catch (_) {}
  if (!R.zuEnde(g) || g.players.length !== meta.seats.length) return null;
  const leute = [...new Set(meta.seats.filter(s => s && s.uid !== FREI && !s.ki).map(s => s.uid))];
  if (leute.length < 2) return null;
  if ([1, 2, 3].includes(meta.len)) g.len = meta.len;      // die Länge legt der Tisch fest
  return leute.map(uid => {
    const w = meta.seats[g.winner], seat = w && w.uid === uid ? g.winner : meta.seats.findIndex(s => s && s.uid === uid);      // wer mehrere Plätze führt, zählt einmal
    const old = db.ruhm(uid), u = db.user(uid), b = R.bilanz(old, uid, meta.seats[seat].name);
    const r = R.verbuche(b, R.fakten(g, seat, leute.length - 1), now, false);
    if (!old) { const all = db.ruhmAlle(); if (all.length >= MAX_RUHM) db.dropRuhm(all.reduce((x, y) => (y.at < x.at ? y : x)).id); }
    db.saveRuhm(b, u ? u.token : null);
    return { seat, plus: r.plus, neu: r.neu };
  });
}
/** Die Besten eines Monats und einer Länge (ohne Angabe über alles) und, wenn angemeldet, der eigene Platz; platz 0: hier noch ohne Partie. */
function bestenliste(db, uid, mon, len, now) {
  const alle = db.ruhmAlle().map(b => R.bilanz(b)), list = R.ordnen(alle, mon, len), ich = alle.find(b => b.id === uid);
  return { n: list.length, top: list.slice(0, TOP), ich: ich ? { platz: list.indexOf(ich) + 1, b: ich } : null, monate: R.monate(alle, now) };
}
/** Bilanzen aus der Zeit vor den Ranglisten je Monat und Länge: Welche Partien kurz oder lang waren, steht noch an den beendeten Tischen.
    Läuft einmal, bevor diese Tische ablaufen. */
const nachgetragen = new WeakSet();
function nachtragen(db, now) {
  if (nachgetragen.has(db)) return;
  nachgetragen.add(db);
  for (const m of db.metas()) if (m.status === 'play' && m.dran === undefined) {      // Partien aus der Zeit, als am Tisch noch nicht stand, wer dran ist
    const t = db.table(m.code), z = t.state && amZug(t.state.s);
    db.saveTable(m.code, Object.assign(t.meta, { dran: z ? z.wer : null }), t.state);
  }
  for (const m of db.metas()) if (m.status === 'over' && !m.archiv) { const t = db.table(m.code); insArchiv(db, t.meta, t.state, now); if (t.meta.archiv) db.saveTable(m.code, t.meta, t.state); }      // beendet, bevor es das Archiv gab
  const alte = db.ruhmAlle().filter(b => !b.teil);
  if (!alte.length) return;
  const andere = {};
  for (const m of db.metas()) if (m.status === 'over' && (m.len === 1 || m.len === 3) && Array.isArray(m.ruhm)) {
    let g = null; try { g = JSON.parse(db.table(m.code).state.s); } catch (_) {}
    if (!R.zuEnde(g) || g.players.length !== m.seats.length) continue;
    for (const r of m.ruhm) { const s = m.seats[r.seat], k = R.fakten(g, r.seat, 0).karten, sieg = g.winner === r.seat; if (s) (andere[s.uid] || (andere[s.uid] = [])).push([m.len, [1, sieg ? 1 : 0, sieg ? Math.max(0, Math.round((r.plus - k) / 3)) : 0, k]]); }
  }
  for (const b of alte) db.saveRuhm(Object.assign(b, { teil: R.altesTeil(b, andere[b.id] || []) }));
}
/** Neues Konto unter einem früheren Namen: Die Bilanz zieht mit, wenn der alte Schlüssel beweist, dass es dieselbe Person ist. */
function umziehen(db, b, u) {
  db.dropRuhm(b.id);
  db.saveRuhm(R.bilanz(b, u.id, u.name), u.token);
}

// ---------- Anfragen an den Server ----------
/* Beide Server reichen jede Anfrage unter /api/ hier durch und kümmern sich selbst nur um Ablage und Verbindungen.
   db: { metas(), table(code), saveTable(code, meta, state), dropTable(code), userByToken(t), userByKey(k), userCount(), users(), user(id), saveUser(u), dropUser(id),
         userByExtern(art, id) (nur wo der Server Google oder GitHub anbietet), ruhm(id), ruhmByToken(t), ruhmAlle(), saveRuhm(bilanz, token) (ohne token bleibt der alte), dropRuhm(id),
         archivVon(uid) (Einträge ohne state, neueste zuerst), archivEins(id, uid), saveArchiv(eintrag), dropArchiv(id, uid) (ohne uid für alle), archivZahl(), archivAlt() (älteste Kennung) }
   Nur das Passwort wird vorab gerechnet. route() läuft ohne Unterbrechung durch, zwei Anfragen können sich also nicht überholen.
   Antwort: { status, body, table: Tisch, der sich geändert hat, list: ob sich die Liste geändert hat }. */
async function handle(db, req) {
  try { return route(db, Object.assign({}, req, { probe: await vorab(db, req) })); }
  catch (e) { if (!e || !e.code) throw e; return { status: HTTP[e.code] || 400, body: Object.assign({ error: e.code, text: e.message }, e.extra) }; }
}
function route(db, { method, parts, body, token, now, probe, extern }) {
  try { nachtragen(db, now); } catch (e) { console.error('Bestenliste nicht nachgetragen:', e); }
  const found = typeof token === 'string' && token.length === 32 ? db.userByToken(token) : null;
  if (found && now - found.seen > H) { found.seen = now; db.saveUser(found); }
  const user = () => found || fail('anmelden', 'Bitte melde dich an.');
  const own = u => ownTables(db.metas(), u.id).filter(m => !expired(m, now));
  const pub = u => ({ id: u.id, name: u.name, pw: fest(u), mit: Object.keys(ANBIETER).filter(a => u[a]), tables: own(u) });      // pw: ob das Konto gesichert ist, gleich womit
  const drin = (u, status) => ({ status, body: Object.assign(pub(u), { token: u.token }) });
  /** Legt ein Konto an. womit: { pw } oder { google } oder { github }. */
  const anlegen = (name, womit) => {
    const key = nameKey(name), old = db.userByKey(key), alt = typeof body.alt === 'string' && body.alt.length === 32 ? body.alt : null;
    if (old && !fest(old) && ((found && found.id === old.id) || alt === old.token)) {      // Name aus der Zeit vor den Passwörtern: Kennung, Platz und Ruhm bleiben
      Object.assign(old, womit, { seen: now }); db.saveUser(old);
      return drin(old, 200);
    }
    if (old) {
      if (fest(old) || now - old.seen <= NAME_IDLE || own(old).length) fail('name', `„${name}“ ist schon vergeben. Nimm bitte einen anderen Namen.`);
      dropUser(db, old.id);
    }
    if (db.userCount() >= MAX_USERS) {
      for (const u of db.users()) if (now - u.seen > (fest(u) ? KONTO_IDLE : NAME_IDLE) && !own(u).length) dropUser(db, u.id);
      if (db.userCount() >= MAX_USERS) fail('viele', 'Gerade gibt es zu viele Konten.');
    }
    const u = Object.assign({ id: 'n-' + random(16, HEX), name, key, token: random(32, HEX), seen: now }, womit);
    const frueher = alt ? db.ruhmByToken(alt) : null;
    db.saveUser(u);
    if (frueher && nameKey(frueher.name) === key && !db.user(frueher.id)) umziehen(db, frueher, u);
    return drin(u, 201);
  };

  if (parts[0] === 'me' && parts[1] === 'extern') {
    if (method !== 'POST') return { status: 405, body: { error: 'methode' } };
    if (!extern || !ANBIETER[extern.art]) fail('extern', 'Die Anmeldung ist abgelaufen. Bitte versuch es noch einmal.');
    const { art, id } = extern, da = db.userByExtern(art, id), b = isObj(body) ? body : {};
    if (b.verbinden === true) {
      const u = user();
      if (da && da.id !== u.id) fail('verbunden', `Dieses ${ANBIETER[art]}-Konto gehört schon zu „${da.name}“.`);
      if (u[art] && u[art] !== id) fail('verbunden', `Dein Konto ist schon mit einem anderen ${ANBIETER[art]}-Konto verbunden.`);
      u[art] = id; u.seen = now; db.saveUser(u);
      return drin(u, 200);
    }
    if (da) { da.seen = now; db.saveUser(da); return drin(da, 200); }
    if (b.name == null) return { status: 200, body: { neu: true, art, vorschlag: extern.vorschlag } };
    return anlegen(cleanName(b.name), { [art]: id });
  }

  if (parts[0] === 'me') {
    if (method === 'GET') return { status: 200, body: pub(user()) };
    if (method === 'POST') {
      const name = cleanName(body && body.name), key = nameKey(name), old = db.userByKey(key);
      if (typeof body.pw !== 'string') fail('eingabe', 'Eiland hat jetzt Passwörter. Bitte lade die Seite neu.');
      if (body.neu !== true) {
        if (!old) fail('konto', `Ein Konto „${name}“ gibt es nicht. Leg es mit „Neues Konto“ an.`);
        if (!old.pw && fest(old)) fail('passwort', `„${old.name}“ hat kein Passwort. Melde dich über ${Object.keys(ANBIETER).filter(a => old[a]).map(a => ANBIETER[a]).join(' oder ')} an.`);
        if (!old.pw) fail('passwort', `„${old.name}“ hat noch kein Passwort. Leg es in dem Browser fest, in dem du den Namen benutzt.`);
        if (!probe || probe.soll !== old.pw || !probe.ok) fail('passwort', 'Name oder Passwort stimmt nicht.');
        old.seen = now; db.saveUser(old);
        return drin(old, 200);
      }
      return anlegen(name, { pw: probe.hash });
    }
    if (method === 'DELETE') {
      const u = user();
      if (fest(u)) return { status: 200, body: { ok: true } };      // das Konto bleibt, der Browser vergisst nur den Schlüssel
      if (own(u).length) fail('partie', 'Verlasse zuerst deine Partien, dann kannst du dich abmelden.');
      dropUser(db, u.id);
      return { status: 200, body: { ok: true } };
    }
    return { status: 405, body: { error: 'methode' } };
  }
  if (parts[0] === 'ruhm') {      // ruhm[/JJJJ-MM oder alle[/länge]]
    if (method !== 'GET') return { status: 405, body: { error: 'methode' } };
    const mon = parts[1] && parts[1] !== 'alle' ? parts[1] : null, len = +parts[2] || 0;
    if ((mon && !R.MONAT.test(mon)) || ![0, 1, 2, 3].includes(len)) fail('eingabe', 'Diese Rangliste gibt es nicht.');
    return { status: 200, body: bestenliste(db, found && found.id, mon, len, now) };
  }
  if (parts[0] === 'archiv') {      // archiv[/KENNUNG]: nur die eigenen beendeten Partien
    const u = user(), id = parts[1];
    if (!id) return method === 'GET' ? { status: 200, body: { partien: db.archivVon(u.id).map(e => ({ id: e.id, meta: e.meta })) } } : { status: 405, body: { error: 'methode' } };
    const e = ARCHIV_ID.test(id) ? db.archivEins(id, u.id) : null;
    if (!e) fail('weg', 'Diese Partie ist nicht mehr gespeichert.');
    if (method === 'GET') return { status: 200, body: { meta: e.meta, state: e.state } };
    if (method !== 'DELETE') return { status: 405, body: { error: 'methode' } };
    db.dropArchiv(id, u.id);
    return { status: 200, body: { ok: true } };
  }
  if (parts[0] !== 'tables') return { status: 404, body: { error: 'unbekannt' } };

  const code = parts[1];
  if (!code) {
    if (method === 'GET') return { status: 200, body: listOf(db.metas(), now) };
    if (method !== 'POST') return { status: 405, body: { error: 'methode' } };
    const u = user();
    raeume(db, now);
    const metas = db.metas();
    assertFree(metas, u);
    if (metas.length >= MAX_TABLES) fail('viele', 'Gerade sind alle Tische belegt. Bitte versuch es später noch einmal.');
    let c = newCode(); while (db.table(c)) c = newCode();
    const meta = create(c, body, u, now);
    db.saveTable(c, meta, null);
    return { status: 201, body: { meta }, table: c, list: true };
  }
  const t = CODE.test(code) ? db.table(code) : null;
  if (!t) fail('weg', 'Diesen Tisch gibt es nicht mehr.');
  if (!parts[2] && method === 'GET') return { status: 200, body: t };
  if (parts[2] === 'act' && method === 'POST') {
    const u = user();
    if (!isObj(body)) fail('eingabe', 'Anfrage unlesbar.');
    if (body.t === 'join') assertFree(db.metas().filter(m => !expired(m, now)), u, code);
    if (body.t === 'start' && !okState(body.state)) fail('eingabe', 'Spielstand unvollständig.');
    const meta = act(t.meta, body, u, now);
    if (!meta) db.dropTable(code);
    else db.saveTable(code, meta, body.t === 'start' ? packState(body.state, now) : t.state);
    return { status: 200, body: { meta }, table: code, list: true };
  }
  if (parts[2] === 'state' && method === 'PUT') {
    const u = user();
    if (!okState(body)) fail('eingabe', 'Spielstand unvollständig.');
    if (!sits(t.meta, u.id)) fail('verboten', 'Du sitzt nicht mehr an diesem Tisch.');
    if (t.meta.status !== 'play' || (t.state && body.rev <= t.state.rev)) fail('stand', 'Der Tisch ist schon weiter.');
    pruefeUhr(t.meta, body, now);
    const p = progress(t.meta, body, now);
    if (p.meta.status === 'over') try { const r = werten(db, p.meta, body.s, now); if (r) p.meta.ruhm = r; } catch (e) { console.error('Bestenliste nicht geschrieben:', code, e); }      // der Endstand wird trotzdem gespeichert
    const st = packState(body, now);
    if (p.meta.status === 'over') insArchiv(db, p.meta, st, now);
    db.saveTable(code, p.meta, st);
    return { status: 200, body: { ok: true }, table: code, list: p.news };
  }
  return { status: 405, body: { error: 'methode' } };
}

return { raeume, tatSatz, taten, CODE, CLANS, FORMEN, SZENEN, FREI, KI, FRISTEN, amZug, pruefeUhr, newCode, cleanName, nameKey, sits, LIST, MAX_PARTIEN, ownTables, assertFree, expired, create, act, progress, okState, packState, listOf, handle };
})();
if (typeof module !== 'undefined') module.exports = EilandTische;
