-- ─────────────────────────────────────────────────────────────
--  Mi Gym · base de datos en Supabase
--  Pegá TODO este archivo en Supabase → SQL Editor → New query → Run.
--  Se puede volver a ejecutar sin problema.
-- ─────────────────────────────────────────────────────────────

-- Tabla principal: cada rutina, entrenamiento, ejercicio propio,
-- registro de peso y ajuste se guarda como una fila.
create table if not exists public.gym_docs (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id         text        not null,
  kind       text        not null,          -- routine | session | exercise | body | settings
  data       jsonb       not null default '{}'::jsonb,
  deleted    boolean     not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists gym_docs_user_updated on public.gym_docs (user_id, updated_at);

-- La fecha de modificación la pone el servidor (sirve para sincronizar)
create or replace function public.gym_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists gym_docs_touch on public.gym_docs;
create trigger gym_docs_touch before insert or update on public.gym_docs
  for each row execute function public.gym_touch();

-- Seguridad: cada usuario solo ve y modifica SUS filas
alter table public.gym_docs enable row level security;

drop policy if exists "gym_docs_select_own" on public.gym_docs;
drop policy if exists "gym_docs_insert_own" on public.gym_docs;
drop policy if exists "gym_docs_update_own" on public.gym_docs;
drop policy if exists "gym_docs_delete_own" on public.gym_docs;

create policy "gym_docs_select_own" on public.gym_docs
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "gym_docs_insert_own" on public.gym_docs
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "gym_docs_update_own" on public.gym_docs
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "gym_docs_delete_own" on public.gym_docs
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ─────────────────────────────────────────────────────────────
--  Vistas para mirar tus datos como tablas en el panel de Supabase
--  (Table Editor → gym_series / gym_entrenamientos / gym_peso_corporal)
-- ─────────────────────────────────────────────────────────────
create or replace view public.gym_entrenamientos with (security_invoker = on) as
select
  d.user_id,
  (d.data ->> 'date')::date                                   as fecha,
  d.data ->> 'routineName'                                    as rutina,
  round((((d.data ->> 'end')::bigint - (d.data ->> 'start')::bigint) / 60000.0)::numeric) as minutos,
  jsonb_array_length(coalesce(d.data -> 'entries', '[]'::jsonb)) as ejercicios,
  d.data ->> 'notes'                                          as notas
from public.gym_docs d
where d.kind = 'session' and not d.deleted;

create or replace view public.gym_series with (security_invoker = on) as
select
  d.user_id,
  (d.data ->> 'date')::date        as fecha,
  d.data ->> 'routineName'         as rutina,
  e.value ->> 'name'               as ejercicio,
  s.ord                            as serie,
  (s.value ->> 'w')::numeric       as kg,
  (s.value ->> 'r')::int           as reps
from public.gym_docs d
cross join lateral jsonb_array_elements(coalesce(d.data -> 'entries', '[]'::jsonb)) as e(value)
cross join lateral jsonb_array_elements(coalesce(e.value -> 'sets', '[]'::jsonb)) with ordinality as s(value, ord)
where d.kind = 'session' and not d.deleted;

create or replace view public.gym_peso_corporal with (security_invoker = on) as
select d.user_id, (d.data ->> 'date')::date as fecha, (d.data ->> 'kg')::numeric as kg
from public.gym_docs d
where d.kind = 'body' and not d.deleted;
