/* Online sync, offline first (like Microsoft To Do, and a bit more careful):
   - Everything is saved on the device first; the app never waits for the internet.
   - Only what changed goes up, and only what changed since the last time comes down (a cursor, like a delta link).
   - The server keeps a number (seq) for every version. A device can only replace the version it last saw;
     if someone else changed it first, the server says so and the device merges, then tries again (like If-Match / ETag).
   - Merging is per field, three ways (what it was, what I have, what they have): different fields both survive;
     lists with ids (payments, returns, paid months) merge entry by entry; only the same field changed on both
     devices is a real conflict, and then the newer one wins and the other value is kept in a list you can restore from.
   - Everything is encrypted on the device (AES-GCM) with a key only your password opens; the server sees noise.
   Pure parts (merge) work in Node for tests; the rest needs a browser. */
(function (root) {
  /* ---------- merging ---------- */
  function stable(v) {
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
    return v === undefined ? 'u' : JSON.stringify(v);
  }
  const same = (a, b) => stable(a) === stable(b);
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  /* Entries of a list that can be told apart: a payment by its id, a paid month by its month. */
  const keyOf = x => isObj(x) ? (x.id != null ? 'i:' + x.id : x.txId != null ? 't:' + x.txId : x.month != null ? 'm:' + x.month : null) : null;
  const keyed = arr => Array.isArray(arr) && arr.length > 0 && arr.every(x => keyOf(x) !== null);
  const META = new Set(['updatedAt', 'createdAt']);

  function mergeList(b, l, r, ctx, path) {
    const B = new Map((b || []).map(x => [keyOf(x), x])), L = new Map(l.map(x => [keyOf(x), x])), R = new Map(r.map(x => [keyOf(x), x]));
    const order = [...r.map(keyOf), ...l.map(keyOf).filter(k => !R.has(k))];
    const out = [];
    for (const k of order) {
      const inB = B.has(k), inL = L.has(k), inR = R.has(k);
      if (inL && inR) out.push(mergeValue(inB ? B.get(k) : NONE, L.get(k), R.get(k), ctx, path + '[' + k + ']'));
      else if (inL) { if (!(inB && same(B.get(k), L.get(k)))) out.push(L.get(k)); }      /* removed there, untouched here: removed */
      else if (inR) { if (!(inB && same(B.get(k), R.get(k)))) out.push(R.get(k)); }
    }
    return out;
  }

  /* "We never agreed on a version" is different from "the field wasn't there". */
  const NONE = { none: true };
  function mergeValue(b, l, r, ctx, path) {
    if (same(l, r)) return l;
    if (b !== NONE && same(b, l)) return r;
    if (b !== NONE && same(b, r)) return l;
    /* No common version and only one side has it: keep it. */
    if (b === NONE && (l === undefined || r === undefined)) return l === undefined ? r : l;
    if ((keyed(l) || Array.isArray(l) && l.length === 0) && (keyed(r) || Array.isArray(r) && r.length === 0) && (keyed(l) || keyed(r)) && (b === NONE || b === undefined || Array.isArray(b))) return mergeList(Array.isArray(b) ? b : null, l, r, ctx, path);
    if (isObj(l) && isObj(r) && (b === NONE || b === undefined || isObj(b))) {
      const out = {};
      new Set([...Object.keys(l), ...Object.keys(r)]).forEach(k => {
        const v = mergeValue(b === NONE ? NONE : b ? b[k] : undefined, l[k], r[k], ctx, path ? path + '.' + k : k);
        if (v !== undefined) out[k] = v;
      });
      return out;
    }
    /* Changed on both sides: the newer edit wins; the other is remembered. */
    const keep = ctx.localNewer ? l : r, other = ctx.localNewer ? r : l;
    ctx.conflicts.push({ field: path, kept: keep, other });
    return keep;
  }

  /** Three-way merge of one record. base = last version both agreed on (or null), local = this device, remote = server.
      Returns { rec, conflicts }. */
  function merge3(base, local, remote) {
    const lu = Number(local.updatedAt) || 0, ru = Number(remote.updatedAt) || 0;
    const ctx = { localNewer: lu > ru, conflicts: [] };
    const strip = x => { const o = { ...x }; META.forEach(k => delete o[k]); return o; };
    if (local.deleted || remote.deleted) {
      if (local.deleted && remote.deleted) return { rec: lu >= ru ? local : remote, conflicts: [] };
      const dead = local.deleted ? local : remote, alive = local.deleted ? remote : local;
      /* Deleted on one side and not touched on the other: deleted. Edited after the delete: the edit brings it back. */
      if (base && same(strip(base), strip(alive))) return { rec: dead, conflicts: [] };
      const editedLater = (Number(alive.updatedAt) || 0) > (Number(dead.updatedAt) || 0);
      return { rec: editedLater ? alive : dead, conflicts: [{ field: '*', kept: editedLater ? 'kept' : 'deleted', other: editedLater ? 'deleted' : 'kept' }] };
    }
    const rec = mergeValue(base ? strip(base) : NONE, strip(local), strip(remote), ctx, '');
    rec.updatedAt = Math.max(lu, ru);
    /* When it was first made: the earlier of the two, never a conflict. */
    const made = [local.createdAt, remote.createdAt].filter(x => Number(x) > 0);
    if (made.length) rec.createdAt = Math.min(...made);
    return { rec, conflicts: ctx.conflicts };
  }

  /* ---------- encoding and encryption (browser) ---------- */
  const te = new TextEncoder(), td = new TextDecoder();
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const b64url = u8 => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const cat = (...a) => { const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let o = 0; a.forEach(x => { out.set(x, o); o += x.length; }); return out; };
  const subtle = () => root.crypto && root.crypto.subtle;

  async function pbkdf2(password, salt, iterations) {
    const k = await subtle().importKey('raw', te.encode(password), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, k, 256));
  }
  /* What the server's login sees is derived from the password, never the password itself, so it can't open the data. */
  const authSecret = async (email, password) => 'd1.' + b64url(await pbkdf2(password, te.encode('daftari/auth/v1/' + email.trim().toLowerCase()), 150000));
  const aesKey = raw => subtle().importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function aesSeal(key, bytes) {
    const iv = root.crypto.getRandomValues(new Uint8Array(12));
    return cat(iv, new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, bytes)));
  }
  async function aesOpen(key, bytes) {
    return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, key, bytes.subarray(12)));
  }
  async function squeeze(bytes, way) {
    if (typeof CompressionStream === 'undefined') return null;
    const s = new Blob([bytes]).stream().pipeThrough(way === 'in' ? new CompressionStream('deflate-raw') : new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }

  /** The data key: random, made once per account, stored on the server only locked with the password. */
  async function newDataKey() { return root.crypto.getRandomValues(new Uint8Array(64)); }
  async function wrapKey(password, dataKey) {
    const salt = root.crypto.getRandomValues(new Uint8Array(16));
    const kek = await aesKey(await pbkdf2(password, salt, 310000));
    return { salt: b64(salt), wrapped: b64(await aesSeal(kek, dataKey)) };
  }
  async function unwrapKey(password, salt, wrapped) {
    const kek = await aesKey(await pbkdf2(password, unb64(salt), 310000));
    return aesOpen(kek, unb64(wrapped));   /* throws when the password is wrong */
  }
  async function keysFrom(dataKey) {
    return {
      enc: await aesKey(dataKey.subarray(0, 32)),
      mac: await subtle().importKey('raw', dataKey.subarray(32, 64), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    };
  }
  /* The server stores records under a code made from the id, so not even the kind of record (tx, debt…) shows. */
  const ridOf = async (keys, id) => b64url(new Uint8Array(await subtle().sign('HMAC', keys.mac, te.encode(id)))).slice(0, 32);
  async function seal(keys, rec) {
    const plain = te.encode(JSON.stringify(rec));
    const z = plain.length > 300 ? await squeeze(plain, 'in') : null;
    const body = z && z.length < plain.length ? cat(new Uint8Array([1]), z) : cat(new Uint8Array([0]), plain);
    return b64(await aesSeal(keys.enc, body));
  }
  async function unseal(keys, blob) {
    const body = await aesOpen(keys.enc, unb64(blob));
    const bytes = body[0] === 1 ? await squeeze(body.subarray(1), 'out') : body.subarray(1);
    return JSON.parse(td.decode(bytes));
  }

  /* ---------- talking to the server (Supabase: auth + two database functions) ---------- */
  function Api(cfg, st, save) {
    async function call(path, body, opts) {
      opts = opts || {};
      const headers = { apikey: cfg.key, 'Content-Type': 'application/json' };
      const token = opts.anon ? null : st.access;
      /* New-style keys (sb_…) aren't tokens: send them only as apikey. */
      if (token || !/^sb_/.test(cfg.key)) headers.Authorization = 'Bearer ' + (token || cfg.key);
      let res;
      try {
        res = await fetch(cfg.url + path, { method: opts.method || 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
      } catch (e) { const err = new Error('offline'); err.code = 'offline'; throw err; }
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) { data = { msg: text }; }
      if (res.status === 401 && !opts.anon && !opts.retried && st.refresh) {
        await refresh();
        return call(path, body, { ...opts, retried: true });
      }
      if (!res.ok) {
        const err = new Error((data && (data.msg || data.error_description || data.message || data.error)) || ('HTTP ' + res.status));
        err.code = (data && (data.error_code || data.code || data.error)) || res.status;
        err.status = res.status;
        throw err;
      }
      return data;
    }
    async function refresh() {
      const s = await call('/auth/v1/token?grant_type=refresh_token', { refresh_token: st.refresh }, { anon: true }).catch(e => {
        if (e.code !== 'offline') { st.access = null; st.refresh = null; st.needLogin = true; save(); }
        throw e;
      });
      setSession(s);
    }
    function setSession(s) {
      st.access = s.access_token; st.refresh = s.refresh_token;
      st.userId = s.user && s.user.id || st.userId;
      st.needLogin = false;
      save();
    }
    return { call, refresh, setSession, rpc: (fn, args) => call('/rest/v1/rpc/' + fn, args || {}) };
  }

  /* ---------- the sync engine ---------- */
  function Engine(opts) {
    const S = opts.store, cfg = opts.config;
    const st = { ...S.syncState() };
    let keys = null, running = false, again = false, timer = null, saveTimer = null;
    const listeners = [];
    const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => S.setSyncState(st), 50); };
    const saveNow = () => { clearTimeout(saveTimer); return S.setSyncState(st); };
    const notify = () => listeners.forEach(f => { try { f(status()); } catch (e) { } });
    const api = Api(cfg, st, save);
    const ready = () => !!(cfg.url && cfg.key);
    const signedIn = () => !!(st.email && st.refresh && st.dk);

    function status() {
      return { ready: ready(), signedIn: signedIn(), email: st.email || '', lastSync: st.lastSync || 0, running, error: st.lastError || '',
        needLogin: !!st.needLogin, pending: signedIn() ? dirty().length : 0, conflicts: (st.conflicts || []).slice(), pendingVerify: st.pendingVerify || '' };
    }
    async function loadKeys() { if (!keys && st.dk) keys = await keysFrom(unb64(st.dk)); return keys; }
    const baseOf = id => (st.base || {})[id];
    const setBase = (id, seq, rec) => { st.base = st.base || {}; st.base[id] = { s: seq, u: rec.updatedAt, b: rec.type === 'photo' ? null : rec }; };
    function dirty() {
      return S.rawAll().filter(r => { const b = baseOf(r.id); return !b || b.u !== r.updatedAt; });
    }

    /* Applies one server version to this device, merging with local edits made since the last sync. */
    function take(rec, seq, out) {
      const local = S.raw(rec.id), b = baseOf(rec.id);
      /* Our own upload coming back: nothing to do. */
      if (b && b.s === seq && local && local.updatedAt === b.u) return;
      if (!local || (b && local.updatedAt === b.u) || same(local, rec)) { out.push(rec); setBase(rec.id, seq, rec); return; }
      const m = merge3(b && b.b, local, rec);
      if (m.conflicts.length) {
        st.conflicts = [...(st.conflicts || []), ...m.conflicts.filter(c => c.field !== '*' || c.kept === 'deleted')
          .map(c => ({ id: rec.id, type: rec.type, field: c.field, kept: c.kept, other: c.other, at: Date.now() }))].slice(-30);
      }
      if (same(m.rec, rec)) { out.push(rec); setBase(rec.id, seq, rec); return; }
      /* The merged record is new: it stays "changed here" so it goes up next, on top of the server's version. */
      const merged = { ...m.rec, updatedAt: S.stamp() };
      out.push(merged);
      setBase(rec.id, seq, rec);
    }

    async function pull() {
      await loadKeys();
      let more = true, guard = 0, changedAny = false;
      while (more && guard++ < 200) {
        const res = await api.rpc('daftari_pull', { since: st.cursor || 0, lim: 300 });
        const rows = (res && res.rows) || [];
        const out = [];
        const mine = new Set(st.mine || []);
        for (const row of rows) {
          /* Our own upload coming back: skipped without even unlocking it. */
          if (mine.has(row.seq)) { st.cursor = Math.max(st.cursor || 0, row.seq); continue; }
          let rec;
          try { rec = await unseal(keys, row.blob); } catch (e) {
            /* Can't be opened: was the account's key replaced on another device ("forgot password")? Then sign in again. */
            const k = await api.rpc('daftari_get_key');
            if (k && k.wrapped && k.wrapped !== st.kw) { st.needLogin = true; save(); const err = new Error('key-changed'); err.code = 'key-changed'; throw err; }
            continue;
          }
          if (!rec || typeof rec.id !== 'string') continue;
          take(rec, row.seq, out);
          st.cursor = Math.max(st.cursor || 0, row.seq);
        }
        if (out.length) { await S.applyRemote(out); changedAny = true; }
        if (st.mine && st.mine.length) st.mine = st.mine.filter(s => s > (st.cursor || 0));
        more = !!(res && res.more) && rows.length > 0;
        save();
      }
      return changedAny;
    }

    async function push() {
      await loadKeys();
      let changedAny = false;
      for (let round = 0; round < 6; round++) {
        const list = dirty();
        if (!list.length) break;
        /* Made here and deleted before it ever went up: nothing to tell anyone. */
        const toSend = [];
        for (const r of list) {
          if (r.deleted && !baseOf(r.id)) { setBase(r.id, 0, r); continue; }
          toSend.push(r);
        }
        for (let i = 0; i < toSend.length; i += 100) {
          const chunk = toSend.slice(i, i + 100);
          const byRid = new Map();
          const items = [];
          for (const r of chunk) {
            const rid = await ridOf(keys, r.id);
            byRid.set(rid, r);
            items.push({ rid, base: (baseOf(r.id) || {}).s || 0, blob: await seal(keys, r) });
          }
          const res = await api.rpc('daftari_push', { items });
          const out = [];
          for (const x of res || []) {
            const r = byRid.get(x.rid);
            if (!r) continue;
            if (x.ok) {
              /* Saved. If it changed again while we were sending, it stays changed. */
              setBase(r.id, x.seq, r);
              st.mine = [...(st.mine || []), x.seq].slice(-3000);
            } else if (x.blob) {
              let rec;
              try { rec = await unseal(keys, x.blob); } catch (e) { continue; }
              take(rec, x.seq, out);
            }
          }
          if (out.length) { await S.applyRemote(out); changedAny = true; }
          save();
        }
      }
      return changedAny;
    }

    async function syncNow() {
      if (!ready() || !signedIn() || st.needLogin) return status();
      if (running) { again = true; return status(); }
      running = true; notify();
      let changedHere = false;
      try {
        changedHere = (await pull()) || changedHere;
        changedHere = (await push()) || changedHere;
        /* Shared items come after my own records are in place both ways. */
        if (opts.after) await opts.after();
        st.lastSync = Date.now(); st.lastError = '';
      } catch (e) {
        st.lastError = e.code === 'offline' ? 'offline' : (e.message || String(e));
      } finally {
        running = false;
        await saveNow();
        notify();
        if (changedHere && opts.onRemote) opts.onRemote();
        if (again) { again = false; schedule(800); }
      }
      return status();
    }
    function schedule(ms) {
      if (!signedIn()) return;
      clearTimeout(timer);
      timer = setTimeout(syncNow, ms == null ? 2500 : ms);
    }

    /* ---------- account ---------- */
    async function signUp(email, password) {
      email = email.trim().toLowerCase();
      const res = await api.call('/auth/v1/signup', { email, password: await authSecret(email, password) }, { anon: true });
      st.pendingVerify = email; save();
      /* When the project doesn't ask for email confirmation, the answer already holds a session. */
      if (res && res.access_token) return finishLogin(email, password, res, true);
      return { verify: true };
    }
    async function verify(email, code, password, type) {
      email = email.trim().toLowerCase();
      const s = await api.call('/auth/v1/verify', { type: type || 'signup', email, token: String(code).trim() }, { anon: true });
      st.pendingVerify = ''; save();
      if (type === 'recovery') { api.setSession(s); return { recovered: true }; }
      return finishLogin(email, password, s, true);
    }
    async function signIn(email, password) {
      email = email.trim().toLowerCase();
      const s = await api.call('/auth/v1/token?grant_type=password', { email, password: await authSecret(email, password) }, { anon: true });
      return finishLogin(email, password, s, false);
    }
    /* After login: open the data key with the password (or make it, the first time on this account). */
    async function finishLogin(email, password, session, fresh) {
      const sameAccount = !!st.userId && st.userId === (session.user && session.user.id) && st.email === email;
      api.setSession(session);
      if (!sameAccount) { st.base = {}; st.cursor = 0; st.conflicts = []; st.mine = []; st.share = {}; }
      st.email = email;
      const k = await api.rpc('daftari_get_key');
      let dk;
      if (k && k.wrapped) {
        try { dk = await unwrapKey(password, k.salt, k.wrapped); } catch (e) { const err = new Error('wrong-key'); err.code = 'wrong-key'; throw err; }
        st.kw = k.wrapped;
      } else {
        dk = await newDataKey();
        const w = await wrapKey(password, dk);
        await api.rpc('daftari_set_key', w);
        st.kw = w.wrapped;
      }
      /* A new key (after a reset elsewhere): everything is compared again from the start. */
      if (sameAccount && st.dk && st.dk !== b64(dk)) { st.base = {}; st.cursor = 0; st.mine = []; }
      st.dk = b64(dk); keys = null;
      await saveNow();
      const serverHas = !!((await api.rpc('daftari_pull', { since: 0, lim: 1 })).rows || []).length;
      return { serverHas, fresh };
    }
    async function changePassword(oldPw, newPw) {
      const k = await api.rpc('daftari_get_key');
      const dk = await unwrapKey(oldPw, k.salt, k.wrapped);
      await api.call('/auth/v1/user', { password: await authSecret(st.email, newPw) }, { method: 'PUT' });
      const w = await wrapKey(newPw, dk);
      await api.rpc('daftari_set_key', w);
      st.kw = w.wrapped; save();
    }
    async function forgot(email) { await api.call('/auth/v1/recover', { email: email.trim().toLowerCase() }, { anon: true }); }
    /* A new password after "forgot": the old server copy can't be opened any more, so it's cleared and this device uploads again. */
    /* code: the emailed code (test server), or a session from the emailed link (the real server). */
    async function resetWith(email, code, newPw) {
      email = email.trim().toLowerCase();
      if (code && typeof code === 'object') { api.setSession(code); if (code.user && code.user.id) st.userId = code.user.id; }
      else await verify(email, code, null, 'recovery');
      await api.call('/auth/v1/user', { password: await authSecret(email, newPw) }, { method: 'PUT' });
      await api.rpc('daftari_reset');
      const dk = await newDataKey();
      const w = await wrapKey(newPw, dk);
      await api.rpc('daftari_set_key', w);
      st.email = email; st.dk = b64(dk); st.kw = w.wrapped; keys = null; st.base = {}; st.cursor = 0; st.mine = [];
      await saveNow();
    }
    async function resend(email) { await api.call('/auth/v1/resend', { type: 'signup', email: email.trim().toLowerCase() }, { anon: true }); }
    /* First sign-in on a device that already has its own data: merge both, or keep only one side. */
    async function firstJoin(choice) {
      if (choice === 'server') {
        await opts.wipeLocal();
        st.base = {}; st.cursor = 0;
      } else if (choice === 'mine') {
        /* Clears the records on the server (the key stays), then this device uploads everything. */
        await api.rpc('daftari_reset');
        st.base = {}; st.cursor = 0;
      }
      await saveNow();
      return syncNow();
    }
    async function signOut(wipe) {
      try { if (st.access) await api.call('/auth/v1/logout', {}); } catch (e) { }
      /* Sharing belongs to the account (its key and its people): it goes with it, and comes back on signing in. */
      S.forget('friend');
      Object.keys(st).forEach(k => { delete st[k]; });
      st.id = 'sync'; st.type = 'device'; st.v = 5;
      keys = null;
      clearTimeout(timer);
      await saveNow();
      if (wipe) await opts.wipeLocal();
      notify();
    }
    /* Puts back the value that lost a conflict. */
    function restoreConflict(i) {
      const c = (st.conflicts || [])[i];
      if (!c) return false;
      const rec = S.raw(c.id);
      if (c.field === '*') { if (c.kept === 'deleted' && c.other === 'kept') { const b = baseOf(c.id); if (b && b.b) S.put({ ...b.b, deleted: undefined }); } }
      else if (rec && !rec.deleted) {
        const path = c.field.split('.');
        if (path.length === 1 && !/\[/.test(c.field)) { const x = { ...rec }; if (c.other === undefined) delete x[path[0]]; else x[path[0]] = c.other; S.put(x); }
        else return false;
      }
      st.conflicts.splice(i, 1); save(); notify();
      return true;
    }
    const dismissConflicts = () => { st.conflicts = []; save(); notify(); };

    /* Version 5 added a kind of record older versions skipped: go over the account's records once more. */
    if (signedIn() && st.v !== 5) { st.cursor = 0; }
    if (st.v !== 5) { st.v = 5; save(); }
    S.onChange(() => schedule());
    const shareState = () => (st.share = st.share || {});
    return { rpc: (fn, args) => api.rpc(fn, args), shareState, saveState: save, status, syncNow, schedule, signUp, verify, signIn, signOut, changePassword, forgot, resetWith, resend, firstJoin,
      restoreConflict, dismissConflicts, onStatus: f => listeners.push(f), ready, signedIn };
  }

  root.Sync = { merge3, stable, same, Engine, _crypto: { authSecret, wrapKey, unwrapKey, keysFrom, seal, unseal, ridOf, newDataKey } };
})(typeof window !== 'undefined' ? window : globalThis);
