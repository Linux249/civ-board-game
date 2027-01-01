/* Eiland – Oberfläche: Karte, Fokusleiste, Dialoge. Spielregeln stehen in der Engine. */
(() => {
'use strict';
const E = Eiland;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = 36, W = Math.sqrt(3) * S;
const poly = s => Array.from({ length: 6 }, (_, i) => { const a = Math.PI / 180 * (60 * i - 90); return (s * Math.cos(a)).toFixed(1) + ',' + (s * Math.sin(a)).toFixed(1); }).join(' ');
const P_HL = poly(S * 0.87), P_HLI = poly(S * 0.76), P_FULL = poly(S), P_IN = poly(S * 0.8), P_FOAM = poly(S * 1.24);
const hx = h => [W * (h.q + h.r / 2), 1.5 * S * h.r];
const MODALS = ['combat', 'combatEnd', 'sageEnd', 'over', 'setup'];

let film = null, filmBild = null;      // laufender Zeitraffer und der Spielstand, den er gerade zeigt
let g = null, preview = true, undo = null, undoKey = '', lastActor = -1, modal = null, toastT = 0, spot = null;
let seen = { combat: 0, event: 0, sage: 0, over: false };
const setup = { n: 2, len: 2, form: 'insel', sturm: false, szene: null, x: true, sagen: true, uhr: false, frist: 300, p: [{ name: '', clan: 'morgenflut', ki: 0 }, { name: '', clan: 'sturmwacht', ki: 2 }, { name: '', clan: 'kornmark', ki: 2 }, { name: '', clan: 'hainbund', ki: 2 }, { name: '', clan: 'sternleser', ki: 2 }] };
const view = { x: 0, y: 0, s: 1, user: false };

// Online: Zustand der Verbindung zum Tisch (siehe net.js)
const N = EilandNet;
const net = { be: null, st: 'idle', code: null, meta: null, rev: 0, srev: 0, live: false, unsub: null, tables: null, dirty: false, writing: false, timer: 0, wait: 0, fails: 0, resume: null, busy: false, stale: false, unlist: null, wish: null, ankunft: null, fremd: null, ki: 0, versatz: 0, springt: false, warte: 0, wartend: null };
let tab = 'local';
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (_) {} },
};
/** Gilt nur für diesen Tab, denn in jedem kann eine andere Partie offen sein. */
const tabStore = {
  get(k) { try { return sessionStorage.getItem(k); } catch (_) { return null; } },
  set(k, v) { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (_) {} },
};
const seatOf = pid => (net.meta && net.meta.seats[pid]) || null;
/** Stufe des KI-Gegners auf diesem Platz, 0 für Menschen. Online steht sie am Tisch, sonst im Spielstand. */
const kiOf = pid => { const s = net.code ? seatOf(pid) : g && g.players[pid]; return s && EilandKI.LEVELS[s.ki] ? s.ki : 0; };
/** Gehört dieser Platz zu diesem Gerät? An einem Gerät gehören alle Menschen dazu. */
const isMine = pid => (net.code ? !!(net.be && seatOf(pid) && seatOf(pid).uid === net.be.uid) : !kiOf(pid));
/** Darf dieses Gerät gerade handeln? */
const mine = () => (!net.code || net.live) && !g.fern && isMine(E.actor(g)) && !abgelaufen();
/** Wessen Fokusleiste unten liegt: wer am Zug ist, sonst der eigene Platz. */
function viewPid() {
  if (preview) return 0;
  const a = E.actor(g);
  if (isMine(a)) return a;
  const own = g.players.find(p => isMine(p.id));
  return own ? own.id : a;
}
const previewGame = () => E.newGame({ seed: 20261228, x: true, form: setup.form, szene: setup.szene, players: [{ clan: 'morgenflut' }, { clan: 'sturmwacht' }, { clan: 'kornmark' }] });

const clan = pid => E.CLANS[g.players[pid].clan];
const col = pid => clan(pid).color;
const pname = pid => esc(g.players[pid].name);
const terrName = n => E.TERRAIN[E.SLOT_TERRAIN[Math.max(1, Math.min(5, n)) - 1]].name;
const who = pid => `<span class="pg" style="--c:${col(pid)}"><i></i>${pname(pid)}</span>`;
const icon = (id, cls = '') => `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;
/** Abzeichen einer Kartenstufe: überall dasselbe Schild mit römischer Zahl. */
const stufe = (n, cls = '') => `<svg class="lv ${cls}" aria-hidden="true"><use href="#lv-${n}"/></svg>`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const tn = t => E.TYPE_NAME[t].replace('\u00AD', '');      // Kartenname ohne Trennzeichen für Fließtext
const armyMode = r => r && r.type === 'wehr' && r.mode === 'army';
const calm = () => window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;

// ---------- Symbole und Begriffe ----------
/** Zweifarbiges Wertsymbol; der Titel erscheint für Vorleseprogramme. */
const v = (id, label = '') => `<svg class="v"${id === 'p-fort' ? ' style="color:#b8c2ce"' : ''} ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}><use href="#${/^[a-z]+-/.test(id) ? id : 'v-' + id}"/></svg>`;
const resIcon = r => v('r-' + r);
const TCOL = { weide: '#a9d06b', feld: '#ecc956', wald: '#4c9159', huegel: '#d5805a', berg: '#98a3b2', wasser: '#17536a', nat: '#8d86b8', fog: '#17323b', lava: '#c9502a', vulkan: '#7a6670' };
/** Kleines Hexfeld im Geländelook. */
const hexIcon = (t, art = t) => `<svg class="hexi" viewBox="-33 -37 66 74" aria-hidden="true"><polygon points="${P_FULL}" fill="${TCOL[t]}" stroke="#081c23" stroke-width="3" stroke-linejoin="round"/><use href="#t-${art}" x="-36" y="-36" width="72" height="72"/></svg>`;
const crest = (key, cls = '') => `<span class="crest ${cls}" style="--c:${E.CLANS[key].color};--k:${E.CLANS[key].ink}"><svg aria-hidden="true"><use href="#c-${key}"/></svg></span>`;
const crestOf = (pid, cls) => crest(g.players[pid].clan, cls);
/** Schlüsselbegriffe: Symbol im Text, Erklärung beim Darüberfahren oder Antippen. */
/*BEGRIFFE*/

// ---------- Karte ----------
const EDGE = [[1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1]];      // Nachbar hinter Kante i (von Ecke i zu Ecke i+1)
const corner = (i, s) => { const a = Math.PI / 180 * (60 * i - 90); return [s * Math.cos(a), s * Math.sin(a)]; };
const ownerOf = h => (h.owner != null ? h.owner : h.city ? h.city.o : h.town != null ? g.towns[h.town].lord : null);
let lastSig = null, brett = null, brett3d = null;      // brett: das 3D-Brett, solange es zu sehen ist
/** Neuer, geladener oder zurückgenommener Stand: nichts davon als Zug vertonen oder abspielen. */
function gemerkt(zurueck) { EilandTon.merke(g); EilandBewegt.vergiss(); unterwegs = {}; bewegtBis = 0; clearTimeout(kino); kino = 0; if (zurueck) meldungen.zurueck(); else meldungen.beginne(); scheinwerfer(false); spotEv = g && g.eventLog ? g.eventLog.id : 0; }
let bewegtBis = 0;      // so lange läuft auf der Karte noch etwas
let spotEv = 0, spotT = 0;      // Plünderer ziehen: zuletzt abgedunkeltes Ereignis, Uhr bis es wieder hell wird
const flugzielEl = (pid, was) => (!film && pid === vorratPid() && !$('vorrat').hidden ? $('vorrat').querySelector(`[data-r="${was}"]`) : $('chips').children[pid]);
/** Hier kommt ein Rohstoff an: beim eigenen Clan im Vorrat, sonst am Wappen. */
function angekommen(pid, was) {
  if (film || !g || !g.players[pid]) return;
  if (pid === vorratPid()) { if (unterwegs[was]) unterwegs[was]--; renderVorrat(); const e = $('vorrat').querySelector(`[data-r="${was}"]`); if (e && e.animate && !calm()) e.animate([{ transform: 'none' }, { transform: 'scale(1.55)', offset: .3 }, { transform: 'none' }], { duration: 480, easing: 'ease-out' }); if (e) EilandBewegt.gutschrift(e, 'r-' + was, col(pid)); }
  else EilandBewegt.gutschrift($('chips').children[pid], 'r-' + was, col(pid));
}
const resVon = t => t.was || E.NATURALS[g.nats[t.nat].def].res;
/** Was seit dem letzten Zeichnen geschah, zum Abspielen auf der Karte. */
function neueBewegung() {
  const n = EilandBewegt.sieh(g); lohnNeu = n.liste.filter(t => t.art === 'lohn'); if (!n.liste.length || calm() || document.hidden) return [];
  bewegtBis = performance.now() + n.dauer;
  if (!film) for (const t of n.liste) if (t.art === 'res' && !t.bleibt && t.pid === vorratPid()) { unterwegs[t.was] = (unterwegs[t.was] || 0) + 1; const u = unterwegs; setTimeout(() => { if (u === unterwegs && u[t.was]) { u[t.was] = 0; renderVorrat(); } }, 3500); }      // die Zahl springt erst, wenn der Rohstoff da ist
  renderVorrat();
  return n.liste;
}
function renderMap() {
  if (filmFremd()) return;
  const taten = neueBewegung();
  const my = !preview && mine(), r = g.res, me = E.cur(g), opts = new Set(my ? E.hexOptions(g) : []);
  const atk = r && r.type === 'wehr' && r.mode === 'attack';
  const info = my && armyMode(r) && r.sel != null && !r.combat ? E.armyInfo(g, me.id, r.sel, r) : null;
  const lohn = film ? new Map() : lohnMarken(my, opts, atk, info);
  const carts = {}, arms = {};
  g.players.forEach(p => {
    p.car.forEach((c, i) => { if (c != null) (carts[c] = carts[c] || []).push({ pid: p.id, i }); });
    (p.arm || []).forEach((a, i) => { if (a != null) (arms[a] = arms[a] || []).push({ pid: p.id, i }); });
  });
  const selHex = !r || r.sel == null ? null : r.type === 'handel' ? me.car[r.sel] : armyMode(r) ? me.arm[r.sel] : null;
  if (brett) {
    const felder = new Map([...opts].map(k => [k, g.hex[k].fog ? 'nebel' : atk || (info && info.get(k) && info.get(k).kind === 'attack') ? 'angriff' : 'ziel']));
    if (kampfFeld && g.hex[kampfFeld]) felder.set(kampfFeld, 'angriff');      // Kampfort leuchtet rot, der Rest tritt zurück
    ghostOf = null;
    brett.update(g, { felder, farbe: col, tinte: pid => clan(pid).ink, stil: pid => g.players[pid].clan, nat: i => E.NATURALS[g.nats[i].def], ort: i => E.TOWNS[g.towns[i].def], taten, knapp: !!film, lohn, wahl: selHex, wahlFarbe: col(me.id), wahlArt: r && r.type === 'handel' ? 'haendler' : 'armee' });
    if (hoverK) hoverHex(g.hex[hoverK] ? hoverK : null);
    return;
  }
  const keys = Object.keys(g.hex).sort((a, b) => g.hex[a].r - g.hex[b].r || g.hex[a].q - g.hex[b].q);
  const sig = {};
  let sea = '', foam = '', low = '', tops = '', bd0 = '', bd1 = '', marks = '', pieces = '', plund = '';
  for (const k of keys) {
    const h = g.hex[k], [x, y] = hx(h), at = `transform="translate(${x.toFixed(1)},${y.toFixed(1)})"`;
    if (opts.has(k)) { const kind = info && info.get(k) ? info.get(k).kind : ''; marks += `<g ${at} class="hl${h.fog ? ' exp' : atk || kind === 'attack' ? ' atk' : ''}"><polygon class="k" points="${P_HL}"/><polygon class="f" points="${P_HL}"/><polygon class="w" points="${P_HLI}"/></g>`; }
    else if (opts.size && !h.fog) marks += `<polygon ${at} class="dun" points="${P_FULL}"/>`;
    if (h.fog) { sea += `<g data-k="${k}" ${at}><polygon class="t-fog" points="${P_FULL}"/><use href="#t-fog" x="-36" y="-36" width="72" height="72"/></g>`; continue; }
    if (h.t === 'wasser') { sea += `<g data-k="${k}" ${at}><polygon class="t-wasser" points="${P_FULL}"/><use href="#t-wasser" x="-36" y="-36" width="72" height="72"/></g>`; }
    else {
      const bare = h.town == null && !h.city && !h.fort;
      foam += `<polygon ${at} class="foamy" points="${P_FOAM}"/>`;
      low += `<polygon transform="translate(${x.toFixed(1)},${(y + 8).toFixed(1)})" class="side3" points="${P_FULL}"/>`;
      const art = istVulkan(h) ? 'vulkan' : h.lava ? 'lava' : h.t;
      tops += `<g data-k="${k}" ${at}><polygon class="tile t-${h.nat != null ? 'nat' : h.asche ? 'asche' : art}" points="${P_FULL}"/><use href="#t-${art}" x="-36" y="-36" width="72" height="72"${bare && !h.dist ? '' : ' opacity=".38"'}/></g>`;
    }
    const o = ownerOf(h);
    if (o != null) {
      const c = col(o);
      tops += `<polygon ${at} class="nopt" points="${P_FULL}" fill="${c}" fill-opacity=".3"/>`;
      for (let i = 0; i < 6; i++) {
        const n = g.hex[E.key(h.q + EDGE[i][0], h.r + EDGE[i][1])];
        if (n && !n.fog && ownerOf(n) === o) continue;
        const [ax, ay] = corner(i, S * 0.9), [bx, by] = corner(i + 1, S * 0.9), d = `M${(x + ax).toFixed(1)} ${(y + ay).toFixed(1)}L${(x + bx).toFixed(1)} ${(y + by).toFixed(1)}`;
        bd0 += d; bd1 += `<path class="bd1" stroke="${c}" d="${d}"/>`;
      }
    }
    let s = '';
    if (glueht(k)) tops += `<polygon ${at} class="hglut" points="${P_IN}"/>`;
    if (h.asche) s += `<use href="#v-asche" x="9" y="-26" width="19" height="19"/>`;
    if (h.owner != null) {
      const c = col(h.owner), ink = clan(h.owner).ink;
      if (h.dist) s += `<path d="M-13 12V-5L0-16 13-5V12z" fill="${c}" stroke="#081c23" stroke-width="2.4" stroke-linejoin="round"/><use href="#i-${h.dist}" x="-8.500" y="-7" width="17" height="17" style="color:${ink}"/>`;
      if (h.rf) s += `<use href="#v-fest" x="${h.dist ? 8 : -10}" y="${h.dist ? 3 : -11}" width="20" height="20"/>`;
    }
    if (h.spawn != null) s += `<use href="#p-camp" x="-10" y="${E.barbAt(g, k) ? 12 : -6}" width="20" height="16"/>`;
    if (h.nat != null) s += `<use href="#v-nat" x="-15" y="-21" width="30" height="30"/><use href="#r-${E.NATURALS[g.nats[h.nat].def].res}" x="-9" y="9" width="18" height="18"/>`;
    if (h.res) s += `<circle cy="15" r="11" fill="#eef4ef" stroke="#081c23" stroke-width="1.800"/><use href="#r-${h.res}" x="-8" y="7" width="16" height="16"/>`;
    if (h.town != null) {
      const t = g.towns[h.town];
      s += `<use href="#p-dorf" x="-24" y="-27" width="48" height="38"/>${lohn.has(k) ? '' : `<circle cy="13" r="12.500" fill="#081c23" stroke="${t.lord != null ? col(t.lord) : '#ffc83d'}" stroke-width="2.600"/><use href="#i-${E.TOWNS[t.def].type}" x="-8" y="5" width="16" height="16" style="color:#eef4ef"/>`}`;
    }
    if (h.fort) s += `<use href="#p-fort" x="-22" y="-25" width="44" height="44" style="color:${h.city ? col(h.city.o) : '#8b97a4'}"/>`;
    else if (h.city) s += `<use href="#${h.city.cap ? 'p-cap' : 'p-city'}" x="${h.city.cap ? -24 : -20}" y="${h.city.cap ? -28 : -23}" width="${h.city.cap ? 48 : 40}" height="${h.city.cap ? 48 : 40}" style="color:${col(h.city.o)}"/>`;
    if (h.city && h.city.w) s += `<circle cx="17" cy="13" r="11" fill="#081c23"/><use href="#v-wunder" x="8.500" y="4" width="17" height="17"/>`;
    if (E.barbAt(g, k)) plund += `<g ${at}><use data-fig="b${g.barbs.findIndex(b => b.pos === k)}" href="#p-barb" x="-18" y="-22" width="36" height="36"/></g>`;      // über dem Schleier, siehe scheinwerfer()
    (carts[k] || []).forEach((c, j) => { s += `<use data-fig="c${c.pid}.${c.i}" href="#p-cart" x="${-3 - j * 12}" y="7" width="27" height="22" style="color:${col(c.pid)}"/>${traegt(c.pid, 'car', c.i) ? `<use data-fig="c${c.pid}.${c.i}" href="#v-bruch" x="${3 - j * 12}" y="-7" width="17" height="17"/>` : ''}`; });
    (arms[k] || []).forEach((a, j) => { s += `<use data-fig="a${a.pid}.${a.i}" href="#p-army" x="${-30 + j * 11}" y="-31" width="27" height="32" style="color:${col(a.pid)}"/>${traegt(a.pid, 'arm', a.i) ? `<use data-fig="a${a.pid}.${a.i}" href="#v-bruch" x="${-14 + j * 11}" y="-41" width="17" height="17"/>` : ''}`; });
    if (g.krone) { E.crownAt(g, k).forEach((_, j) => { s += `<circle cx="${j * 13}" cy="1" r="15" fill="#081c23" stroke="#ffc83d" stroke-width="2"/><use href="#v-bruch" x="${j * 13 - 11}" y="-10" width="22" height="22"/>`; }); const heim = h.city && h.city.cap ? E.crownHome(g, h.city.o) : 0; for (let j = 0; j < heim; j++) s += `<use href="#v-bruch" x="${j * 15 - heim * 7.5}" y="-38" width="16" height="16"/>`; }
    sig[k] = `${h.lava ? 'L' : ''}${h.asche ? 'A' : ''}${h.owner}|${h.rf}|${h.dist}|${h.city ? h.city.o + (h.city.w || '') : ''}|${h.town != null ? g.towns[h.town].lord : ''}`;
    if (s) pieces += `<g ${at}><g data-teile="${k}"${lastSig && lastSig[k] !== undefined && lastSig[k] !== sig[k] ? ' class="pop"' : ''}>${s}</g></g>`;
    if (selHex === k) marks += `<polygon ${at} class="selc" points="${P_IN}"/>`;
    if (kampfFeld === k) marks += `<g ${at}><polygon class="kampfz" points="${P_IN}"/><polygon class="kampfz2" points="${P_IN}"/></g>`;
  }
  for (const [k, l] of lohn) { const h = g.hex[k]; if (h) { const [x, y] = hx(h); pieces += `<g transform="translate(${x.toFixed(1)},${(y + (h.fog ? 0 : 17)).toFixed(1)})">${lohnSchild(l)}</g>`; } }
  lastSig = sig;
  const vorherBild = new Map(taten.filter(t => t.art === 'einsturz' || t.art === 'lager').map(t => { const e = $('hexes').querySelector(`[data-teile="${t.k}"]`); return [t.k, e ? e.innerHTML.replace(/ data-fig="[^"]*"/g, '') : '']; }));
  $('hexes').innerHTML = `${sea}<g class="nopt">${foam}${low}</g>${tops}<g class="nopt"><path class="bd0" d="${bd0}"/>${bd1}${marks}${pieces}<rect class="pschleier" x="-4000" y="-4000" width="8000" height="8000"/>${plund}</g>`;
  flachBewegen(taten, vorherBild);
  ghost(null); if (hoverK && !g.hex[hoverK]) hoverHex(null); else if (hoverK) hoverHex(hoverK);
}

/** Schildchen auf der Landkarte: Was bringt hier Handelsmarker, wie viele und auf welche Karte? Feld → { n, t Karte (fehlt: freie Wahl), ts mehrere Karten zur Auswahl, hell: jetzt zu holen } */
function lohnMarken(my, opts, atk, info) {
  const m = new Map(), r = g.res, q = g.queue[0], handel = my && r && r.type === 'handel' && g.phase === 'resolve', zieht = my && r && (handel || info || atk);
  g.towns.forEach((t, i) => { if (t.lord == null) { const k = t.k || Object.keys(g.hex).find(x => g.hex[x].town === i); if (k && !g.hex[k].fog) m.set(k, { n: 2, t: E.TOWNS[t.def].type, hell: !!(zieht && opts.has(k)) }); } });
  if (zieht) for (const k of opts) { const h = g.hex[k]; if (m.has(k)) continue; if (h.fog) m.set(k, { n: 1, hell: true }); else if (handel && h.city && h.city.o !== E.cur(g).id) m.set(k, { n: 2, hell: true }); else if (!handel && E.barbAt(g, k)) m.set(k, { n: 1, hell: true }); }
  if (my && r && r.type === 'land' && r.mode === 'district' && g.phase === 'resolve') for (const k of opts) { const ts = E.districtsLeft(g, E.cur(g).id).filter(d => E.districtYield(g, k, d) >= 3); if (ts.length) m.set(k, { n: 3, ts, hell: true }); }      // Bauplätze: welche Bezirke hier den vollen Ertrag bringen
  const seq = E.events(g); if (!preview && seq[g.ev % seq.length] === 'markt') for (const k in g.hex) { const h = g.hex[k]; if (h.dist && h.owner != null && isMine(h.owner)) m.set(k, { n: E.districtYield(g, k, h.dist), t: h.dist }); }      // am Ende dieser Runde zahlen die Bezirke
  if (my && g.phase === 'token' && q && q.wo && g.hex[q.wo]) m.set(q.wo, { n: q.n, hell: true });
  return m;
}
const lohnSchild = l => { const ts = l.ts || (l.t ? [l.t] : []), an = l.ts ? 7 : 19, b = (an + 23 + ts.length * 17) / 2 - (ts.length ? 0.5 : 0), f = l.hell ? '#081c23' : '#eef4ef'; return `<rect x="${-b}" y="-11.500" width="${2 * b}" height="23" rx="11.500" fill="${l.hell ? '#ffc83d' : '#081c23'}" stroke="${l.hell ? '#081c23' : '#ffc83d'}" stroke-width="2"/>${l.ts ? '' : `<use href="#v-marker" x="${-b + 3}" y="-7.500" width="15" height="15"/>`}<text x="${-b + an}" y="5.200" class="ln" fill="${f}">+${l.n}</text>${ts.map((d, i) => `<use href="#i-${d}" x="${b - 20 - (ts.length - 1 - i) * 17}" y="-7.500" width="15" height="15" style="color:${f}"/>`).join('')}`; };
/** Woher ein Handelsmarker kam, in Worten. */
function lohnVon(h) {
  const x = h.k && g.hex[h.k];
  if (h.why === 'Handel') return x && x.town != null ? E.TOWNS[g.towns[x.town].def].name : x && x.city ? `Handel mit ${g.players[x.city.o].name}` : 'Handel';
  if (h.why === 'Eroberung') return x && x.town != null ? `${E.TOWNS[g.towns[x.town].def].name} erobert` : 'Eroberung';
  if (h.why === 'Bezirk' || (h.why === 'Markttag' && h.k)) return `${E.DISTRICTS[h.t] ? E.DISTRICTS[h.t].name : 'Bezirk'}${h.why === 'Markttag' ? ' am Markttag' : ''}`;
  return { Entdeckerlohn: 'Erkunden', Beute: 'Plünderer besiegt', Tribut: 'Hauptstadt geplündert', Geschichte: 'Clan-Geschichte' }[h.why] || h.why;
}
/** Woraus sich die frei verteilten Handelsmarker am Markttag zusammensetzen: [Symbol, Anzahl, Text]. */
const marktLohn = pid => { const p = g.players[pid], m = E.matureCount(g, pid), b = E.mods(g, pid).tradeEvent; return [['marker', 1, 'für jeden Clan'], ['erschl', m, m === 1 ? 'erschlossene Stadt' : 'erschlossene Städte'], ['buendnis', p.pacts.length, 'Handelsabkommen'], ['krone', b, 'Clan, Wunder und Geschichte']].filter(z => z[1] > 0); };
/** Kartenansicht: Wo gibt es Handelsmarker für diese Karte, und woher kamen die letzten? */
function lohnQuellen(pid, type) {
  const orte = g.towns.map((t, i) => [t, i]).filter(([t]) => t.lord == null && E.TOWNS[t.def].type === type && !g.hex[t.k].fog).map(([t, i]) => ({ k: t.k, ic: 'dorf', n: 2, a: E.TOWNS[t.def].name, b: g.players[pid].towns.includes(i) ? 'wenn dein Händler dort handelt' : 'wenn dein Händler dort handelt, dazu die Bündniskarte' }));
  const bez = Object.keys(g.hex).filter(k => g.hex[k].owner === pid && g.hex[k].dist === type).map(k => ({ k, ic: 'bezirk', n: E.districtYield(g, k, type), a: E.DISTRICTS[type].name, b: 'an jedem Markttag' }));
  const war = []; for (const h of (g.her || []).filter(h => h.pid === pid && h.t === type).reverse()) { const z = war.find(q => q.r === h.r && q.why === h.why && q.k === h.k); if (z) z.n += h.n; else if (war.length < 3) war.push({ ...h }); }
  const zeile = (z, extra) => `<${z.k ? `button data-do="zeig:${z.k}" title="Auf der Karte zeigen"` : 'div'} class="lq">${v(z.ic)}<span><b>${esc(z.a)}</b><small>${extra}</small></span><em>${v('marker')}+${z.n}</em>${z.k ? v('u-auge') : ''}</${z.k ? 'button' : 'div'}>`;
  return `<h3>Handelsmarker für ${tn(type)}</h3><div class="lqs">${orte.concat(bez).map(z => zeile(z, z.b)).join('')}<div class="lq">${v('marker')}<span><b>Freie Wahl</b><small>Erkunden, Handel mit fremden Städten, besiegte Plünderer und Markttag</small></span></div></div>${war.length ? `<h3>Zuletzt erhalten</h3><div class="lqs">${war.map(h => zeile({ ...h, ic: lohnIcon(h), a: lohnVon(h) }, `Runde ${h.r}`)).join('')}</div>` : ''}`;
}
const lohnIcon = h => ({ Handel: 'haendler', Eroberung: 'dorf', Bezirk: 'bezirk', Entdeckerlohn: 'nebel', Beute: 'p-barb', 'Fruchtbare Asche': 'v-asche', Tribut: 'p-cap', 'Lager zerstört': 'p-camp', Geschichte: 'u-buch', Erkenntnis: 'wissen' }[h.why] || (h.k ? 'bezirk' : 'marker'));
/** Zeigt über der Leiste, welche Marker gerade woher auf welche Karte kamen. */
let lohnT = 0, lohnNeu = [];
function lohnBand(neu) {
  const el = $('lohn'), zeilen = [];
  for (const t of neu) { const z = zeilen.find(q => q.k === t.k && q.t === t.t); if (z) z.n += t.n; else zeilen.push({ ...t }); }
  el.innerHTML = zeilen.slice(0, 3).map(t => `<div data-t="${t.t}">${v(lohnIcon(t))}<b>${esc(lohnVon(t))}</b><i>${v('u-weiter')}</i><span class="mz">${v('marker').repeat(t.n)}</span><b>+${t.n}</b><i>auf</i>${v('i-' + t.t)}<b>${tn(t.t)}</b></div>`).join('');
  el.classList.add('on'); clearTimeout(lohnT); lohnT = setTimeout(() => el.classList.remove('on'), 4200);
}
/** Was der Markttag bringt, steht schon als Meldung am Rand (meldungen.js).
    Münzen fliegen vom Feld auf die Fokuskarte. Ist sie nicht zu sehen, zum Hinweis, bei anderen Clans zum Wappen. */
function lohnFlug(taten) {
  const alle = taten.filter(t => t.art === 'lohn'); if (!alle.length || film) return;
  const ich = vorratPid(), fest = alle.filter(t => t.pid === ich && t.why !== 'Markttag' && (!$('row').offsetHeight || !['Entdeckerlohn', 'Beute', 'Tribut', 'Lager zerstört'].includes(t.why) && !(t.why === 'Handel' && g.hex[t.k].city))); if (fest.length) lohnBand(fest);
  const ziel = t => { if (t.pid !== ich) return $('chips').children[t.pid]; const c = viewPid() === ich && $('row').querySelector(`[data-t="${t.t}"]`); return c && c.offsetHeight ? c : $('lohn').querySelector(`[data-t="${t.t}"]`) || $('chips').children[t.pid]; };
  if (calm() || document.hidden) return;
  for (const t of alle) for (let i = 0; i < (t.pid === ich ? t.n : 1); i++) setTimeout(() => {
    const o = feldOrt(t.k), s = $('stage').getBoundingClientRect(), el = ziel(t); if (!o || !el || !$('sheet').hidden || draussen) return;
    const z = el.getBoundingClientRect(), klemm = (w, a, b) => Math.max(a, Math.min(b, w)), x0 = s.left + klemm(o.x, 10, s.width - 10) - 15, y0 = s.top + klemm(o.y, 10, s.height - 10) - 15, x1 = z.left + z.width / 2 - 15, y1 = z.top + z.height / 2 - 15, d = document.createElement('div');
    d.className = 'flug muenze'; d.innerHTML = v('marker'); document.body.append(d);
    d.animate([{ transform: `translate(${x0}px,${y0}px) scale(.3)`, opacity: 0 }, { transform: `translate(${x0}px,${y0 - 40}px) scale(1.5)`, opacity: 1, offset: .35, easing: 'ease-in' }, { transform: `translate(${x1}px,${y1}px) scale(.8)`, opacity: 1 }], { duration: 850, easing: 'ease-out' }).onfinish = () => {
      d.remove(); const e = ziel(t); if (!e) return;
      if (e.animate) e.animate([{ filter: 'brightness(1.5)' }, { filter: 'none' }], { duration: 450 });
      if (!i) EilandBewegt.gutschrift(e, 'v-marker', col(t.pid), t.n);
    };
  }, t.warte + i * 160);
}
let flachWo = {};
/** Bewegung auf der flachen Karte: Figuren laufen, dazu Ringe, Brocken und Zeichen. */
function flachBewegen(taten, vorherBild) {
  const alt = flachWo, wege = {}, ort = k => hx(g.hex[k]); flachWo = EilandBewegt.bild(g).fig;
  if (taten.length || Object.keys(alt).length) for (const id in flachWo) { const a = alt[id], b = flachWo[id]; if (!b || a === b || !g.hex[b] || lastSpiel !== spielId()) continue;
    if (a && g.hex[a]) { const [x0, y0] = ort(a), [x1, y1] = ort(b); wege[id] = [x0 - x1, y0 - y1, Math.min(900, 200 + Math.hypot(x0 - x1, y0 - y1) * 4)]; } else wege[id] = [0, 0, 350]; }
  lastSpiel = spielId();
  for (const t of taten) if ((t.art === 'anprall' || (t.art === 'kampf' && t.zurueck)) && t.fig && flachWo[t.fig]) { const [x0, y0] = ort(flachWo[t.fig]), [x1, y1] = ort(t.k); wege[t.fig] = [(x1 - x0) * .6, (y1 - y0) * .6, 520, true]; }
  if (calm() || document.hidden) return;
  EilandBewegt.laufe($('hexes'), wege);
  EilandBewegt.flach(taten, { ebene: $('fx'), ort, vulkan: g.vulkan && g.vulkan.k, farbe: col, ecken: P_FULL, alt: k => vorherBild.get(k), resVon, flug: flachFlug });
}
let lastSpiel = '';
const spielId = () => (film ? 'film' : (net.code || g.partie || 'hier') + Object.keys(g.hex).length);
/** Der Rohstoff hüpft vom Feld zum Vorrat oder Wappen. */
function flachFlug(was, k, pid) {
  const el = flugzielEl(pid, was); if (film || brett || !el || !g.hex[k]) return;
  const b = svg.getBoundingClientRect(), z = el.getBoundingClientRect(), [x, y] = hx(g.hex[k]), x0 = b.left + view.x + x * view.s - 17, y0 = b.top + view.y + y * view.s - 17, x1 = z.left + Math.min(z.width / 2, 60) - 17, y1 = z.top + z.height / 2 - 17, d = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  d.setAttribute('class', 'flug'); d.innerHTML = `<use href="#r-${was}"/>`; document.body.append(d);
  d.animate([{ transform: `translate(${x0}px,${y0}px) scale(.6)` }, { transform: `translate(${x0}px,${y0 - 34}px) scale(1.5)`, offset: .38, easing: 'ease-in' }, { transform: `translate(${x1}px,${y1}px) scale(.7)` }], { duration: 950, easing: 'ease-out' }).onfinish = () => { d.remove(); angekommen(pid, was); };
}

// ---------- Eigener Vorrat an Rohstoffen ----------
let unterwegs = {};      // Rohstoffe, die noch zum Vorrat fliegen
/** Wessen Vorrat dieses Gerät zeigt: online der eigene, an einem gemeinsamen Gerät der Clan am Zug, solange ein Mensch ihn führt. */
let vorratZuletzt = 0;
function vorratPid() {
  if (!g || preview) return null;
  const l = g.players.map(p => p.id).filter(isMine); if (!l.length) return null;
  if (l.length > 1) { const a = E.cur(g).id; if (l.includes(a)) vorratZuletzt = a; if (l.includes(vorratZuletzt)) return vorratZuletzt; }
  return l[0];
}
function renderVorrat() {
  const el = $('vorrat'), pid = film ? null : vorratPid(); el.hidden = pid == null; if (el.hidden) return;
  const p = g.players[pid], viele = g.players.filter(q => isMine(q.id)).length > 1, nat = r => g.nats.filter(n => n.holder === pid && E.NATURALS[n.def].res === r).length;
  const zahl = r => Math.max(0, p.res[r] - (unterwegs[r] || 0)), text = Object.keys(E.RES).map(r => `${zahl(r)} ${E.RES[r].name}${nat(r) ? `, dazu ${nat(r)} je Zug vom Naturwunder` : ''}`);
  const html = `${viele ? crestOf(pid, 'sm') : ''}${Object.keys(E.RES).map(r => `<span data-r="${r}" class="${zahl(r) || nat(r) ? '' : 'leer'}">${v('r-' + r)}<b>${zahl(r)}</b>${nat(r) ? `<i>+${nat(r)}</i>` : ''}</span>`).join('')}`;
  if (el.dataset.h === html) return;
  el.dataset.h = html; el.dataset.do = 'player:' + pid; el.innerHTML = html; el.title = 'Rohstoffe: ' + text.join(' · '); el.setAttribute('aria-label', `Rohstoffe von ${p.name}: ${text.join(', ')}`);
}

// ---------- Hover: Felder, Vorschau, Begriffe ----------
let hoverK = null, tipXY = [0, 0], hold = 0, ghostOf = null;
function placeTip(x, y) {
  const t = $('tip'); tipXY = [x, y];
  if (t.hidden) return;
  const w = t.offsetWidth, h = t.offsetHeight;
  let lx = x + 22, ly = y + 18;
  if (lx + w > innerWidth - 8) lx = x - w - 22;
  if (ly + h > innerHeight - 8) ly = Math.max(8, Math.min(innerHeight - h - 8, y - h - 18));
  t.style.transform = `translate(${Math.round(Math.max(8, Math.min(innerWidth - w - 8, lx)))}px,${Math.round(ly)}px)`;
}
function hideTip() { $('tip').hidden = true; $('brett').classList.remove('go'); $('cursor').setAttribute('display', 'none'); svg.classList.remove('go'); hoverK = null; clearTimeout(hold); }
function hoverHex(k) {
  if (!k || preview || film || !$('sheet').hidden) return hideTip();
  hoverK = k;
  const [x, y] = hx(g.hex[k]), c = $('cursor');
  c.setAttribute('points', P_FULL); c.setAttribute('transform', `translate(${x.toFixed(1)},${y.toFixed(1)})`); c.removeAttribute('display');
  const t = $('tip'), a = hexAction(k);
  svg.classList.toggle('go', !!(a && a.ok)); $('brett').classList.toggle('go', !!(a && a.ok));
  t.className = ''; t.innerHTML = hexHead(k) + `<div class="hx-b">${hexFacts(k, false)}${reachBy(k)}${distBy(k)}${a ? `<div class="act${a.ok ? a.atk ? ' atk' : '' : ' no'}">${a.icon ? v(a.icon) : ''}<span>${a.text}</span></div>` : ''}</div>`;
  t.hidden = false; placeTip(...tipXY);
}
/** Wohin eine Fokuskarte gerade wirken kann. Je Feld: art der Markierung, die Schritte zwischen Ausspielen und Antippen (vor) und der Stand danach (bild). */
function kartenZiele(type) {
  const out = new Map(), c = JSON.parse(JSON.stringify(g));
  if (!E.act(c, { t: 'play', card: type }).ok || !c.res) return out;
  const nimm = (bild, vor, wege) => E.hexOptions(bild).forEach(k => {
    const w = wege && wege.get(k), alt = out.get(k), kosten = w ? w.cost : 0;
    if (alt && alt.kosten <= kosten) return;      // von mehreren Händlern oder Armeen geht die nächste
    out.set(k, { art: g.hex[k].fog ? 'nebel' : bild.res.mode === 'attack' || (w && w.kind === 'attack') ? 'angriff' : 'ziel', vor, bild, kosten });
  });
  const einheiten = type === 'handel' ? E.traderInfo : armyMode(c.res) ? E.armyInfo : null, me = E.cur(c);
  if (einheiten) (type === 'handel' ? me.car : me.arm).forEach((_, i) => { const b = { ...c, res: { ...c.res, sel: i } }; nimm(b, [{ t: 'pick', i }], einheiten(b, me.id, i, b.res)); });
  else {
    const m = { bau: 'city', land: 'district', wehr: 'attack' }[type];
    if (m) E.act(c, { t: 'mode', m });
    if (c.res) nimm(c, m ? [{ t: 'mode', m }] : []);
  }
  return out;
}
/** Deutet auf der Karte an, welche Felder eine Fokuskarte gerade erreichen würde. */
function ghost(type) {
  if (type === ghostOf && type) return;
  ghostOf = type;
  if (brett) brett.vorschau([]);
  if (!type) { $('ghost').innerHTML = ''; return; }
  const hit = [...kartenZiele(type).keys()];
  if (brett) return brett.vorschau(hit);
  $('ghost').innerHTML = hit.map(k => { const [x, y] = hx(g.hex[k]); return `<polygon class="gh" transform="translate(${x.toFixed(1)},${y.toFixed(1)})" points="${P_IN}"/>`; }).join('');
}

// ---------- Karte aufs Brett ziehen ----------
// Loslassen über der Insel spielt die Karte. Nur Kultur legt dabei gleich ihren ersten Marker auf das Feld darunter; bei allen anderen zeigt erst die Auswahl
// über der Leiste (renderWahl), womit es weitergeht. Ihre Felder sind beim Ziehen nur angedeutet.
const SOFORT = ['kultur'];
let griff = null, zieh = null, schluckBis = 0;      // griff: Finger liegt auf einer Karte; zieh: sie ist abgehoben
const ziehbar = () => !preview && !film && !draussen && g.phase === 'choose' && $('sheet').hidden && mine();
function hebeAb(e) {
  const el = griff.el, b = el.getBoundingClientRect(), t = griff.type;
  hideTip(); ghost(null);
  const bild = document.createElement('div'); bild.id = 'zug'; bild.setAttribute('aria-hidden', 'true');
  bild.innerHTML = `<div class="zk" style="width:${b.width}px;height:${b.height}px">${el.outerHTML.replace(/^<button/, '<div').replace(/button>$/, 'div>').replace(/ data-do="[^"]*"/, '')}</div><span class="zt"></span>`;
  document.body.append(bild);
  ortEnde();
  zieh = { id: griff.id, type: t, bild, b, gx: griff.x - b.left, gy: griff.y - b.top, touch: e.pointerType !== 'mouse', ziele: kartenZiele(t), sofort: SOFORT.includes(t), k: null, drauf: false, sagt: '' };
  griff = null;
  try { $('row').setPointerCapture(e.pointerId); } catch (_) {}      // an der Leiste, nicht an der Karte: die wird beim Zeichnen ersetzt
  document.body.classList.add('zieht'); ziehZeigen(); ziehNach(e);
}
/** Markiert die Ziele und die leere Stelle in der Leiste, auch wenn das Brett zwischendurch neu gezeichnet wurde. */
function ziehZeigen() {
  const karte = $('row').querySelector(`[data-t="${zieh.type}"]`); if (karte) karte.classList.add('weg');
  const felder = new Map([...zieh.ziele].map(([k, z]) => [k, z.art]));
  if (brett) { $('ghost').innerHTML = ''; brett.vorschau(zieh.sofort ? felder : [...felder.keys()]); return; }
  const an = k => { const [x, y] = hx(g.hex[k]); return `transform="translate(${x.toFixed(1)},${y.toFixed(1)})"`; };
  $('ghost').innerHTML = !felder.size ? '' : !zieh.sofort ? [...felder.keys()].map(k => `<polygon class="gh" ${an(k)} points="${P_IN}"/>`).join('') : Object.keys(g.hex).map(k => (felder.has(k) ? `<g ${an(k)} class="hl${{ nebel: ' exp', angriff: ' atk' }[felder.get(k)] || ''}"><polygon class="k" points="${P_HL}"/><polygon class="f" points="${P_HL}"/><polygon class="w" points="${P_HLI}"/></g>` : g.hex[k].fog ? '' : `<polygon ${an(k)} class="dun" points="${P_FULL}"/>`)).join('');
}
function ziehNach(e) {
  const z = zieh, x = e.clientX, y = e.clientY - (z.touch ? 46 : 0), s = $('stage').getBoundingClientRect();      // am Handy zielt man über der Fingerspitze, sonst verdeckt sie das Feld
  z.x = x; z.y = y;
  z.drauf = x >= s.left && x <= s.right && y >= s.top && y <= s.bottom;
  let k = null;
  if (z.drauf) {
    const u = document.elementFromPoint(x, y);
    if (brett) { if (u === $('brett')) k = brett.feldBei(x - s.left, y - s.top); } else { const f = u && u.closest('#map [data-k]'); k = f ? f.dataset.k : null; }
  }
  const ziel = z.sofort && k && z.ziele.get(k); z.k = ziel ? k : null;
  if (brett) brett.umrande(z.k); else { const c = $('cursor'); if (z.k) { const [a, b] = hx(g.hex[k]); c.setAttribute('points', P_FULL); c.setAttribute('transform', `translate(${a.toFixed(1)},${b.toFixed(1)})`); c.removeAttribute('display'); } else c.setAttribute('display', 'none'); }
  z.bild.style.transform = `translate(${x}px,${y}px)`;
  z.bild.firstChild.style.transform = z.drauf ? `translate(${(-z.b.width * .3).toFixed(1)}px,${z.touch ? 20 : 26}px) scale(.6)` : `translate(${-z.gx}px,${e.clientY - y - z.gy}px)`;
  let tat = null;
  if (ziel) { const echt = g; g = ziel.bild; try { tat = hexAction(k); } finally { g = echt; } }
  const sagt = !z.drauf ? '' : tat ? `${tat.icon ? v(tat.icon) : ''}<span>${tat.text}</span>` : `${v('i-' + z.type)}<span>Loslassen: ${tn(z.type)} spielen</span>`, zt = z.bild.lastChild;
  if (sagt !== z.sagt) { zt.innerHTML = z.sagt = sagt; zt.className = 'zt' + (tat ? tat.atk ? ' atk' : ' ziel' : ''); z.breit = zt.offsetWidth; }
  zt.style.transform = `translate(${Math.round(Math.max(8 + z.breit / 2, Math.min(innerWidth - 8 - z.breit / 2, x)) - x - z.breit / 2)}px,${Math.max(6 - y, -84)}px)`;
  $('stage').classList.toggle('ablage', z.drauf && !z.k);
}
/** Beendet das Ziehen; mit spielen = true gilt die Karte als ausgespielt, sonst gleitet sie zurück. */
function ziehEnde(spielen) {
  const z = zieh; if (!z) return; zieh = null;
  document.body.classList.remove('zieht'); $('stage').classList.remove('ablage'); $('cursor').setAttribute('display', 'none');
  ghostOf = null; $('ghost').innerHTML = ''; if (brett) { brett.umrande(null); brett.vorschau([]); }
  try { $('row').releasePointerCapture(z.id); } catch (_) {}
  const karte = $('row').querySelector(`[data-t="${z.type}"]`), los = () => { z.bild.remove(); if (karte) karte.classList.remove('weg'); }, innen = z.bild.firstChild;
  z.bild.lastChild.remove();
  if (calm() || !innen.animate) los();
  else {
    const r = z.b, ziel = spielen ? { transform: 'translate(0,0) scale(.05)', opacity: 0 } : { transform: `translate(${r.left - z.x}px,${r.top - z.y}px)`, opacity: 1 };
    const a = innen.animate([{ transform: getComputedStyle(innen).transform, opacity: 1 }, ziel], { duration: 190, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' });
    a.onfinish = a.oncancel = los;
  }
  if (!spielen) return;
  run({ t: 'play', card: z.type });
  if (g.phase !== 'resolve' || !g.res || g.res.type !== z.type || !z.k) return;
  for (const a of z.ziele.get(z.k).vor) if (a.t === 'pick' ? g.res.sel !== a.i : g.res.mode !== a.m) run(a);
  if (E.hexOptions(g).includes(z.k)) tapHex(z.k);
}
document.addEventListener('pointerdown', e => {
  schluckBis = 0; if (zieh) return;
  const el = e.isPrimary && !e.button && e.target.closest && e.target.closest('#row .fc.can');
  griff = el && ziehbar() ? { id: e.pointerId, x: e.clientX, y: e.clientY, el, type: el.dataset.t } : null;
});
document.addEventListener('pointermove', e => {
  if (zieh) { if (e.pointerId === zieh.id) ziehNach(e); return; }
  if (!griff || e.pointerId !== griff.id || Math.hypot(e.clientX - griff.x, e.clientY - griff.y) < (e.pointerType === 'mouse' ? 6 : 10)) return;
  if (griff.el.isConnected && ziehbar()) hebeAb(e); else griff = null;
});
document.addEventListener('pointerup', e => {
  griff = null; if (schluckBis === Infinity) schluckBis = performance.now() + 400;      // mit Escape abgebrochen, die Taste ist erst jetzt losgelassen
  if (!zieh || e.pointerId !== zieh.id) return;
  schluckBis = performance.now() + 400;      // der nachgereichte Klick soll weder die Karteninfo öffnen noch einen frischen Dialog schließen
  ziehNach(e); ziehEnde(zieh.drauf && ziehbar());
});
document.addEventListener('pointercancel', e => { griff = null; if (zieh && e.pointerId === zieh.id) ziehEnde(false); });
document.addEventListener('click', e => { if (performance.now() < schluckBis) { schluckBis = 0; e.stopPropagation(); e.preventDefault(); } }, true);
document.addEventListener('keydown', e => { if (zieh && e.key === 'Escape') { e.stopPropagation(); schluckBis = Infinity; ziehEnde(false); } }, true);
addEventListener('blur', () => { griff = null; ziehEnde(false); });

document.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch' || zieh) return;
  const gl = e.target.closest && e.target.closest('[data-gl]'), fc = e.target.closest && e.target.closest('#row .fc');
  if ($('tip').classList.contains('fest') && !$('tip').hidden) return;
  if (gl) glossTip(gl.dataset.gl, e.clientX, e.clientY); else if (fc && upNow()) upTip(fc.dataset.t, fc); else if (!$('tip').hidden && /^(gl|up)$/.test($('tip').className)) hideTip();
  ghost(fc && !preview && mine() && g.phase === 'choose' && $('sheet').hidden ? fc.dataset.t : null);
  const tc = $('sheet').hidden ? null : document.querySelector('.tc');
  if (tc && !calm()) {      // die große Karte neigt sich zum Zeiger
    const b = tc.getBoundingClientRect(), dx = (e.clientX - b.left - b.width / 2) / innerWidth, dy = (e.clientY - b.top - b.height / 2) / innerHeight;
    tc.style.setProperty('--ry', (dx * 16).toFixed(1) + 'deg'); tc.style.setProperty('--rx', (-dy * 14).toFixed(1) + 'deg');
  }
});

