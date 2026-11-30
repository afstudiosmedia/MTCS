# MTCS 0.1.9-alpha — OCR recovery, attempt defaults and address suggestions

## Resulting behavior

The reported missing name/address fields can occur when a PDF supplies some header positions but omits positions for its filled service block. The former native shortcut skipped image OCR on such pages, and the parser's text fallback required all positions to be absent. A replay of the supplied packet with partial positions reproduced the failure: numbered service instructions also created a false name/address candidate.

- Every PDF page now receives rendered, bundled ML Kit OCR, alongside any available embedded PDF text/form fields. Embedded headers cannot suppress reading the filled service line. This can take longer than the old text-only shortcut.
- The shared parser rejoins aligned PDF word fragments while keeping column gaps apart. Strong, unambiguous service text can recover name/address fields when only some geometry is present. Duplicate embedded/OCR copies are deduplicated. Numbered instructional prose is rejected as a name/address candidate. Caption names remain separate.
- Reopening an older `pdf-text` job with missing service fields requests a full re-scan automatically, unless tracked manual name/address edits exist. Newly scanned PDF pages use `ocr+pdf-text` (or `ocr` where PDF text is unavailable), preventing repeated refreshes. Existing cases are still updated only through explicit reviewed saving.
- New attempts show case/client/target/court/document information and prefill the intended recipient and address. Both are editable. The result must be chosen explicitly. Service methods include Personal service, Sub service, Posting, Certified mail and Other service method; choosing a method sets Served for owner review.
- Sub service clears the copied recipient and requires the substitute's actual name and relationship/capacity. Intended recipient and actual substitute are stored separately. No answer does not store the copied target as someone contacted. Method, recipient and address appear in attempt history and carry into affidavit/return details. Validation retains the entered form.
- Case, attempt and scanned-review address fields offer saved case/attempt addresses offline. Android additionally uses a debounced device Geocoder lookup, with a bounded query, at most five provider results and an eight-second timeout. Selecting a suggestion fills the field; typing remains available. Old results cannot overwrite a newer query or edit. Save/Cancel clicks retain stable layout while dismissing the suggestion panel.
- Geocoder lookup is vault-gated and uses only the current address query; no other case/document/vault content is sent. No new Places key, billing configuration, GPS permission or Gmail OAuth change is required. Provider failure retains offline suggestions and manual entry. Provider availability is not guaranteed. Queries/results are not persisted automatically. Implementation reference: [Android Geocoder](https://developer.android.com/reference/android/location/Geocoder).

## Artifact and signing

| Item | Verified value |
| --- | --- |
| APK | MTCS-0.1.9-alpha.apk |
| Version / versionCode | 0.1.9-alpha / 10 |
| Package | com.afstudiosmedia.mtcs |
| APK bytes | 45,888,987 |
| APK SHA-256 | 37b05a4268393065d9dce780257a540a17377e145619415c548ff2dbb02de98f |
| Certificate SHA-256 | 00252375a8e1f83df348034528cb16c37806107c6ec1c0eea0fe04c0a5c5e3c6 |
| Certificate SHA-1 | 28:45:96:35:90:79:78:62:41:02:68:DA:0C:87:27:64:FB:5B:29:0E |

Signature/package/increasing versionCode checks passed against signed 0.1.8. The existing private signing key was reused. Sixteen KiB ZIP alignment passed. All 23 packaged web assets match source; no fixture or source PDF is packaged.

## Completed checks and limits

- **89 Node/data tests passed**, no failures/skips. New regression coverage includes partial PDF geometry, duplicate evidence, fragmented words, stacked service blocks, numbered instruction rejection, automatic old-scan refresh conditions, case-derived attempt defaults, substitute identity/relationship, unsuccessful-result handling and offline address suggestions.
- **12 Java unit tests passed**, no failures/errors/skips. This includes bounded address query and formatting tests. Release assembly/lint succeeded: **zero errors/fatal issues, 15 warnings**. Updated native OCR instrumentation sources compiled.
- The supplied seven-page packet passed shared-parser checks with complete and deliberately partial PDF geometry. Its rasterized summons host OCR output and combined embedded/OCR evidence also produced the expected recipient, full address, primary case number and separate caption defendant. Actual source case details and local outputs are excluded from the public repository.
- Existing fictional raster, vector and filled PDF host fixture checks passed. These use Tesseract/PyMuPDF and do not execute Android ML Kit/PdfRenderer.
- Simulated native-browser integration passed import/review/save and explicit update flows, partially positioned service-field recovery, one-time refresh of an old missing-field scan, case-prefilled attempts, personal/sub service and affidavit defaults, online suggestion selection, stale-result rejection, editable completed addresses, and lock gating. Network provider responses are mocked in this test.
- The browser encrypted persistence/restore, offline saved-address selection, manual return, generated affidavit, mobile layout, server-profile Save button and PDF printing checks passed. The simulated 100-page/50-case detainer workflow passed. Offline app reload/parser import passed with the new modules cached.

Actual Android ML Kit/PdfRenderer execution and live device Geocoder matches remain unverified here. The earlier local software emulator failed to boot; instrumentation compilation is not a native runtime pass. Real camera quality, Google mailbox authorization and installation over the owner's live vault were not tested. No existing case/attempt data is rewritten automatically, and provider suggestions still require owner review.

## Device check

Install over 0.1.8. Reopen the supplied scan; old text-only scans still missing service fields will refresh automatically. Re-scan original at higher detail remains available for other old jobs. Verify the client, service target/address, caption and case number before reviewed saving. For an existing matching case, use Update existing case.

Open a case and choose Record attempt. Verify prefilled target/address, choose Personal service or Sub service, and confirm the outcome and actual recipient before saving. In any address input, type part of a street and select a saved or online suggestion; add city/state when the provider needs more context. Manual input always remains available.
