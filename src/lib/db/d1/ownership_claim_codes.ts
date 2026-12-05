import "server-only";
import { getDatabase } from "./client";
import {
  issueOwnershipClaimCode,
  type GeneratedClaimCode,
} from "@/lib/nfc/claim-code-issuer";

export async function generateClaimCode(
  productItemId: string,
  orderId: string,
  actorUserId: string,
): Promise<GeneratedClaimCode> {
  return issueOwnershipClaimCode(getDatabase(), productItemId, orderId, actorUserId);
}

export async function invalidateClaimCode(codeId: string): Promise<void> {
  const db = getDatabase();
  await db`
    UPDATE ownership_claim_codes
    SET status = 'invalidated', updated_at = datetime('now')
    WHERE id = ${codeId} AND status = 'active'
  `;
}
