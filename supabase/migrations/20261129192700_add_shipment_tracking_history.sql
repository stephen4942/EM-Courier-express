alter type public.shipment_status
  add value if not exists 'On Hold';

create table if not exists public.shipment_tracking_history (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.shipments (id) on delete cascade,
  status text not null check (
    status in (
      'Shipment Created',
      'Picked Up',
      'In Transit',
      'Out for Delivery',
      'Delivered',
      'On Hold'
    )
  ),
  location text not null,
  description text check (description is null or char_length(description) <= 500),
  occurred_at timestamptz not null default now()
);

create index if not exists shipment_tracking_history_shipment_time_idx
  on public.shipment_tracking_history (shipment_id, occurred_at, id);

alter table public.shipment_tracking_history enable row level security;
revoke all on table public.shipment_tracking_history from anon, authenticated;
grant select on table public.shipment_tracking_history to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'shipment_tracking_history'
      and policyname = 'Shipment admins can read tracking history'
  ) then
    execute '
      create policy "Shipment admins can read tracking history"
      on public.shipment_tracking_history
      for select
      to authenticated
      using ((select public.is_shipment_admin()))
    ';
  end if;
end;
$$;

insert into public.shipment_tracking_history (
  shipment_id,
  status,
  location,
  description,
  occurred_at
)
select
  shipment.id,
  event.item ->> 'status',
  coalesce(nullif(btrim(event.item ->> 'location'), ''), shipment.origin),
  nullif(btrim(event.item ->> 'description'), ''),
  case
    when nullif(event.item ->> 'timestamp', '') is not null
      then (event.item ->> 'timestamp')::timestamptz
    when nullif(event.item ->> 'date', '') is not null
      and nullif(event.item ->> 'time', '') is not null
      then to_timestamp(
        (event.item ->> 'date') || ' ' || (event.item ->> 'time'),
        'YYYY-MM-DD HH12:MI AM'
      )
    else shipment.created_at
  end
from public.shipments as shipment
cross join lateral jsonb_array_elements(
  case
    when jsonb_typeof(shipment.timeline) = 'array' then shipment.timeline
    else '[]'::jsonb
  end
) as event(item)
where event.item ->> 'status' in (
    'Shipment Created',
    'Picked Up',
    'In Transit',
    'Out for Delivery',
    'Delivered',
    'On Hold'
  )
  and not exists (
    select 1
    from public.shipment_tracking_history as history
    where history.shipment_id = shipment.id
  );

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
      'timestamp', new.created_at,
      'location', new.origin,
      'description', 'Shipment created.'
    )
  );
  return new;
end;
$$;

create or replace function public.record_shipment_created_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.shipment_tracking_history (
    shipment_id,
    status,
    location,
    description,
    occurred_at
  )
  values (
    new.id,
    new.current_status::text,
    new.origin,
    'Shipment created.',
    new.created_at
  );
  return new;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_trigger
    where tgrelid = 'public.shipments'::regclass
      and tgname = 'shipment_history_record_create'
      and not tgisinternal
  ) then
    execute '
      create trigger shipment_history_record_create
      after insert on public.shipments
      for each row
      execute function public.record_shipment_created_history()
    ';
  end if;
end;
$$;

create or replace function public.update_shipment_status_with_notes(
  p_tracking_number text,
  p_status public.shipment_status,
  p_location text,
  p_description text
)
returns setof public.shipments
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_shipment public.shipments;
  event_time timestamptz := now();
  clean_location text := nullif(btrim(p_location), '');
  clean_description text := nullif(btrim(p_description), '');
begin
  if not public.is_shipment_admin() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  if clean_location is null then
    raise exception 'A status location is required' using errcode = '22023';
  end if;

  if char_length(clean_description) > 500 then
    raise exception 'Status notes must be 500 characters or fewer' using errcode = '22023';
  end if;

  update public.shipments as shipment
  set
    current_status = p_status,
    timeline = coalesce(shipment.timeline, '[]'::jsonb) || jsonb_build_array(
      jsonb_build_object(
        'status', p_status::text,
        'date', to_char(event_time, 'YYYY-MM-DD'),
        'time', to_char(event_time, 'HH12:MI AM'),
        'timestamp', event_time,
        'location', clean_location,
        'description', clean_description
      )
    )
  where shipment.tracking_number = upper(trim(p_tracking_number))
  returning shipment.* into updated_shipment;

  if not found then
    raise exception 'Shipment not found' using errcode = 'P0002';
  end if;

  insert into public.shipment_tracking_history (
    shipment_id,
    status,
    location,
    description,
    occurred_at
  )
  values (
    updated_shipment.id,
    p_status::text,
    clean_location,
    clean_description,
    event_time
  );

  return next updated_shipment;
end;
$$;

revoke all on function public.update_shipment_status_with_notes(
  text,
  public.shipment_status,
  text,
  text
) from public, anon;
grant execute on function public.update_shipment_status_with_notes(
  text,
  public.shipment_status,
  text,
  text
) to authenticated;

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
begin
  return query
  select *
  from public.update_shipment_status_with_notes(
    p_tracking_number,
    p_status,
    p_location,
    null
  );
end;
$$;

revoke all on function public.update_shipment_status(
  text,
  public.shipment_status,
  text
) from public, anon;
grant execute on function public.update_shipment_status(
  text,
  public.shipment_status,
  text
) to authenticated;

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
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'status', history.status,
            'date', to_char(history.occurred_at, 'YYYY-MM-DD'),
            'time', to_char(history.occurred_at, 'HH12:MI AM'),
            'timestamp', history.occurred_at,
            'location', history.location,
            'description', history.description
          )
          order by history.occurred_at, history.id
        )
        from public.shipment_tracking_history as history
        where history.shipment_id = shipment.id
      ),
      (
        select coalesce(
          jsonb_agg(
            jsonb_build_object(
              'status', legacy.item ->> 'status',
              'date', legacy.item ->> 'date',
              'time', legacy.item ->> 'time',
              'timestamp', legacy.item ->> 'timestamp',
              'location', legacy.item ->> 'location',
              'description', legacy.item ->> 'description'
            )
            order by legacy.ordinality
          ),
          '[]'::jsonb
        )
        from jsonb_array_elements(
          case
            when jsonb_typeof(shipment.timeline) = 'array' then shipment.timeline
            else '[]'::jsonb
          end
        ) with ordinality as legacy(item, ordinality)
        where legacy.item ->> 'status' in (
          'Shipment Created',
          'Picked Up',
          'In Transit',
          'Out for Delivery',
          'Delivered',
          'On Hold'
        )
      )
    )
  from public.shipments as shipment
  where upper(trim(p_tracking_number)) = shipment.tracking_number
    and length(trim(p_tracking_number)) <= 40
  limit 1;
$$;

revoke all on function public.track_shipment(text) from public;
grant execute on function public.track_shipment(text) to anon, authenticated;
