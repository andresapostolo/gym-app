// Navegación simple por hash (#/hoy, #/rutinas, ...)
let renderFn = null;

export function setRenderer(fn) { renderFn = fn; }

export function nav(hash) {
  if (location.hash === hash) rerender();
  else location.hash = hash;
}

export function rerender() { if (renderFn) renderFn(); }
