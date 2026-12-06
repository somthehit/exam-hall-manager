import * as XLSX from 'xlsx';
import {
  BlockId,
  ExamMeta,
  ExamState,
  Room,
  SeatAssignment,
  Student,
} from '@/types/exam';
import {
  formatBenchSeatLabel,
  getRoomCapacity,
  getUniqueBlocks,
  parseBenchSeatLabel,
  sortRoomsDeterministically,
  sortStudentsDeterministically,
} from './seatingEngine';

export interface ExcelImportResult {
  meta?: Partial<ExamMeta>;
  rooms?: Room[];
  students?: Student[];
  assignments?: SeatAssignment[];
  summary: string;
}

function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function sheetToObjectsAutoHeader(ws: XLSX.WorkSheet): Record<string, unknown>[] {
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });
  const headerIdx = aoa.findIndex((row) => {
    if (!Array.isArray(row)) return false;
    const normalized = row.map(normalizeHeader);
    return (
      normalized.some((h) => ['block', 'roomnoname', 'roomnumber', 'roomno', 'symbolrollno', 'symbolnumber', 'rollnumber', 'rollno', 'studentname'].includes(h))
    );
  });
  if (headerIdx > 0) {
    return XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { range: headerIdx });
  }
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);
}
function parseBlock(val: unknown): BlockId {
  const s = String(val ?? '').trim();
  if (!s) return 'Block A';
  if (/^[a-z]$/i.test(s)) return `Block ${s.toUpperCase()}`;
  if (/^block\s+([a-z])$/i.test(s)) {
    const letter = s.match(/^block\s+([a-z])$/i)![1].toUpperCase();
    return `Block ${letter}`;
  }
  return s;
}

function parseBool(val: unknown, fallback = true): boolean {
  if (typeof val === 'boolean') return val;
  const s = String(val ?? '').trim().toLowerCase();
  if (!s) return fallback;
  return !['no', 'false', '0', 'inactive', 'n'].includes(s);
}

