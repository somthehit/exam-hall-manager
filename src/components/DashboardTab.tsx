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
  Save,
  Sparkles,
  Trash2,
  Users,
  X,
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
} from '@/components/ui/select';
import {
  ArrangementRules,
  ExamMeta,
  ExamState,
  RulePreset,
} from '@/types/exam';
import {
  countAdjacentSameClassWarnings,
  getClassColor,
  getRoomCapacity,
  getTotalCapacity,
  getUniqueBlocks,
} from '@/lib/seatingEngine';
import { DEFAULT_ARRANGEMENT_RULES } from '@/lib/storage';
import {
  FILL_OPTIONS,
  ORDER_FIELD_OPTIONS,
  ROLL_ORDER_OPTIONS,
  ROOM_MIX_OPTIONS,
  RuleOption,
  SEAT_DIRECTION_OPTIONS,
  SEPARATION_OPTIONS,
  STRATEGY_OPTIONS,
  describeRules,
  summarizeRules,
} from '@/lib/arrangementRules';
import { exportExamWorkbook } from '@/lib/excelIO';
import { convertAdToBs, convertBsToAd } from '@/lib/nepaliDate';
import { toast } from 'sonner';

interface DashboardTabProps {
  state: ExamState;
  onUpdateMeta: (meta: ExamMeta) => void;
  onRunAutoArrange: (rules: ArrangementRules) => void;
  onUpdateRules: (
    rules: ArrangementRules | ((prev: ArrangementRules) => ArrangementRules)
  ) => void;
  onUpdateRulePresets: (presets: RulePreset[]) => void;
  onClearAssignments: () => void;
  onNavigateTab: (tab: string) => void;
}

