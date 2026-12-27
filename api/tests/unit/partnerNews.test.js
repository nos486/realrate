/**
 * partnerNews.test.js — the news for another service's server: the key is required, and an item
 * carries only the title, the AI summary and the source (never the original text, image or a Telegram link)
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { handlePartnerGetNews, handlePartnerGetNewsToday } from '../../src/handlers/partnerNewsRoutes.js';
import { dbInsertNews } from '../../src/repositories/news.repository.js';
import { resetD1SchemaCache } from '../../src/repositories/d1Schema.js';
import { sqliteD1 } from '../helpers/sqliteD1.js';

const KEY = 'k'.repeat(32);
const ask = (path, key = KEY) => new Request(`https://x${path}`, { headers: key ? { Authorization: `Bearer ${key}` } : {} });
const now = Date.now();
const row = (n, source, extra = {}) => ({
  id: `c/${n}`, channel: 'c', channelTitle: 'کانال', postId: n, url: `https://t.me/c/${n}`, title: `تیتر ${n}`,
  summary: `خلاصه ${n}`, text: `متن کامل ${n}`, category: 'gold', importance: 3, image: 'https://img/x.jpg',
  publishedAt: now - n * 60000, source, ai: true, ...extra,
});

describe('partner news', () => {
  let env;
  beforeEach(async () => {
    resetD1SchemaCache();
    env = { DB: sqliteD1(), PARTNER_API_KEY: KEY };
    await dbInsertNews(env, [row(1, 'telegram'), row(2, 'world', { url: 'https://news.example/a' })]);
  });

  it('refuses a missing or wrong key, and an unset or short secret', async () => {
    await expect(handlePartnerGetNews(ask('/api/partner/news', ''), env)).rejects.toMatchObject({ statusCode: 401 });
    await expect(handlePartnerGetNews(ask('/api/partner/news', 'x'.repeat(32)), env)).rejects.toMatchObject({ statusCode: 401 });
    await expect(handlePartnerGetNews(ask('/api/partner/news'), { ...env, PARTNER_API_KEY: undefined })).rejects.toMatchObject({ statusCode: 403 });
    await expect(handlePartnerGetNews(ask('/api/partner/news', 'short'), { ...env, PARTNER_API_KEY: 'short' })).rejects.toMatchObject({ statusCode: 403 });
    await expect(handlePartnerGetNewsToday(ask('/api/partner/news/today', ''), env)).rejects.toMatchObject({ statusCode: 401 });
  });

  it('gives only what the partner may show, and links only an international article', async () => {
    const body = await (await handlePartnerGetNews(ask('/api/partner/news'), env)).json();
    expect(body.items.map((n) => n.id)).toEqual(['c/1', 'c/2']);
    const [tg, world] = body.items;
    expect(tg).toEqual({
      id: 'c/1', title: 'تیتر 1', summary: 'خلاصه 1', category: 'gold', importance: 3,
      publishedAt: tg.publishedAt, source: 'telegram', sourceName: 'کانال', url: '',
    });
    expect(world.url).toBe('https://news.example/a');
    expect(JSON.stringify(body)).not.toMatch(/متن کامل|img\/x|t\.me/);
  });

  it('today: the analysis and the top items in the same safe shape', async () => {
    const body = await (await handlePartnerGetNewsToday(ask('/api/partner/news/today'), env)).json();
    expect(body.top.length).toBe(2);
    expect(JSON.stringify(body)).not.toMatch(/متن کامل|img\/x|t\.me/);
  });
});
