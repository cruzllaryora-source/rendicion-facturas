-- =====================================================================
-- Migración 04 — El operador solo puede cargar facturas en SU sucursal
-- Ejecutar UNA vez en Supabase → SQL Editor, después de la migración 03.
-- =====================================================================

drop policy if exists "cargar facturas" on public.facturas;
create policy "cargar facturas" on public.facturas for insert to authenticated
  with check (
    owner = auth.uid()
    and public.tiene_modulo('facturas')
    and (public.is_admin()
         or local = (select p.local from public.profiles p where p.id = auth.uid()))
  );

select policyname, with_check from pg_policies where tablename = 'facturas' and policyname = 'cargar facturas';
