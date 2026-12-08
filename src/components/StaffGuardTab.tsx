'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardPaste,
  Download,
  LayoutGrid,
  Plus,
  Printer,
  ShieldCheck,
  Sparkles,
  TableProperties,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  ExamMeta,
  ExamScheduleDay,
  ExamShift,
  GuardAssignment,
  Room,
  SeatAssignment,
  StaffMember,
  Student,
} from '@/types/exam';
import {
  downloadSampleExamDaysCsv,
  downloadSampleStaffCsv,
  generateGuardRoster,
  getRoomSubjectsForDay,
  hasSubjectConflict,
  importExamDaysFromFile,
  importStaffFromFile,
  parsePastedStaff,
  sortExamDays,
  validateGuardChange,
} from '@/lib/guardEngine';
import { getRoomCapacity, sortRoomsDeterministically } from '@/lib/seatingEngine';
import { convertAdToBs, convertBsToAd, normalizeAdDate } from '@/lib/nepaliDate';
import { toast } from 'sonner';

interface StaffGuardTabProps {
  meta: ExamMeta;
  rooms: Room[];
  students?: Student[];
  seatAssignments: SeatAssignment[];
  staff: StaffMember[];
  examDays: ExamScheduleDay[];
  guardAssignments: GuardAssignment[];
  guardsPerRoom: 1 | 2;
  onSaveStaff: (staff: StaffMember[]) => void;
  onSaveExamDays: (days: ExamScheduleDay[]) => void;
  onSaveGuardAssignments: (assignments: GuardAssignment[]) => void;
  onChangeGuardsPerRoom: (count: 1 | 2) => void;
}

