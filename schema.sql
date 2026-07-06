-- ============================================================================
-- TareasDelHogar · Schema completo (multi-familia)
-- ============================================================================
-- Correr UNA sola vez, entero, en: Supabase Dashboard → tu proyecto nuevo →
-- SQL Editor → New query → pegar todo esto → Run.
--
-- Este proyecto no usa Supabase CLI/migraciones: es este único archivo,
-- pensado para correr de punta a punta sobre un proyecto de Supabase recién
-- creado (vacío). Si en algún momento necesitás volver a correrlo (por
-- ejemplo en un ambiente de pruebas), es seguro: todo usa "if not exists" /
-- "or replace" / "drop policy if exists".
--
-- Qué cambia respecto a la versión "de una sola familia":
-- Antes, todas las policies eran "using (true)": cualquier usuario logueado
-- veía TODO (todas las tareas, todo el historial, todos los perfiles),
-- porque solo existía una familia usando la app. Ahora puede haber muchas
-- familias en el mismo proyecto de Supabase, así que cada tabla tiene una
-- columna family_id y cada policy filtra "solo lo de tu propia familia".
-- Ver la función current_family_id() más abajo, que es la pieza clave de
-- todo el aislamiento entre familias.
-- ============================================================================

create extension if not exists pgcrypto;

-- ============================================================================
-- 1) FAMILIES
-- ============================================================================
-- Cada fila es una familia. "code" es el código de 4 dígitos que la gente
-- usa para unirse (se muestra siempre arriba, en el header y en Ajustes).
-- "admin_pin_hash" es el código de administrador que se pide para borrar a
-- un integrante (nunca se guarda en texto plano, se compara con crypt()).
create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  admin_pin_hash text not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.families enable row level security;

