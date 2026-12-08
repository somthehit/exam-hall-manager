'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  GraduationCap,
  Loader2,
  LogOut,
  MapPin,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { createSchoolAndInitialExam } from '@/lib/examRepository';
import { examStorage } from '@/lib/storage';
import { toast } from 'sonner';

export default function OnboardingPage() {
  const router = useRouter();
  const configured = isSupabaseConfigured();

  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState<string | null>(null);
  const [schoolName, setSchoolName] = useState('');
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [localSnapshot, setLocalSnapshot] = useState<{ students: number; rooms: number } | null>(
    null
  );

  useEffect(() => {
    let cancelled = false;

    async function check() {
      if (!configured) {
        if (!cancelled) setChecking(false);
        return;
      }

      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          router.replace('/login');
          return;
        }

        if (!cancelled) setEmail(user.email ?? null);

        const { data: school } = await supabase
          .from('schools')
          .select('id')
          .eq('owner_id', user.id)
          .limit(1)
          .maybeSingle();

        if (school) {
          router.replace('/app');
          return;
        }

        const local = examStorage.load();
        if (
          local &&
          !cancelled &&
          (local.students.length > 0 || local.rooms.length > 0)
        ) {
          setLocalSnapshot({
            students: local.students.length,
            rooms: local.rooms.length,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Could not verify your account.'
          );
        }
      } finally {
        if (!cancelled) setChecking(false);
      }
    }

    check();
    return () => {
      cancelled = true;
    };
  }, [configured, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!configured) {
      setErrorMsg('Supabase environment variables are not configured in .env.local.');
      return;
    }

    if (!schoolName.trim()) {
      setErrorMsg('Please enter your school or college name.');
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.replace('/login');
        return;
      }

      const created = await createSchoolAndInitialExam(
        supabase,
        user.id,
        schoolName,
        address
      );

      toast.success(`Welcome, ${created.school.name}!`);
      router.replace('/app');
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save school details.');
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace('/login');
    router.refresh();
  };

  if (checking) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-indigo-100/80 via-sky-50/70 to-rose-100/60 text-slate-700">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
        <p className="text-sm font-medium">Preparing your workspace...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-indigo-100/80 via-sky-50/70 to-rose-100/60 px-4 py-10">
      <div className="w-full max-w-xl space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <Link
            href="/"
            className="h-12 w-12 rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-600 text-white flex items-center justify-center shadow-md hover:opacity-90 transition-opacity"
          >
            <GraduationCap className="h-6 w-6" />
          </Link>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Add your school details
          </h1>
          <p className="max-w-md text-sm text-slate-600">
            One last step before your workspace is ready. Rooms, staff, and exams you
            create will be linked to this school.
          </p>
        </div>

        <div className="flex items-center justify-center gap-2 text-[11px] font-medium">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Account created
          </span>
          <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-3 py-1 text-white">
            <Building2 className="h-3.5 w-3.5" />
            School details
          </span>
        </div>

        <Card className="bg-white/95 shadow-xl border-indigo-100">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">School profile</CardTitle>
            <CardDescription>
              These details appear on seating charts, admit cards, and guard-duty rosters.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!configured && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                <strong>Setup Required:</strong> Supabase is not configured. Add your
                project URL and anon key to <code className="font-mono">.env.local</code>.
              </div>
            )}

            {errorMsg && (
              <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900">
                {errorMsg}
              </div>
            )}

            {localSnapshot && (
              <div className="rounded-lg border border-indigo-200 bg-indigo-50/80 p-3 text-xs text-indigo-950">
                <Sparkles className="mr-1 inline h-3.5 w-3.5 text-indigo-600" />
                We found <strong>{localSnapshot.students} students</strong> and{' '}
                <strong>{localSnapshot.rooms} rooms</strong> saved in this browser. After
                setup you can import them into your account with one click.
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="school-name">
                  School / College Name <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="school-name"
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  placeholder="e.g. Shree Alankar Public School"
                  autoFocus
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="school-address">Address (optional)</Label>
                <div className="relative">
                  <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="school-address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="e.g. Punarbas-8, Kanchanpur"
                    className="pl-9"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 text-[11px] text-slate-600 space-y-1">
                <div className="flex items-center gap-1.5 font-medium text-slate-800">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  Private to your account
                </div>
                <p>
                  Row Level Security keeps your school data visible only to you. You can add
                  rooms, staff, and exams right after this step.
                </p>
              </div>

              <Button
                type="submit"
                disabled={submitting || !configured}
                className="w-full h-10 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white"
              >
                {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Save School &amp; Open Workspace
                {!submitting && <ArrowRight className="h-4 w-4 ml-1.5" />}
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="flex items-center justify-between text-xs text-slate-600">
          <Link href="/" className="hover:underline">
            ← Back to Home
          </Link>
          {email && (
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 hover:text-red-600"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out ({email})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
