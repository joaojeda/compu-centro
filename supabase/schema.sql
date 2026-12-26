-- Compu Centro — Step 4
-- Run in Supabase SQL Editor. The frontend never contains a service_role key.
-- Admin setup: Supabase Dashboard -> Authentication -> Users -> Add User.
-- Use joaquinojeda678@gmail.com, choose the password manually, and disable public sign-up.
-- The frontend intentionally does not contain credentials or a password.

create extension if not exists pgcrypto;

create table if not exists public.stock_items (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  nombre text not null check (length(trim(nombre)) > 0),
  costo_compra numeric(14,2) not null check (costo_compra > 0),
  estado text not null check (estado in ('disponible', 'vendido')),
  fecha_compra date not null,
  fecha_venta date,
  precio_venta numeric(14,2) check (precio_venta is null or precio_venta > 0),
  imagen_url text,
  created_at timestamptz not null default now()
);

create unique index if not exists stock_items_id_user_uidx on public.stock_items(id, user_id);

create table if not exists public.movimientos (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null check (tipo in ('venta', 'compra_stock', 'gasto', 'compra_usdt', 'venta_usdt', 'ajuste_caja')),
  descripcion text not null check (length(trim(descripcion)) > 0),
  monto_ars numeric(14,2) not null,
  monto_usdt numeric(14,6) check (monto_usdt is null or monto_usdt > 0),
  cotizacion numeric(14,4) check (cotizacion is null or cotizacion > 0),
  cuenta_ajuste text check (cuenta_ajuste is null or cuenta_ajuste in ('ars', 'usdt')),
  accion_ajuste text check (accion_ajuste is null or accion_ajuste in ('ingreso', 'egreso')),
  categoria text,
  metodo_pago text,
  stock_item_id text,
  stock_item_ids text[],
  fecha date not null,
  created_at timestamptz not null default now()
);

create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  venta_cotizacion numeric(14,4) not null check (venta_cotizacion > 0),
  updated_at timestamptz not null default now()
);

alter table public.user_preferences enable row level security;
drop policy if exists "user_preferences_select_own" on public.user_preferences;
drop policy if exists "user_preferences_insert_own" on public.user_preferences;
drop policy if exists "user_preferences_update_own" on public.user_preferences;
create policy "user_preferences_select_own" on public.user_preferences for select to authenticated using ((select auth.uid()) = user_id);
create policy "user_preferences_insert_own" on public.user_preferences for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "user_preferences_update_own" on public.user_preferences for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

alter table public.movimientos add column if not exists cuenta_ajuste text;
alter table public.movimientos add column if not exists accion_ajuste text;
alter table public.movimientos drop constraint if exists movimientos_monto_ars_check;
alter table public.movimientos add constraint movimientos_monto_ars_check check (monto_ars > 0 or (tipo = 'ajuste_caja' and cuenta_ajuste = 'usdt' and monto_ars = 0));
alter table public.movimientos drop constraint if exists movimientos_ajuste_fields_check;
alter table public.movimientos add constraint movimientos_ajuste_fields_check check (tipo <> 'ajuste_caja' or (cuenta_ajuste in ('ars', 'usdt') and accion_ajuste in ('ingreso', 'egreso')));

alter table public.movimientos
  drop constraint if exists movimientos_stock_item_user_fk,
  add constraint movimientos_stock_item_user_fk
    foreign key (stock_item_id, user_id) references public.stock_items(id, user_id) on delete set null;

create or replace function public.validate_movimiento_stock_ownership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.stock_item_ids is not null and exists (
    select 1
    from unnest(new.stock_item_ids) as requested(id)
    left join public.stock_items item on item.id = requested.id and item.user_id = new.user_id
    where item.id is null
  ) then
    raise exception 'stock_item_ids must belong to the movement owner';
  end if;
  return new;
end;
$$;

drop trigger if exists movimientos_stock_ownership on public.movimientos;
create trigger movimientos_stock_ownership
before insert or update on public.movimientos
for each row execute function public.validate_movimiento_stock_ownership();

create index if not exists stock_items_user_id_idx on public.stock_items(user_id);
create index if not exists movimientos_user_fecha_idx on public.movimientos(user_id, fecha desc);
create index if not exists movimientos_user_tipo_idx on public.movimientos(user_id, tipo);

alter table public.stock_items enable row level security;
alter table public.movimientos enable row level security;

drop policy if exists "stock_items_select_own" on public.stock_items;
drop policy if exists "stock_items_insert_own" on public.stock_items;
drop policy if exists "stock_items_update_own" on public.stock_items;
drop policy if exists "stock_items_delete_own" on public.stock_items;
create policy "stock_items_select_own" on public.stock_items for select to authenticated using ((select auth.uid()) = user_id);
create policy "stock_items_insert_own" on public.stock_items for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "stock_items_update_own" on public.stock_items for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "stock_items_delete_own" on public.stock_items for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "movimientos_select_own" on public.movimientos;
drop policy if exists "movimientos_insert_own" on public.movimientos;
drop policy if exists "movimientos_update_own" on public.movimientos;
drop policy if exists "movimientos_delete_own" on public.movimientos;
create policy "movimientos_select_own" on public.movimientos for select to authenticated using ((select auth.uid()) = user_id);
create policy "movimientos_insert_own" on public.movimientos for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "movimientos_update_own" on public.movimientos for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "movimientos_delete_own" on public.movimientos for delete to authenticated using ((select auth.uid()) = user_id);

insert into storage.buckets (id, name, public) values ('stock-images', 'stock-images', false)
on conflict (id) do update set public = excluded.public;

drop policy if exists "stock_images_read_own" on storage.objects;
drop policy if exists "stock_images_insert_own" on storage.objects;
drop policy if exists "stock_images_update_own" on storage.objects;
drop policy if exists "stock_images_delete_own" on storage.objects;
create policy "stock_images_read_own" on storage.objects for select to authenticated using (bucket_id = 'stock-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "stock_images_insert_own" on storage.objects for insert to authenticated with check (bucket_id = 'stock-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "stock_images_update_own" on storage.objects for update to authenticated using (bucket_id = 'stock-images' and (storage.foldername(name))[1] = (select auth.uid())::text) with check (bucket_id = 'stock-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "stock_images_delete_own" on storage.objects for delete to authenticated using (bucket_id = 'stock-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
