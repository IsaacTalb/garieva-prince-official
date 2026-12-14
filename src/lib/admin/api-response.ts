import "server-only";
import { createAdminActivityLog } from "@/lib/db/d1/activity_log";

export function adminError(message: string, status: number) {
  return Response.json({ success: false, message, data: null }, {
    status, headers: { "Cache-Control": "private, no-store" },
  });
}

export function adminSuccess<T>(message: string, data: T | null = null, status = 200) {
  return Response.json({ success: true, message, data }, {
    status, headers: { "Cache-Control": "private, no-store" },
  });
}

/** Operational success must not be reported as failed after the underlying write committed. */
export async function adminMutation<T>(
  entry: Parameters<typeof createAdminActivityLog>[0],
  message: string,
  data: T | null = null,
  status = 200,
) {
  try {
    await createAdminActivityLog(entry);
  } catch {
    console.error("CMS activity could not be recorded after an admin mutation.");
    return adminSuccess(`${message} The activity log could not be updated.`, data, status);
  }
  return adminSuccess(message, data, status);
}
