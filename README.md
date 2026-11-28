# StrongM8 app

The StrongM8 client app and coach console. Clients get their weekly plan, log
training, weight and nutrition, chat with Chirag, book calls and see their
progress. Chirag builds and approves programs and reviews everything.

It's an installable web app (PWA) built with Next.js, hosted on Vercel, with
Supabase as the database and login.

- **[PLAN.md](PLAN.md):** the full build plan, phase by phase, and every product decision
- **[SETUP.md](SETUP.md):** account setup steps (Supabase, Google sign-in, GitHub, Vercel, domain)

## Where things are (Phase 0)

```
app/
  login/               Google sign-in + email link
  auth/callback/       finishes sign-in, links the login to a client/coach by email
  welcome/             signed in but email not on a client record yet
  (client)/            client app: today, plan, progress, chat, me (bottom tabs)
  coach/               coach console: clients, programs, inbox, calendar
  icons/, apple-icon   placeholder app icons (generated)
components/
  brand/logo.tsx       PLACEHOLDER wordmark: swap here for the new logo
  program-blocks.tsx   exercise / session / cardio / mobility display
  tab-bar.tsx, ui.tsx  navigation and shared UI
lib/
  auth.ts              who's signed in (coach / client / none)
  program.ts           loads a client's current live week
  supabase/            browser + server database clients
supabase/
  migrations/0001_init.sql      v1 schema
  migrations/0002_schema_v2.sql full v2 schema + security rules (Phase 0)
  seed.sql                      test data (staging only)
tailwind.config.ts     colour palette (navy / amber), in one place
```

## Run it locally

```bash
npm install
npm run dev
```

Then open http://localhost:3000. It needs `.env.local` with
`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (see
`.env.local.example`).

## Security model

Every table has row-level security:

- **Clients** see only their own rows, and only **live** weeks (never drafts).
- **Coach-only data** (coach notes, the health register's coach fields, AI drafts, templates, waitlist) has no client access at all. Clients see restrictions only through the friendly `my_restrictions` view.
- **The coach** (anyone in the `coaches` table) has full access.
- **Signed-out visitors** get nothing.

Logins are linked to records by verified email on first sign-in.