export function StaffGuardTab({
  meta,
  rooms,
  students = [],
  seatAssignments,
  staff = [],
  examDays = [],
  guardAssignments = [],
  guardsPerRoom = 1,
  onSaveStaff,
  onSaveExamDays,
  onSaveGuardAssignments,
  onChangeGuardsPerRoom,
}: StaffGuardTabProps) {
  // Staff quick-add & CSV import state
  const staffFileRef = useRef<HTMLInputElement | null>(null);
  const [staffName, setStaffName] = useState('');
  const [staffDesignation, setStaffDesignation] = useState('');
  const [staffSubjects, setStaffSubjects] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');

  // Exam day quick-add, CSV import & class-wise routine modal
  const dayFileRef = useRef<HTMLInputElement | null>(null);
  const initialAd = meta.examDateAD || new Date().toISOString().slice(0, 10);
  const [dayDateAD, setDayDateAD] = useState(initialAd);
  const [dayDateBS, setDayDateBS] = useState(() => convertAdToBs(initialAd));
  const [dayShift, setDayShift] = useState<ExamShift>('Morning');
  const [daySubject, setDaySubject] = useState('');
  const [routineDayId, setRoutineDayId] = useState<string | null>(null);
  const [routineDraft, setRoutineDraft] = useState<Record<string, string>>({});

  // Roster view state
  const [viewMode, setViewMode] = useState<'matrix' | 'day_table'>('matrix');
  const [selectedDayId, setSelectedDayId] = useState<string>(examDays?.[0]?.id ?? '');
  const [avoidSubjectTeacher, setAvoidSubjectTeacher] = useState(true);
  const [shortageWarnings, setShortageWarnings] = useState<string[]>([]);

  const activeRooms = useMemo(
    () => sortRoomsDeterministically(rooms.filter((r) => r.isActive)),
    [rooms]
  );
  const sortedDays = useMemo(() => sortExamDays(examDays), [examDays]);
  const activeStaff = useMemo(() => staff.filter((s) => s.isActive), [staff]);
  const staffMap = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);

  const allClasses = useMemo(() => {
    const fromStudents = students.map((s) => s.className.trim()).filter(Boolean);
    const fromDays = examDays.flatMap((d) => Object.keys(d.classSubjects ?? {}));
    return Array.from(new Set([...fromStudents, ...fromDays])).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true })
    );
  }, [students, examDays]);

  const roomClassesMap = useMemo(() => {
    const studentClassMap = new Map(students.map((s) => [s.id, s.className]));
    const map = new Map<string, Set<string>>();
    for (const a of seatAssignments) {
      if (!a.studentId) continue;
      const cls = studentClassMap.get(a.studentId);
      if (!cls) continue;
      const set = map.get(a.roomId) ?? new Set<string>();
      set.add(cls);
      map.set(a.roomId, set);
    }
    return map;
  }, [students, seatAssignments]);

  const currentDay = useMemo(
    () => sortedDays.find((d) => d.id === selectedDayId) ?? sortedDays[0] ?? null,
    [sortedDays, selectedDayId]
  );

  // Total duty counts per staff member
  const dutyCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of guardAssignments) {
      if (a.primaryStaffId) {
        counts.set(a.primaryStaffId, (counts.get(a.primaryStaffId) ?? 0) + 1);
      }
      if (a.assistantStaffId) {
        counts.set(a.assistantStaffId, (counts.get(a.assistantStaffId) ?? 0) + 1);
      }
    }
    return counts;
  }, [guardAssignments]);

  const repeatWarningCount = useMemo(
    () =>
      guardAssignments.filter((a) => {
        if (a.isRoomRepeatWarning) return true;
        const pVal = a.primaryStaffId
          ? validateGuardChange(guardAssignments, a.id, a.primaryStaffId, 'primary')
          : null;
        const aVal = a.assistantStaffId
          ? validateGuardChange(guardAssignments, a.id, a.assistantStaffId, 'assistant')
          : null;
        return Boolean(
          pVal?.roomRepeatConflict ||
            pVal?.sameDayConflict ||
            aVal?.roomRepeatConflict ||
            aVal?.sameDayConflict
        );
      }).length,
    [guardAssignments]
  );

  const handleAddStaff = (e: React.FormEvent) => {
    e.preventDefault();
    const n = staffName.trim();
    if (!n) {
      toast.error('Staff Full Name is required.');
      return;
    }
    const newMember: StaffMember = {
      id: `staff-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: n,
      ...(staffDesignation.trim() ? { designation: staffDesignation.trim() } : {}),
      ...(staffSubjects.trim() ? { subjects: staffSubjects.trim() } : {}),
      ...(staffPhone.trim() ? { phone: staffPhone.trim() } : {}),
      isActive: true,
    };
    onSaveStaff([...staff, newMember]);
    setStaffName('');
    setStaffDesignation('');
    setStaffSubjects('');
    setStaffPhone('');
    toast.success(`Added ${n} to staff roster.`);
  };

  const handleStaffFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await importStaffFromFile(file);
      const existingNames = new Set(staff.map((s) => s.name.trim().toLowerCase()));
      const uniqueNew = parsed.filter((s) => {
        const key = s.name.trim().toLowerCase();
        if (existingNames.has(key)) return false;
        existingNames.add(key);
        return true;
      });
      const dupCount = parsed.length - uniqueNew.length;
      onSaveStaff([...staff, ...uniqueNew]);
      toast.success(
        `Imported ${uniqueNew.length} staff from ${file.name}${
          dupCount > 0 ? ` (${dupCount} duplicates skipped)` : ''
        }.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to import staff CSV/Excel.');
    } finally {
      if (staffFileRef.current) staffFileRef.current.value = '';
    }
  };

  const handleExamDayFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await importExamDaysFromFile(file);
      onSaveExamDays([...examDays, ...parsed]);
      if (parsed[0] && !selectedDayId) setSelectedDayId(parsed[0].id);
      toast.success(`Imported ${parsed.length} exam day(s) from ${file.name}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to import exam days CSV/Excel.');
    } finally {
      if (dayFileRef.current) dayFileRef.current.value = '';
    }
  };

  const handleBulkPasteStaff = () => {
    if (!pasteText.trim()) {
      toast.error('Please paste staff rows first.');
      return;
    }
    const { staff: parsed, skipped } = parsePastedStaff(pasteText);
    if (parsed.length === 0) {
      toast.error('No valid staff rows found. Format: Name, Designation, Phone');
      return;
    }
    onSaveStaff([...staff, ...parsed]);
    setPasteText('');
    setPasteOpen(false);
    toast.success(
      `Added ${parsed.length} staff member(s)${skipped ? ` (${skipped} skipped)` : ''}.`
    );
  };

  const toggleStaffActive = (id: string) => {
    onSaveStaff(
      staff.map((s) => (s.id === id ? { ...s, isActive: !s.isActive } : s))
    );
  };

  const deleteStaff = (id: string) => {
    onSaveStaff(staff.filter((s) => s.id !== id));
  };

  const handleAddExamDay = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dayDateAD.trim()) {
      toast.error('Exam Date (AD) is required.');
      return;
    }
    const newDay: ExamScheduleDay = {
      id: `day-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      dateAD: dayDateAD.trim(),
      ...(dayDateBS.trim() ? { dateBS: dayDateBS.trim() } : {}),
      shift: dayShift,
      ...(daySubject.trim() ? { subject: daySubject.trim() } : {}),
    };
    onSaveExamDays([...examDays, newDay]);
    setSelectedDayId(newDay.id);
    setDaySubject('');
    toast.success(`Added ${dayDateAD} (${dayShift}).`);
  };

  const deleteExamDay = (id: string) => {
    onSaveExamDays(examDays.filter((d) => d.id !== id));
    onSaveGuardAssignments(guardAssignments.filter((a) => a.scheduleDayId !== id));
  };

  const handleAutoGenerate = () => {
    if (activeRooms.length === 0) {
      toast.error('No active rooms configured.');
      return;
    }
    if (sortedDays.length === 0) {
      toast.error('Add at least one Exam Day / Shift first.');
      return;
    }
    if (activeStaff.length === 0) {
      toast.error('No active staff available.');
      return;
    }

    const res = generateGuardRoster(rooms, staff, examDays, guardsPerRoom, {
      seatAssignments,
      students,
      avoidSubjectTeacher,
    });
    onSaveGuardAssignments(res.assignments);
    setShortageWarnings(res.shortageWarnings);

    if (res.shortageWarnings.length > 0) {
      toast.warning(
        `Generated guard roster with staff shortages on ${res.shortageWarnings.length} day(s).`
      );
    } else if (res.repeatWarningCount > 0) {
      toast.warning(
        `Roster generated with ${res.repeatWarningCount} unavoidable room repeat warning(s).`
      );
    } else {
      toast.success(
        `Generated ${res.assignments.length} guard assignments with 0 same-room repeats!`
      );
    }
  };

  const handleManualStaffChange = (
    assignmentId: string,
    role: 'primary' | 'assistant',
    newStaffId: string
  ) => {
    const cleanId = newStaffId === '__NONE__' ? '' : newStaffId;
    const updated = guardAssignments.map((a) => {
      if (a.id !== assignmentId) return a;
      const next: GuardAssignment = {
        ...a,
        ...(role === 'primary'
          ? { primaryStaffId: cleanId }
          : { assistantStaffId: cleanId }),
      };
      delete next.isRoomRepeatWarning;
      return next;
    });

    onSaveGuardAssignments(updated);

    if (cleanId) {
      const validation = validateGuardChange(updated, assignmentId, cleanId, role);
      if (validation.warnings.length > 0) {
        toast.warning(validation.warnings.join(' • '));
      }
    }
  };

  const openRoutineModal = (day: ExamScheduleDay) => {
    setRoutineDayId(day.id);
    setRoutineDraft({ ...(day.classSubjects ?? {}) });
  };

  const handleSaveRoutine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!routineDayId) return;
    const cleaned: Record<string, string> = {};
    for (const [cls, sub] of Object.entries(routineDraft)) {
      if (sub.trim()) cleaned[cls] = sub.trim();
    }
    onSaveExamDays(
      examDays.map((d) =>
        d.id === routineDayId ? { ...d, classSubjects: cleaned } : d
      )
    );
    setRoutineDayId(null);
    toast.success('Updated class-wise exam subjects.');
  };

  const getRoomSeatedCount = (roomId: string) =>
    seatAssignments.filter((a) => a.roomId === roomId && a.studentId !== null).length;

  return (
    <div className="space-y-6">
      {/* Top Setup Grid: Staff Roster + Exam Days */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 print:hidden">
        {/* 1. Staff Roster Management */}
        <Card>
          <CardHeader className="pb-3 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <UserCheck className="h-4 w-4 text-primary" />
                Staff Roster ({activeStaff.length}/{staff.length} Active)
              </CardTitle>
              <CardDescription>
                Add invigilators or toggle Active / On-Leave status.
              </CardDescription>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <input
                ref={staffFileRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                className="hidden"
                onChange={handleStaffFileImport}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => staffFileRef.current?.click()}
              >
                <Upload className="h-3.5 w-3.5 mr-1" />
                Import CSV
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  downloadSampleStaffCsv();
                  toast.success('Sample staff CSV downloaded.');
                }}
                title="Download sample staff CSV format"
              >
                <Download className="h-3.5 w-3.5 mr-1" />
                Sample
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPasteOpen(true)}
              >
                <ClipboardPaste className="h-3.5 w-3.5 mr-1" />
                Paste
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <form onSubmit={handleAddStaff} className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
              <div className="sm:col-span-2 space-y-1">
                <Label htmlFor="staff-name" className="text-xs">Full Name *</Label>
                <Input
                  id="staff-name"
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="e.g. Ramesh Adhikari"
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="staff-subjects" className="text-xs">Subjects</Label>
                <Input
                  id="staff-subjects"
                  value={staffSubjects}
                  onChange={(e) => setStaffSubjects(e.target.value)}
                  placeholder="Math, Science"
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="staff-desig" className="text-xs">Designation</Label>
                <Input
                  id="staff-desig"
                  value={staffDesignation}
                  onChange={(e) => setStaffDesignation(e.target.value)}
                  placeholder="Teacher"
                  className="h-8 text-xs"
                />
              </div>
              <div className="flex gap-1.5">
                <div className="flex-1 space-y-1">
                  <Label htmlFor="staff-phone" className="text-xs">Phone</Label>
                  <Input
                    id="staff-phone"
                    value={staffPhone}
                    onChange={(e) => setStaffPhone(e.target.value)}
                    placeholder="9841..."
                    className="h-8 text-xs"
                  />
                </div>
                <Button type="submit" size="sm" className="h-8 self-end">
                  <UserPlus className="h-3.5 w-3.5" />
                </Button>
              </div>
            </form>

            <div className="rounded-md border max-h-[240px] overflow-auto">
              {staff.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  No staff added yet.
                </div>
              ) : (
                <Table>
                  <TableHeader className="sticky top-0 bg-card z-10">
                    <TableRow>
                      <TableHead className="text-xs">Name</TableHead>
                      <TableHead className="text-xs">Status</TableHead>
                      <TableHead className="text-xs text-right">Duties</TableHead>
                      <TableHead className="text-xs text-right w-10"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {staff.map((s) => (
                      <TableRow key={s.id} className={!s.isActive ? 'opacity-55' : ''}>
                        <TableCell className="py-1.5">
                          <div className="text-xs font-medium">{s.name}</div>
                          {(s.designation || s.phone) && (
                            <div className="text-[11px] text-muted-foreground">
                              {[s.designation, s.phone].filter(Boolean).join(' • ')}
                            </div>
                          )}
                          {s.subjects && (
                            <div className="text-[10px] text-primary font-medium mt-0.5">
                              Sub: {s.subjects}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="py-1.5">
                          <button
                            type="button"
                            onClick={() => toggleStaffActive(s.id)}
                            className="cursor-pointer"
                            title="Click to toggle Active / On-Leave"
                          >
                            <Badge variant={s.isActive ? 'default' : 'secondary'} className="text-[10px]">
                              {s.isActive ? 'Active' : 'On Leave'}
                            </Badge>
                          </button>
                        </TableCell>
                        <TableCell className="py-1.5 text-right">
                          <Badge variant="outline" className="text-[10px] font-mono">
                            {dutyCounts.get(s.id) ?? 0}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-1.5 text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-destructive hover:text-destructive"
                            onClick={() => deleteStaff(s.id)}
                            title="Remove Staff"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
          </CardContent>
        </Card>

        {/* 2. Exam Days / Shifts Setup */}
        <Card>
          <CardHeader className="pb-3 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarDays className="h-4 w-4 text-primary" />
                Exam Days &amp; Shifts ({sortedDays.length})
              </CardTitle>
              <CardDescription>
                Schedule exam dates and shifts for rotation across rooms.
              </CardDescription>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <input
                ref={dayFileRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                className="hidden"
                onChange={handleExamDayFileImport}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => dayFileRef.current?.click()}
              >
                <Upload className="h-3.5 w-3.5 mr-1" />
                Import CSV
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  downloadSampleExamDaysCsv();
                  toast.success('Sample exam days CSV downloaded.');
                }}
                title="Download sample exam days CSV format"
              >
                <Download className="h-3.5 w-3.5 mr-1" />
                Sample
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <form onSubmit={handleAddExamDay} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
              <div className="space-y-1">
                <Label htmlFor="day-bs" className="text-xs">Date (BS) *</Label>
                <Input
                  id="day-bs"
                  value={dayDateBS}
                  onChange={(e) => {
                    const bs = e.target.value;
                    setDayDateBS(bs);
                    const ad = convertBsToAd(bs);
                    if (ad) setDayDateAD(ad);
                  }}
                  placeholder="2083-08-20 BS"
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="day-ad" className="text-xs">Date (AD)</Label>
                <Input
                  id="day-ad"
                  type="date"
                  value={dayDateAD}
                  onChange={(e) => {
                    const ad = e.target.value;
                    setDayDateAD(ad);
                    const bs = convertAdToBs(ad);
                    if (bs) setDayDateBS(bs);
                  }}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Shift</Label>
                <Select
                  value={dayShift}
                  onValueChange={(v) => {
                    if (v) setDayShift(v as ExamShift);
                  }}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Morning">Morning</SelectItem>
                    <SelectItem value="Day">Day</SelectItem>
                    <SelectItem value="Afternoon">Afternoon</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex gap-1.5">
                <div className="flex-1 space-y-1">
                  <Label htmlFor="day-subj" className="text-xs">Subject</Label>
                  <Input
                    id="day-subj"
                    value={daySubject}
                    onChange={(e) => setDaySubject(e.target.value)}
                    placeholder="Math"
                    className="h-8 text-xs"
                  />
                </div>
                <Button type="submit" size="sm" className="h-8 self-end">
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
            </form>

            <div className="rounded-md border max-h-[240px] overflow-auto">
              {sortedDays.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  No exam days scheduled yet.
                </div>
              ) : (
                <Table>
                  <TableHeader className="sticky top-0 bg-card z-10">
                    <TableRow>
                      <TableHead className="text-xs">Date</TableHead>
                      <TableHead className="text-xs">Shift</TableHead>
                      <TableHead className="text-xs">Subject</TableHead>
                      <TableHead className="text-xs text-right w-10"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedDays.map((d) => {
                      const classSubEntries = Object.entries(d.classSubjects ?? {});
                      const displayAd = normalizeAdDate(d.dateAD);
                      const displayBs = d.dateBS || convertAdToBs(displayAd);
                      return (
                        <TableRow key={d.id}>
                          <TableCell className="py-1.5 text-xs font-medium whitespace-nowrap">
                            <div>{displayBs || displayAd}</div>
                            {displayBs && displayAd && (
                              <div className="text-[11px] text-muted-foreground">{displayAd} AD</div>
                            )}
                          </TableCell>
                          <TableCell className="py-1.5">
                            <Badge variant="secondary" className="text-[10px]">
                              {d.shift}
                            </Badge>
                          </TableCell>
                          <TableCell className="py-1.5 text-xs text-muted-foreground">
                            {classSubEntries.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {classSubEntries.slice(0, 4).map(([cls, sub]) => (
                                  <Badge key={cls} variant="outline" className="text-[10px]">
                                    {cls}: {sub}
                                  </Badge>
                                ))}
                                {classSubEntries.length > 4 && (
                                  <span className="text-[10px] text-muted-foreground">
                                    +{classSubEntries.length - 4} more
                                  </span>
                                )}
                              </div>
                            ) : (
                              d.subject || '—'
                            )}
                          </TableCell>
                          <TableCell className="py-1.5 text-right whitespace-nowrap">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => openRoutineModal(d)}
                              title="Set Class-Wise Subjects for this day"
                            >
                              <BookOpen className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive hover:text-destructive"
                              onClick={() => deleteExamDay(d.id)}
                              title="Delete Exam Day"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 3. Auto-Generate Controls & Alerts */}
      <Card className="print:hidden">
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4 text-primary" />
                Invigilator Auto-Rotation Controls
              </CardTitle>
              <CardDescription>
                Guarantees zero double-booking per shift, balanced duty counts, and no same-room repeats across exam days.
              </CardDescription>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={avoidSubjectTeacher}
                    onChange={(e) => setAvoidSubjectTeacher(e.target.checked)}
                    className="rounded border-input"
                  />
                  Avoid own-subject teacher
                </label>

                <Select
                  value={String(guardsPerRoom)}
                  onValueChange={(v) => {
                    if (v) onChangeGuardsPerRoom(v === '2' ? 2 : 1);
                  }}
                >
                  <SelectTrigger className="w-full h-9 text-xs sm:w-[235px]">
                    <SelectValue>
                      {guardsPerRoom === 2
                        ? '2 Guards — Primary + Assistant'
                        : '1 Guard — Primary only'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 Guard — Primary only</SelectItem>
                    <SelectItem value="2">2 Guards — Primary + Assistant</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" onClick={handleAutoGenerate}>
                  <Sparkles className="h-4 w-4 mr-1.5" />
                  Auto-Assign Guard Duty (No Same-Room Repeat)
                </Button>

                {guardAssignments.length > 0 && (
                  <Button variant="outline" size="sm" onClick={() => window.print()}>
                    <Printer className="h-4 w-4 mr-1.5" />
                    Print Duty Roster
                  </Button>
                )}
              </div>
            </div>
          </div>
        </CardHeader>

        {(shortageWarnings.length > 0 || repeatWarningCount > 0 || guardAssignments.length > 0) && (
          <CardContent className="pt-0 space-y-2">
            {shortageWarnings.length > 0 && (
              <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Staff Shortage:</strong> {shortageWarnings.join(' | ')}
                </div>
              </div>
            )}

            {repeatWarningCount > 0 ? (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                <span>
                  <strong>{repeatWarningCount} Slot Warning(s):</strong> Highlighted in amber (unavoidable same-room repeat or manual conflict).
                </span>
              </div>
            ) : (
              guardAssignments.length > 0 &&
              shortageWarnings.length === 0 && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-xs text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>
                    All {guardAssignments.length} room-day slots assigned cleanly with zero same-room repeats and balanced workload!
                  </span>
                </div>
              )
            )}
          </CardContent>
        )}
      </Card>

      {/* 4. Duty Roster View (Matrix View vs Day-Wise Table View) */}
      <Card className="print:border-0 print:shadow-none">
        <CardHeader className="pb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between print:hidden">
          <div>
            <CardTitle className="text-base">Duty Roster Schedule</CardTitle>
            <CardDescription>
              Switch between Matrix View (inline manual overrides) and Day-Wise Print Table.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border p-0.5 bg-muted/50">
              <Button
                type="button"
                variant={viewMode === 'matrix' ? 'default' : 'ghost'}
                size="sm"
                className="h-8 text-xs"
                onClick={() => setViewMode('matrix')}
              >
                <LayoutGrid className="h-3.5 w-3.5 mr-1.5" />
                Matrix View
              </Button>
              <Button
                type="button"
                variant={viewMode === 'day_table' ? 'default' : 'ghost'}
                size="sm"
                className="h-8 text-xs"
                onClick={() => setViewMode('day_table')}
              >
                <TableProperties className="h-3.5 w-3.5 mr-1.5" />
                Day-Wise Table
              </Button>
            </div>

            {viewMode === 'day_table' && sortedDays.length > 0 && (
              <Select
                value={currentDay?.id ?? ''}
                onValueChange={(v) => {
                  if (v) setSelectedDayId(v);
                }}
              >
                <SelectTrigger className="w-[220px] h-9 text-xs">
                  <span className="flex flex-1 items-center text-left line-clamp-1">
                    {currentDay
                      ? `${currentDay.dateBS || convertAdToBs(normalizeAdDate(currentDay.dateAD)) || currentDay.dateAD} • ${currentDay.shift}${currentDay.subject ? ` (${currentDay.subject})` : ''}`
                      : 'Select Exam Day'}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  {sortedDays.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.dateBS || convertAdToBs(normalizeAdDate(d.dateAD)) || d.dateAD} • {d.shift}{' '}
                      {d.subject ? `(${d.subject})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </CardHeader>

        <CardContent className="print:p-0">
          {guardAssignments.length === 0 ? (
            <div className="py-12 text-center border rounded-lg border-dashed text-sm text-muted-foreground print:hidden">
              Click <strong>Auto-Assign Guard Duty (No Same-Room Repeat)</strong> above to generate the schedule.
            </div>
          ) : viewMode === 'matrix' ? (
            <div className="rounded-md border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[140px]">Block &amp; Room</TableHead>
                    {sortedDays.map((d) => {
                      const adStr = normalizeAdDate(d.dateAD);
                      const bsStr = d.dateBS || convertAdToBs(adStr);
                      return (
                        <TableHead key={d.id} className="min-w-[190px]">
                          <div className="text-xs font-semibold">{bsStr || adStr}</div>
                          <div className="text-[11px] font-normal text-muted-foreground">
                            {bsStr && adStr ? `${adStr} • ` : ''}
                            {d.shift} {d.subject ? `• ${d.subject}` : ''}
                          </div>
                        </TableHead>
                      );
                    })}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {activeRooms.map((room) => (
                    <TableRow key={room.id}>
                      <TableCell className="align-top">
                        <div className="font-semibold text-xs">{room.roomNumber}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {room.block} • {room.floor}
                        </div>
                      </TableCell>

                      {sortedDays.map((day) => {
                        const slot = guardAssignments.find(
                          (a) => a.roomId === room.id && a.scheduleDayId === day.id
                        );
                        if (!slot) {
                          return (
                            <TableCell key={day.id} className="text-xs text-muted-foreground">
                              —
                            </TableCell>
                          );
                        }

                        const pVal = slot.primaryStaffId
                          ? validateGuardChange(
                              guardAssignments,
                              slot.id,
                              slot.primaryStaffId,
                              'primary'
                            )
                          : null;
                        const aVal = slot.assistantStaffId
                          ? validateGuardChange(
                              guardAssignments,
                              slot.id,
                              slot.assistantStaffId,
                              'assistant'
                            )
                          : null;
                        const roomClasses = roomClassesMap.get(room.id) ?? new Set<string>();
                        const roomSubjects = getRoomSubjectsForDay(day, roomClasses);
                        const pMember = slot.primaryStaffId ? staffMap.get(slot.primaryStaffId) : undefined;
                        const aMember = slot.assistantStaffId ? staffMap.get(slot.assistantStaffId) : undefined;
                        const liveSubjectConflict =
                          avoidSubjectTeacher &&
                          (hasSubjectConflict(pMember, roomSubjects) ||
                            hasSubjectConflict(aMember, roomSubjects));

                        const cellWarnings = [
                          ...(pVal?.warnings ?? []),
                          ...(aVal?.warnings ?? []),
                          ...(liveSubjectConflict || slot.isSubjectConflictWarning
                            ? ['Teacher teaches exam subject in this room']
                            : []),
                        ];
                        const hasWarning =
                          Boolean(slot.isRoomRepeatWarning) || cellWarnings.length > 0;

                        return (
                          <TableCell
                            key={day.id}
                            className={`align-top space-y-1.5 ${
                              hasWarning ? 'bg-amber-50/80' : ''
                            }`}
                          >
                            <Select
                              value={slot.primaryStaffId || '__NONE__'}
                              onValueChange={(val) => {
                                if (val) handleManualStaffChange(slot.id, 'primary', val);
                              }}
                            >
                              <SelectTrigger className="h-7 text-xs">
                                <span
                                  className={`flex flex-1 items-center text-left line-clamp-1 ${
                                    pMember ? '' : 'text-muted-foreground'
                                  }`}
                                >
                                  {pMember
                                    ? `${pMember.name}${pMember.isActive ? '' : ' (Leave)'}`
                                    : 'Unassigned'}
                                </span>
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__NONE__">— Unassigned —</SelectItem>
                                {staff.map((s) => (
                                  <SelectItem key={s.id} value={s.id}>
                                    {s.name} {!s.isActive ? '(Leave)' : ''}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>

                            {guardsPerRoom === 2 && (
                              <Select
                                value={slot.assistantStaffId || '__NONE__'}
                                onValueChange={(val) => {
                                  if (val) handleManualStaffChange(slot.id, 'assistant', val);
                                }}
                              >
                                <SelectTrigger className="h-7 text-xs text-muted-foreground">
                                  <span className="flex flex-1 items-center text-left line-clamp-1">
                                    {aMember ? `Asst: ${aMember.name}` : 'Asst: Unassigned'}
                                  </span>
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="__NONE__">— No Assistant —</SelectItem>
                                  {staff.map((s) => (
                                    <SelectItem key={s.id} value={s.id}>
                                      Asst: {s.name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            )}

                            {hasWarning && (
                              <div
                                className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-800"
                                title={
                                  cellWarnings.join(' • ') ||
                                  'Repeated room assignment'
                                }
                              >
                                <AlertTriangle className="h-3 w-3 shrink-0" />
                                <span>
                                  {cellWarnings[0] || 'Same-room repeat'}
                                </span>
                              </div>
                            )}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            /* Day-Wise Table View (Print-Ready) */
            <div className="bg-white text-black rounded-lg border p-4 sm:p-6 print:border-0 print:p-0">
              <div className="border-b-2 border-black pb-3 mb-4 text-center">
                <h2 className="text-base font-bold uppercase">
                  {meta.institutionName || 'Examination Hall Management'}
                </h2>
                <p className="text-sm font-semibold">
                  {meta.examTitle || 'Examination'} — Invigilator Duty Roster
                </p>
                {currentDay && (
                  <p className="text-xs mt-1">
                    <strong>Date:</strong>{' '}
                    {currentDay.dateBS ||
                      convertAdToBs(normalizeAdDate(currentDay.dateAD)) ||
                      normalizeAdDate(currentDay.dateAD)}
                    {normalizeAdDate(currentDay.dateAD)
                      ? ` (${normalizeAdDate(currentDay.dateAD)})`
                      : ''}{' '}
                    &nbsp;|&nbsp; <strong>Shift:</strong> {currentDay.shift}
                    {currentDay.subject ? ` | Subject: ${currentDay.subject}` : ''}
                  </p>
                )}
              </div>

              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-neutral-100">
                    <th className="border border-black px-2 py-1.5 text-left">Block</th>
                    <th className="border border-black px-2 py-1.5 text-left">Room</th>
                    <th className="border border-black px-2 py-1.5 text-center">Cap / Students</th>
                    <th className="border border-black px-2 py-1.5 text-left">Primary Guard</th>
                    <th className="border border-black px-2 py-1.5 text-left">Assistant Guard</th>
                    <th className="border border-black px-2 py-1.5 text-left">Phone</th>
                    <th className="border border-black px-2 py-1.5 text-center w-28">Signature</th>
                  </tr>
                </thead>
                <tbody>
                  {activeRooms.map((room) => {
                    const slot = currentDay
                      ? guardAssignments.find(
                          (a) => a.roomId === room.id && a.scheduleDayId === currentDay.id
                        )
                      : undefined;
                    const primary = slot?.primaryStaffId
                      ? staffMap.get(slot.primaryStaffId)
                      : undefined;
                    const assistant = slot?.assistantStaffId
                      ? staffMap.get(slot.assistantStaffId)
                      : undefined;
                    const cap = getRoomCapacity(room);
                    const seated = getRoomSeatedCount(room.id);

                    return (
                      <tr key={room.id}>
                        <td className="border border-black px-2 py-2">{room.block}</td>
                        <td className="border border-black px-2 py-2 font-bold">
                          {room.roomNumber}
                        </td>
                        <td className="border border-black px-2 py-2 text-center font-mono">
                          {seated} / {cap}
                        </td>
                        <td className="border border-black px-2 py-2 font-medium">
                          {primary?.name || '—'}
                        </td>
                        <td className="border border-black px-2 py-2">
                          {assistant?.name || '—'}
                        </td>
                        <td className="border border-black px-2 py-2 font-mono">
                          {primary?.phone || assistant?.phone || '—'}
                        </td>
                        <td className="border border-black px-2 py-2"></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="mt-8 pt-4 flex justify-between text-xs">
                <div className="text-center pt-6 border-t border-black w-48">
                  Prepared By
                </div>
                <div className="text-center pt-6 border-t border-black w-48">
                  Exam Superintendent
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Bulk Paste Staff Dialog */}
      <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Bulk Paste Staff from Excel or CSV</DialogTitle>
            <DialogDescription>
              Paste rows in the order:{' '}
              <code className="text-xs bg-muted px-1 py-0.5 rounded">
                Name, Designation (optional), Phone (optional)
              </code>
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <div className="flex justify-end">
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0 text-xs"
                onClick={downloadSampleStaffCsv}
              >
                <Download className="h-3.5 w-3.5 mr-1" />
                Download Sample Staff CSV
              </Button>
            </div>
            <Textarea
              rows={7}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={`Ramesh Adhikari\tSenior Teacher\t9841000001\nSunita Gurung\tLecturer\t9841000002`}
              className="font-mono text-xs"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPasteOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleBulkPasteStaff}>Import Staff</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Class-Wise Subjects Routine Dialog */}
      <Dialog
        open={routineDayId !== null}
        onOpenChange={(open) => {
          if (!open) setRoutineDayId(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Class-Wise Exam Subjects</DialogTitle>
            <DialogDescription>
              Set the exam subject for each class on{' '}
              <strong>
                {sortedDays.find((d) => d.id === routineDayId)?.dateAD} (
                {sortedDays.find((d) => d.id === routineDayId)?.shift})
              </strong>
              . Teachers of these subjects will be rotated away from rooms hosting them.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveRoutine} className="space-y-3">
            {allClasses.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">
                No classes found in the Student Roster yet. Add students first.
              </p>
            ) : (
              <div className="max-h-[300px] overflow-auto space-y-2 pr-1">
                {allClasses.map((cls) => (
                  <div key={cls} className="grid grid-cols-3 items-center gap-3">
                    <Label className="text-xs font-medium">{cls}</Label>
                    <Input
                      className="col-span-2 h-8 text-xs"
                      value={routineDraft[cls] ?? ''}
                      onChange={(e) =>
                        setRoutineDraft((prev) => ({ ...prev, [cls]: e.target.value }))
                      }
                      placeholder="e.g. Math, Science, Nepali"
                    />
                  </div>
                ))}
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRoutineDayId(null)}
              >
                Cancel
              </Button>
              <Button type="submit">Save Routine</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
