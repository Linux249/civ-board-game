// ---------- Hauptmenü ----------
/* build.py setzt diese Datei in ui.js ein, sie benutzt also dessen Helfer.
   Außerhalb einer Partie („draussen“) steht links die Menüspalte (#haupt), daneben die gewählte Seite im selben Dialogfeld wie im Spiel (#sheet).
   Dahinter liegt die Insel: die eigene Partie, sonst eine, die KI-Clans zur Zierde spielen. */
let draussen = false, seite = '', unter = false, teil = 'clans', neuOffen = false;      // unter: Unterseite offen, etwa ein Clan; teil: Abschnitt der Seite „Neue Partie“
const SEITEN = {
  solo() { tab = 'local'; openSetup(); },
  online() { tab = 'online'; openSetup(); },
  clans() { show(head('Die Clans', 'Tippe auf ein Bild und lies, wer dort lebt und wie der Clan spielt.', 'v-krone') + gallery(), null, 'wide'); },
  ruhm() { halle.ort = net.st === 'none' ? 'geraet' : 'online'; halle.mon = null; halle.len = 0; openHalle(); },
  regeln() { SHEETS.rules(); },
  opt: openOptionen, konto: openKonto,
};
/** Merkt sich für diesen Tab, dass man in einer Partie oder an einem Tisch ist: Neu laden führt dann zurück und nicht ins Menü. */
const DRIN = 'eiland.drin';
function merkeOrt() { try { if (!draussen || net.code) sessionStorage.setItem(DRIN, '1'); else sessionStorage.removeItem(DRIN); } catch (_) {} }
const warDrin = () => { try { return sessionStorage.getItem(DRIN) === '1'; } catch (_) { return false; } };

/** Verlässt das Spielbrett. Eine Partie an diesem Gerät steht still, bis man zurückkommt. */
function geheRaus() {
  if (draussen) return;
  filmAus(); clearTimeout(kiTimer); draussen = true; document.body.classList.add('draussen');
  $('haupt').hidden = false; merkeOrt(); hideTip(); if (brett3d) brett3d.buehne(true); fit(); netStart(); if (net.be && !net.code) watchList(true); demo();
}
/** Zurück ans Brett. */
function geheRein() {
  if (!draussen) return;
  draussen = false; seite = ''; clearTimeout(demoT); document.body.classList.remove('draussen', 'mitseite');
  $('haupt').hidden = true; hide(); merkeOrt(); if (brett3d) brett3d.buehne(false);
}
/** Öffnet eine Seite des Menüs, ohne Namen das Menü selbst. */
function zuSeite(s) {
  if (modal === 'setup') syncSetup();
  geheRaus(); seite = SEITEN[s] ? s : '';
  if (seite) SEITEN[seite](); else hide();
  zeigeHaupt();
}
/** Baut die offene Seite neu, etwa nach dem Anmelden. */
const neuZeigen = () => zuSeite(seite);
/** Aus der Partie ins Hauptmenü. Am Online-Tisch bleibt der Platz, nur die Verbindung endet. */
function insMenue() {
  if (net.code && net.live) return guard(async () => { await settle(); leaveTable(); zuSeite(''); });
  zuSeite('');
}
const lokal = () => !preview && !net.code && g.phase !== 'over' && !g.players.every(p => kiOf(p.id));
function weiter() {
  if (preview || net.code) return;
  geheRein(); lastSig = null; render(); fit(); pending();
}

