// Biblioteca de ejercicios: buscador, ficha con imágenes, récords y ejercicios propios.
import * as store from '../store.js';
import * as stats from '../stats.js';
import { getEx, searchEx, exRow, anim, thumb, GROUPS, TYPES, groupName, isBase, loadFullDb, importFromFull, IMG_BASE } from '../catalog.js';
import { nav, rerender } from '../router.js';
import { ic, esc, fmtKg, fmtDate, norm, openSheet, confirmDialog, toast, lineChart, resizeImage } from '../ui.js';
import { groupChips } from './picker.js';
import { identifyMachine } from '../ai.js';

let q = '', g = 'todos';

export function renderList() {
  const list = () => {
    const r = searchEx(q, g);
    return r.length ? r.map(e => exRow(e, 'open', ic('right', 'chev'))).join('') : '<div class="empty small">No encontré ejercicios con ese nombre.</div>';
  };
  return {
    title: 'Ejercicios',
    back: '#/rutinas',
    actions: `<button class="icon-btn" data-act="create" aria-label="Crear ejercicio">${ic('plus')}</button>`,
    html: `
      <label class="btn btn-ghost btn-block ai-cam">${ic('camera')} ¿Qué máquina es? Sacale una foto
        <input type="file" accept="image/*" capture="environment" data-ch="photo" hidden></label>
      <div class="search-box">${ic('search')}<input type="search" class="input" data-in="q" value="${esc(q)}" placeholder="Buscar ejercicio o músculo" autocomplete="off"></div>
      <div class="lib-chips">${groupChips(g)}</div>
      <div class="card list lib-list">${list()}</div>
      <button class="btn btn-ghost btn-block" data-act="create">${ic('plus')} Crear ejercicio propio</button>
      <button class="btn btn-ghost btn-block" data-act="full">${ic('search')} Buscar en la biblioteca completa (870+, en inglés)</button>
    `,
    handlers: {
      q: el => { q = el.value; document.querySelector('.lib-list').innerHTML = list(); },
      grp: el => {
        g = el.dataset.g;
        document.querySelector('.lib-chips').innerHTML = groupChips(g);
        document.querySelector('.lib-list').innerHTML = list();
      },
      open: el => nav('#/ejercicio/' + encodeURIComponent(el.dataset.id)),
      photo: el => { const f = el.files && el.files[0]; el.value = ''; if (f) identifyMachine(f); },
      create: () => openExerciseForm(null, ex => nav('#/ejercicio/' + encodeURIComponent(ex.id))),
      full: () => openFullLibrary()
    }
  };
}

let machSel = { id: null, m: undefined }; // filtro de máquina en la ficha

