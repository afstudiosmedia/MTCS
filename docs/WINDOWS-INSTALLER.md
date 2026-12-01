# MTCS PC Windows installer

The setup executable installs the verified MTCS PC 0.1.1 client for the current Windows account. It includes the existing Windows x64 runtime and client interface, so a separate Node installation is unnecessary.

1. Close any running MTCS PC server window.
2. Run `MTCS-PC-0.1.1-Setup-Windows-x64.exe` and complete the wizard.
3. Open **Start menu → MTCS → MTCS PC**, or use the desktop shortcut.
4. Reuse the existing PC login and vault passphrase. Existing phone pairing remains stored in the same data folder.

The setup wizard offers a desktop shortcut and optional startup when signing in to Windows. An existing startup entry is detected and updated to the installed location. The Start menu also includes phone-access and startup helpers, a setup guide and an uninstaller.

Application files are installed under `%LOCALAPPDATA%\Programs\MTCS`. Vaults, login and synchronization settings remain under `%LOCALAPPDATA%\MTCS-PC`. The installer does not reset or migrate these records. Uninstall removes only its known application files, shortcuts and installer registry entries; it leaves case data, login and pairing files in place. Unknown files in the application folder are retained too.

The existing browser interface and server window are preserved. Keep the server window running for PC use and phone synchronization. The installer does not stop other Node applications, modify Cade, change phone pairing or reconfigure Tailscale.

## Build and verification

`tools/package-windows-installer.py` accepts a checksum-verified portable ZIP and compiles a per-user NSIS setup executable. It checks all original package-file hashes and adds only the MTCS icon and installer-specific guidance. `tools/verify-windows-installer.py` extracts the compiled executable, checks every embedded payload file, checks the current-user execution manifest and audits the explicit uninstall deletion list.

The setup and uninstaller compile with NSIS 3.11, with warnings treated as errors. All 55 embedded payload files match their expected hashes. The executable contains a current-user `asInvoker` execution manifest. Installer SHA-256: `98f68e6fd6b82c30313dc8dc769752e00dbb211ce5a52f1a006966e00c04b3de`. Archive integrity and all embedded file hashes are verified. This is packaging of the previously verified 0.1.1 client; application code, vault format, runtime and Android compatibility are retained.

The installer is not Authenticode-signed. Compilation, payload extraction and deletion-policy checks run on Linux. Actual Windows installation, shortcut launching, running-app retry behavior and uninstall still require a Windows device check.
