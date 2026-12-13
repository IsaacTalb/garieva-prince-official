"use client";

import Link from "next/link";
import { useState } from "react";
import { CatalogEditor } from "@/components/admin/catalog-editor";
import { CatalogOperationForm } from "@/components/admin/catalog-operation-form";
import { EmptyState } from "@/components/shared/empty-state";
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
};

function readText(value: unknown) {
  return value == null ? "" : String(value);
}

function getFilters(section: AdminSection, records: RecordRow[]) {
  if (["categories", "products", "inventory"].includes(section)) {
    return [
      { value: "all", label: section === "inventory" ? "All variants" : "All visibility" },
      { value: "active", label: "Visible" },
      { value: "hidden", label: "Hidden" },
      ...(section === "inventory" ? [
        { value: "in-stock", label: "In stock" },
        { value: "out-of-stock", label: "Out of stock" },
      ] : []),
    ];
  }
  if (section === "collections" || section === "drops") {
    const statuses = [...new Set(records.map((record) => readText(record.status)).filter(Boolean))].sort();
    return [
      { value: "all", label: "All statuses" },
      ...statuses.map((status) => ({
        value: status,
        label: status.charAt(0).toUpperCase() + status.slice(1),
      })),
    ];
  }
  return [];
}

function matchesFilter(section: AdminSection, record: RecordRow, filter: string) {
  if (filter === "all") return true;
  if (section === "collections" || section === "drops") return readText(record.status) === filter;
  if (filter === "active") return Number(record.is_active) === 1;
  if (filter === "hidden") return Number(record.is_active) === 0;
  if (filter === "in-stock") return Number(record.stock) > 0;
  if (filter === "out-of-stock") return Number(record.stock) === 0;
  return true;
}

export function CatalogRecordTable({
  section,
  columns,
  records,
  stockAction,
  editAction,
  campaign,
  products,
}: Props) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const filters = getFilters(section, records);
  const term = search.trim().toLocaleLowerCase();
  const visibleRecords = records.filter((record) => {
    if (!matchesFilter(section, record, filter)) return false;
    if (!term) return true;
    return Object.entries(record)
      .filter(([field]) => field !== "id")
      .some(([, value]) => readText(value).toLocaleLowerCase().includes(term));
  });

  return (
    <>
      <div className="admin-catalog-filters">
        <label>
          Search this page
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
            placeholder="Search by name, status, or details"
          />
        </label>
        {filters.length > 0 && (
          <label>
            Filter this page
            <select value={filter} onChange={(event) => setFilter(event.currentTarget.value)}>
              {filters.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
        )}
        <p className="admin-catalog-count" role="status">
          Showing {visibleRecords.length} of up to {records.length} records
        </p>
      </div>
      {visibleRecords.length === 0 ? (
        <div className="content-card admin-catalog-empty">
          <EmptyState
            title="No matching records."
            description="Try a different search or filter."
          />
          {(search || filter !== "all") && (
            <button className="text-link" type="button" onClick={() => { setSearch(""); setFilter("all"); }}>
              Clear search and filters
            </button>
          )}
        </div>
      ) : (
        <div className="admin-record-table" role="region" aria-label={`${section} records`}>
          <table>
            <caption className="sr-only">{section} records; showing up to 100</caption>
            <thead>
              <tr>
                {columns.map((column) => <th key={column} scope="col">{column}</th>)}
                {section === "payments" && <th scope="col">Order</th>}
                {section === "transfers" && <th scope="col">History</th>}
                {stockAction && <th scope="col">Adjust stock</th>}
                {editAction && <th scope="col">Manage</th>}
              </tr>
            </thead>
            <tbody>
              {visibleRecords.map((record) => {
                const id = readText(record.id);
                const fields = Object.entries(record)
                  .filter(([field]) => field !== "id" && field !== "is_active")
                  .slice(0, columns.length);
                return (
                  <tr key={id}>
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
                        <CatalogOperationForm action={stockAction} id={id} stock={Number(record.stock)} />
                      </td>
                    )}
                    {editAction && (
                      <td data-label="Manage">
                        <div className="admin-record-actions">
                          {(editAction !== "revoke_role" || record.role !== "super_admin") && (
                            <CatalogEditor action={editAction} table={campaign} record={record} products={products} />
                          )}
                          {section === "inventory" && Number(record.stock) === 0 && (
                            <CatalogEditor action="delete_variant" record={{ id }} />
                          )}
                          {campaign && (
                            <CatalogEditor action="assignment" table={campaign} record={record} products={products} />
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
      )}
    </>
  );
}
