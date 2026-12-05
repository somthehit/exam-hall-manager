'use client';

import React from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Download,
  LayoutGrid,
  Play,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ArrangementStrategy,
  ExamMeta,
  ExamState,
} from '@/types/exam';
import {
  countAdjacentSameClassWarnings,
  getRoomCapacity,
  getTotalCapacity,
  getUniqueBlocks,
} from '@/lib/seatingEngine';
import { exportExamWorkbook } from '@/lib/excelIO';
import { toast } from 'sonner';

interface DashboardTabProps {
  state: ExamState;
  onUpdateMeta: (meta: ExamMeta) => void;
  onRunAutoArrange: (strategy: ArrangementStrategy) => void;
  onClearAssignments: () => void;
  onNavigateTab: (tab: string) => void;
}

export function DashboardTab({
  state,
  onUpdateMeta,
  onRunAutoArrange,
  onClearAssignments,
  onNavigateTab,
}: DashboardTabProps) {
  const [strategy, setStrategy] = React.useState<ArrangementStrategy>(state.lastStrategy);

  React.useEffect(() => {
    setStrategy(state.lastStrategy);
  }, [state.lastStrategy]);

  const activeRooms = state.rooms.filter((r) => r.isActive);
  const totalCapacity = getTotalCapacity(state.rooms, true);
  const assignedCount = state.assignments.filter((a) => a.studentId !== null).length;
  const unassignedCount = Math.max(0, state.students.length - assignedCount);
  const warnings = countAdjacentSameClassWarnings(state.assignments, state.students);

  const occupancyPct =
    totalCapacity > 0 ? Math.min(100, Math.round((assignedCount / totalCapacity) * 100)) : 0;

  const blocks = React.useMemo(() => getUniqueBlocks(activeRooms), [activeRooms]);

  const blockRows = React.useMemo(() => {
    return blocks.map((block) => {
      const rooms = activeRooms.filter((r) => r.block.trim() === block);
      const roomIds = new Set(rooms.map((r) => r.id));
      const capacity = rooms.reduce((sum, r) => sum + getRoomCapacity(r), 0);
      const occupied = state.assignments.filter(
        (a) => roomIds.has(a.roomId) && a.studentId !== null
      ).length;
      const remaining = Math.max(0, capacity - occupied);
      const pct = capacity > 0 ? ((occupied / capacity) * 100).toFixed(1) : '0.0';
      return { name: block, roomCount: rooms.length, capacity, occupied, remaining, pct };
    });
  }, [blocks, activeRooms, state.assignments]);

  const totalBlockRooms = blockRows.reduce((s, b) => s + b.roomCount, 0);
  const totalBlockCap = blockRows.reduce((s, b) => s + b.capacity, 0);
  const totalBlockOcc = blockRows.reduce((s, b) => s + b.occupied, 0);
  const totalBlockRem = Math.max(0, totalBlockCap - totalBlockOcc);
  const totalBlockPct =
    totalBlockCap > 0 ? ((totalBlockOcc / totalBlockCap) * 100).toFixed(1) : '0.0';

  const classBreakdown = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of state.students) {
      counts.set(s.className, (counts.get(s.className) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) =>
      a[0].localeCompare(b[0], undefined, { numeric: true })
    );
  }, [state.students]);

  const handleMetaField = (field: keyof ExamMeta, value: string) => {
    onUpdateMeta({ ...state.meta, [field]: value });
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total Students
            </CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{state.students.length}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Across {classBreakdown.length} class{classBreakdown.length === 1 ? '' : 'es'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Active Seat Capacity
            </CardTitle>
            <Building2 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalCapacity}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {activeRooms.length} active room{activeRooms.length === 1 ? '' : 's'} ({state.rooms.length} total)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Seats Assigned
            </CardTitle>
            <LayoutGrid className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {assignedCount}
              <span className="text-sm font-normal text-muted-foreground ml-1.5">
                ({occupancyPct}%)
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {unassignedCount > 0 ? `${unassignedCount} unassigned` : 'All students seated'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Anti-Cheating Status
            </CardTitle>
            {warnings === 0 ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-amber-600" />
            )}
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {state.assignments.length === 0 ? '—' : warnings === 0 ? 'Optimal' : `${warnings} Alerts`}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {state.assignments.length === 0
                ? 'Run Auto-Arrange to assign seats'
                : warnings === 0
                ? 'No same-class bench neighbors'
                : 'Benches with same-class neighbors'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Auto-Arrange Controls & Block Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-primary" />
              Auto-Seat Arrangement Engine
            </CardTitle>
            <CardDescription>
              Deterministic seat allocation across Block A &amp; Block B. Choose a strategy and generate the seating plan.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {totalCapacity < state.students.length && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <span className="font-semibold">Capacity Shortage:</span> You have{' '}
                  {state.students.length} students but only {totalCapacity} active seats.{' '}
                  {state.students.length - totalCapacity} student(s) will remain unassigned until you add rooms or increase seats per bench.
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <div className="sm:col-span-2 space-y-1.5">
                <Label htmlFor="strategy-select">Arrangement Strategy</Label>
                <Select
                  value={strategy}
                  onValueChange={(v) => setStrategy(v as ArrangementStrategy)}
                >
                  <SelectTrigger id="strategy-select">
                    <SelectValue placeholder="Select strategy" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="interleaved">
                      Anti-Cheating Interleaved (Recommended)
                    </SelectItem>
                    <SelectItem value="block_split">
                      Block Split (Separate Classes by Block + Interleave)
                    </SelectItem>
                    <SelectItem value="sequential">
                      Sequential (By Class &amp; Roll Number)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex gap-2">
                <Button
                  className="flex-1"
                  onClick={() => onRunAutoArrange(strategy)}
                  disabled={activeRooms.length === 0 || state.students.length === 0}
                >
                  <Play className="h-4 w-4 mr-1.5" />
                  Auto-Arrange
                </Button>
                {state.assignments.length > 0 && (
                  <Button
                    variant="outline"
                    size="icon"
                    title="Clear Seat Assignments"
                    onClick={onClearAssignments}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-xs text-muted-foreground">
              <span>
                {state.lastArrangedAt
                  ? `Last arranged: ${new Date(state.lastArrangedAt).toLocaleString()}`
                  : 'No seating plan generated yet.'}
              </span>
              <div className="flex items-center gap-3 flex-wrap">
                {assignedCount > 0 && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => {
                      exportExamWorkbook(state);
                      toast.success('Exported arranged seating workbook (.xlsx).');
                    }}
                  >
                    <Download className="h-3.5 w-3.5 mr-1" />
                    Export Arranged .xlsx
                  </Button>
                )}
                <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => onNavigateTab('seating')}>
                  View Seating Map →
                </Button>
                <span>•</span>
                <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => onNavigateTab('print')}>
                  Print Room Slips →
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Dynamic Blocks Summary Table (matches Excel Dashboard) */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Blocks Summary ({blocks.length} {blocks.length === 1 ? 'Block' : 'Blocks'})
            </CardTitle>
            <CardDescription>Live capacity &amp; occupancy breakdown</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-md border overflow-hidden text-xs">
              <table className="w-full">
                <thead className="bg-muted/60">
                  <tr>
                    <th className="text-left px-2.5 py-2 font-semibold">Block</th>
                    <th className="text-right px-2 py-2 font-semibold">Rooms</th>
                    <th className="text-right px-2 py-2 font-semibold">Cap</th>
                    <th className="text-right px-2 py-2 font-semibold">Seated</th>
                    <th className="text-right px-2 py-2 font-semibold">Rem</th>
                    <th className="text-right px-2.5 py-2 font-semibold">Occ %</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {blockRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-2.5 py-4 text-center text-muted-foreground">
                        No active blocks configured.
                      </td>
                    </tr>
                  ) : (
                    blockRows.map((b) => (
                      <tr key={b.name}>
                        <td className="px-2.5 py-2 font-medium">{b.name}</td>
                        <td className="text-right px-2 py-2">{b.roomCount}</td>
                        <td className="text-right px-2 py-2">{b.capacity}</td>
                        <td className="text-right px-2 py-2 font-semibold">{b.occupied}</td>
                        <td className="text-right px-2 py-2 text-muted-foreground">{b.remaining}</td>
                        <td className="text-right px-2.5 py-2">{b.pct}%</td>
                      </tr>
                    ))
                  )}
                  <tr className="bg-muted/40 font-bold">
                    <td className="px-2.5 py-2">Total</td>
                    <td className="text-right px-2 py-2">{totalBlockRooms}</td>
                    <td className="text-right px-2 py-2">{totalBlockCap}</td>
                    <td className="text-right px-2 py-2">{totalBlockOcc}</td>
                    <td className="text-right px-2 py-2">{totalBlockRem}</td>
                    <td className="text-right px-2.5 py-2">{totalBlockPct}%</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {classBreakdown.length > 0 && (
              <div className="pt-1">
                <p className="text-xs font-medium text-muted-foreground mb-2">
                  Registered Classes
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {classBreakdown.map(([cls, count]) => (
                    <Badge key={cls} variant="secondary" className="text-xs">
                      {cls}: {count}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Exam Metadata Form */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Calendar className="h-4 w-4 text-primary" />
            Exam Details &amp; Nepal Localization (BS / AD)
          </CardTitle>
          <CardDescription>
            Printed on A4 Room Attendance &amp; Door Charts and exported to the Exam_Details Excel tab.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="meta-inst">Institution / School Name</Label>
              <Input
                id="meta-inst"
                value={state.meta.institutionName}
                onChange={(e) => handleMetaField('institutionName', e.target.value)}
                placeholder="e.g. Himalayan Model Secondary School"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="meta-title">Exam Title</Label>
              <Input
                id="meta-title"
                value={state.meta.examTitle}
                onChange={(e) => handleMetaField('examTitle', e.target.value)}
                placeholder="e.g. First Terminal Examination"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="meta-year">Academic Year</Label>
              <Input
                id="meta-year"
                value={state.meta.academicYear}
                onChange={(e) => handleMetaField('academicYear', e.target.value)}
                placeholder="e.g. 2083 / 2026"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="meta-ad">Exam Date (AD)</Label>
              <Input
                id="meta-ad"
                type="date"
                value={state.meta.examDateAD}
                onChange={(e) => handleMetaField('examDateAD', e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="meta-bs">Exam Date (BS - Optional)</Label>
              <Input
                id="meta-bs"
                value={state.meta.examDateBS}
                onChange={(e) => handleMetaField('examDateBS', e.target.value)}
                placeholder="e.g. 2083-08-20 BS"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="meta-shift">Shift / Exam Time</Label>
              <Input
                id="meta-shift"
                value={state.meta.shiftTime}
                onChange={(e) => handleMetaField('shiftTime', e.target.value)}
                placeholder="e.g. 10:00 AM - 01:00 PM"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
              <Label htmlFor="meta-notes">Instructions / Subject Notes</Label>
              <Input
                id="meta-notes"
                value={state.meta.subjectOrNotes}
                onChange={(e) => handleMetaField('subjectOrNotes', e.target.value)}
                placeholder="e.g. Bring Admit Card. No mobile phones allowed."
              />
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
