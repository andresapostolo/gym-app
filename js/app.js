// Punto de entrada: arranque, navegación, eventos globales.
import * as store from './store.js';
import { setRenderer, nav } from './router.js';
import { ic, esc, closeAllSheets, clock, openSheet, toast } from './ui.js';
import * as W from './workout.js';
import * as today from './views/today.js';
import * as train from './views/train.js';
import * as routines from './views/routines.js';
import * as library from './views/library.js';
import * as hist from './views/history.js';
import * as progress from './views/progress.js';
import * as settings from './views/settings.js';
import * as auth from './views/auth.js';
import * as coach from './views/coach.js';

const routes = {
  hoy: today.render,
  entreno: train.render,
  rutinas: routines.renderList,
  rutina: routines.renderEdit,
  ejercicios: library.renderList,
  ejercicio: library.renderDetail,
  historial: hist.renderList,
  sesion: hist.renderDetail,
  progreso: progress.render,
  coach: coach.render,
  ajustes: settings.render
};
const TAB_OF = { hoy: 'hoy', entreno: 'hoy', rutinas: 'rutinas', rutina: 'rutinas', ejercicios: 'rutinas', ejercicio: 'rutinas', coach: 'coach', historial: 'historial', sesion: 'historial', progreso: 'progreso', ajustes: '' };

const $view = document.getElementById('view');
const $top = document.getElementById('topbar');
let current = { handlers: {} };
let lastRoute = null;
let pendingRender = false;

const needsLogin = () => store.cloud.sb && !store.cloud.user && (!store.knownUserId() || auth.authState.force);

function syncDot() {
  if (!store.cloud.enabled) return '';
  const s = store.cloud.user ? store.cloud.status : 'off';
  return `<span class="sync-dot s-${s}"></span>`;
}

function render() {
  pendingRender = false;
  const raw = location.hash.replace(/^#\/?/, '');
  const [name, ...params] = raw.split('/').map(decodeURIComponent);
  let res;
  try {
    if (needsLogin()) res = auth.render();
    else res = (routes[name] || routes.hoy)(...params);
  } catch (e) {
    console.error(e);
    res = { title: 'Error', html: `<div class="card"><p>Algo salió mal: ${esc(e.message)}</p><a class="btn btn-ghost btn-block" href="#/hoy">Volver al inicio</a></div>` };
  }
  current = res;
  document.body.classList.toggle('no-tabs', !!res.noTabs);

  const left = res.back
    ? `<button class="icon-btn" data-act="__back" data-to="${esc(res.back)}" aria-label="Volver">${ic('back')}</button>`
    : `<div class="brand"><img src="icons/icon-192.png" alt=""></div>`;
  $top.innerHTML = `${left}<h2 class="top-title">${esc(res.title || '')}</h2>
    <div class="top-actions">${res.actions || ''}${res.noTabs ? '' : `<button class="icon-btn" data-act="__settings" aria-label="Ajustes">${ic('gear')}${syncDot()}</button>`}</div>`;

  const routeChanged = raw !== lastRoute;
  $view.innerHTML = res.html;
  if (routeChanged) { window.scrollTo(0, 0); closeAllSheets(); lastRoute = raw; }

  const tab = res.noTabs ? '' : (TAB_OF[name] ?? 'hoy');
  document.querySelectorAll('#tabbar [data-to]').forEach(b => b.classList.toggle('on', b.dataset.to === '#/' + tab));
  const trainingTab = document.querySelector('#tabbar [data-to="#/hoy"]');
  if (trainingTab) trainingTab.classList.toggle('live', !!W.getActive());

  if (res.after) res.after($view);
  if (name === 'entreno' && W.getActive()) W.requestWakeLock(); else W.releaseWakeLock();
  tickElapsed();
}

// ── Eventos delegados ────────────────────────────────────────
function handlersFor(el) {
  const sheet = el.closest('.sheet');
  if (sheet && sheet._api) return sheet._api.handlers;
  return current.handlers || {};
}

const globalHandlers = {
  __back: el => nav(el.dataset.to),
  __settings: () => nav('#/ajustes'),
  tab: el => nav(el.dataset.to),
  'rest-minus': () => W.adjustRest(-15),
  'rest-plus': () => W.adjustRest(15),
  'rest-skip': () => W.stopRest()
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const fn = handlersFor(el)[act] || globalHandlers[act];
  if (fn) { e.preventDefault(); fn(el, e); }
});
document.addEventListener('input', e => {
  const el = e.target.closest('[data-in]');
  if (!el) return;
  const fn = handlersFor(el)[el.dataset.in];
  if (fn) fn(el, e);
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-ch]');
  if (!el) return;
  const fn = handlersFor(el)[el.dataset.ch];
  if (fn) fn(el, e);
});
document.addEventListener('focusout', () => {
  if (pendingRender) setTimeout(() => { if (!isTyping()) render(); }, 250);
});
// Enter en un campo numérico pasa al siguiente
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const el = e.target;
  if (el.tagName !== 'INPUT' || el.type === 'file') return;
  if (el.dataset.enter) { const fn = handlersFor(el)[el.dataset.enter]; if (fn) { e.preventDefault(); fn(el, e); } return; }
  el.blur();
});

