# MTCS Process Service Management

Android-first, offline-first assignment, client, detainer, attempt, reporting, affidavit, and encrypted document management. Version 0.1.5-alpha improves defendant/respondent name and service-address extraction, including labels on separate lines and combined name/address sections. Previously saved scans can fill missing fields without overwriting corrections.

Android Gmail intake uses native Google authorization with `gmail.readonly`. Scanned PDF/image recognition uses bundled on-device ML Kit. Originals and page checkpoints stay encrypted on the device. Imported assignments require owner review before case creation. Android does not need a desktop OAuth client, Windows companion, OCR server, or paid cloud service.

See [Android Gmail/OCR setup, workflows, limits, signing, and validation](docs/ANDROID_GMAIL_OCR.md). Validation status is in [the current verification report](docs/VERIFICATION_0.1.5.md); native OCR/Gmail limitations from [0.1.4](docs/VERIFICATION_0.1.4.md) still apply.

## Development

JDK 17 and Android SDK 35 are required. Build with the Gradle wrapper. Use the owner's saved signing key matching the signed 0.1.4 installation; without it, the release APK is unsigned. The owner authorized a replacement identity after the earlier 0.1.3 key could not be recovered. Never generate another replacement silently. Keep the private recovery archive outside this public repository.

```sh
npm test
./gradlew :app:assembleRelease :app:testReleaseUnitTest
```

`node tools/server.mjs` remains available for the existing optional local browser/Windows workflows. They retain their original separate OAuth/PDF setup; Android functionality runs independently.

The dark interface, passphrase-encrypted case vault, biometric shortcut, attempt history, manual reporting confirmation, and universal affidavit generation are preserved. No production records, credentials, keys, or legal documents belong in this public repository. Use fictional fixtures for tests.
