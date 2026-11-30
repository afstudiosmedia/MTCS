# MTCS 0.1.7-alpha — layout and multipage field extraction

## Concrete changes

- Native OCR now retains line/word boxes instead of discarding layout. The parser separates widely spaced word groups, identifies party sections, associates labels with nearby values, and avoids using a plaintiff/attorney column to fill an empty defendant column. It retains source-page evidence.
- Android API 35+ PDF reading adds embedded text, bounds, and actual filled form labels/values. Usable text-only pages can avoid raster recognition; other pages use bundled OCR. Unsupported PDF text/form APIs fall back to OCR. This native path compiled but did not receive runtime validation here.
- Initial PDF detail profiles advance to 1,600/2,400/3,200 pixels, with a detailed retry for sparse/low-confidence pages. Original source bytes remain unchanged and encrypted.
- Single assignments combine unambiguous fields across included pages. Known multiple-case documents default to batch review; included pages with contradictory fields remain unresolved. Agreed fields on a batch back page are carried to the case at save time.
- Saved scans can **Re-scan original at higher detail**, retaining saved corrections and refreshing missing suggestions. Explicitly updating an existing case after re-scanning preserves attempts/history and does not duplicate its document link.
- The review shows missing core fields and source-page hints. Highlighted recognized text can be assigned to a chosen field; single-mode assignment targets the combined first included page. All case creation/updates still require owner review.
- Metadata writes are bounded to the same 8 MiB limit enforced by metadata reads, so an oversized new checkpoint cannot replace a readable prior checkpoint.

## Artifact and identity

| Item | Result |
| --- | --- |
| APK | `MTCS-0.1.7-alpha.apk` |
| Version / versionCode | `0.1.7-alpha` / `8` |
| Package | `com.afstudiosmedia.mtcs` |
| APK SHA-256 | `b2f7764d166ff73135f305438b25d7bfa75ba99b67a590b37fd61f4d63ed9bde` |
| Certificate SHA-256 | `00252375a8e1f83df348034528cb16c37806107c6ec1c0eea0fe04c0a5c5e3c6` |
| Certificate SHA-1 | `28:45:96:35:90:79:78:62:41:02:68:DA:0C:87:27:64:FB:5B:29:0E` |
| Build | JDK 17.0.21.1, Gradle 8.13, AGP 8.9.2, Android SDK 35 |

The existing signing key was reused. Signature/package/version compatibility passed against signed 0.1.6; 16 KiB ZIP alignment passed. Packaged changed web assets match source byte-for-byte, and generated test PDFs are absent from the release APK. No Google OAuth certificate change is needed. Installation over the owner's live data was not performed here.

## Completed checks

- **68 Node/data tests passed**, no failures or skips. Fourteen new tests cover positioned party columns, blank defendant cells, full-state-name addresses, address-state/court-state separation, label/value placement, form widgets, ambiguity, word splitting, cross-page sources, conflicting pages, saved edits, back-page fields, and explicit re-scan updates preserving history/document links.
- **10 Java unit tests passed**, no failures, errors, or skips.
- Release assembly and lint passed: **0 errors, 0 fatal issues, 15 warnings**.
- Actual generated **raster PDF**, **digital PDF**, and **filled PDF** fixtures were read with host Tesseract/PyMuPDF and then passed through the app's layout parser. All three produced the expected case number, respondent, complete apartment/city/state/ZIP address, court, county, state, and hearing date. This is real host-side OCR/PDF output, **not Android ML Kit/PdfRenderer validation**. No owner legal document was used.
- The simulated native browser workflow passed for a three-page single assignment, source-page field collection, copying selected text from page two into combined fields, preserving a corrected name during re-scan, filling a newly recognized hearing date, explicit existing-case updates, duplicate imports, multiple attachments, and lock gating.
- The existing simulated 100-page/50-case native-intake browser regression passed.
- A real browser service-worker check passed: app reload and parser-module import/field extraction with the browser offline.
- Three new Android `LayoutOcrTest` methods compiled for raster OCR positions, embedded PDF text, and filled PDF widget values. **They did not run.** The local software Android emulator exited before completing boot; no native OCR/PDF result was captured or counted as passed. Prior instrumentation tests likewise were only compiled for this release.
- All work ran locally. No GitHub Actions run was requested.

## Limits and next reproducible check

The owner's failing document was not provided, so the reported failure on that exact layout remains unverified. A redacted sample that retains its columns, labels, text placement, and page order is needed. Existing recognized text alone cannot gain native word positions: use **Re-scan original at higher detail** on previously imported documents. There is no guarantee for handwriting, blurred photos, unbounded/invalid PDF text, or arbitrary forms. Native Android engine behavior, Samsung camera performance, and real mailbox authorization still need device validation.

Public API references: [Android PDF page text/form APIs](https://developer.android.com/reference/android/graphics/pdf/PdfRenderer.Page), [PDF form widget labels/values](https://developer.android.com/reference/android/graphics/pdf/models/FormWidgetInfo), and [ML Kit text/bounds](https://developers.google.com/ml-kit/vision/text-recognition/v2/android).