// Si una imagen de ejercicio falla (señal mala), reintenta una vez
document.addEventListener('error', e => {
  const t = e.target;
  if (!t || t.tagName !== 'IMG' || t.dataset.retry || t.src.startsWith('data:')) return;
  t.dataset.retry = '1';
  const m = t.src.match(/\/gh\/yuhonas\/free-exercise-db@main\/(.+)$/);
  setTimeout(() => {
    t.src = m ? 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/' + m[1] : t.src + (t.src.includes('?') ? '&' : '?') + 'r=1';
  }, 800);
}, true);

function isTyping() {
  const a = document.activeElement;
  return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && a.type !== 'file';
}

store.onChange(src => {
  if (src === 'status') {
    const btn = $top.querySelector('[data-act="__settings"]');
    if (btn) { const d = btn.querySelector('.sync-dot'); if (d) d.outerHTML = syncDot(); }
    if (location.hash.startsWith('#/ajustes') && !isTyping()) render();
    return;
  }
  if (src === 'recovery') { askNewPassword(); return; }
  if (isTyping()) { pendingRender = true; return; }
  render();
});

function askNewPassword() {
  const s = openSheet({
    title: 'Nueva contraseña',
    html: `<p class="muted">Escribí tu nueva contraseña.</p>
      <input class="input" type="password" id="np" autocomplete="new-password" placeholder="Nueva contraseña (mín. 6)">
      <button class="btn btn-primary btn-block" data-act="ok">Guardar</button>`,
    handlers: {
      ok: async () => {
        const v = s.el.querySelector('#np').value;
        if (v.length < 6) return toast('Mínimo 6 caracteres');
        try { await store.updatePassword(v); toast('Contraseña actualizada ✅'); s.close(); }
        catch (e) { toast(e.message); }
      }
    }
  });
}

// Cronómetro del entrenamiento (en cualquier pantalla)
function tickElapsed() {
  const a = W.getActive();
  document.querySelectorAll('[data-elapsed]').forEach(el => { el.textContent = a ? clock(Date.now() - a.start) : '00:00'; });
}
setInterval(tickElapsed, 1000);

// ── Arranque ─────────────────────────────────────────────────
async function boot() {
  await store.initStore();
  await W.loadActive();
  setRenderer(render);
  window.addEventListener('hashchange', render);
  if (!location.hash || location.hash === '#') history.replaceState(null, '', '#/hoy');

  const cfg = window.GYM_CONFIG || {};
  const cloudConfigured = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  if (cloudConfigured && !store.knownUserId()) {
    $view.innerHTML = '<div class="splash"><div class="spinner"></div></div>';
    await Promise.race([store.initCloud(), new Promise(r => setTimeout(r, 8000))]);
  } else {
    render();
    if (cloudConfigured) await store.initCloud();
  }
  if (!cloudConfigured) store.seedIfNeeded();
  render();
  store.sync();

  setInterval(() => store.sync(), 60000);
  window.addEventListener('online', () => store.sync());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      store.sync();
      if (location.hash.startsWith('#/entreno') && W.getActive()) W.requestWakeLock();
    }
  });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW', e));
  }
}

boot();
