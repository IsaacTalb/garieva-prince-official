UPDATE ownership_claim_codes
SET status = 'expired', updated_at = datetime('now')
WHERE status = 'active' AND datetime(expires_at) <= datetime('now');

WITH ranked_active_codes AS (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY product_item_id
           ORDER BY datetime(expires_at) DESC, datetime(created_at) DESC, id DESC
         ) AS row_number
  FROM ownership_claim_codes
  WHERE status = 'active'
)
UPDATE ownership_claim_codes
SET status = 'invalidated', updated_at = datetime('now')
WHERE id IN (SELECT id FROM ranked_active_codes WHERE row_number > 1);

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_claim_code_per_item
  ON ownership_claim_codes(product_item_id)
  WHERE status = 'active';
