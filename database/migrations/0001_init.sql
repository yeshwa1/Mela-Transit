-- Mela Transit / YeneRoute — initial database schema
-- Target: PostgreSQL 14+ with PostGIS 3.x (Supabase and Railway both work).

create extension if not exists postgis;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums (created defensively so this migration can be re-run safely)
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'transit_mode') then
    create type transit_mode as enum ('minibus', 'higer', 'sheger', 'anbessa', 'lrt');
  end if;
  if not exists (select 1 from pg_type where typname = 'node_kind') then
    create type node_kind as enum ('tera', 'roundabout', 'bus_stop', 'lrt_station', 'landmark');
  end if;
  if not exists (select 1 from pg_type where typname = 'report_target') then
    create type report_target as enum ('node', 'edge');
  end if;
  if not exists (select 1 from pg_type where typname = 'report_type') then
    create type report_type as enum (
      'queue_none', 'queue_15', 'queue_30', 'no_taxis',
      'fare_mismatch', 'road_closed', 'tera_moved', 'boarding_time'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'edge_source') then
    create type edge_source as enum ('seed', 'ambassador', 'community');
  end if;
  if not exists (select 1 from pg_type where typname = 'submission_status') then
    create type submission_status as enum ('pending', 'approved', 'rejected');
  end if;
end $$;

-- Safe upgrade for databases created before boarding-time reports existed.
alter type report_type add value if not exists 'boarding_time';

-- ---------------------------------------------------------------------------
-- Shared triggers
-- ---------------------------------------------------------------------------
create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end $$;

create or replace function sync_node_location()
returns trigger
language plpgsql
as $$
begin
  new.location := st_setsrid(st_makepoint(new.lng, new.lat), 4326)::geography;
  return new;
end $$;

-- Check constraints cannot contain subqueries, so array validation lives here.
create or replace function array_has_blank_entry(items text[])
returns boolean
language sql
immutable
parallel safe
as $$
  select exists (
    select 1 from unnest(items) as entry(value) where btrim(value) = ''
  );
$$;

create or replace function validate_report_target()
returns trigger
language plpgsql
as $$
declare
  target_found boolean;
begin
  if new.target_type = 'node' then
    select exists(select 1 from transit_nodes where id = new.target_id) into target_found;
  else
    select exists(select 1 from transit_edges where id = new.target_id) into target_found;
  end if;

  if not target_found then
    raise exception 'Unknown %: %', new.target_type, new.target_id
      using errcode = '23503';
  end if;

  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Landmarks / nodes
-- ---------------------------------------------------------------------------
create table if not exists transit_nodes (
  id text primary key check (id ~ '^[a-z0-9_]+$'),
  name_en text not null check (length(trim(name_en)) between 1 and 120),
  name_am text not null check (length(trim(name_am)) between 1 and 120),
  aliases text[] not null default '{}',
  lat numeric(9,6) not null check (lat between -90 and 90),
  lng numeric(9,6) not null check (lng between -180 and 180),
  location geography(point, 4326),
  is_major_transfer_hub boolean not null default false,
  kind node_kind not null,
  notes_en text check (notes_en is null or length(notes_en) <= 500),
  notes_am text check (notes_am is null or length(notes_am) <= 500),
  verified_at timestamptz,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transit_nodes_aliases_nonempty
    check (not array_has_blank_entry(aliases))
);

drop trigger if exists trg_nodes_location on transit_nodes;
create trigger trg_nodes_location
  before insert or update of lat, lng on transit_nodes
  for each row execute function sync_node_location();

drop trigger if exists trg_nodes_updated on transit_nodes;
create trigger trg_nodes_updated
  before update on transit_nodes
  for each row execute function set_updated_at();

create index if not exists transit_nodes_location_gix on transit_nodes using gist (location);
create index if not exists transit_nodes_hub_idx on transit_nodes (is_major_transfer_hub) where is_major_transfer_hub;

