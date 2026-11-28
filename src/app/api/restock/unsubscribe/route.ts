import { cancelSubscriptionById } from "@/lib/db/d1/restock_subscriptions";
import { readRestockUnsubscribeToken } from "@/lib/restock/unsubscribe-token";

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json(
      { error: "Invalid unsubscribe request." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const token = form.get("token");
  if (typeof token !== "string" || token.length > 256) {
    return Response.json(
      { error: "Invalid unsubscribe link." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const subscriptionId = await readRestockUnsubscribeToken(
      token,
      process.env.AUTH_SESSION_SECRET,
    );
    if (!subscriptionId) {
      return Response.json(
        { error: "This unsubscribe link is invalid or expired." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    await cancelSubscriptionById(subscriptionId);
    return Response.redirect(
      new URL("/restock/unsubscribe?done=1", request.url),
      303,
    );
  } catch (error) {
    console.error("Restock unsubscribe failed:", error);
    return Response.json(
      { error: "We couldn't update your subscription. Please try again." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
