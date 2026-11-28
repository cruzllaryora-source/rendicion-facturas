-- =====================================================================
-- Migración 01 — Usuarios con roles (administrador / operador)
-- Ejecutar UNA vez en Supabase → SQL Editor, después de schema.sql.
-- =====================================================================

-- Permisos para la clave de servicio (la usan las funciones seguras)
grant usage on schema public to service_role;
grant all on public.profiles, public.facturas, public.proveedores_adm to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Nuevas columnas del perfil
alter table public.profiles add column if not exists apellido text;
alter table public.profiles add column if not exists usuario  text;
alter table public.profiles add column if not exists rol      text not null default 'operador';
alter table public.profiles add column if not exists activo   boolean not null default true;

do $$ begin
  alter table public.profiles add constraint profiles_rol_check check (rol in ('administrador','operador'));
exception when duplicate_object then null; end $$;

create unique index if not exists profiles_usuario_key on public.profiles (lower(usuario));

-- Quien era dueña o ADM pasa a administrador
update public.profiles set rol = 'administrador' where es_duena or es_adm;
update public.profiles set usuario = split_part(email, '@', 1) where usuario is null;

-- Alta de perfil: los datos vienen de la función admin-usuarios.
-- Si todavía no hay ningún perfil, el primero queda como administrador.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nombre, apellido, usuario, email, rol, local)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'apellido',
    coalesce(new.raw_user_meta_data->>'usuario', split_part(new.email, '@', 1)),
    new.email,
    case when not exists (select 1 from public.profiles) then 'administrador'
         else coalesce(new.raw_user_meta_data->>'rol', 'operador') end,
    nullif(new.raw_user_meta_data->>'local', '')
  );
  return new;
end $$;

-- Permisos: administrador = rol administrador y activo
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select rol = 'administrador' and activo from public.profiles where id = auth.uid()), false)
$$;

-- is_duena() se mantiene por compatibilidad con las políticas existentes
create or replace function public.is_duena()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin()
$$;

-- Un administrador no puede quitarse a sí mismo el rol (para no quedar sin acceso)
create or replace function public.proteger_propio_rol()
returns trigger language plpgsql as $$
begin
  if new.id = auth.uid() and (new.rol <> old.rol or new.activo <> old.activo) then
    raise exception 'No podés cambiar tu propio rol ni desactivarte';
  end if;
  return new;
end $$;

drop trigger if exists proteger_propio_rol on public.profiles;
create trigger proteger_propio_rol before update on public.profiles
  for each row execute function public.proteger_propio_rol();
