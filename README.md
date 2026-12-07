# 🏋️ Mi Gym

App web para el gimnasio, pensada para el celular: rutina del día con imágenes de cada ejercicio, registro de pesos y repeticiones, temporizador de descanso, historial, récords y gráficos de progreso.

No necesita instalarse desde ninguna tienda: es una página web (HTML + JavaScript) que se publica gratis con **GitHub Pages** y se agrega a la pantalla de inicio como si fuera una app. Los datos se guardan en **Supabase** (en la nube) y funciona aunque no haya señal en el gimnasio.

---

## ✨ Qué tiene

| Pantalla | Qué hace |
|---|---|
| **Hoy** | Te muestra la rutina que te toca según el día, el entrenamiento en curso y cómo vas en la semana. |
| **Entrenamiento** | Anotás kg y reps serie por serie (con botones + / −). Muestra lo que hiciste **la última vez**, te sugiere subir el peso si completaste todo y arranca solo el **temporizador de descanso** (con sonido y vibración). La pantalla no se apaga mientras entrenás. |
| **Rutinas** | Plan semanal, crear / editar / duplicar rutinas, series, reps, descanso, notas, reordenar. |
| **Ejercicios** | 84 ejercicios en español con fotos del movimiento + buscador de la biblioteca completa (870+). Podés crear ejercicios propios con foto sacada con la cámara. |
| **Historial** | Calendario con los días entrenados, detalle de cada entrenamiento y corrección de series. |
| **Progreso** | Gráficos por ejercicio (1RM estimado, peso máximo, volumen), récords, peso corporal y series por músculo. |
| **Ajustes** | Cuenta y sincronización, descanso por defecto, calculadora de discos, calculadora de 1RM y backup. |

Tu rutina (Lunes/Jueves piernas y hombros, Martes/Viernes pecho y bíceps, Miércoles/Sábado espalda y tríceps) ya viene cargada. Las series y repeticiones son un punto de partida: cambialas desde **Rutinas**.

---

## 1️⃣ Configurar Supabase (la base de datos) — 5 minutos

1. Entrá a [supabase.com](https://supabase.com), creá una cuenta y un **New project** (plan gratis). Elegí una región cercana (por ejemplo *South America (São Paulo)*).
2. En el menú de la izquierda andá a **SQL Editor → New query**, pegá **todo** el contenido del archivo [`supabase.sql`](supabase.sql) y tocá **Run**. Eso crea la tabla y las reglas de seguridad.
3. Andá a **Project Settings → API** (o **API Keys**) y copiá:
   - **Project URL** (algo como `https://abcd1234.supabase.co`)
   - La clave **anon public** (o la **Publishable key**, que empieza con `sb_publishable_`)
4. Abrí el archivo [`js/config.js`](js/config.js) y pegalos:
   ```js
   window.GYM_CONFIG = {
     supabaseUrl: 'https://abcd1234.supabase.co',
     supabaseAnonKey: 'tu-clave-anon-o-publishable'
   };
   ```
   > Esa clave es pública por diseño: tus datos están protegidos por el login y por las reglas (RLS) del SQL. **Nunca** pegues la clave `service_role` / `secret`.
5. En **Authentication → URL Configuration** poné como **Site URL** la dirección de tu app en GitHub Pages (paso 2, por ejemplo `https://tuusuario.github.io/gym-app/`) y agregala también en **Redirect URLs**. Sirve para los emails de confirmación y de "olvidé mi contraseña".
6. *(Opcional, más cómodo)* En **Authentication → Sign In / Providers → Email** podés desactivar **Confirm email** para no tener que confirmar la cuenta por mail.

La primera vez que abras la app te va a pedir **Crear cuenta** (email + contraseña). Después queda la sesión iniciada.

📊 Para ver tus datos como tablas: en Supabase → **Table Editor** vas a encontrar las vistas `gym_series` (cada serie con fecha, ejercicio, kg y reps), `gym_entrenamientos` y `gym_peso_corporal`.

⚠️ En el plan gratis, si el proyecto pasa **7 días sin uso** Supabase lo pausa. No se pierde nada: entrás al panel y tocás **Restore**. Si vas al gimnasio todas las semanas no debería pasar.

> Sin configurar Supabase la app funciona igual en **modo local** (los datos quedan solo en ese celular). Si después configurás Supabase, al iniciar sesión se sube todo lo que ya tenías cargado.

---

## 2️⃣ Publicar con GitHub Pages

1. Creá un repositorio **público** en GitHub (por ejemplo `gym-app`) y subí todos los archivos de esta carpeta.
2. En el repo: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, rama `main`, carpeta `/ (root)` → **Save**.
3. En 1 o 2 minutos la app queda en `https://TU-USUARIO.github.io/gym-app/`.

## 3️⃣ Instalar en el celular

- **iPhone (Safari):** abrí el link → botón **Compartir** → **Agregar a pantalla de inicio**.
- **Android (Chrome):** abrí el link → menú **⋮** → **Instalar app** (o **Agregar a pantalla principal**).

Se abre a pantalla completa, con ícono, y funciona sin señal (lo que anotes se sube solo cuando vuelve la conexión).

---

## 🔄 Actualizar la app

Cuando cambies archivos y los subas a GitHub, abrí [`sw.js`](sw.js) y subí el número de `VERSION` (por ejemplo `mi-gym-v2`). Los celulares descargan la versión nueva en segundo plano y la muestran **la siguiente vez** que abras la app.

## 🧱 Cómo está hecha

- HTML + CSS + JavaScript puro (módulos ES), sin frameworks ni compilación.
- `js/store.js`: copia local en IndexedDB + sincronización con la tabla `gym_docs` de Supabase.
- `js/exercise-data.js`: biblioteca de ejercicios en español.
- `sw.js`: service worker para el modo sin conexión.
- Imágenes de ejercicios: [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (dominio público).

Para probarla en la compu: `python -m http.server 5517` dentro de la carpeta y abrí `http://localhost:5517`.
