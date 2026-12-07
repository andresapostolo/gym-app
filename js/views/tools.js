// Herramientas: calculadora de discos, calculadora de 1RM y series de calentamiento.
import * as store from '../store.js';
import { e1rm } from '../stats.js';
import { openSheet, esc, fmtKg, parseNum, toast } from '../ui.js';

const PLATE_COLORS = { 25: '#e5484d', 20: '#3e63dd', 15: '#f5d90a', 10: '#30a46c', 5: '#f2f2f2', 2.5: '#8b8d98', 1.25: '#b5b5b5' };

export function plateCalc(initial) {
  const st = store.settings();
  let total = initial || null;
  let bar = st.bar;
  const shell = () => `
    <label class="lbl">Peso total (kg)</label>
    <input class="input big-in" data-in="tot" inputmode="decimal" value="${total ? fmtKg(total) : ''}" placeholder="Ej: 80">
    <label class="lbl">Barra</label>
    <div class="chips">${[0, 10, 15, 20].map(v => `<button class="chip ${v === bar ? 'on' : ''}" data-act="bar" data-v="${v}">${v ? v + ' kg' : 'Sin barra'}</button>`).join('')}</div>
    <div class="plate-out"></div>`;
  const s = openSheet({
    title: 'Calculadora de discos',
    html: shell(),
    handlers: {
      tot: el => { total = parseNum(el.value); draw(); },
      bar: el => {
        bar = +el.dataset.v;
        s.el.querySelectorAll('[data-act="bar"]').forEach(b => b.classList.toggle('on', +b.dataset.v === bar));
        draw();
      }
    }
  });
  function draw() { s.el.querySelector('.plate-out').innerHTML = calc(); }
  function calc() {
    if (!total) return '<p class="muted">Escribí el peso total y te digo qué discos poner de cada lado.</p>';
    let rem = Math.round(((total - bar) / 2) * 1000) / 1000;
    if (rem < 0) return '<p class="muted">El peso es menor que la barra.</p>';
    const plates = [];
    for (const p of st.plates.slice().sort((a, b) => b - a)) {
      while (rem + 1e-9 >= p) { plates.push(p); rem = Math.round((rem - p) * 1000) / 1000; }
    }
    const vis = plates.map(p => `<div class="plate" style="height:${34 + p * 2.6}px;background:${PLATE_COLORS[p] || '#999'}">${fmtKg(p)}</div>`).join('');
    return `<div class="barbell"><div class="bar-end"></div>${vis}<div class="bar-rod"></div></div>
      <p class="center"><b>Por lado:</b> ${plates.length ? plates.map(fmtKg).join(' + ') + ' kg' : 'nada (solo la barra)'}</p>
      ${rem > 0 ? `<p class="muted center">No se puede exacto con tus discos: faltan ${fmtKg(rem)} kg por lado.</p>` : ''}`;
  }
  draw();
}

export function oneRmCalc() {
  let w = null, r = null;
  const s = openSheet({
    title: 'Calculadora de 1RM',
    html: `<p class="muted small">Estimá tu peso máximo para 1 repetición a partir de una serie.</p>
      <div class="grid2"><div><label class="lbl">Peso (kg)</label><input class="input big-in" data-in="w" inputmode="decimal" placeholder="80"></div>
      <div><label class="lbl">Repeticiones</label><input class="input big-in" data-in="r" inputmode="numeric" placeholder="8"></div></div>
      <div class="rm-out"></div>`,
    handlers: {
      w: el => { w = parseNum(el.value); draw(); },
      r: el => { r = parseNum(el.value); draw(); }
    }
  });
  function draw() {
    const out = s.el.querySelector('.rm-out');
    if (!w || !r) { out.innerHTML = ''; return; }
    const rm = e1rm(w, Math.round(r));
    const rows = [[100, 1], [95, 2], [90, 4], [85, 6], [80, 8], [75, 10], [70, 12], [65, 15], [60, 18]];
    out.innerHTML = `<div class="rm-big"><small>1RM estimado</small><b>${fmtKg(Math.round(rm * 2) / 2)} kg</b></div>
      <table class="table"><tr><th>%</th><th>Peso</th><th>Reps aprox.</th></tr>
      ${rows.map(([p, n]) => `<tr><td>${p}%</td><td>${fmtKg(Math.round(rm * p / 100 / 2.5) * 2.5)} kg</td><td>${n}</td></tr>`).join('')}</table>`;
  }
}

export function warmupSheet(work) {
  if (!work) { toast('Primero cargá el peso de trabajo de la serie'); return; }
  const bar = store.settings().bar;
  const r = v => Math.max(0, Math.round(v / 2.5) * 2.5);
  const sets = [
    { w: r(work * 0.4), reps: 10 },
    { w: r(work * 0.6), reps: 6 },
    { w: r(work * 0.8), reps: 3 }
  ].filter((s, i, arr) => s.w > 0 && s.w < work && (i === 0 || s.w !== arr[i - 1].w));
  openSheet({
    title: 'Series de calentamiento',
    html: `<p class="muted small">Para trabajar con <b>${fmtKg(work)} kg</b>. Descansá poco entre estas series.</p>
      <table class="table"><tr><th>Serie</th><th>Peso</th><th>Reps</th></tr>
      ${sets.map((s, i) => `<tr><td>${i + 1}</td><td>${fmtKg(s.w)} kg</td><td>${s.reps}</td></tr>`).join('')}</table>
      <p class="muted small">Si usás barra, la primera puede ser solo con la barra (${esc(String(bar))} kg).</p>`
  });
}
