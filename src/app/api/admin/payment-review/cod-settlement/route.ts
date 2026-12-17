import { z } from "zod";
import { adminError, adminMutation } from "@/lib/admin/api-response";
import { requireAdminCapability } from "@/lib/auth/admin-capabilities";
import { AccessError } from "@/lib/auth/session";
import { recordCodSettlement } from "@/lib/checkout/cod-settlement";
import { getDatabase } from "@/lib/db/d1/client";

const input = z.strictObject({
  orderId: z.string().trim().min(1).max(255),
  merchandise: z.number().int().min(1).max(100_000_000),
  shipping: z.number().int().min(0).max(100_000_000),
  reference: z.string().trim().min(3).max(80).regex(/^[A-Z0-9][A-Z0-9 ._/-]*$/i).transform(v => v.toUpperCase()),
});

export async function POST(request: Request) {
  try {
    const owner = await requireAdminCapability("cod:settle");
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return adminError("Enter the merchandise amount, separate delivery fee, and unique collection receipt.", 400);
    const saved = await recordCodSettlement(getDatabase(), { ...parsed.data, actor: owner.id });
    if (!saved) return adminError("Settlement was already recorded, the receipt is in use, or the amounts or order status don't match.", 409);
    return adminMutation({
      admin_user_id: owner.id, action: "created", entity_type: "checkout_order", entity_id: parsed.data.orderId,
      summary: "Recorded COD merchandise collection and unlocked eligible ownership claims.",
    }, "Collection recorded. The buyer is now eligible to receive an Owner Code.");
  } catch (error) {
    if (error instanceof AccessError) return adminError(error.message, error.status);
    console.error("COD collection could not be recorded.");
    return adminError("Collection could not be confirmed. Refresh before retrying.", 503);
  }
}
