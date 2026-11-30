# Phase 0 setup — your part

The code for Phase 0 is done. These steps connect it to your accounts. They take
about 45 minutes in total. Do them in order. Each step says what you should see
when it worked.

You'll end up with:

- **Staging**: your existing Supabase project (the one in `.env.local`), used for testing
- **Production**: a second Supabase project, created later, before the pilot

---

## 1. Update the database (Supabase, ~5 min)

1. Open your project at [supabase.com/dashboard](https://supabase.com/dashboard) → **SQL Editor** → **New query**.
2. Paste the whole of `supabase/migrations/0002_schema_v2.sql` and click **Run**.
   ✅ "Success. No rows returned."
3. Open `supabase/seed.sql`. Change `test-client@example.com` (near the top) to an email inbox you can open that **isn't** chirag@strongm8.com. A Gmail alias works, e.g. `yourname+test@gmail.com`.
4. Paste the edited seed into a new query and **Run**.
   ✅ In **Table Editor → clients**, there's a "Test Client" row with your test email.

> This adds you as the coach (chirag@strongm8.com) and a test client with a live Week 1. A draft Week 2 is included too, to prove that clients can't see drafts.

## 2. Allow sign-in links back to the app (Supabase, ~2 min)

**Authentication → URL Configuration**:

- **Site URL**: `https://app.strongm8.com`
- **Redirect URLs**, add all three:
  - `http://localhost:3000/auth/callback`
  - `https://app.strongm8.com/auth/callback`
  - `https://*-strongm8.vercel.app/auth/callback` (Vercel test previews; adjust the team name in step 5 if it differs)

## 3. Google sign-in (Google Cloud + Supabase, ~15 min)

1. Go to [console.cloud.google.com](https://console.cloud.google.com), signed in as chirag@strongm8.com. Create a project called **StrongM8 App**.
   (Phase 5 reuses this project for Calendar booking.)
2. **APIs & Services → OAuth consent screen**:
   - User type **External**, app name **StrongM8**, support email chirag@strongm8.com
   - App domain `strongm8.com`
   - Scopes: leave the defaults (email, profile, openid)
   - Publish the app, so it's not stuck in "Testing" and limited to test users
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Type **Web application**, name **StrongM8 Supabase**
   - **Authorized redirect URI**: copy it from Supabase → **Authentication → Sign In / Providers → Google** (it looks like `https://<your-project>.supabase.co/auth/v1/callback`)
4. Copy the **Client ID** and **Client secret** into that same Supabase Google provider page, turn it **on**, and **Save**.
   ✅ The Google provider shows as Enabled.

## 4. Code on GitHub (~5 min)

1. Create a **private** repository at [github.com/new](https://github.com/new) called `strongm8-app`. Don't add a README.
2. Tell me the repository address. I'll connect this folder and push the code. (Your `.env.local` keys are excluded and never uploaded.)

## 5. Hosting on Vercel (~10 min)

1. At [vercel.com](https://vercel.com), sign in with GitHub. Then **Add New → Project** → import `strongm8-app`. Vercel detects Next.js automatically.
2. Before deploying, open **Environment Variables** and add the same two values as your `.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
3. **Deploy**.
   ✅ You get a `*.vercel.app` link that shows the StrongM8 sign-in page.
4. Choose the **Pro** plan (≈$20/month). The free plan isn't allowed for commercial use.

## 6. app.strongm8.com (~5 min + DNS wait)

1. In Vercel, go to **Project → Settings → Domains** and add `app.strongm8.com`.
2. Vercel shows a **CNAME** record (`app` → `cname.vercel-dns.com`). Add it wherever strongm8.com's DNS is managed, e.g. your domain registrar or website host.
   ✅ Within minutes to a few hours, `https://app.strongm8.com` shows the sign-in page.

## 7. Try it

1. On your phone, open `https://app.strongm8.com` → **Continue with Google** as chirag@strongm8.com.
   ✅ You land on the **Clients** console and see "Test Client".
2. Sign out, then sign in with the test email (Google or email link).
   ✅ You land on **Today**, and **Plan** shows Week 1 only (no draft Week 2).
3. Add it to your home screen:
   - iPhone: Share → Add to Home Screen
   - Android: the install prompt

   ✅ It opens full-screen with the placeholder S8 icon.

Tell me anything that doesn't match the ✅ lines.

---

## Phase 2: program builder data (~3 min)

In the Supabase **SQL Editor**, run these two files in order, each in a new query:

1. `supabase/migrations/0003_program_builder.sql`
   ✅ "Success. No rows returned."
2. `supabase/data/library_and_templates.sql`. It's large (about 130 KB), so open it, select all and paste.
   ✅ In **Table Editor**, `exercise_library` has 198 rows and `templates` has 17.

---

## Phase 3: import the pilot clients' history (~10 min)

The import files are in the `import-output` folder of this project. They stay on your Mac and never go to GitHub.

1. Read `import-output/data-quality-report.md` first. It lists everything that couldn't be read cleanly. Nothing was guessed: those values are kept as notes.
2. In the Supabase **SQL Editor**, run these files one at a time, each in a new query: open the file, select all, copy and paste.
   1. `import_vishal.sql`, then `import_vishal_assessments.sql`
   2. `import_chetan.sql`, then `import_chetan_assessments.sql`
   3. `import_prajwal.sql`, then `import_prajwal_assessments.sql`
   4. `import_amar.sql`, then `import_amar_assessments.sql`

   ✅ Each one says "Success. No rows returned."
3. In the app, open **Clients**. ✅ Vishal, Chetan, Prajwal and Amar are there, each with their weeks under **Program** and their numbers under **Analysis**.

If you spot something wrong, tell me. The files are safe to run again after a fix: each replaces that client's previous import.

---

## Phase 4: chat, videos and notifications (~30 min, plus up to a day for email)

### 1. Update the database (~2 min)
In the Supabase **SQL Editor**, run these two files, each in a new query:
1. `supabase/migrations/0004_chat_media_push.sql`
2. `supabase/migrations/0005_service_role_grants.sql` (lets the server send notifications)

✅ Each says "Success. No rows returned."

### 2. Larger video uploads (Supabase, ~5 min)
On the free plan, Supabase caps every upload at **50 MB**, which is about 20–30 seconds of iPhone video. Pro (≈$25/month) lifts that.
1. **Organization → Billing**: switch to **Pro**.
2. **Storage → Settings**: set **Upload file size limit** to **200 MB** and save.

If you stay on the free plan for now, skip this step and leave out `NEXT_PUBLIC_MAX_UPLOAD_MB` in step 3. The app then tells clients to trim videos longer than about 25 seconds.

### 3. Keys on Vercel (~10 min)
Open **Vercel → strongm8-app → Settings → Environment Variables**. Add each of these for **Production** and **Preview**. Tick **Sensitive** for the secret ones (marked 🔒).

| Name | Where the value comes from |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` 🔒 | Supabase → **Project Settings → API Keys** → **Secret keys** → reveal and copy the `default` key (it starts with `sb_secret_`). It lets the server look up who to notify. It's never sent to phones. |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Copy from `.env.local` in this folder |
| `VAPID_PRIVATE_KEY` 🔒 | Copy from `.env.local` |
| `CRON_SECRET` 🔒 | Copy from `.env.local`. Vercel uses it to run the reminders every 15 minutes. |
| `NEXT_PUBLIC_MAX_UPLOAD_MB` | `200`, only if you did step 2 |

Then go to **Deployments**, open the latest one, and click **⋯ → Redeploy**.
✅ **Settings → Cron Jobs** lists `/api/cron/notify`, every 15 minutes.

### 4. Email when notifications are off (optional, ~10 min plus DNS wait)
Clients who haven't turned on notifications get an email for new messages and a new week. Without this step those emails just don't go out; everything else still works.
1. Sign up at [resend.com](https://resend.com) with chirag@strongm8.com.
2. **Domains → Add domain** → `strongm8.com`. Resend shows 3–4 DNS records: add them at GoDaddy (where strongm8.com's DNS is).
   ✅ Within a few hours the domain shows **Verified**.
3. **API Keys → Create** (permission: Sending access). Add two more variables in Vercel:
   - `RESEND_API_KEY` 🔒: the key
   - `EMAIL_FROM`: `StrongM8 <notifications@strongm8.com>`
4. Redeploy again.

### 5. Try it on your phones
1. On your phone, open StrongM8 **from the Home Screen** as chirag@strongm8.com. Go to **Inbox** and tap **Turn on notifications**, then allow.
2. On a second phone (or the same one in a private Safari tab), sign in as your test client. Go to **Me → Notifications → Turn on notifications on this phone** and tap **Send a test**.
   ✅ "Notifications are working" arrives within a few seconds.
3. As the test client:
   - send a message in **Chat**. ✅ Your phone gets "Test Client: …".
   - open a session and tap **Send a video** (or **● Record a video**) on an exercise, pick a set, and send. ✅ The progress bar fills, and your phone gets "New form video".
4. As coach, in **Inbox → Form videos to review**, open the video, tap **Reply about this video**, write a comment and send.
   ✅ The test client gets the notification, and in their Chat your comment shows under the video.
5. As the test client, go to **Me → Physique photos**, add a front photo and upload. ✅ It shows on the client page under **Videos & photos**.
6. Approve a draft week for the test client. ✅ They get "Week N is ready".

Reminders go out at 7 pm in each client's time zone (clients can change the hour under **Me → Notifications**), and only on days with something missing: today's weight or calories not logged, or weekly feedback due on the last two days of the week.

---

## Phase 5: booking calls (~25 min)

### 1. Update the database (~1 min)
In the Supabase **SQL Editor**, run `supabase/migrations/0006_booking.sql`.
✅ "Success. No rows returned."

### 2. Let the app use your Google Calendar (Google Cloud, ~10 min)
Sign in to [console.cloud.google.com](https://console.cloud.google.com) as chirag@strongm8.com and open the **StrongM8 App** project (the one used for Google sign-in).
1. **APIs & Services → Library**: search **Google Calendar API** and click **Enable**.
2. **Google Auth Platform → Data access** (older screens: **OAuth consent screen → Scopes**) → **Add or remove scopes**. Tick `.../auth/calendar.events`, then **Update** and **Save**.
3. **Google Auth Platform → Clients** (older: **Credentials**) → **Create client**:
   - Type **Web application**, name **StrongM8 Calendar**
   - **Authorized redirect URIs**: `https://app.strongm8.com/api/google/callback`
   - **Create**. Copy the **Client ID** and the **Client secret** now: Google only shows the secret once.

### 3. Keys on Vercel (~3 min)
In **Vercel → Settings → Environment Variables**, add for Production and Preview:

| Name | Value |
|---|---|
| `GOOGLE_CLIENT_ID` | the Client ID from step 2 |
| `GOOGLE_CLIENT_SECRET` 🔒 | the Client secret from step 2 |

Then tell me, and I'll push a commit so Vercel rebuilds with them.

### 4. Connect your calendar (~2 min)
1. In the app as coach, open **Calendar → Connect Google Calendar** and choose chirag@strongm8.com.
2. Google may say **"Google hasn't verified this app"**. That's expected: the app is yours and only you connect it. Tap **Advanced → Go to StrongM8**.
3. Tick the calendar permission and **Continue**.
   ✅ Back on Calendar: "Connected as chirag@strongm8.com".

### 5. Add your available times
On Google Calendar, add events titled exactly **Available** for the times clients may book, for example 8:00–9:00 am on weekdays. Repeating events work. Clients only see times inside these that don't clash with anything else.
✅ The Calendar page says how many "Available" blocks it found and how many free slots they give.

### 6. Try it
1. As the test client: **Me → Calls with Chirag** (or the **Next call** card). Pick a day and time, then **Book**.
   ✅ "Weekly Follow Up (Test Client)" appears on your Google Calendar with a Meet link. The test client gets the invite by email, and your phone gets "Test Client booked a call".
2. Tap **Move** and pick another time. ✅ The calendar event moves.
3. Tap **Cancel**. ✅ The event disappears and you get a notification.
4. Book again, then delete that event on Google Calendar yourself. ✅ Within 15 minutes the booking shows as cancelled in the app and the test client gets "Call cancelled".

The rules (call lengths, gap around calls, how far ahead clients must book, change or cancel, start-time grid and how many days ahead are shown) are at the bottom of the Calendar page. Clients get a reminder one hour before each call.

---

## Phase 6: progress and profile (~15 min)

### 1. Update the database (~1 min)
In the Supabase **SQL Editor**, run `supabase/migrations/0007_progress.sql`.
✅ "Success. No rows returned."

### 2. Fill in the gaps for each pilot client (~2 min each)
For Vishal, Chetan, Prajwal and Amar, open the client → **Notes & details → Client details** and add:
- **Main goal**: one line, shown at the top of their profile
- **Target weight**: draws the target line on their weight charts
- **Date of birth** and **Sex**: needed to compare fitness tests with norms (push-ups, sit-and-reach, curl-ups, 12-minute run, body fat, waist-to-hip)

Then open their **Profile** tab and, under **Next 4 weeks**, add the 2–3 targets you've decided for this block. Clients see exactly what you write there.

### 3. Check it
1. On each client page:
   - **Weekly progress** shows what the client sees for any week.
   - **Profile** shows their profile, plus **Engagement** and **Data checks** for you.
2. As the test client, open **Progress**:
   - **This week** has the five charts.
   - **My profile** has tiles, phases, strength, consistency, feelings, milestones and tests.
3. As the test client, go to **My profile → Enter retest results** (the banner shows within 2 weeks of the due date), enter one result and save. ✅ It shows as "→ new value" in the tests list, and you get a notification.

Blood-test ratings (e.g. "Prediabetes range") show only on your side; clients see the values.

---

## Phase 7: payments (~20 min)

The app links to the Razorpay subscriptions your clients already pay through. Paid Till then updates by itself after every payment. On 1 January it moves everyone to the new price at their first renewal on or after that date.

### 1. Update the database (~1 min)
In the Supabase **SQL Editor**, run `supabase/migrations/0010_payments.sql`.
✅ "Success. No rows returned."

### 2. API keys (Razorpay, ~3 min)
1. Razorpay Dashboard → **Account & Settings → API Keys**. Make sure the toggle at the top says **Live mode**.
2. If you already have a live key you use elsewhere (e.g. the website's WooCommerce plugin), **don't regenerate it**: that would break the website. Instead create a new key if Razorpay offers it, or use the existing Key ID and Secret if you have them saved.
3. Copy the **Key ID** (starts `rzp_live_`) and the **Key Secret**.

### 3. Webhook (Razorpay, ~3 min)
1. Razorpay Dashboard → **Account & Settings → Webhooks → Add New Webhook**.
2. **Webhook URL**: `https://app.strongm8.com/api/razorpay/webhook`
3. **Secret**: make up a long random password (e.g. from a password manager) and keep it for the next step.
4. **Active events**: tick every **subscription** event: `subscription.authenticated`, `activated`, `charged`, `pending`, `halted`, `cancelled`, `completed`, `updated`, `paused`, `resumed`.
5. **Create Webhook**.

### 4. Keys on Vercel (~3 min)
Vercel → strongm8-app → **Settings → Environment Variables**, add (Production):
- `RAZORPAY_KEY_ID` = the Key ID
- `RAZORPAY_KEY_SECRET` = the Key Secret
- `RAZORPAY_WEBHOOK_SECRET` = the webhook secret you made up

Then tell me, and I'll push a commit so they take effect.

### 5. Link existing subscriptions (~2 min)
1. Coach console → **Payments → Sync with Razorpay**.
   ✅ "Linked N subscriptions to M clients". It matches by the email on the Razorpay customer.
2. Anyone whose Razorpay email differs from their app email shows underneath: pick the client and tap **Link**.
3. Check the **Clients** list: each active client shows their weekly amount, UPI Autopay or Card, and Paid Till.

### 6. Check it
- After the next renewal, the payment appears under **Recent payments** and that client's **Paid Till** moves on a week, with no sync needed.
- As the test client, **Me → Membership** shows the details once the test client has a subscription. (It has none, so for now it says the details will show once they're linked.)

### What happens on 1 January 2027
- **Card clients:** in the week before their first renewal on or after 1 Jan, the app moves their Razorpay subscription to the new plan. They get a heads-up notification, and nothing is needed from them.
- **UPI Autopay clients:** Razorpay can't change a UPI amount. From 3 weeks before, they see **"Your weekly price is changing"** on Today with **Approve new amount**. That sets up a new UPI Autopay starting at that renewal, and the app stops the old one so they're never charged twice. They get reminders 21, 14, 7, 3 and 1 days before. **Payments → New price** shows who has approved.
  - Worth doing once in December: approve it yourself with one UPI client you can talk to, and check in Razorpay that the new subscription starts on the right date and the old one is set to end.
- **Overdue:** if a renewal fails, the client sees **"Your weekly payment didn't go through"** with **Pay now** on Today, and you get a notification. They keep full access. Paying starts a fresh subscription at the current price and cancels the failed one.
- **Future price changes:** **Payments → Weekly prices → Add a price change** works the same way.

---

## Later (not needed yet)

- **Production database:** before the pilot, we create a second Supabase project. We run both migrations there (but **not** the seed) and point the live site at it. Staging stays for testing.

## Sign-in emails: code + link that works in any browser (added 2026-11-30)

Email links used to work only in the browser that asked for them, so a link
opened from Mail (which opens Safari, not the Home Screen app) failed with
"may have expired". In Supabase → Authentication → Emails, set the body of
both **Magic Link** and **Confirm signup** to:

```html
<h2>Sign in to StrongM8</h2>
<p>Your sign-in code: <strong style="font-size:22px;letter-spacing:4px">{{ .Token }}</strong></p>
<p>Type it into the app, or <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email">tap here to sign in</a>.</p>
```

Check Authentication → URL Configuration → Site URL is `https://app.strongm8.com`.

## Phase 8: AI assistant coach (added 2026-11-30)

1. **Run migration** `supabase/migrations/0011_ai.sql` in the Supabase SQL Editor.
2. **Create an Anthropic API key**
   - Go to console.anthropic.com and sign up / sign in with chirag@strongm8.com.
   - Settings → Billing: add a card and buy some credit (e.g. US$25). Optionally set a monthly spend limit under Settings → Limits.
   - Settings → API keys → Create key, name it "StrongM8 app". Copy it (shown once). Don't paste it anywhere else.
3. **Vercel** → strongm8-app → Settings → Environment Variables: add `ANTHROPIC_API_KEY` (Production) with that key.
4. Tell Claude, who pushes a commit so it takes effect.

What runs on its own: call prep (hourly cron, for calls 1–14 hours away), the
"Needs a push" list on the Clients page (rules, no AI), and, when you publish a new
week, the weekly note for the week that just ended plus the 4-week review if a block
has finished (you get a push/email to review each; also listed under "Drafts to review"
on the Clients page). Week reviews run on their button. Model: Claude Opus 5.5.