-- ---------------------------------------------------------------------------
-- Transit lines / edges
-- ---------------------------------------------------------------------------
create table if not exists transit_edges (
  id text primary key check (id ~ '^[a-z0-9_-]+$'),
  mode transit_mode not null,
  line_label text check (line_label is null or length(trim(line_label)) between 1 and 40),
  origin_node text not null references transit_nodes(id) on update cascade on delete restrict,
  destination_node text not null references transit_nodes(id) on update cascade on delete restrict,
  intermediate_landmarks text[] not null default '{}',
  fare_etb numeric(6,2) not null check (fare_etb > 0 and fare_etb <= 1000),
  duration_mins integer not null check (duration_mins between 1 and 240),
  boarding_notes_en text not null check (length(trim(boarding_notes_en)) between 1 and 500),
  boarding_notes_am text not null check (length(trim(boarding_notes_am)) between 1 and 500),
  conductor_call_am text check (conductor_call_am is null or length(trim(conductor_call_am)) <= 120),
  directional boolean not null default true,
  active boolean not null default true,
  source edge_source not null default 'seed',
  verified_at timestamptz,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transit_edges_no_self_loop check (origin_node <> destination_node),
  constraint transit_edges_intermediate_nonempty
    check (not array_has_blank_entry(intermediate_landmarks))
);

drop trigger if exists trg_edges_updated on transit_edges;
create trigger trg_edges_updated
  before update on transit_edges
  for each row execute function set_updated_at();

create index if not exists transit_edges_origin_idx on transit_edges (origin_node) where active;
create index if not exists transit_edges_dest_idx on transit_edges (destination_node) where active;
create index if not exists transit_edges_mode_idx on transit_edges (mode) where active;

-- ---------------------------------------------------------------------------
-- Community reports (queue, fare mismatch, closures)
-- ---------------------------------------------------------------------------
create table if not exists transit_reports (
  id uuid primary key default gen_random_uuid(),
  target_type report_target not null,
  target_id text not null,
  report_type report_type not null,
  value_minutes integer check (value_minutes is null or value_minutes between 0 and 180),
  observed_fare_etb numeric(6,2) check (observed_fare_etb is null or (observed_fare_etb > 0 and observed_fare_etb <= 1000)),
  observed_at timestamptz,
  user_hash text not null check (length(user_hash) between 16 and 128),
  idempotency_key text not null unique check (length(idempotency_key) between 8 and 120),
  trust_weight numeric(3,2) not null default 1.00 check (trust_weight between 0 and 5),
  created_at timestamptz not null default now(),
  -- UTC keeps the generated expression immutable; one similar report per minute.
  bucket_minute timestamp generated always as (
    date_trunc('minute', created_at at time zone 'UTC')
  ) stored,
  constraint reports_rate_limit unique (user_hash, target_id, report_type, bucket_minute)
);

drop trigger if exists trg_reports_target on transit_reports;
create trigger trg_reports_target
  before insert on transit_reports
  for each row execute function validate_report_target();

-- Safe upgrade for existing report tables.
alter table transit_reports add column if not exists observed_at timestamptz;

create index if not exists transit_reports_target_time_idx on transit_reports (target_id, created_at desc);
create index if not exists transit_reports_type_time_idx on transit_reports (report_type, created_at desc);
create index if not exists transit_reports_boarding_time_idx on transit_reports (target_id, observed_at desc);

-- ---------------------------------------------------------------------------
-- Route submissions and moderation
-- ---------------------------------------------------------------------------
create table if not exists route_submissions (
  id uuid primary key default gen_random_uuid(),
  proposed_edge jsonb not null,
  note text check (note is null or length(note) <= 1000),
  submitter_hash text not null check (length(submitter_hash) >= 16),
  status submission_status not null default 'pending',
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by text
);

create index if not exists route_submissions_status_idx on route_submissions (status, created_at desc);

