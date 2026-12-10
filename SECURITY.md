# Security Policy

RainShadow is an **offline-first, local-only** preparedness application designed to store sensitive household data (medical profiles, emergency contacts, supply caches, and radio configurations) strictly on hardware you control. This document describes RainShadow's security architecture, threat model, known limitations, and how to report vulnerabilities responsibly.

---

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `0.1.x` (`main`) | Yes |

---

## Reporting a Vulnerability

**Please do not report security vulnerabilities in public GitHub Issues or Pull Requests.**

Use GitHub's built-in **Private Vulnerability Reporting** ([Security → Advisories → Report a vulnerability](https://github.com/AssiduousPanda/RainShadow/security/advisories/new)) to disclose issues privately. Please include:
- Affected package (`@rainshadow/core`, `@rainshadow/server`, `@rainshadow/web`, or `@rainshadow/desktop`)
- Reproduction steps or proof-of-concept
- Potential impact (e.g., local data exposure, cross-origin access, desktop sandbox escape)

We aim to acknowledge reports within 72 hours and publish a patched release with coordinated credit.

---

## Security Architecture & Threat Model

### 1. Zero-Cloud & Air-Gap Isolation
- **No Telemetry, No Accounts, No Cloud Sync:** RainShadow never transmits user data, analytics, or crash reports to any external server.
- **Air-Gap Mode:** Enabling **Air-Gap Mode** in *Household → Settings* disables GitHub Releases auto-update checks and installs an Electron `session.webRequest` filter blocking all outbound non-loopback network requests.

### 2. Local API & Browser Defense-in-Depth (`@rainshadow/server`)
RainShadow binds exclusively to loopback (`127.0.0.1`) on an ephemeral port (in Desktop mode) or `4177` (in CLI mode) and enforces:
- **Anti-CSRF / Cross-Origin Lock:** Wildcard CORS (`*`) is disabled. Requests with an `Origin` header are rejected (`403 Forbidden`) unless the origin matches the exact local RainShadow loopback origin (or local dev server).
- **DNS Rebinding Protection:** The HTTP `Host` header must resolve strictly to `127.0.0.1`, `localhost`, or `[::1]`.
- **Path Traversal Protection:** Raw URLs containing `..`, `%2e%2e`, or `%5c` are rejected (`403 Forbidden`), and all static file lookups verify strict directory containment inside `packages/web/dist`.
- **Request Size Limits:** JSON request bodies are capped at **2 MB** (`413 Payload Too Large`) to prevent local memory exhaustion.
- **Strict Response Headers:** All responses include `Content-Security-Policy` (`default-src 'self'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer`. API responses set `Cache-Control: no-store` so medical and household records are not cached to browser disk.

### 3. Electron Desktop Sandboxing (`@rainshadow/desktop`)
- Renderer runs with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, and `allowRunningInsecureContent: false`.
- All popup windows (`window.open`) are denied, and `will-navigate` blocks navigation away from the local RainShadow loopback origin.
- Browser permissions are denied by default except `media` (webcam/microphone for the local Optical & Audio Morse decoder) strictly on the local RainShadow origin.

### 4. Input Sanitization & Database Safety (`@rainshadow/core`)
- **Parameterized SQL:** All SQLite queries use bound parameters (`node:sqlite` prepared statements).
- **FTS5 Query Hardening:** Full-text search strips FTS5 operator syntax and falls back safely to parameterized `LIKE` queries on malformed inputs.
- **CSV Formula Injection Mitigation:** The Baofeng BF-F8HP CHIRP CSV auto-fixer strips leading spreadsheet formula triggers (`=`, `+`, `-`, `@`, `\t`, `\r`) from text columns (`Name`, `Comment`) before exporting `-fixed.csv`.

### 5. Local Data Storage & Physical Security (Known Limitations)
- **At-Rest Storage (v0.1.x):** Your SQLite database (`rainshadow.db`) is stored in your OS user profile (`%LOCALAPPDATA%\RainShadow\data` on Windows) or `./data` in Portable USB mode. On Windows, rely on **BitLocker full-disk encryption** and a strong Windows account password to protect local data at rest.
- **Planned Hardening (Phase 2/3):** Optional passphrase-protected **SQLCipher (AES-256)** encryption for sensitive tables (Household Medical Profiles, FCC License Vault, Cache Waypoints) while keeping emergency First Aid Fast Cards readable without unlocking.
- **Never Commit Personal Data to Git:** If you fork RainShadow, keep personal files (`rainshadow.db`, FCC license PDFs, personal CHIRP CSVs) outside the repo. `.gitignore` blocks these patterns by default.

---

## Installer Integrity & Code Signing Status

- **Public Reproducible CI Builds:** Official Windows installers (`RainShadow Setup <version>.exe`) are built directly from tagged commits via public [GitHub Actions](https://github.com/AssiduousPanda/RainShadow/actions) with least-privilege permissions (`contents: read` for tests/PRs; `contents: write` only on tagged releases).
- **Current Signing Status:** `v0.1.x` installers are **currently unsigned** open-source builds. Windows SmartScreen may display a one-time *"Windows protected your PC"* prompt (*More info → Run anyway*).
- **Verifying Downloads:** Every GitHub Release includes `latest.yml` containing the base64-encoded **SHA-512** hash of the installer. You can verify a downloaded `.exe` locally in PowerShell before running it:
  ```powershell
  [Convert]::ToBase64String([System.Security.Cryptography.SHA512]::Create().ComputeHash([IO.File]::ReadAllBytes("RainShadow Setup 0.1.0.exe")))
  ```
  Compare the output directly against `sha512:` in `latest.yml` on the GitHub Release page.

---

## Medical & Radio Disclaimers

- **Medical Information:** Bundled first-aid and field-medicine guides are derived from public-domain references (such as US Army TC 4-02.1 and CDC/WHO standards) for educational and emergency-preparedness purposes only. They are not a substitute for professional medical training or emergency services (`911`).
- **Radio & RF Compliance:** Users are solely responsible for operating handheld transceivers (such as the Baofeng BF-F8HP) and LoRa/Meshtastic devices in compliance with applicable FCC Part 95/97 or local telecommunications regulations.
