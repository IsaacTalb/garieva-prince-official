import "server-only";
import { getDatabase } from "./client";

export async function getPublishedCampaigns(kind: "collections" | "drops") {
  const db = getDatabase();
  const linkTable = kind === "collections" ? "collection_products" : "drop_products";
  const tables = await db`
    SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (${kind}, ${linkTable})
  `;
  if (tables.length !== 2) return [];

  const rows = kind === "collections" ? await db`
    SELECT campaign.id, campaign.name, campaign.description, NULL AS opens_at, 1 AS opened,
           product.name AS product_name, product.slug AS product_slug
    FROM (SELECT * FROM collections WHERE status='published' AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 50) campaign
    LEFT JOIN collection_products link ON link.collection_id=campaign.id
    LEFT JOIN products product ON product.id=link.product_id AND product.is_active=1
    ORDER BY campaign.created_at DESC, campaign.id, link.position, product.name
  ` : await db`
    SELECT campaign.id, campaign.name, campaign.description, campaign.opens_at,
           CASE WHEN julianday(campaign.opens_at) <= julianday('now') THEN 1 ELSE 0 END AS opened,
           product.name AS product_name, product.slug AS product_slug
    FROM (SELECT * FROM drops WHERE status='published' AND deleted_at IS NULL
          AND (closes_at IS NULL OR julianday(closes_at)>julianday('now'))
          ORDER BY opens_at DESC LIMIT 50) campaign
    LEFT JOIN drop_products link ON link.drop_id=campaign.id
    LEFT JOIN products product ON product.id=link.product_id AND product.is_active=1
      AND julianday(campaign.opens_at) <= julianday('now')
    ORDER BY campaign.opens_at DESC, campaign.id, link.position, product.name
  `;

  const result = new Map<string, {
    id: string; name: string; description: string; opensAt: string | null;
    opened: boolean; products: { name: string; slug: string }[];
  }>();
  for (const row of rows) {
    const id = String(row.id);
    const entry = result.get(id) ?? {
      id, name: String(row.name), description: String(row.description ?? ""),
      opensAt: row.opens_at ? String(row.opens_at) : null, opened: Number(row.opened) === 1, products: [],
    };
    if (row.product_slug) entry.products.push({ name: String(row.product_name), slug: String(row.product_slug) });
    result.set(id, entry);
  }
  return [...result.values()];
}
