-- =====================================================================
-- Migración 03 — Preferencias de cada usuario (orden y módulos ocultos del Inicio)
-- Ejecutar UNA vez en Supabase → SQL Editor, después de la migración 02.
-- =====================================================================

alter table public.profiles add column if not exists prefs jsonb not null default '{}'::jsonb;

-- Cada usuario guarda SOLO sus propias preferencias (no puede tocar rol, local ni módulos)
create or replace function public.guardar_preferencias(p jsonb)
returns void language sql security definer set search_path = public as $$
  update public.profiles set prefs = coalesce(p, '{}'::jsonb) where id = auth.uid();
$$;
revoke all on function public.guardar_preferencias(jsonb) from public, anon;
grant execute on function public.guardar_preferencias(jsonb) to authenticated;

select id, usuario, prefs from public.profiles;
