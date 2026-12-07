// Pantalla de inicio de sesión (solo cuando Supabase está configurado).
import * as store from '../store.js';
import { rerender } from '../router.js';
import { esc, toast } from '../ui.js';

export const authState = { force: false };
let msg = '', busy = false;

export function render() {
  const val = id => document.getElementById(id)?.value.trim() || '';
  const run = async fn => {
    if (busy) return;
    busy = true; msg = '';
    const btns = document.querySelectorAll('.auth button');
    btns.forEach(b => (b.disabled = true));
    try { await fn(); } catch (e) { msg = traducir(e.message || String(e)); }
    busy = false;
    btns.forEach(b => (b.disabled = false));
    const m = document.querySelector('.auth-msg');
    if (m) m.textContent = msg;
  };
  return {
    title: '',
    noTabs: true,
    html: `<div class="auth">
      <img class="auth-logo" src="icons/icon-192.png" alt="">
      <h1>Mi Gym</h1>
      <p class="muted">Iniciá sesión para guardar tus entrenamientos en la nube y usarlos en cualquier dispositivo.</p>
      <input class="input" id="em" type="email" autocomplete="email" inputmode="email" placeholder="Email">
      <input class="input" id="pw" type="password" autocomplete="current-password" placeholder="Contraseña (mín. 6 caracteres)" data-enter="login">
      <button class="btn btn-primary btn-block" data-act="login">Entrar</button>
      <button class="btn btn-ghost btn-block" data-act="signup">Crear cuenta</button>
      <button class="btn btn-text btn-block" data-act="forgot">Olvidé mi contraseña</button>
      <p class="auth-msg">${esc(msg)}</p>
    </div>`,
    handlers: {
      login: () => run(async () => {
        if (!val('em') || !val('pw')) throw new Error('Completá email y contraseña');
        await store.signIn(val('em'), val('pw'));
        authState.force = false;
        toast('¡Hola! 💪');
        rerender();
      }),
      signup: () => run(async () => {
        if (!val('em') || val('pw').length < 6) throw new Error('Poné un email y una contraseña de al menos 6 caracteres');
        const logged = await store.signUp(val('em'), val('pw'));
        if (logged) { authState.force = false; rerender(); }
        else msg = 'Te mandamos un email para confirmar la cuenta. Confirmala y después tocá "Entrar".';
      }),
      forgot: () => run(async () => {
        if (!val('em')) throw new Error('Escribí tu email arriba');
        await store.resetPassword(val('em'));
        msg = 'Te mandamos un email para cambiar la contraseña.';
      })
    }
  };
}

function traducir(m) {
  if (/Invalid login credentials/i.test(m)) return 'Email o contraseña incorrectos.';
  if (/Email not confirmed/i.test(m)) return 'Todavía no confirmaste el email. Revisá tu casilla (y spam).';
  if (/already registered/i.test(m)) return 'Ese email ya tiene cuenta. Tocá "Entrar".';
  if (/Password should be/i.test(m)) return 'La contraseña tiene que tener al menos 6 caracteres.';
  if (/rate limit/i.test(m)) return 'Demasiados intentos. Esperá un rato y probá de nuevo.';
  if (/fetch/i.test(m)) return 'Sin conexión. Probá de nuevo cuando tengas señal.';
  return m;
}
