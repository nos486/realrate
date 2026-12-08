/**
 * aiSettingsRoutes.js — Which AI model does what (admin → تنظیمات سایت)
 *
 *   GET /api/admin/ai-settings   the choice and the lists to pick from
 *   PUT /api/admin/ai-settings   { voiceEngine?, newsModel?, newsDailyCalls? } — save the fields given
 *   POST /api/admin/ai-settings/check-claude   one tiny request to Anthropic with the Worker's key: what it answered
 */

import { getAuthenticatedUser } from "../lib/auth.js";
import { AppError } from "../lib/AppError.js";
import { jsonResponse } from "../lib/helpers.js";
import { loadAiSettings, saveAiSettings } from "../services/ai/aiSettings.service.js";
import { VOICE_ENGINES } from "../config/voiceEngines.js";
import { NEWS_MODEL_CHOICES, NEWS_DAILY_CALLS } from "../config/aiModels.js";
import { ANTHROPIC_API_KEY_SECRET } from "../config/ai.config.js";
import { CLAUDE_MODELS } from "../config/claudeModels.js";
import { claudeCheck } from "../services/ai/claude.js";

async function requireAdminUser(request, env) {
  const user = await getAuthenticatedUser(request, env);
  if (!user || user.role !== "admin") throw AppError.forbidden("دسترسی غیرمجاز. فقط مدیر سیستم مجاز است.");
}

const view = (settings) => ({
  success: true,
  ...settings,
  voiceEngines: VOICE_ENGINES.map(({ id, label }) => ({ id, label })),
  newsModels: NEWS_MODEL_CHOICES.map(({ id, label }) => ({ id, label })),
  newsDailyCallsRange: { min: NEWS_DAILY_CALLS.min, max: NEWS_DAILY_CALLS.max },
});

export async function handleAdminGetAiSettings(request, env) {
  await requireAdminUser(request, env);
  return jsonResponse(view(await loadAiSettings(env)), 200, request);
}

export async function handleAdminSaveAiSettings(request, env) {
  await requireAdminUser(request, env);
  const body = (await request.json().catch(() => null)) || {};
  const patch = {};
  if (body.voiceEngine !== undefined) patch.voiceEngine = String(body.voiceEngine);
  if (body.newsModel !== undefined) patch.newsModel = String(body.newsModel);
  if (body.newsDailyCalls !== undefined) patch.newsDailyCalls = Number(body.newsDailyCalls);
  return jsonResponse({ ...view(await saveAiSettings(env, patch)), message: "مدل‌ها ذخیره شد." }, 200, request);
}

/**
 * Can this Worker reach Anthropic with its key? The answer is Anthropic's own (status, error type,
 * message, request id) plus where the Worker ran (Cloudflare colo, country), since Anthropic refuses
 * requests from regions it does not serve. The key is never sent back.
 */
export async function handleAdminCheckClaude(request, env) {
  await requireAdminUser(request, env);
  const where = { colo: request.cf?.colo || "", country: request.cf?.country || "" };
  if (!env?.[ANTHROPIC_API_KEY_SECRET]) {
    return jsonResponse({ success: true, ok: false, keySet: false, status: 0, message: `کلید ${ANTHROPIC_API_KEY_SECRET} روی ورکر API تنظیم نشده است.`, ...where }, 200, request);
  }
  const result = await claudeCheck(env[ANTHROPIC_API_KEY_SECRET], CLAUDE_MODELS.haiku.id);
  return jsonResponse({ success: true, keySet: true, ...result, ...where }, 200, request);
}
