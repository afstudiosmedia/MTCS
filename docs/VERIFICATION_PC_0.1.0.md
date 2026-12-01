# MTCS PC Client 0.1.0 alpha verification

## Delivered behavior

- Portable Windows x64 launchers with the official Node.js 24.23.0 runtime; no separate runtime installation.
- Single owner login with a salted scrypt password verifier, session expiry, sign-out, login throttling and CSRF/origin checks.
- Loopback-only HTTP server and an optional Tailscale HTTPS connection on port 8443. Setup refuses to overwrite another service or public Funnel mapping.
- A browser-encrypted shared vault on the PC, serialized atomic writes, previous encrypted version retention and conflict rejection.
- JSON and standard Android complete-backup ZIP metadata import. Native Android attachment bytes are not imported or presented as available on the PC.
- Existing case tracking, screenshot attempt results/note presets, manual reporting, affidavits, PDF output and encrypted vault backup.
- Optional startup helper for the current Windows user's sign-in.

## Checks completed

- Node suite: 163 tests; 160 passed, 3 pre-existing optional PDF-engine checks skipped, zero failures.
- Real loopback HTTP listener: initial session endpoint returned 200 and correctly reported unconfigured owner state.
- Two-browser workflow: initial local setup, Android-style ZIP restore, separate private-origin phone login, shared encrypted attempt edits, PC lock/unlock refresh, affidavit/PDF generation, conflicting edit rejection, disconnected-save rejection, mobile layout and sign-out.
- The phone browser test uses an HTTPS-origin proxy simulation that forwards requests to the real Node HTTP listener; it does not establish a live Tailscale session or test real TLS certificates.
- Existing browser workflow: offline browser vault persistence, backup restore, mobile controls, service returns, affidavits and PDF printing passed.
- Windows `node.exe`: official release SHA-256 matched `1a86b01b32f129527aaf4226c334a8f75a0d318fd021c9f05112f3b8bac08c25`; Windows x64 PE format verified.
- Portable ZIP: file checksums, archive integrity, launcher paths and exclusion of private records/signing materials checked by the packager.

## Remaining hardware checks

The Windows launchers and actual Tailscale setup must be exercised on the owner's Windows PC and Android phone. This environment runs Linux. No claim of Windows runtime execution, physical-device installation or successful pairing on the owner's network is made.

Native Android app-to-PC synchronization, native document-attachment viewing, desktop Gmail/OCR intake, automatic multi-device refresh and a native Windows tray/installer are outside this first PC client. Android functionality remains independent.
