import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { authUrl, googleConfigured } from "@/lib/google";

// Coach only: starts the one-time Google Calendar connection.
export async function GET(req: Request) {
  const viewer = await getViewer();
  const origin = new URL(req.url).origin;
  if (viewer?.role !== "coach") return NextResponse.redirect(`${origin}/`);
  if (!googleConfigured()) return NextResponse.redirect(`${origin}/coach/calendar?google=not_configured`);
  const state = crypto.randomUUID();
  const res = NextResponse.redirect(authUrl(origin, state));
  res.cookies.set("sm8-google-state", state, { httpOnly: true, secure: origin.startsWith("https"), sameSite: "lax", maxAge: 600, path: "/" });
  return res;
}
