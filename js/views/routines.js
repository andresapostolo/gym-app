// Rutinas: lista, plan semanal y editor.
import * as store from '../store.js';
import { getEx, thumb } from '../catalog.js';
import { nav, rerender } from '../router.js';
import { ic, esc, DAYS_LONG, DAYS_LETTER, WEEK_ORDER, openSheet, confirmDialog, toast, parseNum } from '../ui.js';
import { sortedRoutines, estMinutes, itemSummary, startRoutine } from './today.js';
import { openPicker } from './picker.js';
import { isPerSet, repTargets } from '../stats.js';
import { draftCoach } from './coach.js';

const COLORS = ['#c6f432', '#4cc9f0', '#ff9f43', '#f72585', '#9b5de5', '#2ec4b6', '#ffd166', '#ef476f'];
const RESTS = [30, 45, 60, 90, 120, 180];

const daysText = r => (r.days || []).length
  ? r.days.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => DAYS_LONG[d].slice(0, 3)).join(' · ')
  : 'Sin día asignado';

export function renderList() {
  const rs = sortedRoutines();
  const week = WEEK_ORDER.map(d => {
    const list = rs.filter(r => (r.days || []).includes(d));
    return `<div class="plan-row"><span class="plan-day">${DAYS_LONG[d]}</span>
      <span class="plan-r">${list.length ? list.map(r => `<span class="tag" style="--rc:${esc(r.color || 'var(--accent)')}">${esc(r.name)}</span>`).join(' ') : '<span class="muted">Descanso</span>'}</span></div>`;
  }).join('');

  return {
    title: 'Rutinas',
    actions: `<button class="icon-btn" data-act="new" aria-label="Nueva rutina">${ic('plus')}</button>`,
    html: `
      <button class="card nav-card" data-act="lib">${ic('book')}<div class="lr-main"><b>Biblioteca de ejercicios</b><small>Buscá, mirá cómo se hacen y tus récords</small></div>${ic('right', 'chev')}</button>
      <div class="card"><div class="card-title"><h3>Plan semanal</h3></div>${week}</div>
      <h3 class="section">Mis rutinas</h3>
      ${rs.map(r => `<div class="card routine-row" style="--rc:${esc(r.color || 'var(--accent)')}" data-act="open" data-id="${esc(r.id)}">
        <div class="rr-bar"></div>
        <div class="lr-main"><b>${esc(r.name)}</b><small>${esc(daysText(r))} · ${(r.items || []).length} ejercicios · ~${estMinutes(r)} min</small></div>
        <button class="icon-btn filled" data-act="start" data-id="${esc(r.id)}" aria-label="Empezar">${ic('play')}</button>
      </div>`).join('') || '<div class="empty">Todavía no tenés rutinas.</div>'}
      <button class="btn btn-ghost btn-block" data-act="new">${ic('plus')} Nueva rutina</button>
      <button class="btn btn-ghost btn-block" data-act="ask-coach">${ic('spark')} Pedile una rutina al coach</button>
    `,
    handlers: {
      lib: () => nav('#/ejercicios'),
      'ask-coach': () => draftCoach('Armame una rutina de '),
      open: (el, ev) => { if (ev.target.closest('[data-act="start"]')) return; nav('#/rutina/' + el.dataset.id); },
      start: (el, ev) => { ev.stopPropagation(); const r = store.get(el.dataset.id); if (r) startRoutine(r); },
      new: () => {
        const order = Math.max(0, ...sortedRoutines().map(r => r.order || 0)) + 1;
        const r = store.put('routine', { name: 'Nueva rutina', days: [], color: COLORS[order % COLORS.length], order, items: [] });
        nav('#/rutina/' + r.id);
      }
    }
  };
}

function itemRow(it, i, n) {
  const ex = getEx(it.exId);
  return `<div class="item-row">
    <button class="item-main" data-act="edit-item" data-i="${i}">
      ${thumb(ex, 'thumb sm')}
      <div class="lr-main"><b>${esc(ex.name)}</b><small>${esc(itemSummary(it))}${ex.type === 'w' || ex.type === 'r' ? ` · ${+it.rest || 0}s` : ''}${it.note ? ' · 📝' : ''}</small></div>
    </button>
    <div class="item-tools">
      <button class="icon-btn sm" data-act="up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Subir">${ic('up')}</button>
      <button class="icon-btn sm" data-act="down" data-i="${i}" ${i === n - 1 ? 'disabled' : ''} aria-label="Bajar">${ic('down')}</button>
    </div>
  </div>`;
}

