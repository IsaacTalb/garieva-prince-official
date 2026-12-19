import { Suspense } from "react";
import Link from "next/link";
import { ArrowUpRight, Nfc } from "lucide-react";
import { AccountProfileShell } from "@/components/account/account-profile-shell";
import { FloatingProductGrid } from "@/components/storefront/home-floating-showcase";
import { TransferOwnershipForm } from "@/components/ownership/ownership-transfer-controls";
import { requirePageUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";
import { getPublishedProducts } from "@/lib/db/d1/catalog";
import { getUserWardrobe } from "@/lib/db/d1/ownership";
import { getWardrobePurchases } from "@/lib/db/d1/wardrobe-purchases";
import { getWardrobeMedia } from "@/lib/db/d1/wardrobe-media";
import styles from "@/components/account/account-profile-shell.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "My wardrobe" };

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

function formatDate(value: string) {
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? value.replace(" ", "T") + "Z" : value;
  const date = Date.parse(normalized);
  return Number.isFinite(date) ? dateFormat.format(date) : null;
}

function variantLabel(size: string | null, color: string | null, serial?: string) {
  return [size ? `Size ${size}` : null, color, serial].filter(Boolean).join(" · ");
}

export default async function AccountWardrobePage() {
  const user = await requirePageUser();
  return (
    <AccountProfileShell user={user} active="wardrobe">
      <section className={styles.body} aria-labelledby="wardrobe-title">
        <header className={styles.bodyLead}>
          <h2 id="wardrobe-title">My wardrobe</h2>
          <Link href="/account/transfers">Ownership transfers <ArrowUpRight size={15} aria-hidden="true" /></Link>
        </header>
        <Suspense fallback={<p role="status">Loading wardrobe…</p>}>
          <WardrobeItems userId={user.id} />
        </Suspense>
      </section>
    </AccountProfileShell>
  );
}

function PurchaseClaimPrompt({ eligible, codeReady, orderHref }: { eligible: boolean; codeReady: boolean; orderHref: string }) {
  if (!eligible || !codeReady) {
    return (
      <div className={styles.claimNotice}>
        <p>{eligible ? "No valid Owner Code is available. Contact Garieva Prince with your order number to request a replacement." : "NFC claim isn’t available for this purchase yet."}</p>
        <Link href={orderHref}>View order</Link>
      </div>
    );
  }
  return (
    <div className={styles.claimNotice} data-claim-state="unclaimed">
      <p className={styles.claimBadge}><Nfc size={16} aria-hidden="true" /> NFC claim needed</p>
      <p>When your garment arrives, tap its NFC tag. Open the passport and enter your emailed Owner Code to register as its digital owner.</p>
      <Link href="/ownership#ownership-claim">How to claim <ArrowUpRight size={13} aria-hidden="true" /></Link>
    </div>
  );
}

async function WardrobeItems({ userId }: { userId: string }) {
  const [owned, purchased] = await Promise.all([getUserWardrobe(userId), getWardrobePurchases(getDatabase(), userId)]);
  if (!owned.length && !purchased.length) {
    const suggestions = await getPublishedProducts("", { limit: 6 });
    return (
      <>
        <p className={styles.intro}>Your wardrobe is empty. Approved purchases and claimed garments show up here.</p>
        <section aria-labelledby="wardrobe-suggestions">
          <header className={styles.bodyLead}>
            <h3 id="wardrobe-suggestions">Pieces to start with</h3>
            <Link href="/products">Shop all <ArrowUpRight size={15} aria-hidden="true" /></Link>
          </header>
          {suggestions.length > 0 ? <FloatingProductGrid products={suggestions} label="Wardrobe suggestions" wardrobe />
            : <p>New pieces will be here when they’re available.</p>}
        </section>
      </>
    );
  }

  const imageFor = await getWardrobeMedia([...owned.map((item) => item.product_id), ...purchased.map((item) => item.productId)]);
  const products = [
    ...owned.map((item) => {
      const href = `/piece/${encodeURIComponent(item.public_id)}`;
      const date = formatDate(item.owned_since);
      return {
        id: `owned:${item.product_item_id}`, name: item.product_name, slug: item.product_slug, href,
        ...imageFor(item.product_id, item.variant_color),
        details: <div className={styles.pieceDetails}>
          <p>{variantLabel(item.variant_size, item.variant_color, item.serial_number)}</p>
          <p className={styles.status}>{date ? `Owned since ${date}` : "Claimed ownership"}</p>
        </div>,
        actions: <details className={styles.pieceActions}>
          <summary>Transfer ownership</summary>
          <TransferOwnershipForm publicId={item.public_id} />
        </details>,
      };
    }),
    ...purchased.map((item) => {
      const order = `/account/orders/${encodeURIComponent(item.orderId)}`;
      const date = formatDate(item.purchasedAt);
      const variant = variantLabel(item.size, item.color);
      return {
        id: `purchase:${item.id}`, name: item.productName, slug: item.productSlug,
        href: item.productVisible ? `/products/${encodeURIComponent(item.productSlug)}` : order,
        ...imageFor(item.productId, item.color),
        details: <div className={styles.pieceDetails}>
          {variant && <p>{variant}</p>}
          <p className={styles.status}>Purchased{item.quantity > 1 ? ` × ${item.quantity}` : ""}</p>
          {date && <p>{date}</p>}
          {!item.claimServiceAvailable ? <div className={styles.claimNotice}>
            <p>Digital ownership claims are temporarily unavailable. Your purchase is still recorded.</p>
            <Link href={order}>View order</Link>
          </div> : item.awaitingCodBalance ? <div className={styles.claimNotice}>
            <p>Your deposit is confirmed. Digital ownership unlocks after Garieva Prince records the full merchandise payment.</p>
            <Link href={order}>View order</Link>
          </div> : <PurchaseClaimPrompt eligible={Boolean(item.publicId)} codeReady={item.hasActiveClaimCode} orderHref={order} />}
        </div>,
      };
    }),
  ];
  return <FloatingProductGrid products={products} label="Your wardrobe pieces" wardrobe />;

}
