/**
 * claudeModels.js — The Anthropic Claude models the admin can pick
 *
 * Used by the news section (config/aiModels.js) and by the voice engines that read a transcript
 * (config/voiceEngines.js); the key is the ANTHROPIC_API_KEY Worker secret (config/ai.config.js).
 * `price` is the list price in dollars per million tokens ({ input, output }). Haiku is the cheap one
 * for light work (screening and translating news, reading a short voice note); Sonnet and Opus are
 * there to compare, and only run when the admin picks them. Shared with the web app through a symlink.
 */

export const CLAUDE_MODELS = {
  haiku: { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", price: { input: 0.1, output: 0.5 } },
  sonnet: { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", price: { input: 2, output: 10 } },
  opus: { id: "claude-opus-5-5", label: "Claude Opus 5.5", price: { input: 4, output: 20 } },
};
