// Semana de descarga: unos días con menos series y menos peso para recuperar.
// La activa el coach (con tu confirmación) o vos a mano; los porcentajes los propone el coach.
import * as store from './store.js';
import { dateKey } from './stats.js';

// { id, start:'YYYY-MM-DD', end:'YYYY-MM-DD', setsPct, weightPct, reason, by:'coach'|'manual', created }
export const all = () => store.all('deload').sort((a, b) => a.start.localeCompare(b.start));
export const todayKey = () => dateKey(Date.now());
export const covers = (d, key) => d.start <= key && key <= d.end;
export const on = (key = todayKey()) => all().find(d => covers(d, key)) || null;
export const next = (key = todayKey()) => all().find(d => d.start > key) || null;

export function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  return dateKey(new Date(y, m - 1, d + n, 12).getTime());
}
export function nextMonday(key = todayKey()) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12);
  const add = (8 - dt.getDay()) % 7 || 7;
  return addDays(key, add);
}
const clampPct = (v, max) => Math.max(0, Math.min(max, Math.round(+v || 0)));

export function create({ start, days = 7, setsPct, weightPct, reason = '', by = 'manual' }) {
  const s = /^\d{4}-\d{2}-\d{2}$/.test(start || '') ? start : todayKey();
  const n = Math.max(1, Math.min(14, Math.round(+days || 7)));
  // si se pisa con otra descarga, la reemplaza
  for (const d of all()) if (d.start <= addDays(s, n - 1) && d.end >= s) store.remove(d.id);
  return store.put('deload', {
    start: s, end: addDays(s, n - 1),
    setsPct: clampPct(setsPct, 80), weightPct: clampPct(weightPct, 60),
    reason: String(reason || '').slice(0, 300), by, created: Date.now()
  });
}
export function cancel(id) { if (id) store.remove(id); }

const fmtKey = key => { const [, m, d] = key.split('-'); return `${+d}/${+m}`; };
export const rangeText = d => `${fmtKey(d.start)} al ${fmtKey(d.end)}`;
export const pctText = d => `${d.setsPct ? `−${d.setsPct}% series` : 'mismas series'} · ${d.weightPct ? `−${d.weightPct}% peso` : 'mismo peso'}`;

// Cuántas series hacer en descarga (nunca menos de 1)
export const deloadSets = (n, d) => Math.max(1, Math.round(n * (1 - (d?.setsPct || 0) / 100)));
// Peso de descarga redondeado al incremento que usás
export function deloadWeight(w, d) {
  if (w == null || !d?.weightPct) return w;
  const inc = store.settings().inc || 2.5;
  return Math.max(0, Math.round((w * (1 - d.weightPct / 100)) / inc) * inc);
}
