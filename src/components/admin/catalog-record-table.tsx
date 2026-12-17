"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LiquidMaterial, glassHostClass } from "@/components/ui/liquid-material";
import styles from "./record-table.module.css";
import { CatalogRemoveButton } from "./catalog-remove-button";
import { CatalogEditor } from "@/components/admin/catalog-editor";
import { CatalogOperationForm } from "@/components/admin/catalog-operation-form";
import type { AdminSection } from "@/lib/admin/operations";

type Option = { id: string; name: string };
type RecordRow = Record<string, unknown>;
type Props = {
  section: AdminSection;
  columns: readonly string[];
  records: RecordRow[];
  stockAction: "product_stock" | "variant_stock" | null;
  editAction: "campaign" | "product" | "variant" | "category" | "grant_role" | "revoke_role" | undefined;
  campaign: "collections" | "drops" | undefined;
  products: Option[];
  sortLinks?: Partial<Record<string, { href: string; direction?: "ascending" | "descending" }>>;
};

function readText(value: unknown) {
  return value == null ? "" : String(value);
}

export function CatalogRecordTable({
  section,
  columns,
  records,
  stockAction,
  editAction,
  campaign,
  products,
  sortLinks,
}: Props) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const dialogTitle = useId();
  const dialogDescription = useId();
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState<{ active: boolean; ids: string[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const canChangeVisibility = section === "products" || section === "categories";
  const recordIds = records.map((row) => readText(row.id)).filter(Boolean);
  const selectedIds = selected.filter((id) => recordIds.includes(id));

  function confirmChange(active: boolean, ids: string[]) {
    setProblem("");
    setPending({ active, ids });
    dialog.current?.showModal();
  }

  async function saveVisibility() {
    if (!pending || saving) return;
    setSaving(true);
    setProblem("");
    try {
      const response = await fetch("/api/admin/catalog/visibility", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resource: section, ids: pending.ids, active: pending.active }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.success) throw new Error(body?.message ?? "Could not update visibility.");
      toast.success(body.message);
      setSelected([]);
      dialog.current?.close();
      router.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not update visibility.";
      setProblem(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {canChangeVisibility && (
        <div className={styles.toolbar}>
          <label><input type="checkbox" aria-label="Select all records on this page"
            checked={!!recordIds.length && selectedIds.length === recordIds.length}
            onChange={(event) => setSelected(event.currentTarget.checked ? recordIds : [])}
          /> Select page</label>
          <p role="status">{selectedIds.length} selected on this page</p>
          <button type="button" className={styles.button} disabled={!selectedIds.length || saving} onClick={() => confirmChange(true, selectedIds)}>Make visible</button>
          <button type="button" className={styles.button} disabled={!selectedIds.length || saving} onClick={() => confirmChange(false, selectedIds)}>Hide from storefront</button>
        </div>
      )}
      <div className={`admin-record-table ${styles.scroll}`} role="region" aria-label={`${section} records`} tabIndex={0}>
          <table>
            <caption className="sr-only">{section} records; {records.length} on this page</caption>
            <thead>
              <tr>
                {canChangeVisibility && <th scope="col">Select</th>}
                {columns.map((column) => {
                  const sort = sortLinks?.[column];
                  return <th key={column} scope="col" aria-sort={sort?.direction}>
                    {sort ? <Link className={styles.headingLink} href={sort.href}>{column}{sort.direction ? <span aria-hidden="true"> {sort.direction === "ascending" ? "↑" : "↓"}</span> : null}</Link> : column}
                  </th>;
                })}
                {section === "payments" && <th scope="col">Order</th>}
                {section === "transfers" && <th scope="col">History</th>}
                {stockAction && <th scope="col">Adjust stock</th>}
                {editAction && <th scope="col">Manage</th>}
              </tr>
            </thead>
            <tbody>
              {records.map((record) => {
                const id = readText(record.id);
                const fields = Object.entries(record)
                  .filter(([field]) => field !== "id" && field !== "is_active")
                  .slice(0, columns.length);
                return (
                  <tr key={id}>
                    {canChangeVisibility && (
                      <td data-label="Select">
                        <input type="checkbox" aria-label={`Select ${readText(record.name) || id}`}
                          checked={selectedIds.includes(id)}
                          onChange={(event) => {
                            const checked = event.currentTarget.checked;
                            setSelected((current) => checked ? [...current, id] : current.filter((item) => item !== id));
                          }}
                        />
                      </td>
                    )}
                    {fields.map(([field, value], index) => (
                      <td data-label={columns[index]} key={field}>
                        {value === null || value === "" ? "—" : String(value)}
                      </td>
                    ))}
                    {section === "payments" && (
                      <td data-label="Order">
                        <Link className="text-link" href={`/admin/orders/${encodeURIComponent(id)}`}>Review payment</Link>
                      </td>
                    )}
                    {section === "transfers" && (
                      <td data-label="History">
                        <Link className="text-link" href={`/admin/transfers/${encodeURIComponent(id)}`}>View audit</Link>
                      </td>
                    )}
                    {stockAction && (
                      <td data-label="Adjust stock">
                        {section === "products" && Number(record.has_variants) === 1
                          ? <Link className="text-link" href={`/admin/products/${encodeURIComponent(id)}#sizes`}>Manage sizes</Link>
                          : <CatalogOperationForm action={stockAction} id={id} stock={Number(record.stock)} />}
                      </td>
                    )}
                    {editAction && (
                      <td data-label="Manage">
                        <div className="admin-record-actions">
                          {section === "products" && <Link className="text-link" href={`/admin/products/${encodeURIComponent(id)}`}>Edit product details</Link>}
                          {canChangeVisibility && (
                            <button type="button" className={styles.button} disabled={saving} onClick={() => confirmChange(Number(record.is_active) !== 1, [id])}>
                              {Number(record.is_active) === 1 ? "Hide" : "Make visible"}
                            </button>
                          )}
                          {(section === "products" || section === "categories" || section === "collections" || section === "drops") && (
                            <CatalogRemoveButton resource={section} id={id} />
                          )}
                          {section !== "products" && (editAction !== "revoke_role" || record.role !== "super_admin") && (
                            <CatalogEditor action={editAction} table={campaign} record={record} products={products} />
                          )}
                          {section === "inventory" && Number(record.stock) === 0 && (
                            <CatalogEditor action="delete_variant" record={{ id }} />
                          )}
                          {campaign && (
                            <>
                              <CatalogEditor action="assignment" table={campaign} record={record} products={products} />
                              <Link className="text-link" href={`/admin/campaign-cover/${campaign}/${encodeURIComponent(id)}`}>Edit cover</Link>
                            </>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
      </div>
      <dialog
        ref={dialog} className={`${styles.dialog} ${glassHostClass}`} data-gp-glass="panel" aria-labelledby={dialogTitle} aria-describedby={dialogDescription}
        onClose={() => setPending(null)}
        onCancel={(event) => { if (saving) event.preventDefault(); }}
      >
        <LiquidMaterial show={pending !== null} radius={16} />
        <h2 id={dialogTitle}>{pending?.active ? "Make records visible?" : "Hide records from the storefront?"}</h2>
        <p id={dialogDescription}>
          {pending?.ids.length ?? 0} selected. This changes storefront visibility without deleting records or order history.
        </p>
        {problem && <p role="alert">{problem}</p>}
        <div className={styles.dialogActions}>
          <button type="button" className={styles.button} disabled={saving} onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="button" className={`${styles.button} ${styles.primary}`} disabled={saving} onClick={() => void saveVisibility()}>
            {saving ? "Saving…" : pending?.active ? "Make visible" : "Hide records"}
          </button>
        </div>
      </dialog>
    </>
  );
}