function mapStudentRow(
  row: Record<string, unknown>,
  index: number
): { student: Student; assignedRoom?: string; benchSeat?: string } | null {
  const entries = Object.entries(row).map(([k, v]) => [normalizeHeader(k), v] as const);
  const get = (...keys: string[]): string => {
    for (const k of keys) {
      const found = entries.find(([hk]) => hk === k || hk.includes(k));
      if (found && String(found[1] ?? '').trim() !== '') {
        return String(found[1]).trim();
      }
    }
    return '';
  };
  // Looks up a column while skipping headers containing any excluded fragment
  // (used so "Symbol Number" is never mistaken for the roll column and vice versa).
  const getExcluding = (exclude: string[], ...keys: string[]): string => {
    for (const k of keys) {
      const found = entries.find(
        ([hk]) =>
          (hk === k || hk.includes(k)) &&
          !exclude.some((e) => hk.includes(e)) &&
          String(hk) !== ''
      );
      if (found && String(found[1] ?? '').trim() !== '') {
        return String(found[1]).trim();
      }
    }
    return '';
  };

  const symbolNumber = getExcluding(['roll'], 'symbolnumber', 'symbolno', 'symbol');
  // Legacy combined "Symbol / Roll No." headers still map to the roll number
  const rollNumber = get('rollnumber', 'rollno', 'roll', 'regno', 'symbolrollno');
  const name = get('studentname', 'fullname', 'name');
  const className = get('classgrade', 'classname', 'class', 'grade', 'program', 'semester');
  const section = get('section', 'sec');
  const subject = get('subject', 'paper');
  const assignedRoom = get('assignedroom', 'roomno', 'room');
  const benchSeat = get('benchseatno', 'benchseat', 'seatno');

  if (!rollNumber && !symbolNumber && !name) return null;

  return {
    student: {
      id: `stu-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
      rollNumber: rollNumber || symbolNumber || `R-${index + 1}`,
      ...(symbolNumber ? { symbolNumber } : {}),
      name: name || `Student ${index + 1}`,
      className: className || 'General',
      ...(section ? { section } : {}),
      ...(subject ? { subject } : {}),
    },
    ...(assignedRoom ? { assignedRoom } : {}),
    ...(benchSeat ? { benchSeat } : {}),
  };
}

function mapRoomRow(row: Record<string, unknown>, index: number): Room | null {
  const entries = Object.entries(row).map(([k, v]) => [normalizeHeader(k), v] as const);
  const get = (...keys: string[]): string => {
    for (const k of keys) {
      const found = entries.find(([hk]) => hk === k || hk.includes(k));
      if (found && String(found[1] ?? '').trim() !== '') {
        return String(found[1]).trim();
      }
    }
    return '';
  };

  const roomNumber = get('roomnoname', 'roomnumber', 'roomno', 'room', 'hall');
  if (!roomNumber) return null;

  const block = parseBlock(get('block', 'building'));
  const floor = get('floor', 'level') || 'Ground';
  const benches = Math.max(1, Number.parseInt(get('noofbenches', 'benches', 'benchcount', 'rows'), 10) || 6);
  const seatsPerBench = Math.min(4, Math.max(1, Number.parseInt(get('seatsperbench', 'seats', 'perbench'), 10) || 2));
  const columns = Math.min(6, Math.max(1, Number.parseInt(get('columns', 'cols'), 10) || 3));
  const isActive = parseBool(get('active', 'isactive', 'status'), true);

  const roomIdSlug = `${block}-${roomNumber}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');

  return {
    id: `room-${roomIdSlug}-${index}-${Math.random().toString(36).slice(2, 5)}`,
    block,
    roomNumber,
    floor,
    benches,
    seatsPerBench,
    columns,
    isActive,
  };
}

export async function importExcelOrCsvFile(file: File): Promise<ExcelImportResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetNames = workbook.SheetNames;

  let meta: Partial<ExamMeta> | undefined;
  let rooms: Room[] | undefined;
  let students: Student[] | undefined;
  let assignments: SeatAssignment[] | undefined;
  const parts: string[] = [];

  // 1a. Dashboard sheet (exam_hall_arranged_seating.xlsx format)
  const dashboardSheetName = sheetNames.find((s) => normalizeHeader(s) === 'dashboard');
  if (dashboardSheetName) {
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[dashboardSheetName], {
      header: 1,
    });
    const extracted: Partial<ExamMeta> = {};
    for (const row of rawRows.slice(0, 5)) {
      if (!Array.isArray(row)) continue;
      for (const cell of row) {
        const text = String(cell ?? '').trim();
        if (!text) continue;
        if (text.startsWith('Institution:')) {
          const val = text.replace(/^Institution:\s*/i, '').trim();
          if (val && val !== '—' && val !== '-') extracted.institutionName = val;
        } else if (text.startsWith('Exam:')) {
          extracted.examTitle = text.replace(/^Exam:\s*/i, '').trim();
        } else if (text.startsWith('Date (BS):')) {
          extracted.examDateBS = text.replace(/^Date \(BS\):\s*/i, '').trim();
        } else if (text.startsWith('Date:')) {
          extracted.examDateAD = text.replace(/^Date:\s*/i, '').trim();
        } else if (text.startsWith('Shift:')) {
          extracted.shiftTime = text.replace(/^Shift:\s*/i, '').trim();
        }
      }
    }
    if (Object.keys(extracted).length > 0) {
      meta = extracted;
      parts.push('Exam Details');
    }
  }

  // 1b. Legacy Exam_Details sheet
  const metaSheetName = sheetNames.find(
    (s) => normalizeHeader(s).includes('examdetail') || normalizeHeader(s) === 'meta'
  );
  if (metaSheetName && !meta) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[metaSheetName]);
    const extracted: Partial<ExamMeta> = {};
    for (const r of rows) {
      const vals = Object.values(r);
      if (vals.length >= 2) {
        const key = normalizeHeader(vals[0]);
        const val = String(vals[1] ?? '').trim();
        if (key.includes('institution')) extracted.institutionName = val;
        else if (key.includes('examtitle') || key === 'title') extracted.examTitle = val;
        else if (key.includes('academic')) extracted.academicYear = val;
        else if (key.includes('datead') || key === 'date') extracted.examDateAD = val;
        else if (key.includes('datebs') || key.includes('bsdate')) extracted.examDateBS = val;
        else if (key.includes('shift') || key.includes('time')) extracted.shiftTime = val;
        else if (key.includes('note') || key.includes('subject')) extracted.subjectOrNotes = val;
      }
    }
    if (Object.keys(extracted).length > 0) {
      meta = extracted;
      parts.push('Exam Details');
    }
  }

  // 2. Rooms / Rooms & Capacity (or single-sheet room CSV/Excel)
  const isSingleSheetRoomFile = (() => {
    if (sheetNames.length !== 1) return false;
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[sheetNames[0]]);
    if (rows.length === 0) return false;
    const headers = Object.keys(rows[0]).map(normalizeHeader);
    return (
      headers.some((h) => ['room', 'roomno', 'roomnumber', 'roomnoname'].includes(h)) &&
      headers.some((h) => ['benches', 'noofbenches', 'benchcount', 'block'].includes(h))
    );
  })();

  const roomsSheetName =
    sheetNames.find(
      (s) =>
        normalizeHeader(s) === 'rooms' ||
        normalizeHeader(s).includes('roomscapacity') ||
        normalizeHeader(s).includes('roomlist')
    ) ?? (isSingleSheetRoomFile ? sheetNames[0] : undefined);

  if (roomsSheetName) {
    const rows = sheetToObjectsAutoHeader(workbook.Sheets[roomsSheetName]);
    const parsedRooms = rows
      .map((r, i) => mapRoomRow(r, i))
      .filter((r): r is Room => r !== null);
    if (parsedRooms.length > 0) {
      rooms = parsedRooms;
      parts.push(`${parsedRooms.length} rooms`);
    }
  }

  // 3. Students / Student Allocation (either dedicated sheet, or fallback to single-sheet student CSV)
  const studentsSheetName =
    sheetNames.find(
      (s) =>
        normalizeHeader(s) === 'students' ||
        normalizeHeader(s) === 'studentallocation' ||
        normalizeHeader(s).includes('student')
    ) ?? (sheetNames.length === 1 && !isSingleSheetRoomFile ? sheetNames[0] : undefined);

  if (studentsSheetName) {
    const rows = sheetToObjectsAutoHeader(workbook.Sheets[studentsSheetName]);
    const parsedRows = rows
      .map((r, i) => mapStudentRow(r, i))
      .filter((r): r is NonNullable<typeof r> => r !== null);

    if (parsedRows.length > 0) {
      students = parsedRows.map((p) => p.student);
      parts.push(`${students.length} students`);

      // If rooms were also imported AND Student Allocation has Assigned Room + Bench/Seat, restore exact assignments
      if (rooms && parsedRows.some((p) => p.assignedRoom && p.benchSeat)) {
        const roomByNumber = new Map(
          rooms.map((r) => [r.roomNumber.trim().toLowerCase(), r])
        );
        const slotMap = new Map<string, SeatAssignment>();
        for (const room of rooms) {
          for (let b = 1; b <= room.benches; b++) {
            for (let s = 1; s <= room.seatsPerBench; s++) {
              const id = `${room.id}-B${b}-S${s}`;
              slotMap.set(id, {
                id,
                roomId: room.id,
                benchIndex: b,
                seatIndex: s,
                studentId: null,
              });
            }
          }
        }

        let restored = 0;
        for (const item of parsedRows) {
          if (!item.assignedRoom || !item.benchSeat) continue;
          const room = roomByNumber.get(item.assignedRoom.trim().toLowerCase());
          const parsedPos = parseBenchSeatLabel(item.benchSeat);
          if (!room || !parsedPos) continue;
          let seatIdx = parsedPos.seatIndex;
          if (item.benchSeat.toLowerCase().endsWith('right')) {
            seatIdx = room.seatsPerBench;
          }
          const slotId = `${room.id}-B${parsedPos.benchIndex}-S${seatIdx}`;
          const slot = slotMap.get(slotId);
          if (slot) {
            slot.studentId = item.student.id;
            restored++;
          }
        }
        if (restored > 0) {
          assignments = Array.from(slotMap.values());
          parts.push(`${restored} seat assignments restored`);
        }
      }
    }
  }

  if (parts.length === 0) {
    throw new Error(
      'No recognizable Exam Details, Rooms, or Students data found in the uploaded file.'
    );
  }

  return {
    meta,
    rooms,
    students,
    assignments,
    summary: `Imported ${parts.join(', ')} from ${file.name}`,
  };
}

function setCell(
  ws: XLSX.WorkSheet,
  addr: string,
  cell: XLSX.CellObject
): void {
  ws[addr] = cell;
}

