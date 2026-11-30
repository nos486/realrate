/**
 * news.service.js — The news section: read the Telegram channels and the international news feeds
 * every minute and publish what matters to the market
 *
 * Each run (from the minute cron, cronPolling.job.js):
 *   1. every channel's public page (t.me/s/<channel>) is read; a post newer than the last one seen
 *      is new (a channel read for the first time gives its latest NEWS_LIMITS.firstReadPosts).
 *      Every international feed (RSS/Atom, English) is read too; an article not seen on an earlier
 *      read is new, unless older than NEWS_LIMITS.feedMaxAgeHours (a feed read for the first time
 *      gives its latest NEWS_LIMITS.firstReadPosts). Its items are `source: "world"`.
 *      A channel marked `translate` (English) gives `source: "world"` posts too.
 *   2. keywords drop what is clearly not market news (political or security words alone are not
 *      enough: an economic word is needed too), and a vulgar word drops a post (no model tokens
 *      spent on either); so does what the desk always rejects by its form — a recap, an ad, a bare
 *      price list, one company's news, a quote without enough market words, and an international
 *      article with no strong market word and nothing about Iran (domain/news.js)
 *   3. a post that repeats news already published, or news the model rejected lately (another
 *      channel's repost), is dropped
 *   4. the rest go to Workers AI in batches: one short prompt for several posts decides what is
 *      published and writes its headline and summary (in Persian: an English article is
 *      translated; its own text and link are kept with it). Nothing is published without the model:
 *      no keyword-only publishing, and no other model is tried when it fails.
 * Posts the model hasn't decided yet — beyond the run's or the day's budget, or in a batch it failed
 * on (the error is logged and kept for the admin's panel) — wait in a queue (`news:pending`, at
 * most NEWS_LIMITS.pendingMax, dropped after NEWS_LIMITS.pendingMaxHours) and go first next run.
 * The channels' cursors and the feeds' seen lists always move on: a post is read once, and never
 * decided twice.
 * Every post sent to the model and not published — the request failed, the answer was unreadable or
 * left it out, the model rejected it, or it was set aside — is logged (table news_ai_log, kept
 * NEWS_LIMITS.aiLogHours) with what was sent and why, for the admin's «درخواست‌های ردشده».
 */

import {
  DEFAULT_NEWS_CHANNELS,
  DEFAULT_NEWS_FEEDS,
  LEGACY_DEFAULT_FEED_IDS,
  LEGACY_DEFAULT_CHANNELS,
  NEWS_LIMITS,
  NEWS_AI_MODEL,
} from "../../config/news.config.js";
import {
  parseTelegramPosts,
  isNewsCandidate,
  isWorldCandidate,
  hasProfanity,
  wordSet,
  isDuplicateNews,
  buildNewsPrompt,
  newsMaxTokens,
  parseNewsVerdicts,
  fallbackNewsItem,
  normalizeChannel,
  tehranDayStart,
} from "../../domain/news.js";
import { parseNewsFeed, normalizeFeed } from "../../domain/newsFeeds.js";
import { dbInsertNews, dbInsertNewsAiLog, dbRecentNewsTexts, dbRecentRejectedTexts } from "../../repositories/news.repository.js";
import { getStateStore } from "../../repositories/stateStore.repository.js";
import { USER_AGENT } from "../market/sources/parsingUtils.js";
import { resolveNewsModel } from "./newsModel.js";
import { loadAiSettings } from "../ai/aiSettings.service.js";
import { maybeUpdateNewsAnalysis } from "./newsAnalysis.service.js";
import { notifyImportantNews } from "./newsPush.service.js";
import { enqueueChannelNews } from "../bot/messengers.js";
import { logger } from "../../lib/logger.js";