export function renderDetail(id) {
  const ex = getEx(id);
  if (ex.missing) return { title: 'Ejercicio', back: '#/ejercicios', html: '<div class="empty">Este ejercicio no existe.</div>' };
  const machines = stats.machinesFor(id);
  if (machSel.id !== id) machSel = { id, m: machines.length ? machines[0] : undefined };
  if (machSel.m !== undefined && machSel.m !== '' && !machines.includes(machSel.m)) machSel.m = undefined;
  const m = machSel.m;
  const h = stats.history(id, m);
  const b = stats.bests(id, Infinity, m);
  const machChips = machines.length ? `<p class="muted small">Cada máquina pesa distinto: los récords y el gráfico son de la que elijas.</p>
    <div class="chips wrap">${[...machines, ''].map(x => `<button class="chip ${m === x ? 'on' : ''}" data-act="mfilter" data-m="${esc(x)}">${esc(x || 'Sin especificar')}</button>`).join('')}
    <button class="chip ${m === undefined ? 'on' : ''}" data-act="mfilter" data-all="1">Todas juntas</button></div>` : '';
  const t = ex.type || 'w';
  let chart = '', recs = '';
  if (t === 'w') {
    chart = lineChart(h.map(x => ({ x: x.x, y: Math.round(x.best * 10) / 10 })), { unit: ' kg' });
    recs = `<div class="stat"><small>Peso máximo</small><b>${b.maxW ? fmtKg(b.maxW) + ' kg' : '–'}</b>${b.maxWSet ? `<span class="muted small">× ${esc(b.maxWSet.r)} reps</span>` : ''}</div>
      <div class="stat"><small>1RM estimado</small><b>${b.best ? fmtKg(Math.round(b.best * 2) / 2) + ' kg' : '–'}</b></div>`;
  } else if (t === 'r') {
    chart = lineChart(h.map(x => ({ x: x.x, y: x.maxR })), { fmt: v => Math.round(v) });
    recs = `<div class="stat"><small>Más reps en una serie</small><b>${esc(b.maxR || '–')}</b></div>`;
  } else if (t === 't') {
    chart = lineChart(h.map(x => ({ x: x.x, y: x.dur })), { fmt: v => Math.round(v), unit: ' ' + (ex.unit || 'min') });
    recs = `<div class="stat"><small>Mayor duración</small><b>${b.maxDur ? fmtKg(b.maxDur) + ' ' + esc(ex.unit || 'min') : '–'}</b></div>`;
  }
  const lastList = h.slice(-8).reverse().map(x => {
    let txt = '';
    if (t === 'w') txt = (x.e.sets || []).map(s => `${fmtKg(s.w)}×${s.r}`).join(' · ');
    else if (t === 'r') txt = (x.e.sets || []).map(s => s.r).join(' · ') + ' reps';
    else if (t === 't') txt = `${fmtKg(x.e.dur)} ${esc(x.e.unit || ex.unit || 'min')}`;
    else txt = 'Hecho ✓';
    return `<a class="hist-row" href="#/sesion/${esc(x.s.id)}"><span>${fmtDate(x.x)}${machines.length && m === undefined ? `<small class="m-tag">${esc(x.m || 'sin máquina')}</small>` : ''}</span><b>${esc(txt)}</b></a>`;
  }).join('');

  return {
    title: ex.name,
    back: '#/ejercicios',
    actions: `<button class="icon-btn" data-act="edit" aria-label="Editar">${ic('edit')}</button>`,
    html: `
      ${anim(ex, 'anim hero')}
      <h1 class="ex-name">${esc(ex.name)}</h1>
      <div class="chips wrap">
        <span class="chip static">${esc(groupName(ex.group))}</span>
        ${ex.equip ? `<span class="chip static">${esc(ex.equip)}</span>` : ''}
        <span class="chip static">${esc(TYPES.find(x => x.id === t)?.name || '')}</span>
      </div>
      ${(ex.muscles || []).length ? `<p class="muted small">Músculo principal: <b>${esc(ex.muscles.join(', '))}</b>${ex.muscles2?.length ? `<br>También trabaja: ${esc(ex.muscles2.join(', '))}` : ''}</p>` : ''}
      ${ex.tips ? `<div class="card"><h3>Cómo hacerlo</h3><p>${esc(ex.tips)}</p></div>` : ''}
      ${t !== 'c' ? `<div class="card">
        <div class="card-title"><h3>Tus récords</h3><span class="muted small">${b.count} ${b.count === 1 ? 'vez' : 'veces'}</span></div>
        ${machChips}
        <div class="stats">${recs}</div>
        ${h.length ? `<div class="chart-wrap"><small class="muted">${t === 'w' ? '1RM estimado' : t === 'r' ? 'Máximo de reps' : 'Duración'} en el tiempo</small>${chart}</div>` : '<p class="muted small">Cuando lo hagas en un entrenamiento vas a ver acá tu progreso.</p>'}
      </div>` : ''}
      ${lastList ? `<div class="card"><h3>Últimas veces</h3>${lastList}</div>` : ''}
      <div class="btn-row">
        <label class="btn btn-ghost">${ic('camera')} ${ex.photo ? 'Cambiar foto' : 'Usar mi foto'}<input type="file" accept="image/*" data-ch="photo" hidden></label>
        ${ex.photo && ex.img ? `<button class="btn btn-ghost" data-act="unphoto">Volver a la imagen original</button>` : ''}
      </div>
      ${!isBase(id) ? `<button class="btn btn-text danger btn-block" data-act="del">${ic('trash')} Eliminar ejercicio</button>` : ''}
    `,
    handlers: {
      mfilter: el => { machSel.m = el.dataset.all ? undefined : el.dataset.m; rerender(); },
      edit: () => openExerciseForm(id, () => rerender()),
      photo: async el => {
        const f = el.files && el.files[0];
        if (!f) return;
        try {
          const photo = await resizeImage(f);
          store.put('exercise', { ...(store.get(id) || { id }), photo });
          toast('Foto guardada 📸'); rerender();
        } catch (e) { toast(e.message); }
      },
      unphoto: () => {
        const o = { ...(store.get(id) || { id }) };
        delete o.photo;
        store.put('exercise', o); rerender();
      },
      del: async () => {
        if (await confirmDialog(`Se elimina "${ex.name}" de tu biblioteca. Los entrenamientos donde lo hiciste se conservan.`, { ok: 'Eliminar', danger: true })) {
          store.remove(id); nav('#/ejercicios');
        }
      }
    }
  };
}

