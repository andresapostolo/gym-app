// Control automático: Docker lo corre cada minuto. Si falla 3 veces seguidas, reinicia el servicio.
// Entra por la IP de red del contenedor (no por 127.0.0.1) para detectar también si quedó sin red.
import os from 'node:os';

const net = Object.values(os.networkInterfaces()).flat().find(i => i.family === 'IPv4' && !i.internal);
if (!net) { console.error('sin red'); process.exit(1); }
try {
  const r = await fetch(`http://${net.address}:${+process.env.PORT || 8787}/health`, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
} catch (e) { console.error(e.cause?.code || e.message); process.exit(1); }
