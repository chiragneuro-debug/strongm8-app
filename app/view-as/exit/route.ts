import { NextResponse, type NextRequest } from "next/server";
import { VIEW_AS_COOKIE } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const id = req.cookies.get(VIEW_AS_COOKIE)?.value;
  const res = NextResponse.redirect(new URL(id ? `/coach/clients/${id}` : "/coach", req.url));
  res.cookies.set(VIEW_AS_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
