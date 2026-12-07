// Almacenamiento: copia local en IndexedDB (funciona sin señal) + sincronización con Supabase.
// Todo se guarda como "documentos": rutinas, entrenamientos, ejercicios propios, peso corporal y ajustes.
import { SEED_ROUTINES } from './seed.js';

const DB_NAME = 'mi-gym';
const TABLE = 'gym_docs';
let idb = null;

const docs = new Map(); // id -> { id, kind, data, deleted, mtime }
const meta = { dirty: new Set(), lastPull: null, userId: null, seeded: false };
const listeners = new Set();

export const cloud = { enabled: false, sb: null, user: null, status: 'local', lastSync: null, error: null };

// ── IndexedDB ────────────────────────────────────────────────
function req(r) {
  return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function openDB() {
  const r = indexedDB.open(DB_NAME, 1);
  r.onupgradeneeded = () => {
    const d = r.result;
    if (!d.objectStoreNames.contains('docs')) d.createObjectStore('docs', { keyPath: 'id' });
    if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
  };
  idb = await req(r);
}
function os(name, mode = 'readonly') { return idb.transaction(name, mode).objectStore(name); }
function idbPut(doc) { if (idb) req(os('docs', 'readwrite').put(doc)).catch(console.error); }
const memMeta = new Map();
export async function metaGet(k) {
  if (!idb) return memMeta.get(k);
  try { return await req(os('meta').get(k)); } catch { return undefined; }
}
export function metaSet(k, v) {
  if (!idb) { memMeta.set(k, v); return Promise.resolve(); }
  return req(os('meta', 'readwrite').put(v, k)).catch(console.error);
}
function saveMeta() {
  metaSet('sync', { dirty: [...meta.dirty], lastPull: meta.lastPull, userId: meta.userId, seeded: meta.seeded });
}

export async function initStore() {
  try { await openDB(); } catch (e) { console.warn('IndexedDB no disponible, uso memoria', e); idb = null; }
  if (idb) {
    const all = await req(os('docs').getAll());
    all.forEach(d => docs.set(d.id, d));
  }
  const m = await metaGet('sync');
  if (m) {
    meta.dirty = new Set(m.dirty || []);
    meta.lastPull = m.lastPull || null;
    meta.userId = m.userId || null;
    meta.seeded = !!m.seeded;
  }
}

// ── API de documentos ────────────────────────────────────────
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export function all(kind) {
  const out = [];
  for (const d of docs.values()) if (d.kind === kind && !d.deleted) out.push(d.data);
  return out;
}
export function get(id) {
  const d = docs.get(id);
  return d && !d.deleted ? d.data : null;
}
export function put(kind, data) {
  if (!data.id) data.id = uid();
  const doc = { id: data.id, kind, data, deleted: false, mtime: Date.now() };
  docs.set(doc.id, doc);
  idbPut(doc);
  meta.dirty.add(doc.id);
  saveMeta();
  scheduleSync();
  return data;
}
export function remove(id) {
  const d = docs.get(id);
  if (!d) return;
  d.deleted = true;
  d.mtime = Date.now();
  idbPut(d);
  meta.dirty.add(id);
  saveMeta();
  scheduleSync();
}
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(src) { listeners.forEach(f => { try { f(src); } catch (e) { console.error(e); } }); }

export const pendingCount = () => meta.dirty.size;
export const knownUserId = () => meta.userId;

// ── Ajustes ──────────────────────────────────────────────────
const DEF_SETTINGS = { rest: 90, inc: 2.5, bar: 20, sound: true, vibrate: true, plates: [25, 20, 15, 10, 5, 2.5, 1.25] };
export function settings() { return { ...DEF_SETTINGS, ...(get('settings') || {}) }; }
export function setSettings(patch) { put('settings', { ...settings(), ...patch, id: 'settings' }); }

// ── Rutinas de ejemplo (las tuyas) ───────────────────────────
// Se cargan "limpias" (sin marcar para subir) y con ids fijos: así no se duplican entre dispositivos.
export function seedIfNeeded() {
  if (meta.seeded) return;
  const hasRoutines = [...docs.values()].some(d => d.kind === 'routine');
  if (!hasRoutines) {
    for (const r of SEED_ROUTINES()) {
      const doc = { id: r.id, kind: 'routine', data: r, deleted: false, mtime: 0 };
      docs.set(r.id, doc);
      idbPut(doc);
    }
  }
  meta.seeded = true;
  saveMeta();
  emit('remote');
}

// ── Supabase ─────────────────────────────────────────────────
export async function initCloud() {
  const cfg = window.GYM_CONFIG || {};
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) { cloud.status = 'local'; return; }
  cloud.enabled = true;
  try {
    const mod = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    cloud.sb = mod.createClient(cfg.supabaseUrl.trim(), cfg.supabaseAnonKey.trim(), {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  } catch (e) {
    console.warn(e);
    cloud.status = 'offline';
    cloud.error = 'No se pudo conectar con Supabase (¿sin señal?). Uso los datos guardados en el celular.';
    emit('status');
    return;
  }
  try {
    const { data } = await cloud.sb.auth.getSession();
    cloud.user = data?.session?.user || null;
  } catch (e) { console.warn(e); }
  if (cloud.user) await adoptUser(cloud.user);

  cloud.sb.auth.onAuthStateChange((event, session) => {
    // Diferido: llamar a Supabase dentro de este callback puede trabarse.
    setTimeout(async () => {
      const u = session?.user || null;
      if (event === 'PASSWORD_RECOVERY') emit('recovery');
      if (u && (!cloud.user || cloud.user.id !== u.id)) {
        cloud.user = u;
        await adoptUser(u);
        sync();
      } else if (u) {
        cloud.user = u;
      } else if (event === 'SIGNED_OUT') {
        cloud.user = null;
        emit('auth');
      }
    }, 0);
  });
}

async function wipeLocal() {
  docs.clear();
  if (idb) await req(os('docs', 'readwrite').clear()).catch(console.error);
  meta.dirty.clear();
  meta.lastPull = null;
  meta.seeded = false;
  await metaSet('active', null);
}

async function adoptUser(u) {
  if (meta.userId && meta.userId !== u.id) {
    // Otra cuenta en este celular: borro la copia local de la anterior.
    await wipeLocal();
  } else if (!meta.userId) {
    // Primera vez que inicia sesión acá: subo lo que haya cargado en modo local
    // (menos las rutinas de ejemplo sin tocar, para no pisar las de la nube).
    for (const d of docs.values()) if (d.mtime !== 0) meta.dirty.add(d.id);
    meta.lastPull = null;
  }
  meta.userId = u.id;
  saveMeta();
  emit('auth');
}

export async function signIn(email, password) {
  const { error } = await cloud.sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
}
export async function signUp(email, password) {
  const { data, error } = await cloud.sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) throw error;
  return !!data.session; // false = tiene que confirmar el email
}
export async function resetPassword(email) {
  const { error } = await cloud.sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  if (error) throw error;
}
export async function updatePassword(password) {
  const { error } = await cloud.sb.auth.updateUser({ password });
  if (error) throw error;
}
export async function signOut() {
  try { await cloud.sb.auth.signOut(); } catch (e) { console.warn(e); }
  cloud.user = null;
  await wipeLocal();
  meta.userId = null;
  saveMeta();
  emit('auth');
}

// ── Sincronización ───────────────────────────────────────────
let syncTimer = null, syncing = false, again = false;

export function scheduleSync(ms = 1500) {
  if (!cloud.user) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(sync, ms);
}

function setStatus(s) { cloud.status = s; emit('status'); }

export async function sync() {
  if (!cloud.sb || !cloud.user) return;
  if (syncing) { again = true; return; }
  if (!navigator.onLine) { setStatus('offline'); return; }
  syncing = true;
  setStatus('syncing');
  try {
    await push();
    await pull();
    cloud.lastSync = Date.now();
    cloud.error = null;
    setStatus('ok');
  } catch (e) {
    console.error(e);
    cloud.error = e.message || String(e);
    setStatus('error');
  } finally {
    syncing = false;
    if (!meta.seeded) seedIfNeeded();
    if (again) { again = false; scheduleSync(500); }
  }
}

async function push() {
  const ids = [...meta.dirty];
  if (!ids.length) return;
  const snap = new Map();
  const rows = [];
  for (const id of ids) {
    const d = docs.get(id);
    if (!d) { meta.dirty.delete(id); continue; }
    snap.set(id, d.mtime);
    rows.push({ user_id: cloud.user.id, id, kind: d.kind, data: d.data, deleted: !!d.deleted });
  }
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    const { error } = await cloud.sb.from(TABLE).upsert(chunk, { onConflict: 'user_id,id' });
    if (error) throw error;
    for (const r of chunk) if (docs.get(r.id)?.mtime === snap.get(r.id)) meta.dirty.delete(r.id);
    saveMeta();
  }
}

