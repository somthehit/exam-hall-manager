'use client';

import React, { useEffect, useState } from 'react';
import {
  Building2,
  LayoutDashboard,
  LayoutGrid,
  Printer,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { HeaderBar } from '@/components/HeaderBar';
import { DashboardTab } from '@/components/DashboardTab';
import { RoomsTab } from '@/components/RoomsTab';
import { StudentsTab } from '@/components/StudentsTab';
import { SeatingMapTab } from '@/components/SeatingMapTab';
import { PrintSlipTab } from '@/components/PrintSlipTab';
import { StaffGuardTab } from '@/components/StaffGuardTab';
import {
  ArrangementRules,
  ExamMeta,
  ExamScheduleDay,
  ExamState,
  GuardAssignment,
  Room,
  RulePreset,
  StaffMember,
  Student,
} from '@/types/exam';
import {
  createDefaultExamState,
  createEmptyExamState,
  examStorage,
} from '@/lib/storage';
import {
  runAutoArrangement,
  swapSeatAssignments,
} from '@/lib/seatingEngine';
import { ExcelImportResult } from '@/lib/excelIO';
import { toast } from 'sonner';

export default function ExamHallPage() {
  const [state, setState] = useState<ExamState>(createDefaultExamState);
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState('dashboard');

  // Hydrate from localStorage safely on client mount
  useEffect(() => {
    const saved = examStorage.load();
    if (saved) {
      setState(saved);
    }
    setHydrated(true);
  }, []);

  // Auto-save to localStorage whenever state updates after hydration
  useEffect(() => {
    if (!hydrated) return;
    examStorage.save(state);
  }, [state, hydrated]);

  // Keep the tab bar sticking directly beneath the sticky app header.
  useEffect(() => {
    const header = document.querySelector('header');
    if (!header) return;
    const root = document.documentElement;
    const apply = () => {
      root.style.setProperty(
        '--app-header-height',
        `${header.getBoundingClientRect().height}px`
      );
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(header);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--app-header-height');
    };
  }, []);

  const handleUpdateMeta = (meta: ExamMeta) => {
    setState((prev) => ({ ...prev, meta }));
  };

  const handleSaveRooms = (rooms: Room[]) => {
    const validRoomIds = new Set(rooms.filter((r) => r.isActive).map((r) => r.id));
    setState((prev) => ({
      ...prev,
      rooms,
      assignments: prev.assignments.filter((a) => validRoomIds.has(a.roomId)),
    }));
  };

  const handleSaveStudents = (students: Student[]) => {
    const validStudentIds = new Set(students.map((s) => s.id));
    setState((prev) => ({
      ...prev,
      students,
      assignments: prev.assignments.map((a) =>
        a.studentId && !validStudentIds.has(a.studentId)
          ? { ...a, studentId: null }
          : a
      ),
    }));
  };

  const handleUpdateRules = (
    rules: ArrangementRules | ((prev: ArrangementRules) => ArrangementRules)
  ) => {
    setState((prev) => ({
      ...prev,
      rules: typeof rules === 'function' ? rules(prev.rules) : rules,
    }));
  };

  const handleUpdateRulePresets = (rulePresets: RulePreset[]) => {
    setState((prev) => ({ ...prev, rulePresets }));
  };

  const handleRunAutoArrange = (rules: ArrangementRules) => {
    const result = runAutoArrangement(state.rooms, state.students, rules);
    setState((prev) => ({
      ...prev,
      assignments: result.assignments,
      lastStrategy: rules.strategy,
      rules,
      lastArrangedAt: result.generatedAt,
    }));

    if (result.unassignedCount > 0) {
      toast.warning(
        `Seated ${result.assignedCount} students. ${result.unassignedCount} unassigned (capacity limits or excluded classes).`
      );
    } else if (result.adjacentSameClassWarnings > 0) {
      toast.success(
        `Seated all ${result.assignedCount} students (${result.adjacentSameClassWarnings} bench neighbor alerts).`
      );
    } else {
      toast.success(
        `Seated all ${result.assignedCount} students with 0 same-class bench neighbors!`
      );
    }
  };

  const handleClearAssignments = () => {
    setState((prev) => ({
      ...prev,
      assignments: [],
      lastArrangedAt: null,
    }));
    toast.info('Seat assignments cleared.');
  };

  const handleSwapSeats = (seatIdA: string, seatIdB: string) => {
    setState((prev) => ({
      ...prev,
      assignments: swapSeatAssignments(prev.assignments, seatIdA, seatIdB),
    }));
  };

  const handleImport = (result: ExcelImportResult) => {
    setState((prev) => ({
      ...prev,
      meta: result.meta ? { ...prev.meta, ...result.meta } : prev.meta,
      rooms: result.rooms ?? prev.rooms,
      students: result.students ?? prev.students,
      assignments:
        result.assignments !== undefined
          ? result.assignments
          : result.rooms || result.students
          ? []
          : prev.assignments,
      lastArrangedAt:
        result.assignments !== undefined
          ? new Date().toISOString()
          : result.rooms || result.students
          ? null
          : prev.lastArrangedAt,
    }));
  };

  const handleLoadSample = () => {
    setState(createDefaultExamState());
  };

  const handleClearAll = () => {
    setState(createEmptyExamState());
  };

  const handleSaveStaff = (staff: StaffMember[]) => {
    const validStaffIds = new Set(staff.map((s) => s.id));
    setState((prev) => ({
      ...prev,
      staff,
      guardAssignments: prev.guardAssignments.map((a) => ({
        ...a,
        primaryStaffId: validStaffIds.has(a.primaryStaffId) ? a.primaryStaffId : '',
        ...(a.assistantStaffId !== undefined
          ? {
              assistantStaffId: validStaffIds.has(a.assistantStaffId)
                ? a.assistantStaffId
                : '',
            }
          : {}),
      })),
    }));
  };

  const handleSaveExamDays = (examDays: ExamScheduleDay[]) => {
    setState((prev) => ({ ...prev, examDays }));
  };

  const handleSaveGuardAssignments = (guardAssignments: GuardAssignment[]) => {
    setState((prev) => ({ ...prev, guardAssignments }));
  };

  const handleChangeGuardsPerRoom = (guardsPerRoom: 1 | 2) => {
    setState((prev) => ({ ...prev, guardsPerRoom }));
  };

  return (
    <div className="min-h-screen flex flex-col relative bg-gradient-to-br from-indigo-100/80 via-sky-50/70 to-rose-100/60 text-slate-900 print:bg-white">
      {/* Soft colorful ambient background blobs (hidden on print) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden print:hidden" aria-hidden="true">
        <div className="absolute -top-28 -left-24 h-96 w-96 rounded-full bg-indigo-300/30 blur-3xl" />
        <div className="absolute top-1/4 -right-24 h-96 w-96 rounded-full bg-rose-300/25 blur-3xl" />
        <div className="absolute -bottom-24 left-1/3 h-96 w-96 rounded-full bg-emerald-300/25 blur-3xl" />
      </div>

      <HeaderBar
        state={state}
        onImport={handleImport}
        onLoadSample={handleLoadSample}
        onClearAll={handleClearAll}
      />

      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 pb-8 print:p-0 print:max-w-none">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <div
            className="sticky z-20 -mx-4 px-4 py-2 sm:-mx-6 sm:px-6 bg-white/75 backdrop-blur-md border-b border-indigo-100/70 print:hidden"
            style={{ top: 'var(--app-header-height, 5rem)' }}
          >
            <TabsList className="grid w-full grid-cols-3 sm:grid-cols-6 h-auto p-1.5 gap-1.5 bg-white/95 border border-indigo-100 shadow-sm rounded-xl">
              <TabsTrigger
                value="dashboard"
                className="gap-1.5 py-2 rounded-lg text-slate-700 data-[state=active]:bg-gradient-to-r data-[state=active]:from-indigo-600 data-[state=active]:to-violet-600 data-[state=active]:text-white data-[state=active]:shadow-sm"
              >
                <LayoutDashboard className="h-4 w-4" />
                <span className="hidden sm:inline">Dashboard</span>
              </TabsTrigger>
              <TabsTrigger
                value="rooms"
                className="gap-1.5 py-2 rounded-lg text-slate-700 data-[state=active]:bg-gradient-to-r data-[state=active]:from-emerald-600 data-[state=active]:to-teal-600 data-[state=active]:text-white data-[state=active]:shadow-sm"
              >
                <Building2 className="h-4 w-4" />
                <span className="hidden sm:inline">Rooms</span>
                <span className="text-[11px] opacity-80 hidden md:inline">
                  ({state.rooms.length})
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="students"
                className="gap-1.5 py-2 rounded-lg text-slate-700 data-[state=active]:bg-gradient-to-r data-[state=active]:from-amber-500 data-[state=active]:to-orange-600 data-[state=active]:text-white data-[state=active]:shadow-sm"
              >
                <Users className="h-4 w-4" />
                <span className="hidden sm:inline">Students</span>
                <span className="text-[11px] opacity-80 hidden md:inline">
                  ({state.students.length})
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="seating"
                className="gap-1.5 py-2 rounded-lg text-slate-700 data-[state=active]:bg-gradient-to-r data-[state=active]:from-sky-600 data-[state=active]:to-blue-600 data-[state=active]:text-white data-[state=active]:shadow-sm"
              >
                <LayoutGrid className="h-4 w-4" />
                <span className="hidden sm:inline">Seating Map</span>
              </TabsTrigger>
              <TabsTrigger
                value="guards"
                className="gap-1.5 py-2 rounded-lg text-slate-700 data-[state=active]:bg-gradient-to-r data-[state=active]:from-rose-600 data-[state=active]:to-pink-600 data-[state=active]:text-white data-[state=active]:shadow-sm"
              >
                <ShieldCheck className="h-4 w-4" />
                <span className="hidden sm:inline">Guard Duty</span>
              </TabsTrigger>
              <TabsTrigger
                value="print"
                className="gap-1.5 py-2 rounded-lg text-slate-700 data-[state=active]:bg-gradient-to-r data-[state=active]:from-violet-600 data-[state=active]:to-purple-600 data-[state=active]:text-white data-[state=active]:shadow-sm"
              >
                <Printer className="h-4 w-4" />
                <span className="hidden sm:inline">Print Slips</span>
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="dashboard">
            <DashboardTab
              state={state}
              onUpdateMeta={handleUpdateMeta}
              onRunAutoArrange={handleRunAutoArrange}
              onUpdateRules={handleUpdateRules}
              onUpdateRulePresets={handleUpdateRulePresets}
              onClearAssignments={handleClearAssignments}
              onNavigateTab={setActiveTab}
            />
          </TabsContent>

          <TabsContent value="rooms">
            <RoomsTab rooms={state.rooms} onSaveRooms={handleSaveRooms} />
          </TabsContent>

          <TabsContent value="students">
            <StudentsTab
              students={state.students}
              onSaveStudents={handleSaveStudents}
            />
          </TabsContent>

          <TabsContent value="seating">
            <SeatingMapTab
              rooms={state.rooms}
              students={state.students}
              assignments={state.assignments}
              meta={state.meta}
              onSwapSeats={handleSwapSeats}
              onRunQuickArrange={() => handleRunAutoArrange(state.rules)}
            />
          </TabsContent>

          <TabsContent value="guards">
            <StaffGuardTab
              meta={state.meta}
              rooms={state.rooms}
              students={state.students}
              seatAssignments={state.assignments}
              staff={state.staff ?? []}
              examDays={state.examDays ?? []}
              guardAssignments={state.guardAssignments ?? []}
              guardsPerRoom={state.guardsPerRoom ?? 1}
              onSaveStaff={handleSaveStaff}
              onSaveExamDays={handleSaveExamDays}
              onSaveGuardAssignments={handleSaveGuardAssignments}
              onChangeGuardsPerRoom={handleChangeGuardsPerRoom}
            />
          </TabsContent>

          <TabsContent value="print">
            <PrintSlipTab state={state} />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
