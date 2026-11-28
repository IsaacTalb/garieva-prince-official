/** Reject browser writes from a different origin, including sibling subdomains. */
export function isCrossOriginWrite(method: string, headers: Headers, origin: string): boolean {
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return false;

  const source = headers.get("origin");
  if (source !== null) return source !== origin;

  const site = headers.get("sec-fetch-site");
  return site === "cross-site" || site === "same-site";
}
