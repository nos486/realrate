// @vitest-environment happy-dom
/**
 * accountSettingsSections.test.jsx — «تنظیمات» is a short list of sub-pages instead of one long
 * page (AccountSettingsView.jsx): the list names each sub-page, a row opens only that one, and
 * the backup is offered once the vault is open. Also the softer first run: which sections a new
 * account opens before its passphrase (vaultFreeTabs.js) and the home's start card.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const data = vi.hoisted(() => ({ vault: 'unlocked' }));
const section = await vi.hoisted(async () => {
  const { createElement } = await import('react');
  return (name) => ({ default: () => createElement('p', null, name) });
});

vi.mock('../../../web/src/features/auth/index.js', () => ({
  useAuth: () => ({ user: { id: 'u1', name: 'Sara', email: 'sara@example.com' }, updateUser: () => {}, triggerLogin: () => {} }),
}));
vi.mock('../../../web/src/features/portfolio/api/portfolioApi.js', () => ({
  getUserSettings: () => Promise.resolve({ success: true, settings: {} }),
  updateUserSettings: () => Promise.resolve({}),
}));
vi.mock('../../../web/src/shared/vault/useVault.js', () => ({ useVault: () => ({ status: data.vault }) }));
vi.mock('../../../web/src/shared/features/useFeature.js', () => ({ useFeature: () => true }));
vi.mock('../../../web/src/shared/help/HelpButton.jsx', () => ({ default: () => null }));
vi.mock('../../../web/src/shared/vault/VaultSettingsSection.jsx', () => section('vault-section'));
vi.mock('../../../web/src/shared/vault/BackupSection.jsx', () => section('backup-section'));
vi.mock('../../../web/src/features/auth/components/PasswordSettingsSection.jsx', () => section('password-section'));
vi.mock('../../../web/src/features/auth/components/DeleteAccountSection.jsx', () => section('delete-section'));
vi.mock('../../../web/src/features/auth/components/SignOutSection.jsx', () => section('signout-section'));
vi.mock('../../../web/src/shared/i18n/LanguageSwitch.jsx', () => section('language-switch'));
vi.mock('../../../web/src/features/alerts/components/EmailRemindersSection.jsx', () => section('email-section'));
vi.mock('../../../web/src/features/alerts/components/WebPushRemindersSection.jsx', () => section('push-section'));

import AccountSettingsView, { SETTINGS_SECTIONS } from '../../../web/src/components/AccountSettingsView.jsx';
import VaultStartCard from '../../../web/src/shared/vault/VaultStartCard.jsx';
import { isVaultFreeTab } from '../../../web/src/shared/vault/vaultFreeTabs.js';

const show = (path = '/settings') => render(<MemoryRouter initialEntries={[path]}><AccountSettingsView /></MemoryRouter>);

afterEach(() => {
  cleanup();
  data.vault = 'unlocked';
});

describe('AccountSettingsView', () => {
  it('lists the sub-pages and shows none of their content', () => {
    show();
    for (const { title } of SETTINGS_SECTIONS) expect(screen.getByText(title)).toBeTruthy();
    expect(screen.getByText('sara@example.com')).toBeTruthy();
    expect(screen.queryByText('vault-section')).toBeNull();
    expect(screen.queryByText('delete-section')).toBeNull();
  });

  it('opens one sub-page from its row and returns to the list', () => {
    show();
    fireEvent.click(screen.getByText('ورود و رمزنگاری'));
    expect(screen.getByText('password-section')).toBeTruthy();
    expect(screen.getByText('vault-section')).toBeTruthy();
    expect(screen.queryByText('signout-section')).toBeNull();
    expect(screen.queryByText('خروج و حذف حساب')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'تنظیمات' }));
    expect(screen.queryByText('password-section')).toBeNull();
    expect(screen.getByText('خروج و حذف حساب')).toBeTruthy();
  });

  it('opens the sub-page named in the address', () => {
    show('/settings?section=account');
    expect(screen.getByText('signout-section')).toBeTruthy();
    expect(screen.getByText('delete-section')).toBeTruthy();
  });

  it('offers the backup only once the vault is open', () => {
    data.vault = 'off';
    show('/settings?section=backup');
    expect(screen.queryByText('پشتیبان')).toBeNull();
    expect(screen.queryByText('backup-section')).toBeNull();
    expect(screen.getByText('ورود و رمزنگاری')).toBeTruthy();
  });
});

describe('a new account before its passphrase', () => {
  it('opens the home, the market, the news, the tools and the settings', () => {
    for (const tab of ['market', 'rates', 'explore', 'news', 'tools', 'settings']) expect(isVaultFreeTab(tab)).toBe(true);
  });

  it('asks for the passphrase where the user records something of their own', () => {
    for (const tab of ['expenses', 'incomes', 'cashflow', 'accounts', 'portfolio', 'loans', 'cheques', 'subscriptions', 'dues', 'goals', 'projects', 'reports', 'sms']) {
      expect(isVaultFreeTab(tab)).toBe(false);
    }
  });

  it('offers the passphrase form from the home', () => {
    const onStart = vi.fn();
    render(<VaultStartCard onStart={onStart} />);
    fireEvent.click(screen.getByRole('button', { name: 'ساخت رمز' }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });
});
