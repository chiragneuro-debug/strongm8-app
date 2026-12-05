# From "I want to train with you" to Week 1 in about a week

Plan written 5 December 2026, before the store apps (NATIVE-APPS.md), so the
store apps launch with the new pathway.

## In short

- **Today:** about 3–5 weeks from paying the onboarding fee to the first
  session (estimate from how the app is set up). Most of it is waiting: two
  calls to book, and lab and DEXA appointments that hold everything up.
- **Proposed:** about 7 days. One form instead of the first call, one ~45-minute
  test session, one call, then Week 1.
- **Still a proper NSCA-style baseline:** health screen, body composition,
  muscular endurance, flexibility, balance and aerobic fitness before Week 1.
  Strength comes from the first two weeks of logged training (estimated from
  reps at a given weight, the NSCA way), not a separate 1-rep-max session.
  Bloods and DEXA follow by Week 4.

## Today's pathway

| Step | What happens | What holds it up |
|---|---|---|
| 1 | Waitlist → Chirag accepts | Chirag's time; WhatsApp back-and-forth |
| 2 | Pay the onboarding fee, fill in About you (registration + health questions) | — |
| 3 | Book and have the **onboarding call**: level set, intake filled in (goals, equipment, schedule, training history) | Waiting for a slot |
| 4 | Fitness tests unlock (13–17 by level), plus bloods, DEXA, 3-day food log, recent workouts; 14-day window | Tests locked until the call; lab and DEXA appointments and reports; tests that need a partner, spotter or track |
| 5 | Everything must be done before booking the **assessment call** | Waiting for the slowest item, then a slot |
| 6 | Chirag builds the plan → client subscribes → Week 1 | Plan building time |

## Proposed pathway

| Day | Client | Chirag | App |
|---|---|---|---|
| 0 | Accepts the invite, pays the fee, fills in **About you** (now with goals, days and time, where they train and equipment, training history) | One tap to send the invite when a place is free | Suggests a level from the answers |
| 0–1 | — | Confirms the level (one tap); clears a "yes" on the health questions if there is one | Tests unlock once paid and About you is in (and any health "yes" is cleared) |
| 1–5 | One test session (~45 min), recent workouts, 3-day food log | — | Daily reminder at 10 am; a nudge if nothing has moved for 3 days |
| ~5 | Books the call as soon as tests are in | — | Scores results against norms; writes call prep; drafts Week 1 from the template |
| 5–7 | **One call (~40 min)** | Adjusts the Week 1 draft on the call, marks it done | "Your plan is ready" → subscribe → Week 1 opens |
| Weeks 1–2 | Trains; logs a few "reps at this weight" sets on main lifts | Approves Week 2 and 3 as usual | Works out strength numbers from the logs for Week 3 loads |
| By Week 4 | Bloods and DEXA uploaded | — | Reminder if missing; then on the usual 3-monthly retest cycle |

## The baseline

### Before Week 1 (one session, mostly alone)

| Area | Test | Change from today |
|---|---|---|
| Health | Health questions (PAR-Q), Chirag clears any "yes" | Same |
| Vitals | Resting blood pressure, resting heart rate | Same |
| Body composition | Height, weight, waist-to-hip | Same |
| Muscular endurance | Push-ups, partial curl-ups, pull-ups (or a timed dead hang if 0) | Dead hang added so a 0 still gives a number; **YMCA bench test dropped** (needs a spotter; Week 1 logs cover it) |
| Flexibility | Overhead squat video, sit-and-reach, back scratch | Same |
| Balance | **Timed one-leg stand**, eyes open and closed, each leg | Replaces the Star Excursion (a feeling, not a number) |
| Aerobic | **Beginner:** 6-minute walk or 3-minute step test. **Intermediate/Advanced:** 12-minute run | Beginners no longer start with an all-out run |
| History | Recent workouts; 3-day food log (screenshots allowed) | Same |

### In the first 4 weeks (doesn't hold up Week 1)

- **Strength:** "reps at this weight" sets on the main lifts in Weeks 1–2;
  the app estimates 1-rep maxes from them (replaces the four guided 1RM tests).
- **Power and anaerobic** (Advanced): with Chirag's guidance, when the plan
  needs them.
- **Bloods and DEXA:** due by Week 4. Exception: if the health questions or
  About you raise a condition where bloods matter (diabetes, thyroid, heart),
  Chirag can mark them "needed before Week 1".

## What gets built

