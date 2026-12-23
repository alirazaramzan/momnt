import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { resolvePostAuthRedirect, safeNextPath } from "@/lib/auth/roles";

/**
 * Landing route for links in Supabase auth emails (sign-up confirmation and
 * password reset). Supports both link styles:
 *   ?code=...                      PKCE (the default Supabase email template)
 *   ?token_hash=...&type=...       custom templates using {{ .TokenHash }}
 * On success the session cookie is set and the user is sent on:
 *   password reset  -> /reset-password
 *   ?next=/path     -> that same-site path (when allowed for their role)
 *   otherwise       -> their dashboard, by role
 * On failure (expired or reused link) -> /sign-in?error=link
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const requestedNext = safeNextPath(searchParams.get("next"));

  const supabase = await createClient();
  let verified = false;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    verified = !error;
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    verified = !error;
  }

  if (!verified) {
    const res = NextResponse.redirect(new URL("/sign-in?error=link", origin));
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  }

  let destination: string;
  if (type === "recovery") {
    destination = "/reset-password";
  } else {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { data: profile } = user
      ? await supabase
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .maybeSingle()
      : { data: null };
    destination = resolvePostAuthRedirect(profile?.role, requestedNext);
  }

  const res = NextResponse.redirect(new URL(destination, origin));
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}

