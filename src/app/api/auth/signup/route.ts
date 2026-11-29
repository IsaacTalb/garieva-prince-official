import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { RESEND_COOLDOWN_SECONDS } from "@/lib/auth/otp-challenge";
import { OtpCooldownError, sendSignUpOtp } from "@/lib/auth/otp";

import { isPasswordStorageReady } from "@/lib/auth/password-accounts";
import { PASSWORD_SETUP_REQUIRED, passwordSetupMessage } from "@/lib/auth/password-policy";

const emailInput = z.object({ email: z.string().trim().toLowerCase().max(255).pipe(z.email()), method: z.literal("password").optional() });

export async function POST(request: NextRequest) {
  const parsed = emailInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid email address", code: "INVALID_EMAIL" },
      { status: 400 },
    );
  }

  try {
    if (parsed.data.method === "password" && !(await isPasswordStorageReady())) {
      return NextResponse.json({ error: passwordSetupMessage, code: PASSWORD_SETUP_REQUIRED }, {
        status: 503, headers: { "Cache-Control": "no-store" },
      });
    }
    await sendSignUpOtp(parsed.data);
    return NextResponse.json({
      success: true,
      message: "Verification code sent. Check your email.",
    });
  } catch (error) {
    if (error instanceof OtpCooldownError) {
      return NextResponse.json(
        { error: "Please wait a minute between verification requests." },
        { status: 429, headers: { "Retry-After": String(RESEND_COOLDOWN_SECONDS) } },
      );
    }
    console.error("Verification code delivery failed.");
    return NextResponse.json(
      { error: "Failed to send verification code", code: "INTERNAL_ERROR" },
      { status: 500 },
    );
  }
}
