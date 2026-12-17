import "server-only";
import type { NfcProvisioningAdapter } from "./provisioning";

export type GarmentSelection = {
  productItemId: string;
  serialNumber: string;
  catalogId: string;
  color: string | null;
  size: string | null;
};

const conflicts = ["WRONG_GARMENT", "DUPLICATE_SERIAL", "DUPLICATE_BADGE", "REVIEW_REQUIRED"] as const;
type Conflict = typeof conflicts[number];
type Outcome = Conflict | "NOT_CONNECTED" | "NOT_AUTHORIZED" | "TAG_MISMATCH" |
  "CANCELLED" | "INTERRUPTED" | "READ_BACK_MISMATCH" | "AWAITING_QA";

export type PilotEvent = { attemptId: string; productItemId: string; outcome: Outcome };

// No deployed implementation. Requires a trusted, authenticated operator
// session, not a browser-supplied actor, approval flag or profile.
export interface PilotStation {
  reader: NfcProvisioningAdapter;
  authorize(): Promise<{ profileId: string } | null>;
  // Compare all garment fields with the current manufacturing record, reject
  // duplicates, prior attempts and non-unassigned tags. Never silently retry.
  inspect(selection: GarmentSelection, chipUid: string): Promise<Conflict | null>;
  confirmPair(selection: GarmentSelection, chipUid: string): Promise<boolean>;
  // Atomically repeat inspect + reserve both identities in testing + journal
  // the attempt before any write. A lost acknowledgement requires review.
  reserve(selection: GarmentSelection, chipUid: string, attemptId: string): Promise<Conflict | null>;
  // Station supplies the actor/time. Do not add raw chip IDs or device errors.
  audit(event: PilotEvent): Promise<void>;
}

// Pilot contract only. There is intentionally no QA-pass or retry transition.
export async function runPilot(garment: GarmentSelection, station: PilotStation): Promise<Outcome> {
  const selection = Object.freeze({ ...garment });
  const attemptId = crypto.randomUUID();
  const finish = async (outcome: Outcome) => {
    try {
      await station.audit({ attemptId, productItemId: selection.productItemId, outcome });
      return outcome;
    } catch {
      // The pre-write reservation remains authoritative if final audit fails.
      return "REVIEW_REQUIRED" as const;
    }
  };
  const { reader } = station;
  let reserving = false;
  try {
    const authorization = await station.authorize();
    if (!authorization?.profileId.trim()) return finish("NOT_AUTHORIZED");
    const connection = await reader.getReaderConnection();
    if (connection.state !== "CONNECTED") return finish("NOT_CONNECTED");
    if (connection.authenticated !== true) return finish("NOT_AUTHORIZED");

    const badge = await reader.readTag();
    if (badge.state !== "READ") return finish("NOT_CONNECTED");
    if (badge.count !== 1 || !badge.chipUid.trim() || badge.tagType !== "NTAG424DNA") {
      return finish("TAG_MISMATCH");
    }
    const { chipUid } = badge;
    const conflict = await station.inspect(selection, chipUid);
    if (conflict !== null) return finish(conflicts.includes(conflict) ? conflict : "REVIEW_REQUIRED");
    if (await station.confirmPair(selection, chipUid) !== true) return finish("CANCELLED");
    const current = await reader.readTag();
    if (current.state !== "READ") return finish("NOT_CONNECTED");
    if (current.count !== 1 || current.chipUid !== chipUid || current.tagType !== badge.tagType) {
      return finish("TAG_MISMATCH");
    }
    reserving = true;
    const rejected = await station.reserve(selection, chipUid, attemptId);
    if (rejected !== null) return finish(conflicts.includes(rejected) ? rejected : "REVIEW_REQUIRED");

    const { productItemId, serialNumber } = selection;
    const { profileId } = authorization;
    const write = await reader.provision({ productItemId, serialNumber, chipUid, profileId, attemptId });
    if (write.state !== "PROVISIONED" || !Number.isSafeInteger(write.keyVersion) || write.keyVersion < 1) {
      return finish("INTERRUPTED");
    }
    const check = await reader.readBack();
    if (check.state !== "READ_BACK") return finish("INTERRUPTED");
    if (check.productItemId !== productItemId || check.serialNumber !== serialNumber ||
        check.chipUid !== chipUid || check.profileId !== profileId || check.keyVersion !== write.keyVersion) {
      return finish("READ_BACK_MISMATCH");
    }
    return finish("AWAITING_QA");
  } catch {
    return finish(reserving ? "INTERRUPTED" : "REVIEW_REQUIRED");
  }
}
