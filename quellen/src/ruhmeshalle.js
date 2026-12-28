// ---------- Ruhmeshalle: Bestenliste und Erfolge ----------
/* build.py setzt diese Datei in ui.js ein, sie benutzt also dessen Helfer. Gezählt wird in erfolge.js.
   Partien an diesem Gerät stehen im Browser (HALLE), Online-Partien auf dem Server (net.be.ruhm()). */
const R = EilandRuhm, HALLE = 'eiland.ruhm.v1', HALLE_MAX = 40;
const halle = { ort: null, netz: null, fehler: false, lauf: 0 };
const geraet = () => { try { const o = JSON.parse(store.get(HALLE) || '[]'); return R.ordnen((Array.isArray(o) ? o : []).map(b => R.bilanz(b)).filter(b => b.id)); } catch (_) { return []; } };
/** Name in der Liste dieses Geräts. Wer allein ohne Namen gegen die KI spielt, steht unter seinem Online-Namen oder als „Du“. */
const listenName = (p, allein) => (p.name !== E.CLANS[p.clan].name ? p.name : allein ? store.get('eiland.name') || 'Du' : p.name);
/** Trägt eine beendete Partie an diesem Gerät ein, genau einmal. */
function verbucheHier() {
  if (preview || net.code || g.phase !== 'over' || g.ruhm || g.tut) return;
  const leute = g.players.filter(p => !kiOf(p.id)), list = geraet(), da = new Set();
  g.ruhm = [];
  for (const p of leute) {
    const name = listenName(p, leute.length === 1), id = name.toLowerCase();
    if (da.has(id)) continue;
    da.add(id);
    let b = list.find(x => x.id === id);
    if (!b) list.push(b = R.bilanz(null, id, name));
    const f = R.fakten(g, p.id, g.players.length - 1);
    f.schwer = g.players.some(o => kiOf(o.id) === 3);
    f.lehre = store.get('eiland.tut') === 'fertig';
    g.ruhm.push(Object.assign({ seat: p.id }, R.verbuche(b, f, Date.now(), true)));
  }
  store.set(HALLE, JSON.stringify(list.sort((a, b) => b.at - a.at).slice(0, HALLE_MAX)));
}

const HEX_M = '<svg class="hx" viewBox="0 0 48 54" aria-hidden="true"><path d="M24 2l21.500 12.500v25L24 52 2.500 39.500v-25z"/></svg>';
const medal = (e, on) => `<span class="med${on ? ' on' : ''}">${HEX_M}${v(e.ic)}</span>`;
/** Alle Erfolge einer Bilanz: geschaffte zuerst, sonst mit Fortschritt. */
function erfolgeHtml(b, hier) {
  const list = R.ERFOLGE.filter(e => hier || !e.geraet), n = list.filter(e => b.erf[e.id]).length;
  return `<h3>Erfolge <span class="gcount">${n} von ${list.length}</span></h3><div class="erfs">${list.slice().sort((x, y) => !!b.erf[y.id] - !!b.erf[x.id]).map(e => {
    const on = !!b.erf[e.id], w = Math.min(e.ziel, b.max[e.id] || 0);
    return `<div class="erf${on ? ' on' : ''}">${medal(e, on)}<div><b>${e.name}</b><small>${e.text}</small>${on ? `<em>Geschafft ${ago(b.erf[e.id])}</em>` : e.ziel > 1 ? `<div class="fort" role="img" aria-label="${w} von ${e.ziel}"><i style="--w:${Math.round(w / e.ziel * 100)}%"></i><span>${w}/${e.ziel}</span></div>` : ''}</div></div>`;
  }).join('')}</div>`;
}
/** Was die Partie gebracht hat; steht am Spielende. Online kommt es mit dem Endstand vom Server. */
function ertragHtml() {
  const list = (net.code ? net.meta && net.meta.ruhm : g.ruhm) || [];
  if (!list.length) return '';
  const rows = list.filter(r => g.players[r.seat]).map(r => `<div class="ertrag" style="--c:${col(r.seat)}"><div class="kopf">${crestOf(r.seat, 'sm')}<b>${pname(r.seat)}</b><span>+${r.plus} Ruhm</span></div>${r.neu.length ? `<div class="erfs">${r.neu.map(id => `<div class="erf on neu">${medal(R.NACH[id], true)}<div><b>${R.NACH[id].name}</b><small>${R.NACH[id].text}</small></div></div>`).join('')}</div>` : ''}</div>`).join('');
  return `<h3>${list.some(r => r.neu.length) ? 'Ruhm und neue Erfolge' : 'Ruhm'}</h3><div class="stack">${rows}</div><button class="btn big" style="margin-top:9px" data-do="ruhm:${net.code ? 'online' : 'geraet'}">${icon('u-pokal')}Zur Ruhmeshalle</button>`;
}
/** Online trifft das Ergebnis erst ein, wenn der Dialog schon offen ist. */
function zeigeErtrag() { const el = $('ertrag'); if (el && modal === 'over' && !el.innerHTML) el.innerHTML = ertragHtml(); }