/** Trefferaussicht ohne Handelsmarker, in Prozent. */
function odds(att, def) { let w = 0; for (let a = 1; a <= 6; a++) for (let d = 1; d <= 6; d++) if (a + att > d + def) w++; return Math.round(w / 36 * 100); }
const hexKind = h => (h.fog ? 'fog' : h.lava ? 'lava' : istVulkan(h) ? 'vulkan' : h.nat != null ? 'nat' : h.t);
const istVulkan = h => !!g.vulkan && E.key(h.q, h.r) === g.vulkan.k;
function hexTitle(h) {
  return h.fog ? 'Nebel' : h.lava ? 'Lava' : istVulkan(h) ? 'Vulkan' : h.t === 'wasser' ? 'Wasser' : h.nat != null ? E.NATURALS[g.nats[h.nat].def].name : h.town != null ? E.TOWNS[g.towns[h.town].def].name : h.fort ? 'Festung' : h.city ? (h.city.cap ? 'Hauptstadt' : 'Stadt') : E.TERRAIN[h.t].name;
}
function hexHead(k, close = '') {
  const h = g.hex[k], kind = hexKind(h), o = h.fog ? null : ownerOf(h);
  const sub = h.fog ? 'Unentdecktes Gebiet' : h.lava || istVulkan(h) ? 'Niemand kann es betreten' : h.nat != null ? 'Naturwunder' : h.town != null ? 'Freier Ort' : h.city || h.fort ? `auf ${E.TERRAIN[h.t].name}` : h.t === 'wasser' ? 'Offene See' : h.dist ? E.DISTRICTS[h.dist].name : 'Gelände';
  const dark = kind === 'fog' || kind === 'wasser';
  return `<div class="hx-h${dark ? ' dk' : ''}" style="--t:${TCOL[kind]}">${hexIcon(kind, ['fog', 'lava', 'vulkan'].includes(kind) ? kind : h.t)}<div style="min-width:0;flex:1"><b>${hexTitle(h)}</b><small>${sub}${o != null ? ` · ${pname(o)}` : ''}</small></div>${o != null ? crestOf(o) : ''}${close}</div>`;
}
/** Alle Angaben zu einem Feld als Symbolzeilen; long ergänzt die Erklärungen für den Dialog. */
function hexFacts(k, long) {
  const h = g.hex[k]; let out = '';
  const row = (ic, label, val, text) => { out += `<div class="fr">${v(ic)}<span>${label}</span><b>${val}</b>${long && text ? `<p>${text}</p>` : ''}</div>`; };
  if (h.fog) { row('schritt', 'Armee, Händler', 'letzter Schritt'); row('marker', 'Entdeckerlohn', '+1'); return out; }
  if (E.blocked(g, k)) { szenenZeilen(k, row); return out; }
  const nat = h.nat != null ? g.nats[h.nat] : null, town = h.town != null ? g.towns[h.town] : null, b = E.barbAt(g, k);
  const guard = pid => (E.armiesAt(g, k).some(a => a.pid === pid) ? E.ARMY_GUARD : 0);
  const rein = o => E.neighbors(g, k).filter(n => g.hex[n].owner === o && g.hex[n].rf).length;
  const dice = n => `${v('wuerfel')} + ${n}`;
  if (h.t === 'wasser' && E.boats(g)) row('welle', 'Boote fahren hier', '', 'Händler und Armeen überqueren Wasser, bleiben aber nicht darauf stehen.');
  else if (h.t === 'wasser') row('haendler', 'Nur Händler mit Wasserweg', '', `Händler der Stufe IV überqueren Wasser${g.x ? ', Haus Morgenflut kann es schon auf Stufe I. Armeen können es nie' : ''}.`);
  else if (!town) { const d = E.diff(g, 0, k, false); out += `<div class="dif"><span>Schwierigkeit</span><span class="seg5" role="img" aria-label="${d} von 5">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= d ? 'on' : ''}"></i>`).join('')}</span><b>${d}</b></div>`; }
  szenenZeilen(k, row);
  if (nat) { const res = E.NATURALS[nat.def].res; row('r-' + res, 'Liefert jeden Zug', E.RES[res].name, 'Zählt in jedem Zug neu als passender Rohstoff für ein Weltwunder.'); row('sieg', 'Gehalten von', nat.holder != null ? pname(nat.holder) : 'niemandem'); }
  if (town) {
    const d = E.TOWNS[town.def];
    if (town.lord == null) row('haendler', 'Handel', `+2 auf ${tn(d.type)}`, 'Ein Händler erhält hier 2 Handelsmarker und die Bündniskarte.');
    else row('krone', 'Erobert von', pname(town.lord), 'Ein eroberter Ort handelt nicht mehr.');
    out += `<div class="fr">${v('buendnis')}<span style="grid-column:2/-1">${d.text}</span></div>`;
    row('schutz', 'Schutz', dice(8 + (town.lord != null ? E.mods(g, town.lord).defense + guard(town.lord) : 0)));
  }
  if (h.fort && !h.city) row('schutz', 'Unbesetzt, Schutz', dice(E.FORT_GUARD), 'Wer sie mit einer Armee einnimmt, besetzt sie als Stadt.');
  if (h.city) {
    const o = h.city.o, m = E.isMature(g, k);
    if (h.city.w) { const w = E.WONDER[h.city.w]; row('wunder', w.name, '', w.text); if (!long) out += `<div class="fr"><i></i><span style="grid-column:2/-1">${w.text}</span></div>`; }
    row('erschl', 'Erschlossen', m ? 'ja' : 'noch nicht', m ? 'Alle Nachbarfelder tragen eigene Marker.' : 'Es fehlen eigene Marker auf Nachbarfeldern.');
    row('schutz', 'Schutz', h.city.cap ? 'fällt nie' : dice(2 * E.TERRAIN[h.t].d + rein(o) + E.mods(g, o).defense + guard(o)), h.city.cap ? `Schutz ${2 * E.TERRAIN[h.t].d + rein(o) + E.mods(g, o).defense + guard(o)} plus Würfel. Ein Sieg kostet die Hauptstadt 2 Handelsmarker, erobert wird sie nie.` : '');
  }
  if (h.owner != null) {
    if (h.dist) { row('i-' + h.dist, `Je Markttag auf ${tn(h.dist)}`, v('marker').repeat(E.districtYield(g, k, h.dist)), `Diese Handelsmarker zählen je +1, wenn du ${tn(h.dist)} ausspielst.`); out += `<div class="fr"><i></i><span>Rechnung</span><b>${distSum(k, h.dist)}</b></div>`; }
    if (h.rf) row('fest', 'Befestigt', '', 'Hält Plünderer einmal auf und schützt die Nachbarfelder.');
    row('schutz', 'Schutz', dice(E.diff(g, 0, k, false) + (h.rf ? 1 : 0) + rein(h.owner) + E.mods(g, h.owner).defense + guard(h.owner)));
  }
  if (h.res) row('r-' + h.res, 'Rohstoff', E.RES[h.res].name, 'Wer hier einen Marker legt oder eine Stadt gründet, nimmt ihn.');
  if (b) row('p-barb', 'Plünderer, Schutz', dice(E.diff(g, 0, k, false)));
  else if (h.spawn != null) row('p-camp', 'Verlassenes Lager', '', g.sturm ? 'Besetzt es mit einer Armee, einem Marker oder einer Stadt, dann ist es zerstört. Sonst kehren die Plünderer zurück.' : 'Vertriebene Plünderer kehren hierher zurück, solange das Feld frei ist.');
  if (h.reg != null && long) row('nebel', 'Neuland', '', 'Dieses Feld lag anfangs im Nebel.');
  g.players.forEach(p => p.car.forEach((c, i) => { if (c === k) row('haendler', traegt(p.id, 'car', i) ? 'Händler mit Bruchstück' : 'Händler', pname(p.id)); }));
  E.armiesAt(g, k).forEach(a => row('armee', traegt(a.pid, 'arm', a.i) ? 'Armee mit Bruchstück' : 'Armee', pname(a.pid), `+${E.ARMY_GUARD} Schutz für dieses Feld.`));
  return out;
}
/** Vor dem Ausspielen: welche deiner Karten reichen auf dieses Gelände? */
function reachBy(k) {
  const h = g.hex[k];
  if (!mine() || g.phase !== 'choose' || h.fog || h.t === 'wasser' || h.town != null || h.city || h.fort || h.owner != null || E.blocked(g, k)) return '';
  const p = E.cur(g), m = E.mods(g, p.id);
  const list = p.row.filter(t => t === 'kultur' || t === 'bau' || t === 'handel').map(t => [t, E.slotOf(g, p, t) + (t === 'kultur' ? m.cultureReach + E.cardDef(g, p, t).ease : 0) >= E.diff(g, p.id, k, t !== 'handel') && !(t === 'bau' && h.nat != null)]);
  return `<div class="reachby"><em>Stark genug sind</em>${list.map(([t, ok]) => `<i class="${ok ? '' : 'no'}" title="${tn(t)}">${icon('i-' + t)}</i>`).join('')}</div>`;
}
/** Beim Anlegen eines Bezirks: was jede Art auf diesem Feld bringen würde. */
function distBy(k) {
  const r = g.res;
  if (!mine() || g.phase !== 'resolve' || !r || r.type !== 'land' || r.mode !== 'district' || !E.hexOptions(g).includes(k)) return '';
  const free = distFree(k);
  return `<div class="distby">${Object.keys(E.DISTRICTS).filter(d => free.includes(d)).map(d => `<div>${v('i-' + d)}<span>${E.DISTRICTS[d].name}</span><b>${v('marker').repeat(E.districtYield(g, k, d))}</b></div>`).join('')}</div>`;
}
/** Was ein Klick auf dieses Feld jetzt bewirkt, oder warum er nichts bewirkt. */
function hexAction(k) {
  const r = g.res, h = g.hex[k];
  if (preview || !mine() || g.phase !== 'resolve' || !r || r.combat) return null;
  const me = E.cur(g), ok = E.hexOptions(g).includes(k), Y = (ic, text, atk) => ({ ok: true, icon: ic, text, atk }), Nn = text => ({ ok: false, text });
  const fight = base => Y('kampf', `Angreifen, Siegchance ${odds(base, E.target(g, me.id, k).dBonus)} %`, true);
  if (E.blocked(g, k)) return Nn(h.lava ? `Lava, gesperrt bis Runde ${E.nextEruption(g)}` : 'Der Vulkan lässt niemanden heran');
  const asche = h.asche ? `, bringt ${E.ASCHE} Handelsmarker` : '', fund = E.crownAt(g, k).length ? ', hebt das Bruchstück auf' : '', heim = r.sel != null && h.city && h.city.cap && h.city.o === me.id && traegt(me.id, r.type === 'handel' ? 'car' : 'arm', r.sel);
  if (heim && ok) return Y('v-bruch', 'Bruchstück nach Hause bringen');
  if (r.type === 'kultur') {
    if (ok) return Y('feld', `Marker legen${asche}${h.res ? `, bringt ${E.RES[h.res].name}` : h.nat != null ? ', bringt das Naturwunder' : ''}`);
    if (h.fog || h.t === 'wasser' || h.city || h.town != null || h.fort || h.owner != null || r.left <= 0) return null;
    if (E.barbAt(g, k)) return Nn('Plünderer besetzen das Feld');
    return Nn(E.diff(g, me.id, k, true) > r.reach ? `Zu schwierig, du kommst bis ${terrName(r.reach)}` : 'Liegt nicht neben deinem Gebiet');
  }
  const scout = (o, wer) => Y('nebel', `${o.cost > 1 ? `${plural(o.cost - 1, 'Feld', 'Felder')} ziehen, dann Nebel` : 'Nebel'} lüften, +1 Handelsmarker. Danach ist ${wer} fertig`);
  if (r.type === 'handel' && ok && h.fog) return scout(E.traderInfo(g, me.id, r.sel, r).get(k), 'der Händler');
  if (r.type === 'handel' && ok) return h.town != null ? Y('marker', `Handeln: +2 auf ${tn(E.TOWNS[g.towns[h.town].def].type)} und Bündniskarte`) : h.city && h.city.o !== me.id ? Y('marker', 'Handeln: +2 und Handelsabkommen') : Y('haendler', 'Händler hierher ziehen' + fund);
  if (r.type === 'bau' && r.mode === 'city') {
    if (ok) return Y('stadt', `Stadt gründen${asche}${h.res ? `, bringt ${E.RES[h.res].name}` : ''}`);
    if (h.fog || h.t === 'wasser' || h.city || h.town != null || h.fort || h.nat != null || (h.owner != null && h.owner !== me.id)) return null;
    if (h.dist) return Nn('Auf einem Bezirk geht keine Stadt');
    if (fund) return Nn('Hier liegt ein Bruchstück der Krone');
    if (E.neighbors(g, k).some(n => g.hex[n].city || g.hex[n].town != null || g.hex[n].fort)) return Nn('Zu nah an einer Stadt oder einem Ort');
    if (E.diff(g, me.id, k, true) > r.slot) return Nn(`Zu schwierig, du kommst bis ${terrName(r.slot)}`);
    return Nn(E.barbAt(g, k) ? 'Plünderer besetzen das Feld' : 'Zu weit von deinem Gebiet');
  }
  if (r.type === 'bau' && ok) return Y('wunder', `${E.WONDER[r.w].name} hier errichten`);
  if (r.type === 'land' && ok) return r.mode === 'district' ? Y('bezirk', `Bezirk anlegen${asche}${h.res ? `, bringt ${E.RES[h.res].name}` : ''}${h.owner === me.id && h.rf ? ', die Befestigung geht verloren' : ''}`) : Y('fest', 'Feld befestigen');
  if (r.type === 'land' && r.mode === 'district') {
    if (h.fog || h.t === 'wasser' || h.city || h.town != null || h.fort || r.left <= 0 || E.districtRoom(g, me.id) <= 0) return null;
    if (h.nat != null) return Nn('Auf Naturwundern geht kein Bezirk');
    if (h.dist && h.owner === me.id) return Nn('Hier steht schon ein Bezirk');
    if (h.owner != null && h.owner !== me.id) return Nn('Bezirke brauchen ein freies oder eigenes Feld');
    if (E.barbAt(g, k)) return Nn('Plünderer besetzen das Feld');
    return Nn(E.diff(g, me.id, k, true) > r.slot ? `Zu schwierig, du kommst bis ${terrName(r.slot)}` : 'Liegt nicht neben deiner Stadt');
  }
  if (r.type === 'wehr' && ok) {
    if (r.mode === 'reinforce') return Y('fest', 'Feld befestigen');
    if (r.mode === 'attack') return fight(r.base);
    const i = E.armyInfo(g, me.id, r.sel, r).get(k);
    return i.kind === 'attack' ? fight(r.base) : i.kind === 'explore' ? scout(i, 'die Armee') : Y('schritt', i.cost ? `Hierher ziehen, ${plural(i.cost, 'Schritt', 'Schritte')}${fund}` : 'Armee hier aufstellen');
  }
  return null;
}

// Das Brett steht in 3D (brett3d.js); die flache Karte bleibt für Geräte ohne WebGL und auf Wunsch
function setBrett(an) {
  const el = $('brett');
  if (an && !brett3d) brett3d = EilandBrett.create(el, {
    tippen: k => tapHex(k),
    zeigen(k, e) { if (e) tipXY = [e.clientX, e.clientY - (e.pointerType === 'touch' ? 40 : 0)]; if (k !== hoverK) hoverHex(k); else if (k) placeTip(...tipXY); },
    wappen(pid, was) { const e = flugzielEl(pid, was); if (!e) return null; const z = e.getBoundingClientRect(), b = el.getBoundingClientRect(); return { x: z.left + Math.min(z.width / 2, 60) - b.left, y: z.top + z.height / 2 - b.top }; },
    angekommen, weich, unten: () => wahlHoch,
    verloren() { setTimeout(() => { if (brett && brett3d.verloren()) { setBrett(false); render(); fit(); } }, 4000); },
  });
  brett = an ? brett3d : null;
  hideTip(); el.hidden = !brett; svg.toggleAttribute('hidden', !!brett); if (brett3d) brett3d.zeige(!!brett);
  document.querySelector('.nur3d').hidden = !brett;
  const b = $('flach'), t = brett ? 'Flache Karte zeigen' : 'Karte in 3D zeigen'; b.hidden = an && !brett3d; b.textContent = brett ? '2D' : '3D'; b.title = t; b.setAttribute('aria-label', t);
}
const svg = $('map'), world = $('world');
function applyView() { world.setAttribute('transform', `translate(${view.x.toFixed(1)},${view.y.toFixed(1)}) scale(${view.s.toFixed(4)})`); }
function fit() {
  if (brett) return brett.fit();
  const b = svg.getBoundingClientRect();
  if (!b.width || !b.height || !g) return;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const k in g.hex) { if (g.hex[k].fog) continue; const [x, y] = hx(g.hex[k]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const pad = g.x ? 1.1 * W : 16;        // etwas Nebelrand zeigen
  const w = x1 - x0 + W + pad, h = y1 - y0 + 2 * S + pad, hoch = b.height - Math.min(wahlHoch, b.height * .45);
  view.s = Math.max(0.3, Math.min(2.4, Math.min(b.width / w, hoch / h)));
  view.x = b.width / 2 - (x0 + x1) / 2 * view.s; view.y = hoch / 2 - (y0 + y1) / 2 * view.s; view.user = false;
  applyView();
}
function zoomAt(f, cx, cy) {
  const s = Math.max(0.3, Math.min(3, view.s * f));
  view.x = cx - (cx - view.x) * (s / view.s); view.y = cy - (cy - view.y) * (s / view.s); view.s = s; view.user = true;
  applyView();
}
// Kamerafahrt zu einem Händler oder einer Armee. Danach zeigt die Karte wieder die ganze Insel, außer jemand hat sie inzwischen selbst bewegt.
let fahrt = null, gleitT = 0, weichBis = 0;
const weich = () => performance.now() < weichBis;
function fitWeich() { const a = { ...view }; fit(); if (!a.s || !weich() || calm()) return; const z = { ...view }; Object.assign(view, a); gleite(z.x, z.y, z.s); view.user = false; }
function gleite(x, y, s) {
  const a = { ...view }, t0 = performance.now(), ms = calm() ? 0 : 420; cancelAnimationFrame(gleitT); view.user = true;
  let zuvor = null;
  const schritt = t => {
    if (zuvor && (view.x !== zuvor.x || view.y !== zuvor.y || view.s !== zuvor.s)) return;      // jemand greift in die Karte
    const v = ms ? Math.max(0, Math.min(1, (t - t0) / ms)) : 1, e = 1 - (1 - v) ** 3;
    view.s = a.s * (s / a.s) ** e; view.x = a.x + (x - a.x) * e; view.y = a.y + (y - a.y) * e; zuvor = { ...view }; applyView();
    if (v < 1) gleitT = requestAnimationFrame(schritt);
  };
  schritt(t0);
}
/** Zeigt Einheit i aus der gespielten Karte: ihr Feld in der Mitte, rundum das, was sie erreicht. Im Lager stehen die eigenen Städte im Bild. */
function zeigeEinheit(i) {
  const r = g.res, p = E.cur(g), wo = (r.type === 'handel' ? p.car : p.arm)[i], ks = wo ? [wo] : E.cityKeys(g, p.id); if (!ks.length) return;
  blick(ks, Math.max(2, Math.min(3, r.type === 'handel' ? r.range : r.mp[i])));
}
/** Zeigt, wo etwas geschehen ist. Der Blick bleibt dort, bis man selbst weiterspielt. */
function zeigeOrte(ks) { blick(ks, 2); fahrt.ort = true; }
/** Fährt so, dass alle Felder ks und rundum je weit Felder zu sehen sind. */
function blick(ks, weit) {
  const pk = ks.map(k => hx(g.hex[k])), mitte = n => (Math.min(...pk.map(q => q[n])) + Math.max(...pk.map(q => q[n]))) / 2;
  const x = mitte(0), y = mitte(1), rad = weit + Math.max(...pk.map(q => Math.hypot(q[0] - x, q[1] - y))) / W, frei = fahrt ? fahrt.frei : !(brett ? brett.nutzer : view.user);
  hideTip();
  if (brett) fahrt = { frei, d3: brett.nah(x / S, y / S, rad, frei) };
  else {
    const b = svg.getBoundingClientRect(), hoch = b.height - Math.min(wahlHoch, b.height * .45), ziel = Math.max(.6, Math.min(2.4, Math.min(b.width, hoch) / ((2 * rad + 1.2) * W))), s = frei ? ziel : Math.max(view.s, ziel), z = { x: b.width / 2 - x * s, y: hoch / 2 - y * s, s };
    gleite(z.x, z.y, z.s); fahrt = { frei, d2: z };
  }
}
/** Ist die Karte fertig gespielt, geht der Blick zurück auf die ganze Insel. */
function fahrtEnde() {
  if (!fahrt || fahrt.ort || (g.phase === 'resolve' && g.res && !preview) || modal === 'combat' || modal === 'combatEnd') return;      // solange ein Kampfdialog offen ist, bleibt der Blick beim Kampfort
  const f = fahrt; fahrt = null; if (!f.frei) return;
  if (f.d3) { if (brett && brett.steht(f.d3)) brett.fit(); }
  else if (!brett && view.x === f.d2.x && view.y === f.d2.y && view.s === f.d2.s) { weichBis = performance.now() + 400; fitWeich(); }
}
/** Der nächste eigene Schritt braucht wieder den Überblick. */
function ortEnde() { if (!fahrt || !fahrt.ort) return; const f = fahrt; fahrt = null; if (f.frei && (f.d3 ? brett && brett.steht(f.d3) : !brett && view.x === f.d2.x && view.y === f.d2.y && view.s === f.d2.s)) { if (brett) brett.fit(); else { weichBis = performance.now() + 400; fitWeich(); } } }
// W, A, S und D verschieben die Karte, solange sie gedrückt sind. Es zählt die Lage der Taste, nicht der Buchstabe.
const LAUF = { KeyW: [0, 1], KeyA: [-1, 0], KeyS: [0, -1], KeyD: [1, 0] }, laufTasten = new Set(); let laufT = 0;
const tippt = e => e && (e.isContentEditable || /^(TEXTAREA|SELECT)$/.test(e.tagName) || (e.tagName === 'INPUT' && !/^(range|checkbox)$/.test(e.type)));
const karteFrei = () => !draussen && $('sheet').hidden && !tippt(document.activeElement);
function lauf(jetzt) {
  if (!laufTasten.size || !karteFrei()) { laufTasten.clear(); laufT = 0; return; }
  const dt = laufT ? Math.min(.1, (jetzt - laufT) / 1000) : .016; laufT = jetzt;
  let x = 0, y = 0; for (const c of laufTasten) { x += LAUF[c][0]; y += LAUF[c][1]; }
  const n = Math.hypot(x, y);
  if (n) {
    x *= dt / n; y *= dt / n; if (!$('tip').hidden) hideTip();
    if (brett) brett.schiebe(x * .7, y * .7);
    else {
      const b = svg.getBoundingClientRect(), halt = (v, mitte, r) => Math.max(mitte - r, Math.min(mitte + r, v)); let rx = 0, ry = 0;
      for (const k in g.hex) { const [a, c] = hx(g.hex[k]); rx = Math.max(rx, Math.abs(a)); ry = Math.max(ry, Math.abs(c)); }
      view.x = halt(view.x - x * 750, b.width / 2, rx * view.s); view.y = halt(view.y + y * 750, b.height / 2, ry * view.s); view.user = true; applyView();      // die Insel bleibt im Bild
    }
  }
  requestAnimationFrame(lauf);
}
document.addEventListener('keydown', e => {
  if (!LAUF[e.code] || e.ctrlKey || e.metaKey || e.altKey || !karteFrei()) return;
  e.preventDefault(); if (laufTasten.has(e.code)) return;
  laufTasten.add(e.code); if (laufTasten.size === 1 && !laufT) requestAnimationFrame(lauf);
});
document.addEventListener('keyup', e => { if (e.key === 'Meta') laufTasten.clear(); else laufTasten.delete(e.code); });
addEventListener('blur', () => laufTasten.clear());
const ptr = new Map(); let drag = null, pinch = null, moved = false, tapped = null;
svg.addEventListener('pointerdown', e => {
  tapped = null;
  try { svg.setPointerCapture(e.pointerId); } catch (_) {}
  ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (e.pointerType === 'touch') { hideTip(); }
  if (ptr.size === 1) { moved = false; const t = e.target.closest ? e.target.closest('[data-k]') : null; drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, k: t ? t.dataset.k : null };
    if (e.pointerType === 'touch' && drag.k) { const k = drag.k, x = e.clientX, y = e.clientY - 40; hold = setTimeout(() => { if (!moved && ptr.size === 1) { moved = true; tipXY = [x, y]; hoverHex(k); } }, 420); } }
  else if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; moved = true; }
});
svg.addEventListener('pointermove', e => {
  if (!ptr.has(e.pointerId)) {
    if (e.pointerType === 'touch') return;
    const t = e.target.closest ? e.target.closest('[data-k]') : null, k = t ? t.dataset.k : null;
    tipXY = [e.clientX, e.clientY];
    if (k !== hoverK) hoverHex(k); else if (k) placeTip(e.clientX, e.clientY);
    return;
  }
  const prev = ptr.get(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptr.size === 1 && drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 7) return;
    if (!moved) hideTip(); moved = true; view.x = drag.vx + dx; view.y = drag.vy + dy; view.user = true; applyView();
  } else if (ptr.size === 2 && pinch) {
    const [a, b] = [...ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1, rect = svg.getBoundingClientRect();
    view.x += (e.clientX - prev.x) / 2; view.y += (e.clientY - prev.y) / 2;
    zoomAt(d / pinch.d, (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top);
    pinch.d = d;
  }
});
function pointerEnd(e) {
  if (!ptr.has(e.pointerId)) return;
  ptr.delete(e.pointerId); clearTimeout(hold);
  if (ptr.size === 0) { if (!moved && drag && drag.k && e.type === 'pointerup') tapped = drag.k; drag = null; pinch = null; }
  else if (ptr.size === 1) { const [a] = [...ptr.values()]; drag = { x: a.x, y: a.y, vx: view.x, vy: view.y, k: null }; pinch = null; moved = true; }
}
// Erst beim Klick handeln: sonst trifft der nachgereichte Klick am Handy den gerade geöffneten Dialog und schließt ihn wieder
svg.addEventListener('click', () => { const k = tapped; tapped = null; if (k) tapHex(k); });
svg.addEventListener('pointerup', pointerEnd);
svg.addEventListener('pointercancel', pointerEnd);
svg.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') hideTip(); });
svg.addEventListener('contextmenu', e => e.preventDefault());
svg.addEventListener('wheel', e => { e.preventDefault(); hideTip(); const r = svg.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
addEventListener('resize', () => { if (!view.user && !brett) fit(); });
if (window.ResizeObserver) new ResizeObserver(() => { if (!view.user && !brett) fitWeich(); }).observe($('stage'));

function tapHex(k) {
  if (preview || film) return;
  if (!mine()) return openHex(k);
  if (g.phase === 'resolve' && g.res && !g.res.combat) {
    const r = g.res, p = E.cur(g), ok = E.hexOptions(g).includes(k);
    if (ok && r.type === 'land' && r.mode === 'district') return openDistrict(k);
    if (ok && ((r.type === 'wehr' && r.mode === 'attack') || (armyMode(r) && E.armyInfo(g, p.id, r.sel, r).get(k).kind === 'attack'))) return openAttack(k);
    if (ok) return run({ t: 'hex', k });
    if (r.type === 'handel') { const i = p.car.findIndex((c, j) => c === k && !r.moved.includes(j)); if (i >= 0 && i !== r.sel) return run({ t: 'pick', i }); }
    if (armyMode(r)) { const i = p.arm.findIndex((a, j) => a === k && r.mp[j] > 0); if (i >= 0 && i !== r.sel) return run({ t: 'pick', i }); }
  }
  openHex(k);
}

// ---------- Kopf und Fokusleiste ----------
function renderTop() {
  if (filmFremd()) return;
  const a = preview || g.rundenende ? -1 : E.actor(g);
  $('tools').querySelector('[data-do="sheet:victory"] span').textContent = g.sturm ? 'Ziel' : g.krone ? 'Krone' : 'Siegkarten';
  $('tools').querySelector('[data-do="sheet:victory"] use').setAttribute('href', g.krone ? '#v-bruch' : '#v-sieg');
  const pips = p => (g.sturm ? `<span class="pips" role="img" aria-label="${plural(g.sturm.von[p.id], 'Lager', 'Lager')} zerstört">${`<i class="ok"></i>`.repeat(g.sturm.von[p.id]) || '<i></i>'}</span>` : `<span class="pips" role="img" aria-label="${punkte(p)} von ${g.krone ? `${g.krone.ziel} Bruchstücken zu Hause` : `${p.done.length} Siegkarten erfüllt`}">${(g.krone ? Array.from({ length: g.krone.ziel }, (_, i) => i < punkte(p)) : p.done).map(d => `<i class="${d ? 'ok' : ''}"></i>`).join('')}</span>`);
  $('chips').innerHTML = g.players.map(p => `<button class="chip${p.id === a ? ' on' : ''}" data-do="player:${p.id}" style="--c:${col(p.id)}">${crestOf(p.id)}<span><span class="nm">${esc(p.name)}</span>${pips(p)}</span>${net.code && isMine(p.id) ? '<small class="du">du</small>' : kiOf(p.id) ? '<small class="du">KI</small>' : ''}<span class="st"><span title="Städte">${v('stadt', 'Städte')}${E.cityKeys(g, p.id).length}</span><span title="Felder">${v('feld', 'Felder')}${E.friendlyKeys(g, p.id).length}</span></span></button>`).join('');
  const seq = E.events(g), evs = [seq[g.ev % seq.length]], S = g.sturm;
  $('when').innerHTML = `<button data-do="sheet:stand" title="Spielstand öffnen"><span class="rd"><small>Runde</small><b>${g.round}</b></span><span class="sd"><small>Spielstand${net.code && net.live ? `, Tisch ${net.code}` : ''}</small><span class="sr">${S ? `<span title="Zerstörte Lager">${v('p-camp', 'Zerstörte Lager')}<b>${E.razed(g)}/${S.ziel}</b></span><span title="Verwüstung">${v('p-barb', 'Verwüstung')}<b>${S.not}/${S.max}</b></span><i>bis Runde ${S.frist}</i>` : g.players.map(p => `<span title="${pname(p.id)}: ${punkte(p)} von ${noetig()} ${punktWort()}">${crestOf(p.id, 'sm')}<b>${punkte(p)}</b></span>`).join('') + `<i>von ${noetig()}</i>`}</span></span></button><span class="evs" data-gl="ev_${evs[0]}"><small>Am Ende dieser Runde</small><i class="nx">${icon(EV_ICON[evs[0]])}${E.EVENT_NAME[evs[0]]}</i>${vulkanUhr()}</span>`;
}
function canUndo() {
  return !!undo && !preview && !g.locked && undoKey === g.round + ':' + g.turn && ['resolve', 'confirm', 'token', 'upgrade'].includes(g.phase) && E.actor(g) === E.cur(g).id && mine();
}
/** Was eine Karte gerade bewirkt, als Symbolwerte: { i Symbol, n Wert, l Beschriftung, t Gelände, or „oder“ davor, plus Bonus }. */
function effects(type, p) {
  const slot = E.slotOf(g, p, type), c = E.cardDef(g, p, type), m = E.mods(g, p.id), tl = n => ({ t: E.SLOT_TERRAIN[Math.min(5, n) - 1], l: `bis ${terrName(n)}` });
  if (type === 'kultur') return [{ i: 'feld', n: c.n + m.cultureExtra, l: 'Marker legen', plus: m.cultureExtra }, Object.assign(tl(slot + m.cultureReach + c.ease), { x: 1 })];
  if (type === 'wissen') return [{ i: 'wissen', n: slot + c.bonus + m.techExtra, l: 'Felder vorrücken', plus: c.bonus + m.techExtra }];
  if (type === 'handel') return [{ i: 'haendler', n: c.n, l: 'Händler' }, { i: 'schritt', n: c.move + m.caravanMove, l: 'Felder weit', plus: m.caravanMove }, tl(slot), ...(c.water || E.boats(g) ? [{ i: 'welle', l: 'auch über Wasser', x: 1 }] : [])];
  if (type === 'bau') return [{ i: 'stadt', n: c.range, l: 'Felder bis zur neuen Stadt' }, Object.assign(tl(slot), { x: 1 }), { i: 'prod', n: slot + c.bonus + m.production, l: 'Produktion für ein Weltwunder', plus: c.bonus + m.production, or: 1 }];
  if (type === 'land') return [{ i: 'bezirk', n: c.n, l: c.n === 1 ? 'Bezirk anlegen' : 'Bezirke anlegen' }, Object.assign(tl(slot), { x: 1 }), { i: 'fest', n: slot + c.reinforce, l: 'Marker befestigen', plus: c.reinforce, or: 1 }];
  if (g.x) return [{ i: 'armee', n: p.arm.length, l: p.arm.length === 1 ? 'Armee' : 'Armeen' }, { i: 'schritt', n: slot + (c.march || 0) + E.sailor(g, p), l: E.boats(g) ? 'Schritte, auch über Wasser' : 'Schritte', plus: (c.march || 0) + E.sailor(g, p) }, { i: 'kampf', n: slot + c.bonus + m.attack, l: 'Kampfwert', plus: c.bonus + m.attack }];
  return [{ i: 'reich', n: c.attacks, l: `Angriffe, ${c.range} Felder weit`, x: 1 }, { i: 'kampf', n: slot + c.bonus + m.attack, l: 'Kampfwert', plus: c.bonus + m.attack }, { i: 'fest', n: slot + c.reinforce, l: 'Marker befestigen', plus: c.reinforce, or: 1 }];
}
/** Kurzwerte einer Stufe für die Stufenleiter. */
const levelBits = {
  kultur: c => [['feld', c.n], ...(c.ease ? [['reich', '+' + c.ease]] : [])],
  wissen: c => [['wissen', '+' + c.bonus]],
  handel: c => [['haendler', c.n], ['schritt', c.move], ...(c.water ? [['welle', '']] : [])],
  bau: c => [['stadt', c.range], ['prod', '+' + c.bonus]],
  wehr: c => g.x ? [['armee', c.armies], ...(c.march ? [['schritt', '+' + c.march]] : []), ['kampf', '+' + c.bonus]] : [['reich', c.attacks], ['kampf', '+' + c.bonus]],
  land: c => [['bezirk', c.n], ['fest', '+' + c.reinforce], ...(c.instant ? [['marker', '']] : [])],
};
/** Was sich ändert, wenn eine Karte auf Stufe `to` steigt: [{ i|t, l, a: vorher, b: nachher }]; a null = neu, b null = entfällt. */
function gains(type, p, to) {
  const q = Object.assign({}, p, { lvl: Object.assign({}, p.lvl, { [type]: to }) });
  if (q.arm && type === 'wehr') q.arm = Array.from({ length: Math.max(p.arm.length, E.CARDS.wehr[to - 1].armies) }, () => null);
  const id = e => (e.t ? 'gelaende' : e.i), from = effects(type, p), then = effects(type, q), out = [];
  then.forEach(e => {
    const o = from.find(x => id(x) === id(e));
    if (!o) out.push({ i: e.i, t: e.t, l: e.l, a: null, b: e.n });
    else if (o.n !== e.n || o.l !== e.l) out.push({ i: e.i, t: e.t, l: e.l, a: o.n !== e.n ? o.n : undefined, b: e.n });
  });
  from.forEach(o => { if (!then.some(e => id(e) === id(o))) out.push({ i: o.i, t: o.t, l: o.l, a: o.n, b: null }); });
  if (type === 'land' && E.CARDS.land[to - 1].instant && !E.cardDef(g, p, type).instant) out.push({ i: 'marker', l: 'Neue Bezirke zahlen sofort aus', a: null });
  return out;
}
/** Welche Stufe das Vorrücken um n Felder bringt: { lvl, at, now }. */
function nextTech(p, n) {
  let t = p.tech;
  for (let i = 1; i <= 24; i++) { t = t >= 24 ? E.TECH_LOOP : t + 1; if (E.TECH[t]) return { lvl: E.TECH[t], at: t, now: i <= n }; }
  return null;
}
/** Alle Aufstiege, die das Vorrücken um n Felder bringt, als Liste der Zielstufen. */
function techUps(p, n) {
  const out = [];
  for (let i = 0, t = p.tech; i < n; i++) { t = t >= 24 ? E.TECH_LOOP : t + 1; if (E.TECH[t] && g.types.some(k => p.lvl[k] < E.TECH[t])) out.push(E.TECH[t]); }
  return out;
}
/** „2 Aufstiege: II, III“ mit Abzeichen. */
/** Die nächsten n Felder auf der Wissensscheibe. */
const techWeg = (von, n) => { const w = []; for (let i = 0, t = von; i < n; i++) w.push(t = t >= 24 ? E.TECH_LOOP : t + 1); return w; };
let wegZuletzt = '';
/** Wissensscheibe als Leiste: erreicht, geplant, mit den übrigen Handelsmarkern noch möglich. Darüber die Felder mit Aufstieg. */
function forschLeiste(p, adv, tok) {
  const weg = techWeg(p.tech, adv + tok), plan = weg.slice(0, adv), mehr = weg.slice(adv), ziel = plan[plan.length - 1] || p.tech, sig = undoKey + ':' + adv, frisch = wegZuletzt && wegZuletzt !== sig && wegZuletzt.startsWith(undoKey + ':'); wegZuletzt = sig;
  const art = t => plan.includes(t) ? 'plan' : mehr.includes(t) ? 'mehr' : t <= p.tech ? 'da' : '';
  const zellen = Array.from({ length: 24 }, (_, i) => { const t = i + 1, l = E.TECH[t]; return `<i class="${art(t)}${t === ziel ? ' ziel' : ''}${t === ziel && frisch ? ' neu' : ''}">${l ? stufe(l) : ''}${t === ziel || t === p.tech ? `<b>${t}</b>` : ''}</i>`; }).join('');
  let tipp = '';
  for (let m = 1; m <= tok && !tipp; m++) { const a = techUps(p, adv), b = techUps(p, adv + m); if (b.length > a.length) tipp = `<span class="fmehr">${v('marker')}<span>Mit ${m} Handelsmarker${m > 1 ? 'n' : ''} mehr: Feld ${weg[adv + m - 1]} und ${a.length ? 'noch ein' : 'ein'} Aufstieg auf Stufe ${E.ROMAN[b[b.length - 1]]}</span></span>`; }
  return `<span class="fl" role="img" aria-label="Wissensscheibe: Du stehst auf Feld ${p.tech} und kommst auf Feld ${ziel} von 24">${zellen}</span>${tipp}`;
}
const upsText = l => `<span class="lvs">${l.map(x => stufe(x)).join('')}</span><b>${l.length === 1 ? `1 Aufstieg auf Stufe ${E.ROMAN[l[0]]}` : new Set(l).size === 1 ? `${l.length} Aufstiege auf Stufe ${E.ROMAN[l[0]]}` : `${l.length} Aufstiege: Stufe ${l.map(x => E.ROMAN[x]).join(' und ')}`}</b>`;
const gainRow = e => `<span class="gn${e.b === null ? ' weg' : e.a === null ? ' neu' : ''}">${e.t ? hexIcon(e.t) : v(e.i)}<span>${e.a === null ? 'Neu: ' : e.b === null ? 'Entfällt: ' : ''}${e.l}</span>${e.b == null ? '' : `<b>${e.a != null ? `${e.a} › ` : ''}<em>${e.b}</em></b>`}</span>`;
let upSeen = '', upSince = 0, upZug = { k: '', n: 0 };
/** Offene Aufstiege des Spielers und wie viele es in diesem Zug zusammen sind. */
function upStand() {
  const pid = E.actor(g), offen = g.queue.filter(q => q.k === 'upgrade' && q.pid === pid).map(q => q.level), k = `${g.round}:${g.turn}:${pid}`;
  if (upZug.k !== k || offen.length > upZug.n) upZug = { k, n: offen.length, l: offen };
  return { offen, alle: upZug.l, nr: upZug.n - offen.length + 1, key: `${k}:${offen.length}:${offen[0]}` };
}
/** Übersicht beim Aufstieg: Zielstufe, Zahl der Aufstiege und jede Karte, die aufsteigen kann. */
function openUp() {
  if (g.phase !== 'upgrade' || !mine()) return;
  const p = g.players[E.actor(g)], to = g.queue[0].level, st = upStand(), kann = p.row.filter(t => p.lvl[t] < to), rest = p.row.filter(t => p.lvl[t] >= to);
  upSeen = st.key; upSince = Date.now();
  show(`<div class="uph">${stufe(to, 'gross')}<div><h2>Aufstieg auf Stufe ${E.ROMAN[to]}</h2><p>${st.alle.length > 1 ? `Aufstieg ${st.nr} von ${st.alle.length} in diesem Zug` : 'Ein Aufstieg in diesem Zug'}</p>${st.alle.length > 1 ? `<div class="upz">${st.alle.map((l, i) => `<i class="${i + 1 < st.nr ? 'fertig' : i + 1 === st.nr ? 'jetzt' : ''}">${stufe(l)}</i>`).join('')}</div>` : ''}</div><button class="x" data-do="close" aria-label="Schließen">×</button></div>
