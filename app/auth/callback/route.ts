import { createClient } from "@/lib/supabase/server";
import { NextResponse, type NextRequest } from "next/server";

// Finishes a Google or email-link sign-in, links the login to the client or
// coach record with the same email, then sends the person to their home.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  const supabase = createClient();
  const { error } = code && !searchParams.get("error")
    ? await supabase.auth.exchangeCodeForSession(code)
    : { error: true };
  if (error) {
    // Opened in a different browser from the one that asked for the link, or
    // opened twice. If this browser is signed in anyway, carry on.
    const { data } = await supabase.auth.getUser();
    if (data.user) return NextResponse.redirect(`${origin}/`);
    return NextResponse.redirect(`${origin}/login?error=auth`);
  }

  const { data: role } = await supabase.rpc("link_account");
  const home = role === "coach" ? "/coach" : role === "client" ? "/today" : "/welcome";
  return NextResponse.redirect(`${origin}${home}`);
}
