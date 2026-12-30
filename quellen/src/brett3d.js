/* Eiland – Spielbrett in 3D. Bekommt Spielzustand und Markierungen, zeichnet mit WebGL (three.min.js) und meldet Tippen und Zeigen auf Felder.
   Keine Spielregeln, keine Dialoge: die stehen in engine.js und ui.js. Ohne WebGL liefert create() null, dann bleibt die flache Karte. */
const EilandBrett = (() => {
'use strict';
const T = typeof THREE === 'undefined' ? null : THREE;
const W3 = Math.sqrt(3), TAU = Math.PI * 2;
const HOEHE = { wasser: 0.02, weide: 0.2, feld: 0.22, wald: 0.26, huegel: 0.36, berg: 0.44 };
const GIPFEL = { wasser: 0, weide: 0.08, feld: 0.12, wald: 0.42, huegel: 0.26, berg: 0.85 };     // wie weit Bäume und Berge über das Feld ragen
const FARBE = { weide: '#a3cb63', feld: '#e9c04c', wald: '#4b8a50', huegel: '#cd7a52', berg: '#8f99a8' };
const ERDE = '#6f5138', STEIN = '#a9b0b8', STEIN2 = '#7f8894', HOLZ = '#7a5434', PUTZ = '#efe4cc', GOLD = '#ffc83d', DUNKEL = '#1b1418', SEE = '#0d3442';
const ORT = h => [W3 * (h.q + h.r / 2), 1.5 * h.r];
const ECKE = Array.from({ length: 7 }, (_, i) => { const a = Math.PI / 180 * (60 * i - 90); return [Math.cos(a), Math.sin(a)]; });
const KANTE = [[1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1]];      // Nachbar hinter der Kante zwischen Ecke i und i + 1
const klemm = (x, a, b) => Math.max(a, Math.min(b, x));
/** Fester Zufall je Feld, damit Bäume bei jedem Neuzeichnen am selben Platz stehen. */
function wuerfel(k) { let s = 2166136261; for (const c of k) s = Math.imul(s ^ c.charCodeAt(0), 16777619); return () => { s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x6d2b79f5 | 0; let t = Math.imul(s ^ (s >>> 13), 3266489909); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; }; }

// ---------- Bausteine: einfache Körper, zu einem Netz verschmolzen ----------
const formen = {};
function form(id, mk) {
  if (id === 'k' && !mk) mk = () => new T.BoxGeometry(1, 1, 1).translate(0, .5, 0);
  if (!formen[id]) { const a = mk(), b = a.index ? a.toNonIndexed() : a; formen[id] = b.attributes.position.array; }
  return formen[id];
}
const giebel = () => { const g = new T.BufferGeometry(), a = [-.5, 0, .5], b = [.5, 0, .5], c = [.5, 0, -.5], d = [-.5, 0, -.5], e = [-.5, 1, 0], f = [.5, 1, 0];
  g.setAttribute('position', new T.BufferAttribute(new Float32Array([a, b, f, a, f, e, c, d, e, c, e, f, d, a, e, b, c, f].flat()), 3)); return g; };
const farben = new Map();
function rgb(c) { let v = farben.get(c); if (!v) { const x = new T.Color(c); v = [x.r, x.g, x.b]; farben.set(c, v); } return v; }
function misch(a, b, t) { const x = new T.Color(a).lerp(new T.Color(b), t); return '#' + x.getHexString(); }

class Bau {
  constructor() { this.t = { matt: { p: [], c: [], w: [] }, glanz: { p: [], c: [], w: [] }, edel: { p: [], c: [], w: [] } }; this.m = new T.Matrix4(); this.licht = 0; this.weh = 0; }
  /** Unterbau an einer Stelle: alles in fn steht relativ dazu. */
  bei(x, y, z, ry, s, fn) { const alt = this.m; this.m = alt.clone().multiply(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(0, ry || 0, 0)), new T.Vector3(s, s, s))); fn(this); this.m = alt; }
  edel(fn) { const l = this.licht; this.licht = 2; fn(this); this.licht = l; }
  leucht(fn) { const l = this.licht; this.licht = 1; fn(this); this.licht = l; }
  setz(arr, farbe, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
    const m = this.m.clone().multiply(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz))).elements;
    const o = this.t[this.licht === 2 ? 'edel' : this.licht ? 'glanz' : 'matt'], [r, g, b] = rgb(farbe), v = this.weh;
    for (let i = 0; i < arr.length; i += 3) {
      const a = arr[i], c = arr[i + 1], d = arr[i + 2];
      o.p.push(m[0] * a + m[4] * c + m[8] * d + m[12], m[1] * a + m[5] * c + m[9] * d + m[13], m[2] * a + m[6] * c + m[10] * d + m[14]);
      o.c.push(r, g, b); o.w.push(v === 'fahne' ? (a + .5) * .07 : v ? c * v : 0);
    }
    return this;
  }
  kasten(w, h, d, f, x = 0, y = 0, z = 0, ry = 0) { return this.setz(form('k', () => new T.BoxGeometry(1, 1, 1).translate(0, .5, 0)), f, x, y, z, w, h, d, 0, ry); }
  rund(oben, unten, h, n, f, x = 0, y = 0, z = 0, ry = 0) { const q = unten ? oben / unten : 0; return this.setz(form('r' + q.toFixed(3) + '/' + n, () => new T.CylinderGeometry(q, 1, 1, n).translate(0, .5, 0)), f, x, y, z, unten, h, unten, 0, ry); }
  kegel(r, h, n, f, x = 0, y = 0, z = 0, ry = 0) { return this.rund(0, r, h, n, f, x, y, z, ry); }
  dach(w, h, d, f, x = 0, y = 0, z = 0, ry = 0) { return this.setz(form('g', giebel), f, x, y, z, w, h, d, 0, ry); }
  ball(r, f, x = 0, y = 0, z = 0, sy = 1, ry = 0, fein = 1) { return this.setz(form('b' + fein, () => new T.IcosahedronGeometry(1, fein)), f, x, y, z, r, r * sy, r, 0, ry); }
  fahne(f, x, y, z, h = .5, w = .24) { this.rund(.012, .014, h, 5, '#3a2b1c', x, y, z); this.weh = 'fahne'; const l = this.licht; this.licht = 1; this.setz(form('f', () => new T.BoxGeometry(1, 1, 1, 4, 1, 1)), f, x + w / 2, y + h - w * .32, z, w, w * .58, .014); this.weh = 0; this.licht = l; return this.ball(.022, GOLD, x, y + h, z, 1, 0, 0); }
  haus(w, h, d, dach, x = 0, y = 0, z = 0, ry = 0, wand = PUTZ) { this.kasten(w, h, d, wand, x, y, z, ry); return this.dach(w * 1.18, h * .75, d * 1.25, dach, x, y + h, z, ry); }
  turm(r, h, f, x, y, z, dach) { this.rund(r * .92, r, h, 8, f, x, y, z); if (dach) this.kegel(r * 1.3, h * .5, 8, dach, x, y + h, z); else this.rund(r * 1.16, r * 1.16, h * .14, 8, f, x, y + h, z); return this; }
  fertig() {
    const aus = {};
    for (const k of ['matt', 'glanz', 'edel']) { const o = this.t[k]; if (o.p.length) aus[k] = { p: new Float32Array(o.p), c: new Float32Array(o.c), w: new Float32Array(o.w) }; }
    return aus;
  }
}
function netz(teile) {
  let n = 0; for (const t of teile) n += t.p.length;
  const p = new Float32Array(n), c = new Float32Array(n), w = new Float32Array(n / 3), nr = new Float32Array(n); let o = 0;
  for (const t of teile) { p.set(t.p, o); c.set(t.c, o); w.set(t.w, o / 3); o += t.p.length; }
  for (let i = 0; i < n; i += 9) {
    const ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2], bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1;
    for (let j = 0; j < 9; j += 3) { nr[i + j] = x / l; nr[i + j + 1] = y / l; nr[i + j + 2] = z / l; }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('normal', new T.BufferAttribute(nr, 3)); g.setAttribute('color', new T.BufferAttribute(c, 3)); g.setAttribute('weh', new T.BufferAttribute(w, 1));
  return g;
}

// ---------- Gelände ----------
function kachel(b, h, oben, seite, hoch) {
  const o = b.t.matt, R = .985, r = .93, tief = -.35, f = rgb(oben), s = rgb(seite), hell = rgb(misch(oben, '#ffffff', .16));
  const drei = (A, B, C, c) => { for (const v of [A, B, C]) { o.p.push(...v); o.c.push(...c); o.w.push(0); } };
  for (let i = 0; i < 6; i++) {
    const [ax, az] = ECKE[i], [bx, bz] = ECKE[i + 1], y = hoch, y2 = hoch - .045;
    drei([0, y, 0], [bx * r, y, bz * r], [ax * r, y, az * r], f);
    drei([ax * r, y, az * r], [bx * r, y, bz * r], [bx * R, y2, bz * R], hell); drei([ax * r, y, az * r], [bx * R, y2, bz * R], [ax * R, y2, az * R], hell);
    drei([ax * R, y2, az * R], [bx * R, y2, bz * R], [bx * R, tief, bz * R], s); drei([ax * R, y2, az * R], [bx * R, tief, bz * R], [ax * R, tief, az * R], s);
  }
}
/** Streut n Dinge auf das Feld; frei hält die Mitte für Städte und Figuren offen. */
function streu(z, n, frei, rand, fn) {
  const da = [];
  for (let v = 0; v < n * 14 && da.length < n; v++) {
    const a = z() * TAU, d = Math.sqrt(z()) * rand; if (d < frei) continue;
    const x = Math.cos(a) * d, y = Math.sin(a) * d; if (da.some(p => Math.hypot(p[0] - x, p[1] - y) < rand / Math.sqrt(n) * .95)) continue;
    da.push([x, y]); fn(x, y, da.length - 1);
  }
}
function baum(b, x, y, z, s, w, laub) {
  b.rund(.03 * s, .045 * s, .12 * s, 5, HOLZ, x, y, z); b.weh = .02;
  if (laub) b.ball(.16 * s, laub, x, y + .24 * s, z, 1.05, w); else { const g = w > 3 ? '#2f6b41' : '#3b7a47'; b.kegel(.17 * s, .26 * s, 7, g, x, y + .09 * s, z, w); b.kegel(.125 * s, .24 * s, 7, misch(g, '#a9d06b', .18), x, y + .25 * s, z, w); }
  b.weh = 0;
}
function berg(b, x, y, z, r, h, w, f = '#7f8a99', kuppe = '#f3f7f8') {
  b.kegel(r, h, 6, f, x, y, z, w); b.kegel(r * .62, h * .72, 5, misch(f, '#000000', .1), x + r * .5, y, z + r * .28, w + 1);
  if (kuppe) b.kegel(r * .37, h * .37, 6, kuppe, x, y + h * .645, z, w);
}
const NATUR = {
  klippen(b) { for (const [x, z, h] of [[-.3, -.2, .62], [-.1, -.32, .85], [.12, -.22, 1], [.32, -.1, .7], [-.18, .02, .46], [.08, .06, .56], [.28, .16, .34], [-.36, .12, .26]]) b.rund(.125, .135, h, 6, h > .6 ? '#8d99a6' : '#74808e', x, 0, z).rund(.13, .13, .03, 6, '#a9d06b', x, h, z); },
  grotte(b) { b.ball(.5, '#8b8fa6', 0, 0, -.12, 1.1); b.ball(.26, '#2a2c44', 0, .1, .26, .95); b.leucht(() => b.ball(.09, '#f4f7ff', 0, .14, .5).ball(.05, '#c9d5ff', .2, .06, .5).ball(.05, '#c9d5ff', -.2, .06, .48)); },
  salzsee(b) { b.leucht(() => b.rund(.56, .56, .02, 14, '#d9f7f5')); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; b.kegel(.07 + i % 3 * .02, .2 + i % 4 * .07, 4, '#ffffff', Math.cos(a) * .58, 0, Math.sin(a) * .5, a); } },
  rotberg(b) { berg(b, 0, 0, -.05, .58, 1.05, .3, '#a8402f', '#e08a58'); b.kegel(.2, .3, 5, '#8c3327', -.42, 0, .3); },
  faelle(b) { b.kasten(.9, .8, .4, '#7b8694', 0, 0, -.3).kasten(.34, .62, .3, '#8a95a2', -.42, 0, .02).kasten(.34, .55, .3, '#8a95a2', .42, 0, .02); b.leucht(() => b.kasten(.3, .8, .06, '#bfe9f5', 0, .02, -.08).rund(.36, .36, .03, 10, '#6fc3da', 0, 0, .28).ball(.12, '#eefaff', 0, .02, .04, .6)); b.dach(.5, .16, .4, '#4b8a50', -.2, .8, -.3); },
  hain(b) { b.rund(.1, .17, .55, 7, '#6a472b'); b.weh = .015; b.ball(.4, '#5c9a4d', 0, .8, 0, .8).ball(.27, '#73b257', .28, .66, .1, .85).ball(.27, '#4b8a50', -.28, .68, -.06, .85).ball(.22, '#8cc665', .02, 1.06, .04, .8); b.weh = 0; b.leucht(() => { for (let i = 0; i < 6; i++) b.ball(.035, '#ffd873', Math.cos(i) * .4, .5 + i % 3 * .18, Math.sin(i) * .4, 1, 0, 0); }); },
  leuchtgrotte(b) { b.ball(.44, '#4d5670', -.1, 0, -.15, 1); b.leucht(() => { for (const [x, z, h, s] of [[.2, .2, .7, .1], [.38, .05, .45, .08], [0, .36, .4, .08], [-.28, .3, .3, .07], [.36, .32, .26, .06]]) b.rund(s * .7, s, h * .7, 5, '#59dcea', x, 0, z).kegel(s * .7, h * .3, 5, '#c8fbff', x, h * .7, z); }); },
  schlund(b) { b.rund(.3, .6, .5, 9, '#4b4650').rund(.24, .28, .03, 9, '#241c20', 0, .49, 0); b.leucht(() => b.rund(.2, .2, .02, 9, '#ff8a3c', 0, .52, 0)); b.kegel(.16, .3, 5, '#5d6875', .5, 0, .3).kegel(.12, .22, 5, '#5d6875', -.48, 0, .34); },
};
/** Der Vulkan in der Inselmitte: Kegel mit offenem Krater, Lavaströmen und Rauch. heiss: Der nächste Ausbruch steht bevor. */
function vulkanberg(b, heiss) {
  b.rund(.27, .84, .95, 10, '#574a52', 0, -.02, 0, .2).rund(.5, .8, .4, 9, '#473c44', .05, -.02, .04, .7).rund(.3, .3, .05, 10, '#3a3036', 0, .9, 0);
  b.leucht(() => { b.rund(.235, .235, .02, 10, heiss ? '#ffd45e' : '#ff7a2f', 0, .95, 0);
    for (const [a, l, w] of [[.5, .62, .1], [2.5, .5, .085], [4.3, .68, .11], ...(heiss ? [[1.5, .72, .09], [3.4, .7, .09], [5.5, .6, .08]] : [])]) for (let i = 0; i < 6; i++) { const t = i / 5 * l, r = .26 + t * .62, w2 = a + Math.sin(i * 1.7 + a) * .09; b.ball(w * (1 - i * .07), i % 2 ? '#ff5a2b' : '#ff8a3c', Math.cos(w2) * r, .92 - t * 1.02, Math.sin(w2) * r, .5, 0, 0); } });
  for (const [x, z, r, f] of [[-.66, .3, .15, '#5d5058'], [.6, .42, .12, '#473c44'], [.5, -.55, .16, '#5d5058'], [-.45, -.6, .12, '#473c44']]) b.kegel(r, r * 1.5, 5, f, x, 0, z, x * 9);
  b.weh = .035; const g = heiss ? ['#4a4046', '#5d5058', '#75666e', '#8d8086'] : ['#9aa3a8', '#b3bcc0', '#c9d1d3', '#dbe1e2'];
  for (const [i, [x, y, z, r]] of [[.02, 1.13, 0, .13], [.12, 1.32, -.05, .17], [.02, 1.52, -.12, .2], [.2, 1.72, -.16, .17], ...(heiss ? [[-.12, 1.6, .02, .2], [.06, 1.95, -.2, .24]] : [])].entries()) b.ball(r, g[Math.min(3, i)], x, y, z, .85); b.weh = 0;
}
/** Frische Lava: glühender Grund mit dunklen Schollen. */
function lavafeld(b, z) {
  b.leucht(() => { b.rund(.9, .9, .012, 6, '#ff5a2b', 0, 0, 0); for (let i = 0; i < 5; i++) { const a = z() * TAU, d = z() * .6; b.ball(.05 + z() * .05, '#ffd45e', Math.cos(a) * d, .01, Math.sin(a) * d, .6, 0, 0); } });
  streu(z, 15, 0, .8, (x, y, i) => b.rund(.1 + z() * .05, .13 + z() * .06, .045 + z() * .05, 5 + i % 2, i % 3 ? '#3b2826' : '#54332d', x, 0, y, z() * 6));
}
/** Erkaltet: dunkle, fruchtbare Erde mit ersten Trieben. frei: Radius, der für Bauten offen bleibt */
function aschefeld(b, z, frei) {
  streu(z, 6, Math.max(frei, .2), .78, (x, y) => b.ball(.1 + z() * .06, z() > .5 ? '#4a434b' : '#6a626c', x, -.02, y, .5, z() * 6));
  b.weh = .015; streu(z, 11, frei, .78, (x, y) => { const s = .8 + z() * .6; b.kegel(.02 * s, .15 * s, 4, '#6fae3e', x, 0, y).ball(.045 * s, '#9be05a', x + .035 * s, .14 * s, y, .45, z() * 6, 0).ball(.04 * s, '#7cc848', x - .035 * s, .11 * s, y, .45, z() * 6, 0); }); b.weh = 0;
}
/** Bruchstück der Krone: ein Stück Reif mit zwei Zacken und Edelstein. */
function kronenstueck(b) {
  b.edel(() => { for (let i = -2; i <= 2; i++) { const a = i * .3, x = Math.sin(a) * .22, z = Math.cos(a) * .22 - .2; b.kasten(.075, .11, .035, '#ffc83d', x, 0, z, a).kasten(.08, .025, .045, '#ffe08a', x, 0, z, a); if (i % 2) b.kegel(.045, .17, 4, '#ffc83d', x, .1, z, a + .78).ball(.026, '#fff3b0', x, .28, z, 1, 0, 0); else b.kegel(.032, .07, 4, '#ffc83d', x, .1, z, a + .78); } b.ball(.042, '#59dcea', 0, .06, .035, 1.1, 0, 0); });
}
function gelaende(k, h, e) {
  const b = new Bau(), z = wuerfel(k), H = HOEHE[h.t], belegt = h.city || h.town != null || h.fort || h.nat != null, frei = belegt ? .66 : h.dist || h.spawn != null ? .5 : 0;
  const v = (z() - .5) * .14, grund = misch(FARBE[h.t], v > 0 ? '#ffffff' : '#000000', Math.abs(v));
  if (e.vulkan || e.lava) { kachel(b, h, e.lava ? '#4a2622' : '#54484f', '#3f343a', H); b.bei(0, H, 0, 0, 1, () => (e.vulkan ? vulkanberg(b, e.heiss) : lavafeld(b, z))); return b.fertig(); }
  if (e.asche) { kachel(b, h, misch(grund, '#453d46', .72), h.t === 'berg' ? '#5f646d' : ERDE, H); b.bei(0, H, 0, 0, 1, () => aschefeld(b, z, frei)); return b.fertig(); }
  kachel(b, h, e.farbe ? misch(grund, e.farbe, .2) : grund, h.t === 'berg' ? '#5f646d' : ERDE, H);
  b.bei(0, H, 0, 0, 1, () => {
    if (h.nat != null) { const f = NATUR[e.nat]; if (f) f(b); else berg(b, 0, 0, 0, .5, .9, 0); return; }
    if (h.t === 'weide') {
      streu(z, belegt ? 6 : 9, frei, .78, (x, y) => b.kegel(.028, .09, 4, z() > .5 ? '#7fae48' : '#8dbb52', x, 0, y));
      if (!belegt && !frei) { if (z() > .45) streu(z, 3, .54, .76, (x, y) => { b.ball(.075, '#f7f4ea', x, .085, y, .8, z() * 6); b.ball(.035, '#3a322c', x + .075, .1, y, 1, 0, 0); }); else baum(b, .4, 0, -.3, .95, 1, '#7db552'); }
    } else if (h.t === 'feld') {
      for (let i = -4; i <= 4; i++) { const zz = i * .16; for (let j = -4; j <= 4; j++) { const x = j * .15 + (i & 1) * .03; if (Math.hypot(x, zz) > .7 || Math.hypot(x, zz) < frei || (h.res && Math.hypot(x, zz - .34) < .28)) continue; b.weh = .02; b.rund(.028, .062, .13 + z() * .07, 5, z() > .5 ? '#f3d264' : '#dcae40', x + (z() - .5) * .04, 0, zz, z() * 6); b.weh = 0; } }
    } else if (h.t === 'wald') streu(z, belegt ? 7 : frei ? 9 : 11, frei || .3, .77, (x, y) => (Math.abs(x) < .34 && y > 0 && !frei) || baum(b, x, 0, y, .85 + z() * .5, z() * 6));
    else if (h.t === 'huegel') {
      if (!frei) b.ball(.42, '#c06d47', -.2, -.03, -.14, .56, z() * 6).ball(.36, '#d68a60', .3, -.04, .12, .5, z() * 6).ball(.24, '#b9653f', -.12, -.03, .42, .5, z() * 6);
      else streu(z, 6, frei, .74, (x, y) => b.ball(.13 + z() * .05, z() > .5 ? '#c06d47' : '#d68a60', x, -.02, y, .7, z() * 6));
      streu(z, 3, frei || .3, .74, (x, y) => b.kegel(.03, .1, 4, '#8a9a4e', x, frei ? 0 : .06, y));
    } else if (h.t === 'berg') {
      if (!frei) { berg(b, -.12, 0, -.14, .46, .86 + z() * .16, z() * 6); berg(b, .36, 0, .16, .3, .5 + z() * .14, z() * 6); b.kegel(.18, .26, 5, '#6d7785', -.36, 0, .38, z() * 6); }
      else streu(z, 6, frei, .74, (x, y) => b.kegel(.16, .22 + z() * .2, 5, z() > .5 ? '#7f8a99' : '#6d7785', x, 0, y, z() * 6));
    }
  });
  return b.fertig();
}

