import { browserFacingRequestOrigin, isCrossOriginWrite } from "@/lib/auth/request-origin";
import { AccessError, requireUser } from "@/lib/auth/session";
import { z } from "zod";
import { CheckoutError, CheckoutUnavailable, checkoutInput, getCheckoutPayment, placeCheckout } from "@/lib/checkout/orders";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const id = z.uuid().safeParse(new URL(request.url).searchParams.get("requestId"));
    const order = id.success ? await getCheckoutPayment(id.data, user.id) : null;
    return Response.json({ order }, { status: order ? 200 : 404, headers });
  } catch (error) {
    if (error instanceof AccessError) return Response.json({ error: error.message }, { status: error.status, headers });
    return Response.json({ error: "Could not check this order." }, { status: 503, headers });
  }
}

export async function POST(request: Request) {
  try {
    if (isCrossOriginWrite(request.method, request.headers, browserFacingRequestOrigin(request.url, request.headers))
      || request.headers.get("sec-fetch-site") === "cross-site") {
      return Response.json({ error: "Cross-origin request denied." }, { status: 403, headers });
    }
    const user = await requireUser();
    const parsed = checkoutInput.safeParse(await request.json().catch(() => null));
    if (!parsed.success || !user.email) return Response.json({ error: "Check your cart and delivery details." }, { status: 400 });

    const order = await placeCheckout(parsed.data, { id: user.id, email: user.email });
    return Response.json({ order }, { status: 201, headers });
  } catch (error) {
    if (error instanceof AccessError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof CheckoutUnavailable) return Response.json({ error: error.message }, { status: 503, headers });
    if (error instanceof CheckoutError) return Response.json({ error: error.message }, { status: 409 });
    console.error("Checkout could not create an order.");
    return Response.json({ error: "Checkout is temporarily unavailable." }, { status: 503 });
  }
}
