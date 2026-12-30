/* Eiland – Töne und Musik. Alles entsteht im Browser aus Schwingungen und Rauschen, ohne Klangdateien.
   Die Oberfläche ruft nach jedem Zug sieh(g) auf; aus dem Vergleich mit dem letzten Stand ergibt sich, was zu hören ist.
   So klingen eigene Züge, KI-Züge und Züge vom Online-Tisch gleich, und die Regeln wissen nichts davon. */
const EilandTon = (() => {
'use strict';
const KEY = 'eiland.ton';
const REGLER = { musik: 'Musik', klang: 'Geräusche', meer: 'Meer' };
const wahl = { an: true, musik: 60, klang: 80, meer: 50 };
let host = { laeuft: () => false, meins: () => true, store: null };
let ctx = null, bus = null, hall = null, rauschen = null, uhr = 0, ruheSeit = 0, wachBis = 0;
const zufall = (a, b) => a + Math.random() * (b - a);
const hz = m => 440 * Math.pow(2, (m - 69) / 12);

// ---------- Bausteine ----------
/** Baut Busse, Hall und Rauschvorrat in einem AudioContext auf. Für Tests geht auch ein OfflineAudioContext. */
function aufbau(c) {
  ctx = c; saiten.clear();
  const sum = c.createGain(), presse = c.createDynamicsCompressor();
  presse.threshold.value = -14; presse.ratio.value = 5; presse.attack.value = .004; presse.release.value = .2;
  sum.connect(presse); presse.connect(c.destination);
  bus = { sum };
  for (const k in REGLER) { bus[k] = c.createGain(); bus[k].gain.value = 0; bus[k].connect(sum); }
  bus.leiser = c.createGain(); bus.leiser.connect(bus.musik);          // tritt bei großen Momenten zurück
  const sr = c.sampleRate, n = Math.floor(sr * 2.2), b = c.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2); }
  const mk = ziel => { const f = c.createConvolver(), g = c.createGain(); f.buffer = b; g.gain.value = .5; f.connect(g); g.connect(ziel); return f; };
  hall = { klang: mk(bus.klang), musik: mk(bus.leiser) };
  rauschen = c.createBuffer(1, sr * 7, sr);
  const r = rauschen.getChannelData(0); for (let i = 0; i < r.length; i++) r[i] = Math.random() * 2 - 1;
}
/** Hüllkurve: schnell auf vol, dann abklingen bis t + dur. */
function huelle(t, dur, vol, an = .004) {
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + an); g.gain.exponentialRampToValueAtTime(vol * .001 + 1e-5, t + Math.max(dur, an + .01)); return g;
}
function raus(g, ort, nass) { g.connect(ort === 'musik' ? bus.leiser : bus[ort]); if (nass) { const s = ctx.createGain(); s.gain.value = nass; g.connect(s); s.connect(hall[ort]); } }
function ton(t, f, dur, vol, o = {}) {
  const s = ctx.createOscillator(), g = huelle(t, dur, vol, o.an);
  s.type = o.typ || 'sine'; s.frequency.setValueAtTime(f, t); if (o.nach) s.frequency.exponentialRampToValueAtTime(o.nach, t + (o.gleit || dur));
  s.connect(g); raus(g, o.ort || 'klang', o.nass || 0); s.start(t); s.stop(t + dur + .05);
}
function rausch(t, dur, vol, o = {}) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = huelle(t, dur, vol, o.an);
  s.buffer = rauschen; f.type = o.typ || 'bandpass'; f.Q.value = o.q || 1; f.frequency.setValueAtTime(o.f || 1000, t); if (o.nach) f.frequency.exponentialRampToValueAtTime(o.nach, t + dur);
  s.connect(f); f.connect(g); raus(g, o.ort || 'klang', o.nass || 0); s.start(t, Math.random() * 5, dur + .05);
}
/** Gezupfte Saite (Karplus-Strong), je Tonhöhe einmal berechnet. */
const saiten = new Map();
function saite(m) {
  let b = saiten.get(m); if (b) return b;
  const sr = ctx.sampleRate, n = Math.floor(sr * 2.4), p = sr / hz(m) - .5, len = Math.floor(p), rest = p - len, d = new Float32Array(n);
  let last = 0; for (let i = 0; i <= len; i++) { last = .55 * last + .45 * (Math.random() * 2 - 1); d[i] = last; }
  const halt = Math.pow(.001, 1 / (hz(m) * 2.6));       // nach rund 2,6 s verklungen
  for (let i = len + 2; i < n; i++) { const a = d[i - len] * (1 - rest) + d[i - len - 1] * rest, z = d[i - len - 1] * (1 - rest) + d[i - len - 2] * rest; d[i] = halt * .5 * (a + z); }
  let hoch = 0, mitte = 0; for (let i = 0; i < n; i++) mitte += d[i]; mitte /= n;
  for (let i = 0; i < n; i++) { d[i] -= mitte; hoch = Math.max(hoch, Math.abs(d[i])); }
  for (let i = 0; i < n; i++) d[i] *= Math.min(1, (n - i) / (sr * .2)) / hoch;
  b = ctx.createBuffer(1, n, sr); b.copyToChannel(d, 0); saiten.set(m, b); return b;
}
function zupf(t, m, vol, ort = 'klang', nass = .35) {
  const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = saite(m); g.gain.value = vol; s.connect(g); raus(g, ort, nass); s.start(t);
}
function trommel(t, vol, f = 95, ort = 'klang') { ton(t, f * 1.7, .34, vol, { nach: f, gleit: .07, ort, nass: .2 }); rausch(t, .05, vol * .35, { f: 900, ort }); }
function holz(t, vol, f = 620) { ton(t, f, .07, vol, { typ: 'triangle', nach: f * .8 }); rausch(t, .025, vol * .8, { f: 2600 }); }
function hammer(t, vol) { holz(t, vol, zufall(300, 360)); ton(t, zufall(2150, 2300), .22, vol * .22, { nass: .3 }); }
function glocke(t, m, vol, dur = 1.8, ort = 'klang') { const f = hz(m); [[1, 1], [2.01, .45], [2.76, .3], [5.4, .12]].forEach(([k, v], i) => ton(t, f * k, dur / (1 + i * .6), vol * v, { ort, nass: .4 })); }
function klinge(t, vol) {
  const f = zufall(1500, 1900); [1, 1.48, 2.13, 2.94, 3.87].forEach((k, i) => ton(t, f * k, .42 - i * .05, vol * .3 / (1 + i * .4), { typ: 'triangle', an: .001, nass: .3 }));
  rausch(t, .06, vol * .8, { typ: 'highpass', f: 3200, an: .001 });
}
function horn(t, m, dur, vol) {
  const f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'lowpass'; f.Q.value = .8;
  f.frequency.setValueAtTime(hz(m) * 1.5, t); f.frequency.linearRampToValueAtTime(hz(m) * 5, t + .12); f.frequency.linearRampToValueAtTime(hz(m) * 2, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .07); g.gain.setValueAtTime(vol, t + dur * .65); g.gain.linearRampToValueAtTime(0, t + dur);
  for (const c of [-5, 5]) { const s = ctx.createOscillator(); s.type = 'sawtooth'; s.frequency.value = hz(m); s.detune.value = c; s.connect(f); s.start(t); s.stop(t + dur + .05); }
  f.connect(g); raus(g, 'klang', .5);
}
function floete(t, m, dur, vol) {
  const g = ctx.createGain(), v = ctx.createOscillator(), vt = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .07); g.gain.setValueAtTime(vol * .85, t + Math.max(.08, dur - .12)); g.gain.linearRampToValueAtTime(0, t + dur + .06);
  v.frequency.value = 5.1; vt.gain.setValueAtTime(0, t); vt.gain.linearRampToValueAtTime(hz(m) * .006, t + Math.min(.5, dur)); v.connect(vt); v.start(t); v.stop(t + dur + .1);
  [['triangle', 1, .8], ['sine', 2, .16]].forEach(([typ, k, a]) => { const s = ctx.createOscillator(), h = ctx.createGain(); s.type = typ; s.frequency.value = hz(m) * k; h.gain.value = a; vt.connect(s.frequency); s.connect(h); h.connect(g); s.start(t); s.stop(t + dur + .1); });
  raus(g, 'musik', .6); rausch(t, dur, vol * .1, { f: hz(m) * 2, q: 3, an: .05, ort: 'musik', nass: .3 });
}
const lauf = (t, noten, schritt, vol) => noten.forEach((m, i) => zupf(t + i * schritt, m, vol));

