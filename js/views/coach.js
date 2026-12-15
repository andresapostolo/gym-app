// Pestaña "Coach": una sola charla continua con tu coach IA, su memoria y las propuestas para aplicar.
import * as store from '../store.js';
import * as C from '../coach.js';
import * as DL from '../deload.js';
import { getEx } from '../catalog.js';
import { aiReady, mdToHtml } from '../ai.js';
import { nav, rerender } from '../router.js';
import { ic, esc, DAYS_SHORT, fmtDate, openSheet, toast, confirmDialog } from '../ui.js';
import { itemSummary } from './today.js';

let shown = 60;          // mensajes visibles (los más nuevos)
let draft = '';          // lo que estás escribiendo (se conserva al redibujar)
let pending = null;      // texto para mandar apenas abra la pestaña

// Abre el Coach y manda un mensaje (desde otras pantallas)
export function askCoach(text) { pending = text; nav('#/coach'); }
// Abre el Coach con un texto ya escrito para que lo completes
export function draftCoach(text) { draft = text; nav('#/coach'); }

// ── Tarjeta de propuesta (se usa acá, en Hoy y en el Historial) ─
const daysTxt = days => (days || []).length ? days.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => DAYS_SHORT[d]).join(' · ') : 'sin día';
const itemLine = (it, cls = '', extra = '') => `<li class="${cls}"><span>${esc(getEx(it.exId).name)}</span><small>${esc(itemSummary(it))}${extra}</small></li>`;

function routineDiff(a) {
  const r = store.get(a.routineId);
  if (!a.items) return '';
  const old = (r?.items || []).slice();
  const rows = a.items.map(it => {
    const k = old.findIndex(o => o.exId === it.exId);
    if (k < 0) return itemLine(it, 'add', '');
    const o = old.splice(k, 1)[0];
    const changed = itemSummary(o) !== itemSummary(it) || (+o.rest || 0) !== (+it.rest || 0);
    return itemLine(it, changed ? 'chg' : '', changed ? ` <s>${esc(itemSummary(o))}</s>` : '');
  });
  const removed = old.map(o => itemLine(o, 'del'));
  return `<ul class="prop-list">${rows.join('')}${removed.join('')}</ul>`;
}

export function actionCard(kind, docId, i, a) {
  let body = '';
  if (a.type === 'routine_new') {
    body = `<div class="muted small">${esc(daysTxt(a.days))}</div><ul class="prop-list">${a.items.map(it => itemLine(it, 'add')).join('')}</ul>`;
  } else if (a.type === 'routine_edit') {
    body = `${a.name ? `<div class="small">Nombre: <b>${esc(a.name)}</b></div>` : ''}${a.days ? `<div class="small">Días: <b>${esc(daysTxt(a.days))}</b></div>` : ''}${routineDiff(a)}`;
  } else if (a.type === 'deload') {
    const d = { start: a.start, end: DL.addDays(a.start, a.days - 1), setsPct: a.setsPct, weightPct: a.weightPct };
    body = `<div class="small"><b>${esc(DL.rangeText(d))}</b> · ${esc(DL.pctText(d))}</div>${a.reason ? `<div class="muted small">${esc(a.reason)}</div>` : ''}`;
  } else if (a.type === 'deload_cancel') {
    const d = DL.on() || DL.next();
    body = d ? `<div class="muted small">La del ${esc(DL.rangeText(d))}</div>` : '';
  }
  const miss = (a.missing || []).length ? `<div class="muted small">No encontré: ${esc(a.missing.join(', '))}</div>` : '';
  const foot = a.status === 'applied' ? `<div class="prop-done">${ic('check')} Aplicado</div>`
    : a.status === 'rejected' ? `<div class="prop-done no">Descartado</div>`
    : `<div class="btn-row"><button class="btn btn-ghost" data-act="act-no" data-k="${kind}" data-d="${esc(docId)}" data-i="${i}">No</button>
       <button class="btn btn-primary" data-act="act-ok" data-k="${kind}" data-d="${esc(docId)}" data-i="${i}">Aplicar</button></div>`;
  return `<div class="prop ${a.status}">
    <div class="prop-t">${ic(a.type.startsWith('deload') ? 'battery' : 'edit')} ${esc(C.actionTitle(a))}</div>
    ${body}${miss}${foot}</div>`;
}

// Handlers para Aplicar / No (se mezclan en las vistas que muestran tarjetas)
export const actionHandlers = {
  'act-ok': async el => {
    el.disabled = true;
    try { const m = await C.applyAction(el.dataset.k, el.dataset.d, +el.dataset.i); if (m) toast(m, 2800); rerender(); }
    catch (e) { toast(e.message || 'No se pudo aplicar'); el.disabled = false; }
  },
  'act-no': el => { C.rejectAction(el.dataset.k, el.dataset.d, +el.dataset.i); rerender(); }
};

// ── Memoria ───────────────────────────────────────────────────
export function memorySheet() {
  const list = () => {
    const m = C.memory();
    return m.length ? m.map(n => `<div class="mem-row"><span>${esc(n.text)}</span>
      <button class="icon-btn sm" data-act="mdel" data-id="${esc(n.id)}" aria-label="Borrar">${ic('trash')}</button></div>`).join('')
      : '<p class="muted small">Todavía no anotó nada. Contale tus objetivos, molestias o qué hay en tu gimnasio.</p>';
  };
  const s = openSheet({
    title: 'Lo que el coach sabe de vos',
    html: `<p class="muted small">Esto lo ve en cada mensaje. Lo anota solo cuando le contás algo importante; podés borrar o agregar.</p>
      <div class="mem-list">${list()}</div>
      <div class="inline-form mt"><input class="input" id="mem-new" maxlength="300" placeholder="Ej: quiero ganar espalda" data-enter="madd">
      <button class="btn btn-primary" data-act="madd">${ic('plus')}</button></div>`,
    handlers: {
      mdel: el => { C.removeMemory(el.dataset.id); s.el.querySelector('.mem-list').innerHTML = list(); },
      madd: () => {
        const inp = s.el.querySelector('#mem-new');
        if (!inp.value.trim()) return inp.focus();
        C.addMemory([inp.value]); inp.value = '';
        s.el.querySelector('.mem-list').innerHTML = list();
      }
    }
  });
}

