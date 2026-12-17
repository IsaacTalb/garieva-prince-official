import { validReportDate } from "./sheets-export";

export type ReportsDatabase = (query: TemplateStringsArray, ...params: unknown[]) =>
  Record<string, unknown>[] | Promise<Record<string, unknown>[]>;
export type ReportKind = "receipts" | "tracking" | "cod_cash";
export type SheetCell = string | number | null;
export type OperationsReport = { headers: string[]; rows: SheetCell[][] };
export type ReportRange = { from: string; to: string };

export function parseReportRange(from: string | null, to: string | null): ReportRange | null {
  const start = validReportDate(from);
  const end = validReportDate(to);
  return start && end && start <= end && Date.parse(end) - Date.parse(start) <= 366 * 86400000 ? { from: start, to: end } : null;
}

/** Buyer-local operational dates. Calculate from a supplied clock for repeatable snapshots. */
export function sheetsSnapshotRange(now: number): ReportRange {
  const local = now + 390 * 60000;
  return {
    from: new Date(local - 89 * 86400000).toISOString().slice(0, 10),
    to: new Date(local).toISOString().slice(0, 10),
  };
}

export class ReportTooLarge extends Error {}

export async function getOperationsReport(
  db: ReportsDatabase, kind: ReportKind, { from, to }: ReportRange, limit = 10_000,
): Promise<OperationsReport> {
  if (kind === "receipts") {
    const rows = await db`
      SELECT date(p.reviewed_at,'+6 hours','+30 minutes') AS day,
        COUNT(*) AS count,
        SUM(CASE WHEN p.method='cod' THEN p.amount ELSE 0 END) AS cod,
        SUM(CASE WHEN p.method='mmqr' THEN p.amount ELSE 0 END) AS mmqr
      FROM payments p JOIN checkout_orders c ON c.order_id=p.order_id
      JOIN orders o ON o.id=p.order_id
      WHERE p.status='approved' AND o.status!='cancelled' AND o.payment_status='approved'
        AND c.verified_transaction IS NOT NULL AND p.reviewed_at IS NOT NULL
        AND date(p.reviewed_at,'+6 hours','+30 minutes') BETWEEN ${from} AND ${to}
      GROUP BY day ORDER BY day`;
    return {
      headers: ["Myanmar date", "Approved payments", "MMQR receipts (MMK)", "COD deposits (MMK)", "Total receipts (MMK)"],
      rows: rows.map(row => [String(row.day), Number(row.count), Number(row.mmqr), Number(row.cod), Number(row.mmqr) + Number(row.cod)]),
    };
  }
  if (kind === "cod_cash") {
    const rows = await db`
      SELECT o.order_number, datetime(s.recorded_at,'+6 hours','+30 minutes') AS collected_at,
        s.merchandise_amount, s.shipping_amount
      FROM checkout_cod_settlements s JOIN orders o ON o.id=s.order_id
      WHERE date(s.recorded_at,'+6 hours','+30 minutes') BETWEEN ${from} AND ${to}
      ORDER BY s.recorded_at, s.order_id LIMIT ${limit + 1}`;
    if (rows.length > limit) throw new ReportTooLarge();
    return {
      headers: ["Order reference", "Collected at (Myanmar time)", "Merchandise balance collected (MMK)", "Delivery fee collected (MMK)"],
      rows: rows.map(row => [String(row.order_number), String(row.collected_at), Number(row.merchandise_amount), Number(row.shipping_amount)]),
    };
  }
  const rows = await db`
    SELECT o.order_number, datetime(o.created_at,'+6 hours','+30 minutes') AS ordered_at,
      o.status, o.payment_status, o.total_amount, o.courier, o.tracking_number
    FROM orders o
    WHERE date(o.created_at,'+6 hours','+30 minutes') BETWEEN ${from} AND ${to}
    ORDER BY o.created_at, o.id LIMIT ${limit + 1}`;
  if (rows.length > limit) throw new ReportTooLarge();
  return {
    headers: ["Order reference", "Ordered at (Myanmar time)", "Order status", "Payment status", "Items total (MMK)", "Courier", "Tracking number"],
    rows: rows.map(row => [String(row.order_number), String(row.ordered_at), String(row.status), String(row.payment_status),
      Number(row.total_amount), row.courier == null ? null : String(row.courier), row.tracking_number == null ? null : String(row.tracking_number)]),
  };
}
