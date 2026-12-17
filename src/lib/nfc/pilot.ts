export const nfcPilotChecks = [
  {
    id: "supplier",
    title: "Confirm the finished badge with the supplier",
    detail: "Confirm the exact NTAG 424 DNA SKU and whether the same-lot badges are still writable or already configured. Keep one loose spare and one sewn sample.",
  },
  {
    id: "station",
    title: "Confirm the authorized workstation",
    detail: "Record the approved reader model, operating system, driver and SDK versions with the operator. A URL writer alone is not enough.",
  },
  {
    id: "approval",
    title: "Confirm profile approval and key custody",
    detail: "Identify the approved tag profile and key custodian. Never include keys, signed taps or Owner Codes in a checklist.",
  },
  {
    id: "loose",
    title: "Scan a loose badge before programming",
    detail: "Use NXP TagInfo on iPhone and Android. Try both faces on a nonmetal surface. Detection confirms readability, not authenticity or write access.",
  },
  {
    id: "sewn",
    title: "Scan a sewn sample in its final position",
    detail: "Repeat the phone checks with the badge installed. Keep it clear of zippers and snaps; do not open the rubber or sew through the antenna.",
  },
] as const;

type PilotCheck = typeof nfcPilotChecks[number]["id"];

export function formatNfcPilotReport(
  garmentSerial: string | null,
  checked: readonly PilotCheck[],
): string {
  return [
    "Garieva Prince NFC pilot — operator notes only",
    "Garment: " + (garmentSerial?.replace(/[\r\n]+/g, " ").trim() || "Sample not linked"),
    ...nfcPilotChecks.map(({ id, title, detail }) => (checked.includes(id) ? "[x] " : "[ ] ") + title + "\n    " + detail),
    "This report does not write or authenticate an NFC tag, update inventory, or grant ownership.",
    "Do not program the batch until managed-key verification succeeds with a real test garment.",
  ].join("\n") + "\n";
}
