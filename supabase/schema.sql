-- =====================================================================
-- Rendición de facturas — esquema para Supabase
-- Pegar TODO este archivo en Supabase → SQL Editor → New query → Run
-- =====================================================================

-- ---------- Perfiles (una fila por persona que usa la app) ----------
create table if not exists public.profiles (
  id         uuid primary key references auth.users on delete cascade,
  nombre     text,
  email      text,
  local      text,                       -- local asignado al encargado (null = sin asignar)
  es_adm     boolean not null default false,  -- ADM: ve y paga todo
  es_duena   boolean not null default false,  -- dueña: además asigna roles y proveedores
  alta       timestamptz not null default now()
);

-- La primera cuenta que se crea queda como dueña automáticamente.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nombre, email, es_duena)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)),
    new.email,
    not exists (select 1 from public.profiles)
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Ayudantes de permisos
create or replace function public.is_duena()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select es_duena from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select es_adm or es_duena from public.profiles where id = auth.uid()), false)
$$;

-- ---------- Facturas ----------
create table if not exists public.facturas (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  local       text not null,
  fecha       date not null,
  proveedor   text not null,
  tipo_comp   text,
  nro         text,
  monto       numeric(14,2) not null check (monto > 0),
  pago        text not null check (pago in ('caja','adm')),
  estado      text not null check (estado in ('pagada-caja','pendiente','pagada')),
  vence       date,
  obs         text,
  alertas     jsonb not null default '[]'::jsonb,
  verificada  boolean not null default false,
  lectura     jsonb,
  foto_path   text,
  pago_fecha  date,
  pago_medio  text,
  pago_ref    text,
  pagado_por  uuid references public.profiles(id),
  creado_en   timestamptz not null default now()
);
create index if not exists facturas_owner_idx on public.facturas(owner);
create index if not exists facturas_fecha_idx on public.facturas(fecha);

-- ---------- Proveedores que suele pagar ADM ----------
create table if not exists public.proveedores_adm (
  id      bigint generated always as identity primary key,
  nombre  text not null unique
);

-- ---------- Acceso desde la app (solo usuarios con sesión; las filas las filtra RLS) ----------
grant usage on schema public to anon, authenticated;
grant select, update                 on public.profiles        to authenticated;
grant select, insert, update, delete on public.facturas        to authenticated;
grant select, insert, delete         on public.proveedores_adm to authenticated;
grant execute on function public.is_admin(), public.is_duena() to authenticated;

-- ---------- Seguridad por filas (RLS) ----------
alter table public.profiles        enable row level security;
alter table public.facturas        enable row level security;
alter table public.proveedores_adm enable row level security;

-- Perfiles: cada uno ve el suyo; ADM y dueña ven todos; solo la dueña cambia roles/locales.
drop policy if exists "ver perfiles" on public.profiles;
create policy "ver perfiles" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists "duena edita perfiles" on public.profiles;
create policy "duena edita perfiles" on public.profiles for update to authenticated
  using (public.is_duena()) with check (public.is_duena());

-- Facturas: el encargado ve y carga las suyas; ADM y dueña ven, pagan y borran todas.
drop policy if exists "ver facturas" on public.facturas;
create policy "ver facturas" on public.facturas for select to authenticated
  using (owner = auth.uid() or public.is_admin());
drop policy if exists "cargar facturas" on public.facturas;
create policy "cargar facturas" on public.facturas for insert to authenticated
  with check (owner = auth.uid());
drop policy if exists "adm actualiza facturas" on public.facturas;
create policy "adm actualiza facturas" on public.facturas for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "adm borra facturas" on public.facturas;
create policy "adm borra facturas" on public.facturas for delete to authenticated
  using (public.is_admin());

-- Proveedores ADM: todos los ven; solo la dueña los cambia.
drop policy if exists "ver proveedores" on public.proveedores_adm;
create policy "ver proveedores" on public.proveedores_adm for select to authenticated using (true);
drop policy if exists "duena agrega proveedores" on public.proveedores_adm;
create policy "duena agrega proveedores" on public.proveedores_adm for insert to authenticated
  with check (public.is_duena());
drop policy if exists "duena quita proveedores" on public.proveedores_adm;
create policy "duena quita proveedores" on public.proveedores_adm for delete to authenticated
  using (public.is_duena());

-- ---------- Fotos de las facturas (Storage, privado) ----------
insert into storage.buckets (id, name, public)
values ('facturas', 'facturas', false)
on conflict (id) do nothing;

-- Cada persona sube a su propia carpeta: <su id>/<archivo>.jpg
drop policy if exists "subir fotos propias" on storage.objects;
create policy "subir fotos propias" on storage.objects for insert to authenticated
  with check (bucket_id = 'facturas' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "ver fotos" on storage.objects;
create policy "ver fotos" on storage.objects for select to authenticated
  using (bucket_id = 'facturas' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists "adm borra fotos" on storage.objects;
create policy "adm borra fotos" on storage.objects for delete to authenticated
  using (bucket_id = 'facturas' and public.is_admin());

-- ---------- Tiempo real (la app se actualiza sola) ----------
do $$
begin
  begin alter publication supabase_realtime add table public.facturas;        exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.proveedores_adm; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.profiles;        exception when duplicate_object then null; end;
end $$;
