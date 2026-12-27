// Coach IA que "vive" en la app: una sola conversación continua (guardada en tu cuenta),
// una memoria con lo que le contaste, mensajes del día en "Hoy" y cambios que se aplican SOLO si tocás "Aplicar".
import * as store from './store.js';
import * as stats from './stats.js';
import * as DL from './deload.js';
import { closedOn, closedNext } from './closed.js';
import { getEx, allEx, groupName, loadFullDb, importFromFull } from './catalog.js';
import { askAI, aiReady, historyContext, bodyContext } from './ai.js';
import { DAYS_LONG, MONTHS, fmtKg, fmtDate, norm } from './ui.js';

// ── Estado en memoria (para mostrar "pensando…") ──────────────
const st = { busy: false, status: '', error: '', dayBusy: false, dayError: '', postBusy: new Set() };
const listeners = new Set();
export const state = () => st;
export function onUpdate(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function notify() { listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } }); }

// ── Datos ─────────────────────────────────────────────────────
export const messages = () => store.all('chat').sort((a, b) => a.ts - b.ts);
const MEM_ID = 'coach-memory';
export const memory = () => (store.get(MEM_ID)?.notes || []);
export function addMemory(texts) {
  const notes = memory().slice();
  const have = new Set(notes.map(n => norm(n.text)));
  let added = 0;
  for (const t of (texts || []).map(x => String(x || '').trim()).filter(Boolean)) {
    if (have.has(norm(t))) continue;
    notes.push({ id: store.uid(), text: t.slice(0, 300), ts: Date.now() });
    have.add(norm(t)); added++;
  }
  if (added) store.put('coachmem', { id: MEM_ID, notes: notes.slice(-80) });
  return added;
}
export function removeMemory(id) { store.put('coachmem', { id: MEM_ID, notes: memory().filter(n => n.id !== id) }); }
export const dayDoc = (key = DL.todayKey()) => store.get('coachday-' + key);

// ── Contexto que ve el coach ───────────────────────────────────
const todayText = () => { const d = new Date(); return `${DAYS_LONG[d.getDay()]} ${d.getDate()} de ${MONTHS[d.getMonth()]} de ${d.getFullYear()} (${DL.todayKey()})`; };
const setsStr = e => {
  if (e.type === 'w') return (e.sets || []).map(s => `${fmtKg(s.w)}kg×${s.r}`).join(', ');
  if (e.type === 'r') return (e.sets || []).map(s => `${s.r} reps`).join(', ');
  if (e.type === 't') return `${e.dur} ${e.unit || 'min'}`;
  return 'hecho';
};
const itemText = it => {
  const ex = getEx(it.exId);
  if (ex.type === 't') return `${ex.name} (id: ${it.exId}) — ${it.dur || '?'} ${ex.unit || 'min'}`;
  if (ex.type === 'c') return `${ex.name} (id: ${it.exId}) — completar`;
  return `${ex.name} (id: ${it.exId}) — ${it.sets}×${it.reps || '?'}, descanso ${it.rest || '?'}s`;
};

