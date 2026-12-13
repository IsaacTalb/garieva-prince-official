import { CartItem, ProductVariant } from "@/types/cart";

/**
 * Calculate price based on product base price and variant modifiers
 */
export function calculatePrice(
  basePrice: number,
  size?: string,
  color?: string
): number {
  const sizeModifiers: Record<string, number> = {
    "XS": -5,
    "S": -2.5,
    "M": 0,
    "L": 2.5,
    "XL": 5,
    "XXL": 7.5,
  };

  const colorModifiers: Record<string, number> = {
    black: 0,
    white: 0,
    navy: 1,
    red: 2,
    green: 1.5,
    yellow: 3,
  };

  const sizeModifier = size ? sizeModifiers[size] ?? 0 : 0;
  const colorModifier = color ? colorModifiers[color] ?? 0 : 0;

  return Math.round((basePrice + sizeModifier + colorModifier) * 100) / 100;
}

/**
 * Validate cart item prices and stock availability
 */
export function validateCartItem(item: CartItem): { valid: boolean; error?: string } {
  if (item.quantity > item.stock) {
    return { valid: false, error: `Stock unavailable. Only ${item.stock} available.` };
  }

  if (item.price <= 0) {
    return { valid: false, error: "Invalid price." };
  }

  // Ensure quantity is a positive integer
  if (!Number.isInteger(item.quantity) || item.quantity < 1) {
    return { valid: false, error: "Quantity must be a positive integer." };
  }

  return { valid: true };
}

/**
 * Format price for display
 */
export function formatPrice(price: number): string {
  return `$${price.toFixed(2)}`;
}

/**
 * Get size options based on product type
 */
export function getSizeOptions(): string[] {
  return ["XS", "S", "M", "L", "XL", "XXL"];
}

/**
 * Get available colors for a product
 */
export function getColorOptions(): string[] {
  return ["black", "white", "navy", "red", "green", "yellow"];
}