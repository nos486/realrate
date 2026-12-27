/**
 * partnerNews.test.js — the news for another service's server: the key is required, and an item
 * carries only the title, the AI summary and the source (never the original text, image or a Telegram link)
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

const auth = vi.hoisted(() => ({ user: { id: 'a1', role: 'admin' } }));
vi.mock('../../src/lib/auth.js', () => ({ getAuthenticatedUser: vi.fn(async () => auth.user) }));
import { handlePartnerGetNews, handlePartnerGetNewsToday } from '../../src/handlers/partnerNewsRoutes.js';
import { handleAdminListApiKeys, handleAdminCreateApiKey, handleAdminRevokeApiKey } from '../../src/handlers/apiKeyRoutes.js';
import { createApiKey } from '../../src/services/partnerKeys.service.js';
import { dbInsertNews } from '../../src/repositories/news.repository.js';
import { resetD1SchemaCache } from '../../src/repositories/d1Schema.js';
import { sqliteD1 } from '../helpers/sqliteD1.js';

let KEY = '';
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
    env = { DB: sqliteD1() };
    KEY = (await createApiKey(env, 'تالافی')).key;
    auth.user = { id: 'a1', role: 'admin' };
    await dbInsertNews(env, [row(1, 'telegram'), row(2, 'world', { url: 'https://news.example/a' })]);
  });

  it('refuses a missing, wrong or unknown key', async () => {
    await expect(handlePartnerGetNews(ask('/api/partner/news', ''), env)).rejects.toMatchObject({ statusCode: 401 });
    await expect(handlePartnerGetNews(ask('/api/partner/news', 'rr_' + 'x'.repeat(43)), env)).rejects.toMatchObject({ statusCode: 401 });
    await expect(handlePartnerGetNews(ask('/api/partner/news', 'short'), env)).rejects.toMatchObject({ statusCode: 401 });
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

  it('makes a key once, keeps only its hash, lists it without the key, and stops it when revoked', async () => {
    const created = await (await handleAdminCreateApiKey(new Request('https://x/api/admin/api-keys', { method: 'POST', body: JSON.stringify({ name: 'شریک ۲' }) }), env)).json();
    expect(created.key).toMatch(/^rr_/);
    const listed = await (await handleAdminListApiKeys(new Request('https://x/api/admin/api-keys'), env)).json();
    expect(listed.keys.map((k) => k.name)).toContain('شریک ۲');
    expect(JSON.stringify(listed)).not.toContain(created.key);
    const stored = JSON.stringify(await env.DB.prepare('SELECT * FROM api_keys').all());
    expect(stored).not.toContain(created.key);
    expect((await handlePartnerGetNews(ask('/api/partner/news', created.key), env)).status).toBe(200);
    const row = (await env.DB.prepare('SELECT last_used_at FROM api_keys WHERE id = ?').bind(created.item.id).first());
    expect(row.last_used_at).toBeGreaterThan(0);
    await handleAdminRevokeApiKey(new Request('https://x'), env, { id: created.item.id });
    await expect(handlePartnerGetNews(ask('/api/partner/news', created.key), env)).rejects.toMatchObject({ statusCode: 401 });
    // The other key is untouched
    expect((await handlePartnerGetNews(ask('/api/partner/news'), env)).status).toBe(200);
  });

  it('is for the admin only, and a key needs a name', async () => {
    auth.user = { id: 'u', role: 'user' };
    await expect(handleAdminListApiKeys(new Request('https://x'), env)).rejects.toMatchObject({ statusCode: 403 });
    await expect(handleAdminCreateApiKey(new Request('https://x', { method: 'POST', body: '{"name":"a"}' }), env)).rejects.toMatchObject({ statusCode: 403 });
    auth.user = { id: 'a1', role: 'admin' };
    await expect(handleAdminCreateApiKey(new Request('https://x', { method: 'POST', body: '{"name":" "}' }), env)).rejects.toMatchObject({ statusCode: 400 });
  });
});
