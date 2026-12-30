// ---------- Gespeicherte Partien ----------
/* build.py setzt diese Datei in ui.js ein. Jede Partie an diesem Gerät liegt unter einem eigenen Schlüssel im Browser und trägt ihre Kennung (g.partie)
   und die Zeit des letzten Zugs (g.zeit) in sich. Eine neue ersetzt also keine alte, auch nicht aus einem anderen Tab.
   Laufende Partien liegen als ganzer Spielstand da. Beendete bleiben zum Nachschauen, platzsparend gepackt: { kurz: Angaben für die Liste, ruhm, s: siehe pack() in net.js }.
   Beendete Online-Partien hebt der Server auf (siehe „Archiv“ in tische.js); geöffnet tragen sie g.fern und werden hier nie gespeichert.
   Jeder Tab merkt sich, welche Partie er zuletzt offen hatte. ALT ist der einzige Speicherplatz von früher; was dort liegt, zieht beim Start um. */
const partien = (() => {
  const ALT = 'eiland.save.v1', VOR = 'eiland.partie.', TAB = 'eiland.partie';
  let liste = null, gemeldet = false;
  const neueId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const gut = o => !!o && (o.v === 1 || o.v === 2) && !!o.hex && !!o.players;
  const lies = k => { try { const o = JSON.parse(localStorage.getItem(k) || 'null'); return gut(o) || (o && o.kurz && typeof o.s === 'string') ? o : null; } catch (_) { return null; } };
  /** Was die Liste von einer Partie zeigt. */
  function kurz(o) {
    if (o.kurz) return o.kurz;
    const ich = o.players.find(p => !p.ki) || o.players[0];
    return { id: o.partie, zeit: o.zeit || 0, round: o.round, clan: ich.clan, players: o.players.map(p => ({ name: p.name, clan: p.clan, ki: p.ki || 0 })), sturm: !!o.sturm, tut: !!o.tut, x: !!o.x, form: o.form, len: o.len,
      vorbei: o.phase === 'over', sieger: o.winner == null ? null : o.winner, ende: (o.sturm && o.sturm.ende) || null };
  }
  /** Macht aus einem gepackten Eintrag wieder einen Spielstand. */
  function auspacken(e) {
    try { const o = N.unpack(e.s); o.players.forEach((p, i) => { p.ki = e.kurz.players[i].ki; }); return Object.assign(o, { partie: e.kurz.id, zeit: e.kurz.zeit, ruhm: e.ruhm || [] }); } catch (_) { return null; }
  }
  function umzug() {
    const o = lies(ALT); if (!gut(o)) return;
    const roh = store.get(ALT); if (!o.partie) o.partie = neueId();
    if (!o.zeit) o.zeit = Date.now();
    try { localStorage.removeItem(ALT); localStorage.setItem(VOR + o.partie, JSON.stringify(o)); } catch (_) { store.set(ALT, roh); return; }
    tabStore.set(TAB, o.partie); liste = null;
    const t = store.get('eiland.taten.hier'); if (t) store.set('eiland.taten.hier', t.replace('"spiel":"hier"', `"spiel":"${o.partie}"`));      // schon gelesene Angriffe bleiben gelesen
  }
  /** Alle Partien an diesem Gerät, die zuletzt gespielte vorn. */
  function alle() {
    if (liste) return liste;
    liste = [];
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(VOR)) { const o = lies(k); if (o) liste.push(kurz(o)); } } } catch (_) {}
    return liste.sort((a, b) => b.zeit - a.zeit);
  }
  function sichere(o) {
    if (!o.partie) o.partie = neueId();
    o.zeit = Date.now(); tabStore.set(TAB, o.partie);
    try { localStorage.setItem(VOR + o.partie, JSON.stringify(o.phase === 'over' ? { kurz: kurz(o), ruhm: o.ruhm, s: N.pack(o) } : o)); gemeldet = false; }
    catch (_) { if (!gemeldet) toast('Der Browser hat keinen Platz mehr für diese Partie. Lösche unter „Meine Partien“ eine alte, dann klappt es wieder.'); gemeldet = true; }
    liste = null;
  }
  function weg(id) { store.set(VOR + id, null); if (tabStore.get(TAB) === id) tabStore.set(TAB, null); liste = null; }
  /** Die Partie mit dieser Kennung. Ohne Kennung die laufende, die in diesem Tab zuletzt offen war, sonst die jüngste laufende; beendet: Die im Tab darf auch zu Ende sein. */
  function hole(id, beendet) {
    const auf = i => { let o = lies(VOR + i); if (o && o.kurz) o = auspacken(o); if (o) tabStore.set(TAB, i); return o; };
    if (id) return auf(id);
    const t = tabStore.get(TAB), l = alle(), da = l.find(p => p.id === t && (beendet || !p.vorbei)) || l.find(p => !p.vorbei);
    return da ? auf(da.id) : null;
  }
  /** Liegt genau dieser Stand im Browser? Sonst ginge er beim Wechseln verloren. */
  const sicher = o => { const p = o.partie && alle().find(x => x.id === o.partie); return !!p && p.zeit >= o.zeit; };
  window.addEventListener('storage', e => { if (e.key && !e.key.startsWith(VOR)) return; liste = null; if (draussen) { if (seite === 'partien' && !unter) neuZeigen(); else zeigeHaupt(); } });
  return { umzug, alle, sichere, weg, hole, sicher, kurz };
})();

