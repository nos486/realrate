/**
 * newsModel.js — Ask the news section's model, the one the admin chose (config/aiModels.js)
 *
 * The prompts are built once; this sends them to Workers AI (with the model's own options), or as text to
 * Gemini or Claude (at low effort: screening and translating posts is light work). A model whose key is
 * not set is left out. The chosen model is asked first; when it fails the other available ones are tried in turn,
 * and only when all fail does the error go up.
 */

import { GEMINI_API_KEY_SECRET, ANTHROPIC_API_KEY_SECRET } from "../../config/ai.config.js";
import { newsModelChoiceById, newsModelFallbackOrder, DEFAULT_NEWS_MODEL_CHOICE } from "../../config/aiModels.js";
import { loadAiSettings } from "../ai/aiSettings.service.js";
import { geminiAskText } from "../ai/gemini.js";
import { claudeAskText } from "../ai/claude.js";
import { logger } from "../../lib/logger.js";
import { askWorkersAi, hasWorkersAi } from "./workersAi.js";

/** The options a Workers AI choice is asked with: the feature's, minus reasoning ones for a model that doesn't reason */
function workersOptions(choice, base) {
  const { reasoning_effort: effort, ...rest } = base.options || {};
  return choice.reasoning && effort !== undefined ? { ...rest, reasoning_effort: effort } : rest;
}

/**
 * The models to use now, the admin's choice first and then every other available one, cheapest first
 * (config/aiModels.js), so a model that fails (retired: 5028, over capacity, an unreadable request) never stops the run
 * @param {object} env
 * @param {{ id: string, label: string, options?: object }} base the feature's Workers AI options
 * @returns {Promise<{ id: string, label: string, kind: string, available: boolean, used: () => string, ask: (messages: object[], opts: { maxTokens: number, temperature?: number }) => Promise<string|object> }>}
 */
export async function resolveNewsModel(env, base) {
  const { newsModel } = await loadAiSettings(env);
  const first = newsModelChoiceById(newsModel) || newsModelChoiceById(DEFAULT_NEWS_MODEL_CHOICE);
  const keys = { gemini: env?.[GEMINI_API_KEY_SECRET], claude: env?.[ANTHROPIC_API_KEY_SECRET] };
  /** The prompt as one system text and one user text (Gemini and Claude take no message list here) */
  const asText = (messages) => ({
    systemPrompt: messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n"),
    userText: messages.filter((m) => m.role !== "system").map((m) => m.content).join("\n\n"),
  });
  const ASK = {
    gemini: (c) => (messages, { maxTokens, temperature = 0 }) => geminiAskText(keys.gemini, c.model, { ...asText(messages), maxTokens, temperature }),
    // No temperature: Claude's API version rejects sampling parameters
    claude: (c) => (messages, { maxTokens }) => claudeAskText(keys.claude, c.model, { ...asText(messages), maxTokens, effort: "low" }),
    workers: (c) => (messages, opts) => askWorkersAi(env, { id: c.model, options: workersOptions(c, base) }, messages, opts),
  };
  const chain = newsModelFallbackOrder(first.id)
    .filter((c) => (c.kind === "workers" ? hasWorkersAi(env) : Boolean(keys[c.kind])))
    .map((c) => ({ id: c.model, label: c.label, kind: c.kind, ask: ASK[c.kind](c) }));
  let used = chain[0]?.id || first.model || first.id;
  return {
    id: chain[0]?.id || first.model || first.id,
    label: chain[0]?.label || first.label,
    kind: chain[0]?.kind || first.kind,
    available: chain.length > 0,
    /** The model that answered last (the chosen one unless it failed) */
    used: () => used,
    async ask(messages, opts) {
      let firstError;
      for (const m of chain) {
        try {
          const answer = await m.ask(messages, opts);
          used = m.id;
          if (firstError) logger.warn("[News] the chosen model failed — another answered", { failed: chain[0].id, used: m.id, error: String(firstError?.message || firstError).slice(0, 200) });
          return answer;
        } catch (err) {
          firstError ??= err;
        }
      }
      throw firstError;
    },
  };
}
