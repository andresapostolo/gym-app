# Servidor de IA de Mi Gym

Servicio chiquito que recibe las preguntas de la app y se las pasa a **Claude Code**, que usa tu cuenta de Claude.
Claude corre **sin herramientas**: no puede ejecutar comandos ni leer archivos del servidor, solo responde texto.

Se despliega en Easypanel como una app nueva (build desde este repo, carpeta `/server`, con el `Dockerfile`).

## Variables de entorno

| Variable | Qué es |
|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | Token de tu cuenta de Claude. Se saca en tu PC con `claude setup-token`. **Nunca lo subas al repo.** |
| `GYM_ACCESS_CODE` | Código de acceso personal (mínimo 20 caracteres al azar, con letras y números). Es el mismo que cargás en la app → Ajustes → Inteligencia artificial. |
| `DAILY_LIMIT` | Tope de consultas por día (por defecto 40). |
| `CLAUDE_MODEL` | `sonnet` (por defecto), `opus` o `haiku`. |
| `ALLOWED_ORIGINS` | Desde qué webs se acepta (por defecto `https://andresapostolo.github.io`). |
| `KEEPALIVE_DAYS` | Cada cuántos días consulta Supabase para que el plan gratis no lo pause (por defecto 5; `0` lo apaga). |

Puerto interno: el que diga la variable `PORT` (Easypanel pone **80**; si no, 8787). En el dominio de Easypanel usá protocolo **HTTP** y ese puerto. Montar un volumen en `/data` para que el contador diario sobreviva a los reinicios (opcional).

## Endpoints

- `GET /health` → `{ ok: true }`
- `GET /status` (con `Authorization: Bearer <código>`) → consultas usadas hoy
- `POST /ask` (con código) → `{ prompt, image?, schema? }` → `{ text, data?, used, limit }`

Control automático: `health.mjs` corre cada minuto dentro del contenedor (`HEALTHCHECK` del Dockerfile). Si falla 3 veces seguidas, Docker reinicia solo este servicio.
