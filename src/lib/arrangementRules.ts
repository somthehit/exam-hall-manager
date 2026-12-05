import {
  ArrangementRules,
  ArrangementStrategy,
  RollOrderMode,
  RoomFillMode,
  RoomMixMode,
  SeatDirection,
  SeparationMode,
  StudentOrderField,
} from '@/types/exam';

export interface RuleOption<T extends string> {
  value: T;
  label: string;
  description: string;
}

export const STRATEGY_OPTIONS: RuleOption<ArrangementStrategy>[] = [
  {
    value: 'interleaved',
    label: 'Interleaved (Anti-Cheating)',
    description:
      'Fills seats so that neighbouring students on a bench belong to different classes (recommended).',
  },
  {
    value: 'block_split',
    label: 'Block Split',
    description:
      'Splits each class across the available blocks first, then interleaves students inside every block.',
  },
  {
    value: 'sequential',
    label: 'Sequential',
    description:
      'Fills seats class by class in roll order with no separation logic — simplest and most predictable.',
  },
];

export const ORDER_FIELD_OPTIONS: RuleOption<StudentOrderField>[] = [
  {
    value: 'roll',
    label: 'Roll Number',
    description: 'Order students inside each class by their roll number.',
  },
  {
    value: 'name',
    label: 'Student Name (Alphabetical)',
    description: 'Order students inside each class alphabetically by name instead of roll number.',
  },
];

export const ROLL_ORDER_OPTIONS: RuleOption<RollOrderMode>[] = [
  {
    value: 'ascending',
    label: 'Ascending',
    description: 'Lowest first — 1, 2, 3 … (or A, B, C … when ordering by name).',
  },
  {
    value: 'descending',
    label: 'Descending',
    description: 'Highest first — 10, 9, 8 … (or Z, Y, X … when ordering by name).',
  },
  {
    value: 'zigzag',
    label: 'Zigzag',
    description: 'Alternates low, high, low, high so nearby roll numbers are split apart.',
  },
  {
    value: 'shuffled',
    label: 'Shuffled (Fixed)',
    description: 'Deterministic pseudo-random order — same seating every time for the same roster.',
  },
];

export const SEPARATION_OPTIONS: RuleOption<SeparationMode>[] = [
  {
    value: 'different_class_bench',
    label: 'Different Class per Bench',
    description: 'No two students on the same bench may belong to the same class.',
  },
  {
    value: 'different_class_and_section',
    label: 'Different Class + Section',
    description:
      'No two students on a bench may share both the same class and the same section.',
  },
  {
    value: 'different_subject_bench',
    label: 'Different Subject per Bench',
    description:
      'No two students on a bench may share the same subject (falls back to class when subject is empty).',
  },
  {
    value: 'one_per_bench_if_possible',
    label: 'One Student per Bench',
    description: 'Seats one student on every bench first, then fills the spare seats.',
  },
  {
    value: 'none',
    label: 'No Separation',
    description: 'Plain fill — classmates may sit together.',
  },
];

export const FILL_OPTIONS: RuleOption<RoomFillMode>[] = [
  {
    value: 'pack_rooms',
    label: 'Pack Rooms',
    description: 'Completely fills one room before opening the next room.',
  },
  {
    value: 'balanced_rooms',
    label: 'Balance Across Rooms',
    description: 'Spreads students evenly across all active rooms bench by bench.',
  },
];

export const ROOM_MIX_OPTIONS: RuleOption<RoomMixMode>[] = [
  {
    value: 'mixed_classes',
    label: 'Mix Classes in Every Room',
    description:
      'Every room receives a share of each class and section — best for distributing invigilation load.',
  },
  {
    value: 'grouped_classes',
    label: 'Group Classes by Room',
    description: 'Keeps each class together and fills room by room in class order.',
  },
];

export const SEAT_DIRECTION_OPTIONS: RuleOption<SeatDirection>[] = [
  {
    value: 'left_to_right',
    label: 'Left → Right',
    description: 'Fills each bench starting from the left-most seat.',
  },
  {
    value: 'right_to_left',
    label: 'Right → Left',
    description: 'Fills each bench starting from the right-most seat.',
  },
];

function labelOf<T extends string>(options: RuleOption<T>[], value: T): string {
  return options.find((o) => o.value === value)?.label ?? String(value);
}

