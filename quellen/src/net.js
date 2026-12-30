/* Eiland – Sync-Schicht für das Spiel an mehreren Geräten.
   Ein Tisch besteht aus zwei Dokumenten:
     meta  Kopfdaten: Plätze, Status, Runde (Aufbau und Regeln stehen in tische.js)
     state { s: gepackter Spielzustand (JSON-Text), rev, by, at }
   Zwei austauschbare Anschlüsse liefern dieselbe Schnittstelle:
     claude – die eingebaute Ablage, wenn die Seite als Claude-Seite läuft
     server – der mitgelieferte Node-Server (REST + Server-Sent Events) oder der Cloudflare-Worker (REST + WebSocket)
   Schnittstelle: { kind, me: {id, name, pw, mit} | null, uid, canWrite, login(name, pw, neu), logout(), anbieter, starten(art), einloesen(was) (Google und GitHub, nur beim Server), list(cb, err), watch(code, cb, err),
                    create({x, n, frist, len, form, sturm, szene}), act(code, aktion), putState(code, st) (liefert false, wenn der Tisch schon weiter ist), ruhm(monat, länge) (Bestenliste, nur beim Server), archiv(), archivEins(id), archivWeg(id) (beendete Partien, nur beim Server), push (nur beim Server) }
   watch meldet { meta, state, now }; now ist die Uhr des Servers, damit der Countdown auf allen Geräten gleich läuft.
   Fehler kommen als { code, message } mit einem Text, den die Oberfläche zeigen kann. */