// ---------- Geräusche des Spiels ----------
/** Jeder Klang: (Zeit, Lautstärke) => Dauer bis zum nächsten Klang der Reihe. */
const KLANG = {
  wuerfel(t, v) { for (const o of [0, .035]) { let z = t + o, p = .055; for (let i = 0; i < 6; i++) { holz(z, v * .5 * (1 - i * .09), zufall(520, 980)); z += p; p *= 1.28; } } return .72; },
  wurf(t, v) { let z = t, p = .06; for (let i = 0; i < 5; i++) { holz(z, v * .5 * (1 - i * .09), zufall(520, 980)); z += p; p *= 1.3; } return .6; },
  schwerter(t, v) { trommel(t, v * .7, 70); klinge(t, v * .45); klinge(t + .19, v * .35); klinge(t + .46, v * .5); trommel(t + .46, v * .6, 80); return .75; },
  sieg(t, v) { [[62, 0, .2], [69, .18, .2], [74, .36, .75]].forEach(([m, o, d]) => horn(t + o, m, d, v * .17)); trommel(t + .36, v * .5); return .9; },
  niederlage(t, v) { [[65, 0, .32], [62, .28, .32], [57, .56, .9]].forEach(([m, o, d]) => horn(t + o, m, d, v * .14)); trommel(t + .56, v * .5, 60); return 1.1; },
  stadt(t, v) { [0, .2, .4].forEach((o, i) => hammer(t + o, v * (.4 + i * .05))); lauf(t + .62, [62, 69, 74, 77, 81], .07, v * .3); glocke(t + .97, 86, v * .1); return 1.5; },
  wunder(t, v) { [0, .16, .32, .48].forEach(o => hammer(t + o, v * .4)); lauf(t + .7, [50, 57, 62, 66, 69, 74, 78, 81, 86], .09, v * .3); [[62, 1.45], [66, 1.45], [69, 1.45]].forEach(([m, o]) => horn(t + o, m, 1.5, v * .1)); glocke(t + 1.5, 86, v * .14, 3); glocke(t + 1.8, 93, v * .08, 3); trommel(t + 1.45, v * .6, 60); return 3; },
  einsturz(t, v) { rausch(t, 1.3, v * .7, { typ: 'lowpass', f: 700, nach: 90, an: .02, nass: .3 }); trommel(t, v * .8, 50); for (let i = 0; i < 7; i++) holz(t + zufall(.08, .9), v * zufall(.12, .3), zufall(140, 320)); return 1.1; },
  grollen(t, v) { rausch(t, 1.8, v * .6, { typ: 'lowpass', f: 120, nach: 55, an: .5 }); ton(t + .2, 48, 1.5, v * .35, { nach: 36, an: .4 }); return 1; },
  ausbruch(t, v) { trommel(t, v, 42); rausch(t, 2.6, v * .9, { typ: 'lowpass', f: 1100, nach: 80, an: .03, nass: .4 }); ton(t, 52, 1.9, v * .5, { nach: 30, an: .05 }); for (let i = 0; i < 5; i++) { rausch(t + .9 + i * .17, .35, v * .4, { f: 900, nach: 200 }); trommel(t + .95 + i * .17, v * .5, 60); } return 2; },
  fund(t, v) { lauf(t, [74, 78, 81, 86], .08, v * .26); glocke(t + .3, 90, v * .1, 1.6); return .7; },
  bezirk(t, v) { hammer(t, v * .35); hammer(t + .17, v * .4); zupf(t + .36, 69, v * .28); zupf(t + .44, 74, v * .28); return .6; },
  marker(t, v) { holz(t, v * .3, 420); zupf(t + .02, 74, v * .14); return .16; },
  wall(t, v) { trommel(t, v * .4, 110); rausch(t, .18, v * .25, { f: 420, nach: 200 }); return .24; },
  karte(t, v) { rausch(t, .17, v * .3, { f: 1500, nach: 4200, q: .8, an: .05 }); holz(t + .15, v * .12, 260); return .2; },
  muenzen(t, v) { for (let i = 0; i < 3; i++) { const z = t + i * .065, f = zufall(3300, 4300); ton(z, f, .16, v * .09, { an: .001, nass: .2 }); ton(z, f * 1.52, .1, v * .05, { an: .001 }); } return .26; },
  schritte(t, v) { for (let i = 0; i < 4; i++) trommel(t + i * .15, v * (i % 2 ? .2 : .32), 105); return .6; },
  hufe(t, v) { [0, .11, .3, .41].forEach((o, i) => holz(t + o, v * .22, i % 2 ? 520 : 400)); return .5; },
  wasser(t, v) { rausch(t, .5, v * .3, { f: 500, nach: 1500, q: .7, an: .12, nass: .3 }); rausch(t + .32, .9, v * .25, { f: 1700, nach: 350, q: .6, an: .1, nass: .3 }); for (let i = 0; i < 3; i++) ton(t + zufall(.1, .8), zufall(420, 700), .09, v * .07, { nach: 1100 }); return .9; },
  nebel(t, v) { rausch(t, 1.5, v * .25, { f: 350, nach: 2600, q: .9, an: .6, nass: .6 }); lauf(t + .55, [74, 76, 81, 86], .13, v * .2); return 1.2; },
  wissen(t, v) { [81, 84, 86, 91].forEach((m, i) => glocke(t + i * .08, m, v * .07, 1)); return .5; },
  stufe(t, v) { lauf(t, [62, 65, 69, 74, 77], .08, v * .28); glocke(t + .4, 89, v * .08, 1.4); return .8; },
  krone(t, v) { [[62, 0, .16], [62, .17, .1], [69, .29, .6]].forEach(([m, o, d]) => horn(t + o, m, d, v * .14)); return .9; },
  pluenderer(t, v) { horn(t, 45, 1.1, v * .22); horn(t + .1, 46, 1, v * .1); [0, .3, .6, .75, .9].forEach(o => trommel(t + o, v * .55, 62)); return 1.3; },
  markt(t, v) { glocke(t, 81, v * .14, 1.2); glocke(t + .24, 86, v * .14, 1.4); KLANG.muenzen(t + .3, v); KLANG.muenzen(t + .55, v); return .9; },
  ziel(t, v) { lauf(t, [69, 74, 78, 81], .1, v * .26); glocke(t + .4, 90, v * .12, 2.2); return 1; },
  dran(t, v) { glocke(t, 74, v * .13, 1); glocke(t + .16, 81, v * .13, 1.5); return .5; },
  triumph(t, v) { [[62, 0, .25], [62, .25, .15], [62, .4, .15], [69, .55, .5], [66, 1.05, .3], [69, 1.35, .3], [74, 1.65, 1.9]].forEach(([m, o, d]) => { horn(t + o, m, d, v * .16); horn(t + o, m - 12, d, v * .1); }); [66, 69].forEach(m => horn(t + 1.65, m, 1.9, v * .09)); [0, .55, 1.05, 1.65, 1.95, 2.1].forEach(o => trommel(t + o, v * .5, 70)); lauf(t + 1.7, [62, 66, 69, 74, 78, 81, 86], .1, v * .25); glocke(t + 2.4, 93, v * .1, 3); return 3.6; },
  abgesang(t, v) { [[69, 0, .5], [67, .5, .5], [65, 1, .5], [62, 1.5, 1.8]].forEach(([m, o, d]) => horn(t + o, m, d, v * .13)); lauf(t + 1.5, [50, 57, 62, 65], .14, v * .22); return 3.2; },
};
const GROSS = new Set(['schwerter', 'sieg', 'niederlage', 'wunder', 'einsturz', 'pluenderer', 'triumph', 'abgesang', 'krone', 'ausbruch']);
let frei = 0;      // bis dahin ist die Reihe belegt
function spiele(liste, vol = 1) {
  if (!hoerbar()) return;
  const jetzt = ctx.currentTime; let t = Math.max(jetzt + .02, Math.min(frei, jetzt + 1.6)), gross = false;      // schnelle KI-Züge stauen sich nicht auf
  for (const k of liste) { t += KLANG[k](t, vol); gross = gross || GROSS.has(k); }
  frei = t;
  if (gross) { const p = bus.leiser.gain; p.cancelScheduledValues(jetzt); p.setTargetAtTime(.35, jetzt, .12); p.setTargetAtTime(1, t, .8); }
}