function routinesCtx() {
  const rs = store.all('routine').sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  if (!rs.length) return '(no tengo rutinas)';
  return rs.map(r => `- [rutina_id: ${r.id}] "${r.name}" · días: ${(r.days || []).map(d => `${DAYS_LONG[d]} (${d})`).join(', ') || 'sin día'}\n` +
    (r.items || []).map((it, i) => `   ${i + 1}. ${itemText(it)}`).join('\n')).join('\n');
}
function knownExCtx() {
  return allEx().map(e => `${e.id} | ${e.name} | ${groupName(e.group)}${e.equip ? ' | ' + e.equip : ''}`).join('\n');
}
function weeksCtx(n = 12) {
  const ss = stats.sessions();
  const ws = stats.weekStart(Date.now());
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const a = ws - i * 7 * 86400000, b = a + 7 * 86400000;
    const w = ss.filter(s => s.start >= a && s.start < b);
    const sets = w.reduce((t, s) => t + stats.setCount(s), 0);
    out.push(`semana del ${fmtDate(a)}: ${w.length} entrenamientos, ${sets} series${w.some(s => s.deload) ? ' (DESCARGA)' : ''}${i === 0 ? ' (semana actual)' : ''}`);
  }
  return out.join('\n');
}
function deloadCtx() {
  const on = DL.on(), nx = DL.next();
  const past = DL.all().filter(d => d.end < DL.todayKey()).slice(-1)[0];
  return [
    on ? `Semana de descarga ACTIVA: ${on.start} a ${on.end}, series −${on.setsPct}%, peso −${on.weightPct}%.` : 'No hay descarga activa.',
    nx ? `Descarga programada: ${nx.start} a ${nx.end}, series −${nx.setsPct}%, peso −${nx.weightPct}%.` : '',
    past ? `Última descarga hecha: ${past.start} a ${past.end}.` : 'Nunca hice una semana de descarga registrada en la app.'
  ].filter(Boolean).join('\n');
}
function memoryCtx() {
  const m = memory();
  return m.length ? m.map(n => `- ${n.text}`).join('\n') : '(todavía no anotaste nada)';
}
function chatCtx(before, n = 16) {
  const ms = messages().filter(m => m.ts < before).slice(-n);
  if (!ms.length) return '(es el primer mensaje)';
  return ms.map(m => `${m.role === 'user' ? 'Yo' : 'Coach'}: ${String(m.text || '').slice(0, 700)}${(m.actions || []).length ? ` [propuso: ${m.actions.map(a => `${actionTitle(a)} → ${a.status === 'applied' ? 'APLICADO' : a.status === 'rejected' ? 'rechazado' : 'pendiente'}`).join('; ')}]` : ''}`).join('\n');
}
function lastTimes(routine) {
  return (routine.items || []).map(it => {
    const ex = getEx(it.exId);
    if (ex.type === 'c') return null;
    const l = stats.lastEntry(it.exId);
    return `- ${ex.name}: ${l ? `última vez ${fmtDate(l.session.start)}${l.entry.machine ? ` en "${l.entry.machine}"` : ''}: ${setsStr(l.entry)}${l.entry.note ? ` (nota: ${l.entry.note})` : ''}` : 'nunca lo hice'}`;
  }).filter(Boolean).join('\n');
}

function baseContext() {
  return `Hoy es ${todayText()}.

## Lo que anotaste sobre mí (tu memoria)
${memoryCtx()}

## Mis rutinas
${routinesCtx()}

## Mis entrenamientos de las últimas 4 semanas (el más nuevo primero)
${historyContext(28)}

## Resumen de las últimas 12 semanas
${weeksCtx(12)}

## Semana de descarga
${deloadCtx()}

## Días que el gimnasio cierra (próximas 2 semanas)
${closedNext().map(c => `${c.key}: cerrado por ${c.name}`).join('\n') || 'Ninguno.'}

${bodyContext() || ''}
Racha: ${stats.weekStreak()} semanas seguidas entrenando. Incremento mínimo de peso que uso: ${fmtKg(store.settings().inc)} kg.
OJO: en mi gimnasio algunas poleas/máquinas pesan distinto aunque marquen lo mismo; si un ejercicio tiene "máquina", compará solo dentro de la misma.

## Ejercicios que ya conocés (id | nombre | grupo | equipo)
${knownExCtx()}`;
}

const RULES = `Sos mi coach personal de gimnasio y vivís dentro de mi app "Mi Gym": ves mis rutinas, mi historial y lo que te fui contando.
Hablás en español rioplatense (voseo), cercano y directo, con números concretos (kilos, series, reps). Respuestas cortas.
No des diagnósticos médicos; ante dolor fuerte o lesión, recomendá ver a un profesional.

Respondés SIEMPRE con el JSON pedido:
- "respuesta": lo que me decís (texto con markdown simple: **negrita**, listas con -).
- "recordar": datos NUEVOS y duraderos sobre mí para tu memoria (objetivo, lesiones o molestias, preferencias, días/horarios, qué hay en mi gimnasio). Frases cortas. Vacío si no hay nada nuevo o si ya estaba anotado.
- "buscar": solo si necesitás un ejercicio que NO está en "Ejercicios que ya conocés": 1 a 4 términos EN INGLÉS (ej. "face pull", "one arm cable row"). En ese caso dejá "acciones" vacío: te paso resultados de la biblioteca completa (870+ ejercicios) y volvés a responder. Si te describo un ejercicio sin saber el nombre, buscalo así.
- "acciones": cambios que me proponés. NUNCA se aplican solos: yo los confirmo con un botón "Aplicar". Tipos:
  * "crear_rutina": nombre, dias (0=domingo, 1=lunes … 6=sábado), items.
  * "modificar_rutina": rutina_id y lo que cambia: nombre, dias, y/o items = la lista COMPLETA final en orden (incluí también los que no cambian, con sus mismas series/reps/descanso).
  * "descarga": inicio (YYYY-MM-DD), duracion_dias (normalmente 7), series_pct (cuánto % bajar las series), peso_pct (cuánto % bajar el peso), motivo. Los porcentajes los decidís vos según cómo vengo.
  * "cancelar_descarga".
  Cada item: id (EXACTO de las listas, nunca inventado), series, reps (texto: "10-12", "12" o pirámide "12-10-8"), descanso (segundos), duracion (minutos; solo cardio o ejercicios por tiempo).
Si proponés acciones, en "respuesta" contá en pocas palabras qué cambia y decime que toque "Aplicar".
Si te pido algo que no tiene que ver con entrenamiento, salud o la app, respondé breve y volvé al tema.`;

