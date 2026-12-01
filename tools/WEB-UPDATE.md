# MTCS web-only Android updates

Use a full Gradle release build when changing Java, Android resources, dependencies, manifest settings or native libraries. A web-only change can reuse an existing verified APK:

1. Run `npm test` and relevant browser checks (`MTCS_CHROME` can point to a local Chromium binary).
2. Run `python3 tools/package-web-update.py previous.apk unsigned.apk`. Supply explicit version arguments for versions beyond 0.1.14. This validates the MTCS package, increments the manifest version code, updates the version name and replaces web assets. Native entry bytes remain unchanged; stored native libraries retain 16 KiB alignment.
3. Compile `tools/SignMtcsApk.java` against Android's apksig 8.9.1 library with a Java 17+ compiler. Run it with arguments `previous.apk unsigned.apk output.apk keystore.p12 password-file alias`. Keep signing materials private and outside the source tree. It checks the prior signature and matching signing certificate before signing and verifies the result.
4. Run `python3 tools/package-web-update.py previous.apk output.apk --verify-only` on the signed output to confirm web assets, native contents and ZIP alignment.

This packaging path does not compile Android source or replace on-device installation testing.