/** Die laufenden Partien an diesem Gerät. Lässt der Browser nichts speichern, steht wenigstens die offene da. */
function hiesige() { const l = partien.alle().filter(p => !p.vorbei); return lokal() && !l.some(p => p.id === g.partie) ? [partien.kurz(g), ...l] : l; }
const verlustText = () => (lokal() && !partien.sicher(g) ? `Deine Partie aus Runde ${g.round} ließ sich nicht speichern und geht dabei verloren.` : '');

/** Beendete Online-Partien: null, bis sie geladen sind. */
const archiv = { liste: null, uid: null, fehler: false };
const archivDa = () => !!(net.be && net.be.archiv && net.be.me);
function ladeArchiv() {
  if (!archivDa()) { archiv.liste = null; return; }
  const uid = net.be.uid; if (archiv.uid !== uid) Object.assign(archiv, { liste: null, uid });
  const fertig = (liste, fehler) => { if (archiv.uid !== uid) return; Object.assign(archiv, { liste, fehler }); const el = $('beendet'); if (el && modal === 'partien') el.innerHTML = beendetHtml(); };
  net.be.archiv().then(l => fertig(l, false), () => fertig(archiv.liste, true));
}
/** Kopf eines Tischs aus dem Archiv, in derselben Form wie kurz(). */
function fernKurz({ id, meta: m }) {
  const ich = m.seats.findIndex(s => s && s.uid === net.be.uid);
  return { id, fern: true, zeit: m.at, round: m.round, clan: m.seats[ich < 0 ? 0 : ich].clan, ich, players: m.seats.map(s => ({ name: s.name, clan: s.clan, ki: s.ki || 0 })), sturm: !!m.sturm, x: m.x, form: m.form, len: m.len, vorbei: m.status === 'over', sieger: m.sieger, ende: m.ende };
}
/** Wie die Partie ausging. */
function ausgang(p) {
  if (!p.vorbei) return 'Nicht zu Ende gespielt';
  if (p.sturm) return p.ende === 'sieg' ? 'Gemeinsam gewonnen' : 'Gemeinsam verloren';
  const s = p.players[p.sieger]; if (!s) return 'Beendet';
  const allein = p.fern || p.players.filter(x => !x.ki).length === 1;
  return allein && s.clan === p.clan ? 'Du hast gewonnen' : `${esc(s.name)} gewinnt`;
}
function partieKarte(p) {
  const C = E.CLANS[p.clan], lief = !p.fern && !p.vorbei, gut = /^Du hast|gewonnen$/.test(ausgang(p));
  return `<div class="card gcard gspart" style="--c:${C.color}">${clanArt(p.clan)}<div class="gsinn"><div class="ghead"><b>${lief ? C.name : ausgang(p)}</b>${!lief && gut ? icon('u-krone', 'gskrone') : ''}<span class="ginfo">${lief || !p.vorbei ? `Runde ${p.round}` : `nach ${plural(p.round, 'Runde', 'Runden')}`}</span></div>
<div class="gstags"><span class="tag">${icon(p.fern ? 'u-leute' : 'u-haus')}${p.fern ? 'Online' : 'An diesem Gerät'}</span>${p.tut ? '<span class="tag">Einführung</span>' : ''}<span class="tag">${p.x ? 'Neuland' : 'Grundspiel'}</span>${p.sturm ? `<span class="tag">${icon('p-camp')}Gemeinsam</span>` : ''}${E.FORMEN[p.form] && p.form !== 'insel' ? `<span class="tag">${E.FORMEN[p.form].name}</span>` : ''}${E.lenOf(p) !== 2 ? `<span class="tag">${E.LENGTHS[p.len]}</span>` : ''}</div>
<div class="prog">${p.players.map(x => `<span class="pg" style="--c:${E.CLANS[x.clan].color}"><i></i>${esc(x.name)}${x.ki ? ' <small>KI</small>' : ''}</span>`).join('')}</div>
<div class="gfoot"><small>${p.vorbei ? 'Beendet' : 'Letzter Zug'} ${ago(p.zeit || Date.now())}</small><span class="gact"><button class="btn" data-do="loesche:${p.id}" aria-label="Partie löschen: ${C.name}, Runde ${p.round}">${icon('u-x')}Löschen</button><button class="btn${lief ? ' pri' : ''}" data-do="${p.fern ? 'ansehen' : 'weiter'}:${p.id}">${icon(lief ? 'u-los' : 'u-auge')}${lief ? 'Weiterspielen' : 'Ansehen'}</button></span></div></div></div>`;
}
const beendete = () => [...partien.alle().filter(p => p.vorbei), ...(archivDa() && archiv.liste || []).map(fernKurz)].sort((a, b) => b.zeit - a.zeit);
function beendetHtml() {
  const l = beendete(), laedt = archivDa() && !archiv.liste && !archiv.fehler;
  const hinweis = archiv.fehler && archivDa() ? 'Deine Online-Partien ließen sich gerade nicht laden.' : laedt ? 'Online-Partien werden geladen …' : net.be && net.be.archiv && !net.be.me ? 'Melde dich an, dann stehen hier auch deine Online-Partien.' : '';
  return `<h3>Beendet <span class="gcount">${l.length}</span></h3>${l.length ? `<div class="stack">${l.map(partieKarte).join('')}</div>` : laedt ? '' : '<p class="note">Noch keine. Jede Partie, die du zu Ende spielst, bleibt hier mit Ergebnis, Insel und Zeitraffer stehen.</p>'}${hinweis ? `<p class="note">${hinweis}</p>` : ''}`;
}
/** Menüseite mit allen Partien: laufende an diesem Gerät und online, darunter die beendeten zum Nachschauen. */
function openPartien() {
  const l = hiesige(), on = ownTables(), n = l.length + on.length;
  show(head('Meine Partien', 'Spiel weiter oder schau dir an, wie es ausging.', 'u-log')
    + (n ? `<h3>Laufend <span class="gcount">${n}</span></h3><div class="stack">${on.map(t => gameCard(t, true)).join('')}${l.map(partieKarte).join('')}</div>` : '')
    + `<div id="beendet">${beendetHtml()}</div>`, 'partien');
  ladeArchiv();
}
/** Zeigt eine beendete Online-Partie: Ergebnis, Insel, Statistik und Zeitraffer. Ziehen kann man darin nicht. */
function ansehen(id) {
  if (!archivDa() || !/^[\w-]+$/.test(id)) return;
  return guard(async () => {
    const { meta, state } = await net.be.archivEins(id);
    let ng = null; try { ng = N.unpack(state.s); } catch (_) {}
    if (!meta || !ng || ng.players.length !== meta.seats.filter(Boolean).length) { toast('Der Spielstand dieser Partie ist nicht lesbar.'); return; }
    if (net.code) dropTable();
    ng.players.forEach((p, i) => { p.name = meta.seats[i].name; p.ki = meta.seats[i].ki || 0; });
    zeigeStand(Object.assign(ng, { fern: id, ruhm: meta.ruhm }));
    geheRein(); lastSig = null; render(); fit(); pending();
    if (g.phase !== 'over') toast('Diese Partie wurde nicht zu Ende gespielt. Du siehst ihren letzten Stand.');
  });
}
/** Fragt erst nach, mit „ja.“ davor wird gelöscht. */
function loesche(arg) {
  const ja = arg.startsWith('ja.'), id = ja ? arg.slice(3) : arg, p = [...hiesige(), ...beendete()].find(x => x.id === id);
  if (!p) return neuZeigen();
  if (!ja) {
    const text = p.fern ? 'Sie verschwindet nur aus deiner Liste, bei den anderen bleibt sie stehen.' : 'Sie lässt sich danach nicht zurückholen.';
    show(head('Partie löschen?', `${E.CLANS[p.clan].name}, Runde ${p.round}. ${text}`, 'u-x') + `<div class="btns"><button class="btn red big" data-do="loesche:ja.${id}">${icon('u-x')}Partie löschen</button><button class="btn big" data-do="seite:partien">${icon('u-zurueck')}Behalten</button></div>`);
    unter = true; zeigeHaupt(); return;
  }
  if (p.fern) return guard(async () => { await net.be.archivWeg(id); archiv.liste = (archiv.liste || []).filter(e => e.id !== id); zuSeite('partien'); toast('Partie gelöscht.'); });
  partien.weg(id);
  if (!net.code && g.partie === id) { holeLokal(); lastSig = null; render(); fit(); }
  zuSeite('partien'); demo(); toast('Partie gelöscht.');
}