1. **About you, extended** (`lib/registration.ts`, the About you form): goals,
   days and time available, where they train and the equipment there,
   training history. These fill the intake on the coach side
   (`components/coach/onboarding-controls.tsx`) so the call only confirms.
2. **Suggested level**: from experience, current exercise and training
   history; Chirag confirms with one tap on the Onboarding tab. Tests unlock
   on payment + About you + level confirmed + any health "yes" cleared
   (`lib/onboarding.ts`: `assessmentTasks`, `advance`).
3. **Tests catalogue** (`lib/tests-catalog.ts`, `lib/norms.ts`): dead hang,
   timed one-leg stand, 6-minute walk / 3-minute step test with norms; drop
   YMCA bench and Star Excursion from Assessment #1 (kept on old results so
   history still lines up); 1RM and anaerobic marked "first 4 weeks".
4. **Labs no longer hold things up**: bloods and DEXA leave the "everything
   done" check; a Week 4 reminder and a coach flag if missing; a per-client
   "needed before Week 1" switch.
5. **One call**: the onboarding and assessment calls become one "Start call"
   (call type, booking screen, reminders). Statuses: `onboarded` (paid + About
   you) → `pre_assessment` (tests open) → `in_assessment` (tests in, book the
   call) → `post_assessment` (plan ready) → `active`. The 14-day window
   becomes 7 days from payment, with the same "one more week or pass the
   place on" choice on Chirag's Today screen (`lib/onboarding-deadline.ts`).
6. **Call prep and Week 1 draft**: when tests are in, the AI writes call prep
   (About you, results against norms, video notes, food log averages, health
   flags) and drafts Week 1 from the level's template, for Chirag to edit and
   approve as today.
7. **Week 1 "reps at this weight" sets**: a set type in the week editor and on
   the client's session screen; the app estimates 1-rep maxes and shows them
   on the Progress tab and in the Week 3 draft.
8. **Invite in one tap**: when a place is free, Chirag taps "Invite" on the
   next waitlist lead; the email/notification carries the fee and About you
   link (no WhatsApp step needed).
9. **Clients already part-way through** stay on the old steps; the new
   pathway applies to anyone invited after it ships.

Estimate: about 4–6 days of build and testing, in this order: 1–4 (the
biggest time saving), then 5, then 6–8.

**Built 5 December 2026** (migration 0032). Notes:
- Step 6: call prep for the Start call now reads the whole onboarding picture
  (About you, health answers, Assessment #1 against norms, food log, recent
  workouts) and suggests a starting point. Week 1 is still made from the
  template on the Program tab, which now picks the template for their level
  and days a week; the existing AI week review then checks the draft.
- Step 7: "Rep test (last set)" is a tick box per exercise in the week editor.
  The app's existing 1RM estimates (History pop-up, Progress) use those sets;
  the AI sees an estimated 1RM per rep-test exercise for the Week 3 draft.
- Step 8: approving a lead also emails the invite (once RESEND_API_KEY is set);
  WhatsApp still opens as before.
- Test changes apply to everyone doing their first fitness tests from now on.
- **To do (Chirag):** the refund policy on strongm8.com says the fee isn't
  refundable "after the onboarding call". New clients have no onboarding call,
  so it needs new wording (for example "once your fitness tests are open").

## Decisions (Chirag, 5 December 2026: all five recommendations)

1. **One call.** The onboarding and assessment calls become one Start call
   after the tests. An optional 10-minute hello call before the tests for
   anyone who wants it.
2. **Bloods and DEXA by Week 4**, unless Chirag marks them "needed before
   Week 1" for a client.
3. **Level:** the app suggests it from About you; Chirag confirms with one tap.
4. **Onboarding fee stays separate.**
5. **Test changes approved:** drop the YMCA bench and Star Excursion from
   Assessment #1, beginners do a walk or step test instead of the 12-minute
   run, add the dead hang and the timed one-leg stand.

## Risks

- **Less face time before the plan.** One call instead of two. Mitigation: the
  call has better prep, and the optional hello call.
- **Self-tested results are less exact.** Same as today; videos stay for the
  form-sensitive tests, and Week 1–2 logs check strength for real.
- **Bloods arriving late hide a problem.** Mitigation: the health questions
  still screen first, and Chirag can require labs before Week 1 for anyone.
- **Old and new test sets side by side.** Retests use the client's own earlier
  tests where they exist, so comparisons stay like for like.
