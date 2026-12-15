// Cálculos sobre el historial: última vez, récords, 1RM, rachas, volumen.
import * as store from './store.js';
import { getEx } from './catalog.js';

// 1RM estimado (fórmula de Epley)
export const e1rm = (w, r) => (!w || !r) ? 0 : r === 1 ? w : w * (1 + r / 30);

export const dateKey = ts => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function sessions() {
  return store.all('session').sort((a, b) => b.start - a.start);
}

// Máquina en la que se hizo (dos poleas "de 60 kg" pueden pesar distinto). '' = sin especificar.
export const machineOf = e => String(e?.machine || '').trim();
const sameMachine = (e, machine) => machine === undefined || machineOf(e) === machine;

// Última vez que hiciste el ejercicio. Si pasás `machine`, solo cuenta esa misma máquina.
// Las semanas de descarga no cuentan como "última vez" (eran más livianas a propósito), salvo que no haya otra.
export function lastEntry(exId, before = Infinity, machine) {
  let fallback = null;
  for (const s of sessions()) {
    if (s.start >= before) continue;
    const e = s.entries.find(x => x.exId === exId && sameMachine(x, machine));
    if (!e) continue;
    if (!s.deload) return { session: s, entry: e };
    if (!fallback) fallback = { session: s, entry: e };
  }
  return fallback;
}

// Máquinas usadas para un ejercicio, de la más reciente a la más vieja.
export function machinesFor(exId) {
  const out = [];
  for (const s of sessions()) for (const e of s.entries) {
    const m = machineOf(e);
    if (e.exId === exId && m && !out.includes(m)) out.push(m);
  }
  return out;
}

export function volume(s) {
  let v = 0;
  for (const e of s.entries) if (e.type === 'w') for (const st of e.sets || []) v += (st.w || 0) * (st.r || 0);
  return v;
}
export const setCount = s => s.entries.reduce((n, e) => n + (e.sets ? e.sets.length : 1), 0);

export function entryBest(e) {
  let maxW = 0, best = 0, maxR = 0, vol = 0, bestSet = null;
  for (const st of e.sets || []) {
    const w = st.w || 0, r = st.r || 0;
    if (w > maxW) maxW = w;
    if (r > maxR) maxR = r;
    const k = e1rm(w, r);
    if (k > best) { best = k; bestSet = st; }
    vol += w * r;
  }
  return { maxW, best, maxR, vol, bestSet, dur: e.dur || 0 };
}

export function bests(exId, before = Infinity, machine) {
  const out = { maxW: 0, best: 0, maxR: 0, maxDur: 0, count: 0, maxWSet: null, maxWMachine: '', date: null };
  for (const s of sessions()) {
    if (s.start >= before) continue;
    for (const e of s.entries) {
      if (e.exId !== exId || !sameMachine(e, machine)) continue;
      out.count++;
      const b = entryBest(e);
      if (b.maxW > out.maxW) { out.maxW = b.maxW; out.date = s.start; out.maxWSet = (e.sets || []).find(x => x.w === b.maxW); out.maxWMachine = machineOf(e); }
      if (b.best > out.best) out.best = b.best;
      if (b.maxR > out.maxR) out.maxR = b.maxR;
      if (b.dur > out.maxDur) out.maxDur = b.dur;
    }
  }
  return out;
}

export function history(exId, machine) {
  const out = [];
  for (const s of sessions()) {
    for (const e of s.entries) if (e.exId === exId && sameMachine(e, machine)) out.push({ x: s.start, s, e, m: machineOf(e), ...entryBest(e) });
  }
  return out.reverse();
}

// Récords conseguidos en un entrenamiento
export function prsForSession(s) {
  const prs = [];
  for (const e of s.entries) {
    if (e.type !== 'w' && e.type !== 'r') continue;
    // Solo se compara con la misma máquina: un récord en una polea "más liviana" no es récord real.
    const m = machineOf(e);
    const prev = bests(e.exId, s.start, m);
    if (!prev.count) continue; // primera vez (en esta máquina): no cuenta como récord
    const b = entryBest(e);
    if (e.type === 'w') {
      if (b.maxW > prev.maxW) prs.push({ exId: e.exId, name: e.name, text: `Peso máximo: ${b.maxW} kg${m ? ` (${m})` : ''}` });
      else if (b.best > prev.best + 0.01) prs.push({ exId: e.exId, name: e.name, text: `1RM estimado: ${Math.round(b.best * 10) / 10} kg` });
    } else if (b.maxR > prev.maxR) prs.push({ exId: e.exId, name: e.name, text: `Más repeticiones: ${b.maxR}` });
  }
  return prs;
}

// Rango de reps "10-12" → { lo: 10, hi: 12 }
export function repRange(reps) {
  const m = String(reps || '').match(/\d+/g);
  if (!m) return { lo: null, hi: null };
  const lo = +m[0], hi = +(m[1] || m[0]);
  return { lo, hi };
}

// Objetivo de reps de cada serie.
//  "10-12"            → rango, igual para todas las series
//  "12-10-8", "12/10/8", "12, 10, 8" o "12-10" → una cantidad por serie (pirámide)
export function isPerSet(reps) {
  const s = String(reps || '');
  const m = s.match(/\d+/g) || [];
  return /[\/,]/.test(s) || m.length >= 3 || (m.length === 2 && +m[0] > +m[1]);
}
export function repTargets(reps, n) {
  const m = (String(reps || '').match(/\d+/g) || []).map(Number);
  const out = [];
  for (let j = 0; j < n; j++) {
    if (!m.length) out.push({ lo: null, hi: null });
    else if (isPerSet(reps)) { const v = m[Math.min(j, m.length - 1)]; out.push({ lo: v, hi: v }); }
    else out.push({ lo: m[0], hi: m[1] ?? m[0] });
  }
  return out;
}

// Sugerencia de progresión: si la última vez hiciste todas las series con las reps objetivo
// (el máximo del rango, o la cantidad de cada serie en una pirámide), devuelve cuántos kg sumar a cada serie.
export function suggestion(target, last) {
  if (!last || !target) return null;
  const sets = last.entry.sets || [];
  const n = +target.sets || 1;
  if (!sets.length || sets.length < n) return null;
  if (!sets.some(s => s.w)) return null;
  const tg = repTargets(target.reps, sets.length);
  if (!tg[0].hi) return null;
  if (sets.every((s, j) => (s.r || 0) >= tg[j].hi)) return store.settings().inc;
  return null;
}

// Semana empezando el lunes
export function weekStart(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

export function weekStreak() {
  const weeks = new Set(sessions().map(s => weekStart(s.start)));
  let w = weekStart(Date.now());
  if (!weeks.has(w)) w -= 7 * 86400000;
  let n = 0;
  while (weeks.has(w)) { n++; w = weekStart(w - 3 * 86400000); }
  return n;
}

// Series por grupo muscular en los últimos N días
export function setsByGroup(days = 30) {
  const from = Date.now() - days * 86400000;
  const out = {};
  for (const s of sessions()) {
    if (s.start < from) break;
    for (const e of s.entries) {
      if (e.type !== 'w' && e.type !== 'r') continue;
      const g = getEx(e.exId).group || 'otro';
      out[g] = (out[g] || 0) + (e.sets || []).length;
    }
  }
  return out;
}
