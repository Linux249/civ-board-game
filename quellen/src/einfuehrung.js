/* Eiland – Einführungspartie: feste Insel, leichte KI und ein Begleiter, der zum Stand der Partie passende Tipps gibt.
   Der Stand liegt in g.tut = { step }. Der Begleiter schreibt nichts vor: Wer anders spielt, bekommt den Tipp dazu. */
const EilandLehre = (() => {
'use strict';
const E = Eiland, ME = 0;
const GAME = { seed: 9, x: false, story: false, players: [{ clan: 'hainbund', name: 'Hainbund' }, { clan: 'sternleser', name: 'Sternleser' }] };
const LEVELS = [0, 1];      // Platz 1 Mensch, Platz 2 leichte KI

const TOUR = [
  { title: 'Willkommen auf Eiland', text: 'Ich bin Eskil vom Hainbund und zeige dir die ersten fünf Züge. Das violette Feld ist deine Hauptstadt, von hier aus wächst dein Reich. Zieh an der Insel, um dich umzusehen.' },
  { title: 'So gewinnst du', text: 'Es liegen drei Siegkarten mit je zwei Zielen aus. Wer am Ende einer Runde auf jeder Karte ein Ziel erfüllt hat, gewinnt. Du kannst sie jederzeit oben ansehen.', aim: '#tools [data-do="sheet:victory"]' },
  { title: 'Deine fünf Karten', text: 'In jedem Zug spielst du genau eine Karte. Ganz rechts auf Platz 5 ist sie am stärksten. Danach wandert sie nach links auf Platz 1, und die anderen rücken auf. Warten macht Karten also stärker.', aim: '#row' },
];
const PLAY = {
  kultur: ['Vergrößere dein Gebiet', 'Kultur legt Marker neben deine Städte und deine Marker. Sie liegt auf Platz 5 und erreicht damit jedes Gelände, sogar Gebirge.'],
  bau: ['Gründe eine zweite Stadt', 'Mit Handwerk entstehen Städte und Weltwunder. Mehr Städte heißt mehr Platz zum Wachsen.'],
  wissen: ['Werde klüger', 'Wissen rückt auf der Wissensscheibe vor. Auf manchen Feldern steigt eine deiner Karten auf eine höhere Stufe.'],
  wehr: ['Vertreibe die Plünderer', 'Mit Wehr greifst du Plünderer und Gegner an. Auf einem hohen Platz ist dein Kampfwert am besten.'],
  handel: ['Schick deinen Händler los', 'Freie Orte belohnen Händler mit Handelsmarkern und einer Bündniskarte, die dauerhaft hilft.'],
};
const EVENT = {
  zug: 'Am Rundenende sind die Plünderer ein Feld weitergezogen. Sie überrennen Marker ohne Befestigung.',
  markt: 'Eben war Markttag: Jeder Clan bekam Handelsmarker. Beim Ausspielen einer Karte kannst du sie als +1 einsetzen.',
  rueck: 'Vertriebene Plünderer sind in ihre Lager zurückgekehrt. Bleib wachsam.',
};
const card = t => `#row [data-t="${t}"]`, act = d => `#acts [data-do="${d}"]`;
const start = () => ({ step: 0 });
const played = g => (g.stat ? g.types.filter(t => g.stat.p[ME].play[t] > 0) : []);

function resolving(g) {
  const r = g.res, none = !E.hexOptions(g).length;
  if (r.combat) return { title: 'Kampf', text: 'Beide Seiten würfeln und zählen ihren Wert dazu. Mit Handelsmarkern kannst du nachlegen.' };
  if (r.type === 'kultur') return r.left > 0 && !none ? { title: 'Wähle Felder', text: `Tippe leuchtende Felder an, noch ${r.left}. Felder mit einem runden Zeichen bringen dir einen Rohstoff für Weltwunder.` }
    : { title: 'Alles gelegt', text: 'Tippe auf „Fertig“.', aim: act('done') };
  if (r.type === 'bau') {
    if (!r.mode) return { title: 'Stadt oder Weltwunder?', text: 'Weltwunder sind am Anfang noch teuer. Gründe lieber eine Stadt.', aim: act('mode:city') };
    if (r.mode === 'city') return none ? { title: 'Kein Platz', text: 'Gerade passt kein Feld. Tippe auf „Nichts bauen“ und versuche es später.', aim: act('done') }
      : { title: 'Wähle den Bauplatz', text: 'Tippe ein leuchtendes Feld an. Gut sind Plätze mit viel freiem Land ringsum: Sind alle Nachbarfelder dein, gilt die Stadt als erschlossen.' };
    return { title: 'Weltwunder', text: 'Deine Produktion muss die Kosten decken. Handelsmarker und passende Rohstoffe helfen dabei. Reicht es nicht, tippe auf „Nichts bauen“.' };
  }
  if (r.type === 'wissen') return { title: 'Rücke vor', text: `Du kommst ${r.adv} Felder weit. Auf Feld 3 und 6 steigt jeweils eine Karte auf Stufe II.`, aim: act('go') };
  if (r.type === 'wehr') {
    if (!r.mode) return { title: 'Angreifen oder befestigen?', text: 'Greif an, solange dein Kampfwert hoch ist. Befestigen schützt deine Marker vor Plünderern.', aim: act('mode:attack') };
    if (r.mode === 'attack') return none ? { title: 'Kein Ziel mehr', text: 'In Reichweite ist niemand mehr. Tippe auf „Fertig“.', aim: act('done') }
      : { title: 'Wähle ein Ziel', text: `Rote Felder kannst du angreifen. Plünderer schützt nur ihr Gelände, sie sind leichte Beute. Freie Orte verteidigen sich mit 8. Dein Kampfwert ist ${r.base} plus Würfel.` };
    return none ? { title: 'Alles befestigt', text: 'Tippe auf „Fertig“.', aim: act('done') } : { title: 'Befestige Marker', text: 'Tippe eigene Marker an. Befestigte Marker schützen auch ihre Nachbarn.' };
  }
  if (r.type === 'handel') {
    if (r.sel == null) return { title: 'Wähle einen Händler', text: 'Tippe unten einen Händler an.', aim: '#acts' };
    return none ? { title: 'Nichts erreichbar', text: 'Für einen Handelsmarker kommt der Händler ein Feld weiter. Sonst tippe auf „Fertig“.', aim: act('done') }
      : { title: 'Schick den Händler los', text: 'Tippe ein leuchtendes Feld an. Am besten einen Freien Ort: das Dorf mit dem runden Zeichen. Ist er zu weit weg, geh ihm entgegen, der Händler bleibt stehen und zieht später weiter.' };
  }
  return null;
}
/** Tipp zum Stand der Partie: { title, text, aim?, next?, end? }. */
function tip(g) {
  if (!g.tut) return null;
  if (g.phase === 'over') return null;
  if (g.tut.step < TOUR.length && g.phase === 'choose' && g.round === 1) return Object.assign({ next: true }, TOUR[g.tut.step]);
  if (E.actor(g) !== ME) return { title: 'Die Sternleser sind am Zug', text: 'Sieh zu, wohin sie sich ausbreiten. Diesen Clan spielt der Computer, auf der leichten Stufe.' };
  if (g.phase === 'token') return { title: 'Lege Handelsmarker', text: 'Leg sie auf Karten, die du bald spielen willst. Jeder Marker zählt dort später +1.', aim: '#row' };
  if (g.phase === 'upgrade') return { title: 'Eine Karte wird besser', text: 'Tippe die Karte an, die aufsteigen soll. Kultur ist ein guter Anfang: Auf Stufe II legt sie drei Marker statt zwei.', aim: g.players[ME].lvl.kultur < g.queue[0].level ? card('kultur') : '#row' };
  if (g.phase === 'confirm') return { title: 'Zug beenden', text: 'Passt alles? Bis hierhin kannst du den ganzen Zug noch zurücknehmen, solange nicht gewürfelt wurde.', aim: act('end') };
  if (g.phase === 'resolve' && g.res) return resolving(g);
  if (g.phase !== 'choose') return null;
  const done = played(g), rest = g.players[ME].row.slice().reverse().filter(t => !done.includes(t));
  if (!rest.length) return { title: 'Du bist bereit', text: 'Du hast alle fünf Karten gespielt und kennst damit das Grundspiel. Schau nach, welche Siegkarten in Reichweite sind, und spiel diese Partie zu Ende. Oder starte gleich eine eigene.', end: true, aim: '#tools [data-do="sheet:victory"]' };
  const t = rest[0], ev = g.eventLog && g.eventLog.round === g.round - 1 ? EVENT[g.eventLog.ev] + ' ' : '';
  return { title: PLAY[t][0], text: `${ev}${PLAY[t][1]} Zieh die Karte ${E.TYPE_NAME[t].replace('\u00AD', '')} auf die Insel${t === 'wissen' ? '' : ', am besten auf ein leuchtendes Feld'}. Antippen zeigt dir, was sie kann.`, aim: card(t) };
}
return { GAME, LEVELS, TOUR, start, played, tip };
})();
if (typeof module !== 'undefined') module.exports = EilandLehre;