/** Karten zum Weiterspielen: der eigene Tisch und die Partie an diesem Gerät. */
function weiterHtml() {
  const karte = (act, k, titel, text) => `<button class="hweiter" data-do="${act}" style="--c:${E.CLANS[k].color}">${clanArt(k)}<span><b>${titel}</b><small>${text}</small></span>${v('u-los')}</button>`;
  const t = net.code && net.meta && net.meta.status !== 'over' ? net.meta : ownTable();
  let o = '';
  if (t && net.be) {
    const s = t.seats.find(x => x && x.uid === net.be.uid), dran = t.uhr && t.seats[t.uhr.wer] === s;
    o += karte(net.code ? 'seite:online' : 'watch:' + t.code, (s || t.seats.find(Boolean) || { clan: 'morgenflut' }).clan, t.status === 'lobby' ? 'Zum Tisch' : 'Weiterspielen', t.status === 'lobby' ? `Tisch ${t.code} wartet auf den Start` : `Online, Tisch ${t.code}, Runde ${t.round || 1}${dran ? '. Du bist dran' : ''}`);
  }
  if (lokal()) { const p = g.players.find(x => !kiOf(x.id)); o += karte('weiter', p.clan, g.tut ? 'Einführung fortsetzen' : 'Weiterspielen', `${g.sturm ? 'Gemeinsam' : 'An diesem Gerät'}, ${E.CLANS[p.clan].name}, Runde ${g.round}`); }
  return o;
}
function onlineText() {
  if (net.st === 'none') return 'Hier gerade nicht erreichbar';
  if (net.st !== 'ready' || !net.tables) return 'Jeder an seinem Gerät';
  const n = net.tables.filter(t => t.status === 'lobby').length, l = net.tables.filter(t => t.status === 'play').length;
  return n || l ? [n && plural(n, 'offener Tisch', 'offene Tische'), l && plural(l, 'laufende Partie', 'laufende Partien')].filter(Boolean).join(', ') : 'Eröffne den ersten Tisch';
}
let hauptSig = '';
function zeigeHaupt() {
  if (!draussen) return;
  const w = weiterHtml(), me = net.be && net.be.me, neu = lehreOffen(), an = s => (seite === s ? ' aria-current="page"' : '');
  const gross = (s, ic, titel, text, act = 'seite:' + s) => `<button class="hg${s === 'solo' && !w && !neu ? ' pri' : ''}" data-do="${act}"${an(s)}><i class="hsech">${v(ic)}</i><span><b>${titel}</b><small>${text}</small></span></button>`;
  const klein = (s, ic, titel) => `<button class="hk" data-do="seite:${s}"${an(s)}>${v(ic)}<span>${titel}</span></button>`;
  const html = `<h1><button data-do="seite:" aria-label="Eiland, Hauptmenü">Ei<span>l</span>and</button></h1><p class="hspruch">Eine Insel, sechs Clans und viel Nebel.</p>
<nav aria-label="Hauptmenü">${w}${lehreTop()}${gross('solo', 'v-wuerfel', 'Neue Partie', 'Gegen die KI oder reihum an einem Gerät')}${gross('online', 'v-buendnis', 'Online spielen', onlineText())}
<div class="hklein">${neu ? '' : `<button class="hk" data-do="lehre:start">${v('u-los')}<span>Einführung</span></button>`}${klein('clans', 'v-krone', 'Clans')}${klein('ruhm', 'u-pokal', 'Ruhmeshalle')}${klein('regeln', 'u-log', 'Regeln')}${klein('opt', 'u-ton', 'Einstellungen')}${neu ? '' : klein('konto', 'v-armee', 'Konto')}</div></nav>
<button class="hich" data-do="seite:konto"${an('konto')}>${me ? `<i class="hda"></i><span>Angemeldet als <b>${esc(me.name)}</b></span>` : `<i></i><span>${net.st === 'none' ? 'Du spielst ohne Konto' : net.st === 'ready' ? 'Nicht angemeldet. <b>Anmelden</b>' : 'Verbindung wird gesucht …'}</span>`}</button>`;
  document.body.classList.toggle('mitseite', !!seite);
  $('hzurueck').lastElementChild.textContent = unter ? 'Zurück' : 'Hauptmenü';
  if (html === hauptSig) return;
  hauptSig = html;
  const a = document.activeElement, war = a && $('haupt').contains(a) ? a.dataset.do : null;
  $('haupt').innerHTML = html;
  if (war) { const x = $('haupt').querySelector(`[data-do="${war}"]`); if (x) x.focus({ preventScroll: true }); }
}

function openKonto() {
  let b;
  if (net.st === 'none') b = '<p class="note">Der Eiland-Server ist hier nicht erreichbar. An einem Gerät spielst du auch ohne Konto, deine Erfolge bleiben dann in diesem Browser.</p>';
  else if (net.st !== 'ready') b = '<p class="note">Verbindung wird gesucht …</p>';
  else b = `<p class="lead">${net.be.me ? 'Unter diesem Namen sitzt du an Online-Tischen und stehst in der Ruhmeshalle.' : 'Mit einem Konto spielst du online und sammelst Ruhm in der gemeinsamen Bestenliste.'}</p><div id="mebox">${meHtml()}</div>`;
  show(head('Konto', '', 'v-armee') + b, 'konto');
}
function openOptionen() {
  const push = melden.moeglich() ? melden.zeile() : `<p class="note">${net.st === 'ready' && !net.be.me ? 'Melde dich an, damit Eiland dich rufen kann, sobald du am Zug bist.' : 'Nachrichten gibt es nur für Online-Partien und in Browsern, die sie unterstützen.'}</p>`;
  show(head('Einstellungen', 'Sie gelten für dieses Gerät.', 'u-ton') + `<h3>Töne und Musik</h3>${EilandTon.dialog()}
<h3>Spielbrett</h3><div class="seg tabs" role="group" aria-label="Ansicht des Spielbretts"><button data-do="sicht:3" aria-pressed="${!!brett}">3D</button><button data-do="sicht:2" aria-pressed="${!brett}">Flache Karte</button></div><p class="note">Die flache Karte läuft auch auf älteren Geräten flüssig. Am Rechner verschiebst du die Karte durch Ziehen oder mit den Tasten W, A, S und D.</p>
<h3>Nachrichten</h3>${push}`, 'opt');
  EilandTon.zeige();
}

// ---------- Die Insel hinter dem Menü ----------
let demoT = 0, demoZiel = null;      // demoZiel: Stand, der gerade im Hintergrund vorausgerechnet wird
const DEMO_AB = 6;
function demoSchritt(d) { const a = d.phase !== 'over' && EilandKI.choose(d, 1); return !!a && EilandStat.act(d, a).ok; }
/** Lässt die Clans hinter dem Menü spielen: erst im Stillen bis zur sechsten Runde, dann Schritt für Schritt. Gespeichert wird davon nichts. */
function demo() {
  clearTimeout(demoT);
  if (!draussen || !preview) { demoZiel = null; return; }
  if (g.round < DEMO_AB) {
    if (!demoZiel || demoZiel.von !== g) { const d = JSON.parse(JSON.stringify(g)); EilandStat.begin(d); demoZiel = { von: g, d }; }
    const d = demoZiel.d, t = performance.now(); let gut = true;
    while (gut && d.round < DEMO_AB && performance.now() - t < 12) gut = demoSchritt(d);
    if (d.round >= DEMO_AB) { g = d; demoZiel = null; renderMap(); } else if (!gut) return;
    demoT = setTimeout(demo, 30); return;
  }
  if (calm()) return;
  demoT = setTimeout(() => {
    if (!draussen || !preview) return;
    if (!document.hidden) { if (demoSchritt(g)) renderMap(); else { g = previewGame(setup.form); renderMap(); } }
    demo();
  }, 1000);
}
