import { AccessError, requireUser } from "@/lib/auth/session";
import { isCheckoutProofStorageConfigured } from "@/lib/checkout/config";
import { CheckoutError, checkoutInput, placeCheckout } from "@/lib/checkout/orders";

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const parsed = checkoutInput.safeParse(await request.json().catch(() => null));
    if (!parsed.success || !user.email) return Response.json({ error: "Check your cart and delivery details." }, { status: 400 });

    if (!isCheckoutProofStorageConfigured()) {
      return Response.json({ error: "Checkout is temporarily unavailable." }, { status: 503 });
    }
    const order = await placeCheckout(parsed.data, { id: user.id, email: user.email });
    return Response.json({ order }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AccessError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof CheckoutError) return Response.json({ error: error.message }, { status: 409 });
    console.error("Checkout could not create an order.");
    return Response.json({ error: "Checkout is temporarily unavailable." }, { status: 503 });
  }
}
