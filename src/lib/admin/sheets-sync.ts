import { Buffer } from "node:buffer";
import { getOperationsReport, sheetsSnapshotRange, type OperationsReport, type ReportsDatabase, type SheetCell } from "./operations-reports";

const tokenUrl = "https://oauth2.googleapis.com/token";
const sheetsBase = "https://sheets.googleapis.com/v4/spreadsheets";
const sheetScope = "https://www.googleapis.com/auth/spreadsheets";
const snapshotLimit = 5_000;
export const sheetsTitles = { receipts: "GP Daily Receipts", tracking: "GP Order Tracking" } as const;

export type SheetsEnvironment = {
  GP_SHEETS_SPREADSHEET_ID?: string;
  GP_SHEETS_RECEIPTS_TAB_ID?: string;
  GP_SHEETS_TRACKING_TAB_ID?: string;
  GP_SHEETS_SERVICE_ACCOUNT_JSON?: string;
  GP_SHEETS_DAILY_SYNC?: string;
};

export type SheetsConfiguration = {
  spreadsheetId: string;
  receiptsId: number;
  trackingId: number;
  serviceEmail: string;
  privateKey: string;
};

export function sheetsConfiguration(env: SheetsEnvironment | NodeJS.ProcessEnv): SheetsConfiguration | null {
  const spreadsheetId = env.GP_SHEETS_SPREADSHEET_ID?.trim();
  const receipts = env.GP_SHEETS_RECEIPTS_TAB_ID?.trim();
  const tracking = env.GP_SHEETS_TRACKING_TAB_ID?.trim();
  const validTabId = (value: string | undefined) => Boolean(value && /^\d{1,10}$/.test(value) && Number(value) <= 2147483647);
  if (!spreadsheetId || !/^[A-Za-z0-9_-]{20,120}$/.test(spreadsheetId)
      || !validTabId(receipts) || !validTabId(tracking) || Number(receipts) === Number(tracking)) return null;
  try {
    const credentials = JSON.parse(env.GP_SHEETS_SERVICE_ACCOUNT_JSON ?? "");
    if (credentials.type !== "service_account" || typeof credentials.client_email !== "string"
      || !/^[a-z0-9._+-]+@[a-z0-9.-]+\.iam\.gserviceaccount\.com$/i.test(credentials.client_email)
      || typeof credentials.private_key !== "string" || !/^-----BEGIN PRIVATE KEY-----\s+[A-Za-z0-9+\/\s=]+-----END PRIVATE KEY-----\s*$/.test(credentials.private_key)) return null;
    return { spreadsheetId, receiptsId: Number(receipts), trackingId: Number(tracking),
      serviceEmail: credentials.client_email, privateKey: credentials.private_key };
  } catch {
    return null;
  }
}

export class SheetsSyncError extends Error {
  constructor(public readonly stage: "auth" | "tabs" | "capacity" | "write") {
    super("Google Sheets snapshot could not be refreshed.");
  }
}

type RequestFn = typeof fetch;
type TokenFn = (config: SheetsConfiguration, request: RequestFn, now: number) => Promise<string>;

const base64url = (value: string | ArrayBuffer) => typeof value === "string"
  ? Buffer.from(value, "utf8").toString("base64url")
  : Buffer.from(value).toString("base64url");

export const sheetsAccessToken: TokenFn = async (config, request, now) => {
  try {
    const iat = Math.floor(now / 1000);
    const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claims = base64url(JSON.stringify({ iss: config.serviceEmail, scope: sheetScope, aud: tokenUrl, iat, exp: iat + 300 }));
    const message = `${header}.${claims}`;
    const pkcs8 = Uint8Array.from(Buffer.from(config.privateKey.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, ""), "base64"));
    const key = await crypto.subtle.importKey("pkcs8", pkcs8, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
    const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(message));
    const response = await request(tokenUrl, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: `${message}.${base64url(signature)}` }),
    });
    if (!response.ok) throw new SheetsSyncError("auth");
    const body: unknown = await response.json();
    const token = body && typeof body === "object" && "access_token" in body ? body.access_token : undefined;
    if (typeof token !== "string" || !token || token.length > 8192) throw new SheetsSyncError("auth");
    return token;
  } catch {
    throw new SheetsSyncError("auth");
  }
};

