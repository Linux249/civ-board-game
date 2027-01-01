/* Eiland – Regel-Engine (Grundspiel und Erweiterung „Neuland“).
   Reiner Zustand + Aktionen, keine DOM-Zugriffe. Der Zustand ist reines JSON,
   damit er gespeichert, zurückgenommen und später synchronisiert werden kann.
   g.x === true schaltet die Erweiterung ein: sechste Fokuskarte (Landbau), Armeen,
   Erkundung, Festungen, Bezirke, Regierungsformen, 4-von-5-Sieg.
   g.form nennt die Inselform (fehlt bei der gewohnten Insel), g.sturm steht nur in Partien „Gemeinsam gegen die Plünderer“.
   Solche Partien tragen v: 2, damit eine ältere, noch offene Seite sie nicht nach den alten Regeln weiterspielt.
   Die Szenarien „Die versunkene Krone“ (g.krone) und „Der Vulkan erwacht“ (g.vulkan) tragen aus demselben Grund v: 3. */
const Eiland = (() => {
'use strict';

// ---------- Zufall (Seed liegt im Spielzustand) ----------
function rnd(g) {
  let t = (g.rng = (g.rng + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rint = (g, n) => Math.floor(rnd(g) * n);
const d6 = g => 1 + rint(g, 6);
function shuffle(g, a) {
  for (let i = a.length - 1; i > 0; i--) { const j = rint(g, i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------- Hexfelder (axiale Koordinaten) ----------
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const DIR_NAME = ['Osten', 'Nordosten', 'Nordwesten', 'Westen', 'Südwesten', 'Südosten'];
const key = (q, r) => q + ',' + r;
const parse = k => k.split(',').map(Number);
// Koordinaten und Nachbarn je Feld werden nur einmal berechnet; die KI fragt sie sehr oft ab.
const COORD = new Map(), NEAR = new Map();
function coord(k) { let c = COORD.get(k); if (!c) COORD.set(k, c = parse(k)); return c; }
function dist(a, b) {
  const x = coord(a), y = coord(b), q = x[0] - y[0], r = x[1] - y[1];
  return (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2;
}
function neighbors(g, k) {
  let n = NEAR.get(k);
  if (!n) { const [q, r] = coord(k); NEAR.set(k, n = DIRS.map(([dq, dr]) => key(q + dq, r + dr))); }
  return n.filter(x => g.hex[x]);
}
/** Alle Felder im Abstand rad um die Mitte, der Reihe nach im Kreis. */
function ring(rad) {
  const out = []; let q = DIRS[4][0] * rad, r = DIRS[4][1] * rad;
  for (let i = 0; i < 6; i++) for (let j = 0; j < rad; j++) { out.push(key(q, r)); q += DIRS[i][0]; r += DIRS[i][1]; }
  return out;
}

// ---------- Spieldaten (eigene Entwürfe) ----------
const TYPES = ['kultur', 'wissen', 'handel', 'bau', 'wehr'];
const X_TYPES = ['kultur', 'wissen', 'handel', 'bau', 'wehr', 'land'];
const SLOTS_X = [1, 1, 2, 3, 4, 5];       // Erweiterung: zwei Plätze mit Wert 1
const TYPE_NAME = { kultur: 'Kultur', wissen: 'Wissen', handel: 'Handel', bau: 'Hand\u00ADwerk', wehr: 'Wehr', land: 'Land\u00ADbau' };   // weiche Trennzeichen für schmale Karten
const TERRAIN = {
  weide: { d: 1, name: 'Weide' }, feld: { d: 2, name: 'Felder' }, wald: { d: 3, name: 'Wald' },
  huegel: { d: 4, name: 'Hügel' }, berg: { d: 5, name: 'Gebirge' }, wasser: { d: 0, name: 'Wasser' },
};
const SLOT_TERRAIN = ['weide', 'feld', 'wald', 'huegel', 'berg'];
const ROMAN = ['', 'I', 'II', 'III', 'IV'];

const CARDS = {
  // ease: jedes Gelände gilt als so viele Stufen leichter
  kultur: [
    { name: 'Sagen am Feuer', n: 2, ease: 0 },
    { name: 'Inselchronik', n: 3, ease: 0 },
    { name: 'Sängerwettstreit', n: 3, ease: 1 },
    { name: 'Hohe Schule', n: 4, ease: 1 },
  ],
  wissen: [
    { name: 'Sternenkunde', bonus: 0 },
    { name: 'Kartenzeichner', bonus: 1 },
    { name: 'Räderwerk', bonus: 2 },
    { name: 'Dampfkessel', bonus: 3 },
  ],
  handel: [
    { name: 'Tauschhandel', n: 1, move: 3, water: false },
    { name: 'Münzwesen', n: 2, move: 4, water: false },
    { name: 'Kontore', n: 3, move: 5, water: false },
    { name: 'Kauffahrerbund', n: 3, move: 6, water: true },
  ],
  bau: [
    { name: 'Zimmerleute', range: 2, bonus: 0 },
    { name: 'Mühlenbau', range: 3, bonus: 1 },
    { name: 'Steinmetze', range: 4, bonus: 2 },
    { name: 'Werkstätten', range: 5, bonus: 3 },
  ],
  // armies gilt nur in der Erweiterung; attacks/range/reinforce nur im Grundspiel
  wehr: [
    { name: 'Landwehr', attacks: 2, range: 2, bonus: 0, reinforce: 0, armies: 1 },
    { name: 'Bogenschützen', attacks: 2, range: 3, bonus: 1, reinforce: 1, armies: 2 },
    { name: 'Reiterei', attacks: 3, range: 4, bonus: 2, reinforce: 2, armies: 2 },
    { name: 'Belagerungszug', attacks: 3, range: 5, bonus: 3, reinforce: 3, armies: 3 },
  ],
  land: [
    { name: 'Gräben ziehen', n: 1, reinforce: 0 },
    { name: 'Dreifelderwirtschaft', n: 1, reinforce: 1 },
    { name: 'Terrassenbau', n: 2, reinforce: 2 },
    { name: 'Deichbau', n: 2, reinforce: 3, instant: true },
  ],
};

const CLANS = {
  morgenflut: { name: 'Haus Morgenflut', color: '#3b7df0', ink: '#fff', row: ['wehr', 'bau', 'wissen', 'kultur', 'handel'], mod: { caravanMove: 1 }, text: 'Seefahrer. Händler ziehen 1 Feld weiter.',
    unique: { type: 'handel', card: { name: 'Lotsenkunst', water: true }, text: 'Händler überqueren schon auf Stufe I Wasser.' } },
  hainbund: { name: 'Hainbund', color: '#9a63f2', ink: '#fff', row: ['handel', 'wehr', 'wissen', 'bau', 'kultur'], mod: { forest: 1 }, text: 'Waldvolk. Wald zählt beim Besiedeln als Schwierigkeit 2.',
    unique: { type: 'kultur', card: { name: 'Waldgänger', ease: 1 }, text: 'Für Kultur gilt jedes Gelände schon auf Stufe I als 1 Stufe leichter.' } },
  erzsippe: { name: 'Erzsippe', color: '#f1ead9', ink: '#17262b', row: ['kultur', 'handel', 'wehr', 'wissen', 'bau'], mod: { production: 1 }, text: 'Bergleute. +1 Produktion beim Bau von Weltwundern.',
    unique: { type: 'bau', card: { name: 'Stollenbau', range: 3 }, text: 'Städte schon auf Stufe I bis 3 Felder vom eigenen Gebiet.' } },
  kornmark: { name: 'Kornmark', color: '#f7902a', ink: '#17262b', row: ['wissen', 'wehr', 'bau', 'handel', 'kultur'], mod: { tradeEvent: 1 }, text: 'Bauern. +1 Handelsmarker an jedem Markttag.',
    unique: { type: 'land', card: { name: 'Kornspeicher', instant: true }, text: 'Neue Bezirke werfen schon auf Stufe I sofort einmal ab.' } },
  sturmwacht: { name: 'Sturmwacht', color: '#e5394d', ink: '#fff', row: ['bau', 'wissen', 'handel', 'kultur', 'wehr'], mod: { attack: 1 }, text: 'Krieger. +1 Kampfwert bei eigenen Angriffen.',
    unique: { type: 'wehr', card: { name: 'Sturmreiter', march: 1 }, text: 'Armeen ziehen auf Stufe I 1 Feld weiter.' } },
  sternleser: { name: 'Sternleser', color: '#22c3d3', ink: '#17262b', row: ['bau', 'handel', 'kultur', 'wehr', 'wissen'], mod: { techExtra: 1 }, text: 'Gelehrte. Wissen rückt 1 Feld weiter vor.',
    unique: { type: 'wissen', card: { name: 'Himmelsscheibe', bonus: 1 }, text: 'Wissen rückt auf Stufe I noch 1 Feld weiter vor.' } },
};

const CATS = ['kultur', 'wissen', 'handel', 'wehr'];
const RES = {
  bernstein: { name: 'Bernstein', cat: 'kultur' }, perlen: { name: 'Perlen', cat: 'wissen' },
  salz: { name: 'Salz', cat: 'handel' }, eisen: { name: 'Eisen', cat: 'wehr' },
};
const CAT_RES = { kultur: 'bernstein', wissen: 'perlen', handel: 'salz', wehr: 'eisen' };
const ERA_NAME = ['', 'Frühzeit', 'Blütezeit', 'Neuzeit'];

const WONDERS = [
  { id: 'steinkreis', cat: 'kultur', era: 1, cost: 6, name: 'Steinkreis der Ahnen', mod: { cultureExtra: 1 }, text: 'Kultur legt 1 Marker mehr.' },
  { id: 'liederhalle', cat: 'kultur', era: 2, cost: 8, name: 'Halle der tausend Lieder', mod: { cultureReach: 1 }, text: 'Für Kultur gilt jedes Gelände als 1 Stufe leichter.' },
  { id: 'bernsteinhof', cat: 'kultur', era: 3, cost: 11, name: 'Bernsteinhof', mod: { tradeEvent: 2 }, text: '+2 Handelsmarker an jedem Markttag.' },
  { id: 'sternwarte', cat: 'wissen', era: 1, cost: 6, name: 'Sternwarte am Kap', mod: { techExtra: 1 }, text: 'Wissen rückt 1 Feld weiter vor.' },
  { id: 'muehlenwerk', cat: 'wissen', era: 2, cost: 8, name: 'Großes Mühlenwerk', mod: { production: 2 }, text: '+2 Produktion beim Bau von Weltwundern.' },
  { id: 'uhrenturm', cat: 'wissen', era: 3, cost: 11, name: 'Uhrenturm', mod: { techExtra: 2 }, text: 'Wissen rückt 2 Felder weiter vor.' },
  { id: 'leuchtfeuer', cat: 'handel', era: 1, cost: 6, name: 'Leuchtfeuer', mod: { caravanMove: 1 }, text: 'Händler ziehen 1 Feld weiter.' },
  { id: 'salzspeicher', cat: 'handel', era: 2, cost: 8, name: 'Salzspeicher', mod: { tokenCap: 1 }, text: 'Jede Fokuskarte fasst 4 statt 3 Handelsmarker.' },
  { id: 'kauffahrerhaus', cat: 'handel', era: 3, cost: 11, name: 'Haus der Kauffahrer', mod: { tradeEvent: 1, caravanMove: 1 }, text: '+1 Handelsmarker am Markttag, Händler ziehen 1 Feld weiter.' },
  { id: 'wachtwall', cat: 'wehr', era: 1, cost: 6, name: 'Wall der Wacht', mod: { defense: 1 }, text: '+1 Kampfwert bei jeder Verteidigung.' },
  { id: 'waffenschmiede', cat: 'wehr', era: 2, cost: 8, name: 'Waffenschmiede', mod: { attack: 1 }, text: '+1 Kampfwert bei eigenen Angriffen.' },
  { id: 'zitadelle', cat: 'wehr', era: 3, cost: 11, name: 'Zitadelle', mod: { defense: 1, attack: 1 }, text: '+1 Kampfwert bei Angriff und Verteidigung.' },
];
const WONDER = Object.fromEntries(WONDERS.map(w => [w.id, w]));

const TOWNS = [
  { id: 'bardenhof', type: 'kultur', name: 'Bardenhof', mod: { cultureReach: 1 }, text: 'Für Kultur gilt jedes Gelände als 1 Stufe leichter.' },
  { id: 'sternenhaus', type: 'wissen', name: 'Sternenhaus', mod: { techExtra: 1 }, text: 'Wissen rückt 1 Feld weiter vor.' },
  { id: 'salzmarkt', type: 'handel', name: 'Salzmarkt', mod: { caravanMove: 1 }, text: 'Händler ziehen 1 Feld weiter.' },
  { id: 'hammerwerk', type: 'bau', name: 'Hammerwerk', mod: { production: 1 }, text: '+1 Produktion beim Bau von Weltwundern.' },
  { id: 'eisenfeste', type: 'wehr', name: 'Eisenfeste', mod: { defense: 1 }, text: '+1 Kampfwert bei jeder Verteidigung.' },
  { id: 'lotsenhafen', type: 'handel', name: 'Lotsenhafen', mod: { caravanMove: 1 }, text: 'Händler ziehen 1 Feld weiter.' },
];

const NATURALS = [
  { id: 'klippen', name: 'Singende Klippen', res: 'bernstein' },
  { id: 'grotte', name: 'Perlmuttgrotte', res: 'perlen' },
  { id: 'salzsee', name: 'Weißer See', res: 'salz' },
  { id: 'rotberg', name: 'Roter Berg', res: 'eisen' },
  { id: 'faelle', name: 'Donnerfälle', res: 'salz' },
  { id: 'hain', name: 'Uralter Hain', res: 'bernstein' },
  { id: 'leuchtgrotte', name: 'Leuchtgrotte', res: 'perlen' },
  { id: 'schlund', name: 'Eisenschlund', res: 'eisen' },
];

/** Bezirke (Erweiterung): werfen am Markttag Handelsmarker auf ihre Fokuskarte ab. */
const DISTRICTS = {
  kultur: { name: 'Festplatz', adj: 'Felder', f: h => h.t === 'feld' },
  wissen: { name: 'Lehrhaus', adj: 'Gebirge oder Naturwunder', f: h => h.t === 'berg' },
  handel: { name: 'Kontorviertel', adj: 'Wasser', f: h => h.t === 'wasser' },
  bau: { name: 'Werkhof', adj: 'Wald', f: h => h.t === 'wald' },
  wehr: { name: 'Wehrhof', adj: 'Hügel', f: h => h.t === 'huegel' },
};
const GOV = { kultur: 'Ältestenrat', wissen: 'Gelehrtenrunde', handel: 'Kaufmannsrat', bau: 'Zunftordnung', wehr: 'Kriegsfürstentum', land: 'Landthing' };

const TECH = { 3: 2, 6: 2, 9: 2, 12: 3, 15: 3, 18: 3, 21: 4, 24: 4 };
const TECH_LOOP = 16;          // nach Feld 24 geht es bei Feld 16 weiter
const EVENTS = ['zug', 'markt', 'zug', 'rueck'];
const EVENTS_X = ['zug', 'markt', 'rueck', 'regierung', 'zug', 'markt'];
// Gemeinsame Partie: Die Plünderer ziehen öfter
const EVENTS_S = ['zug', 'markt', 'zug', 'rueck'];
const EVENTS_SX = ['zug', 'markt', 'zug', 'rueck', 'zug', 'regierung', 'markt', 'rueck'];
const EVENT_NAME = { zug: 'Plünderer ziehen', markt: 'Markttag', rueck: 'Plünderer kehren zurück', regierung: 'Regierungswechsel' };
const WONDER_ROUNDS = 3, WONDER_MARKS = 2;      // alle 3 Runden ein Marker je ausliegendem Weltwunder, mit dem 2. geht es aus dem Spiel
const MAX_CITIES = 8, FOG_REGIONS = 12, ARMY_GUARD = 2, FORT_GUARD = 6;

// ---------- Abfragen ----------
const P = (g, pid) => g.players[pid];
const cur = g => g.players[g.turn];
const T = g => g.types || TYPES;
const events = g => (g.sturm ? (g.x ? EVENTS_SX : EVENTS_S) : g.x ? EVENTS_X : EVENTS);
/** Inselgruppe: Händler und Armeen setzen über Wasser. */
const boats = g => g.form === 'inseln';
const nextEvent = g => events(g)[g.ev % events(g).length];
const barbAt = (g, k) => g.barbs.find(b => b.pos === k) || null;
const hexKeys = g => g.keys || (g.keys = Object.keys(g.hex));
/** Platz der Karte laut Leiste (Erweiterung: 1,1,2,3,4,5). */
function rawSlot(g, p, type) { const i = p.row.indexOf(type); return g.x ? SLOTS_X[i] : i + 1; }
/** Wirksamer Platz: die Regierungsform lässt ihre Karte einen Platz weiter rechts wirken. */
function slotOf(g, p, type) { return Math.min(5, rawSlot(g, p, type) + (p.gov === type ? 1 : 0)); }
/** Aktuelle Karte eines Spielers; auf Stufe I ersetzt in der Erweiterung die Clan-Sonderkarte die Startkarte. */
function cardDef(g, p, type) {
  const base = CARDS[type][p.lvl[type] - 1], u = CLANS[p.clan].unique;
  return g.x && p.lvl[type] === 1 && u && u.type === type ? Object.assign({}, base, u.card) : base;
}
function armiesAt(g, k) {
  const out = [];
  for (const p of g.players) (p.arm || []).forEach((a, i) => { if (a === k) out.push({ pid: p.id, i }); });
  return out;
}
/** Felder, die niemand betreten oder besetzen kann: der Vulkan selbst und frische Lava. */
const blocked = (g, k) => !!g.vulkan && (g.vulkan.k === k || !!g.hex[k].lava);
const rivalArmy = (g, pid, k) => (g.sturm ? null : armiesAt(g, k).find(a => a.pid !== pid) || null);      // gemeinsam gibt es keine Rivalen

function mods(g, pid) {
  const m = { cultureExtra: 0, cultureReach: 0, techExtra: 0, caravanMove: 0, production: 0, attack: 0, defense: 0, tradeEvent: 0, tokenCap: 0, forest: 0 };
  const add = o => { for (const k in o) m[k] += o[k]; };
  const p = P(g, pid);
  add(CLANS[p.clan].mod);
  for (const k of hexKeys(g)) { const c = g.hex[k].city; if (c && c.o === pid && c.w) add(WONDER[c.w].mod); }
  for (const i of p.towns) add(TOWNS[g.towns[i].def].mod);
  if (p.sage && p.sage.length) for (const s of EilandSagen.weg(p.clan, p.sage)) if (s.aus.fx.mod) add(s.aus.fx.mod);
  return m;
}
const tokenCap = (g, pid) => 3 + mods(g, pid).tokenCap;
function room(g, pid) { const p = P(g, pid), cap = tokenCap(g, pid); return T(g).reduce((s, t) => s + Math.max(0, cap - p.tok[t]), 0); }
/** Nach welcher Runde das ausliegende Weltwunder einer Art aus dem Spiel geht; null, wenn es das letzte seiner Art ist und bleibt. */
function wonderExit(g, c) { return g.market[c].length > 1 ? WONDER_ROUNDS * (Math.ceil(g.round / WONDER_ROUNDS) + Math.max(0, WONDER_MARKS - 1 - g.disc[c])) : null; }
const wonderCost = (g, id) => Math.max(1, WONDER[id].cost - ((g.disc && g.disc[WONDER[id].cat]) || 0));

/** Schwierigkeit eines Feldes; settle=true berücksichtigt Clan-Boni beim Besiedeln. */
function diff(g, pid, k, settle) {
  const h = g.hex[k];
  if (h.nat != null) return 5;
  if (h.town != null) return 1;
  if (settle && h.t === 'wald' && mods(g, pid).forest) return 2;
  return TERRAIN[h.t].d;
}
function friendly(g, pid, k) {
  const h = g.hex[k];
  return h.owner === pid || (h.city != null && h.city.o === pid) || (h.town != null && g.towns[h.town].lord === pid);
}
const friendlyKeys = (g, pid) => hexKeys(g).filter(k => friendly(g, pid, k));
const cityKeys = (g, pid) => hexKeys(g).filter(k => g.hex[k].city && g.hex[k].city.o === pid);
const wondersOf = (g, pid) => cityKeys(g, pid).map(k => g.hex[k].city.w).filter(Boolean);
const districtKeys = (g, pid) => hexKeys(g).filter(k => g.hex[k].dist && g.hex[k].owner === pid);
const fortKeys = (g, pid) => hexKeys(g).filter(k => g.hex[k].fort && g.hex[k].city && g.hex[k].city.o === pid);

/** Eine Stadt ist erschlossen, wenn alle Nachbarfelder eigene Marker tragen oder keine tragen können. */
function isMature(g, k) {
  const h = g.hex[k];
  if (!h.city) return false;
  for (const n of neighbors(g, k)) {
    const x = g.hex[n];
    if (x.t === 'wasser' || x.town != null || x.city || x.fog || x.fort || blocked(g, n)) continue;
    if (x.owner !== h.city.o) return false;
  }
  return true;
}
const matureCount = (g, pid) => cityKeys(g, pid).filter(k => isMature(g, k)).length;
function adjReinforced(g, pid, k) { return neighbors(g, k).filter(n => g.hex[n].owner === pid && g.hex[n].rf).length; }
function nearFriendly(g, pid, k, range) { return friendlyKeys(g, pid).some(f => dist(f, k) <= range); }
/** Ertrag eines Bezirks der Art d auf Feld k: 1 plus 1 je passendem Nachbarfeld, höchstens 3. */
function districtYield(g, k, d) { return Math.min(3, 1 + neighbors(g, k).filter(n => !g.hex[n].fog && DISTRICTS[d].f(g.hex[n])).length); }

// ---------- Protokoll ----------
function log(g, pid, text) { g.log.push({ r: g.round, p: pid, t: text }); if (g.log.length > 250) g.log.shift(); }
const nm = (g, pid) => P(g, pid).name;

// ---------- Kartenaufbau ----------
/** Inselformen. Die gewohnte Insel bleibt der Standard; nur bei den anderen steht g.form im Spielstand. */
const FORMEN = {
  insel: { name: 'Große Insel', text: 'Zusammenhängendes Land, alle Wege stehen offen.' },
  inseln: { name: 'Inselgruppe', text: 'Jeder Clan beginnt auf seiner eigenen Insel. Händler und Armeen fahren mit Booten übers Wasser.' },
  lagune: { name: 'Ringinsel', text: 'In der Mitte liegt eine Lagune. Jeder Weg führt außen herum, die Nachbarn sind nah.' },
  fjorde: { name: 'Fjorde', text: 'Tiefe Fjorde trennen die Clans. Über Land treffen sich alle nur in der Mitte.' },
};
/** Szenarien, die Ziel oder Insel verändern. Welches gespielt wird, zeigt g.krone oder g.vulkan; „Gemeinsam“ steht in g.sturm. */
const SZENEN = {
  krone: { name: 'Die versunkene Krone', x: true },      // x: braucht Neuland, denn ohne Nebel und Armeen gibt es nichts zu finden und zu rauben
  vulkan: { name: 'Der Vulkan erwacht' },
};
const szeneOf = g => (g.krone ? 'krone' : g.vulkan ? 'vulkan' : null);
/** Wasserfelder, die eine Inselform ausmachen. Ein Sund verläuft auf der Mittellinie zwischen zwei Punkten und ist nirgends unterbrochen:
    Nachbarfelder sind 1 voneinander entfernt, also kann keines auf jeder Seite weiter als 0,5 von der Linie weg liegen. */
function sounds(g, form, n, R, caps, corner, mid) {
  const out = new Set(), at = k => { const [q, r] = coord(k); return [q + r / 2, r * Math.sqrt(3) / 2]; };
  if (form === 'lagune') {
    const L = n <= 2 ? 2 : 3;
    for (const k of hexKeys(g)) { const dc = dist(k, '0,0'); if (dc < L || (dc === L && rnd(g) < 0.65)) out.add(k); }
    return out;
  }
  const sites = (form === 'fjorde' ? caps : [...caps, '0,0', ...(n === 2 ? [mid(1, 2), mid(4, 5)] : n === 3 ? [corner(1), corner(3), corner(5)] : [])]).map(at);
  for (const k of hexKeys(g)) {
    const dc = dist(k, '0,0');
    if (form === 'fjorde' && (dc < 2 || dc > R)) continue;      // in der Mitte und hinter dem Nebel bleibt Land
    const [px, py] = at(k), d2 = sites.map(([sx, sy]) => (px - sx) ** 2 + (py - sy) ** 2), i = d2.indexOf(Math.min(...d2));
    if (sites.some(([sx, sy], j) => j !== i && (d2[j] - d2[i]) / (2 * Math.hypot(sx - sites[i][0], sy - sites[i][1])) <= 0.5001)) out.add(k);
  }
  return out;
}
function genMap(g, n) {
  const x = !!g.x, form = g.form || 'insel', R = (n <= 2 ? 5 : n <= 4 ? 6 : 7) + (form === 'inseln' || form === 'lagune' || (form === 'fjorde' && n === 4) ? 1 : 0), d = R - 2, RW = x ? R + 2 : R;
  const landPool = ['weide', 'weide', 'weide', 'weide', 'weide', 'feld', 'feld', 'feld', 'feld', 'wald', 'wald', 'wald', 'wald', 'huegel', 'huegel', 'huegel', 'berg', 'berg', 'berg'];
  const land = () => landPool[rint(g, landPool.length)];
  for (let attempt = 0; attempt < 600; attempt++) {
    const hex = {};
    for (let q = -RW; q <= RW; q++) for (let r = Math.max(-RW, -q - RW); r <= Math.min(RW, -q + RW); r++)
      hex[key(q, r)] = { q, r, t: 'weide', owner: null, rf: false, city: null, town: null, nat: null, spawn: null, res: null, fog: false, reg: null, fort: false, dist: null };
    g.hex = hex; g.keys = null; g.R = R;
    const keys = hexKeys(g);
    const corner = i => key(DIRS[i][0] * d, DIRS[i][1] * d);
    const mid = (i, j) => key(Math.round((DIRS[i][0] + DIRS[j][0]) * d / 2), Math.round((DIRS[i][1] + DIRS[j][1]) * d / 2));
    const rd = ring(d);
    const caps = n === 2 ? [corner(0), corner(3)] : n === 3 ? [corner(0), corner(2), corner(4)]
      : n === 4 ? [corner(0), mid(1, 2), corner(3), mid(4, 5)] : [0, 1, 2, 3, 4].map(i => rd[Math.round(i * rd.length / 5)]);
    for (const k of keys) {
      const dc = dist(k, '0,0'), h = hex[k];
      if (dc > R) { h.fog = true; h.t = rnd(g) < 0.14 ? 'wasser' : land(); }
      else if (dc === R) h.t = rnd(g) < (x ? 0.2 : 0.82) ? 'wasser' : land();
      else h.t = rnd(g) < 0.07 ? 'wasser' : land();
    }
    const sund = form === 'insel' ? new Set() : sounds(g, form, n, R, caps, corner, mid);
    for (const k of sund) hex[k].t = 'wasser';
    if (g.vulkan) hex[g.vulkan.k].t = 'berg';
    if (x) for (const rad of [R + 1, R + 2]) { const rg = ring(rad); rg.forEach((k, i) => { hex[k].reg = Math.floor(i * FOG_REGIONS / rg.length); }); }
    caps.forEach((k, i) => {
      for (const y of keys) if (dist(y, k) <= 2 && hex[y].t === 'wasser' && !sund.has(y)) hex[y].t = land();
      hex[k].t = 'feld'; hex[k].city = { o: i, cap: true, w: null };
      const rg = shuffle(g, ['weide', 'weide', 'weide', 'feld', 'feld', 'wald']);
      neighbors(g, k).forEach((nk, j) => { hex[nk].t = rg[j]; });
    });
    const free = k => hex[k].t !== 'wasser' && !hex[k].city && hex[k].town == null && hex[k].nat == null && hex[k].spawn == null && !hex[k].res && !hex[k].fort && !blocked(g, k);
    const far = (k, list, min) => list.every(o => dist(k, o) >= min);
    const pick = (count, ok) => {
      const out = [];
      for (const k of shuffle(g, keys.slice())) { if (out.length >= count) break; if (free(k) && ok(k, out)) out.push(k); }
      return out.length === count ? out : null;
    };
    const core = k => !hex[k].fog && dist(k, '0,0') <= R - 1;
    const townKs = pick(n + 1, (k, out) => core(k) && far(k, caps, 3) && far(k, out, 3));
    if (!townKs) continue;
    const defs = shuffle(g, TOWNS.map((_, i) => i));
    g.towns = townKs.map((k, i) => { hex[k].town = i; hex[k].t = 'weide'; return { def: defs[i % defs.length], k, lord: null }; });
    const natKs = pick(n <= 2 ? 3 : 4, (k, out) => core(k) && far(k, caps, 2) && far(k, townKs, 2) && far(k, out, 3));
    if (!natKs) continue;
    const spawnKs = pick(n + 1 + (g.sturm && !x ? 1 : 0), (k, out) => core(k) && far(k, caps, 3) && far(k, townKs, 2) && far(k, natKs, 2) && far(k, out, 3));
    if (!spawnKs) continue;
    let fortKs = [];
    if (x) {
      // Neuland im Nebel: Festungen, weitere Lager, Naturwunder und Rohstoffe
      const regs = shuffle(g, Array.from({ length: FOG_REGIONS }, (_, i) => i));
      for (const rg of regs) {
        if (fortKs.length >= n + 1) break;
        const c = shuffle(g, keys.filter(k => hex[k].reg === rg && dist(k, '0,0') === R + 1 && hex[k].t !== 'wasser' && far(k, fortKs, 4)));
        if (c.length) fortKs.push(c[0]);
      }
      if (fortKs.length < n + 1) continue;
      fortKs.forEach(k => { hex[k].fort = true; hex[k].t = 'wald'; });
      const fogFree = (k, out, min) => hex[k].fog && far(k, fortKs, 2) && far(k, out, min);
      const natX = pick(2, (k, out) => fogFree(k, out, 5)); if (!natX) continue;
      natKs.push(...natX);
      const spX = pick(n <= 2 ? 2 : 3, (k, out) => fogFree(k, out, 4) && far(k, natX, 2)); if (!spX) continue;
      spawnKs.push(...spX);
    }
    const ndefs = shuffle(g, NATURALS.map((_, i) => i));
    g.nats = natKs.map((k, i) => { hex[k].nat = i; hex[k].t = 'berg'; return { def: ndefs[i], k, holder: null }; });
    spawnKs.forEach((k, i) => { hex[k].spawn = i; });
    g.barbs = spawnKs.map((k, i) => ({ id: i, home: k, pos: k }));
    const resKs = [];
    let okRes = true;
    for (const rt of Object.keys(RES)) {
      const ks = pick(n <= 2 ? 2 : 3, (k, out) => !hex[k].fog && far(k, caps, 1) && far(k, resKs, 2) && far(k, out, 3) && neighbors(g, k).every(y => hex[y].town == null));
      if (!ks) { okRes = false; break; }
      ks.forEach(k => { hex[k].res = rt; resKs.push(k); });
      if (x) { const fx = pick(1, k => hex[k].fog && far(k, resKs, 2)); if (!fx) { okRes = false; break; } hex[fx[0]].res = rt; resKs.push(fx[0]); }
    }
    if (!okRes) continue;
    // Alles Wichtige muss über Land erreichbar sein (Festungen auch durch das Neuland).
    const flood = fogToo => {
      const seen = new Set([caps[0]]), stack = [caps[0]];
      while (stack.length) for (const y of neighbors(g, stack.pop())) if ((hex[y].t !== 'wasser' || boats(g)) && !blocked(g, y) && (fogToo || !hex[y].fog) && !seen.has(y)) { seen.add(y); stack.push(y); }
      return seen;
    };
    const seen = flood(false);
    if (![...caps, ...townKs, ...natKs.filter(k => !hex[k].fog), ...spawnKs.filter(k => !hex[k].fog)].every(k => seen.has(k))) continue;
    if (x) { const all = flood(true); if (!fortKs.every(k => all.has(k))) continue; if (g.krone && !hideCrown(g, all, far)) continue; }
    return;
  }
  throw new Error('Kartenaufbau fehlgeschlagen');
}

function newGame(cfg) {
  const n = cfg.players.length, x = !!cfg.x;
  if (cfg.szene && (!SZENEN[cfg.szene] || cfg.sturm)) throw new Error('Unbekanntes Szenario');
  if (cfg.szene && SZENEN[cfg.szene].x && !x) throw new Error('Dieses Szenario braucht Neuland');
  if (n < 2 || n > (x ? 5 : 4)) throw new Error(x ? '2 bis 5 Spieler' : '2 bis 4 Spieler');
  const types = x ? X_TYPES : TYPES;
  const g = {
    v: 1, x, types: types.slice(), need: x ? 4 : 3, rng: (cfg.seed != null ? cfg.seed : Math.floor(Math.random() * 4294967296)) | 0,
    round: 1, turn: 0, phase: 'choose', cont: null, locked: false, players: [], hex: {}, R: 0,
    towns: [], nats: [], barbs: [], market: {}, disc: {}, victory: [], ev: 0, log: [], queue: [], res: null,
    winner: null, combatLog: null, eventLog: null, seq: 0,
  };
  g.len = LENGTHS[cfg.len] ? cfg.len : 2;      // Partielänge: bestimmt nur, wie schwer die Siegziele sind
  if (cfg.form && cfg.form !== 'insel') { if (!FORMEN[cfg.form]) throw new Error('Unbekannte Inselform'); g.form = cfg.form; g.v = 2; }
  if (cfg.sturm) { g.sturm = sturmPlan(n, x, g.len, g.form); g.v = 2; }
  if (cfg.szene === 'krone') { g.krone = { ziel: 1 + g.len, teile: [] }; g.v = 3; }
  if (cfg.szene === 'vulkan') { g.vulkan = { k: '0,0', ziele: [], n: 0 }; g.v = 3; }
  if (cfg.sagen) { g.sagen = true; g.sageLog = null; }      // Clan-Geschichten nur auf Wunsch; ohne sie ändert sich kein Würfelwurf
  cfg.players.forEach((pc, i) => {
    const c = CLANS[pc.clan];
    if (!c) throw new Error('Unbekannter Clan');
    const zero = () => Object.fromEntries(types.map(t => [t, 0]));
    const p = {
      id: i, name: pc.name || c.name, clan: pc.clan, row: c.row.slice(),
      lvl: Object.fromEntries(types.map(t => [t, 1])), tok: zero(),
      tech: 0, top: false, res: { bernstein: 0, perlen: 0, salz: 0, eisen: 0 }, natUsed: [],
      car: [null], towns: [], pacts: [], kills: 0, done: Array(x ? 5 : 3).fill(false),
    };
    if (g.sagen) p.sage = [];
    if (x) { p.row.unshift('land'); p.arm = [null]; p.gov = null; p.explored = 0; }
    g.players.push(p);
  });
  genMap(g, n);
  for (const c of CATS) { g.market[c] = WONDERS.filter(w => w.cat === c).sort((a, b) => a.era - b.era).map(w => w.id); g.disc[c] = 0; }
  const baseIdx = VICTORY.map((v, i) => i).filter(i => !VICTORY[i].x);
  if (x) {
    const fort = VICTORY.findIndex(v => v.keep), rest = shuffle(g, VICTORY.map((_, i) => i).filter(i => i !== fort));
    g.victory = shuffle(g, [fort, ...rest.slice(0, 4)]);
  } else g.victory = shuffle(g, baseIdx).slice(0, 3);
  log(g, null, g.sturm ? 'Die Clans verbünden sich gegen die Plünderer.' : g.krone ? 'Die Clans suchen die Bruchstücke der versunkenen Krone.' : g.vulkan ? 'Die Clans besiedeln eine Insel mit einem Vulkan.' : 'Die Besiedlung der Insel beginnt.');
  return g;
}

// ---------- Die versunkene Krone ----------
/* g.krone: { ziel: so viele Bruchstücke braucht ein Clan zu Hause, teile: [{ k: Feld, tr: null | [Clan, 'arm' | 'car', Nummer], heim: null | Clan }] }
   Die Bruchstücke liegen im Nebel. Wer mit einer Armee oder einem Händler ohne Last auf dem Feld steht, hebt eines auf; in der eigenen Hauptstadt ist es zu Hause.
   Es gibt mindestens so viele, dass ein Clan das Ziel erreicht hat, wenn alle zu Hause sind, und fast in jedem Gebiet liegt eines. Die Siegkarten zählen nicht. */
const crownHome = (g, pid) => g.krone.teile.filter(t => t.heim === pid).length;
/** Das Bruchstück, das diese Figur trägt. art: 'arm' oder 'car' */
const crownLoad = (g, pid, art, i) => (g.krone && g.krone.teile.find(t => t.tr && t.tr[0] === pid && t.tr[1] === art && t.tr[2] === i)) || null;
/** Offen liegende Bruchstücke auf Feld k. */
const crownAt = (g, k) => (g.krone && !g.hex[k].fog ? g.krone.teile.filter(t => t.heim == null && !t.tr && t.k === k) : []);
/** Verteilt die Bruchstücke möglichst gleichmäßig auf die Gebiete im Nebel. erreichbar: Felder, zu denen ein Weg führt */
function hideCrown(g, erreichbar, far) {
  const teile = [], je = {}, zahl = Math.max(g.players.length * (g.krone.ziel - 1) + 1, 8 + g.players.length);
  const ks = shuffle(g, hexKeys(g).filter(k => { const h = g.hex[k]; return h.fog && h.t !== 'wasser' && !h.fort && h.nat == null && h.spawn == null && erreichbar.has(k); }));
  while (teile.length < zahl) {
    const frei = ks.filter(k => far(k, teile, 2)).sort((a, b) => (je[g.hex[a].reg] || 0) - (je[g.hex[b].reg] || 0));
    if (!frei.length) return false;
    teile.push(frei[0]); je[g.hex[frei[0]].reg] = (je[g.hex[frei[0]].reg] || 0) + 1;
  }
  g.krone.teile = teile.map(k => ({ k, tr: null, heim: null }));
  return true;
}
/** Nach jeder Aktion: Bruchstücke wandern mit ihren Trägern, fallen, werden geraubt, aufgehoben und kommen nach Hause. */
function crownStep(g) {
  const T = g.krone.teile, name = art => (art === 'arm' ? 'eine Armee' : 'ein Händler');
  for (const t of T) {
    if (!t.tr) continue;
    const [pid, art, i] = t.tr, wo = P(g, pid)[art][i];
    if (wo == null) { t.tr = null; log(g, pid, 'verliert ein Bruchstück der Krone.'); continue; }      // geschlagen oder vertrieben: Es bleibt liegen, wo die Figur stand
    t.k = wo;
    const h = g.hex[wo], feind = art === 'car' ? armiesAt(g, wo).find(a => a.pid !== pid) : null;
    if (feind) {
      P(g, pid).car[i] = null; t.tr = null; tat(g, { an: pid, von: feind.pid, art: 'krone', k: wo });
      log(g, feind.pid, `überfällt einen Händler von ${nm(g, pid)} und erbeutet ein Bruchstück der Krone.`);
    } else if (h.city && h.city.cap && h.city.o === pid) {
      t.tr = null; t.heim = pid; if (art === 'car') P(g, pid).car[i] = null;      // der Händler ist wieder im Lager
      log(g, pid, `bringt ein Bruchstück der Krone nach Hause (${crownHome(g, pid)} von ${g.krone.ziel}).`);
    }
  }
  const erst = cur(g).id;
  for (const t of T) {
    if (t.tr || t.heim != null || g.hex[t.k].fog) continue;
    const da = [];
    for (const art of ['arm', 'car']) for (const p of g.players) p[art].forEach((k, i) => { if (k === t.k && !crownLoad(g, p.id, art, i)) da.push([p.id, art, i]); });
    const w = da.find(d => d[1] === 'arm') || da.find(d => d[0] === erst) || da[0];
    if (w) { t.tr = w; log(g, w[0], `hebt ein Bruchstück der Krone auf, ${name(w[1])} trägt es.`); }
  }
  const sieger = g.players.find(p => crownHome(g, p.id) >= g.krone.ziel);
  if (sieger && g.winner == null) {
    g.winner = sieger.id; g.queue = []; g.res = null; g.cont = null;
    log(g, sieger.id, `hat ${g.krone.ziel} Bruchstücke der Krone zu Hause und gewinnt.`);
  }
}
/** Eine Armee plündert eine Hauptstadt: Hat sie die Hände frei, nimmt sie ein Bruchstück mit. */
function crownLoot(g, pid, army, def) {
  const t = g.krone.teile.find(y => y.heim === def);
  if (!t || army == null || crownLoad(g, pid, 'arm', army)) return false;
  t.heim = null; t.tr = [pid, 'arm', army]; t.k = P(g, pid).arm[army];
  return true;
}

// ---------- Der Vulkan erwacht ----------
/* g.vulkan: { k: Feld des Vulkans, ziele: Felder, die der nächste Ausbruch trifft, n: Zahl der Ausbrüche }
   Alle 3 Runden bricht er aus, eine Runde vorher glühen die Ziele. Getroffene Felder tragen h.lava und sind gesperrt, bis der nächste Ausbruch sie zu
   fruchtbarer Asche (h.asche) macht. Städte, Freie Orte, Festungen und Naturwunder bleiben verschont. */
const LAVA_TAKT = 3, ASCHE = 2;
/** Nach welcher Runde der Vulkan das nächste Mal ausbricht. */
const nextEruption = g => LAVA_TAKT * Math.ceil((g.round + (g.eventLog && g.eventLog.round === g.round ? 1 : 0)) / LAVA_TAKT);      // nach dem Ereignis zählt schon die nächste Runde
const lavaOk = (g, k) => { const h = g.hex[k]; return h.t !== 'wasser' && !h.fog && !h.fort && !h.city && h.town == null && h.nat == null && !blocked(g, k); };
function volcanoAims(g) {
  const V = g.vulkan, zahl = 2 + g.players.length, ks = hexKeys(g).filter(k => lavaOk(g, k));
  let weit = 2 + V.n, l = [];
  for (; weit <= g.R; weit++) { l = ks.filter(k => dist(k, V.k) <= weit); if (l.length >= 2 * zahl) break; }      // jeder Ausbruch reicht ein Feld weiter
  return shuffle(g, l).slice(0, zahl);
}
/** Am Rundenende: warnen oder ausbrechen. Liefert die Zeilen für das Ereignis und die getroffenen Felder. */
function volcanoStep(g) {
  const V = g.vulkan, lines = [], lava = [];
  if (g.round % LAVA_TAKT === LAVA_TAKT - 1) {
    V.ziele = volcanoAims(g);
    if (V.ziele.length) lines.push(`Der Vulkan grollt. ${V.ziele.length} Felder glühen, dort schlägt am Ende der nächsten Runde Lava ein.`);
  } else if (g.round % LAVA_TAKT === 0 && V.ziele.length) {
    let kalt = 0;
    for (const k of hexKeys(g)) if (g.hex[k].lava) { g.hex[k].lava = false; g.hex[k].asche = true; kalt++; }
    for (const k of V.ziele) {
      if (!lavaOk(g, k)) continue;      // inzwischen steht dort eine Stadt
      const h = g.hex[k], weg = {}, opfer = pid => (weg[pid] = weg[pid] || {});
      if (h.owner != null) Object.assign(opfer(h.owner), { f: 1 }, h.dist ? { d: h.dist } : null);
      for (const p of g.players) for (const art of ['arm', 'car']) (p[art] || []).forEach((y, i) => { if (y === k) { p[art][i] = null; opfer(p.id)[art === 'arm' ? 'a' : 'h'] = 1; } });
      const b = barbAt(g, k); if (b) b.pos = null;
      Object.assign(h, { owner: null, rf: false, dist: null, res: null, asche: false, lava: true }); lava.push(k);
      for (const pid in weg) {
        const { f, ...x } = weg[pid], was = [f && `ein Feld${x.d ? ' samt ' + DISTRICTS[x.d].name : ''}`, x.a && 'eine Armee', x.h && 'einen Händler'].filter(Boolean).join(' und ');
        tat(g, Object.assign({ an: +pid, von: null, art: 'lava', k }, f ? { f } : null, x)); log(g, +pid, `verliert durch Lava ${was}.`);
      }
    }
    V.ziele = []; V.n++;
    lines.push(`Der Vulkan bricht aus. Lava bedeckt ${lava.length} Felder, bis zum nächsten Ausbruch kann sie niemand betreten.`);
    if (kalt) lines.push(`${kalt} ${kalt === 1 ? 'Lavafeld ist' : 'Lavafelder sind'} erkaltet: Wer die Asche besiedelt, erhält ${ASCHE} Handelsmarker.`);
  }
  return { lines, lava };
}
/** Wer ein Feld voller Asche nimmt, erntet einmal. */
function harvestAsh(g, pid, k) { if (g.hex[k].asche) { g.hex[k].asche = false; gainFree(g, pid, ASCHE, 'Fruchtbare Asche', k); } }

// ---------- Gemeinsam gegen die Plünderer ----------
/* g.sturm: { ziel: so viele Lager müssen fallen, frist: letzte Runde, not: Verwüstung bisher, max: dabei ist die Insel verloren,
              von: zerstörte Lager je Clan, ende: null | 'sieg' | 'niederlage' }
   Alle Clans gewinnen oder verlieren zusammen, g.winner bleibt leer und die Siegkarten zählen nicht. Ein zerstörtes Lager trägt b.tot = Clan + 1. */
/** Ziel und Frist sind mit KI-Partien so eingestellt, dass normale KI-Clans etwa drei von vier Partien gewinnen. */
function sturmPlan(n, x, len, form) {
  const weit = form === 'inseln' || form === 'lagune' ? 1 : 0;
  return { ziel: n - 1 + len + (x && n > 2 ? 1 : 0), frist: 7 + 3 * len + (x ? 2 + len + weit : 0) + weit + (n === 2 ? 1 : n > 3 ? (x ? -2 : -1) : 0), not: 0, max: 2 * n + 3 + len, von: Array(n).fill(0), ende: null };
}
const razed = g => g.sturm.von.reduce((a, b) => a + b, 0);
function endStorm(g, how) {
  g.sturm.ende = how; g.queue = []; g.res = null; g.cont = null;
  log(g, null, how === 'sieg' ? 'Die Plünderer sind geschlagen. Alle Clans gewinnen gemeinsam.' : 'Die Plünderer behalten die Insel. Alle Clans verlieren gemeinsam.');
}
/** Ein Lager fällt, wenn seine Plünderer dort geschlagen werden oder es nach ihrer Vertreibung jemand besetzt. */
function raze(g, pid, b) {
  b.pos = null; b.tot = pid + 1; g.hex[b.home].spawn = null; g.sturm.von[pid]++;
  log(g, pid, `zerstört ein Lager der Plünderer (${razed(g)} von ${g.sturm.ziel}).`);
  if (razed(g) >= g.sturm.ziel) endStorm(g, 'sieg'); else gainFree(g, pid, 1, 'Lager zerstört', b.home);
}
function razeOccupied(g) {
  for (const b of g.barbs) {
    if (b.tot || b.pos != null || g.sturm.ende) continue;
    const h = g.hex[b.home], a = armiesAt(g, b.home)[0], pid = h.city ? h.city.o : h.owner != null ? h.owner : a ? a.pid : null;
    if (pid != null) raze(g, pid, b);
  }
}
/** Wohin Plünderer aus k in Richtung dir kämen. Bei der Inselgruppe rudern sie über ein einzelnes Wasserfeld. */
function raidStep(g, k, dir) {
  const [dq, dr] = DIRS[dir]; let [q, r] = coord(k), h = g.hex[key(q + dq, r + dr)]; q += dq; r += dr;
  if (h && h.t === 'wasser' && boats(g)) { q += dq; r += dr; h = g.hex[key(q, r)]; }
  const to = key(q, r);
  return !h || h.t === 'wasser' || h.fog || h.fort || h.town != null || blocked(g, to) || barbAt(g, to) || armiesAt(g, to).length ? null : to;
}
/** Gemeinsame Partie: Richtung zum nächsten Feld eines Clans, auf dem kürzesten begehbaren Weg. Bei Gleichstand entscheidet das Los. */
function raidDir(g, from) {
  const goal = k => g.hex[k].owner != null || !!g.hex[k].city, seen = new Set([from]);
  let front = shuffle(g, [0, 1, 2, 3, 4, 5]).map(dir => ({ dir, k: raidStep(g, from, dir) })).filter(o => o.k);
  while (front.length) {
    const next = [];
    for (const o of front) {
      if (seen.has(o.k)) continue;
      seen.add(o.k);
      if (goal(o.k)) return o.dir;
      for (let i = 0; i < 6; i++) { const k = raidStep(g, o.k, i); if (k && !seen.has(k)) next.push({ dir: o.dir, k }); }
    }
    front = next;
  }
  return null;
}

// ---------- Siegkarten ----------
/* z: Zielwert je Partielänge (kurz, normal, lang); text und f bekommen den Wert der laufenden Partie.
   Die Schlüssel tragen noch die Zahlen der normalen Länge. */
const LENGTHS = { 1: 'Kurz', 2: 'Normal', 3: 'Lang' };
const lordOf = (g, pid) => g.towns.filter(y => y.lord === pid).length;
const terrains = (g, pid) => { const n = {}; for (const k of friendlyKeys(g, pid)) if (g.hex[k].town == null) n[g.hex[k].t] = (n[g.hex[k].t] || 0) + 1; return Object.values(n); };
/** Schritte bis zum zweiten Erreichen von Feld 24: 24 für die erste Runde auf der Scheibe, 9 für die zweite. */
function techSteps(p) { const n = p.tops || (p.top ? 1 : 0); return !n ? p.tech : n > 1 ? 33 : p.tech === 24 ? 24 : 24 + p.tech - TECH_LOOP + 1; }
const AGENDA = {
  cities5: { z: [4, 5, 7], text: z => `${z} Städte besitzen`, f: (g, p) => cityKeys(g, p.id).length },
  mature3: { z: [2, 3, 4], text: z => `${z} erschlossene Städte besitzen`, f: (g, p) => matureCount(g, p.id) },
  wonders2: { z: [2, 2, 3], text: z => `${z} Weltwunder besitzen`, f: (g, p) => wondersOf(g, p.id).length },
  // lang: Die Stadt lässt sich immer noch erschließen, auch wenn kein Weltwunder mehr zu haben ist
  era3: { z: [1, 1, 1], text: (z, len) => ['', '1 Weltwunder der Blütezeit oder Neuzeit besitzen', '1 Weltwunder der Neuzeit besitzen', '1 Weltwunder der Neuzeit in einer erschlossenen Stadt'][len],
    f: (g, p, z, len) => cityKeys(g, p.id).filter(k => { const w = g.hex[k].city.w; return w && WONDER[w].era >= (len === 1 ? 2 : 3) && (len < 3 || isMature(g, k)); }).length },
  tech24: { z: [15, 24, 33], text: z => (z === 33 ? 'Feld 24 der Wissensscheibe zweimal erreichen' : `Feld ${z} der Wissensscheibe erreichen`), f: (g, p) => techSteps(p) },
  nat2: { z: [1, 2, 3], text: z => `${z} Naturwunder halten`, f: (g, p) => g.nats.filter(y => y.holder === p.id).length },
  towns2: { z: [2, 2, 3], text: z => `${z} Freie Orte erobert halten`, f: (g, p) => lordOf(g, p.id) },
  kills4: { z: [3, 4, 6], text: z => `${z} Plünderer vertreiben`, f: (g, p) => p.kills },
  diplo3: { z: [2, 3, 4], text: z => `${z} Bündniskarten halten`, f: (g, p) => p.towns.length + p.pacts.length },
  res3: { z: [2, 3, 4], text: z => `${z} verschiedene Rohstoffe im Vorrat`, f: (g, p) => Object.keys(RES).filter(r => p.res[r] > 0 || g.nats.some(y => y.holder === p.id && NATURALS[y.def].res === r)).length },
  land18: { z: [14, 18, 28], text: z => `${z} eigene Felder`, f: (g, p) => friendlyKeys(g, p.id).length },
  terr5: { z: [4, 5, 10], text: z => (z === 10 ? 'Je 2 eigene Felder auf allen 5 Geländearten' : z === 5 ? 'Eigene Felder auf allen 5 Geländearten' : `Eigene Felder auf ${z} verschiedenen Geländearten`),
    f: (g, p, z) => terrains(g, p.id).reduce((n, x) => n + Math.min(x, z === 10 ? 2 : 1), 0) },
  forts2: { z: [1, 2, 3], text: z => `${z} ${z === 1 ? 'Festung' : 'Festungen'} halten`, f: (g, p) => fortKeys(g, p.id).length },
  forttown: { z: [1, 2, 3], text: z => ['', '1 eroberten Freien Ort halten', '1 Festung und 1 eroberten Freien Ort halten', '2 Festungen und 1 eroberten Freien Ort halten'][z],
    f: (g, p, z) => Math.min(z - 1, fortKeys(g, p.id).length) + Math.min(1, lordOf(g, p.id)) },
  explore3: { z: [2, 3, 4], text: z => `${z} Gebiete im Nebel entdecken`, f: (g, p) => p.explored || 0 },
  newland6: { z: [4, 6, 10], text: z => `${z} eigene Felder im Neuland`, f: (g, p) => friendlyKeys(g, p.id).filter(k => g.hex[k].reg != null).length },
  dist4: { z: [3, 4, 5], text: z => `${z} Bezirke besitzen`, f: (g, p) => districtKeys(g, p.id).length },
  rich2: { z: [1, 2, 3], text: z => `${z} ${z === 1 ? 'Bezirk' : 'Bezirke'} mit vollem Ertrag (3 Handelsmarker)`, f: (g, p) => districtKeys(g, p.id).filter(k => districtYield(g, k, g.hex[k].dist) >= 3).length },
};
const lenOf = g => (LENGTHS[g.len] ? g.len : 2);      // ältere Partien haben keine Länge und spielen normal
const goalOf = (g, id) => AGENDA[id].z[lenOf(g) - 1];
const agendaText = (g, id) => AGENDA[id].text(goalOf(g, id), lenOf(g));
const VICTORY = [
  { name: 'Blühendes Reich', ag: ['cities5', 'mature3'] },
  { name: 'Ruhm der Baumeister', ag: ['wonders2', 'era3'] },
  { name: 'Licht der Erkenntnis', ag: ['tech24', 'nat2'] },
  { name: 'Eiserne Hand', ag: ['towns2', 'kills4'] },
  { name: 'Weites Netz', ag: ['diplo3', 'res3'] },
  { name: 'Herren der Wildnis', ag: ['land18', 'terr5'] },
  { name: 'Herr der Festen', ag: ['forts2', 'forttown'], x: true, keep: true },   // keep: muss erfüllt bleiben
  { name: 'Ruf der Ferne', ag: ['explore3', 'newland6'], x: true },
  { name: 'Stadt und Land', ag: ['dist4', 'rich2'], x: true },
];
function agendaProgress(g, pid, agId) { const need = goalOf(g, agId), have = AGENDA[agId].f(g, P(g, pid), need, lenOf(g)); return { have: Math.min(have, need), need, ok: have >= need }; }

function checkAgendas(g) {
  const need = g.need || 3;
  for (const p of g.players) g.victory.forEach((vi, i) => {
    const v = VICTORY[vi], hit = v.ag.find(a => agendaProgress(g, p.id, a).ok);
    if (v.keep) {
      if (!!hit !== p.done[i]) log(g, p.id, hit ? `erfüllt „${v.name}“: ${agendaText(g, hit)}.` : `erfüllt „${v.name}“ nicht mehr.`);
      p.done[i] = !!hit; return;
    }
    if (p.done[i] || !hit) return;
    p.done[i] = true; log(g, p.id, `erfüllt „${v.name}“: ${agendaText(g, hit)}.`);
  });
  const count = p => p.done.filter(Boolean).length;
  const fin = g.players.filter(p => count(p) >= need).sort((a, b) => besser(g, a, b));
  if (!fin.length) return;
  g.winner = fin[0].id;
  log(g, g.winner, `hat auf ${need === 3 ? 'allen drei' : count(fin[0]) + ' der fünf'} Siegkarten ein Ziel erfüllt und gewinnt.`);
}

/** Gleichstand bei den Siegkarten: erst mehr Weltwunder, dann mehr Felder, dann die Sitzreihenfolge. */
const STICH = [['wunder', (g, p) => wondersOf(g, p.id).length], ['feld', (g, p) => friendlyKeys(g, p.id).length]];
function besser(g, a, b) {
  const karten = p => p.done.filter(Boolean).length;
  return STICH.reduce((d, [, f]) => d || f(g, b) - f(g, a), karten(b) - karten(a)) || a.id - b.id;
}
/** Was hat bei Gleichstand entschieden? { was: 'wunder', 'feld' oder 'platz', ids: gleichauf liegende Clans, der Sieger zuerst }, sonst null. */
function stichentscheid(g) {
  if (g.winner == null || g.krone || g.sturm) return null;
  const w = P(g, g.winner), karten = p => p.done.filter(Boolean).length;
  const gleich = g.players.filter(p => karten(p) === karten(w)).sort((a, b) => besser(g, a, b));
  if (gleich.length < 2) return null;
  const art = STICH.find(([, f]) => f(g, gleich[0]) !== f(g, gleich[1]));
  return { was: art ? art[0] : 'platz', ids: gleich.map(p => p.id) };
}

// ---------- Handelsmarker ----------
/** g.her: woher zuletzt Handelsmarker kamen, nur für die Anzeige. { id, r Runde, pid, t Karte, n, why Grund, k Feld oder null } */
function her(g, pid, t, n, why, k) { g.her = [...(g.her || []), { id: ++g.seq, r: g.round, pid, t, n, why, k: k || null }].slice(-30); }      // immer eine neue Liste, siehe tat()
function gainFixed(g, pid, type, n, why = '', k = null) {
  const p = P(g, pid), add = Math.max(0, Math.min(n, tokenCap(g, pid) - p.tok[type]));
  p.tok[type] += add; if (add) her(g, pid, type, add, why, k);
  return add;
}
function gainFree(g, pid, n, why, k) { if (n > 0) g.queue.push(k ? { k: 'token', pid, n, why, wo: k } : { k: 'token', pid, n, why }); }

// ---------- Zielprüfungen ----------
/** Marker kommen auf freie Felder neben eigenem Gebiet, also neben eigene Städte oder eigene Marker. */
function okCulture(g, pid, k, r) {
  const h = g.hex[k];
  if (h.t === 'wasser' || h.fog || h.fort || h.owner != null || h.city || h.town != null || blocked(g, k) || barbAt(g, k) || rivalArmy(g, pid, k)) return false;
  if (diff(g, pid, k, true) > r.reach) return false;
  return neighbors(g, k).some(n => friendly(g, pid, n));
}
function okCity(g, pid, k, r) {
  const h = g.hex[k];
  if (h.t === 'wasser' || h.fog || h.fort || h.city || h.town != null || h.nat != null || blocked(g, k) || crownAt(g, k).length || barbAt(g, k) || rivalArmy(g, pid, k)) return false;
  if ((h.owner != null && h.owner !== pid) || h.dist) return false;      // auf eigene Marker ja, auf eigene Bezirke nicht
  if (diff(g, pid, k, true) > r.slot) return false;
  if (neighbors(g, k).some(n => g.hex[n].city || g.hex[n].town != null || g.hex[n].fort)) return false;
  return P(g, pid).car.includes(k) || nearFriendly(g, pid, k, r.range);
}
function okAttack(g, pid, k) {
  const h = g.hex[k], r = g.res;
  if (g.sturm) return hostile(g, pid, k) && !h.fort && nearFriendly(g, pid, k, r.range);
  const target = barbAt(g, k) || (h.owner != null && h.owner !== pid) || (h.city && h.city.o !== pid) || (h.town != null && g.towns[h.town].lord !== pid);
  return !!target && nearFriendly(g, pid, k, r.range);
}
/** Bezirke kommen wie Marker auf freie Felder, aber nur direkt neben eigene Städte und nicht auf Naturwunder.
    Ein eigenes Feld, auf dem nur ein Marker liegt, geht auch; seine Befestigung geht dabei verloren. */
function okDistrict(g, pid, k, r) {
  const h = g.hex[k];
  if (h.nat != null || !neighbors(g, k).some(n => g.hex[n].city && g.hex[n].city.o === pid)) return false;
  if (h.owner !== pid) return okCulture(g, pid, k, { reach: r.slot });
  return !h.dist && !h.city && !h.fort && h.town == null && !blocked(g, k) && !barbAt(g, k) && !rivalArmy(g, pid, k) && diff(g, pid, k, true) <= r.slot;
}
/** Bezirksarten, die der Clan noch nicht hat: Jede darf er nur einmal bauen. */
function districtsLeft(g, pid) { const have = new Set(districtKeys(g, pid).map(k => g.hex[k].dist)); return Object.keys(DISTRICTS).filter(d => !have.has(d)); }
const districtRoom = (g, pid) => Math.min(districtsLeft(g, pid).length, 2 * cityKeys(g, pid).length - districtKeys(g, pid).length);
/** Ziele für Händler i: Feld → { cost, kind: 'move' | 'explore', from }.
    Nebel aufdecken ist immer der letzte Schritt und geht nur von Land aus; der Händler bleibt auf from stehen. */
function traderInfo(g, pid, i, r) {
  const p = P(g, pid), from = p.car[i], last = !!crownLoad(g, pid, 'car', i);      // wer ein Bruchstück der Krone trägt, handelt nicht
  const src = from != null ? [from] : cityKeys(g, pid).filter(k => g.hex[k].city.cap || isMature(g, k));
  const seen = new Map(src.map(k => [k, 0])), q = src.slice(), out = new Map();
  while (q.length) {
    const k = q.shift(), dk = seen.get(k);
    if (dk >= r.range) continue;
    for (const n of neighbors(g, k)) {
      if (seen.has(n)) continue;
      const h = g.hex[n];
      if (h.fog) { if (g.hex[k].t !== 'wasser' && !out.has(n)) out.set(n, { cost: dk + 1, kind: 'explore', from: k }); continue; }
      if (barbAt(g, n) || (h.fort && !h.city) || blocked(g, n)) continue;
      if (h.t === 'wasser') { if (!r.water) continue; seen.set(n, dk + 1); q.push(n); continue; }
      if (diff(g, pid, n, false) > r.maxD) continue;
      seen.set(n, dk + 1);
      const stop = (h.town != null) || (h.city && h.city.o !== pid);
      if (h.town != null && g.towns[h.town].lord != null) continue;   // eroberte Orte handeln nicht
      if (last && stop) continue;
      if (h.city && h.city.o === pid ? (last && h.city.cap) || crownAt(g, n).length : !(last && rivalArmy(g, pid, n))) out.set(n, { cost: dk + 1, kind: 'move', from: k });
      if (!stop) q.push(n);
    }
  }
  return out;
}
/** Felder, die Händler i in dieser Abwicklung erreichen kann. */
const reach = (g, pid, i, r) => [...traderInfo(g, pid, i, r).keys()];
/** Ein Feld, das eine Armee nur im Kampf betreten kann. */
function hostile(g, pid, k) {
  const h = g.hex[k];
  if (g.sturm) return !!(barbAt(g, k) || (h.town != null && g.towns[h.town].lord == null) || (h.fort && !h.city));      // Verbündete lassen einander durch
  return !!(barbAt(g, k) || (h.owner != null && h.owner !== pid) || (h.city && h.city.o !== pid)
    || (h.town != null && g.towns[h.town].lord !== pid) || (h.fort && !h.city) || rivalArmy(g, pid, k));
}
/** Ziele für Armee i: Feld → { cost, kind: 'move' | 'attack' | 'explore', from }. Aufdecken ist immer der letzte Schritt. */
function armyInfo(g, pid, i, r) {
  const p = P(g, pid), pos = p.arm[i], mp = r.mp[i], out = new Map();
  if (!(mp > 0)) return out;
  const src = pos != null ? [pos] : cityKeys(g, pid);
  if (pos == null) for (const k of src) out.set(k, { cost: 0, kind: 'move', from: k });       // aus dem Lager in eine eigene Stadt
  const seen = new Map(src.map(k => [k, 0])), q = src.slice(), shore = new Map();      // shore: von welchem Ufer ein Boot kommt
  while (q.length) {
    const k = q.shift(), dk = seen.get(k);
    if (dk >= mp) continue;
    for (const n of neighbors(g, k)) {
      if (seen.has(n)) continue;
      const h = g.hex[n];
      if (h.fog) { if (g.hex[k].t !== 'wasser' && !out.has(n)) out.set(n, { cost: dk + 1, kind: 'explore', from: k }); continue; }
      if (blocked(g, n)) continue;
      if (h.t === 'wasser') { if (boats(g)) { seen.set(n, dk + 1); shore.set(n, shore.get(k) || k); q.push(n); } continue; }      // übers Wasser, aber nicht darauf stehen bleiben
      seen.set(n, dk + 1);
      if (hostile(g, pid, n)) { out.set(n, { cost: dk + 1, kind: 'attack', from: shore.get(k) || k }); continue; }
      out.set(n, { cost: dk + 1, kind: 'move', from: k }); q.push(n);
    }
  }
  return out;
}

function hexOptions(g) {
  if (g.phase !== 'resolve' || !g.res) return [];
  const r = g.res, pid = cur(g).id, keys = hexKeys(g);
  if (r.type === 'kultur') return r.left > 0 ? keys.filter(k => okCulture(g, pid, k, r)) : [];
  if (r.type === 'handel') return r.sel != null ? reach(g, pid, r.sel, r) : [];
  if (r.type === 'bau') {
    if (r.mode === 'city') return cityKeys(g, pid).length < MAX_CITIES ? keys.filter(k => okCity(g, pid, k, r)) : [];
    if (r.mode === 'wonder' && r.w && r.prod >= wonderCost(g, r.w)) return cityKeys(g, pid).filter(k => !g.hex[k].city.w);
    return [];
  }
  if (r.type === 'wehr' && !r.combat) {
    if (r.mode === 'army') return r.sel != null ? [...armyInfo(g, pid, r.sel, r).keys()] : [];
    if (r.left <= 0) return [];
    if (r.mode === 'reinforce') return keys.filter(k => g.hex[k].owner === pid && !g.hex[k].rf);
    if (r.mode === 'attack') return keys.filter(k => okAttack(g, pid, k));
  }
  if (r.type === 'land' && r.left > 0) {
    if (r.mode === 'district') return districtRoom(g, pid) > 0 ? keys.filter(k => okDistrict(g, pid, k, r)) : [];
    if (r.mode === 'reinforce') return keys.filter(k => g.hex[k].owner === pid && !g.hex[k].rf);
  }
  return [];
}

// ---------- Abwicklung ----------
function takeSpace(g, pid, k) {
  const h = g.hex[k];
  if (h.res) { P(g, pid).res[h.res]++; log(g, pid, `gewinnt ${RES[h.res].name}.`); h.res = null; }
  harvestAsh(g, pid, k);
  if (h.nat != null) { g.nats[h.nat].holder = pid; log(g, pid, `hält nun das Naturwunder ${NATURALS[g.nats[h.nat].def].name}.`); }
}
function finishRes(g) {
  const p = cur(g), r = g.res;
  p.row.splice(p.row.indexOf(r.type), 1); p.row.unshift(r.type);
  g.res = null; g.cont = 'confirm';
}
function advance(g, pid, n) {
  const p = P(g, pid);
  for (let i = 0; i < n; i++) {
    p.tech = p.tech >= 24 ? TECH_LOOP : p.tech + 1;
    if (p.tech === 24) { p.tops = (p.tops || (p.top ? 1 : 0)) + 1; p.top = true; }
    if (TECH[p.tech]) g.queue.push({ k: 'upgrade', pid, level: TECH[p.tech] });
  }
}
function reveal(g, reg) { for (const k of hexKeys(g)) if (g.hex[k].reg === reg) g.hex[k].fog = false; }
/** Eine Figur zieht bis ans Nebelfeld und deckt es auf; damit endet ihr Zug. Die Gegend selbst öffnet reveal. */
function scout(g, pid, from) {
  const p = P(g, pid), r = g.res, i = r.sel;
  if (r.type === 'handel') {
    const y = g.hex[from].city;
    p.car[i] = y && y.o === pid && (y.cap || isMature(g, from)) && !crownLoad(g, pid, 'car', i) ? null : from;      // dort ist das Lager
    r.moved.push(i);
  } else { p.arm[i] = from; r.mp[i] = 0; r.did++; }
  p.explored = (p.explored || 0) + 1;
}
/** Was verteidigt auf Feld k, und mit welchem Schutz? */
function target(g, pid, k) {
  const h = g.hex[k], foe = rivalArmy(g, pid, k);
  let kind, def = null, d;
  if (barbAt(g, k)) { kind = 'barb'; d = diff(g, pid, k, false); }
  else if (h.town != null) { kind = 'town'; def = g.towns[h.town].lord; d = 8 + (def != null ? mods(g, def).defense : 0); }
  else if (h.city) { kind = h.city.cap ? 'cap' : 'city'; def = h.city.o; d = 2 * TERRAIN[h.t].d + adjReinforced(g, def, k) + mods(g, def).defense; }
  else if (h.fort) { kind = 'fort'; d = FORT_GUARD; }
  else if (h.owner != null) { kind = 'token'; def = h.owner; d = diff(g, pid, k, false) + (h.rf ? 1 : 0) + adjReinforced(g, def, k) + mods(g, def).defense; }
  else { kind = 'army'; def = foe.pid; d = diff(g, pid, k, false) + mods(g, def).defense; }
  const guard = foe && def === foe.pid ? ARMY_GUARD : 0;
  return { kind, def, guard, dBonus: d + guard };
}
function startCombat(g, pid, k, army) {
  const r = g.res, p = P(g, pid), t = target(g, pid, k);
  if (t.def != null) { const i = p.pacts.indexOf(t.def); if (i >= 0) { p.pacts.splice(i, 1); log(g, pid, `bricht das Handelsabkommen mit ${nm(g, t.def)}.`); } }
  r.combat = { k, kind: t.kind, def: t.def, army: army == null ? null : army, guard: t.guard, aRoll: d6(g), dRoll: d6(g), aBonus: r.base, dBonus: t.dBonus, aSpent: 0, dSpent: 0, aRe: false, dRe: false, stage: 'att' };
  g.locked = true;
}
/* g.taten: was andere einem Clan angetan haben, damit er es auch erfährt, wenn er nicht dabei war. Die Oberfläche zeigt es ihm, der Server ruft ihn (push.js).
   { id, r: Runde, an: betroffener Clan, von: Angreifer (null: Plünderer), art: token city fort cap town army car bund, ab: true, wenn der Angriff abgewehrt ist, k: Feld,
     n: verlorene Handelsmarker, d: verlorener Bezirk, w: verlorenes Weltwunder, a: verlorene Armeen, h: verlorene Händler, f: 1, wenn die Lava ein eigenes Feld traf,
     kr: 1, wenn ein Bruchstück der Krone geraubt ist, z: Zeile im Ereignis; art auch lava (von: null) und krone (Händler überfallen),
     bei: Feld des Plünderers, der nicht vorrücken konnte }
   Ein Kampf trägt die id seines combatLog. */
const MAX_TATEN = 40;
function tat(g, t) { g.taten = [...(g.taten || []), Object.assign({ id: t.id || ++g.seq, r: g.round }, t)].slice(-MAX_TATEN); }      // immer eine neue Liste: Die KI probiert Züge auf flachen Kopien aus
function resolveCombat(g) {
  const r = g.res, c = r.combat, p = cur(g), pid = p.id, h = g.hex[c.k];
  const aT = c.aRoll + c.aBonus + c.aSpent, dT = c.dRoll + c.dBonus + c.dSpent, win = aT > dT;
  let text = 'Angriff abgewehrt.', lair = null;
  const fort = c.kind === 'city' && h.fort, verlust = {}, opfer = [];      // Folgen für den Verteidiger und für Dritte
  if (win) {
    for (const a of armiesAt(g, c.k)) if (a.pid !== pid) { P(g, a.pid).arm[a.i] = null; log(g, a.pid, 'verliert eine Armee; sie sammelt sich im Lager.'); if (a.pid === c.def) verlust.a = (verlust.a || 0) + 1; else opfer.push({ an: a.pid, art: 'army' }); }
    if (c.kind === 'barb') { const b = barbAt(g, c.k); b.pos = null; p.kills++; if (g.sturm && b.home === c.k) lair = b; gainFree(g, pid, 1, 'Beute', c.k); text = lair ? 'Plünderer in ihrem Lager geschlagen, es ist zerstört.' : 'Plünderer vertrieben.'; }
    else if (c.kind === 'token') { if (h.dist) verlust.d = h.dist; h.owner = pid; h.rf = false; h.dist = null; if (h.nat != null) g.nats[h.nat].holder = pid; text = 'Feld erobert.'; }
    else if (c.kind === 'city') { if (h.city.w) verlust.w = h.city.w; h.city.o = pid; text = h.fort ? 'Festung erobert.' : 'Stadt erobert.'; }
    else if (c.kind === 'fort') { h.city = { o: pid, cap: false, w: null }; text = 'Festung eingenommen und als Stadt besetzt.'; }
    else if (c.kind === 'army') { text = 'Armee geschlagen.'; }
    else if (c.kind === 'cap') {
      const d = P(g, c.def); let n = 0;
      for (let i = 0; i < 2; i++) { const t = T(g).slice().sort((y, z) => d.tok[z] - d.tok[y])[0]; if (d.tok[t] > 0) { d.tok[t]--; n++; } }
      verlust.n = n; gainFree(g, pid, n, 'Tribut', c.k); text = `Hauptstadt geplündert, ${n} Handelsmarker erbeutet.`;
      if (g.krone && crownLoot(g, pid, c.army, c.def)) { verlust.kr = 1; text = `Hauptstadt geplündert, ${n} Handelsmarker und ein Bruchstück der Krone erbeutet.`; }
    } else if (c.kind === 'town') {
      const ti = h.town, t = g.towns[ti];
      t.lord = pid;
      for (const q of g.players) { const i = q.towns.indexOf(ti); if (i >= 0 && q.id !== pid) { q.towns.splice(i, 1); if (q.id !== c.def) opfer.push({ an: q.id, art: 'bund' }); } }
      if (!p.towns.includes(ti)) p.towns.push(ti);
      gainFixed(g, pid, TOWNS[t.def].type, 2, 'Eroberung', c.k);
      text = `${TOWNS[t.def].name} erobert.`;
    }
    if (c.army != null && c.kind !== 'cap') p.arm[c.army] = c.k;      // die Armee rückt ein
  } else if (c.army != null) { p.arm[c.army] = null; text = 'Angriff abgewehrt, die Armee sammelt sich im Lager.'; }
  g.combatLog = { id: ++g.seq, att: pid, def: c.def, kind: c.kind, k: c.k, guard: c.guard, aRoll: c.aRoll, dRoll: c.dRoll, aBonus: c.aBonus, dBonus: c.dBonus, aSpent: c.aSpent, dSpent: c.dSpent, aT, dT, win, text };
  if (c.def != null) { tat(g, Object.assign({ id: g.combatLog.id, an: c.def, von: pid, art: fort ? 'fort' : c.kind, k: c.k }, win ? verlust : { ab: true })); }
  for (const o of opfer) tat(g, Object.assign({ von: pid, k: c.k }, o));
  log(g, pid, `greift an (${aT} gegen ${dT}): ${text}`);
  r.combat = null; r.did++;
  if (r.mode !== 'army') r.left--;
  if (lair) raze(g, pid, lair);
}
function buildDistrict(g, pid, k, d, instant) {
  const h = g.hex[k];
  h.owner = pid; h.rf = false; h.dist = d;      // das Feld gehört nun dem Clan, wie bei einem Marker
  log(g, pid, `errichtet einen Bezirk: ${DISTRICTS[d].name}.`);
  takeSpace(g, pid, k);
  if (instant) { const got = gainFixed(g, pid, d, districtYield(g, k, d), 'Bezirk', k); log(g, pid, `erhält sofort ${got} Handelsmarker auf ${TYPE_NAME[d]}.`); }
}

/** Beendet die Abwicklung von selbst, sobald nichts mehr zu tun ist. */
function autoFinish(g) {
  const r = g.res; if (!r) return;
  const p = cur(g), pid = p.id, keys = hexKeys(g);
  const noRein = () => !keys.some(k => g.hex[k].owner === pid && !g.hex[k].rf) || (r.left <= 0 && p.tok[r.type] === 0);
  let fin = false;
  if (r.type === 'kultur') fin = !keys.some(k => okCulture(g, pid, k, r)) || (r.left <= 0 && p.tok.kultur === 0);
  else if (r.type === 'handel') fin = r.moved.length >= p.car.length;
  else if (r.type === 'wehr' && r.mode && !r.combat) {
    if (r.mode === 'army') fin = r.mp.every(m => m <= 0);
    else if (r.mode === 'reinforce') fin = noRein();
    else fin = r.left <= 0 || (r.did > 0 && !keys.some(k => okAttack(g, pid, k)));
  } else if (r.type === 'land' && r.mode) {
    if (r.mode === 'reinforce') fin = noRein();
    else fin = r.did > 0 && (r.left <= 0 || districtRoom(g, pid) <= 0 || !keys.some(k => okDistrict(g, pid, k, r)));
  }
  if (fin) finishRes(g);
}

// ---------- Clan-Geschichten ----------
/** Beginnt für den Spieler am Zug jetzt ein Kapitel? */
function sageDue(g) {
  const p = cur(g), at = g.sagen && p.sage ? EilandSagen.AT[p.sage.length] : null;
  return at != null && g.round >= at && !!EilandSagen.naechstes(p.clan, p.sage);
}
const tokens = (g, pid) => T(g).reduce((s, t) => s + P(g, pid).tok[t], 0);
/** Das offene Kapitel: { pid, kap, frei: je Wahl, ob sie bezahlbar ist }. */
function sageNow(g) {
  const q = g.queue[0]; if (!q || q.k !== 'sage') return null;
  const kap = EilandSagen.naechstes(P(g, q.pid).clan, P(g, q.pid).sage);
  return { pid: q.pid, kap, frei: kap.wahl.map(w => !w.kostet || tokens(g, q.pid) >= w.kostet.weg) };
}
/** Wendet die Wirkungen eines Ausgangs an und beschreibt, was wirklich geschehen ist. Was nicht geht, wird zu 1 Handelsmarker. */
function sageApply(g, pid, fx) {
  const p = P(g, pid), lines = [], home = cityKeys(g, pid).find(k => g.hex[k].city.cap) || '0,0';
  const near = ks => ks.sort((a, b) => dist(a, home) - dist(b, home));
  let free = fx.frei || 0;
  const instead = (n, why) => { if (n > 0) { free += n; lines.push(why); } };
  if (fx.weg) { const n = loseTokens(g, pid, fx.weg); lines.push(n ? `${n} Handelsmarker verloren` : 'Es gab nichts zu verlieren'); }
  for (const t in fx.tok || {}) { const n = gainFixed(g, pid, t, fx.tok[t], 'Geschichte'); if (n) lines.push(`${n} Handelsmarker auf ${TYPE_NAME[t].replace('\u00AD', '')}`); free += fx.tok[t] - n; }
  for (const r in fx.res || {}) { p.res[r] += fx.res[r]; lines.push(`${fx.res[r]} ${RES[r].name}`); }
  if (fx.feld) {
    let n = 0;
    for (; n < fx.feld; n++) {
      const ks = near(hexKeys(g).filter(k => !g.hex[k].res && !g.hex[k].asche && g.hex[k].nat == null && !p.car.includes(k) && okCulture(g, pid, k, { reach: 5 })));
      const k = ks.find(y => p.clan === 'hainbund' && g.hex[y].t === 'wald') || ks[0];
      if (!k) break;
      g.hex[k].owner = pid; g.hex[k].rf = false;
    }
    if (n) lines.push(n === 1 ? '1 neues Feld gehört zu deinem Gebiet' : `${n} neue Felder gehören zu deinem Gebiet`);
    instead(fx.feld - n, 'Neben deinem Gebiet ist kein Feld mehr frei');
  }
  if (fx.fest) {
    const ks = near(hexKeys(g).filter(k => g.hex[k].owner === pid && !g.hex[k].rf)).slice(0, fx.fest);
    for (const k of ks) g.hex[k].rf = true;
    if (ks.length) lines.push(ks.length === 1 ? '1 Marker befestigt' : `${ks.length} Marker befestigt`); else instead(1, 'Es gibt nichts zu befestigen');
  }
  if (fx.barb) {
    const bs = g.barbs.filter(b => b.pos != null && !g.hex[b.pos].fog).sort((a, b) => dist(a.pos, home) - dist(b.pos, home)).slice(0, fx.barb);
    for (const b of bs) b.pos = null;      // zählt nicht für die Siegkarte, die verlangt eigene Kämpfe
    if (bs.length) lines.push('1 Plünderer in deiner Nähe vertrieben'); else instead(1, 'Es sind keine Plünderer zu sehen');
  }
  if (fx.nebel) {
    const k = near(hexKeys(g).filter(y => g.hex[y].fog && g.hex[y].reg != null))[0];
    if (k) { reveal(g, g.hex[k].reg); lines.push('1 Gebiet im Nebel ist jetzt sichtbar'); } else instead(1, 'Es liegt kein Nebel mehr über der Insel');
  }
  if (fx.tech) { advance(g, pid, fx.tech); lines.push(`${fx.tech} ${fx.tech === 1 ? 'Feld' : 'Felder'} auf der Wissensscheibe vor`); }
  for (const t in fx.andere || {}) { for (const o of g.players) if (o.id !== pid) gainFixed(g, o.id, t, fx.andere[t], 'Geschichte'); lines.push(`Alle anderen: ${fx.andere[t]} Handelsmarker auf ${TYPE_NAME[t]}`); }
  for (const m in fx.mod || {}) lines.push(`Dauerhaft: ${EilandSagen.VORTEIL[m](fx.mod[m])}`);
  free = Math.min(free, room(g, pid));
  if (free > 0) { gainFree(g, pid, free, 'Geschichte'); lines.push(`${free} Handelsmarker nach Wahl`); }
  return lines;
}

// ---------- Rundenende ----------
function loseTokens(g, pid, n) {
  const d = P(g, pid); let lost = 0;
  for (let i = 0; i < n; i++) { const t = T(g).slice().sort((y, z) => d.tok[z] - d.tok[y])[0]; if (d.tok[t] > 0) { d.tok[t]--; lost++; } }
  return lost;
}
/** Alle 3 Runden erhält jedes ausliegende Weltwunder einen Marker und wird 1 günstiger. Mit dem 2. verlässt es das Spiel und das nächste rückt nach.
    Das letzte jeder Art bleibt liegen, sonst wären die Ziele mit Weltwundern irgendwann unerreichbar. */
function ageWonders(g) {
  if (g.round % WONDER_ROUNDS) return [];
  const out = []; let n = 0;
  for (const c of CATS) {
    const m = g.market[c]; if (!m.length) continue;
    if (g.disc[c] < WONDER_MARKS) { g.disc[c]++; n++; }
    if (g.disc[c] >= WONDER_MARKS && m.length > 1) { out.push(`${WONDER[m.shift()].name} geht aus dem Spiel, ${WONDER[m[0]].name} rückt nach.`); g.disc[c] = 0; }
  }
  return n ? ['Jedes ausliegende Weltwunder erhält einen Zeitmarker und wird 1 günstiger.', ...out] : out;
}
function runEvent(g) {
  const ev = nextEvent(g); g.ev++;
  const lines = []; let dir = null, wo = null;      // wo: neu besetzte Lager
  if (ev === 'zug') {
    const harm = n => { if (g.sturm) g.sturm.not += n; }, trifft = (an, art, k, x) => tat(g, Object.assign({ an, von: null, art, k, z: lines.length - 1 }, x));      // gehört zur letzten Zeile
    if (!g.sturm) dir = rint(g, 6);
    for (const b of g.barbs) {
      if (b.pos == null || g.hex[b.pos].fog) continue;      // im Nebel schlafen die Lager noch
      const to = g.sturm ? raidDir(g, b.pos) : dir, k = to == null ? null : raidStep(g, b.pos, to), h = g.hex[k];
      if (!k) continue;
      if (h.city && h.city.cap) { const n = loseTokens(g, h.city.o, 2); harm(1); lines.push(`Plünderer bedrängen die Hauptstadt von ${nm(g, h.city.o)} (${n} Handelsmarker verloren).`); trifft(h.city.o, 'cap', k, { n, bei: b.pos }); continue; }
      if (h.owner != null && h.rf) { h.rf = false; lines.push(`Ein befestigtes Feld von ${nm(g, h.owner)} hält stand, verliert aber seine Befestigung.`); trifft(h.owner, 'token', k, { ab: true, bei: b.pos }); continue; }
      if (h.city) {
        harm(2);
        lines.push(`Plünderer zerstören eine Stadt von ${nm(g, h.city.o)}${h.city.w ? ' samt ' + WONDER[h.city.w].name : ''}.`);
        trifft(h.city.o, 'city', k, h.city.w ? { w: h.city.w } : null);
        h.city = null;
      } else if (h.owner != null) {
        harm(1);
        lines.push(`Plünderer überrennen ein Feld von ${nm(g, h.owner)}${h.dist ? ' samt ' + DISTRICTS[h.dist].name : ''}.`);
        trifft(h.owner, 'token', k, h.dist ? { d: h.dist } : null);
        if (h.nat != null) g.nats[h.nat].holder = null;
        h.owner = null; h.dist = null;
      }
      for (const pl of g.players) pl.car.forEach((c, i) => { if (c === k) { pl.car[i] = null; lines.push(`Ein Händler von ${pl.name} wird vertrieben.`); trifft(pl.id, 'car', k); } });
      b.pos = k;
    }
    if (!lines.length) lines.push('Niemand kommt zu Schaden.');
  } else if (ev === 'markt') {
    for (const p of g.players) {
      const n = 1 + matureCount(g, p.id) + mods(g, p.id).tradeEvent + p.pacts.length;
      gainFree(g, p.id, n, 'Markttag');
      let line = `${p.name} erhält ${n} Handelsmarker`;
      const ds = districtKeys(g, p.id);
      if (ds.length) {
        let sum = 0;
        for (const k of ds) sum += gainFixed(g, p.id, g.hex[k].dist, districtYield(g, k, g.hex[k].dist), 'Markttag', k);
        line += ` und ${sum} aus ${ds.length === 1 ? 'einem Bezirk' : ds.length + ' Bezirken'}`;
      }
      lines.push(line + '.');
    }
  } else if (ev === 'rueck') {
    let back = 0; lines.push('');      // Platz für die Überschrift
    for (const b of g.barbs) {
      if (b.pos != null || b.tot) continue;
      const h = g.hex[b.home];
      if (h.city || h.owner != null || blocked(g, b.home) || barbAt(g, b.home) || armiesAt(g, b.home).length) continue;
      for (const pl of g.players) pl.car.forEach((c, i) => { if (c === b.home) { pl.car[i] = null; lines.push(`Ein Händler von ${pl.name} wird vertrieben.`); tat(g, { an: pl.id, von: null, art: 'car', k: b.home, z: lines.length - 1 }); } });
      b.pos = b.home; back++; (wo = wo || []).push(b.home);
    }
    lines[0] = back ? `${back} Plünderlager ${back === 1 ? 'ist' : 'sind'} wieder besetzt.` : 'Kein Lager wird neu besetzt.';
  } else if (ev === 'regierung') {
    for (const p of g.players) g.queue.push({ k: 'gov', pid: p.id });
    lines.push('Reihum darf jeder Clan eine neue Regierungsform ausrufen.');
  }
  lines.push(...ageWonders(g));
  const berg = g.vulkan ? volcanoStep(g) : null;
  if (berg) lines.push(...berg.lines);
  if (g.sturm) {
    const S = g.sturm, late = g.round >= S.frist;
    if (S.not >= S.max || late) { endStorm(g, 'niederlage'); lines.push(S.not >= S.max ? 'Die Insel ist verwüstet, die Plünderer haben gewonnen.' : 'Die Zeit ist um, und noch stehen zu viele Lager.'); }
  }
  g.eventLog = { id: ++g.seq, ev, name: EVENT_NAME[ev], dir, lines, round: g.round, ...(wo ? { wo } : {}), ...(berg && berg.lava.length ? { lava: berg.lava } : {}) };
  log(g, null, `${EVENT_NAME[ev]}${dir != null ? ' nach ' + DIR_NAME[dir] : ''}: ${lines.join(' ')}`);
}
const isOver = g => g.winner != null || !!(g.sturm && g.sturm.ende);
/** Hat dieser Clan gewonnen? In der gemeinsamen Partie gewinnen alle oder keiner. */
const won = (g, pid) => (g.sturm ? g.sturm.ende === 'sieg' : g.winner === pid);
function endTurn(g) {
  cur(g).natUsed = []; g.locked = false; g.res = null; g.cont = null;
  g.turn++;
  if (g.turn < g.players.length) return;
  g.turn = 0;
  if (!g.sturm && !g.krone) checkAgendas(g);
  if (g.winner != null) return;
  runEvent(g);
  if (!isOver(g)) g.cont = 'afterEvent';
}
function settle(g) {
  // Sinkt das Fassungsvermögen (Salzspeicher verloren), verfallen überzählige Marker.
  for (const pl of g.players) { const cap = tokenCap(g, pl.id); for (const t of T(g)) if (pl.tok[t] > cap) pl.tok[t] = cap; }
  for (let guard = 0; guard < 200; guard++) {
    if (isOver(g)) { g.phase = 'over'; return; }
    const q = g.queue[0];
    if (q) {
      const pl = P(g, q.pid);
      if (q.k === 'token') {
        q.n = Math.min(q.n, room(g, q.pid));
        if (q.n <= 0) { g.queue.shift(); continue; }
        g.phase = 'token'; return;
      }
      if (q.k === 'gov' || q.k === 'sage') { g.phase = q.k; return; }
      if (!T(g).some(t => pl.lvl[t] < q.level)) {
        g.queue.shift(); g.queue.unshift({ k: 'token', pid: q.pid, n: 1, why: 'Erkenntnis' });
        continue;
      }
      g.phase = 'upgrade'; return;
    }
    if (g.cont === 'resolve') { g.phase = 'resolve'; return; }
    if (g.cont === 'confirm') { g.phase = 'confirm'; return; }
    if (g.cont === 'afterEvent') { g.cont = null; g.round++; }
    if (sageDue(g)) { g.queue.push({ k: 'sage', pid: cur(g).id }); continue; }
    g.phase = 'choose'; return;
  }
}

/** Wer muss gerade handeln? */
function actor(g) {
  if (g.phase === 'token' || g.phase === 'upgrade' || g.phase === 'gov' || g.phase === 'sage') return g.queue[0].pid;
  if (g.phase === 'resolve' && g.res && g.res.combat && g.res.combat.stage === 'def') return g.res.combat.def;
  return cur(g).id;
}
/** Karten, deren Regierungsform ein Spieler gerade ausrufen darf: die beiden linken Plätze. */
const govOptions = (g, pid) => P(g, pid).row.slice(0, 2).filter(t => t !== P(g, pid).gov);

/** Bei der Inselgruppe kommen alle übers Wasser. Haus Morgenflut, dessen Vorteil das sonst ist, fährt dort mit Armeen 1 Feld weiter. */
const sailor = (g, p) => (boats(g) && p.clan === 'morgenflut' ? 1 : 0);

function doAct(g, a) {
  if (g.phase === 'over') return 'Das Spiel ist vorbei.';
  const p = cur(g), pid = p.id, r = g.res;
  const inRes = g.phase === 'resolve' && r;
  switch (a.t) {
    case 'play': {
      if (g.phase !== 'choose') return 'Jetzt kann keine Karte gespielt werden.';
      const type = a.card;
      if (!p.row.includes(type)) return 'Unbekannte Karte.';
      const slot = slotOf(g, p, type), lvl = p.lvl[type], c = cardDef(g, p, type), m = mods(g, pid);
      const nr = { type, slot, lvl, spent: 0, mode: null };
      if (type === 'kultur') { nr.left = c.n + m.cultureExtra; nr.reach = Math.min(5, slot + m.cultureReach + c.ease); }
      if (type === 'wissen') nr.adv = slot + c.bonus + m.techExtra;
      if (type === 'handel') { nr.range = c.move + m.caravanMove; nr.maxD = slot; nr.water = c.water || boats(g); nr.moved = []; nr.sel = p.car.length === 1 ? 0 : null; }
      if (type === 'bau') { nr.range = c.range; nr.prod = slot + c.bonus + m.production; nr.w = null; nr.used = 0; }
      if (type === 'wehr') {
        nr.left = 0; nr.base = slot + c.bonus + m.attack; nr.combat = null; nr.did = 0;
        if (g.x) { nr.mode = 'army'; nr.mp = p.arm.map(() => slot + (c.march || 0) + sailor(g, p)); nr.sel = p.arm.length === 1 ? 0 : null; }
        else { nr.range = c.range; nr.attacks = c.attacks; nr.rein = slot + c.reinforce; }
      }
      if (type === 'land') { nr.left = 0; nr.n = c.n; nr.rein = slot + c.reinforce; nr.inst = !!c.instant; nr.did = 0; }
      g.res = nr; g.cont = 'resolve'; g.phase = 'resolve';
      log(g, pid, `spielt ${TYPE_NAME[type]} „${c.name}“ von Platz ${slot}.`);
      autoFinish(g);
      return;
    }
    case 'spend': {
      if (!inRes) return 'Jetzt nicht möglich.';
      if (r.combat) {
        const c = r.combat, who = c.stage === 'att' ? p : P(g, c.def);
        if (who.tok.wehr <= 0) return 'Keine Handelsmarker auf der Wehr-Karte.';
        who.tok.wehr--; if (c.stage === 'att') c.aSpent++; else c.dSpent++;
        return;
      }
      if (p.tok[r.type] <= 0) return 'Keine Handelsmarker auf dieser Karte.';
      if (r.type === 'kultur') r.left++;
      else if (r.type === 'wissen') r.adv++;
      else if (r.type === 'handel') r.range++;
      else if (r.type === 'bau') { if (r.mode !== 'wonder') return 'Handelsmarker zählen hier nur beim Wunderbau.'; r.prod++; }
      else if (r.type === 'wehr') { if (r.mode !== 'reinforce') return 'Im Kampf setzt du Marker erst nach dem Wurf ein.'; r.left++; }
      else if (r.type === 'land') { if (r.mode !== 'reinforce') return 'Handelsmarker zählen hier nur beim Befestigen.'; r.left++; }
      p.tok[r.type]--; r.spent++;
      return;
    }
    case 'reroll': {
      if (!inRes || !r.combat || !g.x) return 'Jetzt nicht möglich.';
      const c = r.combat, att = c.stage === 'att', who = att ? p : P(g, c.def);
      if (att ? c.aRe : c.dRe) return 'Du hast in diesem Kampf schon neu gewürfelt.';
      if (who.tok.wehr <= 0) return 'Keine Handelsmarker auf der Wehr-Karte.';
      who.tok.wehr--;
      if (att) { c.aRoll = d6(g); c.aRe = true; } else { c.dRoll = d6(g); c.dRe = true; }
      return;
    }
    case 'go': {
      if (!inRes || r.type !== 'wissen') return 'Jetzt nicht möglich.';
      advance(g, pid, r.adv);
      log(g, pid, `rückt auf der Wissensscheibe ${r.adv} Felder vor (Feld ${p.tech}).`);
      finishRes(g);
      return;
    }
    case 'mode': {
      if (!inRes) return 'Jetzt nicht möglich.';
      if (r.type === 'bau') {
        if (r.used || r.spent) return 'Du hast bereits etwas eingesetzt.';
        if (a.m !== 'city' && a.m !== 'wonder') return 'Unbekannte Wahl.';
        r.mode = a.m; r.w = null; return;
      }
      if (r.type === 'wehr' && !g.x) {
        if (r.did || r.spent || r.combat) return 'Du hast bereits begonnen.';
        if (a.m !== 'attack' && a.m !== 'reinforce') return 'Unbekannte Wahl.';
        r.mode = a.m; r.left = a.m === 'attack' ? r.attacks : r.rein; return;
      }
      if (r.type === 'land') {
        if (r.did || r.spent) return 'Du hast bereits begonnen.';
        if (a.m !== 'district' && a.m !== 'reinforce') return 'Unbekannte Wahl.';
        r.mode = a.m; r.left = a.m === 'district' ? r.n : r.rein; return;
      }
      return 'Diese Karte hat keine Wahl.';
    }
    case 'pick': {
      if (!inRes || r.combat) return 'Jetzt nicht möglich.';
      if (r.type === 'handel') {
        if (!(a.i >= 0 && a.i < p.car.length) || r.moved.includes(a.i)) return 'Dieser Händler ist schon gezogen.';
        r.sel = a.i; return;
      }
      if (r.type === 'wehr' && r.mode === 'army') {
        if (!(a.i >= 0 && a.i < p.arm.length) || r.mp[a.i] <= 0) return 'Diese Armee hat keine Schritte mehr.';
        r.sel = a.i; return;
      }
      return 'Jetzt nicht möglich.';
    }
    case 'wonder': {
      if (!inRes || r.type !== 'bau' || r.mode !== 'wonder') return 'Jetzt nicht möglich.';
      if (r.used) return 'Du hast bereits Rohstoffe eingesetzt.';
      const w = WONDER[a.id];
      if (!w || g.market[w.cat][0] !== a.id) return 'Dieses Weltwunder liegt nicht aus.';
      r.w = a.id; return;
    }
    case 'useRes': {
      if (!inRes || r.type !== 'bau' || r.mode !== 'wonder' || !r.w) return 'Wähle zuerst ein Weltwunder.';
      const rt = CAT_RES[WONDER[r.w].cat];
      if (p.res[rt] <= 0) return `Kein ${RES[rt].name} im Vorrat.`;
      p.res[rt]--; r.prod += 2; r.used++; return;
    }
    case 'useNat': {
      if (!inRes || r.type !== 'bau' || r.mode !== 'wonder' || !r.w) return 'Wähle zuerst ein Weltwunder.';
      const nat = g.nats[a.i];
      if (!nat || nat.holder !== pid) return 'Dieses Naturwunder hältst du nicht.';
      if (p.natUsed.includes(a.i)) return 'In diesem Zug schon genutzt.';
      if (NATURALS[nat.def].res !== CAT_RES[WONDER[r.w].cat]) return 'Der Rohstoff passt nicht zu diesem Weltwunder.';
      p.natUsed.push(a.i); r.prod += 2; r.used++; return;
    }
    case 'district': {
      if (!inRes || r.type !== 'land' || r.mode !== 'district') return 'Jetzt nicht möglich.';
      if (!DISTRICTS[a.d]) return 'Unbekannter Bezirk.';
      if (!districtsLeft(g, pid).includes(a.d)) return 'Diesen Bezirk hast du schon.';
      if (r.left <= 0 || districtRoom(g, pid) <= 0 || !g.hex[a.k] || !okDistrict(g, pid, a.k, r)) return 'Hier kann kein Bezirk entstehen.';
      buildDistrict(g, pid, a.k, a.d, r.inst); r.left--; r.did++;
      autoFinish(g); return;
    }
    case 'hex': {
      if (!inRes || r.combat) return 'Jetzt nicht möglich.';
      const k = a.k;
      if (!hexOptions(g).includes(k)) return 'Dieses Feld ist kein gültiges Ziel.';
      const h = g.hex[k];
      if (r.type === 'kultur') { h.owner = pid; h.rf = false; r.left--; takeSpace(g, pid, k); autoFinish(g); return; }
      if (r.type === 'handel') {
        const i = r.sel, info = traderInfo(g, pid, i, r).get(k);
        if (h.town != null || (h.city && h.city.o !== pid)) g.fahrt = { id: ++g.seq, pid, i, von: p.car[i], k };      // letzte Handelsfahrt, nur für die Anzeige
        if (info.kind === 'explore') {
          scout(g, pid, info.from); reveal(g, h.reg);
          gainFree(g, pid, 1, 'Entdeckerlohn', k);
          log(g, pid, 'entdeckt mit einem Händler ein Gebiet im Nebel.');
        } else if (h.town != null) {
          const ti = h.town, t = g.towns[ti], def = TOWNS[t.def];
          const got = gainFixed(g, pid, def.type, 2, 'Handel', k);
          const fresh = !p.towns.includes(ti); if (fresh) p.towns.push(ti);
          log(g, pid, `handelt in ${def.name}: ${got} Handelsmarker auf ${TYPE_NAME[def.type]}${fresh ? ' und die Bündniskarte' : ''}.`);
          p.car[i] = null;
        } else if (h.city && h.city.o !== pid) {
          const o = h.city.o; gainFree(g, pid, 2, 'Handel', k);
          const fresh = !p.pacts.includes(o); if (fresh) p.pacts.push(o);
          log(g, pid, `handelt in einer Stadt von ${nm(g, o)}${fresh ? ' und schließt ein Handelsabkommen' : ''}.`);
          p.car[i] = null;
        } else p.car[i] = k;
        if (info.kind !== 'explore') r.moved.push(i);
        const rest = p.car.map((_, j) => j).filter(j => !r.moved.includes(j));
        r.sel = rest.length === 1 ? rest[0] : null;
        autoFinish(g); return;
      }
      if (r.type === 'bau') {
        if (r.mode === 'city') {
          h.city = { o: pid, cap: false, w: null }; h.owner = null; h.rf = false; h.dist = null;
          if (h.res) { p.res[h.res]++; log(g, pid, `gewinnt ${RES[h.res].name}.`); h.res = null; }
          harvestAsh(g, pid, k);
          p.car.forEach((c, i) => { if (c === k) p.car[i] = null; });
          log(g, pid, 'gründet eine Stadt.');
        } else {
          const w = WONDER[r.w];
          h.city.w = w.id; g.market[w.cat].shift(); if (g.disc) g.disc[w.cat] = 0;
          log(g, pid, `errichtet das Weltwunder ${w.name}.`);
        }
        finishRes(g); return;
      }
      if (r.type === 'land') { h.rf = true; r.left--; r.did++; autoFinish(g); return; }
      if (r.type === 'wehr') {
        if (r.mode === 'reinforce') { h.rf = true; r.left--; r.did++; autoFinish(g); return; }
        if (r.mode === 'attack') { startCombat(g, pid, k, null); return; }
        const i = r.sel, info = armyInfo(g, pid, i, r).get(k);
        if (info.kind !== 'explore') r.did++;
        if (info.kind === 'explore') {
          scout(g, pid, info.from); reveal(g, h.reg);
          gainFree(g, pid, 1, 'Entdeckerlohn', k);
          log(g, pid, 'entdeckt ein Gebiet im Nebel.');
        } else if (info.kind === 'move') { p.arm[i] = k; r.mp[i] -= info.cost; }
        else { p.arm[i] = info.from; r.mp[i] = 0; startCombat(g, pid, k, i); return; }
        if (r.mp[i] <= 0) { const rest = r.mp.map((m, j) => (m > 0 ? j : -1)).filter(j => j >= 0); r.sel = rest.length === 1 ? rest[0] : null; }
        autoFinish(g); return;
      }
      return 'Jetzt nicht möglich.';
    }
    case 'pass': {
      if (!inRes || !r.combat) return 'Jetzt nicht möglich.';
      const c = r.combat;
      if (c.stage === 'att') {
        const aT = c.aRoll + c.aBonus + c.aSpent, dT = c.dRoll + c.dBonus;
        if (c.def != null && aT > dT && P(g, c.def).tok.wehr > 0) { c.stage = 'def'; return; }
      }
      resolveCombat(g);
      if (r.mode === 'army') { const rest = r.mp.map((m, j) => (m > 0 ? j : -1)).filter(j => j >= 0); r.sel = rest.length === 1 ? rest[0] : null; }
      autoFinish(g); return;
    }
    case 'done': {
      if (!inRes || r.combat) return 'Jetzt nicht möglich.';
      finishRes(g); return;
    }
    case 'token': {
      if (g.phase !== 'token') return 'Jetzt nicht möglich.';
      const q = g.queue[0], pl = P(g, q.pid);
      if (!T(g).includes(a.card) || pl.tok[a.card] >= tokenCap(g, q.pid)) return 'Auf dieser Karte ist kein Platz mehr.';
      pl.tok[a.card]++; q.n--; her(g, q.pid, a.card, 1, q.why, q.wo);
      if (q.n <= 0) g.queue.shift();
      return;
    }
    case 'upgrade': {
      if (g.phase !== 'upgrade') return 'Jetzt nicht möglich.';
      const q = g.queue[0], pl = P(g, q.pid);
      if (!T(g).includes(a.card) || pl.lvl[a.card] >= q.level) return 'Diese Karte hat schon diese Stufe.';
      pl.lvl[a.card] = q.level;
      if (a.card === 'handel') while (pl.car.length < CARDS.handel[q.level - 1].n) pl.car.push(null);
      if (a.card === 'wehr' && g.x) while (pl.arm.length < CARDS.wehr[q.level - 1].armies) pl.arm.push(null);
      log(g, q.pid, `erlernt ${TYPE_NAME[a.card]} ${ROMAN[q.level]} „${CARDS[a.card][q.level - 1].name}“.`);
      g.queue.shift();
      return;
    }
    case 'gov': {
      if (g.phase !== 'gov') return 'Jetzt nicht möglich.';
      const q = g.queue[0], pl = P(g, q.pid);
      if (a.card != null) {
        if (!govOptions(g, q.pid).includes(a.card)) return 'Nur die Karten auf den beiden linken Plätzen stehen zur Wahl.';
        pl.gov = a.card;
        log(g, q.pid, `ruft die Regierungsform ${GOV[a.card]} aus: ${TYPE_NAME[a.card]} wirkt einen Platz stärker.`);
      }
      g.queue.shift();
      return;
    }
    case 'sage': {
      if (g.phase !== 'sage') return 'Jetzt nicht möglich.';
      const s = sageNow(g), w = s.kap.wahl[a.o], pl = P(g, s.pid);
      if (!w) return 'Unbekannte Wahl.';
      if (!s.frei[a.o]) return 'Dafür fehlen dir Handelsmarker.';
      g.queue.shift();
      const j = w.aus.length > 1 && rnd(g) * 100 >= w.aus[0].p ? 1 : 0, out = w.aus[j];
      if (w.kostet) loseTokens(g, s.pid, w.kostet.weg);
      const lines = sageApply(g, s.pid, out.fx);
      pl.sage = pl.sage.concat(2 * a.o + j);
      g.sageLog = { id: ++g.seq, pid: s.pid, n: pl.sage.length - 1, tech: out.fx.tech || 0, lines, round: g.round };
      log(g, s.pid, `erlebt „${s.kap.titel}“ und entscheidet: ${w.t.replace(/[„“]|\.(?=“)/g, '')}. ${lines.join(', ')}.`);
      return;
    }
    case 'end': {
      if (g.phase !== 'confirm') return 'Jetzt nicht möglich.';
      endTurn(g); return;
    }
  }
  return 'Unbekannte Aktion.';
}

function act(g, a) {
  const err = doAct(g, a);
  if (err) return { ok: false, err };
  if (g.sturm && !g.sturm.ende) razeOccupied(g);
  if (g.krone && g.winner == null) crownStep(g);
  settle(g);
  return { ok: true };
}

/** Alle erlaubten Aktionen im aktuellen Zustand (für Tests und als Rückfall der KI). */
function legal(g) {
  const out = [];
  if (g.phase === 'over') return out;
  const p = cur(g), r = g.res;
  if (g.phase === 'choose') for (const t of p.row) out.push({ t: 'play', card: t });
  else if (g.phase === 'confirm') out.push({ t: 'end' });
  else if (g.phase === 'token') { const q = g.queue[0], pl = P(g, q.pid), cap = tokenCap(g, q.pid); for (const t of T(g)) if (pl.tok[t] < cap) out.push({ t: 'token', card: t }); }
  else if (g.phase === 'upgrade') { const q = g.queue[0], pl = P(g, q.pid); for (const t of T(g)) if (pl.lvl[t] < q.level) out.push({ t: 'upgrade', card: t }); }
  else if (g.phase === 'gov') { for (const t of govOptions(g, g.queue[0].pid)) out.push({ t: 'gov', card: t }); out.push({ t: 'gov', card: null }); }
  else if (g.phase === 'sage') sageNow(g).frei.forEach((ok, o) => { if (ok) out.push({ t: 'sage', o }); });
  else if (g.phase === 'resolve') {
    if (r.combat) {
      const c = r.combat, att = c.stage === 'att', who = att ? p : P(g, c.def);
      if (who.tok.wehr > 0) { out.push({ t: 'spend' }); if (g.x && !(att ? c.aRe : c.dRe)) out.push({ t: 'reroll' }); }
      out.push({ t: 'pass' });
      return out;
    }
    if (r.type === 'land' && r.mode === 'district') { for (const k of hexOptions(g)) for (const d of districtsLeft(g, p.id)) out.push({ t: 'district', k, d }); }
    else for (const k of hexOptions(g)) out.push({ t: 'hex', k });
    if (r.type === 'wissen') out.push({ t: 'go' });
    if (r.type === 'handel') p.car.forEach((_, i) => { if (!r.moved.includes(i) && i !== r.sel) out.push({ t: 'pick', i }); });
    if (r.type === 'bau') {
      if (!r.used && !r.spent) { if (r.mode !== 'city') out.push({ t: 'mode', m: 'city' }); if (r.mode !== 'wonder') out.push({ t: 'mode', m: 'wonder' }); }
      if (r.mode === 'wonder') {
        if (!r.used) for (const c of CATS) { const id = g.market[c][0]; if (id && id !== r.w) out.push({ t: 'wonder', id }); }
        if (r.w) {
          const rt = CAT_RES[WONDER[r.w].cat];
          if (p.res[rt] > 0) out.push({ t: 'useRes' });
          g.nats.forEach((n, i) => { if (n.holder === p.id && !p.natUsed.includes(i) && NATURALS[n.def].res === rt) out.push({ t: 'useNat', i }); });
        }
      }
    }
    if (r.type === 'wehr') {
      if (r.mode === 'army') r.mp.forEach((m, i) => { if (m > 0 && i !== r.sel) out.push({ t: 'pick', i }); });
      else if (!r.did && !r.spent) { if (r.mode !== 'attack') out.push({ t: 'mode', m: 'attack' }); if (r.mode !== 'reinforce') out.push({ t: 'mode', m: 'reinforce' }); }
    }
    if (r.type === 'land' && !r.did && !r.spent) { if (r.mode !== 'district') out.push({ t: 'mode', m: 'district' }); if (r.mode !== 'reinforce') out.push({ t: 'mode', m: 'reinforce' }); }
    const spendOk = p.tok[r.type] > 0 && (r.type === 'kultur' || r.type === 'wissen' || r.type === 'handel' || (r.type === 'bau' && r.mode === 'wonder') || ((r.type === 'wehr' || r.type === 'land') && r.mode === 'reinforce'));
    if (spendOk) out.push({ t: 'spend' });
    out.push({ t: 'done' });
  }
  return out;
}

return {
  DIRS, DIR_NAME, TYPES, X_TYPES, SLOTS_X, TYPE_NAME, TERRAIN, SLOT_TERRAIN, ROMAN, CARDS, CLANS, CATS, RES, CAT_RES, ERA_NAME,
  WONDERS, WONDER, TOWNS, NATURALS, DISTRICTS, GOV, TECH, TECH_LOOP, EVENTS, EVENTS_X, EVENT_NAME, FORMEN, SZENEN, szeneOf, blocked, crownHome, crownLoad, crownAt, nextEruption, LAVA_TAKT, ASCHE, events, boats, sailor, razed, sturmPlan, won, stichentscheid, AGENDA, LENGTHS, lenOf, goalOf, agendaText, techSteps, VICTORY, MAX_CITIES, ARMY_GUARD, FORT_GUARD,
  key, parse, dist, neighbors, newGame, act, legal, actor, cur, P, T, mods, tokenCap, room, diff, friendly,
  friendlyKeys, cityKeys, wondersOf, districtKeys, fortKeys, isMature, matureCount, barbAt, armiesAt, rawSlot, slotOf, cardDef,
  hexOptions, reach, traderInfo, scout, armyInfo, agendaProgress, okCulture, okCity, okAttack, okDistrict, districtsLeft, districtRoom, districtYield,
  nearFriendly, wonderCost, wonderExit, WONDER_MARKS, WONDER_ROUNDS, nextEvent, govOptions, target, sageNow, sageApply,
};
})();
if (typeof module !== 'undefined') module.exports = Eiland;
