/* Bewegung auf dem Brett: vergleicht zwei Spielstände und nennt alles, was sich auf der Karte geändert hat.
   Die Engine weiß davon nichts, darum gilt dasselbe für eigene Züge, KI-Gegner, Mitspieler am Online-Tisch und den Zeitraffer.
   brett3d.js zeigt die Liste in 3D, flach() unten zeigt sie auf der flachen Karte.
   Eintrag: { art, k Feld, pid Clan, warte: Millisekunden bis zum Beginn, … }. Arten:
   res (was: Rohstoff, bleibt: Naturwunder), marker, bezirk, stadt, wunder, fest, bruch, erobert (von), einsturz (gross: Stadt), nebel, lager,
   ausbruch, lava (war: vorher Asche), asche, glut (hier schlägt der nächste Ausbruch ein), bruchstueck (wie: fund, raub, heim, liegt; siehe g.krone),
   lohn (t: Karte, n, why: Handelsmarker gehen vom Feld auf eine Fokuskarte), kampf (win, fig: angreifende Armee, zurueck: sie rückt nicht ein), anprall (fig: Plünderer), handel (fig, von), ertrag (n) */
const EilandBewegt = (() => {
const NACHBAR = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const DAUER = { res: 1150, marker: 500, bezirk: 600, stadt: 750, wunder: 1300, fest: 500, bruch: 500, erobert: 650, einsturz: 850, nebel: 900, lager: 850, kampf: 650, anprall: 550, handel: 1000, ertrag: 900, lohn: 1300, ausbruch: 1500, lava: 1500, asche: 900, glut: 900, bruchstueck: 1150 };
const VIEL = 40;        // ändert sich mehr auf einmal, war man lange weg: dann nur den neuen Stand zeigen

/** Alles Sichtbare eines Spielstands. */
function bild(g) {
  const hex = {}, fig = {};
  for (const k in g.hex) { const h = g.hex[k]; hex[k] = { n: h.fog, o: h.owner, f: !!h.rf, d: h.dist, c: h.city ? h.city.o : null, w: h.city ? h.city.w : null, r: h.res, s: h.spawn != null, l: h.town != null ? g.towns[h.town].lord : null, nat: h.nat, v: !!h.lava, a: !!h.asche }; }
  g.barbs.forEach((b, i) => { fig['b' + i] = b.pos; });
  g.players.forEach(p => { (p.arm || []).forEach((k, i) => { fig[`a${p.id}.${i}`] = k; }); p.car.forEach((k, i) => { fig[`c${p.id}.${i}`] = k; }); });
  const krone = g.krone ? g.krone.teile.map(t => ({ k: t.k, n: g.hex[t.k].fog, t: t.tr ? t.tr[0] : null, h: t.heim })) : [];
  return { hex, fig, krone, ziele: g.vulkan ? g.vulkan.ziele.slice() : [], runde: g.round, kampf: g.combatLog ? g.combatLog.id : 0, ereignis: g.eventLog ? g.eventLog.id : 0, fahrt: g.fahrt ? g.fahrt.id : 0, her: Math.max(0, ...(g.her || []).map(h => h.id)), tat: Math.max(0, ...(g.taten || []).map(t => t.id)) };
}
const nah = k => { const [q, r] = k.split(',').map(Number); return NACHBAR.map(([a, b]) => (q + a) + ',' + (r + b)); };

/** Was ist von Stand a zu Stand b geschehen? Rückgabe: { liste, dauer }; b gehört zur Partie g. */
function vergleich(a, b, g) {
  const liste = [], add = (art, k, pid, warte, x) => liste.push(Object.assign({ art, k, pid, warte: warte || 0 }, x)), leer = { liste: [], dauer: 0 };
  if (!a || b.runde < a.runde || b.runde > a.runde + 1) return leer;
  const kommt = {}; for (const id in b.fig) if (b.fig[id] != null && b.fig[id] !== a.fig[id]) kommt[b.fig[id]] = id;
  const L = b.kampf > a.kampf ? g.combatLog : null;
  if (L) {
    const pre = `a${L.att}.`; let fig = Object.keys(b.fig).find(id => id.startsWith(pre) && (L.win && L.kind !== 'cap' ? b.fig[id] === L.k : a.fig[id] != null && b.fig[id] == null));
    if (!fig && L.kind === 'cap' && L.win) fig = Object.keys(b.fig).find(id => id.startsWith(pre) && b.fig[id] && nah(L.k).includes(b.fig[id]));
    add('kampf', L.k, L.att, 0, { win: L.win, def: L.def, fig: fig || null, zurueck: L.win && L.kind === 'cap', hauptstadt: L.kind === 'cap' });
  }
  if (b.ereignis > a.ereignis) {
    for (const t of g.taten || []) if (t.id > a.tat && t.von == null && t.k && (t.art === 'cap' || t.ab)) { const fig = Object.keys(b.fig).find(id => id[0] === 'b' && b.fig[id] && b.fig[id] === a.fig[id] && nah(t.k).includes(b.fig[id])); if (fig) add('anprall', t.k, t.an, 0, { fig, n: t.n || 0 }); }
    if (g.eventLog.ev === 'markt') { let i = 0; for (const k in b.hex) if (b.hex[k].d && b.hex[k].o != null) add('ertrag', k, b.hex[k].o, i++ % 8 * 70, { was: b.hex[k].d }); }
  }
  if (b.fahrt > a.fahrt) { const f = g.fahrt; add('handel', f.k, f.pid, 0, { fig: `c${f.pid}.${f.i}`, von: f.von, n: 2 }); }
  { let i = 0; for (const h of g.her || []) if (h.id > (a.her || 0) && h.k && b.hex[h.k]) add('lohn', h.k, h.pid, (h.why === 'Handel' || h.why === 'Eroberung' ? 450 : 0) + i++ * 90, { t: h.t, n: h.n, why: h.why }); }
  const lava = Object.keys(b.hex).filter(k => a.hex[k] && b.hex[k].v && !a.hex[k].v), schlag = k => 450 + lava.indexOf(k) * 170;      // ein Brocken nach dem anderen
  if (lava.length) add('ausbruch', g.vulkan.k, null);
  for (const k of lava) add('lava', k, null, schlag(k), { war: a.hex[k].a });
  { let i = 0; for (const k in b.hex) if (a.hex[k] && a.hex[k].v && !b.hex[k].v) add('asche', k, null, 100 + i++ * 90); }
  if (g.vulkan) { let i = 0; for (const k of b.ziele) if (!(a.ziele || []).includes(k)) add('glut', k, null, i++ * 130); }
  b.krone.forEach((B, i) => { const A = (a.krone || [])[i]; if (!A) return;
    if (B.h != null && A.h !== B.h) add('bruchstueck', B.k, B.h, 420, { wie: 'heim' });
    else if (B.t != null && A.t !== B.t) add('bruchstueck', B.k, B.t, 480, { wie: A.t != null || A.h != null ? 'raub' : 'fund' });
    else if (B.t == null && B.h == null && A.t != null) add('bruchstueck', B.k, null, 300, { wie: 'liegt' }); });
  let neuland = 0;
  for (const k in b.hex) {
    const A = a.hex[k], B = b.hex[k]; if (!A || B.n) continue;
    if (A.n) { if (!neuland++) add('nebel', k, null); continue; }
    const wer = B.o != null ? B.o : B.c != null ? B.c : B.l, vor = A.o != null ? A.o : A.c != null ? A.c : A.l, warte = B.v ? schlag(k) + 720 : L && L.k === k ? 330 : kommt[k] ? 380 : 0;
    if (A.r && !B.r && wer != null) add('res', k, wer, warte + 120, { was: A.r });
    if (B.nat != null && B.o != null && A.o !== B.o) add('res', k, B.o, warte + 120, { was: null, nat: B.nat, bleibt: true });
    if (A.s && !B.s) add('lager', k, null, warte);
    if (vor != null && wer == null) add('einsturz', k, vor, warte, { gross: A.c != null });
    else if (vor != null && vor !== wer) add('erobert', k, wer, warte, { von: vor });
    else if (A.c == null && B.c != null) add('stadt', k, wer, warte);
    else if (vor == null && wer != null) add(B.l != null ? 'erobert' : B.d ? 'bezirk' : 'marker', k, wer, warte);
    else if (B.d && A.d !== B.d) add('bezirk', k, wer, warte);
    else if (B.w && A.w !== B.w) add('wunder', k, wer, warte);
    else if (B.f && !A.f) add('fest', k, wer, warte);
    else if (A.f && !B.f && B.o != null) add('bruch', k, wer, 200);
  }
  if (liste.filter(t => !['ertrag', 'lohn', 'lava', 'asche', 'glut'].includes(t.art)).length > VIEL) return leer;
  return { liste, dauer: Math.max(0, ...liste.map(t => t.warte + DAUER[t.art])) };
}

let letztes = null;
/** Nach jeder Änderung vor dem Zeichnen aufrufen: Was ist seit dem letzten Aufruf geschehen? */
function sieh(g) { const neu = bild(g), alt = letztes; letztes = neu; return alt && Object.keys(alt.hex).length === Object.keys(neu.hex).length ? vergleich(alt, neu, g) : { liste: [], dauer: 0 }; }
/** Neuer, geladener oder zurückgenommener Stand: beim nächsten Zeichnen nichts abspielen. */
function vergiss() { letztes = null; }

// ---------- Über der Karte: Gutschrift am Wappen ----------
/** Ein Rohstoff kommt beim Clan an: Das Wappen leuchtet, darunter steht „+1“. el: Schaltfläche des Clans */
function gutschrift(el, symbol, farbe, n = 1) {
  if (!el || !document.body.animate) return;
  const b = el.getBoundingClientRect(), d = document.createElement('div'); d.className = 'plus1'; d.setAttribute('aria-hidden', 'true'); d.style.setProperty('--c', farbe);
  d.innerHTML = `<b>+${n}</b><svg><use href="#${symbol}"/></svg>`; d.style.left = Math.max(34, Math.min(innerWidth - 34, b.left + Math.min(b.width / 2, 40))) + 'px'; const unten = b.top > innerHeight / 2, y = unten ? b.top - 40 : b.bottom; d.style.top = y + 'px'; document.body.append(d);      // unten am Bildrand steht es über der Anzeige
  d.animate([{ transform: 'translate(-50%,-14px) scale(.3)', opacity: 0 }, { transform: 'translate(-50%,8px) scale(1.18)', opacity: 1, offset: .2 }, { transform: 'translate(-50%,6px) scale(1)', opacity: 1, offset: .75 }, { transform: 'translate(-50%,0) scale(.9)', opacity: 0 }], { duration: 1300, easing: 'ease-out' }).onfinish = () => d.remove();
}

// ---------- Flache Karte ----------
const NS = 'http://www.w3.org/2000/svg', laufend = new Map();
/** Spielt die Liste auf der flachen Karte ab. o: ebene (SVG-Gruppe), ort(k), farbe(pid), ecken, vulkan (Feld), alt(k): Bild des Felds vorher, resVon(t), flug(symbol, k, pid) */
function flach(liste, o) {
  if (!o.ebene.animate) return;
  const neu = (k, html) => { const e = document.createElementNS(NS, 'g'), [x, y] = o.ort(k), i = document.createElementNS(NS, 'g'); e.setAttribute('transform', `translate(${x.toFixed(1)},${y.toFixed(1)})`); i.innerHTML = html; e.append(i); o.ebene.append(e); return i; };
  const spiel = (e, bilder, ms, warte = 0, easing = 'ease-out') => { e.style.transformOrigin = '0 0'; e.animate(bilder, { duration: ms, delay: warte, easing, fill: 'both' }).onfinish = () => e.parentNode && e.parentNode.remove(); };
  const ring = (k, f, warte, gross = 1.25) => spiel(neu(k, `<polygon points="${o.ecken}" fill="${f}" fill-opacity=".25" stroke="${f}" stroke-width="5"/>`), [{ transform: 'scale(.25)', opacity: 0 }, { opacity: 1, offset: .25 }, { transform: `scale(${gross})`, opacity: 0 }], 620, warte);
  const brocken = (k, farben, n, warte, weit = 34) => { for (let i = 0; i < n; i++) { const a = i / n * 6.283 + Math.random(), r = weit * (.6 + Math.random() * .6), s = 2.5 + Math.random() * 3.5, x = Math.cos(a) * r, y = Math.sin(a) * r * .7; spiel(neu(k, `<rect x="${-s}" y="${-s}" width="${2 * s}" height="${2 * s}" rx="1.5" fill="${farben[i % farben.length]}"/>`), [{ transform: 'translate(0,0)', opacity: 0 }, { transform: `translate(${x * .7}px,${y * .7 - 16}px) rotate(${i * 70}deg)`, opacity: 1, offset: .4 }, { transform: `translate(${x}px,${y + 8}px) rotate(${i * 140}deg) scale(.4)`, opacity: 0 }], 650 + Math.random() * 250, warte); } };
  const zeichen = (k, id, warte, text = '') => spiel(neu(k, `<circle r="17" fill="#081c23" stroke="#eef4ef" stroke-width="2"/><use href="#${id}" x="-11" y="-11" width="22" height="22" style="color:#eef4ef"/>${text ? `<text x="21" y="6" class="plus">${text}</text>` : ''}`), [{ transform: 'translate(0,0) scale(.2)', opacity: 0 }, { transform: 'translate(0,-18px) scale(1.15)', opacity: 1, offset: .25 }, { transform: 'translate(0,-24px)', opacity: 1, offset: .7 }, { transform: 'translate(0,-38px)', opacity: 0 }], 950, warte);
  const staub = ['#cdb58b', '#a48b65', '#e7d6b4'], glut = ['#ffc83d', '#ff8a3c', '#fff3b0'];
  for (const t of liste) {
    const f = t.pid != null ? o.farbe(t.pid) : '#eef4ef';
    if (t.art === 'lohn') continue;      // fliegt über der Karte, siehe lohnFlug() in ui.js
    if (t.art === 'res') setTimeout(() => o.flug(o.resVon(t), t.k, t.pid), t.warte);
    else if (t.art === 'kampf') { zeichen(t.k, t.win ? 'v-kampf' : 'v-schutz', 120); brocken(t.k, glut, 9, 200); ring(t.k, t.win ? '#ff4d4d' : t.def != null ? o.farbe(t.def) : '#eef4ef', 200); }
    else if (t.art === 'einsturz' || t.art === 'lager' || t.art === 'bruch') {
      const alt = t.art !== 'bruch' && o.alt(t.k); if (alt) spiel(neu(t.k, alt), [{ transform: 'none', opacity: 1 }, { transform: 'translate(-3px,1px) rotate(-3deg)', offset: .2 }, { transform: 'translate(3px,4px) rotate(4deg)', offset: .4 }, { transform: 'translate(0,16px) scale(1,.25)', opacity: 0 }], 700, t.warte);
      brocken(t.k, staub.concat(f), t.gross ? 14 : 8, t.warte + 120); if (t.art === 'lager') zeichen(t.k, 'p-camp', t.warte);
    } else if (t.art === 'anprall') { zeichen(t.k, t.n ? 'v-marker' : 'v-schutz', 180, t.n ? '−' + t.n : ''); brocken(t.k, glut, 7, 180); }
    else if (t.art === 'handel') { zeichen(t.k, 'v-marker', 420, '+2'); ring(t.k, f, 420); }
    else if (t.art === 'ausbruch') { ring(t.k, '#ff5a2b', 0, 2.8); brocken(t.k, glut.concat('#ff5a2b'), 18, 60, 80); }
    else if (t.art === 'lava') { const [x0, y0] = o.ort(o.vulkan), [x1, y1] = o.ort(t.k); spiel(neu(t.k, '<circle r="9" fill="#ff5a2b" stroke="#ffd45e" stroke-width="3"/>'), [{ transform: `translate(${x0 - x1}px,${y0 - y1 - 10}px) scale(.5)` }, { transform: `translate(${(x0 - x1) / 2}px,${(y0 - y1) / 2 - 60}px) scale(1.5)`, offset: .5 }, { transform: 'none' }], 720, t.warte, 'linear'); brocken(t.k, glut, 10, t.warte + 720); ring(t.k, '#ff5a2b', t.warte + 720, 1.6); }
    else if (t.art === 'asche') zeichen(t.k, 'v-asche', t.warte);
    else if (t.art === 'glut') ring(t.k, '#ff5a2b', t.warte, 1.4);
    else if (t.art === 'bruchstueck') { zeichen(t.k, 'v-bruch', t.warte); if (t.wie !== 'liegt') { ring(t.k, '#ffc83d', t.warte, t.wie === 'heim' ? 2 : 1.25); brocken(t.k, glut, t.wie === 'heim' ? 14 : 7, t.warte); } }
    else if (t.art === 'ertrag') zeichen(t.k, 'v-marker', t.warte);
    else if (t.art === 'nebel') ring(t.k, '#eef4ef', 0, 2.6);
    else { ring(t.k, f, t.warte, t.art === 'stadt' || t.art === 'wunder' ? 1.7 : 1.25); if (t.art !== 'marker') brocken(t.k, t.art === 'wunder' ? glut : staub, t.art === 'wunder' ? 14 : 8, t.warte); }
  }
}
/** Lässt Figuren auf der flachen Karte laufen. Die Karte wird bei jedem Stand neu gezeichnet, darum setzt jede Bewegung danach dort fort, wo sie war.
    neu: Figur → [dx, dy, Dauer, zurück, warte], Weg vom alten Platz (zurück: sie stößt nur vor und kehrt um) */
function laufe(wurzel, neu) {
  const jetzt = performance.now(); for (const id in neu) laufend.set(id, { w: neu[id], t0: jetzt });
  for (const [id, l] of laufend) {
    const [dx, dy, ms, zurueck, warte = 0] = l.w, t = jetzt - l.t0, es = wurzel.querySelectorAll(`[data-fig="${id}"]`), e = es[0]; if (!e || !e.animate || t > ms + warte) { laufend.delete(id); continue; }
    const weg = `translate(${dx}px,${dy}px)`, bilder = zurueck ? [{ transform: 'none' }, { transform: weg, offset: .45 }, { transform: 'none' }] : dx || dy ? [{ transform: weg }, { transform: 'none' }] : [{ transform: 'scale(.1)', opacity: 0 }, { transform: 'none', opacity: 1 }];
    for (const x of es) x.animate(bilder, { duration: ms, delay: warte, easing: 'ease-in-out', fill: 'backwards' }).currentTime = t;      // samt Bruchstück, das sie trägt
  }
}
return { bild, vergleich, sieh, vergiss, gutschrift, flach, laufe, DAUER, NACHBAR };
})();
if (typeof module !== 'undefined') module.exports = EilandBewegt;
