"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import type { GarmentRegistration, RegisteredGarment } from "@/lib/nfc/item-registration";

export type GarmentOption = Pick<GarmentRegistration, "productId" | "variantId"> & { label: string };

const optionKey = ({ productId, variantId }: GarmentOption) => JSON.stringify([productId, variantId]);

export function RegisterGarments({ options }: { options: GarmentOption[] }) {
  const router = useRouter();
  const [serialText, setSerialText] = useState("");
  const [items, setItems] = useState<RegisteredGarment[]>([]);
  const [result, setResult] = useState<{ error: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const choice = new FormData(event.currentTarget).get("garment");
    const option = typeof choice === "string" ? options.find((entry) => optionKey(entry) === choice) : undefined;
    if (!option) return;
    const serials = serialText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    setBusy(true);
    setResult(null);
    setItems([]);
    try {
      const response = await fetch("/api/admin/nfc/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: option.productId, variantId: option.variantId, serials }),
      });
      const payload = await response.json();
      if (!response.ok || !payload?.success) {
        setResult({ error: true, text: payload?.message ?? "Garment registration failed." });
        return;
      }
      setItems(payload.data.items);
      setSerialText("");
      setResult({ error: false, text: payload.message });
      router.refresh();
    } catch {
      setResult({ error: true, text: "Could not confirm registration. Check the list before retrying." });
    } finally {
      setBusy(false);
    }
  }

  return <section aria-labelledby="register-garments-title" className="content-card">
    <h2 id="register-garments-title">Register physical garments</h2>
    <p>Create one inventory identity per physical garment. This does not add shop stock, link an order, or read or program the NFC badge.</p>
    {options.length === 0 ? <p>Create a catalog product before registering garments.</p> : (
      <form className="checkout-form" onSubmit={register}>
        <label>Product and variant
          <select name="garment" defaultValue="" disabled={busy} required>
            <option value="" disabled>Choose a product</option>
            {options.map((option) => (
              <option key={optionKey(option)} value={optionKey(option)}>{option.label}</option>
            ))}
          </select>
        </label>
        <label>Garment serials
          <textarea required rows={4} maxLength={1800} disabled={busy} value={serialText}
            onChange={(event) => setSerialText(event.currentTarget.value)}
            placeholder={"GP-001\nGP-002"} aria-describedby="serial-instructions" />
        </label>
        <p id="serial-instructions">Enter one unique serial per line, up to 25 at a time.</p>
        <button type="submit" className="primary-link" disabled={busy}>{busy ? "Registering…" : "Register garments"}</button>
      </form>
    )}
    {result && <p role={result.error ? "alert" : "status"}>{result.text}</p>}
    {items.length > 0 && <ul aria-label="Newly registered garments">
      {items.map((item) => (
        <li key={item.id}>
          <Link href={`/admin/nfc/provision?item=${encodeURIComponent(item.id)}`}>
            Prepare {item.serial} for NFC
          </Link>
        </li>
      ))}
    </ul>}
  </section>;
}
