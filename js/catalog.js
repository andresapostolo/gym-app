// Catálogo de ejercicios: biblioteca incluida + ejercicios propios / modificados por el usuario.
import { EXERCISES } from './exercise-data.js';
import * as store from './store.js';
import { esc, norm } from './ui.js';

export const IMG_BASE = 'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/';
export const FULL_DB_URL = 'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/dist/exercises.json';

export const GROUPS = [
  { id: 'pecho', name: 'Pecho', emoji: '🫁' },
  { id: 'espalda', name: 'Espalda', emoji: '🔙' },
  { id: 'hombros', name: 'Hombros', emoji: '🏋️' },
  { id: 'biceps', name: 'Bíceps', emoji: '💪' },
  { id: 'triceps', name: 'Tríceps', emoji: '💪' },
  { id: 'piernas', name: 'Piernas', emoji: '🦵' },
  { id: 'abdomen', name: 'Abdomen', emoji: '🔥' },
  { id: 'cardio', name: 'Cardio', emoji: '🚴' },
  { id: 'movilidad', name: 'Movilidad', emoji: '🧘' },
  { id: 'otro', name: 'Otro', emoji: '⭐' }
];
export const groupName = id => (GROUPS.find(g => g.id === id) || GROUPS[GROUPS.length - 1]).name;
const groupEmoji = id => (GROUPS.find(g => g.id === id) || GROUPS[GROUPS.length - 1]).emoji;

export const TYPES = [
  { id: 'w', name: 'Peso × reps' },
  { id: 'r', name: 'Solo repeticiones' },
  { id: 't', name: 'Tiempo' },
  { id: 'c', name: 'Marcar hecho' }
];

const base = new Map(EXERCISES.map(e => [e.id, e]));
export const isBase = id => base.has(id);

export function getEx(id) {
  const b = base.get(id);
  const o = store.get(id);
  if (!b && !o) return { id, name: 'Ejercicio eliminado', group: 'otro', type: 'w', muscles: [], muscles2: [], missing: true };
  return { muscles: [], muscles2: [], type: 'w', group: 'otro', ...(b || {}), ...(o || {}), id };
}

export function allEx() {
  const ids = new Set(base.keys());
  store.all('exercise').forEach(e => ids.add(e.id));
  return [...ids].map(getEx).sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export function searchEx(q, group) {
  const nq = norm(q);
  return allEx().filter(e => {
    if (group === 'mios' && !(e.custom)) return false;
    if (group && group !== 'todos' && group !== 'mios' && e.group !== group) return false;
    if (!nq) return true;
    return norm(e.name + ' ' + (e.muscles || []).join(' ') + ' ' + (e.equip || '')).includes(nq);
  });
}

export function imgs(ex) {
  if (ex.photo) return [ex.photo];
  if (ex.img) return [IMG_BASE + ex.img + '/0.jpg', IMG_BASE + ex.img + '/1.jpg'];
  return [];
}

// Miniatura fija
export function thumb(ex, cls = 'thumb') {
  const im = imgs(ex);
  if (!im.length) return `<div class="${cls} ph">${groupEmoji(ex.group)}</div>`;
  return `<div class="${cls}"><img src="${esc(im[0])}" loading="lazy" alt=""></div>`;
}

// Imagen "animada": alterna las 2 fotos del movimiento
export function anim(ex, cls = 'anim') {
  const im = imgs(ex);
  if (!im.length) return `<div class="${cls} ph">${groupEmoji(ex.group)}</div>`;
  if (im.length === 1) return `<div class="${cls}"><img src="${esc(im[0])}" alt=""></div>`;
  return `<div class="${cls} two"><img src="${esc(im[0])}" alt=""><img src="${esc(im[1])}" alt=""></div>`;
}

export function exSub(ex) {
  return [(ex.muscles || []).join(', '), ex.equip].filter(Boolean).join(' · ');
}

export function exRow(ex, act = 'pick', extra = '') {
  return `<button class="list-row" data-act="${act}" data-id="${esc(ex.id)}">
    ${thumb(ex)}
    <div class="lr-main"><b>${esc(ex.name)}</b><small>${esc(exSub(ex) || groupName(ex.group))}</small></div>
    ${extra}
  </button>`;
}

// ── Biblioteca completa (inglés) ─────────────────────────────
const MUS = { abdominals: 'Abdominales', abductors: 'Abductores', adductors: 'Aductores', biceps: 'Bíceps', calves: 'Pantorrillas', chest: 'Pecho', forearms: 'Antebrazos', glutes: 'Glúteos', hamstrings: 'Isquiotibiales', lats: 'Dorsales', 'lower back': 'Lumbares', 'middle back': 'Espalda media', neck: 'Cuello', quadriceps: 'Cuádriceps', shoulders: 'Hombros', traps: 'Trapecios', triceps: 'Tríceps' };
const EQ = { barbell: 'Barra', dumbbell: 'Mancuernas', cable: 'Polea', machine: 'Máquina', 'body only': 'Peso corporal', kettlebells: 'Pesa rusa', bands: 'Elástico', 'e-z curl bar': 'Barra Z', 'medicine ball': 'Balón medicinal', 'exercise ball': 'Pelota', 'foam roll': 'Rodillo', other: 'Otro' };
const GROUP_OF = { chest: 'pecho', lats: 'espalda', 'middle back': 'espalda', 'lower back': 'espalda', traps: 'espalda', shoulders: 'hombros', biceps: 'biceps', forearms: 'biceps', triceps: 'triceps', abdominals: 'abdomen', quadriceps: 'piernas', hamstrings: 'piernas', glutes: 'piernas', calves: 'piernas', adductors: 'piernas', abductors: 'piernas' };

let fullDb = null;
export async function loadFullDb() {
  if (fullDb) return fullDb;
  const r = await fetch(FULL_DB_URL);
  if (!r.ok) throw new Error('No se pudo descargar la biblioteca');
  fullDb = await r.json();
  return fullDb;
}

export function importFromFull(e) {
  if (base.has(e.id)) return getEx(e.id);
  const existing = store.get(e.id);
  if (existing) return getEx(e.id);
  const cat = e.category;
  const group = cat === 'cardio' ? 'cardio' : cat === 'stretching' ? 'movilidad' : (GROUP_OF[e.primaryMuscles?.[0]] || 'otro');
  const type = cat === 'cardio' ? 't' : cat === 'stretching' ? 'c' : e.equipment === 'body only' ? 'r' : 'w';
  const ex = {
    id: e.id, custom: true, name: e.name, group, type, img: e.id,
    equip: EQ[e.equipment] || '',
    muscles: (e.primaryMuscles || []).map(m => MUS[m] || m),
    muscles2: (e.secondaryMuscles || []).map(m => MUS[m] || m),
    tips: (e.instructions || []).join(' '),
    unit: type === 't' ? 'min' : undefined
  };
  store.put('exercise', ex);
  return getEx(ex.id);
}
