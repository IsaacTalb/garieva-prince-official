import assert from "node:assert/strict";
import { test } from "node:test";
import { unavailableNfcProvisioningAdapter } from "../src/lib/nfc/provisioning";
import { runPilot, type GarmentSelection, type PilotEvent, type PilotStation } from "../src/lib/nfc/workstation";

const garment: GarmentSelection = {
  productItemId: "sample", serialNumber: "GP001", catalogId: "sku-1", color: "Blue", size: "M",
};
const badge = { state: "READ", count: 1, chipUid: "synthetic-badge", tagType: "NTAG424DNA" } as const;

// TEST-ONLY SIMULATOR. Neither the adapter nor the journal is imported by the app.
function simulateStation() {
  const journal: PilotEvent[] = [];
  const reservations = new Map<string, string>();
  let writes = 0;
  const station: PilotStation = {
    reader: {
      async getReaderConnection() { return { state: "CONNECTED", authenticated: true, readerName: "Simulator" }; },
      async readTag() { return badge; },
      async provision({ attemptId, chipUid }) {
        assert.equal(reservations.get(chipUid), attemptId);
        writes++;
        return { state: "PROVISIONED", keyVersion: 2 };
      },
      async readBack() {
        return { ...garment, chipUid: badge.chipUid, state: "READ_BACK", profileId: "test", keyVersion: 2 };
      },
    },
    async authorize() { return { profileId: "test" }; },
    async inspect(choice, uid) {
      if (choice.serialNumber === "GP002") return "DUPLICATE_SERIAL";
      if (uid === "taken") return "DUPLICATE_BADGE";
      if (Object.keys(garment).some((k) => choice[k as keyof GarmentSelection] !== garment[k as keyof GarmentSelection])) {
        return "WRONG_GARMENT";
      }
      return reservations.size ? "REVIEW_REQUIRED" : null;
    },
    async confirmPair() { return true; },
    async reserve(_choice, uid, attemptId) {
      if (reservations.size) return "REVIEW_REQUIRED";
      reservations.set(uid, attemptId);
      return null;
    },
    async audit(event) { journal.push(event); },
  };
  return { station, journal, reservations, writes: () => writes };
}

test("pilot simulator: disconnect, authorization, duplicate and selection failures are journaled before any write", async () => {
  const { station, journal, writes } = simulateStation();
  assert.equal(await runPilot(garment, { ...station, reader: unavailableNfcProvisioningAdapter }), "NOT_CONNECTED");
  assert.equal(await runPilot(garment, { ...station, authorize: async () => null }), "NOT_AUTHORIZED");
  assert.equal(await runPilot(garment, { ...station, confirmPair: async () => false }), "CANCELLED");
  assert.equal(await runPilot({ ...garment, serialNumber: "GP002" }, station), "DUPLICATE_SERIAL");
  for (const field of ["productItemId", "serialNumber", "catalogId", "color", "size"]) {
    assert.equal(await runPilot({ ...garment, [field]: "wrong" }, station), "WRONG_GARMENT");
  }
  station.reader.readTag = async () => ({ ...badge, chipUid: "taken" });
  assert.equal(await runPilot(garment, station), "DUPLICATE_BADGE");
  station.reader.readTag = async () => ({ ...badge, count: 2 });
  assert.equal(await runPilot(garment, station), "TAG_MISMATCH");
  let reads = 0;
  station.reader.readTag = async () => ({ ...badge, chipUid: (++reads === 1 ? "first" : "second") });
  assert.equal(await runPilot(garment, station), "TAG_MISMATCH");
  assert.equal(journal.length, 12);
  assert.equal(writes(), 0);
  for (const event of journal) assert.deepEqual(Object.keys(event).sort(), ["attemptId", "outcome", "productItemId"]);
});

test("pilot simulator: interrupted writes retain the reservation, redact errors and block retries", async () => {
  const { station, reservations, journal } = simulateStation();
  let attempts = 0;
  station.reader.provision = async () => {
    attempts++;
    throw new Error("private workstation diagnostics");
  };
  assert.equal(await runPilot(garment, station), "INTERRUPTED");
  assert.equal(reservations.get(badge.chipUid), journal[0].attemptId);
  assert.equal(await runPilot(garment, station), "REVIEW_REQUIRED");
  assert.equal(attempts, 1);
  assert.doesNotMatch(JSON.stringify(journal), /diagnostics|synthetic-badge|qa_passed/);
});

test("pilot simulator: two operators cannot reserve twice; even a matching read-back requires physical QA", async () => {
  const { station, writes } = simulateStation();
  assert.deepEqual((await Promise.all([runPilot(garment, station), runPilot(garment, station)])).sort(),
    ["AWAITING_QA", "REVIEW_REQUIRED"]);
  assert.equal(writes(), 1);
  const wrong = simulateStation();
  const read = wrong.station.reader.readBack;
  wrong.station.reader.readBack = async () => ({ ...await read(), chipUid: "wrong" });
  assert.equal(await runPilot(garment, wrong.station), "READ_BACK_MISMATCH");
  assert.equal(await runPilot(garment, wrong.station), "REVIEW_REQUIRED");
  assert.equal(wrong.writes(), 1);
});

test("pilot simulator: an unauthenticated reader or a lost reservation acknowledgment cannot trigger a write", async () => {
  const { station, writes } = simulateStation();
  const untrusted: PilotStation = {
    ...station,
    reader: {
      ...station.reader,
      getReaderConnection: async () => ({ state: "CONNECTED", readerName: "simulator", authenticated: false }),
    },
  };
  assert.equal(await runPilot(garment, untrusted), "NOT_AUTHORIZED");
  const reserve = station.reserve;
  station.reserve = async (...input) => {
    await reserve(...input);
    throw new Error("lost response");
  };
  assert.equal(await runPilot(garment, station), "INTERRUPTED");
  assert.equal(await runPilot(garment, station), "REVIEW_REQUIRED");
  assert.equal(writes(), 0);
});
