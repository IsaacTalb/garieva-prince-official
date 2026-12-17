import {
  nfcVerificationInputSchema,
  type NfcVerificationInput,
  type NfcVerificationResult,
  type NfcVerificationState,
  type NfcVerificationTarget,
  type SdmProofResult,
  type TapReservation,
} from "./types";

export type NfcVerificationDependencies = {
  findTarget(publicId: string): Promise<NfcVerificationTarget | null>;
  verifySdm(input: NfcVerificationInput, target: NfcVerificationTarget): Promise<SdmProofResult>;
  recordTapCounter(input: TapReservation): Promise<boolean>;
};

export const pendingNfcSdmVerifier: NfcVerificationDependencies["verifySdm"] =
  async () => ({ state: "UNVERIFIED" });

const messages: Record<NfcVerificationState, string> = {
  VERIFIED: "This secure tap matches the registered garment. It does not prove ownership.",
  UNVERIFIED: "Secure tag verification is unavailable. Opening a link does not verify the garment.",
  INVALID: "This scan could not be validated. Tap the garment again instead of reopening a saved link.",
  RETIRED: "This garment or its tag has been retired and can no longer be verified.",
  ERROR: "Verification is temporarily unavailable. Try a fresh tap later.",
};

export function scanVerdict(state: NfcVerificationState): NfcVerificationResult {
  return { state, message: messages[state] };
}

export async function verifyNfcScan(
  input: unknown,
  dependencies: NfcVerificationDependencies,
): Promise<NfcVerificationResult> {
  const parsed = nfcVerificationInputSchema.safeParse(input);
  if (!parsed.success) return scanVerdict("INVALID");
  const { publicId } = parsed.data;
  const target = await dependencies.findTarget(publicId);
  if (!target) return scanVerdict("INVALID");
  if (target.itemStatus === "retired" || target.provisioningStatus === "retired") {
    return scanVerdict("RETIRED");
  }
  if (
    target.itemStatus === "manufacturing" || !target.sdmEnabled ||
    !target.chipUid?.trim() || target.tagType !== "NTAG424DNA" ||
    (target.provisioningStatus !== "provisioned" && target.provisioningStatus !== "qa_passed") ||
    target.keyVersion === null || !Number.isSafeInteger(target.keyVersion) || target.keyVersion < 1
  ) return scanVerdict("UNVERIFIED");

  const proof = await dependencies.verifySdm(parsed.data, target);
  if (proof.state !== "VERIFIED") {
    return scanVerdict(proof.state === "INVALID" ? "INVALID" : "UNVERIFIED");
  }
  if (proof.productItemId !== target.productItemId || proof.chipUid !== target.chipUid ||
      proof.keyVersion !== target.keyVersion || !Number.isSafeInteger(proof.tapCounter) ||
      proof.tapCounter < 0) {
    return scanVerdict("INVALID");
  }

  const counterAccepted = await dependencies.recordTapCounter({
    publicId,
    productItemId: target.productItemId,
    chipUid: target.chipUid,
    keyVersion: proof.keyVersion,
    tapCounter: proof.tapCounter,
  });
  return scanVerdict(counterAccepted === true ? "VERIFIED" : "INVALID");
}