-- ============================================================================
-- 2) PROFILES
-- ============================================================================
-- family_id empieza en null: recién se completa cuando la persona crea o se
-- une a una familia (ver create_family / join_family_by_code más abajo).
-- Que esto viva en la base (y no en localStorage) es lo que hace que, una
-- vez adentro de una familia, la persona siga estando adentro aunque cierre
-- la app, cambie de celular, etc.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  family_id uuid references public.families(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- ----------------------------------------------------------------------------
-- current_family_id(): la pieza central del aislamiento entre familias.
-- ----------------------------------------------------------------------------
-- "security definer" + "set search_path = public" hace que esta función
-- corra con permisos elevados y consulte profiles SIN pasar por RLS (si no,
-- tendríamos recursión: una policy de profiles que a su vez consulta
-- profiles). Así, cualquier policy de cualquier tabla puede comparar
-- "family_id = public.current_family_id()" para saber si esa fila
-- pertenece a la familia del usuario logueado.
create or replace function public.current_family_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select family_id from public.profiles where id = auth.uid()
$$;

grant execute on function public.current_family_id() to authenticated;

-- profiles: policies -----------------------------------------------------
-- Ves tu propio perfil siempre (aunque todavía no tengas familia, para que
-- la pantalla de "crear o unirme" pueda funcionar), y además ves a los
-- demás integrantes de tu misma familia.
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select"
on public.profiles
for select
to authenticated
using (id = auth.uid() or family_id = public.current_family_id());

-- Cada quien crea únicamente su propia fila (al completar su nombre después
-- de registrarse).
drop policy if exists "profiles_insert_propio" on public.profiles;
create policy "profiles_insert_propio"
on public.profiles
for insert
to authenticated
with check (id = auth.uid());

-- A propósito NO hay policy de UPDATE para el cliente: family_id solo se
-- puede asignar a través de create_family / join_family_by_code (que son
-- security definer y no dependen de esta policy). Esto evita que alguien
-- intente pegarle un "update profiles set family_id = ..." directo desde
-- la consola del navegador para meterse en una familia sin el código.

-- families: policies -------------------------------------------------------
-- Importante: NO hay forma de listar todas las familias. Solo podés ver la
-- fila de tu propia familia (una vez que family_id ya está seteado). La
-- búsqueda por código al unirte pasa entera por dentro de la función
-- join_family_by_code, que sí puede leer la tabla (por ser security
-- definer) sin necesidad de exponer una policy de SELECT abierta.
drop policy if exists "families_select_propia" on public.families;
create policy "families_select_propia"
on public.families
for select
to authenticated
using (id = public.current_family_id());

-- No hay policies de insert/update/delete para el cliente: todo pasa por
-- las funciones de abajo.

-- ----------------------------------------------------------------------------
-- create_family(): crea la familia, genera un código de 4 dígitos único y
-- deja a quien la crea como su primer integrante.
-- ----------------------------------------------------------------------------
create or replace function public.create_family(p_name text, p_pin text)
returns public.families
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_family public.families;
  v_attempts int := 0;
begin
  if auth.uid() is null then
    raise exception 'No autenticado.';
  end if;
  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'Poné un nombre para la familia.';
  end if;
  if p_pin is null or length(trim(p_pin)) < 4 then
    raise exception 'El código de administrador debe tener al menos 4 caracteres.';
  end if;
  if exists (select 1 from public.profiles where id = auth.uid() and family_id is not null) then
    raise exception 'Ya pertenecés a una familia.';
  end if;

  loop
    v_code := lpad(floor(random() * 10000)::int::text, 4, '0');
    v_attempts := v_attempts + 1;
    exit when not exists (select 1 from public.families where code = v_code) or v_attempts > 30;
  end loop;
  if v_attempts > 30 then
    raise exception 'No se pudo generar un código único, probá de nuevo.';
  end if;

  insert into public.families (name, code, admin_pin_hash, created_by)
  values (trim(p_name), v_code, crypt(trim(p_pin), gen_salt('bf')), auth.uid())
  returning * into v_family;

  update public.profiles set family_id = v_family.id where id = auth.uid();

  return v_family;
end;
$$;

grant execute on function public.create_family(text, text) to authenticated;

-- ----------------------------------------------------------------------------
-- join_family_by_code(): valida el código puertas adentro (nunca se expone
-- la tabla families para buscar por código desde el cliente) y suma a la
-- persona a esa familia.
-- ----------------------------------------------------------------------------
create or replace function public.join_family_by_code(p_code text)
returns public.families
language plpgsql
security definer
set search_path = public
as $$
declare
  v_family public.families;
begin
  if auth.uid() is null then
    raise exception 'No autenticado.';
  end if;
  if exists (select 1 from public.profiles where id = auth.uid() and family_id is not null) then
    raise exception 'Ya pertenecés a una familia.';
  end if;

  select * into v_family from public.families where code = trim(p_code);
  if v_family is null then
    raise exception 'Ese código no corresponde a ninguna familia.';
  end if;

  update public.profiles set family_id = v_family.id where id = auth.uid();

  return v_family;
end;
$$;

grant execute on function public.join_family_by_code(text) to authenticated;

-- ----------------------------------------------------------------------------
-- leave_family(): por si alguien quiere salir de la familia actual (queda
-- con family_id en null, vuelve a ver la pantalla de crear/unirse). No borra
-- su historial dentro de esa familia, por si vuelve a entrar después.
-- ----------------------------------------------------------------------------
create or replace function public.leave_family()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'No autenticado.';
  end if;
  update public.profiles set family_id = null where id = auth.uid();
end;
$$;

grant execute on function public.leave_family() to authenticated;

-- ============================================================================
-- 3) TASKS
-- ============================================================================
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null,
  points integer not null default 1,
  created_at timestamptz not null default now()
);

alter table public.tasks enable row level security;

drop policy if exists "tasks_select_familia" on public.tasks;
create policy "tasks_select_familia"
on public.tasks for select to authenticated
using (family_id = public.current_family_id());

drop policy if exists "tasks_insert_familia" on public.tasks;
create policy "tasks_insert_familia"
on public.tasks for insert to authenticated
with check (family_id = public.current_family_id());

drop policy if exists "tasks_delete_familia" on public.tasks;
create policy "tasks_delete_familia"
on public.tasks for delete to authenticated
using (family_id = public.current_family_id());

-- ============================================================================
-- 4) EXCLUSIONS
-- ============================================================================
create table if not exists public.exclusions (
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  primary key (task_id, user_id)
);

alter table public.exclusions enable row level security;

drop policy if exists "exclusions_select_familia" on public.exclusions;
create policy "exclusions_select_familia"
on public.exclusions for select to authenticated
using (family_id = public.current_family_id());

drop policy if exists "exclusions_insert_familia" on public.exclusions;
create policy "exclusions_insert_familia"
on public.exclusions for insert to authenticated
with check (family_id = public.current_family_id());

drop policy if exists "exclusions_delete_familia" on public.exclusions;
create policy "exclusions_delete_familia"
on public.exclusions for delete to authenticated
using (family_id = public.current_family_id());

