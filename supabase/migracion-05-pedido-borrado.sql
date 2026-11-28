-- =====================================================================
-- Migración 05 — El operador pide borrar un gasto; un administrador lo autoriza
-- Ejecutar UNA vez en Supabase → SQL Editor, después de la migración 04.
-- =====================================================================

alter table public.facturas add column if not exists borrado_pedido_en  timestamptz;
alter table public.facturas add column if not exists borrado_pedido_por uuid references public.profiles(id);
alter table public.facturas add column if not exists borrado_motivo     text;

-- Pedir (o cancelar) el borrado de un gasto propio. No borra nada: solo lo marca.
-- El borrado real lo hace un administrador (política "adm borra facturas").
create or replace function public.pedir_borrado(p_id uuid, p_motivo text default null, p_cancelar boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.facturas
     set borrado_pedido_en  = case when p_cancelar then null else now() end,
         borrado_pedido_por = case when p_cancelar then null else auth.uid() end,
         borrado_motivo     = case when p_cancelar then null else nullif(trim(coalesce(p_motivo, '')), '') end
   where id = p_id
     and ((owner = auth.uid() and public.tiene_modulo('facturas')) or public.is_admin());
  if not found then
    raise exception 'No podés pedir el borrado de este gasto';
  end if;
end $$;
revoke all on function public.pedir_borrado(uuid, text, boolean) from public, anon;
grant execute on function public.pedir_borrado(uuid, text, boolean) to authenticated;

select column_name from information_schema.columns
 where table_name = 'facturas' and column_name like 'borrado%';
