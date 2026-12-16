"use client";

import { useState } from "react";
import { formatNfcPilotReport, nfcPilotChecks } from "@/lib/nfc/pilot";

type CheckId = typeof nfcPilotChecks[number]["id"];

export function PilotChecklist({ garmentSerial }: { garmentSerial: string | null }) {
  const [checked, setChecked] = useState<CheckId[]>([]);

  function toggle(id: CheckId, value: boolean) {
    setChecked((current) => value ? [...current.filter((entry) => entry !== id), id] : current.filter((entry) => entry !== id));
  }

  return (
    <section className="content-card" aria-labelledby="nfc-pilot-title">
      <h2 id="nfc-pilot-title">One-garment NFC pilot</h2>
      <p>Use this checklist with your finished rubber badges even before the reader is connected. Checks are local to this page and do not change inventory or ownership.</p>
      <ul className="nfc-provision-steps">
        {nfcPilotChecks.map(({ id, title, detail }) => (
          <li key={id}>
            <input id={"nfc-pilot-" + id} type="checkbox" checked={checked.includes(id)}
              onChange={(event) => toggle(id, event.currentTarget.checked)}
              aria-describedby={"nfc-pilot-detail-" + id} />
            <div>
              <label htmlFor={"nfc-pilot-" + id}><strong>{title}</strong></label>
              <p id={"nfc-pilot-detail-" + id}>{detail}</p>
            </div>
          </li>
        ))}
      </ul>
      <p>After these checks: pair an approved local USB reader, configure one sample with managed keys, and verify its secure tap in GP before programming the batch.</p>
      <a className="outline-button" download="gp-nfc-pilot.txt"
        href={"data:text/plain;charset=utf-8," + encodeURIComponent(formatNfcPilotReport(garmentSerial, checked))}>
        Download pilot checklist
      </a>
    </section>
  );
}
