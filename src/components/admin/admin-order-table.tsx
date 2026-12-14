"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import type { AdminOrderRow, AdminOrderSort } from "@/lib/admin/order-table";
import styles from "./record-table.module.css";

const labels: Record<AdminOrderSort, string> = {
  order_number: "Order", customer_name: "Customer", status: "Order status",
  payment_status: "Payment", total_amount: "Total", created_at: "Created",
};
const order: AdminOrderSort[] = ["order_number", "customer_name", "status", "payment_status", "total_amount", "created_at"];
type SortLink = { href: string; direction?: "ascending" | "descending" };

export function AdminOrderTable({ records, sortLinks, challansAvailable }: {
  records: AdminOrderRow[];
  sortLinks: Record<AdminOrderSort, SortLink>;
  challansAvailable: boolean;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const chosen = records.filter((row) => selected.includes(row.id));
  async function copyReferences() {
    if (!chosen.length) return;
    try {
      await navigator.clipboard.writeText(chosen.map((row) => row.order_number).join("\n"));
      toast.success(`Copied ${chosen.length} order ${chosen.length === 1 ? "reference" : "references"}.`);
    } catch {
      toast.error("Could not copy the order references.");
    }
  }

  return <>
    <div className={styles.toolbar}>
      <label><input type="checkbox" aria-label="Select all orders on this page"
        checked={!!records.length && chosen.length === records.length}
        onChange={(event) => setSelected(event.currentTarget.checked ? records.map((row) => row.id) : [])}
      /> Select page</label>
      <p role="status">{chosen.length} selected on this page</p>
      <button type="button" className={styles.button} disabled={!chosen.length} onClick={() => void copyReferences()}>
        Copy order references
      </button>
    </div>
    <div className={`admin-record-table ${styles.scroll}`} role="region" aria-label="Order results" tabIndex={0}>
      <table>
        <caption className="sr-only">Orders; {records.length} on this page</caption>
        <thead>
          <tr>
            <th scope="col">Select</th>
            {order.map((sort) => (
              <th scope="col" aria-sort={sortLinks[sort].direction} key={sort}>
                <Link className={styles.headingLink} href={sortLinks[sort].href}>
                  {labels[sort]}
                  {sortLinks[sort].direction && <span aria-hidden="true"> {sortLinks[sort].direction === "ascending" ? "↑" : "↓"}</span>}
                </Link>
              </th>
            ))}
            <th scope="col">Delivery</th>
            <th scope="col">Manage</th>
          </tr>
        </thead>
        <tbody>
          {records.map((row) => (
            <tr key={row.id}>
              <td data-label="Select"><input type="checkbox" aria-label={`Select order ${row.order_number}`}
                checked={selected.includes(row.id)}
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  setSelected((previous) => checked ? [...previous, row.id] : previous.filter((id) => id !== row.id));
                }} /></td>
              <td data-label="Order">{row.order_number}</td>
              <td data-label="Customer">{row.customer_name}<br /><small>{row.customer_email}</small></td>
              <td data-label="Order status">{row.status.replaceAll("_", " ")}</td>
              <td data-label="Payment">{row.payment_status.replaceAll("_", " ")}</td>
              <td data-label="Total">{row.total_amount.toLocaleString("en-US")} MMK</td>
              <td data-label="Created">{row.created_at.slice(0, 10)}</td>
              <td data-label="Delivery">{[row.courier, row.tracking_number].filter(Boolean).join(" · ") || "Not entered"}<br />
                <small>Challan: {!challansAvailable ? "Unavailable" : row.has_challan ? "Uploaded" : "Not uploaded"}</small>
              </td>
              <td data-label="Manage"><Link className="text-link" href={`/admin/orders/${encodeURIComponent(row.id)}`}>Manage order</Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </>;
}
