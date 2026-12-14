"use client";

import { notifyAdminError, reportAdminResult } from "@/components/admin/report-admin-result";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@/components/ui/interactive";

type Option = { id: string; name: string };
type Props = {
  action: "category" | "delete_variant" | "campaign" | "assignment" | "product" | "variant" | "grant_role" | "revoke_role";
  table?: "collections" | "drops";
  record?: Record<string, unknown>;
  products?: Option[];
  open?: boolean;
};

export function CatalogEditor({ action, table, record, products = [], open = false }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [confirmation, setConfirmation] = useState<Record<string, unknown> | null>(null);
  const text = (key: string) => String(record?.[key] ?? "");
  const statusValue = text("status");
  const campaignStatuses = table === "drops"
    ? record
      ? ["draft", "published", "scheduled", "active", "closed", "archived"]
      : ["draft", "published"]
    : record
      ? ["draft", "published", "archived"]
      : ["draft", "published"];
  const editLabel = action === "delete_variant" ? "Delete unused variant" : action === "assignment" ? "Assign or remove product" : action === "grant_role" ? "Grant role"
    : action === "revoke_role" ? "Revoke role"
      : record ? "Edit" : "Create";
  const isCreate = !record && action !== "delete_variant";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (key: string) => String(form.get(key) ?? "");
    const id = record ? text("id") : undefined;
    let payload: Record<string, unknown> = { action, id };
    switch (action) {
      case "category":
        payload = { ...payload, name: read("name"), slug: read("slug"), active: form.has("active") };
        break;
      case "campaign":
        payload = { ...payload, table, name: read("name"), slug: read("slug"), description: read("description"),
          status: read("status"), opensAt: read("opensAt") ? read("opensAt") + ":00Z" : undefined };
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
          price: read("price") ? Number(read("price")) : null, active: form.has("active") };
        break;
      case "grant_role":
        payload = { action, email: read("email"), role: read("role") };
        break;
    }

    if (action === "delete_variant" || action === "revoke_role" || (action === "assignment" && payload.remove)) {
      setConfirmation(payload);
      return;
    }
    await save(payload);
  }

  async function save(payload: Record<string, unknown>) {
    if (busy) return;
    setConfirmation(null);
    setBusy(true);
    setMessage("");
    setMessageIsError(false);
    try {
      const response = await fetch("/api/admin/catalog", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const result = await reportAdminResult(response, "Could not save.");
      setMessage(result.message);
      setMessageIsError(!result.success);
      if (result.success) router.refresh();
    } catch {
      setMessage(notifyAdminError("Could not save. Please try again."));
      setMessageIsError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className={`admin-catalog-editor${isCreate ? " is-create" : ""}${action === "product" ? " admin-catalog-editor--product" : ""}`} open={open || undefined}>
      <summary className={isCreate ? "primary-link" : "outline-button"}>{editLabel}</summary>
      <form className="admin-operation-form admin-operation-form--editor" onSubmit={submit}>
        {["campaign", "product", "category"].includes(action) && <>
          <label>Name<input name="name" required maxLength={100} defaultValue={text("name")} /></label>
          <label>Slug<input name="slug" required maxLength={100} pattern="[a-z0-9]+(-[a-z0-9]+)*" defaultValue={text("slug")} /></label>
          {action !== "category" && <label>Description<textarea name="description" maxLength={2000} defaultValue={text("description")} /></label>}
        </>}
        {action === "campaign" && <>
          {table === "drops" && <label>Release time (UTC)<input type="datetime-local" name="opensAt" required defaultValue={text("opens_at").replace(" ", "T").slice(0, 16)} /></label>}
          <label>Status<select name="status" defaultValue={statusValue || "draft"}>
            {campaignStatuses.map((status) => <option key={status} value={status}>{status.charAt(0).toUpperCase() + status.slice(1)}</option>)}
          </select></label>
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
          <label><input type="checkbox" name="active" defaultChecked={record ? Number(record.is_active) === 1 : true} /> Visible in shop</label>
        </>}
        {(action === "product" || action === "variant") &&
          <label>Price (MMK){action === "variant" && " · Optional"}<input type="number" name="price" min={0} max={1000000000} required={action === "product"} defaultValue={text("price")} /></label>}
        {(action === "product" || action === "category") &&
          <label><input type="checkbox" name="active" defaultChecked={Number(record?.is_active) === 1} /> Visible</label>}
        {action === "grant_role" && <>
          <label>Verified user email<input name="email" type="email" required maxLength={255} /></label>
          <label>Role<select name="role"><option value="admin">Admin</option><option value="manager">Manager</option></select></label>
        </>}
        {action === "delete_variant" && <p>Deletion is allowed only with zero stock and no order, garment, cart, restock, or audit references.</p>}
        <button type="submit" disabled={busy} className="outline-button">{busy ? "Saving…" : (action === "revoke_role" || action === "delete_variant") ? editLabel : "Save"}</button>
        {message && <p role={messageIsError ? "alert" : "status"} aria-live="polite" className="form-message">{message}</p>}
      </form>
      <Dialog open={confirmation !== null} onClose={() => setConfirmation(null)} title={`${editLabel}?`}>
        <p>Confirm this change before continuing.</p>
        <div className="form-actions">
          <button className="outline-button" type="button" onClick={() => setConfirmation(null)}>Cancel</button>
          <button className="primary-link" type="button" onClick={() => { if (confirmation) void save(confirmation); }}>Confirm</button>
        </div>
      </Dialog>
    </details>
  );
}