function nebelfeld(k) { const b = new Bau(); kachel(b, null, misch('#2b4c59', '#1f3c48', wuerfel(k)()), '#152c36', .16); return b.fertig(); }

// ---------- Städte, Bezirke, Weltwunder ----------
const WUNDER = {
  steinkreis(b) { for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; b.kasten(.07, .34, .05, '#c3c8cc', Math.cos(a) * .24, 0, Math.sin(a) * .24, -a); if (i % 2) b.kasten(.07, .05, .26, '#dfe3e4', Math.cos(a + .45) * .23, .34, Math.sin(a + .45) * .23, -a - .45); } },
  liederhalle(b) { b.kasten(.52, .07, .38, '#f4ead6'); for (let i = -2; i <= 2; i++) b.rund(.025, .028, .28, 6, '#ffffff', i * .11, .07, .15); b.kasten(.44, .28, .22, '#d9c9a8', 0, .07, -.05).dach(.58, .17, .44, GOLD, 0, .35, 0); },
  bernsteinhof(b) { b.kasten(.5, .3, .4, '#f4ead6'); b.leucht(() => b.ball(.2, '#ffab1a', 0, .34, 0, 1.1)); for (const [x, z] of [[-.22, .17], [.22, .17], [-.22, -.17], [.22, -.17]]) b.turm(.05, .42, '#fff3d8', x, 0, z, '#ffab1a'); },
  sternwarte(b) { b.rund(.2, .24, .3, 10, '#e4e7ee').ball(.2, '#5673b8', 0, .3, 0); b.setz(form('r1.000/6', () => new T.CylinderGeometry(1, 1, 1, 6).translate(0, .5, 0)), GOLD, 0, .4, 0, .04, .36, .04, .8, .4, 0); },
  muehlenwerk(b) { b.rund(.13, .19, .5, 8, '#f0e6d2').kegel(.17, .16, 8, '#a5432f', 0, .5, 0); for (let i = 0; i < 4; i++) b.setz(form('blatt', () => new T.BoxGeometry(1, 1, 1).translate(0, .5, 0)), '#fff', 0, .48, .19, .06, .34, .015, 0, 0, i * Math.PI / 2 + .4); },
  uhrenturm(b) { b.kasten(.22, .72, .22, '#d8cbb0').kasten(.27, .05, .27, '#a98d5c', 0, .7, 0).kegel(.2, .3, 4, '#3f6f86', 0, .75, 0, Math.PI / 4); b.leucht(() => b.setz(form('r1.000/12', () => new T.CylinderGeometry(1, 1, 1, 12).translate(0, .5, 0)), '#fff6d0', 0, .56, .1, .08, .03, .08, Math.PI / 2)); },
  leuchtfeuer(b) { b.rund(.09, .15, .6, 9, '#f4f0e6').rund(.115, .125, .12, 9, '#c94a3b', 0, .22, 0).rund(.13, .13, .03, 9, '#59606a', 0, .6, 0); b.leucht(() => b.ball(.09, '#ffdf6b', 0, .7, 0)); b.kegel(.12, .1, 9, '#c94a3b', 0, .78, 0); },
  salzspeicher(b) { b.haus(.24, .34, .34, '#7d3f2e', -.16, 0, 0, Math.PI / 2, '#b9805a').haus(.24, .34, .34, '#7d3f2e', .16, 0, 0, Math.PI / 2, '#c98e66').kegel(.13, .15, 7, '#ffffff', 0, 0, .3); },
  kauffahrerhaus(b) { b.kasten(.5, .36, .3, '#b75d42').dach(.56, .24, .38, '#3f6f86', 0, .36, 0).kasten(.12, .56, .12, '#d8cbb0', .2, 0, .1).kegel(.1, .18, 4, GOLD, .2, .56, .1, .78); },
  wachtwall(b) { for (let i = 0; i < 5; i++) b.kasten(.17, .3, .1, STEIN, (i - 2) * .16, 0, Math.abs(i - 2) * .05).kasten(.06, .07, .1, STEIN, (i - 2) * .16, .3, Math.abs(i - 2) * .05); b.turm(.1, .48, STEIN2, -.4, 0, .1).turm(.1, .48, STEIN2, .4, 0, .1); },
  waffenschmiede(b) { b.haus(.42, .26, .32, '#4a4f58', 0, 0, 0, 0, '#8a6e58').kasten(.1, .55, .1, '#6b5a50', .16, 0, -.08); b.leucht(() => b.kasten(.12, .14, .02, '#ff8a3c', -.06, 0, .17).ball(.045, '#ffb45c', .16, .58, -.08, 1, 0, 0)); },
  zitadelle(b) { b.kasten(.44, .32, .44, STEIN).kasten(.24, .62, .24, '#c3c8cc').kasten(.3, .05, .3, STEIN2, 0, .6, 0); for (const [x, z] of [[-.22, .22], [.22, .22], [-.22, -.22], [.22, -.22]]) b.turm(.075, .42, STEIN2, x, 0, z); },
};
const BEZIRK = {
  kultur(b, f) { b.rund(.3, .34, .06, 10, '#efe4cc').rund(.17, .2, .05, 10, '#d9c9a8', 0, .06, 0); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + .3; b.rund(.022, .025, .26, 6, '#fff', Math.cos(a) * .24, .06, Math.sin(a) * .24); } b.kegel(.31, .16, 10, f, 0, .32, 0); },
  wissen(b, f) { b.kasten(.42, .24, .3, PUTZ).dach(.5, .18, .38, f, 0, .24, 0).turm(.09, .46, PUTZ, .22, 0, -.1, f); },
  handel(b, f) { for (const [x, z, a] of [[-.22, .08, .2], [.2, .14, -.3], [0, -.2, 0]]) b.kasten(.22, .12, .16, HOLZ, x, 0, z, a).dach(.27, .12, .24, f, x, .17, z, a); b.kasten(.09, .09, .09, '#c08a4d', .02, 0, .22, .5); },
  bau(b, f) { b.haus(.36, .22, .28, f, -.08, 0, -.05, .1, '#c9a274').kasten(.08, .42, .08, '#7b6a5c', .06, 0, -.12); for (let i = 0; i < 3; i++) b.kasten(.24, .05, .05, HOLZ, .26, i * .05, .16 + (i % 2) * .02, .4); },
  wehr(b, f) { b.kasten(.5, .16, .06, STEIN, 0, 0, .2).kasten(.5, .16, .06, STEIN, 0, 0, -.2).kasten(.06, .16, .4, STEIN, -.24, 0, 0).kasten(.06, .16, .4, STEIN, .24, 0, 0).turm(.09, .38, STEIN2, -.22, 0, -.18).haus(.2, .14, .16, f, .05, 0, 0, 0, HOLZ); },
};
/** Freie Orte: je Ort eine eigene kleine Szene auf eigenem Grund. */
const ORTSBAU = {
  bardenhof(b) {
    b.rund(.66, .7, .05, 14, '#dcc79a');
    for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 7; i++) { const a = Math.PI + .2 + i / 6 * (Math.PI - .4), q = .34 + ring * .11; b.kasten(.2 + ring * .05, .07 + ring * .075, .1, ring % 2 ? '#c9683f' : '#efe4cc', Math.cos(a) * q, .05, Math.sin(a) * q, -a + Math.PI / 2); }
    b.rund(.22, .24, .07, 10, HOLZ, 0, .05, .1);      // Bühne mit großer Harfe
    b.leucht(() => { b.setz(form('k', null), GOLD, -.09, .12, .1, .035, .42, .035, 0, 0, .16).setz(form('k', null), GOLD, .12, .12, .1, .03, .34, .03, 0, 0, -.12).setz(form('k', null), GOLD, -.17, .5, .1, .34, .035, .035, 0, 0, -.12); for (let i = 0; i < 4; i++) b.kasten(.008, .3, .008, '#fff6d0', -.06 + i * .045, .15, .1); });
    for (const [x, z, f] of [[-.46, .3, '#e5394d'], [.46, .3, '#3f8fd0']]) b.kegel(.15, .24, 8, f, x, .05, z).fahne(f, x, .27, z, .2, .13);
  },
  sternenhaus(b) {
    b.rund(.62, .68, .07, 6, '#cfd6e6').rund(.46, .5, .07, 6, '#e4e9f4', 0, .07, 0); for (let i = 0; i < 3; i++) b.kasten(.24, .045 * (3 - i), .08, '#f4f7ff', 0, .02, .46 + i * .07);
    b.rund(.25, .27, .3, 12, '#f1ecdf', -.02, .14, -.04).ball(.26, '#4a63b5', -.02, .44, -.04, .95); b.leucht(() => b.kasten(.05, .2, .1, '#ffe38a', -.02, .5, .14));
    b.setz(form('rohr', () => new T.CylinderGeometry(1, .7, 1, 8).translate(0, .5, 0)), GOLD, -.02, .56, .08, .055, .4, .055, .85, 0, 0);
    for (const [x, z] of [[-.42, .1], [.42, .1]]) { b.rund(.05, .06, .44, 7, '#e4e9f4', x, .07, z); b.leucht(() => b.ball(.07, '#fff3b0', x, .57, z, 1, 0, 0)); }
  },
  salzmarkt(b) {
    b.rund(.68, .7, .04, 14, '#e8dcc0'); b.rund(.1, .13, .12, 8, STEIN, 0, .04, .06).rund(.08, .08, .02, 8, '#6fc3da', 0, .15, .06);
    [[-.36, -.2, .5, '#e5394d'], [0, -.4, 0, '#2f9e8f'], [.37, -.18, -.5, '#e9b84a'], [-.38, .24, 1.1, '#3f8fd0']].forEach(([x, z, w, f]) => b.bei(x, .04, z, w, 1, () => { b.kasten(.26, .09, .14, HOLZ, 0, 0, .02); for (const q of [-.13, .13]) b.kasten(.018, .27, .018, '#5b3d26', q, 0, .1).kasten(.018, .32, .018, '#5b3d26', q, 0, -.08); for (let i = 0; i < 5; i++) b.setz(form('k', null), i % 2 ? '#fff8ea' : f, -.13 + i * .065, .29, .01, .066, .02, .26, .22); }));
    for (const [x, z, h] of [[.3, .24, .3], [.46, .14, .2], [.42, .36, .22], [.17, .4, .16]]) b.kegel(h * .55, h, 9, '#ffffff', x, .04, z);
    for (const [x, z] of [[-.1, .36], [-.02, .46], [-.16, .48]]) b.kasten(.09, .09, .09, '#c08a4d', x, .04, z, x * 9);
  },
  hammerwerk(b) {
    b.rund(.66, .7, .05, 12, '#8d7c6a'); b.haus(.42, .3, .32, '#4f4138', -.12, .05, -.12, 0, '#b9805a').kasten(.12, .68, .12, '#6d5b50', -.24, .05, -.26).kasten(.16, .05, .16, '#4f4138', -.24, .71, -.26);
    b.leucht(() => b.kasten(.14, .16, .02, '#ff8a3c', -.12, .05, .05).ball(.055, '#ffb45c', -.24, .77, -.26, 1, 0, 0));
    b.kasten(.12, .03, .9, '#4aa3c4', .27, .05, 0);      // Mühlbach mit Wasserrad
    for (let i = 0; i < 8; i++) b.setz(form('blatt', () => new T.BoxGeometry(1, 1, 1).translate(0, .5, 0)), i % 2 ? '#8a6242' : HOLZ, .27, .26, -.08, .09, .22, .045, i / 8 * TAU, 0, 0);
    b.bei(-.24, .05, .36, .3, 1, () => { b.kasten(.24, .1, .16, HOLZ).setz(form('k', null), '#9a7148', -.02, .1, 0, .04, .34, .04, 0, 0, -.5).kasten(.19, .13, .13, '#5d6875', .16, .3, 0); });      // Riesenhammer
    for (let i = 0; i < 3; i++) b.kasten(.26, .06, .06, '#8a6242', .46, .05 + i * .055, .26 + (i % 2) * .03, 1.3);
  },
  eisenfeste(b) {
    b.rund(.66, .72, .1, 6, '#6f7885'); for (let i = 0; i < 6; i++) { const [x, z] = ECKE[i], [u, v] = ECKE[i + 1]; if (i !== 2) b.kasten(.5, .2, .07, '#59626f', (x + u) * .29, .1, (z + v) * .29, -Math.atan2(v - z, u - x)); b.rund(.085, .1, .34, 6, '#4a525e', x * .58, .1, z * .58).kegel(.1, .2, 6, '#2e353f', x * .58, .44, z * .58); }
    b.kasten(.32, .46, .32, '#7f8894', 0, .1, -.04).kasten(.38, .06, .38, '#4a525e', 0, .56, -.04); for (const [x, z] of [[-.15, .11], [.15, .11], [-.15, -.19], [.15, -.19]]) b.kegel(.045, .2, 4, '#2e353f', x, .62, z);
    b.kasten(.12, .18, .03, DUNKEL, 0, .1, .13); b.leucht(() => b.kasten(.05, .08, .02, '#ffb45c', -.08, .38, .125).kasten(.05, .08, .02, '#ffb45c', .08, .38, .125));
  },
  lotsenhafen(b) {
    b.rund(.68, .7, .05, 14, '#d9c9a0'); b.leucht(() => b.rund(.4, .4, .012, 14, '#3f9dbd', .16, .05, .22)); b.kasten(.09, .05, .5, HOLZ, .1, .07, .2).kasten(.3, .05, .08, HOLZ, .25, .07, .36);
    b.rund(.09, .15, .62, 9, '#f6f1e6', -.36, .05, -.16).rund(.12, .132, .12, 9, '#c94a3b', -.36, .22, -.16).rund(.098, .108, .1, 9, '#c94a3b', -.36, .48, -.16).rund(.14, .14, .03, 9, '#59606a', -.36, .67, -.16); b.leucht(() => b.ball(.085, '#ffe06e', -.36, .77, -.16)); b.kegel(.12, .12, 9, '#c94a3b', -.36, .84, -.16);
    b.haus(.34, .18, .2, '#3f7f95', .14, .05, -.36, 0, '#efe4cc').haus(.16, .14, .16, '#3f7f95', -.4, .05, .22, .5);
    for (const [x, z, w, f] of [[.34, .18, .4, '#fff8ea'], [-.06, .3, -.3, '#e9b84a']]) boot(b, x, .06, z, w, f, 1);
  },
};
function boot(b, x, y, z, w, segel, s) { b.bei(x, y, z, w, s, () => { b.setz(form('rumpf', () => new T.CylinderGeometry(1, .55, 1, 6)), '#8a5a38', 0, .035, 0, .15, .07, .06).kasten(.012, .3, .012, '#3a2b1c', 0, .06, 0); b.setz(form('segel', () => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, .25, 0, 1, 0]), 3)); return g; }), segel, .012, .11, 0, .13, .24, .13); }); }

