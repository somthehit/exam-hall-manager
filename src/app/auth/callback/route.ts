import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const nextParam = searchParams.get('next') ?? '/app';
  // Only allow internal redirects to avoid open-redirect abuse.
  const next =
    nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/app';

  const providerError = searchParams.get('error');
  if (providerError) {
    const params = new URLSearchParams({ error: providerError });
    const description = searchParams.get('error_description');
    if (description) params.set('error_description', description);
    return NextResponse.redirect(`${origin}/login?${params.toString()}`);
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