const ITEM = {
  type: 'object',
  properties: { id: { type: 'string' }, series: { type: 'integer' }, reps: { type: 'string' }, descanso: { type: 'integer' }, duracion: { type: 'number' } },
  required: ['id']
};
const ACTION = {
  type: 'object',
  properties: {
    tipo: { type: 'string', enum: ['crear_rutina', 'modificar_rutina', 'descarga', 'cancelar_descarga'] },
    rutina_id: { type: 'string' }, nombre: { type: 'string' },
    dias: { type: 'array', items: { type: 'integer' } },
    items: { type: 'array', items: ITEM },
    inicio: { type: 'string' }, duracion_dias: { type: 'integer' },
    series_pct: { type: 'number' }, peso_pct: { type: 'number' }, motivo: { type: 'string' }
  },
  required: ['tipo']
};
const CHAT_SCHEMA = {
  type: 'object',
  properties: {
    respuesta: { type: 'string' },
    recordar: { type: 'array', items: { type: 'string' } },
    buscar: { type: 'array', items: { type: 'string' } },
    acciones: { type: 'array', items: ACTION }
  },
  required: ['respuesta']
};
const DAY_SCHEMA = {
  type: 'object',
  properties: {
    mensajes: { type: 'array', items: { type: 'string' }, maxItems: 3 },
    acciones: { type: 'array', items: ACTION }
  },
  required: ['mensajes']
};
const POST_SCHEMA = { type: 'object', properties: { comentario: { type: 'string' } }, required: ['comentario'] };

const parse = (r, key) => (r.data && typeof r.data === 'object') ? r.data : { [key]: r.text || '' };

// ── Biblioteca: búsqueda local para el coach ──────────────────
async function searchLibrary(terms) {
  const known = allEx();
  const knownIds = new Set(known.map(e => e.id));
  let db = [];
  try { db = await loadFullDb(); } catch { /* sin conexión: solo los conocidos */ }
  const pool = [
    ...known.map(e => ({ txt: norm(`${e.id.replace(/_/g, ' ')} ${e.name} ${(e.muscles || []).join(' ')} ${e.equip || ''}`), line: `${e.id} | ${e.name} | ${groupName(e.group)} | ${e.equip || ''}` })),
    ...db.filter(x => !knownIds.has(x.id)).map(x => ({
      txt: norm(`${x.id.replace(/_/g, ' ')} ${x.name} ${(x.primaryMuscles || []).join(' ')} ${x.equipment || ''} ${x.category || ''}`),
      line: `${x.id} | ${x.name} | ${(x.primaryMuscles || []).join(', ')} | ${x.equipment || ''}`
    }))
  ];
  const out = [];
  for (const term of (terms || []).slice(0, 4)) {
    const q = norm(term).replace(/[^a-z0-9 ]/g, ' ');
    const toks = q.split(/\s+/).filter(t => t.length > 1);
    if (!toks.length) continue;
    const need = Math.max(1, Math.ceil(toks.length * 0.6));
    const hits = pool.map(p => ({ p, s: toks.filter(t => p.txt.includes(t)).length + (p.txt.includes(q) ? 2 : 0) }))
      .filter(x => x.s >= need).sort((a, b) => b.s - a.s).slice(0, 12);
    out.push(`Búsqueda "${term}":\n${hits.length ? hits.map(x => x.p.line).join('\n') : '(sin resultados)'}`);
  }
  return out.join('\n\n') || '(sin resultados)';
}

