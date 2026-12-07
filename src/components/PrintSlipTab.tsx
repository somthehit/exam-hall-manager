'use client';

import React, { useMemo, useState } from 'react';
import { Check, ClipboardList, DoorOpen, FileCheck2, IdCard, LayoutGrid, Printer, Scissors, ShieldCheck, X } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select';
import { ExamState, Room } from '@/types/exam';
import {
  formatBenchSeatLabel,
  getRoomCapacity,
  getSeatPositionName,
  sortRoomsDeterministically,
} from '@/lib/seatingEngine';
import { buildBenches, RoomChart } from '@/components/RoomChart';
import { sortExamDays } from '@/lib/guardEngine';
import { convertAdToBs, normalizeAdDate } from '@/lib/nepaliDate';
import { toast } from 'sonner';

interface PrintSlipTabProps {
  state: ExamState;
}

type PrintMode =
  | 'attendance'
  | 'door_chart'
  | 'visual_map'
  | 'master_summary'
  | 'guard_duty'
  | 'student_cards';

type AdmitCardFilterBy = 'all' | 'class' | 'section' | 'room';
type AdmitCardLayoutMode = '6_compact' | '4_standard';
type AdmitCardHeaderStyle = 'light' | 'dark';

type ColumnKey =
  | 'sn'
  | 'bench'
  | 'symbol'
  | 'roll'
  | 'name'
  | 'class'
  | 'section'
  | 'answerSheet'
  | 'signature';

const COLUMN_OPTIONS: {
  key: ColumnKey;
  label: string;
  headClassName: string;
}[] = [
  { key: 'sn', label: 'S.N.', headClassName: 'text-center w-10' },
  { key: 'bench', label: 'Bench / Seat', headClassName: 'text-center w-20' },
  { key: 'symbol', label: 'Symbol No.', headClassName: 'text-left w-24' },
  { key: 'roll', label: 'Roll No.', headClassName: 'text-left w-24' },
  { key: 'name', label: 'Student Name', headClassName: 'text-left' },
  { key: 'class', label: 'Class / Grade', headClassName: 'text-left w-28' },
  { key: 'section', label: 'Section', headClassName: 'text-center w-16' },
  { key: 'answerSheet', label: 'Answer Sheet No.', headClassName: 'text-center w-32' },
  { key: 'signature', label: 'Signature', headClassName: 'text-center w-32' },
];

const DEFAULT_VISIBLE_COLUMNS: Record<ColumnKey, boolean> = {
  sn: true,
  bench: true,
  symbol: true,
  roll: true,
  name: true,
  class: true,
  section: false,
  answerSheet: true,
  signature: true,
};

const PRINT_COLUMNS_STORAGE_KEY = 'exam-hall.print-columns';

interface ClassTotal {
  className: string;
  total: number;
  seated: number;
  sections: string[];
}

