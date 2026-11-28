import "server-only";
import { NextResponse } from "next/server";
import { sessionCookieName, sessionTtlSeconds } from "./session-token";

export function signedInResponse(token: string) {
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
}
