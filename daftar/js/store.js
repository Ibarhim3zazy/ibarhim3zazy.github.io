/* Local database: every record lives in IndexedDB and is mirrored in memory.
   Restoring a backup merges by id, newest updatedAt wins, and deletes stay as tombstones so a restore can't resurrect them. */
(function (root) {
  const DB_NAME = 'daftar', STORE = 'records';
  const TYPES = new Set(['household', 'member', 'category', 'account', 'tx', 'shop', 'commitment', 'fund', 'fundmove', 'debt', 'outing', 'template', 'recurring', 'photo', 'smslog', 'amana', 'friend']);
  const records = new Map();
  let db = null, lastStamp = 0;
  const listeners = [];

  const stamp = () => (lastStamp = Math.max(Date.now(), lastStamp + 1));
  const uid = p => p + '_' + stamp().toString(36) + Math.random().toString(36).slice(2, 8);

  function open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }

  async function load() {
    db = await open();
    const all = await new Promise((res, rej) => {
      const q = db.transaction(STORE).objectStore(STORE).getAll();
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    all.forEach(r => { records.set(r.id, r); lastStamp = Math.max(lastStamp, r.updatedAt || 0); });
  }

  function persist(list) {
    return new Promise((res, rej) => {
      const t = db.transaction(STORE, 'readwrite');
      const s = t.objectStore(STORE);
      list.forEach(r => s.put(r));
      t.oncomplete = () => res();
      t.onerror = t.onabort = () => rej(t.error);
    }).catch(err => listeners.forEach(f => f(err)));
  }

  function all(type) {
    const out = [];
    for (const r of records.values()) if (r.type === type && !r.deleted) out.push(r);
    return out;
  }
  const get = id => { const r = records.get(id); return r && !r.deleted ? r : null; };

  /* When a record was first added. Ids made by uid() carry that time, which covers records saved before createdAt existed. */
  function idStamp(id) {
    const s = String(id || '').split('_').pop();
    if (s.length < 10) return 0;
    const n = parseInt(s.slice(0, -6), 36);
    return n > 1.5e12 && n < Date.now() + 864e5 ? n : 0;
  }
  const createdOf = r => (r && (r.createdAt || idStamp(r.id) || r.updatedAt)) || 0;

  /* Sync listens for local changes; records that came from the server are applied without telling it. */
  const changeHooks = [];
  const changed = () => changeHooks.forEach(f => { try { f(); } catch (e) { } });

  function put(rec) {
    rec.id = rec.id || uid(rec.type);
    rec.updatedAt = stamp();
    rec.createdAt = rec.createdAt || idStamp(rec.id) || rec.updatedAt;
    records.set(rec.id, rec);
    persist([rec]);
    changed();
    return rec;
  }
  function putMany(list) {
    list.forEach(r => { r.id = r.id || uid(r.type); r.updatedAt = stamp(); r.createdAt = r.createdAt || idStamp(r.id) || r.updatedAt; records.set(r.id, r); });
    changed();
    return persist(list);
  }
  function del(id) {
    const r = records.get(id);
    if (!r) return;
    const tomb = { id, type: r.type, deleted: true, updatedAt: stamp() };
    records.set(id, tomb);
    persist([tomb]);
    changed();
  }
  /* For sync: every record that can travel (tombstones too, never this device's own settings). */
  const syncable = r => r && r.type !== 'device' && TYPES.has(r.type);
  function rawAll() { const out = []; for (const r of records.values()) if (syncable(r)) out.push(r); return out; }
  const raw = id => records.get(id) || null;
  /** Records from the server: stored as they are, keeping their own updatedAt. */
  function applyRemote(list) {
    const ok = list.filter(syncable);
    ok.forEach(r => { records.set(r.id, r); lastStamp = Math.max(lastStamp, Number(r.updatedAt) || 0); });
    return persist(ok);
  }
  /** Drops every record of a kind from this device only, without marking them deleted for the account. */
  function forget(type) {
    const ids = [...records.values()].filter(r => r.type === type).map(r => r.id);
    ids.forEach(id => records.delete(id));
    const t = db.transaction(STORE, 'readwrite');
    ids.forEach(id => t.objectStore(STORE).delete(id));
  }
  /** Sync's own bookkeeping, kept on this device only (never exported or synced). */
  const syncState = () => records.get('sync') || { id: 'sync', type: 'device' };
  const setSyncState = s => { const d = { ...s, id: 'sync', type: 'device' }; records.set('sync', d); return persist([d]); };

  const household = () => records.get('household') && !records.get('household').deleted ? records.get('household') : null;
  const device = () => records.get('device') || { id: 'device', type: 'device' };
  const setDevice = patch => {
    const d = { ...device(), ...patch, id: 'device', type: 'device', updatedAt: stamp() };
    records.set('device', d);
    return persist([d]);
  };

  function exportData() {
    const list = [];
    for (const r of records.values()) if (r.type !== 'device' && r.id !== 'friend_me') list.push(r);   /* never the sharing key */
    return JSON.stringify({ app: 'daftar', kind: 'backup', version: 1, exportedAt: new Date().toISOString(), records: list });
  }

  /** Validates and merges a backup or sync file. Throws an Arabic message when the file isn't ours. */
  async function importData(text) {
    let data;
    try { data = JSON.parse(text); } catch (e) { throw new Error('الملف ده مش نسخة من اظبطها.'); }
    if (!data || data.app !== 'daftar' || !Array.isArray(data.records)) throw new Error('الملف ده مش نسخة من اظبطها.');
    if (data.version !== 1) throw new Error('الملف من إصدار أحدث. حدّث التطبيق الأول.');
    let added = 0, updated = 0;
    const touched = [];
    for (const inc of data.records) {
      if (!inc || typeof inc.id !== 'string' || !TYPES.has(inc.type) || inc.id === 'device') continue;
      if (inc.type === 'household' && inc.id !== 'household') continue;
      const cur = records.get(inc.id);
      const when = Number(inc.updatedAt) || 0;
      if (cur && (Number(cur.updatedAt) || 0) >= when) continue;
      const rec = { ...inc, updatedAt: when };
      if (cur && cur.accountId && !rec.accountId && !rec.deleted) rec.accountId = cur.accountId;
      if (cur && cur.photoId && !rec.photoId && !rec.deleted) rec.photoId = cur.photoId;
      if ('amount' in rec) { rec.amount = Math.round(Number(rec.amount)) || 0; }
      if (!rec.deleted && rec.type === 'tx' && !/^\d{4}-\d{2}-\d{2}$/.test(String(rec.date))) continue;
      records.set(rec.id, rec);
      touched.push(rec);
      lastStamp = Math.max(lastStamp, when);
      if (cur) updated++; else if (!rec.deleted) added++;
    }
    await persist(touched);
    if (touched.length) changed();
    return { added, updated, kind: data.kind };
  }

  async function wipe() {
    await new Promise((res, rej) => {
      const t = db.transaction(STORE, 'readwrite');
      t.objectStore(STORE).clear();
      t.oncomplete = res;
      t.onerror = () => rej(t.error);
    });
    records.clear();
  }

  root.Store = {
    load, all, get, put, putMany, createdOf, del, uid, household, device, setDevice, exportData, importData, wipe,
    rawAll, raw, applyRemote, forget, syncState, setSyncState, stamp, onChange: f => changeHooks.push(f),
    onError: f => listeners.push(f)
  };
})(typeof window !== 'undefined' ? window : globalThis);
