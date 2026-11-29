import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { exchangeCode, listEvents, SCOPE } from "@/lib/google";

// Google sends the coach back here after they allow calendar access.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = url.origin;
  const back = (status: string) => NextResponse.redirect(`${origin}/coach/calendar?google=${status}`);

  const viewer = await getViewer();
  if (viewer?.role !== "coach") return NextResponse.redirect(`${origin}/`);
  const state = cookies().get("sm8-google-state")?.value;
  if (!state || state !== url.searchParams.get("state")) return back("expired");
  if (url.searchParams.get("error")) return back("denied");
  const code = url.searchParams.get("code");
  if (!code) return back("denied");

  const admin = createAdminClient();
  if (!admin) return back("server");
  try {
    const t = await exchangeCode(origin, code);
    if (!t.scope?.includes(SCOPE)) return back("no_calendar");
    if (!t.refreshToken) return back("no_refresh");
    const { error } = await admin.from("google_connections").upsert({
      id: true,
      email: t.email ?? "unknown",
      refresh_token: t.refreshToken,
      scope: t.scope,
      connected_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    // Read the calendar's time zone once, to check the connection works.
    try {
      const { timeZone } = await listEvents(admin, new Date(), new Date(Date.now() + 86400000));
      await admin.from("google_connections").update({ calendar_timezone: timeZone }).eq("id", true);
    } catch {
      /* shown on the Calendar page if it keeps failing */
    }
  } catch (e) {
    console.error("google connect", (e as Error).message);
    return back("failed");
  }
  const res = back("connected");
  res.cookies.delete("sm8-google-state");
  return res;
}
