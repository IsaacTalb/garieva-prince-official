"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { ProductUploadField } from "./catalog-create-asset";
import { runProductUploads, type ProductUpload } from "./catalog-create-asset-queue";
import { notifyAdminError, reportAdminResult } from "./report-admin-result";
import styles from "./product-composer.module.css";

type Row = { key: string; size: string; stock: string; price: string };
type Color = { key: string; name: string; hex: string; sizes: Row[]; files: ProductUpload[] };
type Option = { id: string; name: string };
type Existing = { name: string; hex: string; sizes: string[] };
const presets = ["XS", "S", "M", "L", "XL", "XXL", "One size"];
const fold = (text: string) => text.trim().toLowerCase();
const emptyColor = (key: string): Color => ({
  key, name: "", hex: "", sizes: [], files: [],
});

function ColorGroup({ group, index, existing, onChange, remove, uploads, saved }: {
  group: Color; index: number; existing: Existing[]; onChange: (value: Color) => void;
  remove?: () => void; uploads: boolean; saved: boolean;
}) {
  const known = existing.find(item => fold(item.name) === fold(group.name));
  const update = (changes: Partial<Color>) => onChange({ ...group, ...changes });
  const changeRow = (key: string, changes: Partial<Row>) =>
    update({ sizes: group.sizes.map(row => row.key === key ? { ...row, ...changes } : row) });
  const removeSize = (key: string) => update({ sizes: group.sizes.filter(row => row.key !== key) });
  const add = (size: string) => update({ sizes: [...group.sizes, { key: crypto.randomUUID(), size, stock: "0", price: "" }] });
  return <section className={styles.group} aria-label={`Color ${index + 1}`}>
    <div className={styles.header}>
      <h3>{group.name.trim() || `Color ${index + 1}`}</h3>
      {remove && !saved && <button type="button" onClick={remove}>Remove color</button>}
    </div>
    {!saved && <>
      {existing.length > 0 && <div className={styles.choices}>{existing.map(choice =>
        <button type="button" key={choice.name} aria-pressed={known === choice}
          onClick={() => update({ name: choice.name, hex: choice.hex })}>{choice.name || "No color"}</button>)}</div>}
      <div className={styles.color}>
        <label>Color name<input placeholder="e.g. Black" maxLength={50} value={group.name}
          onChange={e => update({ name: e.target.value, ...(known ? { hex: "" } : {}) })} /></label>
        <label>Swatch<input type="color" disabled={!!known?.hex} value={known?.hex || group.hex || "#222222"}
          onChange={e => update({ hex: e.target.value })} /></label>
      </div>
      {known && <p>Already saved: {known.sizes.join(", ")}. Select only new sizes.</p>}
      <div className={styles.choices} role="group" aria-label="Choose sizes">
        {presets.map(size => {
          const selected = group.sizes.find(row => fold(row.size) === fold(size));
          const used = known?.sizes.some(saved => fold(saved) === fold(size));
          return <button key={size} type="button" aria-pressed={!!selected} disabled={used || (!selected && group.sizes.length >= 30)}
            onClick={() => selected ? removeSize(selected.key) : add(size)}>{size}</button>;
        })}
        <button type="button" disabled={group.sizes.length >= 30} onClick={() => add("")}><Plus size={14} /> Custom</button>
      </div>
      {group.sizes.length > 0 && <>
        <div className={styles.line} aria-hidden="true"><span>Size</span><span>Qty</span><span>Price · MMK</span></div>
        {group.sizes.map(({ key, size, stock, price }, i) => (
          <div className={styles.line} key={key}>
            <input aria-label={`Size ${i + 1}`} required maxLength={50} value={size} placeholder="Size"
              onChange={e => changeRow(key, { size: e.target.value })} />
            <input type="number" min={0} max={1000000} inputMode="numeric" aria-label={`Quantity for ${size || "size " + (i + 1)}`}
              required value={stock} onFocus={e => e.target.select()} onChange={e => changeRow(key, { stock: e.target.value })} />
            <input type="number" min={0} max={1000000000} inputMode="numeric" aria-label={`Price for ${size || "size " + (i + 1)}`}
              placeholder="Base" value={price} onChange={e => changeRow(key, { price: e.target.value })} />
            <button type="button" aria-label={`Remove size ${size || i + 1}`} onClick={() => removeSize(key)}><X size={16} /></button>
          </div>
        ))}
        <p>Blank prices use the product price. Zero quantity means sold out.</p>
      </>}
    </>}
    {uploads && (!saved || group.files.length > 0) && <ProductUploadField
      label={group.name.trim() ? `Photos or videos · ${group.name.trim()}` : "Photos or videos"}
      entries={group.files} onChange={files => update({ files })} disabled={saved} />}
  </section>;
}

