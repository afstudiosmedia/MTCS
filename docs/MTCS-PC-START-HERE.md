# MTCS PC Client 0.1.1 alpha

Windows x64 portable client and private phone-access server. Includes the MTCS 0.1.15 case tracker, all screenshot attempt results and note presets, client records, detainer batches, manual service reporting, universal affidavits, PDF printing and encrypted backups.

## Start on Windows

1. Extract the entire ZIP into a permanent folder, for example Documents/MTCS-PC. Do not run it from inside the ZIP.
2. Double-click **Start MTCS.cmd**. Keep its window open. The client opens in your default browser at http://127.0.0.1:4180.
3. Create a **PC login password** of at least 12 characters. This protects access to the PC server.
4. Create a vault or select **Restore encrypted backup**. To bring records over by synchronization instead, you can leave this screen open and pair from Android first; then unlock the newly synchronized PC vault with the shared vault passphrase. The **vault passphrase** unlocks the encrypted records and is separate from the PC login password. Use your existing vault passphrase when restoring Android records.

The Windows Node.js runtime is included and verified against the official release checksum. No npm installation, Python installation, cloud server, database setup, administrator account or firewall forwarding is required for this first client.

## Synchronize the Android app

Install Android MTCS 0.1.15 over the existing app. On Android, open **More → Security & backup → Synchronization**, enter the private PC phone address and PC login password, and choose **Connect and synchronize**. The Android app keeps an independent offline copy and reconciles new changes when the PC is reachable. See SYNCHRONIZATION.md for conflict review and full setup.

## Open from your phone browser

1. Finish the initial PC login setup above.
2. Connect Tailscale on your PC and phone using your existing private network.
3. Double-click **Enable Phone Access.cmd**. If Tailscale displays a setup link for HTTPS/Serve, complete that step, then run the command again.
4. Open the **PHONE ADDRESS** it prints in your phone's browser. The same link appears in the PC client after refreshing its page.
5. Enter your PC login password, then unlock the vault using its passphrase.

MTCS uses Tailscale HTTPS port **8443**, forwarding to the PC's local port **4180**. The helper refuses to replace another service already using 8443 or a port configured for public Funnel access. It does not change Cade's configuration. Use **Disable Phone Access.cmd** to remove only the MTCS mapping.

The PC must remain powered on and awake, MTCS must be running, and Tailscale must be connected. The connection is through your private Tailscale network. The application listener binds only to 127.0.0.1; do not expose it through router port forwarding.

Tailscale reference: https://tailscale.com/docs/reference/tailscale-cli/serve

## Bring over existing Android records

In Android MTCS, export an encrypted backup and transfer that file to the PC, or choose it directly from the phone browser while connected to the PC client. Choose **Restore encrypted backup**, select the JSON or complete-backup ZIP, enter the original vault passphrase, and confirm replacement.

The ZIP reader imports `vault.json` only. **Original Android document attachments remain in the Android app and complete backup.** Keep that complete backup. This first PC build does not decrypt or view Android-native attachment files. It can generate and print affidavits from the imported case records and attempt history.

Restore replaces the shared PC vault for all connected browsers. It does not merge it with another vault. Export the PC vault first if it already contains records you need.

## Work from two devices

Both browser sessions read and write the same PC-hosted encrypted vault. The unlocked PC browser refreshes automatically approximately every 15 seconds while no editor is open. You can also lock and unlock to refresh immediately. If two sessions edit the same older snapshot, the later conflicting save is rejected; the current PC records remain intact. The rejected form stays open so you can review it before refreshing.

Phone browser access requires a connection to the PC. It does not queue offline edits. A disconnected save produces an error and never reports success. Android MTCS 0.1.15 keeps its independent offline vault and can synchronize it with this PC. See SYNCHRONIZATION.md for pairing and conflict review. New changes reach the other app when the devices can connect again.

## Storage and startup

PC data lives in `%LOCALAPPDATA%\MTCS-PC`, separately from the extracted application folder:

- `vault.json`: encrypted current vault.
- `vault.previous.json`: immediately previous encrypted vault, retained for local recovery.
- `account.json`: salted scrypt password verifier; contains no plaintext password.
- `pc-config.json`: optional private phone address.

The vault passphrase is held in the browser while unlocked and is not saved on the PC server. PC login sessions expire after 30 minutes without server activity or 12 hours total, and all expire after restarting the server. MTCS also retains its 15-minute vault lock behavior.

**Enable Startup.cmd** starts MTCS when you sign in to Windows. **Disable Startup.cmd** removes that startup entry. Keep the application folder in place after enabling startup. Closing the MTCS window or pressing Ctrl+C stops the server.

## First-build limits and validation

This is an initial portable Windows client with a browser interface, rather than an installer or native tray application. Android remains the working Gmail/OCR intake surface. The new PC server does not enable the old optional desktop Gmail/Python OCR endpoints. Original Android attachment transfer/viewing and synchronization while Android is closed or locked are not included. Case records and attempts synchronize when the Android vault is unlocked.

Automated tests cover password setup, private-origin restrictions, session expiry/logout, login throttling, CSRF checks, encrypted persistence, stale-edit rejection, simultaneous writes, restart behavior, JSON/ZIP backup reading and the existing MTCS rules. The Windows runtime's checksum and PE executable format are checked. Windows launching, actual Tailscale pairing and installation on the owner's devices require the owner's PC and phone.
