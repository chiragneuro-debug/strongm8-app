# StrongM8 App — Build Plan

_Written 2026-11-28. Build this in order; each phase ends with something working that you can try on your phone._

## Goal

One app replaces the Sheets + WhatsApp + ClickUp + Calendar + PDF setup:

- **Clients:** get their week, log sets, cardio, mobility, weight, calories/macros and weekly feedback. They also upload form videos, chat with you, book calls, pay, and see their profile and week-to-week progress.
- **You (coach):** build and approve programs in the app, review logs and videos, reply in chat, see who needs a push. An AI assistant drafts next weeks and summaries for your sign-off.

## Decisions you made (2026-11-28)

| Topic | Decision |
|---|---|
| Programs | Built in the app (coach console). Sheets are retired. |
| Platform | Installable web app (PWA) first; App Store / Play Store wrap later |
| Chat | Replaces WhatsApp for coaching conversations |
| Booking | Clients pick free slots from chirag@strongm8.com; the app creates the event + Meet link |
| History | Full import of each client's Sheets history |
| Rollout | Pilot with 3–5 clients, in parallel with Sheets, then everyone |
| Extras | Calorie & macro logging, weekly feedback form, assessments & retests, payments |
| AI | Coach side only. Nothing reaches a client without your approval. |
| ClickUp | Retired, including the waitlist (website form posts to the app) |
| Login | Google sign-in + email link fallback |
| Payments | Razorpay: INR for Indian clients, local currency for international clients |
| Ownership | Your Supabase/Vercel/GitHub accounts; Claude builds |
| Pilot clients | Vishal, Chetan, Prajwal, Amar |
| Branding | Placeholder "StrongM8" wordmark + icon until the new logo. New logo, redesigned website and app launch together. |
| Domain | app.strongm8.com |
| Call availability | You add **"Available"** events on chirag@strongm8.com; the app offers slots inside them that clash with nothing else. Weekly follow-up = **10 min**; onboarding and assessment = **30 min** each. |
| Pricing | One weekly subscription. From **1 Jan 2027** (all clients, from their first renewal on/after that date): INR 1500 · CAD 24 · USD 18 · GBP 14 · EUR 15 · HKD 135 per week. Razorpay international payments already enabled. |
| Restrictions | Client sees a friendly "What we're working around" list (condition + what's being done about it). Your notes and statuses stay coach-only. |

## Where v1 stands

What's there is a sound base and worth keeping: Next.js 14 + Supabase, email-link login, row-level security so each client sees only their own data, and a read-only "this week" screen.

Gaps to fix before building on it:

1. **No version control.** The folder isn't a git repo. → `git init`, private GitHub repo, Vercel deploys from it.
2. **The schema only covers resistance training.** Missing:
   - cardio schedule and logs
   - mobility table
   - week start dates
   - fiber
   - the real 9 WEEKLY FEEDBACK questions (v1 has 6 different ones)
   - set-level prescriptions (one row per set, as in your sheets)
   - coach notes, media, messages, bookings, payments, assessments, exercise library
3. **No coach role.** Everything coach-side assumes the service-role key. → Add a `coaches` table and coach RLS policies so the coach console works in the browser safely.
4. **Clients can't edit or delete a logged set,** and `logged_sets` doesn't record which client or session date. → Add both.
5. **Auth errors are ignored.** The callback ignores errors and has no Google provider yet.
6. **The service worker only exists to make the app installable.** No push notifications, no offline logging. Gyms often have bad signal, so logging must survive offline.

## Data model (v2)

- **People:**
  - `clients`: adds status (waitlist / to-do / in progress / on hold / at risk / completed, replacing ClickUp statuses), training status, phase, nutrition phase, week, paid_till, currency, country
  - `coaches`
  - `coach_notes`: replaces the Coaching Notes docs. Coach-only, never readable by clients.
  - `health_restrictions`: condition, status, last confirmed, what's programmed around it
- **Programming:**
  - `exercise_library`: from your Exercise Library sheet: name, pattern category, video URL, equipment
  - `templates`: your beginner/intermediate/advanced linear-periodisation files, as data
  - `programs` → `weeks`: adds start date, status draft / pending approval / live, phase label, important instructions
  - Under each week:
    - `sessions` → `exercise_prescriptions` (sets/reps/weight/rest per exercise, as on the Week tab). Progressed cells are flagged (`progressed_fields`) so the app highlights them green, like your sheets.
    - `schedule_days`: the Day 1–7 grid, with Set A/B mobility and the session for each day
    - `cardio_prescriptions` (mode, day, type, duration, work:rest, intensity)
    - `mobility_prescriptions`
- **Logging:**
  - `logged_sets` (reps, weight + unit, RIR, notes)
  - `cardio_logs` (distance, duration, avg HR, notes)
  - `mobility_logs`
  - `weight_logs`
  - `nutrition_logs` (calories, protein, carbs, fat, fiber)
  - `nutrition_targets` (dated, so charts compare each week against the target in force at the time)
  - `weekly_feedback` (your 9 questions)
- **Assessments:** `assessments` (numbered blocks #1, #2, #3… like your sheet), `assessment_results` (test, value, date tested), with a retest-due date 3 months after the last full fitness block.
- **Media & messages:**
  - `media_uploads`: form videos and physique photos, linked to a logged set or exercise
  - `messages`: chat, text + attachments, with read receipts
- **Calls & money:** `bookings` (call type, Google event id, Meet link), `payments` / `subscriptions` (Razorpay ids, amount, currency, period, paid_till)
- **AI:** `ai_drafts`: proposed week, summary or flag. Status: proposed / approved / rejected, plus your edits.

## Build phases

### Phase 0 — Foundations (≈1 week) — ✅ done 2026-11-28, live at app.strongm8.com
- git + GitHub + Vercel preview deploys. Separate Supabase **staging** and **production** projects.
- Schema v2 migration, coach role + RLS, seed with test data.
- Google sign-in.
- App shell:
  - Client tabs: **Today · Plan · Progress · Chat · Me**
  - Coach console: **Clients · Programs · Inbox · Calendar**
- StrongM8 visual style. Colours from your approved PDF palette: navy #2B4C7E, amber #E08A3C.
- Placeholder wordmark and app icon, kept in one place so the new logo is a single-file swap.

### Phase 1 — Client training core (≈2 weeks) — ✅ done 2026-11-28, tested on phone
- **Today screen:** today's session from your Set A / Set B schedule, warm-up, then each exercise. Shows prescribed sets/reps/weight/rest, video link, instructions, and "last time you did…" from previous logs.
- **Logging:**
  - Set-by-set: reps, weight (kg/lb, stored with unit), RIR, notes; rest timer; edit/undo
  - Cardio: distance, duration, avg HR
  - Mobility: done / not done
  - Saved offline and synced when back online
- **Weight & nutrition:** a daily quick-log of weight, calories, protein, carbs, fat and fiber against your goal box targets.
- **Weekly feedback:** your 9 questions, end of the week, one tap per answer + comments.

### Phase 2 — Coach console (≈3 weeks) — ✅ done 2026-11-29, tested on phone
- **Client list:** status, week, phase, nutrition phase, paid till, last logged, open flags.
- **Client page:** logs vs prescription for the week, feedback, weight/nutrition, videos, notes, restrictions always visible.
- **Program builder:**
  - Start a block from your templates (level × phase × 3-day/4-day). Fill slots from the exercise library filtered by equipment and restrictions.
  - "Duplicate last week" with the progression rules (2-for-2, template week-by-week sets/reps/rest).
  - Progressed values are highlighted green automatically, and last week's highlights are cleared automatically.
  - Approve → **live**. Nothing is visible to the client until you approve.
- **Working-sets-per-week view:** coach only, using your fractional ratios. Replaces the hidden Sheets tab.
- Volume-load vs last week per exercise, computed from logged sets only.

### Phase 3 — Import history (≈1–2 weeks, pilot clients first) — ✅ done 2026-11-29 for the 4 pilot clients, imported and checked in the app
- A script reads each client's Program sheet tab by tab, plus Weight tracking, Goals and the Assessments sheet, and the intake sheet.
- It handles the known sheet quirks: kg → lb switches, missing or repeated week labels, shifted columns, swapped reps/weight. Every one of them goes on a **data-quality report** for you to check. Nothing is silently guessed.
- Coaching Notes docs are imported into `coach_notes`.
- Exercise Library sheet → `exercise_library`. Your three template .xlsx files → `templates`.

### Phase 4 — Chat, videos, notifications (≈2 weeks) — ✅ done 2026-11-29, tested on phone
- 1:1 chat with you (Supabase Realtime): text, photos, voice notes later.
- **Form videos:** record or pick on the phone, upload with a progress bar (resumable), attached to the exact set. You reply with a comment on the video, which shows in chat.
- Physique photos with your "Guide to physique pictures" built in.
- Push notifications for new messages, new week live, reminders (log weight, feedback due). Email fallback. On iPhone, push only works after "Add to Home Screen", so onboarding walks clients through it.

### Phase 5 — Booking (≈1 week) — ✅ done 2026-11-29, tested on phone
- Connect chirag@strongm8.com once (Google OAuth, stored server-side).
- Clients see free slots inside your **"Available"** events that don't overlap any other event. Weekly follow-up = 10 min; onboarding = 30 min; assessment = 30 min. Lengths, buffer and minimum notice are settings you can change.
- Booking creates the event with a Meet link, titled `Weekly Follow Up (Client Name)` as today. Clients can reschedule or cancel within your rules.
- Your calendar is read only for free/busy. Nothing else on it is touched.

### Phase 6 — Progress & profile (≈2 weeks) — ✅ done 2026-11-29, tested on phone
- **Weekly progress** replaces the summary PDF. It uses the same five charts as your approved format:
  - weight (start/target lines)
  - consistency
  - how you felt vs last week
  - volume % change
  - cardio vs last week
- It also has your "NEW THIS WEEK" note. That note is written or approved by you only.
- **Profile:**
  - hero tiles (start → now)
  - starting point
  - goals with status
  - phase journey
  - five movement-pattern strength panels (estimated 1RM)
  - adherence
  - wellbeing trends
  - milestones board
  - next 4 weeks (your approved targets only)
- **Assessments:** clients enter retest results; the app reminds them when the 3-month retest is due; baseline vs latest shown against age/sex norms in plain words.
- The coach version of the profile (health register, engagement, data-quality flags) lives in the console.
- Added during testing: Plan schedule in Resistance / Cardio / Mobility columns with done ticks; completed sessions greyed out; partly logged sessions flagged with "Complete logging"; clients can mark a session complete with sets skipped; unplanned cardio; client-added exercises (flagged, kept out of the editor and volume); in-app stretching guide with your photos; pull to refresh and automatic update to new releases.

**→ Pilot starts here (end of Phase 6, ≈ 12–14 weeks in).** Vishal, Chetan, Prajwal and Amar use the app while their Sheets keep running. Their histories are imported first in Phase 3. Every week, we check for anything that's worse than Sheets.

### Phase 7 — Payments (≈1–2 weeks) — live 2026-11-30 (keys, webhook, sync done; all subscriptions matched). Still to see: first webhook renewal, first UPI approval (window opens 11 Dec)
- One weekly Razorpay plan per currency: INR 1500 · CAD 24 · USD 18 · GBP 14 · EUR 15 · HKD 135. International payments are already enabled. Each client's currency is set on their record.
- Price changes are dated, so 1 Jan 2027 is the first one on record. Everyone moves to the new rate at their first renewal on or after that date, and future price changes work the same way.
- Webhooks update Paid Till automatically. A renewal reminder goes out a few days before. Overdue clients show in your console.
- As built: links to the Razorpay subscriptions clients already have (synced by email). Card subscriptions move to a new price automatically at the first renewal on or after its date. UPI Autopay can't be changed by Razorpay, so UPI clients approve a new amount in the app (banner from 3 weeks before; the old autopay is stopped automatically). Overdue clients get a Pay now banner and keep access. Reminders go out only when a client has to act; no routine weekly reminders, since UPI and cards already send their own pre-debit notices.

### Phase 8 — AI assistant coach, coach side only (≈2–3 weeks) — live 2026-11-30 (Chirag tested on the test client: works)
- Your existing rules become server-side logic using the Claude API. They're the ones in the assistant-coach plugin:
  - template-based progression
  - 2-for-2
  - skipped-session reorder
  - mobility every 4 weeks
  - cardio vs Zone 2 goals
  - restrictions always respected
- **What it drafts (each with reasoning):**
  - **Next week drafts:** each change marked Progress / Hold / Deload / Changed with reasoning. You edit or approve in the builder.
  - **Weekly progress note** for each client.
  - **4-weekly profile refresh**
  - **"Needs a push" flags:** logging gaps, falling feedback scores, missed calls, overdue retests
  - **Call prep summaries** before each booked call
- Every output is a draft in `ai_drafts`. Clients only ever see what you approved.
- **As built (2026-11-30):** Claude Opus 5.5 via the Anthropic SDK, structured JSON outputs, server-side refusal fallback on. Chirag's choices: call prep automatic (hourly cron, 1–14 h before a booked call) and "Needs a push" rule-based on the Clients page; week review on a button. Updated 2026-11-30: publishing a new week auto-drafts the previous week's note and, at a block's end, the 4-week review; Chirag is notified to review (hourly cron catches misses). Approved weekly note → client's Progress screen + notification (table `weekly_notes`). Chat (14 days) and coach notes are included in what Claude sees. Week review: Progress/Hold/Deload/Changed per exercise, cardio and mobility drill, each with Apply/Dismiss in the week editor.

### Weekly cycle (added 2026-12-01, Chirag)
- Plans move on strictly weekly. Plan day = the day the client's next week begins (current week's start + 7).
- Day before, at the client's reminder hour: "plan due tomorrow, finish logging + check-in" to anyone not fully logged.
- Window until 12:00 on the plan day (client's time zone): client can finish and tap "I'm done with this week", which makes the draft at once. At 12:00 the draft is made anyway. Logging every set + check-in + "I'm done" makes it any time.
- Drafts come with the AI review; Chirag is notified and still approves/publishes.
- Unpaid 2+ weeks (paid till ≤ plan day − 14, with a subscription on file): no draft; client sees "Your next week is on hold" with Pay now / Subscribe again; paying makes the draft straight away. Chirag's own "Draft next week" warns but allows.
- Only clients who have signed in take part. Hourly job in /api/cron/ai (lib/cycle.ts). Migration 0012.

### Phase 9 — Waitlist & onboarding in the app (≈2 weeks) — built 2026-12-01, awaiting migration 0014
- Your website form posts leads into the app's waitlist, oldest first, with a capacity view against your 40-client target.
- Accepting a lead sends them an invite (by you). They pay onboarding, fill the registration form in the app, book onboarding and assessment calls, and enter their assessments. Checklists replace the ClickUp checkboxes, and stalled clients get flagged.
- ClickUp switched off once every client is moved.

- **As built (2026-12-01, Chirag's decisions):** statuses Waitlisted → Onboarded → Pre-Assessment → In-Assessment → Post-Assessment → Active, plus Paused / Completed / Cancelled (old In progress / At risk → Active, To do → Onboarded, On hold → Paused).
  - Leads sign up at app.strongm8.com/join (website button links there); coach Waitlist page oldest first with capacity; Approve creates the client (Waitlisted) and opens WhatsApp with the invite (install guide link + sign-in email) for Chirag to send.
  - Client app is gated to "Getting started" / Chat / Me until Active. Waitlisted: "how training with me works" guide (draft, [Chirag: confirm] items) + onboarding fee via Razorpay order (₹2,000; ₹4,000 from 1 Jan 2027; other currencies at the day's ECB rate, rounded up) + registration form (the Google Form's 13 questions) → Onboarded → book onboarding call.
  - Chirag marks the call done (sets level) → Pre-Assessment: PAR-Q (yes answers need Chirag to clear before tests), fitness tests by level (Assessment #1, how-to per test, photo/video uploads), blood tests/DEXA (reports read by Claude, client checks), 4-day food log meal by meal, recent workouts (screenshots read by Claude) → all done → In-Assessment, told to book the assessment call.
  - Chirag marks the assessment call done → Post-Assessment; builds and publishes Week 1, presses Plan ready → client subscribes → Active automatically.
  - Coach Onboarding tab per client (checklist with dates, registration, PAR-Q, files, food log, workouts, call notes form = intake sheet fields). Stalled 7+ days → Needs a push.

### Phase 10 — Full rollout, then the stores
- Move remaining clients in batches (import → check data-quality report → invite).
- Retire Sheets/ClickUp per client once they're fully on the app.
- **Public launch:** timed with the new logo and the redesigned website. Your website's sign-up form posts into the app's waitlist (Phase 9).
- Wrap the web app for the App Store and Play Store with Capacitor, keeping one codebase. Needs an Apple Developer account ($99/yr) and a Google Play account ($25 once).

## Running costs (approximate, monthly)

- **Supabase Pro** ≈ $25: needed for video storage beyond 1 GB and larger uploads.
- **Vercel Pro** ≈ $20: the free plan isn't allowed for commercial use.
- **Claude API:** usage-based, for the coach-side AI.
- **Razorpay:** per-transaction fees.
- **Domain** (e.g. app.strongm8.com): you likely already have it.

## Privacy & safety

- Health data (weight, bloods, DEXA, restrictions) falls under India's DPDP Act. The app needs:
  - a consent screen at sign-up
  - a privacy policy
  - "download my data" / "delete my account"
- Coach notes, AI drafts and the health register are never readable by clients (enforced in the database, not just hidden in the UI).
- **Videos:** private storage, signed links, a size cap (≈ 200 MB / 2 min), and a retention rule (e.g. delete 90 days after review) to control storage cost.

## Still needed from you

1. **New logo files:** when the rebrand is ready. The placeholder is used until then.
2. **Accounts:** create (or confirm you own) GitHub, Vercel, Supabase (the v1 project in `.env.local` can become staging), and a Google Cloud project for Calendar + Google sign-in. Razorpay is ready. I'll give click-by-click steps for each, at the phase that needs it.

- **Before the full launch (Chirag, 2026-12-01): switch Supabase to the Pro plan**, then raise the video limits: in Vercel set `NEXT_PUBLIC_MAX_UPLOAD_MB` (free plan caps files at 50 MB) and `NEXT_PUBLIC_MAX_VIDEO_SECONDS` (30 during the beta), and update the "30 seconds during the beta" lines in `guides/install_guide.py` (rebuild the PDF). The app's messages, the session logger, Chat and the tour all follow the two settings. Also switch the tour on (`TOUR_LIVE` in lib/tour.ts) if not done, and drop the beta labels.
