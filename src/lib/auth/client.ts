import "server-only";

export function isCustomAuthConfigured() {
  return (process.env.AUTH_SESSION_SECRET?.length ?? 0) >= 32 &&
    (process.env.AUTH_OTP_PEPPER?.length ?? 0) >= 32;
}