export function PrintSlipTab({ state }: PrintSlipTabProps) {
  const activeRooms = useMemo(
    () => sortRoomsDeterministically(state.rooms.filter((r) => r.isActive)),
    [state.rooms]
  );

  const [selectedRoomId, setSelectedRoomId] = useState<string>('ALL');
  const [selectedGuardDayId, setSelectedGuardDayId] = useState<string>('ALL');
  const [admitFilterBy, setAdmitFilterBy] = useState<AdmitCardFilterBy>('all');
  const [admitFilterValue, setAdmitFilterValue] = useState<string>('');
  const [admitLayout, setAdmitLayout] = useState<AdmitCardLayoutMode>('4_standard');
  const [admitHeaderStyle, setAdmitHeaderStyle] = useState<AdmitCardHeaderStyle>('dark');
  const [showPhotoSealBox, setShowPhotoSealBox] = useState<boolean>(true);
  const [showCutGuides, setShowCutGuides] = useState<boolean>(true);
  const [customExamStart, setCustomExamStart] = useState<string>('');
  const [customExamEnd, setCustomExamEnd] = useState<string>('');
  const [printMode, setPrintMode] = useState<PrintMode>('attendance');
  const [visibleColumns, setVisibleColumns] = useState<Record<ColumnKey, boolean>>(
    DEFAULT_VISIBLE_COLUMNS
  );
  const firstColumnSave = React.useRef(true);

  // Restore saved column choices on mount
  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PRINT_COLUMNS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<Record<ColumnKey, boolean>>;
      // Hydration-safe restore: component first renders defaults, then applies saved choices.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore from localStorage
      setVisibleColumns({ ...DEFAULT_VISIBLE_COLUMNS, ...parsed });
    } catch {
      /* ignore malformed saved settings */
    }
  }, []);

  // Persist column choices (skip the initial mount write)
  React.useEffect(() => {
    if (firstColumnSave.current) {
      firstColumnSave.current = false;
      return;
    }
    try {
      window.localStorage.setItem(
        PRINT_COLUMNS_STORAGE_KEY,
        JSON.stringify(visibleColumns)
      );
    } catch {
      /* storage unavailable */
    }
  }, [visibleColumns]);

  const toggleColumn = (key: ColumnKey) => {
    setVisibleColumns((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!Object.values(next).some(Boolean)) {
        toast.error('Keep at least one field visible on the printed sheet.');
        return prev;
      }
      return next;
    });
  };

  const showAllColumns = () =>
    setVisibleColumns(
      COLUMN_OPTIONS.reduce(
        (acc, col) => ({ ...acc, [col.key]: true }),
        {} as Record<ColumnKey, boolean>
      )
    );

  const resetColumns = () => setVisibleColumns(DEFAULT_VISIBLE_COLUMNS);

  const studentMap = useMemo(
    () => new Map(state.students.map((s) => [s.id, s])),
    [state.students]
  );

  const allClasses = useMemo(
    () =>
      Array.from(new Set(state.students.map((s) => s.className))).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      ),
    [state.students]
  );

  // Overall class-wise totals across the whole exam (not just one room)
  const classTotals = useMemo<ClassTotal[]>(() => {
    const map = new Map<string, { total: number; seated: number; sections: Set<string> }>();
    for (const s of state.students) {
      const cls = s.className.trim() || 'Unassigned';
      const entry = map.get(cls) ?? { total: 0, seated: 0, sections: new Set<string>() };
      entry.total += 1;
      if (s.section?.trim()) entry.sections.add(s.section.trim());
      map.set(cls, entry);
    }
    const classOf = new Map(state.students.map((s) => [s.id, s.className.trim() || 'Unassigned']));
    for (const a of state.assignments) {
      if (!a.studentId) continue;
      const cls = classOf.get(a.studentId);
      if (!cls) continue;
      const entry = map.get(cls);
      if (entry) entry.seated += 1;
    }
    return Array.from(map.entries())
      .map(([className, entry]) => ({
        className,
        total: entry.total,
        seated: entry.seated,
        sections: Array.from(entry.sections).sort((a, b) => a.localeCompare(b)),
      }))
      .sort((a, b) => a.className.localeCompare(b.className, undefined, { numeric: true }));
  }, [state.students, state.assignments]);

  const totalSeated = state.assignments.filter((a) => a.studentId !== null).length;
  const totalUnseated = Math.max(0, state.students.length - totalSeated);

  const roomsToPrint = useMemo(() => {
    if (selectedRoomId === 'ALL') return activeRooms;
    return activeRooms.filter((r) => r.id === selectedRoomId);
  }, [activeRooms, selectedRoomId]);

  const guardByRoomForDate = useMemo(() => {
    const map = new Map<string, { primaryName: string; assistantName?: string }>();
    const guardList = state.guardAssignments ?? [];
    const daysList = state.examDays ?? [];
    const staffList = state.staff ?? [];
    if (guardList.length === 0 || daysList.length === 0) {
      return map;
    }
    const staffMap = new Map(staffList.map((s) => [s.id, s.name]));
    const matchingDay =
      daysList.find((d) => d.dateAD === state.meta.examDateAD) ?? daysList[0];
    if (!matchingDay) return map;

    for (const ga of guardList) {
      if (ga.scheduleDayId !== matchingDay.id) continue;
      const primaryName = ga.primaryStaffId ? staffMap.get(ga.primaryStaffId) ?? '' : '';
      const assistantName = ga.assistantStaffId
        ? staffMap.get(ga.assistantStaffId) ?? ''
        : '';
      if (primaryName || assistantName) {
        map.set(ga.roomId, {
          primaryName,
          ...(assistantName ? { assistantName } : {}),
        });
      }
    }
    return map;
  }, [state.guardAssignments, state.examDays, state.meta.examDateAD, state.staff]);

  // Rooms with at least one seated student, used by the visual map to avoid blank pages.
  const roomsWithStudents = useMemo(() => {
    const roomIds = new Set(
      state.assignments.filter((a) => a.studentId !== null).map((a) => a.roomId)
    );
    return roomsToPrint.filter((r) => roomIds.has(r.id));
  }, [roomsToPrint, state.assignments]);

  const getRoomRows = (room: Room) => {
    const rows = state.assignments
      .filter((a) => a.roomId === room.id && a.studentId !== null)
      .sort((a, b) => {
        if (a.benchIndex !== b.benchIndex) return a.benchIndex - b.benchIndex;
        return a.seatIndex - b.seatIndex;
      })
      .map((a) => ({
        assignment: a,
        student: a.studentId ? studentMap.get(a.studentId)! : null,
      }))
      .filter((r) => r.student !== null);

    const classCounts = new Map<string, number>();
    for (const r of rows) {
      const cls = r.student!.className;
      classCounts.set(cls, (classCounts.get(cls) ?? 0) + 1);
    }

    return { rows, classCounts: Array.from(classCounts.entries()) };
  };

  const sortedExamDays = useMemo(
    () => sortExamDays(state.examDays ?? []),
    [state.examDays]
  );
  const staffMap = useMemo(
    () => new Map((state.staff ?? []).map((s) => [s.id, s])),
    [state.staff]
  );
  const roomMap = useMemo(
    () => new Map(state.rooms.map((r) => [r.id, r])),
    [state.rooms]
  );
  const guardDaysToPrint = useMemo(() => {
    if (selectedGuardDayId === 'ALL') return sortedExamDays;
    return sortedExamDays.filter((d) => d.id === selectedGuardDayId);
  }, [sortedExamDays, selectedGuardDayId]);

  const allSections = useMemo(() => {
    return Array.from(
      new Set(state.students.map((s) => (s.section ?? '').trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  }, [state.students]);

  const studentExamCards = useMemo(() => {
    const assignByStudent = new Map(
      state.assignments
        .filter((a) => a.studentId !== null)
        .map((a) => [a.studentId as string, a])
    );
    return state.students
      .map((stu) => {
        const a = assignByStudent.get(stu.id);
        const room = a ? roomMap.get(a.roomId) : undefined;
        return {
          student: stu,
          room,
          benchSeat:
            a && room
              ? formatBenchSeatLabel(a.benchIndex, a.seatIndex, room.seatsPerBench)
              : 'Not Seated',
        };
      })
      .filter(({ student, room }) => {
        if (admitFilterBy === 'all' || !admitFilterValue) return true;
        if (admitFilterBy === 'class') return student.className === admitFilterValue;
        if (admitFilterBy === 'section') return (student.section ?? '').trim() === admitFilterValue;
        if (admitFilterBy === 'room') return room?.id === admitFilterValue;
        return true;
      })
      .sort((a, b) => {
        const clsCmp = a.student.className.localeCompare(b.student.className, undefined, {
          numeric: true,
        });
        if (clsCmp !== 0) return clsCmp;
        return String(a.student.rollNumber).localeCompare(String(b.student.rollNumber), undefined, {
          numeric: true,
          sensitivity: 'base',
        });
      });
  }, [state.students, state.assignments, admitFilterBy, admitFilterValue, roomMap]);

  const defaultExamStart = useMemo(() => {
    if (sortedExamDays.length > 0) {
      const first = sortedExamDays[0];
      const adStr = normalizeAdDate(first.dateAD);
      return first.dateBS || convertAdToBs(adStr) || adStr;
    }
    return state.meta.examDateBS || state.meta.examDateAD || '—';
  }, [sortedExamDays, state.meta.examDateBS, state.meta.examDateAD]);

  const defaultExamEnd = useMemo(() => {
    if (sortedExamDays.length > 0) {
      const last = sortedExamDays[sortedExamDays.length - 1];
      const adStr = normalizeAdDate(last.dateAD);
      return last.dateBS || convertAdToBs(adStr) || adStr;
    }
    return state.meta.examDateBS || state.meta.examDateAD || '—';
  }, [sortedExamDays, state.meta.examDateBS, state.meta.examDateAD]);

  const effectiveExamStart = customExamStart.trim() || defaultExamStart;
  const effectiveExamEnd = customExamEnd.trim() || defaultExamEnd;

  const admitCardPages = useMemo(() => {
    const perPage = admitLayout === '4_standard' ? 6 : 9;
    const pages: (typeof studentExamCards)[] = [];
    for (let i = 0; i < studentExamCards.length; i += perPage) {
      pages.push(studentExamCards.slice(i, i + perPage));
    }
    return pages;
  }, [studentExamCards, admitLayout]);

  if (state.assignments.length === 0 && (state.guardAssignments ?? []).length === 0 && state.students.length === 0) {
    return (
      <Card className="print:hidden">
        <CardContent className="py-12 text-center text-sm text-muted-foreground">
          No seating plan or guard duty roster generated yet. Run Auto-Arrange from the Dashboard or Guard Duty tab first.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Print Controls (hidden on actual print) */}
      <Card className="print:hidden">
        <CardHeader className="print:hidden space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2 text-base">
                <Printer className="h-4 w-4 text-primary" />
                Print-Ready A4 Room Slips
              </CardTitle>
              <CardDescription>
                Choose an Attendance Sheet, Door Chart, or the Visual Seating Map, then print to A4.
              </CardDescription>
            </div>

            <Button
              size="sm"
              className="h-9 shrink-0 self-start px-4 whitespace-nowrap"
              onClick={() => window.print()}
            >
              <Printer className="h-4 w-4 mr-1.5" />
              Print A4
            </Button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="inline-flex w-full rounded-lg border p-0.5 bg-muted/50 sm:w-auto">
              <Button
                type="button"
                variant={printMode === 'attendance' ? 'default' : 'ghost'}
                size="sm"
                className="h-8 flex-1 text-xs sm:flex-none"
                onClick={() => setPrintMode('attendance')}
              >
                <FileCheck2 className="h-3.5 w-3.5 mr-1.5" />
                Attendance Sheet
              </Button>
              <Button
                type="button"
                variant={printMode === 'door_chart' ? 'default' : 'ghost'}
                size="sm"
                className="h-8 flex-1 text-xs sm:flex-none"
                onClick={() => setPrintMode('door_chart')}
              >
                <DoorOpen className="h-3.5 w-3.5 mr-1.5" />
                Door Chart
              </Button>
              <Button
                type="button"
                variant={printMode === 'visual_map' ? 'default' : 'ghost'}
                size="sm"
                className="h-8 flex-1 text-xs sm:flex-none"
                onClick={() => setPrintMode('visual_map')}
              >
                <LayoutGrid className="h-3.5 w-3.5 mr-1.5" />
                Visual Seating Map
              </Button>
              <Button
                type="button"
                variant={printMode === 'master_summary' ? 'default' : 'ghost'}
                size="sm"
                className="h-8 flex-1 text-xs sm:flex-none"
                onClick={() => setPrintMode('master_summary')}
              >
                <ClipboardList className="h-3.5 w-3.5 mr-1.5" />
                Master Summary
              </Button>
              <Button
                type="button"
                variant={printMode === 'guard_duty' ? 'default' : 'ghost'}
                size="sm"
                className="h-8 flex-1 text-xs sm:flex-none"
                onClick={() => setPrintMode('guard_duty')}
              >
                <ShieldCheck className="h-3.5 w-3.5 mr-1.5" />
                Guard Duty Cards
              </Button>
              <Button
                type="button"
                variant={printMode === 'student_cards' ? 'default' : 'ghost'}
                size="sm"
                className="h-8 flex-1 text-xs sm:flex-none"
                onClick={() => setPrintMode('student_cards')}
              >
                <IdCard className="h-3.5 w-3.5 mr-1.5" />
                Student Exam Cards
              </Button>
            </div>

            {printMode === 'student_cards' ? (
              <span className="text-xs text-muted-foreground">
                Showing <strong>{studentExamCards.length}</strong> card
                {studentExamCards.length === 1 ? '' : 's'} across{' '}
                <strong>{admitCardPages.length}</strong> A4 page
                {admitCardPages.length === 1 ? '' : 's'}.
              </span>
            ) : printMode === 'guard_duty' ? (
              <Select
                value={selectedGuardDayId}
                onValueChange={(v) => {
                  if (v) setSelectedGuardDayId(v);
                }}
              >
                <SelectTrigger className="w-full h-9 sm:w-[260px]">
                  <span className="flex flex-1 items-center text-left line-clamp-1">
                    {selectedGuardDayId === 'ALL'
                      ? `All Exam Days (${sortedExamDays.length})`
                      : (() => {
                          const d = sortedExamDays.find((x) => x.id === selectedGuardDayId);
                          if (!d) return 'Select Exam Day';
                          const adStr = normalizeAdDate(d.dateAD);
                          const bsStr = d.dateBS || convertAdToBs(adStr);
                          return `${bsStr || adStr} • ${d.shift}`;
                        })()}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Exam Days ({sortedExamDays.length})</SelectItem>
                  {sortedExamDays.map((d) => {
                    const adStr = normalizeAdDate(d.dateAD);
                    const bsStr = d.dateBS || convertAdToBs(adStr);
                    return (
                      <SelectItem key={d.id} value={d.id}>
                        {bsStr || adStr} • {d.shift}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            ) : printMode !== 'master_summary' ? (
              <Select
                value={selectedRoomId}
                onValueChange={(v) => {
                  if (v) setSelectedRoomId(v);
                }}
              >
                <SelectTrigger className="w-full h-9 sm:w-[240px]">
                  <span className="flex flex-1 items-center text-left line-clamp-1">
                    {selectedRoomId === 'ALL'
                      ? `All Active Rooms (${activeRooms.length})`
                      : (() => {
                          const room = activeRooms.find((r) => r.id === selectedRoomId);
                          return room ? `${room.block} • ${room.roomNumber}` : 'Select Room';
                        })()}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Active Rooms ({activeRooms.length})</SelectItem>
                  {activeRooms.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.block} • {r.roomNumber}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <span className="text-xs text-muted-foreground">
                Prints one summary page for all rooms.
              </span>
            )}
          </div>

          {/* Class-wise totals across the exam (screen summary) */}
          <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide">
                Class-wise Student Totals
              </p>
              <p className="text-xs text-muted-foreground">
                <strong className="text-foreground">{state.students.length}</strong> total •{' '}
                <strong className="text-foreground">{totalSeated}</strong> seated •{' '}
                <strong className="text-foreground">{totalUnseated}</strong> not seated
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {classTotals.length === 0 ? (
                <span className="text-xs text-muted-foreground">No students yet.</span>
              ) : (
                classTotals.map((totals) => (
                  <Badge key={totals.className} variant="secondary" className="text-xs">
                    {totals.className}: {totals.total}
                    <span className="text-muted-foreground ml-1">
                      ({totals.seated} seated)
                    </span>
                  </Badge>
                ))
              )}
            </div>
          </div>

          {/* Field filters (attendance sheet only) */}
          {printMode === 'attendance' && (
            <div className="rounded-lg border p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide">
                    Fields to print
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Turn off any column you do not need on the attendance sheet.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-auto p-0 text-xs"
                    onClick={showAllColumns}
                  >
                    Select all
                  </Button>
                  <span className="text-muted-foreground">•</span>
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-auto p-0 text-xs"
                    onClick={resetColumns}
                  >
                    Default
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {COLUMN_OPTIONS.map((col) => {
                  const on = visibleColumns[col.key];
                  return (
                    <Button
                      key={col.key}
                      type="button"
                      size="sm"
                      variant={on ? 'secondary' : 'outline'}
                      aria-pressed={on}
                      className={`h-7 text-xs ${on ? '' : 'opacity-70'}`}
                      onClick={() => toggleColumn(col.key)}
                    >
                      {on ? (
                        <Check className="h-3 w-3 mr-1" />
                      ) : (
                        <X className="h-3 w-3 mr-1" />
                      )}
                      {col.label}
                    </Button>
                  );
                })}
              </div>
            </div>
          )}
        </CardHeader>
      </Card>

      {/* Printable A4 Pages */}
      {printMode === 'master_summary' ? (
        <section className="bg-white text-black border rounded-xl p-6 sm:p-8 shadow-sm print:shadow-none print:border-0 print:rounded-none print:p-0">
          <div className="border-b-2 border-black pb-3 mb-4 text-center">
            <h2 className="text-lg font-bold uppercase tracking-wide">
              {state.meta.institutionName || 'Examination Hall Management'}
            </h2>
            <p className="text-sm font-semibold mt-0.5">
              {state.meta.examTitle || 'Examination'} — Master Room &amp; Capacity Summary
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs">
              {(state.meta.examDateBS || state.meta.examDateAD) && (
                <span>
                  <strong>Date:</strong> {state.meta.examDateBS || state.meta.examDateAD}
                  {state.meta.examDateBS && state.meta.examDateAD
                    ? ` (${state.meta.examDateAD})`
                    : ''}
                </span>
              )}
              {state.meta.shiftTime && (
                <span>
                  <strong>Shift:</strong> {state.meta.shiftTime}
                </span>
              )}
              <span>
                <strong>Total Students:</strong> {state.students.length}
              </span>
            </div>
          </div>

          <table className="w-full border-collapse text-xs mb-6">
            <thead>
              <tr className="bg-neutral-100">
                <th className="border border-black px-2 py-1.5 text-left">Block</th>
                <th className="border border-black px-2 py-1.5 text-left">Room</th>
                <th className="border border-black px-2 py-1.5 text-left">Floor</th>
                <th className="border border-black px-2 py-1.5 text-right">Capacity</th>
                <th className="border border-black px-2 py-1.5 text-right">Seated</th>
                <th className="border border-black px-2 py-1.5 text-right">Remaining</th>
                <th className="border border-black px-2 py-1.5 text-left">Classes &amp; Roll Range</th>
              </tr>
            </thead>
            <tbody>
              {activeRooms.map((room) => {
                const { rows, classCounts } = getRoomRows(room);
                const cap = getRoomCapacity(room);
                const rolls = rows.map((r) => r.student!.rollNumber);
                const rangeText =
                  rolls.length > 0 ? `${rolls[0]} – ${rolls[rolls.length - 1]}` : '—';
                return (
                  <tr key={room.id}>
                    <td className="border border-black px-2 py-1.5 font-medium">{room.block}</td>
                    <td className="border border-black px-2 py-1.5 font-bold">{room.roomNumber}</td>
                    <td className="border border-black px-2 py-1.5">{room.floor}</td>
                    <td className="border border-black px-2 py-1.5 text-right">{cap}</td>
                    <td className="border border-black px-2 py-1.5 text-right font-semibold">
                      {rows.length}
                    </td>
                    <td className="border border-black px-2 py-1.5 text-right">
                      {Math.max(0, cap - rows.length)}
                    </td>
                    <td className="border border-black px-2 py-1.5">
                      {classCounts.map(([c, n]) => `${c} (${n})`).join(', ') || 'Empty'}{' '}
                      <span className="text-neutral-500 ml-1">[{rangeText}]</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Overall class-wise student totals */}
          <div className="mt-6">
            <h3 className="text-xs font-bold uppercase tracking-wider mb-2">
              Class-wise Student Totals
            </h3>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-100">
                  <th className="border border-black px-2 py-1.5 text-left">Class / Grade</th>
                  <th className="border border-black px-2 py-1.5 text-left">Sections</th>
                  <th className="border border-black px-2 py-1.5 text-right">Total Students</th>
                  <th className="border border-black px-2 py-1.5 text-right">Seated</th>
                  <th className="border border-black px-2 py-1.5 text-right">Not Seated</th>
                </tr>
              </thead>
              <tbody>
                {classTotals.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="border border-black px-2 py-2 text-center">
                      No students registered.
                    </td>
                  </tr>
                ) : (
                  classTotals.map((totals) => (
                    <tr key={totals.className}>
                      <td className="border border-black px-2 py-1.5 font-medium">
                        {totals.className}
                      </td>
                      <td className="border border-black px-2 py-1.5">
                        {totals.sections.join(', ') || '—'}
                      </td>
                      <td className="border border-black px-2 py-1.5 text-right font-semibold">
                        {totals.total}
                      </td>
                      <td className="border border-black px-2 py-1.5 text-right">
                        {totals.seated}
                      </td>
                      <td className="border border-black px-2 py-1.5 text-right">
                        {Math.max(0, totals.total - totals.seated)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="bg-neutral-50 font-bold">
                  <td className="border border-black px-2 py-1.5">Total</td>
                  <td className="border border-black px-2 py-1.5"></td>
                  <td className="border border-black px-2 py-1.5 text-right">
                    {classTotals.reduce((sum, c) => sum + c.total, 0)}
                  </td>
                  <td className="border border-black px-2 py-1.5 text-right">
                    {classTotals.reduce((sum, c) => sum + c.seated, 0)}
                  </td>
                  <td className="border border-black px-2 py-1.5 text-right">
                    {classTotals.reduce((sum, c) => sum + Math.max(0, c.total - c.seated), 0)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="mt-10 pt-4 flex justify-between text-xs">
            <div className="text-center pt-6 border-t border-black w-48">Prepared By</div>
            <div className="text-center pt-6 border-t border-black w-48">Exam Controller</div>
          </div>
        </section>
      ) : printMode === 'guard_duty' ? (
        <div className="space-y-8 print:space-y-0">
          {(state.guardAssignments ?? []).length === 0 ? (
            <Card className="print:hidden">
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                No guard duty assignments generated yet. Go to the Guard Duty tab and click Auto-Assign Guard Duty.
              </CardContent>
            </Card>
          ) : (
            guardDaysToPrint.map((day, dayIdx) => {
              const dayGuards = (state.guardAssignments ?? []).filter(
                (ga) => ga.scheduleDayId === day.id
              );
              if (dayGuards.length === 0) return null;

              const adStr = normalizeAdDate(day.dateAD);
              const bsStr = day.dateBS || convertAdToBs(adStr);

              // Build individual duty cards (one per assigned guard slot)
              const cards: {
                id: string;
                staffName: string;
                designation?: string;
                phone?: string;
                role: string;
                block: string;
                roomNo: string;
                floor: string;
                seated: number;
                capacity: number;
              }[] = [];

              for (const ga of dayGuards) {
                const room = roomMap.get(ga.roomId);
                const seated = state.assignments.filter(
                  (a) => a.roomId === ga.roomId && a.studentId !== null
                ).length;
                const capacity = room ? getRoomCapacity(room) : 0;

                if (ga.primaryStaffId) {
                  const s = staffMap.get(ga.primaryStaffId);
                  if (s) {
                    cards.push({
                      id: `${ga.id}-p`,
                      staffName: s.name,
                      designation: s.designation,
                      phone: s.phone,
                      role: 'Primary Invigilator',
                      block: ga.block,
                      roomNo: ga.roomNo,
                      floor: room?.floor ?? '',
                      seated,
                      capacity,
                    });
                  }
                }
                if (ga.assistantStaffId) {
                  const s = staffMap.get(ga.assistantStaffId);
                  if (s) {
                    cards.push({
                      id: `${ga.id}-a`,
                      staffName: s.name,
                      designation: s.designation,
                      phone: s.phone,
                      role: 'Assistant Invigilator',
                      block: ga.block,
                      roomNo: ga.roomNo,
                      floor: room?.floor ?? '',
                      seated,
                      capacity,
                    });
                  }
                }
              }

              return (
                <section
                  key={day.id}
                  className={`bg-white text-black border rounded-xl p-6 sm:p-8 shadow-sm print:shadow-none print:border-0 print:rounded-none print:p-0 ${
                    dayIdx < guardDaysToPrint.length - 1 ? 'print:break-after-page' : ''
                  }`}
                >
                  <div className="border-b-2 border-black pb-2.5 mb-4 text-center">
                    <h2 className="text-base font-bold uppercase tracking-wide">
                      {state.meta.institutionName || 'Examination Hall Management'}
                    </h2>
                    <p className="text-xs font-semibold mt-0.5">
                      {state.meta.examTitle || 'Examination'} — Invigilator Guard Duty Cards
                    </p>
                    <p className="text-xs mt-1">
                      <strong>Date:</strong> {bsStr || adStr}
                      {bsStr && adStr ? ` (${adStr})` : ''} &nbsp;|&nbsp;{' '}
                      <strong>Shift:</strong> {day.shift}
                      {day.subject ? ` | Subject: ${day.subject}` : ''}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 print:grid-cols-2 print:gap-3">
                    {cards.map((card) => (
                      <div
                        key={card.id}
                        className="border-2 border-black rounded-lg p-3.5 text-xs break-inside-avoid flex flex-col justify-between space-y-2.5"
                      >
                        <div className="flex items-start justify-between border-b border-neutral-400 pb-1.5 gap-2">
                          <div>
                            <div className="font-bold text-sm">{card.staffName}</div>
                            {card.designation && (
                              <div className="text-[11px] text-neutral-600">
                                {card.designation}
                              </div>
                            )}
                          </div>
                          <span className="border border-black px-2 py-0.5 rounded font-semibold text-[10px] uppercase shrink-0">
                            {card.role}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-y-1 gap-x-2 text-[11px]">
                          <div>
                            <strong>Block:</strong> {card.block}
                          </div>
                          <div>
                            <strong>Room No.:</strong>{' '}
                            <span className="font-bold text-xs">{card.roomNo}</span>
                            {card.floor ? ` (${card.floor})` : ''}
                          </div>
                          <div>
                            <strong>Date:</strong> {bsStr || adStr}
                          </div>
                          <div>
                            <strong>Shift:</strong> {day.shift}
                          </div>
                          <div>
                            <strong>Students:</strong> {card.seated} / {card.capacity}
                          </div>
                          <div>
                            <strong>Phone:</strong> {card.phone || '—'}
                          </div>
                        </div>

                        <div className="pt-3 flex items-end justify-between text-[10px] border-t border-dotted border-neutral-400">
                          <span className="text-neutral-600">
                            Report 15 mins before exam
                          </span>
                          <span className="border-t border-black pt-0.5 w-32 text-center">
                            Exam Superintendent
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })
          )}
        </div>
      ) : printMode === 'student_cards' ? (
        <div className="space-y-6 print:space-y-0">
          <style media="print">{`@page { size: A4 landscape; margin: 8mm; }`}</style>
          {/* Admit Card Settings Toolbar (hidden on print) */}
          <Card className="no-print print:hidden">
            <CardContent className="pt-4 pb-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                {/* Filter Cards By */}
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
                    Filter Cards By
                  </span>
                  <Select
                    value={admitFilterBy}
                    onValueChange={(v) => {
                      if (!v) return;
                      const next = v as AdmitCardFilterBy;
                      setAdmitFilterBy(next);
                      if (next === 'all') setAdmitFilterValue('');
                      else if (next === 'class') setAdmitFilterValue(allClasses[0] ?? '');
                      else if (next === 'section') setAdmitFilterValue(allSections[0] ?? '');
                      else if (next === 'room') setAdmitFilterValue(activeRooms[0]?.id ?? '');
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <span className="truncate">
                        {admitFilterBy === 'all'
                          ? 'All Students'
                          : admitFilterBy === 'class'
                          ? 'Class'
                          : admitFilterBy === 'section'
                          ? 'Section'
                          : 'Room'}
                      </span>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Students ({state.students.length})</SelectItem>
                      <SelectItem value="class">By Class</SelectItem>
                      <SelectItem value="section">By Section</SelectItem>
                      <SelectItem value="room">By Room</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Secondary Value Selector */}
                {admitFilterBy !== 'all' && (
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
                      Select {admitFilterBy}
                    </span>
                    <Select
                      value={admitFilterValue}
                      onValueChange={(v) => {
                        if (v) setAdmitFilterValue(v);
                      }}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <span className="truncate">
                          {admitFilterBy === 'room'
                            ? (() => {
                                const rm = activeRooms.find((r) => r.id === admitFilterValue);
                                return rm ? `${rm.block} • ${rm.roomNumber}` : 'Select Room';
                              })()
                            : admitFilterValue || `Select ${admitFilterBy}`}
                        </span>
                      </SelectTrigger>
                      <SelectContent>
                        {admitFilterBy === 'class' &&
                          allClasses.map((cls) => (
                            <SelectItem key={cls} value={cls}>
                              {cls}
                            </SelectItem>
                          ))}
                        {admitFilterBy === 'section' &&
                          allSections.map((sec) => (
                            <SelectItem key={sec} value={sec}>
                              Section {sec}
                            </SelectItem>
                          ))}
                        {admitFilterBy === 'room' &&
                          activeRooms.map((rm) => (
                            <SelectItem key={rm.id} value={rm.id}>
                              {rm.block} • {rm.roomNumber}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {/* A4 Layout Mode */}
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
                    A4 Layout Mode
                  </span>
                  <Select
                    value={admitLayout}
                    onValueChange={(v) => {
                      if (v) setAdmitLayout(v as AdmitCardLayoutMode);
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <span className="truncate">
                        {admitLayout === '4_standard'
                          ? '6 per A4 Landscape (3×2)'
                          : '9 per A4 Landscape (3×3 Compact)'}
                      </span>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="4_standard">6 per A4 Landscape (3×2)</SelectItem>
                      <SelectItem value="6_compact">9 per A4 Landscape (3×3 Compact)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Header Style Toggle */}
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
                    Header Style
                  </span>
                  <div className="inline-flex w-full rounded-lg border p-0.5 bg-muted/50">
                    <Button
                      type="button"
                      variant={admitHeaderStyle === 'light' ? 'default' : 'ghost'}
                      size="sm"
                      className="h-8 flex-1 text-xs"
                      onClick={() => setAdmitHeaderStyle('light')}
                    >
                      Print-Friendly Light
                    </Button>
                    <Button
                      type="button"
                      variant={admitHeaderStyle === 'dark' ? 'default' : 'ghost'}
                      size="sm"
                      className="h-8 flex-1 text-xs"
                      onClick={() => setAdmitHeaderStyle('dark')}
                    >
                      Royal Navy &amp; Gold
                    </Button>
                  </div>
                </div>
              </div>

              {/* Optional Elements & Exam Start/End Dates */}
              <div className="flex flex-wrap items-center gap-4 pt-2 border-t text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showPhotoSealBox}
                    onChange={(e) => setShowPhotoSealBox(e.target.checked)}
                    className="rounded border-input"
                  />
                  <span>Show Photo / Seal Box</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showCutGuides}
                    onChange={(e) => setShowCutGuides(e.target.checked)}
                    className="rounded border-input"
                  />
                  <span className="inline-flex items-center gap-1">
                    <Scissors className="h-3.5 w-3.5 text-muted-foreground" />
                    Show Cut Guides
                  </span>
                </label>
                <div className="flex items-center gap-1.5 ml-auto flex-wrap">
                  <span className="text-[11px] font-semibold text-muted-foreground">Exam Start:</span>
                  <input
                    type="text"
                    value={customExamStart}
                    onChange={(e) => setCustomExamStart(e.target.value)}
                    placeholder={defaultExamStart}
                    className="h-7 w-32 rounded border border-input bg-background px-2 text-xs"
                  />
                  <span className="text-[11px] font-semibold text-muted-foreground ml-1">Exam End:</span>
                  <input
                    type="text"
                    value={customExamEnd}
                    onChange={(e) => setCustomExamEnd(e.target.value)}
                    placeholder={defaultExamEnd}
                    className="h-7 w-32 rounded border border-input bg-background px-2 text-xs"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {studentExamCards.length === 0 ? (
            <Card className="no-print print:hidden">
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                No students match the selected admit card filter.
              </CardContent>
            </Card>
          ) : (
            admitCardPages.map((pageCards, pageIdx) => {
              const isStandard = admitLayout === '4_standard';
              return (
                <section
                  key={`admit-page-${pageIdx}`}
                  className={
                    pageIdx < admitCardPages.length - 1 ? 'print:break-after-page' : ''
                  }
                >
                  <div
                    className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3 ${
                      isStandard ? 'gap-3 print:gap-2' : 'gap-2.5 print:gap-1.5'
                    }`}
                  >
                    {pageCards.map(({ student, room, benchSeat }) => {
                      const isRoyal = admitHeaderStyle === 'dark';
                      const barcodeSeed = `${student.rollNumber}-${student.symbolNumber ?? ''}`;
                      const barPattern = Array.from({ length: 28 }, (_, idx) => {
                        const code = barcodeSeed.charCodeAt(idx % barcodeSeed.length) || 65;
                        return ((code + idx * 7) % 3) + 1;
                      });

                      return (
                        <div
                          key={student.id}
                          className={`${
                            showCutGuides
                              ? 'p-1 border border-dashed border-neutral-400 rounded-xl'
                              : ''
                          } break-inside-avoid ${
                            isStandard ? 'print:h-[91mm]' : 'print:h-[60mm]'
                          }`}
                        >
                          <div className="relative bg-white text-slate-900 border-2 border-[#0a316e] rounded-xl overflow-hidden shadow-xs print:shadow-none h-full flex flex-col justify-between">
                            {/* Top Curved Navy & Gold Header */}
                            <div className="relative">
                              <div
                                className={`px-2.5 ${
                                  isStandard ? 'pt-1.5 pb-2' : 'pt-1 pb-1.5'
                                } flex items-center gap-2 ${
                                  isRoyal
                                    ? 'bg-[#0a316e] text-white'
                                    : 'bg-slate-50 text-[#0a316e] border-b border-[#0a316e]/30'
                                }`}
                              >
                                {/* Circular School Crest SVG */}
                                <div
                                  className={`shrink-0 rounded-full border-2 flex items-center justify-center bg-white ${
                                    isStandard ? 'h-9 w-9' : 'h-7 w-7'
                                  } ${isRoyal ? 'border-[#e5a922]' : 'border-[#0a316e]'}`}
                                >
                                  <svg
                                    viewBox="0 0 40 40"
                                    className={isStandard ? 'h-8 w-8' : 'h-6 w-6'}
                                    aria-hidden="true"
                                  >
                                    <circle cx="20" cy="14" r="6" fill="#f59e0b" />
                                    <path
                                      d="M8 22c4-2 8-1 12 2 4-3 8-4 12-2v9c-4-2-8-1-12 2-4-3-8-4-12-2v-9z"
                                      fill="#0a316e"
                                    />
                                    <path
                                      d="M10 23.5c3.5-1.5 7-0.5 10 1.8 3-2.3 6.5-3.3 10-1.8v6.2c-3.5-1.5-7-0.5-10 1.8-3-2.3-6.5-3.3-10-1.8v-6.2z"
                                      fill="#ffffff"
                                    />
                                  </svg>
                                </div>

                                {/* School Name & Motto */}
                                <div className="min-w-0 flex-1 text-center">
                                  <div
                                    className={`text-[8px] italic tracking-wide flex items-center justify-center gap-1.5 ${
                                      isRoyal ? 'text-amber-200' : 'text-amber-700'
                                    }`}
                                  >
                                    <span className="h-px w-4 bg-current opacity-60" />
                                    <span>Learn • Grow • Excel</span>
                                    <span className="h-px w-4 bg-current opacity-60" />
                                  </div>
                                  <div
                                    className={`${
                                      isStandard ? 'text-xs' : 'text-[10px]'
                                    } font-extrabold uppercase tracking-wide leading-tight break-words`}
                                  >
                                    {state.meta.institutionName || 'Examination Hall Management'}
                                  </div>
                                  <div
                                    className={`${
                                      isStandard ? 'text-[10px]' : 'text-[8.5px]'
                                    } truncate ${
                                      isRoyal ? 'text-blue-100' : 'text-slate-600'
                                    }`}
                                  >
                                    {state.meta.examTitle || 'Quality Education • Bright Future'}
                                  </div>
                                </div>
                              </div>
                              {/* Gold Accent Ribbon */}
                              <div className="h-1 w-full bg-gradient-to-r from-[#e5a922] via-[#f7c948] to-[#e5a922]" />
                            </div>

                            {/* Center "STUDENT ADMIT CARD" Pill */}
                            <div
                              className={`px-3 ${
                                isStandard ? 'pt-1.5 pb-0.5' : 'pt-1 pb-0'
                              } flex items-center gap-2`}
                            >
                              <div className="h-[1.5px] flex-1 bg-[#0a316e]/70" />
                              <span
                                className={`px-3 py-0.5 rounded-full font-extrabold uppercase tracking-wider ${
                                  isStandard ? 'text-[9px]' : 'text-[8px]'
                                } ${
                                  isRoyal
                                    ? 'bg-[#0a316e] text-white'
                                    : 'border border-[#0a316e] bg-slate-100 text-[#0a316e]'
                                }`}
                              >
                                Student Admit Card
                              </span>
                              <div className="h-[1.5px] flex-1 bg-[#0a316e]/70" />
                            </div>

                            {/* Card Body with Subtle Watermark */}
                            <div
                              className={`relative flex-1 px-3 ${
                                isStandard ? 'py-1.5' : 'py-1'
                              } flex flex-col justify-between gap-1`}
                            >
                              {/* Faint Center Watermark */}
                              <svg
                                viewBox="0 0 80 80"
                                className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-24 w-24 opacity-[0.06]"
                                aria-hidden="true"
                              >
                                <circle cx="40" cy="26" r="14" fill="#f59e0b" />
                                <path
                                  d="M12 42c9-4 18-2 28 5 10-7 19-9 28-5v20c-9-4-18-2-28 5-10-7-19-9-28-5V42z"
                                  fill="#0a316e"
                                />
                              </svg>

                              <div className="relative z-10 flex items-start justify-between gap-3">
                                {/* Left Details Grid */}
                                <div
                                  className={`flex-1 min-w-0 grid grid-cols-[auto_auto_1fr] gap-x-1.5 ${
                                    isStandard ? 'gap-y-1 text-[11px]' : 'gap-y-0.5 text-[9.5px]'
                                  } items-baseline`}
                                >
                                  <span className="font-bold text-[#0a316e] whitespace-nowrap">Name</span>
                                  <span className="font-bold text-[#0a316e]">:</span>
                                  <span className="font-extrabold text-slate-900 break-words leading-tight">
                                    {student.name}
                                  </span>

                                  <span className="font-bold text-[#0a316e]">Class</span>
                                  <span className="font-bold text-[#0a316e]">:</span>
                                  <span className="font-semibold text-slate-900">
                                    {student.className}
                                  </span>

                                  <span className="font-bold text-[#0a316e]">Section</span>
                                  <span className="font-bold text-[#0a316e]">:</span>
                                  <span className="font-semibold text-slate-900">
                                    {student.section || '—'}
                                  </span>

                                  <span className="font-bold text-[#0a316e]">Roll No.</span>
                                  <span className="font-bold text-[#0a316e]">:</span>
                                  <span className="font-mono font-extrabold text-slate-900">
                                    {student.rollNumber}
                                  </span>

                                  <span className="font-bold text-[#0a316e]">Symbol No.</span>
                                  <span className="font-bold text-[#0a316e]">:</span>
                                  <span className="font-mono font-semibold text-slate-900">
                                    {student.symbolNumber || '—'}
                                  </span>

                                  <span className="font-bold text-[#0a316e]">Exam Hall</span>
                                  <span className="font-bold text-[#0a316e]">:</span>
                                  <span className="font-extrabold text-[#0a316e]">
                                    {room
                                      ? `${room.block} • ${room.roomNumber} (${benchSeat})`
                                      : 'Unassigned'}
                                  </span>

                                  <span className="font-bold text-[#0a316e]">Exam Start</span>
                                  <span className="font-bold text-[#0a316e]">:</span>
                                  <span className="font-semibold text-slate-900">
                                    {effectiveExamStart}
                                    {state.meta.shiftTime ? ` • ${state.meta.shiftTime}` : ''}
                                  </span>

                                  <span className="font-bold text-[#0a316e]">Exam End</span>
                                  <span className="font-bold text-[#0a316e]">:</span>
                                  <span className="font-semibold text-slate-900">
                                    {effectiveExamEnd}
                                  </span>

                                  {state.meta.academicYear && (
                                    <>
                                      <span className="font-bold text-[#0a316e]">Academic Year</span>
                                      <span className="font-bold text-[#0a316e]">:</span>
                                      <span className="font-semibold text-slate-900">
                                        {state.meta.academicYear}
                                      </span>
                                    </>
                                  )}
                                </div>

                                {/* Right Photo / Seal Box */}
                                {showPhotoSealBox && (
                                  <div
                                    className={`shrink-0 border-2 border-[#0a316e] rounded-lg bg-sky-50/70 flex flex-col items-center justify-center text-center text-[7.5px] font-semibold uppercase text-[#0a316e]/70 p-1 ${
                                      isStandard ? 'w-16 h-20' : 'w-12 h-15'
                                    }`}
                                  >
                                    <span>Photo /</span>
                                    <span>Seal</span>
                                  </div>
                                )}
                              </div>

                              {/* Optional Instructions in 4-per-page Standard Mode */}
                              {isStandard && state.meta.subjectOrNotes && (
                                <div className="relative z-10 rounded border border-[#0a316e]/25 bg-slate-50 px-2 py-1 text-[9px] text-slate-700">
                                  <strong className="text-[#0a316e]">Note:</strong>{' '}
                                  {state.meta.subjectOrNotes}
                                </div>
                              )}

                              {/* Bottom Row: Barcode (Left) + Class Teacher & Principal Signatures (Right) */}
                              <div className="relative z-10 flex items-end justify-between gap-2 pt-0.5">
                                <div className="flex items-end gap-[1.5px] h-4 shrink-0" aria-hidden="true">
                                  {barPattern.slice(0, 20).map((w, idx) => (
                                    <span
                                      key={idx}
                                      className="bg-slate-900 inline-block h-full"
                                      style={{ width: `${w}px` }}
                                    />
                                  ))}
                                </div>

                                <div className="flex items-end gap-3 shrink-0">
                                  <div className="text-center">
                                    <div
                                      className={`border-t border-[#0a316e] pt-0.5 font-bold text-[#0a316e] ${
                                        isStandard ? 'w-22 text-[9px]' : 'w-20 text-[8px]'
                                      }`}
                                    >
                                      Class Teacher
                                    </div>
                                  </div>
                                  <div className="text-center">
                                    <div
                                      className={`border-t border-[#0a316e] pt-0.5 font-bold text-[#0a316e] ${
                                        isStandard ? 'w-20 text-[9px]' : 'w-16 text-[8px]'
                                      }`}
                                    >
                                      Principal
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Bottom Curved Navy & Gold Footer */}
                            <div>
                              <div className="h-[3px] w-full bg-gradient-to-r from-[#e5a922] via-[#f7c948] to-[#e5a922]" />
                              <div
                                className={`px-3 py-1 text-center italic ${
                                  isStandard ? 'text-[10px]' : 'text-[8.5px]'
                                } ${
                                  isRoyal
                                    ? 'bg-[#0a316e] text-white'
                                    : 'bg-slate-100 text-[#0a316e]'
                                }`}
                              >
                                Education Today... A Better Tomorrow...
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })
          )}
        </div>
      ) : (
      <div className="space-y-8 print:space-y-0">
        {(printMode === 'visual_map' ? roomsWithStudents : roomsToPrint).map((room, roomIdx) => {
          if (printMode === 'visual_map') {
            return (
              <div
                key={room.id}
                className={`bg-white text-black border rounded-xl p-6 sm:p-8 shadow-sm print:shadow-none print:border-0 print:rounded-none print:p-0 ${
                  roomIdx < roomsWithStudents.length - 1 ? 'print:break-after-page' : ''
                }`}
              >
                <RoomChart
                  room={room}
                  benches={buildBenches(room, state.assignments)}
                  studentMap={studentMap}
                  allClasses={allClasses}
                  meta={state.meta}
                  alwaysShowHeader
                />
              </div>
            );
          }

          const { rows, classCounts } = getRoomRows(room);
          if (rows.length === 0) return null;
          const roomGuard = guardByRoomForDate.get(room.id);

          return (
            <section
              key={room.id}
              className={`bg-white text-black border rounded-xl p-6 sm:p-8 shadow-sm print:shadow-none print:border-0 print:rounded-none print:p-0 ${
                roomIdx < roomsToPrint.length - 1 ? 'print:break-after-page' : ''
              }`}
            >
              {/* Header */}
              <div className="border-b-2 border-black pb-3 mb-4 text-center">
                <h2 className="text-lg font-bold uppercase tracking-wide">
                  {state.meta.institutionName || 'Examination Hall Management'}
                </h2>
                <p className="text-sm font-semibold mt-0.5">
                  {state.meta.examTitle || 'Examination'}
                  {state.meta.academicYear ? ` (${state.meta.academicYear})` : ''}
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs">
                  <span>
                    <strong>Block / Room:</strong> {room.block} — {room.roomNumber} ({room.floor})
                  </span>
                  {(state.meta.examDateBS || state.meta.examDateAD) && (
                    <span>
                      <strong>Date:</strong> {state.meta.examDateBS || state.meta.examDateAD}
                      {state.meta.examDateBS && state.meta.examDateAD
                        ? ` (${state.meta.examDateAD})`
                        : ''}
                    </span>
                  )}
                  {state.meta.shiftTime && (
                    <span>
                      <strong>Time:</strong> {state.meta.shiftTime}
                    </span>
                  )}
                  {roomGuard?.primaryName && (
                    <span>
                      <strong>Invigilator:</strong> {roomGuard.primaryName}
                      {roomGuard.assistantName ? ` (${roomGuard.assistantName})` : ''}
                    </span>
                  )}
                </div>
              </div>

              {/* Sub-header */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs">
                <div className="font-bold uppercase tracking-wider bg-neutral-100 px-2.5 py-1 border border-neutral-300 rounded">
                  {printMode === 'attendance'
                    ? 'Exam Hall Attendance & Answer Sheet Record'
                    : 'Exam Hall Door Seating Chart'}
                </div>
                <div className="flex flex-wrap gap-2">
                  <span>
                    <strong>Total Seated:</strong> {rows.length}
                  </span>
                  {classCounts.map(([cls, cnt]) => (
                    <span key={cls} className="border border-neutral-300 px-1.5 py-0.5 rounded">
                      {cls}: {cnt}
                    </span>
                  ))}
                </div>
              </div>

              {printMode === 'attendance' ? (
                <>
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-neutral-100">
                        {COLUMN_OPTIONS.filter((col) => visibleColumns[col.key]).map((col) => (
                          <th
                            key={col.key}
                            className={`border border-black px-2 py-1.5 ${col.headClassName}`}
                          >
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(({ assignment, student }, i) => (
                        <tr key={assignment.id}>
                          {COLUMN_OPTIONS.filter((col) => visibleColumns[col.key]).map((col) => {
                            switch (col.key) {
                              case 'sn':
                                return (
                                  <td
                                    key={col.key}
                                    className="border border-black px-2 py-2 text-center"
                                  >
                                    {i + 1}
                                  </td>
                                );
                              case 'bench':
                                return (
                                  <td
                                    key={col.key}
                                    className="border border-black px-2 py-2 text-center font-mono"
                                  >
                                    {formatBenchSeatLabel(
                                      assignment.benchIndex,
                                      assignment.seatIndex,
                                      room.seatsPerBench
                                    )}
                                  </td>
                                );
                              case 'symbol':
                                return (
                                  <td
                                    key={col.key}
                                    className="border border-black px-2 py-2 font-mono text-xs"
                                  >
                                    {student!.symbolNumber || '—'}
                                  </td>
                                );
                              case 'roll':
                                return (
                                  <td
                                    key={col.key}
                                    className="border border-black px-2 py-2 font-mono font-bold"
                                  >
                                    {student!.rollNumber}
                                  </td>
                                );
                              case 'name':
                                return (
                                  <td
                                    key={col.key}
                                    className="border border-black px-2 py-2 font-medium"
                                  >
                                    {student!.name}
                                  </td>
                                );
                              case 'class':
                                return (
                                  <td key={col.key} className="border border-black px-2 py-2">
                                    {student!.className}
                                    {!visibleColumns.section && student!.section
                                      ? ` (${student!.section})`
                                      : ''}
                                  </td>
                                );
                              case 'section':
                                return (
                                  <td
                                    key={col.key}
                                    className="border border-black px-2 py-2 text-center"
                                  >
                                    {student!.section || '—'}
                                  </td>
                                );
                              case 'answerSheet':
                                return (
                                  <td
                                    key={col.key}
                                    className="border border-black px-2 py-2"
                                  ></td>
                                );
                              case 'signature':
                                return (
                                  <td
                                    key={col.key}
                                    className="border border-black px-2 py-2"
                                  ></td>
                                );
                              default:
                                return null;
                            }
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {/* Class-wise total for this room */}
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs border-t border-neutral-300 pt-2">
                    <span className="font-bold uppercase tracking-wider">
                      Class-wise Total:
                    </span>
                    {classCounts.length === 0 ? (
                      <span className="text-neutral-500">No students</span>
                    ) : (
                      classCounts.map(([cls, cnt]) => (
                        <span
                          key={cls}
                          className="border border-neutral-400 px-1.5 py-0.5 rounded"
                        >
                          {cls}: <strong>{cnt}</strong>
                        </span>
                      ))
                    )}
                    <span className="ml-auto">
                      <strong>Room Total:</strong> {rows.length}
                    </span>
                  </div>

                  {/* Invigilator Footer */}
                  <div className="mt-8 pt-4 grid grid-cols-3 gap-6 text-xs">
                    <div>
                      <p>Present: __________</p>
                      <p className="mt-2">Absent: __________</p>
                    </div>
                    <div className="text-center pt-6 border-t border-black mt-4">
                      {roomGuard?.primaryName
                        ? `Invigilator: ${roomGuard.primaryName}`
                        : 'Invigilator Signature'}
                    </div>
                    <div className="text-center pt-6 border-t border-black mt-4">
                      Exam Superintendent
                    </div>
                  </div>
                </>
              ) : (
                /* Door Chart Mode */
                <div className="space-y-4">
                  <div
                    className="grid gap-2.5"
                    style={{
                      gridTemplateColumns: `repeat(${Math.max(1, room.columns)}, minmax(0, 1fr))`,
                    }}
                  >
                    {Array.from({ length: room.benches }, (_, idx) => idx + 1).map((benchNo) => {
                      const benchSeats = rows.filter(
                        (r) => r.assignment.benchIndex === benchNo
                      );
                      return (
                        <div
                          key={benchNo}
                          className="border border-black rounded p-2 text-xs break-inside-avoid"
                        >
                          <div className="font-bold border-b border-neutral-400 pb-1 mb-1.5 text-center bg-neutral-100">
                            Bench {benchNo}
                          </div>
                          {benchSeats.length === 0 ? (
                            <div className="text-center text-neutral-400 italic py-2">
                              Empty
                            </div>
                          ) : (
                            <div className="space-y-1">
                              {benchSeats.map(({ assignment, student }) => (
                                <div
                                  key={assignment.id}
                                  className="flex items-center justify-between gap-1 border-b border-dotted border-neutral-300 last:border-0 pb-0.5"
                                >
                                  <span className="font-mono font-bold">
                                    {getSeatPositionName(
                                      assignment.seatIndex,
                                      room.seatsPerBench
                                    )}
                                    : {student!.rollNumber}
                                  </span>
                                  <span className="truncate text-[11px]">
                                    {student!.className}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {state.meta.subjectOrNotes && (
                    <p className="text-xs border-t border-neutral-300 pt-2 italic">
                      <strong>Note:</strong> {state.meta.subjectOrNotes}
                    </p>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
      )}
    </div>
  );
}
