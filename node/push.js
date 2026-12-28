/* Erzeugt von quellen/build.py. Bitte nur quellen/src/push.js ändern. */
/* Eiland – Push-Nachrichten: Wer an einem Online-Tisch handeln muss, bekommt eine Nachricht aufs Gerät, sofern er sie dort eingeschaltet hat.
   Läuft nur auf den beiden Servern, neben tische.js; build.py kopiert die Datei dorthin. Die Seite dazu steht in melden.js, die Anzeige in app/sw.js.

   Abo (je Gerät): { endpoint, uid, p256dh, auth, seite: Adresse, unter der die Seite dort läuft, at }
   Ruf (je Tisch): { code, key: worauf der Tisch wartet, uid: wer gerufen wird, art, due: wann (null: erledigt), n: Fehlversuche }
     art  zug    der eigene Zug
          frage  eine Rückfrage im Zug eines anderen
          leer   der Platz am Zug gehört niemandem; geht an die Tischleitung
          weiter der Tisch wartet nur auf irgendein Gerät: Die KI ist dran, oder die Bedenkzeit ist um. Beides rechnen die Geräte der Mitspieler (siehe ki.js, tische.js)
   Tat (je Tisch und Person, in derselben Ablage): { code: Tisch~Person, tisch, uid, art: 'tat', ab: id der letzten gemeldeten oder gesehenen Tat, due, n }
     Jemand wurde angegriffen, siehe g.taten in engine.js. Mehrere Angriffe kurz nacheinander kommen als eine Nachricht.
   Ein Ruf wartet kurz. Wer den Tisch ohnehin vor sich hat, meldet sich in dieser Zeit mit „gesehen“ und bekommt nichts.

   Das Schlüsselpaar des Servers (VAPID) erzeugt er beim ersten Start selbst und legt es in seine Ablage. Im Repo steht nichts davon. Geht es verloren,
   melden sich die Geräte beim nächsten Öffnen der Seite neu an.

   db zusätzlich zu tische.js: { geheim(k), setzeGeheim(k, v), abos(uid), saveAbo(a), dropAbo(endpoint), ruf(code), rufe(), saveRuf(r), dropRuf(code) } */
