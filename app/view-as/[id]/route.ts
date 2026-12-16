import { NextResponse, type NextRequest } from "next/server";
import { getRealViewer, VIEW_AS_COOKIE } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

// Coach only: start viewing the app as one client (read-only)
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const viewer = await getRealViewer();
  if (viewer?.role !== "coach") return NextResponse.redirect(new URL("/", req.url));
  const supabase = createClient();
  const { data: client } = await supabase.from("clients").select("id").eq("id", params.id).maybeSingle();
  if (!client) return NextResponse.redirect(new URL("/coach/clients", req.url));
  // Audit trail (best effort: the table may not exist yet)
  try {
    await supabase.from("coach_view_log").insert({ coach_id: viewer.coach.id, client_id: client.id });
  } catch {}
  // Optional landing page inside the client app (e.g. their shared assessment)
  const to = req.nextUrl.searchParams.get("to") ?? "";
  const res = NextResponse.redirect(new URL(/^\/progress\/[a-z0-9/-]+$/i.test(to) ? to : "/today", req.url));
  res.cookies.set(VIEW_AS_COOKIE, client.id, { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 60 * 60 * 2 });
  return res;
}
