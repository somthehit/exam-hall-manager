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
  LogIn,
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
    title: 'चिटिङ-रहित अटो सिट इन्जिन',
    description:
      'एउटै बेन्चमा एउटै कक्षा, सेक्सन वा विषयका विद्यार्थी सँगै नपर्ने गरी स्वतः सिट मिलाउँछ।',
    icon: Sparkles,
    bg: 'bg-indigo-50/80 border-indigo-200/80',
    iconBg: 'bg-indigo-600 text-white',
  },
  {
    title: 'असीमित ब्लक र कोठाहरू',
    description:
      'Block A, Block B, Block C वा नयाँ भवन थप्नुहोस्। CSV/Excel बाट एकैपटक धेरै कोठा र बेन्च आयात गर्नुहोस्।',
    icon: Building2,
    bg: 'bg-emerald-50/80 border-emerald-200/80',
    iconBg: 'bg-emerald-600 text-white',
  },
  {
    title: 'बल्क विद्यार्थी सूची र खोज',
    description:
      'CSV वा Excel बाट सयौँ विद्यार्थी एकैचोटि थप्नुहोस्, रोल नम्बर अनुसार मिलाउनुहोस्, एडिट गर्नुहोस् र डुप्लिकेट पत्ता लगाउनुहोस्।',
    icon: Users,
    bg: 'bg-amber-50/80 border-amber-200/80',
    iconBg: 'bg-amber-600 text-white',
  },
  {
    title: 'नदोहोरिने गार्ड ड्युटी रोटेसन',
    description:
      'परीक्षा दिन अनुसार निरीक्षक (गार्ड) को ड्युटी मिलाउँछ — एउटै कोठामा नदोहोरिने, बराबर ड्युटी र आफ्नै विषयमा नपर्ने व्यवस्था।',
    icon: ShieldCheck,
    bg: 'bg-rose-50/80 border-rose-200/80',
    iconBg: 'bg-rose-600 text-white',
  },
  {
    title: 'नेपाली वि.सं. ↔ ई.सं. अटो मिति',
    description:
      'नेपाली विद्यालय र कलेजका लागि वि.सं. (BS) मितिलाई मुख्य मितिका रूपमा राख्दै AD र BS स्वतः रूपान्तरण हुन्छ।',
    icon: CalendarDays,
    bg: 'bg-violet-50/80 border-violet-200/80',
    iconBg: 'bg-violet-600 text-white',
  },
  {
    title: 'A4 प्रिन्ट र ५-ट्याब Excel एक्सपोर्ट',
    description:
      'हाजिरी सिट, ढोका चार्ट, कोठा नक्सा, मास्टर समरी, गार्ड ड्युटी कार्ड प्रिन्ट र अटो-फर्म्युला .xlsx फाइल डाउनलोड गर्नुहोस्।',
    icon: Printer,
    bg: 'bg-cyan-50/80 border-cyan-200/80',
    iconBg: 'bg-cyan-600 text-white',
  },
];

