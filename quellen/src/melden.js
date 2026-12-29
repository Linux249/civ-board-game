// ---------- Push-Nachrichten ----------
/* Wird in ui.js eingesetzt. Jedes Gerät schaltet sie für sich ein; der Server (push.js) merkt es sich beim Konto.
   Auf iPhone und iPad gibt es Push nur für Seiten, die auf dem Home-Bildschirm liegen und von dort geöffnet sind. Dort ist man zunächst nicht angemeldet:
   Die Web-App hat einen eigenen Speicher, getrennt von Safari. */
const melden = (() => {
  const push = () => (net.be && net.be.me && net.be.push) || null;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const kann = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
  const AN = 'eiland.push';      // Kennung des Kontos, für das dieses Gerät Nachrichten bekommt
  let sw = null, laeuft = false, gesehen = '', gesehenTat = '', still = 0, eingabe = Date.now();

  const moeglich = () => !!push() && (kann || ios);
  const istAn = () => kann && Notification.permission === 'granted' && !!push() && store.get(AN) === net.be.uid;
  const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const gleich = (a, b) => { const x = a && new Uint8Array(a); return !!x && x.length === b.length && b.every((v, i) => v === x[i]); };
  const bereit = () => { if (!sw) { sw = navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready); sw.catch(() => { sw = null; }); } return sw; };
  /** Holt das Abo dieses Geräts, erneuert es bei Bedarf und meldet es dem Server. */
  async function anmelden(test) {
    const key = bytes(push().key), pm = (await bereit()).pushManager;
    let abo = await pm.getSubscription();
    if (abo && abo.options && abo.options.applicationServerKey && !gleich(abo.options.applicationServerKey, key)) { await abo.unsubscribe(); abo = null; }      // der Server hat einen neuen Schlüssel
    if (!abo) abo = await pm.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    return push().an(abo.toJSON(), test);
  }
  function zeigen() { if (modal === 'melden') dialog(); else if ($('mebox') && push()) refreshList(); else if (modal === 'opt') neuZeigen(); }
  async function an() {
    if (laeuft || !push()) return;
    laeuft = true;
    try {
      const ja = await Notification.requestPermission();      // muss direkt auf das Tippen folgen
      if (ja !== 'granted') { toast('Ohne deine Erlaubnis kommen keine Nachrichten.'); return; }
      toast('Wird eingeschaltet …');
      const r = await anmelden(true);
      store.set(AN, net.be.uid);
      toast(r && r.test === 'ok' ? 'Eingeschaltet. Gleich kommt eine Testnachricht.' : 'Eingeschaltet, aber die Testnachricht ging nicht raus.');
    } catch (e) { console.warn('Push:', e); toast((e && e.code && typeof e.code === 'string' && e.message) || 'Dieser Browser konnte die Nachrichten nicht einschalten.'); }
    finally { laeuft = false; zeigen(); }
  }
  /** Schaltet dieses Gerät ab, auch beim Abmelden. */
  async function aus() {
    if (!kann || !store.get(AN)) return;
    store.set(AN, null);
    try {
      const abo = await (await bereit()).pushManager.getSubscription();
      if (!abo) return;
      if (push()) await push().aus(abo.endpoint).catch(() => {});
      await abo.unsubscribe();      // danach nimmt der Push-Dienst nichts mehr an, selbst wenn der Server es noch versucht
    } catch (e) { console.warn('Push:', e); }
  }
  async function abschalten() { await aus(); toast('Auf diesem Gerät kommen keine Nachrichten mehr.'); zeigen(); }

  // ---------- Anzeige ----------
  /** Zeile unter dem Namen in der Spieleliste. */
  function zeile() {
    if (!moeglich()) return '';
    return `<div class="mebar">${icon('u-glocke')}<span style="flex:1;min-width:0">Nachricht, wenn du dran bist: <b>${istAn() ? 'an' : 'aus'}</b></span><button class="btn" data-do="sheet:melden">${istAn() ? 'Ändern' : 'Einschalten'}</button></div>`;
  }
  function dialog() {
    if (!moeglich()) return;
    const was = '<p class="lead">Eiland ruft dich, sobald du am Zug bist, auf einen Angriff antworten musst oder angegriffen wurdest. Hast du den Tisch gerade offen vor dir, bleibt es still.</p>';
    let teil;
    if (!kann) teil = ios ? `<div class="card"><b>So geht es auf iPhone und iPad</b><ol style="margin:6px 0 0;padding-left:20px;display:grid;gap:6px"><li>Öffne Eiland in Safari und tippe auf das Teilen-Symbol. Je nach Ansicht steckt es hinter den drei Punkten.</li><li>Wähle „Zum Home-Bildschirm“ und lass „Als Web-App öffnen“ eingeschaltet, falls es dasteht.</li><li>Öffne Eiland über das neue Symbol und melde dich dort noch einmal an.</li><li>Schalte die Nachrichten dort unter deinem Namen ein.</li></ol></div><p class="note" style="margin-top:8px">Apple erlaubt Nachrichten nur für Seiten auf dem Home-Bildschirm, ab iOS 16.4.</p>` : '';
    else if (Notification.permission === 'denied') teil = `<p class="note">Nachrichten sind für diese Seite gesperrt. Erlaube sie ${ios ? 'in den Einstellungen des Geräts unter „Mitteilungen“ bei Eiland' : 'in den Einstellungen des Browsers für diese Seite'} und öffne Eiland danach neu.</p>`;
    else if (istAn()) teil = '<p class="note">Auf diesem Gerät eingeschaltet. Andere Geräte schaltest du dort ein.</p><div class="btns"><button class="btn big" data-do="meldenAn">Testnachricht schicken</button><button class="btn big" data-do="meldenAus">Ausschalten</button></div>';
    else teil = '<div class="btns"><button class="btn pri big" data-do="meldenAn">Auf diesem Gerät einschalten</button></div><p class="note">Der Browser fragt dich gleich um Erlaubnis. Danach kommt eine Testnachricht. Abschalten kannst du sie hier jederzeit.</p>';
    show(head('Nachricht, wenn du dran bist', '', 'u-glocke') + was + teil, 'melden');
    unter = draussen; zeigeHaupt();
  }

  // ---------- Im Hintergrund ----------
  /** Sobald der Server gefunden ist: Service Worker laden und ein eingeschaltetes Gerät neu melden, denn Abos können sich ändern. */
  function start() {
    if (!net.be || !net.be.push || !kann) return;
    bereit().catch(e => console.warn('Push:', e));
    if (istAn()) anmelden(false).catch(e => console.warn('Push:', e));
    setInterval(schauen, 500);
    schauen();
  }
  const da = () => document.visibilityState === 'visible' && document.hasFocus() && Date.now() - eingabe < 3e5;      // ein offenes Fenster, vor dem niemand sitzt, zählt nicht
  /** Wer seinen Zug schon vor sich hat, braucht keine Nachricht: dem Server Bescheid geben, einmal je Zug oder Rückfrage. */
  function schauen() {
    tatGesehen();
    const a = net.live && !preview && g && g.phase !== 'over' ? E.actor(g) : -1;
    if (a < 0 || !push() || !isMine(a)) { gesehen = ''; return; }
    const key = [net.code, g.round, g.turn, a].join(':');
    if (gesehen === key || !da() || net.dirty || net.writing || Date.now() < still) return;      // erst muss der eigene Stand am Tisch sein
    gesehen = key; aufraeumen(net.code);
    push().gesehen(net.code).catch(() => { gesehen = ''; still = Date.now() + 3000; });
  }
  /** Dasselbe für Angriffe: Wer sie am Tisch miterlebt, braucht keine Nachricht darüber. */
  function tatGesehen() {
    if (!net.live || preview || !g || !push() || !da() || net.dirty || net.writing || Date.now() < still) return;
    const id = Math.max(0, ...(g.taten || []).filter(t => isMine(t.an)).map(t => t.id)), key = net.code + ':' + id;
    if (!id || gesehenTat === key) return;
    gesehenTat = key;
    push().gesehen(net.code, id).catch(() => { gesehenTat = ''; still = Date.now() + 3000; });
  }
  /** Nimmt Nachrichten weg, die sich mit dem Öffnen erledigt haben. Mit code nur die zu diesem Tisch, andere Partien können noch warten. */
  function aufraeumen(code) {
    if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {});
    if (sw) sw.then(r => r.getNotifications()).then(l => l.forEach(n => { if (!code || n.tag === 'eiland-' + code || n.tag === 'eiland-tat-' + code) n.close(); })).catch(() => {});
  }
  for (const t of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(t, () => { eingabe = Date.now(); }, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { eingabe = Date.now(); if (kann && store.get(AN)) aufraeumen(net.live ? net.code : null); } });
  // Eine Nachricht wurde angetippt, während die Seite schon offen war
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => {
    const c = e.data && e.data.eiland === 'tisch' ? e.data.code : null;
    if (c && N.CODE.test(c) && net.be && net.code !== c) settle().then(() => enter(c));
  });
  /** Eine Nachricht hat die Seite geöffnet: …/?tisch=CODE */
  function ausAdresse() {
    if (!/^https?:$/.test(location.protocol)) return null;
    const u = new URL(location.href), c = u.searchParams.get('tisch');
    if (!c) return null;
    u.searchParams.delete('tisch'); try { history.replaceState(null, '', u); } catch (_) {}
    return N.CODE.test(c) ? c : null;
  }
  return { start, moeglich, zeile, dialog, an, aus, abschalten, ausAdresse };
})();
