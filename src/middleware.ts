import { NextRequest, NextResponse } from "next/server";
import { isCrossOriginWrite } from "@/lib/auth/request-origin";

export async function middleware(request: NextRequest) {
  // Next normalizes loopback URLs. The Host header retains the browser-facing host.
  const host = request.headers.get("host");
  const origin = host ? `${request.nextUrl.protocol}//${host}` : request.nextUrl.origin;
  if (
    request.nextUrl.pathname.startsWith("/api/") &&
    isCrossOriginWrite(request.method, request.headers, origin)
  ) {
    const message = "Cross-origin request denied.";
    const body = request.nextUrl.pathname.startsWith("/api/admin/")
      ? { success: false, message, data: null }
      : { error: message };
    return NextResponse.json(body, {
      status: 403,
      headers: { "Cache-Control": "no-store" },
    });
  }

  // Custom auth is configured (D1 + Brevo OTP) - no Auth0 middleware needed
  if (!process.env.AUTH_SESSION_SECRET || !process.env.AUTH_OTP_PEPPER) {
    if (request.nextUrl.pathname === "/auth" || request.nextUrl.pathname.startsWith("/auth/")) {
      return NextResponse.json({ error: "Authentication is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.next();
  }
  // Custom auth handles sessions via D1 - no Auth0 middleware
  return NextResponse.next();
}

// Broad coverage is required for custom auth session handling.
// Authorization is enforced at the page/service boundary (requireUser, requireAdmin).
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt|sitemap.xml).*)"],
};