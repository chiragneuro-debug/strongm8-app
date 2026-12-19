# Phase reviews: one review at the end of every phase, and a plan for the next

Plan written 11 December 2026. Stages 1 (one clock), 2 (the review, looking
back), 3 (the next-phase plan) and 4 (the plan writes the weeks) are built
and went live on 11 December. Database update 0053 was run the same day, and
the whole chain, with the AI week review, was tried on the made-up client
"Plan Test" (see stage 4). A plan only affects a client once one is saved for
them. Database update 0054 was run on 11 December too, so the check-in now
asks mobility as a number of days. Stages 5 and 6 are not built.

## In short

- **Today:** a phase is a label typed on each week. The 4-week review runs on
  its own clock. Each new week is a copy of the last one, and what to progress
  is decided one week at a time.
- **Proposed:** a phase is a saved 4-week unit. When its Week 4 closes, the app
  prepares a **phase review** in place of next week's draft. You look back
  (every exercise, weight, nutrition, goals, cardio, mobility, tests, health),
  decide the next phase, and set a 4-week plan for every exercise. That plan
  then writes Weeks 1 to 4.
- **Your decisions (11 Dec):**
  1. The review follows the phase week clients already see, so each client's
     first one comes at the end of their current Week 4.
  2. You do the review on your own; the client gets a summary and targets.
  3. Goal for a progressed exercise: Strength = est. 1RM up by a %,
     Hypertrophy = volume up by a %, Muscular Endurance and Power = no goal,
     Rehab = you choose per exercise.
  4. For each exercise the plan shows the best est. 1RM ever and the best over
     the phase just finished; you pick which one the next phase's loads use.

## How it runs today

| Part | Today |
|---|---|
| Phase | Free text on each week, copied forward. The client's title ("Hypertrophy II · Week 3") is worked out from the run of labels. The coach phase table splits long runs by a slightly different rule. |
| 4-week review | AI summary, scores for the block's targets, 3 to 5 targets for the next block, plus the forced goals and challenges checklist. Its clock is "4 weeks after the week the last targets started". It is drafted when the week *after* the block is published, so the next block has already begun. |
| Next week's plan | A copy of last week. The 2-for-2 check and the AI week review suggest progress, hold or deload per exercise, every week. Nothing looks further ahead than one week, and no exercise is marked "maintain" or "progress". |
| Templates | 17 four-week templates (level, phase, days a week) with sets, reps and rest per week. No % loads. They come only from the three workbooks; none can be made in the app. |
| Programming Tools tab | Not in the app. A summary of it sits inside the AI's rules. |
| Cardio, mobility | Free text. Mobility is flagged after 4 unchanged weeks; cardio is judged weekly by the AI. |
| Tests, nutrition, goals | 3-monthly retest; nutrition phase saved per week; measured goals with verdicts. |

## What the live data says (22 active clients, 11 Dec)

- **No client's weeks are linked to a template.** Everyone came from Sheets and
  has rolled forward by copying, so the template progression is not driving
  any plan.
- 19 are in Hypertrophy (runs of 2 to 24 weeks), 2 in Muscular Endurance, 1 in
  Strength.
- **The two clocks agree for 3 of the 16 clients who have had a review.** 13
  have targets that started this week, whatever phase week they are in.
- By the phase week clients see: 4 are in Week 1, 7 in Week 2, 7 in Week 3,
  4 in Week 4. So reviews would fall 4 to 7 a week.
- About 21 exercises per client. A third are accessories, a fifth core.
- 80% of exercises in current plans have an est. 1RM from the last 4 weeks.
  The rest are bodyweight, timed, band or new.
- About a quarter of this week's exercises were not in the plan for all of the
  last 4 weeks: exercises get swapped often.

## Where the ask clashes with the setup, and what changes

| # | Clash | Change |
|---|---|---|
| 1 | Two clocks: phase week and review week. | One. A phase is 4 weeks and ends with its review. "Continue" starts the next numbered phase of the same type (Hypertrophy III); "switch" starts a new type. |
| 2 | The review arrives after the next block has started. | It moves to the moment Week 4 closes, before Week 1 is built. |
| 3 | Weeks are copies; progress is decided weekly. | The phase plan decides Weeks 1 to 4. The weekly review becomes a check of the plan against what the client did. |
| 4 | Templates have no % loads and no maintain/progress. | The next-phase plan adds both. Templates pre-fill sets, reps and rest. |
| 5 | "Maintain" fights the weekly rules (2-for-2, AI "Progress"). | Maintained exercises are frozen for the phase: same sets, reps, load and rest. The weekly rules skip them unless there is pain or a health-register conflict. |
| 6 | The phase label can be retyped on any week. | It is set once, at the review. Changing it mid-phase means closing the phase early. |
| 7 | 21 exercises × 4 weeks × 4 values is a lot to type. | Every row arrives filled in. You change what you disagree with. |
| 8 | 20% of exercises have no est. 1RM. | Those rows plan by sets, reps or time, and a typed weight where one applies. No %. |
| 9 | Exercises are swapped often. | A plan row belongs to its place in the session. Swap the exercise and the row keeps its sets, reps and rest; the load base is picked again. |
| 10 | Est. 1RM only comes from sets of 12 reps or fewer. | Muscular Endurance work above 12 reps gives no estimate from that phase. The best-ever figure still shows; otherwise you type the load. |
| 11 | A phase review is heavier than today's review. | Following the phase week spreads them at 4 to 7 a week. |
| 12 | Cardio is free text ("45 minutes", "10 KM", long interval notes). | The cardio plan is four weekly lines per session that you edit, not a calculated progression. |

## The phase review, step by step

Coach → client → Profile → **Phase review** (replaces "4-week review").

