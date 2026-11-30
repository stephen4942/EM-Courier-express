grant usage on schema public to anon, authenticated;

create type public.shipment_status as enum (
  'Shipment Created',
  'Picked Up',
  'In Transit',
  'Out for Delivery',
  'Delivered'
);

create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  tracking_number text not null unique
    default ('EMX' || upper(replace(gen_random_uuid()::text, '-', ''))),
  sender_name text not null,
  sender_phone text not null,
  sender_address text not null,
  receiver_name text not null,
  receiver_phone text not null,
  receiver_address text not null,
  origin text not null,
  destination text not null,
  package_description text not null,
  weight numeric(10, 2) not null check (weight > 0),
  shipping_fee numeric(10, 2) not null default 0 check (shipping_fee >= 0),
  current_status public.shipment_status not null default 'Shipment Created',
  shipment_date date not null default current_date,
  estimated_delivery_date date not null,
  timeline jsonb not null default '[]'::jsonb
    check (jsonb_typeof(timeline) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.shipment_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);

alter table public.shipments enable row level security;
alter table public.shipment_admins enable row level security;

revoke all on table public.shipments from anon, authenticated;
grant select, insert, delete on table public.shipments to authenticated;
grant update (
  sender_name,
  sender_phone,
  sender_address,
  receiver_name,
  receiver_phone,
  receiver_address,
  origin,
  destination,
  package_description,
  weight,
  shipping_fee,
  shipment_date,
  estimated_delivery_date,
  updated_at
) on table public.shipments to authenticated;

revoke all on table public.shipment_admins from anon, authenticated;

create or replace function public.is_shipment_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.shipment_admins as admins
    where admins.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_shipment_admin() from public, anon;
grant execute on function public.is_shipment_admin() to authenticated;

create policy "Shipment admins can read shipments"
on public.shipments
for select
to authenticated
using ((select public.is_shipment_admin()));

create policy "Shipment admins can create shipments"
on public.shipments
for insert
to authenticated
with check ((select public.is_shipment_admin()));

create policy "Shipment admins can edit shipments"
on public.shipments
for update
to authenticated
using ((select public.is_shipment_admin()))
with check ((select public.is_shipment_admin()));

create policy "Shipment admins can delete shipments"
on public.shipments
for delete
to authenticated
using ((select public.is_shipment_admin()));

create or replace function public.initialize_shipment_timeline()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.timeline := jsonb_build_array(
    jsonb_build_object(
      'status', new.current_status::text,
      'date', to_char(new.created_at, 'YYYY-MM-DD'),
      'time', to_char(new.created_at, 'HH12:MI AM'),
      'location', new.origin
    )
  );
  return new;
end;
$$;

create trigger initialize_shipment_timeline
before insert on public.shipments
for each row
execute function public.initialize_shipment_timeline();

create or replace function public.set_shipment_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger set_shipment_updated_at
before update on public.shipments
for each row
execute function public.set_shipment_updated_at();

create or replace function public.update_shipment_status(
  p_tracking_number text,
  p_status public.shipment_status,
  p_location text
)
returns setof public.shipments
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_shipment public.shipments;
begin
  if not public.is_shipment_admin() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  if nullif(trim(p_location), '') is null then
    raise exception 'A status location is required' using errcode = '22023';
  end if;

  update public.shipments as shipment
  set
    current_status = p_status,
    timeline = shipment.timeline || jsonb_build_array(
      jsonb_build_object(
        'status', p_status::text,
        'date', to_char(now(), 'YYYY-MM-DD'),
        'time', to_char(now(), 'HH12:MI AM'),
        'location', trim(p_location)
      )
    )
  where shipment.tracking_number = upper(trim(p_tracking_number))
  returning shipment.* into updated_shipment;

  if not found then
    raise exception 'Shipment not found' using errcode = 'P0002';
  end if;

  return next updated_shipment;
end;
$$;

revoke all on function public.update_shipment_status(text, public.shipment_status, text)
  from public, anon;
grant execute on function public.update_shipment_status(text, public.shipment_status, text)
  to authenticated;

create or replace function public.track_shipment(p_tracking_number text)
returns table (
  tracking_number text,
  sender_name text,
  receiver_name text,
  origin text,
  destination text,
  shipment_date date,
  estimated_delivery_date date,
  current_status public.shipment_status,
  timeline jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    shipment.tracking_number,
    shipment.sender_name,
    shipment.receiver_name,
    shipment.origin,
    shipment.destination,
    shipment.shipment_date,
    shipment.estimated_delivery_date,
    shipment.current_status,
    shipment.timeline
  from public.shipments as shipment
  where upper(trim(p_tracking_number)) = shipment.tracking_number
    and length(trim(p_tracking_number)) <= 40
  limit 1;
$$;

revoke all on function public.track_shipment(text) from public;
grant execute on function public.track_shipment(text) to anon, authenticated;
