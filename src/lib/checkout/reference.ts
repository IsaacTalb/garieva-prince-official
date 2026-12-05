import { randomInt } from "node:crypto";

export const COD_DEPOSIT = 10_000;

export function formatMmkReference(amount: number, suffix = randomInt(0, 1_000_000)) {
  const prefix = amount >= 1_000_000 ? `${amount / 1_000_000}M`
    : amount >= 1000 ? `${amount / 1000}K` : String(amount);
  return `${prefix}-${String(suffix).padStart(6, "0")}`;
}
