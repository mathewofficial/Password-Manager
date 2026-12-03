# Vaultly

A private, end-to-end encrypted password manager in plain HTML, CSS and JavaScript. No build step, no dependencies, no server-side storage.

## Run it

```bash
node server.js          # → http://localhost:5173   (or: node server.js 8080)
```

Any static server works (`python3 -m http.server`), but **passkey unlock needs a secure context** (`https://` or `http://localhost`), so don't open `index.html` from `file://`.

Run the crypto/TOTP/vault tests: `node tests/core.test.js`

## What's inside

| Feature | Where | Notes |
|---|---|---|
| **Accounts** | `js/vault.js`, `js/views/auth.js` | Multiple accounts per device. Master password **+ 128-bit Secret Key** (like 1Password's two-secret model). Emergency Kit (print/download), encrypted backup & restore, change master password, brute-force throttling. |
| **Passwords** | `js/views/editor.js`, `detail.js`, `generator.js` | Logins with multiple URLs, custom (hidden) fields, notes, password history, large-type view, strength meter, generator (password / passphrase / PIN), clipboard auto-clear. |
| **Authenticator codes** | `js/totp.js`, `js/live.js` | RFC 6238 TOTP (SHA-1/256/512, 6–8 digits, any period). Add via setup key, `otpauth://` link, QR image, or camera. Live countdown ring + "next" code. Verified against the RFC test vectors. |
| **Passkeys** | `js/passkeys.js` | *Stored passkeys:* ECDSA P-256 credentials kept encrypted in the vault; "Test sign-in" runs a real WebAuthn-format assertion and verifies it. *Unlock passkey:* a genuine WebAuthn credential (Touch ID / Windows Hello / security key) using the **PRF extension** to wrap your vault key. |
| **Watchtower** | `js/watchtower.js` | Weak, reused, old, http-only, missing-2FA, plus optional breach check via the HIBP range API (k-anonymity: only 5 hash characters leave the device). |
| **Organisation** | `js/app.js` | Vaults (folders), favorites, categories, search (`/`), sort, trash with 30-day auto-purge. |
| **Import / export** | `js/csv.js` | CSV import (1Password / Chrome / Bitwarden style), CSV export with formula-injection guard. |
| **Polish** | `css/` | Light / dark / auto, six accent colours, responsive (three-pane → single-pane on phones), keyboard navigation, focus traps in dialogs, reduced-motion support. |

## Security design

```
master password ─PBKDF2-SHA256 (650k)─┐
                                      ├─HKDF→ Unlock key ─AES-GCM→ wraps Vault Key
Secret Key (128-bit, device-local) ───┘
Vault Key (random 256-bit) ─AES-GCM→ every item, individually (AAD = account:item id)
Device passkey (WebAuthn PRF) ─HKDF→ second key that also wraps the Vault Key
```

- Everything is encrypted before it touches IndexedDB; the test suite and the browser test both assert no plaintext is stored.
- A strict Content-Security-Policy (`script-src 'self'`, no inline script or style) is set in `index.html`.
- Auto-lock on inactivity, optional lock when the tab is hidden, `Ctrl/Cmd+Shift+L` to lock instantly.

## Honest limits

This is a complete, working app, but it is a **single-device, browser-local** vault, not a hosted service:

- No sync between devices. Use *Settings → Encrypted backup* and restore on another device with your Secret Key.
- No browser extension, so it can't autofill other sites; stored passkeys can't be offered to websites automatically (that needs an extension or OS credential-provider integration).
- Browser storage can be cleared by the user or the browser. **Keep backups and your Emergency Kit.**
- It hasn't had an independent security audit. For real-world secrets, use an audited manager.

## Structure

```
index.html          app shell + CSP
server.js           zero-dependency static server
css/                base (tokens, themes) · components · layout · views
js/                 util · crypto · totp · generator · strength · passkeys · storage ·
                    vault · watchtower · csv · scanner · icons · ui · live · app
js/views/           components · generator · watchtower · detail · editor · auth · settings
tests/core.test.js  RFC TOTP vectors, crypto round-trips, vault lifecycle, passkey signatures
```

## License

MIT — see [LICENSE](LICENSE).