'use strict';
const Tische = require('./tische.js');
const KONTAKT = 'https://github.com/Linux249/civ-board-game';      // verlangen die Push-Dienste als Absender
const WARTE = 10e3, STEHT = 180e3, NACHFRIST = 90e3, MAX_GERAETE = 6, VERSUCHE = 3, TAG = 86400;
// Nur an die Push-Dienste der Browser. Sonst ließe sich der Server dazu bringen, beliebige Adressen aufzurufen.
const DIENSTE = /^(fcm\.googleapis\.com|android\.googleapis\.com|jmt17\.google\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/;

const enc = new TextEncoder(), krypto = () => globalThis.crypto.subtle;
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const roh = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const kette = (...t) => { const o = new Uint8Array(t.reduce((n, a) => n + a.length, 0)); let i = 0; for (const a of t) { o.set(a, i); i += a.length; } return o; };
const EC = { name: 'ECDSA', namedCurve: 'P-256' }, DH = { name: 'ECDH', namedCurve: 'P-256' };

// ---------- Schlüssel und Verschlüsselung (RFC 8291 und 8292) ----------
/** Das Schlüsselpaar des Servers: { pub, jwk }. */
async function schluessel(db) {
  const da = db.geheim('vapid'); if (da) return JSON.parse(da);
  const p = await krypto().generateKey(EC, true, ['sign', 'verify']);
  const neu = { pub: b64(await krypto().exportKey('raw', p.publicKey)), jwk: await krypto().exportKey('jwk', p.privateKey) };
  const zuerst = db.geheim('vapid'); if (zuerst) return JSON.parse(zuerst);      // eine zweite Anfrage war schneller
  db.setzeGeheim('vapid', JSON.stringify(neu));
  return neu;
}
/** Ausweis für einen Push-Dienst. Er gilt 12 Stunden und wird so lange wiederverwendet; Apple will ihn höchstens stündlich neu. */
async function ausweis(db, dienst, now) {
  const alt = JSON.parse(db.geheim('jwt:' + dienst) || 'null'), s = await schluessel(db);
  if (alt && alt.pub === s.pub && alt.exp - now / 1000 > 3600) return `vapid t=${alt.t}, k=${s.pub}`;
  const exp = Math.floor(now / 1000) + TAG / 2, teil = o => b64(enc.encode(JSON.stringify(o)));
  const text = teil({ typ: 'JWT', alg: 'ES256' }) + '.' + teil({ aud: dienst, exp, sub: KONTAKT });
  const key = await krypto().importKey('jwk', s.jwk, EC, false, ['sign']);
  const t = text + '.' + b64(await krypto().sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(text)));
  db.setzeGeheim('jwt:' + dienst, JSON.stringify({ t, exp, pub: s.pub }));
  return `vapid t=${t}, k=${s.pub}`;
}
async function hkdf(salt, ikm, info, n) {
  return new Uint8Array(await krypto().deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await krypto().importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
}
async function verschluesseln(abo, text) {
  const ua = roh(abo.p256dh), salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const paar = await krypto().generateKey(DH, true, ['deriveBits']), as = new Uint8Array(await krypto().exportKey('raw', paar.publicKey));
  const geheim = new Uint8Array(await krypto().deriveBits({ name: 'ECDH', public: await krypto().importKey('raw', ua, DH, false, []) }, paar.privateKey, 256));
  const ikm = await hkdf(roh(abo.auth), geheim, kette(enc.encode('WebPush: info\0'), ua, as), 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await krypto().importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const inhalt = new Uint8Array(await krypto().encrypt({ name: 'AES-GCM', iv: nonce }, key, kette(enc.encode(text), new Uint8Array([2]))));
  return kette(salt, new Uint8Array([0, 0, 16, 0, as.length]), as, inhalt);
}

// ---------- Senden ----------
/** Schickt eine Nachricht an ein Gerät. Liefert 'ok', 'weg' (Abo gilt nicht mehr und ist gelöscht) oder 'fehler'. */
async function senden(db, abo, n, now) {
  const url = new URL(abo.endpoint), ziel = new URL(abo.seite); if (n.code) ziel.searchParams.set('tisch', n.code);
  // Diese Form zeigt Safari ab iOS 18.4 auch ohne Service Worker an; die anderen Browser reichen sie an app/sw.js weiter.
  const text = JSON.stringify({ web_push: 8030, notification: { title: n.titel, body: n.text, lang: 'de', tag: n.tag, navigate: ziel.href, app_badge: n.code ? '1' : '0' } });
  let r;
  try {
    r = await fetch(abo.endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10e3), body: await verschluesseln(abo, text),
      headers: { authorization: await ausweis(db, url.origin, now), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(n.ttl), urgency: 'high', topic: n.tag } });
  } catch (e) { console.error('Push nicht gesendet:', url.host, e && e.message); return 'fehler'; }
  if (r.status >= 200 && r.status < 300) { try { await r.body?.cancel(); } catch (_) {} return 'ok'; }
  if (r.status === 404 || r.status === 410) { db.dropAbo(abo.endpoint); return 'weg'; }
  console.error('Push abgelehnt:', url.host, r.status, (await r.text().catch(() => '')).slice(0, 200));
  return 'fehler';
}

