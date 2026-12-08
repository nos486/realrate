/**
 * claude.js — Ask an Anthropic Claude model a text-only question (Messages API, official SDK)
 *
 * Used by the news section (screening, translating and summarizing posts, the daily analysis) and by
 * the voice engines that read a transcript (config/voiceEngines.js). The key is the ANTHROPIC_API_KEY
 * Worker secret (config/ai.config.js), never stored in code or app_state.
 *
 * Failures are ClaudeError: `reason` is short (the HTTP status and Anthropic's message, never the key
 * or the prompt) and is shown to admins only; `busy` marks Anthropic being overloaded or rate limited
 * (529 / 429 / 503), when another model may still answer.
 *
 * No `temperature` is sent: on the API version the SDK speaks, sampling parameters are rejected. Light
 * tasks run at `effort: "low"` (adaptive thinking stays on, but a short task rarely thinks), which keeps
 * them fast and cheap.
 */

import Anthropic from "@anthropic-ai/sdk";

export const CLAUDE_TIMEOUT_MS = 45000;
const MAX_OUTPUT_TOKENS = 4000;

export class ClaudeError extends Error {
  constructor(reason, { status = 0, timedOut = false } = {}) {
    super(reason);
    this.name = "ClaudeError";
    this.reason = reason;
    this.status = status;
    this.busy = status === 529 || status === 503 || status === 429;
    this.timedOut = timedOut;
    // A model this key cannot reach (retired, or not on the account): another may still answer
    this.unavailable = status === 404;
  }
}

const shortReason = (text) => String(text || "").replace(/\s+/g, " ").trim().slice(0, 200);

/**
 * The model's text answer to a system prompt and one user message
 * @param {string} apiKey
 * @param {string} modelId a Claude model id (config/ai.config.js CLAUDE_MODELS)
 * @param {{ systemPrompt: string, userText: string, maxTokens?: number, effort?: "low"|"medium"|"high", timeoutMs?: number }} req
 * @returns {Promise<string>}
 */
export async function claudeAskText(apiKey, modelId, req) {
  // One retry for a passing hiccup; the callers already fall back to other models
  const client = new Anthropic({ apiKey, timeout: req.timeoutMs || CLAUDE_TIMEOUT_MS, maxRetries: 1 });
  let message;
  try {
    message = await client.messages.create({
      model: modelId,
      max_tokens: req.maxTokens || MAX_OUTPUT_TOKENS,
      system: req.systemPrompt,
      messages: [{ role: "user", content: req.userText }],
      output_config: { effort: req.effort || "low" },
    });
  } catch (err) {
    if (err instanceof Anthropic.APIConnectionTimeoutError) {
      throw new ClaudeError("پاسخ مدل بیش از حد طول کشید.", { timedOut: true });
    }
    if (err instanceof Anthropic.APIError && err.status) {
      const detail = err.error?.error?.message || err.message;
      throw new ClaudeError(`HTTP ${err.status}: ${shortReason(detail)}`, { status: err.status });
    }
    throw new ClaudeError(shortReason(err?.message) || "اتصال به Claude برقرار نشد.");
  }

  if (message.stop_reason === "refusal") {
    throw new ClaudeError(`پاسخی برنگشت (refusal${message.stop_details?.category ? `: ${message.stop_details.category}` : ""}).`);
  }
  const text = (message.content || [])
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");
  if (!text) throw new ClaudeError(`پاسخی برنگشت (${message.stop_reason || "empty"}).`);
  return text;
}

/**
 * Check that this Worker can reach Anthropic with the key: one tiny request to the cheapest model.
 * Answers what Anthropic said, as it said it (status, error type and message, request id), for the
 * admin to read; never the key itself.
 * @param {string} apiKey
 * @param {string} modelId
 * @returns {Promise<{ ok: boolean, status: number, model: string, durationMs: number, errorType?: string, message?: string, requestId?: string, answer?: string }>}
 */
export async function claudeCheck(apiKey, modelId) {
  const start = Date.now();
  const client = new Anthropic({ apiKey, timeout: 20000, maxRetries: 0 });
  try {
    const { data: message, request_id: requestId } = await client.messages
      .create({ model: modelId, max_tokens: 64, messages: [{ role: "user", content: "Reply with: ok" }], output_config: { effort: "low" } })
      .withResponse();
    const answer = (message.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").slice(0, 100);
    return { ok: true, status: 200, model: modelId, durationMs: Date.now() - start, requestId: requestId || "", answer };
  } catch (err) {
    const base = { ok: false, model: modelId, durationMs: Date.now() - start };
    if (err instanceof Anthropic.APIError && err.status) {
      return {
        ...base,
        status: err.status,
        errorType: String(err.error?.error?.type || err.error?.type || ""),
        message: String(err.error?.error?.message || err.message || "").slice(0, 500),
        requestId: err.requestID || "",
      };
    }
    return { ...base, status: 0, errorType: err?.name || "Error", message: String(err?.message || err).slice(0, 500) };
  }
}
