import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyOtp } from "@/lib/auth/otp";
import { createAndSetSession } from "@/lib/auth/session";
import { sessionCookieName, sessionTtlSeconds } from "@/lib/auth/session-token";
import { resolveVerifiedUserId } from "@/lib/db/d1/users";

const verificationInput = z.object({
  email: z.string().trim().toLowerCase().max(255).pipe(z.email()),
  code: z.string().regex(/^\d{6}$/),
  purpose: z.enum(["sign_in", "sign_up"]),
});

export async function POST(request: NextRequest) {
  const parsed = verificationInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid verification request." }, { status: 400 });
  }
  try {
    const result = await verifyOtp(parsed.data);
    if (!result.verified) {
      return NextResponse.json({ error: result.error }, { status: 403 });
    }

    const userId = await resolveVerifiedUserId(result.email, parsed.data.purpose);
    if (!userId) {
      return NextResponse.json({ error: "User not found", code: "USER_NOT_FOUND" }, { status: 404 });
    }

    const token = await createAndSetSession({ userId });
    const secure = process.env.NODE_ENV === "production";
    const response = NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
    response.cookies.set(sessionCookieName(secure), token, {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: sessionTtlSeconds,
    });
    return response;
  } catch {
    console.error("OTP verification failed.");
    return NextResponse.json({ error: "Failed to verify code. Please try again." }, { status: 500 });
  }
}