// ---------- Spielstand vergleichen ----------
/** Der hörbare Teil eines Spielstands, klein genug für jeden Zug. */
function bild(g, E) {
  const b = { runde: g.round, karte: g.res ? `${g.round}.${g.turn}.${g.res.type}` : '', kampf: g.combatLog ? g.combatLog.id : 0, ereignis: g.eventLog ? g.eventLog.id : 0, felder: 0, waelle: 0, bezirke: 0, staedte: 0, wunder: 0, nebel: 0,
    marker: 0, stufen: 0, tech: g.players.map(p => p.tech).join(), glut: g.vulkan ? g.vulkan.ziele.length : 0, ausbruch: g.vulkan ? g.vulkan.n : 0, traeger: g.krone ? g.krone.teile.filter(t => t.tr).length : 0, ziele: g.sturm ? g.sturm.von.slice() : g.krone ? g.players.map(p => E.crownHome(g, p.id)) : g.players.map(p => p.done.filter(Boolean).length), reich: g.players.map(p => p.gov).join(), haendler: g.players.map(p => p.car.slice()), armeen: g.players.map(p => (p.arm || []).slice()), ende: g.phase === 'over', wer: E.actor(g) };
  for (const k in g.hex) { const h = g.hex[k]; if (h.owner != null) b.felder++; if (h.rf) b.waelle++; if (h.dist) b.bezirke++; if (h.city) { b.staedte++; if (h.city.w) b.wunder++; } if (h.fog) b.nebel++; }
  for (const p of g.players) for (const t of g.types) { b.marker += p.tok[t]; b.stufen += p.lvl[t]; }
  const c = g.res && g.res.combat;
  b.wurf = c ? { ort: `${g.round}.${g.turn}.${c.k}`, a: c.aRoll + '.' + !!c.aRe, d: c.dRoll + '.' + !!c.dRe } : null;
  return b;
}
/** Welche Klänge gehören zum Schritt von a nach b? */
function vergleich(a, b, g, meins) {
  const l = [], EV = { zug: 'pluenderer', rueck: 'pluenderer', markt: 'markt', regierung: 'krone' };
  const zog = (x, y) => y.some((r, i) => r.some((k, j) => k != null && k !== (x[i] || [])[j]));
  if (b.karte && b.karte !== a.karte) l.push('karte');
  if (b.wurf && (!a.wurf || a.wurf.ort !== b.wurf.ort)) l.push('wuerfel');
  else if (b.wurf && (a.wurf.a !== b.wurf.a || a.wurf.d !== b.wurf.d)) l.push('wurf');
  const neuerKampf = b.kampf > a.kampf;
  if (neuerKampf) {
    const c = g.combatLog;
    if (!a.wurf) l.push('wuerfel');
    l.push('schwerter');
    if (meins(c.att)) l.push(c.win ? 'sieg' : 'niederlage'); else if (c.def != null && meins(c.def)) l.push(c.win ? 'niederlage' : 'sieg');
  }
  const ereignis = b.ereignis > a.ereignis;
  if (b.wunder > a.wunder) l.push('wunder'); else if (b.staedte > a.staedte && !neuerKampf) l.push('stadt');
  if (b.nebel < a.nebel) l.push('nebel');
  if (b.bezirke > a.bezirke) l.push('bezirk'); else if (b.waelle > a.waelle) l.push('wall');
  if (b.felder > a.felder && !neuerKampf) l.push('marker');
  if (!neuerKampf && zog(a.armeen, b.armeen)) l.push('schritte');
  if (zog(a.haendler, b.haendler)) l.push(b.haendler.some((r, i) => r.some((k, j) => k != null && k !== (a.haendler[i] || [])[j] && g.hex[k] && g.hex[k].t === 'wasser')) ? 'wasser' : 'hufe');
  if (b.tech !== a.tech) l.push('wissen');
  if (b.stufen > a.stufen) l.push('stufe');
  if (b.reich !== a.reich) l.push('krone');
  if (b.traeger > a.traeger) l.push('fund');
  if (ereignis) { l.push(EV[g.eventLog.ev] || 'markt'); if (b.staedte < a.staedte) l.push('einsturz'); if (b.ausbruch > a.ausbruch) l.push('ausbruch'); else if (b.glut > a.glut) l.push('grollen'); }
  else if (b.marker > a.marker) l.push('muenzen');
  if (b.ende && !a.ende) l.push((g.sturm ? g.sturm.ende === 'sieg' : meins(g.winner)) ? 'triumph' : 'abgesang');
  else {
    if (b.ziele.some((n, i) => n > a.ziele[i])) l.push('ziel');
    if (b.wer !== a.wer && meins(b.wer) && !meins(a.wer)) l.push('dran');
  }
  return l;
}
let letztes = null, inKampf = false;
/** Nach jedem Zug aufrufen. */
function sieh(g) {
  const neu = bild(g, Eiland), alt = letztes; letztes = neu; inKampf = !!neu.wurf;
  if (!alt || !wahl.an) return;
  const l = vergleich(alt, neu, g, host.meins);
  if (!l.length) return;
  if (document.hidden && l.includes('dran')) wecken(['dran']);
  else spiele(l, host.meins(alt.wer) || l.includes('dran') ? 1 : .7);
}
/** Neuer, geladener oder zurückgenommener Stand: nur merken, nichts spielen. */
function merke(g) { letztes = g ? bild(g, Eiland) : null; inKampf = !!(letztes && letztes.wurf); }

