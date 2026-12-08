// The terms clients agree to before using the app. They live on strongm8.com.
// TERMS_VERSION is their latest "last updated" date: new acceptances record it.
// TERMS_REQUIRED is the oldest acceptance that still counts. Set it to
// TERMS_VERSION when a change should make every client agree again; leave it
// when only new clients need to see the change (Chirag, 5 December 2026:
// onboarding refund wording, existing clients not asked again; 8 December
// 2026: breaks from training, same, the pause screen asks each time).

export const TERMS_VERSION = "2026-12-08";
export const TERMS_REQUIRED = "2026-12-02";
export const TERMS_UPDATED = "8 December 2026";

/** True when an acceptance (or guardian consent) of this version still counts. Versions are ISO dates. */
export const termsCurrent = (v: string | null | undefined) => !!v && v >= TERMS_REQUIRED;

export const TERMS_LINKS = [
  { label: "Terms of Use", href: "https://strongm8.com/terms-and-conditions/" },
  { label: "Privacy Policy", href: "https://strongm8.com/privacy-policy/" },
  { label: "Refund and Returns Policy", href: "https://strongm8.com/refund_returns/" },
];

/** Only a path inside the app, so a ?next= link can't send anyone elsewhere. */
export const safeNext = (n: string | undefined) => (n && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/terms") ? n : "/");
