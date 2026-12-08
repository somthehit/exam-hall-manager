# Exam Hall Management & Auto-Seat Arrangement System

A Next.js app for schools and colleges to plan exam halls, auto-arrange anti-cheating
seats, assign invigilator (guard) duty, and print A4 admit cards, seating charts, and
guard rosters.

## Features

- **Auto seat engine** — separates students of the same class/section/subject on a bench
- **Blocks & rooms** — unlimited blocks, bulk CSV/Excel import, room capacity checks
- **Students & staff** — CSV/Excel import-export, symbol/roll number support
- **2D & 3D seating maps** — shared color palette across map, 3D room, and print
- **Guard duty** — date-wise invigilator rotation with repeat/subject-conflict warnings
- **A4 printing** — admit cards, room charts, guard-duty cards
- **Accounts & private data** — email/password or Google sign-in, per-school data
  isolation enforced by Supabase Row Level Security (RLS)
- **Guest mode** — use the full app without an account; data stays in the browser only
  and is never written to the database
- **School onboarding** — after registration the user adds school details before
  entering the workspace

## Tech stack

- Next.js 16 (App Router, Proxy), React 19, TypeScript, Tailwind CSS 4
- Supabase (Postgres + Auth + Storage) via `@supabase/ssr`
- Three.js for the 3D room view
- `xlsx` for Excel import/export

## Local setup

```bash
npm install
```

Create `.env.local` with your Supabase project values:

```env
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-or-publishable-key>
```

Link the project and push the database schema:

```bash
npx supabase link --project-ref <project-ref>
npx supabase db push
```

Then start the app:

```bash
npm run dev
```

Open <http://localhost:3000>.

> If the Supabase variables are missing, the app falls back to browser-only
> `localStorage` mode with no accounts or data isolation. This is useful for a quick
> demo but not for multi-user use.

## Auth & onboarding flow

1. `/register` — create an account with email/password or Google.
2. `/onboarding` — the new account adds school name and address. A first exam is
   created automatically.
3. `/app` — the private workspace (rooms, students, seating, guards, printing).

Existing browser data can be imported into the new account from a banner shown in the
workspace after onboarding.

Protected routes (`/app`, `/onboarding`) redirect to `/login` via `src/proxy.ts`, and
signed-in users are redirected away from `/login` and `/register`.

### Guest mode

`/guest` opens the workspace without authentication. Guest data is stored only in the
browser's `localStorage`; no Supabase requests are made and nothing is written to the
database. Users can export/print their work, or sign in later and migrate the browser
data into their account from the workspace banner.

## Enable Google sign-in

1. In **Google Cloud Console → APIs & Services → Credentials**, create an **OAuth client
   ID** of type *Web application*.
2. Add the authorized redirect URI:
   ```
   https://<project-ref>.supabase.co/auth/v1/callback
   ```
3. In the **Supabase dashboard → Authentication → Providers → Google**, enable the
   provider and paste the Google **Client ID** and **Client Secret**.
4. In **Authentication → URL Configuration**:
   - **Site URL**: `http://localhost:3000` for local development (or your production URL)
   - **Redirect URLs**: add `http://localhost:3000/**` and
     `https://your-domain.com/**`

The Google button on `/login` and `/register` calls
`supabase.auth.signInWithOAuth({ provider: 'google' })`, and the callback is handled by
`src/app/auth/callback/route.ts`.

> Email/password sign-up may require inbox confirmation depending on your Supabase
> **Confirm email** setting. When confirmation is enabled, users receive a link that
> returns to `/auth/callback?next=/onboarding`.

## Where users are stored

There is no custom password table — Supabase Auth owns the accounts:

- **Credentials & sessions** live in the built-in `auth.users` table (email, hashed
  password, OAuth identity, confirmation state, session tokens). Passwords are hashed by
  Supabase and are never stored by this app.
- **App user fields** live in `public.profiles` (`id`, `email`, `full_name`,
  `avatar_url`). A trigger (`on_auth_user_created`) creates the profile row automatically
  on signup, for both email/password and Google.
- **Data ownership** is recorded in `public.schools.owner_id`, which references
  `auth.users(id)`. Every room, student, exam, allocation, schedule, and guard row is
  reached through a school owned by the signed-in user and protected by RLS.

Registration/login is implemented in `src/components/AuthPanel.tsx` with
`supabase.auth.signUp`, `signInWithPassword`, and `signInWithOAuth`. You can view
registered users in the Supabase dashboard under **Authentication → Users**.

## Data isolation

The schema lives in `supabase/migrations/`. Every table is protected by RLS policies
that compare `schools.owner_id` with `auth.uid()`; child tables are reachable only
through a school owned by the signed-in user. This means one account can never read or
modify another school's rooms, students, seat allocations, schedules, or guard duty.

Storage bucket `school-assets` is also scoped per school for logos and signatures.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm run start` | Start the production server |
| `npm run lint` | Run ESLint |

## Deploying

Deploy to Vercel (or any Next.js host) and set the same `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_ANON_KEY` environment variables. Update the Supabase **Site URL**
and **Redirect URLs** to the production domain, and add the production callback URL to
the Google OAuth client.
