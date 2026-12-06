import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  FileSpreadsheet,
  GraduationCap,
  LayoutGrid,
  Printer,
  ShieldCheck,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

const FEATURES = [
  {
    title: 'Anti-Cheating Auto-Seat Engine',
    description:
      'Automatically interleaves classes, sections, or subjects across benches so no two neighbors share the same paper.',
    icon: Sparkles,
    gradient: 'from-indigo-500 to-blue-600',
    bg: 'bg-indigo-50/80 border-indigo-200/80',
    iconBg: 'bg-indigo-600 text-white',
  },
  {
    title: 'Unlimited Blocks & Rooms',
    description:
      'Add Block A, Block B, Block C, or custom buildings. Import rooms in bulk from CSV/Excel with bench & seat counts.',
    icon: Building2,
    gradient: 'from-emerald-500 to-teal-600',
    bg: 'bg-emerald-50/80 border-emerald-200/80',
    iconBg: 'bg-emerald-600 text-white',
  },
  {
    title: 'Bulk Student Roster & Finder',
    description:
      'Upload hundreds of students via CSV or Excel paste, sort numerically by roll number, edit inline, and detect duplicates.',
    icon: Users,
    gradient: 'from-amber-500 to-orange-600',
    bg: 'bg-amber-50/80 border-amber-200/80',
    iconBg: 'bg-amber-600 text-white',
  },
  {
    title: 'No-Repeat Guard Duty Rotation',
    description:
      'Schedule exam days and auto-assign invigilators with balanced workloads, zero same-room repeats, and subject-conflict avoidance.',
    icon: ShieldCheck,
    gradient: 'from-rose-500 to-pink-600',
    bg: 'bg-rose-50/80 border-rose-200/80',
    iconBg: 'bg-rose-600 text-white',
  },
  {
    title: 'Nepali BS ↔ AD Auto-Sync',
    description:
      'Built for Nepali schools & colleges with BS-first date display and automatic bidirectional AD/BS conversion.',
    icon: CalendarDays,
    gradient: 'from-violet-500 to-purple-600',
    bg: 'bg-violet-50/80 border-violet-200/80',
    iconBg: 'bg-violet-600 text-white',
  },
  {
    title: 'Print A4 Slips & 5-Tab Excel',
    description:
      'Print A4 Attendance Sheets, Door Charts, Visual Maps, Master Summary, Guard Duty Cards, and live-formula .xlsx workbooks.',
    icon: Printer,
    gradient: 'from-cyan-500 to-sky-600',
    bg: 'bg-cyan-50/80 border-cyan-200/80',
    iconBg: 'bg-cyan-600 text-white',
  },
];

