-- Stills only. NULL retains the label fallback for older writers.
ALTER TABLE product_images ADD COLUMN garment_view TEXT
  CHECK (garment_view IS NULL OR
    (media_type = 'image' AND garment_view IN ('front', 'back', 'detail')));

-- Migrate recognizable labels without changing alt text, order, URLs or visibility.
-- Keep the previous storefront winner if several photos had the same label.
WITH labels AS (
  SELECT id, product_id, lower(trim(coalesce(color_variant, ''))) AS color,
         url LIKE '/api/admin/%' AS draft, is_primary, sort_order, lower(trim(alt_text)) AS label
    FROM product_images
   WHERE media_type = 'image' AND alt_text IS NOT NULL
), parts AS (
  SELECT *, CASE WHEN label LIKE 'front%' THEN 'front' ELSE 'back' END AS side,
         ltrim(substr(label, CASE WHEN label LIKE 'front%' THEN 6 ELSE 5 END)) AS rest
    FROM labels WHERE label LIKE 'front%' OR label LIKE 'back%'
), candidates AS (
  SELECT *, CASE WHEN rest LIKE 'view%' AND substr(label, length(side)+1, 1) = ' '
                 THEN ltrim(substr(rest, 5)) ELSE rest END AS suffix
    FROM parts
), ranked AS (
  SELECT id, side, row_number() OVER (
    PARTITION BY product_id, color, side ORDER BY draft, is_primary DESC, sort_order, id
  ) AS place
  FROM candidates WHERE suffix = '' OR substr(suffix, 1, 1) IN (':', '-', '–', '—')
)
UPDATE product_images SET garment_view = (
  SELECT CASE WHEN place = 1 THEN side ELSE 'detail' END FROM ranked WHERE ranked.id = product_images.id
) WHERE id IN (SELECT id FROM ranked);

-- Cross-request guard, including moves between colorways and unassigned media.
CREATE UNIQUE INDEX idx_product_garment_side
  ON product_images(product_id, lower(trim(coalesce(color_variant, ''))), garment_view)
  WHERE garment_view IN ('front', 'back');
