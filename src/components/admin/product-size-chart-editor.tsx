"use client";

import { useState, type FormEvent } from "react";
import { measurementFields, type ProductSizeChart } from "@/schemas/product-size-chart";
import { notifyAdminError, reportAdminResult } from "./report-admin-result";

type Row = ProductSizeChart["rows"][number] & { key: number };

export function ProductSizeChartEditor({ productId, chart }: {
  productId: string;
  chart: ProductSizeChart | null;
}) {
  const [unit, setUnit] = useState(chart?.unit ?? "cm");
  const [rows, setRows] = useState<Row[]>(() => (chart?.rows ?? []).map((row, key) => ({ ...row, key })));
  const [pending, setPending] = useState(false);

  function change<K extends keyof Row>(key: number, field: K, value: Row[K]) {
    setRows((current) => current.map((row) => row.key === key ? { ...row, [field]: value } : row));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    try {
      const response = await fetch(`/api/admin/products/${encodeURIComponent(productId)}/size-chart`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unit, rows: rows.map(({ size, chest, waist, hip, length }) => ({ size, chest, waist, hip, length })) }),
      });
      await reportAdminResult(response, "Unable to save the product size chart.");
    } catch {
      notifyAdminError("Unable to save the product size chart.");
    } finally {
      setPending(false);
    }
  }

  return <section className="content-card" aria-label="Product size chart">
    <h2>Size chart</h2>
    <p>Enter actual garment measurements by size. Blank fields won’t be shown. Changing units does not convert values.</p>
    <form onSubmit={save} className="checkout-form">
      <fieldset disabled={pending}>
        <legend>Garment measurements</legend>
        <label>Unit <select value={unit} onChange={(event) => setUnit(event.target.value === "in" ? "in" : "cm")}>
          <option value="cm">Centimetres</option><option value="in">Inches</option>
        </select></label>
        {rows.map((row, index) => <fieldset key={row.key} style={{ marginBlock: 12 }}>
          <legend>Size row {index + 1}</legend>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
            <label>Size <input required value={row.size} maxLength={50} onChange={(event) => change(row.key, "size", event.target.value)} /></label>
            {measurementFields.map((field) => <label key={field} style={{ textTransform: "capitalize" }}>{field}
              <input type="number" step="any" min="0.01" max="1000" inputMode="decimal" value={row[field] ?? ""}
                onChange={(event) => change(row.key, field, Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : null)} />
            </label>)}
          </div>
          <button type="button" className="outline-button" onClick={() => setRows((previous) => previous.filter((item) => item.key !== row.key))}>
            Remove row {index + 1}
          </button>
        </fieldset>)}
        <div className="form-actions">
          <button className="outline-button" type="button" disabled={rows.length >= 30} onClick={() => setRows((previous) => [
            ...previous, { key: previous.reduce((max, row) => Math.max(max, row.key), -1) + 1, size: "", chest: null, waist: null, hip: null, length: null },
          ])}>Add size</button>
          <button type="submit" className="primary-link">{pending ? "Saving…" : "Save size chart"}</button>
        </div>
      </fieldset>
    </form>
  </section>;
}
