import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Refreshes the Supabase auth session on every request, sends signed-out
// visitors to /login, and sends signed-in visitors away from /login.
export async function middleware(request: NextRequest) {
  // Pass the path on to server layouts (the client layout uses it to keep
  // clients who are still onboarding on the onboarding screens)
  const reqHeaders = new Headers(request.headers);
  reqHeaders.set("x-pathname", request.nextUrl.pathname);
  let response = NextResponse.next({ request: { headers: reqHeaders } });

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
          response = NextResponse.next({ request: { headers: reqHeaders } });
          response.cookies.set({ name, value, ...options });
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({ name, value: "", ...options });
          response = NextResponse.next({ request: { headers: reqHeaders } });
          response.cookies.set({ name, value: "", ...options });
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
  // /api/cron and the Razorpay webhook check their own secrets.
  // /join is the public waitlist sign-up; the install guide is linked from the WhatsApp invite.
  const isPublic =
    path.startsWith("/login") || path.startsWith("/auth") || path.startsWith("/api/cron") || path.startsWith("/api/razorpay/webhook") ||
    path === "/join" || path === "/install-guide.pdf";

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
