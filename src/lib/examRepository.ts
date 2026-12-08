import { SupabaseClient } from '@supabase/supabase-js';
import {
  ArrangementRules,
  ExamMeta,
  ExamScheduleDay,
  ExamShift,
  ExamState,
  GuardAssignment,
  Room,
  SeatAssignment,
  StaffMember,
  Student,
} from '@/types/exam';
import { DEFAULT_ARRANGEMENT_RULES } from './storage';
import { formatBenchSeatLabel } from './seatingEngine';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function ensureUuid(id?: string): string {
  if (id && UUID_REGEX.test(id)) return id;
  return crypto.randomUUID();
}

function chunkArray<T>(items: T[], size = 500): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export type ExamStatus = 'draft' | 'active' | 'archived';

export interface SchoolProfile {
  id: string;
  owner_id: string;
  name: string;
  address: string;
  logo_url: string | null;
  signature_url: string | null;
}

export interface UserProfile {
  id: string;
  email: string | null;
  full_name: string;
  avatar_url: string | null;
}

export async function loadUserProfile(
  supabase: SupabaseClient,
  userId: string
): Promise<UserProfile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, avatar_url')
    .eq('id', userId)
    .maybeSingle<UserProfile>();

  if (error) throw error;
  return data ?? null;
}

export async function saveUserProfile(
  supabase: SupabaseClient,
  userId: string,
  fullName: string
): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .upsert(
      { id: userId, full_name: fullName.trim(), updated_at: new Date().toISOString() },
      { onConflict: 'id' }
    );

  if (error) throw error;
}

export interface ExamSummary {
  id: string;
  school_id: string;
  exam_name: string;
  academic_year: string;
  exam_date_ad: string | null;
  exam_date_bs: string;
  shift: string;
  controller: string;
  status: ExamStatus;
  arrange_config: Partial<ArrangementRules> | null;
  guards_per_room?: 1 | 2;
  rule_presets?: unknown[];
  created_at: string;
  updated_at: string;
}

export interface LoadedWorkspaceData {
  school: SchoolProfile | null;
  exams: ExamSummary[];
  activeExam: ExamSummary | null;
  state: ExamState;
}

