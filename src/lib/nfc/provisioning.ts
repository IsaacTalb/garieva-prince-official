import "server-only";

export type ProvisioningStatus =
  | "unassigned"
  | "testing"
  | "provisioned"
  | "qa_passed"
  | "retired";

type Disconnected = { state: "NOT_CONNECTED"; message: string };
export type ReaderConnection =
  | Disconnected
  | { state: "CONNECTED"; readerName: string; authenticated: boolean };

export type NfcTagReadResult =
  | Disconnected
  | { state: "READ"; chipUid: string; tagType: string; count: number };

type Pair = { productItemId: string; serialNumber: string; chipUid: string };
type WriteRequest = Pair & { attemptId: string; profileId: string };
export type ProvisioningResult =
  | Disconnected
  | { state: "INTERRUPTED" }
  | { state: "PROVISIONED"; keyVersion: number };

export interface NfcProvisioningAdapter {
  getReaderConnection(): Promise<ReaderConnection>;
  readTag(): Promise<NfcTagReadResult>;
  // The authenticated utility must enforce the reservation, expected chip
  // and single-use attempt at the reader, not just before making this call.
  provision(input: WriteRequest): Promise<ProvisioningResult>;
  readBack(): Promise<Disconnected | (Pair & {
    state: "READ_BACK"; profileId: string; keyVersion: number;
  })>;
}

const disconnected: Disconnected = {
  state: "NOT_CONNECTED",
  message: "No NFC reader integration is configured. No tag operation was attempted.",
};

export const unavailableNfcProvisioningAdapter: NfcProvisioningAdapter = {
  async getReaderConnection() { return disconnected; },
  async readTag() { return disconnected; },
  async provision() { return disconnected; },
  async readBack() { return disconnected; },
};
