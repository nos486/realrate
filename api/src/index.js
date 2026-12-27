/**
 * RealRate API — Cloudflare Worker Entry Point & Router
 *
 * Architecture:
 *   src/lib/       — Shared utilities (db, auth, settings, analytics, helpers)
 *   src/services/  — External data fetchers (gold, forex, telegram)
 *   src/handlers/  — Route handlers (api, auth, admin)
 *
 * This Worker serves ONLY JSON API routes.
 * The frontend (React + Vite) is hosted separately on Cloudflare Pages.
 */

import { handleAdminListApiKeys, handleAdminCreateApiKey, handleAdminRevokeApiKey } from "./handlers/apiKeyRoutes.js";
import { handlePartnerGetNews, handlePartnerGetNewsToday } from "./handlers/partnerNewsRoutes.js";
import { handleAdminGetAiSettings, handleAdminSaveAiSettings, handleAdminCheckClaude } from "./handlers/aiSettingsRoutes.js";
import { getCorsHeaders, isOriginAllowed, PREFLIGHT_MAX_AGE_SEC, withServerTiming } from "./lib/helpers.js";
import { validateEnv } from "./config/env.js";
import { withErrorHandler } from "./middlewares/errorHandler.js";
import { enforceMaintenance } from "./lib/maintenance.js";
import { enforceDemoGate } from "./lib/demoGate.js";
import { encryptionRuleFor, enforceEncryptionRule } from "./lib/encryptionGate.js";
import { DEFAULT_BOURSE_SEARCH_LIMIT } from "./config/constants.js";
import { getAuthenticatedUser } from "./lib/auth.js";
import { AppError } from "./lib/AppError.js";
import { setPriceHistoryWriter } from "./services/market/sourceSync.service.js";
import { recordPriceHistory } from "./repositories/priceHistory.repository.js";

// Every saved price also goes to the daily history in D1 (see priceHistory.repository.js)
setPriceHistoryWriter(recordPriceHistory);

const MAX_CATALOG_SEARCH_LIMIT = 500;

/** Parse a ?limit= value into a sane, bounded integer */
function parseLimit(raw, fallback) {
  const n = parseInt(raw || String(fallback), 10);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(n, MAX_CATALOG_SEARCH_LIMIT);
}

/**
 * Upstream syncs and forced refreshes hit third-party sources and burn Worker quota,
 * so only an admin may trigger them on demand (the cron keeps them fresh otherwise).
 */
async function requireAdmin(request, env) {
  const user = await getAuthenticatedUser(request, env);
  if (!user || user.role !== "admin") {
    throw AppError.forbidden("دسترسی غیرمجاز. فقط مدیر سیستم مجاز است.");
  }
}