export async function loadSchoolAndExam(
  supabase: SupabaseClient,
  userId: string,
  requestedExamId?: string
): Promise<LoadedWorkspaceData> {
  const { data: school, error: schoolErr } = await supabase
    .from('schools')
    .select('*')
    .eq('owner_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle<SchoolProfile>();

  if (schoolErr) throw schoolErr;

  if (!school) {
    return {
      school: null,
      exams: [],
      activeExam: null,
      state: {
        meta: {
          institutionName: '',
          examTitle: '',
          academicYear: '',
          examDateAD: new Date().toISOString().slice(0, 10),
          examDateBS: '',
          shiftTime: 'Morning',
          subjectOrNotes: '',
        },
        rooms: [],
        students: [],
        assignments: [],
        lastStrategy: 'interleaved',
        rules: { ...DEFAULT_ARRANGEMENT_RULES },
        rulePresets: [],
        lastArrangedAt: null,
        staff: [],
        examDays: [],
        guardAssignments: [],
        guardsPerRoom: 1,
      },
    };
  }

  const [roomsRes, staffRes, examsRes] = await Promise.all([
    supabase
      .from('school_rooms')
      .select('*')
      .eq('school_id', school.id)
      .order('block', { ascending: true })
      .order('room_no', { ascending: true }),
    supabase
      .from('school_staff')
      .select('*')
      .eq('school_id', school.id)
      .order('name', { ascending: true }),
    supabase
      .from('exams')
      .select('*')
      .eq('school_id', school.id)
      .order('created_at', { ascending: false }),
  ]);

  if (roomsRes.error) throw roomsRes.error;
  if (staffRes.error) throw staffRes.error;
  if (examsRes.error) throw examsRes.error;

  const exams = (examsRes.data ?? []) as ExamSummary[];
  const activeExam =
    (requestedExamId ? exams.find((e) => e.id === requestedExamId) : undefined) ??
    exams.find((e) => e.status === 'active') ??
    exams[0] ??
    null;

  const rooms: Room[] = (roomsRes.data ?? []).map((r) => ({
    id: r.id,
    block: r.block,
    roomNumber: r.room_no,
    floor: r.floor,
    benches: r.benches,
    seatsPerBench: r.seats_per_bench,
    columns: r.columns ?? 3,
    isActive: r.is_active,
  }));

  const staff: StaffMember[] = (staffRes.data ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    ...(s.designation ? { designation: s.designation } : {}),
    ...(s.subjects ? { subjects: s.subjects } : {}),
    ...(s.phone ? { phone: s.phone } : {}),
    isActive: s.is_active,
  }));

  if (!activeExam) {
    return {
      school,
      exams,
      activeExam: null,
      state: {
        meta: {
          institutionName: school.name,
          examTitle: '',
          academicYear: '',
          examDateAD: new Date().toISOString().slice(0, 10),
          examDateBS: '',
          shiftTime: 'Morning',
          subjectOrNotes: '',
        },
        rooms,
        students: [],
        assignments: [],
        lastStrategy: 'interleaved',
        rules: { ...DEFAULT_ARRANGEMENT_RULES },
        rulePresets: [],
        lastArrangedAt: null,
        staff,
        examDays: [],
        guardAssignments: [],
        guardsPerRoom: 1,
      },
    };
  }

  const [studentsRes, allocRes, daysRes, guardRes] = await Promise.all([
    supabase
      .from('exam_students')
      .select('*')
      .eq('exam_id', activeExam.id),
    supabase
      .from('exam_seat_allocations')
      .select('*')
      .eq('exam_id', activeExam.id),
    supabase
      .from('exam_schedule_days')
      .select('*')
      .eq('exam_id', activeExam.id),
    supabase
      .from('exam_guard_assignments')
      .select('*')
      .eq('exam_id', activeExam.id),
  ]);

  if (studentsRes.error) throw studentsRes.error;
  if (allocRes.error) throw allocRes.error;
  if (daysRes.error) throw daysRes.error;
  if (guardRes.error) throw guardRes.error;

  const students: Student[] = (studentsRes.data ?? []).map((s) => ({
    id: s.id,
    rollNumber: s.roll_no,
    ...(s.symbol_no ? { symbolNumber: s.symbol_no } : {}),
    name: s.name,
    className: s.class_name,
    ...(s.section ? { section: s.section } : {}),
    ...(s.subject ? { subject: s.subject } : {}),
  }));

  // Rebuild full SeatAssignment slots for active rooms if allocations exist
  const allocRows = allocRes.data ?? [];
  const allocMap = new Map<string, string>();
  for (const row of allocRows) {
    allocMap.set(`${row.room_id}-B${row.bench_no}-S${row.seat_idx}`, row.student_id);
  }

  const assignments: SeatAssignment[] = [];
  if (allocRows.length > 0) {
    for (const room of rooms.filter((r) => r.isActive)) {
      for (let b = 1; b <= room.benches; b++) {
        for (let s = 1; s <= room.seatsPerBench; s++) {
          const slotId = `${room.id}-B${b}-S${s}`;
          assignments.push({
            id: slotId,
            roomId: room.id,
            benchIndex: b,
            seatIndex: s,
            studentId: allocMap.get(slotId) ?? null,
          });
        }
      }
    }
  }

  const examDays: ExamScheduleDay[] = (daysRes.data ?? []).map((d) => ({
    id: d.id,
    dateAD: d.date_ad ?? '',
    ...(d.date_bs ? { dateBS: d.date_bs } : {}),
    shift: (d.shift as ExamShift) || 'Morning',
    ...(d.subject ? { subject: d.subject } : {}),
    ...(d.class_subjects && Object.keys(d.class_subjects).length > 0
      ? { classSubjects: d.class_subjects as Record<string, string> }
      : {}),
  }));

  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const guardAssignments: GuardAssignment[] = (guardRes.data ?? []).map((g) => {
    const rm = roomById.get(g.room_id);
    return {
      id: g.id,
      scheduleDayId: g.schedule_day_id,
      block: rm?.block ?? 'Block A',
      roomId: g.room_id,
      roomNo: rm?.roomNumber ?? '',
      primaryStaffId: g.primary_staff_id ?? '',
      ...(g.assistant_staff_id !== null && g.assistant_staff_id !== undefined
        ? { assistantStaffId: g.assistant_staff_id }
        : {}),
      ...(g.is_room_repeat_warning ? { isRoomRepeatWarning: true } : {}),
      ...(g.is_subject_conflict_warning ? { isSubjectConflictWarning: true } : {}),
    };
  });

  const mergedRules: ArrangementRules = {
    ...DEFAULT_ARRANGEMENT_RULES,
    ...(activeExam.arrange_config ?? {}),
  };

  const hasAssistant = guardAssignments.some((g) => g.assistantStaffId !== undefined);

  return {
    school,
    exams,
    activeExam,
    state: {
      meta: {
        institutionName: school.name,
        examTitle: activeExam.exam_name,
        academicYear: activeExam.academic_year ?? '',
        examDateAD: activeExam.exam_date_ad ?? '',
        examDateBS: activeExam.exam_date_bs ?? '',
        shiftTime: activeExam.shift ?? 'Morning',
        subjectOrNotes: activeExam.controller ?? '',
      },
      rooms,
      students,
      assignments,
      lastStrategy: mergedRules.strategy,
      rules: mergedRules,
      rulePresets: Array.isArray(activeExam.rule_presets)
        ? (activeExam.rule_presets as ExamState['rulePresets'])
        : [],
      lastArrangedAt: allocRows.length > 0 ? activeExam.updated_at : null,
      staff,
      examDays,
      guardAssignments,
      guardsPerRoom: activeExam.guards_per_room === 2 ? 2 : hasAssistant ? 2 : 1,
    },
  };
}

