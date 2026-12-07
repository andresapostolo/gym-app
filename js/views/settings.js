// Ajustes: cuenta y sincronización, preferencias, herramientas y backup.
import * as store from '../store.js';
import { rerender } from '../router.js';
import { ic, esc, ago, toast, confirmDialog, fmtKg } from '../ui.js';
import { plateCalc, oneRmCalc } from './tools.js';
import { aiConfig, setAiConfig, aiStatus } from '../ai.js';

const STATUS = { ok: 'Sincronizado', syncing: 'Sincronizando…', offline: 'Sin conexión: se sube cuando vuelva la señal', error: 'Error al sincronizar', local: 'Modo local' };

export function render() {
  const S = store.settings();
  const c = store.cloud;
  const pending = store.pendingCount();
  const AI = aiConfig();

  let account;
  if (!c.enabled) {
    account = `<p><b>Modo local</b>: tus datos se guardan solo en este celular.</p>
      <p class="muted small">Para guardarlos en la nube y no perderlos nunca, configurá Supabase siguiendo el archivo README (son 5 minutos). Mientras tanto, hacé un backup cada tanto desde abajo.</p>`;
  } else if (!c.user) {
    account = `<p>${c.sb ? 'No iniciaste sesión.' : esc(c.error || 'Sin conexión con Supabase.')}</p>
      ${c.sb ? '<button class="btn btn-primary btn-block" data-act="login">Iniciar sesión</button>' : ''}`;
  } else {
    account = `<div class="acct"><div class="avatar">${esc((c.user.email || '?')[0].toUpperCase())}</div>
      <div class="lr-main"><b>${esc(c.user.email || '')}</b>
      <small class="st-${esc(c.status)}">${esc(STATUS[c.status] || c.status)}${c.lastSync && c.status === 'ok' ? ' · ' + ago(c.lastSync) : ''}</small></div></div>
      ${c.status === 'error' && c.error ? `<p class="err small">${esc(c.error)}</p>` : ''}
      ${pending ? `<p class="muted small">${pending} ${pending === 1 ? 'cambio pendiente' : 'cambios pendientes'} de subir.</p>` : ''}
      <div class="btn-row"><button class="btn btn-ghost" data-act="sync">${ic('sync')} Sincronizar</button>
      <button class="btn btn-ghost" data-act="logout">${ic('logout')} Salir</button></div>`;
  }

  const sw = (k, label, desc) => `<button class="set-line" data-act="toggle" data-k="${k}">
    <div class="lr-main"><b>${label}</b>${desc ? `<small>${desc}</small>` : ''}</div>
    <span class="switch ${S[k] ? 'on' : ''}"></span></button>`;
  const choice = (k, label, opts, fmt) => `<div class="set-block"><b>${label}</b>
    <div class="chips wrap">${opts.map(v => `<button class="chip ${S[k] === v ? 'on' : ''}" data-act="set" data-k="${k}" data-v="${v}">${fmt(v)}</button>`).join('')}</div></div>`;

  return {
    title: 'Ajustes',
    back: '#/hoy',
    html: `
      <div class="card"><div class="card-title"><h3>${ic('cloud')} Cuenta y nube</h3></div>${account}</div>

      <div class="card"><div class="card-title"><h3>${ic('timer')} Entrenamiento</h3></div>
        ${choice('rest', 'Descanso por defecto', [45, 60, 90, 120, 180], v => v < 60 ? v + 's' : Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0'))}
        ${choice('inc', 'Botones + / − de peso suman', [1, 2, 2.5, 5], v => fmtKg(v) + ' kg')}
        ${choice('bar', 'Peso de la barra', [10, 15, 20], v => v + ' kg')}
        ${sw('sound', 'Sonido al terminar el descanso', 'Pitido corto (el celular no tiene que estar en silencio)')}
        ${sw('vibrate', 'Vibración al terminar el descanso', 'Funciona en Android')}
      </div>

      <div class="card"><div class="card-title"><h3>${ic('spark')} Inteligencia artificial</h3></div>
        <p class="muted small">Usa tu cuenta de Claude a través de tu servidor. El código queda guardado solo en este celular.</p>
        <label class="lbl">Código de acceso</label>
        <input class="input" type="password" data-in="ai-code" value="${esc(AI.code)}" placeholder="Pegá tu código" autocomplete="off" autocapitalize="off" spellcheck="false">
        <label class="lbl">Servidor</label>
        <input class="input" type="url" data-in="ai-url" value="${esc(AI.url)}" autocomplete="off" autocapitalize="off" spellcheck="false">
        <button class="btn btn-ghost btn-block mt-s" data-act="ai-test">${ic('sync')} Probar conexión</button>
        <p class="small ai-test-out"></p>
      </div>

      <div class="card"><div class="card-title"><h3>${ic('calc')} Herramientas</h3></div>
        <button class="set-line" data-act="plates"><div class="lr-main"><b>Calculadora de discos</b><small>Qué discos poner de cada lado de la barra</small></div>${ic('right', 'chev')}</button>
        <button class="set-line" data-act="rm"><div class="lr-main"><b>Calculadora de 1RM</b><small>Tu máximo estimado y tabla de porcentajes</small></div>${ic('right', 'chev')}</button>
      </div>

      <div class="card"><div class="card-title"><h3>${ic('download')} Backup</h3></div>
        <p class="muted small">Descargá una copia de todos tus datos (rutinas, entrenamientos, peso) en un archivo. Lo podés guardar en Drive o mandártelo por WhatsApp.</p>
        <div class="btn-row">
          <button class="btn btn-ghost" data-act="export">${ic('download')} Exportar</button>
          <label class="btn btn-ghost">${ic('upload')} Importar<input type="file" accept="application/json,.json" data-ch="import" hidden></label>
        </div>
      </div>

      <div class="card"><div class="card-title"><h3>${ic('info')} Instalar en el celular</h3></div>
        <p class="small"><b>iPhone (Safari):</b> botón Compartir → "Agregar a pantalla de inicio".</p>
        <p class="small"><b>Android (Chrome):</b> menú ⋮ → "Instalar app" o "Agregar a pantalla principal".</p>
      </div>

      <p class="muted small center">Mi Gym v1.0 · Imágenes de ejercicios: free-exercise-db (dominio público)</p>
    `,
    handlers: {
      login: async () => { const { authState } = await import('./auth.js'); authState.force = true; rerender(); },
      sync: async () => { await store.sync(); toast(store.cloud.status === 'ok' ? 'Todo sincronizado ✅' : (STATUS[store.cloud.status] || 'Listo')); rerender(); },
      logout: async () => {
        const p = store.pendingCount();
        const msg = p ? `Tenés ${p} cambios sin subir todavía (sin conexión). Si salís ahora se pierden. ¿Salir igual?` : 'Tus datos quedan guardados en la nube. En este celular se borra la copia local.';
        if (await confirmDialog(msg, { ok: 'Cerrar sesión', danger: !!p, title: '¿Cerrar sesión?' })) { await store.signOut(); location.hash = '#/hoy'; }
      },
      toggle: el => { store.setSettings({ [el.dataset.k]: !S[el.dataset.k] }); rerender(); },
      set: el => { store.setSettings({ [el.dataset.k]: +el.dataset.v }); rerender(); },
      'ai-code': el => setAiConfig({ code: el.value.trim() }),
      'ai-url': el => setAiConfig({ url: el.value.trim() || 'https://migym.apostolo.sbs' }),
      'ai-test': async () => {
        const o = document.querySelector('.ai-test-out');
        o.className = 'small ai-test-out muted'; o.textContent = 'Probando…';
        try {
          const r = await aiStatus();
          o.className = 'small ai-test-out ok'; o.textContent = `✅ Conectado. Consultas hoy: ${r.used} de ${r.limit}.`;
        } catch (e) { o.className = 'small ai-test-out err'; o.textContent = '❌ ' + e.message; }
      },
      plates: () => plateCalc(),
      rm: () => oneRmCalc(),
      export: async () => {
        const data = JSON.stringify(store.exportData(), null, 1);
        const name = `mi-gym-backup-${new Date().toISOString().slice(0, 10)}.json`;
        const file = new File([data], name, { type: 'application/json' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file], title: 'Backup Mi Gym' }); return; } catch (e) { if (e.name === 'AbortError') return; }
        }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file);
        a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        toast('Backup descargado');
      },
      import: async el => {
        const f = el.files && el.files[0];
        if (!f) return;
        try {
          const json = JSON.parse(await f.text());
          if (!(await confirmDialog(`Se van a agregar/actualizar ${json.docs?.length || 0} elementos del backup.`, { ok: 'Importar' }))) return;
          const n = store.importData(json);
          toast(`Importados ${n} elementos ✅`);
        } catch (e) { toast('Error: ' + e.message, 3500); }
        el.value = '';
      }
    }
  };
}
