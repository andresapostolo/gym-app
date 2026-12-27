// Pantalla "Hoy": la rutina que te toca, entrenamiento en curso y resumen de la semana.
import * as store from '../store.js';
import * as stats from '../stats.js';
import * as W from '../workout.js';
import { getEx, thumb } from '../catalog.js';
import { nav } from '../router.js';
import { authState } from './auth.js';
import { ic, esc, DAYS_LONG, DAYS_LETTER, MONTHS, WEEK_ORDER, confirmDialog, fmtDur, fmtKg } from '../ui.js';
import * as C from '../coach.js';
import * as DL from '../deload.js';
import { closedOn } from '../closed.js';
import { aiReady, mdToHtml } from '../ai.js';
import { actionCard, actionHandlers, askCoach } from './coach.js';

// Mensajes del coach para hoy (no es un chat: son consejos del día)
function coachToday() {
  const s = C.state();
  const dl = DL.on(), nx = DL.next();
  let html = '';
  if (dl) html += `<div class="card deload-banner">${ic('battery')}<div><b>Semana de descarga</b><small>${esc(DL.rangeText(dl))} · ${esc(DL.pctText(dl))}</small></div></div>`;
  else if (nx) html += `<div class="card deload-banner soft">${ic('battery')}<div><b>Descarga programada</b><small>${esc(DL.rangeText(nx))} · ${esc(DL.pctText(nx))}</small></div></div>`;
  if (!aiReady()) return html;
  const doc = C.dayDoc();
  let body = '';
  if (doc) {
    body += (doc.msgs || []).map(m => `<div class="bub coach">${mdToHtml(m.text)}</div>`).join('');
    body += (doc.actions || []).map((a, i) => actionCard('coachday', doc.id, i, a)).join('');
    body += (doc.post || []).map(p => `<div class="bub coach"><small class="muted">Sobre ${esc(p.name)}:</small>${mdToHtml(p.text)}</div>`).join('');
  }
  if (s.dayBusy) body += `<div class="bub coach wait"><span class="dots"><i></i><i></i><i></i></span> Tu coach está mirando cómo venís…</div>`;
  else if (!doc && s.dayError) body += `<div class="chat-err">${esc(s.dayError)} <button class="link-btn" data-act="coach-retry">Reintentar</button></div>`;
  if (!body) return html;
  return html + `<div class="coach-day">
    <div class="card-title"><h3>${ic('spark')} Tu coach para hoy</h3>${doc && !s.dayBusy ? `<button class="icon-btn sm" data-act="coach-retry" aria-label="Pedir mensajes nuevos">${ic('sync')}</button>` : ''}</div>
    ${body}
    <button class="btn btn-text btn-block" data-act="coach-talk">${ic('chat')} Hablar con el coach</button></div>`;
}
store.onChange(src => {
  if (src === 'status' && store.cloud.status === 'ok' && /^#?\/?(hoy)?$/.test(location.hash)) C.ensureToday();
});
C.onUpdate(() => {
  const el = document.getElementById('coach-today');
  if (el && location.hash.replace(/^#\/?/, '').split('/')[0] in { '': 1, hoy: 1 }) el.innerHTML = coachToday();
});

export const sortedRoutines = () => store.all('routine').sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));

export function estMinutes(r) {
  let s = 0;
  for (const it of r.items || []) {
    const t = getEx(it.exId).type;
    if (t === 't') s += (+it.dur || 10) * (getEx(it.exId).unit === 'seg' ? 1 : 60);
    else if (t === 'c') s += 300;
    else s += (+it.sets || 3) * (40 + (+it.rest || 60));
  }
  return Math.round(s / 60);
}

export function itemSummary(it) {
  const ex = getEx(it.exId);
  if (ex.type === 't') return `${it.dur || '–'} ${ex.unit || 'min'}`;
  if (ex.type === 'c') return 'Completar';
  return `${it.sets} × ${it.reps || '–'}`;
}

export function routineCard(r, { big = false } = {}) {
  const items = r.items || [];
  return `<div class="card routine-card ${big ? 'big' : ''}" style="--rc:${esc(r.color || 'var(--accent)')}">
    <div class="rc-head">
      <div><h2>${esc(r.name)}</h2><div class="muted small">${items.length} ejercicios · ~${estMinutes(r)} min</div></div>
    </div>
    ${big ? `<ul class="rc-list">${items.map(it => {
      const ex = getEx(it.exId);
      return `<li>${thumb(ex, 'thumb xs')}<span>${esc(ex.name)}</span><small>${esc(itemSummary(it))}</small></li>`;
    }).join('')}</ul>` : ''}
    <button class="btn btn-primary btn-block" data-act="start" data-id="${esc(r.id)}">${ic('play')} Empezar entrenamiento</button>
  </div>`;
}

export async function startRoutine(r) {
  if (W.getActive()) {
    const ok = await confirmDialog('Ya tenés un entrenamiento en curso. Si empezás otro, el actual se descarta.', { ok: 'Empezar otro', danger: true });
    if (!ok) return;
    W.discardWorkout();
  }
  W.startWorkout(r);
  nav('#/entreno');
}

export function render() {
  const now = new Date();
  const dow = now.getDay();
  const act = W.getActive();
  const all = sortedRoutines();
  const closed = closedOn(stats.dateKey(Date.now()));
  const todays = closed ? [] : all.filter(r => (r.days || []).includes(dow));
  const others = all.filter(r => !todays.includes(r));
  const todayKey = stats.dateKey(Date.now());
  const sess = stats.sessions();
  const doneToday = sess.filter(s => s.date === todayKey);

  // semana actual
  const ws = stats.weekStart(Date.now());
  const weekClosed = [];
  const weekDays = WEEK_ORDER.map((d, i) => {
    const ts = ws + i * 86400000;
    const key = stats.dateKey(ts + 3600000 * 3);
    const s = sess.find(x => x.date === key);
    const isToday = key === todayKey;
    const cl = closedOn(key);
    if (cl) weekClosed.push(`${DAYS_LONG[d]} ${new Date(ts + 3600000 * 3).getDate()}: cerrado por ${cl.name}`);
    return `<div class="wd ${s ? 'done' : ''} ${cl ? 'closed' : ''} ${isToday ? 'today' : ''}" ${s ? `style="--dc:${esc(s.color || 'var(--accent)')}"` : ''}>
      <span>${DAYS_LETTER[d]}</span><b>${new Date(ts + 3600000 * 3).getDate()}</b></div>`;
  }).join('');
  const weekCount = sess.filter(s => s.start >= ws).length;
  const streak = stats.weekStreak();

  const banner = (store.cloud.sb && !store.cloud.user && store.knownUserId())
    ? `<button class="card banner warn" data-act="login">${ic('cloud')} Tu sesión se cerró. Tocá para iniciar sesión y sincronizar.</button>` : '';

  let main = '';
  if (act) {
    const done = act.entries.reduce((n, e) => n + (e.sets.length ? e.sets.filter(s => s.done).length : (e.done ? 1 : 0)), 0);
    main += `<div class="card live-card" data-act="resume">
      <div class="live-dot"></div>
      <div class="lc-main"><small>Entrenamiento en curso</small><h2>${esc(act.routineName)}</h2>
      <div class="muted small"><span data-elapsed>00:00</span> · ${done} series hechas</div></div>
      <button class="btn btn-primary" data-act="resume">Continuar</button>
    </div>`;
  }
  if (doneToday.length) {
    main += doneToday.map(s => `<button class="card done-card" data-act="session" data-id="${esc(s.id)}">
      <span class="ok-badge">${ic('check')}</span>
      <div><b>Ya entrenaste hoy: ${esc(s.routineName)}</b><div class="muted small">${fmtDur(s.end - s.start)} · ${fmtKg(stats.volume(s))} kg de volumen</div></div>${ic('right')}</button>`).join('');
  }
  if (todays.length) {
    main += todays.map(r => routineCard(r)).join('');
  } else if (closed) {
    main += `<div class="card rest-day closed-day"><div class="big-emoji">${closed.emoji}</div><h2>Cerrado por ${esc(closed.name)}</h2>
      <p class="muted">Hoy el gimnasio no abre. Aprovechá para descansar.</p></div>`;
  } else {
    main += `<div class="card rest-day"><div class="big-emoji">😴</div><h2>Día de descanso</h2>
      <p class="muted">Hoy no tenés rutina asignada. Recuperar también es entrenar.</p></div>`;
  }

  const otherHtml = (todays.length ? others : all).map(r => `<div class="row-card">
      <span class="dot" style="background:${esc(r.color || 'var(--accent)')}"></span>
      <div class="lr-main"><b>${esc(r.name)}</b><small>${(r.days || []).length ? r.days.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => DAYS_LONG[d].slice(0, 3)).join(' · ') : 'Sin día asignado'}</small></div>
      <button class="icon-btn filled" data-act="start" data-id="${esc(r.id)}" aria-label="Empezar">${ic('play')}</button>
    </div>`).join('');

  return {
    title: 'Hoy',
    html: `
      ${banner}
      <div class="hello">
        <div class="muted">${DAYS_LONG[dow]} ${now.getDate()} de ${MONTHS[now.getMonth()]}</div>
        <h1>${todays.length ? (todays.length === 1 ? `Hoy toca ${esc(todays[0].name)}` : 'Hoy toca') : closed ? 'Gimnasio cerrado' : 'Hoy descansás'}</h1>
      </div>
      ${main}
      <div id="coach-today">${coachToday()}</div>
      <div class="card">
        <div class="card-title"><h3>Esta semana</h3><span class="pill">${ic('flame')} ${streak} ${streak === 1 ? 'semana seguida' : 'semanas seguidas'}</span></div>
        <div class="week">${weekDays}</div>
        <div class="muted small center">${weekCount} ${weekCount === 1 ? 'entrenamiento' : 'entrenamientos'} esta semana</div>
        ${weekClosed.map(t => `<div class="closed-note">${esc(t)}</div>`).join('')}
      </div>
      <h3 class="section">${todays.length ? 'Otras rutinas' : '¿Querés entrenar igual?'}</h3>
      ${otherHtml || '<div class="empty small">No tenés rutinas. Creá una en la pestaña Rutinas.</div>'}
      <button class="btn btn-ghost btn-block mt" data-act="free">${ic('plus')} Entrenamiento libre</button>
    `,
    after: () => { C.ensureToday(); },
    handlers: {
      ...actionHandlers,
      'coach-talk': () => nav('#/coach'),
      'coach-retry': () => C.ensureToday({ force: true }),
      start: el => { const r = store.get(el.dataset.id); if (r) startRoutine(r); },
      resume: () => nav('#/entreno'),
      free: () => startRoutine(null),
      session: el => nav('#/sesion/' + el.dataset.id),
      login: () => { authState.force = true; nav('#/hoy'); }
    }
  };
}
