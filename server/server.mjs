// Mi Gym · servidor de IA
// Recibe preguntas de la app (solo con tu código de acceso) y se las pasa a Claude Code,
// que usa la sesión de tu cuenta de Claude (variable CLAUDE_CODE_OAUTH_TOKEN).
// Claude corre SIN herramientas: no puede ejecutar comandos ni leer archivos del servidor, solo responder texto.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createHash, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const PORT = +process.env.PORT || 8787;
const CODE = (process.env.GYM_ACCESS_CODE || '').trim();
const LIMIT = +process.env.DAILY_LIMIT || 40;
const MODEL = process.env.CLAUDE_MODEL || 'sonnet';
const DATA = process.env.DATA_DIR || '/data';
const ORIGINS = (process.env.ALLOWED_ORIGINS || 'https://andresapostolo.github.io')
  .split(',').map(s => s.trim()).filter(Boolean);
const TIMEOUT_MS = 180000;
const MAX_BODY = 4 * 1024 * 1024;

// El código tiene que ser largo y variado (no "1234..." ni una palabra repetida).
const distinct = new Set(CODE).size;
if (CODE.length < 20 || distinct < 10 || !/[a-z]/i.test(CODE) || !/\d/.test(CODE)) {
  console.error('GYM_ACCESS_CODE es muy débil: usá al menos 20 caracteres al azar, con letras y números. No arranco.');
  process.exit(1);
}
if (!process.env.CLAUDE_CODE_OAUTH_TOKEN && !process.env.ANTHROPIC_API_KEY) {
  console.error('Aviso: falta CLAUDE_CODE_OAUTH_TOKEN; las consultas a Claude van a fallar.');
}

const WORK = path.join(DATA, 'work');   // carpeta vacía donde corre Claude
const HOME = path.join(DATA, 'home');   // configuración interna de Claude Code
for (const d of [DATA, WORK, HOME]) fs.mkdirSync(d, { recursive: true });

const SYSTEM = `Sos el asistente de entrenamiento de "Mi Gym", una app personal de gimnasio.
Hablás en español rioplatense (voseo), claro y directo, como un buen profe de gimnasio.
Los pesos están en kg. Basate en los datos que te pasan; si faltan datos, decilo.
Sé concreto: números, series, repeticiones y kilos. Respuestas cortas, con viñetas si ayudan.
No des diagnósticos médicos; ante dolor o lesiones, recomendá consultar a un profesional.`;

// ---------- uso diario ----------
const USAGE_FILE = path.join(DATA, 'usage.json');
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' });
let usage = { date: today(), count: 0 };
try { usage = JSON.parse(fs.readFileSync(USAGE_FILE, 'utf8')); } catch { /* primera vez */ }
function used() { if (usage.date !== today()) usage = { date: today(), count: 0 }; return usage.count; }
function addUse() { used(); usage.count++; try { fs.writeFileSync(USAGE_FILE, JSON.stringify(usage)); } catch { } }

// ---------- seguridad ----------
const h = s => createHash('sha256').update(String(s)).digest();
const CODE_H = h(CODE);
// Freno a intentos de adivinar el código: por IP y también global (por si alguien rota IPs).
const WINDOW = 15 * 60000;
const fails = new Map();       // ip -> {n, since, until}
let globalFails = [];          // marcas de tiempo de intentos fallidos
let globalUntil = 0;
function pruneFails(now) {
  for (const [k, v] of fails) if (v.until < now && now - v.since > WINDOW) fails.delete(k);
  // si sigue muy grande, saco las más viejas (el Map conserva el orden de llegada)
  for (const k of fails.keys()) { if (fails.size <= 4000) break; fails.delete(k); }
  globalFails = globalFails.filter(t => now - t < WINDOW);
}
setInterval(() => pruneFails(Date.now()), 60000).unref();