const STEPS = [
  {
    step: '०१',
    title: 'कोठा थप्नुहोस् र विद्यार्थी अपलोड गर्नुहोस्',
    detail:
      'तपाईंको ब्लक, कोठा, बेन्च र सिट संख्या राख्नुहोस् अनि विद्यार्थीको CSV फाइल वा Excel बाट सिधै पेस्ट गर्नुहोस्।',
    color: 'text-indigo-600 bg-indigo-100 border-indigo-200',
  },
  {
    step: '०२',
    title: 'सिट र गार्ड ड्युटी अटो-मिलाउनुहोस्',
    detail:
      'Auto-Arrange थिचेर चिटिङ-रहित सिट मिलाउनुहोस् र Guard Duty बाट नदोहोरिने निरीक्षक तालिका बनाउनुहोस्।',
    color: 'text-emerald-600 bg-emerald-100 border-emerald-200',
  },
  {
    step: '०३',
    title: 'A4 स्लिप प्रिन्ट र .xlsx डाउनलोड गर्नुहोस्',
    detail:
      'कोठा हाजिरी सिट, ढोका चार्ट र गार्ड ड्युटी कार्ड प्रिन्ट गर्नुहोस् वा ५-ट्याब फर्म्युला Excel फाइल लिनुहोस् — काम सकियो!',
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
              परीक्षा हल व्यवस्थापन
            </span>
          </div>

          <div className="flex items-center gap-4">
            <a
              href="#features"
              className="hidden sm:inline-block text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              विशेषताहरू
            </a>
            <a
              href="#workflow"
              className="hidden sm:inline-block text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              कसरी काम गर्छ
            </a>
            <Link href="/login">
              <Button
                size="sm"
                className="gap-1.5 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white shadow-sm cursor-pointer"
              >
                <LogIn className="h-4 w-4" />
                लगइन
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
              १००% निःशुल्क • अतिथि रूपमा पनि प्रयोग • A4 प्रिन्ट र Excel तयार
            </Badge>

            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.18] text-slate-900">
              परीक्षा हल सिट र{' '}
              <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-rose-500 bg-clip-text text-transparent">
                गार्ड ड्युटी
              </span>{' '}
              व्यवस्थापन, अब सेकेन्डमै अटोमेटिक।
            </h1>

            <p className="text-base sm:text-lg text-slate-600 max-w-2xl leading-relaxed">
              नेपाली विद्यालय र कलेजहरूका लागि निर्मित। विद्यार्थी सूची अपलोड गर्नुहोस्,
              जुनसुकै ब्लकमा चिटिङ-रहित सिट मिलाउनुहोस्, नदोहोरिने निरीक्षक (गार्ड) ड्युटी
              तोक्नुहोस् र सिधै A4 स्लिप प्रिन्ट गर्नुहोस् — बिना लगइन अतिथि रूपमा सुरु
              गर्नुहोस्, वा खाता खोलेर क्लाउडमा सुरक्षित राख्नुहोस्।
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link href="/guest">
                <Button
                  size="lg"
                  className="h-12 px-7 text-base font-semibold bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white shadow-lg shadow-indigo-500/25 cursor-pointer"
                >
                  अतिथि रूपमा सुरु गर्नुहोस्
                  <ArrowRight className="h-5 w-5 ml-2" />
                </Button>
              </Link>
              <a href="#workflow">
                <Button size="lg" variant="outline" className="h-12 px-6 text-base bg-white/80">
                  कसरी काम गर्छ हेर्नुहोस्
                </Button>
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs sm:text-sm text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                लगइन बिना अतिथि मोड
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                वि.सं. ↔ ई.सं. अटो रूपान्तरण
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ब्राउजरमै अटो-सेभ हुने
              </span>
            </div>
          </div>

          {/* Colorful Interactive Preview Mockup */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border bg-white/90 backdrop-blur shadow-xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b pb-3">
                <div className="flex items-center gap-2">
                  <LayoutGrid className="h-4 w-4 text-indigo-600" />
                  <span className="font-bold text-sm">कोठा A-101 • प्रत्यक्ष नमुना</span>
                </div>
                <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[11px]">
                  एउटै कक्षा सँगै नपरेको
                </Badge>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {[
                  {
                    bench: 'बेन्च १',
                    left: '८०१ • कक्षा ८',
                    right: '९०१ • कक्षा ९',
                    lc: 'bg-blue-50 border-blue-200 text-blue-900',
                    rc: 'bg-emerald-50 border-emerald-200 text-emerald-900',
                  },
                  {
                    bench: 'बेन्च २',
                    left: '१००१ • कक्षा १०',
                    right: '८०२ • कक्षा ८',
                    lc: 'bg-amber-50 border-amber-200 text-amber-900',
                    rc: 'bg-blue-50 border-blue-200 text-blue-900',
                  },
                  {
                    bench: 'बेन्च ३',
                    left: '९०२ • कक्षा ९',
                    right: '१००२ • कक्षा १०',
                    lc: 'bg-emerald-50 border-emerald-200 text-emerald-900',
                    rc: 'bg-amber-50 border-amber-200 text-amber-900',
                  },
                  {
                    bench: 'बेन्च ४',
                    left: '८०३ • कक्षा ८',
                    right: '९०३ • कक्षा ९',
                    lc: 'bg-blue-50 border-blue-200 text-blue-900',
                    rc: 'bg-emerald-50 border-emerald-200 text-emerald-900',
                  },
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
                  A4 स्लिप र गार्ड कार्ड
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                  ५-ट्याब फर्म्युला .xlsx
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
              सबै सुविधाहरू समावेश
            </Badge>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              वास्तविक विद्यालय र कलेज परीक्षाका लागि तयार
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground">
              विद्यार्थी सूची आयात गर्नेदेखि ढोका चार्ट र गार्ड ड्युटी कार्ड प्रिन्ट गर्नेसम्म — हरेक चरण छिटो, स्पष्ट र प्रिन्ट-मैत्री छ।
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
              सरल ३-चरण प्रक्रिया
            </Badge>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              खोल्नुहोस्, मिलाउनुहोस्, प्रिन्ट गर्नुहोस् — काम सकियो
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
                  चरण {s.step}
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
            अर्को परीक्षाको सिट मिलाउन तयार हुनुहुन्छ?
          </h2>
          <p className="text-sm sm:text-base text-white/90 max-w-xl mx-auto">
            अहिले नै अतिथि रूपमा सुरु गर्नुहोस् — लगइन वा खाता चाहिँदैन। काम सकिएपछि ब्राउजर बन्द गर्नुहोस्; केही पनि डेटाबेसमा सेभ हुँदैन। चाहनुभएमा खाता खोलेर क्लाउडमा सुरक्षित राख्न सक्नुहुन्छ।
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link href="/guest">
              <Button
                size="lg"
                className="h-12 px-8 text-base font-bold bg-white text-indigo-700 hover:bg-slate-100 shadow-md cursor-pointer"
              >
                अतिथि रूपमा सुरु गर्नुहोस्
                <ArrowRight className="h-5 w-5 ml-2" />
              </Button>
            </Link>
            <Link href="/login">
              <Button
                size="lg"
                variant="outline"
                className="h-12 px-6 text-base bg-white/10 text-white border-white/40 hover:bg-white/20 hover:text-white"
              >
                लगइन
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t py-6 text-center text-xs text-muted-foreground bg-white/60">
        परीक्षा हल तथा अटो सिट व्यवस्थापन प्रणाली • अतिथि मोड वा निजी खाता
      </footer>
    </div>
  );
}