<h3>${kann.length === 1 ? 'Diese Karte kann' : `Diese ${kann.length} Karten können`} aufsteigen, wähle eine</h3>
<div class="upl">${kann.map(t => {
    const q = Object.assign({}, p, { lvl: Object.assign({}, p.lvl, { [t]: to }) });
    return `<button class="upr s${E.rawSlot(g, p, t)}" data-do="steige:${t}" aria-label="${tn(t)} von Stufe ${E.ROMAN[p.lvl[t]]} auf Stufe ${E.ROMAN[to]} heben"><span class="art"><svg aria-hidden="true"><use href="#a-${t}"/></svg></span><span class="un"><b>${tn(t)}</b><small>${E.cardDef(g, q, t).name}</small></span><span class="uz">${stufe(p.lvl[t], 'alt')}<i>›</i>${stufe(to)}</span><span class="ug">${gains(t, p, to).map(gainRow).join('')}</span></button>`;
  }).join('')}</div>
${rest.length ? `<p class="upx">Schon so weit: ${rest.map(t => `<span>${stufe(p.lvl[t])}${tn(t)}</span>`).join('')}</p>` : ''}`, 'up', 'auf');
}
/** Vorschau auf den Aufstieg beim Zeigen auf eine Fokuskarte, solange geforscht oder aufgestiegen wird. */
function upTip(type, el) {
  const p = g.players[viewPid()], up = g.phase === 'upgrade', nt = up ? { lvl: g.queue[0].level, now: true } : nextTech(p, g.res.adv), t = $('tip');
  if (!nt) return;
  const lvl = p.lvl[type], ok = lvl < nt.lvl, key = `${type}${nt.lvl}${nt.now}${lvl}`;
  hoverK = null;
  if (t.className !== 'up' || t.dataset.k !== key) {
    const q = Object.assign({}, p, { lvl: Object.assign({}, p.lvl, { [type]: nt.lvl }) }), list = ok ? gains(type, p, nt.lvl) : [];
    t.className = 'up'; t.dataset.k = key;
    t.innerHTML = `<div class="hx-h dk" style="--t:var(--raised)">${icon('i-' + type)}<div style="min-width:0;flex:1"><b>${tn(type)}</b><small>${ok ? E.cardDef(g, q, type).name : E.cardDef(g, p, type).name}</small></div><span class="uz">${stufe(lvl, ok ? 'alt' : '')}${ok ? `<i>›</i>${stufe(nt.lvl)}` : ''}</span></div>