export function renderEdit(id) {
  const r = store.get(id);
  if (!r) return { title: 'Rutina', back: '#/rutinas', html: '<div class="empty">Esta rutina no existe.</div>' };
  r.items = r.items || [];
  r.days = r.days || [];
  const save = () => store.put('routine', r);

  return {
    title: 'Editar rutina',
    back: '#/rutinas',
    html: `
      <input class="input title-in" data-in="name" value="${esc(r.name)}" placeholder="Nombre de la rutina" maxlength="40">
      <label class="lbl">Días de la semana</label>
      <div class="days">${WEEK_ORDER.map(d => `<button class="day ${r.days.includes(d) ? 'on' : ''}" data-act="day" data-d="${d}" aria-label="${DAYS_LONG[d]}">${DAYS_LETTER[d]}</button>`).join('')}</div>
      <label class="lbl">Color</label>
      <div class="colors">${COLORS.map(c => `<button class="swatch ${r.color === c ? 'on' : ''}" style="background:${c}" data-act="color" data-c="${c}" aria-label="Color"></button>`).join('')}</div>
      <div class="card-title mt"><h3>Ejercicios (${r.items.length})</h3><span class="muted small">~${estMinutes(r)} min</span></div>
      <div class="items">${r.items.map((it, i) => itemRow(it, i, r.items.length)).join('') || '<div class="empty small">Agregá ejercicios a esta rutina.</div>'}</div>
      <button class="btn btn-ghost btn-block" data-act="add">${ic('plus')} Agregar ejercicio</button>
      <button class="btn btn-primary btn-block mt" data-act="start">${ic('play')} Empezar ahora</button>
      <div class="btn-row mt">
        <button class="btn btn-ghost" data-act="dup">${ic('copy')} Duplicar</button>
        <button class="btn btn-ghost danger" data-act="del">${ic('trash')} Eliminar</button>
      </div>`,
    handlers: {
      name: el => { r.name = el.value.trim() || 'Rutina sin nombre'; save(); },
      day: el => {
        const d = +el.dataset.d;
        r.days = r.days.includes(d) ? r.days.filter(x => x !== d) : [...r.days, d];
        save(); el.classList.toggle('on');
      },
      color: el => { r.color = el.dataset.c; save(); rerender(); },
      add: () => openPicker(exId => {
        const ex = getEx(exId);
        r.items.push({ uid: store.uid(), exId, sets: 3, reps: ex.type === 'r' ? '15' : '10-12', rest: store.settings().rest, dur: ex.type === 't' ? (ex.unit === 'seg' ? 60 : 10) : undefined, note: '' });
        save(); rerender();
      }),
      up: el => { const i = +el.dataset.i; if (i > 0) { [r.items[i - 1], r.items[i]] = [r.items[i], r.items[i - 1]]; save(); rerender(); } },
      down: el => { const i = +el.dataset.i; if (i < r.items.length - 1) { [r.items[i + 1], r.items[i]] = [r.items[i], r.items[i + 1]]; save(); rerender(); } },
      'edit-item': el => editItem(r, +el.dataset.i, save),
      start: () => startRoutine(r),
      dup: () => {
        const copy = JSON.parse(JSON.stringify(r));
        delete copy.id;
        copy.name = r.name + ' (copia)';
        copy.days = [];
        copy.order = (r.order || 0) + 0.5;
        const n = store.put('routine', copy);
        toast('Rutina duplicada');
        nav('#/rutina/' + n.id);
      },
      del: async () => {
        if (await confirmDialog(`Se elimina "${r.name}". Tu historial de entrenamientos no se borra.`, { ok: 'Eliminar', danger: true })) {
          store.remove(r.id); nav('#/rutinas');
        }
      }
    }
  };
}