-- ============================================================================
-- 5) COMPLETIONS
-- ============================================================================
-- "points" permite guardar un valor propio (el x2 de una cesión aceptada) en
-- vez de depender siempre de tasks.points.
create table if not exists public.completions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  points integer,
  completed_at timestamptz not null default now()
);

alter table public.completions enable row level security;

drop policy if exists "completions_select_familia" on public.completions;
create policy "completions_select_familia"
on public.completions for select to authenticated
using (family_id = public.current_family_id());

-- Un usuario solo puede insertar su propia completion, dentro de su propia
-- familia, y con points en null (el override x2 solo lo pone la función
-- accept_task_transfer, que corre con permisos elevados).
drop policy if exists "completions_insert_propio" on public.completions;
create policy "completions_insert_propio"
on public.completions for insert to authenticated
with check (
  user_id = auth.uid()
  and points is null
  and family_id = public.current_family_id()
);

-- No hay policy de UPDATE ni DELETE a propósito (igual que en la versión
-- original): con RLS activo y sin policy, quedan bloqueadas para todos.

-- ============================================================================
-- 6) POINT_ADJUSTMENTS
-- ============================================================================
create table if not exists public.point_adjustments (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  points integer not null,
  reason text,
  created_at timestamptz not null default now()
);

alter table public.point_adjustments enable row level security;

drop policy if exists "adjustments_select_familia" on public.point_adjustments;
create policy "adjustments_select_familia"
on public.point_adjustments for select to authenticated
using (family_id = public.current_family_id());
-- No hay policy de insert directa: solo se crean vía accept_task_transfer.