<div class="hx-b">${ok ? list.map(e => `<div class="fr${e.b === null ? ' weg' : ''}">${e.t ? hexIcon(e.t) : v(e.i)}<span>${e.a === null ? 'Neu: ' : e.b === null ? 'Entfällt: ' : ''}${e.l}</span><b>${e.b === null || e.b == null ? '' : e.a != null ? `${e.a} › <em>${e.b}</em>` : `<em>${e.b}</em>`}</b></div>`).join('') || '<div>Keine Änderung.</div>' : `<div>Steht schon auf Stufe ${E.ROMAN[lvl]}. Dieser Aufstieg bringt ihr nichts.</div>`}
${up ? (ok ? `<div class="act">${stufe(nt.lvl)}<span>Klicken: auf Stufe ${E.ROMAN[nt.lvl]} heben</span></div>` : '') : `<div class="act no"><span>${nt.now ? `Beim Vorrücken erreichst du Feld ${nt.at} und darfst eine Karte auf Stufe ${E.ROMAN[nt.lvl]} heben.` : `Den Aufstieg gibt es erst auf Feld ${nt.at}, dafür reicht dieser Zug nicht.`}</span></div>`}</div>`;
  }
  t.hidden = false;
  const b = el.getBoundingClientRect(), w = t.offsetWidth;      // über der Karte, damit die Nachbarkarten frei bleiben
  t.style.transform = `translate(${Math.round(Math.max(8, Math.min(innerWidth - w - 8, b.left + b.width / 2 - w / 2)))}px,${Math.round(Math.max(8, b.top - t.offsetHeight - 14))}px)`;
}
const upNow = () => !preview && !film && mine() && $('sheet').hidden && (g.phase === 'upgrade' || (g.phase === 'resolve' && g.res && g.res.type === 'wissen'));
const coins = (n, cap) => Array.from({ length: cap }, (_, j) => (j < n ? v('marker') : '<i></i>')).join('');
/** Vorderseite einer Fokuskarte, wie sie in der Leiste liegt. */
function cardFace(p, type, o = {}) {
  const raw = E.rawSlot(g, p, type), lvl = p.lvl[type], c = E.cardDef(g, p, type), cap = E.tokenCap(g, p.id), gov = p.gov === type;
  const neu = o.to ? gains(type, p, o.to) : [];
  const ef = effects(type, p).filter(e => !e.x && e.n != null).map(e => { const d = neu.find(x => x.i === e.i && x.b != null && x.a != null); return `<span${d ? ' class="nu"' : ''}>${v(e.i)}${d ? `${d.a}›${d.b}` : e.n}</span>`; }).join('');
  return `<${o.tag || 'div'} class="fc s${raw} ${o.cls || ''}" data-t="${type}"${o.attr || ''}><span class="art"><svg aria-hidden="true"><use href="#a-${type}"/></svg><span class="slotno">${raw}${gov ? '<i class="gv">+1</i>' : ''}</span><span class="lvl${o.up ? ' up' : ''}">${o.up ? `${stufe(lvl, 'alt')}${v('stufe')}` : ''}${stufe(o.up || lvl)}</span></span><span class="bd"><span class="ty">${icon('i-' + type)}<span>${E.TYPE_NAME[type]}</span></span><span class="nm">${c.name}</span><span class="ef">${ef}</span><span class="tk">${coins(p.tok[type], cap)}</span></span></${o.tag || 'div'}>`;
}
let dealt = null;
let fertigK = '', fertigSeit = 0;
function renderDock() {
  const pid = viewPid(), my = !preview && mine(), live = !preview && pid === E.actor(g), p = g.players[pid], r = g.res, q = g.queue[0], cap = E.tokenCap(g, pid), me = E.cur(g);
  const govs = my && g.phase === 'gov' ? E.govOptions(g, pid) : [];
  $('dock').style.setProperty('--c', col(pid));
  $('row').className = p.row.length > 5 ? 'six' : '';
  const ups = my && r && r.type === 'wissen' && g.phase === 'resolve' ? techUps(p, r.adv) : [];
  const box = $('row'), old = {};
  if (dealt && dealt.pid === pid) box.querySelectorAll('.fc').forEach(el => { const b = el.getBoundingClientRect(); if (b.width) old[el.dataset.t] = b.left; });
  const verdeckt = !box.offsetHeight; const spielt = !!(my && r && g.phase === 'resolve'); if ($('dock').classList.contains('spielt') !== spielt) weichBis = performance.now() + 400; $('dock').classList.toggle('spielt', spielt);      // am Handy weichen die Handkarten der Landkarte, solange eine Karte wirkt
  box.innerHTML = p.row.map(type => {
    const slot = E.rawSlot(g, p, type), lvl = p.lvl[type], gov = p.gov === type;
    let cls = '', act = `card:${type}`, up = 0, to = 0;
    if (preview) cls = '';
    else if (!my) cls = live && r && g.phase === 'resolve' && r.type === type ? 'act' : 'dim';
    else if (g.phase === 'choose') cls = 'can';
    else if (g.phase === 'token') { if (p.tok[type] < cap) { cls = 'can'; act = `token:${type}`; } else cls = 'dim'; }
    else if (g.phase === 'upgrade') { if (lvl < q.level) { cls = 'can'; act = `upgrade:${type}`; up = to = q.level; } else cls = 'dim'; }
    else if (g.phase === 'gov') { if (govs.includes(type)) { cls = 'can'; act = `gov:${type}`; } else cls = 'dim'; }
    else if (r) { cls = r.type === type ? 'act' : 'dim'; up = ups.find(l => lvl < l) || 0; if (up && cls === 'dim') cls = 'bald'; }
    else cls = 'dim';      // Zug abgewickelt: keine Karte ist mehr spielbar
    return cardFace(p, type, { tag: 'button', cls, up, to, attr: ` data-do="${act}" aria-label="${tn(type)} Stufe ${E.ROMAN[lvl]}${up ? `, kann auf Stufe ${E.ROMAN[up]} steigen,` : ''} auf Platz ${slot}${gov ? ', durch die Regierungsform einen Platz stärker' : ''}, ${p.tok[type]} Handelsmarker"` });
  }).join('');
  if (!calm() && !preview) box.querySelectorAll('.fc').forEach((el, i) => {      // Karten gleiten auf ihren neuen Platz; beim Spielerwechsel wird neu ausgeteilt
    if (!el.animate) return;
    const x = old[el.dataset.t];
    if (!dealt || dealt.pid !== pid || verdeckt) el.animate([{ transform: 'translateY(70px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, delay: i * 35, easing: 'cubic-bezier(.2,.9,.3,1.1)', fill: 'backwards' });
    else if (x != null && Math.abs(x - el.getBoundingClientRect().left) > 4) el.animate([{ transform: `translateX(${x - el.getBoundingClientRect().left}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,.8,.3,1)' });
  });
  if (!calm() && dealt && dealt.pid === pid && dealt.lvl) box.querySelectorAll('.fc').forEach(el => {      // frisch aufgestiegen: Das neue Abzeichen wird aufgeprägt
    const t = el.dataset.t;
    if (!el.animate || !(p.lvl[t] > dealt.lvl[t])) return;
    el.querySelector('.lvl').animate([{ transform: 'scale(3.2) rotate(-14deg)', opacity: 0 }, { transform: 'scale(.86)', opacity: 1, offset: .55 }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.3,.8,.3,1)' });
    el.animate([{ boxShadow: '0 0 0 2px var(--ink),0 0 0 6px var(--buoy),0 0 34px 8px var(--buoy)' }, {}], { duration: 1300, easing: 'ease-out' });
  });
  dealt = preview ? null : { pid, lvl: Object.assign({}, p.lvl) };

  // Aufbau der Leiste, in jeder Lage gleich. Oben: wer, womit, was ist zu tun. Darunter je Angabe ein Schildchen.
  // Knöpfe: links zurück, in der Mitte die Möglichkeiten, rechts außen weiter.
  let was = '', extra = '', acts = '', angaben = '', achtung = '', karte = r && my && g.phase === 'resolve' ? r.type : '';
  const B = (ic, label, d, cls = '', o = {}) => {
    acts += `<button class="btn ${cls}" data-do="${d}"${o.aus ? ' disabled' : ''}>${ic ? /^</.test(ic) ? ic : v(ic) : ''}<span>${label}</span>${o.n != null ? `<small class="da">${o.n}</small>` : ''}</button>`;
  };
  /** Auswahl über der Leiste, auf der Landkarte: je Einheit oder Möglichkeit ein Bild. o: an gewählt, aus nicht wählbar, ok erledigt */
  let wahl = '', forsch = '';
  const W = (bild, name, info, d, o = {}) => { wahl += `<button class="wz${o.an ? ' an' : ''}" data-do="${d}" aria-pressed="${!!o.an}" title="${o.t || name}"${o.aus ? ' disabled' : ''}>${bild}<span>${name}<small>${info}</small></span>${o.ok ? icon('u-ok', 'wok') : ''}</button>`; };
  const wahlBild = (art, ersatz, id = '') => bild3d(pid, art, id) || `<svg class="wb flach" style="color:${col(pid)}" aria-hidden="true"><use href="#${ersatz}"/></svg>`;
  const A = (ic, text, cls = '', gl = '') => { angaben += `<span class="an ${cls}"${gl ? ` data-gl="${gl}"` : ''}>${ic ? /^</.test(ic) ? ic : v(ic) : ''}<span>${text}</span></span>`; };
  const land = n => A(hexIcon(E.SLOT_TERRAIN[Math.max(1, Math.min(5, n)) - 1]), `Gelände bis ${terrName(n)}`);
  const farbe = (f, text) => A(`<i class="fa" style="--f:${f}"></i>`, text);
  const tok = r ? me.tok[r.type] : 0;
  const zahl = (label = '+1') => B('marker', label, 'spend', tok > 0 ? 'nutz' : '', { aus: tok <= 0, n: tok > 0 ? `<span class="mz" aria-hidden="true">${v('marker').repeat(tok)}</span>${tok} da` : '0 da' });
  const fertig = (gelb, label = 'Fertig') => B('u-ok', label, 'done', (gelb ? 'pri ' : '') + 'aussen');
  const nichts = label => B('u-nichts', label, 'done', 'aussen');
  if (preview) was = 'Stelle unten die Partie zusammen.';
  else if (g.phase === 'over') { was = endText(); if (EilandFilm.lohnt(g)) B('u-los', 'Zeitraffer', 'film'); B('u-wuerfel', 'Neue Partie', 'sheet:setup', 'pri aussen'); }
  else if (!my) was = waitText();
  else if (g.phase === 'choose') { was = 'Zieh eine Fokuskarte auf die Insel'; A('u-weiter', 'Rechts wirkt stärker'); A('u-finger', 'Antippen erklärt'); }
  else if (g.phase === 'token') { was = `Lege ${q.n === 1 ? '1 Handelsmarker auf eine Karte' : `${q.n} Handelsmarker auf deine Karten`}`; A('marker', `noch ${q.n}`, 'wichtig', 'marker'); if (q.why === 'Markttag') marktLohn(pid).forEach(([ic, n, t]) => A(ic, `+${n} ${t}`)); else A(lohnIcon({ ...q, k: q.wo }), `${esc(lohnVon({ ...q, k: q.wo }))}`); }
  else if (g.phase === 'upgrade') {
    const st = upStand(), n = p.row.filter(t => p.lvl[t] < q.level).length;
    extra = `<span class="ups">${stufe(q.level, 'gross')}<span><b>Aufstieg auf Stufe ${E.ROMAN[q.level]}</b>${st.alle.length > 1 ? `Aufstieg ${st.nr} von ${st.alle.length}. ` : ''}Tippe eine Karte an, ${n === 1 ? '1 kann' : `${n} können`} aufsteigen.</span></span>`;
    B(stufe(q.level), 'Alle Aufstiege ansehen', 'sheet:up', 'pri aussen');
  }
  else if (g.phase === 'gov') {
    was = 'Neue Regierung: Tippe links eine Karte an'; A('krone', 'Sie wirkt dann einen Platz stärker', 'wichtig');
    govs.forEach(t => A('i-' + t, `${tn(t)}: ${E.GOV[t]}`)); if (p.gov) A('u-info', `Bisher: ${E.GOV[p.gov]}`);
    B(p.gov ? 'u-ok' : 'u-nichts', p.gov ? `${E.GOV[p.gov]} behalten` : 'Keine ausrufen', 'gov:', 'aussen');
  }
  else if (g.phase === 'sage') { was = `Deine Clan-Geschichte: „${E.sageNow(g).kap.titel}“`; A('u-info', 'Entscheide dich, dann beginnt dein Zug'); B('u-buch', 'Kapitel öffnen', 'sheet:sage', 'pri aussen'); }
  else if (g.phase === 'confirm') was = 'Dein Zug ist abgewickelt';
  else if (r) {
    const none = !E.hexOptions(g).length;
    const reinforce = () => {
      was = 'Befestige eigene Marker, tippe sie an'; A('fest', `noch ${r.left}`, 'wichtig', 'fest');
      if (none) achtung = 'Kein unbefestigter Marker vorhanden';
      zahl();
    };
    if (r.combat) was = 'Kampf läuft';
    else if (r.type === 'kultur') {
      was = r.left > 0 ? 'Tippe Felder an und lege Marker' : 'Alle Marker liegen'; A('feld', `noch ${r.left}`, 'wichtig', 'siedel'); land(r.reach); A('stadt', 'neben deinem Gebiet');
      if (none && r.left > 0) achtung = 'Gerade passt kein Feld';
      zahl('+1 Marker'); fertig(r.left <= 0 || none);
    } else if (r.type === 'wissen') {
      const nt = nextTech(me, r.adv), fehlt = nt && !ups.length ? (nt.at > me.tech ? nt.at - me.tech : nt.at - me.tech + 25 - E.TECH_LOOP) - r.adv : 0;
      was = `Rücke ${plural(r.adv, 'Feld', 'Felder')} auf der Wissensscheibe vor`; if (me.tech + r.adv > 24) A('u-info', `Nach Feld 24 geht es bei Feld ${E.TECH_LOOP} weiter`);
      const steigt = ups.length ? me.row.filter(t => me.lvl[t] < ups[0]) : [];
      forsch = `<div class="foh">${v('wissen')}<h3>Forschen</h3><span class="fon">+${r.adv}<small>${r.adv === 1 ? 'Feld' : 'Felder'}</small></span></div>${forschLeiste(me, r.adv, tok)}
<div class="upv">${ups.length ? `Bringt ${upsText(ups)}` : fehlt > 0 ? `${stufe(nt.lvl)}Noch kein Aufstieg, dafür ${fehlt === 1 ? 'fehlt 1 Feld' : `fehlen ${fehlt} Felder`}` : ''}</div>${steigt.length ? `<div class="fok"><span>Zur Wahl:</span>${steigt.map(t => `<i>${v('i-' + t)}${tn(t)}</i>`).join('')}</div>` : ''}
<div class="fom" role="group" aria-label="Handelsmarker einsetzen">${`<i class="mu weg" title="Eingesetzt">${v('marker')}</i>`.repeat(r.spent)}${`<button class="mu" data-do="spend" title="Handelsmarker einsetzen: 1 Feld weiter" aria-label="Handelsmarker einsetzen: 1 Feld weiter">${v('marker')}<b>+1</b></button>`.repeat(tok)}<span>${tok ? 'Tippe eine Münze an, jede bringt dich 1 Feld weiter' : r.spent ? 'Alle Handelsmarker eingesetzt' : 'Auf Wissen liegen gerade keine Handelsmarker'}</span></div>
<button class="btn pri big" data-do="go">${v('u-weiter')}<span>${plural(r.adv, 'Feld', 'Felder')} vorrücken</span></button>`;
    } else if (r.type === 'handel') {
      was = r.sel == null ? 'Wähle einen Händler' : me.car.length > 1 ? `Tippe das Ziel für Händler ${r.sel + 1} an` : 'Tippe das Ziel für deinen Händler an';
      if (r.sel != null) {
        A('schritt', `${plural(r.range, 'Feld', 'Felder')} weit`, 'wichtig'); land(r.maxD); if (r.water) A('welle', 'über Wasser');
        if (traegt(me.id, 'car', r.sel)) A('v-bruch', 'trägt ein Bruchstück, bring es in deine Hauptstadt', 'wichtig', 'bruch');
        if (g.x) A('nebel', 'am Ende Nebel lüften', '', 'nebel');
        if (none) achtung = 'Gerade ist nichts erreichbar';
      }
      me.car.forEach((c, i) => { const weg = r.moved.includes(i), name = me.car.length > 1 ? `Händler ${i + 1}` : 'Händler'; W(wahlBild('haendler', 'p-cart'), name, weg ? 'ist gezogen' : traegt(me.id, 'car', i) ? 'mit Bruchstück' : c == null ? 'im Lager' : g.hex[c].city ? 'in der Stadt' : E.TERRAIN[g.hex[c].t].name, `einheit:${i}`, { an: i === r.sel, aus: weg, ok: weg, t: `${name} wählen und auf der Karte zeigen` }); });
      zahl('+1 Feld'); fertig(none && r.sel != null);
    } else if (r.type === 'bau') {
      const fest = !!(r.used || r.spent), wz = r.w || (E.CATS.map(c => g.market[c][0]).find(Boolean) || 'steinkreis');
      W(wahlBild('stadt', 'p-city'), 'Stadt', 'gründen', 'wahl:city', { an: r.mode === 'city', aus: fest, t: 'Stadt gründen: Bauplätze auf der Karte zeigen' });
      W(wahlBild('wunder', 'v-wunder', wz), 'Weltwunder', !r.w ? 'auswählen' : r.used ? E.WONDER[r.w].name : 'wechseln', 'wahl:wonder', { an: r.mode === 'wonder', aus: !!r.used, t: 'Weltwunder bauen: Auswahl öffnen' });
      if (!r.mode) { was = 'Was soll entstehen?'; nichts('Nichts bauen'); }
      else if (r.mode === 'city') {
        was = 'Tippe das Feld für die neue Stadt an'; land(r.slot); A('schritt', `${plural(r.range, 'Feld', 'Felder')} weit`); A('haendler', 'oder beim Händler'); A('u-nichts', 'nicht neben Städten');
        if (none) achtung = 'Gerade passt kein Feld';
        nichts('Nichts bauen');
      } else if (!r.w) { was = 'Tippe auf „Weltwunder“ und wähle eines aus'; A('prod', `${r.prod} Produktion`, 'wichtig', 'prod'); nichts('Nichts bauen'); }
      else {
        const w = E.WONDER[r.w], rt = E.CAT_RES[w.cat], cost = E.wonderCost(g, r.w), da = r.prod >= cost;
        was = da ? `${w.name}: Tippe die Stadt an, in der es stehen soll` : `${w.name}: Setze Handelsmarker oder Rohstoffe ein`;
        A('prod', `${r.prod} von ${cost} Produktion`, 'wichtig', 'prod'); if (!da) achtung = `Es ${cost - r.prod === 1 ? 'fehlt' : 'fehlen'} noch ${cost - r.prod}`;
        zahl('+1');
        B(resIcon(rt), `+2 ${E.RES[rt].name}`, 'useRes', '', { aus: me.res[rt] <= 0, n: `${me.res[rt]} da` });
        g.nats.forEach((n, i) => { if (n.holder === me.id && E.NATURALS[n.def].res === rt) B(resIcon(rt), `+2 ${E.NATURALS[n.def].name}`, `useNat:${i}`, '', { aus: me.natUsed.includes(i) }); });
        nichts('Nichts bauen');
      }
    } else if (r.type === 'wehr') {
      if (r.mode === 'army') {
        was = r.sel == null ? 'Wähle eine Armee' : me.arm.length > 1 ? `Tippe das Ziel für Armee ${r.sel + 1} an` : 'Tippe das Ziel für deine Armee an';
        if (r.sel != null) {
          A('schritt', `noch ${plural(r.mp[r.sel], 'Schritt', 'Schritte')}`, 'wichtig'); A('kampf', `Kampfwert ${r.base} + Würfel`, '', 'kampf');
          if (traegt(me.id, 'arm', r.sel)) A('v-bruch', 'trägt ein Bruchstück, bring es in deine Hauptstadt', 'wichtig', 'bruch');
          farbe('var(--buoy)', 'ziehen'); farbe('var(--blood)', 'angreifen'); farbe('var(--foam)', 'Nebel lüften');
          if (me.arm[r.sel] == null) A('stadt', 'startet in einer deiner Städte');
        }
        me.arm.forEach((a, i) => { const weg = r.mp[i] <= 0, name = me.arm.length > 1 ? `Armee ${i + 1}` : 'Armee'; W(wahlBild('armee', 'p-army'), name, weg ? 'ist gezogen' : a == null ? 'im Lager' : (traegt(me.id, 'arm', i) ? 'mit Bruchstück, ' : '') + plural(r.mp[i], 'Schritt', 'Schritte'), `einheit:${i}`, { an: i === r.sel, aus: weg, ok: weg, t: `${name} wählen und auf der Karte zeigen` }); });
        fertig(none && r.sel != null);
      }
      else {
        const los = !!(r.did || r.spent);
        W(wahlBild('armee', 'p-army'), 'Angreifen', `${r.attacks}×`, 'wahl:attack', { an: r.mode === 'attack', aus: los && r.mode !== 'attack', t: 'Angreifen: Ziele auf der Karte zeigen' });
        W(wahlBild('fest', 'v-fest'), 'Befestigen', `${r.rein} Marker`, 'wahl:reinforce', { an: r.mode === 'reinforce', aus: los && r.mode !== 'reinforce', t: 'Marker befestigen: Felder auf der Karte zeigen' });
        if (!r.mode) { was = 'Was willst du tun?'; nichts('Nichts tun'); }
        else if (r.mode === 'attack') {
          was = 'Tippe ein Ziel zum Angreifen an'; A('reich', `noch ${plural(r.left, 'Angriff', 'Angriffe')}`, 'wichtig'); A('kampf', `Kampfwert ${r.base} + Würfel`, '', 'kampf'); A('schritt', `${plural(r.range, 'Feld', 'Felder')} ab deinem Gebiet`);
          if (none) achtung = 'Gerade ist kein Ziel in Reichweite';
          fertig(none);
        } else { reinforce(); fertig(r.left <= 0 || none); }
      }
    } else if (r.type === 'land') {
      const los = !!(r.did || r.spent), frei = E.districtsLeft(g, pid)[0] || Object.keys(E.DISTRICTS)[0];
      W(wahlBild('bezirk', 'v-bezirk', frei), r.n > 1 ? 'Bezirke' : 'Bezirk', r.n > 1 ? `bauen, ${r.n}×` : 'bauen', 'wahl:district', { an: r.mode === 'district', aus: los && r.mode !== 'district', t: 'Bezirk bauen: Bauplätze auf der Karte zeigen' });
      W(wahlBild('fest', 'v-fest'), 'Befestigen', `${r.rein} Marker`, 'wahl:reinforce', { an: r.mode === 'reinforce', aus: los && r.mode !== 'reinforce', t: 'Marker befestigen: Felder auf der Karte zeigen' });
      if (!r.mode) { was = 'Was willst du tun?'; nichts('Nichts tun'); }
      else if (r.mode === 'district') {
        was = 'Tippe ein Feld neben deiner Stadt an'; A('bezirk', `noch ${plural(r.left, 'Bezirk', 'Bezirke')}`, 'wichtig', 'bezirk'); land(r.slot);
        if (!none) A('<b class="v3">+3</b>', [...lohnMarken(true, new Set(E.hexOptions(g)), false, null).values()].some(l => l.ts) ? 'diese Bezirke bringen dort den vollen Ertrag' : 'voller Ertrag geht gerade nirgends');
        A('u-info', 'jede Art nur einmal'); A('stadt', 'höchstens 2 je Stadt');
        if (none) achtung = 'Gerade passt kein Feld';
        fertig(none);
      } else { reinforce(); fertig(r.left <= 0 || none); }
    }
  }
  if (my && g.phase === 'confirm') { B('u-zug', 'Zug beenden', 'end', 'pri aussen'); if (fertigK !== undoKey) { fertigK = undoKey; fertigSeit = Date.now(); } } else fertigK = '';
  if (canUndo()) acts = `<button class="btn zur${g.phase === 'confirm' ? '' : ' kurz'}" data-do="undo" aria-label="Zug zurücknehmen" title="Zug zurücknehmen">${v('u-undo')}<span>Zurücknehmen</span></button>` + acts;
  if (achtung) A('u-info', achtung, 'achtung');
  if (!my && net.live) { const t = andere().find(wartet); if (t) B('u-leute', `Tisch ${t.code}: ${dranText(t)}`, 'watch:' + t.code, 'pri'); }      // die Wartezeit für eine andere Partie nutzen
  $('prompt').innerHTML = `<div class="wer"><button class="who" data-do="player:${pid}">${crestOf(pid, 'sm')}${pname(pid)}</button>${karte ? `<button class="mit" data-do="card:${karte}" title="Karte ansehen">${v('i-' + karte)}${tn(karte)}${stufe(me.lvl[karte])}</button>` : ''}</div><div class="say">${was ? `<p class="was">${was}</p>` : ''}${extra}${angaben ? `<div class="ans">${angaben}</div>` : ''}</div>`;
  $('acts').innerHTML = acts; renderWahl(wahl, forsch);
  if (my && brett && g.phase === 'choose') { clearTimeout(vorratT); vorratT = setTimeout(() => { if (brett && g && !preview && g.players[pid]) for (const a of ['armee', 'haendler', 'stadt', 'fest']) bild3d(pid, a); }, 900); }      // Bilder schon zeichnen, bevor eine Karte gespielt wird
  if (zieh) { if (ziehbar()) ziehZeigen(); else ziehEnde(false); }
}
let vorratT = 0, wahlHtml = '', wahlHoch = 0;      // wahlHoch: so viele Bildpunkte deckt die Auswahl unten auf der Landkarte ab
/** Bild einer Figur oder eines Bauwerks im Stil des Clans, wie auf dem 3D-Brett; leer auf der flachen Karte. */
function bild3d(pid, art, id = '') { const s = brett && EilandBrett.bild(art, { farbe: col(pid), stil: g.players[pid].clan, id }); return s ? `<img class="wb" src="${s}" alt="" draggable="false">` : ''; }
/** Auswahl zur gespielten Karte, unten auf der Landkarte: Einheiten oder Möglichkeiten. Beim Forschen liegt dort die Wissensscheibe. */
function renderWahl(wahl, forsch) {
  const el = $('wahl'), html = forsch || wahl, neu = !wahlHtml;
  if (html !== wahlHtml) { el.innerHTML = wahlHtml = html; el.className = forsch ? 'forsch' : ''; if (html) el.classList.toggle('neu', neu); }
  el.hidden = !html; const hoch = wahl && html ? el.offsetHeight + 8 : 0; if (hoch === wahlHoch) return;
  wahlHoch = hoch; $('stage').style.setProperty('--wh', hoch + 'px');      // so hoch rückt, was sonst unten auf der Landkarte liegt
  weichBis = performance.now() + 400; if (!fahrt && !(brett ? brett.nutzer : view.user)) { if (brett) brett.fit(); else fitWeich(); }      // die Insel bleibt ganz zu sehen
}
const endText = () => (g.sturm ? (g.sturm.ende === 'sieg' ? 'Ihr habt die Plünderer geschlagen.' : 'Die Plünderer behalten die Insel.') : `${pname(g.winner)} gewinnt die Partie.`);
/** Was die anderen Geräte sehen, solange jemand anderes am Zug ist. */
function waitText() {
  if (abgelaufen()) return `Die Zeit ist um. Die KI spielt für ${pname(E.actor(g))} weiter.`;
  const a = E.actor(g), r = g.res;
  const what = g.phase === 'choose' ? 'wählt eine Fokuskarte' : g.phase === 'token' ? 'verteilt Handelsmarker' : g.phase === 'upgrade' ? 'wählt eine höhere Kartenstufe'
    : g.phase === 'gov' ? 'entscheidet über die Regierungsform' : g.phase === 'sage' ? 'erlebt ein Kapitel der Clan-Geschichte' : g.phase === 'confirm' ? 'beendet gleich den Zug' : r && r.combat ? 'kämpft' : r ? `spielt ${tn(r.type)}` : 'ist am Zug';
  return `${pname(a)} ${what}. <small>${g.players.some(p => isMine(p.id)) ? net.code ? 'Du siehst live zu, bis du dran bist.' : 'Danach geht es bei dir weiter.' : 'Du schaust ohne eigenen Platz zu.'}</small>`;
}
function render() { if (film) film.zeichne(); renderTop(); renderVorrat(); renderMap(); renderDock(); renderCoach(); fahrtEnde(); if (lohnNeu.length) { const l = lohnNeu; lohnNeu = []; lohnFlug(l); } }

// ---------- Einführung ----------
let coachSig = '';
/** Begleiter über der Fokusleiste: Tipp zum Stand, Aufgabe, Rahmen um den Knopf und Zeiger auf der Karte. */
function renderCoach() {
  const t = preview || film || draussen ? null : EilandLehre.tip(g), el = $('coach');
  document.querySelectorAll('.aim').forEach(x => x.classList.remove('aim'));
  el.hidden = !t; $('app').classList.toggle('coached', !!t); $('app').classList.toggle('zielt', !!t && g.phase === 'resolve');
  if (!t) { coachSig = ''; zeiger([]); return; }
  if (t.aim) document.querySelectorAll(t.aim).forEach(x => x.classList.add('aim'));
  const K = EilandLehre.kursVon(g), done = EilandLehre.played(g), sig = JSON.stringify([t, done, g.round, g.turn]);
  if (sig === coachSig) { if (t.karte) handSoll = t.karte; return; }
  coachSig = sig;
  let felder = t.felder || [], ziel = null;
  if (t.karte) {
    const z = kartenZiele(t.karte);
    if (z.size && SOFORT.includes(t.karte)) { ziel = EilandLehre.rat([...z.values()][0].bild, [...z.keys()], t.karte); felder = [{ k: ziel, l: 'Hierher' }]; }
    else t.tun = `Zieh ${tn(t.karte)} irgendwo auf die Insel.`;
  }
  zeiger(felder); handZeigen(t.karte, ziel, done.length);
  const punkte = K.karten.map(k => `<i class="${done.includes(k) ? 'on' : ''}">${v('i-' + k)}</i>`).join('');
  el.innerHTML = `<div class="cpic">${clanArt(g.players[0].clan)}</div><div class="ctx">${t.zug ? `<small>${t.zug}</small>` : ''}<h3>${t.title}</h3>${t.text ? `<p>${t.text}</p>` : ''}</div><button class="x" data-do="lehre:aus" aria-label="Einführung beenden" title="Einführung beenden">×</button>
${t.tun ? `<p class="ctun">${v('u-los')}<span>${t.tun}</span></p>` : ''}<div class="cft">${t.end ? '' : `<span class="cdots" role="img" aria-label="${done.length} von ${K.karten.length} Karten ausprobiert">${punkte}</span>`}${t.back ? '<button class="btn" data-do="lehre:zurueck">' + icon('u-zurueck') + 'Zurück</button>' : ''}${t.next ? '<button class="btn pri" data-do="lehre:weiter">' + icon('u-weiter') + 'Weiter</button>' : ''}${t.end ? `<button class="btn pri" data-do="lehre:ende">${icon('u-los')}Weiterspielen</button>${g.x ? '<button class="btn" data-do="lehre:neu">' + icon('u-wuerfel') + 'Eigene Partie</button>' : '<button class="btn" data-do="lehre:neuland">Neuland lernen</button>'}` : ''}</div>`;
}
/** Zeiger auf Kartenfelder. Sie folgen der Karte, wenn man sie verschiebt oder dreht. */
let zeigerFelder = [], zeigerLauf = 0;
function feldOrt(k) {
  if (!g.hex[k]) return null;
  if (brett) return brett.lage(k);
  const [x, y] = hx(g.hex[k]); return { x: view.x + x * view.s, y: view.y + y * view.s };
}
function zeiger(felder) {
  zeigerFelder = felder.filter(f => f.k && g.hex[f.k]);
  $('zeiger').innerHTML = zeigerFelder.map(f => `<div class="zg"><b>${f.l}</b><i></i></div>`).join('');
  cancelAnimationFrame(zeigerLauf); zeigerLauf = 0; clearTimeout(zeigerT);
  if (zeigerFelder.length) { zeigerNach(); zeigerT = setTimeout(freiRuecken, 250); }
}
let zeigerT = 0;
/** Liegt das gezeigte Feld unter einem Knopf oder am Rand, rückt die Karte es in die Mitte. */
function freiRuecken() {
  if (!$('sheet').hidden || zieh || draussen || !zeigerFelder.length) return;
  const s = $('stage').getBoundingClientRect(), verdeckt = f => {
    const o = feldOrt(f.k); if (!o || o.x < 24 || o.y < 40 || o.x > s.width - 24 || o.y > s.height - 14) return true;
    const e = document.elementFromPoint(s.left + o.x, s.top + o.y); return !(e && (e === $('brett') || e.closest('#map')));
  };
  if (!verdeckt(zeigerFelder[0])) return;
  if (brett) brett.zuFeld(zeigerFelder[0].k);
  else { const o = feldOrt(zeigerFelder[0].k); view.x += s.width / 2 - o.x; view.y += s.height / 2 - o.y; view.user = true; applyView(); }
}
function zeigerNach() {
  zeigerLauf = requestAnimationFrame(zeigerNach);
  const w = $('stage').clientWidth, h = $('stage').clientHeight;
  zeigerFelder.forEach((f, i) => {
    const o = feldOrt(f.k), el = $('zeiger').children[i]; if (!o || !el) return;
    const da = o.x > 0 && o.x < w && o.y > 0 && o.y < h, t = `translate(${o.x.toFixed(1)}px,${o.y.toFixed(1)}px)`;
    if (el.style.transform !== t) el.style.transform = t;
    el.hidden = !da;
  });
}
/** Eine Hand macht das Ziehen vor, in den ersten beiden Zügen einer Lektion. */
let handSoll = null, handLauf = null;
function handZeigen(karte, ziel, zuege) {
  if (handLauf) { handLauf.onfinish = null; handLauf.cancel(); handLauf = null; }
  handSoll = karte && zuege < 2 && !calm() ? karte : null; $('hand').hidden = true;
  const einmal = () => {
    const el = handSoll && $('row').querySelector(`[data-t="${handSoll}"]`); if (!el || handSoll !== karte || !$('hand').animate) return;
    const a = el.getBoundingClientRect(), s = $('stage').getBoundingClientRect(), o = (ziel && feldOrt(ziel)) || { x: s.width / 2, y: s.height / 2 };
    const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2, x1 = s.left + o.x, y1 = s.top + o.y, an = (x, y, z) => `translate(${x.toFixed(0)}px,${y.toFixed(0)}px) scale(${z})`;
    $('hand').hidden = false;
    handLauf = $('hand').animate([{ transform: an(x0, y0, 1.15), opacity: 0 }, { transform: an(x0, y0, 1), opacity: 1, offset: .16 }, { transform: an(x0, y0, .9), opacity: 1, offset: .26, easing: 'cubic-bezier(.5,0,.3,1)' }, { transform: an(x1, y1, .9), opacity: 1, offset: .74 }, { transform: an(x1, y1, 1.1), opacity: 1, offset: .84 }, { transform: an(x1, y1, 1.1), opacity: 0 }], { duration: 2800, delay: 500, fill: 'backwards' });
    handLauf.onfinish = einmal;
  };
  if (handSoll) requestAnimationFrame(einmal);
}
/** Kurzer Rat von Eskil in einem Dialog der Einführung. */
const eskil = text => (g.tut ? `<p class="eskil"><span class="cpic">${clanArt('hainbund')}</span><span>${text}</span></p>` : '');
const kursDa = k => store.get(EilandLehre.KURSE[k].fertig) === 'fertig';
/** Einstieg für neue Spieler, oben im Startdialog, bis die Einführung einmal geschafft ist. */
const lehreOffen = () => !net.code && (preview || g.phase === 'over') && !kursDa('basis');
const lehreTop = () => (lehreOffen() ? `<button class="lehre" data-do="lehre:start">${clanArt('hainbund')}<span><b>Zum ersten Mal hier?</b>Lerne Eiland in fünf Zügen, mit Eskil an deiner Seite.</span><i>Einführung starten</i></button>` : '');
/** Menüseite mit beiden Lektionen. */
function openLehre() {
  const karte = (k, n) => { const K = EilandLehre.KURSE[k]; return `<button class="kurs" data-do="lehre:start.${k}"><span class="kb">${k === 'basis' ? `<svg viewBox="0 0 120 80" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><use href="#a-kultur"/></svg>` : `<svg viewBox="0 0 120 80" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><use href="#a-wehr"/></svg>`}<em>${n}</em></span><span class="kt"><b>${K.titel}</b><span>${K.kurz}</span><span class="kk">${K.karten.map(t => `<i>${v('i-' + t)}</i>`).join('')}${kursDa(k) ? `<strong>${icon('u-ok', 'u-ok')}Geschafft</strong>` : ''}</span></span></button>`; };
  show(head('Einführung', 'Du spielst echte Züge gegen eine leichte KI, und Eskil erklärt dir jeden davon.', 'u-los') + `<div class="kurse">${karte('basis', 1)}${karte('neuland', 2)}</div><div class="btns" style="margin-top:14px"><button class="btn big" data-do="seite:regeln">${v('u-log')}Lieber die Regeln lesen</button></div>`, 'lehre');
}
function lehre(arg) {
  const [a, kurs = 'basis'] = arg.split('.');
  if (a === 'start' && draussen && verlustText()) {      // nur wenn der Browser nichts speichert
    show(head('Einführung starten?', verlustText(), 'u-los') + `<div class="btns"><button class="btn pri big" data-do="lehre:los.${kurs}">${icon('u-los')}Einführung starten</button><button class="btn big" data-do="weiter">${icon('u-zurueck')}Laufende Partie weiterspielen</button></div>`); unter = true; document.body.classList.add('mitseite'); return;
  }
  if (a === 'start' || a === 'los') { if (modal === 'setup') syncSetup(); beginGame(EilandLehre.KURSE[kurs].game, EilandLehre.LEVELS, EilandLehre.start(kurs)); return; }
  if (!g.tut) return;
  if (a === 'weiter' || a === 'zurueck') EilandLehre.weiter(g, a === 'weiter' ? 1 : -1);
  else {
    if (a !== 'aus') store.set(EilandLehre.kursVon(g).fertig, 'fertig');
    delete g.tut; undo = null;
    if (a === 'neuland') { save(); return lehre('los.neuland'); }
    if (a === 'aus') toast('Du spielst ohne Begleiter weiter.');
  }
  save(); render();
  if (a === 'neu') zuSeite('solo');
}

// ---------- Ablauf ----------
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2400); }
function save() {
  if (preview || net.code || g.fern) return;       // Online-Partien liegen am Tisch, nicht im Browser
  partien.sichere(g);
}
function run(a) {
  if (preview) return;
  if (!mine()) { toast(abgelaufen() ? 'Die Zeit ist abgelaufen, die KI spielt weiter.' : 'Du bist gerade nicht am Zug.'); return; }
  ortEnde();
  if (a.t === 'play') { undo = JSON.stringify(g); undoKey = g.round + ':' + g.turn; }
  const res = EilandStat.act(g, a);
  if (!res.ok) { toast(res.err); return; }
  const neu = vorwahl(), folge = neu && a.t !== 'play' && fahrt && !fahrt.ort;
  commit(); render(); pending();
  if (folge && neu.t === 'pick' && g.res && g.res.sel === neu.i && $('sheet').hidden) zeigeEinheit(neu.i);      // war die Karte schon bei einer Einheit, fährt sie zur nächsten mit
}
/** Wählt gleich das Erste vor: die nächste freie Einheit oder die erste Möglichkeit einer Karte mit zweien. Rückgabe: die Aktion dazu. */
function vorwahl() {
  const r = g.res; if (g.phase !== 'resolve' || !r || r.combat || !mine()) return null;
  const p = E.cur(g), i = r.sel != null ? -1 : r.type === 'handel' ? p.car.findIndex((_, j) => !r.moved.includes(j)) : armyMode(r) ? r.mp.findIndex(m => m > 0) : -1;
  const m = r.mode ? null : { bau: 'city', land: 'district', wehr: 'attack' }[r.type], a = i >= 0 ? { t: 'pick', i } : m ? { t: 'mode', m } : null;
  return a && EilandStat.act(g, a).ok ? a : null;
}
/** Hält den neuen Stand fest: im Browser oder am Tisch. */
function commit() { if (net.code) { net.rev++; push(); } else { verbucheHier(); save(); } }
/** Zeigt den nächsten Pflichtdialog (Kampf, Ereignis, Spielende) oder gibt die Karte frei. */
function pending() {
  if (preview || draussen) return;
  EilandTon.sieh(g); pluenderSpot(); const w = erstZusehen();
  if (w > 60) { if (modal === 'combat') kampfWartet(); clearTimeout(kino); kino = setTimeout(() => { kino = 0; if (!preview && !draussen) nextDialog(); }, w); } else if (!kino) nextDialog();
  kiSoon();
}
let kino = 0;      // Uhr, solange ein Dialog auf die Karte wartet
/** Der Kampf ist entschieden, die Karte zeigt gerade das Ergebnis: Der Kampfdialog bleibt stehen, bis das Ergebnis ihn ersetzt.
    Schließen und wieder öffnen ließe kurz die ganze Insel aufblitzen. Seine Knöpfe gelten nicht mehr und ruhen. */
function kampfWartet() { const p = $('panel'); p.classList.add('wartet'); for (const b of p.querySelectorAll('button')) b.disabled = true; }
/** Ziehen oder kehren Plünderer zurück, tritt die Karte kurz zurück und nur die Plünderer leuchten, solange sie sich bewegen. */
function pluenderSpot() {
  const e = g.eventLog; if (!e || e.id <= spotEv) return; spotEv = e.id;
  if (!(e.ev === 'zug' || (e.ev === 'rueck' && e.wo)) || !g.barbs.some(b => b.pos != null && g.hex[b.pos] && !g.hex[b.pos].fog)) return;
  scheinwerfer(true); clearTimeout(spotT);
  spotT = setTimeout(() => scheinwerfer(false), Math.min(4500, Math.max(2600, bewegtBis - performance.now() + 1200)));
}
/** an: alles außer den Plünderern abdunkeln, in 3D und auf der flachen Karte. */
function scheinwerfer(an) {
  if (!an) clearTimeout(spotT);
  const b = an ? brett : brett3d; if (b) b.scheinwerfer(an);      // ausschalten auch, wenn gerade die flache Karte zu sehen ist
  $('map').classList.toggle('pspot', !!an);
}
const quiet = (a, d) => kiOf(a) && (d == null || kiOf(d));        // Kämpfe unter KI-Gegnern brauchen keinen Dialog
/** Ein Ergebnis kommt erst als Dialog, wenn es auf der Karte zu sehen war. Rückgabe: Wartezeit in Millisekunden. */
function erstZusehen() {
  const l = g.combatLog, neu = (l && l.id > seen.combat && !quiet(l.att, l.def)) || (g.eventLog && g.eventLog.id > seen.event) || (g.phase === 'over' && !seen.over);
  return neu ? Math.min(1500, Math.max(0, bewegtBis - performance.now())) : 0;
}
function nextDialog() {
  const r = g.res;
  meldungen.sieh();
  if (r && r.combat && (mine() || isMine(E.cur(g).id))) return openCombat(r.combat, false);
  if (g.combatLog && g.combatLog.id > seen.combat) {
    if (isMine(g.combatLog.att)) return openCombat(g.combatLog, true);
    seen.combat = g.combatLog.id;      // alle anderen lesen es am Rand
  }
  if (g.eventLog) seen.event = g.eventLog.id;
  if (g.sageLog && g.sageLog.id > seen.sage) {
    if (isMine(g.sageLog.pid)) return openSageEnd();
    seen.sage = g.sageLog.id;
  }
  if (g.phase !== 'over') meldungen.nachtrag();
  if (g.phase === 'over' && !seen.over) return openOver();
  if (g.phase === 'sage' && mine()) { lastActor = E.actor(g); return openSage(); }
  if (g.phase === 'upgrade' && mine() && !EilandLehre.tip(g)) {
    if (upStand().key !== upSeen) { lastActor = E.actor(g); return openUp(); }
    if (modal === 'up') return;
  }
  if (modal && modal !== 'setup') hide();
  const a = E.actor(g);
  if (a !== lastActor) { if (lastActor !== -1 && g.phase !== 'over') toast(net.code && isMine(a) ? `Du bist dran, ${g.players[a].name}.` : `${g.players[a].name} ist dran.`); lastActor = a; }
}