function editItem(r, i, save) {
  const it = r.items[i];
  const ex = getEx(it.exId);
  const t = ex.type || 'w';
  let sets = +it.sets || 3, rest = +it.rest || 0;
  const html = () => `
    <div class="ei-head">${thumb(ex, 'thumb')}<div><b>${esc(ex.name)}</b><div class="muted small">${esc((ex.muscles || []).join(', '))}</div></div></div>
    ${t === 'w' || t === 'r' ? `
      <label class="lbl">Series</label>
      <div class="stepper big"><button data-act="sets" data-d="-1">${ic('minus')}</button><b class="sv">${sets}</b><button data-act="sets" data-d="1">${ic('plus')}</button></div>
      <label class="lbl">Repeticiones</label>
      <input class="input" data-in="reps" value="${esc(it.reps || '')}" inputmode="text" placeholder="10-12">
      <p class="muted small reps-help">${esc(repsHelp(it.reps, sets))}</p>
      <label class="lbl">Descanso entre series</label>
      <div class="chips wrap">${RESTS.map(s => `<button class="chip ${rest === s ? 'on' : ''}" data-act="rest" data-s="${s}">${s < 60 ? s + 's' : Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')}</button>`).join('')}</div>
      <input class="input mt-s" data-in="rest-in" inputmode="numeric" value="${rest}" placeholder="Segundos">` : ''}
    ${t === 't' ? `<label class="lbl">Duración (${esc(ex.unit || 'min')})</label>
      <input class="input" data-in="dur" inputmode="numeric" value="${esc(it.dur ?? '')}" placeholder="10">` : ''}
    <label class="lbl">Nota</label>
    <input class="input" data-in="note" value="${esc(it.note || '')}" placeholder="Ej: asiento en posición 4">
    <button class="btn btn-ghost btn-block mt" data-act="swap">${ic('swap')} Cambiar ejercicio</button>
    <div class="btn-row">
      <button class="btn btn-ghost danger" data-act="remove">${ic('trash')} Quitar</button>
      <button class="btn btn-primary" data-act="ok">Listo</button>
    </div>`;
  const s = openSheet({
    title: 'Ejercicio de la rutina',
    html: html(),
    handlers: {
      sets: el => { sets = Math.max(1, Math.min(20, sets + +el.dataset.d)); it.sets = sets; s.el.querySelector('.sv').textContent = sets; save(); updHelp(); },
      reps: el => { it.reps = el.value.trim(); save(); updHelp(); },
      rest: el => {
        rest = +el.dataset.s; it.rest = rest; save();
        s.el.querySelectorAll('[data-act="rest"]').forEach(b => b.classList.toggle('on', +b.dataset.s === rest));
        s.el.querySelector('[data-in="rest-in"]').value = rest;
      },
      'rest-in': el => {
        rest = parseNum(el.value) || 0; it.rest = rest; save();
        s.el.querySelectorAll('[data-act="rest"]').forEach(b => b.classList.toggle('on', +b.dataset.s === rest));
      },
      dur: el => { it.dur = parseNum(el.value); save(); },
      note: el => { it.note = el.value; save(); },
      swap: () => { s.close(); openPicker(id => { it.exId = id; save(); rerender(); }, { title: 'Cambiar ejercicio' }); },
      remove: () => { r.items.splice(i, 1); save(); s.close(); },
      ok: () => s.close()
    },
    onClose: () => rerender()
  });
  function updHelp() { const h = s.el.querySelector('.reps-help'); if (h) h.textContent = repsHelp(it.reps, sets); }
}

// Explica cómo se interpreta lo que escribiste en repeticiones
function repsHelp(reps, n) {
  if (!String(reps || '').match(/\d/)) return 'Ej: 10-12 (rango) o 12-10-8 (una cantidad por serie, pirámide).';
  if (isPerSet(reps)) return 'Pirámide → ' + repTargets(reps, n).map((t, j) => `serie ${j + 1}: ${t.lo}`).join(' · ');
  const t = repTargets(reps, 1)[0];
  return t.lo === t.hi ? `${t.lo} reps en cada serie.` : `Entre ${t.lo} y ${t.hi} reps en cada serie. Cuando llegues a ${t.hi} en todas, la app te sugiere subir el peso.`;
}
