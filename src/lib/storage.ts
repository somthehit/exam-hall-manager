import {
  ArrangementRules,
  ExamScheduleDay,
  ExamState,
  Room,
  StaffMember,
  Student,
  ExamMeta,
} from '@/types/exam';
import { normalizeAdDate } from './nepaliDate';

const STORAGE_KEY = 'exam_hall_management_state_v1';

export const DEFAULT_ARRANGEMENT_RULES: ArrangementRules = {
  strategy: 'interleaved',
  orderBy: 'roll',
  rollOrder: 'ascending',
  separationMode: 'different_class_bench',
  fillMode: 'pack_rooms',
  seatDirection: 'left_to_right',
  roomMixMode: 'grouped_classes',
  blockClassPins: {},
  excludedClasses: [],
};

export interface StorageAdapter {
  load(): ExamState | null;
  save(state: ExamState): void;
  clear(): void;
}

export const DEFAULT_EXAM_META: ExamMeta = {
  institutionName: 'Model Secondary School',
  examTitle: 'Terminal Examination',
  academicYear: '2083 / 2026',
  examDateAD: '2026-12-03',
  examDateBS: '2083-08-18 BS',
  shiftTime: 'Morning (7:00 AM)',
  subjectOrNotes: 'Bring Admit Card & Geometry Box. No electronic devices allowed.',
};

export const DEFAULT_ROOMS: Room[] = [
  {
    id: 'room-a-101',
    block: 'Block A',
    roomNumber: 'A-101',
    floor: 'Ground',
    benches: 6,
    seatsPerBench: 2,
    columns: 3,
    isActive: true,
  },
  {
    id: 'room-a-102',
    block: 'Block A',
    roomNumber: 'A-102',
    floor: 'Ground',
    benches: 6,
    seatsPerBench: 2,
    columns: 3,
    isActive: true,
  },
  {
    id: 'room-b-201',
    block: 'Block B',
    roomNumber: 'B-201',
    floor: '1st Floor',
    benches: 6,
    seatsPerBench: 2,
    columns: 3,
    isActive: true,
  },
  {
    id: 'room-b-202',
    block: 'Block B',
    roomNumber: 'B-202',
    floor: '1st Floor',
    benches: 6,
    seatsPerBench: 2,
    columns: 3,
    isActive: true,
  },
];

export function createSampleStudents(): Student[] {
  const sampleData: Array<[string, string, string, string]> = [
    ['801', 'Aarav Chaudhary', 'Class 8', 'A'],
    ['802', 'Binita Rana', 'Class 8', 'A'],
    ['803', 'Dipesh Tharu', 'Class 8', 'A'],
    ['804', 'Gita Joshi', 'Class 8', 'A'],
    ['805', 'Hemant Bohara', 'Class 8', 'A'],
    ['806', 'Kabita Bist', 'Class 8', 'A'],
    ['807', 'Manish Saud', 'Class 8', 'B'],
    ['808', 'Nirmala Pant', 'Class 8', 'B'],
    ['809', 'Rajan Budha', 'Class 8', 'B'],
    ['810', 'Sarita Thapa', 'Class 8', 'B'],
    ['901', 'Prakash Dhami', 'Class 9', 'A'],
    ['902', 'Roshni Awasthi', 'Class 9', 'A'],
    ['903', 'Sagar Bhatt', 'Class 9', 'A'],
    ['904', 'Sita Mahata', 'Class 9', 'A'],
    ['905', 'Suresh Kunwar', 'Class 9', 'A'],
    ['906', 'Tulsi Bhandari', 'Class 9', 'A'],
    ['907', 'Umesh Rawal', 'Class 9', 'B'],
    ['908', 'Yashoda Karki', 'Class 9', 'B'],
    ['909', 'Tekendra Bam', 'Class 9', 'B'],
    ['910', 'Uma Singh', 'Class 9', 'B'],
    ['1001', 'Anil Tamang', 'Class 10', 'A'],
    ['1002', 'Bhawana Ojha', 'Class 10', 'A'],
    ['1003', 'Chandra BK', 'Class 10', 'A'],
    ['1004', 'Devi Air', 'Class 10', 'A'],
    ['1005', 'Ishwor Nepali', 'Class 10', 'A'],
    ['1006', 'Janaki Rokaya', 'Class 10', 'A'],
    ['1007', 'Kamal Chand', 'Class 10', 'B'],
    ['1008', 'Laxmi Shahi', 'Class 10', 'B'],
    ['1009', 'Mohan Khadka', 'Class 10', 'B'],
    ['1010', 'Pabitra Kathayat', 'Class 10', 'B'],
  ];

  return sampleData.map(([rollNumber, name, className, section]) => {
    // Board-style symbol number, kept separate from the class roll number
    const classNo = className.match(/\d+/)?.[0] ?? '0';
    const symbolNumber = `${classNo}${rollNumber.padStart(4, '0')}`;
    return {
      id: `stu-${rollNumber}`,
      rollNumber,
      symbolNumber,
      name,
      className,
      section,
    };
  });
}