// ---------- Meer ----------
let see = null, moewe = 0;
function meerAn() {
  if (see) return;
  see = [];
  const c = ctx, spur = (typ, f, q, vol, rate, hub, tempo, pan) => {
    const s = c.createBufferSource(), fi = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), tiefe = c.createGain();
    s.buffer = rauschen; s.loop = true; s.playbackRate.value = rate; fi.type = typ; fi.frequency.value = f; fi.Q.value = q; g.gain.value = vol; lfo.frequency.value = tempo; tiefe.gain.value = hub;
    lfo.connect(tiefe); tiefe.connect(g.gain); s.connect(fi); fi.connect(g);
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(bus.meer); } else g.connect(bus.meer);
    s.start(c.currentTime, Math.random() * 5); lfo.start(); see.push(s, lfo);
  };
  spur('lowpass', 260, .5, .5, .8, .16, .061, 0);              // Dünung
  spur('bandpass', 720, .6, .15, 1, .12, .097, -.45);          // zwei Brandungen, die gegeneinander laufen
  spur('bandpass', 1150, .6, .1, .87, .085, .129, .5);
  spur('highpass', 4200, .5, .012, 1.1, .011, .097, -.3);      // Gischt
}
function moewen(t) {
  const n = 2 + Math.floor(Math.random() * 3), f = zufall(1150, 1450), v = zufall(.02, .045);
  for (let i = 0; i < n; i++) { const z = t + i * zufall(.32, .42); ton(z, f, .16, v, { typ: 'triangle', nach: f * 1.5, gleit: .1, an: .04, ort: 'meer' }); ton(z + .1, f * 1.5, .3, v, { typ: 'triangle', nach: f * .85, an: .04, ort: 'meer' }); }
}