-- ============================================================================
-- 7) TASK_TRANSFERS
-- ============================================================================
-- kind = 'cesion'       -> si el otro acepta, se lleva el doble de puntos de
--                          la tarea y quien cede pierde 1.
-- kind = 'reasignacion' -> "no está" o "no puede hacerla": no hay ningún
--                          cambio de puntos.
create table if not exists public.task_transfers (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  from_user uuid not null references public.profiles(id) on delete cascade,
  to_user uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','rejected','cancelled')),
  kind text not null default 'cesion' check (kind in ('cesion', 'reasignacion')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

alter table public.task_transfers enable row level security;

drop policy if exists "transfers_select_familia" on public.task_transfers;
create policy "transfers_select_familia"
on public.task_transfers for select to authenticated
using (family_id = public.current_family_id());

-- Cesión con puntos: solo la propia persona la puede ofrecer (mueve sus
-- puntos). Reasignación sin puntos: cualquiera de la familia puede
-- iniciarla en nombre de otro (ej. está dormido), porque no mueve puntos y
-- quien la recibe igual tiene que aceptarla desde su propio usuario.
drop policy if exists "transfers_insert_familia" on public.task_transfers;
create policy "transfers_insert_familia"
on public.task_transfers for insert to authenticated
with check (
  family_id = public.current_family_id()
  and (
    (kind = 'cesion' and from_user = auth.uid())
    or (kind = 'reasignacion' and to_user <> from_user)
  )
);

drop policy if exists "transfers_update_involucrados" on public.task_transfers;
create policy "transfers_update_involucrados"
on public.task_transfers for update to authenticated
using (from_user = auth.uid() or to_user = auth.uid())
with check (from_user = auth.uid() or to_user = auth.uid());

-- ----------------------------------------------------------------------------
-- accept_task_transfer / reject_task_transfer: security definer porque
-- tocan filas de otro usuario, pero validan todo puertas adentro.
-- ----------------------------------------------------------------------------
create or replace function public.accept_task_transfer(transfer_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  t record;
  tsk record;
begin
  select * into t from public.task_transfers where id = transfer_id for update;

  if t is null then
    raise exception 'La transferencia no existe.';
  end if;
  if t.status <> 'pending' then
    raise exception 'Esta transferencia ya fue resuelta.';
  end if;
  if t.to_user <> auth.uid() then
    raise exception 'Solo quien recibe la tarea puede aceptarla.';
  end if;

  select * into tsk from public.tasks where id = t.task_id;
  if tsk is null then
    raise exception 'La tarea ya no existe.';
  end if;

  if t.kind = 'reasignacion' then
    insert into public.completions (family_id, task_id, user_id)
    values (t.family_id, t.task_id, t.to_user);
  else
    insert into public.completions (family_id, task_id, user_id, points)
    values (t.family_id, t.task_id, t.to_user, tsk.points * 2);

    insert into public.point_adjustments (family_id, user_id, points, reason)
    values (t.family_id, t.from_user, -1, 'Cedió "' || tsk.name || '"');
  end if;

  update public.task_transfers
  set status = 'accepted', resolved_at = now()
  where id = transfer_id;
end;
$$;

create or replace function public.reject_task_transfer(transfer_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  t record;
begin
  select * into t from public.task_transfers where id = transfer_id for update;
  if t is null then
    raise exception 'La transferencia no existe.';
  end if;
  if t.status <> 'pending' then
    raise exception 'Esta transferencia ya fue resuelta.';
  end if;
  if t.to_user <> auth.uid() then
    raise exception 'Solo quien recibe la tarea puede rechazarla.';
  end if;

  update public.task_transfers
  set status = 'rejected', resolved_at = now()
  where id = transfer_id;
end;
$$;

grant execute on function public.accept_task_transfer(uuid) to authenticated;
grant execute on function public.reject_task_transfer(uuid) to authenticated;

-- ============================================================================
-- 8) TASK_ASSIGNMENTS
-- ============================================================================
-- Decisión de "a quién le toca" ya guardada, esperando resolución. Solo
-- puede existir UNA decisión pendiente por tarea (índice único): mientras
-- haya una sin resolver, no se puede volver a sortear esa tarea.
create table if not exists public.task_assignments (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create unique index if not exists task_assignments_una_por_tarea
  on public.task_assignments (task_id);

alter table public.task_assignments enable row level security;

drop policy if exists "assignments_select_familia" on public.task_assignments;
create policy "assignments_select_familia"
on public.task_assignments for select to authenticated
using (family_id = public.current_family_id());

-- Cualquiera de la familia puede guardar o borrar una decisión (quien toca
-- "Decidir quién la hace" no siempre es a quien termina tocándole la
-- tarea, y "no está / no puede" lo puede resolver cualquiera).
drop policy if exists "assignments_insert_familia" on public.task_assignments;
create policy "assignments_insert_familia"
on public.task_assignments for insert to authenticated
with check (family_id = public.current_family_id());

drop policy if exists "assignments_delete_familia" on public.task_assignments;
create policy "assignments_delete_familia"
on public.task_assignments for delete to authenticated
using (family_id = public.current_family_id());

-- No hace falta policy de UPDATE: una fila nunca se edita, solo se crea y
-- se borra.

-- ============================================================================
-- 9) DELETE_FAMILY_MEMBER
-- ============================================================================
-- Acción sensible: borra a un integrante de tu propia familia (y, en
-- cascada, todo su historial de tareas y puntos dentro de ella). Pide el
-- código de administrador que se definió al crear la familia (comparado
-- con crypt(), nunca en texto plano).
create or replace function public.delete_family_member(target_user_id uuid, code text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_family_id uuid;
  v_target_family_id uuid;
  v_pin_hash text;
begin
  if auth.uid() is null then
    raise exception 'No autenticado.';
  end if;

  select family_id into v_family_id from public.profiles where id = auth.uid();
  if v_family_id is null then
    raise exception 'No pertenecés a ninguna familia.';
  end if;

  select family_id into v_target_family_id from public.profiles where id = target_user_id;
  if v_target_family_id is null or v_target_family_id <> v_family_id then
    raise exception 'Esa persona no pertenece a tu familia.';
  end if;

  select admin_pin_hash into v_pin_hash from public.families where id = v_family_id;
  if v_pin_hash is null or v_pin_hash <> crypt(code, v_pin_hash) then
    raise exception 'Código incorrecto.';
  end if;

  delete from public.profiles where id = target_user_id;
end;
$$;

grant execute on function public.delete_family_member(uuid, text) to authenticated;

-- ============================================================================
-- 10) REALTIME
-- ============================================================================
-- Para que los cambios se reflejen solos en todas las pantallas (sin
-- refrescar a mano), hay que habilitar Realtime para estas tablas:
-- Supabase Dashboard → Database → Replication → agregar a la publicación
-- "supabase_realtime": tasks, profiles, exclusions, completions,
-- point_adjustments, task_transfers, task_assignments.
--
-- También se puede hacer por SQL descomentando esto (requiere que la
-- publicación ya exista, que es lo normal en un proyecto nuevo):
--
-- alter publication supabase_realtime add table
--   public.tasks,
--   public.profiles,
--   public.exclusions,
--   public.completions,
--   public.point_adjustments,
--   public.task_transfers,
--   public.task_assignments;
