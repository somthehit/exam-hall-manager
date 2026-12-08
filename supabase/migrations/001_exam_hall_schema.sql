-- =============================================================================
-- Exam Hall Management & Auto-Seat Arrangement System
-- Idempotent PostgreSQL + Row Level Security (RLS) Migration
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Reusable Master Tables (Persist Across All Exams)
-- -----------------------------------------------------------------------------

create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  address text default '',
  logo_url text,
  signature_url text,
  created_at timestamptz default now()
);

create table if not exists public.school_rooms (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  block text not null default 'Block A',
  room_no text not null,
  floor text not null default 'Ground',
  benches int not null check (benches > 0),
  seats_per_bench int not null check (seats_per_bench > 0),
  columns int not null default 3 check (columns > 0),
  is_active boolean not null default true,
  unique (school_id, block, room_no)
);

create table if not exists public.school_staff (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  designation text default '',
  subjects text default '',
  phone text default '',
  is_active boolean not null default true
);

-- -----------------------------------------------------------------------------
-- 2. Per-Exam Records (Stored & Archivable for Reuse)
-- -----------------------------------------------------------------------------

create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  exam_name text not null,
  academic_year text default '',
  exam_date_ad date,
  exam_date_bs text default '',
  shift text default 'Morning',
  controller text default '',
  status text not null default 'active' check (status in ('draft', 'active', 'archived')),
  arrange_config jsonb not null default '{"mode":"anti-cheat","blockOrder":"block-a-first","seatLabelStyle":"lr"}'::jsonb,
  guards_per_room int not null default 1 check (guards_per_room in (1, 2)),
  rule_presets jsonb not null default '[]'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.exam_students (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  roll_no text not null,
  symbol_no text default '',
  name text not null,
  class_name text not null,
  section text default '',
  subject text default '',
  remarks text default ''
);

create table if not exists public.exam_seat_allocations (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  room_id uuid not null references public.school_rooms(id) on delete cascade,
  student_id uuid not null references public.exam_students(id) on delete cascade,
  bench_no int not null,
  seat_idx int not null,
  seat_label text not null,
  unique (exam_id, room_id, bench_no, seat_idx),
  unique (exam_id, student_id)
);

create table if not exists public.exam_schedule_days (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  date_ad date,
  date_bs text default '',
  shift text not null default 'Morning',
  subject text default '',
  class_subjects jsonb not null default '{}'::jsonb
);

create table if not exists public.exam_guard_assignments (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  schedule_day_id uuid not null references public.exam_schedule_days(id) on delete cascade,
  room_id uuid not null references public.school_rooms(id) on delete cascade,
  primary_staff_id uuid references public.school_staff(id) on delete set null,
  assistant_staff_id uuid references public.school_staff(id) on delete set null,
  is_room_repeat_warning boolean not null default false,
  is_subject_conflict_warning boolean not null default false,
  unique (exam_id, schedule_day_id, room_id)
);

-- Idempotent column upgrades if tables already existed
alter table public.school_rooms add column if not exists columns int not null default 3;
alter table public.school_staff add column if not exists subjects text default '';
alter table public.exams add column if not exists guards_per_room int not null default 1;
alter table public.exams add column if not exists rule_presets jsonb not null default '[]'::jsonb;
alter table public.exam_students add column if not exists subject text default '';
alter table public.exam_schedule_days add column if not exists class_subjects jsonb not null default '{}'::jsonb;
alter table public.exam_guard_assignments add column if not exists is_subject_conflict_warning boolean not null default false;

-- -----------------------------------------------------------------------------
-- 3. Performance Indexes
-- -----------------------------------------------------------------------------

create index if not exists idx_exam_students_exam_id
  on public.exam_students(exam_id);

create index if not exists idx_exam_seat_allocations_exam_id
  on public.exam_seat_allocations(exam_id);

create index if not exists idx_exam_guard_assignments_exam_id
  on public.exam_guard_assignments(exam_id);