function updateSheetRange(ws: XLSX.WorkSheet, maxRow: number, maxCol: number): void {
  ws['!ref'] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: maxRow - 1, c: maxCol - 1 },
  });
}

export function exportExamWorkbook(state: ExamState): void {
  const wb = XLSX.utils.book_new();
  const sortedRooms = sortRoomsDeterministically(state.rooms);
  const activeRooms = sortedRooms.filter((r) => r.isActive);
  const studentMap = new Map(state.students.map((s) => [s.id, s]));
  const roomMap = new Map(state.rooms.map((r) => [r.id, r]));

  const assignmentByStudent = new Map<string, SeatAssignment>();
  for (const a of state.assignments) {
    if (a.studentId) assignmentByStudent.set(a.studentId, a);
  }

  const blocksRaw = getUniqueBlocks(activeRooms);
  const blocks = blocksRaw.length > 0 ? blocksRaw : ['Block A', 'Block B'];
  const roomMaxRow = Math.max(55, 5 + sortedRooms.length);
  const stuMaxRow = Math.max(505, 5 + state.students.length);

  // Compute block summaries for cached values alongside live formulas
  const blockRows = blocks.map((block) => {
    const bRooms = activeRooms.filter((r) => r.block.trim() === block);
    const bRoomIds = new Set(bRooms.map((r) => r.id));
    const cap = bRooms.reduce((s, r) => s + getRoomCapacity(r), 0);
    const alloc = state.assignments.filter(
      (a) => bRoomIds.has(a.roomId) && a.studentId !== null
    ).length;
    const rem = cap - alloc;
    const occ = cap > 0 ? alloc / cap : 0;
    const overCap = bRooms.filter((r) => {
      const rAlloc = state.assignments.filter(
        (a) => a.roomId === r.id && a.studentId !== null
      ).length;
      return rAlloc > getRoomCapacity(r);
    }).length;
    const status =
      cap === 0
        ? 'No Rooms Added'
        : overCap > 0
        ? 'Check Capacity'
        : alloc === 0
        ? 'Ready'
        : 'OK';
    return { block, count: bRooms.length, cap, alloc, rem, occ, overCap, status };
  });

  const totalRoomsCount = blockRows.reduce((s, b) => s + b.count, 0);
  const totalCap = blockRows.reduce((s, b) => s + b.cap, 0);
  const totalAlloc = blockRows.reduce((s, b) => s + b.alloc, 0);
  const totalRem = totalCap - totalAlloc;
  const totalOcc = totalCap > 0 ? totalAlloc / totalCap : 0;
  const totalOverCap = blockRows.reduce((s, b) => s + b.overCap, 0);
  const totalStatus =
    totalCap === 0 ? 'Setup Needed' : totalOverCap > 0 ? 'Action Needed' : 'All OK';

  // =========================================================================
  // SHEET 1: Dashboard (exact exam_hall_management_format.xlsx formula layout)
  // =========================================================================
  const dashSheet: XLSX.WorkSheet = {};
  const firstBlockRow = 10;
  const lastBlockRow = firstBlockRow + blocks.length - 1;
  const totalRow = lastBlockRow + 1;
  const detailStart = totalRow + 3;

  setCell(dashSheet, 'A1', { t: 's', v: 'EXAM HALL MANAGEMENT — OVERVIEW & CAPACITY DASHBOARD' });
  setCell(dashSheet, 'A2', {
    t: 's',
    v: "How to Use: 1) Rooms are listed in 'Rooms & Capacity'  →  2) Students are in 'Student Allocation'  →  3) All block summaries, seat counts, and status alerts update automatically via Excel formulas.",
  });

  setCell(dashSheet, 'A4', { t: 's', v: 'TOTAL BLOCKS' });
  setCell(dashSheet, 'C4', { t: 's', v: 'TOTAL ROOMS' });
  setCell(dashSheet, 'E4', { t: 's', v: 'TOTAL SEAT CAPACITY' });
  setCell(dashSheet, 'G4', { t: 's', v: 'STUDENTS ALLOCATED' });

  setCell(dashSheet, 'A5', { t: 'n', f: `COUNTIF(A${firstBlockRow}:A${lastBlockRow},"<>")`, v: blocks.length });
  setCell(dashSheet, 'C5', { t: 'n', f: `B${totalRow}`, v: totalRoomsCount });
  setCell(dashSheet, 'E5', { t: 'n', f: `C${totalRow}`, v: totalCap });
  setCell(dashSheet, 'G5', { t: 'n', f: `D${totalRow}`, v: totalAlloc });

  setCell(dashSheet, 'A6', { t: 's', v: blocks.join(', ') });
  setCell(dashSheet, 'C6', { t: 's', v: 'Active exam rooms' });
  setCell(dashSheet, 'E6', { t: 's', v: 'Combined seats available' });
  setCell(dashSheet, 'G6', { t: 's', v: 'Assigned across blocks' });

  setCell(dashSheet, 'A8', { t: 's', v: 'BLOCK-WISE CAPACITY & ALLOCATION SUMMARY [Auto]' });
  const dashHeaders = [
    'Block',
    'Total Rooms [Auto]',
    'Total Capacity [Auto]',
    'Allocated Students [Auto]',
    'Remaining Seats [Auto]',
    'Occupancy % [Auto]',
    'Over-Capacity Rooms [Auto]',
    'Status [Auto]',
  ];
  dashHeaders.forEach((h, idx) => {
    setCell(dashSheet, XLSX.utils.encode_cell({ r: 8, c: idx }), { t: 's', v: h });
  });

  blockRows.forEach((b, idx) => {
    const r = firstBlockRow + idx;
    setCell(dashSheet, `A${r}`, { t: 's', v: b.block });
    setCell(dashSheet, `B${r}`, {
      t: 'n',
      f: `COUNTIF('Rooms & Capacity'!$A$6:$A$${roomMaxRow},A${r})`,
      v: b.count,
    });
    setCell(dashSheet, `C${r}`, {
      t: 'n',
      f: `SUMIF('Rooms & Capacity'!$A$6:$A$${roomMaxRow},A${r},'Rooms & Capacity'!$F$6:$F$${roomMaxRow})`,
      v: b.cap,
    });
    setCell(dashSheet, `D${r}`, {
      t: 'n',
      f: `COUNTIF('Student Allocation'!$G$6:$G$${stuMaxRow},A${r})`,
      v: b.alloc,
    });
    setCell(dashSheet, `E${r}`, { t: 'n', f: `C${r}-D${r}`, v: b.rem });
    setCell(dashSheet, `F${r}`, { t: 'n', f: `IF(C${r}=0,0,D${r}/C${r})`, v: b.occ, z: '0.0%' });
    setCell(dashSheet, `G${r}`, {
      t: 'n',
      f: `COUNTIFS('Rooms & Capacity'!$A$6:$A$${roomMaxRow},A${r},'Rooms & Capacity'!$I$6:$I$${roomMaxRow},"Over Capacity")`,
      v: b.overCap,
    });
    setCell(dashSheet, `H${r}`, {
      t: 's',
      f: `IF(C${r}=0,"No Rooms Added",IF(G${r}>0,"Check Capacity",IF(D${r}=0,"Ready","OK")))`,
      v: b.status,
    });
  });

  setCell(dashSheet, `A${totalRow}`, { t: 's', v: 'Total (All Blocks)' });
  setCell(dashSheet, `B${totalRow}`, { t: 'n', f: `SUM(B${firstBlockRow}:B${lastBlockRow})`, v: totalRoomsCount });
  setCell(dashSheet, `C${totalRow}`, { t: 'n', f: `SUM(C${firstBlockRow}:C${lastBlockRow})`, v: totalCap });
  setCell(dashSheet, `D${totalRow}`, { t: 'n', f: `SUM(D${firstBlockRow}:D${lastBlockRow})`, v: totalAlloc });
  setCell(dashSheet, `E${totalRow}`, { t: 'n', f: `SUM(E${firstBlockRow}:E${lastBlockRow})`, v: totalRem });
  setCell(dashSheet, `F${totalRow}`, { t: 'n', f: `IF(C${totalRow}=0,0,D${totalRow}/C${totalRow})`, v: totalOcc, z: '0.0%' });
  setCell(dashSheet, `G${totalRow}`, { t: 'n', f: `SUM(G${firstBlockRow}:G${lastBlockRow})`, v: totalOverCap });
  setCell(dashSheet, `H${totalRow}`, {
    t: 's',
    f: `IF(C${totalRow}=0,"Setup Needed",IF(G${totalRow}>0,"Action Needed","All OK"))`,
    v: totalStatus,
  });

  // Examination Details block
  const examTitleRow = detailStart + 2;
  setCell(dashSheet, `A${detailStart}`, { t: 's', v: 'EXAMINATION DETAILS (USER INPUT)' });
  setCell(dashSheet, `A${detailStart + 1}`, { t: 's', v: 'Institution / School Name:' });
  setCell(dashSheet, `C${detailStart + 1}`, { t: 's', v: state.meta.institutionName || '—' });
  setCell(dashSheet, `E${detailStart + 1}`, { t: 's', v: 'Academic Year:' });
  setCell(dashSheet, `G${detailStart + 1}`, { t: 's', v: state.meta.academicYear || '—' });

  setCell(dashSheet, `A${examTitleRow}`, { t: 's', v: 'Examination Name / Term:' });
  setCell(dashSheet, `C${examTitleRow}`, { t: 's', v: state.meta.examTitle || '—' });
  setCell(dashSheet, `E${examTitleRow}`, { t: 's', v: 'Exam Shift / Timing:' });
  setCell(dashSheet, `G${examTitleRow}`, { t: 's', v: state.meta.shiftTime || '—' });

  setCell(dashSheet, `A${detailStart + 3}`, { t: 's', v: 'Exam Date (AD):' });
  setCell(dashSheet, `C${detailStart + 3}`, { t: 's', v: state.meta.examDateAD || '—' });
  setCell(dashSheet, `E${detailStart + 3}`, { t: 's', v: 'Exam Date (BS):' });
  setCell(dashSheet, `G${detailStart + 3}`, { t: 's', v: state.meta.examDateBS || '—' });

  setCell(dashSheet, `A${detailStart + 4}`, { t: 's', v: 'Notes / Instructions:' });
  setCell(dashSheet, `C${detailStart + 4}`, { t: 's', v: state.meta.subjectOrNotes || '—' });

  updateSheetRange(dashSheet, detailStart + 5, 8);
  dashSheet['!cols'] = [
    { wch: 28 },
    { wch: 20 },
    { wch: 24 },
    { wch: 24 },
    { wch: 22 },
    { wch: 20 },
    { wch: 24 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, dashSheet, 'Dashboard');

  // =========================================================================
  // SHEET 2: Rooms & Capacity (with live formulas in F, G, H, I)
  // =========================================================================
  const roomsSheet: XLSX.WorkSheet = {};
  setCell(roomsSheet, 'A1', { t: 's', v: 'ROOMS & SEATING CAPACITY SETUP' });
  setCell(roomsSheet, 'A2', {
    t: 's',
    v: 'How to Use: Edit Block, Room No., Floor, Benches, or Seats/Bench. [Auto] columns F–I calculate automatically.',
  });
  const roomHeaders = [
    'Block',
    'Room No. / Name',
    'Floor',
    'No. of Benches',
    'Seats per Bench',
    'Total Capacity [Auto]',
    'Allocated Students [Auto]',
    'Remaining Seats [Auto]',
    'Capacity Status [Auto]',
    'Notes / Remarks',
  ];
  roomHeaders.forEach((h, idx) => {
    setCell(roomsSheet, XLSX.utils.encode_cell({ r: 4, c: idx }), { t: 's', v: h });
  });

  for (let r = 6; r <= roomMaxRow; r++) {
    const room = sortedRooms[r - 6];
    if (room) {
      const cap = getRoomCapacity(room);
      const roomAssignments = state.assignments.filter(
        (a) => a.roomId === room.id && a.studentId !== null
      );
      const alloc = roomAssignments.length;
      const rem = cap - alloc;
      const status = rem < 0 ? 'Over Capacity' : rem === 0 ? 'Full' : 'Available';
      const classes = Array.from(
        new Set(
          roomAssignments
            .map((a) => (a.studentId ? studentMap.get(a.studentId)?.className : undefined))
            .filter((c): c is string => Boolean(c))
        )
      )
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
        .join(', ');

      setCell(roomsSheet, `A${r}`, { t: 's', v: room.block });
      setCell(roomsSheet, `B${r}`, { t: 's', v: room.roomNumber });
      setCell(roomsSheet, `C${r}`, { t: 's', v: room.floor });
      setCell(roomsSheet, `D${r}`, { t: 'n', v: room.benches });
      setCell(roomsSheet, `E${r}`, { t: 'n', v: room.seatsPerBench });
      setCell(roomsSheet, `F${r}`, { t: 'n', f: `IF(OR(D${r}="",E${r}=""),"",D${r}*E${r})`, v: cap });
      setCell(roomsSheet, `G${r}`, {
        t: 'n',
        f: `IF(OR(A${r}="",B${r}=""),"",COUNTIFS('Student Allocation'!$G$6:$G$${stuMaxRow},A${r},'Student Allocation'!$H$6:$H$${stuMaxRow},B${r}))`,
        v: alloc,
      });
      setCell(roomsSheet, `H${r}`, { t: 'n', f: `IF(F${r}="","",F${r}-G${r})`, v: rem });
      setCell(roomsSheet, `I${r}`, {
        t: 's',
        f: `IF(F${r}="","",IF(H${r}<0,"Over Capacity",IF(H${r}=0,"Full","Available")))`,
        v: status,
      });
      setCell(roomsSheet, `J${r}`, {
        t: 's',
        v: !room.isActive ? 'Inactive' : classes || 'Empty',
      });
    } else {
      setCell(roomsSheet, `F${r}`, { t: 's', f: `IF(OR(D${r}="",E${r}=""),"",D${r}*E${r})`, v: '' });
      setCell(roomsSheet, `G${r}`, {
        t: 's',
        f: `IF(OR(A${r}="",B${r}=""),"",COUNTIFS('Student Allocation'!$G$6:$G$${stuMaxRow},A${r},'Student Allocation'!$H$6:$H$${stuMaxRow},B${r}))`,
        v: '',
      });
      setCell(roomsSheet, `H${r}`, { t: 's', f: `IF(F${r}="","",F${r}-G${r})`, v: '' });
      setCell(roomsSheet, `I${r}`, {
        t: 's',
        f: `IF(F${r}="","",IF(H${r}<0,"Over Capacity",IF(H${r}=0,"Full","Available")))`,
        v: '',
      });
    }
  }
  updateSheetRange(roomsSheet, roomMaxRow, 10);
  roomsSheet['!cols'] = [
    { wch: 14 },
    { wch: 18 },
    { wch: 14 },
    { wch: 15 },
    { wch: 15 },
    { wch: 20 },
    { wch: 22 },
    { wch: 20 },
    { wch: 20 },
    { wch: 26 },
  ];
  XLSX.utils.book_append_sheet(wb, roomsSheet, 'Rooms & Capacity');

  // =========================================================================
  // SHEET 3: Student Allocation (with live S.N. & Status validation formulas)
  // =========================================================================
  const allocSheet: XLSX.WorkSheet = {};
  setCell(allocSheet, 'A1', { t: 's', v: 'STUDENT EXAM HALL ALLOCATION' });
  setCell(allocSheet, 'A2', {
    t: 's',
    v: "Auto-arranged student seating. Columns A (S.N.) and J (Status) validate automatically against 'Rooms & Capacity'.",
  });
  const allocHeaders = [
    'S.N.',
    'Symbol No.',
    'Roll No.',
    'Student Name',
    'Class / Grade',
    'Section',
    'Assigned Block',
    'Assigned Room',
    'Bench / Seat No.',
    'Status [Auto]',
  ];
  allocHeaders.forEach((h, idx) => {
    setCell(allocSheet, XLSX.utils.encode_cell({ r: 4, c: idx }), { t: 's', v: h });
  });

  const sortedStudents = sortStudentsDeterministically(state.students);
  for (let r = 6; r <= stuMaxRow; r++) {
    const stu = sortedStudents[r - 6];
    if (stu) {
      const a = assignmentByStudent.get(stu.id);
      const room = a ? roomMap.get(a.roomId) : undefined;
      const benchLabel =
        a && room ? formatBenchSeatLabel(a.benchIndex, a.seatIndex, room.seatsPerBench) : '';

      setCell(allocSheet, `A${r}`, { t: 'n', f: `IF(AND(C${r}="",D${r}=""),"",ROW()-5)`, v: r - 5 });
      setCell(allocSheet, `B${r}`, { t: 's', v: stu.symbolNumber ?? '' });
      setCell(allocSheet, `C${r}`, { t: 's', v: stu.rollNumber });
      setCell(allocSheet, `D${r}`, { t: 's', v: stu.name });
      setCell(allocSheet, `E${r}`, { t: 's', v: stu.className });
      setCell(allocSheet, `F${r}`, { t: 's', v: stu.section ?? '' });
      setCell(allocSheet, `G${r}`, { t: 's', v: room?.block ?? '' });
      setCell(allocSheet, `H${r}`, { t: 's', v: room?.roomNumber ?? '' });
      setCell(allocSheet, `I${r}`, { t: 's', v: benchLabel });
      setCell(allocSheet, `J${r}`, {
        t: 's',
        f: `IF(OR(G${r}="",H${r}=""),"",IF(COUNTIFS('Rooms & Capacity'!$A$6:$A$${roomMaxRow},G${r},'Rooms & Capacity'!$B$6:$B$${roomMaxRow},H${r})=0,"Room Not Found",IF(SUMIFS('Rooms & Capacity'!$H$6:$H$${roomMaxRow},'Rooms & Capacity'!$A$6:$A$${roomMaxRow},G${r},'Rooms & Capacity'!$B$6:$B$${roomMaxRow},H${r})<0,"Over Capacity","Valid")))`,
        v: room ? 'Valid' : '',
      });
    } else {
      setCell(allocSheet, `A${r}`, { t: 's', f: `IF(AND(C${r}="",D${r}=""),"",ROW()-5)`, v: '' });
      setCell(allocSheet, `J${r}`, {
        t: 's',
        f: `IF(OR(G${r}="",H${r}=""),"",IF(COUNTIFS('Rooms & Capacity'!$A$6:$A$${roomMaxRow},G${r},'Rooms & Capacity'!$B$6:$B$${roomMaxRow},H${r})=0,"Room Not Found",IF(SUMIFS('Rooms & Capacity'!$H$6:$H$${roomMaxRow},'Rooms & Capacity'!$A$6:$A$${roomMaxRow},G${r},'Rooms & Capacity'!$B$6:$B$${roomMaxRow},H${r})<0,"Over Capacity","Valid")))`,
        v: '',
      });
    }
  }
  updateSheetRange(allocSheet, stuMaxRow, 10);
  allocSheet['!cols'] = [
    { wch: 7 },
    { wch: 14 },
    { wch: 14 },
    { wch: 24 },
    { wch: 14 },
    { wch: 10 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, allocSheet, 'Student Allocation');

  // =========================================================================
  // SHEET 4: Invigilator Duty (populated from guardAssignments if available)
  // =========================================================================
  const invigSheet: XLSX.WorkSheet = {};
  const guardList = state.guardAssignments ?? [];
  const hasGuardAssignments = guardList.length > 0;
  const invigRowCount = hasGuardAssignments
    ? guardList.length
    : activeRooms.length;
  const invigMaxRow = Math.max(30, 5 + invigRowCount);
  setCell(invigSheet, 'A1', { t: 's', v: 'INVIGILATOR DUTY ROSTER' });
  setCell(invigSheet, 'A2', {
    t: 's',
    v: 'How to Use: Assign Primary and Assistant Invigilators per room. Assigned Students [Auto] pulls automatically from Student Allocation.',
  });
  const invigHeaders = [
    'Exam Date',
    'Shift',
    'Block',
    'Room No.',
    'Assigned Students [Auto]',
    'Primary Invigilator',
    'Assistant Invigilator',
    'Contact No.',
    'Sign-Off / Remarks',
  ];
  invigHeaders.forEach((h, idx) => {
    setCell(invigSheet, XLSX.utils.encode_cell({ r: 4, c: idx }), { t: 's', v: h });
  });

  const dayMap = new Map((state.examDays ?? []).map((d) => [d.id, d]));
  const staffMap = new Map((state.staff ?? []).map((s) => [s.id, s]));

  for (let r = 6; r <= invigMaxRow; r++) {
    const idx = r - 6;
    if (hasGuardAssignments) {
      const ga = guardList[idx];
      if (ga) {
        const day = dayMap.get(ga.scheduleDayId);
        const primary = ga.primaryStaffId ? staffMap.get(ga.primaryStaffId) : undefined;
        const assistant = ga.assistantStaffId ? staffMap.get(ga.assistantStaffId) : undefined;
        const alloc = state.assignments.filter(
          (a) => a.roomId === ga.roomId && a.studentId !== null
        ).length;

        setCell(invigSheet, `A${r}`, { t: 's', v: day?.dateAD ?? state.meta.examDateAD ?? '' });
        setCell(invigSheet, `B${r}`, { t: 's', v: day?.shift ?? state.meta.shiftTime ?? '' });
        setCell(invigSheet, `C${r}`, { t: 's', v: ga.block });
        setCell(invigSheet, `D${r}`, { t: 's', v: ga.roomNo });
        setCell(invigSheet, `E${r}`, {
          t: 'n',
          f: `IF(OR(C${r}="",D${r}=""),"",COUNTIFS('Student Allocation'!$G$6:$G$${stuMaxRow},C${r},'Student Allocation'!$H$6:$H$${stuMaxRow},D${r}))`,
          v: alloc,
        });
        setCell(invigSheet, `F${r}`, { t: 's', v: primary?.name ?? '' });
        setCell(invigSheet, `G${r}`, { t: 's', v: assistant?.name ?? '' });
        setCell(invigSheet, `H${r}`, { t: 's', v: primary?.phone ?? assistant?.phone ?? '' });
        setCell(invigSheet, `I${r}`, {
          t: 's',
          v: ga.isRoomRepeatWarning ? 'Room Repeat Warning' : '',
        });
      } else {
        setCell(invigSheet, `E${r}`, {
          t: 's',
          f: `IF(OR(C${r}="",D${r}=""),"",COUNTIFS('Student Allocation'!$G$6:$G$${stuMaxRow},C${r},'Student Allocation'!$H$6:$H$${stuMaxRow},D${r}))`,
          v: '',
        });
      }
    } else {
      const room = activeRooms[idx];
      if (room) {
        const alloc = state.assignments.filter(
          (a) => a.roomId === room.id && a.studentId !== null
        ).length;
        setCell(invigSheet, `A${r}`, { t: 's', v: state.meta.examDateAD || '' });
        setCell(invigSheet, `B${r}`, { t: 's', v: state.meta.shiftTime || '' });
        setCell(invigSheet, `C${r}`, { t: 's', v: room.block });
        setCell(invigSheet, `D${r}`, { t: 's', v: room.roomNumber });
        setCell(invigSheet, `E${r}`, {
          t: 'n',
          f: `IF(OR(C${r}="",D${r}=""),"",COUNTIFS('Student Allocation'!$G$6:$G$${stuMaxRow},C${r},'Student Allocation'!$H$6:$H$${stuMaxRow},D${r}))`,
          v: alloc,
        });
      } else {
        setCell(invigSheet, `E${r}`, {
          t: 's',
          f: `IF(OR(C${r}="",D${r}=""),"",COUNTIFS('Student Allocation'!$G$6:$G$${stuMaxRow},C${r},'Student Allocation'!$H$6:$H$${stuMaxRow},D${r}))`,
          v: '',
        });
      }
    }
  }
  updateSheetRange(invigSheet, invigMaxRow, 9);
  invigSheet['!cols'] = [
    { wch: 14 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 24 },
    { wch: 22 },
    { wch: 22 },
    { wch: 15 },
    { wch: 22 },
  ];
  XLSX.utils.book_append_sheet(wb, invigSheet, 'Invigilator Duty');

  // =========================================================================
  // SHEET 5: Room Attendance Slip (printable template with live header formulas)
  // =========================================================================
  const slipSheet: XLSX.WorkSheet = {};
  const firstRoom = activeRooms[0];
  const firstRoomAlloc = firstRoom
    ? state.assignments.filter((a) => a.roomId === firstRoom.id && a.studentId !== null).length
    : 0;
  const firstRoomCap = firstRoom ? getRoomCapacity(firstRoom) : 0;

  setCell(slipSheet, 'A1', { t: 's', v: 'EXAM ROOM SEATING & ATTENDANCE SHEET (PRINTABLE)' });
  setCell(slipSheet, 'A2', {
    t: 's',
    v: 'How to Use: Change Block (B5) & Room No. (E5) to update the room count automatically, or use the Print Slips tab in the app for all rooms at once.',
  });

  setCell(slipSheet, 'A4', { t: 's', v: 'Exam Name [Auto]:' });
  setCell(slipSheet, 'B4', {
    t: 's',
    f: `IF(Dashboard!C${examTitleRow}="","",Dashboard!C${examTitleRow})`,
    v: state.meta.examTitle || '',
  });
  setCell(slipSheet, 'D4', { t: 's', v: 'Exam Date:' });
  setCell(slipSheet, 'E4', { t: 's', v: state.meta.examDateAD || '' });

  setCell(slipSheet, 'A5', { t: 's', v: 'Block:' });
  setCell(slipSheet, 'B5', { t: 's', v: firstRoom?.block ?? 'Block A' });
  setCell(slipSheet, 'D5', { t: 's', v: 'Room No.:' });
  setCell(slipSheet, 'E5', { t: 's', v: firstRoom?.roomNumber ?? '' });

  setCell(slipSheet, 'A6', { t: 's', v: 'Subject / Notes:' });
  setCell(slipSheet, 'B6', { t: 's', v: state.meta.subjectOrNotes || '' });
  setCell(slipSheet, 'D6', { t: 's', v: 'Allocated / Capacity [Auto]:' });
  setCell(slipSheet, 'E6', {
    t: 's',
    f: `IF(OR(B5="",E5=""),"",COUNTIFS('Student Allocation'!$G$6:$G$${stuMaxRow},B5,'Student Allocation'!$H$6:$H$${stuMaxRow},E5)&" / "&SUMIFS('Rooms & Capacity'!$F$6:$F$${roomMaxRow},'Rooms & Capacity'!$A$6:$A$${roomMaxRow},B5,'Rooms & Capacity'!$B$6:$B$${roomMaxRow},E5))`,
    v: firstRoom ? `${firstRoomAlloc} / ${firstRoomCap}` : '',
  });

  const slipHeaders = [
    'S.N.',
    'Bench / Seat',
    'Symbol No.',
    'Roll No.',
    'Student Name',
    'Class / Grade',
    'Answer Sheet No.',
    'Student Signature',
  ];
  slipHeaders.forEach((h, idx) => {
    setCell(slipSheet, XLSX.utils.encode_cell({ r: 7, c: idx }), { t: 's', v: h });
  });

  const firstRoomRows = firstRoom
    ? state.assignments
        .filter((a) => a.roomId === firstRoom.id && a.studentId !== null)
        .sort((a, b) =>
          a.benchIndex !== b.benchIndex ? a.benchIndex - b.benchIndex : a.seatIndex - b.seatIndex
        )
    : [];

  const slipRowsCount = Math.max(30, firstRoomRows.length);
  for (let i = 0; i < slipRowsCount; i++) {
    const r = 9 + i;
    setCell(slipSheet, `A${r}`, { t: 'n', v: i + 1 });
    const a = firstRoomRows[i];
    const stu = a?.studentId ? studentMap.get(a.studentId) : undefined;
    if (a && stu && firstRoom) {
      setCell(slipSheet, `B${r}`, {
        t: 's',
        v: formatBenchSeatLabel(a.benchIndex, a.seatIndex, firstRoom.seatsPerBench),
      });
      setCell(slipSheet, `C${r}`, { t: 's', v: stu.symbolNumber ?? '' });
      setCell(slipSheet, `D${r}`, { t: 's', v: stu.rollNumber });
      setCell(slipSheet, `E${r}`, { t: 's', v: stu.name });
      setCell(slipSheet, `F${r}`, { t: 's', v: stu.className });
    }
  }
  updateSheetRange(slipSheet, 8 + slipRowsCount, 8);
  slipSheet['!cols'] = [
    { wch: 18 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 24 },
    { wch: 16 },
    { wch: 20 },
    { wch: 22 },
  ];
  XLSX.utils.book_append_sheet(wb, slipSheet, 'Room Attendance Slip');

  const safeTitle = (state.meta.examTitle || 'Exam_Hall_Plan')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 40);
  const dateTag = state.meta.examDateAD || new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `${safeTitle}_${dateTag}.xlsx`);
}

