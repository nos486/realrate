/**
 * news.config.js — The news section: the Telegram channels and the international (English) RSS/Atom
 * feeds it reads, the keywords that pick a post for a closer look, and the Workers AI model that
 * makes the final call and writes the (Persian) headline and summary
 *
 * Only news that can move the dollar, gold, coins, precious metals or the economy as a whole is
 * published; a single exchange symbol's or company's news is not. The admin can change both lists
 * (admin panel → اخبار); until then DEFAULT_NEWS_CHANNELS and DEFAULT_NEWS_FEEDS are read (a default
 * added later reaches a saved list once).
 */

/**
 * The Telegram channels read when the admin has not saved a list of their own: `username` is the
 * channel's public name (t.me/s/<username>); `translate` marks a channel that posts in English —
 * its posts go the international feeds' way (English keywords, the model translates the headline
 * and summary, the «بین‌الملل» filter)
 */
export const DEFAULT_NEWS_CHANNELS = [
  // Domestic economy and market news
  { username: "khabari" },
  { username: "bourse24ir" },
  { username: "digital_khabar" },
  { username: "twitter_bourse" },
  { username: "eghtesadonline" },
  { username: "jaryane_eghtesad" },
  { username: "donyaeeqtesad" },
  { username: "tejaratnews" },
  // Domestic agencies (breaking news, official decisions)
  { username: "akhbarefori" },
  { username: "irna_1313" },
  { username: "tasnimnews" },
  { username: "farsna" },
  // Foreign agencies' Persian services
  { username: "bbcpersian" },
  { username: "radiofarda" },
  { username: "indypersian" },
  { username: "euronewspersian" },
  { username: "iranintltv" },
  // Foreign agencies in English
  { username: "bloomberg", translate: true },
  { username: "insiderpaper", translate: true },
];

/**
 * The default channels that existed before the admin's saved list started to remember which
 * defaults it has seen (see getNewsChannels): a saved list without that memory has seen exactly
 * these, so a channel added to the defaults since then reaches it
 */
export const LEGACY_DEFAULT_CHANNELS = ["khabari", "bourse24ir", "digital_khabar", "twitter_bourse", "eghtesadonline", "jaryane_eghtesad"];

/**
 * International news feeds (RSS 2.0 or Atom), read when the admin has not saved a list of their
 * own: `id` names the feed in the news ids ("<id>/<number>") and must stay the same, `title` is the
 * source shown on every item. English articles: the model translates and summarizes them.
 */
