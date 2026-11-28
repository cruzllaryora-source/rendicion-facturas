-- =====================================================================
-- Migración 02 — Módulos habilitados por usuario
-- Ejecutar UNA vez en Supabase → SQL Editor, después de la migración 01.
-- Los administradores ven todos los módulos; los operadores solo los de su lista.
-- =====================================================================

alter table public.profiles add column if not exists modulos text[] not null default '{facturas}';

-- ¿El usuario actual puede usar este módulo?
create or replace function public.tiene_modulo(m text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select activo and (rol = 'administrador' or m = any(modulos))
                   from public.profiles where id = auth.uid()), false)
$$;
grant execute on function public.tiene_modulo(text) to authenticated, service_role;

-- Facturas: además de ser suyas, el usuario tiene que tener habilitado el módulo
drop policy if exists "ver facturas" on public.facturas;
create policy "ver facturas" on public.facturas for select to authenticated
  using ((owner = auth.uid() and public.tiene_modulo('facturas')) or public.is_admin());
drop policy if exists "cargar facturas" on public.facturas;
create policy "cargar facturas" on public.facturas for insert to authenticated
  with check (owner = auth.uid() and public.tiene_modulo('facturas'));

-- Fotos de facturas: mismo control
drop policy if exists "subir fotos propias" on storage.objects;
create policy "subir fotos propias" on storage.objects for insert to authenticated
  with check (bucket_id = 'facturas' and (storage.foldername(name))[1] = auth.uid()::text
              and public.tiene_modulo('facturas'));

select id, nombre, usuario, rol, modulos from public.profiles;
