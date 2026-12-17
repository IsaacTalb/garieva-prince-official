# NFC identity boundary

The public passport resolves a physical item by its public ID. A public ID,
serial number, chip UID, or static URL is not proof of authenticity or ownership.

The verification route accepts a bounded opaque SDM payload and delegates
verification to a server-side adapter. The current adapter is intentionally
pending and returns `UNVERIFIED`; it does not claim that a tag is authentic.
Only a future implementation that validates NTAG 424 DNA SDM/CMAC data with
managed keys may return `VERIFIED`. AES keys must never be stored in D1, source
control, browser code, or API responses.

After cryptographic validation, the verification service records the extracted
key version and tap counter. A unique database constraint rejects a replayed
counter for the same item and key version. The raw SDM payload is not persisted.

The admin provisioning workflow at `/admin/nfc/provision` supports item
selection and displays the reader connection boundary and required QA steps.
Its adapter explicitly reports that no reader is connected; it does not read or
write tags, change inventory status, or claim provisioning succeeded. Physical
reader integration, managed key service integration, tag provisioning, and
hardware QA remain pending. Public ownership details are returned only for
users who opt in to both public profiles and public wardrobe visibility.

Ownership claims require an authenticated account, an active pepper-hashed
one-time code, a linked non-retired provisioned tag, an approved original
order/payment allocated to that exact item, and no existing ownership history.
Code consumption, ownership creation, item status update, and the audit event
run in one D1 batch (or one local SQLite transaction). A partial unique index
permits only one current owner; a replay or concurrent claim cannot create a
second owner. `/api/admin/ownership-claims` issues the code by email only for
an administrator-selected approved order/item allocation. This database
association is not cryptographic proof that a physical tag was tapped; the
SDM verification boundary remains explicitly `UNVERIFIED` until hardware and
managed-key verification are integrated.

## Phase 10 hardware handoff

The website selects garments and presents inventory and a checklist. A future
local provisioning utility must use the approved PC/SC or vendor SDK to operate
the USB reader. Browser NFC is not a hardware provisioning dependency.

Before writing a hardware adapter, confirm the reader make/model and USB
connection, operating system and driver, supported API/SDK, exact NTAG 424 DNA
tag SKU, approved SDM/security profile, managed key access policy, and known
test tags plus a pre-install/post-install QA procedure. Keep the adapter
disconnected until hardware verification is possible. A UID or tag URL
establishes an association only.

The eventual flow must verify the expected chip, read its UID, associate the
selected garment, apply the approved profile through managed keys, then verify
the result and record pre-install and post-install QA. Keep key material out
of the website, D1, source, logs, and plaintext configuration.

## Operator pilot for molded rubber badges

Open `/admin/nfc/provision` to check loose and sewn samples and download a local
operator checklist. The checks are not persisted and do not change item or
ownership state. Do not depend on a phone scan to confirm the chip model, its
write permissions or its authenticity. Confirm the SKU and writable state
with the supplier. Never cut open the rubber to expose an antenna.

Once the approved reader and managed-key integration are available, configure
one disposable sample and confirm that a real tap on iPhone and Android opens
the correct passport and passes server-side authenticity verification. Also
confirm a repeated proof is rejected and ordinary link visits remain
unverified. Verify the separate purchase-to-owner-code flow with test data
before attempting any production batch. Do not save keys, claim codes, or
signed tap payloads in pilot notes.

## Registering garment identities

At `/admin/nfc`, administrators can select one catalog product/variant and
register up to 25 physical serials at once. Serials are trimmed, normalized
to uppercase and must be unique across the catalog. A duplicate or
unavailable variant rejects the whole batch. Each successful registration
adds an activity entry and creates a random public ID in manufacturing state.

This does not create `nfc_tags`, establish an ownership claim, allocate a
garment to an order, change sellable inventory, or verify a real chip.
Use the provisioning checklist to prepare a registered item for a separate
authorized hardware workflow.

## H · Workstation contract (not connected)

There is **no approved reader or production write path**. No operator should
use an ordinary URL writer or a public browser form to personalize a badge.