const CHANNELS_KEY = "news:channels";
const STATUS_KEY = "news:status";
const LOCK_KEY = "news:lock";
const PENDING_KEY = "news:pending";
const FEEDS_KEY = "news:feeds";
const cursorKey = (channel) => `news:cursor:${channel}`;
/** A feed's articles seen on its last read (their post ids) */
const feedSeenKey = (feed) => `news:feedseen:${feed}`;
/** The model calls of a Tehran day (the budget and the report share the same day) */
const aiDayKey = (now) => `news:ai:${tehranDayStart(now)}`;
const FETCH_TIMEOUT_MS = 10000;
/** An answer as text, for the log */
const answerText = (answer) => (answer === undefined ? "" : typeof answer === "string" ? answer : JSON.stringify(answer ?? null));
const FETCH_CONCURRENCY = 6;

/** A channel as the list keeps it: on or paused, and whether its (English) posts are translated */
const channelEntry = (username, entry) => ({
  username,
  enabled: typeof entry === "string" ? true : entry?.enabled !== false,
  translate: typeof entry === "string" ? false : entry?.translate === true,
});

/**
 * The channels read: the admin's list, or the default one. A default channel added to the code
 * after the admin saved their list is added to it (enabled), once: the saved list remembers which
 * defaults it has seen (`known`), so a default the admin removed does not come back.
 * @returns {Promise<Array<{ username: string, enabled: boolean, translate: boolean }>>}
 */
export async function getNewsChannels(env) {
  const saved = await getStateStore(env)?.get(CHANNELS_KEY, "json").catch(() => null);
  const defaults = DEFAULT_NEWS_CHANNELS.map((c) => channelEntry(c.username, c));
  if (!Array.isArray(saved?.channels)) return defaults;
  const channels = saved.channels.map((c) => channelEntry(c.username, c));
  const known = new Set(Array.isArray(saved.known) ? saved.known : LEGACY_DEFAULT_CHANNELS);
  const names = new Set(channels.map((c) => c.username));
  const added = defaults.filter((c) => !known.has(c.username) && !names.has(c.username));
  return added.length ? [...channels, ...added].slice(0, NEWS_LIMITS.maxChannels) : channels;
}

/**
 * Save the admin's list of channels
 * @param {Array<string|{ username: string, enabled?: boolean, translate?: boolean }>} list
 * @returns {Promise<Array<{ username: string, enabled: boolean, translate: boolean }>>}
 */
export async function saveNewsChannels(env, list) {
  const seen = new Set();
  const channels = [];
  for (const entry of Array.isArray(list) ? list : []) {
    const username = normalizeChannel(typeof entry === "string" ? entry : entry?.username);
    if (!username || seen.has(username)) continue;
    seen.add(username);
    channels.push(channelEntry(username, entry));
  }
  if (channels.length > NEWS_LIMITS.maxChannels) channels.length = NEWS_LIMITS.maxChannels;
  // Every default now in the code counts as seen: what is not in the list was removed on purpose
  await getStateStore(env)?.put(CHANNELS_KEY, JSON.stringify({ channels, known: DEFAULT_NEWS_CHANNELS.map((c) => c.username) }));
  return channels;
}

/**
 * Everything whose news is international, for the bots' choice of what they post: the feeds, and
 * the channels whose posts are translated (their id is the channel's name)
 * @returns {Promise<Array<{ id: string, title: string, enabled: boolean }>>}
 */
export async function getWorldSources(env) {
  const [feeds, channels] = await Promise.all([getNewsFeeds(env), getNewsChannels(env)]);
  return [
    ...feeds.map(({ id, title, enabled }) => ({ id, title, enabled })),
    ...channels.filter((c) => c.translate).map((c) => ({ id: c.username, title: `@${c.username}`, enabled: c.enabled })),
  ];
}

/**
 * The international feeds read: the admin's list, or the default one. A default feed added to the
 * code after the admin saved their list is added to it (enabled), once: the saved list remembers
 * which defaults it has seen (`known`), so a default the admin removed does not come back.
 */
