-- =============================================================================
-- Exam Hall Management — schema hardening (002)
-- Adds lookup indexes and automatic updated_at timestamps.
-- Idempotent: safe to re-run.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Timestamp tracking
-- -----------------------------------------------------------------------------

alter table public.schools
  add column if not exists updated_at timestamptz default now();

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_schools_updated_at on public.schools;
create trigger trg_schools_updated_at
  before update on public.schools
  for each row
  execute function public.set_updated_at();

drop trigger if exists trg_exams_updated_at on public.exams;
create trigger trg_exams_updated_at
  before update on public.exams
  for each row
  execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. Foreign-key lookup indexes
-- -----------------------------------------------------------------------------

create index if not exists idx_school_rooms_school_id
  on public.school_rooms(school_id);

create index if not exists idx_school_staff_school_id
  on public.school_staff(school_id);

create index if not exists idx_exam_students_school_id
  on public.exam_students(school_id);

create index if not exists idx_exam_students_exam_roll
  on public.exam_students(exam_id, roll_no);

create index if not exists idx_exam_seat_allocations_school_id
  on public.exam_seat_allocations(school_id);

create index if not exists idx_exam_seat_allocations_room_id
  on public.exam_seat_allocations(room_id);

create index if not exists idx_exam_schedule_days_exam_id
  on public.exam_schedule_days(exam_id);

create index if not exists idx_exam_guard_assignments_schedule_day
  on public.exam_guard_assignments(schedule_day_id);