| Required approval before integration | Current evidence |
| --- | --- |
| Reader model, firmware, connection and tested OS/driver versions | Unknown. Obtain the client's actual workstation specification. |
| Supported SDK and license | Unknown. Require vendor confirmation of NTAG 424 DNA authenticated programming and read-back, not just NDEF/UID support. |
| Supplier SKU, lot and personalization/lock state | Rubber NTAG 424 DNA badges are planned. Confirm exact SKU, writable settings and custody handoff with the supplier. |
| Signed-off profile ID/version and key custodian | Not supplied. Name the authorized custodian and review managed key access, rotation, revocation and recovery out of band. |
| QA samples | Require explicit authorization for one loose and one sewn same-lot sample before any physical write. |

The inventory selector shows serial, product, color, size and catalog ID
(variant ID or base product ID; no separate SKU column exists). A manufacturing
identity is not a tag binding. The checklist download is **not** an audit log.

`workstation.ts` specifies the pilot contract. Only the simulator in
`tests/nfc-workstation.test.ts` implements it. No production endpoint invokes
it. The utility must authenticate the workstation **and** the authorized
operator. Inspect one badge and cross-check the whole selection; confirm that
exact pairing, read again, then atomically recheck both identities and reserve
them in `testing` before attempting a write. Enforce the expected chip and
single-use attempt at the reader itself. A durable reservation and journal
are prerequisites, not provided by the test double. Record actor, time,
attempt, item and fixed outcome code only. Never journal hardware diagnostics,
raw UIDs, proofs, keys or Owner Codes.

On interruption, mismatch, missing journal acknowledgement or an existing
reservation, quarantine the sample. Reconcile the attempt ID and physical
read-back with the custodian. Do not clear or retry automatically. A matching
read-back only reaches **awaiting QA**, not an inventory update. A separately
approved process must record pre/post-install QA before any release.

## I · Phone tap and verification gates

**Approved NTAG 424 DNA SDM profile: none supplied. Production verification
remains disabled.** No vendor vectors or production key access have been
provided. Before enabling a verifier, the custodian must approve the exact
tag variant, NDEF template and encoding, cryptographic fields and byte ranges,
counter policy, key-version mapping and rotation rules, independent positive
and negative vectors, and a reviewed implementation compatible with Workers.
Do not invent offsets, derive keys in a browser, or treat the synthetic test
adapter as a cryptographic implementation.

- **Today:** a phone opens the URL encoded on the badge by a normal GET.
  A plain `/piece/{publicId}` displays the registration, not a verified tap;
  a retired record displays RETIRED without a claim link or owner panel.
  GET `/nfc/verify` is isolated from the app and always says UNVERIFIED.
  No real badge URL has been confirmed and no browser bridge is enabled.
  A private, no-store JSON POST to `/nfc/verify` accepts only
  `{ publicId, sdmPayload }` (opaque input, 16 KiB request limit). Even for
  a valid registration it uses `pendingNfcSdmVerifier`. It returns only a
  fixed state/message or an equivalent plain HTML verdict, never an owner,
  UID, serial, key version, raw proof or exception.
- **After approval:** validate a fragment-only tap design against the exact
  profile and both phone platforms. The dedicated landing page must strip
  the fragment from history immediately, then send only the approved fields
  once by same-origin POST without cookies or referrer. Never encode a proof
  in a query or path: URL data can reach edge logs before the application.
  Confirm body logging, traces, third-party scripts, analytics, session replay,
  cache and service-worker capture are off at every layer. If those guarantees
  or the fragment transport cannot be validated, do not enable the flow.
- **Decision:** the reviewed adapter must authenticate and independently
  resolve the expected garment, badge identity and key version. The server
  rechecks them and records only a strictly increasing counter for the
  same item/version in one conditional D1 insert. A prior receipt is not
  transferable to a later page visit. A payment, profile, Owner Code,
  matching UID or serial, shared link or screenshot is never a valid proof.
- **Physical acceptance:** with explicit permission, test one loose badge and
  one sewn badge using fresh iPhone and Android taps on each. Confirm correct
  garment and fresh verification, then rehearse replay, tampering, wrong
  garment/version, disconnected reader and retired tag rejection. Confirm
  that a saved link alone cannot verify. Inspect redacted audit events, no
  proof leakage and only one accepted event per counter. Record sample IDs,
  operator, date, platform and pass/fail in the controlled QA journal.
  No batch until both samples pass and the custodian signs off. If a gate
  fails, halt writes, keep the pending verifier and quarantine affected items;
  never roll back counter history to make a repeated tap pass.
