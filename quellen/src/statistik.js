/* Eiland – Chronik einer Partie: Verlauf je Runde und Zähler je Spieler. Liegt als g.stat im Spielzustand,
   wandert also mit Speichern, Zurücknehmen und Online-Tisch mit. Die Regeln wissen nichts davon. */
const EilandStat = (() => {
'use strict';
const E = Eiland, MAX_ROUNDS = 150;
/** Verlaufswerte, in dieser Reihenfolge gespeichert. */
const KEYS = ['felder', 'staedte', 'wissen', 'wunder', 'sieg'];
const measure = (g, p) => [E.friendlyKeys(g, p.id).length, E.cityKeys(g, p.id).length, p.steps, E.wondersOf(g, p.id).length, p.done.filter(Boolean).length];
const zero = g => ({ play: Object.fromEntries(g.types.map(t => [t, 0])), won: 0, lost: 0, held: 0, fell: 0, dice: 0, rolls: 0, steps: 0 });
function begin(g) { g.stat = { from: g.round, rows: [], p: g.players.map(() => zero(g)) }; g.players.forEach((p, i) => { g.stat.p[i].steps = p.tech; }); snap(g); if (!g.film) EilandFilm.begin(g); }
/** Hält den Stand der laufenden Runde fest; innerhalb einer Runde wird die Zeile überschrieben. */
function snap(g) {
  const s = g.stat, row = { r: g.round, v: g.players.map((p, i) => measure(g, Object.assign({}, p, { steps: s.p[i].steps }))) };
  if (s.rows.length && s.rows[s.rows.length - 1].r === g.round) s.rows[s.rows.length - 1] = row; else s.rows.push(row);
  if (s.rows.length > MAX_ROUNDS) s.rows.splice(1, 1);
}
/** Führt eine Aktion aus und schreibt mit. */
function act(g, a) {
  if (!g.stat) begin(g);
  const pid = E.cur(g).id, old = g.combatLog ? g.combatLog.id : 0, adv = a.t === 'go' && g.res ? g.res.adv : 0, res = EilandFilm.mit(g, a, () => E.act(g, a));
  if (!res.ok) return res;
  const s = g.stat;
  if (a.t === 'play') s.p[pid].play[a.card]++;
  if (adv) s.p[pid].steps += adv;
  if (a.t === 'sage') s.p[g.sageLog.pid].steps += g.sageLog.tech;
  const c = g.combatLog;
  if (c && c.id !== old) {
    const A = s.p[c.att], D = c.def != null ? s.p[c.def] : null;
    if (c.win) A.won++; else A.lost++;
    A.dice += c.aRoll; A.rolls++;
    if (D) { if (c.win) D.fell++; else D.held++; D.dice += c.dRoll; D.rolls++; }
  }
  snap(g);
  return res;
}
/** Prüft eine fremde Chronik vom Online-Tisch. Passt sie nicht, beginnt sie neu. */
function clean(o, n, types) {
  const int = (v, hi) => (Number.isInteger(v) && v >= 0 && v <= hi ? v : 0);
  if (!o || !Array.isArray(o.rows) || !Array.isArray(o.p) || o.p.length !== n) return undefined;
  const rows = o.rows.slice(-MAX_ROUNDS).filter(r => r && Number.isInteger(r.r) && r.r > 0 && r.r < 10000 && Array.isArray(r.v) && r.v.length === n && r.v.every(x => Array.isArray(x) && x.length === KEYS.length))
    .map(r => ({ r: r.r, v: r.v.map(x => x.map(y => int(y, 9999))) }));
  if (!rows.length) return undefined;
  return { from: int(o.from, 9999) || 1, rows, p: o.p.map(q => { q = q || {}; const z = { play: Object.fromEntries(types.map(t => [t, int(q.play && q.play[t], 9999)])) }; for (const k of ['won', 'lost', 'held', 'fell', 'dice', 'rolls', 'steps']) z[k] = int(q[k], 99999); return z; }) };
}
return { KEYS, begin, act, clean };
})();
if (typeof module !== 'undefined') module.exports = EilandStat;