export async function createSchoolAndInitialExam(
  supabase: SupabaseClient,
  userId: string,
  schoolName: string,
  address: string
): Promise<{ school: SchoolProfile; exam: ExamSummary }> {
  const { data: school, error: schoolErr } = await supabase
    .from('schools')
    .insert({
      owner_id: userId,
      name: schoolName.trim(),
      address: address.trim(),
    })
    .select('*')
    .single<SchoolProfile>();

  if (schoolErr) throw schoolErr;

  const { data: exam, error: examErr } = await supabase
    .from('exams')
    .insert({
      school_id: school.id,
      exam_name: 'First Terminal Examination',
      academic_year: '2083 / 2026',
      exam_date_ad: new Date().toISOString().slice(0, 10),
      shift: 'Morning',
      status: 'active',
    })
    .select('*')
    .single<ExamSummary>();

  if (examErr) throw examErr;

  return { school, exam };
}

export async function saveSchoolRooms(
  supabase: SupabaseClient,
  schoolId: string,
  rooms: Room[]
): Promise<{ rooms: Room[]; idMap: Map<string, string> }> {
  const idMap = new Map<string, string>();
  const normalized = rooms.map((r) => {
    const uuid = ensureUuid(r.id);
    idMap.set(r.id, uuid);
    return { ...r, id: uuid };
  });

  const { data: existing } = await supabase
    .from('school_rooms')
    .select('id')
    .eq('school_id', schoolId);

  const keepIds = new Set(normalized.map((r) => r.id));
  const deleteIds = (existing ?? [])
    .map((e) => e.id as string)
    .filter((id) => !keepIds.has(id));

  if (deleteIds.length > 0) {
    const { error } = await supabase
      .from('school_rooms')
      .delete()
      .in('id', deleteIds);
    if (error) throw error;
  }

  if (normalized.length > 0) {
    const rows = normalized.map((r) => ({
      id: r.id,
      school_id: schoolId,
      block: r.block,
      room_no: r.roomNumber,
      floor: r.floor,
      benches: r.benches,
      seats_per_bench: r.seatsPerBench,
      columns: r.columns,
      is_active: r.isActive,
    }));
    const { error } = await supabase
      .from('school_rooms')
      .upsert(rows, { onConflict: 'id' });
    if (error) throw error;
  }

  return { rooms: normalized, idMap };
}