// ---------- Musik ----------
/* Kleine Weisen in D-Dorisch, Dreivierteltakt. Je Takt ein Akkord der Harfe; Melodie als [Tonhöhe, Schläge]. */
const AKKORD = { d: [50, 57, 62, 65], C: [48, 55, 60, 64], F: [53, 60, 65, 69], G: [43, 55, 59, 62], a: [45, 57, 60, 64] };
const WEISEN = [
  { ak: 'd C d a d F C d', mel: [[74, 2], [76, 1], [79, 1.5], [77, .5], [76, 1], [77, 2], [74, 1], [72, 1], [69, 2], [74, 1], [77, 1], [81, 1], [84, 1.5], [81, .5], [77, 1], [79, 1], [76, 1], [72, 1], [74, 3]] },
  { ak: 'd G d C F G a d', mel: [[69, 1], [74, 1], [77, 1], [79, 2], [83, 1], [81, 1], [77, 1], [74, 1], [76, 3], [77, 1], [81, 1], [84, 1], [83, 1.5], [81, .5], [79, 1], [81, 1], [79, 1], [76, 1], [74, 3]] },
  { ak: 'F C d a G d a d', mel: [[81, 3], [79, 2], [76, 1], [77, 2], [74, 1], [76, 3], [74, 1], [79, 1], [83, 1], [81, 2], [77, 1], [76, 1], [72, 1], [76, 1], [74, 3]] },
  { ak: 'd F C d a G a d', mel: [[74, .5], [76, .5], [77, 1], [76, 1], [77, 1.5], [79, .5], [81, 1], [79, 2], [76, 1], [77, 1], [74, 2], [72, 1], [76, 1], [81, 1], [83, 2], [79, 1], [81, 1], [76, 1], [72, 1], [74, 3]] },
];
const SCHLAG = 60 / 88;
let noten = [], naechste = 0, letzteWeise = -1, trommelT = 0;
/** Legt eine Weise als Liste von Tönen an; Rückgabe: Länge in Sekunden. */
function weise(t0) {
  let i; do i = Math.floor(Math.random() * WEISEN.length); while (i === letzteWeise); letzteWeise = i;
  const w = WEISEN[i], ak = w.ak.split(' '), art = Math.floor(Math.random() * 3), vor = 2 * 3 * SCHLAG, n = [], wackel = () => zufall(-.012, .012);
  const harfe = (t, name, leise) => { const a = AKKORD[name]; [0, 1, 2, 3, 2, 1].forEach((j, s) => n.push([t + s * SCHLAG / 2 + wackel(), 'z', a[j], (s ? .15 : .22) * leise])); };
  harfe(t0, ak[0], .8); harfe(t0 + 3 * SCHLAG, ak[0], .9);
  for (let runde = 0; runde < 2; runde++) {
    const t1 = t0 + vor + runde * 24 * SCHLAG; let b = 0;
    ak.forEach((a, j) => harfe(t1 + j * 3 * SCHLAG, a, 1));
    for (const [m, d] of w.mel) {
      const f = art === 0 || (art === 1 && runde);         // Flöte, Laute oder erst Laute, dann Flöte
      n.push([t1 + b * SCHLAG + wackel(), f ? 'f' : 'z', f ? m : m - (runde ? 0 : 12), f ? .085 : .3, d * SCHLAG]); b += d;
    }
  }
  const ende = t0 + vor + 48 * SCHLAG; [50, 57, 62, 69, 74].forEach((m, j) => n.push([ende + j * .11, 'z', m, .2]));
  noten = n.sort((x, y) => x[0] - y[0]); return ende - t0 + 3;
}
function musikTakt(bis) {
  const t = ctx.currentTime;
  if (!noten.length && t >= naechste) naechste = t + .3 + weise(t + .3) + zufall(7, 16);       // dazwischen gehört die Bühne dem Meer
  while (noten.length && noten[0][0] < bis) {
    const [z, art, m, v, d] = noten.shift(); if (z < t - .1) continue;
    if (art === 'f') floete(Math.max(z, t), m, d, v); else zupf(Math.max(z, t), m, v, 'musik', .45);
  }
  if (!inKampf) { trommelT = 0; return; }
  if (trommelT < t) trommelT = t + .1;                    // solange gekämpft wird, läuft eine Trommel mit
  for (; trommelT < bis; trommelT += SCHLAG * 1.5) { trommel(trommelT, .34, 68, 'musik'); trommel(trommelT + SCHLAG * .75, .18, 92, 'musik'); trommel(trommelT + SCHLAG * 1.12, .14, 92, 'musik'); }
}

