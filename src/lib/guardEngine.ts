import * as XLSX from 'xlsx';
import {
  ExamScheduleDay,
  ExamShift,
  GuardAssignment,
  GuardRosterResult,
  Room,
  SeatAssignment,
  StaffMember,
  Student,
} from '@/types/exam';
import { sortRoomsDeterministically } from './seatingEngine';
import { convertAdToBs, convertBsToAd, normalizeAdDate } from './nepaliDate';

export interface GuardRosterOptions {
  seatAssignments?: SeatAssignment[];
  students?: Student[];
  avoidSubjectTeacher?: boolean;
}

function parseSubjectTokens(raw?: string): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(/[,;/|]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function getRoomSubjectsForDay(
  day: ExamScheduleDay | undefined,
  roomClasses: Set<string>
): Set<string> {
  if (!day) return new Set();
  const subjects = new Set<string>();
  if (day.classSubjects && Object.keys(day.classSubjects).length > 0) {
    if (roomClasses.size > 0) {
      for (const cls of roomClasses) {
        const sub = day.classSubjects[cls];
        if (sub) {
          for (const tok of parseSubjectTokens(sub)) subjects.add(tok);
        }
      }
    } else {
      for (const sub of Object.values(day.classSubjects)) {
        for (const tok of parseSubjectTokens(sub)) subjects.add(tok);
      }
    }
  }
  if (subjects.size === 0 && day.subject) {
    for (const tok of parseSubjectTokens(day.subject)) subjects.add(tok);
  }
  return subjects;
}

export function hasSubjectConflict(
  member: StaffMember | undefined,
  roomSubjects: Set<string>
): boolean {
  if (!member?.subjects || roomSubjects.size === 0) return false;
  const staffSubjects = parseSubjectTokens(member.subjects);
  for (const sub of staffSubjects) {
    if (roomSubjects.has(sub)) return true;
  }
  return false;
}

const SHIFT_ORDER: Record<ExamScheduleDay['shift'], number> = {
  Morning: 0,
  Day: 1,
  Afternoon: 2,
};

export function sortExamDays(examDays: ExamScheduleDay[]): ExamScheduleDay[] {
  return [...examDays].sort((a, b) => {
    const dateCmp = a.dateAD.localeCompare(b.dateAD);
    if (dateCmp !== 0) return dateCmp;
    return (SHIFT_ORDER[a.shift] ?? 0) - (SHIFT_ORDER[b.shift] ?? 0);
  });
}

/**
 * Pure, deterministic invigilator rotation engine.
 * Guarantees no double-booking on the same day/shift and avoids repeating
 * any staff member in the same room across exam days while balancing duty counts.
 */
export function generateGuardRoster(
  rooms: Room[],
  staff: StaffMember[],
  examDays: ExamScheduleDay[],
  guardsPerRoom: 1 | 2,
  options: GuardRosterOptions = {}
): GuardRosterResult {
  const {
    seatAssignments = [],
    students = [],
    avoidSubjectTeacher = true,
  } = options;

  const activeRooms = sortRoomsDeterministically(rooms.filter((r) => r.isActive));
  const activeStaff = [...staff]
    .filter((s) => s.isActive)
    .sort((a, b) => a.name.localeCompare(b.name));
  const sortedDays = sortExamDays(examDays);

  // Build roomId -> Set<className> from current seatAssignments
  const studentClassMap = new Map(students.map((s) => [s.id, s.className]));
  const roomClassesMap = new Map<string, Set<string>>();
  for (const a of seatAssignments) {
    if (!a.studentId) continue;
    const cls = studentClassMap.get(a.studentId);
    if (!cls) continue;
    const set = roomClassesMap.get(a.roomId) ?? new Set<string>();
    set.add(cls);
    roomClassesMap.set(a.roomId, set);
  }

  const assignments: GuardAssignment[] = [];
  const shortageWarnings: string[] = [];
  let repeatWarningCount = 0;

  if (activeRooms.length === 0 || sortedDays.length === 0) {
    return {
      assignments,
      shortageWarnings,
      repeatWarningCount: 0,
      generatedAt: new Date().toISOString(),
    };
  }

  // Track total duty count and last day index each staff guarded each room
  const dutyCount = new Map<string, number>(activeStaff.map((s) => [s.id, 0]));
  const roomLastDay = new Map<string, Map<string, number>>();
  for (const s of activeStaff) {
    roomLastDay.set(s.id, new Map<string, number>());
  }

  const sortCandidates = (list: StaffMember[], dayIdx: number) =>
    [...list].sort((a, b) => {
      const cntA = dutyCount.get(a.id) ?? 0;
      const cntB = dutyCount.get(b.id) ?? 0;
      if (cntA !== cntB) return cntA - cntB;
      const idxA = activeStaff.findIndex((x) => x.id === a.id);
      const idxB = activeStaff.findIndex((x) => x.id === b.id);
      const rotA = (idxA + dayIdx) % activeStaff.length;
      const rotB = (idxB + dayIdx) % activeStaff.length;
      return rotA - rotB;
    });

  const pickStaffForSlot = (
    roomId: string,
    dayIdx: number,
    bookedToday: Set<string>,
    roomSubjects: Set<string>
  ): { staffId: string; isRepeat: boolean; isSubjectConflict: boolean } | null => {
    const available = activeStaff.filter((s) => !bookedToday.has(s.id));
    if (available.length === 0) return null;

    const isSafeSubject = (s: StaffMember) =>
      !avoidSubjectTeacher || !hasSubjectConflict(s, roomSubjects);

    // 1. Never guarded this room AND no subject conflict
    const neverGuardedClean = available.filter(
      (s) => !roomLastDay.get(s.id)?.has(roomId) && isSafeSubject(s)
    );
    if (neverGuardedClean.length > 0) {
      const picked = sortCandidates(neverGuardedClean, dayIdx)[0];
      return { staffId: picked.id, isRepeat: false, isSubjectConflict: false };
    }

    // 2. Never guarded this room (even if subject conflict)
    const neverGuardedAny = available.filter(
      (s) => !roomLastDay.get(s.id)?.has(roomId)
    );
    if (neverGuardedAny.length > 0) {
      const picked = sortCandidates(neverGuardedAny, dayIdx)[0];
      return {
        staffId: picked.id,
        isRepeat: false,
        isSubjectConflict: avoidSubjectTeacher && hasSubjectConflict(picked, roomSubjects),
      };
    }

    // 3. Fallback: unavoidable repeat -> pick longest-ago guarded (preferring no subject conflict)
    const sortedRepeat = [...available].sort((a, b) => {
      const lastA = roomLastDay.get(a.id)?.get(roomId) ?? -1;
      const lastB = roomLastDay.get(b.id)?.get(roomId) ?? -1;
      if (lastA !== lastB) return lastA - lastB;
      const subA = isSafeSubject(a) ? 0 : 1;
      const subB = isSafeSubject(b) ? 0 : 1;
      if (subA !== subB) return subA - subB;
      const cntA = dutyCount.get(a.id) ?? 0;
      const cntB = dutyCount.get(b.id) ?? 0;
      return cntA - cntB;
    });
    const picked = sortedRepeat[0];
    return {
      staffId: picked.id,
      isRepeat: true,
      isSubjectConflict: avoidSubjectTeacher && hasSubjectConflict(picked, roomSubjects),
    };
  };

  sortedDays.forEach((day, dayIdx) => {
    const bookedToday = new Set<string>();
    const needed = activeRooms.length * guardsPerRoom;
    if (activeStaff.length < needed) {
      const adStr = normalizeAdDate(day.dateAD);
      const bsStr = day.dateBS || convertAdToBs(adStr);
      shortageWarnings.push(
        `${bsStr || adStr} (${day.shift}): Need ${needed} active staff for ${activeRooms.length} rooms, but only ${activeStaff.length} active.`
      );
    }

    for (const room of activeRooms) {
      const roomClasses = roomClassesMap.get(room.id) ?? new Set<string>();
      const roomSubjects = getRoomSubjectsForDay(day, roomClasses);

      let primaryStaffId = '';
      let assistantStaffId: string | undefined = undefined;
      let isRoomRepeatWarning = false;
      let isSubjectConflictWarning = false;

      const primaryPick = pickStaffForSlot(room.id, dayIdx, bookedToday, roomSubjects);
      if (primaryPick) {
        primaryStaffId = primaryPick.staffId;
        bookedToday.add(primaryStaffId);
        dutyCount.set(primaryStaffId, (dutyCount.get(primaryStaffId) ?? 0) + 1);
        roomLastDay.get(primaryStaffId)?.set(room.id, dayIdx);
        if (primaryPick.isRepeat) isRoomRepeatWarning = true;
        if (primaryPick.isSubjectConflict) isSubjectConflictWarning = true;
      }

      if (guardsPerRoom === 2) {
        const assistantPick = pickStaffForSlot(room.id, dayIdx, bookedToday, roomSubjects);
        if (assistantPick) {
          assistantStaffId = assistantPick.staffId;
          bookedToday.add(assistantStaffId);
          dutyCount.set(assistantStaffId, (dutyCount.get(assistantStaffId) ?? 0) + 1);
          roomLastDay.get(assistantStaffId)?.set(room.id, dayIdx);
          if (assistantPick.isRepeat) isRoomRepeatWarning = true;
          if (assistantPick.isSubjectConflict) isSubjectConflictWarning = true;
        }
      }

      if (isRoomRepeatWarning) repeatWarningCount++;

      assignments.push({
        id: `guard-${day.id}-${room.id}`,
        scheduleDayId: day.id,
        block: room.block,
        roomId: room.id,
        roomNo: room.roomNumber,
        primaryStaffId,
        ...(guardsPerRoom === 2 ? { assistantStaffId: assistantStaffId ?? '' } : {}),
        ...(isRoomRepeatWarning ? { isRoomRepeatWarning: true } : {}),
        ...(isSubjectConflictWarning ? { isSubjectConflictWarning: true } : {}),
      });
    }
  });

  return {
    assignments,
    shortageWarnings,
    repeatWarningCount,
    generatedAt: new Date().toISOString(),
  };
}

export interface GuardValidationResult {
  sameDayConflict: boolean;
  roomRepeatConflict: boolean;
  warnings: string[];
}

/**
 * Validates a manual guard assignment or override for double-booking
 * on the same day/shift and same-room repeat across other exam days.
 */
export function validateGuardChange(
  assignments: GuardAssignment[],
  targetAssignmentId: string,
  newStaffId: string,
  role: 'primary' | 'assistant' = 'primary'
): GuardValidationResult {
  if (!newStaffId) {
    return { sameDayConflict: false, roomRepeatConflict: false, warnings: [] };
  }

  const target = assignments.find((a) => a.id === targetAssignmentId);
  if (!target) {
    return { sameDayConflict: false, roomRepeatConflict: false, warnings: [] };
  }

  // Check same-slot conflict (Primary == Assistant in same room)
  const otherSlotInSameRoom =
    role === 'primary' ? target.assistantStaffId : target.primaryStaffId;
  let sameDayConflict = otherSlotInSameRoom === newStaffId;
  let roomRepeatConflict = false;

  for (const a of assignments) {
    if (a.id === targetAssignmentId) continue;
    const isAssignedHere =
      a.primaryStaffId === newStaffId || a.assistantStaffId === newStaffId;
    if (!isAssignedHere) continue;

    if (a.scheduleDayId === target.scheduleDayId) {
      sameDayConflict = true;
    }
    if (a.roomId === target.roomId && a.scheduleDayId !== target.scheduleDayId) {
      roomRepeatConflict = true;
    }
  }

  const warnings: string[] = [];
  if (sameDayConflict) {
    warnings.push('Double-booked on this same day/shift');
  }
  if (roomRepeatConflict) {
    warnings.push(`Repeated in Room ${target.roomNo} on another day`);
  }

  return { sameDayConflict, roomRepeatConflict, warnings };
}

export function parsePastedStaff(rawText: string): {
  staff: StaffMember[];
  skipped: number;
} {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const staff: StaffMember[] = [];
  let skipped = 0;

  lines.forEach((line, idx) => {
    const delimiter = line.includes('\t') ? '\t' : ',';
    const cols = line.split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ''));

    if (
      idx === 0 &&
      cols.some((c) =>
        ['name', 'fullname', 'staffname', 'designation', 'phone'].includes(
          c.toLowerCase().replace(/[^a-z]/g, '')
        )
      )
    ) {
      return;
    }

    const name = cols[0];
    if (!name) {
      skipped++;
      return;
    }

    const designation = cols[1] || '';
    const phone = cols[2] || '';
    const subjects = cols[3] || '';

    staff.push({
      id: `staff-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      ...(designation ? { designation } : {}),
      ...(phone ? { phone } : {}),
      ...(subjects ? { subjects } : {}),
      isActive: true,
    });
  });

  return { staff, skipped };
}

function normCol(h: unknown): string {
  return String(h ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export async function importStaffFromFile(file: File): Promise<StaffMember[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);

  const parsed: StaffMember[] = [];
  rows.forEach((row, idx) => {
    const entries = Object.entries(row).map(([k, v]) => [normCol(k), v] as const);
    const get = (...keys: string[]): string => {
      for (const k of keys) {
        const found = entries.find(([hk]) => hk === k || hk.includes(k));
        if (found && String(found[1] ?? '').trim() !== '') {
          return String(found[1]).trim();
        }
      }
      return '';
    };

    const name = get('fullname', 'staffname', 'name', 'invigilator');
    if (!name) return;
    const designation = get('designation', 'role', 'post', 'position');
    const subjects = get('subjects', 'subject', 'teaches');
    const phone = get('phone', 'mobile', 'contact', 'phoneno');
    const activeRaw = get('active', 'status', 'isactive').toLowerCase();
    const isActive = !['no', 'false', '0', 'leave', 'onleave', 'inactive'].includes(activeRaw);

    parsed.push({
      id: `staff-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      ...(designation ? { designation } : {}),
      ...(subjects ? { subjects } : {}),
      ...(phone ? { phone } : {}),
      isActive,
    });
  });

  if (parsed.length === 0) {
    throw new Error(
      'No valid staff rows found. Expected columns: Full Name, Designation (optional), Phone (optional).'
    );
  }
  return parsed;
}

