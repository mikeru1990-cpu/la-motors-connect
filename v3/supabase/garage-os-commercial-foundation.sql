-- Garage OS commercial foundation
-- Converts L.A Motors into tenant #1 while preparing the same platform for multiple garages.
-- Build 314 review candidate. Initial activation only; not a general repair migration.
-- Do not execute until production schema, backup, staff roles and policies have been reviewed.
-- Existing L.A Motors routes retain their original default tenant.

begin;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table if not exists public.garages (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references auth.users(id) on delete set null,
  slug text not null unique,
  name text not null,
  legal_name text,
  tagline text not null default 'Automotive Specialists',
  status text not null default 'active' check (status in ('trial','active','suspended','cancelled')),
  plan text not null default 'premium' check (plan in ('starter','professional','premium','enterprise')),
  timezone text not null default 'Europe/London',
  currency text not null default 'GBP',
  phone text,
  email text,
  address_line_1 text,
  address_line_2 text,
  town text,
  postcode text,
  country text not null default 'United Kingdom',
  website text,
  facebook_url text,
  logo_url text,
  primary_color text not null default '#07111A',
  accent_color text not null default '#159FFF',
  public_showroom boolean not null default true,
  public_booking boolean not null default true,
  customer_portal boolean not null default true,
  vehicle_sourcing boolean not null default true,
  part_exchange boolean not null default true,
  feature_flags jsonb not null default jsonb_build_object(
    'workshop',true,
    'showroom',true,
    'sales',true,
    'finance',true,
    'job_costing',true,
    'parts',true,
    'purchasing',true,
    'follow_up',true,
    'performance',true
  ),
  trial_ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.garages (
  id,slug,name,legal_name,tagline,status,plan,timezone,currency,phone,email,
  address_line_1,town,postcode,country,facebook_url,primary_color,accent_color
)
values (
  '10000000-0000-0000-0000-000000000001'::uuid,
  'la-motors-stroud',
  'L.A Motors',
  'L.A Motors Stroud Ltd',
  'Automotive Specialists',
  'active',
  'premium',
  'Europe/London',
  'GBP',
  '07484 770941',
  null,
  'Unit 2 Butterrow Hill, Bowbridge',
  'Stroud',
  'GL5 2EE',
  'United Kingdom',
  'https://www.facebook.com/LAMOTORSSTROUD',
  '#07111A',
  '#159FFF'
)
on conflict (slug) do nothing;

-- Never use the single-tenant bootstrap to backfill a commercial multi-tenant database.
do $$
begin
  if exists (select 1 from public.garages where slug <> 'la-motors-stroud') then
    raise exception 'Existing multi-tenant database: use a reviewed incremental migration instead';
  end if;
  if not exists (select 1 from public.garages where slug='la-motors-stroud' and id='10000000-0000-0000-0000-000000000001'::uuid) then
    raise exception 'Existing L.A Motors tenant ID differs from the bootstrap ID; reconcile before activation';
  end if;
end;
$$;

create table if not exists public.garage_memberships (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text,
  display_name text,
  job_title text,
  role text not null default 'staff' check (role in ('owner','manager','service_advisor','technician','sales','staff','viewer')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (garage_id,user_id)
);

create index if not exists garage_memberships_user_id_idx
on public.garage_memberships(user_id);

create index if not exists garage_memberships_garage_id_idx
on public.garage_memberships(garage_id);

create table if not exists public.garage_user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active_garage_id uuid references public.garages(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.garage_user_preferences enable row level security;

alter table public.garages add column if not exists created_by uuid references auth.users(id) on delete set null;
alter table public.garage_memberships add column if not exists email text;
alter table public.garage_memberships add column if not exists display_name text;
alter table public.garage_memberships add column if not exists job_title text;

create table if not exists public.garage_invites (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages(id) on delete cascade,
  email text not null,
  role text not null default 'staff' check (role in ('owner','manager','service_advisor','technician','sales','staff','viewer')),
  token uuid not null default gen_random_uuid() unique,
  status text not null default 'pending' check (status in ('pending','accepted','revoked','expired')),
  invited_by uuid not null references auth.users(id) on delete cascade,
  accepted_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz not null default (now()+interval '7 days'),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists garage_invites_garage_id_idx on public.garage_invites(garage_id);
create index if not exists garage_invites_email_idx on public.garage_invites(lower(email));
create index if not exists garage_invites_token_idx on public.garage_invites(token);

-- Seed only a newly created catalogue. Never repopulate a deliberately empty or customised catalogue.
do $$
begin
  if to_regclass('public.garage_services') is null then
    create table if not exists public.garage_services (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages(id) on delete cascade,
  code text not null,
  name text not null,
  booking_value text not null,
  description text not null default '',
  price_label text not null default 'Quote',
  secondary_label text not null default '',
  cta_label text not null default 'Book Now',
  enabled boolean not null default true,
  online_booking boolean not null default true,
  featured boolean not null default false,
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (garage_id,code)
);
    insert into public.garage_services
  (garage_id,code,name,booking_value,description,price_label,secondary_label,cta_label,enabled,online_booking,featured,sort_order)
values
  ('10000000-0000-0000-0000-000000000001','KEY','Car Keys','Car Keys','Replacement, spare and lost keys with cutting, coding and immobiliser programming.','From £69','Blade £69 · Remote £99','Book Car Keys',true,true,true,10),
  ('10000000-0000-0000-0000-000000000001','A/C','Air-Con Re-Gas','Air-Con','Professional air-conditioning re-gas for older and newer refrigerant systems.','From £50','R134a £50 · R1234yf £80','Book Air-Con',true,true,true,20),
  ('10000000-0000-0000-0000-000000000001','DIA','Diagnostics','Diagnostics','Fault finding for warning lights, electrical problems and issues that are hard to diagnose.','Quote','Warning lights · electrical faults','Book Diagnostics',true,true,false,30),
  ('10000000-0000-0000-0000-000000000001','SRV','Servicing','Servicing & Repairs','Routine maintenance and servicing matched to the vehicle and its actual requirements.','Quote','Interim · full · maintenance','Book a Service',true,true,false,40),
  ('10000000-0000-0000-0000-000000000001','REP','Repairs','Servicing & Repairs','Mechanical repairs with clear advice before work begins and pricing based on the job.','Quote','Brakes · suspension · batteries','Book a Repair',true,true,false,50),
  ('10000000-0000-0000-0000-000000000001','MOT','MOT','MOT Interest','MOT testing is planned. Leave your details and the garage can contact you when bookings open.','Coming soon','Register interest now','Register Interest',true,true,false,60)
on conflict (garage_id,code) do nothing;
  elsif exists (
    select 1 from unnest(array['booking_value','description','secondary_label','cta_label','enabled','online_booking','featured']) as required(column_name)
    where not exists (
      select 1 from information_schema.columns c
      where c.table_schema='public' and c.table_name='garage_services' and c.column_name=required.column_name
    )
  ) then
    raise exception 'Legacy or partial garage_services schema: reconcile existing catalogue before activation';
  end if;
end $$;

alter table public.garage_services enable row level security;
drop policy if exists "public read active garage services" on public.garage_services;
create index if not exists garage_services_garage_id_idx on public.garage_services(garage_id);
create index if not exists garage_services_booking_value_idx on public.garage_services(garage_id,booking_value);

-- Preserve existing staff as owners of tenant #1 so no current staff login loses access.
do $$
begin
  if to_regclass('public.staff_users') is not null then
    insert into public.garage_memberships(garage_id,user_id,email,role,active)
    select
      '10000000-0000-0000-0000-000000000001'::uuid,
      s.user_id,
      u.email,
      'owner',
      true
    from public.staff_users s
    left join auth.users u on u.id=s.user_id
    on conflict (garage_id,user_id) do update set email=coalesce(public.garage_memberships.email,excluded.email);
  end if;
end $$;

create or replace function private.is_garage_member(target_garage uuid)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  select exists (
    select 1
    from public.garage_memberships gm
    where gm.garage_id=target_garage
      and gm.user_id=(select auth.uid())
      and gm.active=true
  );
$$;

create or replace function private.is_garage_manager(target_garage uuid)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  select exists (
    select 1
    from public.garage_memberships gm
    where gm.garage_id=target_garage
      and gm.user_id=(select auth.uid())
      and gm.active=true
      and gm.role in ('owner','manager')
  );
$$;

revoke all on function private.is_garage_member(uuid) from public;
revoke all on function private.is_garage_manager(uuid) from public;
grant execute on function private.is_garage_member(uuid) to authenticated;
grant execute on function private.is_garage_manager(uuid) to authenticated;

create or replace function private.active_garage_id()
returns uuid
language sql
stable
security definer
set search_path=''
as $$
  select coalesce(
    (
      select p.active_garage_id
      from public.garage_user_preferences p
      join public.garage_memberships gm
        on gm.garage_id=p.active_garage_id
       and gm.user_id=(select auth.uid())
       and gm.active=true
      where p.user_id=(select auth.uid())
      limit 1
    ),
    (
      select gm.garage_id
      from public.garage_memberships gm
      where gm.user_id=(select auth.uid())
        and gm.active=true
      order by gm.created_at
      limit 1
    )
  );
$$;

create or replace function private.garage_role(target_garage uuid)
returns text
language sql
stable
security definer
set search_path=''
as $$
  select gm.role
  from public.garage_memberships gm
  where gm.garage_id=target_garage
    and gm.user_id=(select auth.uid())
    and gm.active=true
  limit 1;
$$;

create or replace function private.has_garage_permission(target_garage uuid, permission_name text)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  select case private.garage_role(target_garage)
    when 'owner' then true
    when 'manager' then true
    when 'service_advisor' then permission_name = any(array['dashboard','workshop','customers','finance','parts','purchasing','follow_up'])
    when 'technician' then permission_name = any(array['dashboard','workshop','customers','parts'])
    when 'sales' then permission_name = any(array['dashboard','customers','sales','stock','follow_up'])
    when 'staff' then permission_name = any(array['dashboard','workshop','customers','parts','follow_up'])
    when 'viewer' then permission_name = any(array['dashboard'])
    else false
  end;
$$;

create or replace function private.can_access_booking(target_garage uuid, booking_service text, booking_notes text)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  select
    target_garage=private.active_garage_id()
    and (
      private.has_garage_permission(target_garage,'workshop')
      or (
        private.has_garage_permission(target_garage,'sales')
        and (
          booking_service in ('Vehicle Viewing','Vehicle Sourcing','Part Exchange Valuation')
          or coalesce(booking_notes,'') ~* '(part exchange|part-exchange|px\y)'
        )
      )
    );
$$;

revoke all on function private.active_garage_id() from public;
revoke all on function private.garage_role(uuid) from public;
revoke all on function private.has_garage_permission(uuid,text) from public;
revoke all on function private.can_access_booking(uuid,text,text) from public;
grant execute on function private.active_garage_id() to authenticated;
grant execute on function private.garage_role(uuid) to authenticated;
grant execute on function private.has_garage_permission(uuid,text) to authenticated;
grant execute on function private.can_access_booking(uuid,text,text) to authenticated;

drop policy if exists "users read own garage preference" on public.garage_user_preferences;
create policy "users read own garage preference"
on public.garage_user_preferences for select
to authenticated
using (user_id=(select auth.uid()));

drop policy if exists "users insert own garage preference" on public.garage_user_preferences;
create policy "users insert own garage preference"
on public.garage_user_preferences for insert
to authenticated
with check (
  user_id=(select auth.uid())
  and (
    active_garage_id is null
    or private.is_garage_member(active_garage_id)
  )
);

drop policy if exists "users update own garage preference" on public.garage_user_preferences;
create policy "users update own garage preference"
on public.garage_user_preferences for update
to authenticated
using (user_id=(select auth.uid()))
with check (
  user_id=(select auth.uid())
  and (
    active_garage_id is null
    or private.is_garage_member(active_garage_id)
  )
);

drop policy if exists "garage managers read all services" on public.garage_services;
create policy "garage managers read all services"
on public.garage_services for select
to authenticated
using (
  garage_id=private.active_garage_id()
  and private.is_garage_manager(garage_id)
);

drop policy if exists "garage managers insert services" on public.garage_services;
create policy "garage managers insert services"
on public.garage_services for insert
to authenticated
with check (
  garage_id=private.active_garage_id()
  and private.is_garage_manager(garage_id)
);

drop policy if exists "garage managers update services" on public.garage_services;
create policy "garage managers update services"
on public.garage_services for update
to authenticated
using (
  garage_id=private.active_garage_id()
  and private.is_garage_manager(garage_id)
)
with check (
  garage_id=private.active_garage_id()
  and private.is_garage_manager(garage_id)
);

drop policy if exists "garage managers delete services" on public.garage_services;
create policy "garage managers delete services"
on public.garage_services for delete
to authenticated
using (
  garage_id=private.active_garage_id()
  and private.is_garage_manager(garage_id)
);

create or replace function public.active_garage_id()
returns uuid
language sql
stable
security invoker
set search_path=public
as $$
  select private.active_garage_id();
$$;

grant execute on function public.active_garage_id() to authenticated;

create or replace function public.set_active_garage(target_garage uuid)
returns uuid
language plpgsql
security invoker
set search_path=public
as $$
begin
  if not private.is_garage_member(target_garage) then
    raise exception 'You do not belong to this garage';
  end if;

  insert into public.garage_user_preferences(user_id,active_garage_id,updated_at)
  values((select auth.uid()),target_garage,now())
  on conflict(user_id)
  do update set active_garage_id=excluded.active_garage_id,updated_at=now();

  return target_garage;
end;
$$;

grant execute on function public.set_active_garage(uuid) to authenticated;

create or replace function public.default_garage_id()
returns uuid
language plpgsql
stable
security invoker
set search_path=''
as $$
declare
  selected_garage uuid;
begin
  -- Anonymous bookings must not invoke authenticated-only private helpers.
  if current_user <> 'anon' and (select auth.uid()) is not null then
    selected_garage := private.active_garage_id();
  end if;
  if selected_garage is not null then return selected_garage; end if;
  return (select g.id from public.garages g where g.slug='la-motors-stroud' limit 1);
end;
$$;

grant execute on function public.default_garage_id() to anon,authenticated;

create or replace function public.is_staff()
returns boolean
language sql
stable
security invoker
set search_path=public
as $$
  select exists (
    select 1
    from public.garage_memberships gm
    where gm.user_id=(select auth.uid())
      and gm.active=true
  );
$$;

grant execute on function public.is_staff() to authenticated;

-- Tenant ownership for all business data.
alter table public.bookings add column if not exists garage_id uuid references public.garages(id);
alter table public.bookings add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.customers add column if not exists garage_id uuid references public.garages(id);
alter table public.vehicles add column if not exists garage_id uuid references public.garages(id);
alter table public.stock_vehicles add column if not exists garage_id uuid references public.garages(id);
alter table public.job_cards add column if not exists garage_id uuid references public.garages(id);
alter table public.job_cards add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.quotes add column if not exists garage_id uuid references public.garages(id);
alter table public.quotes add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.invoices add column if not exists garage_id uuid references public.garages(id);
alter table public.invoices add column if not exists user_id uuid references auth.users(id) on delete set null;

alter table if exists public.job_cost_items add column if not exists garage_id uuid references public.garages(id);
alter table if exists public.inventory_parts add column if not exists garage_id uuid references public.garages(id);
alter table if exists public.inventory_movements add column if not exists garage_id uuid references public.garages(id);

update public.bookings set garage_id=(select id from public.garages where slug='la-motors-stroud') where garage_id is null;
update public.customers set garage_id=(select id from public.garages where slug='la-motors-stroud') where garage_id is null;
update public.vehicles set garage_id=(select id from public.garages where slug='la-motors-stroud') where garage_id is null;
update public.stock_vehicles set garage_id=(select id from public.garages where slug='la-motors-stroud') where garage_id is null;
update public.job_cards set garage_id=(select id from public.garages where slug='la-motors-stroud') where garage_id is null;
update public.quotes set garage_id=(select id from public.garages where slug='la-motors-stroud') where garage_id is null;
update public.invoices set garage_id=(select id from public.garages where slug='la-motors-stroud') where garage_id is null;

do $$
begin
  if to_regclass('public.job_cost_items') is not null then
    execute 'update public.job_cost_items set garage_id=(select id from public.garages where slug=''la-motors-stroud'') where garage_id is null';
  end if;
  if to_regclass('public.inventory_parts') is not null then
    execute 'update public.inventory_parts set garage_id=(select id from public.garages where slug=''la-motors-stroud'') where garage_id is null';
  end if;
  if to_regclass('public.inventory_movements') is not null then
    execute 'update public.inventory_movements set garage_id=(select id from public.garages where slug=''la-motors-stroud'') where garage_id is null';
  end if;
end $$;

alter table public.bookings alter column garage_id set default public.default_garage_id();
alter table public.customers alter column garage_id set default public.default_garage_id();
alter table public.vehicles alter column garage_id set default public.default_garage_id();
alter table public.stock_vehicles alter column garage_id set default public.default_garage_id();
alter table public.job_cards alter column garage_id set default public.default_garage_id();
alter table public.quotes alter column garage_id set default public.default_garage_id();
alter table public.invoices alter column garage_id set default public.default_garage_id();

alter table public.bookings alter column garage_id set not null;
alter table public.customers alter column garage_id set not null;
alter table public.vehicles alter column garage_id set not null;
alter table public.stock_vehicles alter column garage_id set not null;
alter table public.job_cards alter column garage_id set not null;
alter table public.quotes alter column garage_id set not null;
alter table public.invoices alter column garage_id set not null;

create index if not exists bookings_garage_id_idx on public.bookings(garage_id);
create index if not exists customers_garage_id_idx on public.customers(garage_id);
create index if not exists vehicles_garage_id_idx on public.vehicles(garage_id);
create index if not exists stock_vehicles_garage_id_idx on public.stock_vehicles(garage_id);
create index if not exists job_cards_garage_id_idx on public.job_cards(garage_id);
create index if not exists quotes_garage_id_idx on public.quotes(garage_id);
create index if not exists invoices_garage_id_idx on public.invoices(garage_id);
create unique index if not exists job_cards_id_garage_uidx on public.job_cards(id,garage_id);

create table if not exists public.job_checkins (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null default public.default_garage_id() references public.garages(id) on delete cascade,
  job_id uuid not null,
  mileage integer check (mileage is null or mileage >= 0),
  fuel_level smallint check (fuel_level is null or (fuel_level between 0 and 100)),
  keys_count smallint not null default 1 check (keys_count between 0 and 20),
  customer_concerns text not null default '',
  damage_notes text not null default '',
  interior_notes text not null default '',
  warning_lights text not null default '',
  checkin_notes text not null default '',
  condition_checklist jsonb not null default '{}'::jsonb,
  photo_paths text[] not null default '{}'::text[],
  status text not null default 'draft' check (status in ('draft','completed')),
  checked_in_by uuid references auth.users(id) on delete set null,
  checked_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(job_id),
  constraint job_checkins_job_garage_fk
    foreign key(job_id,garage_id)
    references public.job_cards(id,garage_id)
    on delete cascade
);

create index if not exists job_checkins_garage_id_idx on public.job_checkins(garage_id);
create index if not exists job_checkins_job_id_idx on public.job_checkins(job_id);

alter table public.job_checkins enable row level security;

drop policy if exists "garage workshop read checkins" on public.job_checkins;
create policy "garage workshop read checkins"
on public.job_checkins for select
to authenticated
using (
  garage_id=private.active_garage_id()
  and private.has_garage_permission(garage_id,'workshop')
);

drop policy if exists "garage workshop insert checkins" on public.job_checkins;
create policy "garage workshop insert checkins"
on public.job_checkins for insert
to authenticated
with check (
  garage_id=private.active_garage_id()
  and private.has_garage_permission(garage_id,'workshop')
);

drop policy if exists "garage workshop update checkins" on public.job_checkins;
create policy "garage workshop update checkins"
on public.job_checkins for update
to authenticated
using (
  garage_id=private.active_garage_id()
  and private.has_garage_permission(garage_id,'workshop')
)
with check (
  garage_id=private.active_garage_id()
  and private.has_garage_permission(garage_id,'workshop')
);

drop policy if exists "garage managers delete checkins" on public.job_checkins;
create policy "garage managers delete checkins"
on public.job_checkins for delete
to authenticated
using (
  garage_id=private.active_garage_id()
  and private.is_garage_manager(garage_id)
);

create table if not exists public.garage_notifications (
  id uuid primary key default gen_random_uuid(),
  garage_id uuid not null references public.garages(id) on delete cascade,
  audience text not null check (audience in ('staff','customer')),
  user_id uuid references auth.users(id) on delete cascade,
  kind text not null default 'system',
  title text not null,
  body text not null default '',
  link text,
  source_type text,
  source_id uuid,
  created_at timestamptz not null default now(),
  check (
    (audience='staff' and user_id is null)
    or (audience='customer' and user_id is not null)
  )
);

create index if not exists garage_notifications_garage_created_idx
on public.garage_notifications(garage_id,created_at desc);
create index if not exists garage_notifications_user_created_idx
on public.garage_notifications(user_id,created_at desc);

create table if not exists public.garage_notification_reads (
  notification_id uuid not null references public.garage_notifications(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key(notification_id,user_id)
);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  garage_id uuid references public.garages(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_key text not null,
  user_agent text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_id_idx
on public.push_subscriptions(user_id);

alter table public.garage_notifications enable row level security;
alter table public.garage_notification_reads enable row level security;
alter table public.push_subscriptions enable row level security;

drop policy if exists "staff read active garage notifications" on public.garage_notifications;
create policy "staff read active garage notifications"
on public.garage_notifications for select
to authenticated
using (
  audience='staff'
  and garage_id=private.active_garage_id()
  and private.has_garage_permission(garage_id,'dashboard')
);

drop policy if exists "customers read own notifications" on public.garage_notifications;
create policy "customers read own notifications"
on public.garage_notifications for select
to authenticated
using (
  audience='customer'
  and user_id=(select auth.uid())
);

drop policy if exists "users read own notification receipts" on public.garage_notification_reads;
create policy "users read own notification receipts"
on public.garage_notification_reads for select
to authenticated
using (user_id=(select auth.uid()));

drop policy if exists "users mark accessible notifications read" on public.garage_notification_reads;
create policy "users mark accessible notifications read"
on public.garage_notification_reads for insert
to authenticated
with check (
  user_id=(select auth.uid())
  and exists (
    select 1
    from public.garage_notifications n
    where n.id=notification_id
      and (
        (n.audience='customer' and n.user_id=(select auth.uid()))
        or (
          n.audience='staff'
          and n.garage_id=private.active_garage_id()
          and private.has_garage_permission(n.garage_id,'dashboard')
        )
      )
  )
);

drop policy if exists "users clear own notification receipts" on public.garage_notification_reads;
create policy "users clear own notification receipts"
on public.garage_notification_reads for delete
to authenticated
using (user_id=(select auth.uid()));

drop policy if exists "users read own push subscriptions" on public.push_subscriptions;
create policy "users read own push subscriptions"
on public.push_subscriptions for select
to authenticated
using (user_id=(select auth.uid()));

drop policy if exists "users create own push subscriptions" on public.push_subscriptions;
create policy "users create own push subscriptions"
on public.push_subscriptions for insert
to authenticated
with check (
  user_id=(select auth.uid())
  and (
    garage_id is null
    or private.is_garage_member(garage_id)
  )
);

drop policy if exists "users update own push subscriptions" on public.push_subscriptions;
create policy "users update own push subscriptions"
on public.push_subscriptions for update
to authenticated
using (user_id=(select auth.uid()))
with check (
  user_id=(select auth.uid())
  and (
    garage_id is null
    or private.is_garage_member(garage_id)
  )
);

drop policy if exists "users delete own push subscriptions" on public.push_subscriptions;
create policy "users delete own push subscriptions"
on public.push_subscriptions for delete
to authenticated
using (user_id=(select auth.uid()));

create or replace function public.notify_booking_created()
returns trigger
language plpgsql
security definer
set search_path=public
as $notify$
declare
  is_sales boolean;
begin
  is_sales :=
    new.service in ('Vehicle Viewing','Vehicle Sourcing','Part Exchange Valuation')
    or coalesce(new.notes,'') ~* '(part exchange|part-exchange|px\y)';

  insert into public.garage_notifications(
    garage_id,audience,kind,title,body,link,source_type,source_id
  )
  values(
    new.garage_id,
    'staff',
    case when is_sales then 'sales' else 'booking' end,
    case when is_sales then 'New vehicle-sales enquiry' else 'New workshop booking request' end,
    new.customer_name || ' · ' || new.service || ' · ' || new.registration,
    case when is_sales then '/dashboard/sales' else '/dashboard/bookings' end,
    'booking',
    new.id
  );
  return new;
end;
$notify$;

drop trigger if exists booking_created_notification on public.bookings;
create trigger booking_created_notification
after insert on public.bookings
for each row execute function public.notify_booking_created();

create or replace function public.notify_job_status_changed()
returns trigger
language plpgsql
security definer
set search_path=public
as $notify$
declare
  heading text;
  detail text;
begin
  if new.status is not distinct from old.status or new.user_id is null then
    return new;
  end if;

  heading := case new.status
    when 'booked' then 'Booking confirmed'
    when 'in_progress' then 'Work has started'
    when 'waiting_parts' then 'Waiting for parts'
    when 'ready' then 'Vehicle ready to collect'
    when 'completed' then 'Job completed'
    when 'cancelled' then 'Job cancelled'
    else 'Vehicle update'
  end;

  detail := new.registration || ' · ' || new.job_type;

  insert into public.garage_notifications(
    garage_id,audience,user_id,kind,title,body,link,source_type,source_id
  )
  values(
    new.garage_id,'customer',new.user_id,'job',heading,detail,'/my-garage','job',new.id
  );
  return new;
end;
$notify$;

drop trigger if exists job_status_customer_notification on public.job_cards;
create trigger job_status_customer_notification
after update of status on public.job_cards
for each row execute function public.notify_job_status_changed();

create or replace function public.notify_quote_sent()
returns trigger
language plpgsql
security definer
set search_path=public
as $notify$
begin
  if new.user_id is not null
     and new.status='sent'
     and old.status is distinct from new.status
  then
    insert into public.garage_notifications(
      garage_id,audience,user_id,kind,title,body,link,source_type,source_id
    )
    values(
      new.garage_id,'customer',new.user_id,'finance','New quote available',
      new.registration || ' · £' || to_char(new.amount,'FM999999990.00'),
      '/my-garage','quote',new.id
    );
  end if;
  return new;
end;
$notify$;

drop trigger if exists quote_sent_customer_notification on public.quotes;
create trigger quote_sent_customer_notification
after update of status on public.quotes
for each row execute function public.notify_quote_sent();

create or replace function public.notify_invoice_created()
returns trigger
language plpgsql
security definer
set search_path=public
as $notify$
begin
  if new.user_id is not null and new.status='unpaid' then
    insert into public.garage_notifications(
      garage_id,audience,user_id,kind,title,body,link,source_type,source_id
    )
    values(
      new.garage_id,'customer',new.user_id,'finance','New invoice available',
      new.registration || ' · £' || to_char(new.amount,'FM999999990.00'),
      '/my-garage','invoice',new.id
    );
  end if;
  return new;
end;
$notify$;

drop trigger if exists invoice_customer_notification on public.invoices;
create trigger invoice_customer_notification
after insert on public.invoices
for each row execute function public.notify_invoice_created();

-- Carry customer identity from booking -> job -> quote/invoice.
create or replace function public.sync_job_tenant_identity()
returns trigger
language plpgsql
security invoker
set search_path=public
as $$
declare
  source_booking record;
begin
  if new.booking_id is not null then
    select garage_id,user_id into source_booking
    from public.bookings
    where id=new.booking_id;
    if found then
      new.garage_id=coalesce(new.garage_id,source_booking.garage_id);
      new.user_id=coalesce(new.user_id,source_booking.user_id);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists job_cards_tenant_identity on public.job_cards;
create trigger job_cards_tenant_identity
before insert or update of booking_id on public.job_cards
for each row execute function public.sync_job_tenant_identity();

create or replace function public.sync_document_tenant_identity()
returns trigger
language plpgsql
security invoker
set search_path=public
as $$
declare
  source_job record;
begin
  if new.job_id is not null then
    select garage_id,user_id into source_job
    from public.job_cards
    where id=new.job_id;
    if found then
      new.garage_id=source_job.garage_id;
      new.user_id=coalesce(new.user_id,source_job.user_id);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists quotes_tenant_identity on public.quotes;
create trigger quotes_tenant_identity
before insert or update of job_id on public.quotes
for each row execute function public.sync_document_tenant_identity();

drop trigger if exists invoices_tenant_identity on public.invoices;
create trigger invoices_tenant_identity
before insert or update of job_id on public.invoices
for each row execute function public.sync_document_tenant_identity();

update public.job_cards j
set user_id=b.user_id
from public.bookings b
where j.booking_id=b.id and j.user_id is null;

update public.quotes q
set user_id=j.user_id, garage_id=j.garage_id
from public.job_cards j
where q.job_id=j.id and (q.user_id is null or q.garage_id is distinct from j.garage_id);

update public.invoices i
set user_id=j.user_id, garage_id=j.garage_id
from public.job_cards j
where i.job_id=j.id and (i.user_id is null or i.garage_id is distinct from j.garage_id);

-- Remove the single-tenant global stock slug constraint; slug uniqueness is per garage.
alter table public.stock_vehicles drop constraint if exists stock_vehicles_slug_key;
create unique index if not exists stock_vehicles_garage_slug_uidx
on public.stock_vehicles(garage_id,slug);

-- RLS: authorization lives in Postgres, not just in UI filters.
alter table public.garages enable row level security;
alter table public.garage_memberships enable row level security;

drop policy if exists "public read active garages" on public.garages;
create policy "public read active garages"
on public.garages for select
to anon,authenticated
using (status='active');

drop policy if exists "authenticated read own garage workspace" on public.garages;
create policy "authenticated read own garage workspace"
on public.garages for select
to authenticated
using (
  created_by=(select auth.uid())
  or private.is_garage_member(id)
);

drop policy if exists "authenticated create trial garage" on public.garages;
create policy "authenticated create trial garage"
on public.garages for insert
to authenticated
with check (
  created_by=(select auth.uid())
  and status='trial'
);

drop policy if exists "creator read own onboarding garage" on public.garages;
create policy "creator read own onboarding garage"
on public.garages for select
to authenticated
using (created_by=(select auth.uid()));

drop policy if exists "garage managers update garage" on public.garages;
create policy "garage managers update garage"
on public.garages for update
to authenticated
using (private.is_garage_manager(id))
with check (private.is_garage_manager(id));

drop policy if exists "members read memberships" on public.garage_memberships;
create policy "members read memberships"
on public.garage_memberships for select
to authenticated
using (
  user_id=(select auth.uid())
  or private.is_garage_manager(garage_id)
);

drop policy if exists "managers insert memberships" on public.garage_memberships;
create policy "managers insert memberships"
on public.garage_memberships for insert
to authenticated
with check (private.is_garage_manager(garage_id));

drop policy if exists "creator creates owner membership" on public.garage_memberships;
create policy "creator creates owner membership"
on public.garage_memberships for insert
to authenticated
with check (
  user_id=(select auth.uid())
  and role='owner'
  and exists (
    select 1 from public.garages g
    where g.id=garage_id
      and g.created_by=(select auth.uid())
  )
);

drop policy if exists "invitee joins garage" on public.garage_memberships;
create policy "invitee joins garage"
on public.garage_memberships for insert
to authenticated
with check (
  user_id=(select auth.uid())
  and exists (
    select 1
    from public.garage_invites i
    where i.garage_id=garage_memberships.garage_id
      and i.role=garage_memberships.role
      and i.status='pending'
      and i.expires_at>now()
      and lower(i.email)=lower((select auth.jwt()->>'email'))
  )
);

drop policy if exists "managers update memberships" on public.garage_memberships;
create policy "managers update memberships"
on public.garage_memberships for update
to authenticated
using (private.is_garage_manager(garage_id))
with check (private.is_garage_manager(garage_id));

drop policy if exists "managers delete memberships" on public.garage_memberships;
create policy "managers delete memberships"
on public.garage_memberships for delete
to authenticated
using (private.is_garage_manager(garage_id));

alter table public.garage_invites enable row level security;

drop policy if exists "managers manage garage invites" on public.garage_invites;
create policy "managers manage garage invites"
on public.garage_invites for all
to authenticated
using (private.is_garage_manager(garage_id))
with check (private.is_garage_manager(garage_id));

drop policy if exists "invitee read own invite" on public.garage_invites;
create policy "invitee read own invite"
on public.garage_invites for select
to authenticated
using (
  lower(email)=lower((select auth.jwt()->>'email'))
  and status='pending'
  and expires_at>now()
);

drop policy if exists "invitee accept own invite" on public.garage_invites;
create policy "invitee accept own invite"
on public.garage_invites for update
to authenticated
using (
  lower(email)=lower((select auth.jwt()->>'email'))
  and status='pending'
  and expires_at>now()
)
with check (
  lower(email)=lower((select auth.jwt()->>'email'))
  and status='accepted'
  and accepted_by=(select auth.uid())
);

create or replace function public.protect_garage_invite_update()
returns trigger
language plpgsql
security invoker
set search_path=public
as $$
begin
  if private.is_garage_manager(old.garage_id) then
    return new;
  end if;

  if (select auth.uid()) is null
     or lower(old.email)<>lower(coalesce((select auth.jwt()->>'email'),''))
  then
    raise exception 'Invite access denied';
  end if;

  if new.garage_id is distinct from old.garage_id
     or new.email is distinct from old.email
     or new.role is distinct from old.role
     or new.token is distinct from old.token
     or new.invited_by is distinct from old.invited_by
     or new.expires_at is distinct from old.expires_at
  then
    raise exception 'Invite fields cannot be changed';
  end if;

  if new.status<>'accepted' or new.accepted_by is distinct from (select auth.uid()) then
    raise exception 'Invite can only be accepted by the invited user';
  end if;

  new.accepted_at=coalesce(new.accepted_at,now());
  return new;
end;
$$;

drop trigger if exists protect_garage_invite_update on public.garage_invites;
create trigger protect_garage_invite_update
before update on public.garage_invites
for each row execute function public.protect_garage_invite_update();

alter table public.garage_services enable row level security;

drop policy if exists "public read enabled garage services" on public.garage_services;
create policy "public read enabled garage services"
on public.garage_services for select
to anon,authenticated
using (
  enabled=true
  and exists (
    select 1 from public.garages g
    where g.id=garage_id
      and g.status='active'
      and g.public_booking=true
  )
);

drop policy if exists "garage managers manage services" on public.garage_services;
create policy "garage managers manage services"
on public.garage_services for all
to authenticated
using (
  garage_id=private.active_garage_id()
  and private.is_garage_manager(garage_id)
)
with check (
  garage_id=private.active_garage_id()
  and private.is_garage_manager(garage_id)
);

-- Replace legacy broad staff policies.
drop policy if exists "authenticated staff can read bookings" on public.bookings;
drop policy if exists "authenticated staff can update bookings" on public.bookings;
drop policy if exists "staff can read bookings" on public.bookings;
drop policy if exists "staff can update bookings" on public.bookings;
drop policy if exists "authenticated staff manage customers" on public.customers;
drop policy if exists "staff manage customers" on public.customers;
drop policy if exists "authenticated staff manage customer vehicles" on public.vehicles;
drop policy if exists "staff manage customer vehicles" on public.vehicles;
drop policy if exists "authenticated staff manage stock" on public.stock_vehicles;
drop policy if exists "staff manage stock" on public.stock_vehicles;
drop policy if exists "authenticated staff manage job cards" on public.job_cards;
drop policy if exists "staff manage job cards" on public.job_cards;
drop policy if exists "authenticated staff manage quotes" on public.quotes;
drop policy if exists "staff manage quotes" on public.quotes;
drop policy if exists "authenticated staff manage invoices" on public.invoices;
drop policy if exists "staff manage invoices" on public.invoices;

drop policy if exists "public can create booking requests" on public.bookings;
create policy "public can create booking requests"
on public.bookings for insert
to anon,authenticated
with check (
  exists (
    select 1 from public.garages g
    where g.id=garage_id
      and g.status='active'
      and (
        (bookings.service not in ('Vehicle Viewing','Vehicle Sourcing','Part Exchange Valuation')
          and g.public_booking=true
          and exists (
            select 1 from public.garage_services s
            where s.garage_id=bookings.garage_id
              and s.booking_value=bookings.service
              and s.enabled=true and s.online_booking=true
          ))
        or (service='Vehicle Viewing' and g.public_showroom=true)
        or (service='Vehicle Sourcing' and g.vehicle_sourcing=true)
        or (service='Part Exchange Valuation' and g.part_exchange=true)
      )
  )
  and (user_id is null or user_id=(select auth.uid()))
  and status='pending'
  and length(trim(customer_name)) between 2 and 120
  and length(trim(phone)) between 7 and 40
  and length(trim(registration)) between 2 and 24
  and preferred_date >= current_date
);

drop policy if exists "garage staff read bookings" on public.bookings;
create policy "garage staff read bookings"
on public.bookings for select
to authenticated
using (
  private.can_access_booking(garage_id,service,notes)
  or user_id=(select auth.uid())
);

drop policy if exists "garage staff update bookings" on public.bookings;
create policy "garage staff update bookings"
on public.bookings for update
to authenticated
using (private.can_access_booking(garage_id,service,notes))
with check (private.can_access_booking(garage_id,service,notes));

drop policy if exists "garage staff manage customers" on public.customers;
drop policy if exists "garage staff read customers" on public.customers;
create policy "garage staff read customers"
on public.customers for select
to authenticated
using (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'customers'));
drop policy if exists "garage staff insert customers" on public.customers;
create policy "garage staff insert customers"
on public.customers for insert
to authenticated
with check (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'customers'));
drop policy if exists "garage staff update customers" on public.customers;
create policy "garage staff update customers"
on public.customers for update
to authenticated
using (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'customers'))
with check (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'customers'));
drop policy if exists "garage managers delete customers" on public.customers;
create policy "garage managers delete customers"
on public.customers for delete
to authenticated
using (garage_id=private.active_garage_id() and private.is_garage_manager(garage_id));

drop policy if exists "garage staff manage vehicles" on public.vehicles;
drop policy if exists "garage staff read vehicles" on public.vehicles;
create policy "garage staff read vehicles"
on public.vehicles for select
to authenticated
using (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'customers'));
drop policy if exists "garage staff insert vehicles" on public.vehicles;
create policy "garage staff insert vehicles"
on public.vehicles for insert
to authenticated
with check (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'customers'));
drop policy if exists "garage staff update vehicles" on public.vehicles;
create policy "garage staff update vehicles"
on public.vehicles for update
to authenticated
using (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'customers'))
with check (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'customers'));
drop policy if exists "garage managers delete vehicles" on public.vehicles;
create policy "garage managers delete vehicles"
on public.vehicles for delete
to authenticated
using (garage_id=private.active_garage_id() and private.is_garage_manager(garage_id));