| Step | What you see | What you decide |
|---|---|---|
| 1. Consistency | How much of the plan was done over the closed weeks of the phase: strength sessions, cardio, mobility, check-ins, food logging and weigh-ins, each rated Consistent (85% or more), Partly (60% or more) or Not consistent, with the weeks that fell short. | Nothing to save; it tells you how far to trust the numbers in the steps after it. |
| 2. Training | Each exercise against the phase's own plan (changed 14 December, see "Changed 14 December: how a phase is read"): a mark for every week against what that week prescribed, sets done of planned, volume against the plan done in full, and the phase's best est. 1RM against the last phase of the same kind. A row opens to show each week's plan and logs. Sessions done. | Nothing to save; it feeds step 10. |
| 3. Weight and nutrition | Weekly average weight across the phase against the weight goal's pace. Calories and protein logged against targets, and days logged. | Nutrition phase for the next 4 weeks; new targets if they change. |
| 4. Goals | Each live goal with its verdict (on track, behind, reached). | Keep, met, replaced or dropped; add a new one. |
| 5. Challenges | Each open challenge with the check-in trend. | Trend or resolved. |
| 6. Cardio | Each session, planned against done, week by week (amount, average heart rate and the zone it fell in). A verdict per session: done as planned or not, in the right zone or not, and fitter, the same or worse (distance per heartbeat, 5% either way). A suggestion to maintain or progress. | Per session in step 10: maintain or progress, with the four weekly lines. |
| 7. Mobility | Days done against days planned, week by week (the number the client gives in the check-in), weeks unchanged, flexibility test results. A suggestion to keep or progress. | In step 10: keep, or progress with a note. |
| 8. Tests | Latest results before and after; when the retest is due. A retest falls due in Week 4 of every third phase (12 weeks), so the results are in for that review. | In step 10: ask for the retest this phase, or move it. |
| 9. Health and profile | Health register, level, days a week, life events in the next 4 weeks. | Confirm each health entry; change level or days if needed. |
| 10. Next phase | The plan grid (below) with the Programming Tools for their level and phase beside it. | Continue or switch; per exercise keep or swap, maintain or progress, goal, Weeks 1 to 4. **Save the plan.** |
| 11. Targets and note | 3 to 5 targets and a short phase note in your voice. | Edit, then **Save**. From stage 4, Week 1 is drafted from the plan for you to approve as usual. |

Heart-rate zones are yours (11 Dec): five zones, 50-60%, 60-70%, 70-80%,
80-90% and 90-100% of maximum heart rate, with maximum = 220 - age.

Steps 4 and 5 are today's forced checklist, moved in. The AI drafts a summary
and suggestions for each step (continue or switch, which exercises to maintain,
flags). The numbers come from the app's own rules, so they are the same each
time you open it.

## The next-phase plan

One row per exercise. An example (Intermediate, Hypertrophy):

| Exercise | Aim | Load base | Week 1 | Week 2 | Week 3 | Week 4 |
|---|---|---|---|---|---|---|
| Back Squat | Progress · volume +10% | 90 kg last phase / 95 kg best ever | 3 × 10–12 @ 72% (65 kg), 90s | 4 × 8–10 @ 75% (67.5 kg), 90s | 4 × 6–8 @ 78% (70 kg), 90s | 5 × 6–8 @ 78% (70 kg), 60s |
| Lat Pulldown | Maintain | – | 3 × 10–12 @ 45 kg, 90s | same | same | same |
| Side Plank | Progress | none (timed) | 3 × 40s, 60s | 3 × 45s | 4 × 45s | 4 × 50s |

- **Load base.** Both figures show for every lift. One switch sets the choice
  for all rows; any row can use the other. The base stays fixed for the phase.
- **% and weight.** Type either; the other follows. Weights round to the
  client's usual steps and keep their wording ("16 kg dumbbells").
- **Pre-fill.** Sets, reps and rest come from your template for their level,
  phase and days, matched by movement. The % comes from the week's rep range,
  kept inside the Programming Tools range.
- **Goal check.** Under a progressed row the grid shows what the plan adds up
  to ("Week 4 volume +14% on last phase") beside the goal you set.
- **Goals are measured** against the last logged week of the phase just
  finished (volume) or the chosen base (est. 1RM).
- **Maintain** keeps the exercise's current sets, reps, load and rest, even
  when the phase type changes around it.
- **Programming Tools.** The tab from your template workbooks (duration, sets,
  reps, rest, % 1RM, volume and intensity, for each phase and level) shows for
  the client's level and the phase picked. A cell outside the range turns
  amber; it is not blocked. The sheet has no Power column for beginners and no
  Rehab, so those have no range check.

## Picking the structure for the next phase

Three ways to start the grid (added 11 Dec):

| Start from | What happens |
|---|---|
| **The current structure** | Same sessions and exercises as the phase just finished. The default, and the only choice that fits most clients at first, since none is on a template. |
| **A saved template** | Any level, phase and days a week. Sessions are rebuilt from it; exercises carry over by movement; rows with no match are left for you to fill. Changing level also switches the Programming Tools shown. |
| **A new structure** | Add or remove sessions and rows in the grid. **Save as a template** stores it under a name, level, phase and days, for any client. |

Templates in the app today (17, all from the workbooks):

| Level | Muscular Endurance | Hypertrophy | Strength | Power |
|---|---|---|---|---|
| Beginner | 2-day | 3-day | 3-day | – |
| Intermediate | 3-day | 3-day, 4-day | 3-day, 4-day | 3-day, 4-day |
| Advanced | 3-day | 3-day, 4-day | 3-day, 4-day | 3-day, 4-day |

Gaps: no 5-day template at any level, and no 4-day template for beginners
(2 beginners already train 4 days). "Save as a template" fills these without
touching the workbooks. A new workbook tab can still be imported.

A template saved from the grid also keeps the % loads and the maintain or
progress choice for each row, which the workbook templates don't have.

## Longer plans: 8 or 12 weeks

Added 11 Dec. The plan can run 4, 8 or 12 weeks; you choose in step 10.

- **The review still comes every 4 weeks.** A longer plan is two or three
  phases planned in one go. Client titles don't change: each 4 weeks is its
  own phase ("Hypertrophy II · Week 1").
- **The plan carries over.** At a review inside a longer plan, step 10 opens
  with the next 4 weeks already filled in from the plan. You confirm them,
  change any row, or end the plan there and start a new one.