type Props = { products?: Option[]; existing?: Existing[]; productActive?: boolean };
/** Missing products means a new product; otherwise append sizes without touching existing stock. */
export function ProductComposer({ products, existing = [], productActive }: Props) {
  const create = products === undefined;
  const router = useRouter();
  const [colors, setColors] = useState<Color[]>(() => [emptyColor("first")]);
  const [visible, setVisible] = useState(!create);
  const [publish, setPublish] = useState(true);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const canAttach = create || productActive !== undefined;
  const count = colors.reduce((total, item) => total + item.sizes.length, 0);
  const uploads = colors.flatMap(group => group.files);
  const publicFiles = visible && (create || productActive);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    const form = new FormData(event.currentTarget);
    const groups = colors.map(row => ({
      color: row.name.trim(), colorHex: row.hex || undefined,
      sizes: row.sizes.map(size => ({
        size: size.size.trim(), initialStock: Number(size.stock), price: size.price === "" ? null : Number(size.price),
      })),
    }));
    if (!saved) {
      let issue = "";
      if (!create && uploads.length > 0 && !visible)
        issue = "Make the new sizes visible before attaching color photos, or add the photos later in the gallery.";
      else if (groups.some(group => !group.color && (group.colorHex || groups.length > 1 || existing.some(item => item.name))))
        issue = "Name each color so its sizes and photos stay together.";
      else if (new Set(groups.map(group => fold(group.color))).size !== groups.length)
        issue = "Use one row per color and add its sizes together.";
      else if (groups.some(group => !group.sizes.length && (!create || group.color || groups.length > 1)))
        issue = "Select at least one size per color, or choose One size.";
      else if (groups.some(group => group.sizes.some(row => !row.size) ||
        new Set(group.sizes.map(row => fold(row.size))).size !== group.sizes.length))
        issue = "Enter each size once per color.";
      else if (groups.some(group => existing.some(item => fold(item.name) === fold(group.color) &&
        item.sizes.some(size => group.sizes.some(row => fold(row.size) === fold(size))))))
        issue = "This size is already saved for that color. Edit its stock below instead.";
      else if (count > 100) issue = "Save up to 100 sizes at once.";
      else if (uploads.length > (publicFiles && publish ? 100 : 20))
        issue = publicFiles && publish ? "Choose up to 100 files." : "Choose up to 20 private drafts.";
      if (issue) { setError(notifyAdminError(issue)); return; }
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      let productId = saved;
      if (!productId) {
        const payload = create ? {
          action: "product", name: form.get("name"), description: form.get("description"), price: Number(form.get("price")),
          active: visible, groups: count ? groups : undefined,
        } : {
          action: "add_sizes", productId: products.length === 1 ? products[0].id : form.get("productId"), groups, active: visible,
        };
        const response = await fetch("/api/admin/catalog", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
        const result = await reportAdminResult<{ id: string }>(response, "Could not save. Check the product before retrying.");
        if (!result.success || !result.data?.id) { setError(result.message); return; }
        productId = result.data.id;
        setSaved(productId);
      }
      let review = false;
      for (const group of colors) {
        if (!group.files.length) continue;
        const result = await runProductUploads(productId, group.files, Boolean(publicFiles && publish),
          (key, status, message) => setColors(current => current.map(item => item.key !== group.key ? item : {
            ...item, files: item.files.map(file => file.key !== key ? file : { ...file, status, message }),
          })), group.name.trim() || undefined);
        if (result.failed || result.needsReview) review = true;
      }
      if (review) {
        setError(notifyAdminError("Sizes saved. Check the gallery for unconfirmed uploads. Retry only failed files."));
        return;
      }
      if (create || productActive === undefined) router.push(`/admin/products/${encodeURIComponent(productId)}`);
      else {
        setColors([emptyColor("first")]);
        setSaved("");
        setVisible(true);
        setPublish(true);
        router.refresh();
      }
    } catch {
      setError(notifyAdminError("Save could not be confirmed. Check Products before trying again."));
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return <form className={styles.form} onSubmit={submit} aria-busy={busy}>
    <fieldset disabled={busy}>
      {!saved && create && <section className={styles.basics}>
        <h2>Product details</h2>
        <label>Name<input name="name" required maxLength={100} placeholder="Leather jacket" /></label>
        <label>Base price (MMK)<input name="price" required type="number" min={0} max={1000000000} inputMode="numeric" placeholder="150000" /></label>
        <label className={styles.description}>Description<textarea name="description" rows={2} maxLength={2000} placeholder="Optional" /></label>
      </section>}
      {!saved && products && products.length !== 1 && <label>Product<select name="productId" defaultValue="" required>
        <option value="" disabled>Select product</option>{products.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></label>}
      {!saved && <header><h2>{create ? "Colors & sizes" : "Add sizes"}</h2>
        <p>Choose all sizes for each color.{canAttach && " Add photos once per color."}</p></header>}
      {colors.map((group, index) => <ColorGroup key={group.key} group={group} index={index} existing={existing}
        saved={!!saved} uploads={canAttach} onChange={value => setColors(current => current.map(row => row.key === group.key ? value : row))}
        remove={colors.length === 1 ? undefined : () => setColors(current => current.filter(row => row.key !== group.key))} />)}
      {!saved && <>
        <button className={styles.another} type="button" disabled={colors.length >= 20}
          onClick={() => setColors(current => [...current, emptyColor(crypto.randomUUID())])}><Plus size={16} /> Add another color</button>
        <label className={styles.check}><input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)} />
          {create ? "Visible in shop" : "Show these sizes in shop"}</label>
        {uploads.length > 0 && (publicFiles
          ? <label className={styles.check}><input type="checkbox" checked={publish} onChange={e => setPublish(e.target.checked)} /> Publish selected files</label>
          : <p>{!create && !visible ? "Show the new sizes to attach these files." : "Hidden products save files privately. Publish them later in the gallery."}</p>)}
      </>}
      {error && <p role="alert">{error}</p>}
      <div className={styles.footer}>
        {saved && <Link className="text-link" href={`/admin/products/${encodeURIComponent(saved)}`}>Open saved product</Link>}
        <button type="submit" className="primary-link" disabled={!!saved && !uploads.some(file => file.status === "failed")}>
          {busy ? "Saving…" : saved ? "Retry failed uploads" : create ? "Create product" : "Save sizes"}</button>
      </div>
    </fieldset>
  </form>;
}