// ---------- Wer gerufen wird ----------
const mensch = s => !!s && !s.ki && s.uid !== Tische.FREI;
/** Worauf der Tisch wartet: { key, wer, eigen, sitz } oder null. */
function lage(t) {
  const z = t && t.meta.status === 'play' && t.state ? Tische.amZug(t.state.s) : null, sitz = z && t.meta.seats[z.wer];
  return sitz ? Object.assign(z, { sitz, key: [z.zug, z.wer, z.eigen ? 1 : 0, sitz.ki ? Tische.KI : sitz.uid].join('|') }) : null;
}
/** Der nächste Mensch in Zugfolge nach diesem Platz, außer dem, der dort sitzt. */
function naechster(m, wer) {
  for (let i = 1; i < m.seats.length; i++) { const s = m.seats[(wer + i) % m.seats.length]; if (mensch(s) && s.uid !== m.seats[wer].uid) return s.uid; }
  return null;
}
/** Taten, von denen jemand noch nichts weiß. Von Plünderern zählt nur eine zerstörte Stadt, sonst käme fast jede Runde eine Nachricht. */
function neueTaten(t, uid, ab) {
  let g = null; try { g = JSON.parse(t.state.s); } catch (_) {}
  const s = t.meta.seats;
  return Tische.taten(g && g.taten, s.length).filter(x => x.id > ab && s[x.an] && s[x.an].uid === uid && (x.von != null || x.art === 'city'));
}
/** Merkt nach jeder Änderung vor, wer von einem Angriff erfahren muss. offen: Die Partie läuft noch. */
function pruefeTaten(db, code, t, offen, now) {
  const leute = offen ? [...new Set(t.meta.seats.filter(mensch).map(s => s.uid))] : [];
  for (const r of db.rufe()) if (r.tisch === code && !leute.includes(r.uid)) db.dropRuf(r.code);
  for (const uid of leute) {
    const k = code + '~' + uid, r = db.ruf(k) || { code: k, tisch: code, uid, art: 'tat', ab: 0, due: null, n: 0 };
    if (r.due == null && neueTaten(t, uid, r.ab).length) db.saveRuf(Object.assign(r, { due: now + WARTE, n: 0 }));
  }
}
/** Meldet einem Angegriffenen, was geschehen ist. */
async function meldeTaten(db, r, now) {
  const t = db.table(r.tisch), l = t && t.meta.status === 'play' && t.state ? neueTaten(t, r.uid, r.ab) : [];
  if (!l.length) { if (t) db.saveRuf(Object.assign({}, r, { due: null })); else db.dropRuf(r.code); return; }
  const fertig = Object.assign({}, r, { ab: Math.max(...l.map(x => x.id)), due: null, n: 0 }); db.saveRuf(fertig);      // vor dem Senden, damit nichts doppelt ankommt
  const abos = db.abos(r.uid); if (!abos.length) return;
  const m = t.meta, saetze = l.reverse().map(x => Tische.tatSatz(x, x.von == null ? null : m.seats[x.von].name)), wo = `Tisch ${m.code}, Runde ${m.round || 1}.`;
  const n = { titel: l.length > 1 ? `${l.length} Angriffe auf dich` : saetze[0], text: l.length > 1 ? `${saetze.slice(0, 3).join('. ')}. ${wo}` : wo, code: m.code, tag: 'eiland-tat-' + m.code, ttl: 3 * TAG };
  const aus = await Promise.all(abos.map(a => senden(db, a, n, now))), jetzt = db.ruf(r.code);
  if (aus.includes('fehler') && !aus.includes('ok') && r.n + 1 < VERSUCHE && jetzt && jetzt.ab === fertig.ab) db.saveRuf(Object.assign({}, r, { n: r.n + 1, due: now + 60e3 * (r.n + 1) }));
}
/** Nach jeder Änderung an einem Tisch: Wartet er jetzt auf jemand anderen, wird ein neuer Ruf vorgemerkt. */
function pruefe(db, code, now) {
  const t = db.table(code), l = lage(t), alt = db.ruf(code);
  pruefeTaten(db, code, t, !!l, now);
  if (!l) { if (alt) db.dropRuf(code); return; }
  if (alt && alt.key === l.key) return;
  const r = mensch(l.sitz) ? { uid: l.sitz.uid, art: l.eigen ? 'zug' : 'frage', due: now + WARTE } : l.sitz.ki ? { uid: naechster(t.meta, l.wer), art: 'weiter', due: now + STEHT } : { uid: t.meta.host, art: 'leer', due: now + WARTE };
  db.saveRuf(Object.assign({ code, key: l.key, n: 0 }, r, r.uid ? null : { due: null }));
}
/** Ist die Bedenkzeit um und niemand da, der den Zug abschließt, ruft das den Nächsten. */
function danach(r, t, l) {
  const uid = (r.art === 'zug' || r.art === 'frage') && t.meta.uhr ? naechster(t.meta, l.wer) : null;
  return Object.assign({}, r, uid ? { uid, art: 'weiter', due: t.meta.uhr.bis + NACHFRIST, n: 0 } : { due: null });
}
const dauer = s => (s < 90 ? `${Math.max(1, Math.round(s / 10) * 10)} Sekunden` : `${Math.round(s / 60)} Minuten`);
function nachricht(r, t, l, now) {
  const m = t.meta, dran = m.seats[l.zug.split(':')[1]], name = (dran && dran.name) || 'Ein Mitspieler', wo = `Tisch ${m.code}, Runde ${m.round || 1}.`;
  const rest = m.uhr && r.art !== 'weiter' ? Math.max(0, Math.round((m.uhr.bis - now) / 1000)) : null, zeit = rest == null ? '' : ` Du hast noch ${dauer(rest)}.`;
  const kampf = r.art === 'frage' && JSON.parse(t.state.s).phase === 'resolve';
  const [titel, text] = r.art === 'zug' ? ['Du bist dran', wo + zeit]
    : r.art === 'frage' ? (kampf ? [`${name} greift dich an`, `Verteidige dich! ${wo}${zeit}`] : ['Deine Entscheidung ist gefragt', wo + zeit])
    : r.art === 'leer' ? ['Ein Platz ist frei', `${wo} Setz im Menü eine KI ein, damit es weitergeht.`]
    : ['Die Partie wartet', `${wo} Öffne Eiland kurz, dann spielt die KI weiter.`];
  return { titel, text, code: m.code, tag: 'eiland-' + m.code, ttl: rest == null ? 3 * TAG : Math.max(60, rest) };
}
/** Sendet alles, was fällig ist. */
async function laeuten(db, now) {
  for (const r of db.rufe()) {
    if (r.due == null || r.due > now) continue;
    if (r.art === 'tat') { await meldeTaten(db, r, now); continue; }
    const t = db.table(r.code), l = lage(t);
    if (!l || l.key !== r.key) { if (l) pruefe(db, r.code, now); else db.dropRuf(r.code); continue; }
    const weiter = danach(r, t, l); db.saveRuf(weiter);                    // vor dem Senden, damit nichts doppelt ankommt
    const abos = db.abos(r.uid); if (!abos.length) continue;
    const n = nachricht(r, t, l, now), aus = await Promise.all(abos.map(a => senden(db, a, n, now)));
    const jetzt = db.ruf(r.code);
    if (aus.includes('fehler') && !aus.includes('ok') && r.n + 1 < VERSUCHE && jetzt && jetzt.key === r.key && jetzt.due === weiter.due) db.saveRuf(Object.assign({}, r, { n: r.n + 1, due: now + 60e3 * (r.n + 1) }));
  }
}
/** Wann laeuten() wieder etwas zu tun hat, oder null. */
const faellig = db => db.rufe().reduce((b, r) => (r.due != null && (b == null || r.due < b) ? r.due : b), null);