async function exExists(id) {
  if (!getEx(id).missing) return true;
  try { return (await loadFullDb()).some(x => x.id === id); } catch { return false; }
}
async function ensureEx(id) {
  if (!getEx(id).missing) return getEx(id);
  const e = (await loadFullDb()).find(x => x.id === id);
  if (!e) throw new Error('No encontré el ejercicio ' + id);
  return importFromFull(e);
}

// ── Acciones: de lo que dice la IA a algo seguro que la app entiende ─
export function actionTitle(a) {
  if (a.type === 'routine_new') return `Crear rutina "${a.name}"`;
  if (a.type === 'routine_edit') return `Cambiar rutina "${store.get(a.routineId)?.name || a.oldName || '?'}"`;
  if (a.type === 'deload') return 'Semana de descarga';
  if (a.type === 'deload_cancel') return 'Cancelar la descarga';
  return 'Cambio';
}

async function toItems(list, missing) {
  const out = [];
  for (const x of list || []) {
    const id = String(x?.id || '').trim();
    if (!id || !(await exExists(id))) { if (id) missing.push(id); continue; }
    out.push({
      exId: id,
      sets: Math.max(1, Math.min(10, Math.round(+x.series || 3))),
      reps: String(x.reps || '10-12').slice(0, 20),
      rest: Math.max(0, Math.min(600, Math.round(+x.descanso || store.settings().rest))),
      dur: x.duracion != null ? Math.max(0, +x.duracion || 0) : undefined
    });
  }
  return out;
}

async function normalizeActions(list) {
  const out = [];
  for (const a of (list || []).slice(0, 4)) {
    const missing = [];
    const days = Array.isArray(a.dias) ? [...new Set(a.dias.map(Number).filter(d => d >= 0 && d <= 6))] : undefined;
    if (a.tipo === 'crear_rutina') {
      const items = await toItems(a.items, missing);
      if (!items.length) continue;
      out.push({ type: 'routine_new', name: String(a.nombre || 'Rutina nueva').slice(0, 60), days: days || [], items, missing, status: 'pending' });
    } else if (a.tipo === 'modificar_rutina') {
      const r = store.get(a.rutina_id);
      if (!r) continue;
      const act = { type: 'routine_edit', routineId: r.id, oldName: r.name, missing, status: 'pending' };
      if (a.nombre && a.nombre !== r.name) act.name = String(a.nombre).slice(0, 60);
      if (days) act.days = days;
      if (Array.isArray(a.items)) { const items = await toItems(a.items, missing); if (items.length) act.items = items; }
      if (act.name || act.days || act.items) out.push(act);
    } else if (a.tipo === 'descarga') {
      const start = /^\d{4}-\d{2}-\d{2}$/.test(a.inicio || '') && a.inicio >= DL.todayKey() ? a.inicio : DL.todayKey();
      out.push({
        type: 'deload', start, days: Math.max(3, Math.min(14, Math.round(+a.duracion_dias || 7))),
        setsPct: Math.max(0, Math.min(80, Math.round(+a.series_pct || 0))),
        weightPct: Math.max(0, Math.min(60, Math.round(+a.peso_pct || 0))),
        reason: String(a.motivo || '').slice(0, 300), status: 'pending'
      });
    } else if (a.tipo === 'cancelar_descarga') {
      if (DL.on() || DL.next()) out.push({ type: 'deload_cancel', status: 'pending' });
    }
  }
  return out;
}