export async function saveSchoolStaff(
  supabase: SupabaseClient,
  schoolId: string,
  staff: StaffMember[]
): Promise<{ staff: StaffMember[]; idMap: Map<string, string> }> {
  const idMap = new Map<string, string>();
  const normalized = staff.map((s) => {
    const uuid = ensureUuid(s.id);
    idMap.set(s.id, uuid);
    return { ...s, id: uuid };
  });

  const { data: existing } = await supabase
    .from('school_staff')
    .select('id')
    .eq('school_id', schoolId);

  const keepIds = new Set(normalized.map((s) => s.id));
  const deleteIds = (existing ?? [])
    .map((e) => e.id as string)
    .filter((id) => !keepIds.has(id));

  if (deleteIds.length > 0) {
    const { error } = await supabase
      .from('school_staff')
      .delete()
      .in('id', deleteIds);
    if (error) throw error;
  }

  if (normalized.length > 0) {
    const rows = normalized.map((s) => ({
      id: s.id,
      school_id: schoolId,
      name: s.name,
      designation: s.designation ?? '',
      subjects: s.subjects ?? '',
      phone: s.phone ?? '',
      is_active: s.isActive,
    }));
    const { error } = await supabase
      .from('school_staff')
      .upsert(rows, { onConflict: 'id' });
    if (error) throw error;
  }

  return { staff: normalized, idMap };
}

export async function saveExamStudents(
  supabase: SupabaseClient,
  schoolId: string,
  examId: string,
  students: Student[]
): Promise<{ students: Student[]; idMap: Map<string, string> }> {
  const idMap = new Map<string, string>();
  const normalized = students.map((s) => {
    const uuid = ensureUuid(s.id);
    idMap.set(s.id, uuid);
    return { ...s, id: uuid };
  });

  const { error: delErr } = await supabase
    .from('exam_students')
    .delete()
    .eq('exam_id', examId);
  if (delErr) throw delErr;

  if (normalized.length > 0) {
    const rows = normalized.map((s) => ({
      id: s.id,
      exam_id: examId,
      school_id: schoolId,
      roll_no: s.rollNumber,
      symbol_no: s.symbolNumber ?? '',
      name: s.name,
      class_name: s.className,
      section: s.section ?? '',
      subject: s.subject ?? '',
    }));

    for (const batch of chunkArray(rows, 500)) {
      const { error } = await supabase.from('exam_students').insert(batch);
      if (error) throw error;
    }
  }

  return { students: normalized, idMap };
}

export async function saveSeatAllocations(
  supabase: SupabaseClient,
  schoolId: string,
  examId: string,
  rooms: Room[],
  assignments: SeatAssignment[]
): Promise<void> {
  const { error: delErr } = await supabase
    .from('exam_seat_allocations')
    .delete()
    .eq('exam_id', examId);
  if (delErr) throw delErr;

  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const rows = assignments
    .filter((a) => a.studentId !== null && UUID_REGEX.test(a.roomId) && UUID_REGEX.test(a.studentId))
    .map((a) => {
      const rm = roomMap.get(a.roomId);
      return {
        exam_id: examId,
        school_id: schoolId,
        room_id: a.roomId,
        student_id: a.studentId as string,
        bench_no: a.benchIndex,
        seat_idx: a.seatIndex,
        seat_label: formatBenchSeatLabel(
          a.benchIndex,
          a.seatIndex,
          rm?.seatsPerBench ?? 2
        ),
      };
    });

  for (const batch of chunkArray(rows, 500)) {
    const { error } = await supabase
      .from('exam_seat_allocations')
      .insert(batch);
    if (error) throw error;
  }

  await supabase
    .from('exams')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', examId);
}