type Tab = { sheetId?: number; title?: string; sheetType?: string; gridProperties?: { rowCount?: number; columnCount?: number } };

const enteredValue = (value: SheetCell) => typeof value === "number"
  ? { userEnteredValue: { numberValue: value } }
  : value === null ? {} : { userEnteredValue: { stringValue: value } };

function writeTab(tab: Tab, data: OperationsReport) {
  const rowCount = tab.gridProperties?.rowCount;
  const columnCount = tab.gridProperties?.columnCount;
  if (!Number.isSafeInteger(rowCount) || !Number.isSafeInteger(columnCount) || rowCount! < data.rows.length + 1
      || columnCount! < data.headers.length) throw new SheetsSyncError("capacity");
  // Bounded to the managed area. Uncovered old values are cleared atomically by UpdateCells.
  return { updateCells: {
    range: { sheetId: tab.sheetId, startRowIndex: 0, endRowIndex: Math.min(rowCount!, snapshotLimit + 1),
      startColumnIndex: 0, endColumnIndex: data.headers.length },
    fields: "userEnteredValue",
    rows: [data.headers, ...data.rows].map(row => ({ values: row.map(enteredValue) })),
  } };
}

export async function syncSheetsSnapshot(
  db: ReportsDatabase, config: SheetsConfiguration, now: number,
  dependencies: { request?: RequestFn; accessToken?: TokenFn } = {},
) {
  const request = dependencies.request ?? fetch;
  const range = sheetsSnapshotRange(now);
  const [receipts, tracking] = await Promise.all([
    getOperationsReport(db, "receipts", range),
    getOperationsReport(db, "tracking", range, snapshotLimit),
  ]);
  const token = await (dependencies.accessToken ?? sheetsAccessToken)(config, request, now);
  const headers = { Authorization: `Bearer ${token}` };
  const resource = `${sheetsBase}/${encodeURIComponent(config.spreadsheetId)}`;
  let tabs: { properties?: Tab }[];
  try {
    const fields = encodeURIComponent("spreadsheetId,sheets(properties(sheetId,title,sheetType,gridProperties(rowCount,columnCount)))");
    const metadata = await request(`${resource}?fields=${fields}`, { headers, redirect: "error", signal: AbortSignal.timeout(12000) });
    if (!metadata.ok) throw new SheetsSyncError("tabs");
    const body = await metadata.json() as { spreadsheetId?: string; sheets?: { properties?: Tab }[] };
    if (body.spreadsheetId !== config.spreadsheetId || !Array.isArray(body.sheets)) throw new SheetsSyncError("tabs");
    tabs = body.sheets;
  } catch {
    throw new SheetsSyncError("tabs");
  }
  const receiptsTab = tabs.find(({ properties }) => properties?.sheetId === config.receiptsId)?.properties;
  const trackingTab = tabs.find(({ properties }) => properties?.sheetId === config.trackingId)?.properties;
  if (receiptsTab?.title !== sheetsTitles.receipts || trackingTab?.title !== sheetsTitles.tracking
    || receiptsTab.sheetType !== "GRID" || trackingTab.sheetType !== "GRID") throw new SheetsSyncError("tabs");
  const requests = [writeTab(receiptsTab, receipts), writeTab(trackingTab, tracking)];
  try {
    const result = await request(`${resource}:batchUpdate`, {
      method: "POST", headers: { ...headers, "Content-Type": "application/json" }, redirect: "error", signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ requests }),
    });
    if (!result.ok) throw new SheetsSyncError("write");
  } catch {
    throw new SheetsSyncError("write");
  }
  return { ...range, receiptDays: receipts.rows.length, trackingOrders: tracking.rows.length };
}

/** Use the existing five-minute Worker trigger, but only at 07:30 Myanmar and after explicit opt-in. */
export function shouldRunDailySheetsSync(env: SheetsEnvironment, scheduledTime: number): boolean {
  if (env.GP_SHEETS_DAILY_SYNC !== "1") return false;
  const when = new Date(scheduledTime);
  return when.getUTCHours() === 1 && when.getUTCMinutes() === 0;
}
