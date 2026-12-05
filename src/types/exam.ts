export type BlockId = string;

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
  rollNumber: string;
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
  lastArrangedAt: string | null;
}
