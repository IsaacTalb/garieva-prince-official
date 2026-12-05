export type CartLine = {
  productId: string;
  variantId: string | null;
  name: string;
  variant: string;
  price: number;
  quantity: number;
};

const key = "gp-store-cart-v1";

export function readCart(): CartLine[] {
  try {
    const lines: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(lines)) return [];
    return lines.filter((line) => line && typeof line.productId === "string"
      && typeof line.name === "string" && typeof line.variant === "string"
      && (line.variantId === null || typeof line.variantId === "string")
      && Number.isFinite(line.price) && Number.isInteger(line.quantity) && line.quantity > 0).slice(0, 20);
  } catch {
    return [];
  }
}

export function writeCart(lines: CartLine[]) {
  localStorage.setItem(key, JSON.stringify(lines));
}
