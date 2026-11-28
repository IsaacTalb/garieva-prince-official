import type { RestockNotification } from "./notifications";

export type RestockEmailConfig = {
  apiKey?: string;
  senderEmail?: string;
  senderName?: string;
  appBaseUrl?: string;
};

export async function sendRestockEmail(
  notification: RestockNotification,
  config: RestockEmailConfig = {
    apiKey: process.env.BREVO_API_KEY,
    senderEmail: process.env.BREVO_SENDER_EMAIL,
    senderName: process.env.BREVO_SENDER_NAME,
    appBaseUrl: process.env.APP_BASE_URL,
  },
): Promise<void> {
  const { apiKey, senderEmail } = config;
  if (!apiKey || !senderEmail) {
    throw new Error("Brevo is not configured for restock notifications.");
  }

  const baseUrl = config.appBaseUrl ?? "https://www.garievaprince.com";
  const productUrl = new URL(
    `/products/${encodeURIComponent(notification.productSlug)}`,
    baseUrl,
  ).toString();
  const unsubscribeUrl = new URL(
    `/restock/unsubscribe?token=${encodeURIComponent(notification.unsubscribeToken)}`,
    baseUrl,
  ).toString();
  const itemLabel = notification.variantLabel
    ? `${notification.productName} — ${notification.variantLabel}`
    : notification.productName;
  const safeItemLabel = escapeHtml(itemLabel);
  const safeProductUrl = escapeHtml(productUrl);
  const safeUnsubscribeUrl = escapeHtml(unsubscribeUrl);
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      accept: "application/json",
      "api-key": apiKey,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      sender: {
        email: senderEmail,
        name: config.senderName ?? "Garieva Prince",
      },
      to: [{ email: notification.email }],
      subject: `${notification.productName} is back in stock`,
      htmlContent: `
        <main style="font-family:Arial,sans-serif;line-height:1.6;color:#171717">
          <p style="letter-spacing:.14em;text-transform:uppercase">Garieva Prince</p>
          <h1>${safeItemLabel} is back</h1>
          <p>The piece you asked us to watch is available again.</p>
          <p><a href="${safeProductUrl}">SHOP THE PIECE</a></p>
          <p style="font-size:12px;color:#666">
            <a href="${safeUnsubscribeUrl}">Unsubscribe from this restock alert</a>
          </p>
        </main>`,
      textContent: `${itemLabel} is back in stock. Shop now: ${productUrl}\n\nUnsubscribe: ${unsubscribeUrl}`,
    }),
  });

  if (!response.ok) {
    throw new Error(`Brevo restock email failed with status ${response.status}.`);
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}
