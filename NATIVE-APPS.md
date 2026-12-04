# StrongM8 on the App Store and Google Play

Plan written 4 December 2026. Follows PLAN.md ("Wrap the web app for the App
Store and Play Store with Capacitor, keeping one codebase").

## In short

- **Start the store accounts now.** They take the longest: Apple can take weeks
  to approve a business account, and Google makes new personal accounts run a
  14-day test with 12 people first.
- **Build once the beta is quiet**: about two weeks without fixes like the
  upload and notification ones of early December. Aim for late December.
- **One app, two stores.** The store apps open app.strongm8.com inside a native
  shell (Capacitor), so every screen stays the same and web changes still go
  live straight away. The shell adds what a web page can't do well: reliable
  notifications, uploads that keep going in the background, and the camera.
- **Realistic launch:** Android in January 2027; iPhone when Apple approves the
  account, likely January–February 2027.

## Why bother (what the store apps fix)

| Today (web app) | Store app |
|---|---|
| iPhone clients must add the app to their Home Screen before notifications work | Notifications work once they allow them |
| Android subscriptions expire silently (Anish, 3 Dec) and he gets nothing | Native push tokens don't expire this way; the app refreshes them on each open |
| A video upload stops when the phone locks or the app closes | Uploads carry on in the background until done |
| Clients pick a file from Photos | A proper "Record" screen, straight into the upload queue |
| Clients find the app by link | Clients find it in the store; feels like a "real" app |

## Decisions for Chirag

1. **Business or personal developer accounts?**
   - *Business (organisation)*: the stores show "StrongM8" as the seller. Needs
     a D-U-N-S number (free; about 1–2 weeks) and the business's registration
     documents. Google skips the 12-tester rule for business accounts.
   - *Personal*: the stores show your own name. Faster to open, but Google then
     requires the 14-day, 12-tester closed test before the app can go public.
   - **Decided 4 Dec 2026: business.** The company is **Neuroxis Enterprises
     (OPC) Private Limited**, a legal entity, so it qualifies. The stores show
     the app as "StrongM8" and the seller/developer as the company's legal
     name. The D-U-N-S request and both enrolments must use the legal name and
     registered address exactly as on the certificate of incorporation.
   - Apple checks that the organisation and its website match. strongm8.com
     already names the company (footer, Terms, Privacy, Refunds). Enrol with an
     @strongm8.com email.
   - Both stores need the same D-U-N-S number, so it comes first.
2. **How iPhone clients pay** (see "Payments and Apple" below).
   **Recommendation:** no payments inside the iPhone app; clients keep paying on
   the web.
3. **Android first?** Google reviews faster and the Android clients (Anish) have
   the worst notification problems today. **Recommendation:** yes, if Apple's
   approval is slow; ship each store as soon as it's ready.

## Payments and Apple

Apple takes a cut (15% for small businesses) of digital things sold inside iPhone
apps. Its exemption (guideline 3.1.3(d)) covers *real-time, one-to-one* services
and names fitness training, but Apple has said that messages answered later
don't count as real-time. StrongM8 is a mix of real-time calls and programs and
chat, so the exemption is not a safe bet.

Plan: the iPhone app sells nothing.

- No Pay now, onboarding fee or membership screens in the iPhone app. Clients
  join and pay on the website (strongm8.com / app.strongm8.com in Safari), as
  they do today through WhatsApp and Razorpay links.
- In the iPhone app, those screens say "Manage your membership at
  app.strongm8.com" with no button. That's Apple's usual rule outside the US.
- Android can keep Razorpay. Google's rules for services consumed outside the
  app are looser. We'll check them again when we submit.
- Fallback if Apple rejects this: Apple in-app purchase for the weekly
  subscription on iPhone only, with the price adjusted for Apple's 15%.

## Other store rules the app must meet first

- **Delete my account inside the app.** Both stores require it, and the app has
  none today. Add it under Me. It asks for confirmation, then removes the login
  and personal data and keeps what the law requires (payment records). Also add
  a web page for Google's "delete your data" link.
- **Sign in with Apple.** Apple requires it when an app offers Google sign-in.
  Options: add Sign in with Apple (Supabase supports it), or show only the
  email code on iPhone. **Recommendation:** add Sign in with Apple. Clients
  already signed up with email or Google keep using those.
- **Google sign-in can't happen inside the app's own web view** (Google blocks
  it). It has to open the system sign-in sheet and come back. Part of the build.
- **Privacy labels.** Both stores ask what data the app collects (health and
  fitness, photos and videos, messages, payments on Android). Filled in from the
  Privacy Policy dated 2 December 2026.
- **"Not just a website."** Apple rejects apps that are only a wrapped website
  (guideline 4.2). Native notifications, background uploads and the camera are
  the answer, so they must be in the first version.
- **Review login.** Both stores need a demo login. Use a dedicated reviewer
  client with a sample week, not a real client's data.
- **Health disclaimer.** The app already says to follow a doctor's advice and
  shows the PAR-Q. Reviewers look for this in fitness apps.

## What gets built

All in this repository, except the native shell, which lives in a new `mobile/`
folder (Capacitor project for iOS and Android).

1. **Native shell.** Opens app.strongm8.com, uses the StrongM8 icon and splash
   screen, opens links to other sites in the browser, and handles the
   phone's back button on Android.
2. **Notifications.** Native push through Firebase (Android) and Apple's push
   service (iPhone).
   - Server: `lib/notify.ts` sends to native devices as well as web ones. A new
     `device_tokens` table (migration). The Notifications log shows which kind
     of device was reached.
   - Tapping a notification opens the right screen, as on the web.
3. **Background uploads.** In the store app, the upload queue hands each video
   to the phone, which keeps sending it with the app closed (iOS background
   transfer / Android background work). The web app keeps today's queue.
4. **Camera.** "Record a video" opens the camera, then goes into the same
   picker (exercise, set, sound removed).
5. **Sign-in.** Google through the system sign-in sheet; Sign in with Apple; the
   email code unchanged.
6. **Store-only changes in the web app.** The app knows when it's running inside
   the store app: it hides payment buttons on iPhone, hides "Add to Home Screen"
   and web-notification set-up, and shows "Update the app" when a newer shell
   is needed.
7. **Delete my account** (web and store apps).

Estimate: about 1–2 weeks of build and testing, then store review: usually a
few days for Apple, a few days for Google, plus 14 days of closed testing if
the Google account is personal.

## Steps and who does what

| When | Step | Who |
|---|---|---|
| ~~Now~~ | ~~Decide business or personal accounts~~ Business (4 Dec) | Chirag |
| Now | Have the certificate of incorporation for Neuroxis Enterprises (OPC) Private Limited ready (exact legal name and registered address) | Chirag |
| ~~Now~~ | ~~Request a D-U-N-S number~~ Already had one (4 Dec) | Chirag |
| ~~Once D-U-N-S arrives~~ Done 4 Dec | Enrol in the Apple Developer Program as an organisation ($99/year) | Chirag |
| ~~Now~~ Done 4 Dec | Set up Sign in with Apple (App ID `com.strongm8.app`, Services ID `com.strongm8.app.web`, Supabase Apple provider, NEXT_PUBLIC_APPLE_SIGNIN=on). The Apple secret in Supabase expires every 6 months: renew by early June 2027 | Chirag |
| ~~Once D-U-N-S arrives~~ Done 4 Dec | Open the Google Play developer account as an organisation ($25 once); finish Google's identity and company checks | Chirag |
| Now | Create a Firebase project (free) for Android notifications | Chirag, with click-by-click steps from Claude |
| Beta quiet ~2 weeks | Build steps 1–7 above; test on the simulator, an Android emulator, and Chirag's phone | Claude |
| Build done | Make the reviewer login, screenshots and store listings (text, privacy labels) | Claude drafts, Chirag approves |
| Google, personal account | 14-day closed test with 12+ testers: current clients, family, friends | Chirag invites, Claude sends the steps |
| Submit | Submit to both stores; answer review questions | Claude prepares, Chirag submits (his accounts) |
| Live | Tell clients (What's new card + message); web app keeps working for anyone who doesn't switch | Chirag sends |

## Costs

- Apple Developer Program: US$99 a year.
- Google Play: US$25 once.
- Firebase (notifications): free at this size.
- Apple in-app purchase: only if Apple rejects the no-payments approach (15%
  of iPhone subscriptions).

## Risks

- **Apple's approval of the account is slow.** Mitigation: start now, call
  support after two weeks, and ship Android first.
- **Apple rejects the no-payments approach.** Mitigation: the in-app purchase
  fallback above.
- **Google's 12 testers.** Only with a personal account. Mitigation: business
  account, or start the closed test as soon as the first build works.
- **Two apps to keep updated.** Most changes are web changes and need no store
  update. Only changes to the native shell (notifications, uploads, camera)
  need a new store version.
