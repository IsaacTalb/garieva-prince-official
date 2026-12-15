"use client";

import { notifyAdminError, reportAdminResult } from "@/components/admin/report-admin-result";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { catalogHandleBase } from "@/lib/admin/catalog-handle";
import { Dialog } from "@/components/ui/interactive";
import { CatalogCreateAssetField, ProductUploadField } from "./catalog-create-asset";
import { runProductUploads, stageCreatedCatalogAsset, type ProductUpload } from "./catalog-create-asset-queue";
import { uploadDropCover } from "./drop-cover-upload";
import styles from "./catalog-forms.module.css";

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
  const [assetFile, setAssetFile] = useState<File | null>(null);
  const [productUploads, setProductUploads] = useState<ProductUpload[]>([]);
  const [createdProductId, setCreatedProductId] = useState("");
  const [createdDrop, setCreatedDrop] = useState<{ id: string; name: string; cover: "none" | "pending" | "saved" } | null>(null);
  const [visible, setVisible] = useState(Number(record?.is_active) === 1);
  const [publishPhotos, setPublishPhotos] = useState(true);
  const [colorHex, setColorHex] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [confirmation, setConfirmation] = useState<Record<string, unknown> | null>(null);
  const text = (key: string) => String(record?.[key] ?? "");
  const statusValue = text("status");
  const [handleName, setHandleName] = useState(() => String(record?.name ?? ""));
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
  const resource = action === "campaign" ? (table === "drops" ? "drop" : "collection") :
    action === "variant" ? "variant" : action === "product" ? "product" : action === "category" ? "category" : null;
  const heading = resource ? `${record ? "Edit" : "Create"} ${resource}` : editLabel;
  const isAssetCreate = !record && (action === "product" || action === "campaign");
  const descriptions = {
    product: "Set the storefront identity, price and visibility. Stock is managed separately.",
    drop: "Prepare the storefront listing and specify its release time.",
    collection: "Set up a storefront grouping for related products.",
    variant: "Add a size to a product color and set its starting quantity.",
    category: "Edit the name and visibility of this category.",
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (key: string) => String(form.get(key) ?? "");
    const id = record ? text("id") : undefined;
    let payload: Record<string, unknown> = { action, id };
    switch (action) {
      case "category":
        payload = { ...payload, name: read("name"), active: form.has("active") };
        break;
      case "campaign":
        payload = { ...payload, table, name: read("name"), description: read("description"),
          status: read("status"), opensAt: read("opensAt") ? read("opensAt") + ":00Z" : undefined };
        break;
      case "assignment":
        payload = { ...payload, table, productId: read("productId"), remove: form.has("remove") };
        break;
      case "product":
        payload = { ...payload, name: read("name"), description: read("description"),
          price: Number(read("price")), active: form.has("active") };
        break;
      case "variant":
        payload = { ...payload, productId: record ? text("product_id") : read("productId"), size: read("size"), color: read("color"), colorHex: colorHex.trim() || undefined,
          price: read("price") ? Number(read("price")) : null, initialStock: record ? undefined : Number(read("initialStock")), active: form.has("active") };
        break;
      case "grant_role":
        payload = { action, email: read("email"), role: read("role") };
        break;
    }

    if (action === "delete_variant" || action === "revoke_role" || (action === "assignment" && payload.remove)) {
      setConfirmation(payload);
      return;
    }
    if (createdDrop) { if (assetFile) await finishDropCover(createdDrop.id, assetFile); }
    else if (createdProductId) await uploadForProduct(createdProductId);
    else await save(payload);
  }

  async function uploadForProduct(id: string) {
    setBusy(true);
    setMessage("");
    try {
      const { failed, needsReview } = await runProductUploads(id, productUploads, visible && publishPhotos,
        (key, status, message) => setProductUploads((entries) => entries.map((entry) =>
          entry.key === key ? { ...entry, status, message } : entry)));
      if (failed || needsReview) {
        setMessageIsError(true);
        setMessage("The product was created. Review the upload results below. Retry failed files here or open the gallery.");
      } else {
        router.push(`/admin/products/${encodeURIComponent(id)}`);
      }
    } finally { setBusy(false); }
  }

  async function finishDropCover(id: string, file: File) {
    setBusy(true);
    setMessage("");
    setMessageIsError(false);
    try {
      const result = await uploadDropCover(id, file);
      setCreatedDrop((current) => current && { ...current, cover: "saved" });
      setAssetFile(null);
      if (result.message.includes("activity log")) setMessage(result.message);
      router.refresh();
    } catch (error) {
      const reason = error instanceof Error ? error.message : "The cover upload failed.";
      setMessage(notifyAdminError(`The drop was created, but its cover upload wasn’t confirmed. ${reason}`));
      setMessageIsError(true);
    } finally { setBusy(false); }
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
      const result = await reportAdminResult<{ id?: string }>(response, "Could not save.");
      setMessage(result.message);
      setMessageIsError(!result.success);
      if (result.success) {
        const createdId = result.data?.id;
        if (!record && (action === "product" || action === "campaign") && typeof createdId === "string" && createdId) {
          if (action === "product") {
            setCreatedProductId(createdId);
            await uploadForProduct(createdId);
            return;
          }
          if (table === "drops") {
            setCreatedDrop({ id: createdId, name: String(payload.name), cover: assetFile ? "pending" : "none" });
            if (assetFile) await finishDropCover(createdId, assetFile);
            else router.refresh();
            return;
          }
          if (assetFile) {
            try {
              await stageCreatedCatalogAsset({ action, table, id: createdId, file: assetFile });
            } catch (error) {
              const reason = error instanceof Error ? error.message : "The upload failed.";
              notifyAdminError(`The record was created. ${reason} Retry the upload from the record’s edit screen.`);
            }
          }
          if (table) router.push(`/admin/campaign-cover/${table}/${encodeURIComponent(createdId)}`);
        } else {
          router.refresh();
        }
      }
    } catch {
      setMessage(notifyAdminError("Could not save. Please try again."));
      setMessageIsError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className={`admin-catalog-editor ${styles.editor}${isCreate ? " is-create" : ""}${action === "product" ? " admin-catalog-editor--product" : ""}`} open={open || undefined}>
      <summary className={isCreate ? "primary-link" : "outline-button"}>{isCreate && resource ? heading : editLabel}</summary>
      <form className={`admin-operation-form ${styles.panel}`} onSubmit={submit} aria-busy={busy}>
        {createdDrop ? <>
          <header>
            <h2>{createdDrop.name} created</h2>
            <p role="status">{busy ? "Uploading and saving your cover…" : createdDrop.cover === "saved"
              ? "Cover saved. No second upload is needed."
              : createdDrop.cover === "none" ? "No cover was added." : "Check the cover or retry your selected file. This won’t create another drop."}</p>
          </header>
          <div className={styles.footer}>
            {createdDrop.cover === "pending" && assetFile && <button type="submit" className="primary-link" disabled={busy}>Retry cover upload</button>}
            <a className="outline-button" href={`/admin/campaign-cover/drops/${encodeURIComponent(createdDrop.id)}`}>{createdDrop.cover === "saved" ? "Adjust cover crop" : "Open cover editor"}</a>
            <button type="button" className="outline-button" disabled={busy} onClick={() => {
              setCreatedDrop(null); setAssetFile(null); setHandleName(""); setMessage(""); setMessageIsError(false); router.refresh();
            }}>Create another drop</button>
          </div>
        </> : <>
        <header>
          <h2>{heading}</h2>
          {resource && <p>{descriptions[resource]}</p>}
        </header>
        {!createdProductId && <>
        {["campaign", "product", "category"].includes(action) && <fieldset className={styles.group}><legend>Storefront details</legend><div className={styles.grid}>
          <label>Name<input name="name" required maxLength={100} defaultValue={text("name")} onChange={(event) => setHandleName(event.currentTarget.value)} /></label>
          <p><strong>URL handle</strong> <code>{record ? text("slug") : handleName.trim() ? catalogHandleBase(handleName) : "Enter a name"}</code>
            <small>{record ? "The current URL stays the same when renamed." : "A number is added if this handle is already in use."}</small>
          </p>
          {action !== "category" && <label className={styles.wide}>Description <small>Optional</small><textarea name="description" maxLength={2000} defaultValue={text("description")} /></label>}
        </div></fieldset>}
        {action === "campaign" && <fieldset className={styles.group}><legend>Publishing</legend><div className={styles.grid}>
          {table === "drops" && <label>Release time (UTC)<input type="datetime-local" name="opensAt" required defaultValue={text("opens_at").replace(" ", "T").slice(0, 16)} /></label>}
          <label>Status<select name="status" defaultValue={statusValue || "draft"}>
            {campaignStatuses.map((status) => <option key={status} value={status}>{status.charAt(0).toUpperCase() + status.slice(1)}</option>)}
          </select></label>
        </div></fieldset>}
        {(action === "assignment" || (action === "variant" && !record)) &&
          <label>Product<select name="productId" required defaultValue={action === "variant" && products.length === 1 ? products[0].id : ""}>
            <option value="" disabled>Select product</option>
            {products.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select></label>}
        {action === "assignment" && <label><input type="checkbox" name="remove" /> Remove assignment</label>}
        {action === "variant" && <fieldset className={styles.group}><legend>Variant options</legend><p>Inventory variants use their product’s URL handle.</p><div className={styles.grid}>
          <label>Size<input name="size" maxLength={50} defaultValue={text("size")} /></label>
          {isCreate && <label>Starting quantity<input name="initialStock" type="number" min={0} max={1000000} defaultValue={0} required /></label>}
          <label>Colorway name<input name="color" maxLength={50} defaultValue={text("color_name")} placeholder="e.g. Midnight Blue" /></label>
          <label>Custom swatch (hex)<input value={colorHex} onChange={(event) => setColorHex(event.currentTarget.value)} maxLength={7} pattern="#[0-9a-fA-F]{6}" placeholder={text("color_hex") || "#222222"} /><small>Pick once per color. The swatch also sets the glow behind its photos. Other sizes inherit it.</small></label>
          <label>Pick a swatch<input type="color" value={/^#[0-9a-f]{6}$/i.test(colorHex) ? colorHex : /^#[0-9a-f]{6}$/i.test(text("color_hex")) ? text("color_hex") : "#222222"} onChange={(event) => setColorHex(event.currentTarget.value)} /></label>
          {record && <p>Availability: {Number(record.stock) === 0 ? "Sold out" : `${Number(record.stock)} in stock`}. To update quantity, use the stock editor. Hiding a variant does not change its stock.</p>}
          <label><input type="checkbox" name="active" defaultChecked={record ? Number(record.is_active) === 1 : true} /> Visible in shop</label>
        </div></fieldset>}
        {(action === "product" || action === "variant") &&
          <label>Price (MMK){action === "variant" && " · Optional"}<input type="number" name="price" min={0} max={1000000000} required={action === "product"} defaultValue={text("price")} /></label>}
        {(action === "product" || action === "category") &&
          <label><input type="checkbox" name="active" checked={visible} onChange={(event) => setVisible(event.currentTarget.checked)} /> Visible</label>}
        {action === "grant_role" && <>
          <label>Verified user email<input name="email" type="email" required maxLength={255} /></label>
          <label>Role<select name="role"><option value="admin">Admin</option><option value="manager">Manager</option></select></label>
        </>}
        {action === "delete_variant" && <p>Deletion is allowed only with zero stock and no order, garment, cart, restock, or audit references.</p>}
        </>}
        {isAssetCreate && <fieldset className={styles.group}>
          <legend>Storefront media</legend>
          {action === "product" ? <>
            <p>Choose photos, GIFs, or short videos. Files are attached automatically when you create a visible product with storefront upload selected. Otherwise they’re saved as private drafts. After adding more than one color, assign each uploaded file to its matching color in the product gallery.</p>
            <ProductUploadField entries={productUploads} onChange={setProductUploads} disabled={busy} />
            {visible && !createdProductId && <label><input type="checkbox" checked={publishPhotos} disabled={busy}
              onChange={(event) => setPublishPhotos(event.currentTarget.checked)} /> Show uploaded media on the storefront</label>}
          </> : <>
            {table === "drops" && <p>The file is saved as the cover when you create the drop. You can adjust its crop later.</p>}
            <CatalogCreateAssetField file={assetFile} onChange={setAssetFile} attachDirectly={table === "drops"} />
          </>}
        </fieldset>}
        <div className={styles.footer}>
          {createdProductId && <a className="outline-button" href={`/admin/products/${encodeURIComponent(createdProductId)}`}>Open product gallery</a>}
          <button type="submit" disabled={busy || Boolean(createdProductId && !productUploads.some(({ status }) => status === "failed" || status === "queued"))} className="primary-link">
            {busy ? "Saving…" : createdProductId ? "Upload remaining files" : isCreate && resource ? heading : (action === "revoke_role" || action === "delete_variant") ? editLabel : "Save changes"}
          </button>
        </div>
        </>}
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
