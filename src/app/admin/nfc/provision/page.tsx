import { PilotChecklist } from "./pilot-checklist";
import { requireAdminPage } from "@/lib/auth/session";
import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { PageIntro } from "@/components/shared/page-intro";
import { getNfcInventory } from "@/lib/nfc/repository";
import { unavailableNfcProvisioningAdapter } from "@/lib/nfc/provisioning";

export const dynamic = "force-dynamic";
export const metadata = { title: "NFC provisioning workflow" };

type ProvisioningPageProps = {
  searchParams: Promise<{ item?: string | string[] }>;
};

const workflowSteps = [
  {
    title: "Select a physical garment",
    description: "Match the catalog ID, color, size and serial to the garment label. Start only with an unassigned badge and an item in manufacturing.",
  },
  {
    title: "Read and identify the NFC tag",
    description: "Place just one badge on the approved reader. Check the chip type and stop on a duplicate serial or badge.",
  },
  {
    title: "Associate the tag with the garment",
    description: "Confirm the exact pairing on the authenticated workstation. Re-read the badge before writing.",
  },
  {
    title: "Provision Secure Dynamic Messaging",
    description: "Use the approved profile and managed keys. If interrupted, quarantine the badge for review. Do not retry the write.",
  },
  {
    title: "Verify and complete pre-install QA",
    description: "Read back the configuration and validate cryptographic output before installation.",
  },
  {
    title: "Install and complete post-install QA",
    description: "Record fresh secure taps on iPhone and Android, both loose and sewn. Release only after separate QA approval.",
  },
];

export default async function NfcProvisioningPage({
  searchParams,
}: ProvisioningPageProps) {
  await requireAdminPage();
  const [query, items, readerConnection] = await Promise.all([
    searchParams,
    getNfcInventory(),
    unavailableNfcProvisioningAdapter.getReaderConnection(),
  ]);
  const selectedId = typeof query.item === "string" ? query.item : undefined;
  const listedItem = items.find((item) => item.productItemId === selectedId);
  const selectedItem = listedItem ?? (selectedId && selectedId.length <= 255 ? (await getNfcInventory(selectedId))[0] : undefined);
  const selectableItems = selectedItem && !listedItem ? [selectedItem, ...items] : items;

  const canPrepare = selectedItem?.itemStatus === "manufacturing" &&
    selectedItem.provisioningStatus === "unassigned";

  return (
    <>
      <PageIntro eyebrow="Garieva Prince operations" title="NFC provisioning workflow">
        <p>
          Prepare a finished NTAG 424 DNA rubber badge for a one-garment pilot.
          This page cannot read, write, or authenticate tags.
        </p>
      </PageIntro>
      <section className="page-content nfc-provisioning">
        <div className="content-card nfc-reader-status" role="status">
          <div>
            <p className="eyebrow">Reader connection</p>
            <strong>
              {readerConnection.state === "NOT_CONNECTED"
                ? "Reader integration not installed"
                : readerConnection.readerName}
            </strong>
          </div>
          <p>
            {readerConnection.state === "NOT_CONNECTED"
              ? readerConnection.message
              : "Reader connected. Provisioning actions remain disabled until a reviewed integration is installed."}
          </p>
        </div>

        <div className="content-card">
          <form className="nfc-item-selector" method="get">
            <label htmlFor="nfc-item">Physical item</label>
            <select id="nfc-item" name="item" defaultValue={selectedItem?.productItemId ?? ""}>
              <option disabled value="">
                Select a registered garment
              </option>
              {selectableItems.map((item) => (
                <option key={item.productItemId} value={item.productItemId}>
                  {[item.serialNumber, item.productName, item.color, item.size].filter(Boolean).join(" · ")}
                </option>
              ))}
            </select>
            <button className="primary-link" type="submit" disabled={selectableItems.length === 0}>
              Load item
            </button>
          </form>
          {selectableItems.length === 0 ? (
            <EmptyState
              title="No garment items available."
              description="Register a physical item before starting its provisioning workflow."
            />
          ) : null}
          {selectedId && !selectedItem ? (
            <p className="form-message" role="alert">
              That item is not in the current inventory. Select a registered garment instead.
            </p>
          ) : null}
        </div>

        <PilotChecklist key={selectedItem?.productItemId ?? "unlinked"} garmentSerial={selectedItem?.serialNumber ?? null} />

        {selectedItem ? (
          <>
            <div className="content-card nfc-selected-item">
              <div>
                <p className="eyebrow">{selectedItem.serialNumber}</p>
                <h2>{selectedItem.productName}</h2>
                <p>
                  {[selectedItem.size, selectedItem.color].filter(Boolean).join(" / ") ||
                    "Variant not specified"}
                </p>
              </div>
              <dl>
                <div>
                  <dt>Catalog ID</dt>
                  <dd style={{ overflowWrap: "anywhere" }}>{selectedItem.catalogId}</dd>
                </div>
                <div>
                  <dt>Item status</dt>
                  <dd>{selectedItem.itemStatus}</dd>
                </div>
                <div>
                  <dt>NFC status in inventory</dt>
                  <dd>{selectedItem.provisioningStatus}</dd>
                </div>
                <div>
                  <dt>Key version</dt>
                  <dd>{selectedItem.keyVersion ?? "Not assigned"}</dd>
                </div>
              </dl>
              <p>
                <Link
                  className="text-link"
                  href={`/piece/${encodeURIComponent(selectedItem.publicId)}`}
                >
                  Open passport preview (not proof of authenticity)
                </Link>
              </p>
            </div>

            <div className="content-card">
              <h2>Provisioning steps</h2>
              {!canPrepare ? (
                <p role="status">Do not start a new pairing. Ask the operator to review this item’s history.</p>
              ) : null}
              <ol className="nfc-provision-steps">
                {workflowSteps.map((step, index) => (
                  <li key={step.title} data-state={index === 0 && canPrepare ? "ready" : "blocked"}>
                    <span className="nfc-provision-step-number">{index + 1}</span>
                    <div>
                      <strong>{step.title}</strong>
                      <p>{step.description}</p>
                      {index > 0 ? <span className="nfc-step-state">Unavailable — reader integration pending</span> : null}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </>
        ) : null}

        <p>
          <Link className="text-link" href="/admin/nfc">
            Back to NFC inventory
          </Link>
        </p>
      </section>
    </>
  );
}
