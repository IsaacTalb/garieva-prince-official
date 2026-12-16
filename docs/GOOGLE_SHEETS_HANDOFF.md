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
