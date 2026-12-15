// Entrenamiento en curso: anotar pesos y repeticiones serie por serie.
import * as store from '../store.js';
import * as stats from '../stats.js';
import * as W from '../workout.js';
import { getEx, anim } from '../catalog.js';
import { nav, rerender } from '../router.js';
import { ic, esc, fmtKg, fmtDate, parseNum, openSheet, confirmDialog, toast, vibrate } from '../ui.js';
import { openPicker } from './picker.js';
import { plateCalc, warmupSheet } from './tools.js';
import { adviseExercise } from '../ai.js';
import { wantsMachine, machineSheet } from './machine.js';
import { deloadWeight } from '../deload.js';

// "Última vez" para las sugerencias. En semana de descarga, los pesos sugeridos bajan el % que dijo el coach.
function lastFor(e, a, scaled = true) {
  const last = stats.lastEntry(e.exId, a.start, stats.machineOf(e));
  if (!last || !scaled || !a.deload?.weightPct || e.type !== 'w') return last;
  return { ...last, entry: { ...last.entry, sets: (last.entry.sets || []).map(st => ({ ...st, w: deloadWeight(st.w, a.deload) })) } };
}

const $v = () => document.getElementById('view');

const isDone = e => (e.type === 'w' || e.type === 'r') ? (e.sets.length > 0 && e.sets.every(s => s.done)) : !!e.done;

// Valor sugerido (gris) para cada serie.
// Peso: el de esa misma serie la última vez. Si en esta sesión ya cambiaste la serie anterior,
// se aplica la misma diferencia (ej. la semana pasada 60-70-80, hoy arrancás con 62,5 → sugiere 72,5 y 82,5).
// Reps: el objetivo de esa serie si la rutina es en pirámide (12-10-8); si no, lo que hiciste la última vez.
function placeholder(e, j, last) {
  const prev = j > 0 ? e.sets[j - 1] : null;
  const prevP = j > 0 ? placeholder(e, j - 1, last) : { w: null, r: null };
  const ls = last?.entry?.sets || [];
  const lsj = ls[j], lsPrev = j > 0 ? ls[j - 1] : null;
  const tg = stats.repTargets(e.target.reps, e.sets.length)[j] || {};
  let w;
  if (lsj?.w != null) {
    const prevW = prev?.w ?? prevP.w;
    const delta = (prevW != null && lsPrev?.w != null) ? prevW - lsPrev.w : 0;
    w = Math.max(0, Math.round((lsj.w + delta) * 100) / 100);
  } else w = prev?.w ?? prevP.w ?? null;
  const r = stats.isPerSet(e.target.reps)
    ? (tg.lo ?? lsj?.r ?? prev?.r ?? null)
    : (lsj?.r ?? prev?.r ?? prevP.r ?? tg.lo ?? null);
  return { w, r };
}

const setsTxt = (type, sets) => type === 'w'
  ? (sets || []).map(s => `${fmtKg(s.w)}×${s.r}`).join(' · ')
  : (sets || []).map(s => s.r).join(' · ') + ' reps';

function showHistory(exId, before, machine) {
  const ex = getEx(exId);
  const many = stats.machinesFor(exId).length > 0;
  const h = stats.history(exId).filter(x => x.x < before).reverse().slice(0, 8);
  openSheet({
    title: ex.name,
    html: h.length ? `<p class="muted small">Tus últimas veces (la más reciente arriba)${many ? '. Las de otra máquina se ven en gris' : ''}:</p>
      ${h.map(x => `<div class="hist-row ${many && x.m !== machine ? 'other-m' : ''}"><span>${fmtDate(x.x)}${many ? `<small class="m-tag">${esc(x.m || 'sin máquina')}</small>` : ''}</span><b>${esc(x.e.sets ? setsTxt(x.e.type, x.e.sets) : `${fmtKg(x.e.dur)} ${x.e.unit || 'min'}`)}</b></div>`).join('')}
      <a class="btn btn-ghost btn-block mt" href="#/ejercicio/${encodeURIComponent(exId)}">Ver gráfico y récords</a>`
      : '<p class="muted">Todavía no hiciste este ejercicio.</p>'
  });
}

