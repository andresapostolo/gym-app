// Progreso: gráficos por ejercicio, récords, peso corporal y series por músculo.
import * as store from '../store.js';
import * as stats from '../stats.js';
import { getEx, GROUPS } from '../catalog.js';
import { rerender } from '../router.js';
import { ic, esc, fmtKg, fmtDate, lineChart, parseNum, toast, confirmDialog } from '../ui.js';
import { askCoach } from './coach.js';
const analyzeTraining = q => askCoach(q || 'Analizá cómo vengo: constancia, en qué progresé, dónde estoy estancado y 3 consejos concretos para la semana que viene.');

let sel = null, metric = 'best';

export function render() {
  // ejercicios con historial, ordenados por frecuencia
  const freq = new Map();
  for (const s of stats.sessions()) for (const e of s.entries) if (e.type === 'w' || e.type === 'r') freq.set(e.exId, (freq.get(e.exId) || 0) + 1);
  const exList = [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => getEx(id));
  if (!sel || !freq.has(sel)) sel = exList[0]?.id || null;
  const cur = sel ? getEx(sel) : null;

  let chartHtml = '<div class="empty small">Cuando registres entrenamientos vas a ver tu progreso acá.</div>';
  if (cur) {
    const h = stats.history(sel);
    const isW = cur.type === 'w';
    const metrics = isW ? [['best', '1RM est.'], ['maxW', 'Peso máx.'], ['vol', 'Volumen']] : [['maxR', 'Reps máx.']];
    if (!metrics.some(m => m[0] === metric)) metric = metrics[0][0];
    const pts = h.map(x => ({ x: x.x, y: Math.round(x[metric] * 10) / 10 }));
    const b = stats.bests(sel);
    chartHtml = `
      <select class="input" data-ch="ex">${exList.map(e => `<option value="${esc(e.id)}" ${e.id === sel ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>
      <div class="chips">${metrics.map(([k, n]) => `<button class="chip ${metric === k ? 'on' : ''}" data-act="metric" data-k="${k}">${n}</button>`).join('')}</div>
      ${lineChart(pts, { unit: isW ? ' kg' : '' })}
      <div class="stats">
        ${isW ? `<div class="stat"><small>Peso máximo</small><b>${fmtKg(b.maxW)} kg</b></div><div class="stat"><small>1RM estimado</small><b>${fmtKg(Math.round(b.best * 2) / 2)} kg</b></div>`
          : `<div class="stat"><small>Reps máximas</small><b>${esc(b.maxR)}</b></div>`}
        <div class="stat"><small>Veces</small><b>${b.count}</b></div>
      </div>
      <a class="btn btn-ghost btn-block" href="#/ejercicio/${encodeURIComponent(sel)}">Ver ficha del ejercicio</a>`;
  }

  // Récords
  const recs = exList.filter(e => e.type === 'w').map(e => ({ e, b: stats.bests(e.id) })).filter(x => x.b.maxW).slice(0, 12);

  // Peso corporal
  const body = store.all('body').sort((a, b) => a.ts - b.ts);
  const lastBody = body[body.length - 1];
  const firstBody = body[0];
  const diff = lastBody && firstBody && body.length > 1 ? lastBody.kg - firstBody.kg : null;

  // Series por grupo
  const byG = stats.setsByGroup(30);
  const maxG = Math.max(1, ...Object.values(byG));
  const groupBars = GROUPS.filter(gr => !['cardio', 'movilidad'].includes(gr.id)).map(gr => {
    const n = byG[gr.id] || 0;
    return `<div class="gbar"><span>${esc(gr.name)}</span><div class="gb-track"><div class="gb-fill" style="width:${n / maxG * 100}%"></div></div><b>${n}</b></div>`;
  }).join('');

  return {
    title: 'Progreso',
    html: `
      <div class="card ai-card"><div class="card-title"><h3>${ic('spark')} Coach IA</h3></div>
        <button class="btn btn-primary btn-block" data-act="ai-week">${ic('spark')} Analizá cómo vengo</button>
        <div class="chips wrap mt-s">
          <button class="chip" data-act="ai-q" data-q="¿En qué ejercicios estoy estancado y qué cambio para destrabarlos?">¿Dónde estoy estancado?</button>
          <button class="chip" data-act="ai-q" data-q="¿Está equilibrada mi rutina? ¿Le falta o le sobra trabajo a algún músculo? Proponé cambios concretos.">¿Mi rutina está equilibrada?</button>
          <button class="chip" data-act="ai-q" data-q="Armame los pesos y repeticiones para cada ejercicio de mi próximo entrenamiento, según cómo vengo.">Pesos para el próximo día</button>
        </div>
        <div class="inline-form mt-s">
          <input class="input" id="ai-free" placeholder="O preguntale lo que quieras…" data-enter="ai-free" maxlength="500">
          <button class="btn btn-ghost" data-act="ai-free">${ic('right')}</button>
        </div>
      </div>

      <div class="card"><div class="card-title"><h3>${ic('chart')} Ejercicios</h3></div>${chartHtml}</div>

      <div class="card">
        <div class="card-title"><h3>${ic('scale')} Peso corporal</h3>${lastBody ? `<span class="pill">${fmtKg(lastBody.kg)} kg</span>` : ''}</div>
        <div class="inline-form">
          <input class="input" id="bw" inputmode="decimal" placeholder="Tu peso de hoy (kg)" data-enter="add-body">
          <button class="btn btn-primary" data-act="add-body">Guardar</button>
        </div>
        ${body.length ? lineChart(body.map(x => ({ x: x.ts, y: x.kg })), { unit: ' kg', color: '#4cc9f0' }) : ''}
        ${diff != null ? `<p class="muted small center">${diff > 0 ? '+' : ''}${fmtKg(diff)} kg desde el ${fmtDate(firstBody.ts)}</p>` : ''}
        ${body.slice(-4).reverse().map(x => `<div class="hist-row"><span>${fmtDate(x.ts)}</span><b>${fmtKg(x.kg)} kg</b><button class="icon-btn sm" data-act="del-body" data-id="${esc(x.id)}" aria-label="Borrar">${ic('trash')}</button></div>`).join('')}
      </div>

      <div class="card">
        <div class="card-title"><h3>${ic('trophy')} Récords personales</h3></div>
        ${recs.length ? recs.map(x => `<a class="hist-row" href="#/ejercicio/${encodeURIComponent(x.e.id)}"><span>${esc(x.e.name)}${x.b.maxWMachine ? `<small class="m-tag">${esc(x.b.maxWMachine)}</small>` : ''}</span><b>${fmtKg(x.b.maxW)} kg</b></a>`).join('') : '<p class="muted small">Todavía no hay récords.</p>'}
      </div>

      <div class="card">
        <div class="card-title"><h3>Series por músculo</h3><span class="muted small">últimos 30 días</span></div>
        ${groupBars}
      </div>
    `,
    handlers: {
      'ai-week': () => analyzeTraining(),
      'ai-q': el => analyzeTraining(el.dataset.q),
      'ai-free': () => {
        const inp = document.getElementById('ai-free');
        const q = inp.value.trim();
        if (!q) { inp.focus(); return; }
        inp.value = '';
        analyzeTraining(q);
      },
      ex: el => { sel = el.value; rerender(); },
      metric: el => { metric = el.dataset.k; rerender(); },
      'add-body': () => {
        const v = parseNum(document.getElementById('bw').value);
        if (!v || v < 20 || v > 400) { toast('Escribí un peso válido'); return; }
        const key = stats.dateKey(Date.now());
        const existing = store.all('body').find(x => x.date === key);
        store.put('body', { id: existing?.id, ts: Date.now(), date: key, kg: v });
        toast('Peso guardado'); rerender();
      },
      'del-body': async el => { if (await confirmDialog('¿Borrar este registro de peso?', { ok: 'Borrar', danger: true })) { store.remove(el.dataset.id); rerender(); } }
    }
  };
}
