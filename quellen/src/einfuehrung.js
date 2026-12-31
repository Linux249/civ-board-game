/* Eiland – Einführung in zwei Lektionen: das Grundspiel und Neuland. Jede ist eine echte Partie auf fester Insel gegen eine leichte KI,
   dazu ein Begleiter, der zum Stand der Partie passende Tipps gibt.
   Der Stand liegt in g.tut = { step, kurs, ev }: Schritt der Begrüßung, Lektion, schon erklärte Ereignisse. Der Begleiter schreibt nichts vor: Wer anders spielt, bekommt den Tipp dazu.
   Ein Tipp: { zug: Zeile darüber, title, text, tun: was jetzt zu tun ist, aim: Selektor des Knopfes, karte: Karte zum Ziehen,
               felder: [{ k, l }] Zeiger auf der Karte, next, end }. */
const EilandLehre = (() => {
'use strict';
const E = Eiland, ME = 0;
const spieler = () => [{ clan: 'hainbund', name: 'Hainbund' }, { clan: 'sternleser', name: 'Sternleser' }];
const LEVELS = [0, 1];      // Platz 1 Mensch, Platz 2 leichte KI
const name = t => E.TYPE_NAME[t].replace('\u00AD', '');
const heim = g => E.cityKeys(g, ME).find(k => g.hex[k].city.cap);
/** Das Feld aus der Liste, das der Hauptstadt am nächsten liegt. */
const nah = (g, ks) => { const h = heim(g); return ks.slice().sort((a, b) => E.dist(a, h) - E.dist(b, h))[0]; };
const wo = (g, f) => Object.keys(g.hex).filter(k => !g.hex[k].fog && f(g.hex[k], k));

const KURSE = {
  basis: {
    titel: 'Das Grundspiel', kurz: 'Fünf Züge, fünf Karten: Gebiet, Städte, Wissen, Kampf und Handel.', fertig: 'eiland.tut',
    game: { seed: 9, x: false, players: spieler() }, karten: ['kultur', 'bau', 'wissen', 'wehr', 'handel'],
    tour: [
      g => ({ title: 'Willkommen auf Eiland', text: 'Ich bin Eskil vom Hainbund und zeige dir deine ersten fünf Züge. Hier steht deine Hauptstadt. Von ihr aus wächst dein Reich.', felder: [{ k: heim(g), l: 'Hauptstadt' }] }),
      g => ({ title: 'Das findest du auf der Insel', text: 'Freie Orte handeln mit dir. Rohstoffe machen Weltwunder billiger. Und Plünderer überfallen, was ungeschützt ist.',
        felder: [{ k: nah(g, g.towns.map(t => t.k)), l: 'Freier Ort' }, { k: nah(g, wo(g, h => h.res)), l: 'Rohstoff' }, { k: nah(g, g.barbs.filter(b => b.pos).map(b => b.pos)), l: 'Plünderer' }] }),
      () => ({ title: 'So gewinnst du', text: 'Drei Siegkarten liegen aus, auf jeder stehen zwei Ziele. Erfülle auf jeder Karte eines davon, dann gewinnst du am Ende der Runde.', aim: '#tools [data-do="sheet:victory"]' }),
      () => ({ title: 'Eine Karte pro Zug', text: 'Je weiter rechts eine Karte liegt, desto stärker ist sie. Gespielt wandert sie ganz nach links, und die anderen rücken auf. Warten lohnt sich also.', aim: '#row' }),
    ],
    play: {
      kultur: ['Vergrößere dein Gebiet', 'Kultur legt Marker auf Felder neben deinem Gebiet. Auf Platz 5 erreicht sie jedes Gelände, sogar Gebirge.'],
      bau: ['Gründe eine zweite Stadt', 'Handwerk baut Städte und Weltwunder. Jede Stadt gibt dir neuen Platz zum Wachsen.'],
      wissen: ['Mach deine Karten besser', 'Wissen rückt auf der Wissensscheibe vor. Auf jedem dritten Feld steigt eine deiner Karten auf.'],
      wehr: ['Vertreibe die Plünderer', 'Wehr greift an oder befestigt deine Marker. Weit rechts ist dein Kampfwert am höchsten.'],
      handel: ['Schick deinen Händler los', 'In einem Freien Ort bekommt er Handelsmarker und eine Bündniskarte, die dauerhaft hilft.'],
    },
  },
  neuland: {
    titel: 'Neuland', kurz: 'Vier Züge mit Armeen, Nebel, Bezirken und Regierungsformen.', fertig: 'eiland.tut2',
    game: { seed: 5, x: true, players: spieler() }, karten: ['wehr', 'land', 'handel', 'kultur'], row: ['bau', 'wissen', 'kultur', 'handel', 'land', 'wehr'],
    tour: [
      g => ({ title: 'Willkommen in Neuland', text: 'Rund um die Insel liegt jetzt Nebel. Darin warten Rohstoffe, Festungen und noch mehr Plünderer. In vier Zügen zeige ich dir, was neu ist.', felder: [{ k: nah(g, Object.keys(g.hex).filter(k => g.hex[k].fog)), l: 'Nebel' }] }),
      () => ({ title: 'Vier von fünf', text: 'Fünf Siegkarten liegen aus, vier davon brauchst du. „Herr der Festen“ zählt nur, solange du das Ziel hältst.', aim: '#tools [data-do="sheet:victory"]' }),
      () => ({ title: 'Sechs Karten', text: 'Landbau ist neu, und Wehr bewegt jetzt Armeen. Die beiden Plätze ganz links zählen als Platz 1.', aim: '#row' }),
    ],
    play: {
      wehr: ['Schick deine Armee in den Nebel', 'Eine Armee zieht so viele Felder, wie der Platz ihrer Karte zeigt. Ihr letzter Schritt kann den Nebel lüften.'],
      land: ['Lege einen Bezirk an', 'Bezirke liegen direkt neben deinen Städten und bringen dir an jedem Markttag Handelsmarker.'],
      handel: ['Dein Händler hat die Wahl', 'Er zieht zu einem Freien Ort oder lüftet wie die Armee mit seinem letzten Schritt den Nebel.'],
      kultur: ['Nimm Neuland in Besitz', 'Kultur wirkt wie im Grundspiel. Aufgedeckte Felder kannst du genauso besiedeln wie die alte Insel.'],
    },
  },
};
/** Ereignisse, die beim ersten Mal erklärt werden. */
const EVENT = {
  zug: ['Die Plünderer sind gezogen', 'Das geschieht immer wieder am Ende einer Runde. Sie überrennen Marker und Städte. Befestigte Marker halten sie einmal auf.'],
  markt: ['Das war ein Markttag', 'Jeder Clan bekam Handelsmarker. Sie liegen auf deinen Karten. Spielst du so eine Karte, darfst du sie einsetzen, und jeder zählt +1.'],
};
const card = t => `#row [data-t="${t}"]`, act = d => `#acts [data-do="${d}"]`, wahl = d => `#wahl [data-do="${d}"]`;
const kursVon = g => KURSE[g.tut && g.tut.kurs] || KURSE.basis;
const start = kurs => ({ step: 0, kurs: KURSE[kurs] ? kurs : 'basis', ev: [] });
/** Legt die Fokuskarten so, wie die Lektion sie braucht. */
function richte(g) { const r = kursVon(g).row; if (r) g.players[ME].row = r.slice(); }
/** Karten der Lektion, die schon gespielt sind. */
const played = g => (g.stat ? kursVon(g).karten.filter(t => g.stat.p[ME].play[t] > 0) : []);
const offen = g => { const da = played(g), k = kursVon(g).karten; return g.players[ME].row.slice().reverse().filter(t => k.includes(t) && !da.includes(t)); };

/** Eskils Rat: das beste Feld aus ks für die laufende Karte. g ist der Stand nach dem Ausspielen. */
function rat(g, ks, type) {
  if (!ks.length) return null;
  const h = heim(g), land = k => E.neighbors(g, k).filter(n => { const x = g.hex[n]; return x.t !== 'wasser' && !x.fog && !x.city && x.town == null && x.owner == null; }).length;
  const orte = g.towns.filter(t => t.lord == null).map(t => t.k), weit = k => Math.min(...orte.map(o => E.dist(o, k)));
  const wert = {
    kultur: k => (g.hex[k].res ? 30 : 0) + (g.hex[k].nat != null ? 40 : 0) - 5 * E.dist(k, h),
    bau: k => 10 * land(k) - E.dist(k, h),
    wehr: k => { if (g.x) { if (g.hex[k].fog) return 100 - E.dist(k, h); if (!E.barbAt(g, k)) return -50; } return (E.barbAt(g, k) ? 50 : 0) - 3 * E.target(g, ME, k).dBonus; },
    handel: k => (g.hex[k].town != null ? 100 : g.hex[k].fog ? -20 : 0) - 5 * weit(k),
    land: k => 10 * Math.max(...Object.keys(E.DISTRICTS).map(d => E.districtYield(g, k, d))),
  }[type];
  return ks.slice().sort((a, b) => wert(b) - wert(a))[0];
}

function resolving(g) {
  const r = g.res, ks = E.hexOptions(g), none = !ks.length, k = none ? null : rat(g, ks, r.type), felder = k ? [{ k, l: 'Mein Rat' }] : [];
  if (r.combat) return { title: 'Kampf', text: 'Beide Seiten würfeln und zählen ihren Wert dazu. Bei Gleichstand hält die Verteidigung.' };
  if (r.type === 'kultur') return r.left > 0 && !none ? { title: r.left === 1 ? 'Noch 1 Marker' : `Lege ${r.left} Marker`, text: 'Liegt auf einem Feld ein Rohstoff, bekommst du ihn dazu.', tun: 'Tippe ein leuchtendes Feld an.', felder }
    : { title: 'Alles gelegt', tun: 'Tippe auf „Fertig“.', aim: act('done') };
  if (r.type === 'bau') {
    if (!r.mode) return { title: 'Stadt oder Weltwunder?', text: 'Weltwunder sind am Anfang noch teuer. Eine Stadt bringt dir jetzt mehr.', tun: 'Tippe auf „Stadt“.', aim: wahl('wahl:city') };
    if (r.mode === 'city') return none ? { title: 'Kein Platz', text: 'Gerade passt kein Feld für eine Stadt.', tun: 'Tippe auf „Nichts bauen“ und versuche es später.', aim: act('done') }
      : { title: 'Wähle den Bauplatz', text: 'Gut ist viel freies Land ringsum. Eine Stadt darf nie direkt neben einer anderen oder einem Freien Ort stehen. Weltwunder sind am Anfang noch zu teuer.', tun: 'Tippe ein leuchtendes Feld an.', felder };
    return { title: 'Weltwunder', text: 'Deine Produktion muss die Kosten decken. Handelsmarker zählen +1, passende Rohstoffe +2. Reicht es nicht, tippe auf „Nichts bauen“.' };
  }
  if (r.type === 'wissen') return { title: 'Rücke vor', text: `Du kommst ${r.adv} Felder weit. ${g.players[ME].tok.wissen ? 'Für jede Münze, die du einsetzt, geht es ein Feld weiter.' : 'Liegen Handelsmarker auf Wissen, bringt jeder ein Feld dazu.'}`, tun: `Tippe auf „${r.adv} Felder vorrücken“.`, aim: wahl('go') };
  if (r.type === 'wehr') {
    if (g.x) {
      if (r.sel == null) return { title: 'Wähle eine Armee', tun: 'Tippe unten eine Armee an.', aim: '#wahl' };
      return none ? { title: 'Kein Weg frei', tun: 'Tippe auf „Fertig“.', aim: act('done') }
        : { title: 'Wohin mit der Armee?', text: `Sie hat ${r.mp[r.sel]} Schritte. Gelbe Felder betritt sie, auf roten kämpft sie, helle deckt sie auf. Vor dem Nebel bleibt sie stehen.`, tun: g.hex[k].fog ? 'Tippe ein helles Nebelfeld an.' : 'Tippe ein markiertes Feld an.', felder };
    }
    if (!r.mode) return { title: 'Angreifen oder befestigen?', text: 'Dein Kampfwert ist gerade hoch, das ist die Gelegenheit. Befestigen schützt deine Marker vor Plünderern.', tun: 'Tippe auf „Angreifen“.', aim: wahl('wahl:attack') };
    if (r.mode === 'attack') return none ? { title: 'Kein Ziel mehr', tun: 'Tippe auf „Fertig“.', aim: act('done') }
      : { title: 'Wähle ein Ziel', text: `Du kämpfst mit ${r.base} plus Würfel. Plünderer schützt nur ihr Gelände, sie sind leichte Beute. Ein Freier Ort verteidigt sich mit 8. Statt anzugreifen, könntest du auch deine Marker befestigen.`, tun: 'Tippe ein rotes Feld an.', felder };
    return none ? { title: 'Alles befestigt', tun: 'Tippe auf „Fertig“.', aim: act('done') } : { title: 'Befestige Marker', text: 'Befestigte Marker schützen auch ihre Nachbarn.', tun: 'Tippe eigene Marker an.' };
  }
  if (r.type === 'land') {
    if (!r.mode) return { title: 'Bezirk oder Befestigung?', text: 'Je früher ein Bezirk steht, desto öfter bringt er dir etwas ein.', tun: 'Tippe auf „Bezirk“.', aim: wahl('wahl:district') };
    if (r.mode === 'district') return none ? { title: 'Kein Platz', tun: 'Tippe auf „Fertig“.', aim: act('done') }
      : { title: 'Wähle den Platz', text: 'Jede Art zählt ein anderes Gelände auf den Nachbarfeldern mit, aber nur, wenn das Feld dir gehört. Steht „+3“ auf einem Feld, bringen die Bezirke daneben dort den vollen Ertrag.', tun: 'Tippe ein leuchtendes Feld an.', felder };
    return { title: 'Befestige Marker', text: 'Befestigte Marker schützen auch ihre Nachbarn.', tun: 'Tippe eigene Marker an oder auf „Fertig“.' };
  }
  if (r.type === 'handel') {
    if (r.sel == null) return { title: 'Wähle einen Händler', tun: 'Tippe unten einen Händler an.', aim: '#wahl' };
    return none ? { title: 'Nichts erreichbar', text: 'Für einen Handelsmarker kommt der Händler ein Feld weiter.', tun: 'Sonst tippe auf „Fertig“.', aim: act('done') }
      : g.hex[k].town != null ? { title: 'Ein Freier Ort in Reichweite', text: 'Dort bekommst du 2 Handelsmarker und die Bündniskarte. Danach kehrt der Händler heim.', tun: 'Tippe den Freien Ort an.', felder }
        : { title: 'Geh ihm entgegen', text: 'Der Freie Ort ist noch zu weit weg. Der Händler bleibt unterwegs stehen und zieht beim nächsten Mal weiter.', tun: 'Tippe ein leuchtendes Feld an.', felder };
  }
  return null;
}
/** Was der Zug gebracht hat, bevor er endet. */
function rueckblick(g) {
  const p = g.players[ME], t = p.row[0], n = E.friendlyKeys(g, ME).length;
  const text = {
    kultur: `Dein Gebiet hat jetzt ${n} Felder. Kultur liegt nun ganz links, alle anderen Karten sind stärker geworden. Verklickt? Du kannst den Zug noch zurücknehmen.`,
    bau: `Du hast jetzt ${E.cityKeys(g, ME).length} Städte. Sind alle Nachbarfelder einer Stadt dein, gilt sie als erschlossen und bringt am Markttag mehr.`,
    wissen: `Du stehst auf Feld ${p.tech} der Wissensscheibe. Aufgestiegene Karten bleiben für den Rest der Partie besser.`,
    wehr: g.x ? 'Deine Armee bleibt auf der Insel stehen und schützt ihr Feld mit +2. Mit der nächsten Wehr-Karte zieht sie von dort weiter.' : `Bisher hast du ${p.kills} Plünderer vertrieben. Sie kommen später in ihre Lager zurück.`,
    handel: p.towns.length ? 'Die Bündniskarte wirkt ab jetzt immer. Tippe oben auf deinen Clan, dort siehst du alle deine Vorteile.' : 'Dein Händler wartet auf der Insel. Pass auf, dass ihn die Plünderer nicht erwischen.',
    land: 'Der Bezirk zahlt am nächsten Markttag das erste Mal aus. Jede Art darfst du nur einmal bauen.',
  }[t];
  return { title: 'Zug geschafft', text, tun: 'Tippe auf „Zug beenden“.', aim: act('end') };
}
/** Das Ziel, bei dem dem Spieler am wenigsten fehlt. */
function naechstesZiel(g) {
  const l = [];
  g.victory.forEach((vi, i) => { if (!g.players[ME].done[i]) for (const a of E.VICTORY[vi].ag) l.push(Object.assign({ a, karte: E.VICTORY[vi].name }, E.agendaProgress(g, ME, a))); });
  return l.sort((x, y) => y.have / y.need - x.have / x.need)[0] || null;
}
function abschluss(g) {
  const z = naechstesZiel(g), rat = z ? ` Am nächsten bist du bei „${z.karte}“: ${E.agendaText(g, z.a)}, du stehst bei ${z.have} von ${z.need}.` : '';
  return g.x ? { title: 'Jetzt kennst du alles', text: `Armeen, Bezirke, Nebel und Regierungen gehören dir. Festungen im Nebel nimmst du mit einer Armee ein.${rat}`, end: true }
    : { title: 'Du kannst Eiland spielen', text: `Alle fünf Karten hast du ausprobiert.${rat} Spiel zu Ende oder lerne gleich Neuland kennen.`, end: true };
}
/** Tipp zum Stand der Partie, siehe oben. */
function tip(g) {
  if (!g.tut || g.phase === 'over') return null;
  const K = kursVon(g), T = K.tour, da = played(g), rest = offen(g);
  if (g.tut.step < T.length && g.phase === 'choose' && g.round === 1) return Object.assign({ next: true, back: g.tut.step > 0, zug: `Überblick ${g.tut.step + 1} von ${T.length}` }, T[g.tut.step](g));
  if (E.actor(g) !== ME) return { title: 'Die Sternleser sind am Zug', text: 'Diesen Clan spielt der Computer. Schau zu, wohin er sich ausbreitet.' };
  if (g.phase === 'token') {
    const p = g.players[ME], cap = E.tokenCap(g, ME), ziel = rest.concat(p.row.slice().reverse()).find(t => p.tok[t] < cap);
    return { title: g.queue[0].n === 1 ? 'Verteile 1 Handelsmarker' : `Verteile ${g.queue[0].n} Handelsmarker`, text: `Jeder zählt später +1 für die Karte, auf der er liegt. ${name(ziel)} spielst du bald.`, tun: `Tippe ${name(ziel)} an.`, aim: card(ziel) };
  }
  if (g.phase === 'upgrade') {
    const kann = g.players[ME].row.filter(t => g.players[ME].lvl[t] < g.queue[0].level), t = kann.includes('kultur') ? 'kultur' : kann[kann.length - 1];
    return { title: 'Eine Karte steigt auf', text: t === 'kultur' ? 'Kultur ist ein guter Anfang: Auf Stufe II legt sie drei Marker statt zwei.' : 'Du darfst jede Karte wählen, die unter dieser Stufe liegt.', tun: `Tippe ${name(t)} an.`, aim: card(t) };
  }
  if (g.phase === 'gov') return { title: 'Regierungswechsel', text: 'Eine deiner beiden linken Karten wirkt ab jetzt einen Platz stärker. Beim nächsten Regierungswechsel darfst du neu wählen.', tun: 'Tippe eine der markierten Karten an.', aim: '#row .fc.can' };
  const zug = `Zug ${Math.min(da.length + 1, K.karten.length)} von ${K.karten.length}`;
  if (g.phase === 'confirm') return Object.assign(rueckblick(g), { zug: `Zug ${Math.max(1, da.length)} von ${K.karten.length}` });
  if (g.phase === 'resolve' && g.res) { const t = resolving(g); return t && Object.assign(t, { zug: `Zug ${Math.max(1, da.length)} von ${K.karten.length}, ${name(g.res.type)}` }); }
  if (g.phase !== 'choose') return null;
  const l = g.eventLog;
  if (l && l.round === g.round - 1 && EVENT[l.ev] && !(g.tut.ev || []).includes(l.ev)) return { zug: 'Eben passiert', title: EVENT[l.ev][0], text: EVENT[l.ev][1], next: true };
  if (!rest.length) return abschluss(g);
  const t = rest[0];
  return { zug, title: K.play[t][0], text: K.play[t][1], tun: t === 'kultur' ? `Zieh ${name(t)} auf das Feld mit dem Pfeil.` : `Zieh ${name(t)} irgendwo auf die Insel.`, aim: card(t), karte: t };
}
/** „Weiter“ und „Zurück“ in den Tipps, die nur etwas erklären. */
function weiter(g, d = 1) {
  const u = g.tut; if (!u) return;
  if (u.step < kursVon(g).tour.length && g.round === 1) u.step = Math.max(0, u.step + d);
  else if (g.eventLog) u.ev = [...(u.ev || []), g.eventLog.ev];
}
return { KURSE, LEVELS, kursVon, start, richte, played, tip, rat, weiter };
})();
if (typeof module !== 'undefined') module.exports = EilandLehre;