function stepper(i, j, f, v, p) {
  return `<div class="stepper">
    <button data-act="step" data-i="${i}" data-j="${j}" data-f="${f}" data-d="-1" tabindex="-1" aria-label="Menos">${ic('minus')}</button>
    <input data-in="val" data-i="${i}" data-j="${j}" data-f="${f}" inputmode="${f === 'w' ? 'decimal' : 'numeric'}" enterkeyhint="done"
      value="${v == null ? '' : fmtKg(v)}" placeholder="${p == null ? '–' : fmtKg(p)}" autocomplete="off">
    <button data-act="step" data-i="${i}" data-j="${j}" data-f="${f}" data-d="1" tabindex="-1" aria-label="Más">${ic('plus')}</button>
  </div>`;
}

function targetText(e) {
  const t = e.target || {};
  if (e.type === 't') return t.dur ? `Objetivo: ${t.dur} ${t.unit || 'min'}` : 'Tiempo';
  if (e.type === 'c') return 'Marcá cuando lo termines';
  return `${t.sets || e.sets.length} × ${t.reps || '–'}${t.rest ? ` · ${t.rest}s descanso` : ''}`;
}

function entryCard(e, i, a) {
  const ex = getEx(e.exId);
  const real = lastFor(e, a, false);
  const last = lastFor(e, a);
  const done = isDone(e);
  let lastLine = '';
  if (real) {
    const le = real.entry;
    let txt = '';
    if (e.type === 'w' || e.type === 'r') txt = setsTxt(e.type, le.sets);
    else if (e.type === 't') txt = `${fmtKg(le.dur)} ${le.unit || 'min'}`;
    if (txt) lastLine = `<button class="last" data-act="hist" data-i="${i}"><span>Última vez${stats.machineOf(e) ? ' en esta máquina' : ''} · ${fmtDate(real.session.start)}${a.deload?.weightPct && e.type === 'w' ? ` · hoy −${a.deload.weightPct}%` : ''}</span><b>${esc(txt)}</b>${ic('right', 'chev')}</button>`;
  } else if (stats.lastEntry(e.exId, a.start)) {
    lastLine = `<button class="last" data-act="hist" data-i="${i}"><span>Primera vez en esta máquina: no se compara con las otras</span>${ic('right', 'chev')}</button>`;
  }
  const machChip = (e.type === 'w' || e.type === 'r') && wantsMachine(e.exId, e.machine)
    ? `<button class="mach ${e.machine ? 'set' : ''}" data-act="mach" data-i="${i}">📍 ${esc(e.machine || '¿En qué máquina?')}</button>` : '';
  const inc = e.type === 'w' && !a.deload ? stats.suggestion(e.target, real) : null;
  let sugChip = '';
  if (inc && !done) {
    const next = (real.entry.sets || []).map(s => fmtKg((s.w || 0) + inc)).join(' · ');
    sugChip = `<button class="sug" data-act="apply-sug" data-i="${i}" data-inc="${inc}">💡 La última vez hiciste todas las reps. Probá con +${fmtKg(inc)} kg: <b>${esc(next)}</b> <u>Usar</u></button>`;
  }

  let body = '';
  if (e.type === 'w' || e.type === 'r') {
    body = `<div class="sets ${e.type === 'r' ? 'r-only' : ''}">
      <div class="set-row head"><span>#</span>${e.type === 'w' ? '<span>kg</span>' : ''}<span>reps</span><span></span></div>
      ${e.sets.map((s, j) => {
        const p = placeholder(e, j, last);
        return `<div class="set-row ${s.done ? 'ok' : ''}">
          <span class="set-n">${j + 1}</span>
          ${e.type === 'w' ? stepper(i, j, 'w', s.w, p.w) : ''}
          ${stepper(i, j, 'r', s.r, p.r)}
          <button class="check ${s.done ? 'on' : ''}" data-act="toggle" data-i="${i}" data-j="${j}" aria-label="Serie hecha">${ic('check')}</button>
        </div>`;
      }).join('')}
      <div class="set-actions">
        <button class="link-btn" data-act="add-set" data-i="${i}">${ic('plus')} Serie</button>
        ${e.sets.length > 1 ? `<button class="link-btn" data-act="del-set" data-i="${i}">${ic('minus')} Serie</button>` : ''}
      </div>
    </div>`;
  } else if (e.type === 't') {
    body = `<div class="time-row ${e.done ? 'ok' : ''}">
      ${stepper(i, -1, 'dur', e.dur, e.target.dur)}
      <span class="unit">${esc(e.target.unit || 'min')}</span>
      <button class="check ${e.done ? 'on' : ''}" data-act="toggle" data-i="${i}" data-j="-1" aria-label="Hecho">${ic('check')}</button>
    </div>`;
  } else {
    body = `<button class="btn btn-block ${e.done ? 'btn-done' : 'btn-ghost'}" data-act="toggle" data-i="${i}" data-j="-1">${ic('check')} ${e.done ? 'Hecho' : 'Marcar como hecho'}</button>`;
  }

  return `<section class="card ex-card ${done ? 'done' : ''}" data-i="${i}">
    <div class="ex-head">
      <button class="ex-img" data-act="info" data-i="${i}" aria-label="Ver cómo se hace">${anim(ex, 'anim sm')}</button>
      <div class="ex-title"><h3>${esc(e.name)}</h3><div class="muted small">${esc(targetText(e))}</div></div>
      <button class="icon-btn" data-act="menu" data-i="${i}" aria-label="Opciones">${ic('more')}</button>
    </div>
    ${machChip}${lastLine}${sugChip}${body}
    <input class="note-in" data-in="note" data-i="${i}" value="${esc(e.note)}" placeholder="Nota (ej: agarre más abierto)">
  </section>`;
}

