import { getDatabase } from "@/lib/db/d1/client";
import { z } from "zod";
import { browserFacingRequestOrigin, isCrossOriginWrite } from "@/lib/auth/request-origin";
import { AccessError, requireUser } from "@/lib/auth/session";
import { getPublicProfileConsent, savePublicProfileConsent } from "@/lib/db/d1/public-profiles";
import { publicUsernamePattern } from "@/lib/account/public-profile-path";

const payload = z.strictObject({
  username: z.string().regex(publicUsernamePattern).nullable(),
  enabled: z.boolean(),
});
const headers = { "Cache-Control": "private, no-store" };

export async function PATCH(request: Request) {
  const respond = (data: unknown, status: number) => Response.json(data, { status, headers });
  if (isCrossOriginWrite(request.method, request.headers, browserFacingRequestOrigin(request.url, request.headers))) {
    return respond({ error: "Cross-origin request denied." }, 403);
  }
  try {
    const user = await requireUser();
    const input = payload.safeParse(await request.json().catch(() => null));
    if (!input.success) return respond({ error: "Check your public profile settings." }, 400);
    if (!await getPublicProfileConsent(user.id, getDatabase())) {
      return respond({ error: "Public profiles are not available yet." }, 503);
    }
    const saved = await savePublicProfileConsent(user.id, input.data, getDatabase());
    if (!saved) return respond({ error: "Save a username first, then refresh this page and try again." }, 409);
    return respond(saved, 200);
  } catch (error) {
    if (error instanceof AccessError) return respond({ error: "Sign in to manage your public profile." }, error.status);
    return respond({ error: "Could not save profile sharing. Please try again." }, 503);
  }
}
