const r2Key = /^merchant-mmqr\/[A-Za-z0-9][A-Za-z0-9_-]{0,96}\.(?:png|jpe?g|webp)$/;

export type MerchantQrSource = { type: "private-file"; key: string } | { type: "https"; url: URL };

export function merchantQrSource(env: { CHECKOUT_MMQR_R2_KEY?: string; CHECKOUT_MMQR_URL?: string }): MerchantQrSource | null {
  // An explicitly selected file never falls back to a different payee URL.
  const key = env.CHECKOUT_MMQR_R2_KEY?.trim();
  if (key) return r2Key.test(key) ? { type: "private-file", key } : null;
  try {
    const url = new URL(env.CHECKOUT_MMQR_URL ?? "");
    return url.protocol === "https:" && !url.username && !url.password ? { type: "https", url } : null;
  } catch { return null; }
}

export function merchantQrFileKey(key: string) {
  return r2Key.test(key);
}