- **Each block of 4 can keep the phase type or move on**, so 12 weeks can be
  Hypertrophy, Hypertrophy, Strength, or a full run through the phases.
- **Load base.** Chosen at the start. At each review both figures show again:
  keep the base, or pick the new one, and the weights follow the same %.
- **Goals** are set per 4 weeks and checked at each review. The next block's
  goals arrive pre-filled from the plan.
- **Templates.** A plan saved as a template can be 4, 8 or 12 weeks. The
  workbook templates are 4 weeks; on a longer plan they fill each block (the
  same wave again from the new base, or the next phase's template when the
  type changes).
- You can also extend at a review: turn a 4-week plan into 8 or 12 by adding
  blocks, instead of starting a new plan.

## How the plan becomes the weekly plans

- Each new week's draft takes that week's column from the plan: sets, reps,
  rest, and the load worked out from the %.
- You still approve every week, and can change any week's draft. The plan
  itself stays as it was unless you edit it.
- The AI week review compares the planned step with what the client logged and
  suggests leaving the plan only for a reason: missed reps, pain, a health
  entry, a skipped session.
- 2-for-2 becomes an "ahead of plan" note, not an automatic load increase.
- On a review week, "Week N draft is ready" is replaced by "Phase review is
  ready". Nothing reaches the client until you save the review and approve
  Week 1, the same as an unapproved draft today.
- "Review now" closes a phase early (before travel, after an injury).
- New clients: Phase 1 is Weeks 1 to 4 from the template, with typed loads.
  Their first review, at Week 4, is where % loads begin.

## What the client sees

- The phase title and "Week n of 4", as now.
- With Week 1: the phase note and the 3 to 5 targets.
- On Profile, a "This phase" card: the targets, and for progressed lifts the
  goal and where it stands ("Squat: volume +10%, at +6%").
- Not shown: the % grid, maintain or progress labels, your notes.

## What gets built

1. **One clock. Built 11 Dec.** The review comes due when Week 4 of the phase
   closes, read from the phase titles clients already see
   (`lib/phase-clock.ts`, `lib/phase-reviews.ts`, `lib/cycle.ts`,
   `lib/ai/auto.ts`). No database change: nothing needs saving that the titles
   don't already say.
   - A phase's last week is its Week 4, or the week before you change the
     phase. It closes when the client taps "I'm done", or at 12:00 on the day
     the next week starts.
   - At that moment the AI review is drafted (once per phase) and you get
     "…'s phase review is due".
   - The review is finished when you save targets from the next phase's first
     week. Until then it stays under "Phase reviews due" on Today and Plans.
   - Plans shows each client's phase, week and expected review day. A draft
     that starts a new phase before its review is done carries a "Phase review
     due" banner. Nothing is blocked.
   - "4-week review" is now "Phase review" on the client's Profile. The page
     itself is still the old one until stage 2.
   - Only phases closing on or after 11 Dec count, so nobody is overdue on
     day one. First reviews, if weeks keep moving: 7 clients in the week of
     14 Dec, 4 in the week of 21 Dec, 7 in the week of 28 Dec, 4 in the week
     of 4 Jan.
