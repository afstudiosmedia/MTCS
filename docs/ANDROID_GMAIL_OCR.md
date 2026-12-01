# MTCS Android Gmail and document intake

This candidate extends the existing 0.1.3 application. Android does not require a Windows app, desktop OAuth client, OCR server, or paid cloud service.

## Google Cloud setup

Use the existing **MTCS** project. Keep Gmail API enabled, the audience **External / Testing**, and the owner's intended Gmail account listed as a test user. Under Google Auth Platform → Data Access, include only `https://www.googleapis.com/auth/gmail.readonly` for this integration.

The Android OAuth client must match:

| Setting | Current identity (signed 0.1.4 and later) |
| --- | --- |
| Package | `com.afstudiosmedia.mtcs` |
| Signing certificate SHA-1 | `28:45:96:35:90:79:78:62:41:02:68:DA:0C:87:27:64:FB:5B:29:0E` |
| Signing certificate SHA-256 | `00252375a8e1f83df348034528cb16c37806107c6ec1c0eea0fe04c0a5c5e3c6` |

The owner authorized this replacement signing identity after the original 0.1.3 private key was lost. Use the existing private recovery backup for subsequent builds. The signed 0.1.4 APK is the update-verification baseline; later builds must match it. These public fingerprints cannot recover a private key.

