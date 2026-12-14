/** Shared preview and create-time normalization. Existing handles are immutable. */
export function catalogHandleBase(name: string) {
  return name.normalize("NFKD").replace(/\p{Mark}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 94).replace(/-+$/g, "") || "item";
}

export function allocateCatalogHandleSql(table: "products" | "categories" | "collections" | "drops") {
  // Interpolate only the closed table enum; the stem is bound as a parameter.
  return `WITH RECURSIVE handles(n, handle, stem) AS (
    SELECT 0, base, base FROM (SELECT ? AS base)
    UNION ALL
    SELECT n + 1, stem || '-' || (n + 1), stem
    FROM handles WHERE n < 99999 AND EXISTS (SELECT 1 FROM ${table} WHERE slug = handle)
  ), available_handle AS (
    SELECT handle FROM handles WHERE NOT EXISTS (SELECT 1 FROM ${table} WHERE slug = handle)
    ORDER BY n LIMIT 1
  )`;
}