export function createSampleStaff(): StaffMember[] {
  return [
    { id: 'staff-1', name: 'Ramesh Adhikari', designation: 'Senior Teacher', phone: '9841000001', isActive: true },
    { id: 'staff-2', name: 'Sunita Gurung', designation: 'Lecturer', phone: '9841000002', isActive: true },
    { id: 'staff-3', name: 'Bikash Thapa', designation: 'Assistant Teacher', phone: '9841000003', isActive: true },
    { id: 'staff-4', name: 'Kamala Shrestha', designation: 'Senior Teacher', phone: '9841000004', isActive: true },
    { id: 'staff-5', name: 'Deepak Bhandari', designation: 'Lecturer', phone: '9841000005', isActive: true },
    { id: 'staff-6', name: 'Anita Karki', designation: 'Assistant Teacher', phone: '9841000006', isActive: true },
    { id: 'staff-7', name: 'Suman Poudel', designation: 'Teacher', phone: '9841000007', isActive: true },
    { id: 'staff-8', name: 'Meera Joshi', designation: 'Teacher', phone: '9841000008', isActive: true },
  ];
}

export function createSampleExamDays(): ExamScheduleDay[] {
  return [
    { id: 'day-1', dateAD: '2026-12-03', dateBS: '2083-08-18 BS', shift: 'Morning', subject: 'Mathematics' },
    { id: 'day-2', dateAD: '2026-12-04', dateBS: '2083-08-19 BS', shift: 'Morning', subject: 'Science' },
    { id: 'day-3', dateAD: '2026-12-05', dateBS: '2083-08-20 BS', shift: 'Morning', subject: 'English' },
    { id: 'day-4', dateAD: '2026-12-06', dateBS: '2083-08-21 BS', shift: 'Morning', subject: 'Social Studies' },
  ];
}

export function createDefaultExamState(): ExamState {
  return {
    meta: { ...DEFAULT_EXAM_META },
    rooms: DEFAULT_ROOMS.map((r) => ({ ...r })),
    students: createSampleStudents(),
    assignments: [],
    lastStrategy: 'interleaved',
    rules: { ...DEFAULT_ARRANGEMENT_RULES },
    rulePresets: [],
    lastArrangedAt: null,
    staff: createSampleStaff(),
    examDays: createSampleExamDays(),
    guardAssignments: [],
    guardsPerRoom: 1,
  };
}

export function createEmptyExamState(): ExamState {
  return {
    meta: {
      institutionName: '',
      examTitle: '',
      academicYear: '',
      examDateAD: new Date().toISOString().slice(0, 10),
      examDateBS: '',
      shiftTime: '',
      subjectOrNotes: '',
    },
    rooms: [],
    students: [],
    assignments: [],
    lastStrategy: 'interleaved',
    rules: { ...DEFAULT_ARRANGEMENT_RULES },
    rulePresets: [],
    lastArrangedAt: null,
    staff: [],
    examDays: [],
    guardAssignments: [],
    guardsPerRoom: 1,
  };
}

class LocalStorageAdapter implements StorageAdapter {
  load(): ExamState | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<ExamState>;
      if (!parsed || typeof parsed !== 'object') return null;
      return {
        meta: { ...DEFAULT_EXAM_META, ...(parsed.meta ?? {}) },
        rooms: Array.isArray(parsed.rooms) ? parsed.rooms : [],
        students: Array.isArray(parsed.students) ? parsed.students : [],
        assignments: Array.isArray(parsed.assignments) ? parsed.assignments : [],
        lastStrategy: parsed.lastStrategy ?? 'interleaved',
        rules: {
          ...DEFAULT_ARRANGEMENT_RULES,
          ...(parsed.rules ?? {}),
          strategy: parsed.rules?.strategy ?? parsed.lastStrategy ?? 'interleaved',
        },
        rulePresets: Array.isArray(parsed.rulePresets) ? parsed.rulePresets : [],
        lastArrangedAt: parsed.lastArrangedAt ?? null,
        staff: Array.isArray(parsed.staff) ? parsed.staff : [],
        examDays: Array.isArray(parsed.examDays)
          ? parsed.examDays.map((d) => ({
              ...d,
              dateAD: normalizeAdDate(d.dateAD),
            }))
          : [],
        guardAssignments: Array.isArray(parsed.guardAssignments) ? parsed.guardAssignments : [],
        guardsPerRoom: parsed.guardsPerRoom === 2 ? 2 : 1,
      };
    } catch {
      return null;
    }
  }

  save(state: ExamState): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota or private-browsing storage errors gracefully
    }
  }

  clear(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
}

export const examStorage: StorageAdapter = new LocalStorageAdapter();