export async function saveScheduleDays(
  supabase: SupabaseClient,
  schoolId: string,
  examId: string,
  examDays: ExamScheduleDay[]
): Promise<{ examDays: ExamScheduleDay[]; idMap: Map<string, string> }> {
  const idMap = new Map<string, string>();
  const normalized = examDays.map((d) => {
    const uuid = ensureUuid(d.id);
    idMap.set(d.id, uuid);
    return { ...d, id: uuid };
  });

  const { data: existing } = await supabase
    .from('exam_schedule_days')
    .select('id')
    .eq('exam_id', examId);

  const keepIds = new Set(normalized.map((d) => d.id));
  const deleteIds = (existing ?? [])
    .map((e) => e.id as string)
    .filter((id) => !keepIds.has(id));

  if (deleteIds.length > 0) {
    const { error } = await supabase
      .from('exam_schedule_days')
      .delete()
      .in('id', deleteIds);
    if (error) throw error;
  }

  if (normalized.length > 0) {
    const rows = normalized.map((d) => ({
      id: d.id,
      exam_id: examId,
      school_id: schoolId,
      date_ad: d.dateAD || null,
      date_bs: d.dateBS ?? '',
      shift: d.shift,
      subject: d.subject ?? '',
      class_subjects: d.classSubjects ?? {},
    }));
    const { error } = await supabase
      .from('exam_schedule_days')
      .upsert(rows, { onConflict: 'id' });
    if (error) throw error;
  }

  return { examDays: normalized, idMap };
}

export async function saveGuardAssignments(
  supabase: SupabaseClient,
  schoolId: string,
  examId: string,
  assignments: GuardAssignment[]
): Promise<void> {
  const { error: delErr } = await supabase
    .from('exam_guard_assignments')
    .delete()
    .eq('exam_id', examId);
  if (delErr) throw delErr;

  const rows = assignments
    .filter((a) => UUID_REGEX.test(a.scheduleDayId) && UUID_REGEX.test(a.roomId))
    .map((a) => ({
      exam_id: examId,
      school_id: schoolId,
      schedule_day_id: a.scheduleDayId,
      room_id: a.roomId,
      primary_staff_id:
        a.primaryStaffId && UUID_REGEX.test(a.primaryStaffId)
          ? a.primaryStaffId
          : null,
      assistant_staff_id:
        a.assistantStaffId && UUID_REGEX.test(a.assistantStaffId)
          ? a.assistantStaffId
          : null,
      is_room_repeat_warning: Boolean(a.isRoomRepeatWarning),
      is_subject_conflict_warning: Boolean(a.isSubjectConflictWarning),
    }));

  for (const batch of chunkArray(rows, 500)) {
    const { error } = await supabase
      .from('exam_guard_assignments')
      .insert(batch);
    if (error) throw error;
  }
}

export async function saveExamMetaAndRules(
  supabase: SupabaseClient,
  schoolId: string,
  examId: string,
  meta: ExamMeta,
  rules: ArrangementRules
): Promise<void> {
  if (meta.institutionName.trim()) {
    await supabase
      .from('schools')
      .update({ name: meta.institutionName.trim() })
      .eq('id', schoolId);
  }

  const { error } = await supabase
    .from('exams')
    .update({
      exam_name: meta.examTitle || 'Untitled Examination',
      academic_year: meta.academicYear || '',
      exam_date_ad: meta.examDateAD || null,
      exam_date_bs: meta.examDateBS || '',
      shift: meta.shiftTime || 'Morning',
      controller: meta.subjectOrNotes || '',
      arrange_config: rules,
      updated_at: new Date().toISOString(),
    })
    .eq('id', examId);

  if (error) throw error;
}