drop policy if exists "public can browse available stock" on public.stock_vehicles;
drop policy if exists "public browse active garage stock" on public.stock_vehicles;
drop policy if exists "anonymous browse active garage stock" on public.stock_vehicles;
create policy "anonymous browse active garage stock"
on public.stock_vehicles for select
to anon
using (
  status in ('available','reserved')
  and exists (
    select 1 from public.garages g
    where g.id=garage_id and g.status='active' and g.public_showroom=true
  )
);
drop policy if exists "customers browse active garage stock" on public.stock_vehicles;
create policy "customers browse active garage stock"
on public.stock_vehicles for select
to authenticated
using (
  not public.is_staff()
  and status in ('available','reserved')
  and exists (
    select 1 from public.garages g
    where g.id=garage_id and g.status='active' and g.public_showroom=true
  )
);

drop policy if exists "garage staff manage stock" on public.stock_vehicles;
drop policy if exists "garage staff read stock" on public.stock_vehicles;
create policy "garage staff read stock"
on public.stock_vehicles for select
to authenticated
using (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'stock'));
drop policy if exists "garage staff insert stock" on public.stock_vehicles;
create policy "garage staff insert stock"
on public.stock_vehicles for insert
to authenticated
with check (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'stock'));
drop policy if exists "garage staff update stock" on public.stock_vehicles;
create policy "garage staff update stock"
on public.stock_vehicles for update
to authenticated
using (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'stock'))
with check (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'stock'));
drop policy if exists "garage managers delete stock" on public.stock_vehicles;
create policy "garage managers delete stock"
on public.stock_vehicles for delete
to authenticated
using (garage_id=private.active_garage_id() and private.is_garage_manager(garage_id));