export async function getNewsFeeds(env) {
  const saved = await getStateStore(env)?.get(FEEDS_KEY, "json").catch(() => null);
  if (!Array.isArray(saved?.feeds)) return DEFAULT_NEWS_FEEDS.map((feed) => ({ ...feed, enabled: true }));
  const known = new Set(Array.isArray(saved.known) ? saved.known : LEGACY_DEFAULT_FEED_IDS);
  const ids = new Set(saved.feeds.map((f) => f.id));
  const urls = new Set(saved.feeds.map((f) => f.url));
  const added = DEFAULT_NEWS_FEEDS.filter((f) => !known.has(f.id) && !ids.has(f.id) && !urls.has(f.url)).map((f) => ({ ...f, enabled: true }));
  return added.length ? [...saved.feeds, ...added].slice(0, NEWS_LIMITS.maxFeeds) : saved.feeds;
}

/**
 * Save the admin's list of feeds (an address that isn't http(s) is dropped; one id or address once)
 * @param {Array<{ id?: string, title?: string, url: string, enabled?: boolean }>} list
 * @returns {Promise<Array<{ id: string, title: string, url: string, enabled: boolean }>>}
 */
export async function saveNewsFeeds(env, list) {
  const ids = new Set();
  const urls = new Set();
  const feeds = [];
  for (const entry of Array.isArray(list) ? list : []) {
    const feed = normalizeFeed(entry);
    if (!feed || ids.has(feed.id) || urls.has(feed.url)) continue;
    ids.add(feed.id);
    urls.add(feed.url);
    feeds.push(feed);
  }
  if (feeds.length > NEWS_LIMITS.maxFeeds) feeds.length = NEWS_LIMITS.maxFeeds;
  // Every default now in the code counts as seen: what is not in the list was removed on purpose
  await getStateStore(env)?.put(FEEDS_KEY, JSON.stringify({ feeds, known: DEFAULT_NEWS_FEEDS.map((f) => f.id) }));
  return feeds;
}

/** The last run, by channel (admin panel) */
export async function getNewsStatus(env) {
  return (await getStateStore(env)?.get(STATUS_KEY, "json").catch(() => null)) || null;
}

