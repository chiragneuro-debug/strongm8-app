import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Which release the server is running, so an open app can tell it's out of date.
export function GET() {
  return NextResponse.json({ id: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev" }, { headers: { "Cache-Control": "no-store" } });
}
