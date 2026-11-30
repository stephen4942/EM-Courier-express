do $$
begin
  if to_regclass('public.shipment_tracking_history') is null then
    raise exception
      'Apply 20261129192700_add_shipment_tracking_history.sql before this notification migration.';
  end if;

  if to_regprocedure(
    'public.update_shipment_status_with_notes(text,public.shipment_status,text,text)'
  ) is null then
    raise exception
      'The tracking-history status update function is missing; apply its migration first.';
  end if;
end;
$$;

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
      'description', 'Your shipment has been created and is being prepared for pickup.'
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
    'Your shipment has been created and is being prepared for pickup.',
    new.created_at
  );
  return new;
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
  current_shipment public.shipments;
  event_time timestamptz := now();
  clean_location text := nullif(btrim(p_location), '');
  clean_note text := nullif(btrim(p_description), '');
  notification_message text;
  event_description text;
begin
  if not public.is_shipment_admin() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  select shipment.*
  into current_shipment
  from public.shipments as shipment
  where shipment.tracking_number = upper(trim(p_tracking_number))
  for update;

  if not found then
    raise exception 'Shipment not found' using errcode = 'P0002';
  end if;

  if current_shipment.current_status = p_status then
    return next current_shipment;
    return;
  end if;

  if clean_location is null then
    raise exception 'A status location is required' using errcode = '22023';
  end if;

  if char_length(clean_note) > 500 then
    raise exception 'Status notes must be 500 characters or fewer' using errcode = '22023';
  end if;

  notification_message := case p_status
    when 'Shipment Created' then
      'Your shipment has been created and is being prepared for pickup.'
    when 'Picked Up' then
      'Your shipment has been picked up and is on its way from ' || clean_location || '.'
    when 'In Transit' then
      'Your shipment is in transit. Latest update: ' || clean_location || '.'
    when 'Out for Delivery' then
      'Your shipment is out for delivery near ' || clean_location || '.'
    when 'Delivered' then
      'Your shipment has been delivered at ' || clean_location || '.'
    when 'On Hold' then
      'Your shipment is temporarily on hold at ' || clean_location ||
      '. We will share another update when its journey resumes.'
  end;

  event_description := notification_message;
  if clean_note is not null then
    event_description := event_description || ' Courier note: ' || clean_note;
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
        'description', event_description
      )
    )
  where shipment.id = current_shipment.id
  returning shipment.* into current_shipment;

  insert into public.shipment_tracking_history (
    shipment_id,
    status,
    location,
    description,
    occurred_at
  )
  values (
    current_shipment.id,
    p_status::text,
    clean_location,
    event_description,
    event_time
  );

  return next current_shipment;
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