// ── Vista ─────────────────────────────────────────────────────
const SUGG = [
  'Analizá cómo vengo',
  'Armame una rutina nueva',
  '¿Necesito una semana de descarga?',
  'Agregá un ejercicio a una de mis rutinas'
];

function dayLabel(ts) {
  const k = d => new Date(d).toDateString();
  if (k(ts) === k(Date.now())) return 'Hoy';
  if (k(ts) === k(Date.now() - 86400000)) return 'Ayer';
  return fmtDate(ts);
}

function listHtml() {
  const all = C.messages();
  const ms = all.slice(-shown);
  const s = C.state();
  let out = all.length > ms.length ? `<button class="btn btn-text btn-block" data-act="more">Ver mensajes anteriores</button>` : '';
  if (!all.length) {
    out += `<div class="bub coach"><p>¡Hola! Soy tu coach. Veo tus rutinas, tu historial y me acuerdo de lo que me contás.
      Puedo armarte o cambiarte rutinas, buscar ejercicios en la biblioteca (aunque no sepas el nombre) y programarte semanas de descarga. Nada se cambia sin que toques <b>Aplicar</b>.</p></div>
      <div class="chips wrap">${SUGG.map(q => `<button class="chip" data-act="sugg" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>`;
  }
  let lastDay = '';
  for (const m of ms) {
    const d = dayLabel(m.ts);
    if (d !== lastDay) { out += `<div class="chat-day">${esc(d)}</div>`; lastDay = d; }
    if (m.role === 'user') { out += `<div class="bub me">${esc(m.text)}</div>`; continue; }
    out += `<div class="bub coach">${mdToHtml(m.text)}
      ${(m.remembered || []).length ? `<div class="mem-note">${ic('brain')} Anoté: ${esc(m.remembered.join(' · '))}</div>` : ''}</div>`;
    out += (m.actions || []).map((a, i) => actionCard('chat', m.id, i, a)).join('');
  }
  if (s.busy) out += `<div class="bub coach wait"><span class="dots"><i></i><i></i><i></i></span> ${esc(s.status || 'Pensando…')}</div>`;
  if (s.error) out += `<div class="chat-err">${esc(s.error)} <button class="link-btn" data-act="retry">Reintentar</button></div>`;
  return out;
}

function scrollBottom() { requestAnimationFrame(() => window.scrollTo(0, document.documentElement.scrollHeight)); }

function refresh() {
  const el = document.getElementById('chat-list');
  if (!el) return;
  const nearBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 160;
  el.innerHTML = listHtml();
  const btn = document.querySelector('.chat-bar [data-act="send"]');
  if (btn) btn.disabled = C.state().busy;
  if (nearBottom) scrollBottom();
}
C.onUpdate(refresh);
store.onChange(src => { if (src !== 'status' && location.hash.startsWith('#/coach')) refresh(); });

export function render() {
  if (!aiReady()) {
    return {
      title: 'Coach',
      html: `<div class="card center"><div class="big-emoji">🤖</div><h2>Tu coach IA</h2>
        <p class="muted">Para hablar con el coach, cargá tu código de acceso en Ajustes → Inteligencia artificial.</p>
        <a class="btn btn-primary btn-block" href="#/ajustes">Ir a Ajustes</a></div>`
    };
  }
  const go = () => {
    const inp = document.getElementById('chat-in');
    const t = (inp?.value || '').trim();
    if (!t || C.state().busy) return;
    draft = ''; if (inp) inp.value = '';
    C.send(t);
    scrollBottom();
  };
  return {
    title: 'Coach',
    actions: `<button class="icon-btn" data-act="mem" aria-label="Memoria del coach">${ic('brain')}</button>`,
    html: `<div id="chat-list" class="chat-list">${listHtml()}</div>
      <div class="chat-bar">
        <textarea class="input" id="chat-in" rows="1" maxlength="2000" placeholder="Escribile al coach…" data-in="typing">${esc(draft)}</textarea>
        <button class="icon-btn filled" data-act="send" aria-label="Enviar" ${C.state().busy ? 'disabled' : ''}>${ic('send')}</button>
      </div>`,
    after: () => {
      scrollBottom();
      if (pending) { const t = pending; pending = null; C.send(t); }
    },
    handlers: {
      ...actionHandlers,
      send: go,
      typing: el => { draft = el.value; el.style.height = 'auto'; el.style.height = Math.min(140, el.scrollHeight) + 'px'; },
      sugg: el => {
        const q = el.dataset.q;
        if (q.startsWith('Armame') || q.startsWith('Agregá')) {
          const inp = document.getElementById('chat-in');
          inp.value = draft = q + ': '; inp.focus();
        } else C.send(q);
      },
      more: () => { shown += 60; refresh(); },
      mem: () => memorySheet(),
      retry: async () => {
        const t = C.lastUserText();
        if (t && await confirmDialog('Le vuelvo a mandar tu último mensaje.', { ok: 'Reintentar', title: '¿Reintentar?' })) C.send(t);
      }
    }
  };
}
