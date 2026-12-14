import { AccessError, requireAdmin } from "@/lib/auth/session";
import { adminError, adminSuccess } from "@/lib/admin/api-response";
import { catalogRemoveSchema, getProductRemovalBlocker, removeCatalogRecord } from "@/lib/admin/catalog-remove";
import { getDatabase } from "@/lib/db/d1/client";

const blockers = {
  categories: "Hide the category and move any products or subcategories out of it before deleting.",
  collections: "Move or archive the collection’s linked drops before removing this collection.",
  drops: "This drop was already removed or no longer exists.",
};

export async function POST(request: Request) {
  try {
    const actor = await requireAdmin();
    const parsed = catalogRemoveSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return adminError("Select a valid catalog record.", 400);
    const db = getDatabase();
    const { resource, id } = parsed.data;
    const removed = await removeCatalogRecord(db, actor.id, parsed.data);
    if (!removed) return adminError(resource === "products" ? await getProductRemovalBlocker(db, id) : blockers[resource], 409);
    if (resource === "products") return adminSuccess("Product removed from the catalog. Its history was preserved.");
    const noun = removed.entity[0].toUpperCase() + removed.entity.slice(1);
    return adminSuccess(`${noun} ${removed.archived ? "archived" : "deleted"}.`);
  } catch (error) {
    if (error instanceof AccessError) return adminError(error.message, error.status);
    console.error("Catalog removal failed.");
    return adminError("Could not remove catalog record.", 500);
  }
}