import {
  handleGoogleAuth,
  handleGoogleLogin,
  handleGoogleCallback,
  handleGetMe,
  handleLogout,
} from "./handlers/authRoutes.js";
import {
  handleDemoLogin,
  handleAdminGetDemo,
  handleAdminCreateDemo,
  handleAdminCreateDemoEditSession,
  handleAdminResetDemo,
} from "./handlers/demoRoutes.js";
import {
  handleAdminUserDetail,
  handleAdminBlockUser,
  handleAdminSignOutUser,
  handleAdminResendVerification,
  handleAdminGrowth,
} from "./handlers/adminUserRoutes.js";
import {
  handleAdminStatsRoute,
  handleAdminUsersRoute,
  handleAdminSaveSettings,
  handleAdminGetPriceSources,
  handleAdminSavePriceSource,
  handleAdminDeletePriceSource,
  handleAdminSetPrimarySource,
  handleAdminTestPriceSource,
  handleAdminFetchAllSources,
  handleAdminGetPriceSourceItems,
  handleAdminSyncPriceSource,
} from "./handlers/adminRoutes.js";
import { handleGetWidgetFeed } from "./handlers/widgetRoutes.js";
import { handleGetPrices, handleGetSparklines, handleGetPriceHistory, handleGetPriceBook, handleGetPriceCatalog } from "./handlers/apiRoutes.js";
import { handleAdminHistory } from "./handlers/historyRoutes.js";
import { handleGetUnifiedMarketItems } from "./handlers/unifiedItemsRoute.js";
import {
  handleGetPortfolios,
  handleCreatePortfolio,
  handleUpdatePortfolio,
  handleDeletePortfolioGroup,
  handleGetUserSettings,
  handleUpdateUserSettings,
  handleGetSharedPortfolio,
} from "./handlers/portfolioRoutes.js";
import { handleChequeScanRoute, handleChequeScanQuotaRoute } from "./handlers/chequeScanRoutes.js";
import { handleSmsVoiceRoute } from "./handlers/smsVoiceRoutes.js";
import { handleAiVoiceRoute } from "./handlers/aiAssistantRoutes.js";
import {
  handleRegister,
  handleVerifyEmail,
  handleResendVerification,
  handleLogin,
  handleAppSignIn,
  handleWebSignIn,
  handleForgotPassword,
  handleResetPassword,
  handleSetPassword,
  handleDeleteAccount,
} from "./handlers/accountRoutes.js";
import {
  handleListCustomBanks,
  handleCreateCustomBank,
  handleDeleteCustomBank,
} from "./handlers/bankRoutes.js";
import {
  handleGetVault,
  handleSaveVault,
  handleListVaultRecords,
  handlePutVaultRecord,
  handlePutVaultRecords,
  handleDeleteVaultRecord,
  handleDeleteVaultRecords,
  handleSyncVaultRecords,
  handleResetVault,
} from "./handlers/vaultRoutes.js";
import {
  handleGetAlertEmailPrefs,
  handlePutAlertEmailPrefs,
  handleSendTestEmailAlert,
} from "./handlers/alertEmailRoutes.js";
import {
  handleGetVapidKey,
  handleSavePushSubscription,
  handleDeletePushSubscription,
  handlePutPushReminders,
  handleSendTestPush,
  handleGetNewsAlerts,
  handleSetNewsAlerts,
} from "./handlers/pushRoutes.js";
import { handleGetHomeLayout, handleSaveHomeLayout } from "./handlers/homeLayoutRoutes.js";
import { requireFeature } from "./lib/features.js";
import { handleGetPlan } from "./handlers/planRoutes.js";
import {
  handleGetFeatureAccess,
  handleRequestGroup,
  handleCancelGroupRequest,
  handleAdminListGroups,
  handleAdminCreateGroup,
  handleAdminUpdateGroup,
  handleAdminDeleteGroup,
  handleAdminListMembers,
  handleAdminAddMember,
  handleAdminRemoveMember,
  handleAdminAnswerRequest,
  handleAdminSaveFeatureRule,
  handleAdminResetFeatureRule,
  handleAdminGetPlanLimits,
  handleAdminSavePlanLimits,
  handleAdminResetPlanLimits,
  handleAdminBulkUserGroups,
  handleAdminSaveSignupGroup,
} from "./handlers/groupRoutes.js";
import { handleGetLatestAppRelease } from "./handlers/appUpdateRoutes.js";
import {
  handleGetNews,
  handleAdminGetNewsChannels,
  handleAdminSaveNewsChannels,
  handleAdminRunNews,
  handleAdminSetNewsHidden,
  handleGetNewsToday,
  handleAdminRunNewsAnalysis,
  handleAdminGetNewsAiLog,
} from "./handlers/newsRoutes.js";
import { handleBotWebhook, handleAdminGetBot, handleAdminSaveBot, handleAdminTestBot, handleAdminRunBot } from "./handlers/botRoutes.js";
import {
  RUBIKA_WEBHOOK_ROUTE, handleRubikaWebhook, handleAdminGetRubika, handleAdminSaveRubika, handleAdminTestRubika,
  handleAdminRunRubika, handleAdminRubikaLinkCode,
} from "./handlers/rubikaRoutes.js";
import { fetchAllPrices } from "./services/market/priceAggregator.service.js";
import {
  searchCatalogItems,
  syncCatalogSource,
  syncAllCatalogSources,
} from "./services/market/catalogFeeds.service.js";
import { runCronPolling } from "./jobs/cronPolling.job.js";

/**
 * One request (env.DB: the D1 database; env.KV: the price book's namespace)
 */
