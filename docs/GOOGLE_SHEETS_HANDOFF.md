# Owner-approved reporting to Google Sheets

Automatic reporting is **off by default**. GP remains the source of truth.
Do not connect a client workbook or enable the daily refresh before the
destination, exact data, access list and schedule are approved.

1. Use a separate approved **GP export workbook** and two dedicated grid tabs
   named **GP Daily Receipts** and **GP Order Tracking**. Use the numeric
   `gid` of each tab (including `0` when applicable), and the workbook ID
   from the spreadsheet URL. The tabs must have at least five and seven
   columns respectively and enough rows for the header and snapshot. Do not
   put notes or formulas in managed columns. Keep client formulas in separate
   tabs that reference these snapshots.
2. Enable the Google Sheets API for a dedicated service account and share
   only the approved workbook with that identity as Editor. Don't give that
   identity access to the client's other workbooks and don't use domain-wide
   delegation. Store the service-account JSON as the Worker secret
   `GP_SHEETS_SERVICE_ACCOUNT_JSON`, never in GitHub files, messages, D1, or a
   browser. Configure `GP_SHEETS_SPREADSHEET_ID`,
   `GP_SHEETS_RECEIPTS_TAB_ID`, and `GP_SHEETS_TRACKING_TAB_ID` on the Worker.
3. With disposable data and a separate test workbook, open **Admin → Sales
   reports** as the owner, verify the linked workbook, and use **Refresh
   Sheets**. It replaces the managed value ranges together or fails without
   partial changes. Other columns and tabs are left alone. Repeat once to
   confirm that it does not duplicate rows. Mismatched tab IDs/names, insufficient
   sheet capacity, or over 5,000 tracking rows stop the pair from updating.
4. When the one-way refresh, access list and data scope are approved, set
   `GP_SHEETS_DAILY_SYNC` to `1` to refresh on the existing Worker schedule
   at 07:30 Myanmar time daily. Remove it or set it to `0` to stop automatic
   refreshes. Owners can still run a manual refresh with the configured
   destination. Rotate/revoke the key using Google Cloud when staff change or
   the integration is decommissioned. Do not log token or key values.
5. Each snapshot covers the latest 90 Myanmar dates (including the current
   partial day), not a permanent archive. Daily receipts are bank-verified
   collected amounts including COD deposits, not gross sales. Tracking
   includes order reference, order and payment status, courier/tracking and
   item total. Screenshots, bank references, buyer contacts, delivery
   addresses, and NFC/Owner Codes are never sent. CSV export remains available.
   Align the client's existing workbook formulas only after they confirm their
   tab/column layout; do not point GP at arbitrary tabs.

Official references: [service accounts](https://developers.google.com/identity/protocols/oauth2/service-account)
and [atomic Sheets batches](https://developers.google.com/workspace/sheets/api/guides/batch).

## Review the GP export contract before enabling it

This is the **synthetic fixture mapping**, not a claim about a client workbook.
Obtain a blank workbook or redacted template, confirmed column names, named
recipients and refresh schedule before enabling access. Confirm these headers
or review an explicit mapping change first. Never repurpose an existing tab.

- **GP Daily Receipts**, A:E: Myanmar date (payment review day), Approved
  payments (count), MMQR receipts (MMK), COD deposits (MMK), Total receipts
  (MMK) = C + D. Only approved, bank-verified payments on approved,
  non-cancelled orders count. Days without a receipt have no row.
- **GP Order Tracking**, A:G: Order reference, Ordered at (Myanmar time),
  Order status, Payment status, Items total (MMK), Courier, Tracking number.
  One row per order, including pending and cancelled orders. Items total
  is merchandise value excluding delivery, not sales recognized or money
  received. Do not sum it with Daily Receipts.
- For a 150,000 MMK COD order with a verified 10,000 MMK deposit, tracking
  shows 150,000 and receipts show 10,000. The initial outstanding merchandise
  balance is 140,000. Neither actual courier cash collected nor a reconciled
  outstanding balance is supplied by these tabs. Do not infer cash collection
  from a delivery status. Delivery charges are separate.
- The managed area includes the header and up to 5,000 data rows per tab,
  bounded by grid size. Shorter refreshes clear obsolete values inside that
  area. Keep calculations on a separate tab. CSV is independent of Sheets
  and supports up to 10,000 tracking orders per export.
- Tracking does **not** describe inventory. If needed, approve a separate
  tab for a warehouse-defined SKU, GP product and variant IDs, color, size,
  available units and as-of time. GP has product/variant IDs and stock, not
  an approved SKU mapping. Use variant stock when variants exist, not the
  sum of parent and variant stocks. No third tab or write-back is enabled.

## Status and recovery

Apply additive migration `0031_sheets_sync_status.sql` in order after backup,
ledger review and approval, before enabling reporting. The owner sees the last
successful refresh for the configured workbook and tab IDs, Myanmar dates,
row counts, and any later failed or unfinished attempt. Only a destination
hash, timestamps, source, fixed outcome, dates and counts are retained.
There is no customer data or provider response in the status record.

Manual and scheduled refreshes share a five-minute lock. If a refresh was
interrupted or Google did not confirm it, inspect both dedicated tabs before
retrying. A retry replaces values, never appends. If status storage is absent,
refresh is blocked before a Google write; CSV and checkout remain independent.
To roll back, disable the schedule and revoke editor access, revert the Worker,
and leave the additive table intact. Restore only the export workbook from
its own version history if needed. Never import it back into D1.

Local test: `node --conditions=react-server --import=tsx --test tests/sheets-sync.test.ts`.
Uses synthetic tab data, fake HTTP and disposable SQLite, never a live workbook.
