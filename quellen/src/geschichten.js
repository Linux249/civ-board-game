/* Eiland – Clan-Geschichten: je Clan drei Kapitel mit einer Entscheidung. Reine Texte und Wirkungen; angewendet werden sie in der Engine.
   Aufbau: SAGEN[clan][kapitel] = { titel, text, wahl: [{ t Knopf, kostet: { weg: n }, zu: nächstes Kapitel, aus: [Ausgang, …] }] }
   Ausgang: { p Chance in Prozent (nur bei zwei Ausgängen), text, fx }
   fx: tok { karte: n } Marker auf diese Karte | frei n Marker nach Wahl | weg n Marker verlieren | res { rohstoff: n } | tech n Felder auf der Wissensscheibe
       feld n Felder dazu | fest n Felder befestigen | barb n Plünderer vertreiben (zählt nicht für „4 Plünderer vertreiben“) | nebel n Gebiete zeigen | andere { karte: n } für alle anderen Clans | mod dauerhafter Vorteil
   Im Spielstand steht je Spieler nur p.sage, eine Zahl je Kapitel: 2 × Wahl + Ausgang. */
const EilandSagen = (() => {
'use strict';
/** Ab dieser Runde beginnt das jeweilige Kapitel, immer zu Beginn des eigenen Zugs. */
const AT = [3, 7, 11];
const SAGEN = {
  erzsippe: {
    a: { titel: 'Das Klopfen hinter der Mauer', text: 'Seit drei Nächten klopft es hinter der zugemauerten Treppe. Erst einmal, dann zweimal, dann dreimal. Die Lehrlinge wetten schon auf heute Nacht. Meister Brokk legt den Hammer auf den Tisch und sieht dich an.',
      wahl: [
        { t: 'Die Mauer aufbrechen', zu: 'b1', aus: [
          { p: 60, text: 'Hinter den Steinen liegt eine Nische voller Werkzeug, älter als jeder Stollen und scharf wie am ersten Tag.', fx: { res: { eisen: 1 }, tok: { bau: 1 } } },
          { p: 40, text: 'Die Mauer gibt nach, ein Stück Decke auch. Alle kommen heil heraus, ein Vorratskarren nicht. Aber der Weg zur Treppe ist frei.', fx: { weg: 1, tech: 1 } }] },
        { t: 'Eine zweite Mauer davor ziehen', zu: 'b2', aus: [{ text: 'Die neue Mauer ist die schönste, die ihr je gebaut habt. Dahinter klopft es anerkennend.', fx: { tok: { bau: 1 }, fest: 2 } }] }] },
    b1: { titel: 'Neunhundert warme Stufen', text: 'Die Treppe führt nicht in die Tiefe. Sie führt hinauf, obwohl über dem Stollen nur Fels sein dürfte, und jede Stufe ist warm. Auf halber Höhe sitzt eine Gestalt aus Stein, kaum kniehoch, und hält dir die offene Hand hin.',
      wahl: [
        { t: 'Etwas in die Hand legen', kostet: { weg: 1 }, zu: 'c1', aus: [{ text: 'Die Hand schließt sich. Als sie wieder aufgeht, liegt mehr darin als vorher.', fx: { res: { eisen: 1 }, tok: { bau: 2 } } }] },
        { t: 'Vorbeigehen und alles vermessen', zu: 'c1', aus: [{ text: 'Neunhundert Stufen, alle auf ein Haar gleich hoch. Eure Baumeister schreiben mit, bis die Tinte ausgeht.', fx: { tech: 2 } }] }] },
    b2: { titel: 'Lehrling Tove schreibt mit', text: 'Tove hat nachts ein Ohr an der Mauer gehabt und jeden Schlag notiert. Es ist ein Bauplan: sechs Takte Grundriss, vier Takte Dach. Brokk behauptet, er habe nie etwas gehört, und wird rot bis in den Bart.',
      wahl: [
        { t: 'Nach dem Plan bauen', zu: 'c2', aus: [{ text: 'Der Grundriss geht auf. Nur eine Tür führt nirgendwohin, und Tove besteht darauf, dass sie bleibt.', fx: { tok: { bau: 2 }, frei: 1 } }] },
        { t: 'Zurückklopfen', zu: 'c1', aus: [
          { p: 60, text: 'Lange Stille. Am Morgen lehnen zwei Brocken an der Mauer, sauber behauen, und ein Durchgang steht offen.', fx: { res: { eisen: 2 } } },
          { p: 40, text: 'Jemand lacht. Danach arbeitet drei Tage lang niemand mehr mit dem Rücken zur Mauer. Am vierten steht ein Durchgang offen.', fx: { weg: 1 } }] }] },
    c1: { titel: 'Die Halle ohne Dach', text: 'Ganz oben liegt eine Halle unter freiem Himmel. An der Wand stehen die Namen aller Meister der Sippe, auch die der ungeborenen. Hinter Brokks Namen ist Platz für einen Satz.',
      wahl: [
        { t: '„Er baute für alle.“', zu: null, aus: [{ text: 'Der Meißel gleitet, als wäre der Stein aus Butter. Seitdem gelingt den Baumeistern jeder Bogen beim ersten Versuch.', fx: { mod: { production: 1 } } }] },
        { t: '„Er nahm den Schatz mit.“', zu: null, aus: [{ text: 'Die Wand seufzt und öffnet ein Fach. Brokk trägt den Kasten persönlich hinunter, neunhundert Stufen, und lässt niemanden helfen.', fx: { res: { eisen: 1 }, frei: 3 } }] }] },
    c2: { titel: 'Der letzte Stein', text: 'Der Bau ist fast fertig, ein einziger Stein fehlt noch. Am Morgen sitzt er an seinem Platz, und keiner war es. Nun streitet die Sippe, was das Haus werden soll.',
      wahl: [
        { t: 'Eine Bauhütte', zu: null, aus: [{ text: 'Wer hier lernt, misst nie zweimal. Und die Tür ins Nirgendwo quietscht nur, wenn jemand pfuscht.', fx: { mod: { production: 1 } } }] },
        { t: 'Ein Wachturm', zu: null, aus: [{ text: 'Der Turm sieht weiter, als er hoch ist. Nachts klopft er, wenn jemand kommt.', fx: { mod: { defense: 1 } } }] }] },
  },
  morgenflut: {
    a: { titel: 'Eine Flasche im Netz', text: 'Im Netz eines Fischerboots hängt eine Flasche, darin eine Karte. Die Handschrift gehört Runas Großmutter, das Datum liegt in der nächsten Woche. Runa dreht die Karte dreimal um und grinst.',
      wahl: [
        { t: 'Sofort auslaufen', zu: 'b1', aus: [
          { p: 60, text: 'Der Wind steht genau richtig, als hätte er gewartet. Unterwegs reißt der Nebel auf, und die Lotsen zeichnen Küsten ein, die auf keiner Karte stehen.', fx: { nebel: 1, tok: { handel: 2 } } },
          { p: 40, text: 'Ein Sturm holt sich ein Fass Vorräte. Der Kurs stimmt trotzdem, und zwei Leute haben unterwegs das Rechnen nach Sternen gelernt.', fx: { weg: 1, tech: 2 } }] },
        { t: 'Die Karte verkaufen', zu: 'b2', aus: [{ text: 'Ein Fremder mit großem Hut zahlt, ohne zu handeln. Das gefällt niemandem.', fx: { frei: 2 } }] }] },
    b1: { titel: 'Die Insel, die mitfährt', text: 'Wo auf der Karte das Kreuz steht, ist nur Wasser. Dann hebt sich das Wasser, blinzelt und ist der Rücken eines Wals. Auf ihm wachsen Bäume, und zwischen den Bäumen liegt ein altes Boot des Hauses.',
      wahl: [
        { t: 'Das Boot bergen', zu: 'c1', aus: [{ text: 'Der Rumpf ist dicht, die Ladung trocken. Der Wal hält beim Abladen höflich still.', fx: { res: { salz: 1 }, frei: 1 } }] },
        { t: 'Dem Wal ein Lied singen', zu: 'c1', aus: [
          { p: 60, text: 'Er kennt die zweite Stimme. Bis zum Morgen haben die Lotsen jede Strömung notiert, die er besingt.', fx: { tech: 3 } },
          { p: 40, text: 'Er taucht ab, mitten im Refrain. Alle sind nass, und Runa sagt, es lag am Tenor.', fx: { tok: { handel: 1 } } }] }] },
    b2: { titel: 'Der Mann mit dem Hut', text: 'Der Käufer steht wieder am Kai, nass bis zur Krempe. Die Karte habe ihn im Kreis geführt, sagt er, genau bis vor eure Tür. Er will sein Geld zurück oder eine Lotsin.',
      wahl: [
        { t: 'Das Geld zurückgeben', kostet: { weg: 1 }, zu: 'c2', aus: [{ text: 'So viel Anstand hat er nicht erwartet. Er leert seine Taschen auf den Tisch und fragt, ob ihr einen Teilhaber sucht.', fx: { res: { salz: 1, perlen: 1 } } }] },
        { t: 'Ihm eine Lotsin leihen', zu: 'c1', aus: [{ text: 'Nach neun Tagen kommt sie allein zurück, mit seinem Hut und einer viel besseren Karte.', fx: { tech: 2 } }] }] },
    c1: { titel: 'Großmutters letzter Hafen', text: 'Am Ende der Route liegt eine Bucht mit genau einem Haus. Der Tisch ist gedeckt, der Tee noch heiß. Auf dem Zettel steht: „Bin nur kurz weiter. Nehmt euch, was ihr braucht.“',
      wahl: [
        { t: 'Das Logbuch nehmen', zu: null, aus: [{ text: 'Jede Seite eine Abkürzung. Auf der letzten steht nur: „Weiter.“', fx: { mod: { caravanMove: 1, tradeEvent: 1 } } }] },
        { t: 'Die Schatulle nehmen', zu: null, aus: [{ text: 'Sie ist voller Münzen aus Ländern, von denen noch niemand gehört hat. Der Papagei auf dem Schrank zählt laut mit.', fx: { res: { perlen: 1 }, frei: 4 } }] }] },
    c2: { titel: 'Ein Kontor für den Kreisfahrer', text: 'Der Mann mit dem Hut will bleiben. Er kennt jeden Hafen, wenn auch nur, weil er an allen zweimal vorbeigekommen ist. Runa überlässt dir die Verhandlung.',
      wahl: [
        { t: 'Mit ihm ein Kontor gründen', zu: null, aus: [{ text: 'Seine Rundreise heißt jetzt Handelsroute. Er kommt pünktlich zu jedem Markttag, aus immer derselben Richtung.', fx: { mod: { tradeEvent: 2 } } }] },
        { t: 'Ihm ein Schiff verkaufen', zu: null, aus: [{ text: 'Er zahlt gut und segelt los. Ihr stellt schon einmal einen Stuhl an den Kai.', fx: { frei: 4 } }] }] },
  },
  hainbund: {
    a: { titel: 'Ein Name zu früh', text: 'In der Rinde der großen Eiche wächst ein neuer Name. Es ist der von Eskil, und Eskil steht daneben und isst einen Apfel. „Da hat sich wohl jemand verschrieben“, sagt er.',
      wahl: [
        { t: 'Moos über den Namen pflanzen', zu: 'b1', aus: [{ text: 'Das Moos wächst schneller, als es sollte. Am Abend hat es auch gleich die nächste Lichtung mitgenommen.', fx: { feld: 1, tok: { kultur: 1 } } }] },
        { t: 'Die Eiche fragen', zu: 'b2', aus: [
          { p: 60, text: 'Sie antwortet. Es dauert elf Tage, aber es sind kluge elf Tage.', fx: { tech: 2, tok: { kultur: 1 } } },
          { p: 40, text: 'Sie wirft Eskil eine Eichel an den Kopf. Er hält das für ein gutes Zeichen und steckt sie ein.', fx: { tok: { kultur: 1 } } }] }] },
    b1: { titel: 'Gelbe Augen am Waldrand', text: 'Seit das Moos über dem Namen liegt, folgen Eskil gelbe Augen. Sie tun nichts. Sie zählen nur leise mit, wenn er Stufen steigt.',
      wahl: [
        { t: 'Ihnen Futter hinstellen', kostet: { weg: 1 }, zu: 'c1', aus: [{ text: 'Die Schüssel ist am Morgen leer und abgewaschen. In der Ferne hört man Plünderer rennen, sehr schnell und in die falsche Richtung.', fx: { barb: 1, feld: 1 } }] },
        { t: 'Laut mitzählen', zu: 'c2', aus: [{ text: 'Bei siebenundvierzig verzählen sie sich und fangen beleidigt von vorn an. Eskil hat jetzt Zeit.', fx: { tech: 1, frei: 1 } }] }] },
    b2: { titel: 'Die Eiche will umziehen', text: 'Nicht weit, nur ein Stück nach Süden, wegen des Lichts. Dreihundert Leute mit Schaufeln stehen bereit, und niemand will den ersten Stich tun.',
      wahl: [
        { t: 'Vorsichtig umpflanzen', zu: 'c2', aus: [
          { p: 60, text: 'In der Nacht hilft jemand mit. Am Morgen steht die Eiche in der Sonne, und der Wald ist ihr gefolgt.', fx: { feld: 2 } },
          { p: 40, text: 'Sie kippt, sie flucht, sie steht. Der Vorratsschuppen steht nicht mehr.', fx: { feld: 1, weg: 1 } }] },
        { t: 'Nur einen Ableger setzen', zu: 'c1', aus: [{ text: 'Der Ableger wächst in einer Woche haushoch. Die Eiche tut, als sähe sie es nicht.', fx: { feld: 1, fest: 2 } }] }] },
    c1: { titel: 'Der Wald rückt vor', text: 'Über Nacht stehen die Bäume drei Schritte näher. Sie wollten nur nachsehen, wie es euch geht, erklärt Eskil. Nun warten sie, ein wenig vorgebeugt.',
      wahl: [
        { t: 'Sie dürfen weiterwachsen', zu: null, aus: [{ text: 'Seither findet der Hainbund überall einen Pfad, auch dort, wo gestern noch Fels war.', fx: { mod: { cultureReach: 1 } } }] },
        { t: 'Sie sollen Wache stehen', zu: null, aus: [{ text: 'Sie richten sich auf. Wer jetzt mit einer Fackel kommt, hört hinter sich ein Knarren.', fx: { mod: { defense: 1 } } }] }] },
    c2: { titel: 'Eskils zweiter Frühling', text: 'Der Name ist aus der Rinde verschwunden. Dafür treibt Eskils Bart Knospen. Er fühlt sich ausgezeichnet und fragt, wo er Wurzeln schlagen soll.',
      wahl: [
        { t: 'Mitten im Dorf', zu: null, aus: [{ text: 'Die Kinder klettern auf ihm herum, und er erzählt. Wer ihm zuhört, findet sich in jedem Gelände zurecht.', fx: { mod: { cultureReach: 1 } } }] },
        { t: 'Am Rand des Reichs', zu: null, aus: [{ text: 'Am nächsten Morgen ist der Rand des Reichs ein gutes Stück weiter draußen.', fx: { feld: 2, frei: 2 } }] }] },
  },
  kornmark: {
    a: { titel: 'Der Topf aus dem Hungerjahr', text: 'Heddas großer Topf ist wieder da. Er steht hinter der Scheune, und er ist voll, obwohl niemand gekocht hat. Am Tor warten schon Leute aus allen Clans. Sie haben Löffel dabei.',
      wahl: [
        { t: 'Alle an den Tisch bitten', zu: 'b1', aus: [{ text: 'Es reicht für jeden, sogar für Nachschlag. Beim Abschied drückt euch jeder etwas in die Hand.', fx: { frei: 4, andere: { handel: 1 } } }] },
        { t: 'Erst einmal selbst essen', zu: 'b2', aus: [{ text: 'Es schmeckt nach früher. Draußen klappern die Löffel, dann wird es still.', fx: { frei: 3 } }] }] },
    b1: { titel: 'Das Buch der Gefallen', text: 'Nach dem Fest schlägt Hedda ihr Buch auf. Vierhundert Portionen, jede unterschrieben. „So“, sagt sie und leckt den Daumen an, „jetzt wird geblättert.“',
      wahl: [
        { t: 'Gefallen einfordern', zu: 'c2', aus: [{ text: 'Sie kommen alle, manche sogar gern. Bis zum Abend ist der Hof voll.', fx: { res: { salz: 1 }, frei: 2 } }] },
        { t: 'Die Seite herausreißen', zu: 'c1', aus: [
          { p: 60, text: 'Es spricht sich herum. Eine Woche lang findet ihr jeden Morgen Geschenke vor dem Tor.', fx: { res: { salz: 1, bernstein: 1 } } },
          { p: 40, text: 'Geschenke gibt es keine. Aber ein Lied, und es hat elf Strophen.', fx: { tok: { kultur: 2 } } }] }] },
    b2: { titel: 'Der Topf schmollt', text: 'Seit ihr allein gegessen habt, kocht er nur noch Rüben. Morgens, mittags, abends. Hedda sagt, er sei beleidigt, und hat ihm eine Wolldecke umgelegt.',
      wahl: [
        { t: 'Ihm ein Fest ausrichten', kostet: { weg: 1 }, zu: 'c1', aus: [{ text: 'Mit Musik, mit Gästen, mit einer Rede. Beim dritten Lied riecht es plötzlich nach Braten.', fx: { frei: 3 } }] },
        { t: 'Die Rüben verkaufen', zu: 'c2', aus: [{ text: 'Rüben, sagt Hedda, sind Gold, das noch nichts davon weiß. Am Abend ist der Karren leer.', fx: { tok: { handel: 2, bau: 1 } } }] }] },
    c1: { titel: 'Der längste Tisch', text: 'Der Tisch auf den Feldern reicht inzwischen bis zum Horizont. Am anderen Ende soll es schon Nachtisch geben. Die Köche fragen, wie es weitergeht.',
      wahl: [
        { t: 'An jedem Markttag decken', zu: null, aus: [{ text: 'Wer satt ist, feilscht schlecht. Hedda nennt das Gastfreundschaft.', fx: { mod: { tradeEvent: 2 } } }] },
        { t: 'Einmal richtig feiern', zu: null, aus: [{ text: 'Drei Tage, vier Nächte. Danach fehlen zwei Zäune, und auf dem Hof stehen mehr Ochsen als vorher.', fx: { frei: 5 } }] }] },
    c2: { titel: 'Zwei Ochsen und ein Vertrag', text: 'Ein Kaufmann will Heddas Buch kaufen, samt Einband. Er bringt zwei Ochsen mit, einen Vertrag und keine Ahnung, mit wem er hier redet.',
      wahl: [
        { t: 'Das Buch behalten', zu: null, aus: [{ text: 'Er geht mit leeren Händen und einem Eintrag auf Seite 212. Das zahlt sich aus, Markttag für Markttag.', fx: { mod: { tradeEvent: 2 } } }] },
        { t: 'Den Vertrag umschreiben', zu: null, aus: [
          { p: 60, text: 'Er unterschreibt alles. Auch die Stelle mit den Ochsen.', fx: { res: { salz: 1 }, frei: 5 } },
          { p: 40, text: 'Er kann doch lesen. Ihr einigt euch auf einen halben Ochsen und trennt euch höflich.', fx: { frei: 2 } }] }] },
  },
  sturmwacht: {
    a: { titel: 'Der leere Helm', text: 'Nach der Gewitternacht steht auf den Klippen nur ein Helm. Er ist warm und brummt, und wer ihn anfasst, riecht nach Regen. Die Kriegerin, die dort wachen sollte, sitzt im Gasthaus und weiß von nichts.',
      wahl: [
        { t: 'Den Helm aufsetzen', zu: 'b1', aus: [
          { p: 60, text: 'Es blitzt, und irgendwo auf der Insel hat ein Lager plötzlich kein Dach mehr.', fx: { barb: 1, tok: { wehr: 1 } } },
          { p: 40, text: 'Die Haare stehen drei Tage lang ab. Sonst passiert nichts, aber alle haben Respekt.', fx: { tok: { wehr: 2 } } }] },
        { t: 'Ihn auf der Klippe lassen', zu: 'b2', aus: [{ text: 'In der nächsten Nacht wacht er allein. Kein Boot traut sich in die Bucht.', fx: { tok: { wehr: 1 }, fest: 2 } }] }] },
    b1: { titel: 'Donner auf Bestellung', text: 'Der Helm gibt Antworten. Fragt man nach dem Wetter, donnert es. Heute hat Torvald nach dem Feind gefragt, und seit einer Stunde schlägt der Blitz immer in dieselbe Stelle ein.',
      wahl: [
        { t: 'Dem Blitz folgen', zu: 'c1', aus: [{ text: 'Er hat recht behalten. Unterwegs riecht es angebrannt, und die Plünderer winken mit etwas Weißem.', fx: { barb: 1, frei: 1 } }] },
        { t: 'Den Helm um Ruhe bitten', zu: 'c2', aus: [{ text: 'Er schweigt so gründlich, dass man die Wellen hört. Die Wacht nutzt die Zeit und baut.', fx: { fest: 2, tech: 1 } }] }] },
    b2: { titel: 'Wer löst den Helm ab?', text: 'Der Helm wacht seit Wochen, ohne Pause und ohne Klage. Die Jungen wollen ihn ablösen. Torvald, den damals niemand abgelöst hat, sieht lange aufs Meer.',
      wahl: [
        { t: 'Reihum Wache halten', zu: 'c2', aus: [{ text: 'Niemand steht mehr allein dort oben. Es gibt jetzt sogar einen Plan, und Torvald hat ihn unterschrieben.', fx: { fest: 3, tok: { wehr: 1 } } }] },
        { t: 'Torvald geht selbst', zu: 'c1', aus: [
          { p: 60, text: 'Am Morgen sitzen beide nebeneinander und schweigen zufrieden. Jenseits der Bucht ist ein Lager verlassen.', fx: { barb: 1, tok: { wehr: 1 } } },
          { p: 40, text: 'Er schläft ein. Er sagt, der Helm habe angefangen.', fx: { tok: { wehr: 1 } } }] }] },
    c1: { titel: 'Die vierte Nacht', text: 'Torvald steht wieder auf den Klippen, zum vierten Mal in seinem Leben. Der Donner kommt näher, setzt sich neben ihn und fragt, was er sich wünscht.',
      wahl: [
        { t: 'Einen Blitz für die Speere', zu: null, aus: [{ text: 'Die Spitzen knistern, wenn es ernst wird. Wer sie poliert, trägt besser Handschuhe.', fx: { mod: { attack: 1 } } }] },
        { t: 'Ein Dach für die Klippen', zu: null, aus: [{ text: 'Der Donner lacht so laut, dass zwei Felsen verrutschen. Sie liegen jetzt genau richtig.', fx: { mod: { defense: 1 } } }] }] },
    c2: { titel: 'Der Gesang der Klippen', text: 'Im Sturm singen die Klippen neuerdings mit. Es klingt nach einem Marsch, und jenseits der Bucht packen die ersten Plünderer. Die Wacht steht schon in Stiefeln da.',
      wahl: [
        { t: 'Sofort losmarschieren', zu: null, aus: [{ text: 'Nach der zweiten Strophe ist das Lager leer. Man lässt euch sogar das Frühstück da.', fx: { barb: 1, frei: 3 } }] },
        { t: 'Den Marsch aufschreiben', zu: null, aus: [{ text: 'Wer ihn singt, geht schneller, steht fester und trifft besser. Nur die Töne stimmen selten.', fx: { mod: { attack: 1 } } }] }] },
  },
  sternleser: {
    a: { titel: 'Ein Punkt zu viel', text: 'Ylva zählt jeden Abend die Punkte auf der Scheibe. Heute ist es einer mehr. Er sitzt genau dort, wo euer Haus steht.',
      wahl: [
        { t: 'Den Punkt berechnen', zu: 'b1', aus: [{ text: 'Vier Tafeln, zwei Nächte, ein zerbrochener Zirkel. Dann stimmt die Zahl, und niemand freut sich.', fx: { tech: 2 } }] },
        { t: 'Vor die Tür gehen', zu: 'b2', aus: [
          { p: 60, text: 'Im Gemüsebeet liegt ein kleiner Stern, noch heiß und etwas verlegen. Ihr nehmt ihn mit hinein.', fx: { res: { perlen: 1 }, tok: { wissen: 2 } } },
          { p: 40, text: 'Nichts. Nur die halbe Bibliothek, die auch nachsehen wollte. Es wird ein langes Gespräch.', fx: { tok: { wissen: 1 } } }] }] },
    b1: { titel: 'Ylva isst einen Zettel', text: 'Die Rechnung geht auf, und das ist das Problem: Die Nacht auf der Scheibe kommt bald. Ylva hat das Datum auf einen Zettel geschrieben und den Zettel dann gegessen.',
      wahl: [
        { t: 'Trotzdem alle einweihen', zu: 'c1', aus: [{ text: 'Von der ganzen Insel kommen Leute mit Fragen. Einige davon sind so gut, dass ihr sie behaltet.', fx: { tech: 3, andere: { wissen: 1 } } }] },
        { t: 'Das Geheimnis hüten', zu: 'c2', aus: [{ text: 'Ihr verriegelt die Fenster und arbeitet weiter. Niemand fragt, warum plötzlich alle so freundlich sind.', fx: { frei: 2 } }] }] },
    b2: { titel: 'Etwas blinkt im Regal', text: 'Seit jenem Abend blinkt es zwischen den Büchern. Kurz, lang, kurz. Die Schüler haben drei Wörter übersetzt: „wie“, „geht“ und „Schlafen“.',
      wahl: [
        { t: 'Antworten', zu: 'c1', aus: [
          { p: 60, text: 'Es fragt weiter, die ganze Nacht. Wer so gefragt wird, versteht am Ende selbst mehr.', fx: { tech: 3 } },
          { p: 40, text: 'Die Antwort lautete offenbar etwas anderes als gedacht. Es blinkt jetzt gekränkt.', fx: { tech: 1 } }] },
        { t: 'Einen Vorhang davor hängen', zu: 'c2', aus: [{ text: 'Hinter dem Stoff leuchtet es weiter, nur gemütlicher. Der Lesesaal war nie so voll.', fx: { tok: { wissen: 2, kultur: 1 } } }] }] },
    c1: { titel: 'Die vorhergesagte Nacht', text: 'Der Himmel gleicht der Scheibe, Punkt für Punkt. Dann erlischt ein Licht nach dem anderen, bis nur eines bleibt, und das wird größer. Ylva hält dir wortlos das Fernrohr hin.',
      wahl: [
        { t: 'Alles mitschreiben', zu: null, aus: [{ text: 'Am Morgen ist der Himmel wie immer und das Buch voll. Ihr werdet lange brauchen, es zu verstehen, aber jede Seite hilft.', fx: { mod: { techExtra: 1 } } }] },
        { t: 'Ein Feuer anzünden und winken', zu: null, aus: [
          { p: 60, text: 'Das Licht winkt zurück. Dann regnet es, sanft und glitzernd, bis die Körbe voll sind.', fx: { res: { perlen: 1 }, frei: 4 } },
          { p: 40, text: 'Es bleibt kurz stehen, überlegt und zieht weiter. Immerhin habt ihr jetzt ein sehr schönes Feuer.', fx: { frei: 2 } }] }] },
    c2: { titel: 'Das Bett im Lesesaal', text: 'Eure Gelehrten haben seit Wochen nicht geschlafen, aus Prinzip. Heute früh steht ein Bett zwischen den Regalen, frisch bezogen, mit Sternenmuster. Niemand hat es bestellt.',
      wahl: [
        { t: 'Das Bett erforschen', zu: null, aus: [{ text: 'Man muss sich dafür hineinlegen. Die besten Einfälle kommen nun kurz vor dem Aufwachen.', fx: { mod: { techExtra: 1 } } }] },
        { t: 'Alle schlafen schicken', zu: null, aus: [{ text: 'Sechzehn Stunden Stille. Danach reden alle gleichzeitig, und alle haben recht.', fx: { frei: 4 } }] }] },
  },
};
const VORTEIL = {
  production: n => `+${n} Produktion beim Bau von Weltwundern`, defense: n => `+${n} Kampfwert bei jeder Verteidigung`, attack: n => `+${n} Kampfwert bei eigenen Angriffen`, caravanMove: n => `Händler ziehen ${n} Feld weiter`,
  tradeEvent: n => `+${n} Handelsmarker an jedem Markttag`, cultureReach: n => `Für Kultur gilt jedes Gelände als ${n} Stufe leichter`, techExtra: n => `Wissen rückt ${n} Feld weiter vor`,
};

/** Die bisher erlebten Kapitel: [{ kap, wahl, aus }]. Bricht ab, sobald ein Eintrag nicht passt. */
function weg(clan, sage) {
  const S = SAGEN[clan], out = []; let id = 'a';
  if (S && Array.isArray(sage)) for (const e of sage) {
    const kap = id && S[id], wahl = kap && Number.isInteger(e) && e >= 0 ? kap.wahl[e >> 1] : null, aus = wahl && wahl.aus[e & 1];
    if (!aus) break;
    out.push({ kap, wahl, aus }); id = wahl.zu;
  }
  return out;
}
/** Das nächste Kapitel oder null, wenn die Geschichte zu Ende ist. */
function naechstes(clan, sage) {
  const w = weg(clan, sage), id = w.length ? w[w.length - 1].wahl.zu : 'a';
  return id ? SAGEN[clan][id] : null;
}
/** Nur gültige Einträge, für Spielstände vom Online-Tisch. */
const clean = (clan, sage) => (Array.isArray(sage) ? sage.slice(0, weg(clan, sage).length) : []);
return { AT, SAGEN, VORTEIL, weg, naechstes, clean };
})();
if (typeof module !== 'undefined') module.exports = EilandSagen;