export function downloadBlankExcelTemplate(): void {
  const wb = XLSX.utils.book_new();

  const dashAoA = [
    ['EXAM HALL MANAGEMENT — TEMPLATE'],
    ['Institution: Your School Name', 'Exam: Terminal Examination', 'Date: 2026-12-15', 'Shift: Morning (7:00 AM)', 'Date (BS): 2083-08-30 BS'],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(dashAoA), 'Dashboard');

  const roomRows = [
    { Block: 'Block A', 'Room No. / Name': 'A-101', Floor: 'Ground', 'No. of Benches': 6, 'Seats per Bench': 2 },
    { Block: 'Block B', 'Room No. / Name': 'B-201', Floor: '1st Floor', 'No. of Benches': 6, 'Seats per Bench': 2 },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(roomRows), 'Rooms & Capacity');

  const studentRows = [
    {
      'Symbol Number': '80001',
      'Roll Number': '801',
      'Student Name': 'Aarav Chaudhary',
      'Class / Grade': 'Class 8',
      Section: 'A',
    },
    {
      'Symbol Number': '90001',
      'Roll Number': '901',
      'Student Name': 'Prakash Dhami',
      'Class / Grade': 'Class 9',
      Section: 'A',
    },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(studentRows), 'Student Allocation');

  XLSX.writeFile(wb, 'Exam_Hall_Blank_Template.xlsx');
}