2. **The review, looking back (steps 1 to 9). Built 11 Dec.** A stepped page
   built from what exists (`components/coach/phase-review.tsx`,
   `lib/review-steps.ts`). No database change.
   - Where: a client's Profile now has **Overview** (the old page) and
     **Phase review** (the stepped page). Every "phase review due" link lands
     on the stepped page. It shows the phase waiting for review, or, when none
     is waiting, the current phase so far.
   - Steps: 1 Consistency (added with stage 3). 2 Training (sessions done and
     check-in scores per week, then each exercise's first logged week against
     the last). 3 Weight and nutrition (weekly averages, pace against the
     weight goal, calories and protein logged against the target). 4 Goals and
     5 Challenges (the forced checklist, split in two). 6 Cardio (each
     session, planned against done). 7 Mobility (routine, how many weeks
     unchanged, logged days and check-in answers, flexibility tests). 8 Tests
     (retest status, before and after). 9 Health and profile (each health
     entry with a "Still right" button, level, sessions a week, main goal,
     life events in the next 4 weeks). Then the plan (step 10, stage 3), the
     AI draft and the targets editor (step 11).
   - The header counts what is left to decide or confirm in each step.
   - "Maintain or progress" for cardio and mobility, and "ask for the retest
     or move it", came with stage 3 (they needed the saved plan).
   - Retests follow the new rule everywhere (coach pages, the client's banner,
     the reminder push, the AI's context): see "Confirmed 11 December".
   - Found while building: 19 of 22 active clients are already overdue for a
     fitness retest under the old rule; 10 of 22 have no calorie or protein
     targets in the app, so step 2 cannot compare their logs with a target.
   - Added with stage 3 (11 Dec): step 1 Consistency, and the cardio and
     mobility verdicts and suggestions described in the step table.
3. **The next-phase plan (step 10). Built 11 Dec.** `lib/phase-plan.ts`
   (the rules), `lib/programming-tools.ts` (the tab from your workbooks),
   `components/coach/phase-plan.tsx` (the grid), `app/actions/phase-plan.ts`
   (saving), migration `0053_phase_plans.sql` (two tables: the plan, and one
   record per 4-week block holding its sessions, cardio, mobility and retest
   choice). Until 0053 is run the grid works but **Save the plan** is off.
   - What is there: the grid; both est. 1RM figures with a pick per row and
     one switch for all; pre-fill from the template for the level, phase and
     days; % and weight, each following the other; the goal check; the
     Programming Tools panel; three ways to start (current structure, a
     template, your own by adding and removing sessions and rows); 4, 8 or 12
     weeks, later blocks folded away; "Save as a template" and a list to
     rename or remove the ones you saved; maintain or progress for each cardio
     session; keep or progress for mobility; ask for the retest or move it.
   - How it fills in (my choices, yours to change):
     - The % is what the top of the week's rep range allows (Epley), pulled
       inside the Programming Tools range when the reps are inside it.
     - Loads stay on the client's own steps, counted from the weight
       prescribed now, in the words the plan already uses, in the unit that
       exercise is written in (a client on kg can train on lb plates).
     - Every figure is in the terms the weight is written in: one dumbbell
       for "in each hand", one side for "each side". Where a client logs the
       pair (60 for "Barbell + 30 kg each side") the log is halved. A row's
       est. 1RM comes only from weeks written the same way as now (per side
       or hand, or a plain figure), because a plain "40 kg" can mean the pair
       or one dumbbell. For "Barbell + X" the figure is the plates; the bar is
       not counted, as in the phase table.
     - A row with no est. 1RM (bodyweight, timed, band-assisted, "find your
       10-rep weight") takes sets and rest from the template; reps and load
       are set by hand.
     - No goal is filled in for you. One box sets the same goal for every
       progressed main lift; each row can differ.
     - The goal check counts every set of Week 4 at the top of its rep range.
       Volume is compared with the last logged week of the phase just
       finished; est. 1RM with the chosen base.
     - The amber range check and the one-goal box apply to the main movements
       only. Accessory, core and rotation rows are not checked: the templates
       themselves program those outside the phase's range.
     - Muscular Endurance has one load figure per level in your sheet (65, 70,
       75%); it is checked as 5 points either side.
     - A row whose Week 1 is 30% or more away from the load prescribed now
       carries a warning to check the est. 1RM.
     - Maintenance sets every row to maintain. Rehab has a goal in words.
   - Saved but not yet acted on: the retest choice (reminders still follow
     the date). The plan itself writes the weekly drafts since stage 4.
4. **The plan writes the weeks. Built 11 Dec.** `lib/plan-week.ts` (the
   rules), `lib/week-draft.ts` (the draft reads the plan), `lib/cycle.ts`
   (the review week), `app/actions/phase-plan.ts` (saving rebuilds a waiting
   draft), `components/coach/week-editor.tsx` (the plan beside the draft),
   `lib/ai/context.ts`, `lib/ai/rules.ts`, `lib/ai/tasks.ts` (the AI week
   review). No new database update: it reads the two tables of 0053. Until
   0053 is run, and for a client with no saved plan, drafts are made exactly
   as before (checked: the old and new code write the same draft).
   - **Week 1 of a plan** is built from the plan's own sessions and
     exercises: sets, reps, rest and the load in the words the plan uses. An
     exercise that was also in last week keeps its instructions, video,
     warm-up sets and superset; one new in the plan takes its movement and
     video from the library. The week's title is last week's when the phase
     type is the same (so Hypertrophy runs on into the next numbered block),
     the new type when you switched.
   - **Weeks 2 to 4** keep last week's sessions and exercises, so what you
     changed in a week stays, and take the plan's column for each exercise
     the plan names. The plan itself is never changed by a week.
   - **Swapped in a week, not in the plan:** the exercise stays, with the
     plan's sets, reps and rest for that place and last week's load, and says
     "The plan has X here … Change the plan if the swap stays."
   - **Not in the plan:** copied from last week, marked "Not in the phase
     plan". A plan row with no exercise in the week is named in a note.
   - **Notes, never changes:** "Ahead of plan" (2-for-2 met; not on a
     maintained row), "Missed reps last week" (every set under the bottom of
     the range), "Not logged last week", "Last week left the plan (40 kg where
     the plan had 45 kg). This week follows the plan again", and "Set by set
     last week: the plan's sets, reps and load replace those targets."
   - **Cardio** takes the plan's line for the week (matched by mode, in
     order). **Mobility:** "progress" puts a note on Week 1; "keep" silences
     the "unchanged for 4 weeks" note. The routine itself is still copied.
   - **Template progression and the automatic 2-for-2 "increase the load"**
     are off for a week the plan covers.
   - **On the draft:** a banner ("Phase plan: Hypertrophy, Week 2 of 4 … 12
     of 19 exercises are as planned: 6 changed from the plan, 1 not in the
     plan"), a line under each exercise with the plan's values and Maintain
     or Progress, "Use the plan" to put one exercise back, and "Rebuild from
     the plan" for the whole draft (replaces its sessions and exercises; the
     week's days, check-in questions and mobility stay).
   - **The review week.** For a client on plans, when the plan runs out the
     next draft is a copy of the last week, marked as waiting. It gets no AI
     review and no "draft is ready": "phase review is due" is the note you
     get. Saving the next-phase plan rebuilds that draft from the plan, runs
     the AI review and sends "Week N draft is ready". A client with no plan
     yet keeps both notes, as today.
   - **A draft that was not waiting** (made before the client's first plan,
     or the plan was changed after the draft) is never rebuilt by itself.
     The grid says "Week 24's draft is not as this plan has it (6 exercises
     differ)" with **Rebuild it from the plan**; the draft says the same.
   - **A longer plan** (8 or 12 weeks): the next block's Week 1 is built
     from the plan as saved when its week comes, reviewed and announced as
     usual; the phase review is due beside it.
   - **The AI week review** sees the plan on every exercise line ("plan: 4 x
     10 · 25 kg (72%) · 2 minutes; progress") and follows a new rule: the
     plan is the default; Progress or Hold with no new values when the logs
     support the step; leave the plan only for missed reps, pain, a health
     entry, a skipped session or a life event; 2-for-2 is "ahead of plan";
     a maintained exercise is frozen unless there is pain or a health
     conflict; an exercise you changed after the plan was applied is left
     as you set it.
   - Not built here: **"Review now"** (closing a phase early). The review
     still plans from the phase's own Week 1, and the phase titles are
     counted in fours from the title, so starting the same phase type early
     would not show as "Week 1". It needs a decision on how the title is
     counted. The **retest choice** (ask or move) is still only saved.
   - **Tried on the live database, 11 Dec**, on the made-up client "Plan
     Test" (a copy of one client's history; no email, no login, status
     Completed; `import-output/plan_test_client.sql` makes it,
     `delete_plan_test_client.sql` removes it). From the local preview:
     saved a plan for weeks 29 to 32 with two exercises on Maintain; built
     Week 29 (all 19 exercises as the plan's Week 1, set-by-set kept on the
     maintained one); changed the plan and rebuilt the draft from the grid;
     changed one exercise in the draft and put it back with "Use the plan";
     published Week 29; built Week 30 (the plan's Week 2, with "Last week
     left the plan (87.5 kg where the plan had 90 kg)"); rebuilt it from the
     draft screen. Also read what the AI week review is sent for the draft:
     the plan paragraph and "plan: ..." on every exercise and cardio line.
   - Added after that test: a session skipped whole is said once on the
     week ("... the plan moves on for their exercises anyway"), not on each
     of its exercises; a week with nothing logged at all gets "Nothing was
     logged in Week N. This draft takes week 2 of the plan anyway: hold it,
     or repeat last week"; the "Build the next week" card says when the
     draft will come from the plan.
   - **The AI week review, tried on the live app on 11 Dec** (Plan Test's
     Week 30 draft, with nothing logged in Week 29). It read the plan and
     said so on each exercise ("Plan steps to 4 x 8-10 at 95 kg ...
     suggest repeating Week 29"). It held every exercise the plan stepped
     up, left the two maintained ones alone, and said the easier steps
     could follow the plan as written. It also caught three planned loads
     that the client's equipment does not have (see the open point below),
     one planned load against an active pain entry, and block targets that
     no longer match the plan.
   - **Loads land on logged weights. Built 11 Dec, not pushed yet**
     (`lib/phase-plan.ts`). The "usual step" gave a calf raise at 110 kg, a
     25.5 kg kettlebell and a cable twist at 14.5 kg, none on the equipment.
     Now each exercise has a ladder: the weights logged on two or more of
     its last 60 sets, on the machine used last. A suggested load lands on
     the nearest one (the lighter on a tie); past either end the ladder
     carries on by the gap at that end.
     - A weight the plan asked for that the client did not use (110 kg
       written, 105 logged on every set) is left off until they log it.
     - A ladder is of one kind of equipment, as the weight is written:
       dumbbells up to 22.5 kg and then a 24 kg kettlebell are not a 1.5 kg
       step.
     - With fewer than two logged weights the row says "Step not known" and
       moves in the usual 2.5 kg (5 lb).
     - A typed weight is kept as typed. A plan saved before this keeps its
       loads until a row is changed.
     - On logs shaped like Plan Test's: calf raise 110 becomes 105 (then
       115), cable twist 14.5 becomes 13.75, the kettlebell is "Step not
       known". Not yet clicked through in the grid.
   - Still not tried: the review-week hold (it runs in the hourly job, for
     clients on the app) and "Save as a template" (it would add to the real
     template list).
   - Before the live test, checked with made-up weeks (33 checks of the
     rules, 36 of whole drafts against an in-memory copy of the tables).

5. **AI draft, targets, note, client card (step 11). Built 11 Dec, not
   pushed.** Needs database update `0055_phase_notes.sql` (one table:
   the phase note and the client's copy of the plan's goals). Until it is
   run the note can't be saved and the client's card shows targets only;
   everything else works.
   - **The AI draft** (`lib/ai/tasks.ts`) now also gives: a suggestion for
     each step (training, weight and nutrition, cardio, mobility, tests,
     health), shown at the top of that step; continue or switch, and which
     exercises it would hold on Maintain, shown on step 10; and a draft of
     the phase note. Words only: it never sets the grid (your choice,
     11 Dec). Drafts made before this show as before.
   - **The phase note** (`components/coach/phase-note.tsx`): step 11 has
     a box that starts from the AI's draft, 4 to 6 sentences in your
     voice, with its own Save. The client sees it once Week 1 of that
     phase is live.
   - **The client's "This phase" card** (Profile, in place of "Next 4
     weeks"; `lib/phase-card.ts`): the note, the targets, and "Lifts to
     progress": each progressed exercise that has a goal, with where it
     stands ("volume +10%, at +6%"). Volume is the latest logged week
     against the last week of the phase before; est. 1RM is the best of
     the phase so far against the base. Rehab shows the goal in words.
     The goals are copied from the plan when the plan or the note is saved.
   - **Changed for every client:** targets saved for a phase that has not
     started no longer show to the client until that phase's Week 1 is
     live.
   - **Publishing Week 1 of a phase that has a note** tells the client once
     ("Your new phase") and no weekly note is drafted for the week before:
     the phase note replaces it (your choice, 11 Dec). With no phase note
     the weekly note is drafted as before.
   - Checked: 10 checks of the goal rules; the review page, the note box
     and the card opened on Plan Test in the preview. Not tried: the AI
     draft itself (needs the live app), saving a note (needs 0055).
6. **Roll-out.** Test client first, then the clients whose Week 4 comes first.
   Each client's first phase review falls at the end of their current Week 4;
   the old 4-week review is switched off for a client at that point.

Each stage is usable on its own and ends with something to check on the test
client before the next begins.

## Confirmed 11 December

- **Clients see per-exercise goals** on the "This phase" card.
- **Default load base** is the best est. 1RM of the phase just finished, with
  best ever one tap away.
- **Retests** move from "every 3 months" to Week 4 of every third phase
  (12 weeks). A client's first one under the new rule is the first phase end
  on or after their current due date. Built with stage 2 (`lib/retest.ts`):
  tests done before 11 Dec keep "3 months later" as the date to reach; tests
  done after count 70 days, so a retest done up to two weeks late still lands
  on Week 4 of the third phase. The retest week is the last week of the first
  phase that closes on or after that date; it is overdue once that phase has
  closed with no new results.

- **Heart-rate zones** (from your Training Zones sheet): five zones, each 10
  points of maximum heart rate from 50%, maximum = 220 - age.
- **Consistency ratings**: Consistent at 85% or more of the plan, Partly at
  60% or more, over closed weeks only.
- **Mobility is counted in days.** Question 3 of the weekly check-in is now
  "On how many days did you do your mobility routine this week?" (0 to 7,
  started from the days ticked in the app, with the days in the plan shown).
  Built 11 Dec; needs database update `0054_mobility_days.sql`, and the old
  yes / partly / no question keeps being asked until it is run.
  - The review rates days done over days planned across the closed weeks
    ("22 of 28 days (79%)"). More days than planned count as the planned
    number. Check-ins from before the change keep their answer (partly counts
    as half); a phase with both kinds is rated as a share of the plan.
  - Yes / partly / no is still saved beside the days (all planned days = yes,
    some = partly, none = no), so the charts, the check-in notification and
    older screens keep working.
  - A client whose plan has a routine but no mobility days set (2 of 22 on
    11 Dec) can't be rated: the review says so and shows the days as given.

- **A logged pair is halved in the phase table too** (your yes, 11 Dec). A
  weight written per side or per hand and logged at 1.4 times the written
  figure or more is taken as both sides added up and halved, so est. 1RM,
  volume and the best set are in the terms the weight is written in. One rule
  for every screen (`lib/logged-weight.ts`, see "Every screen agrees" below).
  It does not touch a weight written plainly.

- **Different machines are compared machine by machine** (your ask, 11 Dec).
  The same exercise logged at very different weights is a different machine
  (a cable curl at 65 kg on one stack, 13.5 kg on another).
  - The rule (`lib/logged-weight.ts`): sessions are read in order. A session
    whose usual weight is 2.5 times every machine's last weight or more (or
    40% or less) is a new machine; otherwise it stays on the machine it has
    been on, or goes to the nearest one when it has moved 1.5 times or more. 2.5 and not 2, so that one plate to two, a plain figure logged
    as the pair, and lb typed as kg are not taken for a machine. A single odd
    week never draws later weeks to it, and a week with reps and weight typed
    the wrong way round decides nothing.
  - Phase table: an exercise on more than one machine in a period has a row
    for each ("Machine around 65 kg"), each compared only with itself. A
    machine with one week in the period has nothing to compare. Free weights
    read "Logged around ..." instead. On the long zooms the split is inside
    each movement; the movement's own line still mixes them.
  - Plan grid: est. 1RM, best ever, the load steps and last phase's volume
    come from the machine used last. The row says so when another machine
    was used in the phase under review, and the load warning says the weight
    written now may be for the other machine.
  - Not covered: machines less than 2.5 times apart.

