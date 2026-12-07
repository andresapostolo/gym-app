// ─────────────────────────────────────────────────────────────
//  Configuración de Supabase (base de datos en la nube)
//
//  1. Entrá a supabase.com → tu proyecto → Project Settings → API
//  2. Copiá "Project URL" y la clave "anon public" y pegalas abajo.
//
//  Si lo dejás vacío, la app funciona igual en "modo local"
//  (los datos quedan solo en este celular).
//  La clave "anon" es pública por diseño: tus datos están protegidos
//  por el login y las reglas de seguridad (RLS) del archivo supabase.sql.
// ─────────────────────────────────────────────────────────────
window.GYM_CONFIG = {
  supabaseUrl: 'https://ruwxqqxoihfzazpaaarq.supabase.co',
  supabaseAnonKey: 'sb_publishable_HFLVCodmkULGY8VwV8bVTg_AyktSi4H'
};
