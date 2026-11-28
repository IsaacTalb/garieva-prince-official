import { NextRequest, NextResponse } from "next/server";
import { revokeSession } from "@/lib/auth/session";
import { sessionCookieName } from "@/lib/auth/session-token";

export async function POST(request: NextRequest) {
  const secure = process.env.NODE_ENV === "production";
  const cookieName = sessionCookieName(secure);
  const token = request.cookies.get(cookieName)?.value;
  if (token) await revokeSession(token);

  const response = NextResponse.redirect(new URL("/account/sign-in", request.url), 303);
  response.cookies.set(cookieName, "", {
    httpOnly: true,
    maxAge: 0,
    path: "/",
    sameSite: "lax",
    secure,
  });
  return response;
}