async function fetchChannelPage(channel) {
  const res = await fetch(`https://t.me/s/${channel}`, {
    headers: { "User-Agent": USER_AGENT, "Accept-Language": "fa,en;q=0.8" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cf: { cacheTtl: 0 },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function fetchFeedXml(url) {
  const res = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.5",
      "Accept-Language": "en",
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cf: { cacheTtl: 0 },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

/** `fn` over the items, at most `limit` at a time */
async function mapLimited(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * One run over every channel
 * @param {object} env - env.DB, env.AI (Workers AI; optional), env.KV not used
 * @param {{ now?: number, force?: boolean, fetchPage?: Function, fetchFeed?: Function }} [opts] - force: run even
 *   while another run holds the lock, and send a short batch without waiting for more posts (admin); fetchPage / fetchFeed: read a channel's page / a feed (tests)
 * @returns {Promise<{ skipped?: boolean, checked: number, candidates: number, published: number, waiting?: number, aiCalls: number }>}
 */
export async function runNewsPolling(env, { now = Date.now(), force = false, fetchPage = fetchChannelPage, fetchFeed = fetchFeedXml, readPrices } = {}) {
  const store = getStateStore(env);
  if (!store) return { skipped: true, checked: 0, candidates: 0, published: 0, aiCalls: 0 };

  // One run at a time (a run that takes longer than a minute isn't started over)
  const holders = await store.increment(LOCK_KEY, 1, { expirationTtl: 50 });
  if (holders > 1 && !force) return { skipped: true, checked: 0, candidates: 0, published: 0, aiCalls: 0 };

  try {
    const result = await pollChannels(env, store, now, fetchPage, fetchFeed, force);
    // The analyst's card, when new news came in (at most every NEWS_ANALYSIS.minIntervalMinutes)
    result.analysis = await maybeUpdateNewsAnalysis(env, { now, readPrices }).catch((err) => {
      logger.warn("[News] analysis failed:", { error: err?.message });
      return { updated: false, reason: "error" };
    });
    return result;
  } finally {
    // The lock is the scheduled run's: an admin's forced run alongside it leaves it be
    if (holders === 1) await store.delete(LOCK_KEY).catch(() => {});
  }
}

const postKey = (p) => `${p.channel}/${p.postId}`;

/** The queue as stored: posts not older than NEWS_LIMITS.pendingMaxHours */
function readPending(raw, now) {
  let list = [];
  try {
    list = JSON.parse(raw || "[]");
  } catch {
    list = [];
  }
  const oldest = now - NEWS_LIMITS.pendingMaxHours * 3600_000;
  return (Array.isArray(list) ? list : [])
    .filter((p) => p && p.channel && Number.isInteger(p.postId) && typeof p.text === "string" && (p.publishedAt || now) >= oldest);
}

/** The queue to store: what the posts need to be decided later, at most NEWS_LIMITS.pendingMax (the oldest go first) */
function writePendingList(posts) {
  const list = posts.map(({ channel, postId, url, text, image, publishedAt, source, tries, seenAt }) => ({
    channel, postId, url, text, image, publishedAt, ...(source === "world" ? { source } : {}), ...(tries ? { tries } : {}), ...(seenAt ? { seenAt } : {}),
  }));
  if (list.length > NEWS_LIMITS.pendingMax) {
    logger.warn("[News] the queue is full — the oldest waiting posts are dropped", { dropped: list.length - NEWS_LIMITS.pendingMax });
  }
  return list.slice(-NEWS_LIMITS.pendingMax);
}

/** Runs kept in the report (only those that decided something or failed) */
const REPORT_RUNS = 12;
const REPORT_COUNTS = ["checked", "notMarket", "duplicates", "sent", "rejected", "published", "aiCalls"];

/**
 * The admin's report, carried in the status (no extra read or write): this run, today's totals
 * (Tehran day) and the last runs that did something
 * @param {object} previous - the previous status
 * @param {{ at: number, checked: number, notMarket: number, duplicates: number, sent: number,
 *   rejected: number, published: number, waiting: number, aiCalls: number, error: string }} run
 * @returns {{ run: object, today: object, runs: object[] }}
 */
export function newsReport(previous, run) {
  const day = tehranDayStart(run.at);
  const today = previous?.today?.day === day ? { ...previous.today } : { day, ...Object.fromEntries(REPORT_COUNTS.map((k) => [k, 0])) };
  for (const k of REPORT_COUNTS) today[k] = (Number(today[k]) || 0) + (Number(run[k]) || 0);
  if (run.error) today.errors = (Number(today.errors) || 0) + 1;
  // A run kept only for what it did (posts merely waiting in the queue add nothing new)
  const busy = run.checked || run.error;
  const runs = [...(busy ? [run] : []), ...(Array.isArray(previous?.runs) ? previous.runs : [])].slice(0, REPORT_RUNS);
  return { run, today, runs };
}

/**
 * The new articles of the feeds: those not seen on the feed's last read and not older than
 * NEWS_LIMITS.feedMaxAgeHours (a feed read for the first time: its latest firstReadPosts). A feed's
 * article has no growing number, and a late one can carry an earlier time than one already read,
 * so what was seen is remembered (the feed's own window), not a cursor.
 */
async function readFeeds(feeds, cursors, previous, status, now, fetchFeed) {
  const oldest = now - NEWS_LIMITS.feedMaxAgeHours * 3600_000;
  const results = await mapLimited(feeds, FETCH_CONCURRENCY, async (feed) => {
    try {
      return { feed, ...parseNewsFeed(await fetchFeed(feed.url, feed), feed.id) };
    } catch (err) {
      return { feed, error: err?.message || "fetch failed", posts: [] };
    }
  });
  const fresh = [];
  const seenWrites = [];
  const titles = {};
  for (const { feed, error, posts } of results) {
    titles[feed.id] = feed.title;
    const before = previous.feeds?.[feed.id] || {};
    status.feeds[feed.id] = {
      title: feed.title,
      ok: !error,
      error: error ? String(error).slice(0, 120) : "",
      items: posts.length,
      published: before.published || 0,
    };
    // A feed that couldn't be read keeps what it saw (its articles are read next time)
    if (error) continue;
    const raw = cursors.get(feedSeenKey(feed.id));
    let seen = null;
    try {
      seen = raw ? new Set(JSON.parse(raw)) : null;
    } catch {
      seen = null;
    }
    // A time in the future (a feed's clock or time zone wrong) reads as now
    const dated = posts.map((p) => ({ ...p, publishedAt: Math.min(p.publishedAt || now, now), source: "world" }));
    const recent = dated.filter((p) => p.publishedAt >= oldest);
    const newer = seen ? recent.filter((p) => !seen.has(p.postId)) : recent.slice(-NEWS_LIMITS.firstReadPosts);
    fresh.push(...newer);
    const ids = dated.map((p) => p.postId).slice(-NEWS_LIMITS.feedSeenMax);
    const next = JSON.stringify(ids);
    if (ids.length && next !== raw) seenWrites.push([feedSeenKey(feed.id), next]);
  }
  return { fresh, seenWrites, titles };
}

async function pollChannels(env, store, now, fetchPage, fetchFeed, force = false) {
  const listed = (await getNewsChannels(env)).filter((c) => c.enabled !== false);
  const channels = listed.map((c) => c.username);
  // An English channel's posts go the international way: translated, under «بین‌الملل»
  const translated = new Set(listed.filter((c) => c.translate).map((c) => c.username));
  const feeds = (await getNewsFeeds(env)).filter((f) => f.enabled !== false);
  const cursors = await store.getMany([...channels.map(cursorKey), ...feeds.map((f) => feedSeenKey(f.id)), PENDING_KEY]);
  // Candidates left undecided by earlier runs (newest-first cap; stale ones dropped)
  const pending = readPending(cursors.get(PENDING_KEY), now);
  const previous = (await getNewsStatus(env)) || {};
  const status = { at: now, channels: {}, feeds: {}, published: 0, aiCalls: 0, aiError: "", aiModel: NEWS_AI_MODEL.label };

  // 1. New posts of every channel, and new articles of every feed
  const [pages, feedRead] = await Promise.all([
    mapLimited(channels, FETCH_CONCURRENCY, async (channel) => {
      try {
        return { channel, ...parseTelegramPosts(await fetchPage(channel)) };
      } catch (err) {
        return { channel, error: err?.message || "fetch failed", posts: [] };
      }
    }),
    readFeeds(feeds, cursors, previous, status, now, fetchFeed),
  ]);

  const fresh = [];
  const titles = {};
  const nextCursor = {};
  for (const page of pages) {
    const cursor = parseInt(cursors.get(cursorKey(page.channel)) || "0", 10) || 0;
    // A post of another channel (a forward shown on this page) belongs to that channel
    const own = page.posts.filter((p) => p.channel === page.channel);
    const newer = (cursor ? own.filter((p) => p.postId > cursor) : own.slice(-NEWS_LIMITS.firstReadPosts))
      .map((p) => (translated.has(page.channel) ? { ...p, source: "world" } : p));
    titles[page.channel] = page.title || previous.channels?.[page.channel]?.title || page.channel;
    nextCursor[page.channel] = Math.max(cursor, ...own.map((p) => p.postId));
    status.channels[page.channel] = {
      title: titles[page.channel],
      ok: !page.error,
      error: page.error ? String(page.error).slice(0, 120) : "",
      lastPostId: nextCursor[page.channel],
      published: previous.channels?.[page.channel]?.published || 0,
    };
    // A page that couldn't be read keeps its cursor (its posts are read next time)
    if (page.error) nextCursor[page.channel] = cursor;
    fresh.push(...newer);
  }
  Object.assign(titles, feedRead.titles);
  fresh.push(...feedRead.fresh);
  fresh.sort((a, b) => a.publishedAt - b.publishedAt || a.postId - b.postId);

  // 2. Keywords: not market news, or vulgar, is never sent to the model (the waiting ones are
  // already past them)
  const pendingIds = new Set(pending.map(postKey));
  const screened = [...pending];
  let notMarket = 0;
  for (const post of fresh) {
    if (pendingIds.has(postKey(post))) continue;
    if (hasProfanity(post.text) || !(post.source === "world" ? isWorldCandidate(post.text) : isNewsCandidate(post.text))) notMarket++;
    // When it was first read: a short batch waits for more posts until its oldest has waited enough
    else screened.push({ ...post, seenAt: now });
  }

  // 3. Repeats of published news, of news the model rejected lately (another channel's repost would
  // be rejected again), and of each other; both are read only when there is a post to compare with
  // them — most runs have none
  const [recentNews, recentRejected] = screened.length
    ? await Promise.all([
      dbRecentNewsTexts(env, now - NEWS_LIMITS.duplicateWindowHours * 3600_000),
      dbRecentRejectedTexts(env, now - NEWS_LIMITS.aiLogHours * 3600_000).catch(() => []),
    ])
    : [[], []];
  const recent = [...recentNews.map((r) => wordSet(`${r.title}\n${r.text}`)), ...recentRejected.map((r) => wordSet(r.text))];
  const candidates = [];
  let duplicates = 0;
  for (const post of screened) {
    const words = wordSet(post.text);
    if (recent.some((r) => isDuplicateNews(words, r)) || candidates.some((c) => isDuplicateNews(words, c.words))) {
      duplicates++;
      continue;
    }
    candidates.push({ ...post, words });
  }

  // 4. The model, within the run's and the day's budget
  const usedToday = parseInt((await store.get(aiDayKey(now))) || "0", 10) || 0;
  // The day's budget is the admin's (site settings → AI models)
  const { newsDailyCalls: dayBudget } = await loadAiSettings(env);
  const callsLeft = Math.max(0, Math.min(NEWS_LIMITS.aiCallsPerRun, dayBudget - usedToday));
  const newsModel = await resolveNewsModel(env, NEWS_AI_MODEL);
  status.aiModel = newsModel.label;
  const hasModel = newsModel.available;
  // Posts whose request already failed: set aside after NEWS_LIMITS.aiMaxTries, else tried alone
  // and last, so a post the model can't take never holds the others back
  // The posts the model was sent and that weren't published, for the admin (one write per run)
  const aiLog = [];
  const logPosts = (reason, posts, { requestId = "", error = "", answer } = {}) => {
    for (const p of posts) {
      aiLog.push({
        at: now,
        requestId,
        reason,
        post: postKey(p),
        channel: p.channel,
        url: p.url,
        source: p.source,
        text: Array.from(String(p.text || "")).slice(0, NEWS_LIMITS.aiTextChars).join(""),
        tries: p.tries || 0,
        error,
        answer: answerText(answer).slice(0, NEWS_LIMITS.aiLogAnswerChars),
      });
    }
  };
  const gaveUp = candidates.filter((p) => (p.tries || 0) >= NEWS_LIMITS.aiMaxTries);
  if (gaveUp.length) {
    logPosts("gaveUp", gaveUp, { error: `set aside after ${NEWS_LIMITS.aiMaxTries} failed requests` });
    logger.error("[News] posts the model failed on repeatedly — set aside", { posts: gaveUp.map(postKey), tries: NEWS_LIMITS.aiMaxTries });
  }
  const firstTry = candidates.filter((p) => !p.tries);
  const retried = candidates.filter((p) => p.tries > 0 && p.tries < NEWS_LIMITS.aiMaxTries);
  const batches = [];
  for (let i = 0; i < firstTry.length; i += NEWS_LIMITS.aiBatchSize) batches.push(firstTry.slice(i, i + NEWS_LIMITS.aiBatchSize));
  // A short last batch whose posts are all fresh waits for more (every request repeats the
  // instructions); it goes once its oldest has waited NEWS_LIMITS.aiBatchWaitMinutes. A post queued
  // before seenAt existed counts as old.
  const short = batches.at(-1);
  const holding = Boolean(short) && !force && short.length < NEWS_LIMITS.aiBatchSize
    && Math.min(...short.map((p) => p.seenAt || 0)) > now - NEWS_LIMITS.aiBatchWaitMinutes * 60_000;
  const held = holding ? batches.pop() : [];
  for (const post of retried) batches.push([post]);

  const published = [];
  const deferred = [];
  let decided = 0;
  for (let b = 0; b < batches.length; b++) {
    const batch = batches[b];
    // No model, or over the run's or the day's budget: nothing is published without it (no
    // keyword-only publishing); they wait in the queue
    if (!hasModel || b >= callsLeft) {
      deferred.push(...batches.slice(b).flat());
      break;
    }
    let verdicts;
    let answer;
    let unreadable = false;
    const requestId = `${now}-${b + 1}`;
    try {
      status.aiCalls++;
      answer = await newsModel.ask(buildNewsPrompt(batch), { maxTokens: newsMaxTokens(batch.length) + NEWS_AI_MODEL.reasoningTokens, temperature: 0 });
      verdicts = parseNewsVerdicts(answer, batch.length);
      // An answer that says nothing about any post: the model failed
      if (verdicts.size === 0) {
        unreadable = true;
        const text = answerText(answer);
        throw new Error(`unreadable answer (no JSON verdicts): «${text.replace(/\s+/g, " ").trim().slice(0, 100)}»`);
      }
    } catch (err) {
      // Every model failed (the others were tried): no keyword-only publishing; these posts and the rest
      // wait for the next run, and the error is logged and shown in the admin's panel
      status.aiError = String(err?.message || err).slice(0, 240);
      logger.error("[News] model failed — nothing published, posts kept for the next run", {
        model: newsModel.id,
        posts: batches.slice(b).flat().length,
        error: status.aiError,
      });
      logPosts(unreadable ? "unreadable" : "error", batch.map((p) => ({ ...p, tries: (p.tries || 0) + 1 })), { requestId, error: status.aiError, answer });
      // The failed request's posts count a try
      deferred.push(...batch.map((p) => ({ ...p, tries: (p.tries || 0) + 1 })));
      // A post retried alone failed on its own: the next one is still asked. A first try failing
      // means the model is likely down: the rest wait as they are
      if (batch.length === 1 && batch[0].tries > 0) continue;
      deferred.push(...batches.slice(b + 1).flat());
      break;
    }

    // A post the answer left out (cut off by the output limit, skipped) waits for the next run
    const missed = batch.filter((_, i) => !verdicts.has(i));
    if (missed.length) {
      deferred.push(...missed);
      logPosts("missed", missed, { requestId, error: "the answer left the post out", answer });
      logger.warn("[News] the model's answer left posts out — kept for the next run", { posts: missed.length });
    }
    decided += batch.length - missed.length;
    batch.forEach((post, i) => {
      let verdict = verdicts.get(i);
      // The model's headline slipped into another language: the post's own words, its verdict
      // kept — but an English article's own words aren't Persian: not published
      if (verdict?.keep && verdict.foreign && post.source === "world") {
        logPosts("foreign", [post], { requestId, error: `foreign words in the Persian: «${verdict.title}»` });
        logger.warn("[News] the model's Persian for an article had foreign words — not published", { post: postKey(post) });
        return;
      }
      if (verdict?.keep && verdict.foreign) {
        const own = fallbackNewsItem(post.text);
        verdict = { ...verdict, title: own.title, summary: own.summary };
      }
      if (!verdict?.keep) {
        // No verdict: left out of the answer (logged above)
        if (verdict) logPosts("rejected", [post], { requestId });
        return;
      }
      published.push({
        id: `${post.channel}/${post.postId}`,
        channel: post.channel,
        channelTitle: titles[post.channel] || post.channel,
        postId: post.postId,
        url: post.url,
        title: verdict.title,
        summary: verdict.summary,
        text: post.text.slice(0, NEWS_LIMITS.storedTextChars),
        category: verdict.category,
        importance: verdict.importance,
        image: post.image,
        publishedAt: post.publishedAt || now,
        source: post.source === "world" ? "world" : "telegram",
        ai: true,
      });
    });
  }
  // The held batch (the newest posts) waits in the queue for more
  deferred.push(...held);
  if (status.aiCalls) await store.increment(aiDayKey(now), status.aiCalls, { expirationTtl: 2 * 86400 });

  // The undecided wait in the queue (the cursors move on regardless)
  const waiting = writePendingList(deferred);

  await dbInsertNews(env, published);
  // The log is the admin's view only: a failed write never holds the run back
  await dbInsertNewsAiLog(env, aiLog).catch((err) => {
    logger.warn("[News] the model's log was not saved:", { error: err?.message });
  });
  // The bots (Telegram, Rubika) post the international news the site just published (translated once, here)
  await enqueueChannelNews(env, published, now).catch((err) => {
    logger.warn("[News] queuing for the bot failed:", { error: err?.message });
  });
  // Important fresh news: a push to the browsers that asked for it
  if (published.length) {
    await notifyImportantNews(env, published, { now }).catch((err) => {
      logger.warn("[News] push failed:", { error: err?.message });
    });
  }
  for (const item of published) {
    // An English channel's item is international, but counted with the channels
    const counted = (item.source === "world" && status.feeds[item.channel]) || status.channels[item.channel];
    if (counted) counted.published++;
  }
  status.published = published.length;
  status.aiCallsToday = usedToday + status.aiCalls;
  // The day's budget used up is not a model error: a note for the panel (logged once a day)
  status.budgetUsedUp = hasModel && deferred.length > 0 && usedToday + status.aiCalls >= dayBudget;
  if (status.budgetUsedUp && !previous.budgetUsedUp) {
    logger.warn("[News] the day's model budget is used up — posts wait in the queue", { waiting: waiting.length });
  }
  if (!status.aiError && !hasModel && candidates.length) {
    status.aiError = "AI binding is not configured";
    logger.error("[News] no model (AI binding) — nothing published", { candidates: candidates.length });
  }
  Object.assign(status, newsReport(previous, {
    at: now,
    // A post is counted once, when it is decided (a waiting one, the run that decides it)
    checked: notMarket + duplicates + decided,
    notMarket,
    duplicates,
    sent: decided,
    rejected: decided - published.length,
    published: published.length,
    waiting: waiting.length,
    aiCalls: status.aiCalls,
    error: status.aiError,
  }));

  await Promise.all([
    ...Object.entries(nextCursor)
      .filter(([channel, id]) => id > 0 && String(id) !== cursors.get(cursorKey(channel)))
      .map(([channel, id]) => store.put(cursorKey(channel), String(id))),
    ...feedRead.seenWrites.map(([key, value]) => store.put(key, value)),
    // The queue is written only when it has or had posts
    waiting.length || pending.length ? store.put(PENDING_KEY, JSON.stringify(waiting)) : null,
    store.put(STATUS_KEY, JSON.stringify(status)),
  ]);

  if (published.length) logger.info("[News] published", { count: published.length, candidates: candidates.length });
  return { checked: status.run.checked, candidates: candidates.length, published: published.length, waiting: waiting.length, aiCalls: status.aiCalls };
}
