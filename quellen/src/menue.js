// ---------- Hauptmenü ----------
/* build.py setzt diese Datei in ui.js ein, sie benutzt also dessen Helfer.
   Außerhalb einer Partie („draussen“) steht links die Menüspalte (#haupt), daneben die gewählte Seite im selben Dialogfeld wie im Spiel (#sheet).
   Dahinter liegt die Insel: die eigene Partie, sonst eine, die KI-Clans zur Zierde spielen. */
let draussen = false, seite = '', unter = false, teil = 'clans', neuOffen = false;      // unter: Unterseite offen, etwa ein Clan; teil: Abschnitt der Seite „Neue Partie“
const SEITEN = {
  solo() { tab = 'local'; openSetup(); },
  online() { tab = 'online'; openSetup(); },
  clans() { show(head('Die Clans', 'Tippe auf ein Bild und lies, wer dort lebt und wie der Clan spielt.', 'u-krone') + gallery(), null, 'wide'); },
  ruhm() { halle.ort = net.st === 'none' ? 'geraet' : 'online'; halle.mon = null; halle.len = 0; openHalle(); },
  regeln() { openRegeln(); }, lehre: openLehre, partien: openPartien,
  opt: openOptionen, konto: openKonto,
};
/** Merkt sich für diesen Tab, dass man in einer Partie oder an einem Tisch ist: Neu laden führt dann zurück und nicht ins Menü. */
const DRIN = 'eiland.drin';
function merkeOrt() { try { if ((!draussen && !g.fern) || net.code) sessionStorage.setItem(DRIN, '1'); else sessionStorage.removeItem(DRIN); } catch (_) {} }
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
  if (g.fern) { holeLokal(); lastSig = null; render(); }      // eine Partie aus dem Online-Archiv war nur zu Besuch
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
const lokal = () => !preview && !net.code && !g.fern && g.phase !== 'over' && !g.players.every(p => kiOf(p.id));
/** Zurück in eine Partie an diesem Gerät, ohne Kennung in die offene. Hat ein anderer Tab an ihr weitergespielt, gilt der neuere Stand. */
function weiter(id = g.partie) {
  if (net.code) { if (net.live) return guard(async () => { await settle(); dropTable(); holeLokal(id); weiter(); }); dropTable(); }
  const s = partien.alle().find(p => p.id === id);
  if (s && (preview || g.partie !== id || s.zeit > g.zeit)) holeLokal(id);
  if (preview || g.partie !== id) return neuZeigen();
  geheRein(); lastSig = null; render(); fit(); pending();
}

/** Die anderen am Tisch, damit sich mehrere Partien auseinanderhalten lassen. */
function mitWem(t) {
  const l = t.seats.filter(s => s && s.uid !== N.FREI && s.uid !== net.be.uid).map(s => esc(s.name) + (s.ki ? ' (KI)' : ''));
  return l.length ? `${t.sturm ? 'mit' : 'gegen'} ${l.length > 2 ? `${l[0]} und ${l.length - 1} weitere` : l.join(' und ')}` : 'gerade ohne Mitspieler';
}
/** Karten zum Weiterspielen: die eigenen Tische, wartende zuerst, und die zuletzt gespielte an diesem Gerät. Ab dem dritten Tisch und zu den übrigen Partien hier führt je ein Knopf zur ganzen Liste. */
function weiterHtml() {
  const karte = (act, k, titel, text, dran) => `<button class="hweiter${dran ? ' dran' : ''}" data-do="${act}" style="--c:${E.CLANS[k].color}">${clanArt(k)}<span><b>${titel}</b><small>${text}</small></span>${v('u-los')}</button>`;
  const hier = net.code && net.meta && net.meta.status !== 'over' ? net.meta : null, tische = [...(hier ? [hier] : []), ...andere()], rest = tische.splice(2);
  let o = '';
  for (const t of tische) {
    const s = t.seats.find(x => x && x.uid === net.be.uid), lobby = t.status === 'lobby', da = wartet(t);
    o += karte(t === hier ? 'seite:online' : 'watch:' + t.code, (s || t.seats.find(Boolean) || { clan: 'morgenflut' }).clan, lobby ? 'Zum Tisch' : da ? dranText(t) : 'Weiterspielen', lobby ? `Tisch ${t.code} wartet auf den Start` : `Tisch ${t.code}, Runde ${t.round || 1}, ${mitWem(t)}${da ? '' : '. ' + esc(dranText(t))}`, da);
  }
  if (rest.length) { const n = rest.filter(wartet).length; o += `<button class="hmehr" data-do="${net.code ? 'leave' : 'seite:online'}">${v('u-leute')}<span>${plural(rest.length, 'weitere Partie', 'weitere Partien')}${n ? `, <b>${n === 1 ? '1 wartet' : n + ' warten'} auf dich</b>` : ''}</span></button>`; }
  const [p, ...mehr] = hiesige();
  if (p) o += karte('weiter:' + p.id, p.clan, p.tut ? 'Einführung fortsetzen' : 'Weiterspielen', `${p.sturm ? 'Gemeinsam' : p.szene ? szenenName(p) : 'An diesem Gerät'}, ${E.CLANS[p.clan].name}, Runde ${p.round}`);
  if (mehr.length) o += `<button class="hmehr" data-do="seite:partien">${v('u-wuerfel')}<span>${plural(mehr.length, 'weitere Partie', 'weitere Partien')} an diesem Gerät</span></button>`;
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
<nav aria-label="Hauptmenü">${w}${lehreTop()}${gross('solo', 'u-wuerfel', 'Neue Partie', 'Gegen die KI oder reihum an einem Gerät')}${gross('online', 'u-leute', 'Online spielen', onlineText())}
<div class="hklein">${me || partien.alle().length ? klein('partien', 'u-log', 'Meine Partien') : ''}${neu ? '' : klein('lehre', 'u-kompass', 'Einführung')}${klein('clans', 'u-krone', 'Clans')}${klein('ruhm', 'u-pokal', 'Ruhmeshalle')}${klein('regeln', 'u-buch', 'Regeln')}${klein('opt', 'u-regler', 'Einstellungen')}${neu ? '' : klein('konto', 'u-person', 'Konto')}</div></nav>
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
  else b = `<p class="lead">${net.be.me ? 'Unter diesem Namen sitzt du an Online-Tischen und stehst in der Ruhmeshalle.' : 'Mit einem Konto spielst du online und sammelst Ruhm in der gemeinsamen Bestenliste.'}</p><div id="mebox">${meHtml()}</div>${verbundenHtml()}`;
  show(head('Konto', '', 'u-person') + b, 'konto');
}
function openOptionen() {
  const push = melden.moeglich() ? melden.zeile() : `<p class="note">${net.st === 'ready' && !net.be.me ? 'Melde dich an, damit Eiland dich rufen kann, sobald du am Zug bist.' : 'Nachrichten gibt es nur für Online-Partien und in Browsern, die sie unterstützen.'}</p>`;
  show(head('Einstellungen', 'Sie gelten für dieses Gerät.', 'u-regler') + `<h3>Töne und Musik</h3>${EilandTon.dialog()}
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
