# MTCS

Android-first, local-first application prototype.

## Status

Source MVP. Android APK packaging and device validation are pending.

## Local preview

Requires Node.js 20+.

```sh
npm run serve
npm test
```

Open `http://127.0.0.1:4173` for the local preview.

## Android

Open the project in Android Studio (JDK 17, Android SDK 35); run `:app:assembleDebug` after configuring the Gradle wrapper.

No third-party telemetry or production user data is included. The application is not yet suitable as the sole record for time-sensitive assignments.

## Security

Never commit real client information, legal documents, case records, email data, passwords, API credentials, OAuth tokens or backups. Repository visibility can change without recalling earlier public copies.
