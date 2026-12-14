const productKeyPattern = /^(?:product|garieva-prince\/media\/products)\/([a-z0-9_-]+)\/([a-z0-9_.\/-]+\.(?:png|jpe?g|webp|avif|gif|mp4|webm|img))$/i;

export function isProductAssetKey(key: string, productId?: string) {
  const match = productKeyPattern.exec(key);
  return key.length <= 1024 && Boolean(match && (!productId || match[1] === productId) &&
    !key.split("/").some((part) => !part || part === "." || part === ".."));
}

export function publishedProductKey(value: string, publicBase: string | undefined, productId?: string) {
  if (isProductAssetKey(value, productId)) return value;
  if (!publicBase || /[\\\u0000-\u001f\u007f]/u.test(value)) return null;
  try {
    const parsed = new URL(value);
    const base = new URL(publicBase);
    const prefix = base.pathname.replace(/\/$/, "") + "/";
    if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash ||
        parsed.protocol !== "https:" || parsed.origin !== base.origin ||
        parsed.username || parsed.password || parsed.search || parsed.hash || !parsed.pathname.startsWith(prefix)) return null;
    const key = decodeURIComponent(parsed.pathname.slice(prefix.length));
    return isProductAssetKey(key, productId) ? key : null;
  } catch { return null; }
}

export function productImagePath(productId: string, key: string) {
  return `/media/product-assets/${productId}/${key}`;
}

export function isProductImageKey(key: string) {
  return /\.(?:png|jpe?g|webp|avif|gif|img)$/i.test(key);
}

export function registeredProductImage(
  productId: string, key: string, publicBase: string | undefined,
  rows: { url: string; thumbnail_url: string | null; media_type: string }[],
  legacy: { object_key: string }[],
) {
  return isProductAssetKey(key, productId) && isProductImageKey(key) &&
    (legacy.some(({ object_key }) => object_key === key) || rows.some((row) => {
      // A draft's poster must not make its file reachable on a public route.
      if (!publishedProductKey(row.url, publicBase, productId)) return false;
      return (row.media_type !== "video" && publishedProductKey(row.url, publicBase, productId) === key) ||
        (row.thumbnail_url !== null && publishedProductKey(row.thumbnail_url, publicBase, productId) === key);
    }));
}
