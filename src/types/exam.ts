export type BlockId = string;
export type BlockName = BlockId;

export interface StaffMember {
  id: string;
  name: string;
  designation?: string;
  /** Comma-separated subjects taught by this staff member (e.g. "Math, Science") */
  subjects?: string;
  phone?: string;
  isActive: boolean;
}

export type ExamShift = 'Morning' | 'Day' | 'Afternoon';

export interface ExamScheduleDay {
  id: string;
  dateAD: string;
  dateBS?: string;
  shift: ExamShift;
  subject?: string;
  /** Class-wise subject mapping for this exam day, e.g. { "Class 1": "Math", "Class 6": "Nepali" } */
  classSubjects?: Record<string, string>;
}

export interface GuardAssignment {
  id: string;
  scheduleDayId: string;
  block: BlockName;
  roomId: string;
  roomNo: string;
  primaryStaffId: string;
  assistantStaffId?: string;
  isRoomRepeatWarning?: boolean;
  isSubjectConflictWarning?: boolean;
}

export interface GuardRosterResult {
  assignments: GuardAssignment[];
  shortageWarnings: string[];
  repeatWarningCount: number;
  generatedAt: string;
}

export interface ExamMeta {
  institutionName: string;
  examTitle: string;
  academicYear: string;
  examDateAD: string;
  examDateBS: string;
  shiftTime: string;
  subjectOrNotes: string;
}

export interface Room {
  id: string;
  block: BlockId;
  roomNumber: string;
  floor: string;
  benches: number;
  seatsPerBench: number;
  columns: number;
  isActive: boolean;
}

export interface Student {
  id: string;
  /** Class / exam roll number (used for ordering and display) */
  rollNumber: string;
  /** Board / exam symbol number — kept separate from the roll number */
  symbolNumber?: string;
  name: string;
  className: string;
  section?: string;
  subject?: string;
}

export interface SeatAssignment {
  id: string;
  roomId: string;
  benchIndex: number; // 1-based
  seatIndex: number;  // 1-based
  studentId: string | null;
}

export type ArrangementStrategy = 'interleaved' | 'sequential' | 'block_split';

/** Field used to order students inside their class queue */
export type StudentOrderField = 'roll' | 'name';

export type RollOrderMode = 'ascending' | 'descending' | 'zigzag' | 'shuffled';

export type SeparationMode =
  | 'different_class_bench'
  | 'different_class_and_section'
  | 'different_subject_bench'
  | 'one_per_bench_if_possible'
  | 'none';

export type RoomFillMode = 'pack_rooms' | 'balanced_rooms';

export type SeatDirection = 'left_to_right' | 'right_to_left';

/** How classes are spread across rooms */
export type RoomMixMode = 'mixed_classes' | 'grouped_classes';

export interface ArrangementRules {
  strategy: ArrangementStrategy;
  /** Sort students inside each class by roll number or alphabetically by name */
  orderBy: StudentOrderField;
  /** Direction used for the chosen order field */
  rollOrder: RollOrderMode;
  /** Anti-cheating separation rule applied on every bench */
  separationMode: SeparationMode;
  /** How students spread across rooms */
  fillMode: RoomFillMode;
  /** Direction used to fill the seats of each bench */
  seatDirection: SeatDirection;
  /** Every room gets a share of every class/section, or classes stay grouped */
  roomMixMode: RoomMixMode;
  /** Optional mapping of className -> blockName (e.g. { "Class 8": "Block B" }) */
  blockClassPins: Record<string, string>;
  /** Classes temporarily excluded from this exam session */
  excludedClasses: string[];
}

/** Named, reusable set of arrangement rules created by the user */
export interface RulePreset {
  id: string;
  name: string;
  rules: ArrangementRules;
  createdAt: string;
}

export interface ArrangementResult {
  assignments: SeatAssignment[];
  totalSeats: number;
  assignedCount: number;
  unassignedCount: number;
  unassignedStudents: Student[];
  adjacentSameClassWarnings: number;
  strategy: ArrangementStrategy;
  generatedAt: string;
}

export interface ExamState {
  meta: ExamMeta;
  rooms: Room[];
  students: Student[];
  assignments: SeatAssignment[];
  lastStrategy: ArrangementStrategy;
  rules: ArrangementRules;
  rulePresets: RulePreset[];
  lastArrangedAt: string | null;
  staff: StaffMember[];
  examDays: ExamScheduleDay[];
  guardAssignments: GuardAssignment[];
  guardsPerRoom: 1 | 2;
}