create table if not exists audit_log (
  id bigserial primary key,
  entity_type text not null,
  entity_id text not null,
  action text not null,
  actor text not null,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_log_entity_idx on audit_log (entity_type, entity_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Standard fare brackets (informational; edges carry the displayed fare)
-- ---------------------------------------------------------------------------
create table if not exists fare_rules (
  mode transit_mode not null,
  distance_band_km integer not null check (distance_band_km > 0),
  fare_etb numeric(6,2) not null check (fare_etb > 0),
  updated_at timestamptz not null default now(),
  primary key (mode, distance_band_km)
);

drop trigger if exists trg_fare_rules_updated on fare_rules;
create trigger trg_fare_rules_updated
  before update on fare_rules
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- Public read views
-- ---------------------------------------------------------------------------
create or replace view v_node_public as
select
  id,
  name_en,
  name_am,
  aliases,
  st_y(location::geometry) as lat,
  st_x(location::geometry) as lng,
  is_major_transfer_hub,
  kind,
  notes_en,
  notes_am,
  verified_at
from transit_nodes;

create or replace view v_edge_public as
select
  id, mode, line_label, origin_node, destination_node,
  intermediate_landmarks, fare_etb, duration_mins,
  boarding_notes_en, boarding_notes_am, conductor_call_am,
  directional, verified_at
from transit_edges
where active;

create or replace view v_queue_status as
select
  target_id,
  round(avg(
    (case report_type
       when 'queue_none' then 0
       when 'queue_15' then 15
       when 'queue_30' then 30
       when 'no_taxis' then 45
       else coalesce(value_minutes, 0)
     end) * trust_weight
  )::numeric) as estimated_minutes,
  count(*)::integer as report_count,
  max(created_at) as updated_at
from transit_reports
where target_type = 'node'
  and report_type in ('queue_none', 'queue_15', 'queue_30', 'no_taxis')
  and created_at > now() - interval '45 minutes'
group by target_id;

-- ---------------------------------------------------------------------------
-- Row level security
-- Public users can read the graph and submit reports/submissions.
-- Moderators set `app.role = 'admin'` on their connection/session.
-- ---------------------------------------------------------------------------
alter table transit_nodes enable row level security;
alter table transit_edges enable row level security;
alter table transit_reports enable row level security;
alter table route_submissions enable row level security;
alter table audit_log enable row level security;
alter table fare_rules enable row level security;

drop policy if exists nodes_public_read on transit_nodes;
create policy nodes_public_read on transit_nodes for select using (true);

drop policy if exists edges_public_read on transit_edges;
create policy edges_public_read on transit_edges for select using (active);

drop policy if exists reports_public_insert on transit_reports;
create policy reports_public_insert on transit_reports for insert with check (true);

drop policy if exists reports_admin_read on transit_reports;
create policy reports_admin_read on transit_reports for select
  using (current_setting('app.role', true) = 'admin');

drop policy if exists submissions_public_insert on route_submissions;
create policy submissions_public_insert on route_submissions for insert with check (true);

drop policy if exists submissions_admin_all on route_submissions;
create policy submissions_admin_all on route_submissions for all
  using (current_setting('app.role', true) = 'admin')
  with check (current_setting('app.role', true) = 'admin');

drop policy if exists nodes_admin_all on transit_nodes;
create policy nodes_admin_all on transit_nodes for all
  using (current_setting('app.role', true) = 'admin')
  with check (current_setting('app.role', true) = 'admin');

drop policy if exists edges_admin_all on transit_edges;
create policy edges_admin_all on transit_edges for all
  using (current_setting('app.role', true) = 'admin')
  with check (current_setting('app.role', true) = 'admin');

drop policy if exists audit_admin_all on audit_log;
create policy audit_admin_all on audit_log for all
  using (current_setting('app.role', true) = 'admin')
  with check (current_setting('app.role', true) = 'admin');

drop policy if exists fare_rules_public_read on fare_rules;
create policy fare_rules_public_read on fare_rules for select using (true);

-- Supabase-style roles are granted when present; harmless on plain Postgres.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant usage on schema public to anon;
    grant select on v_node_public, v_edge_public, v_queue_status, fare_rules to anon;
    grant insert on transit_reports, route_submissions to anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant usage on schema public to authenticated;
    grant select on v_node_public, v_edge_public, v_queue_status, fare_rules to authenticated;
    grant insert on transit_reports, route_submissions to authenticated;
  end if;
end $$;