/** Baustile der Clans. haus: Wohnhaus, wahr: Wahrzeichen der Stadt, burg: Hauptstadt, wehr: Farbe und Art der Mauern. Dächer tragen immer die Clanfarbe. */
const STIL = {
  morgenflut: {      // Seefahrer: weiße Häuser mit Zeltdach, Leuchtturm, Masten
    grund: '#e6d7ae', wehr: ['#dfe6ea', '#b9c6cf', 0],
    haus(b, f, s) { b.kasten(.2 * s, .17 * s, .18 * s, '#fbf8f0').kegel(.17 * s, .12 * s, 4, f, 0, .17 * s, 0, Math.PI / 4).kasten(.05 * s, .09 * s, .01, '#2f5f86', 0, 0, .092 * s); },
    wahr(b, f) { b.rund(.075, .12, .46, 9, '#fbf8f0').rund(.094, .104, .1, 9, f, 0, .16, 0).rund(.115, .115, .025, 9, '#59606a', 0, .46, 0); b.leucht(() => b.ball(.07, '#ffe06e', 0, .54, 0)); b.kegel(.1, .11, 9, f, 0, .59, 0); },
    burg(b, f) { b.kasten(.42, .3, .28, '#fbf8f0', .06, 0, -.12).kasten(.48, .04, .34, '#d5dde2', .06, .3, -.12).kasten(.22, .2, .2, '#fbf8f0', .06, .34, -.12).ball(.13, f, .06, .54, -.12, 1.05); b.bei(-.32, 0, -.14, 0, 1.45, () => this.wahr(b, f)); boot(b, -.22, .02, .38, .3, f, 1.35); boot(b, .16, .02, .44, -.35, '#fff8ea', 1.15); },
  },
  hainbund: {      // Waldvolk: runde Hütten mit hohen Hüten, Baumhaus im Riesenbaum
    grund: '#7f9a58', wehr: ['#6a4a2e', '#7d9a4c', 1],
    haus(b, f, s) { b.rund(.085 * s, .095 * s, .13 * s, 7, '#b98f5e').kegel(.155 * s, .27 * s, 7, f, 0, .11 * s, 0); b.leucht(() => b.kasten(.035 * s, .05 * s, .01, '#ffd873', 0, .04 * s, .09 * s)); },
    wahr(b, f) { b.rund(.06, .1, .4, 6, '#6a472b'); b.weh = .012; b.ball(.21, '#5c9a4d', 0, .52, 0, .8).ball(.14, '#7db552', .13, .46, .07, .8); b.weh = 0; b.rund(.12, .12, .02, 7, HOLZ, -.02, .24, .08).rund(.06, .06, .09, 6, '#b98f5e', -.02, .26, .1).kegel(.1, .13, 6, f, -.02, .35, .1); },
    burg(b, f) { b.rund(.15, .27, .68, 8, '#6a472b', 0, 0, -.1); b.weh = .012; b.ball(.34, '#4b8a50', 0, .92, -.12, .72).ball(.24, '#5c9a4d', .27, .78, -.06, .8).ball(.23, '#73b257', -.27, .8, -.14, .8); b.weh = 0;
      b.rund(.34, .3, .03, 9, HOLZ, 0, .38, -.04); for (const [x, z] of [[-.2, .1], [.2, .08], [.02, .2]]) b.bei(x, .41, z, 0, .95, () => this.haus(b, f, 1)); b.kasten(.1, .17, .04, DUNKEL, 0, 0, .13); b.leucht(() => { for (let i = 0; i < 5; i++) b.ball(.028, '#ffd873', Math.cos(i * 1.3) * .32, .3, Math.sin(i * 1.3) * .28 - .02, 1, 0, 0); }); },
  },
  erzsippe: {      // Bergleute: gestufter Stein, Goldkanten, Stollen und Schlote
    grund: '#878d96', wehr: ['#565e69', '#3f4650', 0],
    haus(b, f, s) { b.kasten(.21 * s, .13 * s, .19 * s, '#6b7480').kasten(.17 * s, .06 * s, .15 * s, f, 0, .13 * s, 0).kasten(.1 * s, .05 * s, .09 * s, f, 0, .19 * s, 0).kasten(.05 * s, .24 * s, .05 * s, '#4a525e', .07 * s, 0, -.06 * s); },
    wahr(b, f) { b.kegel(.24, .42, 5, '#747d89', 0, 0, -.03, .3).kasten(.17, .17, .1, '#565e69', 0, 0, .14).kasten(.1, .12, .02, DUNKEL, 0, 0, .195).kasten(.2, .035, .13, f, 0, .17, .14); b.leucht(() => b.ball(.035, GOLD, .13, .03, .2, 1, 0, 0).ball(.03, GOLD, -.12, .03, .21, 1, 0, 0)); },
    burg(b, f) { [[.66, .16, '#565e69'], [.5, .17, '#6b7480'], [.34, .18, '#7f8894'], [.2, .16, f]].reduce((y, [w, h, c]) => { b.kasten(w, h, w * .8, c, 0, y, -.1); b.leucht(() => b.kasten(w + .015, .022, w * .8 + .015, GOLD, 0, y + h - .022, -.1)); return y + h; }, 0); b.kegel(.12, .16, 4, f, 0, .67, -.1, Math.PI / 4);
      b.kasten(.18, .2, .04, DUNKEL, 0, 0, .18); for (const x of [-.4, .4]) { b.rund(.05, .075, .5, 7, '#4a525e', x, 0, -.2); b.leucht(() => b.ball(.045, '#ff9a4a', x, .52, -.2, 1, 0, 0)); } b.kasten(.16, .07, .1, HOLZ, .3, .03, .36, .4).ball(.06, GOLD, .3, .1, .36, .7, 0, 0); },
  },
  kornmark: {      // Bauern: Fachwerkscheunen, Windmühle, Speicher, Heu
    grund: '#d8bd72', wehr: ['#96683f', '#7a5434', 1],
    haus(b, f, s) { b.kasten(.25 * s, .13 * s, .17 * s, '#f6ead0'); for (const x of [-.11, 0, .11]) b.kasten(.02 * s, .13 * s, .175 * s, HOLZ, x * s, 0, 0); b.dach(.3 * s, .17 * s, .24 * s, f, 0, .13 * s, 0); },
    wahr(b, f) { b.rund(.09, .14, .36, 8, '#f6ead0').kegel(.13, .13, 8, f, 0, .36, 0); for (let i = 0; i < 4; i++) b.setz(form('blatt', () => new T.BoxGeometry(1, 1, 1).translate(0, .5, 0)), '#fff8ea', 0, .37, .15, .06, .27, .014, 0, 0, i * Math.PI / 2 + .4); b.ball(.025, HOLZ, 0, .37, .16, 1, 0, 0); },
    burg(b, f) { b.kasten(.5, .26, .3, '#f6ead0', .08, 0, -.12); for (const x of [-.14, .01, .16, .31]) b.kasten(.025, .26, .31, HOLZ, x, 0, -.12); b.kasten(.51, .025, .31, HOLZ, .08, .12, -.12).dach(.6, .32, .42, f, .08, .26, -.12).kasten(.13, .16, .02, HOLZ, .08, 0, .04); b.bei(-.36, 0, -.1, .25, 1.5, () => this.wahr(b, f));
      b.rund(.1, .1, .36, 9, '#c98e4e', .46, 0, .06).kegel(.125, .13, 9, f, .46, .36, .06); for (const [x, z] of [[.18, .36], [.32, .32], [-.1, .4]]) b.ball(.075, '#ecc956', x, .03, z, .9); },
  },
  sturmwacht: {      // Krieger: dunkle Langhäuser mit gekreuzten Giebeln, Pfähle, Feuerschalen
    grund: '#94795f', wehr: ['#4d3626', '#38271c', 1],
    haus(b, f, s) { b.kasten(.28 * s, .09 * s, .15 * s, '#5b3f2c').dach(.32 * s, .2 * s, .24 * s, f, 0, .07 * s, 0); for (const x of [-.16, .16]) for (const w of [-.5, .5]) b.setz(form('k', null), '#efe6d2', x * s, .21 * s, 0, .016 * s, .13 * s, .016 * s, w, 0, 0); },
    wahr(b, f) { for (const x of [-.08, .08]) for (const z of [-.08, .08]) b.kasten(.025, .4, .025, '#4d3626', x, 0, z); b.kasten(.23, .1, .23, '#5b3f2c', 0, .36, 0).kegel(.2, .2, 4, f, 0, .46, 0, Math.PI / 4); b.leucht(() => b.kegel(.05, .1, 5, '#ff9a3c', .2, .1, .14)); b.rund(.06, .03, .1, 6, '#2b2f36', .2, 0, .14); },
    burg(b, f) { b.kasten(.62, .2, .32, '#5b3f2c', 0, 0, -.1).dach(.74, .46, .52, f, 0, .16, -.1).kasten(.16, .16, .02, DUNKEL, 0, 0, .07); for (const x of [-.37, .37]) for (const w of [-.5, .5]) b.setz(form('k', null), '#efe6d2', x, .5, -.1, .03, .28, .03, w, 0, 0);
      for (const x of [-.24, .24]) { b.rund(.075, .04, .13, 7, '#2b2f36', x, 0, .3); b.leucht(() => b.kegel(.065, .16, 6, '#ff9a3c', x, .13, .3)); } b.bei(-.44, 0, .1, .2, 1, () => this.wahr(b, f)); b.bei(.45, 0, .06, -.2, 1, () => this.wahr(b, f)); },
  },
  sternleser: {      // Gelehrte: Kuppeln, schlanke Türme, Himmelsringe
    grund: '#d3dce8', wehr: ['#eef2f7', '#c3cfdd', 0],
    haus(b, f, s) { b.rund(.1 * s, .105 * s, .12 * s, 8, '#f7f4ff').ball(.105 * s, f, 0, .12 * s, 0, 1.05).kegel(.014 * s, .09 * s, 4, GOLD, 0, .22 * s, 0); },
    wahr(b, f) { b.rund(.05, .075, .5, 8, '#f7f4ff').rund(.085, .085, .025, 8, GOLD, 0, .4, 0).ball(.075, f, 0, .54, 0, 1.3).kegel(.013, .13, 4, GOLD, 0, .62, 0); },
    burg(b, f) { b.rund(.4, .44, .09, 8, '#e4e9f4', 0, 0, -.06).rund(.27, .29, .26, 12, '#f7f4ff', 0, .09, -.08).ball(.28, f, 0, .35, -.08, .95); b.leucht(() => { const R = form('ring', () => new T.RingGeometry(.92, 1, 26)); b.setz(R, GOLD, 0, .74, -.08, .21, .21, .21, .5, .3, 0).setz(R, '#fff3b0', 0, .74, -.08, .17, .17, .17, 1.4, .4, 0).ball(.06, '#fff3b0', 0, .74, -.08); });
      for (const [x, z, h] of [[-.4, -.04, 1.25], [.4, -.04, 1.25], [-.27, .28, .8], [.27, .28, .8]]) b.bei(x, 0, z, 0, h, () => this.wahr(b, f)); },
  },
};
const stilVon = e => STIL[e.stil] || STIL.morgenflut;

const WUNDERART = { steinkreis: ['#e9a13b', 1], liederhalle: ['#e9a13b', 2], bernsteinhof: ['#e9a13b', 3], sternwarte: ['#8fa6dc', 1], muehlenwerk: ['#8fa6dc', 2], uhrenturm: ['#8fa6dc', 3], leuchtfeuer: ['#7fcfcb', 1], salzspeicher: ['#7fcfcb', 2], kauffahrerhaus: ['#7fcfcb', 3], wachtwall: ['#7f8894', 1], waffenschmiede: ['#7f8894', 2], zitadelle: ['#7f8894', 3] };      // Sockelfarbe, Epoche
function ringBand(b, innen, aussen, y, f, kanten = 63) {
  const o = b.t.glanz, c = rgb(f);
  for (let i = 0; i < 6; i++) { if (!(kanten >> i & 1)) continue; const [ax, az] = ECKE[i], [bx, bz] = ECKE[i + 1];
    for (const v of [[ax * innen, az * innen], [bx * innen, bz * innen], [bx * aussen, bz * aussen], [ax * innen, az * innen], [bx * aussen, bz * aussen], [ax * aussen, az * aussen]]) { o.p.push(v[0], y, v[1]); o.c.push(...c); o.w.push(0); } }
}
/** Alles, was Spieler auf ein Feld bauen: Marker, Mauern, Bezirk, Stadt, Ort, Festung, Lager. */
/** Befestigung rund um ein Feld; eigenes Teil, damit sie allein emporwachsen kann. */
function wallbau(e) {
  const b = new Bau(), st = stilVon(e);
  for (let i = 0; i < 6; i++) { const [ax, az] = ECKE[i], [bx, bz] = ECKE[i + 1], r = .84, w = -Math.atan2(bz - az, bx - ax), [f1, f2, pfahl] = st.wehr, an = (t, fn) => fn((ax + (bx - ax) * t) * r, (az + (bz - az) * t) * r);
      if (pfahl) { for (let j = 1; j < 8; j++) an(j / 8, (x, z) => b.rund(.035, .04, .13 + j % 2 * .025, 5, f1, x, 0, z).kegel(.042, .07, 5, f2, x, .13 + j % 2 * .025, z)); an(.5, (x, z) => b.kasten(.76, .025, .025, f2, x, .07, z, w)); }
      else { an(.5, (x, z) => b.kasten(.72, .13, .07, f1, x, 0, z, w)); for (const t of [.25, .5, .75]) an(t, (x, z) => b.kasten(.09, .055, .075, f1, x, .13, z, w)); }
      b.rund(.075, .085, .2, 6, f2, ax * r, 0, az * r).kegel(.1, .11, 6, e.farbe, ax * r, .2, az * r); }
  return b.fertig();
}
/** Weltwunder neben der Stadt, ebenfalls ein eigenes Teil. */
function wunderbau(id) {
  const b = new Bau(), [art, epoche] = WUNDERART[id];
  b.bei(.36, 0, -.2, -.1, 1.22, () => { for (let i = 0; i < epoche; i++) b.rund(.37 - i * .035, .39 - i * .035, .035, epoche === 1 ? 14 : epoche === 2 ? 8 : 6, i % 2 ? '#fff8ea' : art, 0, i * .035, 0); b.leucht(() => b.rund(.41, .41, .012, 14, GOLD)); b.bei(0, epoche * .035, 0, 0, .95, () => WUNDER[id](b)); });
  return b.fertig();
}
function bauwerk(h, e) {
  const b = new Bau();
  if (e.farbe) {
    ringBand(b, .76, .95, .016, DUNKEL, e.kanten); ringBand(b, .79, .92, .022, e.farbe, e.kanten);
    const st = stilVon(e);
    if (h.dist && BEZIRK[h.dist]) { b.bei(0, 0, 0, 0, 1.12, () => BEZIRK[h.dist](b, e.farbe)); b.bei(-.46, 0, .16, .5, 1, () => st.haus(b, e.farbe, .9)); b.bei(.44, 0, .22, -.6, 1, () => st.haus(b, e.farbe, .8)); }
    else if (!h.city && h.town == null && !h.fort) b.fahne(e.farbe, -.5, h.t === 'huegel' ? .02 : 0, .34, .42, .22);
  }
  if (h.spawn != null) { b.kegel(.2, .26, 5, '#33262a', -.2, 0, .02, .4).kegel(.16, .2, 5, '#40292d', .2, 0, -.12, 1).kegel(.022, .1, 4, '#ff6464', -.2, .24, .02); b.leucht(() => b.kegel(.055, .13, 5, '#ff9a3c', .06, 0, .22)); for (let i = 0; i < 5; i++) b.ball(.03, '#565c63', .06 + Math.cos(i * 1.26) * .09, .01, .22 + Math.sin(i * 1.26) * .09, 1, 0, 0); }
  if (h.town != null) {
    if (e.herr) { b.leucht(() => b.rund(.74, .74, .03, 14, e.herr)); b.fahne(e.herr, .5, .04, -.3, .85, .3); }
    (ORTSBAU[e.ortId] || ORTSBAU.bardenhof)(b);
  }
  if (h.fort) {
    const f = e.stadt || GOLD; for (const [x, z, w] of [[0, .4, 0], [0, -.4, 0], [.4, 0, Math.PI / 2], [-.4, 0, Math.PI / 2]]) { b.kasten(.8, .26, .1, STEIN2, x, 0, z, w); for (const t of [-.24, 0, .24]) b.kasten(.1, .07, .1, STEIN2, x + (z ? t : 0), .26, z + (z ? 0 : t)); }
    b.kasten(.16, .18, .12, DUNKEL, 0, 0, .41); for (const [x, z] of [[-.4, .4], [.4, .4], [-.4, -.4], [.4, -.4]]) b.turm(.12, .42, STEIN, x, 0, z, e.stadt || null);
    b.kasten(.28, .48, .28, STEIN).kasten(.34, .06, .34, STEIN2, 0, .48, 0).fahne(f, 0, .54, 0, .42, .3);
  } else if (h.city) {
    const f = e.stadt, st = stilVon(e), w = !!h.city.w && !!WUNDER[h.city.w], [f1, f2, pfahl] = st.wehr;
    const kern = h.city.cap ? () => {
      b.rund(.64, .68, .07, 12, f2);
      for (let i = 0; i < 12; i++) if (i !== 3) { const a = i / 12 * TAU, x = Math.cos(a) * .6, z = Math.sin(a) * .6; if (pfahl) for (const d of [-.17, -.085, 0, .085, .17]) { const q = a + d; b.rund(.032, .036, .17, 5, f1, Math.cos(q) * .6, .05, Math.sin(q) * .6).kegel(.04, .07, 5, f1, Math.cos(q) * .6, .22, Math.sin(q) * .6); } else b.kasten(.3, .15, .06, f1, x, .05, z, -a + Math.PI / 2); }
      for (const i of [1, 4, 7, 10]) { const a = i / 12 * TAU + .26; b.turm(.07, .3, f1, Math.cos(a) * .6, .05, Math.sin(a) * .6, f); }
      b.bei(0, .07, 0, 0, .96, () => st.burg(b, f)); b.fahne(f, -.5, .07, -.3, .95, .3);
    } : () => {
      b.rund(.54, .58, .04, 12, st.grund); b.bei(-.06, .04, -.12, 0, 1.15, () => st.wahr(b, f)); b.fahne(f, .3, .04, -.36, .62, .2);
      for (const [x, z, a, s] of [[.27, .12, .5, 1.05], [-.35, .12, -.5, 1.05], [0, .33, .1, 1], [-.33, -.24, .9, .85], [.2, -.2, -.7, .85]]) b.bei(x, .04, z, a, 1, () => st.haus(b, f, s));
    };
    if (!w) kern();
    else {      // Das Wunder steht groß neben der Stadt; Stufen nach Epoche, Sockel nach Art
      b.bei(-.24, 0, .1, 0, h.city.cap ? .8 : .84, kern);
      b.fahne(f, .7, 0, .08, .45, .16);
    }
  }
  return b.fertig();
}

// ---------- Figuren ----------
const HAUT = '#f0cfa8';
/** Stab oder Speer mit Neigung w um die Blickachse. */
const stab = (b, x, y, z, h, f = HOLZ, d = .011, w = 0) => b.setz(form('k'), f, x, y, z, d * 2, h, d * 2, 0, 0, w);
/** Ein Mensch: Rumpf und Kopf, den Hut setzt der Clan. */
function mann(b, x, z, s, kleid, haut, hut) { b.bei(x, .07, z, 0, s, () => { b.rund(.045, .078, .21, 7, kleid).ball(.055, haut, 0, .26, 0); if (hut) hut(); }); }
/** Vierbeiner, schaut nach +x. */
function tier(b, x, z, s, f, kopf) { b.bei(x, .07, z, 0, s, () => {
  for (const u of [-.1, .09]) for (const v of [-.035, .035]) b.kasten(.026, .13, .026, misch(f, '#000000', .25), u, 0, v);
  b.kasten(.27, .11, .11, f, 0, .12, 0); b.setz(form('k'), f, .12, .17, 0, .06, .15, .07, 0, 0, -.5).kasten(.12, .07, .07, f, .22, .27, 0); b.setz(form('k'), misch(f, '#000000', .3), -.13, .2, 0, .02, .1, .02, 0, 0, 2.5); if (kopf) kopf(); }); }
const geweih = b => { for (const v of [-1, 1]) for (const [x, y, h, w] of [[.18, .33, .15, .45], [.155, .39, .08, -.5], [.135, .43, .07, -.35]]) b.setz(form('k'), '#f3e3bd', x, y, v * (.025 + (y - .33) * .5), .016, h, .016, v * .45, 0, w); };
const rad = (b, x, z, r, f = '#3a2b1c') => b.setz(form('rad', () => new T.CylinderGeometry(1, 1, 1, 9).rotateX(Math.PI / 2)), f, x, r, z, r, r, .026).setz(form('rad'), GOLD, x, r, z, r * .3, r * .3, .032);
const scheibe = (b, x, y, z, r, f) => b.setz(form('rad', () => new T.CylinderGeometry(1, 1, 1, 9).rotateX(Math.PI / 2)), f, x, y, z, r, r, .02).setz(form('rad'), GOLD, x, y, z, r * .35, r * .35, .03);
/** Fuß jeder Figur: breiter Rand in der Clanfarbe, damit der Besitzer auch von Weitem klar ist. */
const fuss = (b, f, innen) => { b.rund(.3, .32, .05, 16, DUNKEL); b.leucht(() => b.rund(.285, .285, .012, 16, f, 0, .05, 0)); b.rund(.205, .205, .012, 14, innen, 0, .06, 0); };