- **Pull-ups count body weight: plus the added weight, less the support**
  (your asks, 11 Dec: "count weight + pull ups", then "assisted and
  supported pull ups can count as body weight - support"). Pull-ups and
  chin-ups only.
  - Written as added ("Add 5 kg weight", "10 kg dumbbell (hold between
    feet)", vest, belt, plate): the load is the client's body weight that
    week plus what was logged.
  - Written as support or assisted ("35 kg support", or the exercise is
    named "Assisted ..."): the load is the body weight less what was logged.
    A weight left blank takes the written figure, as everywhere.
  - Body weight is the average of the weigh-ins in the 7 days up to the
    session, else the nearest weigh-in.
  - A plain "15 kg" is read from the weeks around it: added weight when the
    last week of that exercise that said so was added weight, support when
    it was support. When no week of it says either, it is left as typed.
  - Once a client has a pull-up or chin-up week with added weight or a
    written support figure, their bodyweight-only weeks count as body
    weight too (across pull-ups and chin-ups, assisted or not), so assisted
    to bodyweight to weighted is one line and not a jump from "kg" to "reps"
    to "kg".
  - Left as they were: support with no figure written and none logged (a
    band, "appropriate support": the help is not known, so it stays a count
    of reps), a client who never had added weight or a support figure
    (still reps), and a client with no weigh-ins at all.
  - Slips in typing: a minus sign before a weight ("-35" on "35 kg
    support") is dropped. A support figure in kg at or above the client's
    body weight is taken as pounds read off the machine (100 "kg" on a 74 kg
    client is 100 lb). On added weight, a log of 60% of body weight or more
    is the whole load typed in. Not caught: a figure typed in the wrong unit
    that is still believable (26 kg of support logged as 26 lb).
  - All of a client's body-weight sets of one exercise are one "machine":
    going from 60 kg of support to none is progress, not another machine,
    and none of them is thrown out as a typo for being far above the rest.
  - On screen: est. 1RM and volume are of the whole load, the best set reads
    "BW + 5 kg x 11" or "BW - 35 kg x 8", and the row says "Body weight +
    added weight", "Body weight less support" or "Body weight counted". In
    the plan grid a % of est. 1RM is the whole load and the weight written
    is what gets there from the body weight now: the weight to add ("Add 15
    kg weight") or the support to set ("13.5 kg support"), so a higher %
    means less support. Changing a row's wording from support to added
    weight (or back) reworks its loads.

- **Every screen agrees** (your ask, 11 Dec). The pair rule and the pull-up
  rule are applied once, where the logs are loaded, so every figure worked
  out from them is the same everywhere. Different machines are kept apart
  on each screen that compares weeks.
  - Coach: phase review and phase table, plan grid, strength charts,
    timeline milestones, weekly trends on the Progress tab, the Analysis
    tab ("Training volume vs last time"), and the week editor's history
    pop-up and trends.
  - Client: Progress (weekly trends, session volume) and profile (strength
    charts, milestones). In the week-by-week history the sets still read as
    typed; only the "heavier than last week" mark follows the rules (on
    support, less support is the heavier week).
  - Strength charts: an exercise on two machines has a line for each, and a
    single odd week at a very different weight is left out. Assisted
    pull-ups are charted as body weight less support; other assisted work,
    and a band with no figure, is not charted as a lift.
  - Weekly trends: a week on another machine is not compared, and the row
    says which weeks.
  - Shown as typed, on purpose: the coach's week review, the client's
    session logger and history, and what the AI reads.

## Changed 14 December: how a phase is read

Built, checked and pushed live on 14 December. No database update needed.

The first version of step 2 put each exercise's first logged week next to its
last. That reads the template, not the client: the templates bring the reps
down and the load up from Week 1 to Week 4 on purpose (Hypertrophy 3 × 10-12
to 5 × 6-8, Strength 3 × 4-6 to 4 × 1-3), so volume "falls" and load "rises"
in every phase done exactly as written. Step 2 now asks three questions of
each exercise instead (the rules are in `lib/phase-analysis.ts`):

1. **Was it done as written?** Each week's logs against that week's own
   prescription, one mark a week:
   - **On plan**: every planned set logged, at the written load or more, reps
     in the range or above it.
   - **Ahead**: on plan, and heavier than written or every set at the top of
     the range.
   - **Just short**: every set logged at the written load, with a set or more
     under the range (11, 10, 9 against 10 to 12). On real logs this is the
     most common mark: loads are set at the edge of what the client can do.
   - **Behind**: a set missing, a lighter load, or no set in the range (the
     weekly draft's "missed reps" rule).
   - **Not done**: nothing logged in a week that has finished. A week still
     running is marked on what is logged so far and left out of the totals.
   Only the planned sets are marked. Where the load isn't a figure
   (Bodyweight, RPE 8) only sets and reps count.
2. **Is the client better than before?** The phase's best est. 1RM against
   the best of the last phase **of the same kind**, on the same machine:
   Hypertrophy against Hypertrophy, Strength against Strength. Across kinds
   the estimates don't compare (sets of 10 and sets of 3 give different
   figures), so a Hypertrophy phase after a Strength phase would always look
   like a drop. With no earlier phase of the kind, this phase's own first
   week stands in and is marked with a star: an easy week, so the change reads
   high. Within 3% counts as held: one rep more or less on the best set moves
   the estimate by 2.4 to 3%.
3. **Did the phase do its own job?**
   - **Strength**: the est. 1RM, taken from sets of 6 reps or fewer when
     there are any.
   - **Hypertrophy**: the work, as sets done of sets planned by movement.
     Four weeks of lifting can't show muscle growth, so the check is that the
     work was done and est. 1RM held or rose; growth is read from body weight
     and measurements over several phases.
   - **Muscular endurance**: the reps done at the written load. No est. 1RM:
     its sets run past 12 reps.

**Volume** is what was lifted against the plan done in full (every planned set
at the top of its rep range, at the written load: the plan grid's own rule).
85 to 100% is a phase done.

**Rep test.** A draft built from a saved phase plan ticks "Rep test (last
set)" by itself on the block's last week, on the main lifts being progressed,
so the phase ends on a tested set. Not on maintained rows, timed work, or in
Power, Rehab or Maintenance phases. It is a tick in the week: untick it to
leave it out. A week drafted without a saved plan never gets it.

**The next phase's base.** The plan grid's "last phase" est. 1RM is now the
same figure the review shows (one shared rule), so after a Strength phase it
comes from sets of 6 reps or fewer.

**The AI** gets the same figures with its phase review, and a standing rule
not to judge a phase by its first week against its last.

Left as it was: the "By phase" table and the other zooms on Progress still
show first logged week against last. They cover any stretch of weeks, not one
phase with its plan.

Open: in a Muscular endurance phase a rep test gives sets above 12 reps, which
the est. 1RM doesn't read, so the next phase's base still comes from the 10 to
12 rep weeks.

## Changed 19 December: loads follow the logs

Chirag asked for a critical review of the next-phase plan: the volume goal in Hypertrophy, the est. 1RM goal in Strength, and the templates. His words after it: the planning takes too long, the templates don't match the evidence so he rewrites everything by hand, and he doubts the volume goals. He approved all five changes below. Sections above that say otherwise ("the plan decides Weeks 1 to 4", the goal check, the template wave) describe the plan before this date.

**What the review found**

- Last week against last week volume was a load goal in disguise: both Week 4s were the same 5 × 6 to 8, so the only way to "more volume" was more weight. The check also compared the plan done in full with what was logged (8, 7, 6, 6, 6 logged, then the same load planned at 5 × 8, read as +21%).
- One week's volume is noisy. Across 2,504 pairs of consecutive weeks with the same prescription, it moved by a median 7%, and by more than 10% in 38% of them.
- Est. 1RM is the right thing to read in Strength, but a typed 4-week % goal sits inside the noise: one rep on the best set is about 3%. Block on block the median change on main lifts was +5% (722 pairs), with a quarter going down.
- No typed goal was ever saved: 0 of the 4 saved plans and 0 phase notes had one.
- The templates' weekly wave, 60 to 90 s rests on main lifts, 1 to 3 reps on every main lift by Week 4 of Strength, and accessories driven down to 6 to 8 at 45 s were the weak points. The sessions and movements were fine.

**What changed**

1. **A progressed lift holds one rep range, and its load follows the logs** (double progression). The plan sets the sets, reps and rest of each week and the load Week 1 starts at. After Week 1 the weekly draft moves last week's load by a fixed rule (`loadFromLogs` in `lib/plan-week.ts`):
   - every planned set at the top of the range: up one step of the client's own ladder;
   - the plan brings the reps down this week (4 to 6, then 3 to 5): up a step;
   - a set under the range: the load stays, and comes down a step if that happens two weeks running;
   - otherwise, or nothing logged: the load stays.
   It carries on from the load the client used when that isn't the one written (most sets at one weight, within 25% of it). The draft's note says what moved and why. Work set out set by set, bodyweight, band and timed work are left alone. This replaces "the plan decides Weeks 1 to 4" for loads. 2-for-2 is no longer needed on these rows.
2. **Where Week 1 starts**: the load the est. 1RM gives for the middle of the rep range with two reps in hand (Epley): 75% for 6 to 10, 71% for 8 to 12, 81% for 4 to 6, 78% for 5 to 8, 67% for 10 to 15. A lift whose rep range stays as it is keeps the load it is on. The grid shows the start as one box per row; it is his to change.
3. **New templates** (`supabase/migrations/0059_templates_steady_reps.sql`; the old ones are kept in `templates_backup_2026_12_19`). Week 1 has a set fewer than Weeks 2 to 4. Sets stop 1 to 2 reps short; the rep test stays on the last set of Week 4.

   | | Main lifts | Accessories |
   |---|---|---|
   | Hypertrophy, intermediate and advanced | 3 then 4 sets · 6 to 10 or 8 to 12 · 2 to 3 min | 2 then 3 sets · 10 to 15 · 60 to 90 s |
   | Hypertrophy, beginner | 2 then 3 sets · 8 to 12 · 2 min | 2 then 3 sets · 10 to 15 · 60 to 90 s |
   | Strength, intermediate and advanced | 3 then 4 sets · 4 to 6 (Weeks 1 and 2), 3 to 5 (Weeks 3 and 4); lunges and pulls 5 to 8 · 3 to 5 min | 2 then 3 sets · 8 to 12 · 90 s |
   | Strength, beginner | 2 then 3 sets · 5 to 8 · 2 to 3 min | 2 then 3 sets · 8 to 12 · 90 s |

   Core slots, sessions and movements are as they were. Muscular Endurance and Power are untouched for now.
4. **6 to 10 and 8 to 12 alternate** in Hypertrophy past beginner. The grid has a "Main lifts, reps" switch per block, set to the other range than the phase before (off the old templates, which end on 6 to 8, that is 8 to 12). The template stores 6 to 10; the switch rewrites the main lifts.
5. **No typed % goals.** The goal boxes and the goal check are gone from the grid. A lift is read as Up, Held (within 3%) or Down against the last phase of the same kind, as the Training step already does. The client's "This phase" card lists the progressed main lifts with that reading ("4 up, 3 level, 2 still building", each lift on a tap). Because a phase starts light, a lift is only called level or down once Week 4's rep test is logged. Rehab keeps its goal in words.
6. **Programming Tools**: Hypertrophy rest is 1 to 3 min (was 30 s to 1.5 min) and Strength reps 8 or fewer (was 6 or fewer), so the new templates aren't marked amber. The % is no longer range-checked on a row that follows the logs: where Week 1 starts is not a target.

**Plans saved before this date** have a load for every week and run on as they were (4 plans, all in their first or second week on 19 December). A row is handed to the logs by ticking "The load follows the logs" under Edit, or by changing the block's phase, level or template, which fills it again.

**Not done, on purpose**

- Logged RIR is not used to adjust est. 1RM or the rule: it is on 55% of sets and averages 0.7, too patchy to steer a load.
- A swapped exercise sitting in a plan row's place keeps last week's load, as before: its ladder isn't known to the plan.
- Week 1 always takes the plan's load, even where the range didn't change and last week's sets were all at the top. The rule picks that up a week later.

**Checks**: `import-output/.checks/plan-week-test.ts` (the weekly rule, 60 checks), `plan-rules-test.ts` (start loads, rep ranges, ladder steps, 27), `phase-card-test.ts` (the client card, 10), `draft-e2e-test.ts` (a draft built end to end from the logs, 42). The grid and the client card were looked at on a phone width with made-up data; not yet tried signed in on a real client.

## Added 19 December: whole-phase volume against the phase before

Chirag: "I also want the training review to show me how volume changed from the previous phase to this phase, apart from est1RM. Volume for the whole phase should be counted."

- Each exercise in the Training step now has a volume figure beside its est. 1RM: load × reps on every set logged in the phase's finished weeks, against the same sum over the whole of the phase just before it (any kind), on the same machine. Reps or seconds are summed where the load isn't a plain figure (body weight, counted body weight on pull-ups, support, timed work).
- A summary line gives the like-for-like total across the weighted exercises lifted in both phases.
- No verdict and no target: the Result chip still comes from the est. 1RM. At the same effort 6 to 10 lifts about 15% less volume than 8 to 12 (8 reps at 75% against 10 at 71%), so the alternating rep ranges will move it on their own.
- A % change is only worked out where the exercise was logged in the same number of weeks in both phases. On one client's real logs a 4-week phase after a 2-week one read +368% on the squat; there the two sums are shown with "4 wk vs 2" instead.
- The AI gets the same figures (lib/ai/phase-figures.ts) with the instruction to report a large move with its cause and never to judge a phase or set a target on volume.
- Code: `lib/phase-analysis.ts` (`volume` on each row, `total.volume`, `volumeSummary`), `components/coach/phase-analysis-rows.tsx`, `components/coach/phase-analysis.tsx`. Checks: `phase-analysis-test.ts` section 7 (12 checks).

## Added 19 December: the AI's suggestions as a table with Apply

Chirag: "These AI suggestions need to have a better UX. It's too crowded. There should be a nice clean table of what to maintain, what to progress and what to hold. And there should be an option on each one to apply to the plan as well as an option at the end to apply all to the plan."

- The paragraph at the top of the plan step is now a table: the phase (continue or switch), each exercise to maintain, each to hold, then one line for everything else on Progress. Columns: call, exercise, load, why. On a phone each line folds onto two.
- Each line has Apply; the foot has "Apply all to the plan" (the phase first, since changing it fills every row again). A line reads "In plan" from the grid itself, so a row changed by hand afterwards shows as not applied. Nothing is saved until the plan is saved.
- Maintain is the grid's own Maintain: same sets, reps, load and rest all phase, at the load named (or the load it is on now).
- Hold (my definition, to confirm): still a progressed row, but Week 1 starts at the load named or the load it is on now, in place of the est. 1RM figure; from Week 2 the load follows the logs like any progressed row.
- The AI's review now returns `calls` (exercise, maintain or hold, load, a reason of 12 words at most) in place of the `maintain` list. A draft made before this shows its maintain list in the table with the old, longer reasons and no hold lines until the review is run again.
- A suggestion for an exercise the plan has no row for reads "Not in plan".
- Code: `lib/phase-plan.ts` (`applyCall`, `callApplied`, `callsByRow`, `adviceLines`), `components/coach/plan-suggestions.tsx`, wired in `components/coach/phase-plan.tsx`; schema in `lib/ai/tasks.ts`. Checks: `plan-advice-test.ts` (23).

## Still an assumption

- **Est. 1RM** uses the same rule as the phase table (sets of 12 reps or
  fewer, odd sets left out).
- The stage 3 fill-in rules listed under "What gets built".