const EilandNet = (() => {
'use strict';
const E = Eiland, T = EilandTische;
const clone = o => JSON.parse(JSON.stringify(o));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rid = n => Array.from({ length: n }, () => 'abcdefghijkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 32)]).join('');
const CODE = T.CODE;
const keep = {
  get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (_) {} },
};
const cid = rid(10);      // diese geöffnete Seite

// ---------- Spielzustand packen ----------
const HEX_DEF = { owner: null, rf: false, city: null, town: null, nat: null, spawn: null, res: null, fog: false, reg: null, fort: false, dist: null, lava: false, asche: false };
function pack(g) {
  const o = Object.assign({}, g, { keys: undefined, log: g.log.slice(-60), hex: {} });
  for (const k in g.hex) {
    const h = g.hex[k], c = { t: h.t };
    for (const f in HEX_DEF) if (h[f] != null && h[f] !== false) c[f] = h[f];
    o.hex[k] = c;
  }
  return JSON.stringify(o);
}

// ---------- Fremde Daten prüfen ----------
// Was aus der gemeinsamen Ablage kommt, kann von jedem Mitspieler stammen. Nichts davon darf
// ungeprüft in die Oberfläche: Zahlen werden begrenzt, Schlüssel gegen die Spieldaten geprüft.
const int = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
const str = (v, max) => String(v == null ? '' : v).slice(0, max);
const KEY = /^-?\d{1,2},-?\d{1,2}$/;
const KINDS = ['barb', 'town', 'city', 'cap', 'token', 'fort', 'army'];
const fail = m => { throw new Error('Spielstand unlesbar (' + m + ')'); };

function unpack(s) {
  const o = JSON.parse(s);
  if (!o || ![1, 2, 3].includes(o.v) || !o.hex || typeof o.hex !== 'object' || !Array.isArray(o.players)) fail('Form');
  const n = o.players.length; if (n < 2 || n > 5) fail('Spielerzahl');
  const x = o.x === true, types = x ? E.X_TYPES : E.TYPES;
  const pid = v => int(v, 0, n - 1, null);
  const hex = {};
  for (const k of Object.keys(o.hex)) {
    if (!KEY.test(k)) continue;
    const h = o.hex[k] || {}, [q, r] = k.split(',').map(Number);
    const c = h.city && pid(h.city.o) != null ? { o: h.city.o, cap: h.city.cap === true, w: E.WONDER[h.city.w] ? h.city.w : null } : null;
    hex[k] = { q, r, t: E.TERRAIN[h.t] ? h.t : 'weide', owner: c ? null : pid(h.owner), rf: h.rf === true, city: c, town: null, nat: null, spawn: int(h.spawn, 0, 19, null),
      res: E.RES[h.res] ? h.res : null, fog: h.fog === true, reg: int(h.reg, 0, 11, null), fort: h.fort === true, dist: E.DISTRICTS[h.dist] ? h.dist : null };
    if (o.vulkan) for (const f of ['lava', 'asche']) if (h[f] === true) hex[k][f] = true;
    if (hex[k].owner == null) { hex[k].rf = false; hex[k].dist = null; }
  }
  if (Object.keys(hex).length < 30) fail('Karte');
  const hk = v => (typeof v === 'string' && hex[v] ? v : null);
  const arr = v => (Array.isArray(v) ? v : []);
  const towns = arr(o.towns).slice(0, 10).map(t => ({ def: int(t && t.def, 0, E.TOWNS.length - 1, 0), k: hk(t && t.k), lord: pid(t && t.lord) }));
  towns.forEach((t, i) => { if (t.k) { hex[t.k].town = i; hex[t.k].owner = null; } });
  const nats = arr(o.nats).slice(0, 10).map(t => ({ def: int(t && t.def, 0, E.NATURALS.length - 1, 0), k: hk(t && t.k), holder: null }));
  nats.forEach((t, i) => { if (t.k) { hex[t.k].nat = i; t.holder = hex[t.k].owner; } });
  const barbs = arr(o.barbs).slice(0, 20).map((b, i) => ({ id: i, home: hk(b && b.home), pos: hk(b && b.pos), ...(o.sturm && b && int(b.tot, 1, n, 0) ? { tot: b.tot } : {}) })).filter(b => b.home);
  const usedClans = new Set();
  const players = o.players.map((p, i) => {
    p = p || {};
    let clan = E.CLANS[p.clan] && !usedClans.has(p.clan) ? p.clan : Object.keys(E.CLANS).find(c => !usedClans.has(c));
    usedClans.add(clan);
    const rowOk = Array.isArray(p.row) && p.row.length === types.length && types.every(t => p.row.includes(t));
    const lvl = {}, tok = {}, res = {};
    for (const t of types) { lvl[t] = int(p.lvl && p.lvl[t], 1, 4, 1); tok[t] = int(p.tok && p.tok[t], 0, 4, 0); }
    for (const r of Object.keys(E.RES)) res[r] = int(p.res && p.res[r], 0, 99, 0);
    const fit = (a, len) => Array.from({ length: len }, (_, j) => hk(arr(a)[j]));
    const q = { id: i, name: str(p.name, 24) || E.CLANS[clan].name, clan, row: rowOk ? p.row.slice() : types.slice(), lvl, tok,
      tech: int(p.tech, 0, 24, 0), top: p.top === true, ...(p.tops ? { tops: int(p.tops, 1, 99, 1) } : {}), res, natUsed: arr(p.natUsed).filter(v => int(v, 0, nats.length - 1, null) != null),
      car: fit(p.car, E.CARDS.handel[lvl.handel - 1].n), towns: [...new Set(arr(p.towns).filter(v => int(v, 0, towns.length - 1, null) != null))],
      pacts: [...new Set(arr(p.pacts).filter(v => pid(v) != null && v !== i))], kills: int(p.kills, 0, 999, 0),
      done: Array.from({ length: x ? 5 : 3 }, (_, j) => arr(p.done)[j] === true) };
    if (o.sagen === true) q.sage = EilandSagen.clean(clan, p.sage);
    if (x) { q.arm = fit(p.arm, E.CARDS.wehr[lvl.wehr - 1].armies); q.gov = types.includes(p.gov) ? p.gov : null; q.explored = int(p.explored, 0, 99, 0); }
    return q;
  });
  const market = {}, disc = {};
  for (const c of E.CATS) { market[c] = arr(o.market && o.market[c]).filter(id => E.WONDER[id] && E.WONDER[id].cat === c); disc[c] = int(o.disc && o.disc[c], 0, 3, 0); }
  const victory = arr(o.victory).filter(v => int(v, 0, E.VICTORY.length - 1, null) != null);
  if (victory.length !== (x ? 5 : 3)) fail('Siegkarten');
  const queue = arr(o.queue).slice(0, 40).map(q => {
    if (!q || pid(q.pid) == null) return null;
    if (q.k === 'token') return { k: 'token', pid: q.pid, n: int(q.n, 1, 30, 1), why: str(q.why, 40), ...(hk(q.wo) ? { wo: q.wo } : {}) };
    if (q.k === 'upgrade') return { k: 'upgrade', pid: q.pid, level: int(q.level, 2, 4, 2) };
    if (q.k === 'sage') return o.sagen === true && EilandSagen.naechstes(players[q.pid].clan, players[q.pid].sage) ? { k: 'sage', pid: q.pid } : null;
    return q.k === 'gov' && x ? { k: 'gov', pid: q.pid } : null;
  }).filter(Boolean);
  let res = null;
  const r = o.res;
  if (r && types.includes(r.type)) {
    const num = (v, hi) => int(v, -99, hi == null ? 99 : hi, 0);
    res = { type: r.type, slot: int(r.slot, 1, 5, 1), lvl: int(r.lvl, 1, 4, 1), spent: num(r.spent),
      mode: ['city', 'wonder', 'attack', 'reinforce', 'army', 'district'].includes(r.mode) ? r.mode : null };
    for (const f of ['left', 'reach', 'adv', 'range', 'maxD', 'prod', 'used', 'base', 'attacks', 'rein', 'did', 'n']) if (r[f] != null) res[f] = num(r[f]);
    if (r.water != null) res.water = r.water === true;
    if (r.inst != null) res.inst = r.inst === true;
    if (r.moved != null) res.moved = arr(r.moved).filter(v => int(v, 0, 5, null) != null);
    if (r.mp != null) res.mp = arr(r.mp).slice(0, 4).map(v => int(v, -9, 9, 0));
    if ('sel' in r) res.sel = int(r.sel, 0, 5, null);
    if ('w' in r) res.w = E.WONDER[r.w] ? r.w : null;
    if ('combat' in r) {
      const c = r.combat;
      res.combat = c && hk(c.k) && KINDS.includes(c.kind) ? { k: c.k, kind: c.kind, def: pid(c.def), army: int(c.army, 0, 3, null), guard: int(c.guard, 0, 9, 0),
        aRoll: int(c.aRoll, 1, 6, 1), dRoll: int(c.dRoll, 1, 6, 1), aBonus: num(c.aBonus), dBonus: num(c.dBonus), aSpent: int(c.aSpent, 0, 9, 0), dSpent: int(c.dSpent, 0, 9, 0),
        aRe: c.aRe === true, dRe: c.dRe === true, stage: c.stage === 'def' && pid(c.def) != null ? 'def' : 'att' } : null;
    }
  }
  const phase = ['choose', 'resolve', 'token', 'upgrade', 'gov', 'sage', 'confirm', 'over'].includes(o.phase) ? o.phase : fail('Phase');
  const ev = o.eventLog, cl = o.combatLog;
  const g = {
    v: 1, x, len: E.lenOf(o), types: types.slice(), need: x ? 4 : 3, rng: Number.isInteger(o.rng) ? o.rng : 1, round: int(o.round, 1, 9999, 1), turn: int(o.turn, 0, n - 1, 0), phase,
    cont: ['resolve', 'confirm', 'afterEvent'].includes(o.cont) ? o.cont : null, locked: o.locked === true, players, hex, R: int(o.R, 1, 9, 5),
    towns, nats, barbs, market, disc, victory, ev: int(o.ev, 0, 99999, 0),
    log: arr(o.log).slice(-80).map(l => ({ r: int(l && l.r, 0, 9999, 0), p: pid(l && l.p), t: str(l && l.t, 400) })),
    queue, res, winner: pid(o.winner),
    combatLog: cl && hk(cl.k) && pid(cl.att) != null && KINDS.includes(cl.kind) ? { id: int(cl.id, 0, 1e9, 0), att: cl.att, def: pid(cl.def), kind: cl.kind, k: cl.k, guard: int(cl.guard, 0, 9, 0),
      aRoll: int(cl.aRoll, 1, 6, 1), dRoll: int(cl.dRoll, 1, 6, 1), aBonus: int(cl.aBonus, -99, 99, 0), dBonus: int(cl.dBonus, -99, 99, 0), aSpent: int(cl.aSpent, 0, 9, 0), dSpent: int(cl.dSpent, 0, 9, 0),
      aT: int(cl.aT, -99, 99, 0), dT: int(cl.dT, -99, 99, 0), win: cl.win === true, text: str(cl.text, 160) } : null,
    eventLog: ev && E.EVENT_NAME[ev.ev] ? { id: int(ev.id, 0, 1e9, 0), ev: ev.ev, name: E.EVENT_NAME[ev.ev], dir: int(ev.dir, 0, 5, null), lines: arr(ev.lines).slice(0, 24).map(l => str(l, 240)), round: int(ev.round, 0, 9999, 0), ...(Array.isArray(ev.wo) ? { wo: ev.wo.slice(0, 20).filter(hk) } : {}), ...(Array.isArray(ev.lava) ? { lava: ev.lava.slice(0, 20).filter(hk) } : {}) } : null,
    taten: T.taten(o.taten, n).filter(t => hk(t.k)).map(t => {
      const c = { id: t.id, r: int(t.r, 1, 9999, 1), an: t.an, von: t.von, art: t.art, k: t.k };
      if (t.ab === true) c.ab = true; if (hk(t.bei)) c.bei = t.bei;
      if (E.DISTRICTS[t.d]) c.d = t.d; if (E.WONDER[t.w]) c.w = t.w;
      for (const [f, hi] of [['n', 9], ['a', 9], ['h', 9], ['f', 1], ['kr', 1], ['z', 99]]) if (int(t[f], 0, hi, null) != null) c[f] = t[f];
      return c;
    }),
    ...(Array.isArray(o.her) ? { her: o.her.slice(-30).filter(h => h && pid(h.pid) != null && types.includes(h.t)).map(h => ({ id: int(h.id, 0, 1e9, 0), r: int(h.r, 0, 9999, 0), pid: h.pid, t: h.t, n: int(h.n, 1, 9, 1), why: str(h.why, 40), k: hk(h.k) })) } : {}),
    ...(o.fahrt && hk(o.fahrt.k) && pid(o.fahrt.pid) != null ? { fahrt: { id: int(o.fahrt.id, 0, 1e9, 0), pid: o.fahrt.pid, i: int(o.fahrt.i, 0, 9, 0), von: hk(o.fahrt.von), k: o.fahrt.k } } : {}),
    seq: int(o.seq, 0, 1e9, 0), stat: EilandStat.clean(o.stat, n, types), film: EilandFilm.clean(o.film, hex, n),
  };
  if (o.v > 1) {
    g.v = o.v;
    if (E.FORMEN[o.form] && o.form !== 'insel') g.form = o.form;
    const s = o.sturm;
    if (s) g.sturm = { ziel: int(s.ziel, 1, 20, 4), frist: int(s.frist, 1, 99, 14), not: int(s.not, 0, 999, 0), max: int(s.max, 1, 99, 11), von: players.map((_, i) => barbs.filter(b => b.tot === i + 1).length), ende: ['sieg', 'niederlage'].includes(s.ende) ? s.ende : null };
  }
  if (o.v === 3) {
    const V = o.vulkan, K = o.krone;
    if (V && hk(V.k)) g.vulkan = { k: V.k, ziele: [...new Set(arr(V.ziele).filter(hk))].slice(0, 20), n: int(V.n, 0, 999, 0) };
    else if (K && x) {
      const traeger = t => Array.isArray(t) && pid(t[0]) != null && ['arm', 'car'].includes(t[1]) && Number.isInteger(t[2]) && players[t[0]][t[1]][t[2]] ? [t[0], t[1], t[2]] : null;
      g.krone = { ziel: int(K.ziel, 1, 9, 3), teile: arr(K.teile).slice(0, 40).filter(t => t && hk(t.k)).map(t => ({ k: t.k, tr: pid(t.heim) == null ? traeger(t.tr) : null, heim: pid(t.heim) })) };
    } else fail('Szenario');
  }
  if (o.sagen === true) {
    const l = o.sageLog, own = l && pid(l.pid) != null ? players[l.pid] : null;
    g.sagen = true;
    g.sageLog = own && int(l.n, 0, own.sage.length - 1, null) != null ? { id: int(l.id, 0, 1e9, 0), pid: l.pid, n: l.n, tech: int(l.tech, 0, 9, 0), lines: arr(l.lines).slice(0, 12).map(t => str(t, 160)), round: int(l.round, 0, 9999, 0) } : null;
  }
  // Der Zustand muss in sich schlüssig sein, sonst läuft die Engine ins Leere.
  if (phase === 'resolve' && !res) fail('Abwicklung');
  if (phase === 'over' && g.winner == null && !(g.sturm && g.sturm.ende)) fail('Sieger');
  if (['token', 'upgrade', 'gov', 'sage'].includes(phase) && (!queue[0] || queue[0].k !== phase)) fail('Warteschlange');
  if (res && res.combat && res.combat.stage === 'def' && res.combat.def == null) fail('Kampf');
  if (res && armyModeBad(res, players[g.turn])) fail('Armeen');
  try { E.legal(g); E.hexOptions(g); E.actor(g); } catch (e) { fail('Regeln'); }
  return g;
}
function armyModeBad(r, p) {
  if (r.type === 'wehr' && r.mode === 'army') return !p.arm || !Array.isArray(r.mp) || r.mp.length !== p.arm.length || (r.sel != null && r.sel >= p.arm.length);
  if (r.type === 'handel') return !Array.isArray(r.moved) || (r.sel != null && r.sel >= p.car.length);
  return false;
}
function cleanUhr(m, n) {
  const u = m.uhr, wer = u && T.FRISTEN.includes(m.frist) ? int(u.wer, 0, n - 1, null) : null;
  return wer == null || !Number.isFinite(u.bis) ? null : { wer, eigen: u.eigen === true, bis: u.bis, ki: int(u.ki, 0, 1e9, 0), fuer: int(u.fuer, 0, n - 1, null) };
}
function cleanMeta(m) {
  if (!m || m.v !== 1 || !CODE.test(m.code)) return null;
  const n = int(m.n, 2, 5, null); if (n == null) return null;
  const used = new Set();
  const seats = Array.from({ length: n }, (_, i) => {
    const s = Array.isArray(m.seats) ? m.seats[i] : null;
    if (!s || typeof s.uid !== 'string' || !s.uid) return null;
    const clan = E.CLANS[s.clan] && !used.has(s.clan) ? s.clan : Object.keys(E.CLANS).find(c => !used.has(c));
    used.add(clan);
    const seat = { uid: s.uid.slice(0, 80), name: str(s.name, 18).trim() || E.CLANS[clan].name, clan }, ki = s.uid === T.KI ? int(s.ki, 1, 3, 2) : 0;
    return ki ? Object.assign(seat, { ki }) : seat;
  });
  return { v: 1, code: m.code, host: str(m.host, 80), x: m.x === true, n, seats, status: ['lobby', 'play', 'over'].includes(m.status) ? m.status : 'lobby', round: int(m.round, 0, 9999, 0), rev: int(m.rev, 0, 1e9, 0), at: Number(m.at) || 0, dran: int(m.dran, 0, n - 1, null), ruhm: EilandRuhm.ergebnis(m.ruhm),
    ...(T.FORMEN.includes(m.form) && m.form !== 'insel' ? { form: m.form } : {}), ...(m.sturm === true ? { sturm: true } : {}), ...(T.SZENEN[m.szene] ? { szene: m.szene } : {}), len: E.lenOf(m), frist: T.FRISTEN.includes(m.frist) ? m.frist : 0, uhr: cleanUhr(m, n) };
}
/** Kopf einer Partie aus dem Archiv. */
function cleanArchiv(m) {
  const c = cleanMeta(m);
  return c && Object.assign(c, { sieger: int(m.sieger, 0, c.n - 1, null), ende: ['sieg', 'niederlage'].includes(m.ende) ? m.ende : null });
}
function cleanState(s) {
  if (!s || typeof s.s !== 'string' || s.s.length > 400000) return null;
  return { s: s.s, rev: int(s.rev, 0, 1e9, 0), by: str(s.by, 40), at: Number(s.at) || 0 };
}

// ---------- Anschluss: Claude-Ablage ----------
async function claudeBackend() {
  if (!(window.claude && typeof window.claude.use === 'function')) return null;
  const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
  if (!db) return null;
  let uid = null, can = null;
  try { uid = user ? await user.id() : null; can = user ? await user.can('data.write') : null; } catch (_) {}
  if (!uid) return null;
  const metaRef = c => db.doc('tables/' + c), stateRef = c => db.doc('tables/' + c + '/state/g');
  const saved = keep.get('eiland.name');
  let me = null;
  try { if (saved) me = { id: String(uid), name: T.cleanName(saved) }; } catch (_) {}
  // Hier gibt es keinen Server, der die Regeln durchsetzt: Die Seite prüft sie selbst, bevor sie schreibt.
  const metas = async () => (await db.collection('tables').orderBy('at', 'desc').limit(100).get()).docs.filter(d => d.exists).map(d => cleanMeta(d.data())).filter(m => m && !T.expired(m, Date.now()));
  const drop = async code => { await stateRef(code).delete(); await metaRef(code).delete(); };
  return {
    kind: 'claude',      // hier meldet Claude die Leute an, ein Passwort gibt es nicht
    canWrite: can !== false,
    get me() { return me; }, get uid() { return me && me.id; },
    async login(name) { me = { id: String(uid), name: T.cleanName(name) }; keep.set('eiland.name', me.name); },
    async logout() {
      if (T.ownTables(await metas(), me.id).length) throw { code: 'partie', message: 'Verlasse zuerst deine Partien, dann kannst du dich abmelden.' };
      me = null; keep.set('eiland.name', null);
    },
    list(cb, err) {
      return db.collection('tables').orderBy('at', 'desc').limit(100).onSnapshot(qs => cb(T.listOf(qs.docs.filter(d => d.exists).map(d => cleanMeta(d.data())).filter(Boolean), Date.now())), err);
    },
    watch(code, cb, err) {
      let meta = null, state = null, gotM = false, gotS = false;
      const fire = () => { if (gotM && gotS) cb({ meta, state }); };
      // „nicht gefunden“ aus dem Zwischenspeicher heißt noch nicht, dass der Tisch fehlt
      const u1 = metaRef(code).onSnapshot(s => { if (!s.exists && s.metadata && s.metadata.fromCache) return; meta = s.exists ? s.data() : null; gotM = true; fire(); }, err);
      const u2 = stateRef(code).onSnapshot(s => { if (!s.exists && s.metadata && s.metadata.fromCache) return; state = s.exists ? s.data() : null; gotS = true; fire(); }, err);
      return () => { u1(); u2(); };
    },
    async create(opt) {
      T.assertFree(await metas(), me);
      const meta = T.create(T.newCode(), opt, me, Date.now()), ref = metaRef(meta.code);
      if ((await ref.get()).exists) throw { code: 'busy' };
      await ref.set(meta);
      return meta;
    },
    async act(code, a) {
      if (a.t === 'join') T.assertFree(await metas(), me, code);
      return change(code, async m => {
        const next = T.act(m, a, me, Date.now());
        if (!next) { await drop(code); return null; }
        if (a.t === 'start') await stateRef(code).set(T.packState(a.state, Date.now()));
        return next;
      });
    },
    async putState(code, st) {
      const cur = await metaRef(code).get(), m = cur.exists ? cur.data() : null;
      if (m) try { T.pruefeUhr(m, st, Date.now()); } catch (e) { if (e.code === 'stand') return false; throw e; }
      await stateRef(code).set(T.packState(st, Date.now()));
      if (!m || m.status !== 'play') return true;
      const p = T.progress(m, st, 0);
      if (p.news || p.uhr) await change(code, x => (x.status === 'play' ? T.progress(x, st, Date.now()).meta : null));
      return true;
    },
  };
  // Die Ablage kennt keine Transaktionen: kurze Sperre nehmen, lesen, ändern, schreiben.
  async function change(code, fn) {
    const ref = metaRef(code);
    for (let i = 0; i < 8; i++) {
      const lease = await ref.acquire({ holder: cid, ttlMs: 2500 });
      if (!lease.acquired) { await sleep(250 + Math.random() * 350); continue; }
      // Sperren laufen nur von selbst ab; eine kurze Verlängerung gibt sie früher frei.
      const release = () => { ref.acquire({ holder: cid, ttlMs: 1000 }).catch(() => {}); };
      let gone = false;
      try {
        const snap = await ref.get();
        if (!snap.exists) throw { code: 'weg', message: 'Diesen Tisch gibt es nicht mehr.' };
        const next = await fn(clone(snap.data()));
        if (!next) { gone = true; return null; }
        await ref.set(next);
        return next;
      } finally { if (!gone) release(); }
    }
    throw { code: 'busy' };
  }
}

// ---------- Anschluss: eigener Server ----------
async function serverBackend() {
  if (!/^https?:$/.test(location.protocol)) return null;
  const tag = document.querySelector('meta[name="eiland-server"]');
  const api = ((tag && tag.content) || '.').replace(/\/+$/, '') + '/api';
  let ws = false, pushKey = null, anbieter = [];
  try {
    const r = await fetch(api + '/health', { cache: 'no-store' }), j = await r.json();
    if (!j || j.name !== 'eiland') return null;
    pushKey = typeof j.push === 'string' ? j.push : null;
    anbieter = ['google', 'github'].filter(a => Array.isArray(j.anbieter) && j.anbieter.includes(a));      // welche Anmeldungen der Server eingerichtet hat
    ws = j.ws === true;                           // Cloudflare meldet Änderungen per WebSocket, der Node-Server per Server-Sent Events
  } catch (_) { return null; }
  let token = keep.get('eiland.token'), me = null;
  // Schlüssel von Namen ohne Passwort: Wer unter so einem Namen ein Konto anlegt, behält damit Ruhm und Erfolge.
  const alte = () => { try { const o = JSON.parse(keep.get('eiland.schluessel') || '[]'); return Array.isArray(o) ? o.filter(Array.isArray) : []; } catch (_) { return []; } };
  const ohne = k => alte().filter(x => x[0] !== k);
  const merke = () => { const k = T.nameKey(me.name); keep.set('eiland.schluessel', JSON.stringify((me.pw ? ohne(k) : [[k, token], ...ohne(k)]).slice(0, 8))); };
  const req = async (method, path, body, kopf) => {
    const headers = Object.assign({}, kopf);
    if (body) headers['content-type'] = 'application/json';
    if (token) headers.authorization = 'Bearer ' + token;
    const r = await fetch(api + path, { method, cache: 'no-store', headers, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => null);
    if (r.ok) return d;
    if (r.status === 401) { token = null; me = null; keep.set('eiland.token', null); }
    throw { code: (d && d.error) || 'http', message: d && d.text, table: d && d.code };
  };
  if (token) try { me = await req('GET', '/me'); merke(); } catch (_) {}       // abgelaufen: Die Seite fragt neu nach dem Namen
  const parse = (text, on) => { let d = null; try { d = JSON.parse(text); } catch (_) {} if (d) on(d); };
  const sse = (path, on) => {
    const es = new EventSource(api + path);      // verbindet sich nach Abbrüchen selbst neu
    es.onmessage = e => parse(e.data, on);
    return () => es.close();
  };
  const socket = (path, on) => {
    const url = new URL(api + path, location.href); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    let sock = null, closed = false, retry = 0, beat = 0;
    const open = () => {
      sock = new WebSocket(url);
      sock.onopen = () => { beat = setInterval(() => { try { sock.send('ping'); } catch (_) {} }, 30000); };
      sock.onmessage = e => { if (e.data !== 'pong') parse(e.data, on); };
      sock.onclose = () => { clearInterval(beat); if (!closed) retry = setTimeout(open, 1200 + Math.random() * 1200); };   // neu verbinden; der Server schickt dann den aktuellen Stand
      sock.onerror = () => {};
    };
    open();
    return () => { closed = true; clearTimeout(retry); clearInterval(beat); try { sock.close(); } catch (_) {} };
  };
  const stream = (path, on) => (ws ? socket(path, on) : sse(path, on));
  const schluessel = name => { const k = T.nameKey(name.normalize('NFKC').replace(/\s+/g, ' ').trim()), alt = alte().find(x => x[0] === k); return alt ? alt[1] : undefined; };
  const drin = r => { token = r.token; me = { id: r.id, name: r.name, pw: r.pw, mit: r.mit || [] }; keep.set('eiland.token', token); keep.set('eiland.name', me.name); merke(); };
  return {
    kind: 'server', canWrite: true, anbieter,
    get me() { return me; }, get uid() { return me && me.id; },
    async login(name, pw, neu) {
      drin(await req('POST', '/me', { name, pw, neu: neu === true, alt: neu ? schluessel(name) : undefined }));
    },
    /** Beginnt die Anmeldung bei Google oder GitHub und liefert die Adresse, zu der die Seite wechseln muss. Danach geht es mit ?anmeldung hierher zurück. */
    async starten(art) {
      const { csrfToken } = await req('GET', '/auth/csrf');
      return (await req('POST', '/auth/signin/' + art, { csrfToken, callbackUrl: new URL('./?anmeldung', location.href).href }, { 'X-Auth-Return-Redirect': '1' })).url;
    },
    /** Löst die Anmeldung nach der Rückkehr ein. was: {} anmelden, { name } Konto anlegen, { verbinden: true } mit dem angemeldeten Konto verbinden.
        Liefert { art, vorschlag }, wenn es noch kein Konto dazu gibt, sonst nichts. */
    async einloesen(was) {
      const r = await req('POST', '/me/extern', Object.assign({}, was, was.name ? { alt: schluessel(was.name) } : null));
      if (r.neu) return { art: r.art, vorschlag: r.vorschlag };
      drin(r);
    },
    async logout() { await req('DELETE', '/me'); token = null; me = null; keep.set('eiland.token', null); },
    /** Der Server schickt allen dieselbe Liste und kappt sie bei LIST Tischen. Erst dann können eigene fehlen und werden dazugeholt. */
    list(cb) {
      let nr = 0;
      const aus = stream('/stream', async d => {
        const n = ++nr, l = Array.isArray(d.tables) ? d.tables : [];
        if (me && l.length >= T.LIST) try { for (const m of (await req('GET', '/me')).tables) if (!l.some(x => x.code === m.code)) l.push(m); } catch (_) {}
        if (n === nr) cb(l);
      });
      return () => { nr = -1; aus(); };
    },
    watch(code, cb) { return stream('/stream?code=' + encodeURIComponent(code), d => cb({ meta: d.meta || null, state: d.state || null, now: d.now })); },
    ruhm(mon, len) { return req('GET', `/ruhm/${mon || 'alle'}/${len || 0}`); },
    /** Beendete Partien des angemeldeten Kontos, die neueste zuerst: [{ id, meta }]. */
    async archiv() { return (await req('GET', '/archiv')).partien.map(e => ({ id: String(e.id), meta: cleanArchiv(e.meta) })).filter(e => e.meta && /^[\w-]+$/.test(e.id)); },
    async archivEins(id) { const e = await req('GET', '/archiv/' + id); return { meta: cleanArchiv(e.meta), state: cleanState(e.state) }; },
    archivWeg(id) { return req('DELETE', '/archiv/' + id); },
    // Push-Nachrichten (melden.js); null, wenn der Server keine schickt
    push: pushKey && { key: pushKey, an: (sub, test) => req('POST', '/push', { sub, test, seite: new URL('./', location.href).href }), aus: endpoint => req('POST', '/push/aus', { endpoint }), gesehen: (code, tat) => req('POST', '/push/gesehen', { code, tat }) },
    async create(opt) { return (await req('POST', '/tables', opt)).meta; },
    async act(code, a) { return (await req('POST', '/tables/' + code + '/act', a)).meta; },
    async putState(code, st) { try { await req('PUT', '/tables/' + code + '/state', st); return true; } catch (e) { if (e.code !== 'stand') throw e; return false; } },
  };
}

/** Findet den passenden Anschluss oder null, wenn hier kein Online-Spiel möglich ist. */
async function detect() {
  let be = null;
  try { be = await claudeBackend(); } catch (_) {}
  if (!be) try { be = await serverBackend(); } catch (_) {}
  return be;
}

return { cid, CODE, FREI: T.FREI, pack, unpack, cleanMeta, cleanState, detect, clone };
})();
if (typeof module !== 'undefined') module.exports = EilandNet;