// Crear o editar un ejercicio (para los de la biblioteca guarda solo tus cambios)
export function openExerciseForm(id, onSaved) {
  const cur = id ? getEx(id) : { name: '', group: 'pecho', type: 'w', equip: '', tips: '' };
  const st = { name: cur.name, group: cur.group || 'otro', type: cur.type || 'w', equip: cur.equip || '', tips: cur.tips || '', unit: cur.unit || 'min', photo: cur.photo || null };
  const draw = () => `
    <label class="lbl">Nombre</label>
    <input class="input" data-in="f-name" value="${esc(st.name)}" placeholder="Ej: Press en máquina Hammer" maxlength="60">
    <label class="lbl">Grupo muscular</label>
    <div class="chips wrap">${GROUPS.map(x => `<button class="chip ${st.group === x.id ? 'on' : ''}" data-act="f-group" data-v="${x.id}">${esc(x.name)}</button>`).join('')}</div>
    <label class="lbl">Cómo se registra</label>
    <div class="chips wrap">${TYPES.map(x => `<button class="chip ${st.type === x.id ? 'on' : ''}" data-act="f-type" data-v="${x.id}">${esc(x.name)}</button>`).join('')}</div>
    ${st.type === 't' ? `<div class="chips">${['min', 'seg'].map(u => `<button class="chip ${st.unit === u ? 'on' : ''}" data-act="f-unit" data-v="${u}">${u === 'min' ? 'Minutos' : 'Segundos'}</button>`).join('')}</div>` : ''}
    <label class="lbl">Equipo</label>
    <input class="input" data-in="f-equip" value="${esc(st.equip)}" placeholder="Ej: Máquina, Polea, Mancuernas">
    <label class="lbl">Cómo hacerlo / notas</label>
    <textarea class="input" rows="3" data-in="f-tips" placeholder="Consejos de técnica">${esc(st.tips)}</textarea>
    <label class="lbl">Foto</label>
    <div class="photo-pick">${st.photo ? `<img src="${esc(st.photo)}" alt="">` : (cur.img ? thumb(cur, 'thumb') : '<div class="thumb ph">📷</div>')}
      <label class="btn btn-ghost">${ic('camera')} Sacar / elegir foto<input type="file" accept="image/*" data-ch="f-photo" hidden></label></div>
    <button class="btn btn-primary btn-block mt" data-act="f-save">Guardar</button>`;
  const s = openSheet({
    title: id ? 'Editar ejercicio' : 'Nuevo ejercicio',
    cls: 'tall',
    html: draw(),
    handlers: {
      'f-name': el => { st.name = el.value; },
      'f-equip': el => { st.equip = el.value; },
      'f-tips': el => { st.tips = el.value; },
      'f-group': el => { st.group = el.dataset.v; s.set(draw()); },
      'f-type': el => { st.type = el.dataset.v; s.set(draw()); },
      'f-unit': el => { st.unit = el.dataset.v; s.set(draw()); },
      'f-photo': async el => {
        const f = el.files && el.files[0];
        if (!f) return;
        try { st.photo = await resizeImage(f); s.set(draw()); } catch (e) { toast(e.message); }
      },
      'f-save': () => {
        const name = st.name.trim();
        if (!name) { toast('Poné un nombre'); return; }
        let data;
        if (id) {
          data = { ...(store.get(id) || { id }), name, group: st.group, type: st.type, equip: st.equip, tips: st.tips, unit: st.type === 't' ? st.unit : undefined };
          if (st.photo) data.photo = st.photo;
        } else {
          data = { id: 'c-' + store.uid(), custom: true, name, group: st.group, type: st.type, equip: st.equip, tips: st.tips, muscles: [groupName(st.group)], unit: st.type === 't' ? st.unit : undefined };
          if (st.photo) data.photo = st.photo;
        }
        store.put('exercise', data);
        s.close();
        toast('Ejercicio guardado');
        onSaved && onSaved(getEx(data.id));
      }
    }
  });
}

function openFullLibrary() {
  let all = null, q2 = '';
  const listHtml = () => {
    if (!all) return '<div class="splash small"><div class="spinner"></div></div>';
    const nq = norm(q2);
    const r = all.filter(e => !nq || norm(e.name).includes(nq)).slice(0, 60);
    return r.map(e => `<button class="list-row" data-act="add" data-id="${esc(e.id)}">
      <div class="thumb"><img src="${IMG_BASE + esc(e.id)}/0.jpg" loading="lazy" alt=""></div>
      <div class="lr-main"><b>${esc(e.name)}</b><small>${esc((e.primaryMuscles || []).join(', '))} · ${esc(e.equipment || '')}</small></div>
      ${ic('plus', 'chev')}</button>`).join('') || '<div class="empty small">Sin resultados (probá en inglés: "curl", "press", "row"...)</div>';
  };
  const s = openSheet({
    title: 'Biblioteca completa',
    cls: 'tall',
    html: `<p class="muted small">Más de 870 ejercicios con fotos (nombres en inglés). Tocá uno para sumarlo a tu biblioteca; después le podés cambiar el nombre.</p>
      <div class="search-box">${ic('search')}<input type="search" class="input" data-in="fq" placeholder="Ej: curl, press, row, squat" autocomplete="off"></div>
      <div class="full-list list">${listHtml()}</div>`,
    handlers: {
      fq: el => { q2 = el.value; s.el.querySelector('.full-list').innerHTML = listHtml(); },
      add: el => {
        const e = all.find(x => x.id === el.dataset.id);
        if (!e) return;
        const ex = importFromFull(e);
        s.close();
        toast('Agregado a tu biblioteca ✅');
        nav('#/ejercicio/' + encodeURIComponent(ex.id));
      }
    }
  });
  loadFullDb().then(db => { all = db; if (!s.closed) s.el.querySelector('.full-list').innerHTML = listHtml(); })
    .catch(() => { if (!s.closed) s.el.querySelector('.full-list').innerHTML = '<div class="empty small">No se pudo descargar la biblioteca. Revisá la conexión.</div>'; });
}
