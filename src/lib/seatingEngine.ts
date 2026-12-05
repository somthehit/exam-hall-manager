import {
  ArrangementResult,
  ArrangementRules,
  ArrangementStrategy,
  Room,
  RollOrderMode,
  SeatAssignment,
  SeparationMode,
  Student,
  StudentOrderField,
} from '@/types/exam';

const FALLBACK_RULES: ArrangementRules = {
  strategy: 'interleaved',
  orderBy: 'roll',
  rollOrder: 'ascending',
  separationMode: 'different_class_bench',
  fillMode: 'pack_rooms',
  seatDirection: 'left_to_right',
  roomMixMode: 'grouped_classes',
  blockClassPins: {},
  excludedClasses: [],
};

/** Normalize any partial/legacy rules object into a complete one. */
export function normalizeArrangementRules(
  rules: Partial<ArrangementRules> | ArrangementStrategy | undefined
): ArrangementRules {
  if (typeof rules === 'string') {
    return { ...FALLBACK_RULES, strategy: rules };
  }
  return { ...FALLBACK_RULES, ...(rules ?? {}) };
}

export function getRoomCapacity(room: Room): number {
  return Math.max(0, room.benches) * Math.max(1, room.seatsPerBench);
}

export function getSeatPositionName(seatIndex: number, seatsPerBench: number): string {
  if (seatsPerBench === 2) {
    return seatIndex === 1 ? 'Left' : 'Right';
  }
  if (seatsPerBench === 3) {
    if (seatIndex === 1) return 'Left';
    if (seatIndex === 2) return 'Middle';
    return 'Right';
  }
  return `S${seatIndex}`;
}

export function formatBenchSeatLabel(
  benchIndex: number,
  seatIndex: number,
  seatsPerBench: number
): string {
  return `B${benchIndex}-${getSeatPositionName(seatIndex, seatsPerBench)}`;
}

export function parseBenchSeatLabel(
  label: string
): { benchIndex: number; seatIndex: number } | null {
  const m = String(label ?? '')
    .trim()
    .match(/^B(\d+)-(Left|Middle|Right|S(\d+))$/i);
  if (!m) return null;
  const benchIndex = Number.parseInt(m[1], 10);
  const pos = m[2].toLowerCase();
  let seatIndex = 1;
  if (pos === 'left') seatIndex = 1;
  else if (pos === 'middle') seatIndex = 2;
  else if (pos === 'right') seatIndex = 2; // resolved against seatsPerBench when needed
  else if (m[3]) seatIndex = Number.parseInt(m[3], 10);
  return { benchIndex, seatIndex };
}

export function getTotalCapacity(rooms: Room[], activeOnly = true): number {
  return rooms
    .filter((r) => (activeOnly ? r.isActive : true))
    .reduce((sum, r) => sum + getRoomCapacity(r), 0);
}

