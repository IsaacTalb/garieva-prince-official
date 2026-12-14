import { z } from "zod";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { isCrossOriginWrite } from "@/lib/auth/request-origin";
import { adminError, adminMutation } from "@/lib/admin/api-response";
import { saveProductSizeChart } from "@/lib/db/d1/product_size_charts";
import { productSizeChartSchema } from "@/schemas/product-size-chart";

export async function PUT(request: Request, { params }: { params: Promise<{ productId: string }> }) {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (isCrossOriginWrite(request.method, request.headers, host ? `${url.protocol}//${host}` : url.origin)) {
    return adminError("Cross-origin request denied.", 403);
  }
  try {
    const actor = await requireAdmin();
    const id = z.string().min(1).max(128).safeParse((await params).productId);
    if (!id.success) return adminError("Invalid product ID.", 400);
    const parsed = productSizeChartSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return adminError(parsed.error.issues[0]?.message ?? "Check the size chart fields.", 400);
    const result = await saveProductSizeChart(id.data, parsed.data);
    if (!result) return adminError("Product not found.", 404);
    return await adminMutation({
      admin_user_id: actor.id, action: "updated", entity_type: "product_size_chart",
      entity_id: id.data, summary: result.rows.length ? "Updated product size chart" : "Cleared product size chart",
    }, "Product size chart updated.", result);
  } catch (error) {
    if (error instanceof AccessError) return adminError(error.message, error.status);
    if (error instanceof Error && /no such table/i.test(error.message)) return adminError("Size chart storage is not ready.", 503);
    return adminError("Unable to save the product size chart.", 500);
  }
}
