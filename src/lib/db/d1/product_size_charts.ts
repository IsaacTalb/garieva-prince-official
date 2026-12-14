import "server-only";
import { productSizeChartSchema, type ProductSizeChart } from "@/schemas/product-size-chart";
import { getDatabase } from "./client";

export async function getProductSizeChart(productId: string): Promise<ProductSizeChart | null> {
  try {
    const [row] = await getDatabase()`SELECT unit, rows_json FROM product_size_charts WHERE product_id = ${productId}`;
    if (!row) return null;
    return productSizeChartSchema.parse({ unit: row.unit, rows: JSON.parse(row.rows_json) });
  } catch (error) {
    if (error instanceof Error && /no such table:\s*(?:main\.)?product_size_charts\b/i.test(error.message)) return null;
    throw error;
  }
}

export async function saveProductSizeChart(productId: string, input: ProductSizeChart) {
  const { unit, rows } = productSizeChartSchema.parse(input);
  const db = getDatabase();
  const [result] = await db`
    INSERT INTO product_size_charts (product_id, unit, rows_json)
    SELECT id, ${unit}, ${JSON.stringify(rows)} FROM products WHERE id = ${productId}
    ON CONFLICT(product_id) DO UPDATE SET unit = excluded.unit, rows_json = excluded.rows_json,
      updated_at = datetime('now')
    RETURNING product_id
  `;
  return result ? { unit, rows } : null;
}
