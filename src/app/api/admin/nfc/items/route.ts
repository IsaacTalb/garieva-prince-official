import { adminError, adminSuccess } from "@/lib/admin/api-response";
import { requireAdmin, AccessError } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";
import { garmentRegistrationSchema, GarmentRegistrationConflict, registerPhysicalGarments } from "@/lib/nfc/item-registration";

export async function POST(request: Request) {
  try {
    const actor = await requireAdmin();
    const input = garmentRegistrationSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) {
      return adminError("Select a product or variant and enter 1–25 distinct serials using letters, numbers, hyphens, or underscores.", 400);
    }
    const items = await registerPhysicalGarments(getDatabase(), actor.id, input.data);
    return adminSuccess(
      items.length === 1 ? "Garment registered." : `${items.length} garments registered.`,
      { items },
      201,
    );
  } catch (error) {
    if (error instanceof AccessError) return adminError(error.message, error.status);
    if (error instanceof GarmentRegistrationConflict) return adminError(error.message, 409);
    console.error("Could not register physical garments.");
    return adminError("Could not register the garments. No inventory status was changed.", 500);
  }
}
