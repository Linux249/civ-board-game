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
  if (!formen[id]) { const a = mk(), b = a.index ? a.toNonIndexed() : a; formen[id] = b.attributes.position.array; }
  return formen[id];
}
const giebel = () => { const g = new T.BufferGeometry(), a = [-.5, 0, .5], b = [.5, 0, .5], c = [.5, 0, -.5], d = [-.5, 0, -.5], e = [-.5, 1, 0], f = [.5, 1, 0];
  g.setAttribute('position', new T.BufferAttribute(new Float32Array([a, b, f, a, f, e, c, d, e, c, e, f, d, a, e, b, c, f].flat()), 3)); return g; };
const farben = new Map();
function rgb(c) { let v = farben.get(c); if (!v) { const x = new T.Color(c); v = [x.r, x.g, x.b]; farben.set(c, v); } return v; }
function misch(a, b, t) { const x = new T.Color(a).lerp(new T.Color(b), t); return '#' + x.getHexString(); }

class Bau {
  constructor() { this.t = { matt: { p: [], c: [], w: [] }, glanz: { p: [], c: [], w: [] } }; this.m = new T.Matrix4(); this.licht = 0; this.weh = 0; }
  /** Unterbau an einer Stelle: alles in fn steht relativ dazu. */
  bei(x, y, z, ry, s, fn) { const alt = this.m; this.m = alt.clone().multiply(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(0, ry || 0, 0)), new T.Vector3(s, s, s))); fn(this); this.m = alt; }
  leucht(fn) { const l = this.licht; this.licht = 1; fn(this); this.licht = l; }
  setz(arr, farbe, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
    const m = this.m.clone().multiply(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz))).elements;
    const o = this.t[this.licht ? 'glanz' : 'matt'], [r, g, b] = rgb(farbe), v = this.weh;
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
    for (const k of ['matt', 'glanz']) { const o = this.t[k]; if (o.p.length) aus[k] = { p: new Float32Array(o.p), c: new Float32Array(o.c), w: new Float32Array(o.w) }; }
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
function gelaende(k, h, e) {
  const b = new Bau(), z = wuerfel(k), H = HOEHE[h.t], belegt = h.city || h.town != null || h.fort || h.nat != null, frei = belegt ? .66 : h.dist || h.spawn != null ? .5 : 0;
  const v = (z() - .5) * .14, grund = misch(FARBE[h.t], v > 0 ? '#ffffff' : '#000000', Math.abs(v));
  kachel(b, h, e.farbe ? misch(grund, e.farbe, .2) : grund, h.t === 'berg' ? '#5f646d' : ERDE, H);
  b.bei(0, H, 0, 0, 1, () => {
    if (h.nat != null) { const f = NATUR[e.nat]; if (f) f(b); else berg(b, 0, 0, 0, .5, .9, 0); return; }
    if (h.t === 'weide') {
      streu(z, belegt ? 6 : 9, frei, .78, (x, y) => b.kegel(.028, .09, 4, z() > .5 ? '#7fae48' : '#8dbb52', x, 0, y));
      if (!belegt && !frei) { if (z() > .45) streu(z, 3, .15, .6, (x, y) => { b.ball(.075, '#f7f4ea', x, .085, y, .8, z() * 6); b.ball(.035, '#3a322c', x + .075, .1, y, 1, 0, 0); }); else baum(b, .4, 0, -.3, .95, 1, '#7db552'); }
    } else if (h.t === 'feld') {
      for (let i = -4; i <= 4; i++) { const zz = i * .16; for (let j = -4; j <= 4; j++) { const x = j * .15 + (i & 1) * .03; if (Math.hypot(x, zz) > .7 || Math.hypot(x, zz) < frei) continue; b.weh = .02; b.rund(.028, .062, .13 + z() * .07, 5, z() > .5 ? '#f3d264' : '#dcae40', x + (z() - .5) * .04, 0, zz, z() * 6); b.weh = 0; } }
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
  muehlenwerk(b) { b.rund(.13, .19, .5, 8, '#f0e6d2').kegel(.17, .16, 8, '#a5432f', 0, .5, 0); for (let i = 0; i < 4; i++) b.setz(form('k', null), '#fff', 0, .48, .19, .06, .34, .015, 0, 0, i * Math.PI / 2 + .4); },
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
const ORTSBAU = {
  kultur(b) { b.haus(.3, .22, .24, '#c9683f', 0, 0, -.08, 0); b.rund(.12, .14, .06, 8, '#d9c9a8', .1, 0, .24); },
  wissen(b) { b.rund(.15, .17, .34, 9, PUTZ, 0, 0, -.06).ball(.16, '#5673b8', 0, .34, -.06); },
  handel(b) { b.kasten(.3, .16, .2, HOLZ, 0, 0, -.06).dach(.38, .16, .3, '#e9b84a', 0, .2, -.06); b.kasten(.09, .09, .09, '#c08a4d', .2, 0, .2, .4); },
  bau(b) { b.haus(.3, .22, .24, '#6b5a50', 0, 0, -.06, 0, '#b9805a').kasten(.08, .44, .08, '#7b6a5c', .12, 0, -.14); },
  wehr(b) { b.kasten(.28, .34, .28, STEIN, 0, 0, -.06).kasten(.34, .06, .34, STEIN2, 0, .34, -.06); },
};
function ringBand(b, innen, aussen, y, f, kanten = 63) {
  const o = b.t.glanz, c = rgb(f);
  for (let i = 0; i < 6; i++) { if (!(kanten >> i & 1)) continue; const [ax, az] = ECKE[i], [bx, bz] = ECKE[i + 1];
    for (const v of [[ax * innen, az * innen], [bx * innen, bz * innen], [bx * aussen, bz * aussen], [ax * innen, az * innen], [bx * aussen, bz * aussen], [ax * aussen, az * aussen]]) { o.p.push(v[0], y, v[1]); o.c.push(...c); o.w.push(0); } }
}
/** Alles, was Spieler auf ein Feld bauen: Marker, Mauern, Bezirk, Stadt, Ort, Festung, Lager. */
function bauwerk(h, e) {
  const b = new Bau();
  if (e.farbe) {
    ringBand(b, .76, .95, .016, DUNKEL, e.kanten); ringBand(b, .79, .92, .022, e.farbe, e.kanten);
    if (h.rf) for (let i = 0; i < 6; i++) { const [ax, az] = ECKE[i], [bx, bz] = ECKE[i + 1], r = .84, w = -Math.atan2(bz - az, bx - ax);
      b.kasten(.72, .13, .07, STEIN, (ax + bx) / 2 * r, 0, (az + bz) / 2 * r, w); for (const t of [.25, .5, .75]) b.kasten(.09, .055, .075, STEIN, (ax + (bx - ax) * t) * r, .13, (az + (bz - az) * t) * r, w);
      b.rund(.075, .085, .2, 6, STEIN2, ax * r, 0, az * r).kegel(.1, .11, 6, e.farbe, ax * r, .2, az * r); }
    if (h.dist && BEZIRK[h.dist]) b.bei(0, 0, 0, 0, 1.12, () => BEZIRK[h.dist](b, e.farbe));
    else if (!h.city && h.town == null && !h.fort) b.fahne(e.farbe, -.5, h.t === 'huegel' ? .02 : 0, .34, .42, .22);
  }
  if (h.spawn != null) { b.kegel(.2, .26, 5, '#33262a', -.2, 0, .02, .4).kegel(.16, .2, 5, '#40292d', .2, 0, -.12, 1).kegel(.022, .1, 4, '#ff6464', -.2, .24, .02); b.leucht(() => b.kegel(.055, .13, 5, '#ff9a3c', .06, 0, .22)); for (let i = 0; i < 5; i++) b.ball(.03, '#565c63', .06 + Math.cos(i * 1.26) * .09, .01, .22 + Math.sin(i * 1.26) * .09, 1, 0, 0); }
  if (h.town != null) {
    b.rund(.6, .64, .05, 12, '#d8d2c2'); if (e.herr) { b.leucht(() => b.rund(.68, .68, .03, 12, e.herr)); b.fahne(e.herr, .42, .05, -.24, .7, .28); }
    b.bei(0, .05, -.06, 0, 1.25, () => (ORTSBAU[e.ort] || ORTSBAU.kultur)(b)); for (const [x, z, a] of [[-.4, -.02, 1.2], [.4, .1, -1.1], [-.26, .3, .4]]) b.haus(.17, .12, .14, '#b9694a', x, .05, z, a);
  }
  if (h.fort) {
    const f = e.stadt || GOLD; for (const [x, z, w] of [[0, .4, 0], [0, -.4, 0], [.4, 0, Math.PI / 2], [-.4, 0, Math.PI / 2]]) { b.kasten(.8, .26, .1, STEIN2, x, 0, z, w); for (const t of [-.24, 0, .24]) b.kasten(.1, .07, .1, STEIN2, x + (z ? t : 0), .26, z + (z ? 0 : t)); }
    b.kasten(.16, .18, .12, DUNKEL, 0, 0, .41); for (const [x, z] of [[-.4, .4], [.4, .4], [-.4, -.4], [.4, -.4]]) b.turm(.12, .42, STEIN, x, 0, z, e.stadt || null);
    b.kasten(.28, .48, .28, STEIN).kasten(.34, .06, .34, STEIN2, 0, .48, 0).fahne(f, 0, .54, 0, .42, .3);
  } else if (h.city) {
    const f = e.stadt;
    if (h.city.cap) {
      b.rund(.62, .66, .07, 12, STEIN2); for (let i = 0; i < 12; i++) if (i !== 3) { const a = i / 12 * TAU; b.kasten(.3, .17, .06, STEIN, Math.cos(a) * .6, .05, Math.sin(a) * .6, -a + Math.PI / 2); }
      for (const i of [0, 2, 4, 5, 7, 9, 11]) { const a = i / 12 * TAU + .26; if (i % 2 || i === 4) b.turm(.07, .3, STEIN, Math.cos(a) * .6, .05, Math.sin(a) * .6, f); }
      b.kasten(.3, .52, .26, PUTZ, 0, .07, -.1).dach(.36, .22, .34, f, 0, .59, -.1).turm(.1, .74, PUTZ, -.2, .07, -.16, f).turm(.08, .58, PUTZ, .2, .07, -.14, f).fahne(f, 0, .78, -.1, .42, .3);
      if (!h.city.w) b.haus(.18, .14, .15, f, .36, .07, .12, .5); b.haus(.18, .14, .15, f, -.34, .07, .16, -.5).haus(.16, .12, .14, f, -.1, .07, .34, .1).haus(.16, .12, .14, f, .16, .07, .32, -.2);
    } else {
      b.rund(.54, .58, .04, 12, '#c9b48c'); b.kasten(.16, .4, .16, PUTZ, -.06, .04, -.1).kegel(.16, .24, 4, f, -.06, .44, -.1, Math.PI / 4).fahne(f, -.06, .64, -.1, .22, .18);
      for (const [x, z, a, s] of [[.24, .16, .5, 1], [-.32, .1, -.5, 1], [0, .32, .1, .9], [-.24, -.34, .9, .9], h.city.w ? [-.38, -.12, .2, .7] : [.26, -.22, -.7, 1.1]]) b.haus(.2 * s, .15 * s, .17 * s, f, x, .04, z, a);
    }
    if (h.city.w && WUNDER[h.city.w]) { const y = h.city.cap ? .07 : .04; b.bei(.36, y, -.14, -.1, .92, () => { b.leucht(() => b.rund(.33, .36, .03, 14, GOLD)); b.bei(0, .03, 0, 0, 1, () => WUNDER[h.city.w](b)); }); }
  }
  return b.fertig();
}

// ---------- Figuren ----------
const FIGUR = {
  armee(b, f) {
    b.rund(.25, .27, .05, 14, DUNKEL).rund(.23, .23, .02, 14, f, 0, .05, 0);
    for (const [x, z] of [[-.1, .08], [.11, .08], [0, -.09]]) b.rund(.045, .07, .2, 7, f, x, .07, z).ball(.05, '#f0cfa8', x, .31, z).kegel(.056, .07, 7, '#c9d0d6', x, .325, z).rund(.008, .008, .4, 4, HOLZ, x + .075, .07, z).kegel(.02, .06, 4, '#e8edf0', x + .075, .47, z);
    b.fahne(f, 0, .07, -.16, .72, .3);
  },
  haendler(b, f) {
    b.rund(.27, .29, .05, 14, DUNKEL).rund(.25, .25, .02, 14, f, 0, .05, 0); b.kasten(.28, .07, .19, HOLZ, -.05, .13, 0);
    b.setz(form('plane', () => new T.CylinderGeometry(1, 1, 1, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2)), f, -.05, .19, 0, .3, .13, .115);
    for (const x of [-.15, .06]) for (const z of [-.11, .11]) b.setz(form('rad', () => new T.CylinderGeometry(1, 1, 1, 9).rotateX(Math.PI / 2)), '#3a2b1c', x, .13, z, .065, .065, .025);
    b.kasten(.14, .09, .08, '#8a6242', .19, .13, 0).ball(.045, '#8a6242', .28, .23, 0); for (const z of [-.025, .025]) b.kasten(.02, .06, .02, '#6b4a30', .15, .07, z).kasten(.02, .06, .02, '#6b4a30', .24, .07, z);
  },
  pluenderer(b) {
    b.rund(.3, .32, .05, 14, DUNKEL); b.leucht(() => b.rund(.28, .28, .012, 14, '#ff5252', 0, .05, 0)); b.rund(.09, .19, .34, 7, '#2c2125', 0, .062, 0).ball(.12, '#3b2c30', 0, .48, 0);
    for (const s of [-1, 1]) { b.setz(form('r0.000/5', () => new T.CylinderGeometry(0, 1, 1, 5).translate(0, .5, 0)), '#efe6d2', s * .09, .54, 0, .035, .19, .035, 0, 0, -s * .7); b.leucht(() => b.ball(.022, '#ff5252', s * .045, .49, .105, 1, 0, 0)); }
    b.rund(.012, .014, .5, 5, HOLZ, .21, .06, .04).kasten(.16, .14, .02, '#a5adb5', .25, .42, .04); b.rund(.11, .11, .03, 8, '#6e2b2b', -.18, .17, .1);
  },
};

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
  const gruppe = teile => { const q = new T.Group(); if (teile.matt) { const m = new T.Mesh(netz([teile.matt]), matt); m.castShadow = m.receiveShadow = true; q.add(m); } if (teile.glanz) q.add(new T.Mesh(netz([teile.glanz]), glanz)); return q; };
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
  const marke = (q, m, x, y, z, s) => { const sp = new T.Sprite(m); sp.position.set(x, y, z); sp.scale.set(s, s, 1); sp.userData.s = s; schilder.add(sp); sp.renderOrder = 5; sp.userData.geteilt = true; q.add(sp); };

  // Bewegungen: kleine Zeitleisten, die Schatten laufen mit
  function bewege(ms, fn, spaeter = 0) { if (ruhig() || !ambient.an) { fn(1); return; } fn(0); laeuft.push({ t0: performance.now() + spaeter, ms, fn }); anstoss(); }
  const feder = t => (t >= 1 ? 1 : 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2)), sanft = t => t * t * (3 - 2 * t);

  const besitz = h => (h.owner != null ? h.owner : h.city ? h.city.o : h.town != null ? g.towns[h.town].lord : null);
  function eigenschaften(h) {
    const o = besitz(h), e = { farbe: o != null ? opt.farbe(o) : null, kanten: 0, stadt: h.city ? opt.farbe(h.city.o) : null };
    if (o != null) KANTE.forEach(([a, b], i) => { const n = g.hex[(h.q + a) + ',' + (h.r + b)]; if (!n || n.fog || besitz(n) !== o) e.kanten |= 1 << i; });
    if (h.nat != null) e.nat = opt.nat(h.nat).id;
    if (h.town != null) { const t = g.towns[h.town]; e.ort = opt.ort(h.town).type; e.herr = t.lord != null ? opt.farbe(t.lord) : null; }
    return e;
  }
  function setzeGelaende(neu) {
    const teile = [], glut = [], ufer = []; let sig = '';
    const proK = {};
    for (const k in g.hex) { const h = g.hex[k]; if (h.fog) { sig += k + 'n;'; proK[k] = ['nebel']; continue; } if (h.t === 'wasser') { sig += k + 'w;'; continue; }
      const e = eigenschaften(h), s = [k, h.t, e.farbe, e.nat, !!h.city, h.town != null, h.fort, h.dist ? 1 : 0, h.spawn != null].join('|'); proK[k] = [s, e]; sig += s + ';'; }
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

  function setzeBauten(neu) {
    const da = new Set();
    for (const k in g.hex) {
      const h = g.hex[k]; if (h.fog) continue;
      if (besitz(h) == null && !h.city && h.town == null && !h.fort && h.spawn == null && !h.res && h.nat == null) continue;
      const e = eigenschaften(h), s = JSON.stringify([h.owner, h.rf, h.city, h.town, h.fort, h.dist, h.res, h.spawn != null, e]); da.add(k);
      const c = stueck.get(k); if (c && c.s === s) continue;
      const q = gruppe(bauwerk(h, e)), [x, z] = ORT(h), H = HOEHE[h.t]; q.position.set(x, H, z);
      if (h.res) marke(q, schild('r-' + h.res, '#0d2a34', '#fff', '#eef4ef'), .02, GIPFEL[h.t] * .55 + .34, .3, .46);
      if (h.nat != null) marke(q, schild('r-' + opt.nat(h.nat).res, '#3a2c08', '#fff', GOLD), 0, 1.32, 0, .5);
      if (h.town != null) marke(q, schild('i-' + e.ort, '#eef4ef', '#081c23', e.herr || '#081c23'), 0, 1.08, 0, .54);
      if (h.dist) marke(q, schild('i-' + h.dist, e.farbe, opt.tinte(h.owner), '#081c23'), 0, .86, 0, .42);
      if (c) weg(c.q); stueck.set(k, { s, q }); welt.add(q);
      if (!neu) bewege(480, v => { const w = feder(v); q.scale.set(.6 + .4 * w, Math.max(.01, w), .6 + .4 * w); });
    }
    for (const [k, c] of stueck) if (!da.has(k)) { weg(c.q); stueck.delete(k); }
  }

  function setzeFiguren(neu) {
    const soll = new Map(), je = {};
    const leg = (id, art, f, k) => { if (k == null || !g.hex[k] || (g.hex[k].fog && art !== 'armee')) return; (je[k] = je[k] || []).push(id); soll.set(id, { art, f, k }); };
    g.barbs.forEach((b, i) => leg('b' + i, 'pluenderer', '', b.pos));
    g.players.forEach(p => { (p.arm || []).forEach((k, i) => leg('a' + p.id + '.' + i, 'armee', opt.farbe(p.id), k)); p.car.forEach((k, i) => leg('c' + p.id + '.' + i, 'haendler', opt.farbe(p.id), k)); });
    for (const [id, f] of figuren) if (!soll.has(id)) { figuren.delete(id); const q = f.q; if (neu) weg(q); else bewege(320, v => { q.scale.setScalar(Math.max(.01, 1.3 * (1 - v))); if (v >= 1) weg(q); }); }
    for (const [id, s] of soll) {
      const h = g.hex[s.k], [x, z] = ORT(h), n = je[s.k], i = n.indexOf(id), bebaut = h.city || h.town != null || h.fort || h.nat != null || h.dist || h.spawn != null;
      const m = n.length === 1 && !bebaut ? { huegel: [.3, .56], berg: [.04, .58], wald: [0, .3] }[h.t] || [0, .12] : [[.42, .5], [-.42, .5], [0, .62], [.66, .08], [-.66, .08], [.36, -.5], [-.36, -.5]][i % 7];
      const zu = [x + m[0], HOEHE[h.t], z + m[1]];
      let f = figuren.get(id);
      if (f && (f.art !== s.art || f.f !== s.f)) { weg(f.q); f = null; }
      if (!f) { const b = new Bau(); FIGUR[s.art](b, s.f); const q = gruppe(b.fertig()); q.scale.setScalar(1.3); q.position.set(...zu); welt.add(q); f = { q, art: s.art, f: s.f, k: s.k, zu }; figuren.set(id, f); if (!neu) bewege(380, v => q.scale.setScalar(Math.max(.01, 1.3 * feder(v)))); continue; }
      if (f.zu.every((v, j) => Math.abs(v - zu[j]) < 1e-3)) continue;
      const von = f.q.position.toArray(), q = f.q; f.zu = zu; f.k = s.k; f.lauf = (f.lauf || 0) + 1; const lauf = f.lauf, weit = Math.hypot(zu[0] - von[0], zu[2] - von[2]);
      if (neu) { q.position.set(...zu); continue; }
      const huepf = Math.max(1, Math.round(weit / W3));
      bewege(klemm(weit * 300, 260, 1100), v => { if (f.lauf !== lauf) return; const t = sanft(v); q.position.set(von[0] + (zu[0] - von[0]) * t, von[1] + (zu[1] - von[1]) * t + Math.abs(Math.sin(t * huepf * Math.PI)) * (weit > .9 ? .55 : .1), von[2] + (zu[2] - von[2]) * t); });
    }
  }

  // Markierte Felder: leuchtende Fläche mit Lichtwand am Rand
  const markMat = { ziel: '#ffc83d', angriff: '#ff4d4d', nebel: '#eef4ef', vorschau: '#ffffff' };
  for (const a in markMat) markMat[a] = new T.MeshBasicMaterial({ color: markMat[a], vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false, fog: false });
  let vorher = [];
  function setzeMarken() {
    marken.forEach(weg); marken = []; const je = vorher.length ? { vorschau: vorher } : {};
    for (const [k, a] of opt.felder) (je[a] = je[a] || []).push(k);
    for (const a in je) {
      const p = [], c = [], v = (x, y, z, al) => { p.push(x, y, z); c.push(1, 1, 1, al); };
      for (const k of je[a]) { const h = g.hex[k], [x, z] = ORT(h), y = hoch(h) + (h.fog ? .34 : .03), H = .42;
        for (let i = 0; i < 6; i++) { const A = ECKE[i], B = ECKE[i + 1], R = .95, q = .8; v(x, y, z, .22); v(x + B[0] * q, y, z + B[1] * q, .4); v(x + A[0] * q, y, z + A[1] * q, .4);
          for (const [E, r1, al] of [[A, q, .95], [B, q, .95], [B, R, .95], [A, q, .95], [B, R, .95], [A, R, .95]]) v(x + E[0] * r1, y, z + E[1] * r1, al);
          for (const [E, up] of [[A, 0], [B, 0], [B, 1], [A, 0], [B, 1], [A, 1]]) v(x + E[0] * R, y + up * H, z + E[1] * R, up ? 0 : .7); } }
      const gg = new T.BufferGeometry(); gg.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3)); gg.setAttribute('color', new T.BufferAttribute(new Float32Array(c), 4)); const m = new T.Mesh(gg, markMat[a]); m.renderOrder = 2; welt.add(m); marken.push(m);
    }
    weg(auswahl); auswahl = null;
    if (opt.wahl != null && g.hex[opt.wahl]) { const f = [...figuren.values()].find(q => q.k === opt.wahl && q.f === opt.wahlFarbe && q.art === opt.wahlArt), b = new Bau(); b.leucht(() => { for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; b.kasten(.17, .035, .05, '#ffffff', Math.cos(a) * .38, 0, Math.sin(a) * .38, -a + Math.PI / 2); } b.bei(0, .98, 0, 0, 1, () => b.setz(form('r0.000/4', () => new T.CylinderGeometry(0, 1, 1, 4).translate(0, .5, 0)), '#ffffff', 0, .2, 0, .1, .2, .1, Math.PI)); }); auswahl = gruppe(b.fertig()); auswahl.userData.f = f; const [x, z] = ORT(g.hex[opt.wahl]); auswahl.position.set(x, HOEHE[g.hex[opt.wahl].t] + .02, z); welt.add(auswahl); }
  }
  const zb = new Bau(); ringBand(zb, .9, .97, 0, '#ffffff'); zeiger = gruppe(zb.fertig()); zeiger.visible = false; szene.add(zeiger);

  /** o: farbe(pid), tinte(pid), nat(i), ort(i), felder: Map Feld → 'ziel' | 'angriff' | 'nebel', wahl: Feld, wahlFarbe, wahlArt */
  function update(spiel, o) {
    const neu = !g || spiel.R !== g.R || Object.keys(spiel.hex).length !== Object.keys(g.hex).length || anders(spiel);
    g = spiel; opt = o; vorher = [];
    if (neu) { stuecke.clear(); fertigK = ''; for (const c of stueck.values()) weg(c.q); stueck.clear(); for (const f of figuren.values()) weg(f.q); figuren.clear(); laeuft = []; grund(); }
    setzeGelaende(neu); setzeBauten(neu); setzeFiguren(neu); setzeMarken(); schatten = true; anstoss();
  }
  /** Andere Insel? Gelände ändert sich in einer Partie nie. */
  function anders(s) { for (const k in s.hex) if (!g.hex[k] || g.hex[k].t !== s.hex[k].t) return true; return false; }
  let radius = 10;
  function grund() { radius = 4; for (const k in g.hex) { const [x, z] = ORT(g.hex[k]); radius = Math.max(radius, Math.hypot(x, z) + 1); }
    sonne.position.set(-radius * .85, radius * 1.1, radius * .35); const s = sonne.shadow, c = s.camera; s.mapSize.set(2048, 2048); s.bias = -.0006; s.normalBias = .03; c.left = c.bottom = -radius; c.right = c.top = radius; c.near = .1; c.far = radius * 3.4; c.updateProjectionMatrix(); sonne.castShadow = true; }

  // ---------- Kamera ----------
  const ist = { x: 0, z: 0, d: 24, w: 0, n: .9 }, soll = { ...ist }; let nutzer = false, breite = 1, hoehe = 1;
  const grenzen = () => { soll.d = klemm(soll.d, 4.5, radius * 5); soll.n = klemm(soll.n, .42, 1.5); const l = Math.hypot(soll.x, soll.z), m = radius * .95; if (l > m) { soll.x *= m / l; soll.z *= m / l; } };
  function stell(s) { const c = Math.cos(s.n) * s.d; kam.position.set(s.x + Math.sin(s.w) * c, Math.sin(s.n) * s.d, s.z + Math.cos(s.w) * c); kam.lookAt(s.x, .2, s.z); kam.updateMatrixWorld(); szene.fog.near = s.d + radius * .8; szene.fog.far = s.d * 1.4 + radius * 3.2; }
  const ndc = new T.Vector2(), strahl = new T.Raycaster();
  function ziel(px, py) { ndc.set(px / breite * 2 - 1, 1 - py / hoehe * 2); strahl.setFromCamera(ndc, kam); return strahl.ray; }
  function boden(px, py, s) { stell(s); const { origin: o, direction: d } = ziel(px, py); const t = d.y < -.05 ? (.25 - o.y) / d.y : 60; return [o.x + d.x * t, o.z + d.z * t]; }
  /** Welches Feld liegt unter dem Punkt? Läuft den Sehstrahl ab und beachtet, dass Berge und Städte hochragen. */
  function feldBei(px, py) {
    if (!g) return null; stell(ist); const { origin: o, direction: d } = ziel(px, py); if (d.y > -.02) return null;
    for (let y = 1.7; y >= 0; y -= .03) { const t = (y - o.y) / d.y, x = o.x + d.x * t, z = o.z + d.z * t, r2 = z / 1.5, q2 = x / W3 - r2 / 2; let q = Math.round(q2), r = Math.round(r2), s = Math.round(-q2 - r2); const a = Math.abs(q - q2), b = Math.abs(r - r2), c = Math.abs(s + q2 + r2); if (a > b && a > c) q = -r - s; else if (b > c) r = -q - s;
      const k = (q + 0) + ',' + (r + 0), h = g.hex[k]; if (!h) continue; const [hx, hz] = ORT(h), ab = Math.hypot(x - hx, z - hz); let top = hoch(h); const auf = h.fog ? .35 : h.city || h.fort || h.nat != null ? 1 : h.town != null ? .8 : h.dist ? .5 : [...figuren.values()].some(f => f.k === k) ? .7 : GIPFEL[h.t]; top += auf * klemm(1.15 - ab / .75, 0, 1); if (y <= top) return k; }
    return null;
  }
  function lage(k) { const h = g && g.hex[k]; if (!h) return null; stell(ist); const [x, z] = ORT(h), v = new T.Vector3(x, hoch(h), z).project(kam); return { x: (v.x + 1) / 2 * breite, y: (1 - v.y) / 2 * hoehe }; }
  function fit(sofort) {
    if (!g || breite < 2) return; const pk = []; for (const k in g.hex) { const h = g.hex[k]; if (h.fog) continue; const [x, z] = ORT(h); for (let i = 0; i < 6; i++) pk.push(new T.Vector3(x + ECKE[i][0] * (g.x ? 1.5 : 1.1), .2, z + ECKE[i][1] * (g.x ? 1.5 : 1.1))); }
    const s = { x: 0, z: 0, d: radius * 3, w: 0, n: breite < hoehe * 1.05 ? 1.1 : .95 }, v = new T.Vector3();
    for (let i = 0; i < 8; i++) { stell(s); let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const p of pk) { v.copy(p).project(kam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      const [ax, az] = boden((x0 + x1 + 2) / 4 * breite, (2 - y0 - y1) / 4 * hoehe, s), [bx, bz] = boden(breite / 2, hoehe / 2, s); s.x += ax - bx; s.z += az - bz; s.d *= klemm(Math.max(x1 - x0, y1 - y0) / 1.93, .5, 1.8); }
    s.w = Math.round(soll.w / TAU) * TAU; Object.assign(soll, s); grenzen(); nutzer = false; if (sofort || ruhig() || !ambient.an) Object.assign(ist, soll); anstoss();
  }
  function zoom(f, px = breite / 2, py = hoehe / 2) { const a = boden(px, py, soll); soll.d /= f; grenzen(); const b = boden(px, py, soll); soll.x += a[0] - b[0]; soll.z += a[1] - b[1]; grenzen(); nutzer = true; anstoss(); }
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
  function schwebe(k, e) { if (k !== zeigerK) { zeigerK = k; zeiger.visible = !!k; if (k) { const h = g.hex[k], [x, z] = ORT(h); zeiger.position.set(x, hoch(h) + (h.fog ? .36 : .035), z); } anstoss(); } if (haken.zeigen) haken.zeigen(k, e || null); }

  // ---------- Zeichnen ----------
  const ambient = { an: !ruhig() }; let lauf = 0, sichtbar = true, letzte = 0, langsam = 0, guete = 0, zeigt = true;
  function groesse() { const b = el.parentElement.getBoundingClientRect(); if (!b.width || !b.height) return; breite = b.width; hoehe = b.height; r.setPixelRatio(guete ? 1 : Math.min(2, devicePixelRatio || 1)); r.setSize(breite, hoehe, false); kam.aspect = breite / hoehe; kam.updateProjectionMatrix(); if (!nutzer) fit(true); anstoss(); }
  function anstoss() { dreck = true; if (!lauf && zeigt) lauf = requestAnimationFrame(bild); }
  function bild(jetzt) {
    lauf = 0; if (!zeigt || document.hidden) return;
    const dt = Math.min(.1, (jetzt - letzte) / 1000 || .016); let rege = laeuft.length > 0;
    for (const a of ['x', 'z', 'd', 'w', 'n']) { const u = soll[a] - ist[a]; if (Math.abs(u) > 1e-3) { ist[a] += u * (ambient.an ? 1 - Math.exp(-dt * 11) : 1); rege = true; } else ist[a] = soll[a]; }
    if (!rege && !dreck && jetzt - letzte < 30) { lauf = requestAnimationFrame(bild); return; }    // im Ruhezustand reichen rund 30 Bilder pro Sekunde
    // Zu langsam? Erst weniger Bildpunkte, dann nur noch zeichnen, wenn sich etwas ändert
    if (ambient.an && letzte && jetzt - letzte < 1500) { langsam = jetzt - letzte > 75 ? langsam + 1 : Math.max(0, langsam - 1); if (langsam > 14) { langsam = 0; if (!guete) { guete = 1; groesse(); } else { ambient.an = false; Object.assign(ist, soll); } } }
    if (ambient.an) uhr.value += dt; letzte = jetzt; dreck = false;
    if (laeuft.length) { const jt = performance.now(); laeuft = laeuft.filter(a => { const v = klemm((jt - a.t0) / a.ms, 0, 1); a.fn(v); return v < 1; }); schatten = true; }
    zeichne();
    if (ambient.an || rege) lauf = requestAnimationFrame(bild);
  }
  function zeichne() {
    const z = uhr.value, puls = ambient.an ? .62 + .38 * Math.sin(z * 4.2) : .85; for (const a in markMat) markMat[a].opacity = .45 + puls * .5;
    const weit = klemm(ist.d / 15, .85, 1.7); for (const s of schilder) { if (!s.parent || !s.parent.parent) schilder.delete(s); else s.scale.set(s.userData.s * weit, s.userData.s * weit, 1); }
    if (nebel) nebel.userData.setz(z); if (auswahl) { const f = auswahl.userData.f; if (f) auswahl.position.set(f.q.position.x, f.q.position.y + .02, f.q.position.z); auswahl.rotation.y = z * .9; }
    if (schatten) { r.shadowMap.needsUpdate = true; schatten = false; }
    stell(ist); r.render(szene, kam);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) anstoss(); });
  if (window.ResizeObserver) new ResizeObserver(groesse).observe(el.parentElement); else addEventListener('resize', groesse);
  el.addEventListener('webglcontextlost', e => { e.preventDefault(); if (haken.verloren) haken.verloren(); }); el.addEventListener('webglcontextrestored', () => { schatten = true; anstoss(); });
  groesse();
  return { update, vorschau(ks) { if (!g || (!ks.length && !vorher.length)) return; vorher = ks; setzeMarken(); anstoss(); }, fit, zoom, dreh, feldBei, lage, zeige(an) { zeigt = an; if (an) { groesse(); schatten = true; anstoss(); } }, get nutzer() { return nutzer; }, verloren: () => r.getContext().isContextLost(),
    /** Nur für Tests: hält die Schleife an und zeichnet ein einzelnes Bild. */
    probe(o = {}) { zeigt = false; cancelAnimationFrame(lauf); lauf = 0; laeuft.forEach(a => a.fn(1)); laeuft = []; Object.assign(soll, o.sicht || {}); Object.assign(ist, soll); if (o.zeit != null) uhr.value = o.zeit; schatten = true; zeichne(); return r.info.render; } };
}
return { create };
})();
