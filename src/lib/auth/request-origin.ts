/** Reject browser writes from a different origin, including sibling subdomains. */
export function isCrossOriginWrite(method: string, headers: Headers, origin: string): boolean {
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return false;

  const source = headers.get("origin");
  if (source !== null) return source !== origin;

  const site = headers.get("sec-fetch-site");
  return site === "cross-site" || site === "same-site";
}

/** Next normalizes local 127.0.0.1 URLs to localhost; use only another loopback
 * spelling with the identical scheme/port. Never trust Host to replace a
 * public origin or let a local request borrow another port. */
export function browserFacingRequestOrigin(requestUrl: string, headers: Headers): string {
  const url = new URL(requestUrl);
  const loopbacks = new Set(["localhost", "127.0.0.1", "[::1]"]);
  const host = headers.get("host");
  if (!loopbacks.has(url.hostname) || !host || !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host)) return url.origin;
  try {
    const browser = new URL(`${url.protocol}//${host}`);
    return browser.port === url.port ? browser.origin : url.origin;
  } catch {
    return url.origin;
  }
}
