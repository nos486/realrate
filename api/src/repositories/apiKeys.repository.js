/**
 * apiKeys.repository.js — The partner API keys in D1 (table `api_keys`): only a key's hash is kept
 */

import { ensureSchema } from "./schema.repository.js";

const hasDatabase = (env) => typeof env?.DB?.prepare === "function";

const toKey = (r) => ({
  id: r.id,
  name: r.name,
  prefix: r.prefix,
  scope: r.scope,
  createdAt: r.created_at,
  lastUsedAt: r.last_used_at || 0,
  revokedAt: r.revoked_at || 0,
});

/** @returns {Promise<object[]>} every key (never its hash), newest first */
export async function dbListApiKeys(env) {
  if (!hasDatabase(env)) return [];
  await ensureSchema(env);
  const { results } = await env.DB.prepare("SELECT * FROM api_keys ORDER BY created_at DESC").all();
  return (results || []).map(toKey);
}

/** @returns {Promise<number>} the keys not revoked */
export async function dbCountActiveApiKeys(env) {
  if (!hasDatabase(env)) return 0;
  await ensureSchema(env);
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM api_keys WHERE revoked_at = 0").first();
  return Number(row?.n || 0);
}

export async function dbInsertApiKey(env, { id, name, prefix, keyHash, scope, now }) {
  await ensureSchema(env);
  await env.DB.prepare(
    "INSERT INTO api_keys (id, name, prefix, key_hash, scope, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).bind(id, name, prefix, keyHash, scope, now).run();
}

/** @returns {Promise<boolean>} whether a key was found and is revoked now */
export async function dbRevokeApiKey(env, id, now) {
  await ensureSchema(env);
  const res = await env.DB.prepare("UPDATE api_keys SET revoked_at = ? WHERE id = ? AND revoked_at = 0").bind(now, id).run();
  return Number(res?.meta?.changes || 0) > 0;
}

/** @returns {Promise<{ id: string, scope: string, revoked: boolean, lastUsedAt: number }|null>} */
export async function dbFindApiKeyByHash(env, keyHash) {
  if (!hasDatabase(env)) return null;
  await ensureSchema(env);
  const r = await env.DB.prepare("SELECT id, scope, revoked_at, last_used_at FROM api_keys WHERE key_hash = ?").bind(keyHash).first();
  return r ? { id: r.id, scope: r.scope, revoked: r.revoked_at > 0, lastUsedAt: r.last_used_at || 0 } : null;
}

export async function dbTouchApiKey(env, id, now) {
  await env.DB.prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?").bind(now, id).run();
}
