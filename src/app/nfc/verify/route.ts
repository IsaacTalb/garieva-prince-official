import { getNfcVerificationTarget, recordVerifiedTapCounter } from "@/lib/nfc/repository";
import { pendingNfcSdmVerifier } from "@/lib/nfc/verify";
import { handleNfcVerification, unverifiedLanding } from "@/lib/nfc/verification-http";

export function GET() {
  return unverifiedLanding();
}

export async function POST(request: Request) {
  return handleNfcVerification(request, {
    findTarget: getNfcVerificationTarget,
    verifySdm: pendingNfcSdmVerifier,
    recordTapCounter: recordVerifiedTapCounter,
  });
}
