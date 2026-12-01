# MTCS Process Service Management

Android-first, offline-first assignment, client, detainer, attempt, reporting, affidavit, and encrypted document management. Version 0.1.15-alpha adds paired Android/PC synchronization with durable offline copies, three-way conflict review and automatic refresh. See [synchronization setup](docs/MTCS-SYNCHRONIZATION.md). Version 0.1.14-alpha adds screenshot-based attempt results and editable attempt-note presets. Version 0.1.13-alpha removes the printed affidavit draft banner and broadens legal-form recognition with summons-first page selection, varied court captions, directed recipient labels and additional case-number formats. Cover letters, supporting pleadings and service returns no longer override summons identity fields. Existing selectable OCR reads, editing, attempts, document management and encrypted data remain supported.

Android Gmail intake uses native Google authorization with `gmail.readonly`. Scanned PDF/image recognition uses bundled on-device ML Kit. Originals and page checkpoints stay encrypted on the device. Imported assignments require owner review before case creation. Android does not need a desktop OAuth client, Windows companion, OCR server, or paid cloud service.

Version 0.1.6-alpha adds Android **Open with → MTCS** and **Share → MTCS** for PDF/JPEG/PNG attachments, including multiple shared files. Unlock the vault, then choose **Import shared documents** to copy originals into encrypted storage and open the existing OCR/review workflow. [Build and validation details](docs/VERIFICATION_0.1.6.md).

See [Android Gmail/OCR setup, workflows, limits, signing, and validation](docs/ANDROID_GMAIL_OCR.md). Validation status is in [the current verification report](docs/VERIFICATION_SYNC_0.1.15.md). The supplied failing packet passed shared-parser checks using host PDF geometry and raster OCR output. Actual Android engine/device runtime remains unverified.

## Development

JDK 17 and Android SDK 35 are required. Build with the Gradle wrapper. Use the owner's saved signing key matching the signed 0.1.4 installation; without it, the release APK is unsigned. The owner authorized a replacement identity after the earlier 0.1.3 key could not be recovered. Never generate another replacement silently. Keep the private recovery archive outside this public repository.

```sh
npm test
./gradlew :app:assembleRelease :app:testReleaseUnitTest
```

`node tools/server.mjs` remains available for the existing optional local browser/Windows workflows. They retain their original separate OAuth/PDF setup; Android functionality runs independently.

The dark interface, passphrase-encrypted case vault, biometric shortcut, attempt history, manual reporting confirmation, and universal affidavit generation are preserved. No production records, credentials, keys, or legal documents belong in this public repository. Use fictional fixtures for tests.

## Windows PC client and private phone access

The initial PC client hosts a browser interface and a shared encrypted vault on Windows, with owner login, conflict-safe saves and private Tailscale HTTPS phone access. Portable Windows packages include the official Node runtime and launch/setup helpers. Start with [the PC setup guide](docs/MTCS-PC-START-HERE.md).

For source development, run `npm run pc`. Optional `MTCS_PC_DATA` selects a private data directory. Android retains an independent offline vault and can pair with PC 0.1.1 for encrypted record synchronization while unlocked. Scanned originals remain in Android storage, and native document/Gmail/OCR functions remain on Android.

## Windows installer

The PC 0.1.1 client can also be installed with a per-user Windows setup executable, with Start menu/desktop shortcuts, optional startup and an uninstaller that keeps vault/login/pairing data. See [installer setup and verification](docs/WINDOWS-INSTALLER.md). Application files are installed separately from `%LOCALAPPDATA%\MTCS-PC`.