export interface CreateNewExamParams {
  schoolId: string;
  examName: string;
  academicYear: string;
  examDateAD: string;
  examDateBS: string;
  shift: string;
  copyStudentsFromExamId?: string;
}

export async function createNewExamWithReuse(
  supabase: SupabaseClient,
  params: CreateNewExamParams
): Promise<ExamSummary> {
  const { data: newExam, error: examErr } = await supabase
    .from('exams')
    .insert({
      school_id: params.schoolId,
      exam_name: params.examName.trim(),
      academic_year: params.academicYear.trim(),
      exam_date_ad: params.examDateAD || null,
      exam_date_bs: params.examDateBS.trim(),
      shift: params.shift.trim() || 'Morning',
      status: 'active',
    })
    .select('*')
    .single<ExamSummary>();

  if (examErr) throw examErr;

  if (params.copyStudentsFromExamId) {
    const { data: sourceStudents, error: fetchErr } = await supabase
      .from('exam_students')
      .select('roll_no, symbol_no, name, class_name, section, subject, remarks')
      .eq('exam_id', params.copyStudentsFromExamId);

    if (fetchErr) throw fetchErr;

    if (sourceStudents && sourceStudents.length > 0) {
      const copies = sourceStudents.map((s) => ({
        exam_id: newExam.id,
        school_id: params.schoolId,
        roll_no: s.roll_no,
        symbol_no: s.symbol_no ?? '',
        name: s.name,
        class_name: s.class_name,
        section: s.section ?? '',
        subject: s.subject ?? '',
        remarks: s.remarks ?? '',
      }));

      for (const batch of chunkArray(copies, 500)) {
        const { error: insErr } = await supabase
          .from('exam_students')
          .insert(batch);
        if (insErr) throw insErr;
      }
    }
  }

  return newExam;
}

export async function toggleArchiveExam(
  supabase: SupabaseClient,
  examId: string,
  status: ExamStatus
): Promise<void> {
  const { error } = await supabase
    .from('exams')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', examId);
  if (error) throw error;
}

export async function migrateLocalDataToSupabase(
  supabase: SupabaseClient,
  schoolId: string,
  examId: string,
  localState: ExamState
): Promise<void> {
  await saveExamMetaAndRules(
    supabase,
    schoolId,
    examId,
    localState.meta,
    localState.rules
  );

  const { rooms, idMap: roomIdMap } = await saveSchoolRooms(
    supabase,
    schoolId,
    localState.rooms
  );

  const { idMap: staffIdMap } = await saveSchoolStaff(
    supabase,
    schoolId,
    localState.staff ?? []
  );

  const { idMap: stuIdMap } = await saveExamStudents(
    supabase,
    schoolId,
    examId,
    localState.students
  );

  const mappedAssignments: SeatAssignment[] = localState.assignments.map((a) => ({
    ...a,
    roomId: roomIdMap.get(a.roomId) ?? a.roomId,
    studentId: a.studentId ? (stuIdMap.get(a.studentId) ?? a.studentId) : null,
  }));
  await saveSeatAllocations(supabase, schoolId, examId, rooms, mappedAssignments);

  const { idMap: dayIdMap } = await saveScheduleDays(
    supabase,
    schoolId,
    examId,
    localState.examDays ?? []
  );

  const mappedGuards: GuardAssignment[] = (localState.guardAssignments ?? []).map((g) => ({
    ...g,
    scheduleDayId: dayIdMap.get(g.scheduleDayId) ?? g.scheduleDayId,
    roomId: roomIdMap.get(g.roomId) ?? g.roomId,
    primaryStaffId: g.primaryStaffId
      ? (staffIdMap.get(g.primaryStaffId) ?? g.primaryStaffId)
      : '',
    ...(g.assistantStaffId
      ? { assistantStaffId: staffIdMap.get(g.assistantStaffId) ?? g.assistantStaffId }
      : {}),
  }));
  await saveGuardAssignments(supabase, schoolId, examId, mappedGuards);
}
