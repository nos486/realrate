# Account-wide end-to-end encryption (E2EE)

Persian: [../E2EE_VAULT.md](../E2EE_VAULT.md)

End-to-end encryption is **mandatory for every account** and encrypts all financial data before it is sent:
portfolios (holdings, transactions and custom categories), loans (with installments and extra payments), incomes (with fixed-income rules), cheques (with their tracking history), expenses and their sections, accounts and the transfers between them, subscriptions, and the user's categories.
The Android app encrypts on the phone in the same way, and its offline copy is ciphertext too.
The server stores only ciphertext and the passphrase never leaves the device.

> [!CAUTION]
> **The passphrase cannot be recovered.** If it is forgotten, the encrypted data is lost for good.

**Mandatory** (`api/src/lib/encryptionGate.js`):
- A **new user** lands on the home; the sections that hold none of their records (home, market, news, tools, settings: `shared/vault/vaultFreeTabs.js`) open without a passphrase. Opening any other section, or «ساخت رمز» on the home, shows the passphrase screen (`VaultSetupScreen`), where they must create an encryption passphrase before recording anything; until then the server refuses every save with `403 ENCRYPTION_REQUIRED`. Setting it up creates the account's first portfolio with its own key (`shared/vault/defaultPortfolio.js`): the server never creates a portfolio without one.
- There is no plaintext copy of any record and no plaintext route: every record is a vault record. The tables from before encryption became mandatory, the accounts that never set it up and the portfolios still behind their own older passphrase were removed once (`ONE_TIME_CLEANUPS` in `repositories/d1Schema.js`, 2026-10).
- Encryption **can't be turned off**: `DELETE /api/vault` and the restore route are refused with `403 ENCRYPTION_MANDATORY`, and a portfolio can't go back to plaintext. Only the passphrase can be changed.

---

## 1. Key hierarchy

```text
passphrase ──PBKDF2 (SHA-256, 600,000 rounds, random salt)──▶ KEK
KEK ──unwraps──▶ account data key (random, 256-bit)           ← on the server only wrapped
account data key ──unwraps──▶ each portfolio's key (random, 256-bit)  ← wrapped on the portfolio
account data key ──encrypts──▶ loan, income, fixed-income, cheque, expense, expense-section, account, transfer, subscription and category records
portfolio key ──encrypts──▶ that portfolio's holdings, transactions and categories
```

- Everything is `AES-GCM-256` with a random 12-byte IV, in the format `enc:e2ee:v1:<Base64(IV + CipherText + Tag)>`.
- **Changing the passphrase** only re-wraps the account data key with the new KEK; no data is re-encrypted.
- AES-GCM is authenticated: a wrong passphrase never yields a "wrong but valid" key; unwrapping fails.
- Opening records is cheap on repeat: the browser keeps the plaintext of ciphertexts it already opened (per key, in memory only, never persisted), and decrypts lists in batches of 64 with the native base64 codec when available. A ciphertext never changes meaning (each has its own IV), so the cache needs no invalidation.
- **A separate key per portfolio** lets one portfolio be shared without exposing anything else.

Code: `web/src/lib/e2ee.js` (primitives) and `web/src/shared/vault/` (state, migration, storage).

## 2. What the server stores

| Data | Storage |
| :--- | :--- |
| Salt and the wrapped data key | Table `user_vaults` (a row = encryption on) |
| Loans, incomes, cheques, holdings, transactions, portfolio categories, expense sections, expenses, accounts, transfers, subscriptions and categories | Table `vault_records`: the encrypted `payload`, plus `record_date` (the main date, plaintext) and `parent_id` (the portfolio for holdings, transactions and portfolio categories; the section for expenses) |
| Portfolio key | `portfolios.e2ee_wrapped_key` |

**Standard:** everything is encrypted except **one main date** per record, so the server can search and filter by date range:

| Kind | Plaintext date (`record_date`) |
| :--- | :--- |
| Income | Date received |
| Cheque | Due date |
| Loan | Date the loan was received |
| Portfolio holding | Purchase date |
| Portfolio transaction | Transaction date (Shamsi converted to Gregorian) |
| Portfolio categories (`portfolio_layout`) | None (empty) |
| Risk-tolerance result (`risk_profile`, one per portfolio) | None (empty) |
| Expense section (`expense_group`) | Day created |
| Expense (`expense`) | Expense date |
| Account (`bank_account`) | Day created |

Holdings, transactions and custom portfolio categories are encrypted with **that portfolio's key** (not the account key), so a share link that carries the portfolio key in `#k=` still works and shows the decrypted custom categories. Rows still in the old tables (`portfolio_holdings` and `transactions`) move to `vault_records` the first time the portfolio is opened; each move deletes the old row in the same server batch.

`GET /api/vault/records/:kind?from=YYYY-MM-DD&to=YYYY-MM-DD&parent=...&order=desc&limit=20&offset=0` filters, sorts and pages on this metadata only. The incomes and transactions pages make **one** query per period (a year by default), and the same result builds both the 20-row list and the totals and charts; nothing is fetched twice or outside the period. Because amounts are encrypted, totals and charts (including the monthly income chart) are computed in the browser from that period's records, never from more than the period, and search or filters on encrypted fields (like the transaction type) also run in the browser on the same period. Portfolio holdings need the whole transaction history, so the full history is read only for the holdings page and the stock check in the sell form.

