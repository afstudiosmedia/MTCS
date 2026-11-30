# MTCS Process Service Management

MTCS 0.1.3 alpha manages assignments, client accounts, detainer batches, attempts, reporting, and draft service documents in a passphrase-encrypted local vault.

## Android

The Android app works offline. Create a vault or restore an encrypted MTCS backup. Settings exports and restores encrypted backups through Android's document picker. Android displays original PDFs and linked case pages from a vault transferred from Windows.

Android SDK 35 and JDK 17 are used for builds. The Android Studio project is maintained. On Windows, the standalone SDK build is also available:

```powershell
./tools/build-android.ps1 -Sdk $sdk -Keystore $existingMtcsKeystore -Output build/MTCS-0.1.3-alpha.apk
```

Supply the existing MTCS signing password through `MTCS_SIGNING_PASSWORD`. Keep signing material private and retain it for Android updates. The standalone build verifies alignment, the signing certificate, APK metadata, and the file hash.

## Windows companion

Run `node tools/server.mjs` with Node.js 20.11 or newer. Open [the local Windows companion](http://127.0.0.1:4173/) in Edge or Chrome. Use this same address and browser profile on subsequent launches to reopen the same vault. Android remains independent of this process.

Install Python 3 and the packages below to use local PDF processing. Set `MTCS_PYTHON` to the interpreter path when it is different from the default `python`.

```powershell
python -m pip install pypdf pypdfium2 Pillow
```

For scanned pages without embedded text, set `MTCS_TESSERACT` to a local Tesseract executable with English language data. Pages without recognized text remain available for manual review. Review case numbers, front and back, suggested recipient and address, and exceptions before creating cases. Original files stay byte-identical. For a case packet, open the linked pages in the browser PDF viewer and print from there.

The current import limit is 200 pages and 15 MiB per PDF. The complete encrypted backup, including attached originals, is limited to 25 MiB. If a save would exceed it, MTCS keeps the previous vault.

### Optional Gmail staging

Create Google OAuth desktop app credentials and enable the Gmail API in your own Google project. Configure the following values in the local Windows environment before starting the companion.

| Variable | Value |
| --- | --- |
| MTCS_GMAIL_CLIENT_ID | Desktop OAuth client ID |
| MTCS_GMAIL_CLIENT_SECRET | Desktop OAuth client secret |
| MTCS_GMAIL_ACCOUNT | Exact authorized business Gmail address |
| MTCS_GMAIL_LABEL_ID | Gmail label ID for assignment intake |

In a batch, choose **Gmail intake** and authorize the business account in Google. Use **Check connection**, scan the configured label, then choose a PDF to stage. The app requests read-only access, validates the Gmail account, and keeps the access token in memory. The scan covers up to 25 matching messages from the preceding 30 days and provides no background polling. A reviewed batch records the Gmail message and attachment IDs and the original PDF's SHA-256. Client account selection comes from the batch you choose.

## Field workflows

On Android 11 or later with an enrolled strong biometric, unlock with your vault passphrase once and choose **More → Enable biometric unlock**. Android Keystore protects the biometric shortcut. Keep the passphrase for backups, recovery, and when biometric enrollment changes.

Choose **Cases → Scan case** to read labeled fields into an editable assignment. Android can read selectable PDF text on Android 15 or later and can accept pasted email or case text. Windows accepts PDFs, saved plain-text emails, and JPEG/PNG images when local Tesseract OCR is configured. **Scan Gmail assignment label** on Windows fills from email text or PDF attachments in the authorized Gmail label. Verify the suggestions and select the client before saving.

A client record identifies a reporting account. Use a separate record for each ServeManager and PST account. Record attempts offline, then mark each attempt entered and confirm it when you have reported it. Return submission and case closure are separate. Existing cases closed through the earlier return status retain their closed state.

To prepare a return draft, select an attempt and verify the facts you enter. Draft revisions and their recorded attempt snapshots stay in the encrypted vault. Use the operating system's print dialog to print or save a draft as PDF. Court-approved forms, jurisdiction-specific requirements, and submission are outside the current draft workflow.

Set your name, address, and optional business details under **More → Process server details**. **Generate affidavit** uses the case caption, service facts, and signature and notary sections of the universal template. Review the selected attempt, verify the editable facts, and save the draft. **Print or save PDF** opens the system print dialog. Signing and notarization take place separately.

## Validation

```powershell
node --test tests/*.test.mjs
node tests/browser-check.mjs
```

Set `MTCS_PYTHON` for the two PDF fixture tests. The optional browser check requires Playwright with Chromium. Set `MTCS_PLAYWRIGHT` and `MTCS_CHROME` to use existing installations. All fixtures are fictional.

## Cross-device transfer

Export an encrypted backup and restore it on the other device after confirming replacement. Backups do not merge. A future sync design would pair devices with a verified code, establish device-bound keys, and transfer authenticated encrypted revisions. Cases and attachments would use stable IDs and revision information so concurrent edits can be reviewed before applying them. Receivers would stage and verify each change, then commit it and acknowledge receipt so interrupted transfers can be retried. Sync remains unimplemented.

Keep legal records, client data, PDFs, credentials, signing keys, and backups out of source control. See SECURITY.md.
