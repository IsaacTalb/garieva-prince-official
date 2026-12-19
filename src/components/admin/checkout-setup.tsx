import { requireAdminPageCapability } from "@/lib/auth/admin-capabilities";
import { checkoutSetup } from "@/lib/checkout/config";
import styles from "./checkout-setup.module.css";

/** Read-only. Payment destinations and credentials must never be CMS-editable. */
export async function CheckoutSetup() {
  const user = await requireAdminPageCapability();
  if (user.workspaceRole !== "owner") return null;

  const { qr, proofs } = checkoutSetup();
  const paused = qr !== "configured" || !proofs;
  return (
    <details className={styles.setup} open={paused}>
      <summary>Checkout setup <span>{paused ? "Action needed" : "Configured"}</span></summary>
      <div>
        <p><strong>Merchant MMQR</strong> · {qr === "configured"
          ? <a href="/api/checkout/qr" target="_blank" rel="noopener noreferrer">Preview QR in a new tab</a>
          : <>{qr === "missing" ? "Missing" : "Invalid"} QR configuration. Use a merchant-approved PNG, JPG or WebP (up to 2 MB). Upload the file to the private R2 bucket under <code>merchant-mmqr/</code> and set <code>CHECKOUT_MMQR_R2_KEY</code> to its object key. No public URL is needed.</>}</p>
        <p><strong>Private screenshots</strong> · {proofs ? "Storage settings present." :
          <>Check <code>R2_PRIVATE_BUCKET_NAME</code> and R2 access credentials. Use a separate private bucket, never the public product bucket.</>}</p>
        {paused
          ? <p>New orders are paused. Update the production Worker in Cloudflare → Settings → Variables and Secrets, then refresh here.</p>
          : <p>Before taking orders, verify the merchant name and recipient in your wallet without sending a payment, then test a private upload in staging. These checks only confirm the settings are present.</p>}
      </div>
    </details>
  );
}
