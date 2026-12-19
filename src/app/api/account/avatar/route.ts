import { avatarObjectKey, avatarUrl, managedAvatarVersion, maxAvatarBytes } from "@/lib/account/avatar-path";
import { limitedBytes, MediaError } from "@/lib/admin/product-gallery-validation";
import { browserFacingRequestOrigin, isCrossOriginWrite } from "@/lib/auth/request-origin";
import { AccessError, requireUser } from "@/lib/auth/session";
import { isPaymentProofMime, matchesProofImage } from "@/lib/checkout/proof-image";
import { getDatabase } from "@/lib/db/d1/client";
import { ConfigurationError } from "@/lib/config";
import { privateObjectBucket } from "@/lib/r2/private-object-bucket";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const failure = (error: string, status: number) => Response.json({ error }, { status, headers });

async function updateAvatar(userId: string, previous: string | null, next: string | null) {
  const db = getDatabase();
  const [saved] = await db`UPDATE users SET avatar_url=${next}, show_avatar_publicly=0, updated_at=datetime('now')
    WHERE id=${userId} AND avatar_url IS ${previous} RETURNING id`;
  return Boolean(saved);
}

async function removeStoredAvatar(userId: string, value: string | null) {
  const version = managedAvatarVersion(value);
  if (!version) return;
  try {
    await privateObjectBucket().remove(avatarObjectKey(userId, version));
  } catch {
    console.warn("Unreferenced private avatar requires storage cleanup.");
  }
}

function denied(request: Request) {
  return isCrossOriginWrite(request.method, request.headers, browserFacingRequestOrigin(request.url, request.headers))
    || request.headers.get("sec-fetch-site") === "cross-site";
}

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const version = managedAvatarVersion(user.avatar_url);
    if (!version || request.headers.get("sec-fetch-site") === "cross-site" || new URL(request.url).search !== `?v=${version}`) {
      return failure("Photo not found.", 404);
    }
    const object = await privateObjectBucket().get(avatarObjectKey(user.id, version));
    if (!object) return failure("Photo not found.", 404);
    const { body, mime, length } = object;
    if (!isPaymentProofMime(mime) || !length || length > maxAvatarBytes) {
      await body.cancel();
      return failure("Photo not found.", 404);
    }
    return new Response(body, { headers: {
      ...headers, "Content-Type": mime, "Content-Length": String(length),
      "Content-Security-Policy": "default-src 'none'; sandbox", "Cross-Origin-Resource-Policy": "same-origin",
    } });
  } catch (error) {
    if (error instanceof AccessError) return failure("Sign in to view your photo.", error.status);
    return failure("Photo is unavailable.", 404);
  }
}

export async function POST(request: Request) {
  try {
    if (denied(request)) return failure("Cross-origin request denied.", 403);
    const user = await requireUser();
    const type = request.headers.get("content-type");
    if (!isPaymentProofMime(type)) return failure("Choose a JPG, PNG, or WebP image.", 415);
    const bytes = await limitedBytes(request, maxAvatarBytes);
    if (bytes.byteLength < 16 || !matchesProofImage(bytes, type)) return failure("Choose a valid JPG, PNG, or WebP image.", 415);
    const version = crypto.randomUUID();
    const url = avatarUrl(version);
    try {
      await privateObjectBucket().put(avatarObjectKey(user.id, version), type, bytes);
    } catch (error) {
      const code = error instanceof Error ? error.name : "";
      if (error instanceof ConfigurationError || ["AccessDenied", "InvalidAccessKeyId", "SignatureDoesNotMatch", "NoSuchBucket", "Unauthorized"].includes(code)) {
        console.error("Private avatar storage is not configured or lacks write access.");
        return failure("Photo storage isn’t available. Your current photo hasn’t changed. Please contact the shop.", 503);
      }
      console.error("Private avatar storage could not confirm the write.");
      return failure("Photo storage couldn’t finish the upload. Your current photo hasn’t changed. Try again later.", 503);
    }
    if (!await updateAvatar(user.id, user.avatar_url, url)) {
      await removeStoredAvatar(user.id, url);
      return failure("Your photo changed in another tab. Refresh and try again.", 409);
    }
    await removeStoredAvatar(user.id, user.avatar_url);
    return Response.json({ success: true, avatarUrl: url }, { status: 201, headers });
  } catch (error) {
    if (error instanceof AccessError) return failure("Sign in to update your photo.", error.status);
    if (error instanceof MediaError) return failure("Choose an image up to 2 MB.", error.status);
    // Uncertain D1 outcomes retain the candidate; the write may have committed.
    console.error("Private avatar upload could not be confirmed.");
    return failure("Could not confirm your photo. Refresh your profile before retrying.", 503);
  }
}

export async function DELETE(request: Request) {
  try {
    if (denied(request)) return failure("Cross-origin request denied.", 403);
    const user = await requireUser();
    if (user.avatar_url && !await updateAvatar(user.id, user.avatar_url, null)) {
      return failure("Your photo changed in another tab. Refresh and try again.", 409);
    }
    await removeStoredAvatar(user.id, user.avatar_url);
    return Response.json({ success: true }, { headers });
  } catch (error) {
    if (error instanceof AccessError) return failure("Sign in to remove your photo.", error.status);
    return failure("Could not confirm removal. Refresh your profile before retrying.", 503);
  }
}
