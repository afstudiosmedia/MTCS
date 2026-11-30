# MTCS 0.1.12-alpha — selectable field reads and OCR enhancement

## Result

Every canonical document-review field can be re-read at higher detail, including dates, case number, document type, optional affidavit details, different caption respondent and page side. Candidate dropdowns retain observed values from original OCR, additional image reads and embedded PDF/form text, with source evidence. Values remain editable. Batch candidates are limited to the same case number; single-assignment candidates use included pages. Choosing a result updates only the intended field, with saved region and stale-response guards retained.

Recipient/respondent and person-to-serve entry now use one canonical value. Plaintiff/caption-plaintiff duplication is removed. A genuinely different court-caption respondent remains optional; differing legacy recipient aliases remain accessible. Saving synchronizes compatibility aliases without deleting existing case data. Affidavits omit redundant recipient lines when the names match; the person actually contacted for substitute service remains separate.

Native OCR defaults new jobs to 3,200-pixel detail, ranks rotations using readable content/field labels/confidence, and adds contrast reads for sparse, low-confidence or small critical text. Selected regions receive original, contrast and local-threshold reads. Bitmap preprocessing uses bounded strips/tiles. Additional full-page metadata has a bounded enrichment budget; saved review rows do not duplicate full OCR/candidate payloads. PDF text retains priority over OCR spelling substitutions. These passes use the same bundled ML Kit model and can still agree on a wrong spelling; agreement is not independent verification or an accuracy probability.

Shared parsing now preserves complete address continuations without duplicating a separately labeled street. Conservative label-only OCR repairs improve heading recognition without rewriting actual personal names or street text. Genuine conflicting respondents remain selectable conflicts. Dates normalize only when one valid date is present.

## Signed artifact

| Item | Verified value |
| --- | --- |
| APK | MTCS-0.1.12-alpha.apk |
| Version / versionCode | 0.1.12-alpha / 13 |
| Package | com.afstudiosmedia.mtcs |
| APK bytes | 45,901,275 |
| APK SHA-256 | da612e67a400b328b56d5e71e02863fcd1b629ad8a63819fcd13c4e4b4e9a855 |
| Certificate SHA-256 | 00252375a8e1f83df348034528cb16c37806107c6ec1c0eea0fe04c0a5c5e3c6 |
| Certificate SHA-1 | 28:45:96:35:90:79:78:62:41:02:68:DA:0C:87:27:64:FB:5B:29:0E |

Package/signature/version checks passed against signed 0.1.11, and 16 KiB ZIP alignment passed. All 27 web assets match source byte-for-byte. No test/owner PDF is packaged. Existing signing identity and Gmail OAuth fingerprint are unchanged.

## Completed checks

- 115 Node/data tests passed, zero failures/skips. Coverage includes observed-read ranking, independent-pass counting, PDF priority, genuine respondent ambiguity, OCR label repair, date validation, canonical aliases, compact review persistence and complete street/city reconstruction.
- 15 Java unit tests passed, zero failures/errors/skips. Release assembly and lint passed with zero errors/fatal issues and 15 warnings. Android instrumentation compiled, including actual bitmap preprocessing checks, but was not executed.
- Expanded browser integration passed with a simulated Android bridge: every high-detail picker field, formerly excluded case/date/type/side fields, candidate selection with stable values, date application, crop alternatives, separate source pages, touch selection, reopening and stale replies. It also covers canonical recipient saving, distinct caption retention, attempts, document deletion/retry, and blank affidavit omission.
- Existing simulated 100-page/50-case import, encrypted browser persistence, backup restore, printing and real service-worker offline reload passed.
- Fictional raster, positioned-text and form fixtures passed shared field extraction with host Tesseract/PyMuPDF output. The supplied packet passed host-extracted name, complete address and distinct caption checks. This is not Android OCR runtime validation; source case information is excluded from the public repository.

No Android emulator/physical-device runtime pass is claimed. The earlier emulator did not boot. Actual bundled ML Kit recognition, performance, camera/Gmail consent and update-in-place vault preservation still require device checks. No real source case, attempt or document was changed/deleted during validation.

## Owner flow

Install over 0.1.11 using the same signing key. Re-scan an older failing document at higher detail to create new image reads. In review, select an available read from a field dropdown or edit it manually. For a difficult field choose it in **Field to read again**, confirm the original-page selection, then **Read selected area** and choose/correct the crop result. Review and save the assignment or explicitly update its existing case as usual.
