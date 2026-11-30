import { createClient } from "@/lib/supabase/server";
import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";

// Finishes an email-link sign-in from a link of the form
// /auth/confirm?token_hash=...&type=email (set in the Supabase email
// templates). Unlike /auth/callback, this works in whichever browser the
// email app opens, not only the one that asked for the link.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = (searchParams.get("type") ?? "email") as EmailOtpType;
  const supabase = createClient();

  if (tokenHash) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) {
      const { data: role } = await supabase.rpc("link_account");
      return NextResponse.redirect(`${origin}${home(role)}`);
    }
  }

  // The link was already used (opened twice, or checked by a mail scanner)
  // but this browser is signed in anyway: carry on.
  const { data } = await supabase.auth.getUser();
  if (data.user) return NextResponse.redirect(`${origin}/`);
  return NextResponse.redirect(`${origin}/login?error=auth`);
}

function home(role: unknown) {
  return role === "coach" ? "/coach" : role === "client" ? "/today" : "/welcome";
}