drop policy if exists "garage staff manage job cards" on public.job_cards;
drop policy if exists "garage staff read job cards" on public.job_cards;
create policy "garage staff read job cards"
on public.job_cards for select
to authenticated
using (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'workshop'));
drop policy if exists "garage staff insert job cards" on public.job_cards;
create policy "garage staff insert job cards"
on public.job_cards for insert
to authenticated
with check (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'workshop'));
drop policy if exists "garage staff update job cards" on public.job_cards;
create policy "garage staff update job cards"
on public.job_cards for update
to authenticated
using (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'workshop'))
with check (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'workshop'));
drop policy if exists "garage managers delete job cards" on public.job_cards;
create policy "garage managers delete job cards"
on public.job_cards for delete
to authenticated
using (garage_id=private.active_garage_id() and private.is_garage_manager(garage_id));

drop policy if exists "customer read own job cards" on public.job_cards;
create policy "customer read own job cards"
on public.job_cards for select
to authenticated
using (
  user_id=(select auth.uid())
  and status='completed'
);

drop policy if exists "garage staff manage quotes" on public.quotes;
drop policy if exists "garage staff read quotes" on public.quotes;
create policy "garage staff read quotes"
on public.quotes for select
to authenticated
using (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'finance'));
drop policy if exists "garage staff insert quotes" on public.quotes;
create policy "garage staff insert quotes"
on public.quotes for insert
to authenticated
with check (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'finance'));
drop policy if exists "garage staff update quotes" on public.quotes;
create policy "garage staff update quotes"
on public.quotes for update
to authenticated
using (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'finance'))
with check (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'finance'));
drop policy if exists "garage managers delete quotes" on public.quotes;
create policy "garage managers delete quotes"
on public.quotes for delete
to authenticated
using (garage_id=private.active_garage_id() and private.is_garage_manager(garage_id));