function headStats(a) {
  let done = 0, total = 0, vol = 0;
  for (const e of a.entries) {
    if (e.type === 'w' || e.type === 'r') {
      total += e.sets.length;
      for (const s of e.sets) if (s.done) { done++; if (e.type === 'w') vol += (s.w || 0) * (s.r || 0); }
    } else { total++; if (e.done) done++; }
  }
  return { done, total, vol };
}

function updateHead(a) {
  const h = headStats(a);
  const s = document.getElementById('th-sets'); if (s) s.textContent = `${h.done}/${h.total}`;
  const v = document.getElementById('th-vol'); if (v) v.textContent = `${fmtKg(h.vol)} kg`;
  const bar = document.getElementById('th-prog'); if (bar) bar.style.transform = `scaleX(${h.total ? h.done / h.total : 0})`;
}

function refreshCard(a, i) {
  const el = $v().querySelector(`.ex-card[data-i="${i}"]`);
  if (el) el.outerHTML = entryCard(a.entries[i], i, a);
  updateHead(a);
}

function refreshPlaceholders(a, i) {
  const e = a.entries[i];
  if (!e.sets.length) return;
  const last = lastFor(e, a);
  const card = $v().querySelector(`.ex-card[data-i="${i}"]`);
  if (!card) return;
  e.sets.forEach((s, j) => {
    const p = placeholder(e, j, last);
    for (const f of ['w', 'r']) {
      const inp = card.querySelector(`input[data-j="${j}"][data-f="${f}"]`);
      if (inp) inp.placeholder = p[f] == null ? '–' : fmtKg(p[f]);
    }
  });
}

function showInfo(ex) {
  openSheet({
    title: ex.name,
    html: `${anim(ex, 'anim hero')}
      ${ex.muscles?.length ? `<p class="muted small">Músculos: ${esc(ex.muscles.join(', '))}${ex.muscles2?.length ? ` · también ${esc(ex.muscles2.join(', '))}` : ''}</p>` : ''}
      ${ex.tips ? `<p>${esc(ex.tips)}</p>` : ''}
      <a class="btn btn-ghost btn-block" href="#/ejercicio/${encodeURIComponent(ex.id)}">Ver historial y récords</a>`
  });
}

