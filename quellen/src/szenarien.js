// ---------- Szenarien ----------
/* build.py setzt diese Datei in ui.js ein. Auswahl vor der Partie, Ziel und Stand der Szenarien „Der Vulkan erwacht“ (g.vulkan) und „Die versunkene Krone“ (g.krone).
   Die gemeinsame Partie (g.sturm) hat ihre Dialoge in ui.js. */
/** Wahl im Startdialog: [Schlüssel, Name, Text, Symbol]. Die Stelle in der Liste steht im Knopf „sturm:<Stelle>“. */
const ZIEL = [
  ['', 'Wettstreit', 'Wer zuerst genug Siegkarten erfüllt, gewinnt.', 'v-sieg'],
  ['sturm', 'Gemeinsam', 'Alle Clans zusammen gegen die Plünderer. Zerstört ihre Lager, bevor die Insel verwüstet ist.', 'p-camp'],
  ['vulkan', E.SZENEN.vulkan.name, 'In der Mitte der Insel steht ein Vulkan. Alle 3 Runden begräbt Lava einige Felder. Es gewinnen weiter die Siegkarten.', 'v-vulkan'],
  ['krone', E.SZENEN.krone.name, 'Im Nebel liegen Bruchstücke einer Krone. Wer genug davon in seine Hauptstadt bringt, gewinnt. Immer mit Neuland.', 'v-bruch'],
];
const zielWahl = () => (setup.sturm ? 'sturm' : setup.szene || '');
const zielHtml = () => `<h3>Worum geht es?</h3><div class="ziele" role="group" aria-label="Szenario">${ZIEL.map(([z, n, t, ic], i) => `<button data-do="sturm:${i}" aria-pressed="${zielWahl() === z}">${icon(ic)}<span><b>${n}</b><small>${t}</small></span></button>`).join('')}</div>`;
/** Name des Szenarios für Listen und Sätze; o: Spielstand, Tisch oder Eintrag mit sturm und szene. */
const szenenName = o => (o.sturm ? 'Gemeinsam gegen die Plünderer' : E.SZENEN[o.szene] ? E.SZENEN[o.szene].name : 'Wettstreit');
const szenenTag = o => (o.sturm ? `<span class="tag">${icon('p-camp')}Gemeinsam</span>` : E.SZENEN[o.szene] ? `<span class="tag">${icon(ZIEL.find(z => z[0] === o.szene)[3])}${E.SZENEN[o.szene].name}</span>` : '');
const LEN_STURM = { 1: 'Weniger Lager, etwa 10 Runden.', 2: 'Etwa 13 Runden.', 3: 'Mehr Lager, etwa 17 Runden.' };
const LEN_TEXT = { 1: 'Leichtere Ziele, etwa 8 Runden.', 2: 'Etwa 14 Runden.', 3: 'Schwerere Ziele, etwa 23 Runden.' };      // Mittelwerte aus Partien mit drei KI-Clans
const LEN_KRONE = { 1: '2 Bruchstücke, etwa 8 Runden.', 2: '3 Bruchstücke, etwa 20 Runden.', 3: '4 Bruchstücke, etwa 32 Runden.' };
const lenText = () => ({ sturm: LEN_STURM, krone: LEN_KRONE }[zielWahl()] || LEN_TEXT)[setup.len];
/** Wählt das Szenario an Stelle i. Die Krone braucht Neuland, der Haken lässt sich dann nicht lösen. */
function waehleZiel(i) {
  const [z] = ZIEL[i] || ZIEL[0], vorher = setup.szene, x = setup.x; syncSetup();
  setup.sturm = z === 'sturm'; setup.szene = E.SZENEN[z] ? z : null; if (z === 'krone') setup.x = true;
  if (setup.x !== x || (z === 'krone') !== (vorher === 'krone')) { const p = $('panel'), y = p.scrollTop; openSetup(); p.scrollTop = y; }      // Neuland ändert auch Clans und Plätze
  gedrueckt('sturm', i); $('lentext').textContent = lenText(); zeigeKurz();
  if (preview && vorher !== setup.szene) { g = previewGame(); render(); fit(); demo(); }
}

