# MTCS Android 0.1.15 / PC 0.1.1 synchronization verification

## Behavior

- Android retains its local encrypted vault and opens independently of the PC. The PC retains its encrypted vault on disk and opens locally without internet.
- Pairing uses the private Tailscale HTTPS address, PC owner password and a per-device revocable token. Tokens and shared merge history are encrypted with the phone vault passphrase; the server stores token hashes.
- Three-way merges combine independent changes and new attempts, preserve deletions when the other side is unchanged, and require explicit review for contradictory edits. Device clocks do not choose record winners.
- Network work runs outside the local-save queue. Local attempts can save while PC requests are stalled or unavailable.
- Android synchronizes while unlocked, after changes, on reconnect/resume and periodically. The PC refreshes automatically while unlocked and no dialog is open.
- Native document keys and import/delete job queues remain local. Scanned original attachment files are not transferred.
- Newly combined attempt histories reopen return work and mark saved affidavit drafts outdated when their facts need review.
- Disconnecting or changing pairing invalidates pending sync callbacks. Restoring an Android backup clears the pairing baseline before reconnection.

## Completed automated checks

- Node suite: 172 tests; 169 passed, three pre-existing optional PDF checks skipped, zero failures.
- New merge checks: independent offline edits, case/attempt identities, explicit conflicts, deletion-versus-edit, stale review rejection, lost acknowledgements, interrupted/locked uploads, different vault phrases, device-local metadata and return-draft invalidation.
- New API checks: Android-origin-only CORS, private HTTPS requirement, encrypted envelope validation, owner-authorized pairing, token hashing, persistence through server-handler restart, stale-write rejection, owner device listing/removal and device self-disconnection.
- JVM unit check of the native Android sync network policy passed. It rejects plain HTTP, non-Tailscale hosts, main-frame navigation, other endpoint paths and non-approved ports.
- End-to-end browser test against the real Node HTTP server: Android bridge/origin simulation, pairing, encrypted settings, initial copy, app restart with PC unavailable, offline attempt save, independent PC edit, automatic reconnect, PC automatic refresh, local save during a stalled network read, explicit conflict choices, durable offline reopen, and disconnect during an in-flight read.
- Existing Android bridge simulation: Google-account/label UI, 100-page/50-case import review, packet links, reminders, portrait/landscape layout and vault lock passed. This does not perform real Gmail authorization or OCR.
- Existing browser checks: local offline persistence, encrypted backup restore, mobile controls, service-return drafts, affidavits and PDF generation passed.
- Existing PC workflow: login/setup, Android ZIP restore, shared browser edits, affidavit/PDF, stale edit rejection, disconnected-save rejection and sign-out passed.

## Android release checks

The complete Android release was compiled from source with Android SDK 35, Android Gradle Plugin 8.9.2 and Gradle 8.11.1. `assembleRelease`, release lint-vital checks and `testReleaseUnitTest` passed. All 16 Java tests across five suites passed, with no failures or skips. A final release build included the latest web assets.

The Android package remains `com.afstudiosmedia.mtcs`, version `0.1.15-alpha`, version code 16, minimum SDK 26 and target SDK 35. V2/V3 signing verification and update compatibility passed against the delivered 0.1.14 APK. The certificate SHA-256 remains `00252375a8e1f83df348034528cb16c37806107c6ec1c0eea0fe04c0a5c5e3c6`. All web assets match source, the new native policy is present in DEX, all four OCR native libraries remain byte-identical to 0.1.14, their 16 KiB ZIP alignment passed, and the Android permission set is unchanged. APK SHA-256: `ac43ef79b5ae1eb97d0006d09c77d52c3f3de3e90cf281c06cb4a684145d38cc`. The Windows ZIP packager verifies its bundled official Node runtime, archive integrity, source file checksums and exclusion of private records/signing material.

## Limits requiring owner hardware

This environment runs Linux. Browser tests simulate the Android WebView bridge and a private HTTPS reverse proxy; they do not run the APK on an Android device or create a real Tailscale TLS session. Windows launching, physical Android installation, private-network pairing and real Gmail/OCR operation must still be checked on the owner's PC and phone.

Locked/closed Android applications wait until the next unlock to synchronize. Originals do not transfer. If the devices cannot communicate, each opens its own last saved/synchronized information; new remote changes arrive after reconnection.
