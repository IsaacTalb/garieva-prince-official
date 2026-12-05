-- Restore transfer eligibility for owned garments without an unresolved sale.
-- Leave financial records and open reservations intact for manual reconciliation.
INSERT INTO audit_logs (id, entity_type, entity_id, action, after_json)
SELECT lower(hex(randomblob(16))), 'product_item', item.id,
       'resale_retired_transfer_restored', '{"status":"owned"}'
FROM product_items item
WHERE item.status = 'listed_for_resale'
  AND EXISTS (
    SELECT 1 FROM ownerships owner
    WHERE owner.product_item_id = item.id AND owner.is_current = 1
  )
  AND NOT EXISTS (
    SELECT 1 FROM resale_sales sale
    JOIN resale_listings listing ON listing.id = sale.listing_id
    WHERE listing.product_item_id = item.id
      AND (sale.status IN ('pending_payment', 'paid', 'shipped')
        OR sale.payout_status = 'ready')
  );

UPDATE product_items
SET status = 'owned', updated_at = datetime('now')
WHERE status = 'listed_for_resale'
  AND EXISTS (
    SELECT 1 FROM ownerships owner
    WHERE owner.product_item_id = product_items.id AND owner.is_current = 1
  )
  AND NOT EXISTS (
    SELECT 1 FROM resale_sales sale
    JOIN resale_listings listing ON listing.id = sale.listing_id
    WHERE listing.product_item_id = product_items.id
      AND (sale.status IN ('pending_payment', 'paid', 'shipped')
        OR sale.payout_status = 'ready')
  );

UPDATE resale_listings
SET status = 'withdrawn', updated_at = datetime('now')
WHERE status IN ('draft', 'active', 'reserved')
  AND NOT EXISTS (
    SELECT 1 FROM resale_sales sale
    WHERE sale.listing_id = resale_listings.id
      AND (sale.status IN ('pending_payment', 'paid', 'shipped')
        OR sale.payout_status = 'ready')
  );
