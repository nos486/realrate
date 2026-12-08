/**
 * aiSettings.test.js — The admin's choice of voice engine and news model (aiSettings.service.js,
 * newsModel.js, /api/admin/ai-settings)
 */

import { memoryStateDb } from '../helpers/memoryStateDb.js';
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../../src/lib/auth.js', () => ({
  getAuthenticatedUser: vi.fn(),
  isUserAdmin: (email) => email === 'admin@example.com',
}));

import { getAuthenticatedUser } from '../../src/lib/auth.js';
import { loadAiSettings, saveAiSettings } from '../../src/services/ai/aiSettings.service.js';
import { resolveNewsModel } from '../../src/services/news/newsModel.js';
import { handleAdminGetAiSettings, handleAdminSaveAiSettings, handleAdminCheckClaude } from '../../src/handlers/aiSettingsRoutes.js';
import { NEWS_AI_MODEL } from '../../src/config/news.config.js';
import { newsModelFallbackOrder } from '../../src/config/aiModels.js';

const makeEnv = () => ({ DB: memoryStateDb(), GEMINI_API_KEY: 'gkey', AI: { run: vi.fn(async () => ({ response: 'glm' })) } });
const messages = [{ role: 'system', content: 'sys' }, { role: 'user', content: 'usr' }];

afterEach(() => vi.unstubAllGlobals());

describe('AI settings', () => {
  it('defaults to automatic voice and Claude Haiku news', async () => {
    expect(await loadAiSettings(makeEnv())).toEqual({ voiceEngine: 'auto', newsModel: 'claude-haiku-5-5', newsDailyCalls: 600 });
  });

  it('saves only the fields given and refuses unknown ids', async () => {
    const env = makeEnv();
    await saveAiSettings(env, { newsModel: 'gemini-3.5-flash' });
    await saveAiSettings(env, { voiceEngine: 'cf-whisper' });
    expect(await loadAiSettings(env)).toEqual({ voiceEngine: 'cf-whisper', newsModel: 'gemini-3.5-flash', newsDailyCalls: 600 });
    await expect(saveAiSettings(env, { newsModel: 'nope' })).rejects.toThrow();
    await expect(saveAiSettings(env, { voiceEngine: 'nope' })).rejects.toThrow();
  });
});

describe('the news daily limit', () => {
  it('can be raised by the admin within bounds, and a bad value is refused', async () => {
    const env = makeEnv();
    await saveAiSettings(env, { newsDailyCalls: 1500 });
    expect((await loadAiSettings(env)).newsDailyCalls).toBe(1500);
    for (const bad of [10, 5000, 2.5, 'abc']) await expect(saveAiSettings(env, { newsDailyCalls: bad })).rejects.toThrow();
    expect((await loadAiSettings(env)).newsDailyCalls).toBe(1500);
  });
});

