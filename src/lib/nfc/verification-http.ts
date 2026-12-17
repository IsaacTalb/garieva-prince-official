import "server-only";
import type { NfcVerificationResult } from "./types";
import { scanVerdict, verifyNfcScan, type NfcVerificationDependencies } from "./verify";

const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

// Keep this isolated from the app layout, external assets and analytics.
// Render only our own fixed verdict strings, never the scan or owner profile.
function renderVerdict({ state, message }: NfcVerificationResult, status: number) {
  return new Response(`<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Garieva Prince · Tag check</title>
<style>body{font:1rem/1.55 system-ui,sans-serif;color:#181818;margin:0}
main{max-width:28rem;margin:auto;padding:14vh 1.5rem}h1{font-size:clamp(1.25rem,7vw,2rem);letter-spacing:-.04em}</style>
</head><body><main><strong>Garieva Prince / Tag check</strong>
<h1>${state}</h1><p>${message}</p></main></body></html>`, {
    status, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
  });
}

// A normal phone navigation cannot supply an approved proof today.
export function unverifiedLanding() {
  return renderVerdict(scanVerdict("UNVERIFIED"), 200);
}

async function readScan(request: Request): Promise<unknown> {
  if (!request.body || new URL(request.url).search ||
      request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return null;
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16_384) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function handleNfcVerification(request: Request, dependencies: NfcVerificationDependencies) {
  const respond = (result: NfcVerificationResult, status: number) =>
    request.headers.get("accept") === "text/html"
      ? renderVerdict(result, status)
      : Response.json(result, { status, headers });

  try {
    const input = await readScan(request);
    if (!input) return respond(scanVerdict("INVALID"), 400);
    const result = await verifyNfcScan(input, dependencies);
    const status = result.state === "INVALID" ? 404 : result.state === "RETIRED" ? 410 : 200;
    return respond(result, status);
  } catch {
    // Adapter and storage errors may contain sensitive proof or binding data.
    return respond(scanVerdict("ERROR"), 503);
  }
}
