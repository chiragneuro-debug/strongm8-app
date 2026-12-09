import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Refreshes the Supabase auth session on every request, sends signed-out
// visitors to /login, and sends signed-in visitors away from /login.
export async function middleware(request: NextRequest) {
  // Pass the path on to server layouts (the client layout uses it to keep
  // clients who are still onboarding on the onboarding screens)
  // Built from the request's *current* headers each time: when the session is
  // refreshed below, the new cookies must reach the page too. (Reusing headers
  // copied before the refresh sent pages the expired token, so some reads came
  // back empty under RLS until the next reload.)
  const forward = () => {
    const h = new Headers(request.headers);
    h.set("x-pathname", request.nextUrl.pathname);
    return NextResponse.next({ request: { headers: h } });
  };
  let response = forward();
  // Every cookie set so far, re-applied whenever the response is rebuilt (the
  // session is split across several cookies; keeping only the last lost the rest)
  const pending = new Map<string, { value: string; options: CookieOptions }>();
  const rebuild = () => {
    response = forward();
    pending.forEach(({ value, options }, name) => response.cookies.set({ name, value, ...options }));
  };

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          request.cookies.set({ name, value, ...options });
          pending.set(name, { value, options });
          rebuild();
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({ name, value: "", ...options });
          pending.set(name, { value: "", options });
          rebuild();
        },
      },
    }
  );

  // Verifies the sign-in token locally (the project signs tokens with ES256
  // keys), refreshing it when it has expired. No round trip to the auth server
  // on every page, unlike getUser().
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims?.sub ? { id: data.claims.sub } : null;

  const path = request.nextUrl.pathname;
  // /api/cron and the Razorpay webhook check their own secrets; /api/push/renew
  // checks the session itself (or the old subscription endpoint).
  // /join is the public waitlist sign-up; the install guide is linked from the WhatsApp invite.
  const isPublic =
    path.startsWith("/login") || path.startsWith("/auth") || path.startsWith("/api/cron") || path.startsWith("/api/razorpay/webhook") || path === "/api/push/renew" ||
    path === "/join" || path.startsWith("/join/place/") || path === "/install-guide.pdf" || path.startsWith("/guardian/"); // a guardian's one-time consent link

  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (user && path.startsWith("/login")) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.json|icons|apple-icon|sw.js|install-guide\\.pdf|.*\\.(?:jpg|jpeg|png|webp|svg)$).*)",
  ],
};