describe('the news model', () => {
  it('asks Workers AI by default when the Anthropic key is not set', async () => {
    const env = makeEnv();
    const model = await resolveNewsModel(env, NEWS_AI_MODEL);
    expect(model).toMatchObject({ kind: 'workers', available: true });
    expect(await model.ask(messages, { maxTokens: 100 })).toBe('glm');
    expect(env.AI.run).toHaveBeenCalledTimes(1);
  });

  it('falls back to the next model when the chosen one is retired', async () => {
    const env = makeEnv();
    await saveAiSettings(env, { newsModel: 'glm-5.3' });
    env.AI.run = vi.fn(async (id) => {
      if (id === '@cf/zai-org/glm-5.3') throw new Error('5028: deprecated');
      return { response: 'gemma' };
    });
    const model = await resolveNewsModel(env, NEWS_AI_MODEL);
    expect(await model.ask(messages, { maxTokens: 100 })).toBe('gemma');
    expect(model.used()).toBe('@cf/google/gemma-4-26b-a4b-it');
    // Models that don't reason are not sent reasoning_effort
    expect(env.AI.run.mock.calls[1][1].reasoning_effort).toBeUndefined();
  });

  it('asks the Gemini model the admin chose, with the system and user text', async () => {
    const env = makeEnv();
    await saveAiSettings(env, { newsModel: 'gemini-3.5-flash-lite' });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '[1]' }] } }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const model = await resolveNewsModel(env, NEWS_AI_MODEL);
    expect(model).toMatchObject({ kind: 'gemini', available: true });
    expect(await model.ask(messages, { maxTokens: 500, temperature: 0 })).toBe('[1]');
    expect(fetchMock.mock.calls[0][0]).toContain('gemini-3.5-flash-lite');
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.systemInstruction.parts[0].text).toBe('sys');
    expect(body.contents[0].parts).toEqual([{ text: 'usr' }]);
    expect(body.generationConfig.maxOutputTokens).toBe(500);
    expect(env.AI.run).not.toHaveBeenCalled();
  });

  it('skips Gemini without its key and uses Workers AI instead', async () => {
    const env = { ...makeEnv(), GEMINI_API_KEY: '' };
    await saveAiSettings(env, { newsModel: 'gemini-3.5-flash' });
    const model = await resolveNewsModel(env, NEWS_AI_MODEL);
    expect(model.available).toBe(true);
    // The cheapest Workers AI model
    expect(model.id).toBe('@cf/google/gemma-4-26b-a4b-it');
  });

  it('tries the others cheapest first, the unpriced (Gemini) ones last, never the costly Claude models', () => {
    expect(newsModelFallbackOrder('glm-5.3').map((c) => c.id)).toEqual([
      'glm-5.3', 'gemma-4-26b', 'claude-haiku-5-5', 'deepseek-v4.1-flash', 'qwen3.8-27b', 'gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.6-flash',
    ]);
    expect(newsModelFallbackOrder('gemini-3.6-flash')[1].id).toBe('gemma-4-26b');
    // Sonnet and Opus run only when chosen
    expect(newsModelFallbackOrder('claude-opus-5-5').map((c) => c.id).filter((id) => id.startsWith('claude-'))).toEqual(['claude-opus-5-5', 'claude-haiku-5-5']);
    // An unknown id starts with the default
    expect(newsModelFallbackOrder('gone')[0].id).toBe('claude-haiku-5-5');
  });

  it('asks Claude Haiku by default with the key, at low effort and without temperature', async () => {
    const env = { ...makeEnv(), ANTHROPIC_API_KEY: 'akey' };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: 'end_turn',
      content: [{ type: 'text', text: '[1]' }], usage: { input_tokens: 1, output_tokens: 1 },
    }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    const model = await resolveNewsModel(env, NEWS_AI_MODEL);
    expect(model).toMatchObject({ kind: 'claude', id: 'claude-haiku-5-5', available: true });
    expect(await model.ask(messages, { maxTokens: 500, temperature: 0 })).toBe('[1]');
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('https://api.anthropic.com/v1/messages');
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ model: 'claude-haiku-5-5', max_tokens: 500, system: 'sys', messages: [{ role: 'user', content: 'usr' }], output_config: { effort: 'low' } });
    expect(body.temperature).toBeUndefined();
    expect(env.AI.run).not.toHaveBeenCalled();
  });

  it('falls back from Claude to the next model when Anthropic is overloaded', async () => {
    const env = { ...makeEnv(), ANTHROPIC_API_KEY: 'akey' };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }), { status: 529, headers: { 'content-type': 'application/json' } })));
    env.AI.run = vi.fn(async () => ({ response: 'gemma' }));
    const model = await resolveNewsModel(env, NEWS_AI_MODEL);
    expect(await model.ask(messages, { maxTokens: 100 })).toBe('gemma');
    expect(model.used()).toBe('@cf/google/gemma-4-26b-a4b-it');
  });

  it('asks DeepSeek V4.1 Flash with the feature\'s reasoning effort', async () => {
    const env = makeEnv();
    await saveAiSettings(env, { newsModel: 'deepseek-v4.1-flash' });
    env.AI.run = vi.fn(async () => ({ response: 'ds' }));
    const model = await resolveNewsModel(env, NEWS_AI_MODEL);
    expect(await model.ask(messages, { maxTokens: 100 })).toBe('ds');
    expect(env.AI.run.mock.calls[0][0]).toBe('@cf/deepseek-ai/deepseek-v4.1-flash-1017');
    expect(env.AI.run.mock.calls[0][1].reasoning_effort).toBe('low');
  });

  it('is unavailable with neither Gemini nor Workers AI', async () => {
    const env = { DB: memoryStateDb(), GEMINI_API_KEY: '' };
    expect((await resolveNewsModel(env, NEWS_AI_MODEL)).available).toBe(false);
  });
});