const PASTE_HEADER_TOKENS = [
  'roll',
  'rollno',
  'rollnumber',
  'symbolrollno',
  'symbolnumber',
  'symbolno',
  'studentname',
  'fullname',
  'name',
  'classgrade',
  'classname',
];

interface PasteColumnMap {
  symbol: number;
  roll: number;
  name: number;
  cls: number;
  section: number;
  subject: number;
}

function buildPasteColumnMap(normalized: string[]): PasteColumnMap {
  const findIdx = (keys: string[], exclude?: string[]): number => {
    for (const k of keys) {
      const exact = normalized.findIndex(
        (h) => h === k && !(exclude ?? []).some((e) => h.includes(e))
      );
      if (exact >= 0) return exact;
    }
    for (const k of keys) {
      const loose = normalized.findIndex(
        (h) => h.includes(k) && !(exclude ?? []).some((e) => h.includes(e))
      );
      if (loose >= 0) return loose;
    }
    return -1;
  };

  return {
    symbol: findIdx(['symbolnumber', 'symbolno', 'symbol'], ['roll']),
    roll: findIdx(['rollnumber', 'rollno', 'roll', 'regno', 'symbolrollno']),
    name: findIdx(['studentname', 'name', 'fullname']),
    cls: findIdx(['classgrade', 'classname', 'class', 'grade']),
    section: findIdx(['section', 'sec']),
    subject: findIdx(['subject', 'paper']),
  };
}

