# MTCS 0.1.6-alpha — Android Open with and Share import

MTCS registers for Android `ACTION_VIEW`, `ACTION_SEND`, and `ACTION_SEND_MULTIPLE` for PDF/JPEG/PNG attachments. Generic binary MIME types are accepted as hints, then actual stream signatures are checked. This is not Word/ZIP/arbitrary-format support. Only `content://` URI references are accepted; file paths, network URLs, JavaScript URLs, and shared text are not opened as documents.

Incoming attachments wait for vault unlock and an explicit **Import shared documents** action. Streams are copied into the existing encrypted document store with the existing 512 MiB source limit. One file enters OCR or its existing review; several files are staged as separate pending imports. Cases are created only through the existing client selection and reviewed approval. Duplicate file hashes reuse the existing import. Pending references can be dismissed without deleting originals or existing imports. A new share does not replace an unsaved form.

The existing activity receives new intents rather than creating concurrent vault activities. Pending references survive saved activity state. Source URI permissions remain temporary and may require sharing again after access expires or the receiving task ends. No broad storage permission, new Google scope, private key, or unencrypted document cache was added. Error messages avoid provider URI/path details.

## Build

| Item | Result |
| --- | --- |
| APK | `MTCS-0.1.6-alpha.apk` |
| Version / versionCode | `0.1.6-alpha` / `7` |
| Package | `com.afstudiosmedia.mtcs` |
| APK SHA-256 | `4a6c4fb4c555a63010a4319be1621bd17493c07ee4c5157573369759a88fc312` |
| Certificate SHA-256 | `00252375a8e1f83df348034528cb16c37806107c6ec1c0eea0fe04c0a5c5e3c6` |
| Certificate SHA-1 | `28:45:96:35:90:79:78:62:41:02:68:DA:0C:87:27:64:FB:5B:29:0E` |
| Local build | JDK 17.0.21.1, Gradle 8.13, AGP 8.9.2, Android SDK 35 |

The saved 0.1.4/0.1.5 signing key was reused. Signature/package/version update verification passed against signed 0.1.5, and 16 KiB ZIP alignment passed. Changed web assets match the packaged APK byte-for-byte. The packaged manifest contains the Open/Share filters and single-task activity declaration. No Google OAuth fingerprint change is required.

## Validation results

- **54 Node/data tests passed**, no skips or failures.
- **10 Java unit tests passed**, no skips, failures, or errors. Four new tests check supported stream signatures, unsupported content, truncated input, and corrupted PNG signatures; six existing Gmail tests remain green.
- Release assembly and lint passed with **0 errors, 0 fatal issues, 13 warnings**.
- New shared-document browser workflow passed with an explicitly **simulated Android bridge**: no import while locked, explicit import, populated review fields, no case before approval, duplicate reuse, warm delivery without discarding a form, dismissal, several attachments staged separately, and lock gating.
- Existing simulated native-intake browser regression passed, including account/label UI, 100-page/50-case review, import, source packet links, reminders, mobile widths, and vault lock.
- Six new **Android instrumentation tests compiled successfully** for intent payloads, ClipData, URI rejection, queue restoration/dismissal, and manifest resolution. They were **not executed**: no Android test device/emulator was available. Compilation is not a pass for these runtime tests.
- All build/check work ran locally; no GitHub Actions run was requested.

## Remaining device checks

Actual Android intent delivery, source-app URI permissions, lock/unlock and activity recreation during stream copying, and the final install-over-existing-data flow remain untested on the owner's phone. In Files/Downloads or Gmail, choose **Open with → MTCS** or **Share → MTCS**, unlock, tap **Import shared documents**, and review the recognized fields/client before approving. A corrupt file can pass a header check and still fail in the PDF/image recognizer. Existing OCR accuracy and real-Gmail consent limitations remain unchanged.