drop policy if exists "customer read own quotes" on public.quotes;
create policy "customer read own quotes"
on public.quotes for select
to authenticated
using (
  user_id=(select auth.uid())
  and status in ('sent','accepted','declined','expired')
);

drop policy if exists "garage staff manage invoices" on public.invoices;
drop policy if exists "garage staff read invoices" on public.invoices;
create policy "garage staff read invoices"
on public.invoices for select
to authenticated
using (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'finance'));
drop policy if exists "garage staff insert invoices" on public.invoices;
create policy "garage staff insert invoices"
on public.invoices for insert
to authenticated
with check (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'finance'));
drop policy if exists "garage staff update invoices" on public.invoices;
create policy "garage staff update invoices"
on public.invoices for update
to authenticated
using (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'finance'))
with check (garage_id=private.active_garage_id() and private.has_garage_permission(garage_id,'finance'));
drop policy if exists "garage managers delete invoices" on public.invoices;
create policy "garage managers delete invoices"
on public.invoices for delete
to authenticated
using (garage_id=private.active_garage_id() and private.is_garage_manager(garage_id));

drop policy if exists "customer read own invoices" on public.invoices;
create policy "customer read own invoices"
on public.invoices for select
to authenticated
using (
  user_id=(select auth.uid())
  and status in ('unpaid','paid')
);

