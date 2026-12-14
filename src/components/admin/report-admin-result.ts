"use client";

import { toast } from "sonner";

type AdminResult<T> = {
  success: boolean;
  message: string;
  data: T | null;
};

export function notifyAdminError(message: string) {
  toast.error(message);
  return message;
}

export async function reportAdminResult<T = unknown>(response: Response, fallback: string): Promise<AdminResult<T>> {
  const value: unknown = await response.json().catch(() => null);
  const record = value && typeof value === "object" ? value as Partial<AdminResult<T>> : null;
  const success = response.ok && record?.success === true;
  const message = typeof record?.message === "string" && record.message ? record.message : fallback;
  const data = success ? record?.data ?? null : null;

  if (!success) toast.error(message);
  else if ((data && typeof data === "object" && ("cleanupWarning" in data && data.cleanupWarning ||
    "email" in data && data.email === "failed")) || message.endsWith("The activity log could not be updated.")) {
    toast.warning(message);
  } else toast.success(message);
  return { success, message, data };
}
