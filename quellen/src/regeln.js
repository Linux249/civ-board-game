// ---------- Regeln ----------
/* build.py setzt diese Datei in ui.js ein, sie benutzt also dessen Helfer.
   Jeder Abschnitt: [Kapitel, Schlüssel, Überschrift, Inhalt]. Zahlen kommen, wo es geht, aus der Engine. Die Suche geht über alle Kapitel. */
const KAPITEL = {
  kurz: ['Auf einen Blick', 'v-krone'], karten: ['Fokuskarten', 'i-kultur'], insel: ['Insel', 'v-feld'], stadt: ['Städte, Wunder', 'v-stadt'], kampf: ['Kampf', 'v-kampf'],
  runde: ['Rundenende', 'u-uhr'], sieg: ['Siegkarten', 'v-sieg'], neuland: ['Neuland', 'v-nebel'], arten: ['Spielarten', 'v-wuerfel'], online: ['Online', 'v-buendnis'], begriffe: ['Begriffe', 'u-log'],
};
let regelKap = 'kurz';
/** Stufentabelle einer Fokuskarte: Spalten als [Überschrift, Wert]. */
const STUFEN = {
  kultur: [['Marker', c => c.n], ['Gelände', c => (c.ease ? '1 Stufe leichter' : 'wie der Platz')]],
  wissen: [['Felder', c => (c.bonus ? `Platz +${c.bonus}` : 'Platz')]],
  handel: [['Händler', c => c.n], ['Weite', c => c.move], ['Wasser', c => (c.water ? 'ja' : 'nein')]],
  bau: [['Weite bis zur Stadt', c => c.range], ['Produktion', c => (c.bonus ? `Platz +${c.bonus}` : 'Platz')]],
  wehr: [['Angriffe', c => c.attacks], ['Weite', c => c.range], ['Kampfwert', c => (c.bonus ? `Platz +${c.bonus}` : 'Platz')], ['Befestigen', c => (c.reinforce ? `Platz +${c.reinforce}` : 'Platz')]],
  armee: [['Armeen', c => c.armies], ['Schritte', () => 'Platz'], ['Kampfwert', c => (c.bonus ? `Platz +${c.bonus}` : 'Platz')]],
  land: [['Bezirke', c => c.n], ['Befestigen', c => (c.reinforce ? `Platz +${c.reinforce}` : 'Platz')]],
};
const stufenTabelle = (t, als = t) => `<div class="tw"><table class="rtab"><thead><tr><th scope="col">Stufe</th>${STUFEN[als].map(s => `<th scope="col">${s[0]}</th>`).join('')}</tr></thead><tbody>${E.CARDS[t].map((c, i) => `<tr><th scope="row">${stufe(i + 1)}<span>${c.name}</span></th>${STUFEN[als].map(s => `<td>${s[1](c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const regelKarte = (t, text, als) => `<div class="rkarte"><span class="art"><svg viewBox="0 0 120 80" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><use href="#a-${t}"/></svg></span><div>${text}</div></div>${stufenTabelle(t, als)}`;
const platzLeiste = () => `<div class="rplatz">${E.SLOT_TERRAIN.map((t, i) => `<div>${`<b>${i + 1}</b>`}${hexIcon(t)}<span>${E.TERRAIN[t].name}</span></div>`).join('')}</div>`;
const ereignisse = o => `<ol class="rev">${E.events(o).map(e => `<li>${icon(EV_ICON[e])}<span>${E.EVENT_NAME[e]}</span></li>`).join('')}</ol>`;
const ul = l => `<ul>${l.map(x => `<li>${x}</li>`).join('')}</ul>`, pp = (...l) => l.map(x => `<p>${x}</p>`).join('');
const bild = (ic, titel, text) => `<div>${v(ic)}<span><b>${titel}</b>${text}</span></div>`;

function regelListe() {
  const D = E.TERRAIN;
  return [
    ['kurz', 'ziel', 'Das Ziel', pp('Auf dem Tisch liegen Siegkarten mit je zwei Zielen. Hast du auf genug Karten ein Ziel erfüllt, gewinnst du am Ende der Runde.') + `<div class="rzwei"><div><b>3 von 3</b>Karten im Grundspiel</div><div><b>4 von 5</b>Karten mit Neuland</div></div>`],
    ['kurz', 'zug', 'Dein Zug', `<ol class="rschritt"><li><b>Karte ziehen</b>Zieh eine Fokuskarte auf die Insel, am besten gleich auf ein leuchtendes Feld. Antippen zeigt vorher, was sie kann.</li><li><b>Ausführen</b>Tippe die markierten Felder an, bis alles erledigt ist.</li><li><b>Zug beenden</b>Die gespielte Karte wandert ganz nach links. Die anderen rücken nach rechts und werden stärker.</li></ol>`],
    ['kurz', 'platz', 'Der Platz ist die Stärke', pp('Die Zahl über einer Karte ist ihr Platz. Er bestimmt, wie viel sie bewirkt und welches Gelände sie höchstens erreicht.') + platzLeiste() + pp('Eine Karte auf Platz 3 erreicht also Weide, Felder und Wald.')],
    ['kurz', 'fuenf', 'Was die Karten tun', `<div class="legend">${bild('i-kultur', 'Kultur', 'vergrößert dein Gebiet.')}${bild('i-wissen', 'Wissen', 'macht deine Karten besser.')}${bild('i-handel', 'Handel', 'bringt Handelsmarker und Bündnisse.')}${bild('i-bau', 'Handwerk', 'baut Städte und Weltwunder.')}${bild('i-wehr', 'Wehr', 'greift an oder befestigt.')}${bild('i-land', 'Landbau', 'legt Bezirke an, nur in Neuland.')}</div>`],
    ['kurz', 'rund', 'Nach jeder Runde', pp('Haben alle gezogen, werden zuerst die Siegkarten geprüft. Gewinnt niemand, folgt ein Ereignis: Die Plünderer ziehen, oder ein Markttag bringt Handelsmarker. Welches kommt, steht oben links über der Insel.')],
    ['kurz', 'tipps', 'Fünf Tipps für den Anfang', ul(['Lass starke Karten nach rechts reifen und spiele sie dort.', 'Gründe früh eine zweite Stadt. Rund um sie findest du neue freie Felder.', 'Nimm Rohstoffe mit. Jeder spart dir 2 Produktion bei einem Weltwunder.', 'Leg Handelsmarker auf die Karte, die du als Nächstes brauchst.', 'Schau in jeder Runde auf die Siegkarten. Arbeite an den Zielen, denen du schon nah bist.'])],

    ['karten', 'kultur', 'Kultur', regelKarte('kultur', pp('Legt Marker auf freie Felder neben deinen Städten oder Markern. Das Feld gehört dann dir. Liegt dort ein Rohstoff, kommt er in deinen Vorrat.'))],
    ['karten', 'wissen', 'Wissen', regelKarte('wissen', pp('Rückt auf der Wissensscheibe vor. Auf den markierten Feldern steigt eine Karte deiner Wahl auf eine höhere Stufe.'))],
    ['karten', 'handel', 'Handel', regelKarte('handel', pp('Schickt Händler los. Sie starten in der Hauptstadt oder in einer erschlossenen Stadt und dürfen unterwegs stehen bleiben.')) + ul(['<b>Freier Ort:</b> 2 Handelsmarker auf seine Karte und beim ersten Mal die Bündniskarte.', '<b>Fremde Stadt:</b> 2 Handelsmarker nach Wahl und ein Handelsabkommen, das am Markttag 1 mehr bringt.', 'Nach dem Handel kehrt der Händler ins Lager zurück.'])],
    ['karten', 'bau', 'Handwerk', regelKarte('bau', pp('Gründet eine Stadt oder baut ein Weltwunder, nie beides in einem Zug.'))],
    ['karten', 'wehr', 'Wehr im Grundspiel', regelKarte('wehr', pp('Greift Ziele in der Nähe deines Gebiets an oder befestigt eigene Marker. In Neuland bewegt sie stattdessen Armeen.'))],
    ['karten', 'land', 'Landbau, nur in Neuland', regelKarte('land', pp('Legt Bezirke neben deinen Städten an oder befestigt eigene Marker. Auf Stufe IV zahlen neue Bezirke sofort einmal aus.'))],
    ['karten', 'marker', 'Handelsmarker', pp('Sie liegen auf deinen Fokuskarten, höchstens drei je Karte. Spielst du die Karte, darfst du sie abgeben. Jeder zählt +1:') + ul(['<b>Kultur:</b> 1 Marker mehr legen', '<b>Wissen:</b> 1 Feld weiter vorrücken', '<b>Handel:</b> 1 Feld weiter ziehen', '<b>Handwerk:</b> 1 Produktion mehr, nur für Weltwunder', '<b>Wehr:</b> 1 Kampfwert mehr nach dem Wurf, auch in der Verteidigung, oder 1 Befestigung mehr', '<b>Landbau:</b> 1 Befestigung mehr'])],
    ['karten', 'scheibe', 'Wissensscheibe', `<div class="track" role="img" aria-label="Aufstieg auf Stufe II auf Feld 3, 6 und 9, auf Stufe III auf 12, 15 und 18, auf Stufe IV auf 21 und 24">${Array.from({ length: 24 }, (_, i) => `<i class="${E.TECH[i + 1] ? 'th' : ''}">${E.TECH[i + 1] ? stufe(E.TECH[i + 1]) : i + 1}</i>`).join('')}</div>` + pp(`Jedes Wappen hebt eine Karte auf diese Stufe. Du darfst dabei Stufen überspringen. Nach Feld 24 geht es bei Feld ${E.TECH_LOOP} weiter. Kann keine Karte mehr steigen, bekommst du 1 Handelsmarker.`)],

    ['insel', 'gelaende', 'Gelände', `<div class="rplatz">${E.SLOT_TERRAIN.map(t => `<div><b>${D[t].d}</b>${hexIcon(t)}<span>${D[t].name}</span></div>`).join('')}</div>` + pp('Die Zahl ist die Schwierigkeit. Eine Karte erreicht ein Feld, wenn ihr Platz mindestens so hoch ist. Naturwunder zählen 5, Freie Orte 1. Wasser kann niemand besiedeln.')],
    ['insel', 'gebiet', 'Dein Gebiet', pp('Dazu gehören deine Städte, deine Marker und Freie Orte, die du erobert hast. Neue Marker müssen daran angrenzen. Plünderer und fremde Armeen blockieren ein Feld.')],
    ['insel', 'rohstoffe', 'Rohstoffe', `<div class="legend">${Object.keys(E.RES).map(r => bild('r-' + r, E.RES[r].name, `+2 Produktion für Weltwunder der Art ${tn(E.RES[r].cat)}.`)).join('')}</div>` + pp('Ein Rohstoff vom Feld ist nach dem Einsetzen verbraucht. Hältst du ein Naturwunder, liefert es seinen Rohstoff in jedem Zug neu.')],
    ['insel', 'orte', 'Freie Orte', pp('Händler bekommen hier Handelsmarker und eine Bündniskarte mit dauerhaftem Vorteil. Du kannst den Ort auch erobern: Dann behältst du die Karte, die anderen verlieren sie, und niemand handelt dort mehr.') + `<div class="legend">${E.TOWNS.filter((t, i, a) => a.findIndex(x => x.text === t.text) === i).map(t => bild('i-' + t.type, t.name, t.text)).join('')}</div>`],
    ['insel', 'pluenderer', 'Plünderer', pp('Sie ziehen, wenn das Ereignis kommt, jedes Mal ein Feld in eine gewürfelte Richtung. Was sie treffen:') + ul(['<b>Marker und Händler</b> werden überrannt.', '<b>Städte</b> werden zerstört, samt Weltwunder.', '<b>Befestigte Marker</b> halten einmal stand und verlieren dabei die Befestigung.', '<b>Hauptstädte</b> bleiben stehen, verlieren aber bis zu 2 Handelsmarker.', '<b>Freie Orte, Festungen, Wasser und Felder mit Armeen</b> betreten sie nicht.'])],

    ['stadt', 'gruenden', 'Eine Stadt gründen', ul(['Das Gelände darf höchstens so schwierig sein wie der Platz der Karte.', 'Sie liegt höchstens so weit von deinem Gebiet, wie die Stufe erlaubt, oder dort, wo dein Händler steht.', 'Das Feld ist frei oder trägt deinen eigenen Marker.', 'Direkt daneben liegt keine andere Stadt, kein Freier Ort und keine Festung.', `Jeder Clan hat höchstens ${E.MAX_CITIES} Städte.`])],
    ['stadt', 'erschlossen', 'Erschlossene Städte', pp('Eine Stadt ist erschlossen, wenn auf allen Nachbarfeldern deine Marker liegen. Wasser, Nebel, Städte und Orte zählen nicht mit. Sie bringt am Markttag 1 Handelsmarker mehr, und Händler können dort starten.')],
    ['stadt', 'wunder', 'Ein Weltwunder bauen', pp('Deine Produktion muss die Kosten erreichen, und du brauchst eine Stadt ohne Weltwunder.') + `<div class="rechn"><span>${icon('i-bau')}<b>5</b>Platz</span><i>+</i><span>${v('marker')}<b>1</b>Handelsmarker</span><i>+</i><span>${v('r-perlen')}<b>2</b>Rohstoff</span><i>=</i><span class="sum">${v('prod')}<b>8</b>Produktion</span></div>` + pp('Dazu kommen Boni aus Stufe, Clan, Bündnissen und Wundern. Der Vorteil eines Weltwunders gilt, solange du die Stadt hältst.')],
    ['stadt', 'rotation', 'Wunder kommen und gehen', pp(`Von jeder Art liegt ein Weltwunder aus. Alle ${E.WONDER_ROUNDS} Runden bekommt jedes einen Zeitmarker und wird 1 günstiger. Mit dem 2. Zeitmarker geht es aus dem Spiel, und das nächste seiner Art rückt nach. Das letzte jeder Art bleibt liegen, bis es jemand baut.`)],
    ['stadt', 'befestigen', 'Befestigen', pp('Ein befestigter Marker hat +1 Schutz und gibt jedem deiner Nachbarfelder ebenfalls +1. Plünderer hält er einmal auf.')],

    ['kampf', 'ablauf', 'So läuft ein Kampf', `<div class="rechn"><span>${icon('i-wehr')}<b>4</b>Platz</span><i>+</i><span>${v('wuerfel')}<b>3</b>Würfel</span><i>=</i><span class="sum">${v('kampf')}<b>7</b>Angriff</span><i class="um">gegen</i><span>${v('schutz')}<b>3</b>Wald</span><i>+</i><span>${v('wuerfel')}<b>2</b>Würfel</span><i>=</i><span class="sum">${v('schutz')}<b>5</b>Schutz</span></div>` + ul(['Beide Seiten würfeln einmal und zählen ihren Wert dazu.', 'Danach darf zuerst der Angriff, dann die Verteidigung Handelsmarker von der Wehr-Karte einsetzen. Jeder zählt +1.', 'Der höhere Wert gewinnt. <b>Bei Gleichstand hält die Verteidigung.</b>', 'Nur in Neuland: Für 1 Handelsmarker darfst du einmal je Kampf neu würfeln.'])],
    ['kampf', 'schutz', 'Schutz und Beute', `<div class="tw"><table class="rtab rk"><thead><tr><th scope="col">Ziel</th><th scope="col">Schutz</th><th scope="col">Bei einem Sieg</th></tr></thead><tbody>${[
      ['p-barb', 'Plünderer', 'Gelände', 'Vertrieben, 1 Handelsmarker'], ['feld', 'Marker', 'Gelände, +1 befestigt, +1 je befestigtem Nachbarn', 'Das Feld gehört dir'],
      ['stadt', 'Stadt', '2 × Gelände, +1 je befestigtem Nachbarn', 'Die Stadt gehört dir, samt Weltwunder'], ['krone', 'Hauptstadt', 'wie eine Stadt', 'Sie bleibt stehen, du erbeutest bis zu 2 Handelsmarker'],
      ['dorf', 'Freier Ort', '8', 'Der Ort gehört dir, dazu Bündniskarte und 2 Handelsmarker'], ['p-fort', 'Festung', String(E.FORT_GUARD), 'Du besetzt sie als Stadt'], ['armee', 'Armee', `Gelände +${E.ARMY_GUARD}`, 'Sie muss zurück ins Lager'],
    ].map(([i, n, s, b]) => `<tr><th scope="row">${v(i)}<span>${n}</span></th><td>${s}</td><td>${b}</td></tr>`).join('')}</tbody></table></div>` + pp('Festungen und Armeen gibt es nur in Neuland. Steht eine Armee auf einem eigenen Feld oder in einer eigenen Stadt, kommen ihre +2 zu deren Schutz dazu.')],
    ['kampf', 'folgen', 'Folgen', pp('Greifst du einen Clan an, mit dem du ein Handelsabkommen hast, ist es verloren. Wurdest du angegriffen, steht am Rand der Karte, wer es war und was es dich gekostet hat. Ein Klick darauf zeigt dir den Ort. Warst du nicht dabei, bekommst du alles gesammelt, sobald du zurück bist. Frühere Meldungen findest du hinter der Glocke.')],

    ['runde', 'ablauf', 'Reihenfolge', ul(['Zuerst werden die Siegkarten geprüft.', 'Dann kommt genau ein Ereignis. Die Reihe beginnt nach dem letzten wieder von vorn.', 'In jeder 3. Runde altern danach die Weltwunder.'])],
    ['runde', 'folge', 'Die Ereignisse', '<h4>Grundspiel</h4>' + ereignisse({}) + '<h4>Mit Neuland</h4>' + ereignisse({ x: true })],
    ['runde', 'markt', 'Markttag', pp('Jeder Clan bekommt 1 Handelsmarker, dazu:') + ul(['+1 je erschlossener Stadt', '+1 je Handelsabkommen', 'den Ertrag seiner Bezirke', 'Boni aus Clan und Weltwundern'])],
    ['runde', 'rueck', 'Plünderer kehren zurück', pp('Vertriebene Plünderer erscheinen wieder in ihrem Lager. Ein Lager, auf dem ein Marker, eine Stadt oder eine Armee steht, bleibt leer.')],

    ['sieg', 'pruefen', 'Wann ein Ziel zählt', ul(['Geprüft wird nur am Ende einer Runde.', 'Ein erfülltes Ziel bleibt erfüllt, auch wenn du später etwas verlierst. Einzige Ausnahme ist „Herr der Festen“.', 'Schaffen es mehrere zugleich, gewinnt, wer mehr Siegkarten erfüllt hat, dann wer mehr Weltwunder, dann wer mehr Felder besitzt.'])],
    ['sieg', 'laenge', 'Partielänge', pp('Vor der Partie wählst du kurz, normal oder lang. Das ändert nur, wie schwer die Ziele sind. Mit drei Clans dauert eine Partie etwa 8, 14 oder 23 Runden.')],
    ['sieg', 'alle', 'Alle Siegkarten', pp('Je Karte genügt eines der beiden Ziele.') + `<div class="rziele">${E.VICTORY.map(V => `<section><h4>${V.name}${V.x ? '<small>nur Neuland</small>' : ''}</h4>${V.ag.map(a => { const A = E.AGENDA[a], n = [1, 2, 3].map(l => A.text(A.z[l - 1], l)); return `<div>${v(AG_ICON[a] || 'sieg')}<span>${n[0] === n[1] && n[1] === n[2] ? n[0] : n.map((x, i) => `<span><i>${E.LENGTHS[i + 1]}</i>${x}</span>`).join('')}</span></div>`; }).join('<em>oder</em>')}</section>`).join('')}</div>`],

    ['neuland', 'neu', 'Was sich ändert', ul(['Fünf Siegkarten liegen aus, vier davon brauchst du. „Herr der Festen“ zählt nur, solange du das Ziel hältst.', `Du hast sechs Fokuskarten. Die Leiste zählt ${E.SLOTS_X.join(', ')}.`, 'Jeder Clan hat auf Stufe I eine Sonderkarte.', 'Bis zu fünf Clans spielen mit.'])],
    ['neuland', 'armeen', 'Armeen', regelKarte('wehr', pp('Wehr bewegt Armeen. Sie starten in einer deiner Städte. Betritt eine ein gegnerisches Feld, wird gekämpft.'), 'armee') + ul(['Siegt die Armee, rückt sie ein. Verliert sie, sammelt sie sich im Lager.', 'Sie gibt ihrem Feld +2 Schutz.', 'Plünderer meiden Felder mit Armeen.'])],
    ['neuland', 'nebel', 'Nebel aufdecken', pp('Armeen und Händler lüften den Nebel immer mit ihrem letzten Schritt.') + `<div class="rechn"><span>${v('schritt')}<b>1</b>Land</span><i>›</i><span>${v('schritt')}<b>2</b>Land</span><i>›</i><span class="sum">${v('nebel')}<b>3</b>Nebel</span></div>` + pp('Wer 3 Felder weit kommt, zieht also bis zu 2 über Land und deckt mit dem dritten auf. Die Figur bleibt vor dem Nebel stehen. Du bekommst 1 Handelsmarker. Vom Wasser aus geht es nicht.')],
    ['neuland', 'festungen', 'Festungen', pp(`Sie liegen im Nebel und verteidigen sich mit ${E.FORT_GUARD}. Nimmst du eine mit einer Armee ein, wird sie zu deiner Stadt. Neben Festungen entstehen keine Städte.`)],
    ['neuland', 'bezirke', 'Bezirke', pp('Sie kommen auf ein freies Feld direkt neben einer deiner Städte. Das Feld gehört dann dir. Du brauchst dort keinen Marker.') + distGuide([]) + pp('Am Markttag bringt ein Bezirk 1 Handelsmarker, plus 1 je passendem Nachbarfeld, höchstens 3. Jeder Clan baut jede Art nur einmal und höchstens doppelt so viele Bezirke, wie er Städte hat.')],
    ['neuland', 'regierung', 'Regierungsformen', pp('Beim Regierungswechsel darfst du eine deiner beiden linken Karten wählen. Sie wirkt ab dann einen Platz stärker, bis du eine andere wählst. Mehr als Platz 5 geht nicht.')],

    ['arten', 'formen', 'Inselformen', `<ul>${Object.values(E.FORMEN).map(f => `<li><b>${f.name}:</b> ${f.text}</li>`).join('')}</ul>` + pp('Nur auf der Inselgruppe ändern sich Regeln: Händler und Armeen fahren über Wasser, jedes Wasserfeld kostet einen Schritt, und niemand bleibt darauf stehen. Städte dürfen am anderen Ufer liegen, wenn die Weite reicht. Plünderer rudern über ein einzelnes Wasserfeld. Armeen von Haus Morgenflut ziehen hier 1 Feld weiter.')],
    ['arten', 'gemeinsam', 'Gemeinsam gegen die Plünderer', pp('Alle Clans spielen zusammen, auch die der KI. Ihr gewinnt sofort, wenn genug Lager zerstört sind. Siegkarten und Bestenliste zählen nicht, und Clans greifen einander nicht an.') + ul(['<b>Ein Lager fällt,</b> wenn ihr seine Plünderer dort schlagt oder das leere Lager besetzt: mit einem Marker, einer Stadt oder einer Armee.', '<b>Ihr verliert,</b> wenn die Frist abläuft oder die Verwüstung ihre Grenze erreicht.', '<b>Verwüstung:</b> +1 je überranntem Feld und je Überfall auf eine Hauptstadt, +2 je zerstörter Stadt.', 'Die Plünderer ziehen gezielt auf euer nächstes Feld zu, und sie ziehen öfter.'])],
    ['arten', 'vulkan', 'Der Vulkan erwacht', pp(`In der Mitte der Insel steht ein Vulkan, den niemand betreten kann. Alle ${E.LAVA_TAKT} Runden bricht er aus. Gewonnen wird wie gewohnt mit den Siegkarten.`) + ul(['<b>Vorwarnung:</b> Eine Runde vorher glühen die Felder, die es trifft. Je mehr Clans mitspielen, desto mehr sind es.', '<b>Ausbruch:</b> Marker, Bezirk und Rohstoff auf dem Feld sind verloren. Händler und Armeen kehren ins Lager zurück, Plünderer verschwinden.', '<b>Gesperrt:</b> Bis zum nächsten Ausbruch betritt niemand die Lava. Für erschlossene Städte zählt das Feld so lange nicht mit.', `<b>Asche:</b> Danach ist der Boden fruchtbar. Wer das Feld als Erster nimmt, bekommt ${E.ASCHE} Handelsmarker.`, '<b>Sicher</b> sind Städte, Freie Orte, Festungen und Naturwunder. Eine rechtzeitig gebaute Stadt rettet ein glühendes Feld.'])],
    ['arten', 'krone', 'Die versunkene Krone', pp('Im Nebel liegen Bruchstücke einer Krone. Wer zuerst genug davon in seiner Hauptstadt hat, gewinnt sofort: 2 in einer kurzen, 3 in einer normalen, 4 in einer langen Partie. Die Siegkarten zählen nicht. Dieses Szenario spielt ihr immer mit Neuland.') + ul(['<b>Finden:</b> Ein Bruchstück siehst du, sobald sein Gebiet aufgedeckt ist.', '<b>Tragen:</b> Eine Armee oder ein Händler hebt es auf, wenn sie das Feld betreten. Jede Figur trägt eines. Ein Händler mit Bruchstück handelt nicht, darf aber in deine Hauptstadt.', '<b>Abjagen:</b> Zieht eine Armee auf das Feld eines fremden Händlers, der eines trägt, nimmt sie es ihm ohne Kampf ab. Schlägst du eine Armee, bleibt ihr Bruchstück liegen.', '<b>Rauben:</b> Plündert eine Armee ohne Last eine Hauptstadt, nimmt sie ein Bruchstück mit.', 'Auf einem Feld mit einem Bruchstück entsteht keine Stadt.'])],
    ['arten', 'geschichten', 'Clan-Geschichten', pp('In Runde 3, 7 und 11 beginnt dein Zug mit einem Kapitel deines Clans. Du wählst eine von zwei Antworten und siehst vorher, was sie bringt. Bei manchen entscheidet das Glück. Im letzten Kapitel kannst du einen dauerhaften Vorteil gewinnen. Online sind die Geschichten immer dabei, an einem Gerät kannst du sie abschalten.')],
    ['arten', 'ki', 'KI-Gegner', pp('Jeden Clan kann die KI spielen: leicht, normal oder schwer. Sie hält sich an dieselben Regeln, kennt keine Würfel im Voraus und schaut nicht in den Nebel.')],

    ['online', 'countdown', 'Zug-Countdown', pp('Wer einen Tisch eröffnet, kann 2, 5 oder 10 Minuten je Zug festlegen. Läuft die Zeit ab, spielt die KI den Zug zu Ende, und beim nächsten bist du wieder selbst dran. Musst du im Zug eines anderen antworten, hast du eine Minute, und seine Uhr steht so lange.')],
    ['online', 'platz', 'Wenn jemand geht', pp('Verlässt jemand die Partie, wartet sie mit Countdown höchstens eine Minute auf ihn. Wer den Tisch leitet, kann den Platz auch der KI geben.')],
    ['online', 'nachricht', 'Nachricht, wenn du dran bist', pp('Eiland kann dich auf Handy oder Rechner rufen, sobald du am Zug bist oder angegriffen wurdest. So läuft eine Partie auch über Tage. Du schaltest das auf jedem Gerät einzeln ein, unter Einstellungen oder im Menü der Partie.')],
    ['kurz', 'steuerung', 'Karte bewegen', ul(['<b>Verschieben:</b> ziehen, am Rechner auch mit W, A, S und D.', '<b>Zoomen:</b> Mausrad oder zwei Finger.', '<b>Drehen:</b> rechte Maustaste oder zwei Finger, nur in 3D.', '<b>Feld erklären:</b> mit der Maus darauf zeigen oder antippen.'])],

    ...Object.entries(GLOSS).filter(([k]) => !/^ev_/.test(k)).sort((a, b) => a[1][1].localeCompare(b[1][1], 'de')).map(([k, d]) => ['begriffe', k, d[1], `<p>${d[2]}</p>`]),
  ];
}
/** Öffnet die Regeln, auf Wunsch gleich an einer Stelle: „Kapitel“ oder „Kapitel.Abschnitt“. */
function openRegeln(ort = '') {
  const [kap, stelle] = ort.split('.');
  if (KAPITEL[kap]) regelKap = kap;
  const partie = !preview && !draussen ? `Deine Partie: ${g.sturm ? 'gemeinsam gegen die Plünderer, ' : g.krone || g.vulkan ? `„${E.SZENEN[E.szeneOf(g)].name}“, ` : ''}${g.x ? 'mit Neuland' : 'Grundspiel'}, Länge ${E.LENGTHS[E.lenOf(g)].toLowerCase()}${g.form ? `, ${E.FORMEN[g.form].name}` : ''}.` : 'Alles zum Nachschlagen, vom ersten Zug bis zu Neuland.';
  const teile = regelListe().map(([k, id, titel, html]) => `<section class="rg${k === 'begriffe' ? ' rb' : ''}" data-kap="${k}" id="rg-${k}-${id}">${k === 'begriffe' ? glossIcon(id) : ''}<h3>${titel}</h3><div>${html}</div></section>`).join('');
  show(head('Regeln', partie, 'u-log') + `<div class="rules"><div class="rnav"><label class="rsuche"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.500"/><path d="M15 15l6 6"/></svg><input id="rsuche" type="search" placeholder="Suchen" aria-label="Regeln durchsuchen" autocomplete="off"></label><nav aria-label="Kapitel">${Object.entries(KAPITEL).map(([k, [n, ic]]) => `<button data-do="kapitel:${k}">${v(ic)}<span>${n}</span></button>`).join('')}</nav></div><div class="rtext">${teile}<p class="note" id="rleer" hidden></p>${draussen ? `<button class="btn big" id="rlern" data-do="seite:lehre">${v('u-los')}Lieber ausprobieren: zur Einführung</button>` : ''}</div></div>`, 'regeln', 'wide regeln');
  zeigeKapitel(regelKap);
  const el = stelle && $(`rg-${kap}-${stelle}`);
  if (el) { el.scrollIntoView({ block: 'start' }); el.classList.add('hier'); }
}
function zeigeKapitel(k) {
  regelKap = k; $('rsuche').value = ''; sucheRegel('');
  $('panel').scrollTop = 0;
  const b = $('panel').querySelector('.rnav [aria-current]'), n = b && b.parentElement; if (n) n.scrollLeft = b.offsetLeft - n.offsetLeft - 40;
}
/** Zeigt das gewählte Kapitel oder, bei einer Suche, alle Abschnitte mit allen Suchwörtern. */
function sucheRegel(q) {
  const w = q.toLowerCase().split(/\s+/).filter(Boolean); let n = 0;
  document.querySelectorAll('#panel .rg').forEach(s => {
    const da = w.length ? w.every(x => s.textContent.replace(/\u00AD/g, '').toLowerCase().includes(x)) : s.dataset.kap === regelKap;
    s.hidden = !da; if (da) n++; s.classList.remove('hier');
  });
  $('panel').querySelectorAll('.rnav button').forEach(b => { if (!w.length && b.dataset.do === 'kapitel:' + regelKap) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  $('rleer').hidden = !w.length; $('rleer').textContent = n ? plural(n, 'Treffer', 'Treffer') : 'Dazu steht nichts in den Regeln. Versuch es mit einem anderen Wort.';
  if ($('rlern')) $('rlern').hidden = !!w.length || regelKap !== 'kurz';
}
$('panel').addEventListener('input', e => { if (e.target.id === 'rsuche') { sucheRegel(e.target.value); $('panel').scrollTop = 0; } });
