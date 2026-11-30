# MTCS 0.1.11-alpha — field re-read region selection

## Reproduced defects and correction

The prior re-read action used `[0,0,1000,450]` whenever field evidence lacked a box. That made unrelated fields OCR the same page header. Combined service names/addresses could also share one broad evidence box. Applying/restoring corrections lost geometry, and late replies were guarded by vault session but not by the selected field. The older integration stub always returned one address, so it did not test whether different fields requested different regions.

- A new field-region resolver isolates the selected value using text/word positions, field context and source page. Word bounds take priority; substring estimates have a visible margin. Name/address pieces on one line can resolve to distinct areas. Unknown or ambiguous positions no longer use a shared fallback rectangle.
- **Read field at higher detail** now opens an original-page preview and highlighted selection before any OCR request. Select the correct source page and use **Select area on image** to drag a rectangle, or adjust the edges in percentages. The page fits within the viewport for mouse/touch selection. **Read selected area** stays disabled until there is a valid region.
- **Read selected area** reads that page/region and shows the field label, crop and editable text. Applying a result changes only that target field. Per-editor generation checks reject late preview/OCR responses after a field, page or selection changes.
- Explicit selections persist in saved review evidence and survive corrections, reopening and combining a single assignment's pages, even if the field value itself was unchanged. A source-page change clears the old selection instead of reusing it on a different page.
- Rotated OCR boxes map back to the original preview frame. Native PDF/image re-reading crops in that original frame first, then rotates the crop for OCR. PDF regions continue to render directly at high detail with bounded bitmap size.

## Signed artifact

| Item | Verified value |
| --- | --- |
| APK | MTCS-0.1.11-alpha.apk |
| Version / versionCode | 0.1.11-alpha / 12 |
| Package | com.afstudiosmedia.mtcs |
| APK bytes | 45,896,064 |
| APK SHA-256 | 7d8f05e9779231627c300745d58c2680f8e1865660ce436d7918f25e6e534b02 |
| Certificate SHA-256 | 00252375a8e1f83df348034528cb16c37806107c6ec1c0eea0fe04c0a5c5e3c6 |
| Certificate SHA-1 | 28:45:96:35:90:79:78:62:41:02:68:DA:0C:87:27:64:FB:5B:29:0E |

The existing signing key was reused. Package/certificate/version checks passed against signed 0.1.10, and 16 KiB ZIP alignment passed. All 25 web assets match source byte-for-byte; no test or owner PDF is packaged. Gmail OAuth identity is unchanged.

## Completed validation

- **104 Node/data tests passed**, no failures/skips. Eight new region tests cover distinct county/recipient/plaintiff/address regions, unknown/shared-position rejection, precise word matching, narrow house-number inclusion, bounds/tap validation, rotation, saved edits and combined-row selection preservation.
- **12 Java unit tests passed**, no failures/errors/skips. Release assembly and lint passed: zero errors/fatal issues, 15 warnings. Android instrumentation compiled, including a new test comparing genuinely different plaintiff, recipient and address crop contents. **Instrumentation was not run.**
- Browser integration now uses field-aware replies and asserts four distinct native request boxes, explicit selection before reading missing-position fields, correct original source pages, applying only the chosen field, and late-result rejection. It exercises a real browser touch drag at a 390×844 viewport, saved selection reopening, and clearing a selection when its source page changes. These tests simulate the native bridge; the OCR reply is not Android execution.
- Using the supplied PDF, the shared resolver produced four distinct original-page regions. Host PyMuPDF cropped those regions and Tesseract output contained the expected county, recipient, plaintiff and complete address content. This validates actual source-region placement with host tooling, not Android PdfRenderer/ML Kit runtime. The sample legitimately names the same person as plaintiff and service recipient; their source locations still differ.
- Existing browser attempt editing/deletion, stale-draft handling, blank affidavit fields, address suggestions, import/update, lock gating and old-scan refresh checks passed. The simulated 100-page/50-case workflow, document deletion with injected failure/retry, browser encrypted persistence/restore/printing and offline reload passed.

The earlier emulator did not boot. No physical-device/native OCR runtime pass is claimed here. Character estimates may need adjustment; blurred originals or OCR spelling errors still need review. The original and extracted source case data stay outside the public repository. No real case, attempt or source document was changed/deleted in validation.

## Updated owner flow

Install over 0.1.10. In review choose the field, then **Read field at higher detail**. Check the page and highlighted area. If no area is shown, choose **Select area on image** and drag over that field. Choose **Read selected area**, review/correct its text, then **Use corrected field text**. Save the reviewed assignment or explicit existing-case update as usual.
