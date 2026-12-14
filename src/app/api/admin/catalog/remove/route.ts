import { AccessError, requireAdmin } from "@/lib/auth/session";
import { adminError, adminSuccess } from "@/lib/admin/api-response";
import { catalogRemoveSchema, removeCatalogRecord } from "@/lib/admin/catalog-remove";
import { getDatabase } from "@/lib/db/d1/client";

const blockers = {
  products: "Delete is only available for hidden, unstocked products with no related records. Keep the product hidden if it has history.",
  categories: "Hide the category and move any products or subcategories out of it before deleting.",
  collections: "Move or archive the collection’s linked drops before removing this collection.",
  drops: "This drop was already removed or no longer exists.",
};

export async function POST(request: Request) {
  try {
    const actor = await requireAdmin();
    const parsed = catalogRemoveSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return adminError("Select a valid catalog record.", 400);
    const removed = await removeCatalogRecord(getDatabase(), actor.id, parsed.data);
    if (!removed) return adminError(blockers[parsed.data.resource], 409);
    const noun = removed.entity[0].toUpperCase() + removed.entity.slice(1);
    return adminSuccess(`${noun} ${removed.archived ? "archived" : "deleted"}.`);
  } catch (error) {
    if (error instanceof AccessError) return adminError(error.message, error.status);
    console.error("Catalog removal failed.");
    return adminError("Could not remove catalog record.", 500);
  }
}
