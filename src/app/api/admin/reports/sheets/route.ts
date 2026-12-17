import { adminError, adminMutation } from "@/lib/admin/api-response";
import { ReportTooLarge } from "@/lib/admin/operations-reports";
import { refreshSheets, RefreshBusy } from "@/lib/admin/sheets-status";
import { SheetsSyncError, sheetsConfiguration } from "@/lib/admin/sheets-sync";
import { requireAdminCapability } from "@/lib/auth/admin-capabilities";
import { AccessError } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";

export async function POST(request: Request) {
  try {
    const admin = await requireAdminCapability("reports:sync");
    const selection: unknown = await request.json().catch(() => null);
    if (!selection || typeof selection !== "object" || !("confirm" in selection) || selection.confirm !== true) {
      return adminError("Confirm replacement of the dedicated Sheets snapshot tabs.", 400);
    }
    const config = sheetsConfiguration(process.env);
    if (!config) return adminError("The approved Google Sheets workbook is not configured.", 503);
    const refresh = await refreshSheets(getDatabase(), config, "manual");
    return adminMutation({
      admin_user_id: admin.id, action: "updated", entity_type: "operations_report", entity_id: "sheets_snapshot",
      summary: "Refreshed daily receipts and tracking in the approved Sheets workbook.",
    }, refresh.recorded ? "Google Sheets snapshot refreshed." : "Sheets updated but GP could not save the refresh status. Check the workbook.", refresh);
  } catch (error) {
    if (error instanceof AccessError) return adminError(error.message, error.status);
    if (error instanceof RefreshBusy) return adminError("A Sheets refresh is already in progress.", 409);
    if (error instanceof ReportTooLarge) return adminError("The 90-day tracking snapshot exceeds 5,000 orders. Use the CSV export for a narrower range.", 409);
    if (error instanceof SheetsSyncError) {
      const message = {
        auth: "Google did not accept the configured Sheets credentials.",
        tabs: "Check that the owner-approved workbook is shared and both dedicated tabs are configured correctly.",
        capacity: "The dedicated tabs do not have enough rows or columns for the snapshot.",
        write: "Google did not confirm the refresh. Check the dedicated tabs before retrying.",
      }[error.stage];
      return adminError(message, 502);
    }
    console.error("GP Sheets snapshot could not be generated.");
    return adminError("Google Sheets refresh is unavailable.", 503);
  }
}