-- Optional workshop-operation tables created in later phases.
do $$
begin
  if to_regclass('public.job_cost_items') is not null then
    execute 'create index if not exists job_cost_items_garage_id_idx on public.job_cost_items(garage_id)';
    execute 'alter table public.job_cost_items alter column garage_id set default public.default_garage_id()';
    execute 'alter table public.job_cost_items alter column garage_id set not null';
    execute 'drop policy if exists "staff manage job cost items" on public.job_cost_items';
    execute 'drop policy if exists "garage staff manage job cost items" on public.job_cost_items';
    execute 'create policy "garage staff manage job cost items" on public.job_cost_items for all to authenticated using (garage_id=private.active_garage_id() and (private.has_garage_permission(garage_id,''workshop'') or private.has_garage_permission(garage_id,''finance''))) with check (garage_id=private.active_garage_id() and (private.has_garage_permission(garage_id,''workshop'') or private.has_garage_permission(garage_id,''finance'')))';
  end if;

  if to_regclass('public.inventory_parts') is not null then
    execute 'create index if not exists inventory_parts_garage_id_idx on public.inventory_parts(garage_id)';
    execute 'alter table public.inventory_parts alter column garage_id set default public.default_garage_id()';
    execute 'alter table public.inventory_parts alter column garage_id set not null';
    execute 'drop policy if exists "staff manage inventory parts" on public.inventory_parts';
    execute 'drop policy if exists "garage staff manage inventory parts" on public.inventory_parts';
    execute 'create policy "garage staff manage inventory parts" on public.inventory_parts for all to authenticated using (garage_id=private.active_garage_id() and (private.has_garage_permission(garage_id,''parts'') or private.has_garage_permission(garage_id,''purchasing''))) with check (garage_id=private.active_garage_id() and (private.has_garage_permission(garage_id,''parts'') or private.has_garage_permission(garage_id,''purchasing'')))';
  end if;

  if to_regclass('public.inventory_movements') is not null then
    execute 'create index if not exists inventory_movements_garage_id_idx on public.inventory_movements(garage_id)';
    execute 'alter table public.inventory_movements alter column garage_id set default public.default_garage_id()';
    execute 'alter table public.inventory_movements alter column garage_id set not null';
    execute 'drop policy if exists "staff manage inventory movements" on public.inventory_movements';
    execute 'drop policy if exists "garage staff manage inventory movements" on public.inventory_movements';
    execute 'create policy "garage staff manage inventory movements" on public.inventory_movements for all to authenticated using (garage_id=private.active_garage_id() and (private.has_garage_permission(garage_id,''parts'') or private.has_garage_permission(garage_id,''purchasing''))) with check (garage_id=private.active_garage_id() and (private.has_garage_permission(garage_id,''parts'') or private.has_garage_permission(garage_id,''purchasing'')))';
  end if;