// ---------- Angriffe auf eigene Clans ----------
/* Die Engine schreibt sie in g.taten. Der Betroffene liest sie als Meldung am Rand (meldungen.js), wenn nötig gesammelt,
   sobald er wieder da ist. Was gelesen ist, merkt sich dieses Gerät. */
const tatenKey = () => 'eiland.taten.' + (net.code ? 'tisch' : 'hier');
/** Clans, deren Spieler gerade vor diesem Gerät sitzen. Teilen sich mehrere eins, ist es der am Zug. */
function betrachter() {
  const l = g.players.map(p => p.id).filter(isMine);
  return net.code || l.length < 2 ? l : l.filter(p => p === E.actor(g));
}
/** Je Partie liegt ein Eintrag in einer Liste, der zuletzt gebrauchte vorn. */
const MERKEN = 20;
function alleGelesen() { let l = null; try { l = JSON.parse(store.get(tatenKey())); } catch (_) {} return (Array.isArray(l) ? l : [l]).filter(o => o && Array.isArray(o.ids)); }
/** Gelesenes: { spiel, ids }. Ohne Eintrag gilt alles vor der letzten Runde als bekannt, etwa für jemanden, der einen Platz übernimmt. */
function gelesen() {
  const spiel = net.code ? `${net.code}.${net.be.uid}` : g.partie, o = alleGelesen().find(x => x.spiel === spiel);
  return o || { spiel, ids: (g.taten || []).filter(t => t.r < g.round - 1).map(t => t.id) };
}
const neueTaten = () => { const alle = g.taten || []; if (!alle.length) return []; const b = betrachter(), ids = gelesen().ids; return alle.filter(t => b.includes(t.an) && !ids.includes(t.id)); };
function merkeTaten(l) {
  if (!l.length) return;
  const o = gelesen(), da = (g.taten || []).map(t => t.id);
  const neu = { spiel: o.spiel, ids: [...new Set([...o.ids, ...l.map(t => t.id)])].filter(i => da.includes(i)) };
  store.set(tatenKey(), JSON.stringify([neu, ...alleGelesen().filter(x => x.spiel !== o.spiel)].slice(0, MERKEN)));
}
const tatVon = t => (t.von == null ? null : g.players[t.von].name);
/** Was die Tat gekostet hat, als ganze Sätze. */
function tatFolgen(t) {
  const s = [];
  if (t.art === 'town' && !t.ab) s.push(`${E.TOWNS[g.towns[g.hex[t.k].town].def].name} gehört dir nicht mehr.`);
  if (t.art === 'bund') s.push(`Die Bündniskarte von ${E.TOWNS[g.towns[g.hex[t.k].town].def].name} ist weg.`);
  if (t.n != null) s.push(t.n ? `Du verlierst ${plural(t.n, 'Handelsmarker', 'Handelsmarker')}.` : 'Es gab keine Handelsmarker zu holen.');
  if (t.art === 'lava' && t.f && t.a) s.push('Deine Armee sammelt sich im Lager.');
  if (t.h && (t.f || t.a)) s.push('Dein Händler kehrt ins Lager zurück.');
  if (t.art === 'krone') s.push('Hol es dir zurück: Schlag die Armee, die es trägt.');
  if (t.d) s.push(`Damit ist auch dein Bezirk ${E.DISTRICTS[t.d].name} verloren.`);
  if (t.w) s.push(`Damit ist auch dein Weltwunder ${E.WONDER[t.w].name} verloren.`);
  if (t.art !== 'lava' && t.a || (t.art === 'army' && !t.ab)) s.push('Deine Armee sammelt sich im Lager.');
  if (t.ab && t.von == null) s.push('Seine Befestigung ist weg.');
  return s.join(' ');
}
const TAT_ICON = { token: 'v-feld', city: 'v-stadt', fort: 'p-fort', cap: 'p-cap', town: 'v-dorf', army: 'v-armee', car: 'v-haendler', bund: 'v-buendnis', lava: 'v-lava', krone: 'v-bruch' };

// ---------- KI-Gegner ----------
/* Online rechnet das Gerät der Tischleitung. Rührt sich dort nichts, springt nach kurzer Wartezeit das nächste Gerät am Tisch ein.
   Das geht gefahrlos auch doppelt: Die KI entscheidet allein nach dem Spielstand, und der Zufall liegt darin. Zwei Geräte kommen
   also auf denselben Stand, und der Server nimmt nur den, der zuerst weiter ist. */
let kiTimer = 0, kiWait = 0, kiHier = false;      // kiHier: dieses Gerät ist für die Tischleitung eingesprungen
/** Mit welcher Stufe die KI für diesen Platz zieht, 0: gar nicht. */
const kiStufe = pid => kiOf(pid);
/** Der wievielte in der Reihe dieses Gerät ist, um KI-Züge zu rechnen; -1 für Zuschauer. */
function kiRang() {
  if (!net.code) return 0;
  if (!net.live || !seatedHere() || !net.be.canWrite) return -1;
  const reihe = [...new Set([net.meta.host, ...net.meta.seats.filter(s => s && !s.ki && s.uid !== N.FREI).map(s => s.uid)])];
  return kiHier ? 0 : reihe.indexOf(net.be.uid);
}
/** Plant den nächsten Schritt eines KI-Gegners, in einem Tempo, bei dem man zusehen kann. */
function kiSoon() {
  clearTimeout(kiTimer);
  if (preview || draussen || g.fern || g.phase === 'over' || !kiStufe(E.actor(g))) return;
  const rang = kiRang(); if (rang < 0) return;
  kiWait = 0;
  kiTimer = setTimeout(kiStep, (g.phase === 'choose' ? 700 : g.phase === 'sage' ? 900 : g.phase === 'resolve' ? 520 : 220) + rang * 3000);
}
function kiStep() {
  if (preview || draussen || g.phase === 'over' || !kiStufe(E.actor(g)) || kiRang() < 0) return;
  if (kino) { kiTimer = setTimeout(kiStep, 120); return; }
  if (['setup', 'sageEnd', 'combatEnd', 'meldungen', 'over'].includes(modal) && !(net.code && ++kiWait > 15)) { kiTimer = setTimeout(kiStep, 400); return; }      // erst weiter, wenn der Dialog zu ist; online nach 6 Sekunden trotzdem, damit niemand die anderen aufhält
  if (kiRang() > 0) kiHier = true;
  const a = EilandKI.choose(g, kiStufe(E.actor(g)));
  if (!a || !EilandStat.act(g, a).ok) return;
  undo = null; commit(); render(); pending();
}

// ---------- Zug-Countdown ----------
/* Der Server stellt die Uhr (tische.js, „Bedenkzeit“). Hier wird sie angezeigt, und nach dem Ablauf rechnet eines der Geräte am Tisch den Rest des Zugs
   mit der KI. Das geschieht auf einer Kopie und geht als ein Schritt an den Tisch: Hat der Mensch in letzter Sekunde doch noch gezogen, gilt sein Zug. */
const GNADE = 2500;      // so lange haben die anderen Geräte Geduld, damit zuerst das eigene Gerät des Spielers abschließt
let gewarnt = 0, warUm = false;
/** Die laufende Uhr, falls sie zum Stand auf diesem Gerät passt. Clans der KI haben keine. */
function uhr() {
  const u = net.code && net.live && net.meta && g && g.phase !== 'over' ? net.meta.uhr : null;
  return u && u.wer === E.actor(g) && !(seatOf(u.wer) || {}).ki ? u : null;
}
const restzeit = u => u.bis - Date.now() - net.versatz;
const abgelaufen = () => { const u = uhr(); return !!u && restzeit(u) <= 0; };
const fristText = s => `${s / 60} Minuten je Zug`;
function tick() {
  const u = uhr(), el = $('uhr');
  el.hidden = !u;
  if (!u) { warUm = false; delete $('sheet').dataset.uhr; return; }
  const ms = restzeit(u), s = Math.max(0, Math.ceil(ms / 1000)), ich = isMine(u.wer);
  el.className = s <= 30 ? 'knapp' : '';
  el.title = `Zeit für ${g.players[u.wer].name}${u.eigen ? '' : ', eine Rückfrage zu beantworten'}`;
  $('uhrt').textContent = s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'Zeit um';
  $('sheet').dataset.uhr = $('uhrt').textContent; $('sheet').classList.toggle('knapp', s <= 30);      // auch über offenen Dialogen sichtbar
  if (ich && s && s <= 30 && gewarnt !== u.bis) { gewarnt = u.bis; toast(`Noch ${s} Sekunden, dann spielt die KI für dich weiter.`); }
  const um = ms <= 0;
  if (um !== warUm) { warUm = um; render(); }
  if (um && seatedHere() && ms < (ich ? 0 : -GNADE - 1500 * net.meta.seats.findIndex(x => x && x.uid === net.be.uid))) einspringen(u);
}
async function einspringen(u) {
  if (net.springt || net.writing || Date.now() < net.warte) return;
  net.springt = true; net.warte = Date.now() + 4000;      // klappt es nicht, folgt der nächste Versuch frühestens dann
  const code = net.code, von = g, c = JSON.parse(JSON.stringify(g)), a = u.wer, zug = c.round + ':' + c.turn;
  try {
    c.log.push({ r: c.round, p: a, t: 'hat die Zeit überschritten. Die KI spielt weiter.' });
    for (let i = 0; i < 300 && c.phase !== 'over' && E.actor(c) === a && c.round + ':' + c.turn === zug; i++) {
      const x = EilandKI.choose(c, 2);
      if (!x || !EilandStat.act(c, x).ok) throw new Error('Die KI findet keinen Zug');
      await new Promise(r => setTimeout(r, 0));      // die Seite bleibt bedienbar
    }
    if (net.code === code && g === von) await net.be.putState(code, { s: N.pack(c), rev: Math.max(net.rev, net.srev) + 1, by: N.cid, round: c.round, over: c.phase === 'over', ki: u.ki, auto: true });      // der neue Stand kommt über onTable zurück
  } catch (e) { console.warn('Zug nach Zeitablauf:', e); }
  net.springt = false;
}
function sagUhr(u) {
  if (!u || u.fuer == null) return;
  const dran = isMine(E.actor(g)) && g.phase !== 'over' ? ' Du bist dran.' : '';
  toast((isMine(u.fuer) ? 'Deine Zeit war abgelaufen, die KI hat für dich gespielt.' : `Die Zeit war abgelaufen, die KI hat für ${g.players[u.fuer].name} gespielt.`) + dran);
}
setInterval(tick, 250);

