/* Eiland – KI-Gegner. Reine Entscheidungslogik ohne DOM und ohne eigenes Gedächtnis:
   EilandKI.choose(g, stufe) liefert die nächste Aktion für den Spieler, der gerade handeln muss.
   Die KI probiert ihre Karten auf Kopien des Spielstands durch und bewertet das Ergebnis.
   Sie spielt nach denselben Regeln wie alle: Würfel kennt sie nicht im Voraus (sie rechnet mit
   Siegchancen), und was im Nebel liegt, fließt nicht in ihre Bewertung ein.
   Stufen: 1 leicht, 2 normal, 3 schwer. */
const EilandKI = (() => {
'use strict';
const E = Eiland;
const LEVELS = { 1: 'Leicht', 2: 'Normal', 3: 'Schwer' };
const NOISE = { 1: 220, 2: 60, 3: 0 };

const BASE = { kultur: 1.15, wissen: 1.35, handel: 0.8, bau: 1.1, wehr: 0.8, land: 0.7, platz: 5.5 };      // Grundgewichte der Fokuskarten

/** Was ein dauerhafter Vorteil aus einer Clan-Geschichte wert ist, je nach Gewicht der passenden Karte. */
const VORTEIL = { production: w => 4.5 * w.bau, attack: w => 5 * w.wehr, defense: () => 3.5, caravanMove: w => 4 * w.handel, tradeEvent: () => 2.5, cultureReach: w => 3.5 * w.kultur, techExtra: w => 4 * w.wissen };

// ---------- Kopie des Spielstands ----------
function clone(g) {
  const c = Object.assign({}, g);
  c.hex = {};
  for (const k in g.hex) { const h = g.hex[k], y = h.city;
    c.hex[k] = { q: h.q, r: h.r, t: h.t, owner: h.owner, rf: h.rf, city: y ? { o: y.o, cap: y.cap, w: y.w } : null, town: h.town, nat: h.nat, spawn: h.spawn, res: h.res, fog: h.fog, reg: h.reg, fort: h.fort, dist: h.dist };
    if (h.lava) c.hex[k].lava = true; if (h.asche) c.hex[k].asche = true; }
  c.players = g.players.map(p => Object.assign({}, p, { row: p.row.slice(), lvl: Object.assign({}, p.lvl), tok: Object.assign({}, p.tok), res: Object.assign({}, p.res),
    natUsed: p.natUsed.slice(), car: p.car.slice(), towns: p.towns.slice(), pacts: p.pacts.slice(), done: p.done.slice(), arm: p.arm && p.arm.slice() }));
  c.towns = g.towns.map(t => Object.assign({}, t)); c.nats = g.nats.map(t => Object.assign({}, t)); c.barbs = g.barbs.map(b => Object.assign({}, b));
  c.market = {}; for (const m in g.market) c.market[m] = g.market[m].slice();
  if (g.sturm) c.sturm = Object.assign({}, g.sturm, { von: g.sturm.von.slice() });
  if (g.krone) c.krone = { ziel: g.krone.ziel, teile: g.krone.teile.map(t => Object.assign({}, t)) };
  if (g.vulkan) c.vulkan = Object.assign({}, g.vulkan, { ziele: g.vulkan.ziele.slice() });
  c.disc = Object.assign({}, g.disc); c.queue = g.queue.map(q => Object.assign({}, q)); c.log = []; c.taten = [];
  if (g.res) { c.res = Object.assign({}, g.res); if (g.res.moved) c.res.moved = g.res.moved.slice(); if (g.res.mp) c.res.mp = g.res.mp.slice(); if (g.res.combat) c.res.combat = Object.assign({}, g.res.combat); }
  return c;
}
/** Streuung für leichtere Stufen; hängt nur vom Spielstand ab, damit die KI nicht hin und her schwankt. */
function jitter(g, lvl, tag) {
  if (!NOISE[lvl]) return 0;
  let h = (g.round * 7919 + g.turn * 104729 + (g.R || 0)) | 0;
  for (let i = 0; i < tag.length; i++) h = Math.imul(h ^ tag.charCodeAt(i), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 1540483477); h ^= h >>> 15;
  return ((h >>> 0) / 4294967296 - 0.5) * NOISE[lvl];
}

// ---------- Bewertung ----------
/** Bestandsaufnahme aller Spieler in einem Durchgang über die Karte. */
function survey(g) {
  const s = g.players.map(() => ({ land: 0, cities: [], wonders: [], terr: {}, forts: 0, newland: 0, dist: [], yield: 0, full: 0, rf: 0, nats: 0, natRes: new Set(), lords: 0 }));
  for (const k in g.hex) {
    const h = g.hex[k], o = h.city ? h.city.o : h.town != null ? g.towns[h.town].lord : h.owner;
    if (o == null) continue;
    const a = s[o];
    a.land++; if (h.town == null) a.terr[h.t] = (a.terr[h.t] || 0) + 1; else a.lords++;
    if (h.reg != null) a.newland++;
    if (h.city) { a.cities.push(k); if (h.city.w) a.wonders.push(h.city.w); if (h.fort) a.forts++; }
    if (h.dist) { const y = E.districtYield(g, k, h.dist); a.dist.push(h.dist); a.yield += y; if (y >= 3) a.full++; }
    if (h.rf) a.rf++;
  }
  for (const n of g.nats) if (n.holder != null) { s[n.holder].nats++; s[n.holder].natRes.add(E.NATURALS[n.def].res); }
  return s;
}
/** Wie weit eine Stadt erschlossen ist, 0 bis 1. */
function ripe(g, k) {
  let need = 0, have = 0;
  for (const n of E.neighbors(g, k)) {
    const x = g.hex[n];
    if (x.t === 'wasser' || x.town != null || x.city || x.fog || x.fort || E.blocked(g, n)) continue;
    need++; if (x.owner === g.hex[k].city.o) have++;
  }
  return need ? have / need : 1;
}
/** Fortschritt je Ziel, 1 heißt geschafft. z: Zielwert, len: Länge der Partie (siehe AGENDA in engine.js). */
const PROG = {
  cities5: (g, p, a, z) => a.cities.length / z,
  mature3: (g, p, a, z) => a.ripe.slice(0, z).reduce((x, y) => x + (y === 1 ? 1 : y * 0.7), 0) / z,
  wonders2: (g, p, a, z) => a.wonders.length / z,
  era3: (g, p, a, z, len) => {
    const era = len === 1 ? 2 : 3, own = a.cities.filter(k => g.hex[k].city.w && E.WONDER[g.hex[k].city.w].era >= era);
    if (own.length) return len < 3 ? 1 : Math.max(...own.map(k => { const r = ripe(g, k); return r === 1 ? 1 : 0.6 + 0.3 * r; }));
    return (len < 3 ? 1 : 0.6) * (0.25 * Math.max(...E.CATS.map(c => (g.market[c].length ? Math.min(2, 3 - g.market[c].length + 3 - era) : 0))) + 0.08 * (p.lvl.bau - 1));
  },
  tech24: (g, p, a, z) => E.techSteps(p) / z,
  nat2: (g, p, a, z) => a.nats / z,
  towns2: (g, p, a, z) => a.lords / z,
  kills4: (g, p, a, z) => p.kills / z,
  diplo3: (g, p, a, z) => (p.towns.length + p.pacts.length) / z,
  res3: (g, p, a, z) => Object.keys(E.RES).filter(r => p.res[r] > 0 || a.natRes.has(r)).length / z,
  land18: (g, p, a, z) => a.land / z,
  terr5: (g, p, a, z) => Object.values(a.terr).reduce((n, x) => n + Math.min(x, z === 10 ? 2 : 1), 0) / z,
  forts2: (g, p, a, z) => a.forts / z,
  forttown: (g, p, a, z) => (Math.min(z - 1, a.forts) + Math.min(1, a.lords)) / z,
  explore3: (g, p, a, z) => (p.explored || 0) / z,
  newland6: (g, p, a, z) => a.newland / z,
  dist4: (g, p, a, z) => a.dist.length / z,
  rich2: (g, p, a, z) => a.full / z,
};
/** Fortschritt auf den Siegkarten. Karten, die zum Sieg nicht mehr nötig sind, zählen kaum. */
function victoryScore(g, p, a) {
  let done = 0, hold = 0; const open = [];
  g.victory.forEach((vi, i) => {
    const v = E.VICTORY[vi], pr = v.ag.map(id => Math.min(1, PROG[id](g, p, a, E.goalOf(g, id), E.lenOf(g)))), best = Math.max(...pr);
    if (best >= 1 || (p.done[i] && !v.keep)) { done++; hold++; }
    else open.push(Math.pow(best, 1.35) + 0.08 * Math.min(...pr));
  });
  const need = Math.max(0, g.need - done);
  open.sort((x, y) => y - x);
  let s = 100 * Math.min(done, g.need) + 15 * Math.max(0, done - g.need);
  open.forEach((x, i) => { s += x * (i < need ? 72 : 9); });
  if (done >= g.need) s += 400;
  return s;
}
/** Gemeinsame Partie: Was dem ganzen Bund nützt, zählt für jeden Clan gleich. */
function stormScore(g) {
  const S = g.sturm, left = Math.max(1, S.ziel - E.razed(g)), own = Object.keys(g.hex).filter(k => g.hex[k].owner != null || g.hex[k].city);
  let v = 110 * E.razed(g) - S.not * (5 + 10 * S.not / S.max);
  const lairs = [];
  for (const b of g.barbs) {
    if (b.tot || g.hex[b.home].fog) continue;
    lairs.push((b.pos == null ? 22 : 0) + 14 / (1 + Math.min(...own.map(k => E.dist(k, b.home)))));      // ein leeres Lager, an das unser Gebiet heranreicht, ist halb gewonnen
  }
  return v + lairs.sort((a, b) => b - a).slice(0, left).reduce((a, b) => a + b, 0);
}
// Versunkene Krone: Wege statt Luftlinie, denn ein Träger muss wirklich nach Hause kommen.
const WEGE = new Map();
/** Schritte von jedem bekannten Feld bis k über begehbares Land. Städte, Marker und Figuren zählen nicht als Hindernis. */
function weg(g, k) {
  let nebel = 0; for (const y in g.hex) if (g.hex[y].fog) nebel++;
  const id = [k, nebel, g.form, g.towns.map(t => t.k)].join('|');
  let m = WEGE.get(id);
  if (!m) {
    m = { [k]: 0 }; const q = [k];
    for (let i = 0; i < q.length; i++) for (const n of E.neighbors(g, q[i])) { const h = g.hex[n]; if (m[n] == null && !h.fog && (h.t !== 'wasser' || E.boats(g))) { m[n] = m[q[i]] + 1; q.push(n); } }
    if (WEGE.size > 400) WEGE.clear();
    WEGE.set(id, m);
  }
  return m;
}
const heimat = (g, pid) => { for (const k in g.hex) { const c = g.hex[k].city; if (c && c.cap && c.o === pid) return k; } return '0,0'; };
/** Stand eines Clans im Rennen um die Krone: Bruchstücke zu Hause, unterwegs und die Figuren, die zu weiteren laufen. */
function crownScore(g, pid) {
  const K = g.krone, p = g.players[pid], heim = E.crownHome(g, pid), home = heimat(g, pid), nachHause = weg(g, home), fremd = [];
  let v = 170 * heim + (heim >= K.ziel - 1 ? 30 : 0), verdeckt = 0;
  const ziele = [];      // [Feld, Gewicht, nur für Armeen]
  for (const x of g.players) if (x.id !== pid && x.arm) for (const k of x.arm) if (k != null) fremd.push(k);
  for (const t of K.teile) {
    if (t.heim === pid) continue;
    if (t.heim != null) { ziele.push([heimat(g, t.heim), 9 + 9 * E.crownHome(g, t.heim) / K.ziel, true]); continue; }
    if (!t.tr) { if (g.hex[t.k].fog) verdeckt++; else ziele.push([t.k, 26, false]); continue; }
    const wo = g.players[t.tr[0]][t.tr[1]][t.tr[2]]; if (wo == null) continue;
    if (t.tr[0] === pid) {
      const d = nachHause[wo] == null ? E.dist(wo, home) + 6 : nachHause[wo], nah = Math.min(9, ...fremd.map(k => E.dist(k, wo)));
      v += 60 + 90 / (1 + 0.35 * d) - (nah < 4 ? (t.tr[1] === 'car' ? 9 : 3) * (4 - nah) : 0);
    } else ziele.push([wo, t.tr[1] === 'car' ? 30 : 17, true]);
  }
  if (verdeckt) { v += (p.explored || 0) * 7; for (const k in g.hex) if (g.hex[k].fog && g.hex[k].reg != null) ziele.push([k, 11, false]); }
  for (const art of ['arm', 'car']) p[art].forEach((k, i) => {
    if (k == null || E.crownLoad(g, pid, art, i)) return;
    let b = 0;
    for (const [z, w, nurArmee] of ziele) {
      if (nurArmee && art === 'car') continue;
      if (w / (1.5 + E.dist(k, z)) <= b) continue;
      const d = g.hex[z].fog ? E.dist(k, z) : weg(g, z)[k];
      if (d != null) b = Math.max(b, w / (1.5 + d));
    }
    v += b;
  });
  return v;
}
/** Vulkan: Was auf glühenden Feldern liegt, ist so gut wie verloren. */
function lavaRisk(g, pid) {
  let v = 0; const p = g.players[pid];
  for (const k of g.vulkan.ziele) { const h = g.hex[k]; if (h.owner === pid) v += h.dist ? 4 : 1.6; for (const y of p.car) if (y === k) v += 4; for (const y of p.arm || []) if (y === k) v += 4; }
  return v;
}
/** Welche Ziele auf den ausliegenden Siegkarten für diesen Spieler noch offen sind. */
function wanted(g, p) {
  const w = new Set();
  if (g.sturm || g.krone) return w;      // die Siegkarten zählen dann nicht
  g.victory.forEach((vi, i) => { if (!p.done[i] || E.VICTORY[vi].keep) for (const a of E.VICTORY[vi].ag) w.add(a); });
  return w;
}
/** Bedeutung der Fokuskarten für diesen Spieler. */
function weights(g, p) {
  const w = wanted(g, p), has = (...a) => a.some(x => w.has(x)), maxed = E.T(g).every(t => p.lvl[t] >= 4), weise = E.techSteps(p) >= E.goalOf(g, 'tech24');
  const o = { kultur: BASE.kultur, wissen: p.tech < 12 ? BASE.wissen : BASE.wissen * 0.67, handel: BASE.handel, bau: BASE.bau, wehr: BASE.wehr, land: BASE.land };
  if (has('land18', 'terr5', 'mature3', 'nat2', 'newland6')) o.kultur += 0.35;
  if (has('tech24')) o.wissen += weise ? 0 : 0.45;
  if (has('diplo3')) o.handel += 0.35;
  if (has('explore3')) o.handel += 0.2;
  if (has('wonders2', 'era3')) o.bau += 0.45;
  if (has('cities5')) o.bau += 0.2;
  if (has('towns2', 'kills4', 'forts2', 'forttown', 'explore3')) o.wehr += 0.4;
  if (has('dist4', 'rich2')) o.land += 0.5;
  if (g.sturm) { o.wehr += 0.7; o.kultur += 0.2; }
  if (g.krone) { o.wehr += 0.7; o.handel += 0.6; }
  if (g.x) o.wehr += 0.1;
  if (maxed && (weise || !has('tech24'))) o.wissen = 0.2;       // ausgelernt
  return o;
}
/** Ziele in der gemeinsamen Partie: Plünderer, verlassene Lager und, solange sichtbare Lager nicht reichen, der Nebel. */
function lairTargets(g) {
  const out = []; let seen = 0;
  for (const b of g.barbs) {
    if (b.tot) continue;
    if (!g.hex[b.home].fog) { seen++; if (b.pos == null) out.push([b.home, 11]); }
    if (b.pos != null && !g.hex[b.pos].fog) out.push([b.pos, b.pos === b.home ? 10 : 8]);
  }
  const hidden = seen < g.sturm.ziel - E.razed(g);
  for (const k in g.hex) { const h = g.hex[k]; if (h.fog && h.reg != null) out.push([k, hidden ? 7 : 1.5]); }
  return out;
}
/** Lohnende Ziele für Armeen, mit Gewicht. Nebelfelder zählen nur als „unbekannt“. */
function armyTargets(g, pid, w) {
  if (g.sturm) return lairTargets(g);
  const out = [], p = g.players[pid], has = (...a) => a.some(x => w.has(x));
  const rush = p.done.filter(Boolean).length >= g.need - 1 ? 3 : 1;      // kurz vor dem Sieg zählt nur noch das letzte Ziel
  for (const k in g.hex) {
    const h = g.hex[k];
    if (h.fog) { if (h.reg != null && (has('explore3') || (p.explored || 0) < 2)) out.push([k, has('explore3', 'newland6') ? 5 * rush : 2.5]); continue; }
    if (h.fort && !h.city) out.push([k, has('forts2', 'forttown', 'cities5') ? 7 * rush : 4]);
    else if (h.town != null && g.towns[h.town].lord !== pid && has('towns2', 'forttown')) out.push([k, 6 * rush]);
    else if (h.nat != null && h.owner != null && h.owner !== pid && has('nat2')) out.push([k, 5 * rush]);
  }
  for (const b of g.barbs) if (b.pos && !g.hex[b.pos].fog) out.push([b.pos, has('kills4') ? 6 * rush : 2.5]);
  return out;
}
function near(k, targets) { let m = 0; for (const [t, v] of targets) { const x = v / (1.5 + E.dist(k, t)); if (x > m) m = x; } return m; }

function value(g, pid) {
  if (g.winner != null || (g.sturm && g.sturm.ende)) return E.won(g, pid) ? 1e5 : -1e5;
  const s = survey(g), p = g.players[pid], a = s[pid], w = wanted(g, p), wt = weights(g, p), late = Math.max(0.3, 1 - Math.max(0, g.round - 12) / 30);
  const maxed = E.T(g).every(t => p.lvl[t] >= 4);
  for (const x of g.players) s[x.id].ripe = s[x.id].cities.map(k => ripe(g, k)).sort((y, z) => z - y);
  const stand = x => (g.krone ? crownScore(g, x.id) : victoryScore(g, x, s[x.id]));
  let v = g.sturm ? stormScore(g) : stand(p);
  let foe = 0;
  if (!g.sturm) for (const x of g.players) if (x.id !== pid) foe = Math.max(foe, stand(x) + s[x.id].land * 0.8 + s[x.id].cities.length * 4);
  v -= 0.35 * foe;
  if (g.vulkan) v -= lavaRisk(g, pid);
  v += a.land * 0.9 + a.cities.length * 6 + a.wonders.length * 5 + a.nats * 3 + a.yield * (g.x ? 1.6 : 0) + a.lords * 4;
  for (const r of a.ripe) v += r * 4 + (r === 1 ? 3 : 0);
  // Karten: Stufen, Marker und ihr Platz auf der Leiste
  for (const t of E.T(g)) {
    v += (p.lvl[t] - 1) * 6 * wt[t] + Math.min(p.tok[t], 4) * 0.75 * wt[t] - (p.tok[t] > 2 ? 0.4 : 0) + Math.sqrt(E.slotOf(g, p, t)) * BASE.platz * wt[t] * late;
  }
  v += (p.top ? (w.has('tech24') ? E.techSteps(p) : 24) : p.tech) * 0.9 + (maxed ? 0 : p.tech * 0.3) + (p.top ? 8 : 0);
  for (const r in p.res) v += Math.min(2, p.res[r]) * 1.8 + (w.has('res3') && p.res[r] > 0 ? 1 : 0);
  v += p.kills * 0.8 + (p.towns.length + p.pacts.length) * 3;
  for (const q of g.queue) if (q.pid === pid) v += q.k === 'token' ? q.n * 0.9 : q.k === 'upgrade' ? (E.T(g).some(t => p.lvl[t] < q.level) ? (q.level - 1) * 5 : 0.9) : 0;
  // Befestigungen lohnen sich dort, wo Plünderer stehen
  if (a.rf) for (const k in g.hex) {
    const h = g.hex[k]; if (!h.rf || h.owner !== pid) continue;
    let danger = 0.25; for (const n of E.neighbors(g, k)) if (E.barbAt(g, n)) danger += 0.7;
    v += danger * (h.nat != null || h.dist ? 2.2 : 1);
  }
  // Städte neben Plünderern sind gefährdet
  for (const k of a.cities) if (!g.hex[k].city.cap) for (const n of E.neighbors(g, k)) if (E.barbAt(g, n)) v -= 1.6;
  // Händler unterwegs: Nähe zu neuen Handelspartnern
  const goals = [];
  g.towns.forEach((t, i) => { if (t.lord == null) goals.push([t.k, p.towns.includes(i) ? 2 : w.has('diplo3') ? 9 : 6]); });
  for (const x of g.players) if (x.id !== pid) for (const k of s[x.id].cities) goals.push([k, p.pacts.includes(x.id) ? 2 : w.has('diplo3') ? 9 : 5]);
  for (const c of p.car) if (c != null) v += near(c, goals) + (E.friendly(g, pid, c) ? 0 : 0.2);
  if (p.arm && g.krone) v += 0.6 * p.arm.filter(Boolean).length;
  else if (p.arm) { const ts = armyTargets(g, pid, w); for (const k of p.arm) if (k != null) v += 0.6 + near(k, ts); }
  return v;
}

// ---------- Werkzeuge ----------
function after(g, ...acts) { const c = clone(g); for (const a of acts) { const r = E.act(c, a); if (!r.ok) return null; } return c; }
function best(list, f) { let b = null, m = -Infinity; for (const x of list) { const v = f(x); if (v != null && v > m) { m = v; b = x; } } return b == null ? null : { x: b, v: m }; }
/** Chance, mit Vorsprung d (Bonus Angriff minus Bonus Verteidigung) zu gewinnen; Gleichstand verliert. */
function chance(d) { let n = 0; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + d > b) n++; return n / 36; }
/** Erwarteter Wert eines Angriffs auf k: beide Ausgänge werden durchgespielt, der Würfel nicht. */
function attackValue(g, pid, k) {
  const r = g.res, t = E.target(g, pid, k), p = g.players[pid];
  const own = p.tok.wehr, his = t.def != null ? g.players[t.def].tok.wehr : 0;
  const pr = chance(r.base - t.dBonus + 0.8 * own + (g.x && own ? 0.6 : 0) - 0.7 * his - (g.x && his ? 0.4 : 0));
  const end = win => {
    const c = clone(g); if (!E.act(c, { t: 'hex', k }).ok) return null;
    if (c.phase === 'over') return value(c, pid);      // schon der Weg zum Angriff hat gewonnen
    if (!c.res || !c.res.combat) return null;
    Object.assign(c.res.combat, win ? { aRoll: 90, dRoll: 0 } : { aRoll: 0, dRoll: 90 });
    for (let i = 0; i < 3 && c.res && c.res.combat; i++) E.act(c, { t: 'pass' });
    return value(c, pid);
  };
  const a = end(true), b = end(false);
  return a == null || b == null ? null : { v: pr * a + (1 - pr) * b, p: pr };
}

/** Erkundung mit der gewählten Figur, ohne Blick hinter den Nebel: zählt Fund und Lohn, öffnet aber nichts. */
function blindScout(g, pid, from) { const c = clone(g); E.scout(c, pid, from); c.queue.push({ k: 'token', pid, n: 1 }); return c; }
const FUND = 1.5;      // was hinter dem Nebel im Schnitt wartet

// ---------- Entscheidungen je Phase ----------
function combatStep(g) {
  const c = g.res.combat, att = c.stage === 'att', pl = att ? E.cur(g) : g.players[c.def];
  const aT = c.aRoll + c.aBonus + c.aSpent, dT = c.dRoll + c.dBonus + c.dSpent;
  const lack = att ? dT + 1 - aT : aT - dT;
  if (lack <= 0 || pl.tok.wehr <= 0) return { t: 'pass' };
  const re = g.x && !(att ? c.aRe : c.dRe), roll = (att ? c.aRoll : c.dRoll) + lack, hit = Math.max(0, Math.min(1, (7 - roll) / 6));
  if (lack === 1) return { t: 'spend' };
  if (re && hit >= 0.5) return { t: 'reroll' };
  if (pl.tok.wehr >= lack) return { t: 'spend' };
  if (re && hit > 0) return { t: 'reroll' };
  return { t: 'pass' };
}
function resolveStep(g, lvl) {
  const r = g.res, p = E.cur(g), pid = p.id, now = value(g, pid), nz = tag => jitter(g, lvl, r.type + tag);
  const hexBest = () => best(E.hexOptions(g), k => { const c = after(g, { t: 'hex', k }); return c && value(c, pid) + nz(k) * 0.3; });
  if (r.combat) return combatStep(g);
  if (r.type === 'kultur') {
    const b = hexBest();
    if (b) return { t: 'hex', k: b.x };
    return p.tok.kultur > 0 && r.left <= 0 ? { t: 'spend' } : { t: 'done' };
  }
  if (r.type === 'wissen') return p.tok.wissen > 0 ? { t: 'spend' } : { t: 'go' };
  if (r.type === 'handel') {
    const deals = [];
    const scan = c => { const l = []; p.car.forEach((_, i) => { if (!c.res.moved.includes(i)) for (const [k, o] of E.traderInfo(c, pid, i, c.res)) l.push({ i, k, from: o.kind === 'explore' ? o.from : null }); }); return l; };
    const deal = k => !g.hex[k].fog && (g.hex[k].town != null || g.hex[k].city);      // im Nebel ist nichts bekannt
    for (const o of scan(g)) deals.push(o);
    if (!deals.some(o => deal(o.k)) && p.tok.handel > 0) {        // reicht ein Marker für einen Abschluss?
      const c = clone(g); for (let i = 0; i < p.tok.handel; i++) { c.res.range++; if (scan(c).some(o => deal(o.k))) return { t: 'spend' }; }
    }
    const b = best(deals, o => {
      if (o.from != null) { const s = r.sel === o.i ? g : after(g, { t: 'pick', i: o.i }); return s && value(blindScout(s, pid, o.from), pid) + FUND + nz(o.k); }
      const c = after(g, ...(r.sel === o.i ? [] : [{ t: 'pick', i: o.i }]), { t: 'hex', k: o.k }); return c && value(c, pid) + nz(o.k) * 0.3; });
    if (!b || b.v < now - 12) return { t: 'done' };
    return r.sel === b.x.i ? { t: 'hex', k: b.x.k } : { t: 'pick', i: b.x.i };
  }
  if (r.type === 'bau') {
    if (r.mode === 'wonder' && r.w && (r.used || r.spent || r.prod >= E.wonderCost(g, r.w))) return wonderStep(g, r, p);
    if (r.used || r.spent) return { t: 'done' };
    const free = E.cityKeys(g, pid).filter(k => !g.hex[k].city.w), c1 = r.mode === 'city' ? g : after(g, { t: 'mode', m: 'city' });
    const plans = [];
    for (const k of E.hexOptions(c1)) { const c = after(c1, { t: 'hex', k }); if (c) plans.push({ m: 'city', k, v: value(c, pid) + nz(k) * 0.3 }); }
    if (free.length) for (const cat of E.CATS) {
      const id = g.market[cat][0]; if (!id) continue;
      let c = after(g, ...(r.mode === 'wonder' ? [] : [{ t: 'mode', m: 'wonder' }]), ...(r.mode === 'wonder' && r.w === id ? [] : [{ t: 'wonder', id }]));
      for (let i = 0; c && i < 14 && c.res && c.res.type === 'bau'; i++) { const a = wonderStep(c, c.res, c.players[pid]); if (a.t === 'done') { c = null; break; } if (!E.act(c, a).ok) c = null; }
      if (c) plans.push({ m: 'wonder', id, v: value(c, pid) + nz(id) });
    }
    const b = best(plans, x => x.v);
    if (!b) return { t: 'done' };
    if (r.mode !== b.x.m) return { t: 'mode', m: b.x.m };
    if (b.x.m === 'city') return { t: 'hex', k: b.x.k };
    return r.w === b.x.id ? wonderStep(g, r, p) : { t: 'wonder', id: b.x.id };
  }
  if (r.type === 'wehr' && r.mode === 'army') {
    const ops = [];
    p.arm.forEach((_, i) => { if (r.mp[i] > 0) for (const [k, o] of E.armyInfo(g, pid, i, r)) ops.push({ i, k, kind: o.kind, from: o.from }); });
    const b = best(ops, o => {
      const s = r.sel === o.i ? g : after(g, { t: 'pick', i: o.i }); if (!s) return null;
      if (o.kind === 'attack') { const a = attackValue(s, pid, o.k); return a && a.p >= 0.25 ? a.v + nz(o.k) : null; }
      if (o.kind === 'explore') return value(blindScout(s, pid, o.from), pid) + FUND + nz(o.k);
      const c = after(s, { t: 'hex', k: o.k }); return c && value(c, pid) + nz(o.k) * 0.3;
    });
    if (!b || b.v <= now + 0.05) return { t: 'done' };
    return r.sel === b.x.i ? { t: 'hex', k: b.x.k } : { t: 'pick', i: b.x.i };
  }
  if (r.type === 'wehr') {
    const strike = c => best(E.hexOptions(c), k => { const a = attackValue(c, pid, k); return a && a.p >= 0.3 ? a.v + nz(k) : null; });
    if (r.mode === 'attack') { const b = strike(g); return b && b.v > now ? { t: 'hex', k: b.x } : r.did || r.mode && r.left <= 0 ? { t: 'done' } : reinforceOr(g, pid); }
    if (r.mode === 'reinforce') { const b = hexBest(); return b ? { t: 'hex', k: b.x } : { t: 'done' }; }
    const b = strike(after(g, { t: 'mode', m: 'attack' }));
    return b && b.v > now + 1 ? { t: 'mode', m: 'attack' } : reinforceOr(g, pid);
  }
  if (r.type === 'land') {
    if (r.mode === 'reinforce') { const b = hexBest(); return b ? { t: 'hex', k: b.x } : { t: 'done' }; }
    const c = r.mode === 'district' ? g : after(g, { t: 'mode', m: 'district' }), ops = [], left = E.districtsLeft(g, pid), wt = weights(g, p);
    for (const k of E.hexOptions(c)) ops.push({ k, d: best(left, d => E.districtYield(g, k, d) * 2 + wt[d]).x });      // je Feld nur die ergiebigste Art
    const b = best(ops, o => { const x = after(c, { t: 'district', k: o.k, d: o.d }); return x && value(x, pid) + wt[o.d] + nz(o.k + o.d) * 0.3; });
    if (b) return r.mode === 'district' ? { t: 'district', k: b.x.k, d: b.x.d } : { t: 'mode', m: 'district' };
    return r.did ? { t: 'done' } : reinforceOr(g, pid);
  }
  return { t: 'done' };
}
function reinforceOr(g, pid) { return Object.keys(g.hex).some(k => g.hex[k].owner === pid && !g.hex[k].rf) ? { t: 'mode', m: 'reinforce' } : { t: 'done' }; }
/** Bezahlt das gewählte Weltwunder: erst Naturwunder, dann Marker und Vorrat; Bauplatz ist die sicherste Stadt. */
function wonderStep(g, r, p) {
  const cost = E.wonderCost(g, r.w), rt = E.CAT_RES[E.WONDER[r.w].cat];
  if (r.prod >= cost) {
    const b = best(E.hexOptions(g), k => (g.hex[k].city.cap ? 5 : 0) - E.neighbors(g, k).filter(n => E.barbAt(g, n)).length);
    return b ? { t: 'hex', k: b.x } : { t: 'done' };
  }
  const nats = g.nats.map((n, i) => (n.holder === p.id && !p.natUsed.includes(i) && E.NATURALS[n.def].res === rt ? i : -1)).filter(i => i >= 0);
  const lack = cost - r.prod;
  if (lack > 2 * nats.length + 2 * p.res[rt] + p.tok.bau) return { t: 'done' };
  if (nats.length) return { t: 'useNat', i: nats[0] };
  if (p.res[rt] > 0 && (lack >= 2 || !p.tok.bau)) return { t: 'useRes' };
  return p.tok.bau > 0 ? { t: 'spend' } : { t: 'useRes' };
}
/** Spielt eine Karte auf einer Kopie zu Ende und bewertet das Ergebnis. */
function playOut(g, card, lvl) {
  const pid = E.cur(g).id, turn = g.turn, round = g.round, c = after(g, { t: 'play', card });
  if (!c) return null;
  for (let i = 0; i < 40 && c.phase === 'resolve' && c.turn === turn && c.round === round; i++) {
    const r = c.res, a = resolveStep(c, lvl);
    if (a.t === 'hex' && (r.type === 'handel' || (r.type === 'wehr' && r.mode !== 'reinforce'))) {      // Kampf und Erkundung: Erwartungswert statt Ergebnis
      const o = r.type === 'handel' ? E.traderInfo(c, pid, r.sel, r).get(a.k) : r.mode === 'army' ? E.armyInfo(c, pid, r.sel, r).get(a.k) : { kind: 'attack' };
      if (o.kind === 'attack') return Math.max(attackValue(c, pid, a.k).v, value(c, pid));
      if (o.kind === 'explore') { const b = blindScout(c, pid, o.from); E.act(b, { t: 'done' }); return value(b, pid) + FUND; }
    }
    if (!E.act(c, a).ok) return null;
  }
  return value(c, pid);
}

function decide(g, lvl) {
  const a = E.actor(g), p = g.players[a], q = g.queue[0];
  if (g.phase === 'confirm') return { t: 'end' };
  if (g.phase === 'resolve') return resolveStep(g, lvl);
  if (g.phase === 'choose') { const b = best(p.row, t => { const v = playOut(g, t, lvl); return v == null ? null : v + jitter(g, lvl, t); }); return b && { t: 'play', card: b.x }; }
  const wt = weights(g, p);
  if (g.phase === 'token') {
    const cap = E.tokenCap(g, a), b = best(E.T(g).filter(t => p.tok[t] < cap), t => wt[t] * (1.6 - 0.35 * p.tok[t]) * (t === 'wehr' && !g.x ? 0.8 : 1) * (t === 'land' ? 0.4 : 1) + jitter(g, lvl, 'm' + t + p.tok[t]) * 0.05);
    return b && { t: 'token', card: b.x };
  }
  if (g.phase === 'upgrade') { const b = best(E.T(g).filter(t => p.lvl[t] < q.level), t => wt[t] * (q.level - p.lvl[t]) * (t === 'wissen' && p.tech > 15 ? 0.6 : 1) + jitter(g, lvl, 'u' + t) * 0.05); return b && { t: 'upgrade', card: b.x }; }
  if (g.phase === 'sage') {      // Erwartungswert über beide Ausgänge; den Wurf kennt die KI nicht
    const s = E.sageNow(g), ops = s.kap.wahl.map((w, o) => ({ w, o })).filter(x => s.frei[x.o]);
    const b = best(ops, ({ w, o }) => {
      let v = 0;
      for (const out of w.aus) {
        const c = clone(g); c.queue.shift();
        if (w.kostet) E.sageApply(c, a, { weg: w.kostet.weg });
        const fx = out.fx.nebel ? Object.assign({}, out.fx, { nebel: 0, frei: (out.fx.frei || 0) + 1 }) : out.fx;      // kein Blick hinter den Nebel
        E.sageApply(c, a, fx);
        let x = value(c, a); for (const m in fx.mod || {}) x += VORTEIL[m](wt) * fx.mod[m] * Math.max(0.3, 1 - Math.max(0, g.round - 11) / 20);
        v += x * (w.aus.length > 1 ? out.p / 100 : 1);
      }
      return v + jitter(g, lvl, 's' + o + g.rng) * 0.03;
    });
    return b && { t: 'sage', o: b.x.o };
  }
  if (g.phase === 'gov') { const b = best(E.govOptions(g, a), t => wt[t]); return { t: 'gov', card: b && (!p.gov || b.v > wt[p.gov]) ? b.x : null }; }
  return null;
}
/** Nächste Aktion der KI; immer eine erlaubte, solange die Partie läuft. */
function choose(g, lvl) {
  lvl = LEVELS[lvl] ? lvl : 2;
  let a = null;
  try { a = decide(g, lvl); } catch (_) { if (EilandKI.debug) throw _; }
  if (a && E.act(clone(g), a).ok) return a;
  if (EilandKI.debug) throw new Error('Unerlaubt: ' + JSON.stringify(a) + ' ' + g.phase);
  const l = E.legal(g);
  return l.find(x => x.t === 'done' || x.t === 'pass') || l[0] || null;
}
return { LEVELS, BASE, choose, value, debug: false };
})();
if (typeof module !== 'undefined') module.exports = EilandKI;
