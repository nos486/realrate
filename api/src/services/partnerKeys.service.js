/**
 * partnerKeys.service.js — The keys of the partner API: made in the admin panel, shown once, kept only as a
 * SHA-256 hash (a key is 256 random bits, so a fast hash is enough), revocable one by one.
 *
 * A request's key is looked up by its hash and the answer kept in this isolate for `KEY_TTL_MS`, so the partner
 * route costs no D1 read per request; a revoked key stops working within that time. `last_used_at` is written at
 * most once per `TOUCH_MS` per key.
 */

import { AppError } from "../lib/AppError.js";
import { createIsolateCache } from "../lib/isolateCache.js";
import {
  dbCountActiveApiKeys, dbFindApiKeyByHash, dbInsertApiKey, dbListApiKeys, dbRevokeApiKey, dbTouchApiKey,
} from "../repositories/apiKeys.repository.js";

export const KEY_PREFIX = "rr_";
export const MAX_ACTIVE_KEYS = 20;
const NAME_MAX = 60;
const KEY_TTL_MS = 60_000;
const TOUCH_MS = 10 * 60_000;
export const SCOPES = ["news"];

const known = createIsolateCache({ ttlMs: KEY_TTL_MS, max: 200 });

const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (text) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));

/** @returns {Promise<object[]>} the keys for the admin: name, prefix, times, state; never the key or its hash */
export const listApiKeys = (env) => dbListApiKeys(env);

/**
 * Make a key. The key is in the answer this once and nowhere else.
 * @returns {Promise<{ key: string, item: object }>}
 */
export async function createApiKey(env, name, now = Date.now()) {
  const clean = String(name || "").trim().slice(0, NAME_MAX);
  if (!clean) throw AppError.badRequest("برای کلید یک نام بنویسید.");
  if ((await dbCountActiveApiKeys(env)) >= MAX_ACTIVE_KEYS) throw AppError.badRequest("تعداد کلیدهای فعال به سقف رسیده است؛ یکی را باطل کنید.");
  const random = crypto.getRandomValues(new Uint8Array(32));
  const key = KEY_PREFIX + btoa(String.fromCharCode(...random)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const id = hex(crypto.getRandomValues(new Uint8Array(6)));
  const prefix = key.slice(0, KEY_PREFIX.length + 5);
  await dbInsertApiKey(env, { id, name: clean, prefix, keyHash: await sha256(key), scope: "news", now });
  return { key, item: { id, name: clean, prefix, scope: "news", createdAt: now, lastUsedAt: 0, revokedAt: 0 } };
}

export async function revokeApiKey(env, id, now = Date.now()) {
  const found = await dbRevokeApiKey(env, String(id || ""), now);
  if (!found) throw AppError.notFound("کلید پیدا نشد یا پیش‌تر باطل شده است.");
  known.deleteWhere(() => true);
}

/**
 * Check a request's key for a scope.
 * @param {object} env
 * @param {string} key - the bearer value
 * @param {string} scope
 * @throws {AppError} 401 for a missing, unknown or revoked key; 403 for a key of another scope
 */
export async function verifyApiKey(env, key, scope, now = Date.now()) {
  if (!key || !key.startsWith(KEY_PREFIX) || key.length > 200) throw AppError.unauthorized("کلید نامعتبر است.", "INVALID_PARTNER_KEY");
  const hash = await sha256(key);
  const row = await known.getOrLoad(hash, async () => (await dbFindApiKeyByHash(env, hash)) ?? null);
  if (!row || row.revoked) throw AppError.unauthorized("کلید نامعتبر است.", "INVALID_PARTNER_KEY");
  if (row.scope !== scope) throw AppError.forbidden("این کلید برای این بخش نیست.", "PARTNER_SCOPE");
  if (now - row.lastUsedAt > TOUCH_MS) {
    row.lastUsedAt = now;
    await dbTouchApiKey(env, row.id, now).catch(() => {});
  }
}
