/**
 * vaultFreeTabs.js — The sections a new account can open before it has chosen its encryption
 * passphrase: the ones that hold none of the user's own records (the home, the market, the news,
 * the tools and the settings). Every other section asks for the passphrase first, so nothing of
 * theirs is ever stored unencrypted (MainPage.jsx).
 */

/** MainPage tab ids that need no vault */
export const VAULT_FREE_TABS = ['market', 'rates', 'explore', 'news', 'tools', 'pro', 'settings', 'app-settings'];

/**
 * Whether a tab can be opened before the passphrase is chosen
 * @param {string} tab - a MainPage tab id
 * @returns {boolean}
 */
export function isVaultFreeTab(tab) {
  return VAULT_FREE_TABS.includes(tab);
}
