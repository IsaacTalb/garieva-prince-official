import { z } from "zod";
import { verifyOtp } from "@/lib/auth/otp";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, PASSWORD_SETUP_REQUIRED, passwordSetupMessage } from "@/lib/auth/password-policy";
import { isPasswordStorageReady, registerPasswordAccount, reservePasswordAttempt, resetAccountPassword } from "@/lib/auth/password-accounts";
import { createAndSetSession } from "@/lib/auth/session";
import { signedInResponse } from "@/lib/auth/session-response";

const email = z.string().trim().toLowerCase().max(255).pipe(z.email());
const newPassword = z.string().min(MIN_PASSWORD_LENGTH).max(MAX_PASSWORD_LENGTH);
const code = z.string().regex(/^\d{6}$/);
const input = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("sign_in"), email, password: z.string().min(1).max(MAX_PASSWORD_LENGTH) }),
  z.strictObject({
    action: z.literal("sign_up"), email, code, password: newPassword,
    name: z.string().trim().min(1).max(100), phone: z.string().trim().max(30).optional(),
  }),
  z.strictObject({ action: z.literal("reset"), email, code, password: newPassword }),
]);

const noStore = { "Cache-Control": "no-store" };
function fail(error: string, status: number) {
  return Response.json({ error }, { status, headers: noStore });
}

export async function POST(request: Request) {
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Please review the fields and try again.", 400);

  const data = parsed.data;
  try {
    if (!(await isPasswordStorageReady())) {
      return Response.json({ error: passwordSetupMessage, code: PASSWORD_SETUP_REQUIRED }, {
        status: 503, headers: noStore,
      });
    }
    if (data.action === "sign_in") {
      const account = await reservePasswordAttempt(data.email);
      const denied = () => fail("Sign-in failed. Check your details or use email recovery.", 401);
      if (!account || !(await verifyPassword(data.password, account.digest))) return denied();

      const token = await createAndSetSession({ userId: account.userId, passwordDigest: account.digest });
      return token ? signedInResponse(token) : denied();
    }

    const otp = await verifyOtp({
      email: data.email,
      code: data.code,
      purpose: data.action === "sign_up" ? "sign_up" : "sign_in",
    });
    if (!otp.verified) return fail(otp.error, 403);

    const digest = await hashPassword(data.password);
    if (data.action === "reset") {
      if (!(await resetAccountPassword(otp.email, digest))) {
        return fail("No account was found. Choose Sign up to create one.", 404);
      }
      return Response.json({ success: true }, { headers: noStore });
    }

    const userId = await registerPasswordAccount(otp.email, data.name, data.phone || null, digest);
    if (!userId) return fail("That account already exists. Sign in or reset its password.", 409);
    const token = await createAndSetSession({ userId, passwordDigest: digest });
    return token ? signedInResponse(token) : fail("Your password changed. Please sign in.", 409);
  } catch {
    console.error("Password account operation failed.");
    return fail("Account access is temporarily unavailable. Please try again.", 503);
  }
}
