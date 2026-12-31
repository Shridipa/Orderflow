-- OrderFlow AI initial Supabase schema. Apply in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  full_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  phone text,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  order_number text not null,
  product text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  delivery_charge numeric(12,2) not null default 0,
  total numeric(12,2) not null check (total >= 0),
  amount_paid numeric(12,2) not null default 0 check (amount_paid >= 0),
  status text not null default 'pending',
  delivery_location text,
  delivery_date date,
  customisation text,
  raw_message text,
  created_at timestamptz not null default now(),
  unique (business_id, order_number)
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  method text,
  reference text,
  paid_at timestamptz not null default now()
);

create index if not exists orders_business_created_idx on public.orders(business_id, created_at desc);
create index if not exists customers_business_name_idx on public.customers(business_id, name);

alter table public.businesses enable row level security;
alter table public.profiles enable row level security;
alter table public.customers enable row level security;
alter table public.orders enable row level security;
alter table public.payments enable row level security;

create policy "users read own business" on public.businesses for select
using (id in (select business_id from public.profiles where id = auth.uid()));
create policy "users manage own profile" on public.profiles for all
using (id = auth.uid()) with check (id = auth.uid());
create policy "users manage own customers" on public.customers for all
using (business_id in (select business_id from public.profiles where id = auth.uid()))
with check (business_id in (select business_id from public.profiles where id = auth.uid()));
create policy "users manage own orders" on public.orders for all
using (business_id in (select business_id from public.profiles where id = auth.uid()))
with check (business_id in (select business_id from public.profiles where id = auth.uid()));
create policy "users manage own payments" on public.payments for all
using (business_id in (select business_id from public.profiles where id = auth.uid()))
with check (business_id in (select business_id from public.profiles where id = auth.uid()));