// Aplica una acción guardada en un mensaje (kind 'chat' o 'coachday'). Solo se llama al tocar "Aplicar".
export async function applyAction(kind, docId, idx) {
  const doc = store.get(docId);
  const a = doc?.actions?.[idx];
  if (!a || a.status !== 'pending') return null;
  let msg = '';
  if (a.type === 'routine_new' || a.type === 'routine_edit') for (const it of a.items || []) await ensureEx(it.exId);
  const withUid = it => ({ uid: store.uid(), note: '', ...it });
  if (a.type === 'routine_new') {
    const rs = store.all('routine');
    const order = Math.max(0, ...rs.map(r => r.order || 0)) + 1;
    const COLORS = ['#c6f432', '#4cc9f0', '#ff9f43', '#f72585', '#9b5de5', '#2ec4b6', '#ffd166', '#ef476f'];
    const r = store.put('routine', { name: a.name, days: a.days || [], color: COLORS[order % COLORS.length], order, items: a.items.map(withUid) });
    a.routineId = r.id;
    msg = `Rutina "${a.name}" creada ✅`;
  } else if (a.type === 'routine_edit') {
    const r = store.get(a.routineId);
    if (!r) throw new Error('Esa rutina ya no existe');
    const nr = { ...r };
    if (a.name) nr.name = a.name;
    if (a.days) nr.days = a.days;
    if (a.items) {
      // conserva notas de los ejercicios que siguen
      const pool = (r.items || []).slice();
      nr.items = a.items.map(it => {
        const k = pool.findIndex(o => o.exId === it.exId);
        const old = k >= 0 ? pool.splice(k, 1)[0] : null;
        return old ? { ...old, ...it, dur: it.dur ?? old.dur } : withUid(it);
      });
    }
    store.put('routine', nr);
    msg = `Rutina "${nr.name}" actualizada ✅`;
  } else if (a.type === 'deload') {
    DL.create({ start: a.start, days: a.days, setsPct: a.setsPct, weightPct: a.weightPct, reason: a.reason, by: 'coach' });
    msg = 'Semana de descarga activada ✅';
  } else if (a.type === 'deload_cancel') {
    const d = DL.on() || DL.next();
    if (d) DL.cancel(d.id);
    msg = 'Descarga cancelada';
  }
  a.status = 'applied'; a.appliedAt = Date.now();
  store.put(kind, doc);
  return msg;
}
export function rejectAction(kind, docId, idx) {
  const doc = store.get(docId);
  const a = doc?.actions?.[idx];
  if (!a || a.status !== 'pending') return;
  a.status = 'rejected';
  store.put(kind, doc);
}

// ── Chat ──────────────────────────────────────────────────────
export async function send(text) {
  text = String(text || '').trim().slice(0, 2000);
  if (!text || st.busy) return;
  if (!aiReady()) { st.error = 'Configurá la IA en Ajustes (falta el código de acceso).'; notify(); return; }
  const now = Date.now();
  store.put('chat', { ts: now, role: 'user', text });
  st.busy = true; st.error = ''; st.status = 'Pensando…'; notify();
  try {
    const prompt = `${RULES}\n\n${baseContext()}\n\n## Nuestra conversación (lo último)\n${chatCtx(now)}\n\n## Mensaje nuevo\nYo: ${text}`;
    let r = await askAI(prompt, { schema: CHAT_SCHEMA });
    let d = parse(r, 'respuesta');
    if ((d.buscar || []).length && !(d.acciones || []).length) {
      st.status = 'Buscando en la biblioteca…'; notify();
      const found = await searchLibrary(d.buscar);
      r = await askAI(`${prompt}\n\n## Resultados de la biblioteca completa (id | nombre | músculos | equipo)\n${found}\n\nAhora respondé mi mensaje usando estos ids si sirven. No pidas otra búsqueda: si no está, decímelo.`, { schema: CHAT_SCHEMA });
      d = parse(r, 'respuesta');
    }
    st.status = 'Preparando…'; notify();
    const remembered = (d.recordar || []).filter(Boolean);
    addMemory(remembered);
    const actions = await normalizeActions(d.acciones);
    store.put('chat', { ts: Date.now(), role: 'coach', text: d.respuesta || '(sin respuesta)', actions, remembered, used: r.used, limit: r.limit });
  } catch (e) {
    st.error = e.message || 'No pude hablar con el coach.';
  } finally {
    st.busy = false; st.status = ''; notify();
  }
}
export function lastUserText() { return [...messages()].reverse().find(m => m.role === 'user')?.text || ''; }

