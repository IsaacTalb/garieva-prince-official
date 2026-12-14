import { adminError, adminSuccess } from "@/lib/admin/api-response";
import { catalogVisibilityInput, setCatalogVisibility } from "@/lib/admin/catalog-visibility";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";

export async function POST(request: Request) {
  try {
    const actor = await requireAdmin();
    const input = catalogVisibilityInput.safeParse(await request.json().catch(() => null));
    if (!input.success) return adminError("Choose 1–25 records and a visibility.", 400);
    const count = await setCatalogVisibility(getDatabase(), actor.id, input.data);
    if (!count) return adminError("No selected record needed that change.", 409);
    const noun = input.data.resource === "products" ? "Product" : "Category";
    return adminSuccess(count === 1 ? `${noun} updated.` : `${count} ${input.data.resource} updated.`, { count });
  } catch (error) {
    if (error instanceof AccessError) return adminError(error.message, error.status);
    console.error("Admin visibility update failed.");
    return adminError("Could not update visibility. No changes were recorded.", 500);
  }
}