/** Armeen: jeder Clan mit eigener Truppe, das große Banner trägt immer die Clanfarbe. */
const ARMEE = {
  morgenflut(b, f) {      // Seesoldaten mit Dreispitz, Dreizack und Rundschild
    fuss(b, f, '#d9c9a0'); for (const [x, z] of [[-.11, .1], [.12, .09], [0, -.08]]) {
      mann(b, x, z, 1, f, HAUT, () => b.rund(.095, .06, .035, 3, '#17305e', 0, .295, 0, .5).rund(.04, .055, .035, 6, '#17305e', 0, .32, 0)); scheibe(b, x - .02, .19, z + .075, .06, '#fbf8f0');
      stab(b, x + .085, .07, z, .42); b.kasten(.09, .018, .018, '#e8edf0', x + .085, .47, z); for (const u of [-.036, 0, .036]) b.kegel(.012, .08, 4, '#e8edf0', x + .085 + u, .485, z); }
  },
  hainbund(b, f) {      // Bogenschützen mit spitzen Kapuzen, die Anführerin reitet einen Hirsch
    fuss(b, f, '#7f9a58'); tier(b, 0, -.06, 1, '#a8714e', () => geweih(b)); b.bei(-.03, .17, -.06, 0, .85, () => mann(b, 0, 0, 1, f, HAUT, () => b.kegel(.075, .17, 7, f, 0, .26, 0)));
    for (const x of [-.12, .13]) { mann(b, x, .13, .95, '#4b8a50', HAUT, () => b.kegel(.075, .16, 7, f, 0, .26, 0)); b.setz(form('bogen', () => new T.TorusGeometry(1, .09, 4, 9, Math.PI).rotateZ(-Math.PI / 2)), '#5b3d26', x + .04, .2, .19, .1, .13, .12); stab(b, x + .04, .07, .19, .26, '#f7f4ea', .003); }
  },
  erzsippe(b, f) {      // Zwerge mit Goldhelm und Hammer, dazu eine Bombarde
    fuss(b, f, '#6b7480'); for (const [x, z] of [[-.13, .1], [.14, .12]]) { b.bei(x, .07, z, 0, 1.05, () => { b.rund(.075, .095, .15, 7, '#565e69').ball(.055, HAUT, 0, .19, 0).setz(form('unten6', () => new T.CylinderGeometry(1, 0, 1, 6).translate(0, -.5, 0)), '#c9793a', 0, .185, .03, .055, .11, .055).rund(.04, .066, .06, 7, GOLD, 0, .21, 0); }); stab(b, x + .1, .07, z, .27); b.kasten(.12, .07, .07, '#8794a6', x + .1, .32, z); }
    b.setz(form('rohr', () => new T.CylinderGeometry(1, .7, 1, 8).translate(0, .5, 0)), '#3f4650', -.09, .17, -.08, .085, .3, .085, 0, 0, -1.1).setz(form('rohr'), GOLD, .16, .295, -.08, .095, .03, .095, 0, 0, -1.1); rad(b, -.04, -.17, .085); rad(b, -.04, .01, .085);
  },
  kornmark(b, f) {      // Landwehr mit Strohhut und Heugabel
    fuss(b, f, '#d8bd72'); for (const [x, z, k] of [[-.12, .1, '#6f8f45'], [.12, .1, '#a5673f'], [0, -.08, f]]) {
      mann(b, x, z, 1, k, HAUT, () => b.rund(.115, .125, .016, 10, '#f3d264', 0, .285, 0).rund(.045, .062, .06, 8, '#f3d264', 0, .3, 0).rund(.063, .064, .016, 8, f, 0, .3, 0)); stab(b, x + .09, .07, z, .37); b.kasten(.085, .014, .014, '#8794a6', x + .09, .44, z); for (const u of [-.036, 0, .036]) b.kasten(.012, .1, .012, '#8794a6', x + .09 + u, .45, z); }
  },
  sturmwacht(b, f) {      // Sturmreiter: Anführer zu Pferd, Krieger mit Hörnerhelm und Axt
    const helm = () => { b.rund(.03, .063, .06, 7, '#59626f', 0, .275, 0); for (const v of [-1, 1]) b.setz(form('horn', () => new T.CylinderGeometry(0, 1, 1, 5).translate(0, .5, 0)), '#efe6d2', v * .05, .29, 0, .02, .12, .02, 0, 0, -v * .6); };
    const axt = (x, y, z) => { stab(b, x, y, z, .32); b.kasten(.1, .09, .018, '#c9d0d6', x + .035, y + .24, z); };
    fuss(b, f, '#94795f'); tier(b, 0, -.07, 1.1, '#3a2b26'); b.bei(-.03, .19, -.07, 0, .9, () => mann(b, 0, 0, 1, f, HAUT, helm)); axt(.07, .3, -.02);
    for (const x of [-.14, .11]) { mann(b, x, .14, .95, '#5b3f2c', HAUT, helm); scheibe(b, x - .03, .17, .215, .065, f); axt(x + .085, .07, .15); }
  },
  sternleser(b, f) {      // Sternmagier in langen Roben, Stäbe mit leuchtenden Kugeln, darüber ein Himmelsring
    fuss(b, f, '#d3dce8'); for (const [x, z, h] of [[-.12, .1, .36], [.12, .1, .36], [0, -.07, .46]]) { b.kegel(.115, .3, 8, z < 0 ? f : '#f7f4ff', x, .07, z).ball(.052, HAUT, x, .34, z).kegel(.066, .17, 7, f, x, .365, z).rund(.09, .09, .012, 9, GOLD, x, .365, z); stab(b, x + .09, .07, z + .02, h, GOLD, .008); b.leucht(() => b.ball(.04, '#fff3b0', x + .09, .09 + h, z + .02)); }
    b.leucht(() => b.setz(form('ring', () => new T.RingGeometry(.92, 1, 26)), GOLD, .02, .33, .03, .27, .27, .27, 1.35, .15, 0));
  },
};
/** Händler: jeder Clan mit eigenem Gefährt. Plane, Segel oder Hülle trägt die Clanfarbe. */
const plane = (b, f, x, y, z, l, h, t) => b.setz(form('plane', () => new T.CylinderGeometry(1, 1, 1, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2)), f, x, y, z, l, h, t);
const HAENDLER = {
  morgenflut(b, f) {      // Boot auf Rädern unter vollem Segel
    fuss(b, f, '#d9c9a0'); for (const x of [-.12, .11]) for (const z of [-.11, .11]) b.bei(0, .07, 0, 0, 1, () => rad(b, x, z, .06));
    b.setz(form('rumpf', () => new T.CylinderGeometry(1, .55, 1, 6)), '#a8653a', 0, .21, 0, .29, .13, .125).setz(form('rumpf'), '#fbf8f0', 0, .275, 0, .3, .025, .135).kasten(.09, .08, .08, '#c08a4d', -.14, .28, 0); stab(b, 0, .25, 0, .52, '#3a2b1c', .012);
    b.leucht(() => b.setz(form('segel', () => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, .25, 0, 1, 0]), 3)); return g; }), f, .02, .33, 0, .26, .4, .3).setz(form('segel'), '#fff8ea', -.02, .33, 0, -.2, .33, .3)); b.ball(.022, GOLD, 0, .78, 0, 1, 0, 0);
  },
  hainbund(b, f) {      // Hirsch mit Packtaschen und Laternen
    fuss(b, f, '#7f9a58'); tier(b, 0, 0, 1.45, '#a8714e', () => geweih(b)); b.kasten(.2, .035, .2, f, -.03, .405, 0).kasten(.14, .14, .08, f, -.03, .27, .115).kasten(.14, .14, .08, f, -.03, .27, -.115).rund(.055, .055, .2, 7, '#d9c49a', -.03, .44, 0).ball(.07, '#7db552', -.09, .47, .03).ball(.05, '#e5394d', .05, .46, -.04);
    b.leucht(() => b.ball(.034, '#ffd873', -.03, .24, .175).ball(.034, '#ffd873', -.03, .24, -.175));
  },
  erzsippe(b, f) {      // Lore voller Gold und Erz auf einem Stück Gleis
    fuss(b, f, '#6b7480'); for (const z of [-.085, .085]) b.kasten(.52, .02, .022, '#aab4c0', 0, .085, z); for (let i = -2; i <= 2; i++) b.kasten(.045, .015, .25, HOLZ, i * .11, .07, 0);
    for (const x of [-.09, .09]) for (const z of [-.095, .095]) b.bei(0, .1, 0, 0, 1, () => rad(b, x, z, .05)); b.setz(form('barren', () => new T.CylinderGeometry(.72, 1, 1, 4).rotateY(Math.PI / 4)), '#4a525e', 0, .25, 0, .25, .19, .19, Math.PI).kasten(.38, .045, .29, f, 0, .325, 0);
    b.ball(.095, GOLD, -.06, .37, .03, .8, 0, 0).ball(.08, '#8794a6', .08, .37, -.04, .9, 1, 0).ball(.065, '#ffdf7e', .06, .4, .06, .9, 2, 0).ball(.06, '#5d6875', -.08, .41, -.06, 1, 0, 0);
  },
  kornmark(b, f) {      // Ochse vor dem Heuwagen
    fuss(b, f, '#d8bd72'); b.kasten(.3, .05, .2, HOLZ, -.1, .15, 0); for (const x of [-.2, 0]) for (const z of [-.12, .12]) b.bei(0, .07, 0, 0, 1, () => rad(b, x, z, .075));
    b.ball(.15, '#ecc956', -.1, .25, 0, .8).ball(.1, '#f3d264', -.03, .31, .03, .8); plane(b, f, -.13, .26, 0, .2, .17, .14);
    tier(b, .2, 0, .82, '#8a6242', () => { for (const v of [-1, 1]) b.setz(form('k'), '#f3e3bd', .22, .33, v * .03, .018, .09, .018, v * .9, 0, 0); });
  },
  sturmwacht(b, f) {      // Packpferd mit Schilden und Fellen vor dem Schlitten
    fuss(b, f, '#94795f'); tier(b, .13, 0, 1.1, '#3a2b26'); for (const z of [-.09, .09]) b.setz(form('k'), '#5b3f2c', -.25, .085, z, .3, .025, .025).setz(form('k'), '#5b3f2c', .0, .09, z, .02, .14, .02, 0, 0, -.6);
    b.setz(form('k'), '#5b3f2c', -.15, .11, 0, .26, .03, .24).dach(.28, .26, .26, f, -.15, .14, 0); for (const z of [-.135, .135]) scheibe(b, -.15, .22, z, .075, '#efe6d2');
    for (const w of [-.5, .5]) b.setz(form('k'), '#efe6d2', -.02, .35, 0, .016, .13, .016, w, 0, 0);
  },
  sternleser(b, f) {      // Ballon mit Korb, von Sternen begleitet
    fuss(b, f, '#d3dce8'); b.ball(.215, f, 0, .67, 0, 1.08, 0, 2).rund(.2, .1, .13, 10, f, 0, .47, 0); b.leucht(() => { for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, y = i % 3 * .07; b.ball(.02, '#fff3b0', Math.cos(a) * (.212 - y * .35), .72 + y, Math.sin(a) * (.212 - y * .35), 1, 0, 0); } }); b.rund(.218, .218, .025, 12, GOLD, 0, .65, 0);
    b.rund(.085, .07, .1, 8, '#a8714e', 0, .22, 0).rund(.092, .092, .018, 8, GOLD, 0, .31, 0); for (const [x, z] of [[-.07, 0], [.07, 0], [0, .07], [0, -.07]]) stab(b, x, .32, z, .16, '#5b3d26', .005); b.leucht(() => b.kegel(.028, .08, 5, '#ffb45c', 0, .37, 0)); stab(b, 0, .07, 0, .16, '#5b3d26', .005);
  },
};
const FIGUR = {
  armee(b, f, stil) { (ARMEE[stil] || ARMEE.morgenflut)(b, f); b.fahne(f, -.02, .07, -.2, .88, .38); },
  haendler(b, f, stil) { (HAENDLER[stil] || HAENDLER.kornmark)(b, f); },
  pluenderer(b) {
    b.rund(.3, .32, .05, 14, DUNKEL); b.leucht(() => b.rund(.28, .28, .012, 14, '#ff5252', 0, .05, 0)); b.rund(.09, .19, .34, 7, '#2c2125', 0, .062, 0).ball(.12, '#3b2c30', 0, .48, 0);
    for (const s of [-1, 1]) { b.setz(form('r0.000/5', () => new T.CylinderGeometry(0, 1, 1, 5).translate(0, .5, 0)), '#efe6d2', s * .09, .54, 0, .035, .19, .035, 0, 0, -s * .7); b.leucht(() => b.ball(.022, '#ff5252', s * .045, .49, .105, 1, 0, 0)); }
    b.rund(.012, .014, .5, 5, HOLZ, .21, .06, .04).kasten(.16, .14, .02, '#a5adb5', .25, .42, .04); b.rund(.11, .11, .03, 8, '#6e2b2b', -.18, .17, .1);
  },
};

// ---------- Rohstoffe: schweben über dem Feld und drehen sich ----------
const ROHSTOFF = {
  bernstein: { licht: '#ff9a1f', bau(b) { b.edel(() => { b.setz(form('tropfen', () => new T.IcosahedronGeometry(1, 2)), '#ffa51f', 0, -.05, 0, .2, .2, .2).kegel(.182, .3, 12, '#ffb733', 0, .02, 0); }); b.leucht(() => b.ball(.045, '#ffe9a6', .1, .02, .165, 1, 0, 1)); } },
  perlen: { licht: '#b9ccff', pendel: true, bau(b) {
    // Muschel: zwei gefächerte Schalen, dazwischen die Perle
    for (const [kipp, f] of [[.05, '#d9698f'], [-1.2, '#e8799e']]) for (let i = -3; i <= 3; i++) { const a = i * .33, l = .31 - Math.abs(i) * .018; b.setz(form('rippe', () => new T.CylinderGeometry(1, .3, 1, 6).rotateX(Math.PI / 2).translate(0, 0, .5)), i % 2 ? f : '#ffc2d6', 0, -.13, -.13, .055, .024, l * 1.12, kipp, a, 0); }
    b.edel(() => b.setz(form('tropfen', () => new T.IcosahedronGeometry(1, 2)), '#f4f6ff', 0, .03, .07, .165, .165, .165)); b.leucht(() => b.ball(.036, '#ffffff', -.06, .1, .2, 1, 0, 1)); } },
  salz: { licht: '#8ff0ea', bau(b) { b.edel(() => { const w = (x, y, z, q, f, u) => b.setz(form('wuerfel', () => new T.BoxGeometry(1, 1, 1)), f, x, y, z, q, q, q, .2, u, .12); w(0, -.02, 0, .24, '#9deee8', .3); w(.17, -.08, .06, .15, '#6fdcd6', .9); w(-.15, -.09, .09, .14, '#c9fbf6', 1.3); w(.02, .16, .02, .13, '#ffffff', .7); w(-.06, -.09, -.16, .15, '#6fdcd6', .1); }); } },
  eisen: { licht: '#ff8652', bau(b) { b.edel(() => { const barren = (x, y, z, u, f) => b.setz(form('barren', () => new T.CylinderGeometry(.72, 1, 1, 4).rotateY(Math.PI / 4)), f, x, y, z, .105, .1, .24, 0, u, 0); barren(-.1, -.12, 0, 0, '#5f6d80'); barren(.1, -.12, 0, 0, '#525f70'); barren(0, -.01, 0, 1.57, '#7a899d'); barren(0, .1, 0, 0, '#9fb0c4'); }); b.leucht(() => b.setz(form('k'), '#ffb07a', 0, .152, 0, .09, .008, .17)); } },
};

// ---------- Einzelbilder für Knöpfe ----------
const BILDER = new Map(), BILD_PX = 176; let foto = null, fotoT = 0;
/** Zeichnet eine Figur oder ein Bauwerk allein auf durchsichtigem Grund. art: armee haendler stadt wunder bezirk fest; o: farbe, stil, id (Wunder oder Bezirk). Rückgabe: Bildadresse, leer ohne WebGL. */
function bild(art, o) {
  const kk = [art, o.farbe, o.stil, o.id].join(); if (BILDER.has(kk)) return BILDER.get(kk);
  if (!T || foto === false) return '';
  try {
    if (!foto) {
      const r = new T.WebGLRenderer({ canvas: document.createElement('canvas'), antialias: true, alpha: true }), szene = new T.Scene(), sonne = new T.DirectionalLight('#ffe9c6', 2.6); r.setSize(BILD_PX, BILD_PX, false); r.setClearColor(0, 0); r.toneMapping = T.NeutralToneMapping;
      sonne.position.set(-3, 5, 4); szene.add(new T.HemisphereLight('#e2f1f6', '#a08f78', 2.3), sonne);
      foto = { r, szene, kam: new T.PerspectiveCamera(20, 1, .1, 60), matt: new T.MeshStandardMaterial({ vertexColors: true, roughness: .88, metalness: 0, side: T.DoubleSide }), glanz: new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }) };
    }
    const b = new Bau(), e = { farbe: o.farbe, stadt: o.farbe, stil: o.stil }, platte = f => b.rund(.98, 1, .06, 6, f, 0, -.06, 0).rund(1, .92, .05, 6, ERDE, 0, -.11, 0), teile = [b];
    if (art === 'armee') (ARMEE[o.stil] || ARMEE.morgenflut)(b, o.farbe);      // ohne das große Banner, sonst bleibt die Truppe winzig
    else if (art === 'haendler') FIGUR.haendler(b, o.farbe, o.stil);
    else if (art === 'stadt') teile.push(bauwerk({ city: { cap: false }, t: 'weide' }, { stadt: o.farbe, stil: o.stil }));
    else if (art === 'wunder') WUNDER[o.id](b.rund(.5, .54, .05, 14, GOLD, 0, -.05, 0));
    else if (art === 'bezirk') { platte(FARBE.weide); b.bei(0, 0, 0, 0, 1.75, () => BEZIRK[o.id](b, o.farbe)); }
    else { platte(FARBE.weide); b.fahne(o.farbe, 0, 0, 0, .7, .36); teile.push(wallbau(e)); }
    const fertig = teile.map(t => (t.fertig ? t.fertig() : t)), q = new T.Group(), { szene, kam, r } = foto;
    for (const m of ['matt', 'glanz', 'edel']) { const l = fertig.map(t => t[m]).filter(Boolean); if (l.length) q.add(new T.Mesh(netz(l), m === 'matt' ? foto.matt : foto.glanz)); }
    // Kamera so weit heran, dass das Bild gerade gefüllt ist
    const m = new T.Vector3(0, .3, 0), v = new T.Vector3(); let d = 6;
    for (let i = 0; i < 6; i++) {
      kam.position.set(m.x + d * .3, m.y + d * .5, m.z + d * .81); kam.lookAt(m.x, m.y, m.z); kam.updateMatrixWorld(); let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const c of q.children) { const p = c.geometry.attributes.position; for (let j = 0; j < p.count; j++) { v.fromBufferAttribute(p, j).project(kam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); } }
      const h = Math.tan(kam.fov * Math.PI / 360) * d; m.x += (x0 + x1) / 2 * h; m.y += (y0 + y1) / 2 * h * 1.1; d *= klemm(Math.max(x1 - x0, y1 - y0) / 1.94, .5, 2);
    }
    szene.add(q); r.render(szene, kam); const aus = r.domElement.toDataURL(); szene.remove(q); q.children.forEach(c => c.geometry.dispose());
    clearTimeout(fotoT); fotoT = setTimeout(() => { const f = foto; foto = null; if (f) { f.r.dispose(); f.r.forceContextLoss(); } }, 4000);      // der Browser erlaubt nur wenige WebGL-Flächen zugleich
    BILDER.set(kk, aus); return aus;
  } catch (_) { foto = false; return ''; }
}

