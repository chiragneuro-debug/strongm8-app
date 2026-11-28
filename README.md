# StrongM8 — Phase 1 thin slice

This is the first working piece of the client app from the Phase 1 Plan doc:
**sign in by email, see this week's sessions and exercises.** Nothing else
yet, on purpose — logging, diet, feedback and your coach view come next, in
the order the plan lays out.

It's a Next.js app that works as an installable web app (PWA) on a phone, backed
by Supabase (database + login).

## 1. Set up Supabase

1. Create a free project at [supabase.com](https://supabase.com) (use an
   account you control, not a developer's personal one).
2. In the project's **SQL Editor**, paste and run `supabase/migrations/0001_init.sql`.
   This creates every table from the Data model section of the plan, plus the
   security rules that keep each client seeing only their own data.
3. (Optional, recommended for a first look) Paste and run `supabase/seed.sql`
   — it creates one "Test Client" with a live week and two exercises, so there's
   something real to see immediately.
4. Go to **Authentication -> Providers** and make sure **Email** is enabled
   (it is by default). No password needed — clients sign in with a one-tap
   email link (a "magic link"), so there's nothing for them to forget.
5. Go to **Authentication -> Users** and create a user with your own email
   (click **Add user -> Create new user**, or just sign in once from the app
   and it'll appear here). Copy that user's **UID**.
6. Back in the SQL Editor, link that login to the test client:
   ```sql
   update public.clients set auth_user_id = '<paste-the-UID>'
   where name = 'Test Client';
   ```
7. Go to **Project Settings -> API** and copy the **Project URL** and the
   **anon public** key — you'll need both next.

## 2. Run it locally

```bash
npm install
cp .env.local.example .env.local
# paste your Project URL and anon key into .env.local
npm run dev
```

Open http://localhost:3000, sign in with the email you linked above, open the
magic link from your inbox, and you should land on the week view.

## 3. Deploy it

1. Push this folder to a GitHub repo (or ask whoever's building it to).
2. Create a project at [vercel.com](https://vercel.com) (again, an account
   you control) and import that repo. Vercel auto-detects Next.js — no config
   needed.
3. In the Vercel project's **Settings -> Environment Variables**, add
   `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` with the
   same values as your `.env.local`.
4. Deploy. You'll get a `*.vercel.app` URL — open it on your own phone and add
   it to your home screen (Share -> Add to Home Screen on iPhone, or the
   install prompt on Android) to see it as an installed app.

## What's deliberately not here yet

Per the plan's build order, this slice stops at "see this week." Not built:
logging a set, weight, diet or feedback; the coach admin view; linking new
clients to their ClickUp record automatically (for now, link `auth_user_id`
by hand, as above, for each pilot client). Each of those is a contained next
step on top of this same schema and auth setup — nothing here needs to be
rebuilt to add them.

## Project layout

```
app/
  login/            email sign-in (magic link)
  auth/callback/     exchanges the magic-link code for a session
  week/              the main client-facing view
lib/supabase/        browser + server Supabase clients
middleware.ts         keeps the session fresh, redirects signed-out visitors to /login
supabase/
  migrations/0001_init.sql   the full Phase 1 schema + row-level security
  seed.sql                   optional sample data
public/manifest.json  PWA manifest (placeholder icons — swap public/icons/*.png for real ones anytime)
```
