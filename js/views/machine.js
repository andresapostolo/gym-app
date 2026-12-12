// Elegir en qué máquina / polea se hizo un ejercicio.
// Dos máquinas "iguales" pueden pesar distinto, así que el historial se compara solo dentro de la misma.
import * as stats from '../stats.js';
import { getEx } from '../catalog.js';
import { ic, esc, openSheet, toast } from '../ui.js';

// ¿Mostrar el selector de máquina en la tarjeta? (poleas y máquinas, o si ya lo usaste antes)
export function wantsMachine(exId, current) {
  const ex = getEx(exId);
  return !!current || /polea|m[aá]quina|cable|smith/i.test(ex.equip || '') || stats.machinesFor(exId).length > 0;
}

export function machineSheet(exId, current, onPick) {
  const ex = getEx(exId);
  const cur = String(current || '').trim();
  const list = stats.machinesFor(exId);
  if (cur && !list.includes(cur)) list.unshift(cur);
  const row = (m, label) => `<button class="list-row mrow ${m === cur ? 'on' : ''}" data-act="pick-m" data-m="${esc(m)}">
      <div class="lr-main"><b>${esc(label)}</b></div>${m === cur ? ic('check', 'chev') : ''}</button>`;
  const s = openSheet({
    title: '¿En qué máquina?',
    html: `<p class="muted small">${esc(ex.name)}: si en el gimnasio hay dos poleas o máquinas que pesan distinto, ponele un nombre a cada una. La app compara tus pesos y récords solo dentro de la misma máquina.</p>
      <div class="card list">${list.map(m => row(m, m)).join('')}${row('', 'Sin especificar')}</div>
      <label class="lbl">Nueva máquina</label>
      <div class="inline-form">
        <input class="input" id="m-new" maxlength="30" placeholder="Ej: Polea de la ventana" data-enter="add-m" autocomplete="off">
        <button class="btn btn-primary" data-act="add-m">${ic('plus')}</button>
      </div>`,
    handlers: {
      'pick-m': el => { s.close(); onPick(el.dataset.m); },
      'add-m': () => {
        const v = s.el.querySelector('#m-new').value.trim().replace(/\s+/g, ' ');
        if (!v) { s.el.querySelector('#m-new').focus(); return; }
        s.close(); onPick(v); toast(`Máquina: ${v}`);
      }
    }
  });
}