// ---------- Ein, aus, laut, leise ----------
const pegel = k => Math.pow(wahl[k] / 100, 1.6) * { musik: 1, klang: 1.1, meer: .5 }[k];
const hoerbar = () => !!ctx && wahl.an && ctx.state === 'running';
function setzePegel(an, zeit = .25) { for (const k in REGLER) bus[k].gain.setTargetAtTime(an ? pegel(k) : 0, ctx.currentTime, zeit); }
let warAn = null;
/** Läuft fünfmal je Sekunde: folgt Partie, Schalter und Sichtbarkeit und legt die nächsten Töne nach. */
function takt() {
  const an = wahl.an && !document.hidden && host.laeuft();
  if (an) {
    ruheSeit = 0;
    if (ctx.state !== 'running') { ctx.resume().catch(() => {}); return; }
    if (warAn !== true) { warAn = true; setzePegel(true, .8); }
    if (wahl.meer) { meerAn(); if (ctx.currentTime > moewe) { if (moewe) moewen(ctx.currentTime + .1); moewe = ctx.currentTime + zufall(14, 45); } }
    if (wahl.musik) musikTakt(ctx.currentTime + .7);
    return;
  }
  if (Date.now() < wachBis) return;
  if (warAn !== false) { warAn = false; setzePegel(false); inKampf = inKampf && host.laeuft(); }
  if (!ruheSeit) ruheSeit = Date.now();
  else if (Date.now() - ruheSeit > 1500 && ctx.state === 'running') ctx.suspend().catch(() => {});       // still heißt auch: kein Akku
}
/** Ruft am Online-Tisch, wenn die Seite im Hintergrund liegt. */
function wecken(liste) {
  if (!ctx || !wahl.an) return;
  wachBis = Date.now() + 3000;
  Promise.resolve(ctx.resume()).then(() => { bus.klang.gain.setTargetAtTime(pegel('klang'), ctx.currentTime, .01); warAn = null; frei = 0; spiele(liste, 1); }).catch(() => {});
}
/** Browser erlauben Ton erst nach einer Eingabe. */
function geste() {
  if (!wahl.an || !host.laeuft()) return;
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    try { aufbau(new C()); } catch (_) { ctx = null; return; }
    naechste = ctx.currentTime + 2; uhr = setInterval(takt, 200);
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  takt();
}
function merkeWahl() { if (host.store) host.store.set(KEY, JSON.stringify(wahl)); zeige(); if (ctx) { warAn = null; takt(); } }
/** Stellt die Taste auf der Karte und den Schalter im Dialog nach. */
function zeige() {
  for (const el of document.querySelectorAll('[data-do="ton"]')) {
    const text = wahl.an ? 'Ton ausschalten' : 'Ton einschalten';
    el.setAttribute('aria-label', text); el.title = text; el.setAttribute('aria-pressed', String(wahl.an));
    el.querySelector('use').setAttribute('href', wahl.an ? '#u-ton' : '#u-stumm'); const s = el.querySelector('span'); if (s) s.textContent = text;
  }
  for (const el of document.querySelectorAll('[data-ton]')) el.disabled = !wahl.an;
}
function schalte() { wahl.an = !wahl.an; merkeWahl(); if (wahl.an) geste(); }
/** Inhalt des Dialogs „Töne und Musik“. */
function dialog() {
  return `<button class="btn big" data-do="ton"><svg class="v" aria-hidden="true"><use href="#u-ton"/></svg><span></span></button><div class="tonr">${Object.keys(REGLER).map(k => `<label><span>${REGLER[k]}</span><input type="range" min="0" max="100" step="5" value="${wahl[k]}" data-ton="${k}"><output>${wahl[k]}</output></label>`).join('')}</div>`;
}
function start(o) {
  host = Object.assign(host, o);
  try { const w = JSON.parse(host.store.get(KEY) || '{}'); if (typeof w.an === 'boolean') wahl.an = w.an; for (const k in REGLER) if (w[k] >= 0 && w[k] <= 100) wahl[k] = +w[k]; } catch (_) {}
  for (const typ of ['click', 'keydown']) document.addEventListener(typ, geste);
  document.addEventListener('visibilitychange', () => { if (ctx) takt(); });
  document.addEventListener('input', e => { const k = e.target.dataset && e.target.dataset.ton; if (!REGLER[k]) return; wahl[k] = +e.target.value; e.target.parentNode.querySelector('output').textContent = wahl[k]; merkeWahl(); });
  document.addEventListener('change', e => { if (e.target.dataset && e.target.dataset.ton === 'klang') spiele(['wuerfel']); });
  zeige();
}
return { start, sieh, merke, schalte, dialog, zeige, wahl, KLANG, WEISEN, bild, vergleich,
  /** Nur für Tests: in einen fremden AudioContext spielen. */
  probe(c, was) { aufbau(c); for (const k in REGLER) bus[k].gain.value = pegel(k); if (was === 'meer') { meerAn(); moewen(1); } else if (was === 'musik') { weise(.1); musikTakt(1e9); } else KLANG[was](.05, 1); },
  get zustand() { return { ctx: ctx && ctx.state, an: warAn, zeit: ctx ? ctx.currentTime : 0, noten: noten.length }; } };
})();
if (typeof module !== 'undefined') module.exports = EilandTon;
