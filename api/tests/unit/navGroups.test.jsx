// @vitest-environment happy-dom
/**
 * navGroups.test.jsx — The app's sections gathered into groups: a group shows only when the user
 * has one of its sections; on the website a group with several sections is a dropdown of them. In
 * the app frame the bottom bar's groups open their first section, the open group's sections are a
 * strip under the top bar, and the other groups are in the account menu
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const refreshPage = vi.hoisted(() => vi.fn());
vi.mock('../../../web/src/features/auth/index.js', () => ({ useAuth: () => ({ user: { name: 'Sina', email: 's@example.com' } }) }));
vi.mock('../../../web/src/shared/vault/useVault.js', () => ({ useVault: () => ({ status: 'locked' }) }));
vi.mock('../../../web/src/shared/native/smsInbox.js', () => ({ getPendingSms: () => [], SMS_INBOX_EVENT: 'sms-inbox' }));
vi.mock('../../../web/src/shared/alerts/AlertCenter.jsx', () => ({ default: () => null }));
vi.mock('../../../web/src/shared/refresh/pageRefresh.js', () => ({ usePageRefresh: () => ({ available: true, refreshing: false, refresh: refreshPage }) }));

import { buildNavGroups, groupOfTab } from '../../../web/src/shared/app/navGroups.js';
import GroupTabs from '../../../web/src/shared/app/GroupTabs.jsx';
import { AppBottomNav, AppSectionStrip, AppTopBar } from '../../../web/src/shared/app/AppShell.jsx';

const item = (value, label = value) => ({ value, label });
const ALL = ['market', 'rates', 'news', 'expenses', 'incomes', 'accounts', 'portfolio', 'goals', 'loans', 'cheques', 'subscriptions', 'reports', 'settings', 'admin'].map((v) => item(v));

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('nav groups', () => {
  it('keeps only the groups with one of the user\'s sections, in the table\'s order', () => {
    const groups = buildNavGroups([item('loans'), item('market'), item('incomes'), item('settings')]);
    expect(groups.map((g) => g.key)).toEqual(['home', 'money', 'plans', 'account']);
    expect(groups.find((g) => g.key === 'money').items.map((i) => i.value)).toEqual(['incomes']);
  });

  it('finds the group of a tab', () => {
    const groups = buildNavGroups(ALL);
    expect(groupOfTab(groups, 'cheques').key).toBe('plans');
    expect(groupOfTab(groups, 'goals').key).toBe('wealth');
    expect(groupOfTab(groups, 'nothing')).toBeNull();
  });
});

describe('the app frame', () => {
  const renderNav = (activeTab, navItems = ALL, onSelect = () => {}) =>
    render(<MemoryRouter><AppBottomNav activeTab={activeTab} navItems={navItems} onSelect={onSelect} /></MemoryRouter>);

  it('puts home, money, market and wealth on the bottom bar; a group opens its first section', () => {
    const onSelect = vi.fn();
    const { container } = renderNav('goals', ALL, onSelect);
    const labels = [...container.querySelectorAll('.app-bottom-nav-label')].map((n) => n.textContent);
    expect(labels).toEqual(['خانه', 'پول', 'بازار', 'دارایی‌ها']);
    fireEvent.click(screen.getByText('پول'));
    expect(onSelect).toHaveBeenCalledWith('expenses');
    fireEvent.click(screen.getByText('بازار'));
    expect(onSelect).toHaveBeenCalledWith('rates');
  });

  it('keeps the «+» in the middle of the groups', () => {
    const { container } = renderNav('market');
    const cells = [...container.querySelector('.app-bottom-nav').children].map((n) => n.className.split(' ')[0]);
    expect(cells).toEqual(['app-bottom-nav-item', 'app-bottom-nav-item', 'app-bottom-nav-center', 'app-bottom-nav-item', 'app-bottom-nav-item']);
  });

  it('marks the group of the open section as active', () => {
    const { container } = renderNav('goals');
    expect(container.querySelector('.app-bottom-nav-item.is-active').textContent).toBe('دارایی‌ها');
  });

  it('fills the bar with the next groups when a preferred one is missing', () => {
    const { container } = renderNav('market', [item('market'), item('rates'), item('loans'), item('settings')]);
    const labels = [...container.querySelectorAll('.app-bottom-nav-label')].map((n) => n.textContent);
    expect(labels).toEqual(['خانه', 'بازار', 'تعهدات']);
  });

  it('lists the open group\'s sections on the strip, the open one marked', () => {
    const onSelect = vi.fn();
    const { container } = render(<AppSectionStrip activeTab="incomes" navItems={ALL} onSelect={onSelect} />);
    const pills = [...container.querySelectorAll('.app-section-pill')];
    expect(pills.map((n) => n.textContent)).toEqual(['expenses', 'incomes', 'accounts']);
    expect(container.querySelector('.app-section-pill.is-active').textContent).toBe('incomes');
    fireEvent.click(screen.getByText('accounts'));
    expect(onSelect).toHaveBeenCalledWith('accounts');
  });

  it('shows no strip for a one-section group or an account page', () => {
    expect(render(<AppSectionStrip activeTab="market" navItems={ALL} />).container.querySelector('.app-section-strip')).toBeNull();
    expect(render(<AppSectionStrip activeTab="settings" navItems={ALL} />).container.querySelector('.app-section-strip')).toBeNull();
  });

  describe('the top bar', () => {
    const renderTop = (activeTab, onSelect = () => {}) =>
      render(<MemoryRouter><AppTopBar activeTab={activeTab} navItems={ALL} onSelect={onSelect} /></MemoryRouter>);

    it('names the open section', () => {
      const { container } = renderTop('cheques');
      expect(container.querySelector('.app-topbar-title').textContent).toBe('cheques');
    });

    it('opens the groups that are not on the bottom bar from the account button', () => {
      const onSelect = vi.fn();
      const { container } = renderTop('market', onSelect);
      fireEvent.click(container.querySelector('.app-account-btn'));
      const doc = container.ownerDocument;
      const titles = [...doc.querySelectorAll('.app-sheet-rows[role="group"]')].map((n) => n.getAttribute('aria-label'));
      expect(titles).toEqual(['تعهدات', 'گزارش‌ها', 'حساب کاربری']);
      fireEvent.click(screen.getByText('loans'));
      expect(onSelect).toHaveBeenCalledWith('loans');
    });

    it('refreshes the open page from the account menu', () => {
      const { container } = renderTop('market');
      fireEvent.click(container.querySelector('.app-account-btn'));
      fireEvent.click(screen.getByText('به‌روزرسانی این صفحه'));
      expect(refreshPage).toHaveBeenCalled();
    });
  });
});

describe('the website\'s group tabs', () => {
  const tabGroups = () => buildNavGroups(ALL).filter((g) => !g.menu);

  it('shows one tab per group and marks the open section\'s group', () => {
    const { container } = render(<GroupTabs groups={tabGroups()} activeTab="cheques" onSelect={() => {}} />);
    const labels = [...container.querySelectorAll('.pill-label')].map((n) => n.textContent);
    expect(labels).toEqual(['خانه', 'بازار', 'پول روزانه', 'سرمایه و اهداف', 'تعهدات', 'گزارش‌ها']);
    expect(container.querySelector('.filter-pill-btn.active').textContent).toBe('تعهدات');
  });

  it('opens a one-section group right away', () => {
    const onSelect = vi.fn();
    render(<GroupTabs groups={tabGroups()} activeTab="cheques" onSelect={onSelect} />);
    fireEvent.click(screen.getByText('گزارش‌ها'));
    expect(onSelect).toHaveBeenCalledWith('reports');
  });

  it('lists a group\'s sections in a dropdown, the open one marked', () => {
    const onSelect = vi.fn();
    render(<GroupTabs groups={tabGroups()} activeTab="loans" onSelect={onSelect} />);
    fireEvent.click(screen.getByText('تعهدات'));
    expect(onSelect).not.toHaveBeenCalled();
    const items = screen.getAllByRole('menuitem');
    expect(items.map((n) => n.textContent)).toEqual(['loans', 'cheques', 'subscriptions']);
    expect(items[0].getAttribute('aria-current')).toBe('page');
    fireEvent.click(screen.getByText('cheques'));
    expect(onSelect).toHaveBeenCalledWith('cheques');
  });

  it('opens a group\'s dropdown when the mouse rests on it and closes it after leaving', () => {
    vi.useFakeTimers();
    try {
      render(<GroupTabs groups={tabGroups()} activeTab="loans" onSelect={() => {}} />);
      const menu = screen.getByText('تعهدات').closest('.ui-action-menu');
      fireEvent.pointerEnter(menu, { pointerType: 'mouse' });
      expect(screen.getAllByRole('menuitem')).toHaveLength(3);
      fireEvent.pointerLeave(menu, { pointerType: 'mouse' });
      act(() => vi.advanceTimersByTime(300));
      expect(screen.queryAllByRole('menuitem')).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