// ---------- Das Brett ----------
function create(el, haken) {
  if (!T) return null;
  let r;
  try { r = new T.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance' }); } catch (_) { return null; }
  const ruhig = () => window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;
  r.toneMapping = T.NeutralToneMapping; r.toneMappingExposure = .92; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; r.shadowMap.autoUpdate = false;
  const szene = new T.Scene(), kam = new T.PerspectiveCamera(32, 1, .5, 200); szene.background = new T.Color(SEE); szene.fog = new T.Fog(SEE, 20, 60);
  szene.add(new T.HemisphereLight('#e2f1f6', '#a08f78', 2.1));
  const sonne = new T.DirectionalLight('#ffe9c6', 2.5); szene.add(sonne, sonne.target);
  const uhr = { value: 0 };
  const mitWind = m => { m.onBeforeCompile = s => { s.uniforms.uZeit = uhr; s.vertexShader = 'attribute float weh;uniform float uZeit;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z+=sin(uZeit*3.2+position.x*7.+position.z*2.+modelMatrix[3][0])*weh;'); }; return m; };
  const matt = mitWind(new T.MeshStandardMaterial({ vertexColors: true, roughness: .88, metalness: 0, side: T.DoubleSide, shadowSide: T.DoubleSide }));
  const glanz = mitWind(new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }));

  // Edles Material: glatt, von innen leuchtend, heller Saum am Rand
  const edel = new T.MeshStandardMaterial({ vertexColors: true, roughness: .16, metalness: .15, side: T.DoubleSide });
  edel.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{float saum=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.2);totalEmissiveRadiance+=diffuseColor.rgb*.2+mix(diffuseColor.rgb,vec3(1.),.5)*saum*.45;}'); };
  const scheinMat = new Map();
  function schein(f) {
    if (!scheinMat.has(f)) { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), v = x.createRadialGradient(64, 64, 4, 64, 64, 64), n = parseInt(f.slice(1), 16), a = t => `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${t})`; v.addColorStop(0, a(.9)); v.addColorStop(.45, a(.42)); v.addColorStop(1, a(0)); x.fillStyle = v; x.fillRect(0, 0, 128, 128); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const m = new T.SpriteMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, fog: false });
      m.onBeforeCompile = q => { q.vertexShader = q.vertexShader.replace('#include <logdepthbuf_vertex>', '#include <logdepthbuf_vertex>\ngl_Position.z+=.45/gl_Position.w;'); };      // Schein liegt hinter dem Rohstoff
      scheinMat.set(f, m); }
    return scheinMat.get(f);
  }
  const schweber = new Set();
  /** Rohstoff schwebend über einem Feld, mit Leuchtscheibe am Boden. */
  function rohstoff(q, art, x, y, z, gr, boden) {
    const R = ROHSTOFF[art]; if (!R) return; const b = new Bau(); R.bau(b); const o = gruppe(b.fertig()), sp = new T.Sprite(schein(R.licht)); sp.scale.set(1.05, 1.05, 1); sp.userData.geteilt = true; sp.renderOrder = 1; o.add(sp);
    o.position.set(x, y, z); o.userData.schwebt = { y, gr, pendel: R.pendel, f: (q.position.x * 1.7 + q.position.z * 2.3) % TAU }; schweber.add(o); q.add(o);
    if (boden) { const g2 = new Bau(); g2.leucht(() => { g2.rund(.2, .2, .012, 16, R.licht, x, 0, z).rund(.15, .15, .014, 16, '#fff8e6', x, 0, z); }); g2.rund(.235, .26, .008, 16, DUNKEL, x, 0, z); q.add(gruppe(g2.fertig())); }
  }

  // Meer: eine große Fläche, Wellen und Glitzern im Shader
  const wasserMat = new T.MeshStandardMaterial({ color: '#17596d', roughness: .55, metalness: 0 });
  wasserMat.onBeforeCompile = s => {
    s.uniforms.uZeit = uhr;
    s.vertexShader = 'varying vec2 vW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xz;');
    s.fragmentShader = 'varying vec2 vW;uniform float uZeit;\nvec2 welle(vec2 p){float t=uZeit;return vec2(cos(p.x*2.1+p.y*.9+t*.9)+.6*cos(p.x*4.3-p.y*2.7-t*1.4)+.35*cos(p.x*9.-p.y*6.+t*2.1),sin(p.y*2.4-p.x*.7+t*.8)+.6*cos(p.y*5.1+p.x*2.3+t*1.2)+.35*sin(p.y*10.+p.x*5.-t*1.9));}\n' + s.fragmentShader
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{vec2 w=welle(vW*1.5)*.05;normal=normalize((viewMatrix*vec4(normalize(vec3(w.x,1.,w.y)),0.)).xyz);}')
      .replace('#include <color_fragment>', '#include <color_fragment>\n{vec2 w=welle(vW*.35+3.),u=welle(vW*1.7);diffuseColor.rgb*=1.+w.x*w.y*.06;diffuseColor.rgb+=vec3(.05,.13,.14)*smoothstep(1.7,2.6,u.x*u.y);}');
  };
  const meer = new T.Mesh(new T.CircleGeometry(90, 48).rotateX(-Math.PI / 2), wasserMat); meer.receiveShadow = true; szene.add(meer);
  const gischtMat = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { uZeit: uhr }, vertexShader: 'attribute float d;varying float v;varying vec2 w;void main(){v=d;vec4 p=modelMatrix*vec4(position,1.);w=p.xz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader: 'varying float v;varying vec2 w;uniform float uZeit;void main(){float n=sin(w.x*5.+uZeit*.6)*.5+sin(w.y*6.3-uZeit*.5)*.5;float a=(1.-smoothstep(.0,.16,v))*.75+smoothstep(.72,1.,sin(v*13.-uZeit*1.3+n*1.4))*(1.-v)*.4;gl_FragColor=vec4(.86,.96,.95,a*(1.-smoothstep(.7,1.,v)));}' });

  const welt = new T.Group(); szene.add(welt);
  let land = null, gischt = null, nebel = null, nebelTeile = [], dichte = {}, stueck = new Map(), figuren = new Map(), marken = [], g = null, opt = null;
  const stuecke = new Map();   // Gelände je Feld, zwischengespeichert nach Aussehen
  let auswahl = null, zeiger = null, zeigerK = null, laeuft = [], schatten = true, dreck = true, fertigK = '';
  const weg = o => { if (!o) return; o.traverse(x => { if (x.geometry && !x.userData.geteilt) x.geometry.dispose(); }); if (o.parent) o.parent.remove(o); };
  const gruppe = teile => { const q = new T.Group(); if (teile.matt) { const m = new T.Mesh(netz([teile.matt]), matt); m.castShadow = m.receiveShadow = true; q.add(m); } if (teile.glanz) q.add(new T.Mesh(netz([teile.glanz]), glanz)); if (teile.edel) { const m = new T.Mesh(netz([teile.edel]), edel); m.castShadow = true; q.add(m); } return q; };
  const hoch = h => (h.fog ? .3 : HOEHE[h.t]);

  // Schilder: Symbole der Seite auf runden Marken, immer lesbar
  const schildMat = new Map(), schilder = new Set();
  function schild(id, grund, tinte, rand) {
    const kk = id + grund + tinte + rand; if (schildMat.has(kk)) return schildMat.get(kk);
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
    x.beginPath(); x.arc(64, 64, 56, 0, TAU); x.fillStyle = grund; x.fill(); x.lineWidth = 9; x.strokeStyle = rand; x.stroke();
    const m = new T.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }); schildMat.set(kk, m);
    const s = document.getElementById(id);
    if (s) { const bild = new Image(); bild.onload = () => { x.drawImage(bild, 26, 26, 76, 76); tex.needsUpdate = true; anstoss(); };
      bild.src = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="152" height="152" viewBox="${s.getAttribute('viewBox')}" style="color:${tinte}">${s.innerHTML}</svg>`); }
    return m;
  }
  /** Schildchen „Münze +n, Karte“. was: Symbole der Karten, leer bei freier Wahl; ohne: ohne Münze; hell: jetzt zu holen. */
  function lohnschild(n, was, hell, ohne) {
    const kk = 'lohn' + n + was + hell + ohne; if (schildMat.has(kk)) return schildMat.get(kk);
    const an = ohne ? 24 : 76, w = an + 74 + was.length * 62 + (was.length ? 2 : 0), c = document.createElement('canvas'), x = c.getContext('2d'), tex = new T.CanvasTexture(c); c.width = w; c.height = 100; tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
    const f = hell ? '#081c23' : '#eef4ef'; x.beginPath(); x.arc(50, 50, 44, Math.PI / 2, Math.PI * 1.5); x.arc(w - 50, 50, 44, -Math.PI / 2, Math.PI / 2); x.closePath(); x.fillStyle = hell ? '#ffc83d' : '#081c23'; x.fill(); x.lineWidth = 7; x.strokeStyle = hell ? '#081c23' : '#ffc83d'; x.stroke();
    x.fillStyle = f; x.font = '700 50px system-ui,sans-serif'; x.textBaseline = 'middle'; x.fillText('+' + n, an, 53);
    const m = new T.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }); schildMat.set(kk, m);
    for (const [id, px, gr] of [...(ohne ? [] : [['v-marker', 18, 56]]), ...was.map((d, i) => [d, an + 66 + i * 62, 54])]) { const s = document.getElementById(id); if (!s) continue; const bild = new Image(); bild.onload = () => { x.drawImage(bild, px, 50 - gr / 2, gr, gr); tex.needsUpdate = true; anstoss(); };
      bild.src = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="112" height="112" viewBox="${s.getAttribute('viewBox')}" style="color:${f}">${s.innerHTML}</svg>`); }
    m.userData.b = w / 100; return m;
  }
  let lohnQ = null, lohnSig = '';
  function setzeLohn() {
    const L = opt.lohn || new Map(), sig = JSON.stringify([...L]); if (sig === lohnSig && lohnQ) return; lohnSig = sig; weg(lohnQ); lohnQ = new T.Group(); welt.add(lohnQ);
    for (const [k, l] of L) { const h = g.hex[k]; if (!h) continue; const [x, z] = ORT(h); marke(lohnQ, lohnschild(l.n, (l.ts || (l.t ? [l.t] : [])).map(t => 'i-' + t), l.hell, !!l.ts), x, hoch(h) + (h.fog ? .62 : h.dist ? .3 : .14), z + (h.fog ? 0 : .66), l.hell ? .46 : .38); }
  }
  const marke = (q, m, x, y, z, s) => { const sp = new T.Sprite(m); sp.position.set(x, y, z); sp.scale.set(s, s, 1); sp.userData.s = s; sp.userData.b = m.userData.b || 1; schilder.add(sp); sp.renderOrder = 5; sp.userData.geteilt = true; q.add(sp); };

  // Bewegungen: kleine Zeitleisten; die Schatten laufen mit, außer bei reinem Licht (still)
  function bewege(ms, fn, spaeter = 0, still = false) { if (ruhig() || (opt && opt.knapp && !ambient.an)) { fn(1); return; } fn(0); laeuft.push({ t0: performance.now() + spaeter, ms, fn, still }); anstoss(); }
  const dann = (ms, fn) => bewege(1, v => { if (v >= 1) fn(); }, ms, true);
  const feder = t => (t >= 1 ? 1 : 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2)), sanft = t => t * t * (3 - 2 * t);

  // ---------- Effekte: Staub, Funken, Ringe, Licht, Zeichen ----------
  let tat = new Map();      // Feld → was dort gerade geschah
  const spuk = new T.Group(); welt.add(spuk);      // alles Vergängliche
  const MAX = 220, kiesel = new T.IcosahedronGeometry(1, 0); let brocken = [];
  const schwarm = mat => { const m = new T.InstancedMesh(kiesel, mat, MAX); m.count = 0; m.frustumCulled = false; m.visible = false; m.setColorAt(0, new T.Color('#ffffff')); szene.add(m); return m; };
  const staubnetz = schwarm(new T.MeshStandardMaterial({ roughness: .95, metalness: 0 })), funkennetz = schwarm(new T.MeshBasicMaterial({ toneMapped: false, fog: false }));
  const zufall = (a, b) => a + Math.random() * (b - a);
  /** n Teilchen ab (x, y, z). o: r Startkreis, weit, hoch, gross, ms, licht (Funken statt Staub), schwer, warte */
  function stiebe(x, y, z, n, farben, o = {}) {
    if (!ambient.an || guete || opt.knapp) n = Math.ceil(n * .55);
    for (let i = 0; i < n && brocken.length < MAX; i++) { const a = zufall(0, TAU), q = Math.sqrt(Math.random()), w = (o.weit || 1) * zufall(.4, 1), r0 = (o.r || .3) * q;
      brocken.push({ x: x + Math.cos(a) * r0, y: y + .05, z: z + Math.sin(a) * r0, vx: Math.cos(a) * w, vy: (o.hoch || 1.6) * zufall(.5, 1), vz: Math.sin(a) * w, b: y + .03, s: (o.gross || .07) * zufall(.55, 1.2), t: 0, l: (o.ms || 800) / 1000 * zufall(.7, 1.1), g: o.schwer == null ? 5 : o.schwer, d: zufall(-6, 6), f: new T.Color(farben[i % farben.length]), licht: !!o.licht }); }
    anstoss();
  }
  const pM = new T.Matrix4(), pQ = new T.Quaternion(), pE = new T.Euler(), pV = new T.Vector3(), pS = new T.Vector3();
  function fliegen(dt) {
    let a = 0, b = 0; brocken = brocken.filter(p => (p.t += dt) < p.l);
    for (const p of brocken) { p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < p.b) { p.y = p.b; p.vy *= -.3; p.vx *= .6; p.vz *= .6; }
      const v = p.t / p.l, s = p.s * (p.licht ? 1 - v : v < .15 ? v / .15 : 1 - Math.pow((v - .15) / .85, 3)) + 1e-4; pQ.setFromEuler(pE.set(p.d * p.t, p.d * p.t * .7, 0)); pM.compose(pV.set(p.x, p.y, p.z), pQ, pS.set(s, s, s));
      const m = p.licht ? funkennetz : staubnetz, i = p.licht ? b++ : a++; m.setMatrixAt(i, pM); m.setColorAt(i, p.f); }
    for (const [m, n] of [[staubnetz, a], [funkennetz, b]]) { m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; } }
  }
  const lichtMat = f => new T.MeshBasicMaterial({ color: f, vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false, fog: false });
  /** Sechseck als flacher Ring (y = 0) oder als Lichtwand mit Höhe 1; der Rand verläuft ins Nichts. */
  const lichtform = (wand, innen = .62) => { const p = [], c = []; for (let i = 0; i < 6; i++) { const A = ECKE[i], B = ECKE[i + 1]; for (const [E, o] of [[A, 0], [B, 0], [B, 1], [A, 0], [B, 1], [A, 1]]) { const q = wand ? 1 : o ? 1 : innen; p.push(E[0] * q, wand ? o : 0, E[1] * q); c.push(1, 1, 1, wand ? .75 * (1 - o) : o); } }
    const q = new T.BufferGeometry(); q.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3)); q.setAttribute('color', new T.BufferAttribute(new Float32Array(c), 4)); return q; };
  const RING = lichtform(false), WELLE = lichtform(false, .84), WAND = lichtform(true);
  function leuchte(form3, x, y, z, f, ms, warte, fn) { const m = new T.Mesh(form3, lichtMat(f)); m.userData.geteilt = true; m.position.set(x, y, z); m.renderOrder = 4; m.visible = false; spuk.add(m); bewege(ms, v => { m.visible = v > 0; m.material.opacity = 1 - v * v; fn(m, 1 - Math.pow(1 - v, 3)); if (v >= 1) { spuk.remove(m); m.material.dispose(); } }, warte, true); }
  const ring = (x, y, z, f, warte = 0, bis = 1.15, ms = 620) => leuchte(bis > 1.3 ? WELLE : RING, x, y + .06, z, f, ms, warte, (m, v) => { m.material.depthTest = bis <= 1.3; const s = .2 + (bis - .2) * v; m.scale.set(s, 1, s); });
  const saeule = (x, y, z, f, warte = 0, h = 3, ms = 1300) => leuchte(WAND, x, y + .03, z, f, ms, warte, (m, v) => { const s = .92 - v * .35; m.scale.set(s, .05 + h * v, s); });
  /** Ein Symbol steigt über dem Feld auf und verblasst. */
  function zeichen(id, x, y, z, warte = 0, f = '#eef4ef', gr = .62) { const m = schild(id, '#081c23', f, f).clone(), s = new T.Sprite(m); s.renderOrder = 6; s.userData.geteilt = true; s.visible = false; spuk.add(s);
    bewege(1150, v => { s.visible = v > 0; const w = gr * klemm(ist.d / 13, .9, 2) * (v < .22 ? feder(v / .22) : 1); s.scale.set(w, w, 1); s.position.set(x, y + .75 + sanft(Math.min(1, v * 1.4)) * .5, z); m.opacity = v < .7 ? 1 : 1 - (v - .7) / .3; if (v >= 1) { spuk.remove(s); m.dispose(); } }, warte, true); }
  const ERDSTAUB = { weide: ['#8fbf5a', '#c8b083', '#a98d62'], feld: ['#e0b449', '#c8a05a', '#a98d62'], wald: ['#3f8f4a', '#7a5b3a', '#a98d62'], huegel: ['#c9703f', '#a5542e', '#dba27c'], berg: ['#8b96a3', '#aeb7c0', '#6d7884'], wasser: ['#bfe8ea', '#8fd0d8', '#eef4ef'] }, TRUEMMER = ['#a9b0b8', '#7a5434', '#5b4632', '#c8b083'], GLUT = ['#ffc83d', '#ff8a3c', '#fff3b0'];
  /** Der Rohstoff steigt auf, dreht sich und fliegt zum Wappen des Clans. */
  function flug(art, k, pid, warte) {
    const R = ROHSTOFF[art]; if (!R) return; const h = g.hex[k], [x, z] = ORT(h), y = HOEHE[h.t] + (h.nat != null ? .62 : GIPFEL[h.t] * .55 + .42), b = new Bau(); R.bau(b);
    const q = gruppe(b.fertig()), sp = new T.Sprite(schein(R.licht)); q.children.forEach(m => { m.castShadow = false; }); sp.scale.set(1.3, 1.3, 1); sp.userData.geteilt = true; sp.renderOrder = 1; q.add(sp); q.visible = false; spuk.add(q);
    const gr = 1.2 * klemm(ist.d / 15, .85, 1.6), oben = new T.Vector3(x, y + 1.05, z), hin = new T.Vector3(), unten = [x + (h.nat != null ? 0 : .02), y, z + (h.nat != null ? .6 : .34)]; let spur = 0, an = false;
    if (opt.knapp) { bewege(420, v => { q.visible = v > 0 && v < 1; q.position.set(unten[0], y + sanft(v) * .9, unten[2]); q.scale.setScalar(gr * (1 - v * .9)); if (v >= 1) weg(q); }, warte, true); return; }
    bewege(1080, v => {
      if (v > 0 && !an) { an = true; ring(x, HOEHE[h.t], z, R.licht, 0, .8, 450); stiebe(unten[0], y, unten[2], 12, [R.licht, '#ffffff'], { licht: true, r: .12, weit: 1.1, hoch: 1.8, gross: .05, schwer: 2.5, ms: 650 }); }
      q.visible = v > 0; q.rotation.y = v * v * 16;
      if (v < .42) { const t = feder(v / .42); q.position.set(unten[0] + (oben.x - unten[0]) * t, unten[1] + 1.05 * t, unten[2] + (oben.z - unten[2]) * t); q.scale.setScalar(gr * (1 + .35 * t)); }
      else { const t = Math.pow((v - .42) / .58, 1.8), wo = haken.wappen && haken.wappen(pid, art);
        if (wo) { const s = ziel(klemm(wo.x, 24, breite - 24), wo.y), d = ist.d * .45; hin.copy(s.origin).addScaledVector(s.direction, d); } else hin.set(x, y + 4, z);
        q.position.lerpVectors(oben, hin, t); q.position.y += Math.sin(t * Math.PI) * .5; q.scale.setScalar(gr * 1.35 * (1 - t * .78)); if (v - spur > .06) { spur = v; stiebe(q.position.x, q.position.y - .05, q.position.z, 2, [R.licht, '#ffffff'], { licht: true, r: .08, weit: .3, hoch: .3, gross: .045, schwer: .6, ms: 420 }); } }
      if (v >= 1) { weg(q); if (haken.angekommen) haken.angekommen(pid, art); }
    }, warte, true);
  }
  const WURF = 720;      // so lange fliegt ein Lavabrocken
  /** Ein glühender Brocken fliegt vom Krater auf Feld k. */
  function lavawurf(k, warte) {
    const [x0, z0] = ORT(g.hex[g.vulkan.k]), [x1, z1] = ORT(g.hex[k]), y0 = HOEHE.berg + 1, y1 = hoch(g.hex[k]), b = new Bau(); b.leucht(() => b.ball(.17, '#ff6a2a', 0, 0, 0, 1, 0, 1).ball(.1, '#ffd45e', .07, .07, .05, 1, 0, 0)); const q = gruppe(b.fertig()); q.visible = false; spuk.add(q); let spur = 0; const weit = Math.hypot(x1 - x0, z1 - z0);
    bewege(WURF, v => { q.visible = v > 0 && v < 1; q.position.set(x0 + (x1 - x0) * v, y0 + (y1 - y0) * v + Math.sin(v * Math.PI) * (1.2 + weit * .22), z0 + (z1 - z0) * v); q.rotation.set(v * 9, v * 7, 0);
      if (v - spur > .07) { spur = v; stiebe(q.position.x, q.position.y, q.position.z, 2, ['#ff8a3c', '#ffc83d', '#6b5a63'], { licht: true, r: .07, weit: .25, hoch: .3, gross: .06, schwer: 1, ms: 480 }); } if (v >= 1) weg(q); }, warte, true);
    dann(warte + WURF, () => { stiebe(x1, y1, z1, 26, ['#ff5a2b', '#ffc83d', '#fff3b0'], { licht: true, r: .5, weit: 1.6, hoch: 2.6, gross: .07, schwer: 5, ms: 850 }); stiebe(x1, y1, z1, 14, ['#3b2826', '#54332d', '#6b5a63'], { r: .7, weit: 1.2, hoch: 1.4, gross: .1, schwer: 2, ms: 1000 }); });
    ring(x1, y1, z1, '#ff5a2b', warte + WURF, 1.6, 700);
  }
  /** Spielt, was auf einem Feld geschah. Bauten und Figuren bewegen setzeBauten und setzeFiguren. */
  function zeige(t) {
    const h = g.hex[t.k]; if (!h) return; const [x, z] = ORT(h), y = HOEHE[h.t], w = t.warte, f = t.pid != null ? opt.farbe(t.pid) : '#eef4ef', erde = ERDSTAUB[h.t] || ERDSTAUB.weide;
    const staub = (n, o, wann = w) => dann(wann, () => stiebe(x, y, z, n, erde, { r: .6, weit: 1.1, hoch: 1.3, gross: .075, ...o }));
    if (t.art === 'res') flug(t.was || opt.nat(t.nat).res, t.k, t.pid, w);
    else if (t.art === 'marker') { ring(x, y, z, f, w); staub(6, { weit: .7, gross: .05 }); }
    else if (t.art === 'ausbruch') { const y2 = y + .95; saeule(x, y2, z, '#ff5a2b', 0, 4, 1500); ring(x, y, z, '#ff8a3c', 100, 2.6, 1100); for (const s of [0, 180, 400, 650, 950]) dann(s, () => { stiebe(x, y2, z, 16, GLUT.concat('#ff5a2b'), { licht: true, r: .2, weit: 1.7, hoch: 5, gross: .085, schwer: 5, ms: 1500 }); stiebe(x, y2, z, 8, ['#4a4046', '#75666e'], { r: .25, weit: .7, hoch: 3.4, gross: .17, schwer: .6, ms: 1500 }); }); }
    else if (t.art === 'lava') lavawurf(t.k, w);
    else if (t.art === 'asche') { dann(w, () => stiebe(x, y, z, 14, ['#6a626c', '#8d8086', '#b3a9b0'], { r: .7, weit: .5, hoch: 1.4, gross: .09, schwer: 1.5, ms: 1100 })); zeichen('v-asche', x, y, z, w + 200, '#9be05a', .52); }
    else if (t.art === 'glut') { ring(x, y, z, '#ff5a2b', w, 1.35, 800); dann(w, () => stiebe(x, y, z, 7, GLUT, { licht: true, r: .6, weit: .3, hoch: 1.8, gross: .05, schwer: 1.4, ms: 900 })); }
    else if (t.art === 'bruchstueck') { zeichen('v-bruch', x, y + (t.wie === 'heim' ? .5 : 0), z, w, t.wie === 'liegt' ? '#eef4ef' : '#ffc83d', .66); if (t.wie !== 'liegt') { ring(x, y, z, '#ffc83d', w, t.wie === 'heim' ? 2.2 : 1.2, 800); dann(w, () => stiebe(x, y + .5, z, t.wie === 'heim' ? 26 : 14, ['#ffc83d', '#fff3b0', '#59dcea'], { licht: true, r: .25, weit: 1.2, hoch: 2.4, gross: .055, schwer: 2.4, ms: 950 })); } if (t.wie === 'heim') saeule(x, y, z, '#ffd766', w, 4, 1500); }
    else if (t.art === 'bezirk' || t.art === 'fest') { ring(x, y, z, f, w); staub(t.art === 'fest' ? 16 : 13, { r: t.art === 'fest' ? .85 : .5 }); }
    else if (t.art === 'stadt') { ring(x, y, z, f, w, 1.9, 800); saeule(x, y, z, f, w, 1.8, 900); staub(20, { weit: 1.5 }); }
    else if (t.art === 'wunder') { saeule(x, y, z, '#ffd766', w, 5, 1700); ring(x, y, z, '#ffd766', w, 2.6, 1100); staub(16); for (const s of [250, 700, 1100]) dann(w + s, () => stiebe(x + .36, y + .3, z - .2, 12, GLUT, { licht: true, r: .3, weit: .9, hoch: 2.6, gross: .05, schwer: 2, ms: 1100 })); }
    else if (t.art === 'erobert') { ring(x, y, z, f, w, 1.7, 800); saeule(x, y, z, f, w, 1.6, 900); staub(12); }
    else if (t.art === 'einsturz' || t.art === 'lager') { const n = t.gross || t.art === 'lager' ? 1 : .5; dann(w + 60, () => { stiebe(x, y + .1, z, 26 * n, TRUEMMER, { r: .45, weit: 1.5, hoch: 2.4, gross: .085 }); stiebe(x, y, z, 14 * n, erde, { r: .7, weit: 1.2, hoch: .8, schwer: 1.2, gross: .11, ms: 1000 }); if (t.gross || t.art === 'lager') stiebe(x, y + .2, z, 14, GLUT, { licht: true, weit: 1.2, hoch: 2.6, gross: .05, schwer: 3 }); }); if (t.art === 'lager') { ring(x, y, z, '#ffc83d', w + 80, 2, 800); zeichen('p-camp', x, y, z, w, '#ffc83d'); } }
    else if (t.art === 'bruch') { dann(w, () => stiebe(x, y, z, 18, TRUEMMER, { r: .9, weit: .9, hoch: 1.6, gross: .06 })); zeichen('v-schutz', x, y, z, w, f); }
    else if (t.art === 'kampf' || t.art === 'anprall') { const def = t.art === 'anprall' ? f : t.def != null ? opt.farbe(t.def) : '#ff6464', wann = w + 210; ring(x, y, z, t.win ? '#ff4d4d' : def, wann, 1.3, 520); dann(wann, () => stiebe(x, y + .4, z, 22, GLUT, { licht: true, r: .2, weit: 2, hoch: 2.2, gross: .055, ms: 550 })); zeichen(t.art === 'anprall' ? (t.n ? 'v-marker' : 'v-schutz') : t.win ? 'v-kampf' : 'v-schutz', x, y, z, wann, t.win || t.n ? '#ff8a7a' : def, .74); }
    else if (t.art === 'handel') { const wann = w + 430; ring(x, y, z, '#ffc83d', wann, 1.2); dann(wann, () => stiebe(x, y + .4, z, 14, ['#ffc83d', '#ffe08a', '#e0a52a'], { r: .2, weit: .9, hoch: 2.6, gross: .06, ms: 900 })); zeichen('v-marker', x, y, z, wann, '#ffc83d'); }
    else if (t.art === 'ertrag') { dann(w, () => stiebe(x, y + .3, z, 6, ['#ffc83d', '#ffe08a'], { r: .2, weit: .5, hoch: 2.2, gross: .05 })); zeichen('i-' + t.was, x, y, z, w, f, .5); }
  }

  const besitz = h => (h.owner != null ? h.owner : h.city ? h.city.o : h.town != null ? g.towns[h.town].lord : null);
  function eigenschaften(h) {
    const o = besitz(h), e = { farbe: o != null ? opt.farbe(o) : null, kanten: 0, stadt: h.city ? opt.farbe(h.city.o) : null };
    if (o != null) KANTE.forEach(([a, b], i) => { const n = g.hex[(h.q + a) + ',' + (h.r + b)]; if (!n || n.fog || besitz(n) !== o) e.kanten |= 1 << i; });
    if (o != null && opt.stil) e.stil = opt.stil(o);
    if (g.vulkan) { const k = h.q + ',' + h.r, alt = lavaSpaet.get(k); if (g.vulkan.k === k) { e.vulkan = true; e.heiss = g.vulkan.ziele.length > 0; } else { e.lava = alt ? alt.lava : !!h.lava; e.asche = alt ? alt.asche : !!h.asche; } }
    if (h.nat != null) e.nat = opt.nat(h.nat).id;
    if (h.town != null) { const t = g.towns[h.town]; e.ort = opt.ort(h.town).type; e.ortId = opt.ort(h.town).id; e.herr = t.lord != null ? opt.farbe(t.lord) : null; }
    return e;
  }
  const lavaSpaet = new Map();      // Feld → { lava, asche } wie vorher, bis der Brocken dort einschlägt
  function setzeGelaende(neu) {
    const teile = [], glut = [], ufer = []; let sig = '';
    const proK = {};
    for (const k in g.hex) { const h = g.hex[k]; if (h.fog) { sig += k + 'n;'; proK[k] = ['nebel']; continue; } if (h.t === 'wasser') { sig += k + 'w;'; continue; }
      const e = eigenschaften(h), s = [k, h.t, e.farbe, e.nat, !!h.city, h.town != null, h.fort, h.dist ? 1 : 0, h.spawn != null, h.res ? 1 : 0, e.vulkan ? 'v' + e.heiss : e.lava ? 'l' : e.asche ? 'a' : ''].join('|'); proK[k] = [s, e]; sig += s + ';'; }
    if (sig === fertigK) return; const erst = !fertigK || neu; fertigK = sig;
    for (const k in g.hex) {
      const h = g.hex[k], [x, z] = ORT(h);
      if (proK[k]) {
        const [s, e] = proK[k]; let c = stuecke.get(k); if (!c || c.s !== s) { c = { s, t: h.fog ? nebelfeld(k) : gelaende(k, h, e) }; for (const o of ['matt', 'glanz']) if (c.t[o]) { const p = c.t[o].p; for (let i = 0; i < p.length; i += 3) { p[i] += x; p[i + 2] += z; } } stuecke.set(k, c); }
        if (c.t.matt) teile.push(c.t.matt); if (c.t.glanz) glut.push(c.t.glanz);
      }
      if (!h.fog) { if (h.t === 'wasser') ufer.push([x, z, .97, .035]); else if ([[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]].some(([a, b]) => { const n = g.hex[(h.q + a) + ',' + (h.r + b)]; return !n || (!n.fog && n.t === 'wasser'); })) ufer.push([x, z, .97, .5]); }
    }
    weg(land); land = new T.Group();
    if (teile.length) { const m = new T.Mesh(netz(teile), matt); m.castShadow = m.receiveShadow = true; land.add(m); }
    if (glut.length) land.add(new T.Mesh(netz(glut), glanz)); welt.add(land);
    // Gischt am Ufer; Wasserfelder bekommen nur eine feine Linie
    weg(gischt); const p = [], d = [];
    for (const [x, z, a, br] of ufer) for (let i = 0; i < 6; i++) { const A = ECKE[i], B = ECKE[i + 1], o = a + (br < .1 ? -br : br), y = br < .1 ? .012 : .008;
      for (const [E, R, v] of [[A, a, 0], [B, a, 0], [B, o, 1], [A, a, 0], [B, o, 1], [A, o, 1]]) { p.push(x + E[0] * R, y, z + E[1] * R); d.push(br < .1 ? .02 + v * .13 : v); } }
    const gg = new T.BufferGeometry(); gg.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3)); gg.setAttribute('d', new T.BufferAttribute(new Float32Array(d), 1)); gischt = new T.Mesh(gg, gischtMat); gischt.renderOrder = 1; welt.add(gischt);
    setzeNebel(erst);
  }

  // Nebel: Wolkenballen auf jedem unentdeckten Feld; beim Aufdecken ziehen sie ab
  const wolkeForm = new T.IcosahedronGeometry(1, 2), wolkeMat = new T.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec3 n,s;varying vec3 f;void main(){f=instanceColor;vec4 p=instanceMatrix*vec4(position,1.);n=normalize(position);vec4 w=modelMatrix*p;s=normalize(cameraPosition-w.xyz);gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: 'varying vec3 n,s,f;void main(){float r=abs(dot(normalize(n),normalize(s)));float l=dot(normalize(n),normalize(vec3(-.55,.8,-.2)))*.5+.5;gl_FragColor=vec4(mix(vec3(.42,.57,.63),f,l*l),smoothstep(.15,1.,r)*.85);}' });
  function setzeNebel(erst) {
    const alt = new Map(nebelTeile.map(t => [t.k, t.t])), neu = [], M = new T.Matrix4();
    const zieht = [];
    for (const k in g.hex) { const h = g.hex[k], [x, z] = ORT(h), w = wuerfel(k + 'n');
      const ballen = () => [[0, 0, .6], [-.52, .26, .5], [.5, .32, .48], [.05, -.55, .52], [.5, -.3, .44], [-.5, -.34, .44], [0, .6, .46]].map(([a, b, s]) => ({ k, x: x + a + (w() - .5) * .2, z: z + b + (w() - .5) * .2, y: .26 + w() * .16, s: s * (.95 + w() * .3), f: w(), t: 0 }));
      if (h.fog) neu.push(...ballen()); else if (!erst && alt.has(k)) zieht.push(...ballen()); }
    nebelTeile = neu; if (nebel) { welt.remove(nebel); nebel.dispose(); nebel = null; }
    const alle = neu.concat(zieht); if (!alle.length) return;
    nebel = new T.InstancedMesh(wolkeForm, wolkeMat, alle.length); nebel.userData.geteilt = true; nebel.renderOrder = 3; nebel.frustumCulled = false; const hell = new T.Color().setRGB(.74, .84, .87), dkl = new T.Color().setRGB(.52, .66, .71);
    alle.forEach((t, i) => nebel.setColorAt(i, dkl.clone().lerp(hell, t.f))); const inst = nebel; let ab = zieht.length ? 0 : 1;
    inst.userData.setz = zeit => { alle.forEach((t, i) => { const v = i >= neu.length ? ab : 0, s = t.s * (1 - v) + 1e-4, b = Math.sin(zeit * .5 + t.f * 9) * .035; M.makeScale(s, s * .5, s); M.setPosition(t.x + b + v * (t.f - .5) * 3, t.y + b * .7 + v * 1.4, t.z); inst.setMatrixAt(i, M); }); inst.instanceMatrix.needsUpdate = true; };
    inst.userData.setz(uhr.value); welt.add(inst); if (zieht.length) bewege(1100, v => { ab = sanft(v); inst.userData.setz(uhr.value); });
  }

  // Der Krone nach: jedes Bruchstück liegt auf einem Feld, reitet auf einer Figur oder schwebt über der Hauptstadt
  let kronen = [];
  function setzeKronen(neu) {
    const T2 = g.krone ? g.krone.teile : [], je = {}; if (neu || kronen.length !== T2.length) { for (const c of kronen) weg(c.q); kronen = T2.map(() => ({ s: '', q: null })); }
    T2.forEach((t, i) => {
      const c = kronen[i], h = g.hex[t.k], fig = t.tr ? figuren.get((t.tr[1] === 'arm' ? 'a' : 'c') + t.tr[0] + '.' + t.tr[2]) : null; let ort = null, s = '', gr = 1.25;
      if (t.heim != null) { const kk = Object.keys(g.hex).find(k => g.hex[k].city && g.hex[k].city.cap && g.hex[k].city.o === t.heim), n = T2.filter(x => x.heim === t.heim).length, j = je[t.heim] = (je[t.heim] || 0) + 1; if (kk) { const [x, z] = ORT(g.hex[kk]); ort = [x + (j - 1 - (n - 1) / 2) * .46, HOEHE[g.hex[kk].t] + 1.3, z + .1]; s = 'h' + ort; gr = .95; } }
      else if (fig) { ort = [0, .82, 0]; s = 't' + t.tr.join('.'); gr = .95; }
      else if (!h.fog) { const [x, z] = ORT(h), m = je[t.k] = (je[t.k] || 0) + 1; ort = [x + (m - 1) * .4, HOEHE[h.t] + GIPFEL[h.t] * .55 + .5, z + .1]; s = 'f' + t.k + m; }
      if (c.s === s && c.q && (!fig || c.q.parent === fig.q)) return;
      const war = c.q && c.q.parent && c.q.parent.parent ? c.q.getWorldPosition(new T.Vector3()) : null; weg(c.q); c.q = null; c.s = s; if (!ort) return;
      const b = new Bau(); kronenstueck(b); const o = gruppe(b.fertig()), sp = new T.Sprite(schein('#a86bff')); sp.scale.set(1.15, 1.15, 1); sp.position.y = .12; sp.userData.geteilt = true; sp.renderOrder = 1; o.add(sp);
      if (!fig) { const g2 = new Bau(); if (t.heim == null) { g2.leucht(() => g2.rund(.24, .24, .012, 16, '#a86bff').rund(.17, .17, .014, 16, '#f3e6ff')); const [x, z] = ORT(h), boden2 = gruppe(g2.fertig()); boden2.position.set(ort[0], HOEHE[h.t], ort[2]); const q = new T.Group(); q.add(o, boden2); marke(q, schild('v-bruch', '#081c23', '#ffc83d', '#a86bff'), ort[0], HOEHE[h.t] + .16, ort[2] + .5, .42); welt.add(q); c.q = q; } else { const q = new T.Group(); q.add(o); welt.add(q); c.q = q; } }
      else { fig.q.add(o); c.q = o; }
      o.position.set(...ort); const f = i * 1.9 % TAU, ruhe = () => { o.userData.schwebt = { y: ort[1], gr: fig ? gr * .72 : gr, f }; schweber.add(o); };
      if (neu || !war && !fig) { ruhe(); return; }
      o.scale.setScalar(.01);
      if (fig || !war) bewege(420, v => { o.scale.setScalar(Math.max(.01, gr * .72 * feder(v))); if (v >= 1) ruhe(); }, 480);      // erst ankommen, dann aufheben
      else bewege(850, v => { const t2 = sanft(v); o.position.set(war.x + (ort[0] - war.x) * t2, war.y + (ort[1] - war.y) * t2 + Math.sin(v * Math.PI) * .8, war.z + (ort[2] - war.z) * t2); o.rotation.y = v * 9; o.scale.setScalar(gr); if (v >= 1) ruhe(); }, t.heim != null ? 420 : 0);
    });
  }
  // Glühende Felder: Risse und ein pulsierender Rand sagen, wo die Lava als Nächstes einschlägt
  let glut = null, glutSig = ''; const glutMat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  function setzeGlut() {
    const ks = g.vulkan ? g.vulkan.ziele : [], sig = ks.join(' '); if (sig === glutSig && (glut || !ks.length)) return; glutSig = sig; weg(glut); glut = null; if (!ks.length) return;
    const p = [], c = [], dr = (l, f) => { for (const [x, y, z, a] of l) { p.push(x, y, z); c.push(...f, a); } }, rot = rgb('#ff2410'), gelb = rgb('#ffc24a');
    for (const k of ks) { const h = g.hex[k], [x, z] = ORT(h), y = hoch(h) + .02, w = wuerfel(k + 'g');
      for (let i = 0; i < 6; i++) { const A = ECKE[i], B = ECKE[i + 1], e = (E, r, al, d = 0) => [x + E[0] * r, y + d, z + E[1] * r, al];
        dr([[x, y, z, .45], e(B, .7, .62), e(A, .7, .62)], rot); dr([e(A, .7, .5), e(B, .7, .5), e(B, .93, 1), e(A, .7, .5), e(B, .93, 1), e(A, .93, 1)], rot);
        dr([e(A, .84, 1, .006), e(B, .84, 1, .006), e(B, .9, 1, .006), e(A, .84, 1, .006), e(B, .9, 1, .006), e(A, .9, 1, .006)], gelb);
        dr([e(A, .93, .7), e(B, .93, .7), e(B, .93, 0, .42), e(A, .93, .7), e(B, .93, 0, .42), e(A, .93, 0, .42)], rot);
        const a = (i + w() * .7) / 6 * TAU; let r = .08, q = a; for (let j = 0; j < 3; j++) { const r2 = r + .2 + w() * .06, q2 = q + (w() - .5) * .7, br = .035 - j * .008, X = (rr, qq, d) => [x + Math.cos(qq) * rr - Math.sin(qq) * d, y + .012, z + Math.sin(qq) * rr + Math.cos(qq) * d, 1]; dr([X(r, q, br), X(r, q, -br), X(r2, q2, 0)], gelb); r = r2 - .03; q = q2; } } }
    const q = new T.BufferGeometry(); q.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3)); q.setAttribute('color', new T.BufferAttribute(new Float32Array(c), 4)); glut = new T.Mesh(q, glutMat); glut.renderOrder = 2; const m = new T.Group(); m.add(glut); welt.add(m); glut = m;
    for (const k of ks) { const h = g.hex[k], [x, z] = ORT(h); marke(m, schild('v-lava', '#081c23', '#ff5a2b', '#ff5a2b'), x, hoch(h) + .16, z + .62, .4); }
  }

  function setzeBauten(neu) {
    const da = new Set();
    for (const k in g.hex) {
      const h = g.hex[k]; if (h.fog) continue;
      if (besitz(h) == null && !h.city && h.town == null && !h.fort && h.spawn == null && !h.res && h.nat == null) continue;
      const e = eigenschaften(h), s = JSON.stringify([h.owner, h.rf, h.city, h.town, h.fort, h.dist, h.res, h.spawn != null, e]); da.add(k);
      const c = stueck.get(k); if (c && c.s === s) continue;
      const was = tat.get(k) || [], hat = (...a) => was.find(t => a.includes(t.art)), sig = JSON.stringify([h.owner, h.city, h.town, h.fort, h.dist, h.spawn != null, e.herr]);      // sig: ohne Grenzen und Wall, die wechseln still
      const q = gruppe(bauwerk(h, e)), [x, z] = ORT(h), H = HOEHE[h.t]; q.position.set(x, H, z);
      let wall = null, wunder = null;
      if (h.rf && e.farbe) q.add(wall = gruppe(wallbau(e)));
      if (h.city && WUNDER[h.city.w]) q.add(wunder = gruppe(wunderbau(h.city.w)));
      if (h.res) rohstoff(q, h.res, .02, GIPFEL[h.t] * .55 + .42, .34, 1.2, true);
      if (h.nat != null) rohstoff(q, opt.nat(h.nat).res, 0, .62, .6, 1.15, true);
      if (h.town != null && e.herr) marke(q, schild('i-' + e.ort, '#eef4ef', '#081c23', e.herr || '#081c23'), 0, .14, .7, .44);
      if (h.dist) marke(q, schild('i-' + h.dist, e.farbe, opt.tinte(h.owner), '#081c23'), 0, .66, 0, .4);
      const sinkt = hat('einsturz', 'lager', 'erobert'), warte = Math.max(0, ...was.filter(t => t.art !== 'res' && t.art !== 'bruch').map(t => t.warte));
      stueck.set(k, { s, sig, q }); welt.add(q);
      if (neu) { if (c) weg(c.q); continue; }
      const nurWunder = c && wunder && hat('wunder'), nurWall = c && wall && hat('fest'), offen = !c && tat.size && !was.length;      // offen: eben aus dem Nebel aufgetaucht
      if (c && (warte || sinkt)) abgang(c.q, warte, sinkt); else if (c) weg(c.q);
      if (nurWunder) { wunder.scale.setScalar(.01); bewege(1200, v => { const t = sanft(v); wunder.scale.set(.7 + .3 * t, Math.max(.01, t), .7 + .3 * t); wunder.rotation.y = 0; wunder.position.x = v < 1 ? Math.sin(v * 60) * .012 * (1 - v) : 0; }, warte); if (warte) spaeter(q, warte); }
      else if (nurWall) bewege(480, v => wall.scale.set(1, Math.max(.01, feder(v)), 1), warte);
      else if (!c || c.sig !== sig) bewege(hat('stadt') ? 650 : 480, v => { q.visible = v > 0 || !(warte || sinkt); const w = feder(v); q.scale.set(.6 + .4 * w, Math.max(.01, w), .6 + .4 * w); }, offen ? zufall(200, 650) : warte + (sinkt ? 300 : 0));
      else if (warte) spaeter(q, warte);
    }
    for (const [k, c] of stueck) if (!da.has(k)) { const t = (tat.get(k) || []).find(q => q.art === 'einsturz' || q.art === 'lager'); if (neu || !t) weg(c.q); else abgang(c.q, t.warte, true); stueck.delete(k); }
  }
  const spaeter = (q, ms) => bewege(1, v => { q.visible = v > 0; }, ms);
  /** Ein altes Bauwerk bleibt, bis es an der Reihe ist, und verschwindet dann; sinkt: es bebt und stürzt ein. */
  function abgang(q, warte, sinkt) {
    spuk.add(q); const { x, y, z } = q.position;
    bewege(sinkt ? 620 : 1, v => { if (sinkt) { const t = v * v; q.position.set(x + Math.sin(v * 70) * .035 * (1 - v), y - t * .25, z + Math.cos(v * 55) * .03 * (1 - v)); q.rotation.set(Math.sin(v * 9) * .05, 0, t * .16); q.scale.set(1 + t * .1, Math.max(.01, 1 - t), 1 + t * .1); } if (v >= 1) weg(q); }, warte);
  }

  function setzeFiguren(neu) {
    const soll = new Map(), je = {};
    const leg = (id, art, f, k, stil) => { if (k == null || !g.hex[k] || (g.hex[k].fog && art !== 'armee')) return; (je[k] = je[k] || []).push(id); soll.set(id, { art, f, k, stil }); };
    g.barbs.forEach((b, i) => leg('b' + i, 'pluenderer', '', b.pos));
    g.players.forEach(p => { (p.arm || []).forEach((k, i) => leg('a' + p.id + '.' + i, 'armee', opt.farbe(p.id), k, opt.stil && opt.stil(p.id))); p.car.forEach((k, i) => leg('c' + p.id + '.' + i, 'haendler', opt.farbe(p.id), k, opt.stil && opt.stil(p.id))); });
    const alle = [...tat.values()].flat(), wegen = (art, id) => alle.find(t => t.art === art && t.fig === id), schlag = alle.find(t => t.art === 'kampf');
    const heimat = (f, k) => { const h = g.hex[k]; let b = null, n = 1e9; for (const j in g.hex) { const c = g.hex[j]; if (!c.city || c.fog || opt.farbe(c.city.o) !== f) continue; const d = Math.hypot(...ORT(c).map((v, i) => v - ORT(h)[i])); if (d < n) { n = d; b = c; } } return b && n > .1 ? [ORT(b)[0], HOEHE[b.t] + .1, ORT(b)[1]] : null; };
    const figur = s => { const b = new Bau(); FIGUR[s.art](b, s.f, s.stil); const q = gruppe(b.fertig()); q.scale.setScalar(1.3); return q; };
    const platz = k => { const h = g.hex[k], [x, z] = ORT(h); return [x, HOEHE[h.t] + (h.city || h.town != null || h.fort ? .1 : .03), z]; };
    /** Weg von a nach b, ein Hüpfer je Feld. */
    const gehe = (q, von, zu, t, huepf, hoch) => q.position.set(von[0] + (zu[0] - von[0]) * t, von[1] + (zu[1] - von[1]) * t + Math.abs(Math.sin(t * huepf * Math.PI)) * hoch, von[2] + (zu[2] - von[2]) * t);
    /** Vorstoß auf Feld k und wieder zurück. */
    const stoss = (q, von, k, danach) => { const zu = platz(k), z = [0, 1, 2].map(i => von[i] + (zu[i] - von[i]) * .62); bewege(560, v => { const t = v < .4 ? Math.pow(v / .4, 2) : 1 - sanft((v - .4) / .6); gehe(q, von, z, t, 1, .3); if (v >= 1 && danach) danach(); }); };
    /** Besiegt: kippt um und versinkt. */
    const falle = (q, warte = 0) => { const y = q.position.y; bewege(520, v => { const t = v * v; q.rotation.z = -1.5 * Math.min(1, v * 1.7); q.position.y = y + Math.sin(Math.min(1, v * 1.7) * Math.PI) * .25 - t * .25; q.scale.setScalar(Math.max(.01, 1.3 * (1 - t * t))); if (v >= 1) weg(q); }, warte); };
    /** Händler am Ziel: hinlaufen, abladen, verschwinden. */
    const liefere = (q, von, k) => { const zu = platz(k), n = Math.max(1, Math.round(Math.hypot(zu[0] - von[0], zu[2] - von[2]) / W3)); bewege(450, v => gehe(q, von, zu, sanft(v), n, .45)); bewege(300, v => { if (v > 0) q.scale.setScalar(Math.max(.01, 1.3 * (1 - v))); if (v >= 1) weg(q); }, 520); };
    for (const [id, f] of figuren) if (!soll.has(id)) {
      figuren.delete(id); const q = f.q; if (neu) { weg(q); continue; } spuk.add(q); f.lauf = (f.lauf || 0) + 1; const t = wegen('handel', id), a = wegen('kampf', id);
      if (t) liefere(q, q.position.toArray(), t.k); else if (a) stoss(q, q.position.toArray(), a.k, () => falle(q)); else falle(q, schlag && schlag.k === f.k ? 230 : id[0] === 'b' || !alle.length ? 0 : 330);
    }
    for (const t of alle) if (t.art === 'handel' && t.von == null && !neu && !soll.has(t.fig)) { const f = opt.farbe(t.pid), von = heimat(f, t.k); if (von) { const q = figur({ art: 'haendler', f, stil: opt.stil && opt.stil(t.pid) }); q.position.set(...von); spuk.add(q); liefere(q, von, t.k); } }      // direkt aus dem Lager zum Markt
    for (const [id, s] of soll) {
      const h = g.hex[s.k], [x, z] = ORT(h), n = je[s.k], i = n.indexOf(id), bebaut = h.city || h.town != null || h.fort || h.nat != null || h.dist || h.spawn != null;
      const m = n.length === 1 && !bebaut ? { huegel: [.3, .56], berg: [.04, .58], wald: [0, .3] }[h.t] || [0, .12] : [[.42, .5], [-.42, .5], [0, .62], [.66, .08], [-.66, .08], [.36, -.5], [-.36, -.5]][i % 7];
      const zu = [x + m[0], HOEHE[h.t] + (h.t === 'feld' && n.length === 1 && !bebaut ? .11 : 0), z + m[1]];
      let f = figuren.get(id);
      if (f && (f.art !== s.art || f.f !== s.f)) { weg(f.q); f = null; }
      if (!f) {      // Neue Figuren kommen aus der nächsten eigenen Stadt, Plünderer aus dem Boden
        const q = figur(s), von = !neu && s.f ? heimat(s.f, s.k) : null; q.position.set(...(von || zu)); welt.add(q); f = { q, art: s.art, f: s.f, k: s.k, zu: von || zu }; figuren.set(id, f);
        if (!neu) bewege(380, v => q.scale.setScalar(Math.max(.01, 1.3 * feder(v)))); if (!von) continue;
      }
      const vor = !neu && (wegen('anprall', id) || (wegen('kampf', id) || {}).zurueck && wegen('kampf', id));
      if (f.zu.every((v, j) => Math.abs(v - zu[j]) < 1e-3)) { if (vor) { f.lauf = (f.lauf || 0) + 1; f.q.position.set(...zu); stoss(f.q, zu, vor.k); } continue; }
      const von = f.q.position.toArray(), q = f.q; f.zu = zu; f.k = s.k; f.lauf = (f.lauf || 0) + 1; const lauf = f.lauf, weit = Math.hypot(zu[0] - von[0], zu[2] - von[2]);
      if (neu) { q.position.set(...zu); continue; }
      const huepf = Math.max(1, Math.round(weit / W3));
      bewege(klemm(weit * 300, 260, 1100), v => { if (f.lauf === lauf) gehe(q, von, zu, sanft(v), huepf, weit > .9 ? .55 : .1); });
    }
  }

  // Markierte Felder: leuchtende Fläche mit Lichtwand am Rand
  const MARKE = { ziel: '#ffc83d', angriff: '#ff3b3b', nebel: '#dff6ff', vorschau: '#ffffff' }, markMat = { ...MARKE }, randMat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false, fog: false });
  for (const a in markMat) markMat[a] = new T.MeshBasicMaterial({ color: markMat[a], vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false, fog: false });
  let vorher = [];      // Liste: nur angedeutet; Map wie opt.felder: voll markiert, solange eine Karte über das Brett gezogen wird
  function setzeMarken() {
    marken.forEach(weg); marken = []; const je = vorher.length ? { vorschau: vorher } : {}, felder = vorher.size ? vorher : opt.felder;
    for (const [k, a] of felder) (je[a] = je[a] || []).push(k);
    const lege = (p, c, mat, ord) => { const q = new T.BufferGeometry(); q.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3)); q.setAttribute('color', new T.BufferAttribute(new Float32Array(c), 4)); const m = new T.Mesh(q, mat); m.renderOrder = ord; welt.add(m); marken.push(m); };
    // Was nicht zur Wahl steht, tritt zurück
    if (felder.size && !vorher.length) { const p = [], c = []; for (const k in g.hex) { const h = g.hex[k]; if (h.fog || felder.has(k)) continue; const [x, z] = ORT(h), y = hoch(h) + .026; for (let i = 0; i < 6; i++) for (const E of [[0, 0], ECKE[i + 1], ECKE[i]]) { p.push(x + E[0], y, z + E[1]); c.push(.02, .07, .1, .34); } } lege(p, c, randMat, 1); }
    for (const a in je) {
      const p = [], c = [], rp = [], rc = [], hell = rgb(MARKE[a]), v = (x, y, z, al) => { p.push(x, y, z); c.push(1, 1, 1, al); };
      for (const k of je[a]) { const h = g.hex[k], [x, z] = ORT(h), y = hoch(h) + (h.fog ? .34 : .04), H = .5;
        const band = (A, B, r0, r1, yy, f, al = 1) => { for (const [E, r] of [[A, r0], [B, r0], [B, r1], [A, r0], [B, r1], [A, r1]]) { rp.push(x + E[0] * r, yy, z + E[1] * r); rc.push(...f, al); } };
        for (let i = 0; i < 6; i++) { const A = ECKE[i], B = ECKE[i + 1], R = .95, q = .74;
          band(A, B, .66, .98, y, [.012, .02, .026], .92); band(A, B, q, .9, y + .008, hell); band(A, B, .7, q, y + .008, [1, 1, 1]);      // dunkle Kontur, kräftige Farbe, weißer Innenrand: hebt sich von jedem Gelände ab
          v(x, y, z, .3); v(x + B[0] * .66, y, z + B[1] * .66, .55); v(x + A[0] * .66, y, z + A[1] * .66, .55);
          for (const [E, up] of [[A, 0], [B, 0], [B, 1], [A, 0], [B, 1], [A, 1]]) v(x + E[0] * R, y + up * H, z + E[1] * R, up ? 0 : .85); } }
      lege(rp, rc, randMat, 4); lege(p, c, markMat[a], 5);      // über den Nebelwolken
    }
    weg(auswahl); auswahl = null;
    if (opt.wahl != null && g.hex[opt.wahl]) { const f = [...figuren.values()].find(q => q.k === opt.wahl && q.f === opt.wahlFarbe && q.art === opt.wahlArt), b = new Bau(); b.leucht(() => { for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; b.kasten(.17, .035, .05, '#ffffff', Math.cos(a) * .38, 0, Math.sin(a) * .38, -a + Math.PI / 2); } b.bei(0, .98, 0, 0, 1, () => b.setz(form('r0.000/4', () => new T.CylinderGeometry(0, 1, 1, 4).translate(0, .5, 0)), '#ffffff', 0, .2, 0, .1, .2, .1, Math.PI)); }); auswahl = gruppe(b.fertig()); auswahl.userData.f = f; const [x, z] = ORT(g.hex[opt.wahl]); auswahl.position.set(x, HOEHE[g.hex[opt.wahl].t] + .02, z); welt.add(auswahl); }
  }
  // Plünderer ziehen: Ein dunkler Schleier wird als letztes Durchsichtiges gezeichnet, nur die Plünderer kommen danach und bleiben hell.
  // Dafür tragen ihre Teile solange durchsichtige Zwillinge der Materialien. Der Zwilling des Leuchtmaterials pulsiert: Sockelrand und Augen glühen auf.
  let spot = false, spotVon = 0, spotZu = 0, spotT0 = 0;
  const SPOT_MS = 450, schleierForm = new T.BufferGeometry(), zwillinge = new Map();
  schleierForm.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));      // Fläche über das ganze Bild, unabhängig von der Kamera
  const schleierMat = new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { a: { value: 0 } }, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform float a;void main(){gl_FragColor=vec4(.008,.07,.1,a);}' });
  const schleier = new T.Mesh(schleierForm, schleierMat); schleier.frustumCulled = false; schleier.renderOrder = 10; schleier.visible = false; schleier.raycast = () => {}; szene.add(schleier);
  const zwilling = m => { if (!zwillinge.has(m)) { const z = m.clone(); z.transparent = true; z.depthWrite = true; z.onBeforeCompile = m.onBeforeCompile; z.customProgramCacheKey = () => 'zw' + m.uuid; zwillinge.set(m, z); } return zwillinge.get(m); };
  /** an: Plünderer über den Schleier heben; aus: alles zurück. */
  function hebe(q, an) {
    q.traverse(x => { if (!x.isMesh) return; if (an) { if (!x.userData.orig) { x.userData.orig = x.material; x.material = zwilling(x.material); } x.renderOrder = 20; } else if (x.userData.orig) { x.material = x.userData.orig; delete x.userData.orig; x.renderOrder = 0; } });
  }
  const spotWert = () => spotVon + (spotZu - spotVon) * (ruhig() ? 1 : sanft(klemm((performance.now() - spotT0) / SPOT_MS, 0, 1)));
  function scheinwerfer(an) { spotVon = spot ? spotWert() : 0; spotZu = an ? 1 : 0; spotT0 = performance.now(); if (an) spot = true; anstoss(); }
  /** Vor jedem Bild. Rückgabe: weiterzeichnen, solange der Sockel pulsiert. */
  function spotStellen(z) {
    if (!spot) return false;
    const s = spotWert();
    if (s < .004 && spotZu === 0) { for (const [id, f] of figuren) if (id[0] === 'b') hebe(f.q, false); schleier.visible = false; spot = false; return false; }
    for (const [id, f] of figuren) if (id[0] === 'b') hebe(f.q, true);
    const p = s * (ruhig() ? .7 : .5 + .5 * Math.sin(z * 5)), w = 1 + .9 * p;      // das Rot (#ff5252) wird heller, fast weißglühend
    zwilling(glanz).color.setRGB(1, w, w);
    schleier.visible = true; schleierMat.uniforms.a.value = .5 * s;
    return true;
  }
  const zb = new Bau(); ringBand(zb, .9, .97, 0, '#ffffff'); zeiger = gruppe(zb.fertig()); zeiger.visible = false; szene.add(zeiger);

  /** o: farbe(pid), tinte(pid), nat(i), ort(i), felder: Map Feld → 'ziel' | 'angriff' | 'nebel', wahl: Feld, wahlFarbe, wahlArt, taten: was seit dem letzten Mal geschah (bewegung.js), knapp: ohne Rohstoffflug */
  let zuletzt = 0;      // im schnellen Zeitraffer bleibt keine Zeit für Effekte
  function update(spiel, o) {
    const neu = !g || spiel.R !== g.R || Object.keys(spiel.hex).length !== Object.keys(g.hex).length || anders(spiel);
    g = spiel; opt = o; vorher = []; tat = new Map(); const taten = neu ? [] : o.taten || [];
    for (const t of taten) { if (!tat.has(t.k)) tat.set(t.k, []); tat.get(t.k).push(t); }
    lavaSpaet.clear();
    if (!neu && !ruhig() && !(o.knapp && !ambient.an)) for (const t of taten) if (t.art === 'lava' || t.art === 'asche') { lavaSpaet.set(t.k, { lava: t.art === 'asche', asche: !!t.war }); dann(t.warte + (t.art === 'lava' ? WURF : 60), () => { if (lavaSpaet.delete(t.k)) setzeGelaende(false); }); }
    if (neu) { kronen.forEach(c => weg(c.q)); kronen = []; lavaSpaet.clear(); stuecke.clear(); fertigK = ''; for (const c of stueck.values()) weg(c.q); stueck.clear(); for (const f of figuren.values()) weg(f.q); figuren.clear(); laeuft = []; brocken = []; while (spuk.children.length) weg(spuk.children[0]); grund(); }
    setzeGelaende(neu); setzeBauten(neu); setzeFiguren(neu); setzeKronen(neu); setzeGlut(); setzeMarken(); setzeLohn(); const jetzt = performance.now(); if (!ruhig() && !(o.knapp && !ambient.an) && !(o.knapp && jetzt - zuletzt < 160)) for (const t of taten) zeige(t); zuletzt = jetzt; schatten = true; anstoss();
  }
  /** Andere Insel? Gelände ändert sich in einer Partie nie. */
  function anders(s) { for (const k in s.hex) if (!g.hex[k] || g.hex[k].t !== s.hex[k].t) return true; return false; }
  let radius = 10;
  function grund() { radius = 4; for (const k in g.hex) { const [x, z] = ORT(g.hex[k]); radius = Math.max(radius, Math.hypot(x, z) + 1); }
    sonne.position.set(-radius * .85, radius * 1.1, radius * .35); const s = sonne.shadow, c = s.camera; s.mapSize.set(2048, 2048); s.bias = -.0006; s.normalBias = .03; c.left = c.bottom = -radius; c.right = c.top = radius; c.near = .1; c.far = radius * 3.4; c.updateProjectionMatrix(); sonne.castShadow = true; }

  // ---------- Kamera ----------
  const ist = { x: 0, z: 0, d: 24, w: 0, n: .9 }, soll = { ...ist }; let nutzer = false, breite = 1, hoehe = 1, kreist = false;
  const grenzen = () => { soll.d = klemm(soll.d, 4.5, radius * 5); soll.n = klemm(soll.n, .42, 1.5); const l = Math.hypot(soll.x, soll.z), m = radius * .95; if (l > m) { soll.x *= m / l; soll.z *= m / l; } };
  function stell(s) { const c = Math.cos(s.n) * s.d; kam.position.set(s.x + Math.sin(s.w) * c, Math.sin(s.n) * s.d, s.z + Math.cos(s.w) * c); kam.lookAt(s.x, .2, s.z); kam.updateMatrixWorld(); szene.fog.near = s.d + radius * .8; szene.fog.far = s.d * 1.4 + radius * 3.2; }
  const ndc = new T.Vector2(), strahl = new T.Raycaster();
  function ziel(px, py) { ndc.set(px / breite * 2 - 1, 1 - py / hoehe * 2); strahl.setFromCamera(ndc, kam); return strahl.ray; }
  function boden(px, py, s) { stell(s); const { origin: o, direction: d } = ziel(px, py); const t = d.y < -.05 ? (.25 - o.y) / d.y : 60; return [o.x + d.x * t, o.z + d.z * t]; }
  /** Welches Feld liegt unter dem Punkt? Läuft den Sehstrahl ab und beachtet, dass Berge und Städte hochragen. */
  function feldBei(px, py) {
    if (!g) return null; stell(ist); const { origin: o, direction: d } = ziel(px, py); if (d.y > -.02) return null;
    for (let y = 1.7; y >= 0; y -= .03) { const t = (y - o.y) / d.y, x = o.x + d.x * t, z = o.z + d.z * t, r2 = z / 1.5, q2 = x / W3 - r2 / 2; let q = Math.round(q2), r = Math.round(r2), s = Math.round(-q2 - r2); const a = Math.abs(q - q2), b = Math.abs(r - r2), c = Math.abs(s + q2 + r2); if (a > b && a > c) q = -r - s; else if (b > c) r = -q - s;
      const k = (q + 0) + ',' + (r + 0), h = g.hex[k]; if (!h) continue; const [hx, hz] = ORT(h), ab = Math.hypot(x - hx, z - hz); let top = hoch(h); const auf = h.fog ? .35 : h.city || h.fort || h.nat != null || g.vulkan && g.vulkan.k === k ? 1 : h.town != null ? .8 : h.dist ? .5 : [...figuren.values()].some(f => f.k === k) ? .7 : GIPFEL[h.t]; top += auf * klemm(1.15 - ab / .75, 0, 1); if (y <= top) return k; }
    return null;
  }
  function lage(k) { const h = g && g.hex[k]; if (!h) return null; stell(ist); const [x, z] = ORT(h), v = new T.Vector3(x, hoch(h), z).project(kam); return { x: (v.x + 1) / 2 * breite, y: (1 - v.y) / 2 * hoehe }; }
  /** So viele Bildpunkte am unteren Rand liegen unter Knöpfen; Ausschnitte rücken darüber. */
  const verdeckt = () => klemm(haken.unten ? haken.unten() : 0, 0, hoehe * .45);
  function fit(sofort) {
    if (!g || breite < 2) return; const pk = []; for (const k in g.hex) { const h = g.hex[k]; if (h.fog) continue; const [x, z] = ORT(h); for (let i = 0; i < 6; i++) pk.push(new T.Vector3(x + ECKE[i][0] * (g.x ? 1.5 : 1.1), .2, z + ECKE[i][1] * (g.x ? 1.5 : 1.1))); }
    const unten = verdeckt(), s = { x: 0, z: 0, d: radius * 3, w: 0, n: breite < hoehe * 1.05 ? 1.1 : .95 }, v = new T.Vector3();
    for (let i = 0; i < 8; i++) { stell(s); let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const p of pk) { v.copy(p).project(kam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      const [ax, az] = boden((x0 + x1 + 2) / 4 * breite, (2 - y0 - y1) / 4 * hoehe, s), [bx, bz] = boden(breite / 2, (hoehe - unten) / 2, s); s.x += ax - bx; s.z += az - bz; s.d *= klemm(Math.max(x1 - x0, (y1 - y0) * hoehe / (hoehe - unten)) / 1.93, .5, 1.8); }
    if (kreist) { s.n = .62; s.d *= .92; }
    s.w = kreist ? soll.w : Math.round(soll.w / TAU) * TAU; Object.assign(soll, s); grenzen(); nutzer = false; if (sofort || ruhig() || !ambient.an) Object.assign(ist, soll); anstoss();
  }
  function zoom(f, px = breite / 2, py = hoehe / 2) { const a = boden(px, py, soll); soll.d /= f; grenzen(); const b = boden(px, py, soll); soll.x += a[0] - b[0]; soll.z += a[1] - b[1]; grenzen(); nutzer = true; anstoss(); }
  /** Hinter dem Hauptmenü: flacherer Blick, und die Insel dreht sich langsam. */
  function buehne(an) { if (kreist === an) return; kreist = an; nutzer = false; fit(true); }
  /** Verschiebt die Sicht aus Blickrichtung des Betrachters: x nach rechts, y nach hinten, als Anteil der Entfernung. */
  /** Rückt ein Feld in die Mitte des Bildes. */
  /** Rückt Feld k in die Mitte oder an die Bildstelle px, py; mit r zoomt sie heran, bis rundum r Felder im Bild sind. Rückgabe: das Ziel, siehe steht(). */
  function zuFeld(k, px, py, r) { const h = g && g.hex[k]; if (!h) return null; [soll.x, soll.z] = ORT(h);
    if (r != null) { const t = Math.tan(kam.fov * Math.PI / 360), m = (r + .6) * W3; soll.d = Math.min(soll.d, Math.max(m / (t * Math.min(1, breite / hoehe)), m * Math.sin(soll.n) / t)); grenzen(); }
    if (px != null) { const a = boden(px, py, soll), m = boden(breite / 2, hoehe / 2, soll); soll.x += m[0] - a[0]; soll.z += m[1] - a[1]; }
    grenzen(); nutzer = true; if (ruhig()) Object.assign(ist, soll); anstoss(); return { ...soll }; }
  /** Fährt weich zu einem Punkt und zeigt rundum r Felder. Zoomt nur heran, nie weiter hinaus als weit. Rückgabe: das Ziel, siehe steht(). */
  function nah(x, z, r, weit = false) {
    const unten = verdeckt(), t = Math.tan(kam.fov * Math.PI / 360), m = (r + .6) * W3, d = Math.min(hoehe * W3 / (76 * t), Math.max(m / (t * Math.min(1, breite / hoehe)), m * Math.sin(soll.n) / t * hoehe / (hoehe - unten)));      // ein Feld bleibt groß genug zum Tippen
    soll.x = x; soll.z = z; soll.d = weit ? d : Math.min(soll.d, d); if (unten) { const a = boden(breite / 2, (hoehe - unten) / 2, soll), b = boden(breite / 2, hoehe / 2, soll); soll.x += b[0] - a[0]; soll.z += b[1] - a[1]; } grenzen(); nutzer = true; if (ruhig()) Object.assign(ist, soll); anstoss(); return { ...soll };
  }
  const steht = s => Object.keys(s).every(a => Math.abs(s[a] - soll[a]) < 1e-6);
  function schiebe(x, y) { const c = Math.cos(soll.w), s = Math.sin(soll.w), d = soll.d; soll.x += (x * c - y * s) * d; soll.z += (-x * s - y * c) * d; grenzen(); nutzer = true; anstoss(); }
  function dreh(w, n = 0) { soll.w += w; soll.n += n; grenzen(); nutzer = true; anstoss(); }

  // ---------- Zeiger ----------
  const pt = new Map(); let zug = null, bewegt = false, zwei = null, halt = 0, tippt = null;
  const wo = e => { const b = el.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const paar = () => { const [a, b] = [...pt.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, w: Math.atan2(b[1] - a[1], b[0] - a[0]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('pointerdown', e => { try { el.setPointerCapture(e.pointerId); } catch (_) {} const p = wo(e); pt.set(e.pointerId, p); schwebe(null); tippt = null;
    if (pt.size === 1) { bewegt = false; zug = { s: p, l: p, dreh: e.button === 2 || e.button === 1 || e.shiftKey, k: e.button ? null : feldBei(...p) };
      if (e.pointerType === 'touch' && zug.k) { const k = zug.k; halt = setTimeout(() => { if (!bewegt && pt.size === 1) { bewegt = true; schwebe(k, e); } }, 420); } } else if (pt.size === 2) { bewegt = true; zwei = paar(); } });
  el.addEventListener('pointermove', e => { const p = wo(e);
    if (!pt.has(e.pointerId)) { if (e.pointerType === 'mouse') schwebe(feldBei(...p), e); return; }
    pt.set(e.pointerId, p);
    if (pt.size === 1 && zug) { if (!bewegt && Math.hypot(p[0] - zug.s[0], p[1] - zug.s[1]) < 7) return; if (!bewegt) { clearTimeout(halt); schwebe(null); } bewegt = true;
      if (zug.dreh) dreh(-(p[0] - zug.l[0]) * .007, (p[1] - zug.l[1]) * .005); else { const a = boden(...zug.l, soll), b = boden(...p, soll); soll.x += a[0] - b[0]; soll.z += a[1] - b[1]; grenzen(); Object.assign(ist, { x: soll.x, z: soll.z }); nutzer = true; anstoss(); } zug.l = p;
    } else if (pt.size === 2 && zwei) { const n = paar(); let w = n.w - zwei.w; if (w > Math.PI) w -= TAU; if (w < -Math.PI) w += TAU; zoom(n.d / zwei.d, n.x, n.y); dreh(w, (n.y - zwei.y) * .005); zwei = n; } });
  const los = e => { if (!pt.has(e.pointerId)) return; clearTimeout(halt); pt.delete(e.pointerId); if (!pt.size) { if (!bewegt && zug && zug.k && e.type === 'pointerup') tippt = zug.k; zug = null; zwei = null; } else if (pt.size === 1) { const p = [...pt.values()][0]; zug = { s: p, l: p, k: null }; zwei = null; bewegt = true; } };
  // Erst beim Klick melden: sonst trifft der nachgereichte Klick am Handy den gerade geöffneten Dialog und schließt ihn wieder
  el.addEventListener('click', () => { const k = tippt; tippt = null; if (k) haken.tippen(k); });
  el.addEventListener('pointerup', los); el.addEventListener('pointercancel', los);
  el.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') schwebe(null); });
  el.addEventListener('wheel', e => { e.preventDefault(); schwebe(null); const p = wo(e); if (e.shiftKey) dreh((e.deltaY || e.deltaX) * .002); else zoom(Math.exp(-klemm(e.deltaY, -120, 120) * .0016), ...p); }, { passive: false });
  function umrande(k) { if (k !== zeigerK) { zeigerK = k; zeiger.visible = !!k; if (k) { const h = g.hex[k], [x, z] = ORT(h); zeiger.position.set(x, hoch(h) + (h.fog ? .36 : .035), z); } anstoss(); } }
  function schwebe(k, e) { umrande(k); if (haken.zeigen) haken.zeigen(k, e || null); }

  // ---------- Zeichnen ----------
  const ambient = { an: !ruhig() }; let lauf = 0, sichtbar = true, letzte = 0, langsam = 0, guete = 0, zeigt = true;
  function groesse() { const b = el.parentElement.getBoundingClientRect(); if (!b.width || !b.height) return; breite = b.width; hoehe = b.height; r.setPixelRatio(guete ? 1 : Math.min(2, devicePixelRatio || 1)); r.setSize(breite, hoehe, false); kam.aspect = breite / hoehe; kam.updateProjectionMatrix(); if (!nutzer) fit(!(haken.weich && haken.weich())); anstoss(); }
  function anstoss() { dreck = true; if (!lauf && zeigt) lauf = requestAnimationFrame(bild); }
  function bild(jetzt) {
    lauf = 0; if (!zeigt || document.hidden) return;
    const dt = Math.min(.1, (jetzt - letzte) / 1000 || .016); let rege = laeuft.length > 0 || brocken.length > 0;
    if (kreist && ambient.an) { soll.w += dt * .045; ist.w += dt * .045; }
    for (const a of ['x', 'z', 'd', 'w', 'n']) { const u = soll[a] - ist[a]; if (Math.abs(u) > 1e-3) { ist[a] += u * (ambient.an ? 1 - Math.exp(-dt * 11) : 1); rege = true; } else ist[a] = soll[a]; }
    if (!rege && !dreck && jetzt - letzte < 30) { lauf = requestAnimationFrame(bild); return; }    // im Ruhezustand reichen rund 30 Bilder pro Sekunde
    // Zu langsam? Erst weniger Bildpunkte, dann nur noch zeichnen, wenn sich etwas ändert
    if (ambient.an && letzte && jetzt - letzte < 1500) { langsam = jetzt - letzte > 75 ? langsam + 1 : Math.max(0, langsam - 1); if (langsam > 14) { langsam = 0; if (!guete) { guete = 1; groesse(); } else { ambient.an = false; Object.assign(ist, soll); } } }
    if (ambient.an) uhr.value += dt; letzte = jetzt; dreck = false;
    if (laeuft.length) { const jt = performance.now(), alt = laeuft; laeuft = [];      // fn darf neue Bewegungen anstoßen
      for (const a of alt) { const v = klemm((jt - a.t0) / a.ms, 0, 1); if (jt >= a.t0) { a.fn(v); if (!a.still && (v >= 1 || (ambient.an && !opt.knapp))) schatten = true; } if (v < 1) laeuft.push(a); } }
    if (brocken.length) fliegen(dt);
    zeichne();
    if (ambient.an || rege || dreck) lauf = requestAnimationFrame(bild);
  }
  function zeichne() {
    const z = uhr.value, puls = ambient.an ? .62 + .38 * Math.sin(z * 4.2) : .85; for (const a in markMat) markMat[a].opacity = .1 + puls * .85; glutMat.opacity = ambient.an ? .62 + .3 * Math.sin(z * 3) : .85;
    const weit = klemm(ist.d / 15, .85, 1.7); for (const s of schilder) { if (!s.parent || !s.parent.parent) schilder.delete(s); else s.scale.set(s.userData.s * weit * s.userData.b, s.userData.s * weit, 1); }
    for (const o of schweber) { if (!o.parent || !o.parent.parent) { schweber.delete(o); continue; } const u = o.userData.schwebt, w = u.gr * klemm(ist.d / 15, .85, 1.6); o.scale.setScalar(w); o.position.y = u.y + (w - .9) * .2 + Math.sin(z * 1.6 + u.f) * .035; o.rotation.y = u.pendel ? Math.sin(z * .8 + u.f) * .7 + ist.w : z * .7 + u.f; }
    if (nebel) nebel.userData.setz(z); if (auswahl) { const f = auswahl.userData.f; if (f) auswahl.position.set(f.q.position.x, f.q.position.y + .02, f.q.position.z); auswahl.rotation.y = z * .9; }
    if (schatten) { r.shadowMap.needsUpdate = true; schatten = false; }
    if (spotStellen(z)) dreck = true;
    stell(ist); r.render(szene, kam);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) anstoss(); });
  if (window.ResizeObserver) new ResizeObserver(groesse).observe(el.parentElement); else addEventListener('resize', groesse);
  el.addEventListener('webglcontextlost', e => { e.preventDefault(); if (haken.verloren) haken.verloren(); }); el.addEventListener('webglcontextrestored', () => { schatten = true; anstoss(); });
  groesse();
  return { update, umrande, scheinwerfer, vorschau(ks) { if (!g || !(ks.length || ks.size || vorher.length || vorher.size)) return; vorher = ks; setzeMarken(); anstoss(); }, fit, zoom, dreh, schiebe, zuFeld, nah, steht, buehne, feldBei, lage, zeige(an) { zeigt = an; if (an) { groesse(); schatten = true; anstoss(); } }, get nutzer() { return nutzer; }, verloren: () => r.getContext().isContextLost(),
    get sicht() { return { ...soll }; }, get bewegt() { return laeuft.length + brocken.length; },
    /** Nur für Tests: hält die Schleife an und zeichnet ein einzelnes Bild. */
    probe(o = {}) { zeigt = false; cancelAnimationFrame(lauf); lauf = 0; while (laeuft.length) { const alt = laeuft; laeuft = []; alt.forEach(a => a.fn(1)); } brocken = []; fliegen(0); Object.assign(soll, o.sicht || {}); Object.assign(ist, soll); if (o.zeit != null) uhr.value = o.zeit; schatten = true; zeichne(); return r.info.render; } };
}
return { create, bild };
})();
