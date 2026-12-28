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
  { id: 'schwer', name: 'Schachmatt', text: 'Besiege einen schweren KI-Gegner.', ic: 'v-stufe', ziel: 1, geraet: true, wert: f => ja(f.sieg && f.schwer) },
  { id: 'blitz', name: 'Sturmschritt', text: 'Gewinne in höchstens 14 Runden. Kurze Partien zählen nicht.', ic: 'v-schritt', ziel: 1, wert: f => ja(f.sieg && !f.kurz && f.runden <= 14) },
  { id: 'knapp', name: 'Um Haaresbreite', text: 'Gewinne, während einem Gegner nur noch eine Siegkarte fehlt.', ic: 'v-sieg', ziel: 1, wert: f => ja(f.sieg && f.knapp) },
  { id: 'aufholen', name: 'Aufholjagd', text: 'Gewinne, obwohl du zur Halbzeit bei den Siegkarten hinten lagst.', ic: 'v-stufe', ziel: 1, wert: f => ja(f.sieg && f.hinten) },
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
if (typeof module !== 'undefined') module.exports = EilandRuhm;