export const DEFAULT_NEWS_FEEDS = [
  { id: "cnbc_economy", title: "CNBC", url: "https://www.cnbc.com/id/20910258/device/rss/rss.html" },
  { id: "cnbc_world", title: "CNBC", url: "https://www.cnbc.com/id/100727362/device/rss/rss.html" },
  { id: "bbc_business", title: "BBC", url: "https://feeds.bbci.co.uk/news/business/rss.xml" },
  { id: "bbc_middle_east", title: "BBC", url: "https://feeds.bbci.co.uk/news/world/middle_east/rss.xml" },
  { id: "aljazeera", title: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml" },
  { id: "fxstreet", title: "FXStreet", url: "https://www.fxstreet.com/rss/news" },
  { id: "oilprice", title: "OilPrice.com", url: "https://oilprice.com/rss/main" },
  { id: "guardian_world", title: "The Guardian", url: "https://www.theguardian.com/world/rss" },
  { id: "guardian_business", title: "The Guardian", url: "https://www.theguardian.com/business/rss" },
  { id: "nyt_world", title: "The New York Times", url: "https://rss.nytimes.com/services/xml/rss/nyt/World.xml" },
  { id: "nyt_business", title: "The New York Times", url: "https://rss.nytimes.com/services/xml/rss/nyt/Business.xml" },
  { id: "wsj_markets", title: "WSJ", url: "https://feeds.a.dj.com/rss/RSSMarketsMain.xml" },
  { id: "marketwatch", title: "MarketWatch", url: "https://feeds.content.dowjones.io/public/rss/mw_topstories" },
  { id: "france24", title: "France 24", url: "https://www.france24.com/en/rss" },
  { id: "skynews_world", title: "Sky News", url: "https://feeds.skynews.com/feeds/rss/world.xml" },
  { id: "middle_east_eye", title: "Middle East Eye", url: "https://www.middleeasteye.net/rss" },
  { id: "cointelegraph", title: "Cointelegraph", url: "https://cointelegraph.com/rss" },
  { id: "axios", title: "Axios", url: "https://api.axios.com/feed/" },
  // The Post's own feeds (feeds.washingtonpost.com) refuse the Worker (502, timeouts): its
  // articles of the last day through Google News
  {
    id: "wapo",
    title: "The Washington Post",
    url: "https://news.google.com/rss/search?q=site:washingtonpost.com+when:1d&hl=en-US&gl=US&ceid=US:en",
  },
  { id: "bloomberg_markets", title: "Bloomberg", url: "https://feeds.bloomberg.com/markets/news.rss" },
  { id: "investing_commodities", title: "Investing.com", url: "https://www.investing.com/rss/news_11.rss" },
  { id: "investing_forex", title: "Investing.com", url: "https://www.investing.com/rss/news_1.rss" },
  { id: "al_monitor", title: "Al-Monitor", url: "https://www.al-monitor.com/rss" },
  { id: "ft_economy", title: "Financial Times", url: "https://www.ft.com/global-economy?format=rss" },
];

/**
 * The default feeds that existed before the admin's saved list started to remember which defaults
 * it has seen (see getNewsFeeds): a saved list without that memory has seen exactly these, so a
 * feed added to the defaults since then reaches it, and one the admin removed stays removed
 */
export const LEGACY_DEFAULT_FEED_IDS = ["cnbc_economy", "cnbc_world", "bbc_business", "bbc_middle_east", "aljazeera", "fxstreet", "oilprice"];

/** Where a news item came from (the `source` column; the news page's «بین‌الملل» filter is `world`) */
export const NEWS_SOURCES = ["telegram", "world"];

export const NEWS_LIMITS = {
  /** A channel read for the first time: its latest posts, so the page starts with some news */
  firstReadPosts: 10,
  /** Posts waiting for the model (its budget, or a failure): at most this many, for this long */
  pendingMax: 60,
  pendingMaxHours: 6,
  /** Channels in the list (each one is a fetch every minute) */
  maxChannels: 30,
  /** Feeds in the list (each one is a fetch every minute) */
  maxFeeds: 30,
  /** A feed's article older than this is never sent (a feed read for the first time, a late item) */
  feedMaxAgeHours: 12,
  /** A feed's items remembered as seen (the feed's own window; an item is decided once) */
  feedSeenMax: 200,
  /**
   * Posts sent to the model in one request (one prompt for several posts): every request repeats the
   * whole instructions, so fuller requests mean fewer of them and fewer tokens per post
   */
  aiBatchSize: 12,
  /**
   * A batch short of aiBatchSize waits for more posts until its oldest has waited this long: every
   * request repeats the whole instructions (most of a small batch's tokens), so a few full requests
   * cost much less than one per post each minute
   */
  aiBatchWaitMinutes: 10,
  /**
   * A post whose request failed is tried again on its own (so it never holds others back), at most
   * this many times in all; then it is set aside and logged, so one post the model can't take
   * never blocks the queue
   */
  aiMaxTries: 3,
  /** Model requests in one run (posts beyond this wait for the next minute) */
  aiCallsPerRun: 3,
  /**
   * A post's text sent to the model, in characters: the opening carries the news (the headline and
   * the facts), the rest rarely changes the verdict or the summary, and input tokens are most of the cost
   */
  aiTextChars: 900,
  /** A post's text kept, in characters */
  storedTextChars: 3000,
  /** News older than this is deleted (hourly) */
  retentionDays: 30,
  /** The model's requests that published nothing (the admin's «درخواست‌های ردشده») are kept this long */
  aiLogHours: 24,
  /** Of a failed request's answer, the characters kept for the admin */
  aiLogAnswerChars: 2000,
  /** Rows of the log the admin's panel reads at once (newest first) */
  aiLogPage: 300,
  /**
   * A post this close (shared words) to one already published — or to one the model rejected in the
   * last aiLogHours — is the same news: never sent again
   */
  duplicateSimilarity: 0.6,
  /** Hours of published news a new post is compared with */
  duplicateWindowHours: 36,
};

/**
 * Why a post sent to the model was not published (the `reason` of the news_ai_log table):
 *  - error: the request failed (Workers AI refused it, a timeout, …); the post is tried again
 *  - unreadable: the answer had no JSON verdicts; the post is tried again
 *  - missed: the answer left the post out (cut off by the output limit); it is tried again
 *  - rejected: the model read it and said it isn't market news
 *  - foreign: the model's Persian for an international article had foreign words
 *  - gaveUp: its requests failed NEWS_LIMITS.aiMaxTries times; set aside, never asked again
 */
export const NEWS_AI_LOG_REASONS = ["error", "unreadable", "missed", "rejected", "foreign", "gaveUp"];

/** The news section's default model, on Workers AI (the `AI` binding in wrangler.toml): GLM 5.3 */
const GLM = { id: "@cf/zai-org/glm-5.3", label: "GLM 5.3" };

/**
 * The model screening and summarizing posts (the admin's choice, config/aiModels.js; this is the
 * default's own options): when it fails the other models are tried in turn, and only when all fail
 * nothing is published; the posts wait for the next run, and the error is logged and shown in
 * the admin's panel. GLM 5.3 always reasons (it can't be turned off: `enable_thinking` must
 * stay true, and is not sent); the least of it is asked, and `reasoningTokens` more output tokens
 * are allowed for it on top of the answer's. The answer is a JSON array, so no `json_object` here.
 */
export const NEWS_AI_MODEL = { ...GLM, options: { reasoning_effort: "low" }, reasoningTokens: 4000 };

/** What a news item is about (the page's filters) */
export const NEWS_CATEGORIES = {
  currency: "ارز",
  gold: "طلا و سکه",
  metals: "فلزات",
  oil: "نفت و انرژی",
  bourse: "بورس و شاخص",
  economy: "اقتصاد",
  crypto: "رمزارز",
  politics: "سیاسی و امنیتی",
};

/**
 * Keywords (Persian text is normalized first: ي→ی, ك→ک, no half-spaces). A post needs a score of
 * NEWS_KEYWORD_MIN_SCORE to reach the model, and at least one economic word (strong or weak): a
 * strong word is 2, a weak one 1, a political or security word (context) 1, a word that marks a
 * single symbol's news or an ad takes 2 off.
 */
export const NEWS_KEYWORDS = {
  strong: [
    "دلار", "یورو", "درهم", "ارز", "نرخ ارز", "بازار ارز", "حواله", "مرکز مبادله", "نیما",
    "طلا", "سکه", "انس", "اونس", "مثقال", "آبشده", "نقره", "پلاتین", "پالادیوم", "مس", "فلزات گرانبها",
    "تورم", "نرخ بهره", "بانک مرکزی", "فدرال رزرو", "فدرال", "نقدینگی", "رکود", "ارزش پول", "پول ملی",
    "تحریم", "مذاکره", "برجام", "اسنپ بک",
    "نفت", "برنت", "اوپک", "بیت کوین", "بیتکوین", "تتر",
    // The stock market as a whole (one symbol's news is not wanted: see negative)
    "شاخص کل", "شاخص بورس", "شاخص هم وزن", "بورس تهران", "ارزش معاملات", "پول حقیقی", "صندوق تثبیت",
  ],
  weak: [
    "قیمت", "بازار", "اقتصاد", "اقتصادی", "بانک", "بودجه", "مالیات", "یارانه", "بنزین", "صادرات",
    "واردات", "گمرک", "کسری", "رشد", "سقوط", "جهش", "افزایش", "کاهش", "رکورد", "ریال", "تومان",
    "بورس", "فرابورس", "وزیر اقتصاد",
    "مسکن", "خودرو", "حقوق", "دستمزد", "سود بانکی", "اوراق",
  ],
  // Politics and security: they count, but never alone — a post needs an economic word too
  // (a statement about a war is not market news by itself)
  context: [
    "جنگ", "حمله", "آتش بس", "ترامپ", "آمریکا", "اسرائیل", "نظامی", "موشک",
    "آژانس", "شورای امنیت", "هسته ای", "بازرسان", "غنی سازی",
  ],
  negative: [
    "نماد", "عرضه اولیه", "صف خرید", "صف فروش", "مجمع عمومی", "افزایش سرمایه", "سود تقسیمی",
    "تبلیغ", "عضو شوید", "عضویت", "کد تخفیف", "سیگنال", "vip", "ثبت نام", "لینک ورود", "پیج",
    // A single company's reports (Codal): not the market as a whole
    "کدال", "صورت مالی", "صورت های مالی", "گزارش فعالیت ماهانه", "درآمد ماهانه", "سود خالص", "سود هر سهم",
  ],
};

/**
 * The same kinds of keywords for the international (English) feeds, matched lowercase as whole
 * words; they are added to NEWS_KEYWORDS' lists, so one score works for both languages
 */
export const NEWS_KEYWORDS_EN = {
  strong: [
    "dollar", "dollars", "dxy", "dollar index", "euro", "yuan", "currency", "currencies", "forex", "exchange rate",
    "gold", "bullion", "silver", "platinum", "palladium", "copper", "precious metals",
    "inflation", "cpi", "pce", "interest rate", "interest rates", "rate cut", "rate cuts", "rate hike", "rate hikes",
    "central bank", "federal reserve", "fed", "fomc", "powell", "ecb", "treasury yields", "bond yields", "recession",
    "gdp", "payrolls", "sanctions", "sanction", "tariff", "tariffs", "trade war",
    "oil", "crude", "brent", "wti", "opec", "natural gas", "lng", "hormuz",
    "bitcoin", "crypto", "cryptocurrency", "ethereum", "stablecoin", "tether",
  ],
  weak: [
    "price", "prices", "market", "markets", "economy", "economic", "stocks", "stock market", "wall street",
    "bonds", "treasury", "trade", "exports", "imports", "budget", "debt", "deficit",
    "growth", "jobs", "unemployment", "surge", "surges", "plunge", "plunges", "rally", "slump", "record",
    "nasdaq", "dow", "shipping", "tanker", "tankers", "imf", "world bank",
  ],
  context: [
    "war", "attack", "strike", "strikes", "ceasefire", "missile", "missiles", "military", "israel", "iran",
    "iranian", "tehran", "trump", "white house", "nuclear", "iaea", "security council", "houthi", "houthis",
    "red sea", "gulf", "russia", "ukraine", "china", "hezbollah", "gaza",
  ],
  negative: [
    "sponsored", "advertisement", "podcast", "watch live", "newsletter", "quiz", "webinar", "subscribe",
    "earnings call", "shares of", "ipo", "price target", "buy rating", "stock pick", "stocks to buy",
    // A single company's news (results, deals, its chief): the desk never publishes it
    "earnings", "quarterly results", "quarterly profit", "revenue", "ceo", "chief executive", "merger",
    "acquisition", "acquire", "acquires", "takeover", "stake in", "its shares", "shares rose", "shares fell",
  ],
};

export const NEWS_KEYWORD_MIN_SCORE = 2;

/**
 * What the news desk always rejects, by its form rather than its subject (the REJECT list of the
 * desk's instructions, domain/news.js): a post with one of these phrases is dropped before the
 * model, whatever its keywords — a recap or digest of older news, a greeting, an opinion piece,
 * an interview, technical analysis or a price call, an ad. Matched as whole words on the normalized
 * text, Persian and English.
 */
export const NEWS_DROP_PHRASES = [
  // Recaps and digests
  "مرور اخبار", "مهمترین اخبار", "مهم ترین اخبار", "خلاصه اخبار", "اخبار مهم امروز", "تیتر روزنامه", "تیتر روزنامه ها",
  "صفحه اول روزنامه", "صفحه نخست روزنامه", "روزنامه های امروز", "گزیده اخبار", "اخبار هفته", "مرور هفته",
  // Greetings and the like
  "صبح بخیر", "صبحتون بخیر", "شب بخیر", "شبتون بخیر", "فال روز", "حدیث روز", "سخن روز",
  // Opinion, interviews, analysis and calls
  "یادداشت روز", "یادداشت اختصاصی", "سرمقاله", "تحلیل تکنیکال", "پیش بینی قیمت", "مصاحبه اختصاصی", "گفتگوی اختصاصی", "گفت و گوی اختصاصی",
  "پادکست", "پیشنهاد خرید", "پیشنهاد فروش",
  // Ads
  "لینک عضویت", "عضو کانال شوید", "خرید اشتراک", "کلیک کنید",
  // English: recaps, briefings, opinion, analysis and calls, the rest of a news site
  "morning briefing", "evening briefing", "morning bid", "the week ahead", "week ahead", "week in review",
  "what to watch", "things to know", "recap", "op-ed",
  "podcast", "newsletter", "quiz", "crossword", "horoscope", "recipe", "recipes", "obituary", "in pictures",
  "photos of the week", "best deals", "technical analysis", "price prediction",
  "price forecast", "should you buy", "time to buy", "stocks to watch", "top stocks",
];

/**
 * A quote (a post that opens with «name: …», e.g. «Minister: …»): words, not an event, which the
 * desk rejects unless it is itself an official decision. Such a post needs this score (more market
 * words than a statement in passing) to reach the model.
 */
export const NEWS_QUOTE_MIN_SCORE = 4;

/**
 * A bare price list (the desk rejects «market reports with nothing but prices»): at least `minLines`
 * lines, `numberShare` of them with a number, and no line longer than `maxLineChars` (no sentence
 * of news among them)
 */
export const NEWS_PRICE_LIST = { minLines: 4, numberShare: 0.6, maxLineChars: 60 };

/** Words of Iran (English): an international article that has one reaches the model even without an economic word */
export const NEWS_IRAN_WORDS = ["iran", "iranian", "iranians", "tehran", "persian gulf", "islamic republic", "khamenei", "pezeshkian"];

/** Vulgar words: a post with one is never published (dropped before the model) */
export const NEWS_PROFANITY = [
  "کیر", "کیری", "کیرم", "کون", "کونی", "جنده", "مادرجنده", "کسکش", "کس کش", "کصکش", "کسخل", "کس خل",
  "کس ننت", "حرومزاده", "حرامزاده", "پدرسگ", "پدر سگ", "گاییدن", "گاییدم", "گایید", "بگا", "گوه", "گه خوری",
  "تخمی", "لاشی", "جاکش",
];

/**
 * The analyst's card: the model reads the day's news (headlines and summaries) and explains it —
 * no forecast of any market (the day's news alone can't call one). Written again when new news
 * came in, at most every `minIntervalMinutes`.
 */
export const NEWS_ANALYSIS = {
  /**
   * The model (the others are tried when it fails): a little reasoning (the method is in
   * the prompt) and a JSON object as the answer
   */
  model: { ...GLM, options: { response_format: { type: "json_object" }, reasoning_effort: "low" } },
  /** 0: the same news gives the same view (as far as the model allows) */
  temperature: 0,
  minIntervalMinutes: 30,
  /** The day's first analysis waits for this much news */
  minNews: 3,
  /** News read for one analysis (the most important and the newest) */
  maxNews: 30,
  /** Characters of each item's summary sent */
  summaryChars: 220,
  /** At most this many a day: every half hour of the day (minIntervalMinutes) */
  perDay: 48,
  /** Output tokens, with the reasoning's */
  maxTokens: 4000,
};

/** Pushes for important news (services/news/newsPush.service.js) */
export const NEWS_PUSH = {
  /** Only news published this recently (not a new channel's backlog) */
  freshMinutes: 30,
  /** One notification at most this often */
  minIntervalMinutes: 10,
  /** Browsers reached in one run (each is a request) */
  maxDevices: 200,
};
