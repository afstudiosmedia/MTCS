# MTCS synchronization — Android 0.1.15 / PC 0.1.1

Both applications keep durable encrypted records. The Windows client stores its vault on the PC and opens locally without internet. Android keeps its own vault, so it can start and record attempts when the PC is powered off, asleep or unreachable.

Each app opens with its last saved/synchronized records. Changes made while the devices are disconnected reach the other app after they can connect again. The PC cannot receive new phone changes while powered off.

## Update and connect

1. Install MTCS 0.1.15 over the existing Android installation. It uses the same signing identity; keep your existing vault.
2. Close the old PC client, extract PC 0.1.1 into a permanent folder, and start **Start MTCS.cmd**. If startup was enabled, run **Enable Startup.cmd** from the updated folder. Its existing vault and PC login remain in `%LOCALAPPDATA%\MTCS-PC`.
3. If phone access has not been configured, run **Enable Phone Access.cmd**. Keep Tailscale connected on both devices.
4. Unlock Android MTCS. Open **More → Security & backup → Synchronization → Connect / synchronization settings**.
5. Enter the private HTTPS phone address shown on the PC and the **PC login password**. If the PC vault uses a different vault passphrase from Android, enter the **shared PC vault passphrase** as well. Otherwise leave that field blank.
6. Choose **Connect and synchronize**. Initial synchronization combines records by their existing MTCS identifiers. It does not replace one entire vault with the other. Records created independently with different identifiers remain separate.

The PC login password authorizes pairing and is not saved on the phone. A separate revocable device token and the last common snapshot are stored encrypted with the phone's vault passphrase. The server stores only a hash of each token. On the PC, **Security & backup → Synchronization → Sync settings / devices** lists paired devices and lets you remove one.

## Automatic and manual synchronization

Android checks shortly after vault unlock, after local changes, when the app returns to the foreground, when a connection returns, and about once a minute while unlocked. **Sync now** starts an immediate check. Synchronization requires the vault to be unlocked; this release does not perform background synchronization while the app is closed or locked.

The PC browser checks its local server approximately every 15 seconds while unlocked. It defers refreshing while a form or dialog is open so entered data is not discarded. PC case records can be edited without internet; reconnecting the phone later brings its changes across.

Unreachable PC requests run outside the phone's local-save queue. An offline or stalled connection cannot block saving a service attempt. The last common snapshot is retained across app restarts so the next connection can reconcile offline work.

## Conflict review and deletions

Independent field edits and new attempts merge automatically using stable MTCS record identifiers. Neither device's clock is used to choose a winner. If both devices changed the same field, or one deleted a record that the other edited, choose **This device** or **PC** for each item in **Review sync conflicts**. No synchronized vault is uploaded until all conflicts are resolved.

If the PC changes again after a review was displayed, the newer conflict must be reviewed again. A deleted record stays deleted when the other device has not edited it. Identical retry uploads do not duplicate attempts, including when a server saved a change but its acknowledgement was lost.

When newly combined attempt histories change the facts behind completed return work, the return reopens and saved affidavit drafts are marked outdated. Review those records before generating or reporting a new return. Client-portal reporting remains manual.

## What is included

Case and client records, detainer batches, attempt results and notes, reporting flags, return/affidavit data and shared profile information synchronize through the encrypted vault. Android document-job queues and native document keys remain local to their device.

**Scanned original attachment files do not transfer in this release.** Keep Android originals and complete encrypted backups. Their record references may be synchronized, but the PC does not claim those original files are available there.

Restoring an Android backup clears its pairing baseline and asks you to reconnect. This avoids interpreting an older restored vault as a request to delete newer PC records. Removing a pairing or signing out does not delete locally saved case records.

## Access and recovery

Use only the configured private Tailscale HTTPS address, on port 8443 or standard HTTPS. Android's native network policy permits just the MTCS sync endpoints on private `.ts.net` addresses; other embedded-network requests retain the existing restrictions. The server rejects wrong origins, unauthenticated device requests, invalid encrypted envelopes and stale revisions.

Continue exporting encrypted backups. The PC retains its immediately previous encrypted vault as an additional local recovery copy. Neither the PC login password nor a pairing token replaces the vault passphrase needed to decrypt records.
