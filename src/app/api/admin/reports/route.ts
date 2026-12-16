import { requireAdminCapability } from "@/lib/auth/admin-capabilities";
import { AccessError } from "@/lib/auth/session";
import { adminError } from "@/lib/admin/api-response";
import { encodeCsv, validReportDate } from "@/lib/admin/sheets-export";
import { getDatabase } from "@/lib/db/d1/client";

export async function GET(request: Request) {
  try {
    await requireAdminCapability("reports:read");
    const query = new URL(request.url).searchParams;
    const from = validReportDate(query.get("from"));
    const to = validReportDate(query.get("to"));
    if (!from || !to || from > to || Date.parse(to) - Date.parse(from) > 366 * 86400000) {
      return adminError("Choose a valid date range no longer than one year.", 400);
    }
    const report = query.get("report");
    const db = getDatabase();
    let headers: string[];
    let data: unknown[][];
    if (report === "receipts") {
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
      headers = ["Myanmar date", "Approved payments", "MMQR receipts (MMK)", "COD deposits (MMK)", "Total receipts (MMK)"];
      data = rows.map(row => [row.day, Number(row.count), Number(row.mmqr), Number(row.cod), Number(row.mmqr) + Number(row.cod)]);
    } else if (report === "tracking") {
      const rows = await db`
        SELECT o.order_number, datetime(o.created_at,'+6 hours','+30 minutes') AS ordered_at,
          o.status, o.payment_status, o.total_amount, o.courier, o.tracking_number
        FROM orders o
        WHERE date(o.created_at,'+6 hours','+30 minutes') BETWEEN ${from} AND ${to}
        ORDER BY o.created_at, o.id LIMIT 10001`;
      if (rows.length > 10000) return adminError("Choose a shorter date range to export up to 10,000 orders.", 400);
      headers = ["Order reference", "Ordered at (Myanmar time)", "Order status", "Payment status", "Items total (MMK)", "Courier", "Tracking number"];
      data = rows.map(row => [row.order_number, row.ordered_at, row.status, row.payment_status, Number(row.total_amount), row.courier, row.tracking_number]);
    } else return adminError("Choose a report.", 400);
    return new Response(encodeCsv(headers, data), { headers: {
      "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="gp-${report}-${from}-${to}.csv"`,
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    if (error instanceof AccessError) return adminError(error.message, error.status);
    console.error("Could not generate operations CSV.");
    return adminError("The report is temporarily unavailable.", 503);
  }
}
