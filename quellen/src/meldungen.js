// ---------- Meldungen am Rand ----------
/* build.py setzt diese Datei in ui.js ein. Links am Rand der Karte steht, was gerade geschehen ist: Ereignisse am Rundenende, Kämpfe, neue Städte und Weltwunder,
   erfüllte Siegkarten. Gehört etwas zu einem Feld, führt ein Klick dorthin. Alles kommt aus dem Vergleich des Spielstands mit dem zuletzt gesehenen (stand),
   gilt also für eigene Züge, KI-Gegner und Mitspieler am Online-Tisch gleich.
   Meldung: { id, r: Runde, art, titel, taten: aus g.taten, zeilen: [{ t: Text, i: Symbol, ks: Felder, pid }], rest: Millisekunden bis zum Verschwinden }.
   Taten werden erst beim Zeichnen zu Text: Teilen sich mehrere ein Gerät, liest jeder sie aus seiner Sicht. Was einen Betrachter getroffen hat, bleibt stehen, bis er es weggelegt oder angetippt hat. */
const meldungen = (() => {
  const VULKAN = /^Der Vulkan |erkaltet: /;      // Zeilen des Ereignisses, die eine eigene Meldung bekommen, siehe volcanoStep() in engine.js
  const DAUER = 9000, LANG = 14000, VERLAUF = 60;
  let stand = null, aktiv = [], verlauf = [], nr = 0, orteLauf = 0;
  const geteilt = () => !net.code && g.players.filter(p => isMine(p.id)).length > 1;
  const orte = ks => [...new Set((Array.isArray(ks) ? ks : [ks]).filter(k => k && g.hex[k] && !g.hex[k].fog))];

  // ---------- Was ist geschehen? ----------
  function bild() {
    const hex = {}; for (const k in g.hex) { const c = g.hex[k].city; if (c) hex[k] = { o: c.o, w: c.w }; }
    return { tat: Math.max(0, ...(g.taten || []).map(t => t.id)), kampf: g.combatLog ? g.combatLog.id : 0, ereignis: g.eventLog ? g.eventLog.id : 0, sage: g.sageLog ? g.sageLog.id : 0, hex, ziele: g.players.map(p => p.done.slice()), krone: g.krone ? g.krone.teile.map(t => ({ k: t.k, t: t.tr ? t.tr[0] : null, h: t.heim })) : [] };
  }
  /** Taten eines Angriffs gehören zusammen, ebenso die der Plünderer in einer Runde. */
  function buendel(l) {
    const m = new Map(); for (const t of l) { const s = t.von == null ? 'p' + t.r : `${t.r}.${t.von}.${t.k}`; if (!m.has(s)) m.set(s, []); m.get(s).push(t); }
    return [...m.values()];
  }
  function neu(m, still) {
    m = Object.assign({ id: ++nr, r: g.round, taten: [], zeilen: [], rest: DAUER }, m);
    verlauf.push(m); if (verlauf.length > VERLAUF) verlauf.shift();
    if (!still) aktiv.push(m);
    return m;
  }
  /** Andere Partie oder anderer Tisch: nichts Altes zeigen. Der Verlauf beginnt mit den Taten, die im Spielstand liegen. */
  function beginne() {
    aktiv = []; verlauf = []; stand = null; ortAus(); if (!g || preview) { zeichne(); return; }
    stand = bild(); for (const l of buendel(g.taten || [])) neu({ r: l[0].r, art: 'taten', taten: l }, true);
    zeichne();
  }
  /** Nach dem Zurücknehmen eines Zugs: was noch nicht geschehen ist, verschwindet. */
  function zurueck() { const gilt = m => !m.seq || m.seq <= g.seq; aktiv = aktiv.filter(gilt); verlauf = verlauf.filter(gilt); stand = bild(); zeichne(); }
  /** Beim Erscheinen eines neuen Spielstands, sobald er auf der Karte zu sehen war. */
  function sieh() {
    if (!stand) { beginne(); return; }
    const a = stand, b = stand = bild(), seq = g.seq, L = b.kampf > a.kampf ? g.combatLog : null, e = b.ereignis > a.ereignis ? g.eventLog : null;
    let taten = (g.taten || []).filter(t => t.id > a.tat);
    // Kämpfe. Wer selbst angreift, sieht das Ergebnis schon im Kampfdialog.
    if (L) {
      const l = taten.filter(t => t.id === L.id || (t.von === L.att && t.k === L.k && t.id > L.id)); taten = taten.filter(t => !l.includes(t));
      neu({ seq: b.kampf, art: 'kampf', taten: l, wurf: [L.aT, L.dT], zeilen: L.def == null ? [{ t: ohneClan(L), i: L.win ? 'v-kampf' : 'v-schutz', ks: L.k, pid: L.att }] : [] }, isMine(L.att));
    }
    if (e) {
      const alle = taten.filter(t => t.von == null && t.r === e.round && t.id < e.id), l = alle.filter(t => t.art !== 'lava'); taten = taten.filter(t => !alle.includes(t));
      const berg = e.lines.filter(t => VULKAN.test(t));
      if (berg.length) neu({ seq: e.id, r: e.round, art: 'vulkan', titel: e.lava ? 'Der Vulkan bricht aus' : 'Der Vulkan grollt', taten: alle.filter(t => t.art === 'lava'), rest: LANG,
        zeilen: berg.map(t => (/erkaltet/.test(t) ? { t, i: 'v-asche', ks: Object.keys(g.hex).filter(k => g.hex[k].asche) } : { t, i: e.lava ? 'v-lava' : 'v-vulkan', ks: e.lava || g.vulkan.ziele })) });
      neu({ seq: e.id, r: e.round, art: 'ereignis', ev: e.ev, titel: e.name + (e.dir != null ? ' nach ' + E.DIR_NAME[e.dir] : ''), taten: l, rest: LANG,
        zeilen: e.lines.flatMap((t, i) => (VULKAN.test(t) || l.some(x => x.z === i) ? [] : zeileVon(e, t, i))) });
    }
    b.krone.forEach((B, i) => { const A = a.krone[i]; if (!A) return;
      const satz = (p, ich, er) => (isMine(p) && !geteilt() ? 'Du ' + ich : g.players[p].name + ' ' + er), z = (p, t, s = '') => neu({ seq, art: 'krone', zeilen: [{ t, i: 'v-bruch', ks: B.k, pid: p, s, eigen: p }] });
      if (B.h != null && A.h !== B.h) z(B.h, satz(B.h, 'bringst', 'bringt') + ' ein Bruchstück der Krone nach Hause.', `${E.crownHome(g, B.h)} von ${g.krone.ziel} sind dort.`);
      else if (B.t != null && A.t == null && A.h == null) z(B.t, satz(B.t, 'findest', 'findet') + ' ein Bruchstück der Krone.', 'Jetzt muss es in die Hauptstadt.');
      else if (B.t == null && B.h == null && A.t != null) z(A.t, satz(A.t, 'verlierst', 'verliert') + ' ein Bruchstück der Krone.', 'Es liegt offen auf dem Feld.'); });
    for (const l of buendel(taten)) neu({ seq: l[0].id, r: l[0].r, art: 'taten', taten: l });
    for (const k in b.hex) {
      const A = a.hex[k], B = b.hex[k], n = g.players[B.o].name; if (isMine(B.o)) continue;
      if (!A && !(L && L.k === k)) neu({ seq, art: 'bau', zeilen: [{ t: `${n} gründet eine Stadt.`, i: 'v-stadt', ks: k, pid: B.o }] });
      if (B.w && (!A || A.w !== B.w)) neu({ seq, art: 'bau', zeilen: [{ t: `${n} errichtet das Weltwunder ${E.WONDER[B.w].name}.`, i: 'v-wunder', ks: k, pid: B.o }] });
    }
    g.players.forEach((p, i) => p.done.forEach((d, j) => { if (d && !(a.ziele[i] || [])[j]) neu({ seq, art: 'ziel', zeilen: [{ t: `${isMine(i) && !geteilt() ? 'Du erfüllst' : p.name + ' erfüllt'} die Siegkarte „${E.VICTORY[g.victory[j]].name}“.`, i: 'v-sieg', pid: i }] }); }));
    if (b.sage > a.sage && !isMine(g.sageLog.pid)) { const l = sageAt(g.sageLog); neu({ seq: b.sage, art: 'sage', zeilen: [{ t: `${g.players[g.sageLog.pid].name}, „${l.kap.titel}“: ${l.wahl.t}`, i: 'u-buch', pid: g.sageLog.pid }] }); }
    zeichne();
  }
  /** Eine Zeile des Ereignisses, die niemandem geschadet hat. */
  function zeileVon(e, t, i) {
    if (e.ev === 'markt' && i < g.players.length) {      // beim eigenen Clan steht dabei, woher die Handelsmarker kommen
      const bez = isMine(i) ? (g.her || []).filter(h => h.pid === i && h.why === 'Markttag' && h.k && h.r === e.round) : [];
      return [{ t, i: 'v-marker', pid: i, eigen: i, s: isMine(i) ? marktLohn(i).map(([, n, x]) => `${n} ${x}`).join(', ') + '.' : '' }, ...bez.map(h => ({ t: `${E.DISTRICTS[h.t].name}: ${h.n} Handelsmarker auf ${tn(h.t)}`, i: 'i-' + h.t, eigen: i, ks: h.k }))];
    }
    if (/Weltwunder|rückt nach/.test(t)) return { t, i: 'v-wunder' };
    return { t, i: EV_ICON[e.ev] || 'v-sieg', ks: (e.wo && i === 0 ? e.wo : []) };
  }
  /** Was jemanden an diesem Gerät getroffen hat, während er weg war oder ein anderer am Zug war. */
  function nachtrag() {
    const da = new Set(aktiv.flatMap(m => m.taten.map(t => t.id))), l = neueTaten().filter(t => !da.has(t.id) && !(modal === 'combatEnd' && t.id === g.combatLog.id));
    if (l.length) { const m = { id: ++nr, r: l[l.length - 1].r, art: 'taten', titel: l.every(t => t.art === 'lava') ? 'Lava' : `${l.length > 1 ? 'Angriffe' : 'Angriff'} auf ${geteilt() ? g.players[l[0].an].name : 'dich'}`, taten: l, zeilen: [], rest: DAUER }; aktiv.push(m); }
    zeichne();
  }

  // ---------- Text ----------
  function ohneClan(L) {
    const du = isMine(L.att) && !geteilt(), n = du ? 'Du' : g.players[L.att].name, h = g.hex[L.k], ort = L.kind === 'town' ? E.TOWNS[g.towns[h.town].def].name : '';
    if (!L.win) return `${n} ${du ? 'scheiterst' : 'scheitert'} ${L.kind === 'town' ? 'an ' + ort : L.kind === 'fort' ? 'an einer Festung' : 'an Plünderern'}.`;
    return L.kind === 'town' ? `${n} ${du ? 'eroberst' : 'erobert'} ${ort}.` : L.kind === 'fort' ? `${n} ${du ? 'nimmst' : 'nimmt'} eine Festung ein.` : `${n} ${du ? 'vertreibst' : 'vertreibt'} Plünderer.`;
  }
  /** Eine Tat gegen einen anderen Clan in einem Satz. */
  function satzUeber(t) {
    const x = g.players[t.an].name, ort = g.hex[t.k] && g.hex[t.k].town != null ? E.TOWNS[g.towns[g.hex[t.k].town].def].name : 'ein Freier Ort';
    if (t.art === 'lava') return t.f ? `Lava verschüttet ein Feld von ${x}` : `Lava vertreibt ${t.a ? 'eine Armee' : 'einen Händler'} von ${x}`;
    if (t.von == null) return t.art === 'cap' ? `Plünderer überfallen die Hauptstadt von ${x}` : t.art === 'city' ? `Plünderer zerstören eine Stadt von ${x}` : t.art === 'car' ? `Plünderer vertreiben einen Händler von ${x}` : t.ab ? `Ein befestigtes Feld von ${x} hält Plünderern stand` : `Plünderer überrennen ein Feld von ${x}`;
    const du = isMine(t.von) && !geteilt(), n = du ? 'Du' : g.players[t.von].name;
    if (t.ab) return `${x} wehrt ${du ? 'deinen Angriff' : 'einen Angriff von ' + n} ab`;
    if (t.art === 'bund') return `${x} verliert die Bündniskarte von ${ort}`;
    if (t.art === 'krone') return `${n} ${du ? 'nimmst' : 'nimmt'} einem Händler von ${x} ein Bruchstück der Krone ab`;
    if (t.art === 'cap') return `${n} ${du ? 'plünderst' : 'plündert'} die Hauptstadt von ${x}${t.kr ? ' und raubt ein Bruchstück der Krone'.replace('raubt', du ? 'raubst' : 'raubt') : ''}`;
    if (t.art === 'army') return `${n} ${du ? 'schlägst' : 'schlägt'} eine Armee von ${x}`;
    return `${n} ${du ? 'eroberst' : 'erobert'} ${t.art === 'town' ? `${ort} von ${x}` : `${{ city: 'eine Stadt', fort: 'eine Festung' }[t.art] || 'ein Feld'} von ${x}`}`;
  }
  function folgenFuer(t) {
    const s = []; if (t.n) s.push(`${plural(t.n, 'Handelsmarker', 'Handelsmarker')} verloren`);
    if (t.d) s.push(`Bezirk ${E.DISTRICTS[t.d].name} verloren`); if (t.w) s.push(`Weltwunder ${E.WONDER[t.w].name} verloren`);
    if (t.ab && t.von == null) s.push('Die Befestigung ist weg');
    return s.length ? s.join(', ') + '.' : '';
  }
  /** Alle Zeilen einer Meldung aus Sicht dessen, der gerade davor sitzt; Eigenes zuerst. */
  function zeilen(m) {
    const b = betrachter(), du = p => !geteilt() && b.includes(p);
    const l = m.taten.map(t => ({ t: (du(t.an) ? EilandTische.tatSatz(t, tatVon(t)) : satzUeber(t)) + '.', s: du(t.an) ? tatFolgen(t) : folgenFuer(t), i: TAT_ICON[t.art], ks: [t.k, t.bei], pid: du(t.an) ? t.von : t.an, barb: du(t.an) && t.von == null && t.art !== 'lava', mein: b.includes(t.an), ab: t.ab }));
    for (const z of m.zeilen) { const ich = z.eigen != null && du(z.eigen); l.push(Object.assign({}, z, { mein: z.eigen != null && b.includes(z.eigen), s: z.tu || b.includes(z.eigen) ? z.s : '', t: ich ? z.t.replace(g.players[z.eigen].name + ' erhält', 'Du erhältst') : z.t })); }
    if (m.wurf && l.length) l[0].s = [l[0].s, `Kampf ${m.wurf[0]} gegen ${m.wurf[1]}.`].filter(Boolean).join(' ');
    return l.map((z, i) => Object.assign(z, { n: i, ks: orte(z.ks) })).sort((x, y) => !!y.mein - !!x.mein);
  }
  const text = t => esc(t).replace(/(\d+) Handelsmarker(?=[ .,]|$)/g, (_, n) => `<b class="mhm">${n}${v('marker')}<span class="vh"> Handelsmarker</span></b>`);
  function zeileHtml(m, z) {
    const wer = z.barb ? v('p-barb', 'Plünderer') : z.pid != null ? crestOf(z.pid, 'sm') : '', inn = `${v(z.i)}<span><b>${text(z.t)}</b>${z.s ? `<small>${text(z.s)}</small>` : ''}</span>${wer}`, cls = 'mzl' + (z.mein && m.taten.length ? (z.ab ? ' gut' : ' weh') : '');
    if (z.tu) return `<button class="${cls}" data-do="${z.tu}">${inn}<i class="hin">${icon('u-los')}</i></button>`;
    return z.ks.length ? `<button class="${cls}" data-do="meldOrt:${m.id}.${z.n}" title="Auf der Karte zeigen">${inn}<i class="hin">${icon('u-auge')}<span class="vh">Auf der Karte zeigen</span></i></button>` : `<div class="${cls}">${inn}</div>`;
  }

  // ---------- Anzeige ----------
  /** Hat sie jemanden vor diesem Gerät getroffen, der es noch nicht zur Kenntnis genommen hat? */
  const offen = m => { if (!m.taten.length) return false; const b = betrachter(), ids = gelesen().ids; return m.taten.some(t => b.includes(t.an) && !ids.includes(t.id)); };
  const klein = () => innerWidth < 900 || innerHeight < 620;
  function karte(m) {
    let l = zeilen(m); const alle = l.length; if (m.ev === 'markt' && l.some(z => z.mein)) l = l.filter(z => z.mein || z.eigen == null);
    const max = klein() ? 3 : 4, kopf = m.titel || (alle > 1 ? (m.art === 'kampf' ? 'Kampf' : m.taten.some(t => t.von == null) ? 'Plünderer' : 'Angriff') : ''), mehr = alle - Math.min(max, l.length);
    return `${kopf ? `<div class="mk">${icon(m.ev ? EV_ICON[m.ev] || 'v-sieg' : m.art === 'vulkan' ? 'v-vulkan' : 'v-kampf')}<b>${esc(kopf)}</b><small>Runde ${m.r}</small></div>` : ''}${l.slice(0, max).map(z => zeileHtml(m, z)).join('')}${mehr > 0 ? `<button class="mmehr" data-do="sheet:meldungen">${mehr} weitere ansehen</button>` : ''}<button class="x" data-do="meldWeg:${m.id}" aria-label="Meldung schließen">×</button>`;
  }
  function zeichne() {
    const el = $('meldungen'); if (!el) return;
    const zu = !g || preview; if (zu) aktiv = [];
    const max = !klein() ? 4 : aktiv.some(offen) ? 1 : 2;      // am Handy braucht die Insel den Platz
    const vorn = [...aktiv].sort((a, b) => offen(b) - offen(a) || b.id - a.id).slice(0, max), ids = new Set(vorn.map(m => String(m.id)));
    for (const e of [...el.children]) if (e.dataset.id && !ids.has(e.dataset.id) && !e.classList.contains('geht')) { e.classList.add('geht'); e.inert = true; if (calm()) e.remove(); else setTimeout(() => e.remove(), 220); }
    for (const m of vorn.slice().reverse()) {      // das Neueste zuoberst
      let e = el.querySelector(`[data-id="${m.id}"]:not(.geht)`); const html = karte(m);
      if (!e) { e = document.createElement('article'); e.dataset.id = m.id; el.firstElementChild ? el.firstElementChild.before(e) : el.append(e); }
      if (e.dataset.h !== html) { e.dataset.h = html; e.innerHTML = html; }
      e.className = 'meld' + (offen(m) ? ' offen' : '') + (m.taten.some(t => betrachter().includes(t.an) && !t.ab) ? ' weh' : '');
    }
    $('glocke').hidden = zu || !verlauf.length; lege();
    // Was nicht mehr ganz hinpasst, bleibt weg und zählt an der Glocke mit
    let n = aktiv.length - vorn.length, voll = false; [...el.children].filter(e => !e.classList.contains('geht')).forEach((e, i) => { voll = voll || (i > 0 && e.offsetTop + e.offsetHeight > el.clientHeight - 4); e.style.visibility = voll ? 'hidden' : ''; if (voll) n++; });
    const k = $('glocke'); k.querySelector('b').textContent = n ? '+' + n : ''; k.setAttribute('aria-label', n ? `Meldungen, ${n} weitere` : 'Meldungen');
  }
  /** Die Leiste beginnt unter der Rundenanzeige. */
  function lege() { const w = $('when'), y = w.offsetTop + w.offsetHeight + 8; $('meldungen').style.top = y + 'px'; }
  const maus = matchMedia('(hover:hover)');      // am Handy bliebe ein Tippen sonst als „darüber“ stehen
  const ruht = () => draussen || preview || !!film || document.hidden || !$('sheet').hidden || $('meldungen').matches(maus.matches ? ':hover,:focus-within' : ':focus-within');
  setInterval(() => { if (!aktiv.length || ruht()) return; let weg = false; for (const m of [...aktiv]) if (!offen(m) && (m.rest -= 500) <= 0) { aktiv.splice(aktiv.indexOf(m), 1); weg = true; } if (weg) zeichne(); }, 500);
  new ResizeObserver(lege).observe($('when'));
  addEventListener('resize', () => zeichne());

  function lies(m) { const b = betrachter(); merkeTaten(m.taten.filter(t => b.includes(t.an))); }
  function schliesse(id) { const m = aktiv.find(x => x.id === +id); if (!m) return; lies(m); aktiv.splice(aktiv.indexOf(m), 1); if (document.activeElement) document.activeElement.blur(); zeichne(); }
  /** Zeigt auf der Karte, wo es geschehen ist. */
  function zumOrt(a) {
    const [id, n] = a.split('.').map(Number), m = aktiv.find(x => x.id === id) || verlauf.find(x => x.id === id); if (!m) return;
    const z = zeilen(m).find(x => x.n === n); if (!z || !z.ks.length) return;
    lies(m); m.rest = Math.max(m.rest, 5000); if (!$('sheet').hidden) hide(); if (document.activeElement) document.activeElement.blur();
    zeigeOrte(z.ks); markiere(z.ks); zeichne();
  }
  function ortAus() { cancelAnimationFrame(orteLauf); $('orte').innerHTML = ''; $('stage').classList.remove('ortda'); }
  function markiere(ks) {
    ortAus(); const t0 = performance.now(), el = $('orte'); $('stage').classList.add('ortda');      // am Handy machen die Meldungen so lange Platz
    el.innerHTML = ks.map((_, i) => `<div class="ort${i ? ' neben' : ''}"><i></i><svg viewBox="0 0 30 38" aria-hidden="true"><path d="M15 36C8 25 3 20 3 13a12 12 0 0 1 24 0c0 7-5 12-12 23z"/><circle cx="15" cy="13" r="4.500"/></svg></div>`).join('');
    const nach = t => {
      if (t - t0 > 4500 || !g || draussen) { ortAus(); return; }
      ks.forEach((k, i) => { const o = feldOrt(k), e = el.children[i]; if (!o || !e) return; const nb = EilandBewegt.NACHBAR.map(([a, b]) => { const [q, r] = k.split(',').map(Number); return feldOrt((q + a) + ',' + (r + b)); }).filter(Boolean)[0]; e.style.transform = `translate(${o.x.toFixed(1)}px,${o.y.toFixed(1)}px)`; if (nb) e.style.setProperty('--w', Math.max(26, Math.hypot(nb.x - o.x, nb.y - o.y)).toFixed(0) + 'px'); });
      orteLauf = requestAnimationFrame(nach);
    };
    orteLauf = requestAnimationFrame(nach);
  }
  /** Alle Meldungen dieser Partie, die neuesten zuerst. */
  function dialog() {
    const runden = [...new Set(verlauf.map(m => m.r))].sort((a, b) => b - a);
    show(head('Meldungen', 'Tippe auf eine Zeile mit Auge, und die Karte zeigt dir den Ort.', 'u-glocke') + (runden.length ? runden.map(r => `<h3>Runde ${r}</h3><div class="mliste2">${verlauf.filter(m => m.r === r).reverse().map(m => `<div class="mgr">${m.titel ? `<div class="mk"><b>${esc(m.titel)}</b></div>` : ''}${zeilen(m).map(z => zeileHtml(m, z)).join('')}</div>`).join('')}</div>`).join('') : '<p class="note">Noch ist nichts geschehen.</p>'), 'meldungen');
  }
  /** Eine andere eigene Online-Partie wartet jetzt auf den Spieler. */
  function ruf(t) { neu({ art: 'tisch', rest: LANG, zeilen: [{ t: `Du bist an Tisch ${t.code} dran.`, s: `Runde ${t.round || 1}, antippen zum Wechseln`, i: 'u-leute', tu: 'watch:' + t.code }] }); zeichne(); }
  return { ruf, sieh, beginne, zurueck, nachtrag, zeichne, schliesse, zumOrt, dialog };
})();
