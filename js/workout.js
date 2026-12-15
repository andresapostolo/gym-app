// Entrenamiento en curso + temporizador de descanso + pantalla siempre encendida.
import * as store from './store.js';
import { getEx } from './catalog.js';
import * as stats from './stats.js';
import * as DL from './deload.js';
import { ic, clock, toast, vibrate } from './ui.js';

let active = null;

export async function loadActive() { active = (await store.metaGet('active')) || null; }
export const getActive = () => active;
export function saveActive() { if (active) store.metaSet('active', active); }

export function makeEntry(item) {
  const ex = getEx(item.exId);
  const type = ex.type || 'w';
  const n = Math.max(1, parseInt(item.sets, 10) || 3);
  const e = {
    uid: store.uid(), exId: item.exId, name: ex.name, type,
    target: { sets: item.sets, reps: item.reps, rest: item.rest, dur: item.dur, unit: ex.unit || 'min' },
    note: item.note || '', sets: [], dur: null, done: false,
    // Arranca con la máquina que usaste la última vez (se cambia desde la tarjeta).
    machine: stats.machineOf(stats.lastEntry(item.exId)?.entry)
  };
  if (type === 'w' || type === 'r') e.sets = Array.from({ length: n }, () => ({ w: null, r: null, done: false }));
  return e;
}

export function startWorkout(routine) {
  const dl = DL.on();
  active = {
    id: store.uid(),
    routineId: routine?.id || null,
    routineName: routine?.name || 'Entrenamiento libre',
    color: routine?.color || null,
    start: Date.now(),
    notes: '',
    entries: (routine?.items || []).map(it => makeEntry(dl ? { ...it, sets: DL.deloadSets(parseInt(it.sets, 10) || 3, dl) } : it)),
    // Semana de descarga: menos series (ya aplicadas arriba) y menos peso (en las sugerencias)
    deload: dl ? { id: dl.id, setsPct: dl.setsPct, weightPct: dl.weightPct } : null
  };
  saveActive();
  return active;
}

export function addExercise(exId) {
  active.entries.push(makeEntry({ exId, sets: 3, reps: '10-12', rest: store.settings().rest }));
  saveActive();
}

export function finishWorkout() {
  const end = Date.now();
  const entries = active.entries.map(e => {
    const base = { exId: e.exId, name: e.name, type: e.type, note: e.note || '' };
    if (stats.machineOf(e)) base.machine = stats.machineOf(e);
    if (e.type === 'w' || e.type === 'r') {
      const sets = e.sets.filter(s => s.done).map(s => (e.type === 'w' ? { w: s.w ?? 0, r: s.r ?? 0 } : { r: s.r ?? 0 }));
      return sets.length ? { ...base, sets } : null;
    }
    if (e.type === 't') return e.done ? { ...base, dur: e.dur ?? e.target.dur ?? 0, unit: e.target.unit || 'min' } : null;
    return e.done ? base : null;
  }).filter(Boolean);
  const session = {
    id: active.id, routineId: active.routineId, routineName: active.routineName, color: active.color,
    start: active.start, end, date: stats.dateKey(active.start), notes: active.notes || '', entries
  };
  if (active.deload) session.deload = true;
  store.put('session', session);
  active = null;
  store.metaSet('active', null);
  stopRest();
  releaseWakeLock();
  return session;
}

export function discardWorkout() {
  active = null;
  store.metaSet('active', null);
  stopRest();
  releaseWakeLock();
}

// ── Temporizador de descanso ─────────────────────────────────
let rest = null; // { end, total }
let tick = null;
let audioCtx = null;

function ensureAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch { /* sin audio */ }
}
function beep() {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;
  [0, 0.25, 0.5].forEach((d, i) => {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.value = i === 2 ? 1320 : 880;
    g.gain.setValueAtTime(0.0001, t + d);
    g.gain.exponentialRampToValueAtTime(0.35, t + d + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.18);
    o.connect(g).connect(audioCtx.destination);
    o.start(t + d);
    o.stop(t + d + 0.2);
  });
}

export const restActive = () => !!rest;

export function startRest(sec) {
  sec = parseInt(sec, 10);
  if (!sec || sec <= 0) return;
  ensureAudio();
  rest = { end: Date.now() + sec * 1000, total: sec };
  buildRestBar();
  clearInterval(tick);
  tick = setInterval(updateRest, 250);
  updateRest();
}
export function stopRest() {
  rest = null;
  clearInterval(tick);
  const el = document.getElementById('rest-bar');
  if (el) el.classList.remove('show');
  document.title = 'Mi Gym';
}
export function adjustRest(d) {
  if (!rest) return;
  rest.end += d * 1000;
  rest.total = Math.max(1, rest.total + d);
  updateRest();
}

function buildRestBar() {
  const el = document.getElementById('rest-bar');
  el.innerHTML = `<div class="rest-prog"></div>
    <div class="rest-inner">
      <div class="rest-label">${ic('timer')}<span>Descanso</span></div>
      <b class="rest-time">0:00</b>
      <button class="rest-btn" data-act="rest-minus">−15</button>
      <button class="rest-btn" data-act="rest-plus">+15</button>
      <button class="rest-btn skip" data-act="rest-skip">Saltar</button>
    </div>`;
  el.classList.add('show');
}

function updateRest() {
  if (!rest) return;
  const el = document.getElementById('rest-bar');
  const left = rest.end - Date.now();
  if (left <= 0) {
    const s = store.settings();
    if (s.vibrate) vibrate([250, 120, 250, 120, 400]);
    if (s.sound) beep();
    stopRest();
    toast('¡Descanso terminado! A la próxima serie 💪');
    return;
  }
  const t = el.querySelector('.rest-time');
  if (t) t.textContent = clock(left + 999);
  const p = el.querySelector('.rest-prog');
  if (p) p.style.transform = `scaleX(${Math.max(0, Math.min(1, left / (rest.total * 1000)))})`;
  document.title = `${clock(left + 999)} · Descanso`;
}

document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') updateRest(); });

// ── Pantalla encendida (Wake Lock) ───────────────────────────
let wakeLock = null;
export async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLock && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch { /* no soportado */ }
}
export function releaseWakeLock() {
  try { if (wakeLock) wakeLock.release(); } catch { /* nada */ }
  wakeLock = null;
}