function detailOf<T extends string>(options: RuleOption<T>[], value: T): string {
  return options.find((o) => o.value === value)?.description ?? '';
}

export interface RuleSummaryRow {
  label: string;
  value: string;
  detail: string;
}

/** Human-readable breakdown of every selected rule — used by the summary panel. */
export function describeRules(rules: ArrangementRules): RuleSummaryRow[] {
  const pins = Object.entries(rules.blockClassPins);
  const excluded = rules.excludedClasses.filter(Boolean);

  return [
    {
      label: 'Strategy',
      value: labelOf(STRATEGY_OPTIONS, rules.strategy),
      detail: detailOf(STRATEGY_OPTIONS, rules.strategy),
    },
    {
      label: 'Order Students By',
      value: labelOf(ORDER_FIELD_OPTIONS, rules.orderBy),
      detail: detailOf(ORDER_FIELD_OPTIONS, rules.orderBy),
    },
    {
      label: 'Order Direction',
      value: labelOf(ROLL_ORDER_OPTIONS, rules.rollOrder),
      detail: detailOf(ROLL_ORDER_OPTIONS, rules.rollOrder),
    },
    {
      label: 'Bench Separation',
      value: labelOf(SEPARATION_OPTIONS, rules.separationMode),
      detail: detailOf(SEPARATION_OPTIONS, rules.separationMode),
    },
    {
      label: 'Room Composition',
      value: labelOf(ROOM_MIX_OPTIONS, rules.roomMixMode),
      detail: detailOf(ROOM_MIX_OPTIONS, rules.roomMixMode),
    },
    {
      label: 'Room Fill Pattern',
      value: labelOf(FILL_OPTIONS, rules.fillMode),
      detail: detailOf(FILL_OPTIONS, rules.fillMode),
    },
    {
      label: 'Seat Direction',
      value: labelOf(SEAT_DIRECTION_OPTIONS, rules.seatDirection),
      detail: detailOf(SEAT_DIRECTION_OPTIONS, rules.seatDirection),
    },
    {
      label: 'Class → Block Pins',
      value:
        pins.length === 0
          ? 'None — every class can use any block'
          : pins.map(([cls, block]) => `${cls} → ${block}`).join(', '),
      detail: 'Pinned classes are only seated inside their assigned block.',
    },
    {
      label: 'Excluded Classes',
      value:
        excluded.length === 0
          ? 'None — all classes are seated'
          : `${excluded.join(', ')} (not seated)`,
      detail: 'Excluded classes are skipped entirely by Auto-Arrange.',
    },
  ];
}

/** Compact one-line description, e.g. "Interleaved · Roll ↑ · Mixed classes · Balanced". */
export function summarizeRules(rules: ArrangementRules): string {
  const direction: Record<RollOrderMode, string> = {
    ascending: '↑',
    descending: '↓',
    zigzag: '⇅',
    shuffled: '⤨',
  };
  const orderField = rules.orderBy === 'roll' ? 'Roll' : 'Name';
  const mix = rules.roomMixMode === 'mixed_classes' ? 'Mixed classes' : 'Grouped classes';
  const fill = rules.fillMode === 'pack_rooms' ? 'Packed rooms' : 'Balanced rooms';
  const seatDir = rules.seatDirection === 'left_to_right' ? 'L→R' : 'R→L';

  return [
    labelOf(STRATEGY_OPTIONS, rules.strategy),
    `${orderField} ${direction[rules.rollOrder]}`,
    labelOf(SEPARATION_OPTIONS, rules.separationMode),
    mix,
    fill,
    seatDir,
  ].join(' · ');
}

/** Structural comparison so the UI can flag unsaved/dirty customizations. */
export function rulesEqual(a: ArrangementRules, b: ArrangementRules): boolean {
  return (
    a.strategy === b.strategy &&
    a.orderBy === b.orderBy &&
    a.rollOrder === b.rollOrder &&
    a.separationMode === b.separationMode &&
    a.fillMode === b.fillMode &&
    a.seatDirection === b.seatDirection &&
    a.roomMixMode === b.roomMixMode &&
    JSON.stringify(a.blockClassPins) === JSON.stringify(b.blockClassPins) &&
    JSON.stringify([...a.excludedClasses].sort()) ===
      JSON.stringify([...b.excludedClasses].sort())
  );
}
