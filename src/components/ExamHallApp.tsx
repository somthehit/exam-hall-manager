'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Archive,
  Building2,
  CloudOff,
  CloudUpload,
  LayoutDashboard,
  LayoutGrid,
  Loader2,
  Printer,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
} from '@/components/ui/select';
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
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import {
  createNewExamWithReuse,
  ExamSummary,
  loadSchoolAndExam,
  loadUserProfile,
  migrateLocalDataToSupabase,
  saveExamMetaAndRules,
  saveExamStudents,
  saveGuardAssignments,
  saveScheduleDays,
  saveSchoolRooms,
  saveSchoolStaff,
  saveSeatAllocations,
  SchoolProfile,
  toggleArchiveExam,
  UserProfile,
} from '@/lib/examRepository';
import { convertAdToBs, convertBsToAd } from '@/lib/nepaliDate';
import { toast } from 'sonner';

export default function ExamHallApp({ guestMode = false }: { guestMode?: boolean }) {
  const router = useRouter();
  const supabaseEnabled = !guestMode && isSupabaseConfigured();
  const [state, setState] = useState<ExamState>(() =>
    supabaseEnabled || guestMode ? createEmptyExamState() : createDefaultExamState()
  );
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState('dashboard');

  // Supabase cloud state
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [school, setSchool] = useState<SchoolProfile | null>(null);
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [activeExam, setActiveExam] = useState<ExamSummary | null>(null);
  const [cloudLoading, setCloudLoading] = useState<boolean>(supabaseEnabled);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // Accounts without a school are redirected to the /onboarding step.

  // Local-to-Cloud 1-click migration banner
  const [localMigrationCandidate, setLocalMigrationCandidate] = useState<ExamState | null>(null);
  const [migrating, setMigrating] = useState(false);

  // New Exam + Reuse Modal
  const [newExamOpen, setNewExamOpen] = useState(false);
  const [newExamName, setNewExamName] = useState('');
  const [newExamYear, setNewExamYear] = useState('2083 / 2026');
  const [newExamDateAD, setNewExamDateAD] = useState('');
  const [newExamDateBS, setNewExamDateBS] = useState('');
  const [newExamShift, setNewExamShift] = useState('Morning');
  const [copyFromExamId, setCopyFromExamId] = useState<string>('NONE');
  const [creatingExam, setCreatingExam] = useState(false);

  const metaSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isReadOnlyArchived = Boolean(activeExam && activeExam.status === 'archived');

  // Initial load: Supabase if configured & authenticated, otherwise localStorage
  useEffect(() => {
    let cancelled = false;

    async function init() {
      if (!supabaseEnabled) {
        const saved = examStorage.load();
        if (saved && !cancelled) setState(saved);
        if (!cancelled) {
          setHydrated(true);
          setCloudLoading(false);
        }
        return;
      }

      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          if (!cancelled) router.replace('/login');
          return;
        }

        if (!cancelled) {
          setUserId(user.id);
          setUserEmail(user.email ?? null);
        }

        try {
          const userProfile = await loadUserProfile(supabase, user.id);
          if (!cancelled) setProfile(userProfile);
        } catch {
          // Profile rows are optional for the workspace; do not block loading.
        }

        const loaded = await loadSchoolAndExam(supabase, user.id);
        if (cancelled) return;

        if (!loaded.school) {
          // First login after registration: collect school info before showing the app.
          router.replace('/onboarding');
          return;
        }

        setSchool(loaded.school);
        setExams(loaded.exams);
        setActiveExam(loaded.activeExam);
        setState(loaded.state);

        // Check if localStorage has data to migrate when current exam has 0 students
        const local = examStorage.load();
        if (
          local &&
          loaded.state.students.length === 0 &&
          (local.students.length > 0 || local.rooms.length > 0)
        ) {
          setLocalMigrationCandidate(local);
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to load data from Supabase.';
        if (!cancelled) setLoadError(message);
        toast.error(message);
      } finally {
        if (!cancelled) {
          setCloudLoading(false);
          setHydrated(true);
        }
      }
    }

    init();
    return () => {
      cancelled = true;
    };
  }, [supabaseEnabled, router]);

  // Fallback localStorage auto-save only when Supabase is not active
  useEffect(() => {
    if (!hydrated || supabaseEnabled) return;
    examStorage.save(state);
  }, [state, hydrated, supabaseEnabled]);

  // Keep the tab bar sticking directly beneath the sticky app header.
  useEffect(() => {
    const header = document.querySelector('header');
    if (!header) return;
    const syncHeaderHeight = () => {
      document.documentElement.style.setProperty(
        '--app-header-height',
        `${header.getBoundingClientRect().height}px`
      );
    };
    syncHeaderHeight();
    const observer = new ResizeObserver(syncHeaderHeight);
    observer.observe(header);
    window.addEventListener('resize', syncHeaderHeight);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', syncHeaderHeight);
    };
  }, []);

  const runCloudSave = useCallback(
    async (task: () => Promise<void>) => {
      if (!supabaseEnabled || !school || !activeExam) return;
      setSaveStatus('saving');
      try {
        await task();
        setSaveStatus('saved');
      } catch (err) {
        setSaveStatus('error');
        toast.error(err instanceof Error ? err.message : 'Failed to save to database.');
      }
    },
    [supabaseEnabled, school, activeExam]
  );

  const guardArchivedEdit = (): boolean => {
    if (isReadOnlyArchived) {
      toast.warning('This exam is archived (read-only). Restore it to Active to edit.');
      return true;
    }
    return false;
  };

  const handleMigrateLocalData = async () => {
    if (!localMigrationCandidate || !school || !activeExam) return;
    setMigrating(true);
    try {
      const supabase = createClient();
      await migrateLocalDataToSupabase(
        supabase,
        school.id,
        activeExam.id,
        localMigrationCandidate
      );
      if (userId) {
        const reloaded = await loadSchoolAndExam(supabase, userId, activeExam.id);
        setSchool(reloaded.school);
        setExams(reloaded.exams);
        setActiveExam(reloaded.activeExam);
        setState(reloaded.state);
      }
      setLocalMigrationCandidate(null);
      toast.success('Migrated local data to your Supabase database!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Migration failed.');
    } finally {
      setMigrating(false);
    }
  };

  const handleSelectExam = async (examId: string) => {
    if (!userId) return;
    setCloudLoading(true);
    try {
      const supabase = createClient();
      const loaded = await loadSchoolAndExam(supabase, userId, examId);
      setExams(loaded.exams);
      setActiveExam(loaded.activeExam);
      setState(loaded.state);
      setSaveStatus('idle');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to switch exam.');
    } finally {
      setCloudLoading(false);
    }
  };

  const handleOpenNewExamModal = () => {
    const todayAd = new Date().toISOString().slice(0, 10);
    setNewExamName('');
    setNewExamYear(state.meta.academicYear || '2083 / 2026');
    setNewExamDateAD(todayAd);
    setNewExamDateBS(convertAdToBs(todayAd));
    setCopyFromExamId(activeExam?.id ?? exams[0]?.id ?? 'NONE');
    setNewExamOpen(true);
  };

  const handleCreateNewExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!school || !userId || !newExamName.trim()) {
      toast.error('Exam Name is required.');
      return;
    }
    setCreatingExam(true);
    try {
      const supabase = createClient();
      const created = await createNewExamWithReuse(supabase, {
        schoolId: school.id,
        examName: newExamName,
        academicYear: newExamYear,
        examDateAD: newExamDateAD,
        examDateBS: newExamDateBS,
        shift: newExamShift,
        ...(copyFromExamId !== 'NONE' ? { copyStudentsFromExamId: copyFromExamId } : {}),
      });

      const loaded = await loadSchoolAndExam(supabase, userId, created.id);
      setExams(loaded.exams);
      setActiveExam(loaded.activeExam);
      setState(loaded.state);
      setNewExamOpen(false);
      toast.success(
        `Started "${created.exam_name}" (${loaded.state.rooms.length} rooms, ${loaded.state.students.length} students).`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create new exam.');
    } finally {
      setCreatingExam(false);
    }
  };

  const handleToggleArchiveExam = async () => {
    if (!activeExam) return;
    const nextStatus = activeExam.status === 'archived' ? 'active' : 'archived';
    try {
      const supabase = createClient();
      await toggleArchiveExam(supabase, activeExam.id, nextStatus);
      setActiveExam({ ...activeExam, status: nextStatus });
      setExams((prev) =>
        prev.map((ex) => (ex.id === activeExam.id ? { ...ex, status: nextStatus } : ex))
      );
      toast.success(
        nextStatus === 'archived'
          ? 'Exam archived (now read-only for permanent history).'
          : 'Exam restored to Active.'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update exam status.');
    }
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  };

  const handleUpdateMeta = (meta: ExamMeta) => {
    if (guardArchivedEdit()) return;
    setState((prev) => ({ ...prev, meta }));
    if (supabaseEnabled && school && activeExam) {
      if (metaSaveTimerRef.current) clearTimeout(metaSaveTimerRef.current);
      metaSaveTimerRef.current = setTimeout(() => {
        runCloudSave(async () => {
          const supabase = createClient();
          await saveExamMetaAndRules(supabase, school.id, activeExam.id, meta, state.rules);
          setActiveExam((prev) =>
            prev ? { ...prev, exam_name: meta.examTitle || prev.exam_name } : prev
          );
          setExams((prev) =>
            prev.map((ex) =>
              ex.id === activeExam.id
                ? { ...ex, exam_name: meta.examTitle || ex.exam_name }
                : ex
            )
          );
        });
      }, 500);
    }
  };

  const handleSaveRooms = (rooms: Room[]) => {
    if (guardArchivedEdit()) return;
    const validRoomIds = new Set(rooms.filter((r) => r.isActive).map((r) => r.id));
    setState((prev) => ({
      ...prev,
      rooms,
      assignments: prev.assignments.filter((a) => validRoomIds.has(a.roomId)),
    }));

    if (supabaseEnabled && school && activeExam) {
      runCloudSave(async () => {
        const supabase = createClient();
        const { rooms: savedRooms, idMap } = await saveSchoolRooms(
          supabase,
          school.id,
          rooms
        );
        setState((prev) => ({
          ...prev,
          rooms: savedRooms,
          assignments: prev.assignments.map((a) => ({
            ...a,
            roomId: idMap.get(a.roomId) ?? a.roomId,
          })),
        }));
      });
    }
  };

  const handleSaveStudents = (students: Student[]) => {
    if (guardArchivedEdit()) return;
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

    if (supabaseEnabled && school && activeExam) {
      runCloudSave(async () => {
        const supabase = createClient();
        const { students: savedStudents, idMap } = await saveExamStudents(
          supabase,
          school.id,
          activeExam.id,
          students
        );
        setState((prev) => ({
          ...prev,
          students: savedStudents,
          assignments: prev.assignments.map((a) => ({
            ...a,
            studentId: a.studentId ? (idMap.get(a.studentId) ?? a.studentId) : null,
          })),
        }));
      });
    }
  };

  const handleUpdateRules = (
    rules: ArrangementRules | ((prev: ArrangementRules) => ArrangementRules)
  ) => {
    if (guardArchivedEdit()) return;
    setState((prev) => {
      const nextRules = typeof rules === 'function' ? rules(prev.rules) : rules;
      if (supabaseEnabled && school && activeExam) {
        if (metaSaveTimerRef.current) clearTimeout(metaSaveTimerRef.current);
        metaSaveTimerRef.current = setTimeout(() => {
          runCloudSave(async () => {
            const supabase = createClient();
            await saveExamMetaAndRules(supabase, school.id, activeExam.id, prev.meta, nextRules);
          });
        }, 500);
      }
      return { ...prev, rules: nextRules };
    });
  };

  const handleUpdateRulePresets = (rulePresets: RulePreset[]) => {
    setState((prev) => ({ ...prev, rulePresets }));
  };

  const handleRunAutoArrange = (rules: ArrangementRules) => {
    if (guardArchivedEdit()) return;
    const result = runAutoArrangement(state.rooms, state.students, rules);
    setState((prev) => ({
      ...prev,
      assignments: result.assignments,
      lastStrategy: rules.strategy,
      rules,
      lastArrangedAt: result.generatedAt,
    }));

    if (supabaseEnabled && school && activeExam) {
      runCloudSave(async () => {
        const supabase = createClient();
        await saveExamMetaAndRules(supabase, school.id, activeExam.id, state.meta, rules);
        await saveSeatAllocations(
          supabase,
          school.id,
          activeExam.id,
          state.rooms,
          result.assignments
        );
      });
    }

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
    if (guardArchivedEdit()) return;
    setState((prev) => ({
      ...prev,
      assignments: [],
      lastArrangedAt: null,
    }));
    if (supabaseEnabled && school && activeExam) {
      runCloudSave(async () => {
        const supabase = createClient();
        await saveSeatAllocations(supabase, school.id, activeExam.id, state.rooms, []);
      });
    }
    toast.info('Seat assignments cleared.');
  };

  const handleSwapSeats = (seatIdA: string, seatIdB: string) => {
    if (guardArchivedEdit()) return;
    const nextAssignments = swapSeatAssignments(state.assignments, seatIdA, seatIdB);
    setState((prev) => ({
      ...prev,
      assignments: nextAssignments,
    }));
    if (supabaseEnabled && school && activeExam) {
      runCloudSave(async () => {
        const supabase = createClient();
        await saveSeatAllocations(
          supabase,
          school.id,
          activeExam.id,
          state.rooms,
          nextAssignments
        );
      });
    }
  };

  const handleImport = (result: ExcelImportResult) => {
    if (guardArchivedEdit()) return;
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

    if (supabaseEnabled && school && activeExam) {
      runCloudSave(async () => {
        const supabase = createClient();
        const nextMeta = result.meta ? { ...state.meta, ...result.meta } : state.meta;
        await saveExamMetaAndRules(supabase, school.id, activeExam.id, nextMeta, state.rules);
        if (result.rooms) {
          await saveSchoolRooms(supabase, school.id, result.rooms);
        }
        if (result.students) {
          await saveExamStudents(supabase, school.id, activeExam.id, result.students);
        }
      });
    }
  };

  const handleLoadSample = () => {
    if (guardArchivedEdit()) return;
    const sample = createDefaultExamState();
    setState(sample);
    if (supabaseEnabled && school && activeExam) {
      runCloudSave(async () => {
        const supabase = createClient();
        await migrateLocalDataToSupabase(supabase, school.id, activeExam.id, sample);
      });
    }
  };

  const handleClearAll = () => {
    if (guardArchivedEdit()) return;
    const empty = createEmptyExamState(new Date().toISOString().slice(0, 10));
    // Keep the institution/exam identity; only workspace data is cleared.
    empty.meta = { ...state.meta };
    setState(empty);
    if (supabaseEnabled && school && activeExam) {
      runCloudSave(async () => {
        const supabase = createClient();
        await migrateLocalDataToSupabase(supabase, school.id, activeExam.id, empty);
      });
    }
  };

  const handleSaveStaff = (staff: StaffMember[]) => {
    if (guardArchivedEdit()) return;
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

    if (supabaseEnabled && school && activeExam) {
      runCloudSave(async () => {
        const supabase = createClient();
        const { staff: savedStaff, idMap } = await saveSchoolStaff(
          supabase,
          school.id,
          staff
        );
        setState((prev) => ({
          ...prev,
          staff: savedStaff,
          guardAssignments: prev.guardAssignments.map((a) => ({
            ...a,
            primaryStaffId: a.primaryStaffId
              ? (idMap.get(a.primaryStaffId) ?? a.primaryStaffId)
              : '',
            ...(a.assistantStaffId
              ? { assistantStaffId: idMap.get(a.assistantStaffId) ?? a.assistantStaffId }
              : {}),
          })),
        }));
      });
    }
  };

  const handleSaveExamDays = (examDays: ExamScheduleDay[]) => {
    if (guardArchivedEdit()) return;
    setState((prev) => ({ ...prev, examDays }));
    if (supabaseEnabled && school && activeExam) {
      runCloudSave(async () => {
        const supabase = createClient();
        const { examDays: savedDays, idMap } = await saveScheduleDays(
          supabase,
          school.id,
          activeExam.id,
          examDays
        );
        setState((prev) => ({
          ...prev,
          examDays: savedDays,
          guardAssignments: prev.guardAssignments.map((g) => ({
            ...g,
            scheduleDayId: idMap.get(g.scheduleDayId) ?? g.scheduleDayId,
          })),
        }));
      });
    }
  };

  const handleSaveGuardAssignments = (guardAssignments: GuardAssignment[]) => {
    if (guardArchivedEdit()) return;
    setState((prev) => ({ ...prev, guardAssignments }));
    if (supabaseEnabled && school && activeExam) {
      runCloudSave(async () => {
        const supabase = createClient();
        await saveGuardAssignments(supabase, school.id, activeExam.id, guardAssignments);
      });
    }
  };

  const handleChangeGuardsPerRoom = (guardsPerRoom: 1 | 2) => {
    if (guardArchivedEdit()) return;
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
        userEmail={userEmail}
        userName={profile?.full_name || null}
        saveStatus={saveStatus}
        exams={exams}
        activeExam={activeExam}
        onSelectExam={handleSelectExam}
        onOpenNewExam={school ? handleOpenNewExamModal : undefined}
        onToggleArchiveExam={activeExam ? handleToggleArchiveExam : undefined}
        onSignOut={userEmail ? handleSignOut : undefined}
      />

      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 pb-8 print:p-0 print:max-w-none">
        {loadError ? (
          <div className="py-24 flex flex-col items-center justify-center gap-4 text-center">
            <div className="h-12 w-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900">
                Could not load your workspace
              </h2>
              <p className="max-w-md text-sm text-slate-600">{loadError}</p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button onClick={() => window.location.reload()}>Try Again</Button>
              <Button variant="outline" onClick={handleSignOut}>
                Sign Out
              </Button>
            </div>
          </div>
        ) : cloudLoading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-700">
            <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
            <p className="text-sm font-medium">Loading your school &amp; exam workspace...</p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Guest Mode Banner */}
            {guestMode && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/95 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-amber-950 print:hidden">
                <div className="flex items-center gap-2">
                  <CloudOff className="h-4 w-4 text-amber-700 shrink-0" />
                  <span>
                    <strong>Guest mode:</strong> your work is saved only in this browser.
                    Nothing is written to the database, so export or print before you leave.
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 shrink-0 text-xs border-amber-400 bg-white"
                  onClick={() => router.push('/login')}
                >
                  Sign in to save to cloud
                </Button>
              </div>
            )}

            {/* Local-to-Cloud Migration Banner */}
            {localMigrationCandidate && (
              <div className="rounded-xl border border-indigo-300 bg-indigo-50/95 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs print:hidden">
                <div className="flex items-start gap-2.5 text-xs text-indigo-950">
                  <CloudUpload className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="font-semibold">Local Browser Data Found:</strong>{' '}
                    You have{' '}
                    <strong>{localMigrationCandidate.students.length} students</strong> and{' '}
                    <strong>{localMigrationCandidate.rooms.length} rooms</strong> saved locally.
                    Migrate them into your Supabase database in one click.
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 text-xs"
                    onClick={() => setLocalMigrationCandidate(null)}
                  >
                    Dismiss
                  </Button>
                  <Button
                    size="sm"
                    className="h-8 text-xs bg-indigo-600 hover:bg-indigo-700 text-white"
                    onClick={handleMigrateLocalData}
                    disabled={migrating}
                  >
                    {migrating && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                    Migrate Existing Local Data ({localMigrationCandidate.students.length} students,{' '}
                    {localMigrationCandidate.rooms.length} rooms) to Database
                  </Button>
                </div>
              </div>
            )}

            {/* Archived Exam Read-Only Banner */}
            {isReadOnlyArchived && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/95 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 print:hidden">
                <div className="flex items-center gap-2">
                  <Archive className="h-4 w-4 text-amber-700 shrink-0" />
                  <span>
                    <strong>Archived Exam (Read-Only):</strong> You can view and print all seating charts, guard rosters, and admit cards. Restore to Active to make edits.
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs border-amber-400 bg-white"
                  onClick={handleToggleArchiveExam}
                >
                  Restore to Active
                </Button>
              </div>
            )}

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
                  excludedClasses={state.rules.excludedClasses}
                  onUpdateExcludedClasses={(excludedClasses) =>
                    handleUpdateRules((prev) => ({ ...prev, excludedClasses }))
                  }
                  totalHallCapacity={state.rooms
                    .filter((r) => r.isActive)
                    .reduce((sum, r) => sum + r.benches * r.seatsPerBench, 0)}
                  onAutoArrangeSelected={() => handleRunAutoArrange(state.rules)}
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
          </div>
        )}
      </main>

      {/* Start New Exam + Reuse Modal */}
      <Dialog open={newExamOpen} onOpenChange={setNewExamOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Start New Exam (Reuse School Data)</DialogTitle>
            <DialogDescription>
              Your master rooms ({state.rooms.length}) and staff ({(state.staff ?? []).length})
              are automatically linked. Optionally copy a student roster from any past exam.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateNewExam} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="new-exam-name">Exam Name *</Label>
                <Input
                  id="new-exam-name"
                  value={newExamName}
                  onChange={(e) => setNewExamName(e.target.value)}
                  placeholder="e.g. Second Terminal Examination"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-exam-year">Academic Year</Label>
                <Input
                  id="new-exam-year"
                  value={newExamYear}
                  onChange={(e) => setNewExamYear(e.target.value)}
                  placeholder="2083 / 2026"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="new-exam-bs">Date (BS)</Label>
                <Input
                  id="new-exam-bs"
                  value={newExamDateBS}
                  onChange={(e) => {
                    const bs = e.target.value;
                    setNewExamDateBS(bs);
                    const ad = convertBsToAd(bs);
                    if (ad) setNewExamDateAD(ad);
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-exam-ad">Date (AD)</Label>
                <Input
                  id="new-exam-ad"
                  type="date"
                  value={newExamDateAD}
                  onChange={(e) => {
                    const ad = e.target.value;
                    setNewExamDateAD(ad);
                    const bs = convertAdToBs(ad);
                    if (bs) setNewExamDateBS(bs);
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-exam-shift">Shift</Label>
                <Input
                  id="new-exam-shift"
                  value={newExamShift}
                  onChange={(e) => setNewExamShift(e.target.value)}
                  placeholder="Morning"
                />
              </div>
            </div>

            <div className="rounded-lg border bg-muted/30 p-3 space-y-2 text-xs">
              <p className="font-semibold text-slate-900">Reuse Options</p>
              <div className="text-slate-600 space-y-1">
                <div>✓ Reuse School Rooms ({state.rooms.length} rooms linked automatically)</div>
                <div>✓ Reuse Staff / Invigilator Roster ({(state.staff ?? []).length} staff linked automatically)</div>
              </div>
              <div className="pt-1 space-y-1">
                <Label htmlFor="copy-students-select" className="text-xs">
                  Copy Student Roster from Previous Exam
                </Label>
                <Select
                  value={copyFromExamId}
                  onValueChange={(v) => {
                    if (v) setCopyFromExamId(v);
                  }}
                >
                  <SelectTrigger id="copy-students-select" className="h-8 text-xs bg-white">
                    <span className="truncate">
                      {copyFromExamId === 'NONE'
                        ? 'Start with Empty Student Roster'
                        : (() => {
                            const ex = exams.find((x) => x.id === copyFromExamId);
                            return ex ? `${ex.exam_name} (${ex.academic_year || ex.status})` : 'Select Exam';
                          })()}
                    </span>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Start with Empty Student Roster</SelectItem>
                    {exams.map((ex) => (
                      <SelectItem key={ex.id} value={ex.id}>
                        {ex.exam_name} {ex.academic_year ? `• ${ex.academic_year}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNewExamOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={creatingExam}>
                {creatingExam && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Create Exam
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