Records whose date is empty or not yet Gregorian (`?undated=1`) are found once per tab before the first period query and saved again with the same ciphertext and the right date (no re-encryption); others are fixed whenever they are read.

**Not encrypted:** these dates, portfolio names, custom bank names, record counts and created/updated times.

The server accepts no plaintext data: without encryption `403`, and with encryption on, creating a plaintext loan, income, cheque or portfolio is `409` (so an old version of the app can't leak data).

### What an income or an expense holds

- An income (validated by `api/src/domain/incomeDocument.js` `validateIncome`, wrapped by `vaultIncomes.parseIncomeInput`) and an expense (`api/src/domain/expenseDocument.js`) hold their amount in their own `currency`: `IRT` (toman), `USD`, `EUR`, `TRY` or `AED` (`api/src/domain/currencies.js`). **No exchange rate is stored in them.** Their value in tomans or dollars is computed in the browser at their currency's rate on the record's day, read from the daily price history (`GET /api/prices/history`); the forms show that rate read-only.
- An income's cheque, bank-credit and bank-SMS links are kept only on a toman income.
- The one place a price is stored is a portfolio transaction a record writes (a foreign expense paid from a portfolio, an expense put into an asset, an income sold from a portfolio) — a ledger's unit price, taken from the same history when the record is saved (`shared/vault/recordRates.js` `tomanRateOn`) and encrypted with that portfolio's key.
- **One-time cleanup:** older expenses stored a rate (`usdRate`, `rate`: `LEGACY_RATE_FIELDS`). It is never read, and it is dropped on every save or move of an expense and once from every stored expense: after the vault is unlocked, `SpendingBackfill.jsx` runs `runStoredRateCleanup` (`shared/vault/spendingBackfill.js`) once per user on each device (not in the read-only demo, and only with the expenses feature), which calls `vaultExpenses.dropStoredRates` to re-encrypt and store again only the expenses that still have one, in batches. It is temporary and safe to run more than once.

### Incremental sync (the app's offline copy)

- Deleting a record leaves a "tombstone" in `vault_tombstones` (deleting a portfolio does so for its holdings and transactions too); saving the same record again removes it. Tombstones older than 180 days are deleted.
- `GET /api/vault/sync?cursor=` returns every change after the cursor, ordered by `(updated_at, kind, id)`, a page at a time: saved records (the same ciphertext) and deletions. The index `idx_vault_records_updated` keeps this fast for any number of users and records (only new changes are read, never all the data).
- `epoch` = the vault's creation time; if it changes (e.g. the demo account is reset) or `reset` comes back, the device clears its copy and syncs from scratch.
- The server still only sees and returns ciphertext.

## 3. Loan calculations in the browser

The server can't compute on encrypted data, so every loan operation runs in the browser:

- Each loan is a "document": `{ loan, states, extraPayments }`, stored as one encrypted record.
- The engine `api/src/domain/loanDocument.js` (shared with the web app) is the only implementation of the loan rules; the server has no loan logic.
- `loanApi.js`, `incomeApi.js` and `chequeApi.js` (in `features/`) are the encrypted stores' functions (`shared/vault/vaultLoans.js`, `vaultIncomes.js`, `vaultCheques.js`; expenses and accounts use `vaultExpenses.js` and `vaultAccounts.js`).
- Cheques validate with `api/src/domain/chequeDocument.js`.
- The rules are tested on the engine (`tests/unit/loanRules.test.js`).

## 4. Setting up encryption

**Setting up** (`VaultEnableForm`):
1. A data key is created, wrapped with the passphrase and saved in `user_vaults` (`createVault`).
2. The first portfolio is created with its own random key, wrapped with the account key (`ensureDefaultPortfolio`); a portfolio page opened with no portfolio creates it too.

There is no way back once enabled.

## 5. Session and lock

- After unlocking, the data key is kept in the tab's `sessionStorage` so a refresh doesn't ask again; closing the tab, "lock", signing out or the idle limit clears it.
- **Auto-lock** (`shared/vault/autoLock.js`): after a per-device idle time (1, 5, 15, 60 minutes or never; default 15 on the site, 5 in the app) without input in a visible tab, the vault locks; a hidden tab or a backgrounded app counts as idle. The kept session records when it was last used and is not restored after that limit.
- **KDF cost**: the salt names its rounds (`pbkdf2$600000$<base64>`, `lib/e2ee.js`); a bare salt is from before and means 100,000. Such a vault is re-wrapped with a new salt on its next passphrase unlock (same data key, no record re-encrypted); the fingerprint secret saved before keeps working on that device.
- **Fingerprint (Android app)**: the unlocked data key (not the passphrase) is encrypted with an Android Keystore key that works only right after a fingerprint check (`BiometricVaultPlugin`, `shared/native/biometricUnlock.js`). Changing the passphrase, another account, or a change to the phone's fingerprints invalidates it — see [ANDROID.md](ANDROID.md#fingerprint).
- **Passkey (website)**: in a browser the same secret is kept by `shared/vault/passkeyVault.js` (same calls as `BiometricVault`; `biometricUnlock.js` picks one). Turning it on makes a WebAuthn passkey (user verification required: fingerprint, face, Windows Hello, Touch ID, a phone or a security key) with the PRF extension; the PRF output for a random salt, through HKDF-SHA-256, is the AES-GCM key of the secret. Only the ciphertext, the salt and the credential id are kept, in this browser's localStorage; nothing reaches the server and the passkey never signs in. A passkey or browser without PRF is refused. Unlocking asks for the passkey and arms the auto-lock like a passphrase unlock. A changed passphrase or a passkey that no longer gives the same output turns it off; signing out and a vault reset forget it.
- While locked, pages show an unlock card and no data is loaded into memory.

### Forgotten passphrase: reset

The encryption passphrase is stored nowhere and can't be recovered. Someone who forgot it starts over from "account settings → end-to-end encryption → forgot your encryption passphrase?" (or "forgot the passphrase?" on the unlock card) (`VaultResetSection.jsx`):

- The list of what will be deleted is shown; the user types «حذف همه اطلاعات» ("delete all data") and, if the account has a sign-in password, enters it too (checked by the server as well, rate limited).
- `POST /api/vault/reset` deletes the vault and **all** of the user's financial data in one batch: portfolios, custom banks, every encrypted record, tombstones and reminders. The account, sign-in and home layout stay. Not allowed for the demo account.
- The browser clears the key, the phone's offline copy and the fingerprint or passkey, and starts again at the encryption setup screen with a new passphrase.
- Other devices: each record is saved with `vaultEpoch` (the creation time of the vault whose key encrypted it); after a reset, a save with the old key is refused (`409 VAULT_CHANGED`, or `VAULT_DISABLED` until a new vault exists) and that tab reloads the vault. Devices rebuild their offline copy from the new `epoch`.

## 6. Sharing an encrypted portfolio

The share link carries that portfolio's key in the `#k=...` fragment. Browsers never send the fragment to the server;
the public page `/p/:slug` reads the key from the link and decrypts the data in the viewer's browser.
Without the full link nothing is shown.

## 7. The demo account and public encryption

For the demo account (the public demo for visitors) the E2EE vault is kept intact, so the server's encryption gate, the client layer and the encrypted data model all work with no special or unsafe paths:
- The demo data isn't confidential, so **the demo vault's passphrase is public**.
- The server returns it only in the auth response of demo sessions (`/api/auth/me`), never to regular sessions.
- The frontend opens the demo vault automatically with it (`unlockVault(demoVaultPassphrase)`); no passphrase prompt, and the vault setup or lock banners are hidden for demo users.
- While the admin edits the demo, if the vault doesn't exist yet it is created with the same public passphrase (`createVault(demoVaultPassphrase)`).
- When the admin returns to their own account, the demo vault is reset and locked, and all its keys and encrypted data are cleared from memory and `sessionStorage`.

## 8. API

Details in [API.md](../API.md#end-to-end-encryption-vault-protected).

## 9. AI cheque scanning

- **One-time, unencrypted processing**: cheque scanning sends the cheque image once, unencrypted (`multipart/form-data`), to `POST /api/cheques/scan`, and the server sends it to Gemini (Google) to read. The user is told this before scanning.
- **Explicit exemption in the encryption gate (`encryptionGate.js`)**: the endpoint only processes and is stateless — it **stores nothing on the server or in the database** — so it is explicitly exempted from the ciphertext requirement (`path === '/api/cheques/scan'`).
- **No image or text storage**: the uploaded image and the model's output are never stored in any database, cloud storage or log.
- **The saved cheque stays confidential**: the extracted values only prefill the cheque form in the browser. The user reviews and edits them and chooses the cheque type. On save, the cheque is end-to-end encrypted (AES-GCM-256) with the vault key like any other and its ciphertext goes to `vault_records`. The server has no access to the final cheque data.

## 10. What the server sees for reminders

To send due reminders (the server's daily email, the Android app's local notifications, and Web Push), a minimal plaintext index is stored in the `vault_reminders` table:

- **What the server sees:**
  - how many loans, cheques and subscriptions each user has (`kind`)
  - the next due date and the repeat interval (`due_date` and `interval_months`: a loan's installments, a subscription's cycle)
  - the number of installments left on a loan (`remaining`)
  - whether a record's reminder is muted (`muted`)
  - a cheque's direction (issued or received), only when the user turned on «نوع چک در ایمیل بیاید» in the settings
- **What is stored on the server for browser notifications (sealed Web Push):**
  - the fully encrypted notification (`sealed_payload`, 256-bit AES-GCM) and its delivery date (`fire_date`). The decryption key is in the browser's IndexedDB and never sent to the server; the server only hands the opaque payload, untouched, to the push service.
- **What happens for Android notifications:**
  - all the computing and scheduling runs offline on the user's device, and nothing is sent to the server.
- **What the server never sees:**
  - amounts, titles, bank names or counterparties. All of these stay encrypted on the client.
