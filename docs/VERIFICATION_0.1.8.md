# MTCS 0.1.8-alpha — service-recipient and packet corrections

## Problem and resulting behavior

A supplied seven-page packet exposed a concrete failure: its summons names the person to serve in a NOTICE TO block, while the caption names a different defendant. The supporting petition cites an earlier filing suffix. The old parser missed the service block and summons case number, selected a petition heading as a name, and combined inconsistent court/document fields.

- Positioned NOTICE TO and combined name/address fields now identify the service recipient, complete address, and To be served upon separately from caption plaintiff/defendant. Matching supports a centered parenthetical label below a filled line, joined notice/value lines, stacked address lines, and unambiguous text-only saved scans. Neighboring OCR header cells are separated before recognizing a summons title.
- Court Case Number is recognized in positioned and text-only output. A primary summons establishes the assignment case number; supporting references to another suffix in the same structured case family stay visible as references. Two separately numbered service instruments and unrelated cases remain separate and cannot silently save as one assignment.
- The first included review page uses primary service-instrument fields before supporting-paper guesses. Names containing caption-versus text or petition/complaint headings are rejected. Missing dates remain unknown.
- Case review, saved case details/editing, and universal affidavit defaults preserve the caption defendant separately from the person to serve. Existing records without caption metadata retain their previous fallback behavior.
- Reopening/re-scanning refreshes automatic suggestions while keeping tracked manual corrections, including deliberate blanks. Legacy reviews without edit tracking conservatively retain existing values. Previously misclassified one-case summons reviews can return to single-assignment mode. Existing-case updates remain explicit and preserve attempt history.
- The new packet-context module is included in the offline cache and release assets.

## Verified artifact

| Item | Result |
| --- | --- |
| APK | MTCS-0.1.8-alpha.apk |
| Version / code | 0.1.8-alpha / 9 |
| Package | com.afstudiosmedia.mtcs |
| APK SHA-256 | 97725065650c283fa6c60f7e95afabbaed377cbcedb2e3efd08af78d2ef311ee |
| Certificate SHA-256 | 00252375a8e1f83df348034528cb16c37806107c6ec1c0eea0fe04c0a5c5e3c6 |
| Certificate SHA-1 | 28:45:96:35:90:79:78:62:41:02:68:DA:0C:87:27:64:FB:5B:29:0E |

The existing private signing identity was reused. Package, certificate, increasing versionCode and 16 KiB ZIP alignment passed against signed 0.1.7. All 21 packaged web assets match source byte-for-byte. No fixture or owner PDF is packaged. Google OAuth SHA-1 configuration does not change.

## Completed validation

- **78 Node/data tests passed**, zero failures/skips. Ten new tests cover the supplied layout pattern with fictional values, centered labels, joined/stacked service blocks, text-only scans, primary/supporting suffixes, distinct-case rejection, blank service blocks, saved-edit preservation, merged OCR header cells, and Court Case Number labels.
- **10 Java unit tests passed** (existing unchanged test tasks reused their successful outputs). Release assembly/lint and Android instrumentation source compilation succeeded. Lint: zero errors/fatal issues, 15 existing warnings.
- The actual supplied seven-page digital PDF was read with host PyMuPDF geometry and passed through the shared app parser and single-case save path. The summons service recipient, complete address, primary case number, court/county/state and separate caption defendant matched the source; all seven pages were linked to one assignment. Its duplicate return copy did not create another assignment. Dates were not invented.
- The actual summons was rasterized to a 3,200-pixel image and read with host Tesseract. The resulting text/word bounds passed through the same parser and produced the expected service fields, case number, jurisdiction, and separate caption. **This validates host OCR output, not Android ML Kit/PdfRenderer execution.** The source and local extracted results remain outside the public repository.
- Existing fictional raster/digital/filled PDF fixture checks passed with host Tesseract/PyMuPDF.
- Simulated Android browser integration passed external import, saved-review refresh, editable caption/recipient fields, supporting references, single-case save, case detail/editing, and affidavit defaults retaining different caption defendant versus service recipient. Existing re-scan edits, duplicate reuse, lock gating, multi-attachment staging, and explicit existing-case update checks also passed.
- Simulated 100-page/50-case detainer workflow passed. Browser offline reload and importing the cached parser/packet-context modules passed.

No new Android engine code changed. Native engine/device runtime, Samsung camera behavior, real Gmail consent, and installation over the owner's live vault were not performed. The earlier local emulator did not boot; instrumentation compilation is not a runtime pass. Handwriting, blur, OCR spelling errors and arbitrary layouts still require review. The supplied document and its actual case details are not committed; public fixtures are fictional.

## Owner check

Install this signed update over 0.1.7. Open the supplied document with MTCS, or reopen its Document Scanner review. Use Re-scan original at higher detail if the existing scan lacks line positions. Verify the first included page's combined fields against the summons and the separate caption fields before saving. If it was already saved under a different/wrong case number, correct that record first; do not create a second record for the same assignment. For a matching existing case, choose Update existing case explicitly.
