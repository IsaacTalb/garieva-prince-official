import { z } from "zod";

export const nfcVerificationStates = [
  "VERIFIED",
  "UNVERIFIED",
  "INVALID",
  "RETIRED",
  "ERROR",
] as const;

export type NfcVerificationState = (typeof nfcVerificationStates)[number];

export const nfcVerificationInputSchema = z.strictObject({
  publicId: z.string().min(1).max(100).regex(/^[a-zA-Z0-9_-]+$/),
  sdmPayload: z.string().min(1).max(2048).refine((value) => value === value.trim()),
});

export type NfcVerificationInput = z.infer<typeof nfcVerificationInputSchema>;

export type NfcVerificationResult = {
  state: NfcVerificationState;
  message: string;
};

export type NfcVerificationTarget = {
  productItemId: string;
  chipUid: string | null;
  tagType: string | null;
  keyVersion: number | null;
  provisioningStatus: string | null;
  sdmEnabled: boolean;
  itemStatus: string;
};

export type TapReservation = {
  productItemId: string;
  publicId: string;
  chipUid: string;
  keyVersion: number;
  tapCounter: number;
};

// The adapter returns the identity authenticated by the proof, never
// request-supplied values copied into a "verified" result.
export type VerifiedSdmProof = Omit<TapReservation, "publicId"> & { state: "VERIFIED" };

export type SdmProofResult =
  | VerifiedSdmProof
  | { state: "UNVERIFIED" }
  | { state: "INVALID" };

export type NfcPassport = {
  publicId: string;
  productName: string;
  model: string;
  drop: string | null;
  size: string | null;
  color: string | null;
  serialNumber: string;
  authenticity: NfcVerificationState;
  currentOwner: {
    displayName: string | null;
    username: string | null;
    avatarUrl: string | null;
    instagramUrl: string | null;
    facebookUrl: string | null;
    tiktokUrl: string | null;
    telegramUrl: string | null;
  } | null;
  ownershipHistory: {
    displayName: string;
    startedAt: string;
    endedAt: string | null;
    acquisitionType: string;
  }[];
};

export type NfcClaimableItem = {
  publicId: string;
  productName: string;
  serialNumber: string;
  size: string | null;
  color: string | null;
  eligible: boolean;
};