const liebling = b => Object.keys(b.clans).sort((x, y) => b.clans[y][0] - b.clans[x][0])[0] || 'morgenflut';
const siege = b => `${plural(b.s, 'Sieg', 'Siege')} in ${plural(b.p, 'Partie', 'Partien')}`;
function rangHtml(list, ich) {
  const podest = list.slice(0, 3).map((b, i) => `<button class="pod p${i + 1}${b.id === ich ? ' ich' : ''}" style="--c:${E.CLANS[liebling(b)].color}" data-do="wer:${i}">${crest(liebling(b), 'xl')}<b>${esc(b.name)}</b><small>${siege(b)}</small><span class="sockel"><i>${i + 1}</i>${R.ruhm(b)} Ruhm</span></button>`).join('');
  const rest = list.slice(3).map((b, i) => `<li><button class="rang${b.id === ich ? ' ich' : ''}" data-do="wer:${i + 3}"><i>${i + 4}</i>${crest(liebling(b), 'sm')}<b>${esc(b.name)}</b><small>${siege(b)}</small><span>${R.ruhm(b)}</span></button></li>`).join('');
  return `<div class="podest">${podest}</div>${rest ? `<ol class="raenge">${rest}</ol>` : ''}`;
}
/** Zieht die aktuelle Liste. Netz und Gerät sehen danach gleich aus: { list, ich: Bilanz, platz, n }. */
function stand() {
  if (halle.ort === 'geraet') { const list = geraet(), name = (store.get('eiland.name') || 'Du').toLowerCase(); return { list, ich: list.find(b => b.id === name) || (list.length === 1 ? list[0] : null), n: list.length }; }
  return halle.netz;
}
function openHalle(ort) {
  if (ort) halle.ort = ort;
  if (!halle.ort) halle.ort = net.code || (preview && tab === 'online') ? 'online' : 'geraet';
  if (!ort || ort === 'online') { halle.netz = null; halle.fehler = false; if (halle.ort === 'online') ladeHalle(++halle.lauf); }
  zeigeHalle();
}
async function ladeHalle(lauf) {
  netStart();
  for (let i = 0; i < 40 && net.st !== 'ready' && net.st !== 'none'; i++) await new Promise(r => setTimeout(r, 250));
  let d = null;
  try { if (net.be && net.be.ruhm) d = await net.be.ruhm(); } catch (_) {}
  if (lauf !== halle.lauf) return;
  if (d && Array.isArray(d.top)) { const m = d.ich && d.ich.b ? d.ich : null; halle.netz = { list: d.top.slice(0, 50).map(b => R.bilanz(b)), ich: m && R.bilanz(m.b), platz: m && m.platz | 0, n: d.n | 0 }; }
  else halle.fehler = true;
  if ($('halle') && halle.ort === 'online') zeigeHalle();
}
function zeigeHalle() {
  const hier = halle.ort === 'geraet', s = stand();
  let body;
  if (!s) body = `<p class="note">${halle.fehler ? 'Die gemeinsame Bestenliste ist hier gerade nicht erreichbar.' : 'Bestenliste wird geladen …'}</p>`;
  else {
    const ich = s.ich;
    body = (s.list.length ? rangHtml(s.list, ich && ich.id) : `<p class="note">${hier ? 'Hier ist noch keine Partie zu Ende gegangen. Der erste Platz ist frei.' : 'Noch steht niemand in der gemeinsamen Liste. Der erste Platz ist frei.'}</p>`)
      + (ich && s.platz > s.list.length ? `<p class="note">Du stehst auf Platz ${s.platz} von ${s.n} mit ${R.ruhm(ich)} Ruhm.</p>` : '')
      + `<p class="note">${hier ? 'Es zählen alle Partien, die an diesem Gerät zu Ende gespielt wurden, auch gegen die KI.' : 'Es zählen Online-Partien, an denen am Ende mindestens zwei Personen sitzen.'} Jede erfüllte Siegkarte bringt 1 Ruhm, ein Sieg dazu 3 je Gegner.</p>`
      + `<div class="deine">${ich || !s.list.length || !hier ? erfolgeHtml(ich || R.bilanz(null), hier) : '<p class="note">Tippe auf einen Namen, um die Erfolge zu sehen.</p>'}</div>`;
  }
  const y = $('halle') ? $('panel').scrollTop : 0;
  show(`<div class="evhead" id="halle">${icon('u-pokal')}<div style="flex:1"><h2>Ruhmeshalle</h2><p>Die Besten der Insel und deine Erfolge</p></div><button class="x" data-do="close" aria-label="Schließen">×</button></div>
<div class="seg tabs" role="group" aria-label="Welche Liste"><button data-do="ruhm:online" aria-pressed="${!hier}">Online</button><button data-do="ruhm:geraet" aria-pressed="${hier}">An diesem Gerät</button></div>${body}`, null, 'wide');
  $('panel').scrollTop = y;
}
/** Eine Person aus der Liste: Bilanz und Erfolge. */
function openWer(i) {
  const s = stand(), b = s && s.list[i], hier = halle.ort === 'geraet';
  if (!b) return;
  const feld = (ic, wert, name) => `<div>${v(ic)}<b>${wert}</b><small>${name}</small></div>`;
  show(`<div class="sh">${crest(liebling(b), 'xl')}<div style="flex:1;min-width:0"><h2>${esc(b.name)}</h2><p class="sub">Platz ${i + 1}, spielt am liebsten ${E.CLANS[liebling(b)].name}</p></div><button class="x" data-do="close" aria-label="Schließen">×</button></div>
<div class="werte">${feld('sieg', R.ruhm(b), 'Ruhm')}${feld('krone', b.s, b.s === 1 ? 'Sieg' : 'Siege')}${feld('fest', b.p, b.p === 1 ? 'Partie' : 'Partien')}${feld('welle', b.lang, 'Siege in Folge')}</div>${erfolgeHtml(b, hier)}
<div class="btns" style="margin-top:14px"><button class="btn big" data-do="ruhm:zurueck">Zurück zur Bestenliste</button></div>`, null, 'wide');
}