const STEPS = [
  {
    step: '01',
    title: 'Add Rooms & Import Students',
    detail:
      'Set up your blocks, benches, and seats per bench, then upload your student CSV or paste straight from Excel.',
    color: 'text-indigo-600 bg-indigo-100 border-indigo-200',
  },
  {
    step: '02',
    title: 'Auto-Arrange Seats & Guards',
    detail:
      'Click Auto-Arrange for anti-cheating seating and Auto-Assign Guard Duty for fair, no-repeat invigilator rotation.',
    color: 'text-emerald-600 bg-emerald-100 border-emerald-200',
  },
  {
    step: '03',
    title: 'Print A4 Slips & Export .xlsx',
    detail:
      'Print Room Attendance Sheets, Door Charts, and Guard Duty Cards — or download the 5-tab formula Excel workbook. Done!',
    color: 'text-amber-600 bg-amber-100 border-amber-200',
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-indigo-50/60 via-white to-emerald-50/40 text-foreground">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b bg-white/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-sm">
              <GraduationCap className="h-5 w-5" />
            </div>
            <span className="font-bold text-base sm:text-lg tracking-tight">
              Exam Hall Manager
            </span>
          </div>

          <div className="flex items-center gap-3">
            <a
              href="#features"
              className="hidden sm:inline-block text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              Features
            </a>
            <a
              href="#workflow"
              className="hidden sm:inline-block text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              How It Works
            </a>
            <Link href="/app">
              <Button
                size="sm"
                className="bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white shadow-sm"
              >
                Get Started Free
                <ArrowRight className="h-4 w-4 ml-1.5" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-12 pb-16 sm:pt-20 sm:pb-24">
        <div className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-indigo-300/30 blur-3xl" />
        <div className="pointer-events-none absolute top-12 -right-24 h-80 w-80 rounded-full bg-rose-300/25 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 h-64 w-96 rounded-full bg-emerald-300/20 blur-3xl" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <Badge className="bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-0 px-3 py-1 text-xs font-medium shadow-xs">
              <Zap className="h-3.5 w-3.5 mr-1.5" />
              100% Free • No Login / Signup • Instant A4 Print &amp; Excel
            </Badge>

            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.12] text-slate-900">
              Exam Hall Seating &amp;{' '}
              <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-rose-500 bg-clip-text text-transparent">
                Guard Duty
              </span>
              , Automated in Seconds.
            </h1>

            <p className="text-base sm:text-lg text-slate-600 max-w-2xl leading-relaxed">
              Built for schools and colleges. Import your student roster, arrange
              anti-cheating seats across any number of blocks, schedule no-repeat
              invigilator duties, and print ready-to-use A4 slips — right in your
              browser with zero account setup.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link href="/app">
                <Button
                  size="lg"
                  className="h-12 px-7 text-base font-semibold bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white shadow-lg shadow-indigo-500/25 cursor-pointer"
                >
                  Get Started Free
                  <ArrowRight className="h-5 w-5 ml-2" />
                </Button>
              </Link>
              <a href="#workflow">
                <Button size="lg" variant="outline" className="h-12 px-6 text-base bg-white/80">
                  See How It Works
                </Button>
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs sm:text-sm text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                No Authentication Needed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Nepali BS ↔ AD Auto-Sync
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Auto-Saves Locally
              </span>
            </div>
          </div>

          {/* Colorful Interactive Preview Mockup */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border bg-white/90 backdrop-blur shadow-xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b pb-3">
                <div className="flex items-center gap-2">
                  <LayoutGrid className="h-4 w-4 text-indigo-600" />
                  <span className="font-bold text-sm">Room A-101 • Live Preview</span>
                </div>
                <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[11px]">
                  0 Same-Class Neighbors
                </Badge>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { bench: 'Bench 1', left: '801 • Class 8', right: '901 • Class 9', lc: 'bg-blue-50 border-blue-200 text-blue-900', rc: 'bg-emerald-50 border-emerald-200 text-emerald-900' },
                  { bench: 'Bench 2', left: '1001 • Class 10', right: '802 • Class 8', lc: 'bg-amber-50 border-amber-200 text-amber-900', rc: 'bg-blue-50 border-blue-200 text-blue-900' },
                  { bench: 'Bench 3', left: '902 • Class 9', right: '1002 • Class 10', lc: 'bg-emerald-50 border-emerald-200 text-emerald-900', rc: 'bg-amber-50 border-amber-200 text-amber-900' },
                  { bench: 'Bench 4', left: '803 • Class 8', right: '903 • Class 9', lc: 'bg-blue-50 border-blue-200 text-blue-900', rc: 'bg-emerald-50 border-emerald-200 text-emerald-900' },
                ].map((b) => (
                  <div key={b.bench} className="rounded-xl border p-2 bg-slate-50/70 space-y-1.5">
                    <div className="text-[10px] font-semibold text-slate-500">{b.bench}</div>
                    <div className="grid grid-cols-2 gap-1.5 text-[10px] font-semibold">
                      <div className={`rounded-md border px-1.5 py-1.5 ${b.lc}`}>{b.left}</div>
                      <div className={`rounded-md border px-1.5 py-1.5 ${b.rc}`}>{b.right}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <Printer className="h-3.5 w-3.5 text-rose-600" />
                  A4 Slips &amp; Guard Cards
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                  5-Tab Formula .xlsx
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section id="features" className="py-16 bg-white/80 border-y">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <Badge variant="secondary" className="text-xs">
              Everything Included
            </Badge>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Built for Real School &amp; College Exam Days
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground">
              From importing student lists to printing door charts and invigilator duty cards — every step is fast, visual, and printable.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className={`rounded-2xl border p-6 transition-all hover:shadow-md ${f.bg}`}
                >
                  <div
                    className={`h-11 w-11 rounded-xl flex items-center justify-center shadow-sm mb-4 ${f.iconBg}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-bold text-base mb-1.5 text-slate-900">{f.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{f.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3-Step Workflow */}
      <section id="workflow" className="py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <Badge variant="secondary" className="text-xs">
              Simple 3-Step Workflow
            </Badge>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Open, Arrange, Print — Work Finished
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {STEPS.map((s) => (
              <div
                key={s.step}
                className="rounded-2xl border bg-white p-6 shadow-xs space-y-3"
              >
                <span
                  className={`inline-flex items-center justify-center rounded-lg border px-2.5 py-1 text-xs font-bold ${s.color}`}
                >
                  Step {s.step}
                </span>
                <h3 className="font-bold text-lg text-slate-900">{s.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{s.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom CTA Banner */}
      <section className="py-12 px-4 sm:px-6">
        <div className="max-w-5xl mx-auto rounded-3xl bg-gradient-to-r from-indigo-600 via-violet-600 to-rose-500 p-8 sm:p-12 text-center text-white shadow-xl space-y-5">
          <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight">
            Ready to Arrange Your Next Exam?
          </h2>
          <p className="text-sm sm:text-base text-white/90 max-w-xl mx-auto">
            Launch the full system right now — no login, no password, no installation. Just arrange, print, and you&apos;re done.
          </p>
          <div>
            <Link href="/app">
              <Button
                size="lg"
                className="h-12 px-8 text-base font-bold bg-white text-indigo-700 hover:bg-slate-100 shadow-md cursor-pointer"
              >
                Get Started Free
                <ArrowRight className="h-5 w-5 ml-2" />
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t py-6 text-center text-xs text-muted-foreground bg-white/60">
        Exam Hall Management &amp; Auto-Seat Arrangement System • Runs 100% in your browser
      </footer>
    </div>
  );
}
