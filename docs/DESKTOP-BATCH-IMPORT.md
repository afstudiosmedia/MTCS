# MTCS PC 0.1.2 — ServeManager batch import

## Update the desktop app

1. Extract the complete MTCS-PC-0.1.2-Update.zip into a folder.
2. Save your work and close the existing MTCS server window.
3. Double-click **Update installed MTCS.cmd**. It verifies the packaged file checksums, updates the per-user installation in `%LOCALAPPDATA%\Programs\MTCS`, and reopens MTCS. Your vault, login and pairing records live separately in `%LOCALAPPDATA%\MTCS-PC`.
4. If MTCS was previously run as a portable app, use **Start MTCS.cmd** in this new extracted folder instead. It uses the existing PC data location.

The updater refuses to update while the installed MTCS process is running. It does not stop other Node processes or delete data. This session builds and verifies the update package; it cannot execute it on the owner's physical Windows computer.

## Add the browser scanner once (Chrome or Edge)

1. Open your browser's Extensions page: `chrome://extensions` in Chrome or `edge://extensions` in Edge.
2. Enable **Developer mode**, click **Load unpacked**, and choose the **ServeManager Scanner** folder from this extracted update.
3. Pin **MTCS ServeManager Import** to the browser toolbar if convenient.

The scanner requests `activeTab` and `scripting`. It has no permanent website permission, cookie access, cloud service, telemetry or stored password. Clicking its toolbar action grants temporary access to the selected tab. It reads only the ServeManager Jobs list and detail pages through same-origin GET requests; it never clicks or submits accept, decline, edit, archive, attempt or reporting controls.

## Scan and import the current company's jobs

1. Sign into the correct company account on ServeManager's **desktop Jobs list**. Set the desired filter (normally Active). The scanner processes the current filtered list, including pagination, up to 200 jobs; narrow filters for larger lists.
2. Click the scanner toolbar icon. Enter a clear company/account label and a transfer passphrase of at least 10 characters, then repeat it.
3. Choose **Scan listed jobs**. Keep the panel open until its encrypted JSON file downloads. Closing the panel before completion may prevent the download; no partially completed batch is imported.
4. Open MTCS. Under **Clients & portals**, add or select that company account with reporting system **ServeManager**.
5. Choose **Import assigned job → Import encrypted job batch**. Select the downloaded file and enter the same transfer passphrase.
6. Review the company label, original job numbers, recipient, primary service address, deadlines and other fields. Correct or exclude any new job before confirming the company and choosing **Import reviewed jobs**.

Existing company + original-job-number records are kept unchanged, including attempts and reporting history. The same job number under another company remains separate. The batch is saved atomically: if a selected new job fails validation, none of that batch's new assignments are added. Existing manual records with a matching court case reference require separate linking rather than an automatic merge.

A court case number absent from ServeManager stays blank. The assignment displays its original job number, remains searchable by that number and can be edited without inventing a court reference.

## Scope and limits

The scanner downloads an AES-GCM encrypted transfer file using the same PBKDF2 settings as the existing MTCS vault. Job data is read inside the user's browser and decrypted inside MTCS; it is not uploaded to an external service. Source URL query parameters, session cookies, passwords and page HTML are not included in the transfer. Temporary plaintext fields remain in browser memory while scanning/reviewing; only the encrypted transfer is written to disk.

This is a user-started importer. It does not continuously synchronize, log attempts in ServeManager, download attachments or import historical attempt records. Original documents remain available through their source portal and can be handled through the existing document workflow. A company/login change requires a separate scan and the matching MTCS company entry. The scanner label and destination-company checkbox are user confirmations, not an independently verified account identity.

The known desktop page layout is required. Sign-in redirects, missing recipients/addresses, unreadable job counts, count mismatches, invalid links, repeated pagination or changed job identity stop the scan instead of creating a supposedly complete partial batch. Each page read has a timeout. The passphrase is cleared from the scanner UI after successful encryption and is not saved.

## Validation

Automated tests use fictional case information. Desktop browser checks cover four jobs across two pages, exclusion of the notifications table, GET-only traversal, login interruption, encrypted batch review, missing court number, repeated-import preservation, editing and encrypted reopen. Existing single-job import, PC client, shared-vault synchronization and attempt tests are retained. Physical Windows launching/updating and real extension execution require the owner's computer.