No client secret, downloaded OAuth JSON, refresh token, web client, or desktop client is needed by this native Android flow. Android must have functioning Google Play services for Gmail authorization. Testing-mode consent may need to be renewed. See [Google's Android authorization documentation](https://developer.android.com/identity/authorization).

## Open a document from another Android app

In Files, Downloads, Gmail, or another app with a document attachment, use **Open with → MTCS** or **Share → MTCS**. PDF, JPEG, and PNG files are supported. MTCS also accepts generic binary attachment MIME types but verifies the actual PDF/image signature; this does not add Word, archive, or arbitrary-file parsing.

If MTCS is locked, unlock it first. The shared-document banner then offers **Import shared documents**. The original streams directly into encrypted private storage. One imported document opens OCR or its existing review; several attachments are staged individually in Document Scanner. Select the client and verify recognized fields before approving any cases. An identical file opens its existing import rather than creating a duplicate. An incoming share does not replace an unsaved form.

**Dismiss shared items** clears pending URI references only. It does not remove existing records, encrypted imports, or originals in the sending app. Pending references survive activity-state restoration; temporary access may expire if the source app removes permission or the receiving task ends. Share the document again if MTCS reports expired access. No broad storage permission or unencrypted temporary document is used.

## Gmail Intake

1. Unlock MTCS and tap **Gmail Intake** on Overview or in **Cases → Scan case**.
2. Tap **Connect another Google account**. Google's account picker and consent UI authorize read-only Gmail access. MTCS checks Gmail's profile endpoint and displays the actual authorized email address.
3. Select the assignment label and the correct MTCS client/account. Save the association. An account can be used with different labels by changing this selection for future imports; the captured association on an already imported document is retained.
4. Tap **Check assignments now**. Review message subjects, senders, plain-text bodies (or locally converted HTML-only bodies), and document attachment names. **Load more messages** continues pagination in groups of 25.
5. Import the selected PDF, JPEG, or PNG. A document is staged privately, recognized offline, and held for review. Importing an attachment never creates an active case by itself.

Connections are independent. Separate MTCS client records should represent separate reporting accounts, even when one law office uses several accounts. An already staged attachment cannot silently change clients. Before any case is approved, the owner can correct a pending document’s client by explicitly checking the reassignment approval in its review; the original client association is retained for audit. Once cases are imported, the document stays bound to that reviewed client. Existing case updates require a matching client and case number.

Message ID, attachment ID or MIME part ID, mailbox identity, and original content SHA-256 provide duplicate checks. An exact document already staged elsewhere is rejected and directs the owner to its existing review. Shared originals requiring several different client assignments need explicit manual handling in this alpha.

**Disconnect locally** drops cached tokens and cancels periodic checks for that account. **Revoke Google authorization** additionally calls Google's revoke API. If revocation cannot reach Google, the UI reports that local disconnection succeeded and online revocation remains outstanding. Retry or remove MTCS in [Google account permissions](https://myaccount.google.com/permissions).

A 401 clears the cached token; the next operation requests authorization again. Permission, rate-limit, oversized-response, network, and consent failures are surfaced. Access tokens are held only in native memory. No Gmail writes, sends, deletions, label modifications, or forwarding endpoints exist in this client.

## Offline Document Scanner

Open **Document Scanner**, select a PDF/image, or capture a camera document. Initial PDF render profiles are Fast (1,600-pixel longest edge), Standard (2,400), and Detailed (3,200). Sparse/low-confidence pages can retry at 3,200. Full-resolution Camera2 JPEG capture stays in memory until encryption; the app does not create an unencrypted camera output file. Camera hardware behavior still requires phone verification.

The Latin text model is bundled in the APK. On Android API 35+, PdfRenderer reads embedded text, per-line bounds, and filled PDF form labels/values when available. Every PDF page is also rendered and read with bundled ML Kit. Embedded text/forms are kept alongside OCR; partial header positions no longer cause filled name/address fields to bypass recognition. Scanned pages/images retain line and word bounds for column-aware label/value matching. EXIF image orientation is applied. New jobs default to 3,200-pixel detail. Sparse, low-confidence or small-text reads receive an additional grayscale/contrast pass; original and differing results remain available. Sparse/failed page recognition tries 90°, 180°, and 270° rotations. This is not general deskew or guaranteed handwriting recognition. The new Android engine path compiled, but its runtime was not verified in this environment.

Page progress is saved after every completed page. Recognition checks cancellation every second and reports a page-specific timeout after three minutes without a completed result. **Pause processing**, a vault lock, or interruption preserves completed pages. Reopen Document Scanner and choose **Resume / retry OCR**. A process killed during initial source download requires selecting/downloading that source again; completed encrypted imports and page checkpoints remain recoverable.

Page classification recognizes common summons/citation/subpoena/writ/civil-warrant/notice headings without a per-county template. The summons can be the first page, follow a cover letter, or occur later; every page is still inspected. Cover correspondence, returns and supporting pleadings have separate roles. Single-assignment identity, service address, court caption and court date prefer identified service instruments, then explicitly labeled same-case untitled continuation pages. A missing field is not filled from a cover attorney, historic pleading or completed return. Assignment/receipt details may still come from the cover. The review identifies primary service pages and warns when no heading was recognized. Alternate candidate dropdowns rank summons values first while retaining other observed choices for explicit review. Different cases or multiple recipients still require resolution. Generic recognition is broader but does not guarantee every court form; unrecognized layouts and poor scans require correction.

The review shows recognized text, original-page previews, confidence when supplied by the engine, uncertain pages, and editable case fields. Confidence is an OCR engine score, not a probability that a legal field is correct. Missing information stays blank. Layout matching separates party columns, associates nearby labels/values, reads filled form labels, and keeps source-page hints. Conflicting values require review. An address-state cell is not used as court jurisdiction.

**Single assignment / update** is the default when there is at most one assignment case number. A primary summons takes precedence over related older filing suffixes in supporting papers; two separately numbered service instruments remain separate. NOTICE TO service blocks populate the person to serve and address, while printed caption names are kept separately for affidavits. Case references remain visible for review. Unambiguous values from included pages are combined into the first included page’s fields. Different party values remain unresolved rather than being guessed. Excluded pages are not linked to a single case. In batch mode, agreed fields on a back page are carried into the case instead of being dropped.

Older text-only PDF scans that still lack name/address suggestions automatically request one full re-scan when reopened, unless those fields have tracked manual edits. For an existing failing scan, use **Re-scan original at higher detail**. This reruns recognition from the encrypted original at 3,200-pixel PDF detail, keeps tracked manual corrections and refreshes automatic suggestions (legacy reviews without edit tracking retain existing values). Deliberately cleared fields are preserved on reopening/re-scanning; explicitly choosing **Fill missing fields from OCR** can refill empty fields. Re-scanning does not automatically overwrite an existing case. Choose its **Update existing case** action and save the reviewed assignment to apply new nonempty fields while preserving attempts and avoiding duplicate source-document links.

To assign a readable value manually without retyping it, choose a target in **Use highlighted text in**, highlight the value in that page’s recognized text, then choose **Use highlighted text**. In single-assignment mode it fills the combined assignment fields on the first included page. It never creates or saves a case by itself.

## Attempts and address entry

New attempts display their linked case, client, intended recipient, court, and documents. Recipient and address start with the case information and stay editable; date/time starts at the current local time. Choose the attempt result explicitly. Personal service, Sub service, Posting, Certified mail, and Other service method are available. Choosing a service method sets the result to Served for review. A non-served result clears the service method; No answer does not store the copied case target as a contacted person.

Sub service clears the copied target from the actual recipient field and requires the substitute's name and relationship/capacity. The intended recipient remains separate. Methods and relationship details flow into attempt history and affidavit/return details. Validation keeps the form open; existing attempts are unchanged.

Typing in case, attempt, or scanned-review address fields suggests saved case/attempt addresses offline. On Android, a debounced lookup also asks the device's Geocoder for matching addresses after at least five characters. Selecting a suggestion fills the field, while manual entry and edits remain available. Online lookup sends only the typed address query to the installed device provider; no other case name, client, document, or vault content is submitted. It requires no Places API key, billing setup, GPS permission, or changes to Gmail OAuth. Availability and matches depend on the device/provider; an eight-second timeout or failure retains offline suggestions/manual entry. Lookup is gated by the unlocked vault; stale responses and responses from prior locked sessions are discarded. Queries/results are not logged or saved automatically. See [Android Geocoder documentation](https://developer.android.com/reference/android/location/Geocoder).

## Field corrections, record changes and cleanup

Field matching reconstructs full lines inside column/label boundaries, including wrapped names and address continuations. Embedded PDF service/caption text takes precedence over OCR spelling substitutions. Every document review field is eligible, including case number, assignment/court/deadline dates, document type, received-by/for, optional different caption respondent and page side. Fields with source-backed alternatives have a dropdown showing the candidate and read source; choosing one fills the editable value and records its evidence. Single-assignment choices use included packet pages; batch choices stay within a matching case. The review and case editor use one **Recipient / respondent** field; a different caption respondent remains optional, and older differing names remain available rather than being lost.

In review, select **Field to read again** and **Read field at higher detail** to open an original-page region selector. Confirm the page and highlight, or use **Select area on image** and drag across the field. Percent edge controls are also available. Unknown locations require selection; they never silently reuse the page header. Choose **Read selected area** to run original, contrast-enhanced and local-threshold reads. Inspect the enlarged crop, choose an observed read from its dropdown or edit the text, then choose **Use corrected field text**. Date reads must contain one valid date before they can be applied. Saved selections survive reopening and combined-page review. Changing the page clears its old selection, and late replies cannot replace a different field. Changes still require reviewed saving.

Case history includes **Edit attempt** and **Delete attempt**. A correction resets portal reporting, reopens a finalized return when necessary, recalculates case status and marks saved service drafts outdated. Old snapshots stay viewable; generate a current draft before printing. Saved draft revisions can also be deleted.

Blank affidavit data fields and labels are omitted automatically in preview/print/PDF. Signature/notary signing areas are retained when selected.

Imported documents can be deleted from Document Scanner or their original-document view. Confirming deletion removes that import's original/review and its case links; case/attempt records remain. Shared originals are retained if another import still references them. Gmail/Files originals are unaffected. A failed deletion remains in the encrypted pending-deletion list with a retry action. Pause active processing before deletion.

## Detainer batch review

Enter the expected count from the assignment. Each proposed detainer needs exactly one front and one back with the same reviewed case number. Page order alone never creates a pair. Missing sides, repeated scans, duplicate sides, unknown/cover pages, conflicting caption/date fields, out-of-order sides, and count differences are displayed.

Correct page case numbers/sides and fields; explicitly exclude cover sheets, unrelated sheets, and duplicate scans. Recheck page matches. Select the correct client and verify the original. Approve individual validated cases while other exceptions remain, or approve the batch after all exceptions are resolved. Out-of-order matching sides may be approved individually after review. Corrections can be saved for later. Partial approvals remain visible as pending work, and already imported case numbers are disabled on subsequent review.

Original PDFs remain immutable. Cases link their exact original page numbers. **Original document / print packet** displays linked pages and opens Android's print/save-to-PDF dialog for individual packets of up to 10 pages. PDF packets are rasterized print copies; the encrypted source retains its original bytes. Image documents are rendered to printable PDF pages through the same adapter.

## Encryption and capacity

Case metadata retains the existing passphrase-protected AES-GCM/PBKDF2 vault and existing biometric shortcut. A random document key is stored inside that encrypted vault. Originals and OCR job records use authenticated 256 KiB encrypted chunks in private app storage, in a namespace derived from the key. Page rendering reads encrypted chunks through a proxy file descriptor, with no plaintext temporary PDF.

Native limits are 512 MiB per source and 2,000 PDF pages; processing is sequential with bounded rendered bitmap size. OCR metadata is bounded at 8 MiB per job, and a page's text is bounded at 120,000 characters. These are explicit resource limits; a failure preserves the prior checkpoint. The old Windows import limits remain separate. The existing 25 MiB case metadata limit remains because originals now live outside that envelope.

Android **Export encrypted backup** creates a ZIP containing the encrypted vault and encrypted document files, streamed through the document picker. The document archive limit is 4 GiB; private storage availability is also checked. No plaintext legal documents are placed inside the ZIP. The passphrase-protected vault carries the document key so a complete backup is portable to another installation. Existing JSON-only backups remain readable; they do not include native document files.

Restore stages encrypted files privately and verifies the vault passphrase before replacing the case database. Document restoration adds missing encrypted files and preserves newer local copies with the same IDs. If document finalization fails, MTCS reports the failure and the same archive can be retried. A process killed between vault replacement and document finalization may require restoring that archive again; this alpha does not claim a single atomic transaction across WebView storage and the native document directory. Export a complete backup before replacing your current vault.

## Reminders and background checks

Optional Gmail checks use Android JobScheduler, a minimum interval of 15 minutes, network constraints, and encrypted Keystore-protected account/label settings. Only label metadata is checked while the vault is locked. A generic notification directs the owner to unlock and review mail. The first check may notify about existing mail. No mailbox data is downloaded into cases in the background. Android can defer execution; this is not continuous or push monitoring.

**More → Configure work reminders** independently enables unreviewed-document, upcoming-court, service-deadline, unreported-attempt, and incomplete-return reminders. Choose a local reminder hour. These generic reminders repeat while enabled and are recalculated when the vault is open or records change. Android notification permission and system scheduling settings apply. Background account checks stop on local disconnect. No confidential case details appear in lock-screen notification content.

## Build and signing

Use JDK 17, Android SDK 35, and the committed Gradle wrapper. The old standalone javac/aapt build cannot package the new SDK dependencies and is replaced by Gradle.

Set private environment variables `MTCS_KEYSTORE`, `MTCS_KEY_ALIAS` (default `mtcs-release`), and `MTCS_SIGNING_PASSWORD`, then run:

```sh
./gradlew :app:assembleRelease :app:testReleaseUnitTest
```

On Windows use `gradlew.bat`, or the updated `tools/build-android.ps1`. Keep all signing material outside the public repository. Compare the produced certificate against the existing release certificate above before installing. `tools/verify-update.py` checks the package, version code, signature, and SHA-256 using Android SDK tools and a known prior APK. A debug-signed build is strictly for a disposable test emulator and cannot update the owner's installation.

Without the original signing key, Gradle produces `app-release-unsigned.apk`. It is a compiled candidate, not an installable update. Do not uninstall or reset the installed application to work around a signing mismatch.

## Validation commands

```sh
MTCS_PYTHON=python3 npm test
node tests/browser-check.mjs
node tests/native-browser-check.mjs
./gradlew :app:testReleaseUnitTest :app:lintRelease :app:assembleRelease
python3 tools/generate-test-scan.py
python3 tools/generate-layout-fixtures.py
./gradlew :app:connectedDebugAndroidTest
```

The layout fixtures are fictional and generated locally. `tools/read-layout-fixtures.py --output-dir <scratch-directory>` plus `node tests/check-layout-fixture-results.mjs <scratch-directory>` exercise the layout parser with actual fixture PDFs and host Tesseract/PyMuPDF output. Those host tests do not validate Android ML Kit or PdfRenderer. Android `LayoutOcrTest` tests require a disposable API 35+ emulator with networking disabled; do not replace an owner installation with a debug test APK. The legacy 100-page workflow is separate from these targeted layout checks.

The optional browser checks use Playwright and Chromium. Set `MTCS_CHROME` to the executable when needed. The native bridge browser test explicitly simulates Gmail and OCR responses. The Android instrumentation test uses bundled ML Kit and a raster-only fictional 100-page fixture, pauses after two pages, reopens encrypted state, and resumes. It needs a working Android emulator or test device; preparing or compiling it does not mean it passed. Real Gmail consent, the business mailbox, camera, physical-device biometrics, and update-in-place data preservation require device checks and are reported separately.

Generated universal affidavits no longer include the “DRAFT FOR REVIEW AND SIGNATURE” banner in the displayed or printed document. Saved revision controls and stale-attempt safeguards remain in the application.
