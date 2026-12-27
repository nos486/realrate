/**
 * d1Schema.js — The app's tables in Cloudflare D1 (SQLite)
 *
 * Created on first use (schema.repository.js ensureSchema), once per isolate: a new isolate asks
 * app_schema one question and runs the DDL only when it changed. Flags are 0/1 INTEGERs, times in
 * ms are INTEGERs, amounts REAL. `npm run db:schema` prints this schema as SQL.
 */

/**
 * @type {Array<{ name: string, columns: string[], ddl: string[],
 *   addColumns?: Array<{ column: string, sql: string }>, afterAddColumns?: string[],
 *   dropColumns?: string[] }>}
 */
export const APP_TABLES = [
  {
    name: "users",
    columns: ["id", "email", "name", "custom_name", "picture", "role", "share_slug", "share_password", "share_enabled",
      "created_at", "last_login", "login_count", "password_hash", "email_verified", "password_updated_at", "disabled",
      "google_linked", "home_layout", "is_demo"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        name TEXT,
        custom_name TEXT,
        picture TEXT,
        role TEXT DEFAULT 'user',
        share_slug TEXT UNIQUE,
        share_password TEXT,
        share_enabled INTEGER DEFAULT 0,
        created_at TEXT NOT NULL,
        last_login TEXT NOT NULL,
        login_count INTEGER DEFAULT 1,
        password_hash TEXT NOT NULL DEFAULT '',
        email_verified INTEGER NOT NULL DEFAULT 1,
        password_updated_at TEXT NOT NULL DEFAULT '',
        disabled INTEGER NOT NULL DEFAULT 0,
        google_linked INTEGER NOT NULL DEFAULT 0,
        home_layout TEXT NOT NULL DEFAULT '',
        is_demo INTEGER NOT NULL DEFAULT 0
      )`,
      "CREATE INDEX IF NOT EXISTS idx_users_last_login ON users(last_login DESC)",
      "CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at)",
      "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_one_demo ON users(is_demo) WHERE is_demo = 1",
    ],
  },
  {
    name: "sessions",
    columns: ["token", "user_id", "email", "name", "picture", "role", "created_at", "expires_at", "kind"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        email TEXT NOT NULL,
        name TEXT,
        picture TEXT,
        role TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        kind TEXT NOT NULL DEFAULT ''
      )`,
      "CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at)",
      "CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)",
    ],
  },
  {
    name: "settings",
    columns: ["id", "bubble_pct_full", "bubble_pct_half", "bubble_pct_quarter", "announcement", "maintenance_mode",
      "maintenance_message", "updated_at"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        bubble_pct_full REAL DEFAULT 15,
        bubble_pct_half REAL DEFAULT 20,
        bubble_pct_quarter REAL DEFAULT 25,
        announcement TEXT DEFAULT '',
        maintenance_mode INTEGER DEFAULT 0,
        maintenance_message TEXT DEFAULT '',
        updated_at TEXT
      )`,
    ],
  },
  {
    name: "portfolios",
    columns: ["id", "user_id", "name", "is_default", "share_slug", "share_password", "share_enabled",
      "e2ee_wrapped_key", "created_at", "updated_at"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS portfolios (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        is_default INTEGER DEFAULT 0,
        share_slug TEXT UNIQUE,
        share_password TEXT,
        share_enabled INTEGER DEFAULT 0,
        e2ee_wrapped_key TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      "CREATE INDEX IF NOT EXISTS idx_portfolios_user ON portfolios(user_id)",
    ],
    // The per-portfolio passphrase of the encryption that came before the account vault
    dropColumns: ["is_e2ee", "e2ee_salt", "e2ee_verifier"],
  },
  {
    name: "custom_banks",
    columns: ["id", "user_id", "name", "created_at"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS custom_banks (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
      "CREATE INDEX IF NOT EXISTS idx_custom_banks_user ON custom_banks(user_id)",
    ],
  },
  {
    name: "auth_tokens",
    columns: ["token_hash", "user_id", "purpose", "expires_at", "created_at"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS auth_tokens (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        purpose TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at TEXT NOT NULL
      )`,
      "CREATE INDEX IF NOT EXISTS idx_auth_tokens_user ON auth_tokens(user_id, purpose)",
    ],
  },
  {
    name: "user_vaults",
    columns: ["user_id", "salt", "wrapped_key", "version", "created_at", "updated_at"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS user_vaults (
        user_id TEXT PRIMARY KEY,
        salt TEXT NOT NULL,
        wrapped_key TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    ],
  },
  {
    name: "vault_records",
    columns: ["user_id", "kind", "id", "payload", "record_date", "parent_id", "created_at", "updated_at"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS vault_records (
        user_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        id TEXT NOT NULL,
        payload TEXT NOT NULL,
        record_date TEXT NOT NULL DEFAULT '',
        parent_id TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, kind, id)
      )`,
      "CREATE INDEX IF NOT EXISTS idx_vault_records_date ON vault_records(user_id, kind, record_date)",
      // A portfolio's items, ordered/filtered by their date in the same index (it also serves the
      // parent-only lookup, so the older parent-only index is dropped)
      "CREATE INDEX IF NOT EXISTS idx_vault_records_parent_date ON vault_records(user_id, kind, parent_id, record_date)",
      "DROP INDEX IF EXISTS idx_vault_records_parent",
      // Incremental sync (GET /api/vault/sync): a user's records in the order they changed
      "CREATE INDEX IF NOT EXISTS idx_vault_records_updated ON vault_records(user_id, updated_at, kind, id)",
    ],
  },
  {
    // Deleted vault records, so devices keeping a copy (the Android app's offline store) learn of
    // deletions made elsewhere; pruned after VAULT_TOMBSTONE_RETENTION_DAYS
    name: "vault_tombstones",
    columns: ["user_id", "kind", "id", "deleted_at"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS vault_tombstones (
        user_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        id TEXT NOT NULL,
        deleted_at TEXT NOT NULL,
        PRIMARY KEY (user_id, kind, id)
      )`,
      "CREATE INDEX IF NOT EXISTS idx_vault_tombstones_time ON vault_tombstones(user_id, deleted_at, kind, id)",
      // The hourly purge across all users (cronPolling.job.js) finds the old ones without a scan
      "CREATE INDEX IF NOT EXISTS idx_vault_tombstones_age ON vault_tombstones(deleted_at)",
    ],
  },
  {
    // Records first stored per user, limit and period (the free plan's monthly limit, lib/planLimits.js):
    // unlike counting the rows, it does not shrink when the user deletes a record
    name: "plan_counters",
    columns: ["user_id", "counter", "period", "n"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS plan_counters (
        user_id TEXT NOT NULL,
        counter TEXT NOT NULL,
        period TEXT NOT NULL,
        n INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, counter, period)
      )`,
    ],
  },
  {
    // Minimal plaintext index for due loan installments, cheques and recurring incomes
    name: "vault_reminders",
    columns: ["user_id", "kind", "record_id", "due_date", "interval_months", "remaining", "direction", "muted", "updated_at"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS vault_reminders (
        user_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        record_id TEXT NOT NULL,
        due_date TEXT NOT NULL,
        interval_months INTEGER NOT NULL DEFAULT 0,
        remaining INTEGER,
        direction TEXT NOT NULL DEFAULT '',
        muted INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, kind, record_id)
      )`,
      "CREATE INDEX IF NOT EXISTS idx_vault_reminders_due ON vault_reminders(due_date)",
      "CREATE INDEX IF NOT EXISTS idx_vault_reminders_cron ON vault_reminders(muted, due_date)",
    ],
  },
  {
    // Server-side email reminder preferences per account
    name: "alert_email_prefs",
    columns: ["user_id", "enabled", "sources", "lead_days", "send_overdue", "include_cheque_direction", "updated_at"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS alert_email_prefs (
        user_id TEXT PRIMARY KEY,
        enabled INTEGER NOT NULL DEFAULT 0,
        sources TEXT NOT NULL DEFAULT '["loan","cheque"]',
        lead_days TEXT NOT NULL DEFAULT '[1,0]',
        send_overdue INTEGER NOT NULL DEFAULT 1,
        include_cheque_direction INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      )`,
    ],
  },
  {
    // History of sent reminder emails to prevent duplicate digests
    name: "alert_email_sent",
    columns: ["user_id", "kind", "record_id", "due_date", "reason", "sent_at"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS alert_email_sent (
        user_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        record_id TEXT NOT NULL,
        due_date TEXT NOT NULL,
        reason TEXT NOT NULL,
        sent_at TEXT NOT NULL,
        PRIMARY KEY (user_id, kind, record_id, due_date, reason)
      )`,
      "CREATE INDEX IF NOT EXISTS idx_alert_email_sent_time ON alert_email_sent(sent_at)",
      "CREATE INDEX IF NOT EXISTS idx_alert_email_sent_user ON alert_email_sent(user_id)",
    ],
  },
  {
    // Web Push subscriptions registered by browser/PWA clients
    name: "push_subscriptions",
    // news_alerts: 1 when the browser wants a push for the news section's important news
    columns: ["device_id", "user_id", "subscription_json", "created_at", "updated_at", "news_alerts"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS push_subscriptions (
        device_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        subscription_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        news_alerts INTEGER NOT NULL DEFAULT 0
      )`,
      "CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id)",
    ],
    addColumns: [
      { column: "news_alerts", sql: "ALTER TABLE push_subscriptions ADD COLUMN news_alerts INTEGER NOT NULL DEFAULT 0" },
    ],
  },
  {
    // Sealed push reminder payloads scheduled for Web Push delivery on fire_date
    name: "push_reminders",
    columns: ["device_id", "user_id", "kind", "record_id", "due_date", "reason", "fire_date", "sealed_payload", "updated_at"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS push_reminders (
        device_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        record_id TEXT NOT NULL,
        due_date TEXT NOT NULL,
        reason TEXT NOT NULL,
        fire_date TEXT NOT NULL,
        sealed_payload TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (device_id, kind, record_id, due_date, reason)
      )`,
      "CREATE INDEX IF NOT EXISTS idx_push_reminders_fire ON push_reminders(fire_date)",
      "CREATE INDEX IF NOT EXISTS idx_push_reminders_user ON push_reminders(user_id)",
      "CREATE INDEX IF NOT EXISTS idx_push_reminders_dev ON push_reminders(device_id)",
    ],
  },
  {
    name: "user_activity",
    columns: ["user_id", "day"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS user_activity (
        user_id TEXT NOT NULL,
        day TEXT NOT NULL,
        PRIMARY KEY (user_id, day)
      )`,
      "CREATE INDEX IF NOT EXISTS idx_user_activity_day ON user_activity(day)",
    ],
  },
  {
    // The clients each user opens the app with (domain/clientInfo.js): the site, the Android app
    // and its latest version, when first and last seen
    name: "user_clients",
    columns: ["user_id", "platform", "app_version", "first_seen", "last_seen"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS user_clients (
        user_id TEXT NOT NULL,
        platform TEXT NOT NULL,
        app_version TEXT NOT NULL DEFAULT '',
        first_seen TEXT NOT NULL,
        last_seen TEXT NOT NULL,
        PRIMARY KEY (user_id, platform)
      )`,
      "CREATE INDEX IF NOT EXISTS idx_user_clients_platform ON user_clients(platform, last_seen)",
    ],
  },
  {
    // Active users per UTC day and client (user_activity is per day only)
    name: "client_activity",
    columns: ["user_id", "platform", "day"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS client_activity (
        user_id TEXT NOT NULL,
        platform TEXT NOT NULL,
        day TEXT NOT NULL,
        PRIMARY KEY (user_id, platform, day)
      )`,
      "CREATE INDEX IF NOT EXISTS idx_client_activity_day ON client_activity(day, platform)",
    ],
  },
  {
    // Groups of users (e.g. "pro"), made by the admin; a feature can be open only to some groups
    // (config/features.js, userGroups.repository.js). A system group can't be deleted.
    name: "user_groups",
    columns: ["id", "key", "name", "description", "allow_requests", "is_system", "created_at", "updated_at"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS user_groups (
        id TEXT PRIMARY KEY,
        key TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        allow_requests INTEGER NOT NULL DEFAULT 0,
        is_system INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      // The group the market page belongs to; users may ask to join it
      `INSERT OR IGNORE INTO user_groups (id, key, name, description, allow_requests, is_system, created_at, updated_at)
       VALUES ('grp_pro', 'pro', 'Pro', 'دسترسی به صفحه‌ی نرخ و حباب: قیمت‌ها، نمودار و شخصی‌سازی', 1, 1,
               '2026-10-04T00:00:00.000Z', '2026-10-04T00:00:00.000Z')`,
    ],
  },
  {
    name: "user_group_members",
    columns: ["group_id", "user_id", "added_at", "added_by"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS user_group_members (
        group_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        added_at TEXT NOT NULL,
        added_by TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (group_id, user_id)
      )`,
      "CREATE INDEX IF NOT EXISTS idx_user_group_members_user ON user_group_members(user_id)",
      // A user is in one group only: where the table still has several for a user, the latest
      // membership (then the greater group id) stays, then the unique index keeps it so
      `DELETE FROM user_group_members WHERE EXISTS (
         SELECT 1 FROM user_group_members m2
         WHERE m2.user_id = user_group_members.user_id
           AND (m2.added_at > user_group_members.added_at
                OR (m2.added_at = user_group_members.added_at AND m2.group_id > user_group_members.group_id))
       )`,
      "CREATE UNIQUE INDEX IF NOT EXISTS idx_user_group_members_one_group ON user_group_members(user_id)",
    ],
  },
  {
    // A user asking to join a group that accepts requests; the admin approves (adds the member)
    // or rejects it (the request goes away either way)
    name: "user_group_requests",
    columns: ["group_id", "user_id", "requested_at", "note"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS user_group_requests (
        group_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        requested_at TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (group_id, user_id)
      )`,
      "CREATE INDEX IF NOT EXISTS idx_user_group_requests_time ON user_group_requests(requested_at)",
    ],
  },
  {
      // Small key/value state that must be consistent: counters, the admin's source overrides, the
    // sources' sync state, the latest app release (stateStore.repository.js)
    name: "app_state",
    columns: ["key", "value", "expires_at", "updated_at"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS app_state (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        expires_at INTEGER,
        updated_at INTEGER NOT NULL
      )`,
      "CREATE INDEX IF NOT EXISTS idx_app_state_expires ON app_state(expires_at) WHERE expires_at IS NOT NULL",
    ],
  },
  {
    // The price of every item, one row per item and (Tehran) day: the day's candle — `value` is
    // the last price (close), with the first (open), highest and lowest prices seen that day
    // (priceHistory.repository.js). Written only when the price changed.
    name: "price_daily",
    columns: ["item_key", "day", "value", "updated_at", "open", "high", "low"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS price_daily (
        item_key TEXT NOT NULL,
        day TEXT NOT NULL,
        value REAL NOT NULL,
        updated_at INTEGER NOT NULL,
        open REAL,
        high REAL,
        low REAL,
        PRIMARY KEY (item_key, day)
      ) WITHOUT ROWID`,
    ],
    // Columns added after the table first shipped (run when missing; see ensureD1Schema)
    addColumns: [
      { column: "open", sql: "ALTER TABLE price_daily ADD COLUMN open REAL" },
      { column: "high", sql: "ALTER TABLE price_daily ADD COLUMN high REAL" },
      { column: "low", sql: "ALTER TABLE price_daily ADD COLUMN low REAL" },
    ],
    // Days recorded before the candle columns: a flat candle at the close
    afterAddColumns: ["UPDATE price_daily SET open = value, high = value, low = value WHERE open IS NULL"],
  },
  {
    // The news section: market news picked from Telegram channels and international feeds
    // (services/news/news.service.js). `id` is "<channel or feed>/<post id>"; `source` "telegram"
    // or "world" (a feed's English article: `text` and `url` are the original); `ai` 1 when the
    // model approved and summarized it; `hidden` 1 when an admin took it down. Deleted after
    // NEWS_LIMITS.retentionDays.
    name: "news",
    columns: ["id", "channel", "channel_title", "post_id", "url", "title", "summary", "text", "category",
      "importance", "image", "published_at", "created_at", "ai", "hidden", "source"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS news (
        id TEXT PRIMARY KEY,
        channel TEXT NOT NULL,
        channel_title TEXT NOT NULL DEFAULT '',
        post_id INTEGER NOT NULL,
        url TEXT NOT NULL,
        title TEXT NOT NULL,
        summary TEXT NOT NULL DEFAULT '',
        text TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'economy',
        importance INTEGER NOT NULL DEFAULT 1,
        image TEXT NOT NULL DEFAULT '',
        published_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        ai INTEGER NOT NULL DEFAULT 0,
        hidden INTEGER NOT NULL DEFAULT 0,
        source TEXT NOT NULL DEFAULT 'telegram'
      )`,
      "CREATE INDEX IF NOT EXISTS idx_news_published ON news(hidden, published_at DESC)",
      "CREATE INDEX IF NOT EXISTS idx_news_category ON news(category, published_at DESC)",
      // The repeat check reads recent news hidden or not (idx_news_published needs `hidden`)
      "CREATE INDEX IF NOT EXISTS idx_news_recent ON news(published_at DESC)",
    ],
    addColumns: [
      { column: "source", sql: "ALTER TABLE news ADD COLUMN source TEXT NOT NULL DEFAULT 'telegram'" },
    ],
  },
  {
    // The news model's requests that didn't get a post published, one row per post
    // (services/news/news.service.js), for the admin's panel: `reason` is why (NEWS_AI_LOG_REASONS),
    // `request_id` groups a request's posts, `text` is what the model was sent, `error` and `answer`
    // what went wrong. Deleted after NEWS_LIMITS.aiLogHours.
    name: "news_ai_log",
    columns: ["id", "at", "request_id", "reason", "post", "channel", "url", "source", "text", "tries", "error", "answer"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS news_ai_log (
        id INTEGER PRIMARY KEY,
        at INTEGER NOT NULL,
        request_id TEXT NOT NULL DEFAULT '',
        reason TEXT NOT NULL,
        post TEXT NOT NULL,
        channel TEXT NOT NULL DEFAULT '',
        url TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL DEFAULT 'telegram',
        text TEXT NOT NULL DEFAULT '',
        tries INTEGER NOT NULL DEFAULT 0,
        error TEXT NOT NULL DEFAULT '',
        answer TEXT NOT NULL DEFAULT ''
      )`,
      "CREATE INDEX IF NOT EXISTS idx_news_ai_log_at ON news_ai_log(at DESC)",
      "CREATE INDEX IF NOT EXISTS idx_news_ai_log_reason ON news_ai_log(reason, at DESC)",
    ],
  },
  {
    // The keys another service's server calls the partner API with (handlers/partnerNewsRoutes.js): only the
    // SHA-256 of a key is kept, never the key; `prefix` (its first characters) lets the admin tell keys apart.
    name: "api_keys",
    columns: ["id", "name", "prefix", "key_hash", "scope", "created_at", "last_used_at", "revoked_at"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS api_keys (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        prefix TEXT NOT NULL,
        key_hash TEXT NOT NULL UNIQUE,
        scope TEXT NOT NULL DEFAULT 'news',
        created_at INTEGER NOT NULL,
        last_used_at INTEGER NOT NULL DEFAULT 0,
        revoked_at INTEGER NOT NULL DEFAULT 0
      )`,
    ],
  },
  {
    // The one-time data changes this database has had (ONE_TIME_CLEANUPS)
    name: "app_cleanups",
    columns: ["id", "done_at"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS app_cleanups (
        id TEXT PRIMARY KEY,
        done_at TEXT NOT NULL
      )`,
    ],
  },
  {
    // The version of the DDL above that was last applied (see ensureD1Schema)
    name: "app_schema",
    columns: ["id", "version"],
    ddl: [
      `CREATE TABLE IF NOT EXISTS app_schema (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        version TEXT NOT NULL
      )`,
      // Left over from the one-time copy out of Postgres
      "DROP TABLE IF EXISTS pg_migration",
      // Recurring incomes were retired; the table and its rows go with the next schema run
      "DROP TABLE IF EXISTS recurring_incomes",
      // The plaintext tables from before end-to-end encryption became mandatory: loans, incomes,
      // cheques and portfolio items are vault records only
      "DROP TABLE IF EXISTS loan_installment_states",
      "DROP TABLE IF EXISTS loan_extra_payments",
      "DROP TABLE IF EXISTS loans",
      "DROP TABLE IF EXISTS incomes",
      "DROP TABLE IF EXISTS cheques",
      "DROP TABLE IF EXISTS portfolio_holdings",
      "DROP TABLE IF EXISTS transactions",
    ],
  },
];

/** Tables keyed by user_id: every row of a user, wherever it is */
const USER_ROW_TABLES = () => APP_TABLES.filter((t) => t.columns.includes("user_id") && t.name !== "users").map((t) => t.name);

/** An account that never set up end-to-end encryption (the demo account aside) */
const UNENCRYPTED_USERS = "SELECT id FROM users WHERE is_demo = 0 AND id NOT IN (SELECT user_id FROM user_vaults)";

/** A portfolio without a data key: from before the account vault, unreadable to the app now */
const KEYLESS_PORTFOLIOS = "SELECT id FROM portfolios WHERE e2ee_wrapped_key = ''";

/**
 * Data changes that run once in a database, after the DDL above: each is one batch (one
 * transaction) that also records its id in app_cleanups, so it never runs again
 * @type {Array<{ id: string, statements: () => string[] }>}
 */
export const ONE_TIME_CLEANUPS = [
  {
    // End-to-end encryption is mandatory: accounts without the vault, and portfolios without
    // a data key, go with everything they hold (2026-10, the owner's decision)
    id: "2026-10-unencrypted-accounts",
    statements: () => [
      ...USER_ROW_TABLES().map((table) => `DELETE FROM ${table} WHERE user_id IN (${UNENCRYPTED_USERS})`),
      `DELETE FROM users WHERE id IN (${UNENCRYPTED_USERS})`,
      `DELETE FROM vault_records WHERE parent_id IN (${KEYLESS_PORTFOLIOS})`,
      `DELETE FROM portfolios WHERE id IN (${KEYLESS_PORTFOLIOS})`,
      // A user whose default portfolio went: their oldest one left is the default
      `UPDATE portfolios SET is_default = 1 WHERE id IN (
        SELECT (SELECT p2.id FROM portfolios p2 WHERE p2.user_id = p.user_id ORDER BY p2.created_at ASC LIMIT 1)
        FROM portfolios p GROUP BY p.user_id HAVING MAX(p.is_default) = 0
      )`,
    ],
  },
];

/** A fingerprint of every DDL statement: any change to the schema above changes it */
export const SCHEMA_VERSION = (() => {
  let hash = 5381;
  const parts = [
    ...APP_TABLES.flatMap((t) => [...t.ddl, ...(t.addColumns || []).map((a) => a.sql), ...(t.afterAddColumns || []), ...(t.dropColumns || [])]),
    ...ONE_TIME_CLEANUPS.map((c) => c.id),
  ];
  for (const sql of parts) {
    for (let i = 0; i < sql.length; i++) hash = ((hash * 33) ^ sql.charCodeAt(i)) >>> 0;
  }
  return `v1-${hash.toString(36)}`;
})();

// Created once per isolate
let schemaReady = null;

/** For tests: forget that the schema was created */
export function resetD1SchemaCache() {
  schemaReady = null;
}

/** Columns added to an existing table (SQLite has no ADD COLUMN IF NOT EXISTS) */
async function addMissingColumns(db) {
  for (const table of APP_TABLES) {
    if (!table.addColumns?.length) continue;
    const { results } = await db.prepare(`SELECT name FROM pragma_table_info('${table.name}')`).all();
    const have = new Set((results || []).map((r) => r.name));
    const missing = table.addColumns.filter((a) => !have.has(a.column));
    if (!missing.length) continue;
    await db.batch([...missing.map((a) => a.sql), ...(table.afterAddColumns || [])].map((sql) => db.prepare(sql)));
  }
}

/** Columns a table no longer has (SQLite has no DROP COLUMN IF EXISTS) */
async function dropRemovedColumns(db) {
  for (const table of APP_TABLES) {
    if (!table.dropColumns?.length) continue;
    const { results } = await db.prepare(`SELECT name FROM pragma_table_info('${table.name}')`).all();
    const have = new Set((results || []).map((r) => r.name));
    const present = table.dropColumns.filter((column) => have.has(column));
    if (!present.length) continue;
    await db.batch(present.map((column) => db.prepare(`ALTER TABLE ${table.name} DROP COLUMN ${column}`)));
  }
}

/** The one-time data changes this database has not had yet, each in its own batch */
async function runOneTimeCleanups(db) {
  for (const cleanup of ONE_TIME_CLEANUPS) {
    const done = await db.prepare("SELECT 1 AS x FROM app_cleanups WHERE id = ?").bind(cleanup.id).first();
    if (done) continue;
    await db.batch([
      ...cleanup.statements().map((sql) => db.prepare(sql)),
      db.prepare("INSERT INTO app_cleanups (id, done_at) VALUES (?, ?)").bind(cleanup.id, new Date().toISOString()),
    ]);
  }
}

/**
 * Create the app's tables if they aren't there (idempotent)
 * @param {{ prepare: Function, batch: Function }} db - the D1 binding
 */
export function ensureD1Schema(db) {
  if (!schemaReady) {
    schemaReady = (async () => {
      const applied = await db.prepare("SELECT version FROM app_schema WHERE id = 1").first().catch(() => null);
      if (applied?.version === SCHEMA_VERSION) return;
      // All the DDL in one round trip (D1 runs a batch as one transaction)
      await db.batch(APP_TABLES.flatMap((table) => table.ddl).map((sql) => db.prepare(sql)));
      await addMissingColumns(db);
      await dropRemovedColumns(db);
      await runOneTimeCleanups(db);
      await db.prepare(
        "INSERT INTO app_schema (id, version) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET version = excluded.version"
      ).bind(SCHEMA_VERSION).run();
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
}
