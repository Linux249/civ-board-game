// ---------- Begriffe ----------
/* build.py setzt diese Datei in ui.js ein. Jeder Begriff mit eigenem Symbol steht genau einmal in GLOSS: Symbol, Name, Erklärung, Regelstelle.
   Ein Beobachter setzt im fertigen Text vor jedes Vorkommen das Symbol und macht Wort und Symbol antippbar. Die Texte selbst bleiben also reine Texte. */
const GLOSS = {
  marker: ['marker', 'Handelsmarker', 'Liegen auf Fokuskarten, höchstens drei je Karte. Beim Ausspielen zählt jeder +1.', 'karten.marker'],
  siedel: ['feld', 'Marker', 'Dein Zeichen auf einem Feld. Es gehört dann zu deinem Gebiet.', 'insel.gebiet'],
  kampf: ['kampf', 'Kampfwert', 'Wird im Angriff zum Würfelwurf addiert. Bei Gleichstand hält die Verteidigung.', 'kampf.ablauf'],
  schutz: ['schutz', 'Schutz', 'Wird in der Verteidigung zum Würfelwurf addiert. Er kommt vom Gelände, von Befestigungen und von Armeen.', 'kampf.schutz'],
  wuerfel: ['wuerfel', 'Würfel', 'Beide Seiten werfen im Kampf je einen Würfel und zählen ihren Wert dazu.', 'kampf.ablauf'],
  prod: ['prod', 'Produktion', 'Muss die Kosten eines Weltwunders erreichen: Platz der Karte, +1 je Handelsmarker, +2 je passendem Rohstoff.', 'stadt.wunder'],
  armee: ['armee', 'Armee', 'Zieht über Land und kämpft. Gibt ihrem Feld +2 Schutz.', 'neuland.armeen'],
  haendler: ['haendler', 'Händler', 'Zieht zu Freien Orten und fremden Städten und bringt von dort Handelsmarker mit. In Neuland lüftet er auch den Nebel.', 'karten.handel'],
  schritt: ['schritt', 'Weite', 'So viele Felder weit kommt eine Figur, oder so weit reicht eine Karte.', ''],
  bezirk: ['bezirk', 'Bezirk', 'Bringt an jedem Markttag Handelsmarker auf eine bestimmte Karte: 1 je passendem Feld, das eigene und die Nachbarfelder, höchstens 3.', 'neuland.bezirke'],
  stadt: ['stadt', 'Stadt', 'Mittelpunkt deines Gebiets. Darf nie neben einer anderen Stadt oder einem Freien Ort stehen.', 'stadt.gruenden'],
  haupt: ['p-cap', 'Hauptstadt', 'Hier beginnt dein Clan. Sie kann nicht erobert oder zerstört werden, verliert aber bei einer Niederlage Handelsmarker.', 'kampf.schutz'],
  erschl: ['erschl', 'Erschlossene Stadt', 'Auf allen Nachbarfeldern liegen deine Marker. Sie bringt am Markttag 1 Handelsmarker mehr.', 'stadt.erschlossen'],
  festung: ['p-fort', 'Festung', 'Liegt im Nebel verborgen. Nimmst du sie mit einer Armee ein, wird sie deine Stadt.', 'neuland.festungen'],
  wunder: ['wunder', 'Weltwunder', 'Steht in einer Stadt und wirkt dauerhaft. Jede Stadt trägt höchstens eines. Ausliegende werden alle 3 Runden 1 günstiger und gehen beim 2. Mal aus dem Spiel.', 'stadt.wunder'],
  nat: ['nat', 'Naturwunder', 'Ein besonderes Feld mit Schwierigkeit 5. Wer es hält, bekommt seinen Rohstoff in jedem Zug neu.', 'insel.rohstoffe'],
  ort: ['dorf', 'Freier Ort', 'Ein Händler bekommt hier 2 Handelsmarker und die Bündniskarte. Lässt sich auch erobern.', 'insel.orte'],
  fest: ['fest', 'Befestigung', 'Befestigte Marker haben +1 Schutz, schützen Nachbarn und halten Plünderer einmal auf.', 'stadt.befestigen'],
  nebel: ['nebel', 'Nebel', 'Unentdecktes Gebiet. Armeen und Händler lüften ihn mit ihrem letzten Schritt und bringen 1 Handelsmarker.', 'neuland.nebel'],
  barb: ['p-barb', 'Plünderer', 'Ziehen am Rundenende. Sie überrennen Marker, Händler und Städte.', 'insel.pluenderer'],
  scheibe: ['wissen', 'Wissensscheibe', 'Auf jedem dritten Feld steigt eine deiner Karten auf eine höhere Stufe.', 'karten.scheibe'],
  stufe: ['lv-2', 'Stufe', 'Fokuskarten steigen von Stufe I bis IV auf und bewirken dann mehr. Aufstiege bringt die Wissensscheibe.', 'karten.scheibe'],
  sieg: ['sieg', 'Siegkarte', 'Zeigt zwei Ziele, eines davon genügt. Wer am Rundenende genug Siegkarten erfüllt hat, gewinnt.', 'kurz.ziel'],
  buendnis: ['buendnis', 'Bündniskarte', 'Dauerhafter Vorteil aus einem Freien Ort.', 'insel.orte'],
  abkommen: ['buendnis', 'Handelsabkommen', 'Entsteht, wenn dein Händler eine fremde Stadt besucht. Bringt am Markttag 1 Handelsmarker, bis einer von euch angreift.', 'karten.handel'],
  regierung: ['krone', 'Regierungsform', 'Lässt eine deiner Fokuskarten einen Platz stärker wirken.', 'neuland.regierung'],
  ev_zug: ['p-barb', 'Plünderer ziehen', 'Ereignis am Rundenende: Alle Plünderer ziehen ein Feld in eine gewürfelte Richtung und überrennen Unbefestigtes.', 'insel.pluenderer'],
  ev_markt: ['marker', 'Markttag', 'Ereignis am Rundenende: Jeder Clan bekommt 1 Handelsmarker, dazu weitere durch erschlossene Städte, Handelsabkommen und Bezirke.', 'runde.markt'],
  ev_rueck: ['p-camp', 'Plünderer kehren zurück', 'Ereignis am Rundenende: Vertriebene Plünderer tauchen in ihren Lagern wieder auf.', 'runde.rueck'],
  ev_regierung: ['krone', 'Regierungswechsel', 'Ereignis am Rundenende: Jeder Clan darf eine Regierungsform ausrufen. Ihre Karte wirkt dann einen Platz stärker.', 'neuland.regierung'],
  vulkan: ['v-vulkan', 'Vulkan', 'Bricht alle 3 Runden aus. Welche Felder er trifft, glüht eine Runde vorher. Gibt es nur in „Der Vulkan erwacht“.', 'arten.vulkan'],
  lava: ['v-lava', 'Lava', 'Vernichtet Marker und Bezirk auf einem Feld und sperrt es bis zum nächsten Ausbruch. Städte trifft sie nie.', 'arten.vulkan'],
  asche: ['v-asche', 'Fruchtbare Asche', `Bleibt zurück, wenn Lava erkaltet. Wer das Feld als Erster nimmt, bekommt ${E.ASCHE} Handelsmarker.`, 'arten.vulkan'],
  bruch: ['v-bruch', 'Bruchstück', 'Teil der versunkenen Krone. Eine Armee oder ein Händler trägt es in die eigene Hauptstadt. Wer genug davon hat, gewinnt.', 'arten.krone'],
  rohstoff: ['r-bernstein', 'Rohstoff', 'Zählt +2 Produktion für ein passendes Weltwunder.', 'insel.rohstoffe'],
  ...Object.fromEntries(Object.entries(E.RES).map(([r, R]) => [r, ['r-' + r, R.name, `Rohstoff. Zählt +2 Produktion für Weltwunder der Art ${tn(R.cat)}.`, 'insel.rohstoffe']])),
  kultur: ['i-kultur', 'Kultur', 'Fokuskarte. Legt Marker auf freie Felder und vergrößert so dein Gebiet.', 'karten.kultur'],
  wissen: ['i-wissen', 'Wissen', 'Fokuskarte. Rückt auf der Wissensscheibe vor und macht so deine Karten besser.', 'karten.wissen'],
  handel: ['i-handel', 'Handel', 'Fokuskarte. Schickt Händler los, die Handelsmarker und Bündnisse bringen.', 'karten.handel'],
  bau: ['i-bau', 'Handwerk', 'Fokuskarte. Gründet eine Stadt oder baut ein Weltwunder.', 'karten.bau'],
  wehr: ['i-wehr', 'Wehr', 'Fokuskarte. Greift an oder befestigt deine Marker. In Neuland bewegt sie Armeen.', 'karten.wehr'],
  land: ['i-land', 'Landbau', 'Fokuskarte in Neuland. Legt Bezirke an oder befestigt deine Marker.', 'karten.land'],
  ...Object.fromEntries(['weide', 'wald', 'huegel', 'berg'].map(t => ['t_' + t, ['t-' + t, E.TERRAIN[t].name, `Gelände mit Schwierigkeit ${E.TERRAIN[t].d}. Eine Karte erreicht es ab Platz ${E.TERRAIN[t].d}. Im Kampf gibt es ${E.TERRAIN[t].d} Schutz.`, 'insel.gelaende']])),
};
const glossIcon = id => { const s = GLOSS[id][0]; return s[0] === 't' && s[1] === '-' ? hexIcon(s.slice(2)) : v(s); };
// Reihenfolge zählt: Das Längere steht vor dem, was darin steckt.
const KW = [['marker', 'Handelsmarkern?'], ['abkommen', 'Handelsabkommens?'], ['wunder', 'Weltwundern?s?'], ['nat', 'Naturwundern?s?'], ['scheibe', 'Wissensscheibe'], ['buendnis', 'Bündniskarten?'], ['ort', 'Freie[rn]? Orte?n?s?'],
  ['ev_markt', 'Markttage?n?s?'], ['ev_regierung', 'Regierungswechsels?'], ['regierung', 'Regierungsform(?:en)?'], ['barb', 'Plünderern?'], ['kampf', 'Kampfwerte?s?'], ['schutz', 'Schutz'], ['wuerfel', 'Würfeln?'], ['prod', 'Produktion'],
  ['armee', 'Armeen?'], ['haendler', 'Händlern?s?'], ['bezirk', 'Bezirk(?:en|es|e|s)?'], ['festung', 'Festung(?:en)?'], ['fest', '[Bb]efestig(?:en|ter?|t|ung|ungen)'], ['nebel', 'Nebels?'], ['vulkan', 'Vulkans?'], ['asche', '(?:[Ff]ruchtbare[rn]? )?Asche'], ['lava', 'Lava'], ['bruch', 'Bruchstück(?:en?|s)?'], ['rohstoff', 'Rohstoffe?n?s?'],
  ['erschl', '[Ee]rschlossene[nr]? (?:Stadt|Städten?)'], ['haupt', 'Hauptst(?:adt|ädten?)'], ['stadt', 'Stadt|Städten?'], ['siedel', 'Markern?s?'], ['sieg', 'Siegkarten?'], ['stufe', 'Stufe (?:IV|III|II|I)'],
  ...Object.keys(E.RES).map(r => [r, E.RES[r].name]), ['kultur', 'Kultur'], ['wissen', 'Wissen'], ['handel', '(?<!(?:[Dd]em|[Dd]er|[Dd]en) )Handel'], ['bau', 'Hand\u00AD?werk'], ['wehr', 'Wehr'], ['land', 'Land\u00AD?bau'],
  ['t_weide', 'Weide'], ['t_wald', 'Wald'], ['t_huegel', 'Hügel'], ['t_berg', 'Gebirge']];
