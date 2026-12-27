// Historial: calendario de entrenamientos y detalle de cada sesión.
import * as store from '../store.js';
import * as stats from '../stats.js';
import { getEx, thumb } from '../catalog.js';
import { nav, rerender } from '../router.js';
import { ic, esc, fmtKg, fmtDate, fmtDur, MONTHS, DAYS_LETTER, WEEK_ORDER, openSheet, confirmDialog, toast, parseNum } from '../ui.js';
import { openPicker } from './picker.js';
import { wantsMachine, machineSheet } from './machine.js';
import * as DL from '../deload.js';
import { closedOn } from '../closed.js';
import * as C from '../coach.js';
import { aiReady, mdToHtml } from '../ai.js';
import { askCoach } from './coach.js';

// Activar una semana de descarga a mano: elegís cuándo, y los porcentajes te los propone el coach.
function deloadSheet() {
  const t = DL.todayKey(), nm = DL.nextMonday(t);
  const s = openSheet({
    title: 'Semana de descarga',
    html: `<p class="muted small">Una semana más liviana para recuperar: menos series y menos peso. ${aiReady() ? 'El coach mira cómo venís y te propone cuánto bajar; vos confirmás con "Aplicar".' : ''}</p>
      <label class="lbl">Empieza</label>
      <div class="chips"><button class="chip on" data-act="when" data-v="${t}">Hoy</button><button class="chip" data-act="when" data-v="${nm}">El lunes ${esc(nm.split('-').reverse().slice(0, 2).join('/'))}</button></div>
      <input class="input mt-s" type="date" id="dl-start" value="${t}" min="${t}">
      <label class="lbl">Días</label>
      <input class="input" id="dl-days" inputmode="numeric" value="7">
      ${aiReady() ? `<button class="btn btn-primary btn-block mt" data-act="ask">${ic('spark')} Que el coach arme los porcentajes</button>` : ''}
      <details class="mt"><summary class="muted small">Ponerlos yo</summary>
        <div class="grid2 mt-s"><div><label class="lbl">Menos series (%)</label><input class="input" id="dl-s" inputmode="numeric" placeholder="ej. 40"></div>
        <div><label class="lbl">Menos peso (%)</label><input class="input" id="dl-w" inputmode="numeric" placeholder="ej. 10"></div></div>
        <button class="btn btn-ghost btn-block mt-s" data-act="manual">Activar</button></details>`,
    handlers: {
      when: el => { s.el.querySelectorAll('[data-act="when"]').forEach(b => b.classList.toggle('on', b === el)); s.el.querySelector('#dl-start').value = el.dataset.v; },
      ask: () => {
        const st = s.el.querySelector('#dl-start').value || t;
        const n = Math.max(3, Math.min(14, parseInt(s.el.querySelector('#dl-days').value, 10) || 7));
        s.close();
        askCoach(`Quiero hacer una semana de descarga desde el ${st} por ${n} días. Mirá cómo vengo y proponeme cuánto bajar las series y el peso (acción "descarga").`);
      },
      manual: () => {
        const sp = parseNum(s.el.querySelector('#dl-s').value), wp = parseNum(s.el.querySelector('#dl-w').value);
        if (sp == null && wp == null) { toast('Poné al menos un porcentaje'); return; }
        DL.create({ start: s.el.querySelector('#dl-start').value || t, days: parseInt(s.el.querySelector('#dl-days').value, 10) || 7, setsPct: sp || 0, weightPct: wp || 0, by: 'manual' });
        s.close(); rerender(); toast('Semana de descarga activada');
      }
    }
  });
}

// Dónde va un ejercicio agregado después: respeta el orden de la rutina si se puede.
function insertIndex(s, exId) {
  const r = s.routineId ? store.get(s.routineId) : null;
  const order = r ? (r.items || []).map(it => it.exId) : [];
  const k = order.indexOf(exId);
  if (k < 0) return s.entries.length;
  const i = s.entries.findIndex(e => order.indexOf(e.exId) > k);
  return i < 0 ? s.entries.length : i;
}
function routineItem(s, exId) {
  const r = s.routineId ? store.get(s.routineId) : null;
  return r ? (r.items || []).find(it => it.exId === exId) : null;
}

