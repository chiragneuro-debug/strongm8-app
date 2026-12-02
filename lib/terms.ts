// The terms clients agree to before using the app. They live on strongm8.com;
// TERMS_VERSION is their "last updated" date. When the terms change, update it
// here and every client is asked to agree again the next time they open the app.

export const TERMS_VERSION = "2026-12-02";
export const TERMS_UPDATED = "2 December 2026";

export const TERMS_LINKS = [
  { label: "Terms of Use", href: "https://strongm8.com/terms-and-conditions/" },
  { label: "Privacy Policy", href: "https://strongm8.com/privacy-policy/" },
  { label: "Refund and Returns Policy", href: "https://strongm8.com/refund_returns/" },
];

/** Only a path inside the app, so a ?next= link can't send anyone elsewhere. */
export const safeNext = (n: string | undefined) => (n && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/terms") ? n : "/");
