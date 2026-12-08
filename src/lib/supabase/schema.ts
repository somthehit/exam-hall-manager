import type { ArrangementRules, ExamShift, RulePreset } from '@/types/exam';

/** PostgreSQL UUID v4 string identifier */
export type UUID = string;

export type ExamStatus = 'draft' | 'active' | 'archived';

export interface ProfileRow {
  id: UUID;
  email: string | null;
  full_name: string;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface SchoolRow {
  id: UUID;
  owner_id: UUID;
  name: string;
  address: string;
  logo_url: string | null;
  signature_url: string | null;
  created_at: string;
}

export interface SchoolRoomRow {
  id: UUID;
  school_id: UUID;
  block: string;
  room_no: string;
  floor: string;
  benches: number;
  seats_per_bench: number;
  columns: number;
  is_active: boolean;
}

export interface SchoolStaffRow {
  id: UUID;
  school_id: UUID;
  name: string;
  designation: string;
  subjects: string;
  phone: string;
  is_active: boolean;
}

export interface ExamRow {
  id: UUID;
  school_id: UUID;
  exam_name: string;
  academic_year: string;
  exam_date_ad: string | null;
  exam_date_bs: string;
  shift: string;
  controller: string;
  status: ExamStatus;
  arrange_config: Partial<ArrangementRules>;
  guards_per_room: 1 | 2;
  rule_presets: RulePreset[];
  created_at: string;
  updated_at: string;
}

export interface ExamStudentRow {
  id: UUID;
  exam_id: UUID;
  school_id: UUID;
  roll_no: string;
  symbol_no: string;
  name: string;
  class_name: string;
  section: string;
  subject: string;
  remarks: string;
}

export interface ExamSeatAllocationRow {
  id: UUID;
  exam_id: UUID;
  school_id: UUID;
  room_id: UUID;
  student_id: UUID;
  bench_no: number;
  seat_idx: number;
  seat_label: string;
}

export interface ExamScheduleDayRow {
  id: UUID;
  exam_id: UUID;
  school_id: UUID;
  date_ad: string | null;
  date_bs: string;
  shift: ExamShift | string;
  subject: string;
  class_subjects: Record<string, string>;
}

export interface ExamGuardAssignmentRow {
  id: UUID;
  exam_id: UUID;
  school_id: UUID;
  schedule_day_id: UUID;
  room_id: UUID;
  primary_staff_id: UUID | null;
  assistant_staff_id: UUID | null;
  is_room_repeat_warning: boolean;
  is_subject_conflict_warning: boolean;
}

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: Omit<ProfileRow, 'full_name' | 'avatar_url' | 'created_at' | 'updated_at'> & {
          full_name?: string;
          avatar_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<ProfileRow, 'id'>>;
      };
      schools: {
        Row: SchoolRow;
        Insert: Omit<SchoolRow, 'id' | 'created_at' | 'address' | 'logo_url' | 'signature_url'> & {
          id?: UUID;
          address?: string;
          logo_url?: string | null;
          signature_url?: string | null;
          created_at?: string;
        };
        Update: Partial<Omit<SchoolRow, 'id' | 'owner_id'>>;
      };
      school_rooms: {
        Row: SchoolRoomRow;
        Insert: Omit<SchoolRoomRow, 'id' | 'block' | 'floor' | 'columns' | 'is_active'> & {
          id?: UUID;
          block?: string;
          floor?: string;
          columns?: number;
          is_active?: boolean;
        };
        Update: Partial<Omit<SchoolRoomRow, 'id' | 'school_id'>>;
      };
      school_staff: {
        Row: SchoolStaffRow;
        Insert: Omit<SchoolStaffRow, 'id' | 'designation' | 'subjects' | 'phone' | 'is_active'> & {
          id?: UUID;
          designation?: string;
          subjects?: string;
          phone?: string;
          is_active?: boolean;
        };
        Update: Partial<Omit<SchoolStaffRow, 'id' | 'school_id'>>;
      };
      exams: {
        Row: ExamRow;
        Insert: Omit<
          ExamRow,
          | 'id'
          | 'academic_year'
          | 'exam_date_ad'
          | 'exam_date_bs'
          | 'shift'
          | 'controller'
          | 'status'
          | 'arrange_config'
          | 'guards_per_room'
          | 'rule_presets'
          | 'created_at'
          | 'updated_at'
        > & {
          id?: UUID;
          academic_year?: string;
          exam_date_ad?: string | null;
          exam_date_bs?: string;
          shift?: string;
          controller?: string;
          status?: ExamStatus;
          arrange_config?: Partial<ArrangementRules>;
          guards_per_room?: 1 | 2;
          rule_presets?: RulePreset[];
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<ExamRow, 'id' | 'school_id'>>;
      };
      exam_students: {
        Row: ExamStudentRow;
        Insert: Omit<ExamStudentRow, 'id' | 'symbol_no' | 'section' | 'subject' | 'remarks'> & {
          id?: UUID;
          symbol_no?: string;
          section?: string;
          subject?: string;
          remarks?: string;
        };
        Update: Partial<Omit<ExamStudentRow, 'id' | 'exam_id' | 'school_id'>>;
      };
      exam_seat_allocations: {
        Row: ExamSeatAllocationRow;
        Insert: Omit<ExamSeatAllocationRow, 'id'> & { id?: UUID };
        Update: Partial<Omit<ExamSeatAllocationRow, 'id' | 'exam_id' | 'school_id'>>;
      };
      exam_schedule_days: {
        Row: ExamScheduleDayRow;
        Insert: Omit<
          ExamScheduleDayRow,
          'id' | 'date_ad' | 'date_bs' | 'shift' | 'subject' | 'class_subjects'
        > & {
          id?: UUID;
          date_ad?: string | null;
          date_bs?: string;
          shift?: ExamShift | string;
          subject?: string;
          class_subjects?: Record<string, string>;
        };
        Update: Partial<Omit<ExamScheduleDayRow, 'id' | 'exam_id' | 'school_id'>>;
      };
      exam_guard_assignments: {
        Row: ExamGuardAssignmentRow;
        Insert: Omit<
          ExamGuardAssignmentRow,
          | 'id'
          | 'primary_staff_id'
          | 'assistant_staff_id'
          | 'is_room_repeat_warning'
          | 'is_subject_conflict_warning'
        > & {
          id?: UUID;
          primary_staff_id?: UUID | null;
          assistant_staff_id?: UUID | null;
          is_room_repeat_warning?: boolean;
          is_subject_conflict_warning?: boolean;
        };
        Update: Partial<Omit<ExamGuardAssignmentRow, 'id' | 'exam_id' | 'school_id'>>;
      };
    };
  };
}
