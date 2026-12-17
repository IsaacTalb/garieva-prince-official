import { ReportTooLarge, type ReportsDatabase } from "./operations-reports";
import { SheetsSyncError, syncSheetsSnapshot, type SheetsConfiguration } from "./sheets-sync";

const leaseMs = 5 * 60_000;
const guidance = {
  config: "Check the approved destination and credentials.",
  auth: "Check the service account credentials.",
  tabs: "Check the workbook, sharing, tab IDs, names and grid types.",
  capacity: "Add rows or columns to the dedicated tabs.",
  write: "Google did not confirm the update. Check the workbook before retrying.",
  limit: "Over 5,000 orders. Use CSV for a shorter period.",
  report: "GP could not prepare the snapshot. Try again later.",
};

async function destinationKey(config: SheetsConfiguration | null) {
  if (!config) return "unconfigured";
  const input = [config.spreadsheetId, config.receiptsId, config.trackingId].join(":");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export class RefreshBusy extends Error {}
export class MissingDestination extends Error {}

/** Only the owner page reads this. Missing status storage must never disable CSV. */
export async function readSheetsStatus(db: ReportsDatabase, config: SheetsConfiguration | null, now = Date.now()) {
  try {
    const key = await destinationKey(config);
    const [row] = await db`SELECT * FROM sheets_sync_status WHERE destination=${key}`;
    if (!row) return { success: null, warning: null };
    const warning = row.outcome === "pending"
      ? now - Number(row.attempted_at) < leaseMs ? "Refresh in progress." : "Refresh interrupted. Check the workbook before retrying."
      : guidance[row.outcome as keyof typeof guidance];
    return {
      success: row.succeeded_at == null ? null : {
        at: Number(row.succeeded_at), source: String(row.success_source),
        from: String(row.covered_from), to: String(row.covered_to),
        receiptDays: Number(row.receipt_days), trackingOrders: Number(row.tracking_orders),
      },
      warning: warning ? { at: Number(row.attempted_at), source: String(row.source), message: warning } : null,
    };
  } catch {
    return null;
  }
}

/** A bounded lease prevents overlapping scheduled/manual writes. No provider bodies enter D1. */
export async function refreshSheets(
  db: ReportsDatabase, config: SheetsConfiguration | null, source: "scheduled" | "manual",
  now = Date.now(), dependencies: Parameters<typeof syncSheetsSnapshot>[3] = {},
) {
  const key = await destinationKey(config);
  const [lease] = await db`
    INSERT INTO sheets_sync_status(destination, attempted_at, source, outcome)
    VALUES (${key}, ${now}, ${source}, 'pending')
    ON CONFLICT(destination) DO UPDATE SET
      attempted_at=excluded.attempted_at, source=excluded.source, outcome='pending'
    WHERE outcome != 'pending' OR attempted_at <= ${now - leaseMs}
    RETURNING attempted_at`;
  if (!lease) throw new RefreshBusy();

  let result;
  try {
    if (!config) throw new MissingDestination();
    result = await syncSheetsSnapshot(db, config, now, dependencies);
  } catch (error) {
    const failure = error instanceof MissingDestination ? "config" : error instanceof ReportTooLarge ? "limit"
      : error instanceof SheetsSyncError ? error.stage : "report";
    await db`UPDATE sheets_sync_status SET outcome=${failure}
      WHERE destination=${key} AND attempted_at=${now}`;
    throw error;
  }
  // A failure to persist after Google responded must not be mistaken for a failed remote write.
  try {
    const [saved] = await db`UPDATE sheets_sync_status SET outcome='success',
      succeeded_at=${Date.now()}, success_source=source, covered_from=${result.from}, covered_to=${result.to},
      receipt_days=${result.receiptDays}, tracking_orders=${result.trackingOrders}
      WHERE destination=${key} AND attempted_at=${now} RETURNING succeeded_at`;
    return { ...result, recorded: Boolean(saved) };
  } catch {
    return { ...result, recorded: false };
  }
}
