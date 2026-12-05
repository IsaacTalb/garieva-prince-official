import { AccessError, requireAdmin } from "@/lib/auth/session";
import { getHomepageCover, saveHomepageCover } from "@/lib/db/d1/homepage-cover";
import { homepageCoverSchema } from "@/schemas/homepage-cover";

export async function PUT(request: Request) {
  try {
    await requireAdmin();
    const parsed = homepageCoverSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return Response.json({ error: "Check the launch date and use public HTTPS media URLs with supported file extensions." }, { status: 400 });
    }

    if (!(await getHomepageCover()).available) {
      return Response.json({ error: "Apply the homepage cover migration before saving." }, { status: 503 });
    }

    await saveHomepageCover(parsed.data);
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof AccessError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error("Homepage cover save failed.");
    return Response.json({ error: "The homepage cover could not be saved." }, { status: 500 });
  }
}
