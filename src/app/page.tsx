'use client';

import React, { useEffect, useState } from 'react';
import {
  Building2,
  LayoutDashboard,
  LayoutGrid,
  Printer,
  Users,
} from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { HeaderBar } from '@/components/HeaderBar';
import { DashboardTab } from '@/components/DashboardTab';
import { RoomsTab } from '@/components/RoomsTab';
import { StudentsTab } from '@/components/StudentsTab';
import { SeatingMapTab } from '@/components/SeatingMapTab';
import { PrintSlipTab } from '@/components/PrintSlipTab';
import {
  ArrangementRules,
  ExamMeta,
  ExamState,
  Room,
  RulePreset,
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

  return (
    <div className="min-h-screen flex flex-col bg-muted/20 print:bg-white">
      <HeaderBar
        state={state}
        onImport={handleImport}
        onLoadSample={handleLoadSample}
        onClearAll={handleClearAll}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 print:p-0 print:max-w-none">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList className="grid w-full grid-cols-5 lg:w-auto lg:inline-flex print:hidden">
            <TabsTrigger value="dashboard" className="gap-1.5">
              <LayoutDashboard className="h-4 w-4" />
              <span className="hidden sm:inline">Dashboard</span>
            </TabsTrigger>
            <TabsTrigger value="rooms" className="gap-1.5">
              <Building2 className="h-4 w-4" />
              <span className="hidden sm:inline">Rooms</span>
              <span className="text-[11px] text-muted-foreground hidden md:inline">
                ({state.rooms.length})
              </span>
            </TabsTrigger>
            <TabsTrigger value="students" className="gap-1.5">
              <Users className="h-4 w-4" />
              <span className="hidden sm:inline">Students</span>
              <span className="text-[11px] text-muted-foreground hidden md:inline">
                ({state.students.length})
              </span>
            </TabsTrigger>
            <TabsTrigger value="seating" className="gap-1.5">
              <LayoutGrid className="h-4 w-4" />
              <span className="hidden sm:inline">Seating Map</span>
            </TabsTrigger>
            <TabsTrigger value="print" className="gap-1.5">
              <Printer className="h-4 w-4" />
              <span className="hidden sm:inline">Print Slips</span>
            </TabsTrigger>
          </TabsList>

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

          <TabsContent value="print">
            <PrintSlipTab state={state} />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
