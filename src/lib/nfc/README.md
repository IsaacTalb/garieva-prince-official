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