create index if not exists idx_exams_school_created_desc
  on public.exams(school_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 4. Row Level Security (RLS)
-- -----------------------------------------------------------------------------

alter table public.schools enable row level security;
alter table public.school_rooms enable row level security;
alter table public.school_staff enable row level security;
alter table public.exams enable row level security;
alter table public.exam_students enable row level security;
alter table public.exam_seat_allocations enable row level security;
alter table public.exam_schedule_days enable row level security;
alter table public.exam_guard_assignments enable row level security;

-- Helper expression: schools owned by current authenticated user
drop policy if exists "schools_owner_all" on public.schools;
create policy "schools_owner_all"
  on public.schools
  for all
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "school_rooms_owner_all" on public.school_rooms;
create policy "school_rooms_owner_all"
  on public.school_rooms
  for all
  to authenticated
  using (
    school_id in (select id from public.schools where owner_id = auth.uid())
  )
  with check (
    school_id in (select id from public.schools where owner_id = auth.uid())
  );

drop policy if exists "school_staff_owner_all" on public.school_staff;
create policy "school_staff_owner_all"
  on public.school_staff
  for all
  to authenticated
  using (
    school_id in (select id from public.schools where owner_id = auth.uid())
  )
  with check (
    school_id in (select id from public.schools where owner_id = auth.uid())
  );

drop policy if exists "exams_owner_all" on public.exams;
create policy "exams_owner_all"
  on public.exams
  for all
  to authenticated
  using (
    school_id in (select id from public.schools where owner_id = auth.uid())
  )
  with check (
    school_id in (select id from public.schools where owner_id = auth.uid())
  );

drop policy if exists "exam_students_owner_all" on public.exam_students;
create policy "exam_students_owner_all"
  on public.exam_students
  for all
  to authenticated
  using (
    school_id in (select id from public.schools where owner_id = auth.uid())
  )
  with check (
    school_id in (select id from public.schools where owner_id = auth.uid())
  );

drop policy if exists "exam_seat_allocations_owner_all" on public.exam_seat_allocations;
create policy "exam_seat_allocations_owner_all"
  on public.exam_seat_allocations
  for all
  to authenticated
  using (
    school_id in (select id from public.schools where owner_id = auth.uid())
  )
  with check (
    school_id in (select id from public.schools where owner_id = auth.uid())
  );

drop policy if exists "exam_schedule_days_owner_all" on public.exam_schedule_days;
create policy "exam_schedule_days_owner_all"
  on public.exam_schedule_days
  for all
  to authenticated
  using (
    school_id in (select id from public.schools where owner_id = auth.uid())
  )
  with check (
    school_id in (select id from public.schools where owner_id = auth.uid())
  );

drop policy if exists "exam_guard_assignments_owner_all" on public.exam_guard_assignments;
create policy "exam_guard_assignments_owner_all"
  on public.exam_guard_assignments
  for all
  to authenticated
  using (
    school_id in (select id from public.schools where owner_id = auth.uid())
  )
  with check (
    school_id in (select id from public.schools where owner_id = auth.uid())
  );

-- -----------------------------------------------------------------------------
-- 5. Storage Bucket for School Logos & Principal Signatures
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('school-assets', 'school-assets', false)
on conflict (id) do nothing;

drop policy if exists "school_assets_owner_select" on storage.objects;
create policy "school_assets_owner_select"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'school-assets'
    and (storage.foldername(name))[1] in (
      select id::text from public.schools where owner_id = auth.uid()
    )
  );

drop policy if exists "school_assets_owner_insert" on storage.objects;
create policy "school_assets_owner_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'school-assets'
    and (storage.foldername(name))[1] in (
      select id::text from public.schools where owner_id = auth.uid()
    )
  );

drop policy if exists "school_assets_owner_update" on storage.objects;
create policy "school_assets_owner_update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'school-assets'
    and (storage.foldername(name))[1] in (
      select id::text from public.schools where owner_id = auth.uid()
    )
  );

drop policy if exists "school_assets_owner_delete" on storage.objects;
create policy "school_assets_owner_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'school-assets'
    and (storage.foldername(name))[1] in (
      select id::text from public.schools where owner_id = auth.uid()
    )
  );