end $$;

-- Tenant-aware storage.
-- Showroom photos stay public; check-in/inspection photos are private.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values (
  'job-photos',
  'job-photos',
  false,
  15728640,
  array['image/jpeg','image/png','image/webp','image/heic','image/heif']
)
on conflict(id) do update set
  public=false,
  file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "staff upload stock photos" on storage.objects;
drop policy if exists "staff update stock photos" on storage.objects;
drop policy if exists "staff delete stock photos" on storage.objects;
drop policy if exists "garage staff upload stock photos" on storage.objects;
drop policy if exists "garage staff update stock photos" on storage.objects;
drop policy if exists "garage staff delete stock photos" on storage.objects;

create policy "garage staff upload stock photos"
on storage.objects for insert
to authenticated
with check (
  bucket_id='stock-photos'
  and (storage.foldername(name))[1]=private.active_garage_id()::text
  and private.has_garage_permission(private.active_garage_id(),'stock')
);

create policy "garage staff update stock photos"
on storage.objects for update
to authenticated
using (
  bucket_id='stock-photos'
  and (storage.foldername(name))[1]=private.active_garage_id()::text
  and private.has_garage_permission(private.active_garage_id(),'stock')
)
with check (
  bucket_id='stock-photos'
  and (storage.foldername(name))[1]=private.active_garage_id()::text
  and private.has_garage_permission(private.active_garage_id(),'stock')
);