// ---------- Stand ----------
/** Wie nah ein Clan am Sieg ist: Bruchstücke zu Hause oder erfüllte Siegkarten. */
const punkte = p => (g.krone ? E.crownHome(g, p.id) : p.done.filter(Boolean).length);
const noetig = () => (g.krone ? g.krone.ziel : g.need || 3);
const punktWort = () => (g.krone ? 'Bruchstücke' : 'Siegkarten');
const glueht = k => !!g.vulkan && g.vulkan.ziele.includes(k);
const traegt = (pid, art, i) => !!E.crownLoad(g, pid, art, i);
/** Wann der Vulkan das nächste Mal ausbricht, in Worten. */
const ausbruchText = () => (E.nextEruption(g) === g.round ? 'am Ende dieser Runde' : `am Ende von Runde ${E.nextEruption(g)}`);
/** Kleine Anzeige neben dem Ereignis der Runde. */
const vulkanUhr = () => (g.vulkan ? `<i class="nx vk${g.vulkan.ziele.length ? ' heiss' : ''}">${icon('v-vulkan')}Ausbruch ${E.nextEruption(g) === g.round ? 'jetzt' : `Runde ${E.nextEruption(g)}`}</i>` : '');
/** Kasten für Spielstand und Siegkarten. */
function vulkanKasten() {
  if (!g.vulkan) return '';
  const n = g.vulkan.ziele.length, kalt = Object.values(g.hex).filter(h => h.lava).length;
  return `<div class="vkasten${n ? ' heiss' : ''}">${v('v-vulkan')}<div><b>Der nächste Ausbruch kommt ${ausbruchText()}.</b><p>${n ? `${plural(n, 'Feld glüht', 'Felder glühen')} schon. Dort schlägt die Lava ein.` : `Welche Felder er trifft, siehst du eine Runde vorher.`}${kalt ? ` ${plural(kalt, 'Feld liegt', 'Felder liegen')} unter Lava und ${kalt === 1 ? 'wird' : 'werden'} dann zu fruchtbarer Asche.` : ''}</p></div></div>`;
}
/** Wo die Bruchstücke gerade sind, soweit man es wissen kann. */
function kronenOrte() {
  const T = g.krone.teile, frei = T.filter(t => t.heim == null && !t.tr), offen = frei.filter(t => !g.hex[t.k].fog), z = [];
  for (const t of T) if (t.tr) z.push({ k: t.k, w: crestOf(t.tr[0], 'sm'), a: pname(t.tr[0]), b: t.tr[1] === 'arm' ? 'Eine Armee trägt es' : 'Ein Händler trägt es' });
  for (const t of offen) z.push({ k: t.k, w: v('v-bruch'), a: 'Liegt offen', b: `auf ${E.TERRAIN[g.hex[t.k].t].name}` });
  return `<h3>Wo sind die Bruchstücke?</h3><div class="lqs">${z.map(o => `<button data-do="zeig:${o.k}" title="Auf der Karte zeigen" class="lq">${o.w}<span><b>${o.a}</b><small>${o.b}</small></span><em></em>${v('u-auge')}</button>`).join('')}<div class="lq">${v('nebel')}<span><b>Im Nebel</b><small>${frei.length - offen.length ? `${frei.length - offen.length} sind noch nicht gefunden` : 'Alle sind gefunden'}</small></span></div></div>`;
}
function openKrone() {
  const Z = g.krone.ziel;
  show(head('Die versunkene Krone', `Wer zuerst ${Z} Bruchstücke in seiner Hauptstadt hat, gewinnt sofort.`, 'v-bruch')
    + `<div class="pc vc sturm"><div class="in"><div class="goal">${v('v-bruch')}<span>Bruchstücke zu Hause</span><div class="bars">${g.players.map(p => `<div class="bar" style="--c:${col(p.id)};--w:${Math.min(100, Math.round(punkte(p) / Z * 100))}%" title="${pname(p.id)}"><i></i><b>${punkte(p)}/${Z}</b></div>`).join('')}</div></div></div></div><div class="minis" style="margin-top:10px">${g.players.map(p => who(p.id)).join('')}</div>${kronenOrte()}
<h3>So geht es</h3><ul class="tipps"><li><b>Finden:</b> Lüfte mit Armeen und Händlern den Nebel. Ein gefundenes Bruchstück schwebt über seinem Feld.</li><li><b>Holen:</b> Zieh eine Armee oder einen Händler auf das Feld. Jede Figur trägt ein Bruchstück.</li><li><b>Heimbringen:</b> Zieh die Figur in deine Hauptstadt.</li></ul>
<h3>So nimmst du anderen eines ab</h3><ul class="tipps"><li>Zieh mit einer Armee auf das Feld eines Händlers, der eines trägt. Er verliert es ohne Kampf.</li><li>Schlag eine Armee, die eines trägt. Das Bruchstück bleibt liegen, bis es jemand aufhebt.</li><li>Plündere mit einer Armee ohne Last eine Hauptstadt. Sie nimmt ein Bruchstück mit.</li></ul>
<p class="note">Die Siegkarten zählen in dieser Partie nicht.</p>`, null, 'wide');
}
function openVulkan() {
  show(head('Der Vulkan erwacht', 'Ihr spielt wie gewohnt um die Siegkarten, aber die Insel verändert sich.', 'v-vulkan') + `${vulkanKasten()}
<h3>So bricht er aus</h3><ul class="tipps"><li><b>Vorwarnung:</b> Eine Runde vorher glühen die Felder, die es trifft.</li><li><b>Lava:</b> Marker und Bezirke darauf sind weg. Händler und Armeen kehren ins Lager zurück, auch Plünderer verschwinden.</li><li><b>Gesperrt:</b> Bis zum nächsten Ausbruch kann niemand das Feld betreten.</li><li><b>Asche:</b> Danach ist der Boden fruchtbar. Wer das Feld als Erster nimmt, bekommt ${E.ASCHE} Handelsmarker.</li></ul>
<h3>Was sicher ist</h3><ul class="tipps"><li>Städte, Freie Orte, Festungen und Naturwunder trifft die Lava nie.</li><li>Eine Stadt, die du rechtzeitig auf ein glühendes Feld baust, rettet es.</li><li>Jeder Ausbruch kann weiter reichen als der vorige.</li></ul>`);
}
/** Zeilen für die Feldinfo. row(Symbol, Name, Wert, Erklärung) */
function szenenZeilen(k, row) {
  const h = g.hex[k], V = g.vulkan;
  if (V && V.k === k) row('v-vulkan', 'Nächster Ausbruch', `Runde ${E.nextEruption(g)}`, 'Den Vulkan selbst kann niemand betreten oder besiedeln.');
  else if (h.lava) row('v-lava', 'Gesperrt', `bis Runde ${E.nextEruption(g)}`, 'Niemand kann das Feld betreten. Beim nächsten Ausbruch wird es zu fruchtbarer Asche.');
  if (glueht(k)) row('v-lava', 'Hier schlägt Lava ein', 'nach dieser Runde', 'Marker, Bezirk und Rohstoff gehen verloren, Figuren kehren ins Lager zurück. Eine Stadt bleibt verschont.');
  if (h.asche) row('v-asche', 'Fruchtbare Asche', `+${E.ASCHE}`, `Wer das Feld als Erster nimmt, bekommt ${E.ASCHE} Handelsmarker.`);
  const n = E.crownAt(g, k).length; if (n) row('v-bruch', 'Bruchstück der Krone', n > 1 ? n : '', 'Zieh eine Armee oder einen Händler hierher und bring es in deine Hauptstadt.');
  if (g.krone && h.city && h.city.cap) row('v-bruch', 'Bruchstücke zu Hause', `${E.crownHome(g, h.city.o)}/${g.krone.ziel}`, 'Eine fremde Armee kann hier ein Bruchstück rauben.');
}