function authorized(req, ip) {
  const now = Date.now();
  // Las conexiones que ya fallaron quedan bloqueadas sin mirar el código (así un bloqueo no revela aciertos).
  // El bloqueo global solo afecta a conexiones con fallos previos: tu celular, que nunca falló, sigue entrando.
  // (El puerto 8787 no está expuesto a internet: todo entra por Traefik, que agrega X-Forwarded-For.)
  const f = fails.get(ip);
  if (f && (f.until > now || globalUntil > now)) return 'blocked';
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  if (m && timingSafeEqual(h(m[1].trim()), CODE_H)) { fails.delete(ip); return 'ok'; }
  // Durante el bloqueo global, todo intento fallido recibe la misma respuesta "bloqueado".
  if (globalUntil > now) { recordFail(ip, now); return 'blocked'; }
  recordFail(ip, now);
  return 'no';
}

function recordFail(ip, now) {
  const f = fails.get(ip);
  const cur = f && now - f.since < WINDOW ? f : { n: 0, since: now, until: 0 };
  cur.n++;
  if (cur.n >= 8) cur.until = now + WINDOW;
  if (fails.size > 5000) pruneFails(now);
  fails.set(ip, cur);
  globalFails.push(now);
  if (globalFails.length > 1000) globalFails = globalFails.slice(-200);
  if (globalFails.filter(t => now - t < WINDOW).length >= 60) globalUntil = now + WINDOW;
}

// Detrás de Traefik, la IP real es la ÚLTIMA de X-Forwarded-For (la agrega el proxy; las anteriores las puede inventar el cliente).
function clientIp(req) {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
  return xff.length ? xff[xff.length - 1] : String(req.socket.remoteAddress || '');
}
function cors(req, res) {
  const o = req.headers.origin || '';
  if (ORIGINS.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o)) {
    res.setHeader('Access-Control-Allow-Origin', o);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
}
function send(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { reject(new Error('too_big')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// ---------- Claude Code ----------
let queue = Promise.resolve();
let waiting = 0;

function runClaude({ prompt, image, schema }) {
  const args = ['-p', '--tools', '', '--no-session-persistence', '--strict-mcp-config',
    '--disable-slash-commands', '--setting-sources', '', '--model', MODEL, '--system-prompt', SYSTEM];
  if (schema) args.push('--json-schema', JSON.stringify(schema));
  let input;
  if (image) {
    args.push('--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose');
    input = JSON.stringify({
      type: 'user',
      message: { role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: image.media_type, data: image.data } },
        { type: 'text', text: prompt }
      ] }
    }) + '\n';
  } else {
    args.push('--output-format', 'json');
    input = prompt;
  }
  return new Promise(resolve => {
    const child = spawn('claude', args, {
      cwd: WORK,
      env: { ...process.env, HOME, DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' },
      stdio: ['pipe', 'pipe', 'pipe']
    });
    let out = '', err = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), TIMEOUT_MS);
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('close', code => {
      clearTimeout(timer);
      // en stream-json la respuesta final es la línea con type "result"
      let result = null;
      for (const line of out.trim().split('\n').reverse()) {
        try { const j = JSON.parse(line); if (j.type === 'result') { result = j; break; } } catch { }
      }
      if (!result) try { result = JSON.parse(out); } catch { }
      resolve({ code, result, err: err.slice(-2000) });
    });
    child.stdin.end(input);
  });
}

function parseJsonLoose(s) {
  try { return JSON.parse(s); } catch { }
  const m = String(s || '').match(/\{[\s\S]*\}/);
  if (m) try { return JSON.parse(m[0]); } catch { }
  return null;
}

async function ask(body) {
  const prompt = String(body.prompt || '').slice(0, 60000);
  if (!prompt.trim()) return [400, { error: 'Falta la pregunta.' }];
  let image = null;
  if (body.image) {
    const mt = String(body.image.media_type || '');
    const data = String(body.image.data || '');
    if (!/^image\/(jpeg|png|webp|gif)$/.test(mt) || !/^[A-Za-z0-9+/=]+$/.test(data)) return [400, { error: 'Imagen inválida.' }];
    image = { media_type: mt, data };
  }
  const schema = body.schema && typeof body.schema === 'object' ? body.schema : null;

  const { code, result, err } = await runClaude({ prompt, image, schema });
  if (!result || result.is_error) {
    const msg = String(result?.result || err || 'sin respuesta');
    console.error('Claude falló:', code, msg.slice(0, 500));
    if (/limit|rate|429|quota/i.test(msg)) return [429, { error: 'Llegaste al límite de uso de tu plan de Claude por ahora. Probá más tarde.' }];
    if (/auth|oauth|login|token|401/i.test(msg)) return [502, { error: 'El servidor no pudo iniciar sesión en Claude. Hay que renovar el token.' }];
    return [502, { error: 'Claude no pudo responder. Probá de nuevo.' }];
  }
  addUse();
  const text = String(result.result || '');
  const data = schema ? (result.structured_output ?? parseJsonLoose(text)) : undefined;
  return [200, { text, data, used: used(), limit: LIMIT }];
}