/** A visible radio-card group — every option and its explanation is always shown. */
function RuleOptionGroup<T extends string>({
  title,
  hint,
  options,
  value,
  onChange,
}: {
  title: string;
  hint?: string;
  options: RuleOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <p className="text-sm font-semibold leading-none">{title}</p>
        {hint && <span className="text-[11px] text-muted-foreground">{hint}</span>}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.value)}
              className={`text-left rounded-lg border p-2.5 transition-all cursor-pointer ${
                active
                  ? 'border-indigo-500 bg-indigo-50/80 ring-1 ring-indigo-400/40 shadow-xs'
                  : 'bg-card hover:bg-indigo-50/30 hover:border-indigo-200'
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`h-3.5 w-3.5 shrink-0 rounded-full border flex items-center justify-center ${
                    active ? 'border-indigo-600' : 'border-muted-foreground/40'
                  }`}
                >
                  {active && <span className="h-2 w-2 rounded-full bg-indigo-600" />}
                </span>
                <span className={`text-xs font-semibold ${active ? 'text-indigo-950' : ''}`}>
                  {option.label}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-1 leading-snug">
                {option.description}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DashboardTab({
  state,
  onUpdateMeta,
  onRunAutoArrange,
  onUpdateRules,
  onUpdateRulePresets,
  onClearAssignments,
  onNavigateTab,
}: DashboardTabProps) {
  const rules = state.rules;
  const rulePresets = state.rulePresets ?? [];
  const [presetName, setPresetName] = React.useState('');

  const updateRules = (
    patch: Partial<ArrangementRules> | ((prev: ArrangementRules) => Partial<ArrangementRules>)
  ) => {
    onUpdateRules((prev) => ({ ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) }));
  };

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

  const savePreset = () => {
    const name = presetName.trim();
    if (!name) {
      toast.error('Give the custom rule preset a name first.');
      return;
    }
    const preset: RulePreset = {
      id: `preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      rules: {
        ...rules,
        blockClassPins: { ...rules.blockClassPins },
        excludedClasses: [...rules.excludedClasses],
      },
      createdAt: new Date().toISOString(),
    };
    onUpdateRulePresets([
      ...rulePresets.filter((p) => p.name.trim().toLowerCase() !== name.toLowerCase()),
      preset,
    ]);
    setPresetName('');
    toast.success(`Custom rule preset "${name}" saved.`);
  };

  const loadPreset = (preset: RulePreset) => {
    onUpdateRules({ ...DEFAULT_ARRANGEMENT_RULES, ...preset.rules });
    toast.success(`Loaded rule preset "${preset.name}".`);
  };

  const deletePreset = (preset: RulePreset) => {
    onUpdateRulePresets(rulePresets.filter((p) => p.id !== preset.id));
    toast.info(`Deleted rule preset "${preset.name}".`);
  };

  const summaryRows = describeRules(rules);

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-gradient-to-br from-indigo-100/90 via-white to-blue-100/80 border-indigo-200 shadow-sm">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-semibold text-indigo-950">
              Total Students
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs">
              <Users className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-extrabold text-slate-900">{state.students.length}</div>
            <p className="text-xs text-slate-700 mt-1">
              Across {classBreakdown.length} class{classBreakdown.length === 1 ? '' : 'es'}
            </p>
          </CardContent>
        </Card>

        <Card className="bg-gradient-to-br from-emerald-100/90 via-white to-teal-100/80 border-emerald-200 shadow-sm">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-semibold text-emerald-950">
              Active Seat Capacity
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-xs">
              <Building2 className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-extrabold text-slate-900">{totalCapacity}</div>
            <p className="text-xs text-slate-700 mt-1">
              {activeRooms.length} active room{activeRooms.length === 1 ? '' : 's'} ({state.rooms.length} total)
            </p>
          </CardContent>
        </Card>

        <Card className="bg-gradient-to-br from-violet-100/90 via-white to-fuchsia-100/80 border-violet-200 shadow-sm">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-semibold text-violet-950">
              Seats Assigned
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-violet-600 text-white flex items-center justify-center shadow-xs">
              <LayoutGrid className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-extrabold text-slate-900">
              {assignedCount}
              <span className="text-sm font-semibold text-violet-800 ml-1.5">
                ({occupancyPct}%)
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-violet-200 overflow-hidden mt-2">
              <div
                className="h-full bg-gradient-to-r from-violet-600 to-fuchsia-600 transition-all duration-300"
                style={{ width: `${occupancyPct}%` }}
              />
            </div>
            <p className="text-xs text-slate-700 mt-1">
              {unassignedCount > 0 ? `${unassignedCount} unassigned` : 'All students seated'}
            </p>
          </CardContent>
        </Card>

        <Card
          className={`shadow-sm ${
            warnings > 0
              ? 'bg-gradient-to-br from-amber-100/90 via-white to-orange-100/80 border-amber-200'
              : 'bg-gradient-to-br from-cyan-100/90 via-white to-sky-100/80 border-cyan-200'
          }`}
        >
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-semibold text-slate-900">
              Anti-Cheating Status
            </CardTitle>
            {warnings === 0 ? (
              <div className="h-8 w-8 rounded-lg bg-cyan-600 text-white flex items-center justify-center shadow-xs">
                <CheckCircle2 className="h-4 w-4" />
              </div>
            ) : (
              <div className="h-8 w-8 rounded-lg bg-amber-500 text-white flex items-center justify-center shadow-xs">
                <AlertTriangle className="h-4 w-4" />
              </div>
            )}
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-extrabold text-slate-900">
              {state.assignments.length === 0 ? '—' : warnings === 0 ? 'Optimal' : `${warnings} Alerts`}
            </div>
            <p className="text-xs text-slate-700 mt-1">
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
        <Card className="lg:col-span-2 bg-white/95 border-t-4 border-t-indigo-600 shadow-sm text-slate-900">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <span className="h-7 w-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
                <Sparkles className="h-4 w-4" />
              </span>
              Auto-Seat Arrangement Engine
            </CardTitle>
            <CardDescription>
              Configure the seating rules below — every option is described in plain text. The
              engine then arranges seats exactly according to the selected rules.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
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

            {/* All rule groups — full text always visible */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-6 gap-y-5">
              <RuleOptionGroup
                title="Arrangement Strategy"
                hint="Core layout algorithm"
                options={STRATEGY_OPTIONS}
                value={rules.strategy}
                onChange={(strategy) => updateRules({ strategy })}
              />
              <RuleOptionGroup
                title="Order Students By"
                hint="Roll number or alphabetically"
                options={ORDER_FIELD_OPTIONS}
                value={rules.orderBy}
                onChange={(orderBy) => updateRules({ orderBy })}
              />
              <RuleOptionGroup
                title="Order Direction"
                hint="Ascending / descending / zigzag / shuffled"
                options={ROLL_ORDER_OPTIONS}
                value={rules.rollOrder}
                onChange={(rollOrder) => updateRules({ rollOrder })}
              />
              <RuleOptionGroup
                title="Bench Separation (Anti-Cheating)"
                hint="Who may sit together on a bench"
                options={SEPARATION_OPTIONS}
                value={rules.separationMode}
                onChange={(separationMode) => updateRules({ separationMode })}
              />
              <RuleOptionGroup
                title="Room Composition"
                hint="Mix classes in every room"
                options={ROOM_MIX_OPTIONS}
                value={rules.roomMixMode}
                onChange={(roomMixMode) => updateRules({ roomMixMode })}
              />
              <RuleOptionGroup
                title="Room Fill Pattern"
                hint="Used when classes are grouped"
                options={FILL_OPTIONS}
                value={rules.fillMode}
                onChange={(fillMode) => updateRules({ fillMode })}
              />
              <RuleOptionGroup
                title="Seat Direction"
                hint="Fill order inside each bench"
                options={SEAT_DIRECTION_OPTIONS}
                value={rules.seatDirection}
                onChange={(seatDirection) => updateRules({ seatDirection })}
              />
            </div>

            {/* Selected rule summary */}
            <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide">
                  Selected Rule Summary
                </p>
                <Button
                  variant="link"
                  size="sm"
                  className="h-auto p-0 text-xs"
                  onClick={() => onUpdateRules({ ...DEFAULT_ARRANGEMENT_RULES })}
                >
                  Reset to defaults
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground">{summarizeRules(rules)}</p>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
                {summaryRows.map((row) => (
                  <div key={row.label}>
                    <dt className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
                      {row.label}
                    </dt>
                    <dd className="text-xs font-medium mt-0.5">{row.value}</dd>
                    <p className="text-[11px] text-muted-foreground leading-snug">
                      {row.detail}
                    </p>
                  </div>
                ))}
              </dl>
            </div>

            {/* Custom rule presets */}
            <div className="rounded-lg border p-3 space-y-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide">
                  Custom Rule Presets ({rulePresets.length})
                </p>
                <span className="text-[11px] text-muted-foreground">
                  Save the rules above as a reusable preset for other exams.
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder="Preset name, e.g. Mixed + Alphabetical + Anti-Cheat"
                  className="h-8 text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  className="h-8 shrink-0"
                  onClick={savePreset}
                  disabled={!presetName.trim()}
                >
                  <Save className="h-3.5 w-3.5 mr-1.5" />
                  Save Current Rules
                </Button>
              </div>

              {rulePresets.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">
                  No custom presets yet — configure any rules above and save them under a name.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {rulePresets.map((preset) => (
                    <div
                      key={preset.id}
                      className="flex items-center gap-1 rounded-md border bg-card px-2 py-1 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => loadPreset(preset)}
                        className="font-medium hover:underline"
                        title="Apply this preset"
                      >
                        {preset.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => deletePreset(preset)}
                        className="text-muted-foreground hover:text-destructive"
                        title="Delete preset"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Advanced rules: exclusions + block pins */}
            <div className="pt-3 border-t space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
                  Advanced Rules
                  {rules.excludedClasses.length > 0 ||
                  Object.keys(rules.blockClassPins).length > 0
                    ? ' • customized'
                    : ''}
                </p>
              </div>

              {classBreakdown.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Add students to configure class exclusions and block pins.
                </p>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <Label>Excluded Classes (not seated in this plan)</Label>
                    <div className="flex flex-wrap gap-1.5">
                      {classBreakdown.map(([cls, count]) => {
                        const isExcluded = rules.excludedClasses.some(
                          (c) => c.trim().toLowerCase() === cls.trim().toLowerCase()
                        );
                        return (
                          <Button
                            key={cls}
                            type="button"
                            size="sm"
                            variant={isExcluded ? 'secondary' : 'outline'}
                            className={`h-7 text-xs ${isExcluded ? 'opacity-60 line-through' : ''}`}
                            title={
                              isExcluded
                                ? 'Click to include this class again'
                                : 'Click to exclude this class from seating'
                            }
                            onClick={() =>
                              updateRules((prev) => ({
                                excludedClasses: isExcluded
                                  ? prev.excludedClasses.filter(
                                      (c) =>
                                        c.trim().toLowerCase() !== cls.trim().toLowerCase()
                                    )
                                  : [...prev.excludedClasses, cls],
                              }))
                            }
                          >
                            {cls} ({count})
                          </Button>
                        );
                      })}
                    </div>
                    {rules.excludedClasses.length > 0 && (
                      <p className="text-[11px] text-amber-700">
                        {rules.excludedClasses.length} class(es) will be skipped by
                        Auto-Arrange.
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label>Class → Block Pins (force a class into one block)</Label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {classBreakdown.map(([cls]) => {
                        const pinned = rules.blockClassPins[cls] ?? '';
                        return (
                          <div
                            key={cls}
                            className="flex items-center gap-2 rounded-md border px-2.5 py-1.5"
                          >
                            <span className="text-xs font-medium truncate flex-1">{cls}</span>
                            <Select
                              value={pinned || '__ANY__'}
                              onValueChange={(v) => {
                                if (!v) return;
                                updateRules((prev) => {
                                  const next = { ...prev.blockClassPins };
                                  if (v === '__ANY__') delete next[cls];
                                  else next[cls] = v;
                                  return { blockClassPins: next };
                                });
                              }}
                            >
                              <SelectTrigger className="h-7 w-[130px] text-xs shrink-0">
                                <span className="flex flex-1 items-center text-left line-clamp-1">
                                  {pinned || 'Any Block'}
                                </span>
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__ANY__">Any Block</SelectItem>
                                {blocks.map((b) => (
                                  <SelectItem key={b} value={b}>
                                    {b}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        );
                      })}
                    </div>
                    {blocks.length === 0 && (
                      <p className="text-[11px] text-muted-foreground">
                        No active blocks found — add rooms first.
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <Button
                className="flex-1 bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white shadow-md shadow-indigo-500/20 cursor-pointer"
                onClick={() => onRunAutoArrange(rules)}
                disabled={activeRooms.length === 0 || state.students.length === 0}
              >
                <Play className="h-4 w-4 mr-1.5" />
                Auto-Arrange With These Rules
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

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-xs text-muted-foreground">
              <span>
                {state.lastArrangedAt
                  ? `Last arranged: ${new Date(state.lastArrangedAt).toLocaleString()}`
                  : 'No seating plan generated yet.'}
              </span>
              <div className="flex items-center gap-3 flex-wrap">
                {assignedCount > 0 && (
                  <Button
                    size="sm"
                    className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer"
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
        <Card className="bg-white/95 border-t-4 border-t-emerald-500 shadow-sm text-slate-900">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <span className="h-7 w-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <Building2 className="h-4 w-4" />
              </span>
              Blocks Summary ({blocks.length} {blocks.length === 1 ? 'Block' : 'Blocks'})
            </CardTitle>
            <CardDescription>Live capacity &amp; occupancy breakdown</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-md border overflow-hidden text-xs">
              <table className="w-full">
                <thead className="bg-emerald-50 text-emerald-950">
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
                        <td className="px-2.5 py-2 font-medium text-slate-900">{b.name}</td>
                        <td className="text-right px-2 py-2 text-slate-700">{b.roomCount}</td>
                        <td className="text-right px-2 py-2 text-slate-700">{b.capacity}</td>
                        <td className="text-right px-2 py-2 font-semibold text-slate-900">{b.occupied}</td>
                        <td className="text-right px-2 py-2 text-slate-600">{b.remaining}</td>
                        <td className="text-right px-2.5 py-2 font-medium text-emerald-700">{b.pct}%</td>
                      </tr>
                    ))
                  )}
                  <tr className="bg-emerald-100/70 text-emerald-950 font-bold">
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
                  {classBreakdown.map(([cls, count]) => {
                    const sortedCls = classBreakdown.map(([c]) => c);
                    const color = getClassColor(cls, sortedCls);
                    return (
                      <Badge key={cls} variant="outline" className={`text-xs ${color.badge}`}>
                        {cls}: {count}
                      </Badge>
                    );
                  })}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Exam Metadata Form */}
      <Card className="bg-white/95 border-t-4 border-t-amber-500 shadow-sm text-slate-900">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <span className="h-7 w-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
              <Calendar className="h-4 w-4" />
            </span>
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
              <Label htmlFor="meta-bs">Exam Date (BS) — Main</Label>
              <Input
                id="meta-bs"
                value={state.meta.examDateBS}
                onChange={(e) => {
                  const bs = e.target.value;
                  const ad = convertBsToAd(bs);
                  onUpdateMeta({
                    ...state.meta,
                    examDateBS: bs,
                    ...(ad ? { examDateAD: ad } : {}),
                  });
                }}
                placeholder="e.g. 2083-08-20 BS"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="meta-ad">Exam Date (AD)</Label>
              <Input
                id="meta-ad"
                type="date"
                value={state.meta.examDateAD}
                onChange={(e) => {
                  const ad = e.target.value;
                  const bs = convertAdToBs(ad);
                  onUpdateMeta({
                    ...state.meta,
                    examDateAD: ad,
                    ...(bs ? { examDateBS: bs } : {}),
                  });
                }}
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