async function pull() {
  const page = 500;
  let from = 0, changed = false, maxTs = meta.lastPull;
  for (;;) {
    let q = cloud.sb.from(TABLE).select('id,kind,data,deleted,updated_at')
      .order('updated_at', { ascending: true }).order('id', { ascending: true })
      .range(from, from + page - 1);
    if (meta.lastPull) q = q.gt('updated_at', meta.lastPull);
    const { data, error } = await q;
    if (error) throw error;
    for (const r of data) {
      maxTs = r.updated_at;
      if (meta.dirty.has(r.id)) continue; // tengo un cambio local más nuevo
      const old = docs.get(r.id);
      if (old && old.deleted === r.deleted && JSON.stringify(old.data) === JSON.stringify(r.data)) continue;
      const doc = { id: r.id, kind: r.kind, data: r.data, deleted: r.deleted, mtime: Date.parse(r.updated_at) || Date.now() };
      docs.set(r.id, doc);
      idbPut(doc);
      changed = true;
    }
    if (data.length < page) break;
    from += page;
  }
  meta.lastPull = maxTs;
  saveMeta();
  if (changed) emit('remote');
}

// ── Backup ───────────────────────────────────────────────────
export function exportData() {
  const out = [];
  for (const d of docs.values()) if (!d.deleted) out.push({ id: d.id, kind: d.kind, data: d.data });
  return { app: 'mi-gym', version: 1, exported: new Date().toISOString(), docs: out };
}
export function importData(json) {
  if (!json || json.app !== 'mi-gym' || !Array.isArray(json.docs)) throw new Error('El archivo no es un backup de Mi Gym');
  let n = 0;
  for (const d of json.docs) {
    if (!d || !d.id || !d.kind || !d.data) continue;
    put(d.kind, { ...d.data, id: d.id });
    n++;
  }
  emit('remote');
  return n;
}