// ---------- servidor ----------
const server = http.createServer(async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, 'http://x');
  const ip = clientIp(req);

  if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true });

  if (url.pathname === '/status' || url.pathname === '/ask') {
    const a = authorized(req, ip);
    if (a === 'blocked') return send(res, 429, { error: 'Demasiados intentos. Esperá 15 minutos.' });
    if (a !== 'ok') return send(res, 401, { error: 'Código de acceso incorrecto.' });
  }

  if (req.method === 'GET' && url.pathname === '/status') {
    return send(res, 200, { ok: true, used: used(), limit: LIMIT, model: MODEL, busy: waiting });
  }

  if (req.method === 'POST' && url.pathname === '/ask') {
    if (used() >= LIMIT) return send(res, 429, { error: `Llegaste al tope de hoy (${LIMIT} consultas). Mañana se renueva.` });
    if (waiting >= 3) return send(res, 503, { error: 'Estoy con otras consultas, probá en un ratito.' });
    let body;
    try { body = JSON.parse(await readBody(req)); } catch (e) {
      return send(res, e.message === 'too_big' ? 413 : 400, { error: e.message === 'too_big' ? 'La foto es muy grande.' : 'Pedido inválido.' });
    }
    waiting++;
    const job = queue.then(() => ask(body));
    queue = job.catch(() => { });
    try { const [st, obj] = await job; send(res, st, obj); }
    catch (e) { console.error(e); send(res, 500, { error: 'Error interno.' }); }
    finally { waiting--; }
    return;
  }

  send(res, 404, { error: 'No existe.' });
});

server.listen(PORT, () => console.log(`Mi Gym IA escuchando en :${PORT} · modelo ${MODEL} · tope ${LIMIT}/día`));

// ---------- Mantener despierto Supabase ----------
// El plan gratis pausa el proyecto tras 7 días sin actividad: cada 5 días hago una consulta mínima.
// (La URL y la clave publishable son públicas; las mismas que usa la app en js/config.js.)
const SB_URL = process.env.SUPABASE_URL || 'https://ruwxqqxoihfzazpaaarq.supabase.co';
const SB_KEY = process.env.SUPABASE_KEY || 'sb_publishable_HFLVCodmkULGY8VwV8bVTg_AyktSi4H';
const PING_EVERY = (+process.env.KEEPALIVE_DAYS || 5) * 86400000;
const PING_FILE = path.join(DATA, 'supabase-ping.json');
async function keepAlive() {
  let last = 0;
  try { last = JSON.parse(fs.readFileSync(PING_FILE, 'utf8')).at || 0; } catch { }
  if (Date.now() - last < PING_EVERY) return;
  try {
    const r = await fetch(`${SB_URL}/rest/v1/gym_docs?select=id&limit=1`, { headers: { apikey: SB_KEY } });
    console.log(`Supabase keep-alive: ${r.status}`);
    if (r.ok) fs.writeFileSync(PING_FILE, JSON.stringify({ at: Date.now() }));
  } catch (e) { console.error('Supabase keep-alive falló:', e.message); }
}
if (SB_URL && SB_KEY && process.env.KEEPALIVE_DAYS !== '0') {
  setTimeout(keepAlive, 60000).unref();                 // al arrancar (después de 1 minuto)
  setInterval(keepAlive, 3600000).unref();              // y reviso cada hora si ya pasaron los días
}
