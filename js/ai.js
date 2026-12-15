// IA: habla con tu servidor (VPS) que usa tu cuenta de Claude.
// La dirección y el código de acceso se guardan SOLO en este celular (no se suben a la nube ni al repo).
import * as store from './store.js';
import * as stats from './stats.js';
import { getEx, allEx, exRow, groupName } from './catalog.js';
import { nav } from './router.js';
import { ic, esc, fmtKg, fmtDate, DAYS_LONG, openSheet, toast, resizeImage } from './ui.js';

const KEY = 'mi-gym-ai';
const DEFAULT_URL = 'https://migym.apostolo.sbs';

export function aiConfig() {
  try { return { url: DEFAULT_URL, code: '', ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { return { url: DEFAULT_URL, code: '' }; }
}
export function setAiConfig(patch) { localStorage.setItem(KEY, JSON.stringify({ ...aiConfig(), ...patch })); }
export const aiReady = () => !!aiConfig().code;

async function call(path, body) {
  const { url, code } = aiConfig();
  if (!code) throw new Error('Configurá la IA en Ajustes (falta el código de acceso).');
  let res;
  try {
    res = await fetch(url.replace(/\/+$/, '') + path, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + code, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new Error(navigator.onLine ? 'No pude conectar con el servidor de IA.' : 'Sin conexión a internet.');
  }
  let j = {};
  try { j = await res.json(); } catch { }
  if (!res.ok) throw new Error(j.error || `Error ${res.status}`);
  return j;
}
export const aiStatus = () => call('/status');
export const askAI = (prompt, opts = {}) => call('/ask', { prompt, ...opts });

// ---------- Texto de la IA → HTML simple (seguro: todo se escapa primero) ----------
export function mdToHtml(md) {
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<i>$2</i>');
  const out = []; let list = null;
  const flush = () => { if (list) { out.push(`<${list.t}>${list.items.map(i => `<li>${i}</li>`).join('')}</${list.t}>`); list = null; } };
  for (const raw of String(md || '').split('\n')) {
    const line = raw.trimEnd();
    let m;
    if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) { if (list?.t !== 'ul') { flush(); list = { t: 'ul', items: [] }; } list.items.push(inline(m[1])); continue; }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { if (list?.t !== 'ol') { flush(); list = { t: 'ol', items: [] }; } list.items.push(inline(m[1])); continue; }
    flush();
    if (!line.trim()) continue;
    if ((m = line.match(/^#{1,6}\s+(.*)$/))) { out.push(`<h4>${inline(m[1])}</h4>`); continue; }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) continue;
    out.push(`<p>${inline(line)}</p>`);
  }
  flush();
  return out.join('');
}

// ---------- Contexto con tus datos ----------
const setsStr = e => {
  if (e.type === 'w') return (e.sets || []).map(s => `${fmtKg(s.w)}kg×${s.r}`).join(', ');
  if (e.type === 'r') return (e.sets || []).map(s => `${s.r} reps`).join(', ');
  if (e.type === 't') return `${e.dur} ${e.unit || 'min'}`;
  return 'hecho';
};

export function routinesContext() {
  const rs = store.all('routine').sort((a, b) => (a.order || 0) - (b.order || 0));
  return rs.map(r => `- ${r.name} (${(r.days || []).map(d => DAYS_LONG[d]).join(', ') || 'sin día'}): ` +
    (r.items || []).map(it => { const ex = getEx(it.exId); return ex.type === 'w' || ex.type === 'r' ? `${ex.name} ${it.sets}×${it.reps}` : ex.name; }).join('; ')
  ).join('\n') || '(sin rutinas)';
}

export function historyContext(days = 28) {
  const from = Date.now() - days * 86400000;
  const ss = stats.sessions().filter(s => s.start >= from).reverse();
  if (!ss.length) return `(no hay entrenamientos en los últimos ${days} días)`;
  return ss.map(s => {
    const mins = s.end ? Math.round((s.end - s.start) / 60000) : null;
    return `${fmtDate(s.start)} · ${s.routineName || 'Entrenamiento'}${mins ? ` · ${mins} min` : ''}${s.deload ? ' · SEMANA DE DESCARGA' : ''}\n` +
      s.entries.map(e => `  - ${e.name}${e.machine ? ` ["${e.machine}"]` : ''}: ${setsStr(e)}${e.note ? ` (nota: ${e.note})` : ''}`).join('\n') +
      (s.notes ? `\n  Notas: ${s.notes}` : '');
  }).join('\n');
}

export function bodyContext() {
  const b = store.all('body').sort((a, c) => a.ts - c.ts);
  if (!b.length) return '';
  const last = b[b.length - 1];
  return `Peso corporal actual: ${fmtKg(last.kg)} kg (${fmtDate(last.ts)})` + (b.length > 1 ? `, primer registro ${fmtKg(b[0].kg)} kg (${fmtDate(b[0].ts)}).` : '.');
}

export function exerciseContext(exId, target, machine) {
  const ex = getEx(exId);
  const h = stats.history(exId).slice(-8);
  const b = stats.bests(exId, Infinity, machine);
  const many = stats.machinesFor(exId).length > 0;
  return `Ejercicio: ${ex.name} (${groupName(ex.group)}${ex.equip ? ', ' + ex.equip : ''}).\n` +
    (many ? `OJO: en mi gimnasio hay varias máquinas/poleas para este ejercicio y NO pesan igual (el mismo número marcado pesa distinto). ` +
      `Compará solo con la misma máquina. Hoy uso: ${machine ? '"' + machine + '"' : 'sin especificar'}. El récord de abajo es de esa máquina.\n` : '') +
    (target ? `Objetivo de la rutina: ${target.sets} series × ${target.reps} reps, descanso ${target.rest || '?'}s.\n` : '') +
    (b.maxW ? `Récord de peso: ${fmtKg(b.maxW)} kg. 1RM estimado: ${fmtKg(Math.round(b.best * 2) / 2)} kg.\n` : '') +
    `Últimas veces (de la más vieja a la más nueva):\n` +
    (h.length ? h.map(x => `- ${fmtDate(x.x)}${many ? ` [máquina: ${x.m || 'sin especificar'}]` : ''}: ${setsStr(x.e)}${x.e.note ? ` (nota: ${x.e.note})` : ''}`).join('\n') : '- todavía nunca lo hizo') +
    `\nIncremento mínimo de peso que usa: ${fmtKg(store.settings().inc)} kg.`;
}

// ---------- Hoja de respuesta con repregunta ----------
export function aiSheet(title, prompt, { intro = '' } = {}) {
  if (!aiReady()) { needSetup(); return; }
  const turns = []; // {q, a}
  let busy = false;
  const s = openSheet({
    title,
    cls: 'ai-sheet',
    html: `<div class="ai-out"></div>
      <div class="ai-ask">
        <input class="input" data-enter="more" placeholder="Preguntale algo más…" maxlength="500">
        <button class="icon-btn filled" data-act="more" aria-label="Enviar">${ic('right')}</button>
      </div>`,
    handlers: {
      more: () => {
        const inp = s.el.querySelector('.ai-ask input');
        const q = inp.value.trim();
        if (!q || busy) return;
        inp.value = '';
        run(q, true);
      },
      copy: async () => { try { await navigator.clipboard.writeText(turns.map(t => t.a).join('\n\n')); toast('Copiado'); } catch { toast('No se pudo copiar'); } }
    }
  });
  const out = s.el.querySelector('.ai-out');

  async function run(q, followUp) {
    busy = true;
    if (followUp) out.insertAdjacentHTML('beforeend', `<div class="ai-q">${esc(q)}</div>`);
    const wait = document.createElement('div');
    wait.className = 'ai-wait';
    wait.innerHTML = `<span class="dots"><i></i><i></i><i></i></span> Pensando…`;
    out.appendChild(wait);
    wait.scrollIntoView({ block: 'nearest' });
    const full = followUp
      ? `${prompt}\n\n--- Conversación hasta ahora ---\n${turns.map(t => `Pregunta: ${t.q}\nRespuesta: ${t.a}`).join('\n\n')}\n\nNueva pregunta: ${q}`
      : prompt;
    try {
      const r = await askAI(full);
      turns.push({ q: followUp ? q : '(análisis)', a: r.text });
      wait.outerHTML = `<div class="ai-a">${mdToHtml(r.text)}</div><p class="muted small ai-meta">Consultas hoy: ${r.used}/${r.limit}</p>`;
    } catch (e) {
      wait.outerHTML = `<p class="err">${esc(e.message)}</p>`;
    }
    busy = false;
    if (s.closed) return;
    out.lastElementChild?.scrollIntoView({ block: 'nearest' });
  }
  if (intro) out.innerHTML = `<p class="muted small">${esc(intro)}</p>`;
  run(prompt, false);
}

export function needSetup() {
  const s = openSheet({
    title: 'Configurar IA',
    html: `<p class="muted">Para usar la IA, cargá tu código de acceso en Ajustes → Inteligencia artificial.</p>
      <button class="btn btn-primary btn-block" data-act="go">Ir a Ajustes</button>`,
    handlers: { go: () => { s.close(); nav('#/ajustes'); } }
  });
}

// ---------- Funciones concretas ----------
export function analyzeTraining(question) {
  const prompt = `Estos son mis datos de entrenamiento.

Mis rutinas (series × reps objetivo):
${routinesContext()}

Mis entrenamientos de las últimas 4 semanas:
${historyContext(28)}

${bodyContext()}

${question || `Analizá cómo vengo: constancia, en qué ejercicios progresé (peso o reps), cuáles están estancados y qué te parece el volumen por grupo muscular.
Cerrá con 3 consejos concretos para la semana que viene (con kilos cuando aplique).`}`;
  aiSheet('Coach IA', prompt);
}

export function adviseExercise(exId, target, setsToday, machine) {
  const today = setsToday && setsToday.some(s => s.w != null || s.r != null)
    ? `\nLo que llevo cargado hoy: ${setsToday.map((s, j) => `serie ${j + 1}: ${s.w != null ? fmtKg(s.w) + 'kg' : '?'}×${s.r ?? '?'}${s.done ? ' (hecha)' : ''}`).join(', ')}.`
    : '';
  const prompt = `${exerciseContext(exId, target, machine)}${today}

Estoy por hacer este ejercicio hoy. Decime qué peso y repeticiones hago en cada serie y por qué (en 2 o 3 líneas).
Si la última vez cumplí todas las reps, proponé subir de a poco; si no las cumplí, mantener o ajustar.`;
  aiSheet(getEx(exId).name, prompt);
}

// ¿Qué máquina es? Foto → ejercicio del catálogo
const ID_SCHEMA = {
  type: 'object',
  properties: {
    maquina: { type: 'string', description: 'Qué máquina o equipo se ve, en pocas palabras' },
    explicacion: { type: 'string', description: 'Para qué sirve y cómo se usa, 2-4 oraciones' },
    ejercicios: {
      type: 'array', maxItems: 3,
      items: { type: 'object', properties: { id: { type: 'string' }, motivo: { type: 'string' } }, required: ['id'] }
    }
  },
  required: ['maquina', 'explicacion', 'ejercicios']
};

export function identifyMachine(file) {
  if (!aiReady()) { needSetup(); return; }
  const s = openSheet({
    title: '¿Qué máquina es?',
    html: `<div class="ai-photo"></div><div class="ai-out"><div class="ai-wait"><span class="dots"><i></i><i></i><i></i></span> Mirando la foto…</div></div>`,
    handlers: { open: el => { s.close(); nav('#/ejercicio/' + encodeURIComponent(el.dataset.id)); } }
  });
  const out = s.el.querySelector('.ai-out');
  (async () => {
    try {
      const dataUrl = await resizeImage(file, 1024, 0.8);
      s.el.querySelector('.ai-photo').innerHTML = `<img src="${dataUrl}" alt="">`;
      const catalog = allEx().map(e => `${e.id} | ${e.name} | ${groupName(e.group)}`).join('\n');
      const prompt = `En la foto hay una máquina o equipo de gimnasio. Identificala y elegí de esta lista los ejercicios (hasta 3, el más probable primero) que se hacen con ella. Usá exactamente los id de la lista.

Lista (id | nombre | grupo):
${catalog}

Respondé solo con el JSON pedido. Si no es una máquina de gimnasio, decilo en "maquina" y dejá "ejercicios" vacío.`;
      const r = await askAI(prompt, {
        image: { media_type: 'image/jpeg', data: dataUrl.split(',')[1] },
        schema: ID_SCHEMA
      });
      const d = r.data || {};
      const found = (d.ejercicios || []).map(x => ({ ex: getEx(x.id), motivo: x.motivo })).filter(x => !x.ex.missing);
      out.innerHTML = `
        <h4>${esc(d.maquina || 'Resultado')}</h4>
        ${d.explicacion ? `<p>${esc(d.explicacion)}</p>` : (!r.data ? mdToHtml(r.text) : '')}
        ${found.length ? `<p class="lbl">Ejercicios con esta máquina</p><div class="card list">${found.map(x => exRow(x.ex, 'open', ic('right', 'chev'))).join('')}</div>` : ''}
        <p class="muted small ai-meta">Consultas hoy: ${r.used}/${r.limit}</p>`;
    } catch (e) {
      out.innerHTML = `<p class="err">${esc(e.message)}</p>`;
    }
  })();
}