create policy "garage staff delete stock photos"
on storage.objects for delete
to authenticated
using (
  bucket_id='stock-photos'
  and (storage.foldername(name))[1]=private.active_garage_id()::text
  and private.has_garage_permission(private.active_garage_id(),'stock')
);

drop policy if exists "garage workshop read job photos" on storage.objects;
create policy "garage workshop read job photos"
on storage.objects for select
to authenticated
using (
  bucket_id='job-photos'
  and (storage.foldername(name))[1]=private.active_garage_id()::text
  and private.has_garage_permission(private.active_garage_id(),'workshop')
);

drop policy if exists "garage workshop upload job photos" on storage.objects;
create policy "garage workshop upload job photos"
on storage.objects for insert
to authenticated
with check (
  bucket_id='job-photos'
  and (storage.foldername(name))[1]=private.active_garage_id()::text
  and private.has_garage_permission(private.active_garage_id(),'workshop')
);

drop policy if exists "garage workshop update job photos" on storage.objects;
create policy "garage workshop update job photos"
on storage.objects for update
to authenticated
using (
  bucket_id='job-photos'
  and (storage.foldername(name))[1]=private.active_garage_id()::text
  and private.has_garage_permission(private.active_garage_id(),'workshop')
)
with check (
  bucket_id='job-photos'
  and (storage.foldername(name))[1]=private.active_garage_id()::text
  and private.has_garage_permission(private.active_garage_id(),'workshop')
);