// ── Mensajes del día (pantalla Hoy) ───────────────────────────
let lastDayTry = 0;
export async function ensureToday({ force = false } = {}) {
  if (!aiReady() || st.dayBusy || !navigator.onLine) return;
  if (store.cloud.sb && (!store.cloud.user || store.cloud.status === 'syncing' || !store.cloud.lastSync)) return; // esperar a tener tus datos
  const key = DL.todayKey();
  if (!force && dayDoc(key)) return;
  if (!force && Date.now() - lastDayTry < 10 * 60000) return;
  lastDayTry = Date.now();
  st.dayBusy = true; st.dayError = ''; notify();
  try {
    const dow = new Date().getDay();
    const closed = closedOn(key);
    const todays = closed ? [] : store.all('routine').filter(r => (r.days || []).includes(dow));
    const done = stats.sessions().filter(s => s.date === key);
    const prompt = `${RULES}

${baseContext()}

## Nuestra conversación (lo último)
${chatCtx(Date.now(), 8)}

## Tarea
Es el primer vistazo del día a la app. Escribime de 1 a 3 mensajes CORTOS (1 o 2 oraciones cada uno) para HOY, en "mensajes".
${todays.length ? `Hoy toca: ${todays.map(r => r.name).join(' y ')}. La última vez que hice cada ejercicio:\n${todays.map(lastTimes).join('\n')}` : closed ? `Hoy el gimnasio está CERRADO por ${closed.name}: no me mandes a entrenar.` : 'Hoy no tengo rutina asignada (día de descanso).'}
${done.length ? `Ya entrené hoy: ${done.map(s => s.routineName).join(', ')}.` : ''}
Ideas: qué subir o mantener hoy (con kilos), algo de mi memoria (molestias, objetivos), constancia.
Si por las semanas seguidas sin descarga, estancamiento o cansancio hace falta una semana de descarga y no hay una activa ni programada, proponela con una acción "descarga" (vos elegís los porcentajes) y mencionalo en un mensaje. No propongas otras acciones acá.
Si está activa la descarga, recordame cómo encararla.`;
    const r = await askAI(prompt, { schema: DAY_SCHEMA });
    const d = parse(r, 'mensajes');
    const msgs = (Array.isArray(d.mensajes) ? d.mensajes : [String(d.mensajes || '')]).map(t => String(t).trim()).filter(Boolean).slice(0, 3);
    const actions = (await normalizeActions(d.acciones)).filter(a => a.type === 'deload');
    const prev = dayDoc(key);
    store.put('coachday', { id: 'coachday-' + key, date: key, ts: Date.now(), msgs: msgs.map(text => ({ text })), actions, post: prev?.post || [] });
  } catch (e) {
    st.dayError = e.message || 'No pude traer los mensajes del coach.';
  } finally {
    st.dayBusy = false; notify();
  }
}

// ── Comentario al terminar un entrenamiento ───────────────────
export const postFor = sessionId => {
  for (const d of store.all('coachday')) { const p = (d.post || []).find(x => x.sessionId === sessionId); if (p) return p; }
  return null;
};
export const postBusy = sessionId => st.postBusy.has(sessionId);
export async function afterWorkout(session) {
  if (!aiReady() || !session || postFor(session.id) || st.postBusy.has(session.id) || !navigator.onLine) return;
  st.postBusy.add(session.id); notify();
  try {
    const prev = session.entries.map(e => {
      const l = stats.lastEntry(e.exId, session.start, stats.machineOf(e));
      return `- ${e.name}${e.machine ? ` ("${e.machine}")` : ''}: hoy ${setsStr(e)} · antes: ${l ? `${setsStr(l.entry)} (${fmtDate(l.session.start)})` : 'primera vez'}`;
    }).join('\n');
    const prs = stats.prsForSession(session).map(p => `${p.name}: ${p.text}`).join('; ');
    const prompt = `${RULES}

## Lo que anotaste sobre mí
${memoryCtx()}

## Semana de descarga
${deloadCtx()}

## Tarea
Acabo de terminar "${session.routineName}" (${Math.round((session.end - session.start) / 60000)} min${session.deload ? ', en semana de descarga' : ''}).
Comparado con la vez anterior:
${prev}
${prs ? `Récords nuevos: ${prs}` : 'Sin récords nuevos.'}
${session.notes ? `Mis notas: ${session.notes}` : ''}
En "comentario" decime en 2 o 3 oraciones cortas cómo me fue y qué hacer la próxima (con kilos si aplica).`;
    const r = await askAI(prompt, { schema: POST_SCHEMA });
    const d = parse(r, 'comentario');
    const key = session.date || DL.todayKey();
    const doc = dayDoc(key) || { id: 'coachday-' + key, date: key, ts: Date.now(), msgs: [], actions: [], post: [] };
    doc.post = [...(doc.post || []).filter(p => p.sessionId !== session.id), { sessionId: session.id, name: session.routineName, text: String(d.comentario || '').trim(), ts: Date.now() }];
    store.put('coachday', doc);
  } catch (e) {
    console.warn('coach post', e);
  } finally {
    st.postBusy.delete(session.id); notify();
  }
}
