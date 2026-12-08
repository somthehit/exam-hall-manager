'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
  LogIn,
  UserPlus,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import {
  getFirebaseAuth,
  getGoogleProvider,
  isFirebaseConfigured,
} from '@/lib/firebase/client';

export type AuthMode = 'signin' | 'signup';

interface AuthPanelProps {
  mode: AuthMode;
}

const CALLBACK_ERRORS: Record<string, string> = {
  auth_callback_failed:
    'Sign-in could not be completed. The link may have expired — please try again.',
  access_denied: 'Google sign-in was cancelled or denied.',
};

export function AuthPanel({ mode }: AuthPanelProps) {
  const router = useRouter();
  const isSignUp = mode === 'signup';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState<'password' | 'google' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [nextPath] = useState(() => {
    if (typeof window === 'undefined') return '/app';
    const next = new URLSearchParams(window.location.search).get('next');
    return next && next.startsWith('/') && !next.startsWith('//') ? next : '/app';
  });

  const resetForm = () => {
    setFullName('');
    setEmail('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
  };

  const configured = isSupabaseConfigured();
  const firebaseConfigured = isFirebaseConfigured();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);

    const code = params.get('error');
    if (code) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of OAuth error from the URL
      setErrorMsg(
        CALLBACK_ERRORS[code] ??
          params.get('error_description') ??
          'Authentication failed. Please try again.'
      );
    }

    if (params.get('registered') === '1') {
      setInfoMsg(
        'Account created! Check your email inbox to confirm your address, then sign in below.'
      );
    }

    if (window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const handlePasswordAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!configured) {
      setErrorMsg('Supabase environment variables are not configured in .env.local.');
      return;
    }

    if (isSignUp && password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    if (isSignUp && password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }

    setLoading('password');
    try {
      const supabase = createClient();

      if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding`,
            data: { full_name: fullName.trim() },
          },
        });
        if (error) {
          setErrorMsg(error.message);
          return;
        }

        if (data.session) {
          resetForm();
          router.push('/onboarding');
          router.refresh();
        } else {
          // Registration succeeded but the account needs email confirmation.
          // Clear the form and send the user to the login form.
          resetForm();
          const loginUrl =
            nextPath !== '/app'
              ? `/login?registered=1&next=${encodeURIComponent(nextPath)}`
              : '/login?registered=1';
          router.push(loginUrl);
          router.refresh();
        }
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      router.push(nextPath);
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(null);
    }
  };

  const handleGoogleAuth = async () => {
    setErrorMsg(null);
    setInfoMsg(null);

    if (!configured) {
      setErrorMsg('Supabase environment variables are not configured in .env.local.');
      return;
    }

    if (!firebaseConfigured) {
      setErrorMsg('Firebase environment variables are not configured in .env.local.');
      return;
    }

    setLoading('google');
    try {
      const auth = getFirebaseAuth();
      const result = await signInWithPopup(auth, getGoogleProvider());
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const googleIdToken = credential?.idToken;

      if (!googleIdToken) {
        setErrorMsg(
          'Google sign-in succeeded in Firebase, but no Google ID token was returned.'
        );
        return;
      }

      const supabase = createClient();
      const { error } = await supabase.auth.signInWithIdToken({
        provider: 'google',
        token: googleIdToken,
      });

      if (error) {
        setErrorMsg(
          error.message.toLowerCase().includes('audience')
            ? `${error.message} — Add your Firebase Google Web Client ID to Supabase Auth → Providers → Google → Authorized Client IDs.`
            : error.message
        );
        return;
      }

      router.push(isSignUp ? '/onboarding' : nextPath);
      router.refresh();
    } catch (err) {
      setErrorMsg(formatFirebaseGoogleError(err));
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-indigo-100/80 via-sky-50/70 to-rose-100/60 px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <Link
            href="/"
            className="h-12 w-12 rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-600 text-white flex items-center justify-center shadow-md hover:opacity-90 transition-opacity"
          >
            <GraduationCap className="h-6 w-6" />
          </Link>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Exam Hall Manager
          </h1>
          <p className="text-sm text-slate-600">
            {isSignUp
              ? 'Create a school account — your data stays private to you.'
              : 'Sign in to save exams, reuse rooms & rosters, and print A4 slips.'}
          </p>
        </div>

        <Card className="bg-white/95 shadow-xl border-indigo-100">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">
              {isSignUp ? 'Create your account' : 'School Account'}
            </CardTitle>
            <CardDescription>
              {isSignUp
                ? 'Step 1 of 2 — after registering you will add your school details.'
                : 'Your rooms, staff, and exam history are protected by Row Level Security.'}
            </CardDescription>

            <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
              <Link
                href="/login"
                className={cn(
                  buttonVariants({ variant: 'ghost', size: 'sm' }),
                  'h-8 justify-center gap-1.5 text-xs',
                  !isSignUp
                    ? 'bg-white text-slate-900 shadow-sm hover:bg-white'
                    : 'text-slate-600'
                )}
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In
              </Link>
              <Link
                href="/register"
                className={cn(
                  buttonVariants({ variant: 'ghost', size: 'sm' }),
                  'h-8 justify-center gap-1.5 text-xs',
                  isSignUp
                    ? 'bg-white text-slate-900 shadow-sm hover:bg-white'
                    : 'text-slate-600'
                )}
              >
                <UserPlus className="h-3.5 w-3.5" />
                Create Account
              </Link>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {!configured && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                <strong>Setup Required:</strong> Add{' '}
                <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
                <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to{' '}
                <code className="font-mono">.env.local</code>.
              </div>
            )}

            {errorMsg && (
              <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900">
                {errorMsg}
              </div>
            )}

            {infoMsg && (
              <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-900">
                {infoMsg}
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              onClick={handleGoogleAuth}
              disabled={loading !== null}
              className="w-full h-10 gap-2.5 bg-white text-slate-800 border-slate-300 hover:bg-slate-50"
            >
              {loading === 'google' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <GoogleIcon className="h-4 w-4" />
              )}
              {isSignUp ? 'Sign up with Google' : 'Continue with Google'}
            </Button>

            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center text-[11px] uppercase tracking-wide">
                <span className="bg-white px-2 text-slate-400">or use email</span>
              </div>
            </div>

            <form onSubmit={handlePasswordAuth} className="space-y-4">
              {isSignUp && (
                <div className="space-y-1.5">
                  <Label htmlFor="auth-name">Your Full Name</Label>
                  <Input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Ramesh Adhikari"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="auth-email">
                  {isSignUp ? 'School / Admin Email' : 'Email'}
                </Label>
                <Input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={isSignUp ? 'admin@school.edu.np' : 'principal@school.edu.np'}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="auth-password">
                  {isSignUp ? 'Password (min 6 characters)' : 'Password'}
                </Label>
                <div className="relative">
                  <Input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isSignUp ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="pr-9"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-slate-400 hover:text-slate-600"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {isSignUp && (
                <div className="space-y-1.5">
                  <Label htmlFor="auth-confirm-password">Confirm Password</Label>
                  <Input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                  />
                </div>
              )}

              <Button
                type="submit"
                disabled={loading !== null}
                className={cn(
                  'w-full h-10 text-white',
                  isSignUp
                    ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700'
                    : 'bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700'
                )}
              >
                {loading === 'password' && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {isSignUp ? 'Create Account' : 'Sign In'}
              </Button>
            </form>

            <p className="text-center text-xs text-slate-500">
              {isSignUp ? (
                <>
                  Already have an account?{' '}
                  <Link href="/login" className="font-medium text-indigo-600 hover:underline">
                    Sign in
                  </Link>
                </>
              ) : (
                <>
                  New to Exam Hall Manager?{' '}
                  <Link href="/register" className="font-medium text-indigo-600 hover:underline">
                    Create an account
                  </Link>
                </>
              )}
            </p>
          </CardContent>
        </Card>

        <div className="space-y-2 text-center text-xs text-slate-600">
          <p>
            <Link
              href="/guest"
              className="font-medium text-emerald-700 hover:underline"
            >
              Continue as guest — no account needed
            </Link>
          </p>
          <p className="text-[11px] text-slate-500">
            Guest work stays in this browser and is never written to the database.
          </p>
          <p>
            <Link href="/" className="hover:underline">
              ← Back to Home
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

function formatFirebaseGoogleError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code)
      : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    case 'auth/operation-not-allowed':
      return 'Google sign-in is not enabled in Firebase Authentication yet.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Authentication → Settings → Authorized domains.';
    default:
      return err instanceof Error ? err.message : 'Google sign-in failed.';
  }
}

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09a6.6 6.6 0 0 1 0-4.18V7.07H2.18a11 11 0 0 0 0 9.86l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z"
      />
    </svg>
  );
}