// ---------- Dialoge ----------
function show(html, m = null, cls = '') {
  filmAus();
  if (cls !== 'clan') clanFrom = null;
  unter = false;
  hideTip(); ghost(null); $('panel').className = cls; $('sheet').classList.toggle('kampf', cls === 'kampf');
  $('panel').innerHTML = html; $('sheet').hidden = false; modal = m; $('panel').scrollTop = 0;
}
function hide() { hideTip(); clanFrom = null; unter = false; $('sheet').hidden = true; modal = null; if (kampfFeld) { kampfFeld = null; if (g) renderMap(); } }
function head(title, sub, badge) {
  return `<div class="sh">${badge ? `<span class="badge">${icon(badge)}</span>` : ''}<div style="flex:1;min-width:0"><h2>${title}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}</div><button class="x" data-do="close" aria-label="Schließen">×</button></div>`;
}
const cardText = type => ({
  kultur: 'Lege Marker auf freie Felder neben deinen Städten oder Markern und dehne so dein Gebiet aus. Das Gelände darf höchstens so schwierig sein wie der Platz der Karte, ab Stufe III eine Stufe schwieriger. Marker auf Rohstofffeldern bringen dir den Rohstoff.',
  wissen: 'Rücke auf der Wissensscheibe vor. Auf bestimmten Feldern steigt eine deiner Fokuskarten auf eine höhere Stufe.',
  handel: 'Schicke Händler über die Insel. Ein Freier Ort gibt 2 Handelsmarker und seine Bündniskarte, eine fremde Stadt 2 Handelsmarker und ein Handelsabkommen. Danach kehrt der Händler ins Lager zurück.' + (g.x ? ' Mit seinem letzten Schritt kann ein Händler auch den Nebel lüften. Das bringt 1 Handelsmarker, und er bleibt davor stehen.' : '') + (E.boats(g) ? ' Auf der Inselgruppe fährt er auch über Wasser.' : '') + (g.krone ? ' Auf dem Feld eines Bruchstücks hebt er es auf. Solange er es trägt, handelt er nicht, darf aber in deine Hauptstadt.' : ''),
  bau: 'Gründe eine Stadt oder errichte ein Weltwunder. Für ein Wunder zählt: Platz der Karte, +1 je Handelsmarker, +2 je passendem Rohstoff.',
  wehr: g.sturm ? (g.x ? 'Bewege deine Armeen gegen die Plünderer. Jede zieht so viele Felder, wie der Platz der Karte zeigt, und startet in einer deiner Städte. Felder deiner Verbündeten darf sie betreten. Schlägt sie Plünderer in ihrem Lager oder besetzt sie ein verlassenes, ist es zerstört. Mit ihrem letzten Schritt kann sie den Nebel lüften.' : 'Greife Plünderer oder Freie Orte an, oder befestige eigene Marker. Schlägst du Plünderer in ihrem Lager, ist es zerstört.') + (E.boats(g) && g.x ? ' Armeen fahren hier auch über Wasser.' : '')
    : g.x ? 'Bewege deine Armeen. Jede zieht so viele Felder, wie der Platz der Karte zeigt, und startet in einer deiner Städte. Betritt sie ein Feld mit Plünderern, fremden Markern, Städten, Armeen, Freien Orten oder einer Festung, kommt es zum Kampf. Mit ihrem letzten Schritt kann sie den Nebel lüften. Das bringt 1 Handelsmarker.' + (E.boats(g) ? ' Auf der Inselgruppe fahren Armeen auch über Wasser.' : '') + (g.krone ? ' Auf dem Feld eines Bruchstücks hebt sie es auf und trägt es bis in deine Hauptstadt.' : '')
    : 'Greife Plünderer, fremde Marker, Städte oder Freie Orte an, oder befestige eigene Marker. Befestigte Marker schützen sich und ihre Nachbarn.',
  land: 'Lege einen Bezirk auf ein freies Feld neben einer deiner Städte, oder befestige eigene Marker. Das Feld gehört dann dir. Jede Art baust du nur einmal. Bezirke werfen an jedem Markttag Handelsmarker ab; befestigte Marker schützen sich und ihre Nachbarn.',
}[type]);
function openCard(type) {
  const pid = viewPid(), p = g.players[pid], lvl = p.lvl[type], raw = E.rawSlot(g, p, type), slot = E.slotOf(g, p, type), c = E.cardDef(g, p, type), cap = E.tokenCap(g, pid), i = p.row.indexOf(type), n = p.row.length;
  const u = g.x && clan(pid).unique.type === type ? clan(pid).unique : null;
  const levels = E.CARDS[type].map((lc0, j) => {
    const own = u && j === 0, lc = own ? Object.assign({}, lc0, u.card) : lc0;
    return `<li class="${j + 1 === lvl ? 'cur' : j + 1 < lvl ? 'old' : ''}"><b>${stufe(j + 1)}</b><span>${lc.name}</span><span class="le">${levelBits[type](lc).map(([ic, x]) => `<span>${v(ic)}${x}</span>`).join('')}</span>${own ? `<small>Sonderkarte: ${u.text}</small>` : ''}</li>`;
  }).join('');
  const playable = !preview && g.phase === 'choose' && mine();
  const effs = effects(type, p).map(e => `${e.or ? '<span class="or">oder</span>' : ''}<div class="ef1">${e.t ? hexIcon(e.t) : v(e.i)}${e.n != null ? `<b>${e.n}${e.plus ? `<small title="Bonus aus Stufe, Clan, Bündnissen und Wundern">+${e.plus}</small>` : ''}</b>` : ''}<span>${e.l}</span></div>`).join('');
  show(`<div class="cv"><article class="tc s${raw}"><div class="art"><svg aria-hidden="true"><use href="#a-${type}"/></svg><span class="slotno">${raw}${slot !== raw ? '<i class="gv">+1</i>' : ''}</span><span class="lvl">${stufe(lvl)}</span></div>
<div class="tb"><div class="rib">${icon('i-' + type)}${tn(type)}</div><h2>${c.name}</h2><p>${cardText(type)}</p><div class="coins">${coins(p.tok[type], cap)}<span>${p.tok[type] ? `bis zu +${p.tok[type]} beim Ausspielen` : 'noch keine Handelsmarker'}</span></div></div></article>
<div><div class="hd"><button class="nav" data-do="card:${p.row[(i + n - 1) % n]}" aria-label="Vorige Karte">‹</button><h3>${`Auf Platz ${raw}`}</h3><button class="nav" data-do="card:${p.row[(i + 1) % n]}" aria-label="Nächste Karte">›</button><button class="x" data-do="close" aria-label="Schließen">×</button></div>
<div class="rail" role="img" aria-label="Platz ${raw}, reicht bis ${terrName(slot)}">${E.SLOT_TERRAIN.map((t, j) => `<i class="s${j + 1}${j + 1 === slot ? ' at' : j + 1 < slot ? ' on' : ''}">${j + 1}${`<svg viewBox="-36 -36 72 72"><use href="#t-${t}" x="-36" y="-36" width="72" height="72"/></svg>`}</i>`).join('')}</div>
${p.gov === type ? `<p class="gline">${v('krone')}<span>${E.GOV[type]}: wirkt wie auf Platz ${slot}.</span></p>` : ''}
<div class="effs">${effs}</div>
<ul class="lad">${levels}</ul>
${type === 'land' ? `<h3>Bezirke</h3><p class="note">Jeder bringt am Markttag 1 Handelsmarker auf seine Karte, plus 1 je passendem Nachbarfeld, höchstens 3.</p>${distGuide(distHas(pid))}` : ''}${preview ? '' : lohnQuellen(pid, type)}<button class="btn regelk" data-do="regel:karten.${type}">${v('u-log')}Regeln zu ${tn(type)}</button>${playable ? `<button class="btn pri big" data-do="play:${type}">${icon('u-los')}Karte ausspielen</button>` : ''}</div></div>`, null, 'wide');
}
function openHex(k) {
  show(`<div class="hexsheet">${hexHead(k, '<button class="x" data-do="close" aria-label="Schließen">×</button>')}<div class="hx-b">${hexFacts(k, true)}${reachBy(k)}</div></div>`);
}
const DADJ = { kultur: 'feld', wissen: 'berg', handel: 'wasser', bau: 'wald', wehr: 'huegel' };      // Gelände, das ein Bezirk mitzählt
/** Ertrag eines Bezirks als Rechnung: 1 Grundertrag plus passende Nachbarfelder. */
function distSum(k, d) {
  const n = E.neighbors(g, k).filter(x => !g.hex[x].fog && E.DISTRICTS[d].f(g.hex[x])).length, m = Math.min(2, n);
  return `<span class="dsum"><b>1</b>${m ? '+' + hexIcon(DADJ[d]).repeat(m) : ''}<em>= ${1 + m}</em></span>`;
}
/** Die fünf Bezirksarten mit Wirkung. has: Arten, die der Clan schon hat. */
const distGuide = has => `<div class="dgd">${Object.keys(E.DISTRICTS).map(d => `<div class="${has.includes(d) ? 'has' : ''}"><span class="em">${icon('i-' + d)}</span><span><b>${E.DISTRICTS[d].name}</b><small>${v('marker')} auf ${tn(d)}</small></span><span class="dad" title="Je Nachbarfeld dieser Art +1">+1 je ${hexIcon(DADJ[d])}</span>${has.includes(d) ? icon('u-ok', 'u-ok') : ''}</div>`).join('')}</div>`;
const distHas = pid => E.districtKeys(g, pid).map(k => g.hex[k].dist);
const distFree = k => E.legal(g).filter(a => a.t === 'district' && a.k === k).map(a => a.d);
function openDistrict(k) {
  spot = k;
  const free = distFree(k), all = Object.keys(E.DISTRICTS).map(d => [d, E.districtYield(g, k, d)]).sort((a, b) => free.includes(b[0]) - free.includes(a[0]) || b[1] - a[1]);
  const cards = all.map(([d, y]) => {
    const D = E.DISTRICTS[d], ok = free.includes(d);
    return `<button class="dcard" data-do="district:${d}"${ok ? '' : ' disabled'}><span class="em">${icon('i-' + d)}</span><span class="dtx"><b>${D.name}</b><small>${ok ? `Jeden Markttag Handelsmarker auf <strong>${tn(d)}</strong>` : 'Hast du schon gebaut'}</small><small>+1 je Nachbarfeld ${D.adj}</small></span><span class="dy" role="img" aria-label="${plural(y, 'Handelsmarker', 'Handelsmarker')} je Markttag"><span>${v('marker').repeat(y)}</span>${distSum(k, d)}</span></button>`;
  }).join('');
  show(head('Welcher Bezirk?', 'Handelsmarker zählen je +1, wenn du die Karte ausspielst. Der ertragreichste Bezirk steht oben.', 'v-bezirk') + eskil('Nimm den obersten. Er bringt an diesem Platz am meisten.') + `<div class="stack">${cards}</div>`);
}
function openAttack(k) {
  spot = k;
  const r = g.res, me = E.cur(g), t = E.target(g, me.id, k), h = g.hex[k], pc = odds(r.base, t.dBonus);
  const what = { barb: 'Plünderer', town: E.TOWNS[(g.towns[h.town] || {}).def || 0].name, city: h.fort ? 'eine besetzte Festung' : 'eine Stadt', cap: 'die Hauptstadt', token: 'ein Feld', fort: 'eine Festung', army: 'eine Armee' }[t.kind];
  const whose = t.def != null ? ` von ${pname(t.def)}` : '';
  const warn = t.def != null && me.pacts.includes(t.def) ? `<p class="gline">${v('buendnis')}<span>Der Angriff bricht dein Handelsabkommen mit ${pname(t.def)}.</span></p>` : t.kind === 'town' ? `<p class="gline">${v('dorf')}<span>Ein eroberter Freier Ort handelt nicht mehr, auch nicht mit dir.</span></p>` : '';
  const lose = armyMode(r) ? ' Verlierst du, sammelt sich die Armee im Lager.' : '';
  show(head(`Angriff auf ${what}${whose}?`, E.TERRAIN[h.t].name, 'v-kampf')
    + `<div class="odds"><div class="t"><span>Siegchance ohne Handelsmarker</span><span class="big">${pc} %</span></div><div class="m"><i style="--w:${pc}%"></i></div><div class="t"><span>${v('kampf')} ${r.base} + ${v('wuerfel')}</span><span>${v('schutz')} ${t.dBonus} + ${v('wuerfel')}${t.guard ? ` <small>(${t.guard} durch ${v('armee')})</small>` : ''}</span></div></div>`
    + `<p>Bei Gleichstand hält die Verteidigung.${lose}</p>${warn}`
    + `<div class="btns two"><button class="btn big" data-do="close">${icon('u-x')}Abbrechen</button><button class="btn red big" data-do="attack">${v('kampf')}Angreifen</button></div>`);
}
function techTrack(p) {
  let s = '';
  for (let i = 1; i <= 24; i++) {
    const th = E.TECH[i], cls = ((p.top || i < p.tech) && i !== p.tech ? 'done' : '') + (th ? ' th' : '') + (i === p.tech ? ' at' : '');
    s += `<i class="${cls}">${th ? stufe(th) : i}</i>`;
  }
  return `<div class="track" role="img" aria-label="Wissensscheibe, Feld ${p.tech} von 24">${s}</div>`;
}
const wonderMini = w => `<div class="mw"><svg class="k-${E.WONDER[w].cat}" style="background:${WCOL[E.WONDER[w].cat]}" aria-hidden="true"><use href="#w-${w}"/></svg><span>${E.WONDER[w].name}<small>${E.WONDER[w].text}</small></span></div>`;
const WCOL = { kultur: '#f5a93a', wissen: '#a9b9ea', handel: '#8bd6d2', wehr: '#e58a7b' };
function openPlayer(pid) {
  const p = g.players[pid], c = clan(pid), num = (ic, n, l) => `<div class="num">${v(ic)}<b>${n}</b><span>${l}</span></div>`, line = (ic, a, b) => `<div class="mw"><span class="em">${v(ic)}</span><span>${a}<small>${b}</small></span></div>`;
  const home = a => a.filter(y => y == null).length;
  const res = Object.keys(E.RES).map(r => num('r-' + r, p.res[r], E.RES[r].name)).join('');
  const nats = g.nats.filter(n => n.holder === pid).map(n => line('nat', E.NATURALS[n.def].name, `liefert jeden Zug ${E.RES[E.NATURALS[n.def].res].name}`)).join('');
  const dip = [...p.towns.map(i => { const d = E.TOWNS[g.towns[i].def]; return line('dorf', d.name, d.text); }), ...p.pacts.map(o => line('buendnis', `Abkommen mit ${pname(o)}`, '+1 Handelsmarker am Markttag, solange kein Angriff erfolgt'))].join('');
  const won = E.wondersOf(g, pid).map(wonderMini).join('');
  const dist = g.x ? distGuide(distHas(pid)) : '';
  show(`${banner(p.clan, `lore:p.${p.clan}`)}<div class="sh">${crestOf(pid, 'xl')}<div style="flex:1;min-width:0"><h2>${esc(p.name)}</h2><p class="sub">${p.name === c.name ? '' : c.name + '. '}${c.text}${g.x ? ' Sonderkarte: ' + c.unique.card.name + '.' : ''}</p></div><button class="x" data-do="close" aria-label="Schließen">×</button></div>
<div class="nums">${g.sturm ? num('p-camp', g.sturm.von[pid], 'Lager zerstört') : num(g.krone ? 'v-bruch' : 'sieg', `${punkte(p)}/${noetig()}`, g.krone ? 'Bruchstücke zu Hause' : 'Siegkarten')}${num('stadt', E.cityKeys(g, pid).length, 'Städte')}${num('erschl', E.matureCount(g, pid), 'davon erschlossen')}${num('feld', E.friendlyKeys(g, pid).length, 'Felder')}${num('haendler', p.car.length, `Händler, ${home(p.car)} im Lager`)}${g.x ? num('armee', p.arm.length, `Armeen, ${home(p.arm)} im Lager`) + num('p-fort', E.fortKeys(g, pid).length, 'Festungen') + num('nebel', p.explored, 'Gebiete entdeckt') : ''}${num('p-barb', p.kills, 'Plünderer vertrieben')}</div>
<h3>Fokusleiste</h3><div class="mini${p.row.length > 5 ? ' six' : ''}">${p.row.map(t => cardFace(p, t)).join('')}</div>${p.gov ? `<p class="gline" style="margin-top:10px!important">${v('krone')}<span>${E.GOV[p.gov]}: ${tn(p.gov)} wirkt einen Platz stärker.</span></p>` : ''}
<h3>Wissensscheibe</h3>${techTrack(p)}<h3>Rohstoffe</h3><div class="nums">${res}</div>${nats ? `<div class="minis" style="margin-top:8px">${nats}</div>` : ''}`
    + (dist ? `<h3>Bezirke</h3><p class="note">${E.districtKeys(g, pid).length ? `Bringen zusammen ${E.districtKeys(g, pid).reduce((n, k) => n + E.districtYield(g, k, g.hex[k].dist), 0)} Handelsmarker je Markttag.` : 'Noch keiner gebaut.'}</p>${dist}` : '') + (won ? `<h3>Weltwunder</h3><div class="minis">${won}</div>` : '') + (dip ? `<h3>Bündnisse</h3><div class="minis">${dip}</div>` : '') + sageStory(p), null, 'wide');
}
const die = (n, roll) => {
  const pos = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] }[n];
  return `<svg class="die${roll ? ' roll' : ''}" viewBox="0 0 46 46" role="img" aria-label="Würfel zeigt ${n}"><rect x="3" y="3" width="40" height="40" rx="9" fill="#fff" stroke="#081c23" stroke-width="3"/>${pos.map(([x, y]) => `<circle cx="${23 + x * 10.5}" cy="${23 + y * 10.5}" r="4" fill="#081c23"/>`).join('')}</svg>`;
};
let lastDice = { a: '', d: '' };
function openCombat(c, final) {
  const r = g.res, att = final ? c.att : E.cur(g).id, h = g.hex[c.k];
  const dName = c.kind === 'barb' ? 'Plünderer' : c.kind === 'fort' ? 'Festung' : c.kind === 'town' ? E.TOWNS[g.towns[h.town].def].name : pname(c.def);
  const dCol = c.kind === 'barb' ? '#2a1416' : c.def != null ? col(c.def) : '#a6b3b9', dInk = c.kind === 'barb' ? '#eef4ef' : c.def != null ? clan(c.def).ink : '#081c23';
  const dEm = c.kind === 'barb' ? '#p-barb' : c.kind === 'fort' ? '#v-fest' : c.kind === 'town' && c.def == null ? '#v-dorf' : `#c-${g.players[c.def].clan}`;
  const title = { barb: 'Kampf gegen Plünderer', town: 'Kampf um einen Freien Ort', city: h.fort ? 'Kampf um eine Festung' : 'Kampf um eine Stadt', cap: 'Sturm auf die Hauptstadt', token: 'Kampf um ein Feld', fort: 'Kampf um eine Festung', army: 'Kampf gegen eine Armee' }[c.kind];
  const aT = c.aRoll + c.aBonus + c.aSpent, dT = c.dRoll + c.dBonus + c.dSpent, lead = aT > dT;
  const ka = `${g.round}.${g.turn}.${c.k}.${c.aRoll}.${!!c.aRe}`, kd = `${g.round}.${g.turn}.${c.k}.${c.dRoll}.${!!c.dRe}`, ra = !final && ka !== lastDice.a, rd = !final && kd !== lastDice.d;
  if (!final) lastDice = { a: ka, d: kd };
  /** Was eine Seite noch nachlegen kann: ihre Handelsmarker auf Wehr. Nur solange der Kampf läuft und nur bei Clans. */
  const vorrat = pid => {
    if (final || pid == null) return '';
    const n = g.players[pid].tok.wehr;
    return `<div class="vorrat${n ? '' : ' leer'}" title="Handelsmarker auf Wehr: jeder zählt +1${g.x ? ' oder kauft einen neuen Wurf' : ''}"><span class="mz" aria-hidden="true">${v('marker').repeat(Math.max(1, Math.min(n, 5)))}</span><span class="vt">${n} auf Wehr</span></div>`;
  };
  const side = (pid, color, ink, em, name, roll, spin, ic, bonus, spent, tot, end) => `<div class="side ${end}" style="--c:${color};--k:${ink}"><div class="hd"><svg class="em" aria-hidden="true" style="color:${ink}"><use href="${em}"/></svg>${name}</div>${die(roll, spin)}<div class="sum"><span>${v('wuerfel', 'Wurf')}${roll}</span><span>${v(ic, ic === 'kampf' ? 'Kampfwert' : 'Schutz')}+${bonus}</span>${spent ? `<span>${v('marker', 'Handelsmarker')}+${spent}</span>` : ''}</div><div class="tot">${tot}</div>${vorrat(pid)}</div>`;
  const choices = (n, used, passLabel) => `<div class="btns ${g.x ? '' : 'two'}"><button class="btn big${n ? ' nutz' : ''}" data-do="spend"${n ? '' : ' disabled'}>${v('marker')}<span>+1 einsetzen</span><small class="da">${n ? `<span class="mz" aria-hidden="true">${v('marker').repeat(n)}</span>` : ''}${n} da</small></button>${g.x ? `<button class="btn big" data-do="reroll"${n && !used ? '' : ' disabled'}>${v('wuerfel')}${used ? 'Schon neu gewürfelt' : `<span>Neu würfeln</span><small class="da">kostet 1</small>`}</button>` : ''}<button class="btn pri big" data-do="pass">${v(/abbrechen/.test(passLabel) ? 'u-x' : 'u-ok')}${passLabel}</button></div>`;
  let foot;
  const mich = final && (g.taten || []).find(t => t.id === c.id && betrachter().includes(t.an));
  if (final) foot = `${mich ? `<p class="verdict">${esc(EilandTische.tatSatz(mich, tatVon(mich)))}.</p>${tatFolgen(mich) ? `<p style="text-align:center">${esc(tatFolgen(mich))}</p>` : ''}` : `<p class="verdict">${esc(c.text)}</p>`}<button class="btn pri big" data-do="next">${icon('u-weiter')}Weiter</button>`;
  else if (!mine()) foot = `<p>${pname(c.stage === 'att' ? att : c.def)} entscheidet, ob noch Handelsmarker fließen. Bei Gleichstand hält die Verteidigung.</p>`;
  else if (c.stage === 'att') foot = (eskil(lead ? `Du liegst mit ${aT} zu ${dT} vorn. Greif an.` : E.cur(g).tok.wehr ? `Dir fehlen ${dT - aT + 1}. Jeder Handelsmarker auf Wehr zählt +1.` : `Mit ${aT} zu ${dT} reicht es diesmal nicht. ${armyMode(r) ? 'Die Armee sammelt sich im Lager.' : 'Das kostet dich nur den Angriff.'}`) || `<p>${pname(att)} entscheidet. Bei Gleichstand hält die Verteidigung.</p>`) + choices(E.cur(g).tok.wehr, c.aRe, lead ? 'So angreifen' : 'Angriff abbrechen');
  else foot = `<p><b>${pname(c.def)}</b> darf nachlegen.${net.code || g.players.filter(p => !kiOf(p.id)).length < 2 ? '' : ' Gib das Gerät weiter.'}</p>` + choices(g.players[c.def].tok.wehr, c.dRe, lead ? 'Hinnehmen' : 'So verteidigen');
  show(`<div class="sh">${hexIcon(hexKind(h), h.t).replace('class="hexi"', 'style="width:50px;height:54px;flex:none"')}<div style="flex:1"><h2>${title}</h2><p class="sub">${E.TERRAIN[h.t].name}${c.guard ? ', von einer Armee gedeckt' : ''}</p></div></div><div class="duel">${side(att, col(att), clan(att).ink, `#c-${g.players[att].clan}`, pname(att), c.aRoll, ra, 'kampf', c.aBonus, c.aSpent, aT, final ? (c.win ? 'win' : 'lose') : '')}<div class="vs" role="img" aria-label="gegen"><svg><use href="#v-kampf"/></svg></div>${side(c.kind === 'barb' ? null : c.def, dCol, dInk, dEm, dName, c.dRoll, rd, 'schutz', c.dBonus, c.dSpent, dT, final ? (c.win ? 'lose' : 'win') : '')}</div>${foot}`, final ? 'combatEnd' : 'combat', 'kampf');
  const ort = `${final ? c.id : g.round + '.' + g.turn + '.' + c.k}`;
  if (final && kampfFeld === c.k) kampfOrtK = ort;      // das Ergebnis ersetzt den laufenden Kampf, die Karte steht schon richtig
  kampfOrt(c.k, ort);
}
let kampfOrtK = '', kampfFeld = null;      // kampfFeld: leuchtet auf der Karte, solange der Kampfdialog offen ist
/** Der Kampfdialog steht links (am Handy unten). Einmal je Kampf fährt die Karte zum Kampfort, zoomt heran und rückt ihn in den freien Teil daneben.
   Ist der Zug fertig, geht der Blick zurück auf die ganze Insel (fahrtEnde), außer jemand hat die Karte inzwischen selbst bewegt. */
function kampfOrt(k, key) {
  if (kampfFeld !== k) { kampfFeld = k; renderMap(); }
  if (kampfOrtK === key || !g.hex[k] || draussen) return; kampfOrtK = key;
  requestAnimationFrame(() => {
    const st = $('stage').getBoundingClientRect(), pn = $('panel').getBoundingClientRect(), breit = innerWidth >= 900;
    const x = breit ? (Math.max(pn.right, st.left) + st.right) / 2 - st.left : st.width / 2, y = breit ? st.height / 2 : Math.max(60, (Math.min(pn.top, st.bottom) - st.top) / 2);
    const frei = fahrt ? fahrt.frei : !(brett ? brett.nutzer : view.user);
    if (brett) { fahrt = { frei, d3: brett.zuFeld(k, x, y, 1.6) }; return; }
    const [hx0, hy0] = hx(g.hex[k]), platz = breit ? st.right - Math.max(pn.right, st.left) : Math.min(pn.top, st.bottom) - st.top;
    const s = Math.max(view.s, Math.max(.6, Math.min(2.4, Math.min(platz, st.height) / (4.4 * W)))), z = { x: x - hx0 * s, y: y - hy0 * s, s };
    gleite(z.x, z.y, z.s); fahrt = { frei, d2: z };
  });
}
const EV_ICON = { zug: 'p-barb', markt: 'v-marker', rueck: 'p-camp', regierung: 'v-krone' };
// ---------- Clans: Bilder und Geschichten ----------
let clanFrom = null, setupY = 0;      // Platz, für den im Startdialog gerade ein Clan angesehen wird
const clanArt = k => `<svg class="cart" viewBox="0 0 240 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><use href="#k-${k}"/></svg>`;
/** Die sechs Clans als Bilder im Hauptmenü. */
const gallery = () => `<div class="gal" role="group" aria-label="Die sechs Clans">${Object.keys(E.CLANS).map(k => `<button data-do="lore:m.${k}" style="--c:${E.CLANS[k].color}">${clanArt(k)}<span>${crest(k, 'sm')}${E.CLANS[k].name}</span></button>`).join('')}</div>`;
function banner(k, act) {
  const in_ = `${clanArt(k)}<q>${EilandClans[k].motto}</q>`;
  return act ? `<button class="cban" data-do="${act}" title="Geschichte lesen" aria-label="Geschichte von ${E.CLANS[k].name}">${in_}</button>` : `<div class="cban">${in_}</div>`;
}
/** Clanseite. from: Platznummer aus dem Startdialog, 'm' aus der Clanübersicht im Menü oder 'p' aus dem Spielerblatt. */
function openClan(k, from) {
  if (!E.CLANS[k]) return;
  if (modal === 'setup') { syncSetup(); setupY = $('panel').scrollTop; }
  const c = E.CLANS[k], s = EilandClans[k], i = from === 'p' || from === 'm' ? null : +from, seat = i != null && tab === 'local';
  const row = i != null && !setup.x ? c.row.filter(t => E.TYPES.includes(t)) : c.row;
  show(`<div class="chero">${clanArt(k)}<button class="x" data-do="close" aria-label="Schließen">×</button><div>${crest(k, 'xl')}<div><h2>${c.name}</h2><q>${s.motto}</q></div></div></div>
<div class="cp cnav" role="group" aria-label="Clan ansehen">${Object.keys(E.CLANS).map(o => `<button data-do="lore:${from}.${o}" aria-pressed="${o === k}" title="${E.CLANS[o].name}" aria-label="${E.CLANS[o].name}">${crest(o)}</button>`).join('')}</div>
<div class="clore"><div><h3>Die Geschichte</h3>${s.text.map(t => `<p>${t}</p>`).join('')}</div>
<div><h3>So spielt der Clan</h3><div class="stack"><div class="mw"><span class="em">${v('krone')}</span><span>${s.head}<small>führt den Clan</small></span></div><div class="mw"><span class="em">${v('u-pokal')}</span><span>${s.style}<small>passende Spielweise</small></span></div></div>
<p class="cbonus">${c.text}</p>${from === 'p' && !g.x ? '' : `<p class="cbonus"><b>${c.unique.card.name}</b> (Sonderkarte mit Neuland): ${c.unique.text}</p>`}
<h3>Fokusleiste zu Beginn</h3><ol class="crow">${row.map(t => `<li>${v('i-' + t)}<span>${tn(t)}</span></li>`).join('')}</ol></div></div>
<div class="btns" style="margin-top:14px">${seat ? `<button class="btn pri big" data-do="clan:${i}.${k}">${icon('u-ok')}Als Spieler ${i + 1} wählen</button>` : from === 'm' ? `<button class="btn pri big" data-do="spiele:${k}">${icon('u-los')}Mit diesem Clan spielen</button>` : ''}<button class="btn big" data-do="${from === 'p' ? 'back' : 'close'}">${icon('u-zurueck')}${i != null ? 'Zurück zur Auswahl' : from === 'm' ? 'Alle Clans' : 'Zurück zur Insel'}</button></div>`, null, 'clan');
  clanFrom = i != null ? 'setup' : null; unter = draussen; zeigeHaupt();
}
function backToSetup() { const y = clanFrom ? setupY : 0; openSetup(); $('panel').scrollTop = y; }

// ---------- Clan-Geschichten ----------
let sageSince = 0;
const sageAt = l => EilandSagen.weg(g.players[l.pid].clan, g.players[l.pid].sage)[l.n];
const szene = k => `<svg class="cart" viewBox="0 0 240 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><use href="#g-${k}"/></svg>`;
/** Wirkungen eines Ausgangs als Symbolwerte. */
function sageFx(fx) {
  const out = [], add = (ic, n, l, cls = '') => out.push(`<span class="fx ${cls}">${v(ic)}${n ? `<b>${n}</b>` : ''}<span>${l}</span></span>`);
  if (fx.weg) add('marker', '−' + fx.weg, 'Handelsmarker', 'neg');
  for (const t in fx.tok || {}) add('i-' + t, '+' + fx.tok[t], `Handelsmarker auf ${tn(t)}`);
  if (fx.frei) add('marker', '+' + fx.frei, 'Handelsmarker nach Wahl');
  for (const x in fx.res || {}) add('r-' + x, '+' + fx.res[x], E.RES[x].name);
  if (fx.tech) add('wissen', '+' + fx.tech, 'auf der Wissensscheibe');
  if (fx.feld) add('feld', '+' + fx.feld, fx.feld === 1 ? 'neues Feld' : 'neue Felder');
  if (fx.fest) add('fest', fx.fest, 'Marker befestigen');
  if (fx.barb) add('p-barb', fx.barb, 'Plünderer vertreiben');
  if (fx.nebel) add('nebel', fx.nebel, 'Gebiet im Nebel sehen');
  for (const t in fx.andere || {}) add('i-' + t, '+' + fx.andere[t], `auf ${tn(t)} für alle anderen Clans`, 'foe');
  for (const m in fx.mod || {}) add('krone', '', `Dauerhaft: ${EilandSagen.VORTEIL[m](fx.mod[m])}`, 'gold');
  return `<span class="fxs">${out.join('')}</span>`;
}
const sageHero = (pid, n, kap) => `<div class="shero">${szene(g.players[pid].clan)}<div class="schap" role="img" aria-label="Kapitel ${n + 1} von 3">${[0, 1, 2].map(i => `<i class="${i < n ? 'ok' : i === n ? 'on' : ''}">${i + 1}</i>`).join('')}</div></div><div class="sh">${crestOf(pid, 'xl')}<div style="flex:1;min-width:0"><p class="sub">${pname(pid)}, Kapitel ${n + 1} von 3</p><h2>${kap.titel}</h2></div></div>`;
/** Ein neues Kapitel: lesen, abwägen, wählen. Lässt sich schließen, um erst die Insel anzusehen. */
function openSage() {
  const s = !preview && E.sageNow(g); if (!s || !mine()) return;
  const p = g.players[s.pid], w = EilandSagen.weg(p.clan, p.sage), last = w[w.length - 1];
  const opt = (o, i) => `<button class="sopt" data-do="sage:${i}"${s.frei[i] ? '' : ' disabled'}><b>${o.t}</b>${o.kostet ? `<span class="fxs"><span class="fx neg">${v('marker')}<b>−${o.kostet.weg}</b><span>${s.frei[i] ? 'Handelsmarker als Preis' : 'Handelsmarker nötig, du hast keinen'}</span></span></span>` : ''}${o.aus.length > 1 ? `<span class="sodd" style="--w:${o.aus[0].p}%">${o.aus.map(a => `<span><em>${a.p} %</em>${sageFx(a.fx)}</span>`).join('')}</span>` : sageFx(o.aus[0].fx)}</button>`;
  show(`${sageHero(s.pid, p.sage.length, s.kap)}${last ? `<p class="szuvor">Zuvor in „${last.kap.titel}“: ${last.wahl.t}</p>` : ''}<p class="stext">${s.kap.text}</p><div class="sopts">${s.kap.wahl.map(opt).join('')}</div><button class="btn big" data-do="back">${icon('u-auge')}Erst die Insel ansehen</button>`, 'sage', 'sage');
  sageSince = Date.now();
}
/** Was aus der Entscheidung geworden ist. */
function openSageEnd() {
  const l = g.sageLog, e = sageAt(l), end = !e.wahl.zu;
  show(`${sageHero(l.pid, l.n, e.kap)}<p class="szuvor">${e.wahl.t}</p><p class="stext">${e.aus.text}</p><ul class="slines">${l.lines.map(t => `<li class="${/^Dauerhaft/.test(t) ? 'gold' : ''}">${esc(t)}</li>`).join('')}</ul><p class="note">${end ? 'Damit endet diese Geschichte. Nachlesen kannst du sie im Spielerblatt deines Clans.' : 'Die Geschichte geht in einer späteren Runde weiter.'}</p><button class="btn pri big" data-do="next">${icon('u-weiter')}Weiter</button>`, 'sageEnd', 'sage');
}
/** Die bisherigen Kapitel für das Spielerblatt. */
function sageStory(p) {
  if (!g.sagen || !p.sage) return '';
  const w = EilandSagen.weg(p.clan, p.sage);
  return `<h3>Clan-Geschichte</h3>${w.length ? `<ol class="schron">${w.map(e => `<li><b>${e.kap.titel}</b><span class="szuvor">${e.wahl.t}</span><span>${e.aus.text}</span>${e.aus.fx.mod ? sageFx({ mod: e.aus.fx.mod }) : ''}</li>`).join('')}</ol>` : ''}${w.length < 3 ? `<p class="note">${w.length ? 'Fortsetzung' : 'Das erste Kapitel beginnt'} ab Runde ${EilandSagen.AT[w.length]}.</p>` : ''}`;
}
// ---------- Zeitraffer am Spielende (zeitraffer.js) ----------
/** Zeichnet beim Zeitraffer jemand den heutigen Stand, bleibt trotzdem das gezeigte Bild stehen. */
function filmFremd() { return !!film && g !== filmBild; }
/** Führt fn so aus, als wäre der gezeigte Stand die laufende Partie. */
function imFilm(fn) { const echt = g; g = filmBild; try { fn(); } finally { g = echt; } }
function filmStart() {
  if (preview || film || g.phase !== 'over' || !EilandFilm.lohnt(g)) return;
  hide(); seen.over = true; lastSig = null; document.body.classList.add('imfilm');
  let nebel = -1, filmStelle = -9; EilandBewegt.vergiss(); renderVorrat();
  film = { zeichne() {} };
  film = EilandFilm.spiele($('film'), $('filmtext'), g, {
    name: pname, farbe: col, wappen: pid => crestOf(pid, 'sm'), symbol: id => v(id), ruhig: calm(), ende: openOver,
    zeige(b, i) {
      if (i !== filmStelle + 1) EilandBewegt.vergiss();      // gesprungen statt abgespielt
      filmBild = b; filmStelle = i;
      const n = Object.values(b.hex).filter(h => h.fog).length, neu = n !== nebel; nebel = n;
      imFilm(() => { renderTop(); renderMap(); if (neu && !(brett ? brett.nutzer : view.user)) fit(); });      // taucht Neuland auf, rückt es mit ins Bild
    },
    markiere(ks) {
      if (brett) brett.vorschau(ks);
      else $('ghost').innerHTML = ks.map(k => { const [x, y] = hx(g.hex[k]); return `<polygon class="gh" transform="translate(${x.toFixed(1)},${y.toFixed(1)})" points="${P_IN}"/>`; }).join('');
    },
  });
}
function filmAus() {
  if (!film) return;
  film.aus(); film = filmBild = null; EilandBewegt.vergiss(); lastSig = null; document.body.classList.remove('imfilm');
  render(); if (!(brett ? brett.nutzer : view.user)) fit();
}
const filmKnopf = () => (g.phase === 'over' && EilandFilm.lohnt(g) ? `<button class="btn big" data-do="film">${v('u-los')}Zeitraffer ansehen</button>` : '');
const archivKnopf = () => (net.code ? '' : `<button class="btn big" data-do="seite:partien">${v('u-log')}Meine Partien</button>`);

// ---------- Statistik ----------
const METRICS = { felder: ['Felder', 'feld'], staedte: ['Städte', 'stadt'], wissen: ['Wissen', 'wissen'], wunder: ['Weltwunder', 'wunder'], sieg: ['Siegkarten', 'sieg'] };
let metric = 'felder', chart = null;
const mean = s => (s.rolls ? s.dice / s.rolls : 0), num1 = n => n.toFixed(1).replace('.', ',');
/** Verlauf als kleine Diagramme mit gleicher Skala: je Clan eines, die übrigen Clans grau dahinter. */
function chartHtml() {
  const rows = g.stat.rows, m = EilandStat.KEYS.indexOf(metric), W = 260, H = 104, L = 24, R = 8, T = 8, B = 16;
  const top = Math.max(4, ...rows.map(r => Math.max(...r.v.map(x => x[m])))), step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(s => top / s <= 4) || 1000, max = Math.ceil(top / step) * step;
  const r0 = rows[0].r, r1 = Math.max(rows[rows.length - 1].r, r0 + 1), X = r => +(L + (r - r0) / (r1 - r0) * (W - L - R)).toFixed(1), Y = y => +(H - B - y / max * (H - T - B)).toFixed(1);
  const path = i => rows.map((r, j) => `${j ? 'L' : 'M'}${X(r.r)} ${Y(r.v[i][m])}`).join('');
  chart = { rows, m, X, Y, W };
  const grid = [0, max / 2, max].filter(Number.isInteger).map(y => `<path class="gr" d="M${L} ${Y(y)}H${W - R}"/><text x="${L - 5}" y="${Y(y) + 3.5}" text-anchor="end">${y}</text>`).join('');
  return `<div class="charts${g.players.length % 2 ? '' : ' two'}">${g.players.map((p, i) => { const l = rows[rows.length - 1], x = X(l.r), y = Y(l.v[i][m]);
    return `<figure class="ch" style="--c:${col(i)}"><figcaption>${crestOf(i, 'sm')}<span>${pname(i)}</span><b>${l.v[i][m]}</b></figcaption><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${METRICS[metric][0]} von ${pname(i)}: zuletzt ${l.v[i][m]}">${grid}<text x="${L}" y="${H - 3}">Runde ${r0}</text>${l.r > r0 ? `<text x="${W - R}" y="${H - 3}" text-anchor="end">${l.r}</text>` : ''}${g.players.map((_, j) => (j === i ? '' : `<path class="ot" d="${path(j)}"/>`)).join('')}<path class="ln" d="${path(i)}"/><path class="xh" d="M${x} ${T}V${H - B}" visibility="hidden"/><circle cx="${x}" cy="${y}" r="4"/></svg></figure>`; }).join('')}</div>`;
}
/** Hebt in allen Diagrammen dieselbe Runde hervor; ohne j gilt wieder der letzte Stand. */
function chartAt(j) {
  const { rows, m, X, Y } = chart, r = rows[j == null ? rows.length - 1 : j];
  document.querySelectorAll('#panel .ch').forEach((el, i) => {
    const x = X(r.r), c = el.querySelector('circle'), h = el.querySelector('.xh');
    c.setAttribute('cx', x); c.setAttribute('cy', Y(r.v[i][m])); h.setAttribute('transform', `translate(${x - parseFloat(h.getAttribute('d').slice(1))})`); h.setAttribute('visibility', j == null ? 'hidden' : 'visible');
    el.querySelector('b').textContent = r.v[i][m];
  });
  $('chround').textContent = j == null ? 'Aktueller Stand' : `Runde ${r.r}`;
}
function openStats() {
  if (preview) return;
  if (!g.stat) EilandStat.begin(g);
  if ((g.sturm || g.krone) && metric === 'sieg') metric = 'felder';
  const S = g.stat, ps = g.players;
  const line = (ic, label, val, txt = val) => { const vals = ps.map((p, i) => val(S.p[i], p)), hi = Math.max(...vals); return `<tr><th scope="row">${v(ic)}${label}</th>${ps.map((p, i) => `<td class="${hi > 0 && vals[i] === hi ? 'hi' : ''}"><b>${txt(S.p[i], p)}</b><i style="--w:${hi ? Math.round(vals[i] / hi * 100) : 0}%;--c:${col(i)}"></i></td>`).join('')}</tr>`; };
  const hd = `<thead><tr><td></td>${ps.map(p => `<th scope="col">${crestOf(p.id, 'sm')}<span>${pname(p.id)}</span></th>`).join('')}</tr></thead>`;
  const m = EilandStat.KEYS.indexOf(metric);
  show(head('Statistik', S.from > 1 ? `Aufgezeichnet ab Runde ${S.from}, jetzt Runde ${g.round}.` : `${g.phase === 'over' ? 'Die ganze Partie' : 'Die Partie bisher'}, ${plural(g.round, 'Runde', 'Runden')}.`, 'u-stat')
    + `<div class="seg mseg" role="group" aria-label="Wert">${Object.entries(METRICS).filter(([k]) => k !== 'sieg' || !(g.sturm || g.krone)).map(([k, [n, ic]]) => `<button data-do="metric:${k}" aria-pressed="${k === metric}">${v(ic)}<span>${n}</span></button>`).join('')}</div>
<p class="note" id="chround">Aktueller Stand</p>${chartHtml()}${S.rows.length < 2 ? '<p class="note">Die Kurven wachsen mit jeder Runde.</p>' : ''}
<details class="tab"><summary>Als Tabelle zeigen</summary><div class="tw"><table class="cmp plain"><caption>${METRICS[metric][0]} je Runde</caption>${hd}<tbody>${S.rows.map(r => `<tr><th scope="row">Runde ${r.r}</th>${r.v.map(x => `<td>${x[m]}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>
<h3>Kämpfe</h3><div class="tw"><table class="cmp">${hd}<tbody>${line('kampf', 'Angriffe gewonnen', s => s.won, s => `${s.won}<small>/${s.won + s.lost}</small>`)}${line('schutz', 'Angriffe abgewehrt', s => s.held, s => `${s.held}<small>/${s.held + s.fell}</small>`)}${line('p-barb', 'Plünderer vertrieben', (s, p) => p.kills)}${line('wuerfel', 'Würfelschnitt', mean, s => (s.rolls ? num1(mean(s)) : '–'))}</tbody></table></div>
<h3>Gespielte Karten</h3><div class="tw"><table class="cmp">${hd}<tbody>${g.types.map(t => line('i-' + t, tn(t), s => s.play[t])).join('')}</tbody></table></div>${filmKnopf() && `<div class="btns" style="margin-top:14px">${filmKnopf()}</div>`}`, null, 'wide');
}
for (const type of ['pointermove', 'pointerdown']) $('panel').addEventListener(type, e => {
  const box = $('chround') && chart && e.target.closest('.ch svg[role=img]');
  if (!box) { if ($('chround') && $('chround').dataset.on) { chartAt(null); $('chround').dataset.on = ''; } return; }
  const b = box.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * chart.W;
  let best = 0; chart.rows.forEach((r, j) => { if (Math.abs(chart.X(r.r) - x) < Math.abs(chart.X(chart.rows[best].r) - x)) best = j; });
  chartAt(best); $('chround').dataset.on = '1';
});
$('panel').addEventListener('pointerleave', () => { if ($('chround') && $('chround').dataset.on) { chartAt(null); $('chround').dataset.on = ''; } });
/** Auszeichnungen am Spielende. Nur wer allein vorn liegt, bekommt eine. */
function awards() {
  if (!g.stat) return '';
  const S = g.stat.p, list = [
    ['feld', 'Größtes Reich', (s, p) => E.friendlyKeys(g, p.id).length, n => plural(n, 'Feld', 'Felder')],
    ['wissen', 'Heller Kopf', s => s.steps, n => plural(n, 'Schritt', 'Schritte') + ' auf der Wissensscheibe'],
    ['wunder', 'Baumeister', (s, p) => E.wondersOf(g, p.id).length, n => plural(n, 'Weltwunder', 'Weltwunder')],
    ['kampf', 'Scharfe Klinge', s => s.won, n => plural(n, 'gewonnener Angriff', 'gewonnene Angriffe')],
    ['schutz', 'Bollwerk', s => s.held, n => plural(n, 'Angriff', 'Angriffe') + ' abgewehrt'],
    ['wuerfel', 'Glückspilz', s => (s.rolls >= 3 ? mean(s) : 0), n => `${num1(n)} im Würfelschnitt`],
  ].map(([ic, name, f, txt]) => { const a = g.players.map((p, i) => f(S[i], p)), hi = Math.max(...a); return hi > 0 && a.filter(x => x === hi).length === 1 ? `<div class="mw"><span class="em">${v(ic)}</span><span>${name}<small>${pname(a.indexOf(hi))}, ${txt(hi)}</small></span></div>` : ''; }).join('');
  return list ? `<h3>Auszeichnungen</h3><div class="minis">${list}</div>` : '';
}

/** Ende der gemeinsamen Partie: ein Ergebnis für alle, dazu der Beitrag jedes Clans. */
function openStormOver() {
  const S = g.sturm, sieg = S.ende === 'sieg', why = sieg ? `Nach ${plural(g.round, 'Runde', 'Runden')} sind ${E.razed(g)} Lager zerstört.` : S.not >= S.max ? `Die Verwüstung hat ${S.max} erreicht. ${E.razed(g)} von ${S.ziel} Lagern waren zerstört.` : `Die Frist ist um. ${E.razed(g)} von ${S.ziel} Lagern waren zerstört.`;
  const val = (ic, n, l) => `<span title="${l}">${v(ic, l)} ${n}</span>`;
  const rows = g.players.slice().sort((a, b) => S.von[b.id] - S.von[a.id] || b.kills - a.kills).map(p => `<div class="mw" style="padding:8px 12px">${crestOf(p.id)}<span style="flex:1">${pname(p.id)}</span><span class="sum" style="display:flex;gap:11px;font-weight:700">${val('p-camp', S.von[p.id], 'Lager zerstört')}${val('p-barb', p.kills, 'Plünderer vertrieben')}${val('stadt', E.cityKeys(g, p.id).length, 'Städte')}${val('feld', E.friendlyKeys(g, p.id).length, 'Felder')}</span></div>`).join('');
  show(`<div class="evhead${sieg ? '' : ' bad'}">${icon(sieg ? 'v-krone' : 'p-barb')}<div style="flex:1"><h2>${sieg ? 'Gemeinsam gewonnen' : 'Gemeinsam verloren'}</h2><p>${why}</p></div></div><div class="stack">${rows}</div>${awards()}<p class="note">Gemeinsame Partien zählen nicht für die Bestenliste.</p><div class="btns" style="margin-top:14px"><button class="btn pri big" data-do="sheet:setup">${icon('u-wuerfel')}Neue Partie</button><button class="btn big" data-do="sheet:stats">${icon('u-stat')}Statistik der Partie</button>${filmKnopf()}${archivKnopf()}<button class="btn big" data-do="next">${icon('u-auge')}Insel ansehen</button><button class="btn big" data-do="haupt">${icon('u-haus')}Zum Hauptmenü</button></div>`, 'over');
}
/** Ziel, Gefahr und Frist der gemeinsamen Partie als Balken. */
function stormBars() {
  const S = g.sturm, bar = (ic, name, have, need, c, note) => `<div class="goal">${v(ic)}<span>${name}</span><div class="bars"><div class="bar" style="--c:${c};--w:${Math.min(100, Math.round(have / need * 100))}%"><i></i><b>${have}/${need}</b></div><small>${note}</small></div></div>`;
  return `<div class="pc vc sturm"><div class="in">${bar('p-camp', 'Lager zerstören', E.razed(g), S.ziel, '#2f8f5b', 'Erreicht ihr das Ziel, gewinnt ihr sofort.')}${bar('p-barb', 'Verwüstung', S.not, S.max, '#d2454b', '+1 je überranntem Feld und je Überfall auf eine Hauptstadt, +2 je zerstörter Stadt. Ist der Balken voll, habt ihr verloren.')}${bar('u-uhr', 'Runde', Math.min(g.round, S.frist), S.frist, '#c98d10', `Am Ende von Runde ${S.frist} muss es geschafft sein.`)}</div></div>`;
}
function openStorm() {
  const S = g.sturm;
  show(head('Gemeinsam gegen die Plünderer', 'Alle Clans gewinnen oder verlieren zusammen.', 'p-camp') + `${stormBars()}
<h3>So fällt ein Lager</h3><ul class="tipps"><li>Schlagt die Plünderer, während sie in ihrem Lager stehen.</li><li>Oder vertreibt sie unterwegs und besetzt danach ihr leeres Lager: mit ${g.x ? 'einer Armee, ' : ''}einem Marker oder einer Stadt.</li><li>Leere Lager füllen sich wieder, wenn „Plünderer kehren zurück“ kommt.</li></ul>
<h3>Gut zu wissen</h3><ul class="tipps"><li>Plünderer ziehen auf das nächste Feld eines Clans zu. Befestigte Marker halten sie einmal auf${g.x ? ', und Feldern mit Armeen weichen sie aus' : ''}.</li>${g.x ? '<li>Einige Lager liegen im Nebel. Ihre Plünderer schlafen, bis ihr sie aufdeckt.</li>' : ''}<li>Clans greifen einander nicht an${g.x ? ', und Armeen dürfen durch das Gebiet der anderen' : ''}. Die Siegkarten zählen in dieser Partie nicht.</li></ul>
<h3>Wer hat wie viele Lager zerstört?</h3><div class="minis">${g.players.map(p => `<div class="mw">${crestOf(p.id, 'sm')}<span>${pname(p.id)}<small>${S.von[p.id]} Lager, ${p.kills} Plünderer vertrieben</small></span></div>`).join('')}</div>`, null, 'wide');
}
function openOver() {
  if (g.sturm) return openStormOver();
  const st = E.stichentscheid(g), stich = (p, was) => (st && st.was === was && st.ids.includes(p.id) ? ` class="stich${p.id === g.winner ? ' vorn' : ''}"` : '');
  const rows = g.players.slice().sort((a, b) => (b.id === g.winner) - (a.id === g.winner) || punkte(b) - punkte(a)).map(p => `<div class="mw" style="padding:8px 12px">${crestOf(p.id)}<span style="flex:1">${pname(p.id)}</span><span class="sum" style="display:flex;gap:11px;font-weight:700"><span title="${punktWort()}">${v(g.krone ? 'v-bruch' : 'sieg', punktWort())} ${punkte(p)}</span><span title="Städte">${v('stadt', 'Städte')} ${E.cityKeys(g, p.id).length}</span><span title="Weltwunder"${stich(p, 'wunder')}>${v('wunder', 'Weltwunder')} ${E.wondersOf(g, p.id).length}</span><span title="Felder"${stich(p, 'feld')}>${v('feld', 'Felder')} ${E.friendlyKeys(g, p.id).length}</span></span></div>`).join('');
  const n = punkte(g.players[g.winner]);
  show(`${banner(g.players[g.winner].clan)}<div class="evhead">${crestOf(g.winner, 'xl')}<div><h2>${pname(g.winner)} gewinnt</h2><p>Nach ${plural(g.round, 'Runde', 'Runden')} mit ${g.krone ? `${n} Bruchstücken der versunkenen Krone` : `${g.x ? `${n} der fünf` : 'allen drei'} Siegkarten`}</p>${st ? `<p><b>Stichentscheid:</b> ${{ wunder: 'mehr Weltwunder', feld: 'mehr Felder', platz: 'auch Weltwunder und Felder sind gleich, es zählt die Sitzreihenfolge' }[st.was]}</p>` : ''}</div></div><div class="stack">${rows}</div>${awards()}<div id="ertrag">${ertragHtml()}</div><div class="btns" style="margin-top:14px"><button class="btn pri big" data-do="sheet:setup">${icon('u-wuerfel')}Neue Partie</button><button class="btn big" data-do="sheet:stats">${icon('u-stat')}Statistik der Partie</button>${filmKnopf()}${archivKnopf()}<button class="btn big" data-do="next">${icon('u-auge')}Insel ansehen</button><button class="btn big" data-do="haupt">${icon('u-haus')}Zum Hauptmenü</button></div>`, 'over');
}
const AG_ICON = { cities5: 'stadt', mature3: 'erschl', wonders2: 'wunder', era3: 'wunder', tech24: 'wissen', nat2: 'nat', towns2: 'dorf', kills4: 'p-barb', diplo3: 'buendnis', res3: 'r-bernstein', land18: 'feld', terr5: 'feld', forts2: 'p-fort', forttown: 'p-fort', explore3: 'nebel', newland6: 'nebel', dist4: 'bezirk', rich2: 'bezirk' };
/** Spielstand: Rangliste, nächste Ereignisse und Wege zu den Einzelheiten. */
function openStand() {
  if (preview) return;
  const seq = E.events(g), a = g.phase === 'over' ? -1 : E.cur(g).id, val = (ic, n, l) => `<span title="${l}">${v(ic, l)}${n}</span>`;
  const rows = g.players.slice().sort((x, y) => (g.sturm ? g.sturm.von[y.id] - g.sturm.von[x.id] : punkte(y) - punkte(x)) || E.friendlyKeys(g, y.id).length - E.friendlyKeys(g, x.id).length).map(p => `<button class="strow${p.id === a ? ' on' : ''}" style="--c:${col(p.id)}" data-do="player:${p.id}">${crestOf(p.id)}<span class="snm"><b>${pname(p.id)}</b>${p.id === a ? '<small>ist am Zug</small>' : ''}</span>${g.sturm ? `<span class="scd">${v('p-camp', 'Lager zerstört')}<b>${g.sturm.von[p.id]}</b></span>` : `<span class="scd" role="img" aria-label="${punkte(p)} von ${noetig()} ${punktWort()}">${Array.from({ length: noetig() }, (_, i) => `<i class="${i < punkte(p) ? 'ok' : ''}"></i>`).join('')}<b>${punkte(p)}/${noetig()}</b></span>`}<span class="svl">${val('stadt', E.cityKeys(g, p.id).length, 'Städte')}${val('feld', E.friendlyKeys(g, p.id).length, 'Felder')}${val('wunder', E.wondersOf(g, p.id).length, 'Weltwunder')}${val('wissen', p.tech, 'Feld auf der Wissensscheibe')}</span></button>`).join('');
  const evs = Array.from({ length: 4 }, (_, i) => seq[(g.ev + i) % seq.length]).map((e, i) => `<li class="${i ? '' : 'nx'}">${icon(EV_ICON[e])}<span><small>${i ? `Ende von Runde ${g.round + i}` : 'Am Ende dieser Runde'}</small><b>${E.EVENT_NAME[e]}</b>${g.sturm && e === 'zug' ? 'Alle Plünderer ziehen ein Feld auf das nächste Gebiet zu und überrennen Unbefestigtes.' : GLOSS['ev_' + e][2].replace('Ereignis am Rundenende: ', '')}</span></li>`).join('');
  show(head(`Runde ${g.round}`, g.sturm ? 'Alle Clans gewinnen oder verlieren zusammen.' : g.krone ? `Wer zuerst ${g.krone.ziel} Bruchstücke der Krone zu Hause hat, gewinnt.` : `Wer am Rundenende ${g.need} Siegkarten erfüllt hat, gewinnt.`, g.sturm ? 'p-camp' : g.krone ? 'v-bruch' : 'v-sieg') + (g.sturm ? stormBars() : vulkanKasten()) + `<div class="stack">${rows}</div><h3>Ereignisse am Rundenende</h3><ol class="evl">${evs}</ol>
<div class="btns two" style="margin-top:14px"><button class="btn pri big" data-do="sheet:victory">${v(g.krone ? 'v-bruch' : 'sieg')}${g.sturm ? 'So gewinnt ihr' : g.krone ? 'Bruchstücke ansehen' : 'Ziele ansehen'}</button><button class="btn big" data-do="sheet:stats">${icon('u-stat')}Statistik</button></div>`);
}
const SHEETS = {
  up: openUp,
  stand: openStand,
  victory() {
    if (g.sturm) return openStorm();
    if (g.krone) return openKrone();
    // Aus Sicht des eigenen Clans: Erfüllte Karten rücken ans Ende und sind oben grün, das nicht erfüllte Ziel wird blass. Der eigene Clan ist überall hervorgehoben.
    const me = viewPid(), ring = pid => (pid === me ? ' ich' : ''), oben = pid => (pid === me ? `<span class="ich">${crestOf(pid)}</span>` : crestOf(pid));
    const cards = g.victory.map((vi, i) => ({ vi, i, mein: g.players[me].done[i] })).sort((x, y) => x.mein - y.mein).map(({ vi, i, mein }) => {
      const V = E.VICTORY[vi], done = g.players.filter(p => p.done[i]);
      const ok = V.ag.map(a => E.agendaProgress(g, me, a).ok), teil = mein && ok.some(Boolean);      // teil: Ein Ziel ist gerade erfüllt, das andere wird blass
      return `<div class="pc vc${mein ? ' erfuellt' : ''}"><div class="top"><h3>${V.name}</h3>${done.map(p => oben(p.id)).join('')}</div><div class="in">${V.keep ? '<small>Zählt nur, solange das Ziel erfüllt bleibt.</small>' : ''}${V.ag.map((a, j) => `<div class="goal${teil ? (ok[j] ? ' geschafft' : ' blass') : ''}">${v(AG_ICON[a] || 'sieg')}<span>${E.agendaText(g, a)}</span><div class="bars">${g.players.map(p => { const pr = E.agendaProgress(g, p.id, a); return `<div class="bar${ring(p.id)}" style="--c:${col(p.id)};--w:${Math.round(pr.have / pr.need * 100)}%" title="${pname(p.id)}${p.id === me ? ' (du)' : ''}"><i></i><b>${pr.ok ? icon('u-ok', 'u-ok') : `${pr.have}/${pr.need}`}</b></div>`; }).join('')}</div></div>`).join('<div class="orline">oder</div>')}</div></div>`;
    }).join('');
    show(head('Siegkarten', `Wer am Ende einer Runde auf ${g.x ? 'vier der fünf Karten' : 'jeder Karte'} ein Ziel erfüllt hat, gewinnt. Partielänge: ${E.LENGTHS[E.lenOf(g)].toLowerCase()}.`, 'v-sieg') + `${vulkanKasten()}<div class="minis" style="margin-bottom:14px">${g.players.map(p => who(p.id)).join('')}</div><div class="grid2 g3">${cards}</div>`, null, 'wide');
  },
  market() {
    const r = g.res, me = E.cur(g), pick = !preview && mine() && g.phase === 'resolve' && r && r.type === 'bau' && r.mode === 'wonder' && !r.used;
    const freeCity = E.cityKeys(g, me.id).some(k => !g.hex[k].city.w);
    const cards = E.CATS.map(cat => {
      const id = g.market[cat][0], rt = E.CAT_RES[cat];
      if (!id) return `<div class="pc"><div class="in"><h3>${tn(cat)}</h3><p>Von dieser Art liegt kein Weltwunder mehr aus.</p></div></div>`;
      const w = E.WONDER[id], cost = E.wonderCost(g, id);
      let btn = '';
      if (pick) {
        const nat = g.nats.filter((n, i) => n.holder === me.id && !me.natUsed.includes(i) && E.NATURALS[n.def].res === rt).length;
        const pot = r.prod + me.tok.bau + 2 * (me.res[rt] + nat), ok = pot >= cost && freeCity;
        btn = `<button class="btn ${ok ? 'pri' : ''} big" data-do="wonder:${id}"${ok ? '' : ' disabled'}>${v('prod')}${!freeCity ? 'Keine Stadt ohne Weltwunder' : pot >= cost ? `Bauen (du erreichst ${pot})` : `Reicht nicht (du erreichst ${pot})`}</button>`;
      }
      return `<div class="pc wc k-${cat}"><div class="art"><svg viewBox="0 0 120 80" aria-hidden="true"><use href="#w-${id}"/></svg><span class="cost" title="Kosten in Produktion">${v('prod', 'Kosten')}${cost}${cost < w.cost ? `<s>${w.cost}</s>` : ''}</span><span class="era">${E.ERA_NAME[w.era]}</span></div><div class="in"><h3>${w.name}</h3><p>${w.text}</p><div class="minis"><span class="tag">${icon('i-' + cat)}${tn(cat)}</span><span class="tag">${resIcon(rt)}${E.RES[rt].name} +2</span></div><div class="alt"><span role="img" aria-label="${g.disc[cat]} von ${E.WONDER_MARKS} Markern">${Array.from({ length: E.WONDER_MARKS }, (_, j) => `<i${j < g.disc[cat] ? ' class="on"' : ''}></i>`).join('')}</span>${E.wonderExit(g, cat) ? `Geht nach Runde ${E.wonderExit(g, cat)} aus dem Spiel` : 'Das letzte seiner Art, bleibt liegen'}</div>${btn}</div></div>`;
    }).join('');
    const built = g.players.map(p => E.wondersOf(g, p.id).map(w => wonderMini(w).replace('<small>', `<small>${pname(p.id)}. `)).join('')).join('');
    show(head('Weltwunder', 'Handwerk baut sie. Die Zahl am Zahnrad nennt die nötige Produktion. Alle 3 Runden kommt ein Zeitmarker dazu: Das Wunder wird 1 günstiger, mit dem 2. Zeitmarker geht es aus dem Spiel.', 'v-wunder') + `<div class="grid2">${cards}</div>` + (built ? `<h3>Errichtet</h3><div class="minis">${built}</div>` : ''), null, 'wide');
  },
  log() {
    const items = g.log.slice(-90).reverse().map(l => `<li style="--c:${l.p != null ? col(l.p) : 'var(--line)'}"><i></i><span>${l.p != null ? `<b>${pname(l.p)}</b> ` : ''}${esc(l.t)}</span><small>Runde ${l.r}</small></li>`).join('');
    show(head('Protokoll', 'Neueste Einträge oben.', 'u-log') + `<ul class="log">${items}</ul>`);
  },
  stats: openStats, sage: openSage, meldungen: () => meldungen.dialog(),
  ruhm() { halle.ort = halle.mon = null; halle.len = 0; openHalle(); },
  menu() {
    const host = net.code && net.live && net.meta.host === net.be.uid, a = net.live ? E.actor(g) : -1;
    const online = net.code && net.live ? `<p class="lead">Tisch ${net.code}, ${net.be.kind === 'claude' ? 'verbunden über Claude' : 'verbunden über den Server'}.</p>` : '';
    show(head('Menü', '', 'u-menu') + online + `<div class="btns mliste"><button class="btn pri big" data-do="haupt">${icon('u-haus')}<span>Zum Hauptmenü<small>Du kannst später weiterspielen</small></span></button>${abbrechbar() ? '<button class="btn red big" data-do="askQuit">' + icon('u-fahne') + '<span>Partie abbrechen<small>Endgültig aufhören</small></span></button>' : ''}<button class="btn big" data-do="sheet:stats">${icon('u-stat')}Statistik</button><button class="btn big" data-do="sheet:ruhm">${icon('u-pokal')}Ruhmeshalle</button><button class="btn big" data-do="sheet:rules">${icon('u-buch')}Regeln lesen</button><button class="btn big" data-do="sheet:ton">${icon('u-ton')}Töne und Musik</button>${melden.moeglich() ? '<button class="btn big" data-do="sheet:melden">' + icon('u-glocke') + 'Nachricht, wenn du dran bist</button>' : ''}<button class="btn big" data-do="fitclose">${icon('u-fit')}Ganze Insel zeigen</button>`
      + (host && g.phase !== 'over' ? net.meta.seats.map((s, i) => (s && s.uid === N.FREI ? `<button class="btn big" data-do="kiPlatz:${i}.2">${icon('u-ki')}KI für ${pname(i)} einsetzen</button>` : s && s.ki ? `<button class="btn big" data-do="kiPlatz:${i}.0">${icon('u-ki')}KI von ${pname(i)} abziehen</button>` : '')).join('') : '')
      + (host && g.phase !== 'over' && !isMine(a) && !kiOf(a) ? `<button class="btn big" data-do="takeover">${icon('u-person')}Platz von ${pname(a)} übernehmen</button>` : '')
      + (net.code ? `<button class="btn big" data-do="leave">${icon('u-log')}<span>Zur Spieleliste${andereText()}</span></button>` : '<button class="btn big" data-do="sheet:setup">' + icon('u-wuerfel') + 'Neue Partie</button>') + '</div>');
  },
  rules() { openRegeln(); },
  ton() { show(head('Töne und Musik', '', 'u-ton') + EilandTon.dialog()); EilandTon.zeige(); },
  melden() { melden.dialog(); },
  setup() { if (net.code && net.live) return tableOps.leave(); zuSeite('solo'); },
};
/** Jeder Clan tritt nur einmal an. */
function dedupe() {
  const used = new Set();
  for (let j = 0; j < setup.n; j++) {
    if (used.has(setup.p[j].clan)) setup.p[j].clan = Object.keys(E.CLANS).find(k => !used.has(k));
    used.add(setup.p[j].clan);
  }
}
function syncSetup() {
  for (let i = 0; i < setup.n; i++) { const n = $('pn' + i); if (n) setup.p[i].name = n.value; }
  const x = $('xon'); if (x) setup.x = x.checked;
  const s = $('son'); if (s) setup.sagen = s.checked;
  const u = $('uon'); if (u) setup.uhr = u.checked;
}
const xToggle = () => `<label class="tog"><input type="checkbox" id="xon"${setup.x ? ' checked' : ''}${setup.szene === 'krone' ? ' disabled' : ''}><span><b>Mit Erweiterung Neuland</b><small>Armeen, Nebel und Festungen, Bezirke, Regierungsformen, bis zu 5 Clans. ${setup.szene === 'krone' ? 'Die versunkene Krone braucht den Nebel, darum gehört Neuland hier dazu.' : 'Ohne Haken läuft das Grundspiel.'}</small></span></label>`;
const sageToggle = () => `<label class="tog"><input type="checkbox" id="son"${setup.sagen ? ' checked' : ''}><span><b>Mit Clan-Geschichten</b><small>Dreimal in der Partie erlebt jeder Clan ein Kapitel seiner eigenen Geschichte und entscheidet, wie es weitergeht.</small></span></label>`;
/** Kleine Karten zur Auswahl der Inselform, gezeichnet aus echten Karten der Engine. */
const formBild = {};
function formSvg(f) {
  if (formBild[f]) return formBild[f];
  const m = E.newGame({ seed: 7, form: f, players: [{ clan: 'morgenflut' }, { clan: 'sturmwacht' }, { clan: 'kornmark' }] }), farbe = {}, R = m.R + .6;
  let orte = '';
  for (const k in m.hex) {
    const h = m.hex[k], x = (h.q + h.r / 2) * 1.732, y = h.r * 1.5;
    if (h.city) orte += `<circle cx="${x.toFixed(2)}" cy="${y}" r="1.050" fill="${col0(m.players[h.city.o].clan)}" stroke="#081c23" stroke-width=".45"/>`;
    if (h.t === 'wasser') continue;
    farbe[h.t] = (farbe[h.t] || '') + 'M' + [[0, -1], [.87, -.5], [.87, .5], [0, 1], [-.87, .5], [-.87, -.5]].map(([a, b]) => `${(x + a).toFixed(2)} ${(y + b).toFixed(2)}`).join('L') + 'Z';
  }
  return (formBild[f] = `<svg viewBox="${-R * 1.732} ${-R * 1.5} ${R * 3.464} ${R * 3}" aria-hidden="true">${Object.entries(farbe).map(([t, d]) => `<path d="${d}" fill="${TCOL[t]}"/>`).join('')}${orte}</svg>`);
}
const col0 = c => E.CLANS[c].color;
const formHtml = () => `<h3>Welche Insel?</h3><div class="formen" role="group" aria-label="Inselform">${Object.entries(E.FORMEN).map(([f, d]) => `<button data-do="form:${f}" aria-pressed="${setup.form === f}">${formSvg(f)}<b>${d.name}</b></button>`).join('')}</div><p class="note" id="formtext">${E.FORMEN[setup.form].text}</p>`;
const lenSeg = () => `<div class="newrow"><span>Partielänge<small id="lentext">${lenText()}</small></span><div class="seg" role="group" aria-label="Partielänge">${Object.entries(E.LENGTHS).map(([n, t]) => `<button data-do="laenge:${n}" aria-pressed="${setup.len === +n}">${t}</button>`).join('')}</div></div>`;
const countSeg = () => `<div class="seg" role="group" aria-label="Spielerzahl">${(setup.x ? [2, 3, 4, 5] : [2, 3, 4]).map(n => `<button data-do="count:${n}" aria-pressed="${n === setup.n}">${n}</button>`).join('')}</div>`;
const uhrToggle = () => `<label class="tog"><input type="checkbox" id="uon"${setup.uhr ? ' checked' : ''}><span><b>Mit Zug-Countdown</b><small>Wer nicht rechtzeitig fertig wird, für den spielt die KI den Zug zu Ende. Ohne Haken wartet die Partie beliebig lange.</small></span></label>${setup.uhr ? `<div class="newrow"><span>Minuten je Zug</span><div class="seg" role="group" aria-label="Minuten je Zug">${EilandTische.FRISTEN.map(f => `<button data-do="frist:${f}" aria-pressed="${f === setup.frist}">${f / 60}</button>`).join('')}</div></div>` : ''}`;
/** Eine Spielerzeile im Startdialog: Name, Wappenwahl, Clanvorteile. */
function clanRow(i, pl) {
  const c = E.CLANS[pl.clan], taken = setup.p.slice(0, setup.n).map(x => x.clan);
  return `<div class="prow"><button class="cthumb" data-do="lore:${i}.${pl.clan}" aria-label="Geschichte von ${c.name}" title="Geschichte lesen">${clanArt(pl.clan)}${crest(pl.clan, 'sm')}</button><div style="min-width:0"><input id="pn${i}" value="${esc(pl.name)}" placeholder="${c.name}" maxlength="18" autocomplete="off" aria-label="Name von Spieler ${i + 1}"></div><div class="seg kis" role="group" aria-label="Wer spielt?">${[[0, 'Mensch'], ...Object.entries(EilandKI.LEVELS).map(([n, t]) => [+n, 'KI ' + t.toLowerCase()])].map(([n, t]) => `<button data-do="ki:${i}.${n}" aria-pressed="${pl.ki === n}">${t}</button>`).join('')}</div><div class="cp" role="group" aria-label="Clan">${Object.keys(E.CLANS).map(k => `<button data-do="clan:${i}.${k}" class="${taken.includes(k) && k !== pl.clan ? 'tk2' : ''}" aria-pressed="${k === pl.clan}" title="${E.CLANS[k].name}" aria-label="${E.CLANS[k].name}">${crest(k)}</button>`).join('')}</div><small style="grid-column:1/-1"><b>${c.name}.</b> ${c.text}${setup.x ? ` <b>${c.unique.card.name}:</b> ${c.unique.text}` : ''}</small></div>`;
}
/** Clanwechsel im Startdialog: Ist der Clan vergeben, tauschen die beiden Spieler. */
function chooseClan(i, k) {
  const old = setup.p[i].clan;
  syncSetup(); setup.p[i].clan = k;
  setup.p.forEach((pl, j) => { if (j !== i && pl.clan === k) pl.clan = old; });
  dedupe();
  const from = clanFrom, y = from ? setupY : $('panel').scrollTop;
  openSetup(); $('panel').scrollTop = y;
  if (from) toast(`Spieler ${i + 1} spielt ${E.CLANS[k].name}.`);
}
/** Die gewählten Einstellungen in einem Satz. */
const kurz = () => `${E.FORMEN[setup.form].name}, ${szenenName(setup)}, Länge ${E.LENGTHS[setup.len].toLowerCase()}, ${setup.x ? 'mit Neuland' : 'Grundspiel'}`;
const zeigeKurz = () => { const k = $('kurz'); if (k) k.textContent = kurz(); };
const TEILE = { clans: 'Clans', insel: 'Insel und Ziel', regeln: 'Länge und Regeln' };
/** Seite „Neue Partie“ oder „Online spielen“ im Hauptmenü. */
function openSetup() {
  geheRaus(); seite = tab === 'online' ? 'online' : 'solo';
  if (tab === 'online') openOnline(); else openSolo();
  zeigeHaupt();
}
function openSolo() {
  const rows = setup.p.slice(0, setup.n).map((pl, i) => clanRow(i, pl)).join('');
  const block = (n, html) => `<section data-teil="${n}"${teil === n ? '' : ' hidden'}>${html}</section>`;
  show(`${head('Neue Partie', 'Allein gegen die KI oder reihum an einem Gerät.', 'u-wuerfel')}
<div class="seg teile" role="group" aria-label="Abschnitt">${Object.entries(TEILE).map(([n, t]) => `<button data-do="teil:${n}" aria-pressed="${teil === n}">${t}</button>`).join('')}</div>
${block('clans', `<h3>Wie viele spielen?</h3>${countSeg()}<h3>Wer tritt an?</h3><div class="stack">${rows}</div>`)}
${block('insel', formHtml() + zielHtml())}
${block('regeln', `<h3>Wie lang soll es dauern?</h3>${lenSeg()}<h3>Was gehört dazu?</h3><div class="stack">${xToggle()}${sageToggle()}</div>`)}
<div class="los"><span><small id="kurz">${kurz()}</small>${verlustText() ? `<small class="warn">${verlustText()}</small>` : ''}</span><button class="btn pri big" data-do="start">${icon('u-los')}Insel besiedeln</button></div>`, 'setup');
}

// ---------- Online: Tische ----------
const seatedHere = () => !!(net.meta && net.be && net.be.uid && net.meta.seats.some(s => s && s.uid === net.be.uid));
/** Wartet diese Partie auf mich? Auch dann, wenn die KI dran ist und außer mir niemand da ist, dessen Gerät für sie rechnet, oder wenn ich als Tischleitung einen leeren Platz besetzen muss. */
function wartet(t) {
  const s = t.status === 'play' && t.dran != null ? t.seats[t.dran] : null, ich = net.be && net.be.uid;
  if (!s || !ich) return false;
  return s.uid === ich || (s.ki ? t.seats.every(x => !x || x.ki || x.uid === N.FREI || x.uid === ich) : s.uid === N.FREI && t.host === ich);
}
/** Wer in dieser Partie dran ist, als Text ohne HTML. */
function dranText(t) {
  const s = t.dran != null ? t.seats[t.dran] : null;
  return !s ? '' : s.uid === (net.be && net.be.uid) ? 'Du bist dran' : wartet(t) ? 'Wartet auf dich' : s.ki ? 'Die KI ist dran' : s.uid === N.FREI ? 'Ein freier Platz ist dran' : `${s.name} ist dran`;
}
/** Alle Tische, an denen ich gerade sitze, zuerst die, die auf mich warten. */
const ownTables = () => (net.be && net.tables ? EilandTische.ownTables(net.tables, net.be.uid).sort((a, b) => wartet(b) - wartet(a) || b.at - a.at) : []);
const seatIn = t => t.seats.some(s => s && s.uid === net.be.uid);
const andere = () => ownTables().filter(t => t.code !== net.code);
const voll = () => ownTables().length >= EilandTische.MAX_PARTIEN;
/** Zusatz am Knopf zur Spieleliste: wie viele eigene Partien es sonst noch gibt. */
function andereText() {
  const l = andere(), n = l.filter(wartet).length;
  return l.length ? `<small>${plural(l.length, 'weitere Partie', 'weitere Partien')}${n ? `, ${n === 1 ? '1 wartet' : n + ' warten'} auf dich` : ''}</small>` : '';
}
const ago = at => { const m = Math.max(0, Math.round((Date.now() - at) / 6e4)); return m < 2 ? 'gerade eben' : m < 60 ? `vor ${m} Minuten` : m < 1440 ? `vor ${plural(Math.round(m / 60), 'Stunde', 'Stunden')}` : `vor ${plural(Math.round(m / 1440), 'Tag', 'Tagen')}`; };
const seatChips = t => t.seats.map(s => (s && s.uid !== N.FREI ? `<span class="pg" style="--c:${E.CLANS[s.clan].color}"><i></i>${esc(s.name)}${s.ki ? ' <small>KI</small>' : ''}</span>` : `<span class="pg gfree"${s ? ` style="--c:${E.CLANS[s.clan].color}"` : ''}><i></i>frei</span>`)).join('');
function gameCard(t, here) {
  const free = t.seats.filter(s => !s || s.uid === N.FREI).length, lobby = t.status === 'lobby', dran = here && wartet(t);
  const enterable = free && !here && !voll() && net.be.canWrite;
  const label = here ? (lobby ? 'Zum Tisch' : 'Weiterspielen') : enterable ? (lobby ? 'Mitspielen' : 'Einsteigen') : lobby ? 'Ansehen' : 'Zuschauen';
  const info = lobby ? (free ? `${plural(free, 'Platz', 'Plätze')} frei` : 'voll besetzt, startet gleich') : `Runde ${t.round || 1}${free ? `, ${plural(free, 'Platz', 'Plätze')} frei` : ''}`;
  return `<div class="card gcard${here ? ' mine' : ''}${dran ? ' dran' : ''}"><div class="ghead"><b>Tisch ${t.code}</b>${dran ? '<span class="tag jetzt">' + dranText(t) + '</span>' : ''}<span class="tag">${t.x ? 'Neuland' : 'Grundspiel'}</span>${szenenTag(t)}${t.form ? `<span class="tag">${E.FORMEN[t.form].name}</span>` : ''}${E.lenOf(t) !== 2 ? `<span class="tag">${E.LENGTHS[t.len]}</span>` : ''}${t.frist ? `<span class="tag" title="Countdown: ${fristText(t.frist)}">${icon('u-uhr')}${t.frist / 60} Min.</span>` : ''}<span class="ginfo">${info}</span></div><div class="prog">${seatChips(t)}</div><div class="gfoot"><small>${here && !dran && dranText(t) ? esc(dranText(t)) + ', letzter' : lobby ? 'Letzte Änderung' : 'Letzter'}${lobby ? '' : ' Zug'} ${ago(t.at)}</small><span class="gact">${enterable && !lobby ? `<button class="btn" data-do="watch:${t.code}">${icon('u-auge')}Zuschauen</button>` : ''}<button class="btn ${dran || enterable || (here && lobby) ? 'pri' : ''}" data-do="${here || !enterable ? 'watch' : 'join'}:${t.code}">${label}</button></span></div></div>`;
}
const spielGruppe = (title, list, empty) => `<h3>${title} <span class="gcount">${list.length}</span></h3>${list.length ? `<div class="stack">${list.map(t => gameCard(t, seatIn(t))).join('')}</div>` : `<p class="note">${empty}</p>`}`;
/** Die eigenen Partien stehen ganz oben, noch vor dem neuen Tisch. */
function meineHtml() { const l = ownTables(); return l.length ? spielGruppe(l.length > 1 ? 'Deine Partien' : 'Deine Partie', l) : ''; }
function tablesHtml() {
  if (!net.tables) return '<p class="note">Spiele werden geladen …</p>';
  const own = ownTables(), rest = net.tables.filter(t => !own.includes(t)), open = rest.filter(t => t.status === 'lobby'), play = rest.filter(t => t.status === 'play');
  return spielGruppe('Offene Tische', open, own.some(t => t.status === 'lobby') ? 'Sonst wartet gerade niemand auf Mitspieler.' : 'Gerade wartet niemand auf Mitspieler. Eröffne den ersten Tisch.') + spielGruppe('Laufende Partien', play, own.some(t => t.status === 'play') ? 'Sonst läuft gerade keine Partie.' : 'Gerade läuft keine Partie.');
}
// ---------- Anmelden mit Google oder GitHub ----------
/* Der Weg führt über die Seite des Anbieters und zurück. Was danach geschehen soll, merkt sich der Tab in WEG: { verbinden, wish }.
   net.ankunft: gerade zurückgekehrt, { verbinden, wish, fehler }. net.fremd: angemeldet, aber noch ohne Eiland-Konto, { art, vorschlag, da: will ein vorhandenes Konto verbinden }. */
const ANBIETER = { google: ['Google', 'l-google'], github: ['GitHub', 'l-github'] }, WEG = 'eiland.weg';
const anbieterKnoepfe = (arten, was) => arten.map(a => `<button type="button" class="btn big ab ${a}" data-do="fremd:${a}">${icon(ANBIETER[a][1])}${was} ${ANBIETER[a][0]} ${was === 'Mit' ? 'anmelden' : 'verbinden'}</button>`).join('');
const anbieterHier = () => (net.be && net.be.anbieter) || [];
/** Rückkehr vom Anbieter: …/?anmeldung oder …/?error=… */
function ausAnmeldung() {
  if (!/^https?:$/.test(location.protocol)) return;
  let weg = null; try { weg = JSON.parse(sessionStorage.getItem(WEG)); sessionStorage.removeItem(WEG); } catch (_) {}
  const u = new URL(location.href), fehler = weg && u.searchParams.get('error');
  if (!fehler && !u.searchParams.has('anmeldung')) return;
  for (const k of ['anmeldung', 'error', 'callbackUrl']) u.searchParams.delete(k);
  try { history.replaceState(null, '', u); } catch (_) {}
  net.ankunft = Object.assign({}, weg, { fehler });
}
/** Sobald der Server da ist: die Anmeldung einlösen. */
function ankommen() {
  const a = net.ankunft; net.ankunft = null;
  net.wish = N.CODE.test(a.wish) ? a.wish : null;
  return guard(async () => {
    try {
      if (a.fehler) throw { code: 'extern', message: ['OAuthCallbackError', 'AccessDenied'].includes(a.fehler) ? 'Die Anmeldung wurde abgebrochen.' : 'Die Anmeldung hat nicht geklappt. Bitte versuch es noch einmal.' };
      const verbinden = !!(a.verbinden && net.be.me);
      net.fremd = (await net.be.einloesen({ verbinden })) || null;
      if (net.fremd) { neuZeigen(); return; }
      if (!verbinden) return await angemeldet();
      neuZeigen(); toast('Verbunden. Du kannst dich jetzt auch damit anmelden.');
    } catch (e) { neuZeigen(); throw e; }
  });
}
/** Nach jeder Anmeldung: an den gewünschten Tisch, sonst die offene Seite neu. */
async function angemeldet() {
  const wish = net.wish; net.wish = null; net.fremd = null;
  if (document.activeElement) document.activeElement.blur();
  if (wish) try { await net.be.act(wish, { t: 'join' }); return enter(wish); } catch (e) { neuZeigen(); throw e; }
  neuZeigen();
}
function fremdHtml() {
  const f = net.fremd, [wer] = ANBIETER[f.art], name = f.vorschlag || '';
  if (f.da) return `<form class="card login"><b>Vorhandenes Konto mit ${wer} verbinden</b><label class="fld">Dein Benutzername<input id="myname" name="username" maxlength="18" value="${esc(store.get('eiland.name') || '')}" autocomplete="username" autocapitalize="words" spellcheck="false"></label><label class="fld">Passwort<input id="mypw" name="password" type="password" maxlength="200" autocomplete="current-password"></label><button type="button" class="btn pri big" data-do="fremdDa">${icon('u-person')}Anmelden und verbinden</button><div class="btns"><button type="button" class="btn" data-do="fremdArt:neu">${icon('u-zurueck')}Doch ein neues Konto</button></div></form>`;
  return `<form class="card login"><b>Wie willst du auf der Insel heißen?</b><label class="fld">Dein Spielername<input id="myname" name="nickname" maxlength="18" value="${esc(name.slice(0, 18))}" placeholder="z. B. Julian" autocomplete="nickname" autocapitalize="words" spellcheck="false"></label><button type="button" class="btn pri big" data-do="fremdNeu">${icon('u-los')}Konto anlegen</button><small>Du bist bei ${wer} angemeldet. Den Spielernamen sehen alle, von deinem ${wer}-Konto sieht niemand etwas.</small><div class="btns two"><button type="button" class="btn" data-do="fremdArt:da">${icon('u-schloss')}Ich habe schon ein Konto</button><button type="button" class="btn" data-do="fremdArt:">${icon('u-x')}Abbrechen</button></div></form>`;
}
/** Auf der Seite „Konto“: womit man sich anmelden kann und was sich noch verbinden lässt. */
function verbundenHtml() {
  const me = net.be && net.be.me, mit = (me && me.mit) || [], offen = anbieterHier().filter(a => !mit.includes(a));
  if (!me || !me.pw || !(mit.length || offen.length)) return '';
  return `<h3>Anmelden mit</h3><div class="card login">${mit.map(a => `<div class="verb">${icon(ANBIETER[a][1])}<b>${ANBIETER[a][0]}</b><span>${icon('u-ok')}verbunden</span></div>`).join('')}${anbieterKnoepfe(offen, 'Konto mit')}<small>${offen.length ? 'Verbunden kommst du auf jedem Gerät ohne Passwort in dieses Konto. ' : ''}Gespeichert wird nur die Kennung, keine E-Mail-Adresse.</small></div>`;
}
/** Oben im Online-Dialog: erst der Name, dann der eigene Tisch oder ein neuer. */
function meHtml() {
  if (!net.be.canWrite) return '<p class="note">Du hast hier nur Lesezugriff und kannst Partien zuschauen. Zum Mitspielen brauchst du Schreibrecht auf die Seite.</p>';
  const me = net.be.me;
  const pw = net.be.kind === 'server', dort = anbieterHier();
  if (!me && net.fremd) return fremdHtml();
  if (!me) return `<form class="card login">${net.wish ? `<b>Weiter zu Tisch ${net.wish}</b>` : ''}${dort.length ? anbieterKnoepfe(dort, 'Mit') + '<div class="oder">oder mit Passwort</div>' : ''}<label class="fld">Dein Benutzername<input id="myname" name="username" maxlength="18" value="${esc(store.get('eiland.name') || '')}" placeholder="z. B. Julian" autocomplete="${pw ? 'username' : 'nickname'}" autocapitalize="words" spellcheck="false"></label>${pw ? `<label class="fld">Passwort<input id="mypw" name="password" type="password" maxlength="200" autocomplete="current-password"></label><div class="btns two"><button type="button" class="btn pri" data-do="login">${icon('u-person')}Anmelden</button><button type="button" class="btn alt" data-do="register">${icon('u-plus')}Neues Konto</button></div><small>Noch nicht dabei? Name und Passwort ausdenken (mindestens 6 Zeichen) und „Neues Konto“ drücken. Ein vergessenes Passwort lässt sich noch nicht zurücksetzen.</small>` : '<button type="button" class="btn pri big" data-do="login">' + icon('u-los') + 'Los geht’s</button>'}</form>`;
  if (pw && !me.pw) return `<div class="mebar"><span>Du spielst als <b>${esc(me.name)}</b></span></div><form class="card login"><b>Leg ein Passwort fest</b><input name="username" value="${esc(me.name)}" autocomplete="username" hidden><label class="fld">Neues Passwort<input id="mypw" name="password" type="password" maxlength="200" autocomplete="new-password"></label><button type="button" class="btn pri big" data-do="secure">${icon('u-schloss')}Passwort festlegen</button><small>Mindestens 6 Zeichen. Damit gehört der Name samt Ruhm dir, und du kannst dich auch auf anderen Geräten anmelden.</small>${dort.length ? '<div class="oder">oder ohne Passwort</div>' + anbieterKnoepfe(dort, 'Konto mit') : ''}</form>`;
  return `<div class="mebar"><span>Du spielst als <b>${esc(me.name)}</b></span>${ownTables().length && !pw ? '' : '<button class="btn" data-do="logout">' + icon('u-raus') + 'Abmelden</button>'}</div>${melden.zeile()}`;
}
const newTableHtml = () => (!net.be.me || !net.be.canWrite || !net.tables ? '' : voll() ? `<p class="note">Du sitzt schon an ${EilandTische.MAX_PARTIEN} Tischen, mehr geht nicht gleichzeitig. Einen neuen eröffnest du, sobald eine Partie zu Ende ist oder du sie verlässt.</p>`
  : `<h3>Neuen Tisch eröffnen</h3><div class="card neu"><div class="newrow"><span>Plätze</span>${countSeg()}<button class="btn pri" data-do="create">${icon('u-plus')}Tisch eröffnen</button></div>
<div class="newrow"><small id="kurz">${kurz()}</small><button class="btn" data-do="neuOffen" aria-expanded="${neuOffen}">${icon('u-regler')}${neuOffen ? 'Weniger zeigen' : 'Anpassen'}</button></div></div>
<div id="neumehr"${neuOffen ? '' : ' hidden'}>${xToggle()}${uhrToggle()}${formHtml()}${zielHtml()}${lenSeg()}</div>`);
function lobbyHtml() {
  const m = net.meta, uid = net.be.uid, host = m.host === uid, clans = Object.keys(E.CLANS), taken = m.seats.filter(Boolean), seated = seatedHere(), canSit = net.be.canWrite && !seated && !voll();
  const rows = m.seats.map((s, i) => {
    if (!s) return `<div class="seat free"><span>Platz ${i + 1} ist frei</span>${canSit ? `<button class="btn pri" data-do="seat:${i}">${icon('u-person')}Platz nehmen</button>` : ''}${host ? `<button class="btn" data-do="kiPlatz:${i}.2">${icon('u-ki')}KI dazusetzen</button>` : ''}</div>`;
    const c = E.CLANS[s.clan], me = s.uid === uid;
    const pick = me || (host && s.ki) ? `<label>Clan<select id="sc${i}">${clans.map(k => `<option value="${k}"${k === s.clan ? ' selected' : ''}${m.seats.some((o, j) => o && j !== i && o.clan === k) ? ' disabled' : ''}>${E.CLANS[k].name}</option>`).join('')}</select></label>` : `<span class="tag">${c.name}</span>`;
    if (s.ki) return `<div class="seat" style="--c:${c.color}"><div class="pn"><b>${esc(s.name)}</b> <small>KI ${EilandKI.LEVELS[s.ki].toLowerCase()}</small></div>${pick}${host ? `<button class="btn" data-do="kiPlatz:${i}.0">${icon('u-x')}Entfernen</button><div class="seg kis" role="group" aria-label="Stärke der KI">${Object.entries(EilandKI.LEVELS).map(([n, t]) => `<button data-do="kiPlatz:${i}.${n}" aria-pressed="${s.ki === +n}">${t}</button>`).join('')}</div>` : ''}<small>${c.text}</small></div>`;
    return `<div class="seat" style="--c:${c.color}"><div class="pn"><b>${esc(s.name)}</b>${me ? ' <small>(du)</small>' : ''}${s.uid === m.host ? ' <small>leitet den Tisch</small>' : ''}</div>${pick}<small>${c.text}</small></div>`;
  }).join('');
  const start = host ? `<button class="btn pri big" data-do="startOnline"${taken.length < 2 ? ' disabled' : ''}>${taken.length < 2 ? '' : icon('u-los')}${taken.length < 2 ? 'Es fehlt noch ein Mitspieler oder eine KI' : `Partie mit ${taken.length} Clans starten`}</button>` : `<p class="note">${seated ? 'Wer den Tisch leitet, startet die Partie.' : 'Du siehst diesem Tisch zu.'}</p>`;
  return `<h3>Tisch ${m.code}</h3><p class="note">${m.x ? 'Mit Erweiterung Neuland' : 'Grundspiel'}, ${E.FORMEN[m.form || 'insel'].name}, ${szenenName(m)}, Partielänge ${E.LENGTHS[E.lenOf(m)].toLowerCase()}, ${m.frist ? 'Countdown: ' + fristText(m.frist) : 'ohne Countdown'}. Deine Mitspieler öffnen dieselbe Seite und finden den Tisch in der Liste der offenen Tische.</p><div class="stack">${rows}</div>
<div class="btns" style="margin-top:12px">${start}<button class="btn big" data-do="leave">${icon('u-zurueck')}Zur Spieleliste</button>${seated ? '<button class="btn big" data-do="quit">' + icon('u-fahne') + 'Platz aufgeben</button>' : ''}${host && taken.length > 1 ? '<button class="btn big" data-do="dissolve">' + icon('u-x') + 'Tisch auflösen</button>' : ''}</div>`;
}
function openOnline() {
  let body;
  if (net.st !== 'ready' && net.st !== 'none') body = '<p class="note">Verbindung wird gesucht …</p>';
  else if (net.st === 'none') body = `<p class="note">Online-Spiel ist hier nicht erreichbar. ${window.claude ? 'Dafür musst du bei Claude angemeldet sein und Zugriff auf diese Seite haben.' : /^https?:$/.test(location.protocol) ? 'Unter dieser Adresse antwortet kein Eiland-Server.' : 'Die Seite ist als Datei geöffnet; für Online-Spiel braucht sie den mitgelieferten Server.'}</p>`;
  else if (net.code && !net.meta) body = '<p class="note">Tisch wird geladen …</p><div class="btns"><button class="btn big" data-do="leave">' + icon('u-x') + 'Abbrechen</button></div>';
  else if (net.code && net.meta.status === 'lobby') body = lobbyHtml();
  else if (net.code) body = `<p class="note">${net.meta.status === 'over' ? 'Diese Partie ist zu Ende.' : 'Die Partie an diesem Tisch läuft.'}</p><div class="btns"><button class="btn pri big" data-do="leave">${icon('u-zurueck')}Zur Spieleliste</button></div>`;
  else body = `<div id="mebox">${meHtml()}</div><div id="meine">${meineHtml()}</div><div id="newbox">${newTableHtml()}</div><div id="tlist">${tablesHtml()}</div><p class="note">Dein Name, deine Züge und dein Platz in der Bestenliste sind für alle sichtbar, die diese Seite öffnen können.</p>`;
  show(head('Online spielen', 'Jeder an seinem Gerät, alle an einem Tisch.', 'u-leute') + body, 'setup');
}
/** Neue Spieleliste: nur die betroffenen Teile tauschen, damit ein Name beim Tippen stehen bleibt. */
function refreshList() {
  zeigeHaupt();
  if (!$('tlist')) return refreshSetup();
  syncSetup();
  $('meine').innerHTML = meineHtml(); $('tlist').innerHTML = tablesHtml(); $('newbox').innerHTML = newTableHtml();
  if (net.be.me && !($('mypw') && ($('mypw').value || $('mypw') === document.activeElement))) $('mebox').innerHTML = meHtml();
}
/** Im Menü läuft die Liste immer mit, am Spielbrett nur, wenn man noch an anderen Tischen sitzt (siehe imSpiel). */
function watchList(on) {
  if (!on) { if (net.unlist) net.unlist(); net.unlist = null; net.tables = null; return; }
  if (net.unlist || !net.be) return;
  net.unlist = net.be.list(ts => { net.tables = ts.map(N.cleanMeta).filter(Boolean); if (net.live) imSpiel(); else refreshList(); }, () => {});
}
/** Neue Spieleliste während einer Online-Partie: sagt Bescheid, wenn eine andere eigene Partie auf mich wartet. */
function imSpiel() {
  if (!net.tables) return;
  if (!andere().length) { setTimeout(() => { if (net.live && net.tables && !andere().length) watchList(false); }, 0); if (!net.wartend || !net.wartend.length) return; }
  const l = andere().filter(wartet), alt = net.wartend;
  net.wartend = l.map(t => t.code);
  if (alt) for (const t of l) if (!alt.includes(t.code)) meldungen.ruf(t);
  if (String(alt || '') !== String(net.wartend) && !mine()) renderDock();
}
/** Zeichnet den Online-Dialog neu, aber nie unter einem Feld weg, in dem gerade jemand tippt. */
function refreshSetup() {
  zeigeHaupt();
  if (!['konto', 'opt'].includes(modal) && (modal !== 'setup' || tab !== 'online')) return;
  const a = document.activeElement;
  if (a && $('panel').contains(a) && /^(INPUT|SELECT)$/.test(a.tagName)) { net.stale = true; return; }
  neuZeigen();
}
function netStart() {
  if (net.st !== 'idle') return;
  net.st = 'loading';
  setTimeout(() => { if (net.st === 'loading') { net.st = 'slow'; refreshSetup(); setTimeout(() => { if (net.st === 'slow') { net.st = 'none'; refreshSetup(); } }, 50000); } }, 10000);
  N.detect().then(be => {
    net.be = be; net.st = be ? 'ready' : 'none'; melden.start();
    if (be) {
      watchList(true);
      if (net.ankunft) return ankommen();
      if (net.resume) { const c = net.resume; net.resume = null; return enter(c); }
    } else net.resume = null;
    refreshSetup();
  });
}
/** Führt eine Tisch-Aktion aus, nie zwei zugleich, und meldet Fehlschläge verständlich. */
async function guard(fn) {
  if (net.busy) { toast('Einen Moment, die letzte Änderung am Tisch läuft noch.'); return; }
  net.busy = true;
  try { await fn(); }
  catch (e) {
    toast((e && e.message && e.code !== undefined && e.message) || (e && e.code === 'busy' ? 'Am Tisch ändert gerade jemand anderes etwas. Bitte noch einmal.' : 'Das hat nicht geklappt. Steht die Verbindung?'));
    if (e && e.code === 'anmelden') { if (!net.live) neuZeigen(); }
    else if (modal === 'setup' && tab === 'online' && net.be) refreshList();
  }
  net.busy = false;
}
function dropTable() {
  if (net.unsub) net.unsub();
  clearTimeout(net.timer); clearTimeout(net.wait);
  Object.assign(net, { unsub: null, code: null, meta: null, live: false, dirty: false, rev: 0, srev: 0, ki: 0, warte: 0, wartend: null });
  tabStore.set('eiland.table', null);
}
/** Macht einen gespeicherten Stand zur offenen Partie. Was darin schon geschehen ist, gilt als gesehen; nur das Ergebnis erscheint wieder. */
function zeigeStand(s) {
  g = s; preview = false; undo = null;
  seen = { combat: g.combatLog ? g.combatLog.id : 0, event: g.eventLog ? g.eventLog.id : 0, sage: g.sageLog ? g.sageLog.id : 0, over: false };
  lastActor = E.actor(g); gemerkt();
}
/** Holt eine Partie an diesem Gerät zurück, ohne Kennung die letzte laufende, sonst die Insel für das Menü. */
function holeLokal(id) {
  const s = partien.hole(id);
  if (s) zeigeStand(s); else { g = previewGame(); preview = true; undo = null; }
}
/** Zurück vom Tisch in die Spieleliste. */
function leaveTable(msg) {
  const was = net.live;
  dropTable();
  if (was || preview) holeLokal();
  watchList(true);
  tab = 'online'; openSetup(); merkeOrt();
  if (was || preview) { lastSig = null; render(); fit(); demo(); }
  if (msg) toast(msg);
}
function enter(code) {
  if (net.live) { dropTable(); holeLokal(); lastSig = null; render(); } else dropTable();      // Wechsel von einer Partie in eine andere
  net.code = code; tabStore.set('eiland.table', code);
  net.unsub = net.be.watch(code, onTable, () => toast('Die Verbindung zum Tisch ist abgerissen. Bitte öffne die Seite neu.'));
  net.wait = setTimeout(() => { if (net.code === code && !net.meta) leaveTable('Der Tisch ist nicht erreichbar.'); }, 12000);
  tab = 'online'; openSetup(); merkeOrt();
}
/** Jede Änderung am Tisch kommt hier an: Plätze, Start, neue Züge. */
function onTable(d) {
  const meta = N.cleanMeta(d.meta);
  if (!meta) return leaveTable(net.meta ? 'Der Tisch wurde aufgelöst.' : 'Diesen Tisch gibt es nicht mehr.');
  const before = net.meta;
  net.meta = meta; zeigeErtrag();
  net.versatz = Number.isFinite(d.now) ? d.now - Date.now() : 0;
  const ki = meta.uhr ? meta.uhr.ki : net.ki, sprung = net.live && (ki !== net.ki || (!!meta.frist && meta.status === 'over' && g.phase !== 'over'));      // die KI hat einen Zug beendet: Eigene Schritte, die nicht mehr rechtzeitig ankamen, gelten nicht
  net.ki = ki;
  if (net.live && before) seatNews(before, meta);
  const st = N.cleanState(d.state);
  net.srev = st ? st.rev : 0;
  if (meta.status === 'lobby') return refreshSetup();
  if (!st) return;                                   // die Partie startet gerade
  if (net.live && !sprung && !(st.rev > net.rev || (st.rev === net.rev && st.by !== N.cid))) { g.players.forEach((p, i) => { if (meta.seats[i]) p.name = meta.seats[i].name; }); renderTop(); renderDock(); kiSoon(); return; }   // eigenes Echo oder nur ein Platzwechsel
  let ng;
  try { ng = N.unpack(st.s); } catch (e) { if (!net.live) leaveTable('Der Spielstand an diesem Tisch ist nicht lesbar.'); return; }
  if (ng.players.length !== meta.seats.filter(Boolean).length) return;
  ng.players.forEach((p, i) => { p.name = meta.seats[i].name; });      // wer eingestiegen ist, spielt unter eigenem Namen weiter
  const first = !net.live;
  kiHier = false; g = ng; net.rev = st.rev; net.live = true; net.dirty = false; preview = false; undo = null;
  if (first) {
    watchList(true);
    seen = { combat: g.combatLog ? g.combatLog.id : 0, event: g.eventLog ? g.eventLog.id : 0, sage: g.sageLog ? g.sageLog.id : 0, over: false }; lastActor = -1; gemerkt();
    geheRein();
  }
  render(); if (first) { fit(); imSpiel(); } pending(); tick();
  if (sprung) sagUhr(meta.uhr);
}
/** Sagt den anderen, wenn jemand geht oder einsteigt. */
function seatNews(a, b) {
  b.seats.forEach((s, i) => {
    const o = a.seats[i];
    if (!s || !o || s.uid === o.uid) return;
    if (s.uid === N.FREI) toast(`${o.name} hat die Partie verlassen.${b.host === net.be.uid ? ' Im Menü kannst du eine KI für den Platz einsetzen.' : ' Der Platz ist frei.'}`);
    else if (s.ki) toast(`Die KI spielt jetzt ${E.CLANS[s.clan].name}.`);
    else if (o.uid === net.be.uid) toast('Dein Platz wurde übernommen. Du schaust jetzt zu.');
    else if (s.uid !== net.be.uid && o.uid === N.FREI) toast(`${s.name} ist eingestiegen.`);
  });
}
function push() { net.dirty = true; clearTimeout(net.timer); net.timer = setTimeout(flush, 220); }
/** Schreibt den neuesten Stand an den Tisch: immer nur ein Schreibvorgang, Zwischenstände werden übersprungen. */
async function flush() {
  if (net.writing || !net.dirty || !net.code || !net.live) return;
  net.writing = true; net.dirty = false;
  const code = net.code, over = g.phase === 'over';
  try {
    await net.be.putState(code, { s: N.pack(g), rev: net.rev, by: N.cid, round: g.round, over, ki: net.ki });
    net.fails = 0;
  } catch (e) {
    if (e && ['verboten', 'weg', 'anmelden'].includes(e.code)) { net.writing = false; toast(e.message || 'Du sitzt nicht mehr an diesem Tisch.'); return; }
    net.dirty = true; net.fails++;
    if (net.fails === 1 || net.fails % 6 === 0) toast('Der Zug ist noch nicht am Tisch angekommen. Ich versuche es weiter.');
  }
  net.writing = false;
  if (net.dirty && net.code === code) net.timer = setTimeout(flush, net.fails ? Math.min(8000, 700 * net.fails) : 40);
}
/** Eine laufende Partie, die ich beenden darf: die an diesem Gerät oder die an meinem Tisch, nicht beim Zuschauen. */
const abbrechbar = () => !preview && !g.fern && g.phase !== 'over' && (net.code ? net.live && seatedHere() : true);
/** Löscht die Partie an diesem Gerät und zeigt das Hauptmenü wie ohne Partie. */
function partieWeg() {
  if (!abbrechbar()) return;
  partien.weg(g.partie); holeLokal(); zuSeite(''); lastSig = null; render(); fit(); demo();
  toast('Du hast die Partie abgebrochen.');
}
const tableOps = {
  login(neu) {
    return guard(async () => {
      const el = $('myname'), pw = $('mypw'), name = el ? el.value.trim() : '';
      if (!name) { toast('Trag zuerst deinen Namen ein.'); if (el) el.focus(); return; }
      if (pw && !pw.value) { toast(neu === true ? 'Denk dir ein Passwort aus.' : 'Trag dein Passwort ein.'); pw.focus(); return; }
      await net.be.login(name, pw ? pw.value : undefined, neu === true);
      return angemeldet();
    });
  },
  /** Zu Google oder GitHub; ist man schon angemeldet, um das Konto damit zu verbinden. */
  fremd(art) {
    return guard(async () => {
      const url = await net.be.starten(art);
      try { sessionStorage.setItem(WEG, JSON.stringify({ verbinden: !!net.be.me, wish: net.wish })); } catch (_) {}
      location.href = url;
    });
  },
  /** Neues Konto zur Anmeldung bei Google oder GitHub. */
  fremdNeu() {
    return guard(async () => {
      const el = $('myname'), name = el.value.trim();
      if (!name) { toast('Trag zuerst deinen Namen ein.'); el.focus(); return; }
      try { await net.be.einloesen({ name }); } catch (e) { if (e && e.code === 'extern') { net.fremd = null; neuZeigen(); } throw e; }
      return angemeldet();
    });
  },
  /** Vorhandenes Konto: mit Passwort anmelden, dann verbinden. */
  fremdDa() {
    return guard(async () => {
      const el = $('myname'), pw = $('mypw'), name = el.value.trim();
      if (!name || !pw.value) { toast('Trag Name und Passwort ein.'); (name ? pw : el).focus(); return; }
      await net.be.login(name, pw.value, false);
      let f = null; try { await net.be.einloesen({ verbinden: true }); } catch (e) { f = e; }      // angemeldet ist man auf jeden Fall
      await angemeldet();
      if (f) throw f; toast('Angemeldet und verbunden.');
    });
  },
  fremdArt(a) { if (a) net.fremd.da = a === 'da'; else net.fremd = null; neuZeigen(); },
  register() { return tableOps.login(true); },
  /** Gibt einem Namen aus der Zeit vor den Passwörtern eins. */
  secure() {
    return guard(async () => {
      const pw = $('mypw');
      if (!pw || !pw.value) { toast('Denk dir ein Passwort aus.'); if (pw) pw.focus(); return; }
      await net.be.login(net.be.me.name, pw.value, true);
      if (document.activeElement) document.activeElement.blur();
      neuZeigen(); toast('Passwort festgelegt.');
    });
  },
  logout() { return guard(async () => { await melden.aus(); await net.be.logout(); neuZeigen(); }); },
  create() { return guard(async () => { syncSetup(); enter((await net.be.create({ x: setup.x, n: setup.n, frist: setup.uhr ? setup.frist : 0, len: setup.len, form: setup.form, sturm: setup.sturm, szene: setup.szene })).code); }); },
  watch(code) { if (N.CODE.test(code) && net.be) return guard(async () => { if (net.live) await settle(); enter(code); }); },
  join(code) {
    if (!N.CODE.test(code) || !net.be) return;
    if (!net.be.me) { net.wish = code; const n = $('myname') ? $('myname').value : null; openSetup(); if (n != null) $('myname').value = n; ($('myname').value && $('mypw') ? $('mypw') : $('myname')).focus(); toast('Melde dich an, dann geht es an den Tisch.'); return; }
    return guard(async () => { await net.be.act(code, { t: 'join' }); enter(code); });
  },
  seat(i) {
    if (!net.be.me) { const c = net.code; dropTable(); return tableOps.join(c); }
    return guard(() => net.be.act(net.code, { t: 'join', seat: +i }));
  },
  clan(clan, seat) { return guard(() => net.be.act(net.code, { t: 'clan', clan, seat })); },
  /** KI-Gegner setzen, Stufe ändern (1 bis 3) oder entfernen (0): „Platz.Stufe“. */
  kiPlatz(a) { const [seat, stufe] = a.split('.').map(Number); if (net.live) hide(); return guard(() => net.be.act(net.code, { t: 'ki', seat, stufe })); },
  startOnline() {
    return guard(async () => {
      const m = net.meta, taken = m ? m.seats.filter(Boolean) : [];
      if (taken.length < 2) return;
      const ng = E.newGame({ players: taken.map(s => ({ clan: s.clan, name: s.name })), x: m.x, len: m.len, form: m.form, sturm: m.sturm === true, szene: m.szene, sagen: true });
      await net.be.act(net.code, { t: 'start', rev: m.rev, state: { s: N.pack(ng), rev: net.srev + 1, by: N.cid } });
    });
  },
  /** Zurück zur Liste. Der eigene Platz bleibt bestehen, die Partie steht dort unter den eigenen. */
  leave() { return guard(async () => { await settle(); leaveTable(); }); },
  /** Platz endgültig räumen. Aus einer laufenden Partie geht es ins Hauptmenü, vom wartenden Tisch in die Liste. */
  quit() {
    if (!net.code) return partieWeg();
    return guard(async () => {
      const code = net.code, lief = net.live; await settle(); await net.be.act(code, { t: 'leave' });
      leaveTable(lief ? 'Du hast die Partie abgebrochen.' : 'Du hast deinen Platz geräumt.'); if (lief) zuSeite('');
    });
  },
  askQuit() {
    if (!abbrechbar()) return;
    const allein = net.code && !net.meta.seats.some(s => s && !s.ki && s.uid !== N.FREI && s.uid !== net.be.uid);
    const text = !net.code ? `Deine Partie aus Runde ${g.round} wird gelöscht und lässt sich nicht zurückholen.`
      : allein ? 'Außer dir spielt hier niemand mehr. Der Tisch wird deshalb gelöscht und lässt sich nicht zurückholen.'
      : 'Für die anderen geht die Partie weiter. Dein Platz wird frei, und jemand anderes kann deinen Clan übernehmen.';
    show(head('Partie abbrechen?', text, 'u-fahne') + '<div class="btns"><button class="btn red big" data-do="quit">' + icon('u-fahne') + 'Partie abbrechen</button><button class="btn big" data-do="back">' + icon('u-los') + 'Weiterspielen</button></div>');
  },
  dissolve() { return guard(async () => { await net.be.act(net.code, { t: 'dissolve' }); if (net.code) leaveTable('Der Tisch ist aufgelöst.'); }); },
  takeover() { return guard(async () => { const a = E.actor(g); hide(); await net.be.act(net.code, { t: 'takeover', seat: a }); }); },
};
/** Wartet kurz, bis der letzte Zug am Tisch angekommen ist, bevor die Verbindung endet. */
async function settle() {
  clearTimeout(net.timer);
  for (let i = 0; i < 20 && (net.writing || net.dirty); i++) { if (!net.writing) await flush(); else await new Promise(r => setTimeout(r, 100)); clearTimeout(net.timer); }
}
/*SZENARIEN*/
/*REGELN*/
/*HALLE*/
/*MELDUNGEN*/
/*MELDEN*/
/*PARTIEN*/
/*MENUE*/
function startGame() {
  syncSetup();
  const players = setup.p.slice(0, setup.n).map(pl => ({ clan: pl.clan, name: pl.name.trim() || E.CLANS[pl.clan].name }));
  beginGame({ players, x: setup.x, len: setup.len, form: setup.form, sturm: setup.sturm, szene: setup.szene, sagen: setup.sagen }, setup.p.map(pl => pl.ki));
}
/** Startet eine Partie an diesem Gerät. kis: KI-Stufe je Platz, tut: Stand der Einführung. */
function beginGame(cfg, kis, tut) {
  if (net.code) dropTable();
  watchList(false);
  geheRein(); if (brett3d) brett3d.buehne(false);
  g = E.newGame(cfg); EilandStat.begin(g); preview = false;
  g.players.forEach((p, i) => { p.ki = kis[i]; });
  if (tut) { g.tut = tut; EilandLehre.richte(g); }
  undo = null; lastActor = -1; seen = { combat: 0, event: 0, sage: 0, over: false };
  gemerkt(); lastSig = null; dealt = null; hide(); save();
  store.set(tatenKey(), JSON.stringify([{ spiel: g.partie, ids: [] }, ...alleGelesen()].slice(0, MERKEN)));
  render(); fit(); pending();
  if ($('sheet').hidden) { if (g.sturm) openStorm(); else if (g.krone) openKrone(); else if (g.vulkan) openVulkan(); }
}

/** Markiert in einer Auswahl den gewählten Knopf. */
const gedrueckt = (name, wert) => document.querySelectorAll(`#panel [data-do^="${name}:"]`).forEach(b => b.setAttribute('aria-pressed', b.dataset.do === name + ':' + wert));
const DO = {
  card: openCard,
  play(t) { hide(); run({ t: 'play', card: t }); },
  token(t) { run({ t: 'token', card: t }); },
  upgrade(t) { hideTip(); run({ t: 'upgrade', card: t }); },
  steige(t) { if (Date.now() - upSince > 350) { hide(); run({ t: 'upgrade', card: t }); } },      // ein Doppeltipp soll nicht zwei Karten heben
  gov(t) { run({ t: 'gov', card: t || null }); },
  spend() { run({ t: 'spend' }); }, reroll() { run({ t: 'reroll' }); }, done() { run({ t: 'done' }); }, go() { run({ t: 'go' }); }, pass() { run({ t: 'pass' }); },
  end() { if (Date.now() - fertigSeit < 300) return; undo = null;      // „Fertig“ liegt an derselben Stelle: ein Doppeltipp soll den Zug nicht beenden
    run({ t: 'end' }); },
  sage(o) { if (Date.now() - sageSince > 450) run({ t: 'sage', o: +o }); },      // ein Doppeltipp auf „Zug beenden“ soll nichts entscheiden
  mode(m) { run({ t: 'mode', m }); if (m === 'wonder' && g.res && g.res.mode === 'wonder') SHEETS.market(); },
  pick(i) { run({ t: 'pick', i: +i }); },
  zeig(k) { hide(); const h = g.hex[k]; if (!h) return; const [x, y] = hx(h); if (brett) brett.nah(x / S, y / S, 2.5); else { const b = svg.getBoundingClientRect(), s = Math.max(view.s, 1); gleite(b.width / 2 - x * s, b.height / 2 - y * s, s); } setTimeout(() => zeiger([{ k, l: hexTitle(h) }]), 60); setTimeout(() => { coachSig = ''; zeiger([]); renderCoach(); }, 3800); },
  /** Eine der beiden Möglichkeiten einer Karte. Wer sie antippt, sieht auf der Landkarte, wo es geht; das Weltwunder führt in seine Auswahl. */
  wahl(m) {
    const r = g.res; if (!r || !mine()) return;
    if (m === 'wonder') return r.mode === 'wonder' ? r.used ? undefined : SHEETS.market() : DO.mode(m);
    if (r.mode !== m) run({ t: 'mode', m });
    if (g.res && g.res.mode === m) { const ks = E.hexOptions(g); if (ks.length) blick(ks, 1); }
  },
  einheit(i) { if (!g.res || !mine()) return; if (g.res.sel !== +i) run({ t: 'pick', i: +i }); if (g.res && g.res.sel === +i) zeigeEinheit(+i); },
  useRes() { run({ t: 'useRes' }); }, useNat(i) { run({ t: 'useNat', i: +i }); },
  wonder(id) { hide(); run({ t: 'wonder', id }); },
  district(d) { hide(); run({ t: 'district', k: spot, d }); },
  attack() { hide(); run({ t: 'hex', k: spot }); },
  undo() { if (!canUndo()) return; g = JSON.parse(undo); undo = null; upSeen = ''; upZug.k = ''; gemerkt(true); commit(); render(); toast('Zug zurückgenommen.'); },
  seite(s) { net.stale = false; if (net.be && !net.code) watchList(true); zuSeite(s); }, haupt: insMenue, weiter, loesche, ansehen,
  teil(n) { teil = TEILE[n] ? n : 'clans'; gedrueckt('teil', teil); document.querySelectorAll('#panel [data-teil]').forEach(x => { x.hidden = x.dataset.teil !== teil; }); $('panel').scrollTop = 0; },
  neuOffen() { syncSetup(); neuOffen = !neuOffen; $('newbox').innerHTML = newTableHtml(); },
  spiele(k) { teil = 'clans'; tab = 'local'; chooseClan(0, k); $('panel').scrollTop = 0; toast(`Du spielst ${E.CLANS[k].name}.`); },
  sicht(n) { if (!!brett !== (n === '3')) DO.flach(); neuZeigen(); },
  ...Object.fromEntries(['login', 'register', 'secure', 'fremd', 'fremdNeu', 'fremdDa', 'fremdArt', 'logout', 'create', 'watch', 'join', 'seat', 'startOnline', 'leave', 'quit', 'askQuit', 'dissolve', 'takeover', 'kiPlatz'].map(k => [k, tableOps[k]])),
  sheet(name) { if (modal === 'setup') syncSetup(); SHEETS[name](); },
  player(pid) { if (!preview) openPlayer(+pid); },
  close() { if (draussen) { if (unter && clanFrom) backToSetup(); else zuSeite(unter ? seite : ''); } else if (g.phase === 'over' && !seen.over) openOver(); else hide(); },
  lore(a) { const [from, k] = a.split('.'); openClan(k, from); },
  metric(m) { metric = m; const y = $('panel').scrollTop; SHEETS.stats(); $('panel').scrollTop = y; },
  ruhm(ort) { if (ort === 'zurueck') zeigeHalle(); else openHalle(ort); }, rmonat(m) { filterHalle({ mon: m || null }); }, rlen(n) { filterHalle({ len: +n }); }, wer(i) { openWer(+i); },
  back() { hide(); },
  next() {
    if (modal === 'combatEnd') { seen.combat = g.combatLog.id; merkeTaten(neueTaten().filter(t => t.id === g.combatLog.id)); }
    else if (modal === 'sageEnd') seen.sage = g.sageLog.id;
    else if (modal === 'over') seen.over = true;
    const kampf = modal === 'combatEnd';
    hide(); if (kampf) fahrtEnde(); pending();
  },
  meldOrt: meldungen.zumOrt, meldWeg: meldungen.schliesse,
  dreh() { if (brett) brett.dreh(Math.PI / 3); },
  film: filmStart,
  flach() { setBrett(!brett); store.set('eiland.brett', brett ? null : 'flach'); render(); fit(); },
  zoom(d) { if (brett) return brett.zoom(+d > 0 ? 1.3 : 1 / 1.3); const b = svg.getBoundingClientRect(); zoomAt(+d > 0 ? 1.3 : 1 / 1.3, b.width / 2, b.height / 2); },
  fit, fitclose() { hide(); fit(); },
  form(f) {
    setup.form = E.FORMEN[f] ? f : 'insel'; gedrueckt('form', setup.form);
    $('formtext').textContent = E.FORMEN[setup.form].text;
    zeigeKurz();
    if (preview) { g = previewGame(); render(); fit(); demo(); }      // die Insel hinter dem Dialog zeigt die Wahl
  },
  sturm: waehleZiel,
  laenge(n) {
    setup.len = +n;
    gedrueckt('laenge', n);
    $('lentext').textContent = lenText(); zeigeKurz();
  },
  frist(s) { syncSetup(); setup.frist = +s; $('newbox').innerHTML = newTableHtml(); },
  count(n) { syncSetup(); setup.n = +n; dedupe(); openSetup(); },
  start: startGame, lehre, regel: openRegeln, kapitel: zeigeKapitel, meldenAn() { melden.an(); }, meldenAus() { melden.abschalten(); },
  ton: EilandTon.schalte,
  clan(a) { const [i, k] = a.split('.'); chooseClan(+i, k); },
  ki(a) { const [i, n] = a.split('.').map(Number); syncSetup(); setup.p[i].ki = n; const y = $('panel').scrollTop; openSetup(); $('panel').scrollTop = y; },
};
document.addEventListener('click', e => {
  const gl = e.target.closest('[data-gl]');
  if (gl) { glossTip(gl.dataset.gl, e.clientX, e.clientY, true); return; }
  if (e.target.closest('#tip') && !e.target.closest('[data-do]')) return;
  if (!e.target.closest('#map') && $('tip').classList.contains('gl')) { const nur = $('tip').classList.contains('fest') && e.target === $('sheet'); hideTip(); if (nur) return; }
  const el = e.target.closest('[data-do]');
  if (el) { if (el.disabled) return; const i = el.dataset.do.indexOf(':'), name = i < 0 ? el.dataset.do : el.dataset.do.slice(0, i); if (DO[name]) DO[name](i < 0 ? undefined : el.dataset.do.slice(i + 1)); return; }
  if (e.target === $('sheet') && !draussen && !MODALS.includes(modal)) DO.close();
});
document.addEventListener('change', e => {
  if (e.target.id === 'uon') { syncSetup(); $('newbox').innerHTML = newTableHtml(); $('uon').focus(); return; }
  if (e.target.id === 'xon') { syncSetup(); if (!setup.x && setup.n > 4) setup.n = 4; openSetup(); return; }
  const sc = /^sc(\d)$/.exec(e.target.id || '');
  if (sc) { e.target.blur(); tableOps.clan(e.target.value, +sc[1]); return; }
});
document.addEventListener('focusout', () => { if (net.stale) { net.stale = false; setTimeout(refreshSetup, 0); } });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && ['myname', 'mypw'].includes(e.target.id)) { e.preventDefault(); if (e.target.id === 'myname' && $('mypw')) $('mypw').focus(); else if (net.fremd) tableOps[net.fremd.da ? 'fremdDa' : 'fremdNeu'](); else if ($('myname')) tableOps.login(); else tableOps.secure(); return; } if (e.key === 'Escape' && !$('sheet').hidden && (draussen ? !/^(INPUT|SELECT)$/.test(e.target.tagName) || e.target.type === 'checkbox' : !MODALS.includes(modal))) DO.close(); });

