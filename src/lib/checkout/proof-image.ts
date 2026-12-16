export const maxPaymentProofBytes = 5 * 1024 * 1024;
export const proofImageExtensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
export type PaymentProofMime = keyof typeof proofImageExtensions;

export function isPaymentProofMime(type: unknown): type is PaymentProofMime {
  return typeof type === "string" && Object.hasOwn(proofImageExtensions, type);
}

export function matchesProofImage(bytes: Uint8Array, type: PaymentProofMime) {
  const at = (offset: number, ...signature: number[]) => signature.every((value, index) => bytes[offset + index] === value);
  if (type === "image/jpeg") return at(0, 0xff, 0xd8, 0xff);
  if (type === "image/png") return at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) && at(12, 0x49, 0x48, 0x44, 0x52);
  return at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38);
}

export const proofReplacementReasons = ["unreadable", "wrong_receipt", "missing_details"] as const;
export type ProofReplacementReason = (typeof proofReplacementReasons)[number];

export const proofReplacementExplanation: Record<ProofReplacementReason, string> = {
  unreadable: "The screenshot is too blurry or cropped to read.",
  wrong_receipt: "The screenshot does not appear to be the receipt for this order.",
  missing_details: "The screenshot is missing payment details needed for review.",
};
