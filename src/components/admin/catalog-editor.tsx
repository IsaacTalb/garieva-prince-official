"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Option = { id: string; name: string };
type Props = {
  action: "campaign" | "assignment" | "product" | "variant" | "coupon" | "coupon_active" | "grant_role" | "revoke_role";
  table?: "collections" | "drops";
  record?: Record<string, unknown>;
  products?: Option[];
};

export function CatalogEditor({ action, table, record, products = [] }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const text = (key: string) => String(record?.[key] ?? "");
  const editLabel = action === "assignment" ? "Assign or remove product" : action === "grant_role" ? "Grant role"
    : action === "revoke_role" ? "Revoke role" : action === "coupon_active" ? "Coupon availability"
      : record ? "Edit" : "Create";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (key: string) => String(form.get(key) ?? "");
    const id = record ? text("id") : undefined;
    let payload: Record<string, unknown> = { action, id };
    switch (action) {
      case "campaign":
        payload = { ...payload, table, name: read("name"), slug: read("slug"), description: read("description"),
          published: form.has("published"), opensAt: read("opensAt") ? read("opensAt") + ":00Z" : undefined };
        break;
      case "assignment":
        payload = { ...payload, table, productId: read("productId"), remove: form.has("remove") };
        break;
      case "product":
        payload = { ...payload, name: read("name"), slug: read("slug"), description: read("description"),
          price: Number(read("price")), active: form.has("active") };
        break;
      case "variant":
        payload = { ...payload, productId: record ? text("product_id") : read("productId"), size: read("size"), color: read("color"),
          price: read("price") ? Number(read("price")) : null };
        break;
      case "coupon":
        payload = { action, code: read("code"), kind: read("kind"), amount: Number(read("amount")) };
        break;
      case "coupon_active":
        payload.active = form.has("active");
        break;
      case "grant_role":
        payload = { action, email: read("email"), role: read("role") };
        break;
    }

    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/catalog", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const result = await response.json();
      setMessage(response.ok ? "Saved." : result.error ?? "Could not save.");
      if (response.ok) router.refresh();
    } catch {
      setMessage("Could not save. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details>
      <summary>{editLabel}</summary>
      <form className="admin-operation-form" onSubmit={submit}>
        {["campaign", "product"].includes(action) && <>
          <label>Name<input name="name" required maxLength={100} defaultValue={text("name")} /></label>
          <label>Slug<input name="slug" required maxLength={100} pattern="[a-z0-9]+(-[a-z0-9]+)*" defaultValue={text("slug")} /></label>
          <label>Description<textarea name="description" maxLength={2000} defaultValue={text("description")} /></label>
        </>}
        {action === "campaign" && <>
          {table === "drops" && <label>Release time (UTC)<input type="datetime-local" name="opensAt" required defaultValue={text("opens_at").replace(" ", "T").slice(0, 16)} /></label>}
          <label><input type="checkbox" name="published" defaultChecked={text("status") === "published"} /> Publish</label>
        </>}
        {(action === "assignment" || (action === "variant" && !record)) &&
          <label>Product<select name="productId" required defaultValue="">
            <option value="" disabled>Select product</option>
            {products.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select></label>}
        {action === "assignment" && <label><input type="checkbox" name="remove" /> Remove assignment</label>}
        {action === "variant" && <>
          <label>Size<input name="size" maxLength={50} defaultValue={text("size")} /></label>
          <label>Color<input name="color" maxLength={50} defaultValue={text("color_name")} /></label>
        </>}
        {(action === "product" || action === "variant") &&
          <label>Price (MMK){action === "variant" && " · Optional"}<input type="number" name="price" min={0} max={1000000000} required={action === "product"} defaultValue={text("price")} /></label>}
        {(action === "product" || action === "coupon_active") &&
          <label><input type="checkbox" name="active" defaultChecked={Number(record?.is_active) === 1} /> Active</label>}
        {action === "coupon" && <>
          <label>Coupon code<input name="code" required minLength={3} maxLength={32} /></label>
          <label>Discount<select name="kind"><option value="percentage">Percentage</option><option value="fixed">Fixed amount (MMK)</option></select></label>
          <label>Value<input type="number" name="amount" min={1} max={1000000000} required /></label>
        </>}
        {action === "grant_role" && <>
          <label>Verified user email<input name="email" type="email" required maxLength={255} /></label>
          <label>Role<select name="role"><option value="admin">Admin</option><option value="manager">Manager</option></select></label>
        </>}
        <button type="submit" disabled={busy} className="outline-button">{busy ? "Saving…" : editLabel === "Revoke role" ? editLabel : "Save"}</button>
        <span role="status">{message}</span>
      </form>
    </details>
  );
}
