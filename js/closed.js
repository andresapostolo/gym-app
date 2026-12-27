// Días en que el gimnasio está cerrado (se repiten todos los años). Para sumar otro, agregá 'MM-DD'.
import { dateKey } from './stats.js';

const CLOSED = {
  '01-01': { name: 'Año Nuevo', emoji: '🎉' },
  '12-25': { name: 'Navidad', emoji: '🎄' }
};
// key: 'YYYY-MM-DD'
export const closedOn = key => CLOSED[key.slice(5)] || null;

// Cierres desde hoy hasta dentro de n días: [{ key, name, emoji }]
export function closedNext(n = 14) {
  const d = new Date(), out = [];
  for (let i = 0; i <= n; i++) {
    const key = dateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, 12).getTime());
    const c = closedOn(key);
    if (c) out.push({ key, ...c });
  }
  return out;
}