let ym = null; // { y, m }
C.onUpdate(() => { if (/^#\/sesion\/.+\/nuevo$/.test(location.hash)) rerender(); });

export function renderList() {
  const now = new Date();
  if (!ym) ym = { y: now.getFullYear(), m: now.getMonth() };
  const all = stats.sessions();
  const byDate = new Map();
  for (const s of all) { if (!byDate.has(s.date)) byDate.set(s.date, []); byDate.get(s.date).push(s); }

  const first = new Date(ym.y, ym.m, 1);
  const daysIn = new Date(ym.y, ym.m + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const todayKey = stats.dateKey(Date.now());
  let cells = '';
  for (let i = 0; i < offset; i++) cells += '<div class="cd empty"></div>';
  const deloads = DL.all();
  const closedDays = [];
  for (let d = 1; d <= daysIn; d++) {
    const key = `${ym.y}-${String(ym.m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const ss = byDate.get(key) || [];
    const dl = deloads.some(x => DL.covers(x, key)) || ss.some(x => x.deload);
    const cl = closedOn(key);
    if (cl) closedDays.push(`${d} de ${MONTHS[ym.m]}: cerrado por ${cl.name}`);
    cells += `<button class="cd ${ss.length ? 'has' : ''} ${cl ? 'closed' : ''} ${dl ? 'dl' : ''} ${key === todayKey ? 'today' : ''}" ${ss.length ? `data-act="day" data-key="${key}" style="--dc:${esc(ss[0].color || 'var(--accent)')}"` : 'disabled'}>${d}</button>`;
  }
  const monthSessions = all.filter(s => { const d = new Date(s.start); return d.getFullYear() === ym.y && d.getMonth() === ym.m; });
  const monthVol = monthSessions.reduce((v, s) => v + stats.volume(s), 0);

  return {
    title: 'Historial',
    html: `
      <div class="stats3">
        <div class="stat"><small>Este mes</small><b>${monthSessions.length}</b></div>
        <div class="stat"><small>Racha</small><b>${stats.weekStreak()} sem</b></div>
        <div class="stat"><small>Total</small><b>${all.length}</b></div>
      </div>
      <div class="card">
        <div class="cal-head">
          <button class="icon-btn" data-act="prev" aria-label="Mes anterior">${ic('back')}</button>
          <b>${MONTHS[ym.m][0].toUpperCase() + MONTHS[ym.m].slice(1)} ${ym.y}</b>
          <button class="icon-btn" data-act="next" aria-label="Mes siguiente">${ic('right')}</button>
        </div>
        <div class="cal">${WEEK_ORDER.map(d => `<div class="cw">${DAYS_LETTER[d]}</div>`).join('')}${cells}</div>
        ${deloads.length ? `<div class="cal-legend"><span><i class="lg-has"></i> Entrenaste</span><span><i class="lg-dl"></i> Descarga</span></div>` : ''}
        ${closedDays.map(t => `<div class="closed-note">${esc(t)}</div>`).join('')}
        ${monthSessions.length ? `<p class="muted small center">${fmtKg(monthVol)} kg levantados este mes</p>` : ''}
      </div>
      ${(() => {
        const cur = DL.on() || DL.next();
        return cur ? `<div class="card deload-banner">${ic('battery')}<div><b>${DL.on() ? 'Semana de descarga' : 'Descarga programada'}</b>
          <small>${esc(DL.rangeText(cur))} · ${esc(DL.pctText(cur))} · ${cur.by === 'coach' ? 'la propuso el coach' : 'la activaste vos'}</small>
          ${cur.reason ? `<small>${esc(cur.reason)}</small>` : ''}</div>
          <button class="icon-btn sm" data-act="dl-cancel" data-id="${esc(cur.id)}" aria-label="Cancelar descarga">${ic('x')}</button></div>`
          : `<button class="btn btn-ghost btn-block" data-act="dl-new">${ic('battery')} Activar semana de descarga</button>`;
      })()}
      ${monthSessions.map(s => `<button class="card sess-row" data-act="open" data-id="${esc(s.id)}" id="s-${esc(s.date)}" style="--rc:${esc(s.color || 'var(--accent)')}">
        <div class="rr-bar"></div>
        <div class="lr-main"><b>${esc(s.routineName)}</b><small>${fmtDate(s.start)} · ${fmtDur(s.end - s.start)} · ${s.entries.length} ejercicios${stats.volume(s) ? ` · ${fmtKg(stats.volume(s))} kg` : ''}</small></div>
        ${ic('right', 'chev')}</button>`).join('') || '<div class="empty">No hay entrenamientos en este mes.</div>'}
    `,
    handlers: {
      'dl-new': () => deloadSheet(),
      'dl-cancel': async el => {
        if (await confirmDialog('Se cancela la semana de descarga. Los entrenamientos que ya hiciste quedan como están.', { ok: 'Cancelar descarga', danger: true, title: '¿Cancelar la descarga?' })) {
          DL.cancel(el.dataset.id); rerender();
        }
      },
      prev: () => { ym.m--; if (ym.m < 0) { ym.m = 11; ym.y--; } rerender(); },
      next: () => { ym.m++; if (ym.m > 11) { ym.m = 0; ym.y++; } rerender(); },
      day: el => {
        const list = byDate.get(el.dataset.key) || [];
        if (list.length === 1) nav('#/sesion/' + list[0].id);
        else document.getElementById('s-' + el.dataset.key)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      },
      open: el => nav('#/sesion/' + el.dataset.id)
    }
  };
}

export function renderDetail(id, flag) {
  const s = store.get(id);
  if (!s) return { title: 'Entrenamiento', back: '#/historial', html: '<div class="empty">Este entrenamiento no existe.</div>' };
  const isNew = flag === 'nuevo';
  const prs = stats.prsForSession(s);
  const prIds = new Set(prs.map(p => p.exId));
  const vol = stats.volume(s);

  const entries = s.entries.map((e, i) => {
    const ex = getEx(e.exId);
    let body = '';
    if (e.sets) {
      const best = stats.entryBest(e).bestSet;
      body = `<div class="sets-view">${e.sets.map((st, j) => `<button class="sv-row" data-act="edit-set" data-i="${i}" data-j="${j}">
        <span class="set-n">${j + 1}</span>
        <span>${e.type === 'w' ? `<b>${fmtKg(st.w)}</b> kg × <b>${esc(st.r)}</b>` : `<b>${esc(st.r)}</b> reps`}</span>
        ${st === best && prIds.has(e.exId) ? `<span class="pr">${ic('trophy')} PR</span>` : ''}
      </button>`).join('')}</div>
      <button class="btn btn-text btn-block" data-act="add-set" data-i="${i}">${ic('plus')} Agregar serie</button>`;
    } else if (e.type === 't') body = `<button class="sv-row" data-act="edit-dur" data-i="${i}"><span><b>${fmtKg(e.dur)}</b> ${esc(e.unit || 'min')}</span></button>`;
    else body = `<button class="sv-row" data-act="edit-dur" data-i="${i}"><span class="muted">Hecho ✓</span></button>`;
    return `<div class="card">
      <div class="ex-head">${thumb(ex, 'thumb sm')}<a class="ex-title" href="#/ejercicio/${encodeURIComponent(e.exId)}"><h3>${esc(e.name)}</h3></a>
        <button class="icon-btn" data-act="swap" data-i="${i}" aria-label="Cambiar por otro ejercicio">${ic('swap')}</button></div>
      ${(e.type === 'w' || e.type === 'r') && wantsMachine(e.exId, e.machine) ? `<button class="mach ${e.machine ? 'set' : ''}" data-act="mach" data-i="${i}">📍 ${esc(e.machine || '¿En qué máquina fue?')}</button>` : ''}
      ${body}${e.note ? `<p class="note">📝 ${esc(e.note)}</p>` : ''}
    </div>`;
  }).join('');

  return {
    title: isNew ? 'Resumen' : fmtDate(s.start, true),
    back: isNew ? '#/hoy' : '#/historial',
    html: `
      ${isNew ? `<div class="card celebrate"><div class="big-emoji">🎉</div><h2>¡Entrenamiento terminado!</h2><p class="muted">Buen trabajo. Quedó guardado en tu historial.</p></div>` : ''}
      <h1 class="sess-title">${esc(s.routineName)}</h1>
      ${s.deload ? `<span class="pill dl-pill">${ic('battery')} Semana de descarga</span>` : ''}
      <p class="muted">${fmtDate(s.start, true)} · ${new Date(s.start).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</p>
      <div class="stats3">
        <div class="stat"><small>Duración</small><b>${fmtDur(s.end - s.start)}</b></div>
        <div class="stat"><small>Volumen</small><b>${fmtKg(vol)} kg</b></div>
        <div class="stat"><small>Series</small><b>${stats.setCount(s)}</b></div>
      </div>
      ${(() => {
        const p = C.postFor(s.id);
        if (p) return `<div class="bub coach"><small class="muted">${ic('spark')} Tu coach:</small>${mdToHtml(p.text)}</div>`;
        if (isNew && aiReady() && C.postBusy(s.id)) return `<div class="bub coach wait"><span class="dots"><i></i><i></i><i></i></span> Tu coach está mirando cómo te fue…</div>`;
        return '';
      })()}
      ${prs.length ? `<div class="card prs"><h3>${ic('trophy')} Récords nuevos</h3>${prs.map(p => `<div class="pr-row"><b>${esc(p.name)}</b><span>${esc(p.text)}</span></div>`).join('')}</div>` : ''}
      ${entries || '<div class="empty">Sin ejercicios registrados.</div>'}
      ${s.notes ? `<div class="card"><h3>Notas</h3><p>${esc(s.notes)}</p></div>` : ''}
      <button class="btn btn-ghost btn-block" data-act="add-ex">${ic('plus')} Agregar ejercicio que me olvidé</button>
      <p class="muted small center">Tocá una serie para corregirla.</p>
      <button class="btn btn-text danger btn-block" data-act="del">${ic('trash')} Eliminar entrenamiento</button>
    `,
    after: () => { if (isNew) C.afterWorkout(s); },
    handlers: {
      'edit-set': el => {
        const e = s.entries[+el.dataset.i];
        const st = e.sets[+el.dataset.j];
        const sh = openSheet({
          title: `${e.name} · serie ${+el.dataset.j + 1}`,
          html: `<div class="grid2">
            ${e.type === 'w' ? `<div><label class="lbl">Peso (kg)</label><input class="input big-in" id="es-w" inputmode="decimal" value="${fmtKg(st.w)}"></div>` : ''}
            <div><label class="lbl">Reps</label><input class="input big-in" id="es-r" inputmode="numeric" value="${esc(st.r ?? '')}"></div></div>
            <div class="btn-row"><button class="btn btn-ghost danger" data-act="rm">${ic('trash')} Borrar serie</button>
            <button class="btn btn-primary" data-act="ok">Guardar</button></div>`,
          handlers: {
            ok: () => {
              if (e.type === 'w') st.w = parseNum(sh.el.querySelector('#es-w').value) ?? st.w;
              st.r = parseNum(sh.el.querySelector('#es-r').value) ?? st.r;
              store.put('session', s); sh.close(); rerender(); toast('Serie corregida');
            },
            rm: () => {
              e.sets.splice(+el.dataset.j, 1);
              if (!e.sets.length) s.entries.splice(+el.dataset.i, 1);
              store.put('session', s); sh.close(); rerender();
            }
          }
        });
      },
      mach: el => {
        const e = s.entries[+el.dataset.i];
        machineSheet(e.exId, e.machine, m => {
          if (m) e.machine = m; else delete e.machine;
          store.put('session', s); rerender();
        });
      },
      // Me equivoqué de ejercicio al anotar: se cambia por otro y se conservan las series.
      swap: el => {
        const i = +el.dataset.i;
        const e = s.entries[i];
        openPicker(exId => {
          if (exId === e.exId) return;
          const ex = getEx(exId);
          const t = ex.type || 'w';
          const old = e.name;
          const hasSets = t === 'w' || t === 'r';
          const ne = { exId, name: ex.name, type: t, note: e.note || '' };
          if (hasSets) {
            const src = e.sets && e.sets.length ? e.sets : [{ w: 0, r: 0 }];
            ne.sets = src.map(st => (t === 'w' ? { w: st.w ?? 0, r: st.r ?? 0 } : { r: st.r ?? 0 }));
          } else if (t === 't') { ne.dur = e.type === 't' ? e.dur : 0; ne.unit = ex.unit || 'min'; }
          s.entries[i] = ne; // la máquina no se copia: era del otro ejercicio
          store.put('session', s); rerender();
          toast(`${old} → ${ex.name} ✅`, 3000);
        }, { title: 'Cambiar por…' });
      },
      'add-set': el => {
        const e = s.entries[+el.dataset.i];
        const last = e.sets[e.sets.length - 1] || {};
        e.sets.push(e.type === 'w' ? { w: last.w ?? 0, r: last.r ?? 0 } : { r: last.r ?? 0 });
        store.put('session', s); rerender();
        toast('Serie agregada: tocala para corregirla');
      },
      'edit-dur': el => {
        const i = +el.dataset.i;
        const e = s.entries[i];
        const sh = openSheet({
          title: e.name,
          html: `${e.type === 't' ? `<label class="lbl">Duración (${esc(e.unit || 'min')})</label>
            <input class="input big-in" id="ed-d" inputmode="decimal" value="${fmtKg(e.dur)}">` : '<p class="muted">Marcado como hecho.</p>'}
            <div class="btn-row"><button class="btn btn-ghost danger" data-act="rm">${ic('trash')} Quitar</button>
            ${e.type === 't' ? `<button class="btn btn-primary" data-act="ok">Guardar</button>` : ''}</div>`,
          handlers: {
            ok: () => { e.dur = parseNum(sh.el.querySelector('#ed-d').value) ?? e.dur; store.put('session', s); sh.close(); rerender(); toast('Guardado'); },
            rm: () => { s.entries.splice(i, 1); store.put('session', s); sh.close(); rerender(); }
          }
        });
      },
      'add-ex': () => openPicker(exId => {
        const ex = getEx(exId);
        const t = ex.type || 'w';
        const it = routineItem(s, exId);
        const sh = openSheet({
          title: ex.name,
          html: (t === 't' ? `<label class="lbl">¿Cuánto hiciste? (${esc(ex.unit || 'min')})</label>
              <input class="input big-in" id="ae-d" inputmode="decimal" value="${esc(it?.dur ?? (ex.unit === 'seg' ? 60 : 10))}">`
            : t === 'w' || t === 'r' ? `<p class="muted small">Cargá la primera serie. Después podés sumar más con "Agregar serie".</p>
              <div class="grid2">${t === 'w' ? `<div><label class="lbl">Peso (kg)</label><input class="input big-in" id="ae-w" inputmode="decimal" placeholder="0"></div>` : ''}
              <div><label class="lbl">Reps</label><input class="input big-in" id="ae-r" inputmode="numeric" placeholder="0"></div></div>`
            : '<p class="muted">Se agrega como hecho.</p>'
          ) + `<button class="btn btn-primary btn-block mt" data-act="ok">Agregar</button>`,
          handlers: {
            ok: () => {
              const entry = { exId, name: ex.name, type: t, note: '' };
              if (t === 't') { entry.dur = parseNum(sh.el.querySelector('#ae-d').value) || 0; entry.unit = ex.unit || 'min'; }
              else if (t === 'w' || t === 'r') {
                const r = parseNum(sh.el.querySelector('#ae-r').value) || 0;
                entry.sets = [t === 'w' ? { w: parseNum(sh.el.querySelector('#ae-w').value) || 0, r } : { r }];
              }
              s.entries.splice(insertIndex(s, exId), 0, entry);
              store.put('session', s); sh.close(); rerender(); toast(`${ex.name} agregado ✅`);
            }
          }
        });
      }, { title: 'Agregar al entrenamiento' }),
      del: async () => {
        if (await confirmDialog('Se borra este entrenamiento del historial. No se puede deshacer.', { ok: 'Eliminar', danger: true })) {
          store.remove(s.id); nav('#/historial');
        }
      }
    }
  };
}
