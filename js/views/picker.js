// Hoja para elegir un ejercicio de la biblioteca (buscador + filtros por músculo).
import { searchEx, exRow, GROUPS } from '../catalog.js';
import { openSheet, esc, ic } from '../ui.js';
import { openExerciseForm } from './library.js';

export function groupChips(g, act = 'grp') {
  const list = [{ id: 'todos', name: 'Todos' }, ...GROUPS.filter(x => x.id !== 'otro'), { id: 'mios', name: 'Mis ejercicios' }];
  return `<div class="chips scroll">${list.map(x => `<button class="chip ${g === x.id ? 'on' : ''}" data-act="${act}" data-g="${x.id}">${esc(x.name)}</button>`).join('')}</div>`;
}

export function openPicker(onPick, { title = 'Agregar ejercicio' } = {}) {
  let q = '', g = 'todos';
  const list = () => {
    const r = searchEx(q, g);
    return r.length ? r.map(e => exRow(e, 'pick')).join('') : '<div class="empty small">No encontré ejercicios. Podés crear uno propio.</div>';
  };
  const s = openSheet({
    title,
    cls: 'tall',
    html: `<div class="search-box">${ic('search')}<input type="search" class="input" data-in="q" placeholder="Buscar (ej: press, polea, bíceps)" autocomplete="off"></div>
      <div class="pk-chips">${groupChips(g)}</div>
      <div class="pk-list list">${list()}</div>
      <button class="btn btn-ghost btn-block" data-act="create">${ic('plus')} Crear ejercicio propio</button>`,
    handlers: {
      q: el => { q = el.value; s.el.querySelector('.pk-list').innerHTML = list(); },
      grp: el => {
        g = el.dataset.g;
        s.el.querySelector('.pk-chips').innerHTML = groupChips(g);
        s.el.querySelector('.pk-list').innerHTML = list();
      },
      pick: el => { s.close(); onPick(el.dataset.id); },
      create: () => { s.close(); openExerciseForm(null, ex => onPick(ex.id)); }
    }
  });
}
