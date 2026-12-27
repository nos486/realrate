/**
 * apiKeyRoutes.js — The partner API keys in the admin panel (admin only)
 *
 *   GET    /api/admin/api-keys            — The keys (name, prefix, times, state; never a key or its hash)
 *   POST   /api/admin/api-keys            — { name }: make a key; the answer holds the key once
 *   POST   /api/admin/api-keys/:id/revoke — Stop a key for good
 */

import { AppError } from "../lib/AppError.js";
import { getAuthenticatedUser } from "../lib/auth.js";
import { jsonResponse, readJsonObject } from "../lib/helpers.js";
import { createApiKey, listApiKeys, revokeApiKey, MAX_ACTIVE_KEYS } from "../services/partnerKeys.service.js";

async function requireAdmin(request, env) {
  const user = await getAuthenticatedUser(request, env);
  if (!user || user.role !== "admin") throw AppError.forbidden("دسترسی غیرمجاز. فقط مدیر سیستم مجاز است.");
}

export async function handleAdminListApiKeys(request, env) {
  await requireAdmin(request, env);
  return jsonResponse({ success: true, keys: await listApiKeys(env), max: MAX_ACTIVE_KEYS }, 200, request, { "Cache-Control": "no-store" });
}

export async function handleAdminCreateApiKey(request, env) {
  await requireAdmin(request, env);
  const body = await readJsonObject(request);
  const { key, item } = await createApiKey(env, body?.name);
  return jsonResponse({ success: true, key, item }, 201, request, { "Cache-Control": "no-store" });
}

export async function handleAdminRevokeApiKey(request, env, { id }) {
  await requireAdmin(request, env);
  await revokeApiKey(env, id);
  return jsonResponse({ success: true }, 200, request, { "Cache-Control": "no-store" });
}
