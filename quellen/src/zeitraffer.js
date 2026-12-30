/* Eiland – Zeitraffer: schreibt das Brett Zug für Zug mit und spielt die Partie am Ende noch einmal ab.
   Der Mitschnitt liegt als g.film im Spielzustand, wandert also mit Speichern, Zurücknehmen und Online-Tisch mit.
     film { from: erste Runde, base: Anfangsstand, f: [[Runde, Spieler oder -1 am Rundenende, Änderungen], …] }
   Ein Stand ist eine flache Liste von Einträgen, jede Änderung nennt nur die neuen Werte:
     "q,r"  Feld als kurze Zeichenfolge, siehe feld()
     b0     Plünderer 0, a1.0 Armee 0 von Spieler 1, c1.0 Händler 0 von Spieler 1: jeweils ihr Feld oder leer
     s1     erfüllte Siegkarten von Spieler 1 als Bitfolge
   Im Szenario „Der Vulkan erwacht“ steht in feld() L für Lava und A für Asche, z ist die Liste der glühenden Felder.
   In der versunkenen Krone k0: Bruchstück 0 als Feld „q,r“, „q,r|a1.0“ auf einer Figur oder „q,r|h1“ zu Hause bei Spieler 1.
   In der gemeinsamen Partie dazu t0: wer Lager 0 zerstört hat (Clan + 1), und v: Verwüstung. */
