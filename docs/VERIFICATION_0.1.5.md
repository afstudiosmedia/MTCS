# MTCS 0.1.5-alpha — scanner field extraction

The scanner now suggests defendant/respondent names and service addresses from common labeled sections, including standalone labels, missing colons, plural labels, combined name/address headings, captions with the role after the name, apartments, PO boxes, and multiline city/state/ZIP values. Native scan review, email/text intake, and PDF packet review share the parser. Unrelated plaintiff, attorney, and court sections do not supply a generic service address. Different candidate values remain blank and flagged for review.

Previously saved documents can use **Fill missing fields from OCR**. This reuses saved recognized text, fills only empty fields with an unambiguous suggestion, and preserves existing entries, corrections, and excluded-page selections. It does not rerun ML Kit or fix text the OCR engine never recognized. Review against the original remains required.

## Build and signing

| Item | Result |
| --- | --- |
| Version / versionCode | `0.1.5-alpha` / `6` |
| Package | `com.afstudiosmedia.mtcs` |
| Source branch | `codex/mtcs-ocr-defendant-address`, based on `c2fd88a` |
| APK | `MTCS-0.1.5-alpha.apk` |
| APK SHA-256 | `ddbba967ea9aadd2b1df82b931d80ff0af758611dee5ace08c57f4dbff136cad` |
| Certificate SHA-1 | `28:45:96:35:90:79:78:62:41:02:68:DA:0C:87:27:64:FB:5B:29:0E` |
| Certificate SHA-256 | `00252375a8e1f83df348034528cb16c37806107c6ec1c0eea0fe04c0a5c5e3c6` |
| Local build | JDK 17.0.21.1, Gradle 8.13, AGP 8.9.2, Android SDK 35 |

The saved private key from the signed 0.1.4 release was reused. No new key was generated. `tools/verify-update.py` passed against that signed 0.1.4 APK: signatures, package identity, and increasing versionCode match. The APK passed 16 KiB ZIP alignment checks. Every changed runtime module was compared byte-for-byte with the packaged APK assets. No signing secrets or recovery archive are included in Git.

This is compatible with the replacement-key signed 0.1.4 installation, not the older 0.1.3 identity. No Google OAuth certificate change is needed when updating from signed 0.1.4. Physical installation over user data was not tested here.

## Completed validation

- **54 Node/data tests passed, no skips or failures**, with local Python PDF/email support enabled. Includes 23 new scanner regressions covering field layouts, ambiguous parties/addresses, unrelated-party exclusion, import persistence, and preserving corrections on re-detection.
- **6 Java unit tests passed**, no failures, errors, or skips.
- Release assembly and lint passed: **0 errors, 0 fatal issues, 13 warnings**.
- Native-intake browser workflow passed with an explicitly **simulated native bridge**: colonless respondent/address extraction, review-field population, filling an empty address while keeping a corrected name, 100-page/50-case review and case creation, source packet links, and vault lock. It does not exercise ML Kit or Google authorization.
- Existing browser regression passed: offline persistence, encrypted backup restore, mobile-width controls, return preparation, affidavits, and PDF printing.
- Actual browser service-worker test passed: cached app reload and name/address extraction with the browser offline. The new module is precached and the static cache version advances.
- All checks ran locally; no GitHub Actions run was started for this fix.

No physical copy of the owner's failing form was supplied. Accuracy on that form, faint/blurred scans, handwriting, and side-by-side columns with lost reading order remains unverified. No native recognition-engine, encryption, vault schema, Gmail scope, or case-signoff behavior was changed. Existing native OCR and real-Gmail limitations in the 0.1.4 report still apply.