export function render() {
  const a = W.getActive();
  if (!a) {
    return {
      title: 'Entrenamiento', back: '#/hoy',
      html: `<div class="card center"><div class="big-emoji">🏋️</div><h2>No hay un entrenamiento en curso</h2>
        <p class="muted">Empezá uno desde la pantalla Hoy.</p><a class="btn btn-primary btn-block" href="#/hoy">Ir a Hoy</a></div>`
    };
  }
  const h = headStats(a);
  const S = store.settings();

  const handlers = {
    val(el) {
      const i = +el.dataset.i, j = +el.dataset.j, f = el.dataset.f;
      const e = a.entries[i];
      const v = parseNum(el.value);
      if (j >= 0) e.sets[j][f] = v; else e.dur = v;
      W.saveActive();
      if (j >= 0) refreshPlaceholders(a, i);
    },
    step(el) {
      const i = +el.dataset.i, j = +el.dataset.j, f = el.dataset.f, d = +el.dataset.d;
      const e = a.entries[i];
      const inp = el.parentElement.querySelector('input');
      const cur = parseNum(inp.value) ?? parseNum(inp.placeholder) ?? 0;
      const step = f === 'w' ? S.inc : 1;
      const nv = Math.max(0, Math.round((cur + d * step) * 100) / 100);
      if (j >= 0) e.sets[j][f] = nv; else e.dur = nv;
      inp.value = fmtKg(nv);
      W.saveActive();
      if (j >= 0) refreshPlaceholders(a, i);
      vibrate(8);
    },
    toggle(el) {
      const i = +el.dataset.i, j = +el.dataset.j;
      const e = a.entries[i];
      const last = lastFor(e, a);
      let startedRest = false;
      if (j >= 0) {
        const s = e.sets[j];
        if (!s.done) {
          const p = placeholder(e, j, last);
          if (e.type === 'w' && s.w == null) s.w = p.w;
          if (s.r == null) s.r = p.r;
          if (e.type === 'w' && s.w == null) { toast('Cargá el peso de la serie'); focusInput(i, j, 'w'); return; }
          if (s.r == null) { toast('Cargá las repeticiones'); focusInput(i, j, 'r'); return; }
          s.done = true;
          vibrate(30);
          startedRest = true;
        } else s.done = false;
      } else if (e.type === 't') {
        if (!e.done) {
          if (e.dur == null) e.dur = e.target.dur ?? null;
          if (e.dur == null) { toast('Cargá el tiempo'); return; }
          e.done = true; vibrate(30);
        } else e.done = false;
      } else { e.done = !e.done; if (e.done) vibrate(30); }
      W.saveActive();
      refreshCard(a, i);
      if (startedRest) W.startRest(e.target.rest || S.rest);
      if (isDone(e)) {
        const next = $v().querySelector(`.ex-card[data-i="${i + 1}"]`);
        if (next) setTimeout(() => next.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
        else if (a.entries.every(isDone)) toast('¡Terminaste todos los ejercicios! 🎉 Tocá "Terminar".', 3500);
      }
    },
    'add-set'(el) {
      const i = +el.dataset.i;
      a.entries[i].sets.push({ w: null, r: null, done: false });
      W.saveActive(); refreshCard(a, i);
    },
    'del-set'(el) {
      const i = +el.dataset.i;
      if (a.entries[i].sets.length > 1) a.entries[i].sets.pop();
      W.saveActive(); refreshCard(a, i);
    },
    'apply-sug'(el) {
      const i = +el.dataset.i, inc = +el.dataset.inc;
      const e = a.entries[i];
      const ls = stats.lastEntry(e.exId, a.start, stats.machineOf(e))?.entry.sets || [];
      e.sets.forEach((s, j) => {
        const base = ls[j] || ls[ls.length - 1];
        if (!s.done && base) s.w = Math.round(((base.w || 0) + inc) * 100) / 100;
      });
      W.saveActive(); refreshCard(a, i);
      toast(`Sumé ${fmtKg(inc)} kg a cada serie 💪`);
    },
    hist(el) { const e = a.entries[+el.dataset.i]; showHistory(e.exId, a.start, stats.machineOf(e)); },
    mach(el) {
      const i = +el.dataset.i;
      const e = a.entries[i];
      machineSheet(e.exId, e.machine, m => { e.machine = m; W.saveActive(); refreshCard(a, i); });
    },
    note(el) { a.entries[+el.dataset.i].note = el.value; W.saveActive(); },
    notes(el) { a.notes = el.value; W.saveActive(); },
    info(el) { showInfo(getEx(a.entries[+el.dataset.i].exId)); },
    menu(el) {
      const i = +el.dataset.i;
      const e = a.entries[i];
      const workW = Math.max(0, ...e.sets.map(s => s.w || 0)) || (lastFor(e, a)?.entry.sets || []).reduce((m, s) => Math.max(m, s.w || 0), 0);
      const sh = openSheet({
        title: e.name,
        html: `<div class="menu">
          ${e.type === 'w' || e.type === 'r' ? `<button data-act="m-ai">${ic('spark')} ¿Qué peso pongo hoy? (IA)</button>` : ''}
          <button data-act="m-info">${ic('info')} Cómo se hace</button>
          ${e.type === 'w' ? `<button data-act="m-warm">${ic('flame')} Series de calentamiento</button>
          <button data-act="m-plates">${ic('calc')} Calculadora de discos</button>` : ''}
          <button data-act="m-swap">${ic('swap')} Cambiar por otro ejercicio</button>
          ${i > 0 ? `<button data-act="m-up">${ic('up')} Mover arriba</button>` : ''}
          ${i < a.entries.length - 1 ? `<button data-act="m-down">${ic('down')} Mover abajo</button>` : ''}
          <button class="danger" data-act="m-del">${ic('trash')} Quitar de este entrenamiento</button>
        </div>`,
        handlers: {
          'm-ai': () => { sh.close(); adviseExercise(e.exId, e.target, e.sets, stats.machineOf(e)); },
          'm-info': () => { sh.close(); showInfo(getEx(e.exId)); },
          'm-warm': () => { sh.close(); warmupSheet(workW); },
          'm-plates': () => { sh.close(); plateCalc(workW); },
          'm-swap': () => {
            sh.close();
            openPicker(id => {
              const ne = W.makeEntry({ exId: id, sets: e.sets.length || 3, reps: e.target.reps, rest: e.target.rest, dur: e.target.dur });
              a.entries[i] = ne; W.saveActive(); rerender();
            }, { title: 'Cambiar ejercicio' });
          },
          'm-up': () => { sh.close(); [a.entries[i - 1], a.entries[i]] = [a.entries[i], a.entries[i - 1]]; W.saveActive(); rerender(); },
          'm-down': () => { sh.close(); [a.entries[i + 1], a.entries[i]] = [a.entries[i], a.entries[i + 1]]; W.saveActive(); rerender(); },
          'm-del': () => { sh.close(); a.entries.splice(i, 1); W.saveActive(); rerender(); }
        }
      });
    },
    'add-ex'() {
      openPicker(id => {
        W.addExercise(id); rerender();
        setTimeout(() => { const c = $v().querySelectorAll('.ex-card'); c[c.length - 1]?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 100);
      });
    },
    async finish() {
      const hs = headStats(a);
      if (!hs.done) {
        const ok = await confirmDialog('No marcaste ninguna serie como hecha. ¿Querés descartar este entrenamiento?', { ok: 'Descartar', danger: true });
        if (ok) { W.discardWorkout(); nav('#/hoy'); }
        return;
      }
      const msg = hs.done < hs.total ? `Hiciste ${hs.done} de ${hs.total} series. Se guardan solo las marcadas como hechas.` : 'Se va a guardar en tu historial.';
      const ok = await confirmDialog(msg, { ok: 'Terminar y guardar', title: '¿Terminar entrenamiento?' });
      if (!ok) return;
      const s = W.finishWorkout();
      nav('#/sesion/' + s.id + '/nuevo');
    },
    async discard() {
      const ok = await confirmDialog('Se pierde todo lo anotado en este entrenamiento.', { ok: 'Descartar', danger: true, title: '¿Descartar entrenamiento?' });
      if (ok) { W.discardWorkout(); nav('#/hoy'); }
    }
  };

  return {
    title: a.routineName,
    back: '#/hoy',
    tab: 'hoy',
    actions: `<button class="btn btn-sm btn-primary" data-act="finish">Terminar</button>`,
    html: `
      ${a.deload ? `<div class="card deload-banner">${ic('battery')} <div><b>Semana de descarga</b><small>${a.deload.setsPct ? `−${a.deload.setsPct}% series` : 'mismas series'} · ${a.deload.weightPct ? `−${a.deload.weightPct}% peso` : 'mismo peso'}. Los pesos sugeridos ya están bajados.</small></div></div>` : ''}
      <div class="card train-head" style="--rc:${esc(a.color || 'var(--accent)')}">
        <div><small>Tiempo</small><b data-elapsed>00:00</b></div>
        <div><small>Series</small><b id="th-sets">${h.done}/${h.total}</b></div>
        <div><small>Volumen</small><b id="th-vol">${fmtKg(h.vol)} kg</b></div>
        <div class="th-bar"><div id="th-prog" style="transform:scaleX(${h.total ? h.done / h.total : 0})"></div></div>
      </div>
      ${a.entries.length ? a.entries.map((e, i) => entryCard(e, i, a)).join('') : '<div class="empty">Agregá ejercicios para empezar.</div>'}
      <button class="btn btn-ghost btn-block" data-act="add-ex">${ic('plus')} Agregar ejercicio</button>
      <label class="lbl mt">Notas del entrenamiento</label>
      <textarea class="input" rows="3" data-in="notes" placeholder="¿Cómo te sentiste hoy?">${esc(a.notes)}</textarea>
      <button class="btn btn-primary btn-block mt" data-act="finish">${ic('check')} Terminar entrenamiento</button>
      <button class="btn btn-text danger btn-block" data-act="discard">Descartar entrenamiento</button>
    `,
    handlers
  };
}

function focusInput(i, j, f) {
  const inp = $v().querySelector(`.ex-card[data-i="${i}"] input[data-j="${j}"][data-f="${f}"]`);
  if (inp) inp.focus();
}