export function getUniqueBlocks(rooms: Room[]): string[] {
  return Array.from(
    new Set(rooms.map((r) => r.block.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

export function sortRoomsDeterministically(rooms: Room[]): Room[] {
  return [...rooms].sort((a, b) => {
    const blockCmp = a.block.localeCompare(b.block, undefined, { numeric: true });
    if (blockCmp !== 0) return blockCmp;
    return a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true });
  });
}

export function sortStudentsDeterministically(students: Student[]): Student[] {
  return [...students].sort((a, b) => {
    const clsCmp = a.className.localeCompare(b.className, undefined, { numeric: true });
    if (clsCmp !== 0) return clsCmp;
    return a.rollNumber.localeCompare(b.rollNumber, undefined, { numeric: true });
  });
}

function buildEmptySlots(rooms: Room[]): SeatAssignment[] {
  const slots: SeatAssignment[] = [];
  for (const room of rooms) {
    for (let b = 1; b <= room.benches; b++) {
      for (let s = 1; s <= room.seatsPerBench; s++) {
        slots.push({
          id: `${room.id}-B${b}-S${s}`,
          roomId: room.id,
          benchIndex: b,
          seatIndex: s,
          studentId: null,
        });
      }
    }
  }
  return slots;
}

// ---------------------------------------------------------------------------
// Arrangement rules — roll ordering, slot ordering, separation & pin helpers
// ---------------------------------------------------------------------------

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Applies the order field + direction inside one class list. */
function orderClassList(
  list: Student[],
  orderBy: StudentOrderField,
  mode: RollOrderMode
): Student[] {
  const valueOf = (s: Student) => (orderBy === 'name' ? s.name : s.rollNumber);
  const sorted = [...list].sort((a, b) =>
    valueOf(a).localeCompare(valueOf(b), undefined, { numeric: true })
  );
  switch (mode) {
    case 'descending':
      return sorted.reverse();
    case 'zigzag': {
      const out: Student[] = [];
      let lo = 0;
      let hi = sorted.length - 1;
      let takeFront = true;
      while (lo <= hi) {
        if (takeFront) out.push(sorted[lo++]);
        else out.push(sorted[hi--]);
        takeFront = !takeFront;
      }
      return out;
    }
    case 'shuffled': {
      const keyed = sorted.map((s, i) => ({ s, k: hashSeed(`${s.id}|${i}|exam-seat`) }));
      keyed.sort((a, b) => a.k - b.k);
      return keyed.map((x) => x.s);
    }
    case 'ascending':
    default:
      return sorted;
  }
}

/** Groups students by class (deterministic class order) and applies the order rule. */
export function orderStudentsForArrangement(
  students: Student[],
  orderBy: StudentOrderField,
  mode: RollOrderMode
): Student[] {
  const byClass = new Map<string, Student[]>();
  for (const stu of sortStudentsDeterministically(students)) {
    const key = stu.className.trim() || 'Unassigned';
    const list = byClass.get(key) ?? [];
    list.push(stu);
    byClass.set(key, list);
  }
  const ordered: Student[] = [];
  for (const list of byClass.values()) {
    ordered.push(...orderClassList(list, orderBy, mode));
  }
  return ordered;
}

/**
 * Reorders slots according to the room-fill rule and seat direction:
 * - pack_rooms: finish one room before starting the next
 * - balanced_rooms: spread students across all rooms bench by bench
 * - right_to_left: fill each bench starting from its right-most seat
 */
function orderSlotsForArrangement(
  slots: SeatAssignment[],
  rooms: Room[],
  rules: ArrangementRules
): SeatAssignment[] {
  const benchOrder: Array<{ roomId: string; benchIndex: number }> = [];
  if (rules.fillMode === 'balanced_rooms') {
    const maxBench = rooms.reduce((m, r) => Math.max(m, r.benches), 0);
    for (let b = 1; b <= maxBench; b++) {
      for (const room of rooms) {
        if (b <= room.benches) benchOrder.push({ roomId: room.id, benchIndex: b });
      }
    }
  } else {
    for (const room of rooms) {
      for (let b = 1; b <= room.benches; b++) {
        benchOrder.push({ roomId: room.id, benchIndex: b });
      }
    }
  }

  const byBench = new Map<string, SeatAssignment[]>();
  for (const s of slots) {
    const key = `${s.roomId}-B${s.benchIndex}`;
    const arr = byBench.get(key) ?? [];
    arr.push(s);
    byBench.set(key, arr);
  }

  const flip = rules.seatDirection === 'right_to_left';
  const ordered: SeatAssignment[] = [];
  for (const bench of benchOrder) {
    const seats = (byBench.get(`${bench.roomId}-B${bench.benchIndex}`) ?? []).sort(
      (a, b) => a.seatIndex - b.seatIndex
    );
    if (flip) seats.reverse();
    ordered.push(...seats);
  }
  return ordered;
}

/** The value that must stay unique on a bench for the chosen separation rule. */
function separationKeyOf(stu: Student, mode: SeparationMode): string {
  const cls = stu.className.trim() || 'Unassigned';
  switch (mode) {
    case 'none':
      return '__any__';
    case 'different_class_and_section':
      return `${cls}::${(stu.section ?? '').trim()}`;
    case 'different_subject_bench':
      return stu.subject?.trim() || cls;
    default:
      return cls;
  }
}

function pinnedBlockOf(rules: ArrangementRules, className: string): string | null {
  const direct = rules.blockClassPins[className];
  if (direct) return direct;
  const lower = className.trim().toLowerCase();
  for (const [k, v] of Object.entries(rules.blockClassPins)) {
    if (k.trim().toLowerCase() === lower) return v;
  }
  return null;
}

function classAllowedInBlock(
  rules: ArrangementRules,
  className: string,
  block: string
): boolean {
  const pin = pinnedBlockOf(rules, className);
  if (!pin) return true;
  return pin.trim().toLowerCase() === block.trim().toLowerCase();
}

/**
 * Anti-cheating placement: fills slots in the given order, never repeating the
 * separation key (class / class+section / subject) on the same bench.
 * Honors roll order, block pins and the one-per-bench rule.
 */
function placeByRules(
  slots: SeatAssignment[],
  students: Student[],
  roomMap: Map<string, Room>,
  rules: ArrangementRules
): { assignments: SeatAssignment[]; assignedIds: Set<string> } {
  const mode = rules.separationMode;
  const queues = new Map<string, Student[]>();
  for (const stu of orderStudentsForArrangement(
    students,
    rules.orderBy,
    rules.rollOrder
  )) {
    const key = stu.className.trim() || 'Unassigned';
    const list = queues.get(key) ?? [];
    list.push(stu);
    queues.set(key, list);
  }

  const assignments = slots.map((s) => ({ ...s }));
  const assignedIds = new Set<string>();
  const benchKeys = new Map<string, Set<string>>();
  let lastSingleKey: string | null = null;
  let lastRoomId: string | null = null;

  const fillOne = (slot: SeatAssignment) => {
    const room = roomMap.get(slot.roomId);
    if (!room) return;
    if (slot.roomId !== lastRoomId) {
      lastSingleKey = null;
      lastRoomId = slot.roomId;
    }

    const benchKey = `${slot.roomId}-B${slot.benchIndex}`;
    const usedOnBench = benchKeys.get(benchKey) ?? new Set<string>();

    // Non-empty queues whose class may sit in this block, biggest queue first
    const candidates = Array.from(queues.entries())
      .filter(([cls, q]) => q.length > 0 && classAllowedInBlock(rules, cls, room.block))
      .sort((a, b) => {
        if (b[1].length !== a[1].length) return b[1].length - a[1].length;
        return a[0].localeCompare(b[0], undefined, { numeric: true });
      });

    if (candidates.length === 0) return;

    const singleSeat = room.seatsPerBench === 1;
    let chosen: Student | null = null;

    for (const [, queue] of candidates) {
      const idx = queue.findIndex((stu) => {
        const key = separationKeyOf(stu, mode);
        if (usedOnBench.has(key)) return false;
        if (singleSeat && lastSingleKey !== null && key === lastSingleKey) return false;
        return true;
      });
      if (idx >= 0) {
        chosen = queue.splice(idx, 1)[0];
        break;
      }
    }

    // Fallback: every remaining student conflicts on this bench — take the largest queue
    if (!chosen) {
      chosen = candidates[0][1].shift() ?? null;
    }
    if (!chosen) return;

    const key = separationKeyOf(chosen, mode);
    assignedIds.add(chosen.id);
    usedOnBench.add(key);
    benchKeys.set(benchKey, usedOnBench);
    lastSingleKey = key;
    slot.studentId = chosen.id;
  };

  if (mode === 'one_per_bench_if_possible') {
    // Pass 1: seat one student on every bench; Pass 2: fill the remaining seats
    const firstPass: SeatAssignment[] = [];
    const secondPass: SeatAssignment[] = [];
    const seenBenches = new Set<string>();
    for (const slot of assignments) {
      const benchKey = `${slot.roomId}-B${slot.benchIndex}`;
      if (seenBenches.has(benchKey)) secondPass.push(slot);
      else {
        seenBenches.add(benchKey);
        firstPass.push(slot);
      }
    }
    firstPass.forEach(fillOne);
    secondPass.forEach(fillOne);
  } else {
    assignments.forEach(fillOne);
  }

  return { assignments, assignedIds };
}

/** Plain fill in class + roll order (used for the sequential strategy / no separation). */
function placeSequentialOrdered(
  slots: SeatAssignment[],
  students: Student[],
  rules: ArrangementRules,
  roomMap: Map<string, Room>
): { assignments: SeatAssignment[]; assignedIds: Set<string> } {
  const remaining = orderStudentsForArrangement(
    students,
    rules.orderBy,
    rules.rollOrder
  );
  const assignments = slots.map((s) => ({ ...s }));
  const assignedIds = new Set<string>();

  for (const slot of assignments) {
    if (remaining.length === 0) break;
    const room = roomMap.get(slot.roomId);
    const idx = room
      ? remaining.findIndex((stu) => classAllowedInBlock(rules, stu.className, room.block))
      : 0;
    if (idx < 0) continue;
    const [student] = remaining.splice(idx, 1);
    slot.studentId = student.id;
    assignedIds.add(student.id);
  }

  return { assignments, assignedIds };
}

/** Dispatches to the right placement routine for the current rules. */
function placeIntoSlots(
  slots: SeatAssignment[],
  students: Student[],
  roomMap: Map<string, Room>,
  rules: ArrangementRules
): { assignments: SeatAssignment[]; assignedIds: Set<string> } {
  if (rules.strategy === 'sequential' || rules.separationMode === 'none') {
    return placeSequentialOrdered(slots, students, rules, roomMap);
  }
  return placeByRules(slots, students, roomMap, rules);
}

/**
 * Room-mix rule "mixed_classes": every eligible room receives a round-robin
 * share of each class & section, then each room is seated with the normal
 * bench separation rules.
 */
function placeMixedAcrossRooms(
  activeRooms: Room[],
  students: Student[],
  roomMap: Map<string, Room>,
  rules: ArrangementRules
): { assignments: SeatAssignment[]; assignedIds: Set<string> } {
  const remainingCap = new Map<string, number>();
  const byRoom = new Map<string, Student[]>();
  for (const room of activeRooms) {
    remainingCap.set(room.id, getRoomCapacity(room));
    byRoom.set(room.id, []);
  }

  const ordered = orderStudentsForArrangement(students, rules.orderBy, rules.rollOrder);
  // Group by class AND section so every room can receive a share of each section.
  const groups = new Map<string, { cls: string; list: Student[] }>();
  for (const stu of ordered) {
    const cls = stu.className.trim() || 'Unassigned';
    const section = (stu.section ?? '').trim();
    const key = `${cls}::${section}`;
    const entry = groups.get(key) ?? { cls, list: [] };
    entry.list.push(stu);
    groups.set(key, entry);
  }

  let groupIndex = 0;
  for (const { cls, list } of groups.values()) {
    const eligible = activeRooms.filter((r) => classAllowedInBlock(rules, cls, r.block));
    if (eligible.length === 0) {
      groupIndex++;
      continue;
    }
    // Rotate the starting room per class/section group so all rooms get a
    // similar mix of classes and sections.
    let cursor = groupIndex % eligible.length;

    for (const stu of list) {
      let target: Room | null = null;
      for (let i = 0; i < eligible.length; i++) {
        const candidate = eligible[(cursor + i) % eligible.length];
        if ((remainingCap.get(candidate.id) ?? 0) > 0) {
          target = candidate;
          cursor = (cursor + i + 1) % eligible.length;
          break;
        }
      }
      if (!target) break; // group has more students than the remaining capacity
      byRoom.get(target.id)!.push(stu);
      remainingCap.set(target.id, (remainingCap.get(target.id) ?? 0) - 1);
    }
    groupIndex++;
  }

  const assignments: SeatAssignment[] = [];
  const assignedIds = new Set<string>();

  for (const room of activeRooms) {
    const roomStudents = byRoom.get(room.id) ?? [];
    if (roomStudents.length === 0) continue;
    const slots = orderSlotsForArrangement(buildEmptySlots([room]), [room], rules);
    const res = placeIntoSlots(slots, roomStudents, roomMap, rules);
    assignments.push(...res.assignments);
    for (const id of res.assignedIds) assignedIds.add(id);
  }

  return { assignments, assignedIds };
}

function placeBlockSplit(
  activeRooms: Room[],
  students: Student[],
  roomMap: Map<string, Room>,
  rules: ArrangementRules
): { assignments: SeatAssignment[]; assignedIds: Set<string> } {
  const blocks = getUniqueBlocks(activeRooms);
  if (blocks.length === 0) {
    return { assignments: [], assignedIds: new Set<string>() };
  }

  const roomsByBlock = new Map<string, Room[]>();
  const capByBlock = new Map<string, number>();
  const studentsByBlock = new Map<string, Student[]>();

  for (const block of blocks) {
    const bRooms = activeRooms.filter((r) => r.block.trim() === block);
    roomsByBlock.set(block, bRooms);
    capByBlock.set(block, getTotalCapacity(bRooms, false));
    studentsByBlock.set(block, []);
  }

  // Group students by class
  const byClass = new Map<string, Student[]>();
  for (const stu of sortStudentsDeterministically(students)) {
    const key = stu.className.trim() || 'Unassigned';
    const arr = byClass.get(key) ?? [];
    arr.push(stu);
    byClass.set(key, arr);
  }

  // Partition classes across all blocks greedily to balance load within capacities
  const groups = Array.from(byClass.entries()).sort((a, b) => b[1].length - a[1].length);

  for (const [cls, group] of groups) {
    // Block pins win over the greedy partition
    const pin = pinnedBlockOf(rules, cls);
    const pool = pin
      ? blocks.filter((b) => b.trim().toLowerCase() === pin.trim().toLowerCase())
      : blocks;
    const candidates = pool.length > 0 ? pool : blocks;

    // Find block with largest remaining capacity that fits the whole class
    const bestFitBlock = [...candidates]
      .filter((b) => (capByBlock.get(b) ?? 0) - (studentsByBlock.get(b)?.length ?? 0) >= group.length)
      .sort(
        (a, b) =>
          (capByBlock.get(b) ?? 0) -
          (studentsByBlock.get(b)?.length ?? 0) -
          ((capByBlock.get(a) ?? 0) - (studentsByBlock.get(a)?.length ?? 0))
      )[0];

    if (bestFitBlock) {
      studentsByBlock.get(bestFitBlock)!.push(...group);
    } else {
      // Split across blocks with remaining capacity
      for (const s of group) {
        const targetBlock = candidates.find(
          (b) => (studentsByBlock.get(b)?.length ?? 0) < (capByBlock.get(b) ?? 0)
        );
        if (targetBlock) {
          studentsByBlock.get(targetBlock)!.push(s);
        }
      }
    }
  }

  const allAssignments: SeatAssignment[] = [];
  const allAssignedIds = new Set<string>();

  for (const block of blocks) {
    const blockRooms = roomsByBlock.get(block) ?? [];
    const slots = orderSlotsForArrangement(
      buildEmptySlots(blockRooms),
      blockRooms,
      rules
    );
    const res = placeIntoSlots(slots, studentsByBlock.get(block) ?? [], roomMap, rules);
    allAssignments.push(...res.assignments);
    for (const id of res.assignedIds) allAssignedIds.add(id);
  }

  return { assignments: allAssignments, assignedIds: allAssignedIds };
}

export function countAdjacentSameClassWarnings(
  assignments: SeatAssignment[],
  students: Student[]
): number {
  const studentMap = new Map(students.map((s) => [s.id, s]));
  const byBench = new Map<string, string[]>();

  for (const a of assignments) {
    if (!a.studentId) continue;
    const stu = studentMap.get(a.studentId);
    if (!stu) continue;
    const key = `${a.roomId}-B${a.benchIndex}`;
    const list = byBench.get(key) ?? [];
    list.push(stu.className);
    byBench.set(key, list);
  }

  let warnings = 0;
  for (const classes of byBench.values()) {
    if (classes.length < 2) continue;
    const unique = new Set(classes);
    if (unique.size < classes.length) {
      warnings += 1;
    }
  }
  return warnings;
}

export function runAutoArrangement(
  rooms: Room[],
  students: Student[],
  rulesInput: ArrangementRules | ArrangementStrategy
): ArrangementResult {
  const rules = normalizeArrangementRules(rulesInput);
  const activeRooms = sortRoomsDeterministically(rooms.filter((r) => r.isActive));
  const roomMap = new Map(activeRooms.map((r) => [r.id, r]));
  const slots = buildEmptySlots(activeRooms);

  // Classes excluded from this session are never seated
  const excluded = new Set(
    rules.excludedClasses.map((c) => c.trim().toLowerCase()).filter(Boolean)
  );
  const eligibleStudents = students.filter(
    (s) => !excluded.has(s.className.trim().toLowerCase())
  );

  let assignments: SeatAssignment[] = [];
  let assignedIds = new Set<string>();

  if (rules.strategy === 'block_split') {
    const res = placeBlockSplit(activeRooms, eligibleStudents, roomMap, rules);
    assignments = res.assignments;
    assignedIds = res.assignedIds;
  } else if (rules.roomMixMode === 'mixed_classes') {
    const res = placeMixedAcrossRooms(activeRooms, eligibleStudents, roomMap, rules);
    assignments = res.assignments;
    assignedIds = res.assignedIds;
  } else {
    const orderedSlots = orderSlotsForArrangement(slots, activeRooms, rules);
    const res = placeIntoSlots(orderedSlots, eligibleStudents, roomMap, rules);
    assignments = res.assignments;
    assignedIds = res.assignedIds;
  }

  const unassignedStudents = students.filter((s) => !assignedIds.has(s.id));
  const adjacentSameClassWarnings = countAdjacentSameClassWarnings(assignments, students);

  return {
    assignments,
    totalSeats: slots.length,
    assignedCount: assignedIds.size,
    unassignedCount: unassignedStudents.length,
    unassignedStudents,
    adjacentSameClassWarnings,
    strategy: rules.strategy,
    generatedAt: new Date().toISOString(),
  };
}

export function swapSeatAssignments(
  assignments: SeatAssignment[],
  seatIdA: string,
  seatIdB: string
): SeatAssignment[] {
  if (seatIdA === seatIdB) return assignments;
  const seatA = assignments.find((a) => a.id === seatIdA);
  const seatB = assignments.find((a) => a.id === seatIdB);
  if (!seatA || !seatB) return assignments;

  const studentA = seatA.studentId;
  const studentB = seatB.studentId;

  return assignments.map((a) => {
    if (a.id === seatIdA) return { ...a, studentId: studentB };
    if (a.id === seatIdB) return { ...a, studentId: studentA };
    return a;
  });
}

const CLASS_COLOR_PALETTE = [
  { bg: 'bg-blue-50', border: 'border-blue-300', text: 'text-blue-900', badge: 'bg-blue-100 text-blue-800 border-blue-200', dot: 'bg-blue-500' },
  { bg: 'bg-emerald-50', border: 'border-emerald-300', text: 'text-emerald-900', badge: 'bg-emerald-100 text-emerald-800 border-emerald-200', dot: 'bg-emerald-500' },
  { bg: 'bg-amber-50', border: 'border-amber-300', text: 'text-amber-900', badge: 'bg-amber-100 text-amber-800 border-amber-200', dot: 'bg-amber-500' },
  { bg: 'bg-purple-50', border: 'border-purple-300', text: 'text-purple-900', badge: 'bg-purple-100 text-purple-800 border-purple-200', dot: 'bg-purple-500' },
  { bg: 'bg-rose-50', border: 'border-rose-300', text: 'text-rose-900', badge: 'bg-rose-100 text-rose-800 border-rose-200', dot: 'bg-rose-500' },
  { bg: 'bg-cyan-50', border: 'border-cyan-300', text: 'text-cyan-900', badge: 'bg-cyan-100 text-cyan-800 border-cyan-200', dot: 'bg-cyan-500' },
  { bg: 'bg-indigo-50', border: 'border-indigo-300', text: 'text-indigo-900', badge: 'bg-indigo-100 text-indigo-800 border-indigo-200', dot: 'bg-indigo-500' },
  { bg: 'bg-orange-50', border: 'border-orange-300', text: 'text-orange-900', badge: 'bg-orange-100 text-orange-800 border-orange-200', dot: 'bg-orange-500' },
];

export function getClassColor(className: string, sortedClasses: string[]) {
  const idx = sortedClasses.indexOf(className);
  const safeIdx = idx >= 0 ? idx % CLASS_COLOR_PALETTE.length : 0;
  return CLASS_COLOR_PALETTE[safeIdx];
}

/**
 * Hex equivalents of CLASS_COLOR_PALETTE, in the same order.
 * Used by the 3D room so seat colors match the 2D class legend exactly.
 */
const CLASS_HEX_PALETTE = [
  { base: '#3b82f6', soft: '#dbeafe', ink: '#1e3a8a' }, // blue
  { base: '#10b981', soft: '#d1fae5', ink: '#064e3b' }, // emerald
  { base: '#f59e0b', soft: '#fef3c7', ink: '#78350f' }, // amber
  { base: '#a855f7', soft: '#f3e8ff', ink: '#581c87' }, // purple
  { base: '#f43f5e', soft: '#ffe4e6', ink: '#881337' }, // rose
  { base: '#06b6d4', soft: '#cffafe', ink: '#164e63' }, // cyan
  { base: '#6366f1', soft: '#e0e7ff', ink: '#312e81' }, // indigo
  { base: '#f97316', soft: '#ffedd5', ink: '#7c2d12' }, // orange
];

export const EMPTY_SEAT_HEX = { base: '#d7dbe2', soft: '#eceef2', ink: '#6b7280' };

export function getClassHexColor(className: string, sortedClasses: string[]) {
  const idx = sortedClasses.indexOf(className);
  if (idx < 0) return EMPTY_SEAT_HEX;
  return CLASS_HEX_PALETTE[idx % CLASS_HEX_PALETTE.length];
}
