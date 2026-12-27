/**
 * partnerNewsRoutes.js — The news for another service's server (server-to-server, read-only)
 *
 * Endpoints (the `PARTNER_API_KEY` secret as `Authorization: Bearer <key>`; no user session, no Pro feature):
 *   GET /api/v1/partner/news        — Published news, newest first (?limit, ?before, ?category, ?important=1, ?source=world|telegram)
 *   GET /api/v1/partner/news/today  — The analyst's card and today's most important news
 *
 * An item carries only what may be shown to the partner's own users: title, the AI summary, category,
 * importance, time, the source's name and, for an international article, its link. Never the original text or
 * image, and no link out to Telegram.
 */

import { AppError } from "../lib/AppError.js";
import { jsonResponse } from "../lib/helpers.js";
import { timingSafeEqual } from "../lib/security.js";
import { edgeCachedJson } from "../lib/edgeCache.js";
import { dbListNews, dbTopNewsSince } from "../repositories/news.repository.js";
import { getNewsAnalysis } from "../services/news/newsAnalysis.service.js";
import { tehranDayStart } from "../domain/news.js";
import { NEWS_CATEGORIES, NEWS_SOURCES } from "../config/news.config.js";

const MAX_PAGE = 50;
const TODAY_TOP = 6;
const CACHE_SEC = 30;

/** The shortest key accepted, so an unset or trivial secret never opens the route */
const MIN_KEY_LENGTH = 24;

/**
 * Refuse a request that doesn't carry the partner key
 * @param {Request} request
 * @param {object} env
 */
export function requirePartnerKey(request, env) {
  const key = String(env?.PARTNER_API_KEY || "");
  if (key.length < MIN_KEY_LENGTH) throw AppError.forbidden("دسترسی شریک پیکربندی نشده است.", "PARTNER_NOT_CONFIGURED");
  const match = /^Bearer (.+)$/.exec(request.headers.get("Authorization") || "");
  if (!match || !timingSafeEqual(match[1], key)) throw AppError.unauthorized("کلید نامعتبر است.", "INVALID_PARTNER_KEY");
}

/** What the partner may show of a news item */
export function toPartnerItem(n) {
  return {
    id: n.id,
    title: n.title,
    summary: n.summary,
    category: n.category,
    importance: n.importance,
    publishedAt: n.publishedAt,
    source: n.source,
    sourceName: n.channelTitle || "",
    // Only an international article is linked; a Telegram post is never
    url: n.source === "world" ? n.url : "",
  };
}

export async function handlePartnerGetNews(request, env) {
  requirePartnerKey(request, env);
  const params = new URL(request.url).searchParams;
  const limit = Math.min(MAX_PAGE, Math.max(1, parseInt(params.get("limit") || "20", 10) || 20));
  const before = Math.max(0, parseInt(params.get("before") || "0", 10) || 0);
  const category = Object.hasOwn(NEWS_CATEGORIES, params.get("category") || "") ? params.get("category") : "";
  const importance = params.get("important") === "1" ? 2 : 0;
  const source = NEWS_SOURCES.includes(params.get("source")) ? params.get("source") : "";
  const query = new URLSearchParams({ limit, before, category, importance, source }).toString();
  const { items, hasMore } = await edgeCachedJson(`https://news.cache/partner-list?${query}`, CACHE_SEC, async () => {
    const found = await dbListNews(env, { limit, before, category, importance, source });
    return { items: found.items.map(toPartnerItem), hasMore: found.hasMore };
  });
  return jsonResponse({ success: true, items, hasMore, categories: NEWS_CATEGORIES }, 200, request, {
    "Cache-Control": "private, max-age=0",
  });
}

export async function handlePartnerGetNewsToday(request, env) {
  requirePartnerKey(request, env);
  const body = await edgeCachedJson("https://news.cache/partner-today", CACHE_SEC, async () => {
    const now = Date.now();
    const [today, analysis] = await Promise.all([dbTopNewsSince(env, tehranDayStart(now), TODAY_TOP), getNewsAnalysis(env)]);
    // Early in the day: the last 24 hours instead
    const top = today.length >= 3 ? today : await dbTopNewsSince(env, now - 86400000, TODAY_TOP);
    return { analysis, top: top.map(toPartnerItem) };
  });
  return jsonResponse({ success: true, ...body }, 200, request, { "Cache-Control": "private, max-age=0" });
}
