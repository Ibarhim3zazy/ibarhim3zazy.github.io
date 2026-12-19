/* Shared debts, amanat and commitments between two people who both use the app.
   - Each person picks a @username; a link starts when the other one accepts.
   - Every shared item lives once on the server in two versions: what both agreed on, and a change waiting for an answer.
   - A change counts right away for whoever made it; the other side only takes it after approving.
   - Nothing here hooks into the app's forms: after each sync every shared record is compared with what was agreed,
     and any difference (edit, payment, return, delete) becomes one proposal. So no way of editing is ever missed.
   - Content is encrypted with a key only the two people can make (ECDH between their two keys); the server can't read it.
   - Where the holder keeps the money (the kind of account only) travels beside the items, one list per side: nothing to approve.
   decide() is pure and tested in Node. */
(function (root) {
  const { same, merge3 } = root.Sync;
  const GONE = { deleted: true };
  const gone = x => !x || !!x.deleted;
  const eq = (a, b) => (gone(a) && gone(b) ? true : gone(a) || gone(b) ? false : same(a, b));

  /* Lists in one fixed order, so the same content always compares equal. */
  const tidy = v => (!v || !Array.isArray(v.pays) ? v : { ...v, pays: v.pays.slice().sort((a, b) => (String(a.id || a.month) < String(b.id || b.month) ? -1 : 1)) });

  /** What to do with one item. B = the agreed version this device last took in (undefined: never saw any),
      L = how it looks here now (null: never here, {deleted}: deleted here),
      srv = { S: agreed, P: proposed, mine: proposed by me, state: 'wait' | 'no' | '' }.
      Returns { B, apply?, send? } (send: null takes back my proposal). */
  function decide(B, L, srv) {
    const S = srv.S || null, P = srv.P || null, out = { B };
    let cur = L || null;
    if (S && (B === undefined || !eq(S, B) )) {
      const first = B === undefined;
      if (first && L) { /* This device just joined: what came with the account's own records is the truth here. */ }
      else if (eq(L, B)) cur = S;
      else if (!eq(L, S)) {
        const m = merge3(B && !B.deleted ? { ...B, updatedAt: 0 } : null, { ...(L || GONE), updatedAt: 1 }, { ...S, updatedAt: 2 }).rec;
        cur = gone(m) ? GONE : tidy((({ updatedAt, createdAt, ...x }) => x)(m));
      }
      if (!eq(cur, L)) out.apply = cur;
      out.B = S;
    }
    if (eq(cur, S)) { if (P && srv.mine) out.send = null; }
    else if (P && !srv.mine && srv.state === 'wait') out.hold = true;
    else if (P && srv.mine && !srv.force && eq(P, cur)) { /* waiting for an answer, or refused as it is */ }
    else if (cur) out.send = cur;
    return out;
  }

  /* ---------- the two-person key ---------- */
  const te = new TextEncoder(), td = new TextDecoder();
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const hex = u8 => [...u8].map(x => x.toString(16).padStart(2, '0')).join('');
  const subtle = () => root.crypto.subtle;
  const sha = async s => hex(new Uint8Array(await subtle().digest('SHA-256', te.encode(s))));
  const EC = { name: 'ECDH', namedCurve: 'P-256' };
  async function newPair() {
    const k = await subtle().generateKey(EC, true, ['deriveBits']);
    return { priv: await subtle().exportKey('jwk', k.privateKey), pub: b64(new Uint8Array(await subtle().exportKey('raw', k.publicKey))) };
  }
  async function pairKey(priv, pub) {
    const a = await subtle().importKey('jwk', priv, EC, false, ['deriveBits']);
    const b = await subtle().importKey('raw', unb64(pub), EC, false, []);
    const bits = await subtle().deriveBits({ name: 'ECDH', public: b }, a, 256);
    const h = await subtle().importKey('raw', bits, 'HKDF', false, ['deriveKey']);
    return subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: te.encode('ezbotha/share/v1') }, h, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  /* The item's address is bound into the encryption, so the server can't move one item's content onto another. */
  async function lock(key, addr, obj) {
    const iv = root.crypto.getRandomValues(new Uint8Array(12));
    const body = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(addr) }, key, te.encode(JSON.stringify(obj))));
    const out = new Uint8Array(12 + body.length); out.set(iv); out.set(body, 12);
    return b64(out);
  }
  async function unlock(key, addr, blob) {
    const u = unb64(blob);
    return JSON.parse(td.decode(await subtle().decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12), additionalData: te.encode(addr) }, key, u.subarray(12))));
  }

  /* ---------- the engine ----------
     host: { view(rec) → what's shared of a record, flip(view) → the same seen from the other side,
             linkOf(rec) → the friend a record belongs to, apply(key, view, rec, ctx), news(rows), changed() } */
  function Engine(opts) {
    const S = opts.store, sync = opts.sync, host = opts.host;
    const st = () => { const x = sync.shareState(); x.items = x.items || {}; x.links = x.links || []; x.places = x.places || {}; return x; };
    const me = () => S.get('friend_me');
    const friends = () => S.all('friend').filter(f => f.id !== 'friend_me');
    const ready = () => sync.signedIn() && !!me();
    const keyCache = new Map();
    async function keyFor(f) {
      const m = me(), id = m.pub + f.pub;
      if (!keyCache.has(id)) keyCache.set(id, await pairKey(m.priv, f.pub));
      return keyCache.get(id);
    }
    const linkRow = id => st().links.find(l => l.id === id);
    /* A link works when the server says so and the other side's key is still the one first seen. */
    const live = f => { const l = f && linkRow(f.link); return !!l && l.state === 'on' && l.pub === f.pub; };
    const friendOf = id => S.get('friend_' + id);
    const parts = key => ({ link: key.slice(0, 36), sid: key.slice(37) });

    const write = async (f, key, view) => lock(await keyFor(f), key, { by: me().pub, v: view });
    async function read(f, key, blob) {
      if (!blob) return null;
      const x = await unlock(await keyFor(f), key, blob);
      return x.by === me().pub ? x.v : host.flip(x.v);
    }
    async function takeRow(row) {
      const f = friendOf(row.link), key = row.link + ':' + row.sid, s = st(), old = s.items[key] || {};
      if (!live(f)) return null;
      const it = { ...old, key, seq: row.seq, mine: !!row.prop_mine, state: row.state, act: row.act, actMine: !!row.act_mine, at: Date.now(), force: false };
      try { it.S = await read(f, key, row.agreed); it.P = await read(f, key, row.prop); it.bad = false; } catch (e) { it.bad = true; }
      s.items[key] = it;
      return it;
    }

    /* Each side's list of places has its own fixed address under the link, and its own encryption label, so an
       older version of the app can't open it and leaves it alone. */
    const sidCache = new Map();
    async function placesSid(pub) { if (!sidCache.has(pub)) sidCache.set(pub, (await sha('places/' + pub)).slice(0, 32)); return sidCache.get(pub); }
    async function placesSide(f, sid) { return !live(f) ? '' : sid === await placesSid(me().pub) ? 'me' : sid === await placesSid(f.pub) ? 'them' : ''; }
    async function takePlaces(f, row, side) {
      const s = st(), key = row.link + ':' + row.sid, p = s.places[row.link] = s.places[row.link] || {}, was = p[side];
      let v = {};
      try { const x = await unlock(await keyFor(f), key + '/places', row.prop); if (x.by === (side === 'me' ? me().pub : f.pub) && x.v) v = x.v; } catch (e) { }
      delete s.items[key];
      p[side] = { seq: row.seq, v };
      if (side === 'me' || !was || was.seq === row.seq) return null;
      const fresh = [];
      for (const sid of Object.keys(v)) {
        const had = new Set((((was.v || {})[sid] || {}).mv || []).map(m => m.i));
        fresh.push(...(v[sid].mv || []).filter(m => !had.has(m.i)));
      }
      const mv = fresh[fresh.length - 1];
      if (mv) return { what: 'move', who: f.username, mv: { ...mv, n: (mv.b ? fresh.filter(m => m.b === mv.b) : [mv]).reduce((a, m) => a + (Number(m.n) || 0), 0) } };
      return null;
    }
    async function sendPlaces(f) {
      const s = st(), mine = (s.places[f.link] || {}).me;
      const v = host.places(f, key => { const i = s.items[key]; return !!i && !gone(i.S); });
      if (same(v, (mine && mine.v) || {})) return;
      const sid = await placesSid(me().pub), key = f.link + ':' + sid;
      const res = await sync.rpc('daftari_share_put', { link_id: f.link, item: sid, base: mine ? mine.seq : 0, blob: await lock(await keyFor(f), key + '/places', { by: me().pub, v }) });
      if (res && res.row) await takePlaces(f, res.row, 'me');
    }

    async function pull() {
      const s = st(), news = [];
      /* Before 5.16 the other side's places were skipped: read everything once more. */
      if (!s.pv) { s.cursor = 0; s.pv = 1; }
      for (let g = 0; g < 50; g++) {
        const res = await sync.rpc('daftari_share_pull', { since: s.cursor || 0 });
        s.links = res.links || [];
        s.username = (res.me || {}).username || '';
        s.mePub = (res.me || {}).pub || '';
        for (const l of s.links) {
          const f = friendOf(l.id);
          if (!f) continue;
          /* The key is remembered the first time the link is on; a different one later isn't trusted. */
          if (!f.pub || f.username !== l.username) S.put({ ...f, pub: f.pub || l.pub, username: l.username });
          if (l.state === 'on' && !f.since) { S.put({ ...S.get(f.id), since: Date.now() }); if (!l.act_mine) news.push({ what: 'link-on', who: l.username }); }
        }
        /* A link this account accepted on another device whose own record hasn't arrived yet: come back later. */
        const late = s.links.some(l => l.state === 'on' && !friendOf(l.id));
        for (const row of res.rows || []) {
          if (late && !friendOf(row.link)) return news;
          const side = await placesSide(friendOf(row.link), row.sid);
          if (side) { const n = await takePlaces(friendOf(row.link), row, side); if (n) news.push(n); s.cursor = Math.max(s.cursor || 0, row.seq); continue; }
          const was = s.items[row.link + ':' + row.sid], it = await takeRow(row);
          if (it && !it.actMine && it.act !== 'back' && (!was || was.seq !== it.seq)) news.push({ what: it.act, who: friendOf(row.link).username, key: it.key });
          s.cursor = Math.max(s.cursor || 0, row.seq);
        }
        if (!res.more) break;
      }
      return news;
    }

    /* Every shared record on this device, by its address. */
    function localMap() {
      const m = new Map();
      ['debt', 'amana', 'commitment'].forEach(t => S.all(t).forEach(r => { if (r.sh && r.sh !== 'off') m.set(r.sh, r); }));
      return m;
    }
    function localOf(it, map) {
      const r = map.get(it.key);
      if (r) { it.lid = r.id; return host.view(r); }
      const ids = [it.lid, ...['debt', 'amana', 'commitment'].map(t => t + '_s' + parts(it.key).sid)].filter(Boolean);
      return ids.some(id => { const x = S.raw(id); return x && x.deleted; }) ? GONE : null;
    }
    async function attach() {
      const s = st();
      const on = new Set(s.links.filter(l => l.state === 'on').map(l => l.id));
      for (const t of ['debt', 'amana', 'commitment']) for (const r of S.all(t)) {
        if (r.sh === 'off') continue;
        if (r.sh) { if (!on.has(parts(r.sh).link)) { const x = { ...r }; delete x.sh; S.put(x); } continue; }
        const f = host.linkOf(r);
        if (!f || !live(f) || !f.since) continue;
        /* What was still open between them when they linked goes too (the link form says so); closed ones stay here.
           Links from before this was said (no f.old) wait until the user sends the older ones. */
        if (t !== 'commitment' && S.createdOf(r) < f.since && !(f.old && host.isOpen(r))) continue;
        S.put({ ...r, sh: await addressFor(f, r) });
      }
      Object.keys(s.items).forEach(k => { if (!on.has(parts(k).link)) delete s.items[k]; });
      Object.keys(s.places).forEach(k => { if (!on.has(k)) delete s.places[k]; });
    }
    /* Made from the record's id, so two of my devices give the same record the same address. */
    const addressFor = async (f, r) => f.link + ':' + (await sha(f.link + '/' + r.id)).slice(0, 32);

    async function settle(it, map, ctx) {
      const f = friendOf(parts(it.key).link);
      if (!live(f) || it.bad) return false;
      const L = localOf(it, map);
      /* Approved on my other device a moment ago: its own record (with the account it chose) is on the way. */
      if (!ctx && it.S && it.actMine && it.act === 'yes' && !eq(it.S, it.B) && !eq(it.S, L) && Date.now() - it.at < 120000) return false;
      const d = decide(it.B, L, it);
      let did = false;
      if (d.apply) { host.apply(it.key, d.apply, map.get(it.key) || null, { ...(ctx || {}), friend: f }); did = true; }
      it.B = d.B;
      if (d.send !== undefined) {
        const res = await sync.rpc('daftari_share_put', { link_id: parts(it.key).link, item: parts(it.key).sid, base: it.seq || 0, blob: d.send ? await write(f, it.key, d.send) : null });
        if (res && res.row) await takeRow(res.row);
      }
      return did;
    }

    let busy = null, queued = false;
    async function cycle() {
      const s = st();
      const look = () => s.links.map(l => l.id + l.seq + l.state).join() + Object.values(s.items).map(i => i.key + i.seq + i.state).join() + Object.values(s.places).map(p => (p.them || {}).seq).join();
      const before = look(), knew = new Set(s.links.map(l => l.id));
      const news = await pull();
      s.links.filter(l => l.state === 'wait' && !l.mine && !knew.has(l.id)).forEach(l => news.push({ what: 'link-wait', who: l.username }));
      /* This account's key was replaced somewhere else: nothing here can be opened until the username is set again. */
      if (s.mePub && me() && s.mePub !== me().pub) { s.lost = true; sync.saveState(); return; }
      s.lost = false;
      await attach();
      let did = false;
      const map = localMap();
      map.forEach((r, key) => { if (!s.items[key]) s.items[key] = { key, B: undefined, S: null, P: null, state: '', seq: 0 }; });
      for (const key of Object.keys(s.items)) { if (s.items[key] && await settle(s.items[key], map)) did = true; }
      for (const f of friends().filter(live)) await sendPlaces(f);
      sync.saveState();
      if (news.length) host.news(news);
      if (did || look() !== before) host.changed();
      host.seen(Math.max(s.cursor || 0, ...s.links.map(l => l.seq)));
    }
    function run() {
      if (!ready()) return Promise.resolve();
      if (busy) { queued = true; return busy; }
      busy = cycle().catch(e => { if (e.code !== 'offline') st().error = e.message || String(e); })
        .then(() => { busy = null; if (queued) { queued = false; return run(); } });
      return busy;
    }
    /* One thing at a time: an answer waits for the round in progress. */
    const alone = async fn => { while (busy) await busy; let end; busy = new Promise(r => { end = r; }); try { return await fn(); } finally { busy = null; end(); sync.saveState(); if (queued) { queued = false; run(); } } };

    /* ---------- what the user does ---------- */
    async function setup(username) {
      username = username.trim().toLowerCase().replace(/^@/, '');
      let m = me();
      const fresh = !m;
      if (!m) { const p = await newPair(); m = { id: 'friend_me', type: 'friend', priv: p.priv, pub: p.pub }; }
      const res = await sync.rpc('daftari_set_me', { name: username, key: m.pub });
      S.put({ ...m, username: res.username });
      const s = st(); s.username = res.username; s.mePub = m.pub; s.lost = false;
      if (fresh) { s.cursor = 0; s.items = {}; s.places = {}; }
      sync.saveState();
      return res.username;
    }
    const profile = () => sync.rpc('daftari_me');
    async function ask(username, name) {
      const l = await sync.rpc('daftari_link_ask', { name: username.trim().toLowerCase().replace(/^@/, '') });
      keep(l);
      if (l.state === 'wait' && !l.mine) return answerLink(l.id, true, name);
      S.put({ ...(friendOf(l.id) || { id: 'friend_' + l.id, type: 'friend' }), link: l.id, username: l.username, pub: l.pub, name, old: true });
      sync.saveState();
      return l;
    }
    function keep(l) { const s = st(); s.links = [...s.links.filter(x => x.id !== l.id), l]; }
    async function answerLink(id, yes, name) {
      /* Already accepted but the name never got saved here: only the name is missing. */
      const cur = linkRow(id);
      const l = yes && cur && cur.state === 'on' ? cur : await sync.rpc('daftari_link_answer', { link_id: id, what: yes ? 'yes' : 'no' });
      keep(l);
      if (yes) S.put({ id: 'friend_' + id, type: 'friend', link: id, username: l.username, pub: l.pub, name, since: Date.now(), old: true });
      sync.saveState();
      return l;
    }
    async function unlink(id) {
      keep(await sync.rpc('daftari_link_answer', { link_id: id, what: 'off' }));
      await alone(attach);
      S.del('friend_' + id);
    }
    /* ctx: { accountId } for money that moved, { same: record } when the item is one already recorded here. */
    function answer(key, yes, ctx) {
      return alone(async () => {
        const it = st().items[key];
        if (!it) return { ok: false };
        const res = await sync.rpc('daftari_share_answer', { link_id: parts(key).link, item: parts(key).sid, base: it.seq, yes });
        if (!res.row) return { ok: false };
        const now = await takeRow(res.row);
        if (!res.ok) return { ok: false };
        if (yes) {
          const was = ctx && ctx.same && ctx.same.sh;
          if (ctx && ctx.same) { const r = host.adopt(key, ctx.same, now.S); now.B = host.view(r); }
          /* Both had sent the same one: mine is taken back, theirs is the one that stays. */
          if (was && was !== key && st().items[was]) await settle(st().items[was], localMap(), {});
          await settle(now, localMap(), ctx || {});
        }
        return { ok: true };
      });
    }
    /* My refused (or still waiting) change: back to what we agreed on. */
    const revert = key => alone(async () => {
      const it = st().items[key], map = localMap();
      if (!it) return;
      if (it.S) host.apply(key, it.S.deleted ? GONE : it.S, map.get(key) || null, { friend: friendOf(parts(key).link) });
      it.B = it.S || undefined;
      await settle(it, localMap(), {});
    });
    const again = key => alone(async () => { const it = st().items[key]; if (it) { it.force = true; await settle(it, localMap(), {}); } });
    /* Never agreed on: it stays here as a private record. */
    const keepPrivate = key => alone(async () => {
      const r = localMap().get(key), it = st().items[key];
      if (r) S.put({ ...r, sh: 'off' });
      if (it) { it.lid = null; await settle(it, localMap(), {}); }
    });
    async function send(recs) { for (const r of recs) { const f = host.linkOf(r); if (f && live(f)) S.put({ ...r, sh: await addressFor(f, r) }); } return run(); }

    const items = () => (ready() ? Object.values(st().items).filter(it => !it.bad && live(friendOf(parts(it.key).link))) : []);
    return {
      run, ready, setup, profile, ask, answerLink, unlink, answer, revert, again, keepPrivate, send, live,
      me, friends, friendOf: key => friendOf(parts(key).link), username: () => st().username || (me() || {}).username || '',
      lost: () => !!st().lost, error: () => st().error || '',
      waiting: () => items().filter(it => it.state === 'wait' && !it.mine && it.P).sort((a, b) => { const d = it => String(((it.P.deleted ? it.S : it.P) || {}).date || ''); return d(a) < d(b) ? 1 : d(a) > d(b) ? -1 : 0; }),
      refused: () => items().filter(it => it.state === 'no' && it.mine && it.P).sort((a, b) => { const d = it => String(((it.P.deleted ? it.S : it.P) || {}).date || ''); return d(a) < d(b) ? 1 : d(a) > d(b) ? -1 : 0; }),
      requests: () => (ready() ? st().links.filter(l => (l.state === 'wait' && !l.mine) || (l.state === 'on' && !friendOf(l.id))) : []),
      linkState: f => (linkRow(f.link) || {}).state || 'off',
      /* '' private, 'wait' not approved yet, 'no' refused, 'ask' they changed it, 'ok' both agree */
      stateOf(rec) {
        if (!rec || !rec.sh || rec.sh === 'off' || !ready()) return '';
        const it = st().items[rec.sh];
        if (!it) return 'wait';
        if (it.state === 'wait') return it.mine ? 'wait' : 'ask';
        if (it.state === 'no' && it.mine) return eq(it.P, host.view(rec)) ? 'no' : 'wait';
        /* Edited a second ago and not sent yet: already not what was agreed. */
        return it.S && eq(it.S, host.view(rec)) ? 'ok' : 'wait';
      },
      /* Where the other side keeps it: { at: kind, mv: [{ f, t, d }] }, or null when they haven't said. */
      placeOf(rec) {
        if (!rec || !rec.sh || rec.sh === 'off' || !ready()) return null;
        const k = parts(rec.sh), p = (st().places[k.link] || {}).them;
        return (p && p.v && p.v[k.sid]) || null;
      },
      item: key => st().items[key] || null,
      local: key => localMap().get(key) || null
    };
  }
  root.Share = { decide, Engine, _crypto: { newPair, pairKey, lock, unlock, sha } };
})(typeof window !== 'undefined' ? window : globalThis);