export function parsePastedStudents(rawText: string): { students: Student[]; skipped: number } {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const splitLine = (line: string): string[] =>
    line
      .split(line.includes('\t') ? '\t' : ',')
      .map((c) => c.trim().replace(/^"|"$/g, ''));

  // The first line may be a header row (e.g. copied from the sample CSV)
  let columnMap: PasteColumnMap | null = null;
  let startIdx = 0;
  if (lines.length > 0) {
    const firstCols = splitLine(lines[0]);
    const normalized = firstCols.map(normalizeHeader);
    if (
      firstCols.length >= 2 &&
      normalized.some(
        (h) => PASTE_HEADER_TOKENS.includes(h) || h.includes('roll') || h.includes('symbol')
      )
    ) {
      const map = buildPasteColumnMap(normalized);
      if (map.name >= 0 || map.roll >= 0 || map.symbol >= 0) {
        columnMap = map;
        startIdx = 1;
      }
    }
  }

  const students: Student[] = [];
  let skipped = 0;

  lines.slice(startIdx).forEach((line, i) => {
    const idx = i + startIdx;
    const cols = splitLine(line);

    if (cols.length < 2) {
      skipped++;
      return;
    }

    const valueAt = (col: number): string => (col >= 0 ? (cols[col] ?? '').trim() : '');

    let symbolNumber = '';
    let rollNumber = '';
    let studentName = '';
    let className = '';
    let section = '';
    let subject = '';

    if (columnMap) {
      symbolNumber = valueAt(columnMap.symbol);
      rollNumber = valueAt(columnMap.roll);
      studentName = valueAt(columnMap.name);
      className = valueAt(columnMap.cls);
      section = valueAt(columnMap.section);
      subject = valueAt(columnMap.subject);
    } else {
      // Headerless fallback: Roll Number, Name, Class, Section [, Subject]
      rollNumber = cols[0];
      studentName = cols[1];
      className = cols[2] || 'General';
      section = cols[3] || '';
      subject = cols[4] || '';
    }

    if (!studentName || (!rollNumber && !symbolNumber)) {
      skipped++;
      return;
    }

    students.push({
      id: `stu-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      rollNumber: rollNumber || symbolNumber,
      ...(symbolNumber ? { symbolNumber } : {}),
      name: studentName,
      className: className || 'General',
      ...(section ? { section } : {}),
      ...(subject ? { subject } : {}),
    });
  });

  return { students, skipped };
}

export async function importRoomsFromFile(file: File): Promise<Room[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName =
    workbook.SheetNames.find(
      (s) =>
        normalizeHeader(s) === 'rooms' ||
        normalizeHeader(s).includes('roomscapacity') ||
        normalizeHeader(s).includes('room')
    ) ?? workbook.SheetNames[0];

  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[sheetName]);
  const parsed = rows
    .map((r, i) => mapRoomRow(r, i))
    .filter((r): r is Room => r !== null);

  if (parsed.length === 0) {
    throw new Error(
      'No valid rooms found. Expected columns: Block, Room No, Floor, Benches, Seats per Bench.'
    );
  }
  return parsed;
}

export function parsePastedRooms(rawText: string): { rooms: Room[]; skipped: number } {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const rooms: Room[] = [];
  let skipped = 0;

  lines.forEach((line, idx) => {
    const delimiter = line.includes('\t') ? '\t' : ',';
    const cols = line.split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ''));

    if (
      idx === 0 &&
      cols.some((c) =>
        ['block', 'room', 'roomno', 'roomnumber', 'roomnoname', 'benches'].includes(
          normalizeHeader(c)
        )
      )
    ) {
      return;
    }

    if (cols.length < 2) {
      skipped++;
      return;
    }

    const block = parseBlock(cols[0]);
    const roomNumber = cols[1];
    if (!roomNumber) {
      skipped++;
      return;
    }

    const floor = cols[2] || 'Ground';
    const benches = Math.max(1, Math.min(100, Number.parseInt(cols[3] ?? '6', 10) || 6));
    const seatsPerBench = Math.max(1, Math.min(4, Number.parseInt(cols[4] ?? '2', 10) || 2));
    const columns = Math.max(1, Math.min(6, Number.parseInt(cols[5] ?? '3', 10) || 3));

    const slug = `${block}-${roomNumber}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    rooms.push({
      id: `room-${slug}-${Date.now()}-${idx}`,
      block,
      roomNumber,
      floor,
      benches,
      seatsPerBench,
      columns,
      isActive: true,
    });
  });

  return { rooms, skipped };
}

export function downloadSampleRoomsCsv(): void {
  const csv = [
    'Block,Room No. / Name,Floor,No. of Benches,Seats per Bench,Columns,Active',
    'Block A,A-101,Ground,6,2,3,Yes',
    'Block B,B-201,1st Floor,6,2,3,Yes',
    'Block C,C-301,2nd Floor,8,2,4,Yes',
    'Science Block,S-101,Ground,10,2,5,Yes',
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'rooms_bulk_template.csv';
  a.click();
  URL.revokeObjectURL(url);
}

export async function importStudentsFromFile(file: File): Promise<Student[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName =
    workbook.SheetNames.find(
      (s) =>
        normalizeHeader(s) === 'students' ||
        normalizeHeader(s) === 'studentallocation' ||
        normalizeHeader(s).includes('student')
    ) ?? workbook.SheetNames[0];

  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[sheetName]);
  const parsed = rows
    .map((r, i) => mapStudentRow(r, i))
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .map((r) => r.student);

  if (parsed.length === 0) {
    throw new Error(
      'No valid students found. Expected columns: Symbol Number, Roll Number, Student Name, Class / Grade, Section (optional).'
    );
  }
  return parsed;
}

export function downloadSampleStudentsCsv(): void {
  const csv = [
    'Symbol Number,Roll Number,Student Name,Class / Grade,Section',
    '80001,801,Aarav Chaudhary,Class 8,A',
    '80002,802,Binita Rana,Class 8,A',
    '90001,901,Prakash Dhami,Class 9,A',
    '100001,1001,Anil Tamang,Class 10,A',
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'students_bulk_template.csv';
  a.click();
  URL.revokeObjectURL(url);
}
