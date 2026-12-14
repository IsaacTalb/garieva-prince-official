import { adminError, adminMutation } from "@/lib/admin/api-response";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { getHomepageCover, saveHomepageCover } from "@/lib/db/d1/homepage-cover";
import { homepageCoverSchema } from "@/schemas/homepage-cover";

export async function PUT(request: Request) {
  try {
    const admin = await requireAdmin();
    const parsed = homepageCoverSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return adminError("Check the launch date and use public HTTPS media URLs with supported file extensions.", 400);
    }

    if (!(await getHomepageCover()).available) {
      return adminError("Apply the homepage cover migration before saving.", 503);
    }

    await saveHomepageCover(parsed.data);
    return adminMutation({
      admin_user_id: admin.id, action: "updated", entity_type: "homepage_cover", entity_id: "1",
      summary: "Updated the homepage cover.",
    }, "Homepage cover updated.");
  } catch (error) {
    if (error instanceof AccessError) {
      return adminError(error.message, error.status);
    }
    console.error("Homepage cover save failed.");
    return adminError("The homepage cover could not be saved.", 500);
  }
}
