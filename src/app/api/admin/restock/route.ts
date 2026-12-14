import { z } from "zod";
import { adminError, adminSuccess } from "@/lib/admin/api-response";
import { cancelAdminRestockSubscription } from "@/lib/admin/restock-admin";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";

const requestSchema = z.strictObject({ id: z.string().min(1).max(255) });

export async function PATCH(request: Request) {
  try {
    const admin = await requireAdmin();
    const parsed = requestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return adminError("Invalid restock subscription.", 400);
    const cancelled = await cancelAdminRestockSubscription(getDatabase(), admin.id, parsed.data.id);
    if (!cancelled) return adminError("This subscription is missing or is no longer active.", 409);
    return adminSuccess("Restock subscription cancelled.", { id: parsed.data.id });
  } catch (error) {
    if (error instanceof AccessError) return adminError(error.message, error.status);
    console.error("Admin restock cancellation could not be completed.");
    return adminError("The subscription could not be cancelled.", 500);
  }
}