// ---------- Anfragen unter /api/push ----------
/*   POST /api/push          { sub: { endpoint, keys: { p256dh, auth } }, seite, test }: dieses Gerät anmelden; test: gleich eine Nachricht schicken, Antwort { ok, test: 'ok' | 'weg' | 'fehler' }
     POST /api/push/aus      { endpoint }: dieses Gerät abmelden
     POST /api/push/gesehen  { code, tat }: Ich habe den Tisch vor mir, eine Nachricht ist unnötig; mit tat: Angriffe bis zu dieser id habe ich gesehen */
const text = (v, max) => (typeof v === 'string' && v.length <= max ? v : '');
function adresse(v, max) { try { return new URL(text(v, max)); } catch (_) { return null; } }
async function neuesAbo(body, uid, now) {
  const s = (body && body.sub) || {}, k = s.keys || {}, url = adresse(s.endpoint, 1000), seite = adresse(body && body.seite, 300);
  if (!url || url.protocol !== 'https:' || url.port || url.username || !DIENSTE.test(url.hostname) || !seite || !/^https?:$/.test(seite.protocol)) return null;
  try {
    const p = roh(text(k.p256dh, 200)), a = roh(text(k.auth, 60));
    if (p.length !== 65 || a.length !== 16) return null;
    await krypto().importKey('raw', p, DH, false, []);                    // liegt der Punkt auf der Kurve?
  } catch (_) { return null; }
  return { endpoint: url.href, uid, p256dh: k.p256dh, auth: k.auth, seite: seite.origin + seite.pathname, at: now };
}
async function handle(db, { method, parts, body, token, now }) {
  if (method !== 'POST') return { status: 405, body: { error: 'methode' } };
  const wer = () => (typeof token === 'string' && token.length === 32 ? db.userByToken(token) : null), u = wer();
  if (!u) return { status: 401, body: { error: 'anmelden', text: 'Bitte melde dich an.' } };
  if (parts[1] === 'gesehen' && body && body.tat != null) {
    const r = db.ruf(text(body.code, 6) + '~' + u.id);
    if (r && Number.isInteger(body.tat) && body.tat > r.ab && body.tat < 1e9) { const t = db.table(r.tisch), ab = body.tat; db.saveRuf(Object.assign({}, r, { ab, due: t && t.state && neueTaten(t, u.id, ab).length ? r.due : null })); }
    return { status: 200, body: { ok: true } };
  }
  if (parts[1] === 'gesehen') {
    const r = db.ruf(text(body && body.code, 6)), t = r && db.table(r.code), l = lage(t);
    if (l && r.key === l.key && r.uid === u.id && r.art !== 'weiter' && r.due != null) db.saveRuf(danach(r, t, l));
    return { status: 200, body: { ok: true } };
  }
  if (parts[1] === 'aus') {
    const e = text(body && body.endpoint, 1000);
    if (db.abos(u.id).some(a => a.endpoint === e)) db.dropAbo(e);
    return { status: 200, body: { ok: true } };
  }
  if (parts[1]) return { status: 404, body: { error: 'unbekannt' } };
  const abo = await neuesAbo(body, u.id, now);
  if (!abo || !wer()) return { status: 400, body: { error: 'eingabe', text: 'Dieser Browser nutzt einen Push-Dienst, den Eiland nicht kennt.' } };
  db.saveAbo(abo);
  for (const a of db.abos(u.id).sort((x, y) => y.at - x.at).slice(MAX_GERAETE)) db.dropAbo(a.endpoint);
  const test = body.test === true ? await senden(db, abo, { titel: 'Nachrichten sind an', text: 'So meldet sich Eiland, wenn du am Zug bist.', tag: 'eiland-an', ttl: 300 }, now) : undefined;
  return { status: 200, body: { ok: true, test } };
}

module.exports = { schluessel, handle, pruefe, laeuten, faellig };