const EilandFilm = (() => {
'use strict';
const E = Eiland, MAX = 700;
const BEZIRKE = Object.keys(E.DISTRICTS), ROHSTOFFE = Object.keys(E.RES), WUNDER = Object.keys(E.WONDER);

// ---------- Mitschreiben ----------
/** n Nebel, o Besitzer, f befestigt, d Bezirk, c Stadt oder C Hauptstadt von, w Weltwunder, l Herr des Freien Orts, r Rohstoff */
function feld(g, h) {
  if (h.fog) return 'n';
  let s = '';
  if (h.owner != null) s += 'o' + h.owner;
  if (h.rf) s += 'f';
  if (h.dist) s += 'd' + BEZIRKE.indexOf(h.dist);
  if (h.city) { s += (h.city.cap ? 'C' : 'c') + h.city.o; if (h.city.w) s += 'w' + WUNDER.indexOf(h.city.w); }
  if (h.town != null && g.towns[h.town].lord != null) s += 'l' + g.towns[h.town].lord;
  if (h.res) s += 'r' + ROHSTOFFE.indexOf(h.res);
  if (h.lava) s += 'L'; if (h.asche) s += 'A';
  return s;
}
function stand(g) {
  const m = {};
  for (const k in g.hex) { const s = feld(g, g.hex[k]); if (s) m[k] = s; }
  g.barbs.forEach((b, i) => { if (b.pos != null) m['b' + i] = b.pos; });
  if (g.sturm) { g.barbs.forEach((b, i) => { if (b.tot) m['t' + i] = String(b.tot); }); if (g.sturm.not) m.v = String(g.sturm.not); }
  if (g.vulkan && g.vulkan.ziele.length) m.z = g.vulkan.ziele.join(' ');
  if (g.krone) g.krone.teile.forEach((t, i) => { m['k' + i] = t.k + (t.heim != null ? '|h' + t.heim : t.tr ? `|${t.tr[1][0]}${t.tr[0]}.${t.tr[2]}` : ''); });
  g.players.forEach(p => {
    (p.arm || []).forEach((k, i) => { if (k != null) m[`a${p.id}.${i}`] = k; });
    p.car.forEach((k, i) => { if (k != null) m[`c${p.id}.${i}`] = k; });
    if (p.done.some(Boolean)) m['s' + p.id] = p.done.map(d => (d ? 1 : 0)).join('');
  });
  return m;
}
function unterschied(a, b) {
  const d = {};
  for (const k in b) if (a[k] !== b[k]) d[k] = b[k];
  for (const k in a) if (b[k] === undefined) d[k] = '';
  return d;
}
function begin(g) { g.film = { from: g.round, base: stand(g), f: [] }; }
/** Führt fn aus, die eine Aktion a ausführt, und hält fest, was sich auf dem Brett geändert hat. */
function mit(g, a, fn) {
  if (!g.film) begin(g);
  const r = g.round, p = a.t === 'end' ? -1 : E.cur(g).id, vor = stand(g), res = fn();
  if (!res.ok) return res;
  const d = unterschied(vor, stand(g)), f = g.film.f, l = f[f.length - 1];
  if (!Object.keys(d).length) return res;
  if (l && l[0] === r && l[1] === p) Object.assign(l[2], d); else f.push([r, p, d]);
  if (f.length > MAX) {      // sehr lange Partie: je zwei Züge zu einem zusammenlegen
    const kurz = [];
    for (let i = 0; i < f.length; i += 2) kurz.push(f[i + 1] ? [f[i + 1][0], -1, Object.assign({}, f[i][2], f[i + 1][2])] : f[i]);
    g.film.f = kurz;
  }
  return res;
}
/** Prüft einen fremden Mitschnitt vom Online-Tisch. Passt er nicht, beginnt er neu. */
function clean(o, hex, n) {
  const ort = v => v === '' || (typeof v === 'string' && Object.prototype.hasOwnProperty.call(hex, v));
  const gut = (k, v) => (Object.prototype.hasOwnProperty.call(hex, k) ? typeof v === 'string' && /^(?:[a-zA-Z]\d{0,2}){0,8}$/.test(v)
    : k === 'z' ? typeof v === 'string' && v.length < 200 && v.split(' ').every(ort) : /^k[1-3]?\d$/.test(k) ? typeof v === 'string' && ort(v.split('|')[0]) && /^[^|]*(?:\|(?:h\d|[ac]\d\.\d))?$/.test(v)
    : /^b1?\d$/.test(k) ? ort(v) : /^t1?\d$/.test(k) ? /^[1-5]?$/.test(v) && +v <= n : k === 'v' ? /^\d{0,3}$/.test(v) : /^[ac]\d\.\d$/.test(k) ? +k[1] < n && ort(v) : /^s\d$/.test(k) && +k[1] < n && /^[01]{0,5}$/.test(v));
  const teil = d => {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
    const out = {}; for (const k of Object.keys(d)) { if (!gut(k, d[k])) return null; out[k] = d[k]; } return out;
  };
  const ganz = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  if (!o || !ganz(o.from, 1, 9999) || !Array.isArray(o.f) || o.f.length > MAX + 1) return undefined;
  const base = teil(o.base), f = [];
  if (!base) return undefined;
  for (const x of o.f) { const d = Array.isArray(x) && ganz(x[0], 1, 9999) && ganz(x[1], -1, n - 1) ? teil(x[2]) : null; if (!d) return undefined; f.push([x[0], x[1], d]); }
  return { from: o.from, base, f };
}

// ---------- Zurückrechnen ----------
/** Liest eine Zeichenfolge aus feld() zurück. Unbekannte Werte zählen als leer. */
function lies(s, n) {
  const w = {}; for (const m of (s || '').matchAll(/([a-zA-Z])(\d*)/g)) w[m[1]] = m[2] === '' ? true : +m[2];
  const wer = v => (v < n ? v : null), stadt = w.C !== undefined ? w.C : w.c;
  return { fog: !!w.n, owner: wer(w.o), rf: !!w.f, dist: BEZIRKE[w.d] || null, city: wer(stadt) != null ? { o: stadt, cap: w.C !== undefined, w: WUNDER[w.w] || null } : null, lord: wer(w.l), res: ROHSTOFFE[w.r] || null, lava: !!w.L, asche: !!w.A };
}
const besitzer = q => (q.owner != null ? q.owner : q.city ? q.city.o : q.lord);
/** Spielstand zum Zeichnen: Gelände und Namen aus der fertigen Partie, alles Bewegliche aus dem Mitschnitt. */
function bild(g, m, runde, pid) {
  const n = g.players.length, hex = {}, towns = g.towns.map(t => ({ ...t })), nats = g.nats.map(t => ({ ...t }));
  for (const k in g.hex) {
    const { lord, ...q } = lies(m[k], n), h = hex[k] = { ...g.hex[k], ...q };
    if (h.town != null) towns[h.town].lord = lord;
    if (h.nat != null) nats[h.nat].holder = h.owner;
  }
  const sturm = g.sturm && { ...g.sturm, not: +m.v || 0, von: g.players.map(p => g.barbs.filter((_, i) => +m['t' + i] === p.id + 1).length), ende: null };
  if (sturm) g.barbs.forEach((b, i) => { hex[b.home].spawn = m['t' + i] ? null : i; });
  const da = v => (v && hex[v] ? v : null);
  const vulkan = g.vulkan && { ...g.vulkan, ziele: (m.z || '').split(' ').filter(da) };
  const krone = g.krone && { ...g.krone, teile: g.krone.teile.map((t, i) => { const [k, w] = (m['k' + i] || t.k).split('|'), z = w && w.match(/\d+/g).map(Number); return { k: da(k) || t.k, tr: w && w[0] !== 'h' && z[0] < n ? [z[0], w[0] === 'a' ? 'arm' : 'car', z[1]] : null, heim: w && w[0] === 'h' && z[0] < n ? z[0] : null }; }) };
  return { ...g, ...(sturm ? { sturm } : {}), ...(vulkan ? { vulkan } : {}), ...(krone ? { krone } : {}), hex, keys: null, towns, nats, round: runde, turn: pid < 0 ? 0 : pid, rundenende: pid < 0, phase: 'over', res: null, queue: [],
    barbs: g.barbs.map((b, i) => ({ ...b, pos: da(m['b' + i]) })),
    players: g.players.map(p => ({ ...p, done: p.done.map((_, i) => (m['s' + p.id] || '')[i] === '1'),
      car: p.car.map((_, i) => da(m[`c${p.id}.${i}`])), arm: p.arm && p.arm.map((_, i) => da(m[`a${p.id}.${i}`])) })) };
}
/** Was in einem Schritt Nennenswertes geschah. Jeder Eintrag: { p Spieler, i Symbol, t Text, k Feld, gross: bekommt eine Marke auf der Zeitleiste }. */
function ereignisse(g, alt, neu, d, pid, name) {
  const n = g.players.length, out = []; let nebel = 0, verloren = 0;
  for (const k in d) {
    const h = g.hex[k];
    if (/^t\d/.test(k) && d[k]) out.push({ p: d[k] - 1, i: 'p-camp', k: g.barbs[+k.slice(1)].home, gross: true, t: 'zerstört ein Lager der Plünderer' });
    if (!h) continue;
    const a = lies(alt[k], n), b = lies(neu[k], n), A = a.city, B = b.city;
    if (a.fog && !b.fog) nebel++;
    if (B && !A) out.push({ p: B.o, k, gross: true, ...(h.fort ? { i: 'p-fort', t: 'nimmt eine Festung ein' } : { i: 'stadt', t: 'gründet eine Stadt' }) });
    else if (A && B && A.o !== B.o) out.push({ p: B.o, i: 'kampf', k, gross: true, t: `erobert eine ${h.fort ? 'Festung' : 'Stadt'} von ${name(A.o)}` });
    else if (A && !B) out.push({ p: A.o, i: 'p-barb', k, gross: true, t: 'verliert eine Stadt an Plünderer' });
    if (B && B.w && !(A && A.w === B.w)) out.push({ p: B.o, i: 'wunder', k, gross: true, t: `errichtet ${E.WONDER[B.w].name}` });
    if (h.town != null && b.lord != null && a.lord !== b.lord) out.push({ p: b.lord, i: 'dorf', k, gross: true, t: `erobert ${E.TOWNS[g.towns[h.town].def].name}` });
    if (h.nat != null && b.owner != null && a.owner !== b.owner) out.push({ p: b.owner, i: 'nat', k, t: `hält ${E.NATURALS[g.nats[h.nat].def].name}` });
    if (a.owner != null && b.owner == null && !B && !b.lava) verloren++;
  }
  if (d.z === '' || (alt.z && d.z)) { const t = Object.keys(d).filter(k => /L/.test(d[k]) && g.hex[k]); if (t.length) out.push({ p: null, i: 'v-vulkan', k: g.vulkan.k, gross: true, t: `Der Vulkan bricht aus, Lava trifft ${t.length} ${t.length === 1 ? 'Feld' : 'Felder'}` }); }
  for (const k in d) if (/^k\d/.test(k)) { const a = (alt[k] || '').split('|')[1] || '', [wo, b = ''] = d[k].split('|'); if (b[0] === 'h' && a !== b) out.push({ p: +b[1], i: 'v-bruch', k: wo, gross: true, t: 'bringt ein Bruchstück der Krone nach Hause' }); else if (b && !a) out.push({ p: +b[1], i: 'v-bruch', k: wo, t: 'findet ein Bruchstück der Krone' }); else if (b && a[1] !== b[1]) out.push({ p: +b[1], i: 'v-bruch', k: wo, gross: true, t: 'raubt ein Bruchstück der Krone' }); }
  if (nebel && pid >= 0) out.push({ p: pid, i: 'nebel', t: 'lüftet den Nebel' });
  if (verloren && pid < 0) out.push({ p: null, i: 'p-barb', t: verloren === 1 ? 'Plünderer überrennen ein Feld' : `Plünderer überrennen ${verloren} Felder` });
  for (const p of g.players) p.done.forEach((_, i) => {
    if ((neu['s' + p.id] || '')[i] === '1' && (alt['s' + p.id] || '')[i] !== '1') out.push({ p: p.id, i: 'sieg', gross: true, t: `erfüllt „${E.VICTORY[g.victory[i]].name}“` });
  });
  return out;
}
/** Bereitet den Mitschnitt zum Abspielen vor: je Schritt { r, pid, stand, felder je Spieler, ev }. Schritt 0 ist der Anfang. */
function schritte(g, name) {
  const n = g.players.length, zaehl = m => { const z = Array(n).fill(0); for (const k in g.hex) { const o = m[k] && besitzer(lies(m[k], n)); if (o != null && o !== '') z[o]++; } return z; };
  let m = { ...g.film.base }; const out = [{ r: g.film.from, pid: -1, m, z: zaehl(m), ev: [] }];
  for (const [r, pid, d] of g.film.f) { const neu = { ...m, ...d }; out.push({ r, pid, m: neu, z: zaehl(neu), ev: ereignisse(g, m, neu, d, pid, name) }); m = neu; }
  const l = out[out.length - 1];
  if (g.winner != null) l.ev = l.ev.concat({ p: g.winner, i: 'krone', gross: true, t: 'gewinnt die Partie' });
  if (g.sturm && g.sturm.ende) l.ev = l.ev.concat({ p: null, i: g.sturm.ende === 'sieg' ? 'krone' : 'p-barb', gross: true, t: g.sturm.ende === 'sieg' ? 'Alle Clans gewinnen gemeinsam' : 'Die Plünderer behalten die Insel' });
  return out;
}
/** Gibt es genug zu zeigen? */
const lohnt = g => !!(g && g.film && g.film.f.length > 1);

// ---------- Abspielen ----------
/** Startet die Wiedergabe in der Leiste el. haken: zeige(Spielstand), markiere(Felder), wappen(pid), name(pid), farbe(pid), symbol(id), ruhig, ende() */
function spiele(el, tafel, g, haken) {
  const S = schritte(g, haken.name), N = S.length - 1, gross = S.map((s, i) => (s.ev.some(e => e.gross) ? i : 0)).filter(Boolean);
  // Rund 45 Sekunden für die ganze Partie, mit kurzem Halt bei jedem wichtigen Ereignis
  const klemm = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), halt = klemm(24000 / gross.length, 380, 1300), sonst = klemm(20000 / Math.max(1, N - gross.length), 50, 420), istGross = new Set(gross);
  let i = 0, tempo = 1, laeuft = false, uhr = 0, weg = false;
  const W = 1000, H = 100, X = j => +(j / N * W).toFixed(1), summe = Math.max(...S.map(s => s.z.reduce((a, b) => a + b, 0)));
  // Gestapelte Flächen: eigene Felder je Clan, als Treppe von Schritt zu Schritt
  const flaechen = g.players.map((_, p) => {
    const y = (s, bis) => +(H - s.z.slice(0, bis).reduce((a, b) => a + b, 0) / summe * H).toFixed(1); let oben = '', unten = '';
    S.forEach((s, j) => { oben += `${j ? `H${X(j)}V` : 'M0 '}${y(s, p + 1)}`; });
    for (let j = N; j >= 0; j--) unten += j === N ? `V${y(S[j], p)}` : `V${y(S[j], p)}H${X(j)}`;
    return `<path d="${oben}${unten}Z" fill="${haken.farbe(p)}"/>`;
  }).join('');
  const letzte = S[N].r, weite = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(w => (letzte - S[0].r) / w <= 6) || 1000, achse = [];
  S.forEach((s, j) => { if ((!j || S[j - 1].r !== s.r) && (!j || s.r % weite === 0) && j / N < .9 && !(j && j / N < .15)) achse.push([j, s.r]); });
  const marken = gross.map(j => { const e = S[j].ev.find(q => q.gross); return `<i style="left:${j / N * 100}%;--c:${e.p == null ? 'var(--mist)' : haken.farbe(e.p)}"></i>`; }).join('');
  el.innerHTML = `<div class="zr-in"><div class="zr-kopf"><b>Eigene Felder je Clan</b><span>${S[0].r > 1 ? `Aufgezeichnet ab Runde ${S[0].r}. ` : ''}Marken oben: Städte, Weltwunder, Eroberungen, ${g.sturm ? 'zerstörte Lager' : g.krone ? 'Bruchstücke' : g.vulkan ? 'Siegkarten, Ausbrüche' : 'Siegkarten'}</span></div>
<div class="zr-bahn"><div class="zr-mk" aria-hidden="true">${marken}</div><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${flaechen}</svg><div class="zr-rest"></div><input type="range" min="0" max="${N}" value="0" step="1" aria-label="Stelle in der Partie"></div>
<div class="zr-achse" aria-hidden="true">${achse.map(([j, r]) => `<span style="left:${j / N * 100}%"${j ? '' : ' class="a"'}>${j ? r : `Runde ${r}`}</span>`).join('')}<span class="z">${letzte}</span></div>
<div class="zr-kn"><button class="btn pri" data-z="los"></button><button class="btn" data-z="vor" aria-label="Voriges Ereignis" title="Voriges Ereignis">${haken.symbol('u-vor')}</button><button class="btn" data-z="nach" aria-label="Nächstes Ereignis" title="Nächstes Ereignis">${haken.symbol('u-nach')}</button><button class="btn" data-z="tempo"></button><button class="btn zr-ende" data-z="ende"><span>Zum </span>Ergebnis</button></div></div>`;
  const regler = el.querySelector('input'), rest = el.querySelector('.zr-rest'), knopf = z => el.querySelector(`[data-z=${z}]`);
  function beschrifte() {
    const ende = i === N && !laeuft; knopf('los').innerHTML = laeuft ? `${haken.symbol('u-pause')}<span>Pause</span>` : ende ? `${haken.symbol('u-undo')}<span>Noch einmal</span>` : `${haken.symbol('u-los')}<span>Abspielen</span>`;
    knopf('tempo').textContent = tempo + '×'; knopf('tempo').setAttribute('aria-label', `Tempo ${tempo}-fach, ändern`); knopf('tempo').title = 'Tempo';
    knopf('vor').disabled = !gross.some(j => j < i); knopf('nach').disabled = !gross.some(j => j > i);
  }
  function text() {
    let j = i; while (j > 0 && !S[j].ev.length && S[j].r >= S[i].r - 1) j--;
    const ev = S[j].ev, wichtig = ev.filter(e => e.gross), liste = (wichtig.length ? wichtig : ev).slice(-3);
    tafel.hidden = !liste.length; tafel.classList.toggle('alt', j !== i);
    const html = liste.map(e => `<div>${e.p == null ? '' : haken.wappen(e.p)}${haken.symbol(e.i)}<span>${e.p == null ? '' : `<b>${haken.name(e.p)}</b> `}${e.t}</span></div>`).join('');
    if (tafel.dataset.j !== String(j)) { tafel.dataset.j = j; tafel.innerHTML = html; }
  }
  function zeichne() {
    const s = S[i]; regler.value = i; regler.setAttribute('aria-valuetext', `Runde ${s.r}`); rest.style.left = i / N * 100 + '%';
    haken.zeige(bild(g, s.m, s.r, s.pid), i); haken.markiere(s.ev.filter(e => e.gross && e.k).map(e => e.k)); text(); beschrifte();
  }
  function weiter() { clearTimeout(uhr); if (!laeuft) return; uhr = setTimeout(() => { if (i < N) i++; if (i >= N) laeuft = false; zeichne(); weiter(); }, (!i ? 700 : istGross.has(i) ? halt : sonst) / tempo); }
  function lauf(an) { laeuft = an; if (an && i >= N) { i = 0; zeichne(); } beschrifte(); weiter(); }
  function gehe(j) { laeuft = false; clearTimeout(uhr); i = klemm(j, 0, N); zeichne(); }
  const tun = { los: () => lauf(!laeuft), vor: () => gehe(gross.filter(j => j < i).pop() || 0), nach: () => gehe(gross.find(j => j > i) || N), tempo() { tempo = tempo === 4 ? 1 : tempo * 2; beschrifte(); weiter(); }, ende: () => haken.ende() };
  el.onclick = e => { const b = e.target.closest('[data-z]'); if (b && !b.disabled) tun[b.dataset.z](); };
  regler.oninput = () => gehe(+regler.value);
  const taste = e => { if (e.key === 'Escape') haken.ende(); else if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); tun.los(); } };
  document.addEventListener('keydown', taste);
  el.hidden = false; tafel.dataset.j = ''; zeichne(); lauf(!haken.ruhig); knopf('los').focus({ preventScroll: true });
  return { zeichne, gehe, get i() { return i; }, get n() { return N; }, schritte: S, aus() { if (weg) return; weg = true; laeuft = false; clearTimeout(uhr); document.removeEventListener('keydown', taste); el.hidden = tafel.hidden = true; el.innerHTML = tafel.innerHTML = ''; } };
}
return { begin, mit, clean, stand, bild, schritte, lohnt, spiele };
})();
if (typeof module !== 'undefined') module.exports = EilandFilm;
