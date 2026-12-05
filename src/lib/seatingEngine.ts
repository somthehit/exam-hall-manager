import {
  ArrangementResult,
  ArrangementStrategy,
  Room,
  SeatAssignment,
  Student,
} from '@/types/exam';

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

/**
 * Places students into slots using anti-cheating interleaving:
 * avoids placing two students of the same class on the same bench.
 * If seatsPerBench === 1, also avoids placing same class on the previous bench.
 */
function placeInterleaved(
  slots: SeatAssignment[],
  students: Student[],
  roomMap: Map<string, Room>
): { assignments: SeatAssignment[]; assignedIds: Set<string> } {
  const queues = new Map<string, Student[]>();
  for (const stu of sortStudentsDeterministically(students)) {
    const key = stu.className.trim() || 'Unassigned';
    const list = queues.get(key) ?? [];
    list.push(stu);
    queues.set(key, list);
  }

  const assignedIds = new Set<string>();
  const benchClasses = new Map<string, Set<string>>();
  let lastSingleSeatClass: string | null = null;
  let lastRoomId: string | null = null;

  const assignments = slots.map((slot) => {
    const room = roomMap.get(slot.roomId);
    if (slot.roomId !== lastRoomId) {
      lastSingleSeatClass = null;
      lastRoomId = slot.roomId;
    }

    const benchKey = `${slot.roomId}-B${slot.benchIndex}`;
    const usedOnBench = benchClasses.get(benchKey) ?? new Set<string>();

    // Collect non-empty class queues sorted by remaining count descending, then name
    const availableClasses = Array.from(queues.entries())
      .filter(([, q]) => q.length > 0)
      .sort((a, b) => {
        if (b[1].length !== a[1].length) return b[1].length - a[1].length;
        return a[0].localeCompare(b[0], undefined, { numeric: true });
      });

    if (availableClasses.length === 0) {
      return { ...slot, studentId: null };
    }

    // Prefer a class not already on this bench (or not on previous bench if 1-seat bench)
    let chosenEntry = availableClasses.find(([cls]) => {
      if (room && room.seatsPerBench === 1) {
        return cls !== lastSingleSeatClass;
      }
      return !usedOnBench.has(cls);
    });

    // Fallback if all remaining students belong to a class already on this bench
    if (!chosenEntry) {
      chosenEntry = availableClasses[0];
    }

    const [chosenClass, queue] = chosenEntry;
    const student = queue.shift()!;
    assignedIds.add(student.id);
    usedOnBench.add(chosenClass);
    benchClasses.set(benchKey, usedOnBench);
    lastSingleSeatClass = chosenClass;

    return {
      ...slot,
      studentId: student.id,
    };
  });

  return { assignments, assignedIds };
}

function placeSequential(
  slots: SeatAssignment[],
  students: Student[]
): { assignments: SeatAssignment[]; assignedIds: Set<string> } {
  const sorted = sortStudentsDeterministically(students);
  const assignedIds = new Set<string>();
  let idx = 0;

  const assignments = slots.map((slot) => {
    if (idx >= sorted.length) {
      return { ...slot, studentId: null };
    }
    const student = sorted[idx++];
    assignedIds.add(student.id);
    return { ...slot, studentId: student.id };
  });

  return { assignments, assignedIds };
}

function placeBlockSplit(
  activeRooms: Room[],
  students: Student[],
  roomMap: Map<string, Room>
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

  for (const [, group] of groups) {
    // Find block with largest remaining capacity that fits the whole class
    const bestFitBlock = [...blocks]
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
        const targetBlock = blocks.find(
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
    const slots = buildEmptySlots(roomsByBlock.get(block) ?? []);
    const res = placeInterleaved(slots, studentsByBlock.get(block) ?? [], roomMap);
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
  strategy: ArrangementStrategy
): ArrangementResult {
  const activeRooms = sortRoomsDeterministically(rooms.filter((r) => r.isActive));
  const roomMap = new Map(activeRooms.map((r) => [r.id, r]));
  const slots = buildEmptySlots(activeRooms);

  let assignments: SeatAssignment[] = [];
  let assignedIds = new Set<string>();

  if (strategy === 'sequential') {
    const res = placeSequential(slots, students);
    assignments = res.assignments;
    assignedIds = res.assignedIds;
  } else if (strategy === 'block_split') {
    const res = placeBlockSplit(activeRooms, students, roomMap);
    assignments = res.assignments;
    assignedIds = res.assignedIds;
  } else {
    const res = placeInterleaved(slots, students, roomMap);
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
    strategy,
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