async function handleRequest(request, env, ctx) {
  validateEnv(env);
  const url = new URL(request.url);
  const corsHeaders = getCorsHeaders(request);
  const wrap = withErrorHandler;

  // ── CORS Preflight ──────────────────────────────────────────────────────
  // Kept by the browser (Chrome up to 2 hours), so a request with the Authorization header doesn't
  // pay an extra round trip first every time
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { ...corsHeaders, "Access-Control-Max-Age": String(PREFLIGHT_MAX_AGE_SEC) } });
  }

  // ── CSRF guard ──────────────────────────────────────────────────────────
  // The session cookie is SameSite=None, and a cross-site form POST (text/plain) needs no CORS
  // preflight — so a write coming from a browser must come from one of our own frontends.
  // Browsers always send Origin on cross-site writes; non-browser clients send none.
  if (request.method !== "GET" && request.method !== "HEAD") {
    const origin = request.headers.get("Origin");
    if (origin && !isOriginAllowed(origin)) {
      return new Response(
        JSON.stringify({
          success: false,
          message: "درخواست از مبدأ غیرمجاز رد شد.",
          error: { code: "FORBIDDEN_ORIGIN", message: "درخواست از مبدأ غیرمجاز رد شد." },
        }),
        { status: 403, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }
  }

  // ── 404 for non-API routes ──────────────────────────────────────────────
  if (!url.pathname.startsWith("/api/")) {
    return new Response(
      JSON.stringify({
        success: false,
        message: "Not found. API routes start with /api/",
        error: {
          code: "NOT_FOUND",
          message: "Not found. API routes start with /api/",
        },
      }),
      { status: 404, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }

  // ── Route Normalization (Supports /api/... and /api/v1/...) ─────────────
  const normalizedPath = url.pathname.startsWith("/api/v1/")
    ? url.pathname.replace("/api/v1/", "/api/")
    : (url.pathname === "/api/v1" ? "/api" : url.pathname);

  // ── Auth API Routes ─────────────────────────────────────────────────────
  if (normalizedPath === "/api/auth/google/login" && request.method === "GET")    return wrap(handleGoogleLogin)(request, env);
  if (normalizedPath === "/api/auth/google/callback" && request.method === "GET") return wrap(handleGoogleCallback)(request, env);
  if (normalizedPath === "/api/auth/google" && request.method === "POST")         return wrap(handleGoogleAuth)(request, env);
  if (normalizedPath === "/api/auth/me"     && request.method === "GET")          return wrap(handleGetMe)(request, env, ctx);
  if (normalizedPath === "/api/auth/logout" && request.method === "POST")         return wrap(handleLogout)(request, env);

  // Email/password accounts
  if (request.method === "POST") {
    if (normalizedPath === "/api/auth/register")            return wrap(handleRegister)(request, env);
    if (normalizedPath === "/api/auth/verify-email")        return wrap(handleVerifyEmail)(request, env);
    if (normalizedPath === "/api/auth/verify-email/resend") return wrap(handleResendVerification)(request, env);
    if (normalizedPath === "/api/auth/login")               return wrap(handleLogin)(request, env);
    if (normalizedPath === "/api/auth/app/signin")          return wrap(handleAppSignIn)(request, env);
    if (normalizedPath === "/api/auth/web/signin")          return wrap(handleWebSignIn)(request, env);
    if (normalizedPath === "/api/auth/demo")                return wrap(handleDemoLogin)(request, env);
    if (normalizedPath === "/api/auth/password/forgot")     return wrap(handleForgotPassword)(request, env);
    if (normalizedPath === "/api/auth/password/reset")      return wrap(handleResetPassword)(request, env);
    if (normalizedPath === "/api/auth/password")            return wrap(handleSetPassword)(request, env);
    if (normalizedPath === "/api/auth/account/delete")      return wrap(handleDeleteAccount)(request, env);
  }

  // ── The Android app's update check (public; answered during maintenance too) ──
  if (normalizedPath === "/api/app/latest" && request.method === "GET") return wrap(handleGetLatestAppRelease)(request, env);

  // ── Maintenance mode: past the sign-in routes, only admins get through ────
  const maintenanceBlock = await wrap(async (req, e) => {
    await enforceMaintenance(req, e);
    return null;
  })(request, env);
  if (maintenanceBlock) return maintenanceBlock;

  // ── Demo gate: demo_view sessions are strictly read-only; demo_edit has guardrails ────
  const demoBlock = await wrap(async (req, e) => {
    await enforceDemoGate(req, e, normalizedPath);
    return null;
  })(request, env);
  if (demoBlock) return demoBlock;

  // ── Mandatory encryption: no financial data is ever saved unencrypted ────
  const encryptionRule = encryptionRuleFor(normalizedPath, request.method);
  if (encryptionRule) {
    const encryptionBlock = await wrap(async (req, e) => {
      await enforceEncryptionRule(req, e, encryptionRule);
      return null;
    })(request, env);
    if (encryptionBlock) return encryptionBlock;
  }

  // ── User Settings API Routes (Requires Login) ────────────────────────────
  if (normalizedPath === "/api/user/settings") {
    if (request.method === "GET") return wrap(handleGetUserSettings)(request, env);
    if (request.method === "POST" || request.method === "PUT") return wrap(handleUpdateUserSettings)(request, env);
  }

  // ── Admin API Routes ────────────────────────────────────────────────────
  if (normalizedPath === "/api/admin/stats")                                   return wrap(handleAdminStatsRoute)(request, env);
  if (normalizedPath === "/api/admin/users/detail")                            return wrap(handleAdminUserDetail)(request, env);
  if (normalizedPath === "/api/admin/users/block" && request.method === "POST") return wrap(handleAdminBlockUser)(request, env);
  if (normalizedPath === "/api/admin/users/signout" && request.method === "POST") return wrap(handleAdminSignOutUser)(request, env);
  if (normalizedPath === "/api/admin/users/resend-verification" && request.method === "POST") return wrap(handleAdminResendVerification)(request, env);
  if (normalizedPath === "/api/admin/growth")                                  return wrap(handleAdminGrowth)(request, env);
  if (normalizedPath === "/api/admin/users")                                   return wrap(handleAdminUsersRoute)(request, env);
  if (normalizedPath === "/api/admin/settings" && request.method === "POST")   return wrap(handleAdminSaveSettings)(request, env);

  // Admin: groups of users and who gets which feature
  if (normalizedPath === "/api/admin/groups") {
    if (request.method === "GET")  return wrap(handleAdminListGroups)(request, env);
    if (request.method === "POST") return wrap(handleAdminCreateGroup)(request, env);
  }
  const adminGroupMatch = normalizedPath.match(/^\/api\/admin\/groups\/([^/]+)(?:\/(members|requests)(?:\/([^/]+))?)?$/);
  if (adminGroupMatch) {
    const [, groupId, sub, userId] = adminGroupMatch;
    if (!sub && request.method === "PUT")    return wrap((req, e) => handleAdminUpdateGroup(req, e, { groupId }))(request, env);
    if (!sub && request.method === "DELETE") return wrap((req, e) => handleAdminDeleteGroup(req, e, { groupId }))(request, env);
    if (sub === "members" && !userId && request.method === "GET")    return wrap((req, e) => handleAdminListMembers(req, e, { groupId }))(request, env);
    if (sub === "members" && !userId && request.method === "POST")   return wrap((req, e) => handleAdminAddMember(req, e, { groupId }))(request, env);
    if (sub === "members" && userId && request.method === "DELETE")  return wrap((req, e) => handleAdminRemoveMember(req, e, { groupId, userId }))(request, env);
    if (sub === "requests" && userId && request.method === "POST")   return wrap((req, e) => handleAdminAnswerRequest(req, e, { groupId, userId }))(request, env);
  }
  const adminFeatureMatch = normalizedPath.match(/^\/api\/admin\/features\/([a-z0-9_]+)$/);
  if (adminFeatureMatch) {
    const key = adminFeatureMatch[1];
    if (request.method === "PUT")    return wrap((req, e) => handleAdminSaveFeatureRule(req, e, { key }))(request, env);
    if (request.method === "DELETE") return wrap((req, e) => handleAdminResetFeatureRule(req, e, { key }))(request, env);
  }

  if (normalizedPath === "/api/admin/users/groups" && request.method === "POST") return wrap(handleAdminBulkUserGroups)(request, env);
  if (normalizedPath === "/api/admin/ai-settings" && request.method === "GET") return wrap(handleAdminGetAiSettings)(request, env);
  if (normalizedPath === "/api/admin/ai-settings" && request.method === "PUT") return wrap(handleAdminSaveAiSettings)(request, env);
  if (normalizedPath === "/api/admin/ai-settings/check-claude" && request.method === "POST") return wrap(handleAdminCheckClaude)(request, env);
  if (normalizedPath === "/api/admin/signup-group" && request.method === "PUT") return wrap(handleAdminSaveSignupGroup)(request, env);
  if (normalizedPath === "/api/admin/plan-limits" && request.method === "GET") return wrap(handleAdminGetPlanLimits)(request, env);
  const adminPlanLimitsMatch = normalizedPath.match(/^\/api\/admin\/plan-limits\/([a-z0-9_-]+)$/);
  if (adminPlanLimitsMatch) {
    const scope = adminPlanLimitsMatch[1];
    if (request.method === "PUT")    return wrap((req, e) => handleAdminSavePlanLimits(req, e, { scope }))(request, env);
    if (request.method === "DELETE") return wrap((req, e) => handleAdminResetPlanLimits(req, e, { scope }))(request, env);
  }

  // Admin Demo Management
  if (normalizedPath === "/api/admin/demo") {
    if (request.method === "GET") return wrap(handleAdminGetDemo)(request, env);
    if (request.method === "POST") return wrap(handleAdminCreateDemo)(request, env);
  }
  if (normalizedPath === "/api/admin/demo/edit-session" && request.method === "POST") return wrap(handleAdminCreateDemoEditSession)(request, env);
  if (normalizedPath === "/api/admin/demo/reset" && request.method === "POST")        return wrap(handleAdminResetDemo)(request, env);

  if (normalizedPath === "/api/admin/price-sources") {
    if (request.method === "GET") return wrap(handleAdminGetPriceSources)(request, env);
    if (request.method === "POST" || request.method === "PUT") return wrap(handleAdminSavePriceSource)(request, env);
    if (request.method === "DELETE") return wrap(handleAdminDeletePriceSource)(request, env);
  }
  if (normalizedPath === "/api/admin/price-sources/set-primary" && request.method === "POST") {
    return wrap(handleAdminSetPrimarySource)(request, env);
  }
  if (normalizedPath === "/api/admin/price-sources/test" && request.method === "POST") {
    return wrap(handleAdminTestPriceSource)(request, env);
  }
  if (normalizedPath === "/api/admin/price-sources/items" && request.method === "GET") {
    return wrap(handleAdminGetPriceSourceItems)(request, env);
  }
  if (normalizedPath === "/api/admin/price-sources/sync" && request.method === "POST") {
    return wrap(handleAdminSyncPriceSource)(request, env);
  }
  if (normalizedPath === "/api/admin/price-sources/fetch-all" && request.method === "POST") {
    return wrap(handleAdminFetchAllSources)(request, env);
  }
  // The Telegram bot: Telegram posts its updates here (checked by a secret header, not a session)
  if (normalizedPath === "/api/bot/telegram/webhook" && request.method === "POST") return wrap(handleBotWebhook)(request, env);
  // Admin: the Telegram bot's settings
  if (normalizedPath === "/api/admin/bot") {
    if (request.method === "GET") return wrap(handleAdminGetBot)(request, env);
    if (request.method === "PUT") return wrap(handleAdminSaveBot)(request, env);
  }
  if (normalizedPath === "/api/admin/bot/test" && request.method === "POST") return wrap(handleAdminTestBot)(request, env);
  if (normalizedPath === "/api/admin/bot/run" && request.method === "POST") return wrap(handleAdminRunBot)(request, env);
  // The Rubika bot: Rubika posts its updates here (checked by the secret in the path, not a session)
  const rubikaWebhookMatch = normalizedPath.match(RUBIKA_WEBHOOK_ROUTE);
  if (rubikaWebhookMatch && request.method === "POST") return wrap((req, e) => handleRubikaWebhook(req, e, { secret: rubikaWebhookMatch[1] }))(request, env);
  // Admin: the Rubika bot's settings
  if (normalizedPath === "/api/admin/rubika") {
    if (request.method === "GET") return wrap(handleAdminGetRubika)(request, env);
    if (request.method === "PUT") return wrap(handleAdminSaveRubika)(request, env);
  }
  if (normalizedPath === "/api/admin/rubika/test" && request.method === "POST") return wrap(handleAdminTestRubika)(request, env);
  if (normalizedPath === "/api/admin/rubika/run" && request.method === "POST") return wrap(handleAdminRunRubika)(request, env);
  if (normalizedPath === "/api/admin/rubika/link" && request.method === "POST") return wrap(handleAdminRubikaLinkCode)(request, env);
  // Admin: the news section's channels
  if (normalizedPath === "/api/admin/news/channels") {
    if (request.method === "GET") return wrap(handleAdminGetNewsChannels)(request, env);
    if (request.method === "PUT") return wrap(handleAdminSaveNewsChannels)(request, env);
  }
  if (normalizedPath === "/api/admin/news/run" && request.method === "POST") return wrap(handleAdminRunNews)(request, env);
  if (normalizedPath === "/api/admin/news/analysis" && request.method === "POST") return wrap(handleAdminRunNewsAnalysis)(request, env);
  if (normalizedPath === "/api/admin/news/ai-log" && request.method === "GET") return wrap(handleAdminGetNewsAiLog)(request, env);
  if (normalizedPath === "/api/admin/api-keys" && request.method === "GET") return wrap(handleAdminListApiKeys)(request, env);
  if (normalizedPath === "/api/admin/api-keys" && request.method === "POST") return wrap(handleAdminCreateApiKey)(request, env);
  const apiKeyRevokeMatch = normalizedPath.match(/^\/api\/admin\/api-keys\/([a-f0-9]{12})\/revoke$/);
  if (apiKeyRevokeMatch && request.method === "POST") return wrap((req, e) => handleAdminRevokeApiKey(req, e, { id: apiKeyRevokeMatch[1] }))(request, env);
  const adminNewsHiddenMatch = normalizedPath.match(/^\/api\/admin\/news\/([a-z0-9_]+\/\d+)\/hidden$/);
  if (adminNewsHiddenMatch && request.method === "POST") {
    return wrap((req, e) => handleAdminSetNewsHidden(req, e, { id: adminNewsHiddenMatch[1] }))(request, env);
  }

  if (normalizedPath.startsWith("/api/admin/history")) {
    return wrap(handleAdminHistory)(request, env);
  }


  // ── News (public: market news picked from Telegram channels) ────────────
  if (normalizedPath === "/api/news" && request.method === "GET") return wrap(handleGetNews)(request, env);
  if (normalizedPath === "/api/news/today" && request.method === "GET") return wrap(handleGetNewsToday)(request, env);
  if (normalizedPath === "/api/partner/news" && request.method === "GET") return wrap(handlePartnerGetNews)(request, env);
  if (normalizedPath === "/api/partner/news/today" && request.method === "GET") return wrap(handlePartnerGetNewsToday)(request, env);

  // ── Portfolio API Routes ────────────────────────────────────────────────
  if (normalizedPath === "/api/portfolio/shared")                              return wrap(handleGetSharedPortfolio)(request, env);
  if (normalizedPath === "/api/portfolios") {
    if (request.method === "GET") return wrap(handleGetPortfolios)(request, env);
    if (request.method === "POST") return wrap(handleCreatePortfolio)(request, env);
    if (request.method === "PUT") return wrap(handleUpdatePortfolio)(request, env);
    if (request.method === "DELETE") return wrap(handleDeletePortfolioGroup)(request, env);
  }
  // ── Free plan limits and usage ──────────────────────────────────────────
  if (normalizedPath === "/api/plan" && request.method === "GET") return wrap(handleGetPlan)(request, env);

  // ── Groups and feature access ───────────────────────────────────────────
  const featureAccessMatch = normalizedPath.match(/^\/api\/features\/([a-z0-9_]+)\/access$/);
  if (featureAccessMatch && request.method === "GET") {
    return wrap((req, e) => handleGetFeatureAccess(req, e, { key: featureAccessMatch[1] }))(request, env);
  }
  const groupRequestMatch = normalizedPath.match(/^\/api\/groups\/([a-z0-9_-]+)\/request$/);
  if (groupRequestMatch) {
    const key = groupRequestMatch[1];
    if (request.method === "POST")   return wrap((req, e, c) => handleRequestGroup(req, e, { key }, c))(request, env, ctx);
    if (request.method === "DELETE") return wrap((req, e) => handleCancelGroupRequest(req, e, { key }))(request, env);
  }

  // ── Customized home page ────────────────────────────────────────────────
  if (normalizedPath === "/api/user/home-layout") {
    if (request.method === "GET") return wrap(handleGetHomeLayout)(request, env);
    if (request.method === "PUT") return wrap(handleSaveHomeLayout)(request, env);
  }

  // ── End-to-end Encryption Vault Routes ──────────────────────────────────
  if (normalizedPath === "/api/vault") {
    if (request.method === "GET")    return wrap(handleGetVault)(request, env);
    if (request.method === "PUT")    return wrap(handleSaveVault)(request, env);
  }
  if (normalizedPath === "/api/vault/reset" && request.method === "POST") return wrap(handleResetVault)(request, env);
  if (normalizedPath === "/api/vault/sync" && request.method === "GET") return wrap(handleSyncVaultRecords)(request, env);
  const vaultDeleteManyMatch = normalizedPath.match(/^\/api\/vault\/records\/([^/]+)\/delete$/);
  if (vaultDeleteManyMatch && request.method === "POST") {
    const kind = vaultDeleteManyMatch[1];
    return wrap((req, e) => handleDeleteVaultRecords(req, e, { kind }))(request, env);
  }
  const vaultRecordMatch = normalizedPath.match(/^\/api\/vault\/records\/([^/]+)\/([^/]+)$/);
  if (vaultRecordMatch) {
    const [, kind, id] = vaultRecordMatch;
    if (request.method === "PUT")    return wrap((req, e) => handlePutVaultRecord(req, e, { kind, id }))(request, env);
    if (request.method === "DELETE") return wrap((req, e) => handleDeleteVaultRecord(req, e, { kind, id }))(request, env);
  }
  const vaultRecordsMatch = normalizedPath.match(/^\/api\/vault\/records\/([^/]+)$/);
  if (vaultRecordsMatch) {
    const kind = vaultRecordsMatch[1];
    if (request.method === "GET") return wrap((req, e) => handleListVaultRecords(req, e, { kind }))(request, env);
    if (request.method === "PUT") return wrap((req, e) => handlePutVaultRecords(req, e, { kind }))(request, env);
  }

  // ── Alert Email Routes ──────────────────────────────────────────────────
  if (normalizedPath === "/api/alerts/email") {
    if (request.method === "GET") return wrap(handleGetAlertEmailPrefs)(request, env);
    if (request.method === "PUT") return wrap(handlePutAlertEmailPrefs)(request, env);
  }
  if (normalizedPath === "/api/alerts/email/test" && request.method === "POST") {
    return wrap(handleSendTestEmailAlert)(request, env);
  }

  // ── Sealed Web Push Routes ──────────────────────────────────────────────
  if (normalizedPath === "/api/alerts/push/vapid-key" && request.method === "GET") {
    return wrap(handleGetVapidKey)(request, env);
  }
  if (normalizedPath === "/api/alerts/push/subscription" && request.method === "POST") {
    return wrap(handleSavePushSubscription)(request, env);
  }
  const pushSubDeleteMatch = normalizedPath.match(/^\/api\/alerts\/push\/subscription\/([^/]+)$/);
  if (pushSubDeleteMatch && request.method === "DELETE") {
    return wrap((req, e) => handleDeletePushSubscription(req, e, pushSubDeleteMatch[1]))(request, env);
  }
  if (normalizedPath === "/api/alerts/push/reminders" && request.method === "PUT") {
    return wrap(handlePutPushReminders)(request, env);
  }
  if (normalizedPath === "/api/alerts/push/news") {
    if (request.method === "GET") return wrap(handleGetNewsAlerts)(request, env);
    if (request.method === "PUT") return wrap(handleSetNewsAlerts)(request, env);
  }
  if (normalizedPath === "/api/alerts/push/test" && request.method === "POST") {
    return wrap(handleSendTestPush)(request, env);
  }

  // ── Cheque scan (AI vision; stores nothing; cheques are vault records) ──
  if (normalizedPath === "/api/cheques/scan" && request.method === "POST") {
    return wrap(handleChequeScanRoute)(request, env);
  }
  if (normalizedPath === "/api/cheques/scan/quota" && request.method === "GET") {
    return wrap(handleChequeScanQuotaRoute)(request, env);
  }

  // ── Voice note on a bank SMS (AI audio; stores nothing) ──
  if (normalizedPath === "/api/sms/voice" && request.method === "POST") {
    return wrap(handleSmsVoiceRoute)(request, env);
  }

  // ── Voice assistant: spoken expenses and incomes (AI audio; stores nothing) ──
  if (normalizedPath === "/api/ai/voice" && request.method === "POST") {
    return wrap(handleAiVoiceRoute)(request, env);
  }

  // ── Custom Banks API Routes ─────────────────────────────────────────────
  if (normalizedPath === "/api/banks/custom") {
    if (request.method === "GET")  return wrap(handleListCustomBanks)(request, env);
    if (request.method === "POST") return wrap(handleCreateCustomBank)(request, env);
  }
  const customBankMatch = normalizedPath.match(/^\/api\/banks\/custom\/([^/]+)$/);
  if (customBankMatch && request.method === "DELETE") {
    const bankId = customBankMatch[1];
    return wrap((req, e) => handleDeleteCustomBank(req, e, { bankId }))(request, env);
  }

  // ── Public API Routes ───────────────────────────────────────────────────
  if (normalizedPath === "/api/market/items" || normalizedPath === "/api/market/unified" || normalizedPath === "/api/items") {
    return wrap(handleGetUnifiedMarketItems)(env, request);
  }
  // The Android home-screen widgets (prices of the favourites + the day's news)
  if (normalizedPath === "/api/widget" && request.method === "GET") return wrap(handleGetWidgetFeed)(request, env);
  if (normalizedPath === "/api/prices") return wrap(handleGetPrices)(env, request);
  if (normalizedPath === "/api/prices/book") return wrap(handleGetPriceBook)(env, request);
  if (normalizedPath === "/api/prices/catalog") return wrap(handleGetPriceCatalog)(env, request);
  // The market page's charts: only for users with the market page (checked before the edge cache)
  if (normalizedPath === "/api/sparklines" || normalizedPath === "/api/prices/sparklines") {
    return wrap(async (req, e) => {
      await requireFeature(req, e, "market");
      return handleGetSparklines(e, req);
    })(request, env);
  }
  if (normalizedPath === "/api/prices/history") return wrap(handleGetPriceHistory)(env, request);

  // ── Bourse (Tehran Stock Exchange) Routes ──────────────────────────────
  if (normalizedPath === "/api/bourse/symbols" || normalizedPath === "/api/bourse/search") {
    return wrap(async () => {
      const q = url.searchParams.get("q") || "";
      const limit = parseLimit(url.searchParams.get("limit"), DEFAULT_BOURSE_SEARCH_LIMIT);
      const force = url.searchParams.get("force") === "true";
      if (force) {
        await requireAdmin(request, env);
        await syncCatalogSource(env, "src_def_bourse");
      }
      const symbols = await searchCatalogItems(env, { q, sourceId: "src_def_bourse", limit });
      return new Response(JSON.stringify({ success: true, count: symbols.length, symbols }), {
        headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders },
      });
    })(request, env);
  }
  if (normalizedPath === "/api/bourse/sync" && request.method === "POST") {
    return wrap(async () => {
      await requireAdmin(request, env);
      const syncRes = await syncCatalogSource(env, "src_def_bourse");
      return new Response(JSON.stringify(syncRes), {
        headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders },
      });
    })(request, env);
  }

  // ── Investment Funds (Charisma, Emofid, etc.) Routes ────────────────────
  if (normalizedPath === "/api/funds" || normalizedPath === "/api/funds/search") {
    return wrap(async () => {
      const q = url.searchParams.get("q") || "";
      const limit = parseLimit(url.searchParams.get("limit"), 200);
      const funds = await searchCatalogItems(env, { q, category: "bourse_fund", limit });
      return new Response(JSON.stringify({ success: true, count: funds.length, funds }), {
        headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders },
      });
    })(request, env);
  }
  if (normalizedPath === "/api/funds/sync" && request.method === "POST") {
    return wrap(async () => {
      await requireAdmin(request, env);
      const syncRes = await syncAllCatalogSources(env);
      return new Response(JSON.stringify({ success: true, results: syncRes }), {
        headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders },
      });
    })(request, env);
  }

  if (normalizedPath === "/api/telegram") {
    return wrap(async () => {
      const forceRefresh = url.searchParams.get("force") === "true";
      if (forceRefresh) await requireAdmin(request, env);
      const tgData = await fetchAllPrices(env, forceRefresh);
      return new Response(JSON.stringify(tgData, null, 2), {
        headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders },
      });
    })(request, env);
  }

  // ── 404 fallback ─────────────────────────────────────────────────────
  return new Response(
    JSON.stringify({
      success: false,
      message: "API endpoint not found",
      error: {
        code: "NOT_FOUND",
        message: "API endpoint not found",
      },
    }),
    { status: 404, headers: { "Content-Type": "application/json", ...corsHeaders } }
  );
}

export default {
  async fetch(request, env, ctx) {
    const startedAt = Date.now();
    const response = await handleRequest(request, env, ctx);
    // A WebSocket upgrade is passed through as is
    if (response.status === 101 || response.webSocket) return response;
    return withServerTiming(response, request, startedAt);
  },

  /**
   * Cloudflare Workers Scheduled Cron Trigger Handler
   * Runs automatically every minute to extract due price sources based on fetchIntervalSec
   */
  async scheduled(event, env, ctx) {
    await runCronPolling(event, env, ctx);
  },
};