const KW_RE = new RegExp('(?<![\\p{L}\\u00AD-])(?:' + KW.map(k => `(${k[1]})`).join('|') + ')(?![\\p{L}\\u00AD-])', 'gu');
/** Welcher Begriff zu einem Symbol gehört, damit auch ein Symbol ohne Wort sich erklärt. */
const SYMBOL_GL = {};
for (const [k, d] of Object.entries(GLOSS)) { const h = '#' + (/^[a-z]+-/.test(d[0]) ? '' : 'v-') + d[0]; if (!SYMBOL_GL[h]) SYMBOL_GL[h] = k; }
for (const n of [1, 3, 4]) SYMBOL_GL['#lv-' + n] = 'stufe';
const symbolVon = s => { const u = s.querySelector('use'), h = u && u.getAttribute('href') || ''; return SYMBOL_GL[h] || (/^#t-/.test(h) && GLOSS['t_' + h.slice(3)] ? 't_' + h.slice(3) : ''); };
// Hier bleibt der Text, wie er ist: Knöpfe, Eingaben, Namen, Überschriften mit eigenem Bild und erzählte Geschichten
const KW_NIE = 'button,select,textarea,input,.rb h3,label.fld,nav,svg,h2,q,#kurz,.kw,.fc,.pg,.snm,.pn,.tag,.stext,.szuvor,.schap,.clore>div>p:not(.cbonus),.who,.rib,.mit';
const KW_OHNE = '.rtab,.rev,.legend,.rechn,.rplatz,.dgd';      // Tabellen und Bildreihen, in denen das Symbol schon steht
const KW_ENG = '.log,.pc,.mw small,.rtab,.num,#tip,#toast', KW_ZAHL = /^(?:marker|prod|kampf|schutz|bernstein|perlen|salz|eisen)$/;      // hier reicht hinter einer Zahl das Symbol
const KW_TEIL = 'tr,li,p,h3,h4,label,.an,.gn,.fr,.mw,.num,.ef1,.fx,small,div';
function begriffe(wurzel) {
  if (wurzel.nodeType === 3 ? !wurzel.parentElement : wurzel.nodeType !== 1) return;
  const still = !!(wurzel.closest || (() => wurzel.parentElement.closest('#tip,#toast'))).call(wurzel, '#tip,#toast'), texte = [];
  if (wurzel.nodeType === 3) texte.push(wurzel);
  else {
    const w = document.createTreeWalker(wurzel, NodeFilter.SHOW_TEXT); while (w.nextNode()) texte.push(w.currentNode);
    if (!still) for (const s of [...(wurzel.matches('svg.v,svg.lv,svg.hexi') ? [wurzel] : []), ...wurzel.querySelectorAll('svg.v,svg.lv,svg.hexi')]) if (!s.closest('button,[data-gl],.fc')) { const id = symbolVon(s); if (id) s.dataset.gl = id; }
  }
  for (const n of texte) {
    const el = n.parentElement, t = n.data; KW_RE.lastIndex = 0;
    if (!el || !KW_RE.test(t) || el.closest(KW_NIE)) continue;
    const teil = el.closest(KW_TEIL), da = new Set(teil ? [...teil.querySelectorAll('svg')].filter(s => !s.closest('.kw')).map(symbolVon) : []), tief = el.closest('[data-gl]'), ohne = el.closest(KW_OHNE), eng = el.closest(KW_ENG), f = document.createDocumentFragment();
    let ab = 0; KW_RE.lastIndex = 0;
    for (const m of t.matchAll(KW_RE)) {
      const id = KW[m.slice(1).findIndex(x => x !== undefined)][0], s = document.createElement('span'), nackt = ohne || da.has(id) || (da.size && [...da].some(x => x && GLOSS[x][0] === GLOSS[id][0]));
      if (nackt && (tief || still)) continue;
      s.className = 'kw' + (still || tief ? ' still' : ''); if (!still && !tief) s.dataset.gl = id;
      const davor = t.slice(ab, m.index), zahl = (/(?:^|\s)([+−–]?\d+\s)$/.exec(davor) || [, ''])[1], kurz = !nackt && eng && zahl && KW_ZAHL.test(id);
      if (nackt) s.textContent = m[0];
      else s.innerHTML = (id === 'stufe' ? stufe(E.ROMAN.indexOf(m[0].slice(6))) : glossIcon(id)) + (kurz ? `<span class="vh">${m[0]}</span>` : m[0]);
      if (kurz) s.classList.add('kurz');
      f.append(davor.slice(0, davor.length - zahl.length));
      if (zahl) { const z = document.createElement('span'); z.className = 'kwz'; z.append(zahl, s); f.append(z); } else f.append(s);      // Zahl und Begriff bleiben in einer Zeile
      ab = m.index + m[0].length;
    }
    if (ab) { f.append(t.slice(ab)); n.replaceWith(f); }
  }
}
const kwWache = new MutationObserver(l => { for (const m of l) for (const n of m.addedNodes) if (n.isConnected) begriffe(n); kwWache.takeRecords(); });
for (const id of ['panel', 'coach', 'prompt', 'tip', 'toast']) kwWache.observe($(id), { childList: true, subtree: true });

/** Die Erklärung zu einem Begriff. fest: angetippt, bleibt also stehen und führt weiter in die Regeln. */
function glossTip(id, x, y, fest) {
  const d = GLOSS[id], t = $('tip'); if (!d) return;
  const regel = fest && d[3] && ($('rsuche') ? true : !draussen && !preview && !modal);
  hoverK = null; t.className = fest ? 'gl fest' : 'gl';
  t.innerHTML = `<b>${glossIcon(id)}${d[1]}</b><p>${d[2]}</p>${regel ? `<button data-do="regel:${d[3]}">${icon('u-buch')}In den Regeln nachlesen</button>` : ''}`;
  t.hidden = false; placeTip(x, y);
}
document.addEventListener('scroll', () => { if (!$('tip').hidden && $('tip').classList.contains('gl')) hideTip(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('tip').hidden && $('tip').classList.contains('fest')) { e.stopPropagation(); hideTip(); } }, true);