drop policy if exists "garage workshop delete job photos" on storage.objects;
create policy "garage workshop delete job photos"
on storage.objects for delete
to authenticated
using (
  bucket_id='job-photos'
  and (storage.foldername(name))[1]=private.active_garage_id()::text
  and private.has_garage_permission(private.active_garage_id(),'workshop')
);

-- Data API exposure is explicit because Supabase no longer exposes new public tables automatically.
grant select on public.garages to anon,authenticated;
grant select on public.garage_services to anon,authenticated;
grant insert,update,delete on public.garage_services to authenticated;
grant insert,update on public.garages to authenticated;
grant select,insert,update,delete on public.garage_memberships to authenticated;
grant select,insert,update,delete on public.garage_invites to authenticated;
grant select,insert,update on public.garage_user_preferences to authenticated;
grant select on public.garage_services to anon,authenticated;
grant insert,update,delete on public.garage_services to authenticated;
grant select,insert,update,delete on public.job_checkins to authenticated;
grant select on public.garage_notifications to authenticated;
grant select,insert,delete on public.garage_notification_reads to authenticated;
grant select,insert,update,delete on public.push_subscriptions to authenticated;

-- Timestamps.
drop trigger if exists push_subscriptions_updated_at on public.push_subscriptions;
create trigger push_subscriptions_updated_at
before update on public.push_subscriptions
for each row execute function public.set_updated_at();

drop trigger if exists job_checkins_updated_at on public.job_checkins;
create trigger job_checkins_updated_at
before update on public.job_checkins
for each row execute function public.set_updated_at();

drop trigger if exists garage_services_updated_at on public.garage_services;
create trigger garage_services_updated_at
before update on public.garage_services
for each row execute function public.set_updated_at();

drop trigger if exists garages_updated_at on public.garages;
create trigger garages_updated_at
before update on public.garages
for each row execute function public.set_updated_at();

drop trigger if exists garage_memberships_updated_at on public.garage_memberships;
create trigger garage_memberships_updated_at
before update on public.garage_memberships
for each row execute function public.set_updated_at();

drop trigger if exists garage_invites_updated_at on public.garage_invites;
create trigger garage_invites_updated_at
before update on public.garage_invites
for each row execute function public.set_updated_at();

drop trigger if exists garage_user_preferences_updated_at on public.garage_user_preferences;
create trigger garage_user_preferences_updated_at
before update on public.garage_user_preferences
for each row execute function public.set_updated_at();

drop trigger if exists garage_services_updated_at on public.garage_services;
create trigger garage_services_updated_at
before update on public.garage_services
for each row execute function public.set_updated_at();

-- Quick verification queries to run after activation:
-- select id,slug,name,status,plan from public.garages;
-- select garage_id,user_id,role,active from public.garage_memberships;
-- select count(*) from public.bookings where garage_id is null; -- must be 0
-- select count(*) from public.stock_vehicles where garage_id is null; -- must be 0

commit;
