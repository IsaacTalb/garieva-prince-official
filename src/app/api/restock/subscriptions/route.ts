import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { createSubscription } from "@/lib/db/d1/restock_subscriptions";

const subscriptionSchema = z.strictObject({
  productId: z.string().trim().min(1).max(128),
  variantId: z.string().trim().min(1).max(128).nullable().optional(),
  email: z.email().max(255).optional(),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = subscriptionSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Please provide a valid email address and product option." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const user = await getCurrentUser();
    const email = user?.email ?? parsed.data.email;
    if (!email) {
      return Response.json(
        { error: "Please provide an email address." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const subscription = await createSubscription({
      productId: parsed.data.productId,
      variantId: parsed.data.variantId ?? null,
      email,
      userId: user?.id ?? null,
    });
    if (!subscription) {
      return Response.json(
        { error: "This product option is no longer available for restock alerts." },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }

    return Response.json(
      { success: true },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Restock subscription failed:", error);
    return Response.json(
      { error: "We couldn't save your request. Please try again." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