describe('/api/admin/ai-settings', () => {
  const put = (body) => new Request('https://api.realrate.ir/api/admin/ai-settings', { method: 'PUT', body: JSON.stringify(body) });

  it('is admin only', async () => {
    getAuthenticatedUser.mockResolvedValue({ id: 'u1', role: 'user' });
    await expect(handleAdminGetAiSettings(new Request('https://x/api/admin/ai-settings'), makeEnv())).rejects.toThrow();
  });

  it('gives the choice with the lists, and saves a new one', async () => {
    getAuthenticatedUser.mockResolvedValue({ id: 'a1', role: 'admin' });
    const env = makeEnv();
    const saved = await (await handleAdminSaveAiSettings(put({ newsModel: 'gemini-3.6-flash' }), env)).json();
    expect(saved).toMatchObject({ success: true, newsModel: 'gemini-3.6-flash', voiceEngine: 'auto' });
    const got = await (await handleAdminGetAiSettings(new Request('https://x/api/admin/ai-settings'), env)).json();
    expect(got.newsModel).toBe('gemini-3.6-flash');
    expect(got.voiceEngines.length).toBeGreaterThan(1);
    expect(got.newsModels[0].id).toBe('claude-haiku-5-5');
    expect(got.newsModels.map((m) => m.id)).toEqual(expect.arrayContaining(['claude-sonnet-5-5', 'claude-opus-5-5']));
    expect(got.voiceEngines.map((e) => e.id)).toContain('cf-whisper-turbo-claude-haiku-5-5');
  });
});

describe('/api/admin/ai-settings/check-claude', () => {
  const post = () => new Request('https://api.realrate.ir/api/admin/ai-settings/check-claude', { method: 'POST' });
  const json = (body, status, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

  it('is admin only', async () => {
    getAuthenticatedUser.mockResolvedValue({ id: 'u1', role: 'user' });
    await expect(handleAdminCheckClaude(post(), { ...makeEnv(), ANTHROPIC_API_KEY: 'akey' })).rejects.toThrow();
  });

  it('says when the key is not set on the Worker, without calling Anthropic', async () => {
    getAuthenticatedUser.mockResolvedValue({ id: 'a1', role: 'admin' });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const body = await (await handleAdminCheckClaude(post(), makeEnv())).json();
    expect(body).toMatchObject({ ok: false, keySet: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows Anthropic's own error as it is, never the key", async () => {
    getAuthenticatedUser.mockResolvedValue({ id: 'a1', role: 'admin' });
    vi.stubGlobal('fetch', vi.fn(async () => json({ type: 'error', error: { type: 'forbidden', message: 'Request not allowed' } }, 403, { 'request-id': 'req_1' })));
    const res = await handleAdminCheckClaude(post(), { ...makeEnv(), ANTHROPIC_API_KEY: 'sk-secret-value' });
    const text = await res.text();
    expect(JSON.parse(text)).toMatchObject({ ok: false, keySet: true, status: 403, errorType: 'forbidden', message: 'Request not allowed', requestId: 'req_1', model: 'claude-haiku-5-5' });
    expect(text).not.toContain('sk-secret-value');
  });

  it('answers ok when Anthropic replies', async () => {
    getAuthenticatedUser.mockResolvedValue({ id: 'a1', role: 'admin' });
    vi.stubGlobal('fetch', vi.fn(async () => json({
      id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: 'end_turn',
      content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 1, output_tokens: 1 },
    }, 200, { 'request-id': 'req_2' })));
    const body = await (await handleAdminCheckClaude(post(), { ...makeEnv(), ANTHROPIC_API_KEY: 'akey' })).json();
    expect(body).toMatchObject({ ok: true, status: 200, answer: 'ok', requestId: 'req_2' });
  });
});
