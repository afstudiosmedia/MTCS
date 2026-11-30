# MTCS 0.1.10-alpha — complete field lines and record management

## Recognition changes

The field mapper previously selected a nearby fragment even when the rest of a name, county, or address was in another text run. It now reconstructs aligned runs inside the field boundary before selecting a value, including inline values with or without colons, wrapped uppercase names/company suffixes, and street/city/state/ZIP continuations. Recognized neighboring labels and party-column limits constrain reconstruction.

Explicit embedded PDF service/caption text takes precedence over conflicting OCR spelling substitutions. Unambiguous embedded service text remains usable when bounds are incomplete. Genuine ambiguity within the same source remains unresolved. This does not invent missing information or silently replace an address with a geocoder guess.

Each review page now has **Field to read again → Read field at higher detail**. It follows the selected field's actual source page when a single assignment combines pages. PDF rendering zooms directly into that region, bounded to a 3,200-pixel longest edge and eight million pixels, rather than upscaling the whole page. For rotated/image sources, the selected bitmap region is used. The enlarged original and editable OCR text appear together; **Use corrected field text** records the owner's reviewed value and keeps other corrections. If no field box is known, the initial region is the upper portion of the selected page. Field re-reading does not change the original or automatically save a case. Native rendering reference: [PdfRenderer.Page render](https://developer.android.com/reference/android/graphics/pdf/PdfRenderer.Page).

## Records and affidavit behavior

- Case attempt history includes **Edit attempt** and **Delete attempt**. Edits keep the attempt ID, allow date/result/method/recipient/address/notes corrections, reset portal reporting, recalculate status, reopen a submitted/closed return if needed, and mark existing service drafts outdated. Deletions are confirmed and recalculate status. Prior draft snapshots are retained as outdated until explicitly deleted.
- Outdated drafts remain viewable but cannot print; regenerating uses current attempts rather than stale draft facts. Saved draft revisions also have **Delete draft**.
- Document Scanner and original-document views include confirmed document deletion. The original encrypted import and its review metadata are removed; links from all cases for that import are removed. Cases, attempts and batch records stay. A shared underlying file is retained when another native import references it. Gmail/Files originals are unaffected.
- Deletion is recorded as a pending operation in the encrypted vault before native removal. A failure offers **Retry document deletion**, and native deletion is idempotent. Deletion is unavailable during active processing. This avoids silently losing the ability to retry a failed cleanup.
- Affidavit rendering omits blank data cells and their labels, whole empty caption rows, empty statements, and blank fields in older draft layouts. Required signature/notary signing areas remain when selected. Omission applies to preview and the same HTML used for printing/PDF.

## Artifact and identity

| Item | Result |
| --- | --- |
| APK | MTCS-0.1.10-alpha.apk |
| Version / versionCode | 0.1.10-alpha / 11 |
| Package | com.afstudiosmedia.mtcs |
| APK bytes | 45,892,343 |
| APK SHA-256 | cbe88f2293e074ad867afa926644dc426e6fc65ea89e547503070c854206ccdf |
| Certificate SHA-256 | 00252375a8e1f83df348034528cb16c37806107c6ec1c0eea0fe04c0a5c5e3c6 |
| Certificate SHA-1 | 28:45:96:35:90:79:78:62:41:02:68:DA:0C:87:27:64:FB:5B:29:0E |

The existing private signing key was reused. Update identity/version/signature checks passed against signed 0.1.9. Sixteen KiB alignment passed. All 24 packaged web assets match source. No fixture or supplied document is included in the APK.

## Completed validation

- **96 Node/data tests passed**, zero failures/skips. New checks cover complete county/plaintiff/recipient values across large gaps, wrapped names, split address components, stopping before another label, PDF/OCR spelling disagreement, attempt revision/deletion/reporting/status/draft invalidation, and document cleanup across cases with a retry marker. Genuine same-source ambiguous service blocks remain unresolved.
- **12 Java unit tests passed**, zero failures/errors/skips (unchanged tests reused successful results). Release assembly/lint passed with **zero errors/fatal issues and 15 warnings**. Android instrumentation sources compiled, including a new crop-recognition/original-byte-preservation/idempotent-deletion test. **Instrumentation was not executed.**
- The supplied packet still passes shared-parser checks with full and partial PDF geometry, actual host raster OCR output, and mixed embedded/OCR evidence. Source case details and local extracted outputs remain outside the public repository.
- Fictional raster, vector and filled PDF host fixture checks passed using Tesseract/PyMuPDF. These are host tests, not Android ML Kit/PdfRenderer execution.
- Simulated native-browser workflow passed field-region request routing to the correct original source page, explicitly applying reviewed field text, personal/sub service, editing an attempt, stale-draft print prevention, regenerating from corrected facts, deleting a saved draft and deleting an attempt. The print HTML omits blank Received by/For/Court Date labels and empty rows while retaining populated facts.
- Simulated 100-page/50-case regression passed document deletion with an injected first failure, pending cleanup and successful retry. All 50 cases remain, and the deleted import's packet link disappears. The test mocks the native storage operation; it does not prove physical deletion on Android.
- Browser encrypted persistence/restore, offline saved addresses, mobile layout, manual return, generated affidavit and PDF printing passed. Offline app reload/parser import passed with the added records module cached.

Native field-crop OCR, physical encrypted-file removal, real device OCR accuracy and live address provider matches remain unverified here. The earlier local emulator failed to boot; no native runtime pass is claimed. Blur, handwriting, corrupt/incorrect PDF text layers, severe skew, or unexpected layouts still require review. No real owner case or attempt was edited/deleted during validation. No external CI run was requested.

## Owner workflow

Install over 0.1.9 and reopen/re-scan the document. Check complete values in the first included page's assignment fields. For a clipped/misspelled value, select that field and use Read field at higher detail, inspect the enlarged original, correct only that field's text, then apply it. Saving/updating a case remains explicit.

Use Edit/Delete attempt in case history. Generate a new affidavit after a correction or deletion. Blank optional data labels no longer print. Delete imported originals from Document Scanner or their original-document view; deleting a shared packet removes its links across the associated cases after confirmation. Use the pending-deletion retry action if cleanup fails.