// ---------- Start ----------
function start(data) {
  const ruf = (data && data.table) || melden.ausAdresse(), drin = warDrin();      // ruf: eine Nachricht führt direkt an den Tisch
  partien.umzug();
  store.set('eiland.table', null);      // lag früher für alle Tabs gemeinsam im Browser
  if (!drin && !ruf) tabStore.set('eiland.table', null);
  const code = ruf || tabStore.get('eiland.table');
  const s = (data && data.g && (data.g.v >= 1 && data.g.v <= 3) ? data.g : null) || (code ? null : partien.hole(null, drin));
  if (s) {
    zeigeStand(s);
    if (drin || (data && data.g)) { merkeOrt(); render(); fit(); pending(); }
    else { render(); zuSeite(''); }
  } else {
    g = previewGame(); preview = true;
    if (code && N.CODE.test(code)) { net.resume = code; tab = 'online'; }       // zurück an den Tisch, an dem dieser Tab zuletzt saß
    render(); if (net.resume) openSetup(); else zuSeite('');
  }
  ausAnmeldung(); if (net.ankunft) zuSeite(net.ankunft.wish ? 'online' : 'konto');
  requestAnimationFrame(() => { if (!view.user && !brett) fit(); });
}
setBrett(store.get('eiland.brett') !== 'flach');
EilandTon.start({ store, laeuft: () => (draussen ? seite === 'opt' : !preview), meins: isMine });
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => (net.code ? { table: net.code } : preview ? {} : { g }));
if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
window.__eiland = { get g() { return g; }, get brett() { return brett; }, get film() { return film; }, tap: tapHex, ort: feldOrt, run, E, net, mine };
})();
