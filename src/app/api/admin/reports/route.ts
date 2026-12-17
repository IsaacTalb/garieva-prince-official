import { requireAdminCapability } from "@/lib/auth/admin-capabilities";
import { AccessError } from "@/lib/auth/session";
import { adminError } from "@/lib/admin/api-response";
import { encodeCsv } from "@/lib/admin/sheets-export";
import { getOperationsReport, parseReportRange, ReportTooLarge } from "@/lib/admin/operations-reports";
import { getDatabase } from "@/lib/db/d1/client";

export async function GET(request: Request) {
  try {
    await requireAdminCapability("reports:read");
    const query = new URL(request.url).searchParams;
    const range = parseReportRange(query.get("from"), query.get("to"));
    if (!range) return adminError("Choose a valid date range no longer than one year.", 400);
    const report = query.get("report");
    if (report !== "receipts" && report !== "tracking" && report !== "cod_cash") return adminError("Choose a report.", 400);
    const { headers, rows } = await getOperationsReport(getDatabase(), report, range);
    return new Response(encodeCsv(headers, rows), { headers: {
      "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="gp-${report}-${range.from}-${range.to}.csv"`,
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    if (error instanceof AccessError) return adminError(error.message, error.status);
    if (error instanceof ReportTooLarge) return adminError("Choose a shorter date range to export up to 10,000 orders.", 400);
    console.error("Could not generate operations CSV.");
    return adminError("The report is temporarily unavailable.", 503);
  }
}