export function downloadSampleStaffCsv(): void {
  const csv = [
    'Full Name,Designation,Subjects,Phone,Active',
    'Ramesh Adhikari,Senior Teacher,"Math, Opt Math",9841000001,Yes',
    'Sunita Gurung,Lecturer,"Science, Health",9841000002,Yes',
    'Bikash Thapa,Assistant Teacher,English,9841000003,Yes',
    'Kamala Shrestha,Senior Teacher,Nepali,9841000004,Yes',
    'Deepak Bhandari,Lecturer,"Social, GK",9841000005,Yes',
    'Anita Karki,Assistant Teacher,"Computer, Science",9841000006,Yes',
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'staff_bulk_template.csv';
  a.click();
  URL.revokeObjectURL(url);
}

function parseShift(val: string): ExamShift {
  const s = val.trim().toLowerCase();
  if (s.includes('after')) return 'Afternoon';
  if (s === 'day' || s.includes('mid')) return 'Day';
  return 'Morning';
}

export async function importExamDaysFromFile(file: File): Promise<ExamScheduleDay[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
    raw: false,
    dateNF: 'yyyy-mm-dd',
  });

  const parsed: ExamScheduleDay[] = [];
  rows.forEach((row, idx) => {
    const entries = Object.entries(row).map(([k, v]) => [normCol(k), v] as const);
    const get = (keys: string[], excludeSubstrings: string[] = []): string => {
      // 1. Exact match first
      for (const k of keys) {
        const found = entries.find(
          ([hk]) => hk === k && !excludeSubstrings.some((ex) => hk.includes(ex))
        );
        if (found && String(found[1] ?? '').trim() !== '') {
          return String(found[1]).trim();
        }
      }
      // 2. Partial match fallback
      for (const k of keys) {
        const found = entries.find(
          ([hk]) => hk.includes(k) && !excludeSubstrings.some((ex) => hk.includes(ex))
        );
        if (found && String(found[1] ?? '').trim() !== '') {
          return String(found[1]).trim();
        }
      }
      return '';
    };

    let dateAD = normalizeAdDate(
      get(['datead', 'ad', 'examdate', 'date'], ['bs', 'nepali'])
    );
    let dateBS = get(['datebs', 'bsdate', 'nepalidate', 'bs']);
    if (!dateAD && dateBS) {
      dateAD = convertBsToAd(dateBS);
    }
    if (!dateAD && !dateBS) return;
    if (!dateBS && dateAD) {
      dateBS = convertAdToBs(dateAD);
    }
    const shift = parseShift(get(['shift', 'time']));
    const subject = get(['subject', 'generalsubject', 'note']);
    const classSubjectsRaw = get(['classsubjects', 'routine', 'classwise']);

    const classSubjects: Record<string, string> = {};
    if (classSubjectsRaw) {
      for (const pair of classSubjectsRaw.split(/[;|]+/)) {
        const idxColon = pair.indexOf(':');
        if (idxColon > 0) {
          const cls = pair.slice(0, idxColon).trim();
          const sub = pair.slice(idxColon + 1).trim();
          if (cls && sub) classSubjects[cls] = sub;
        }
      }
    }

    parsed.push({
      id: `day-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      dateAD,
      ...(dateBS ? { dateBS } : {}),
      shift,
      ...(subject ? { subject } : {}),
      ...(Object.keys(classSubjects).length > 0 ? { classSubjects } : {}),
    });
  });

  if (parsed.length === 0) {
    throw new Error(
      'No valid exam days found. Expected columns: Date (AD), Date (BS), Shift, Subject.'
    );
  }
  return parsed;
}

export function downloadSampleExamDaysCsv(): void {
  const csv = [
    'Date (AD),Date (BS),Shift,Class Subjects',
    '2026-12-03,2083-08-24 BS,Morning,"Class 1: Math; Class 2: English; Class 3: English; Class 4: Math; Class 5: Math; Class 6: Nepali; Class 7: Nepali; Class 8: Nepali"',
    '2026-12-04,2083-08-25 BS,Morning,"Class 1: Nepali; Class 2: Science; Class 3: Science; Class 4: Nepali; Class 5: Nepali; Class 6: Science; Class 7: Science; Class 8: Science"',
    '2026-12-05,2083-08-27 BS,Morning,"Class 1: Science; Class 2: Math; Class 3: Math; Class 4: English; Class 5: English; Class 6: Math; Class 7: Math; Class 8: Math"',
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'exam_days_bulk_template.csv';
  a.click();
  URL.revokeObjectURL(url);
}
