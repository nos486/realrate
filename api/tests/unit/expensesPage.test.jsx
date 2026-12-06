// @vitest-environment happy-dom
/**
 * expensesPage.test.jsx — the expenses page: the daily view (a month of everyday expenses by
 * category) and the projects view (sections as chips with their totals, the selected section's
 * expenses in tomans and dollars)
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import { pickCurrency } from '../helpers/entryForm.js';
import { MemoryRouter } from 'react-router-dom';

const state = { groups: [], expenses: [] };
vi.mock('../../../web/src/features/expenses/hooks/useExpenses.js', () => ({
  useExpenses: () => ({
    ...state,
    vaultLocked: false,
    loading: false,
    submitting: false,
    deletingId: null,
    error: null,
    clearError: vi.fn(),
    fetchAll: vi.fn(),
    saveGroup: vi.fn(),
    deleteGroup: vi.fn(),
    saveExpense: vi.fn(),
    deleteExpense: vi.fn(),
  }),
}));
const daily = { expenses: [], previousExpenses: [] };
vi.mock('../../../web/src/features/expenses/hooks/useDailyExpenses.js', () => ({
  useDailyExpenses: () => ({
    ...daily,
    budgets: daily.budgets || {},
    saveBudgets: vi.fn(),
    range: { from: '2026-09-23', to: '2026-10-22', days: 30 },
    loading: false,
    submitting: false,
    deletingId: null,
    error: null,
    clearError: vi.fn(),
    fetchMonth: vi.fn(),
    saveExpense: vi.fn(),
    deleteExpense: vi.fn(),
  }),
}));
const accountState = { accounts: [] };
vi.mock('../../../web/src/features/accounts/hooks/useAccounts.js', () => ({
  useAccounts: () => ({ accounts: accountState.accounts, activeAccounts: accountState.accounts.filter((a) => !a.archived) }),
}));
vi.mock('../../../web/src/shared/vault/useVault.js', () => ({ useVault: () => ({ status: 'unlocked' }) }));
vi.mock('../../../web/src/features/market/index.js', () => ({
  usePricing: () => ({ getAssetPrice: (id) => (id === 'usd' ? 100000 : 0), summary: {} }),
}));
vi.mock('../../../web/src/features/demo/index.js', () => ({ useDemo: () => ({ readOnly: false }), isDemoReadOnly: () => false }));
vi.mock('../../../web/src/hooks/usePrivacyMode.js', () => ({ usePrivacyMode: () => false }));
vi.mock('../../../web/src/shared/vault/VaultUnlockCard.jsx', () => ({ default: () => null }));

const { FeedbackProvider } = await import('../../../web/src/shared/ui/FeedbackProvider.jsx');
const { default: ExpensesPage } = await import('../../../web/src/features/expenses/components/ExpensesPage.jsx');
const { default: ProjectsPage } = await import('../../../web/src/features/expenses/components/ProjectsPage.jsx');

const renderPage = () => render(<MemoryRouter><FeedbackProvider><ExpensesPage /></FeedbackProvider></MemoryRouter>);
const renderProjects = (props = {}) => render(<MemoryRouter><FeedbackProvider><ProjectsPage {...props} /></FeedbackProvider></MemoryRouter>);

afterEach(() => {
  cleanup();
  state.groups = [];
  state.expenses = [];
  daily.expenses = [];
  daily.previousExpenses = [];
  daily.budgets = {};
  daily.projects = [];
  daily.projectExpenses = [];
  accountState.accounts = [];
});

describe('ExpensesPage', () => {
  it('invites to create the first section when there is none', () => {
    renderProjects();
    expect(screen.getByText('هنوز بخشی نساخته‌اید')).toBeTruthy();
    fireEvent.click(screen.getByText('ساخت اولین بخش'));
    expect(screen.getByText('بخش هزینه جدید')).toBeTruthy();
  });

  it('shows the selected section with totals across tomans and dollars', () => {
    state.groups = [
      { id: 'exg_a', name: 'بازسازی', notes: 'آشپزخانه', createdAt: '2026-09-01T00:00:00Z' },
      { id: 'exg_b', name: 'سفر', notes: '', createdAt: '2026-09-02T00:00:00Z' },
    ];
    state.expenses = [
      { id: 'e1', groupId: 'exg_a', title: 'کاشی', amount: 2_000_000, currency: 'IRT', date: '2026-09-10', notes: '' },
      { id: 'e2', groupId: 'exg_a', title: 'هود', amount: 100, currency: 'USD', usdRate: null, date: '2026-09-12', notes: '' },
      { id: 'e3', groupId: 'exg_b', title: 'بلیت', amount: 5_000_000, currency: 'IRT', date: '2026-09-15', notes: '' },
    ];
    const onSelectGroup = vi.fn();
    renderProjects({ groupId: 'exg_a', onSelectGroup });

    expect(screen.getByRole('heading', { name: 'بازسازی' })).toBeTruthy();
    expect(screen.getByText('آشپزخانه')).toBeTruthy();
    expect(screen.getAllByText('کاشی').length).toBeGreaterThan(0);
    expect(screen.queryByText('بلیت')).toBeNull();
    // 2,000,000 + 100 × 100,000 (today's rate) = 12,000,000
    expect(screen.getAllByText((12_000_000).toLocaleString('fa-IR')).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /سفر/ }));
    expect(onSelectGroup).toHaveBeenCalledWith('exg_b');
  });

  it('opens the expense form for the selected section', () => {
    state.groups = [{ id: 'exg_a', name: 'بازسازی', notes: '', createdAt: '2026-09-01T00:00:00Z' }];
    renderProjects({ groupId: 'exg_a' });
    fireEvent.click(screen.getByRole('button', { name: /ثبت هزینه/ }));
    expect(screen.getByText('در پروژه «بازسازی»')).toBeTruthy();
    pickCurrency('دلار');
    // The dollar's rate of the day, from the price history (nothing to type)
    expect(document.body.textContent).toMatch(/نرخ دلار/);
  });

  it('lists the projects\' expenses with the month\'s, left out of its total and opened in their project', () => {
    daily.expenses = [
      { id: 'd1', groupId: 'exg_d', title: 'نان', category: 'groceries', amount: 300_000, currency: 'IRT', date: '2026-09-24' },
    ];
    daily.projects = [{ id: 'exg_p', name: 'بازسازی', type: 'project' }];
    daily.projectExpenses = [
      { id: 'p1', groupId: 'exg_p', title: 'کاشی', amount: 2_000_000, currency: 'IRT', date: '2026-09-25' },
    ];
    renderPage();
    // Listed with a badge and a link to its project; the month's total is the everyday ones only
    expect(screen.getAllByText('کاشی').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/پروژه «بازسازی»/).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'باز کردن پروژه «بازسازی»' })[0].getAttribute('href')).toBe('/projects/exg_p');
    expect(screen.getAllByText((300_000).toLocaleString('fa-IR')).length).toBeGreaterThan(0);
    // Hidden with the excluded ones
    fireEvent.click(screen.getByRole('button', { name: /خارج از جمع: نمایش داده می‌شود/ }));
    expect(screen.queryByText('کاشی')).toBeNull();
    expect(screen.getByRole('button', { name: /خارج از جمع: ۱ مورد پنهان/ })).toBeTruthy();
  });

  it('shows the daily view by default, with the month total, categories and the comparison', () => {
    daily.expenses = [
      { id: 'd1', groupId: 'exg_d', title: 'نان', category: 'groceries', amount: 300_000, currency: 'IRT', date: '2026-09-24' },
      { id: 'd2', groupId: 'exg_d', title: 'تاکسی', category: 'transport', amount: 100_000, currency: 'IRT', date: '2026-09-25' },
    ];
    daily.previousExpenses = [
      { id: 'p1', groupId: 'exg_d', title: 'خرید', category: 'groceries', amount: 200_000, currency: 'IRT', date: '2026-08-24' },
    ];
    renderPage();
    expect(screen.getByRole('heading', { name: /هزینه‌های/ })).toBeTruthy();
    expect(screen.getAllByText((400_000).toLocaleString('fa-IR')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('خوراک و خواربار').length).toBeGreaterThan(0);
    expect(screen.getByText('تفکیک دسته‌ها')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /ثبت هزینه/ }));
    expect(screen.getByText('ثبت هزینه روزمره')).toBeTruthy();
    // A category is chosen: the optional title waits under «جزئیات بیشتر»
    expect(screen.queryByText('عنوان (اختیاری)')).toBeNull();
    expect(screen.getByText('جزئیات بیشتر')).toBeTruthy();
  });

  it('shows today\'s total in «هزینه‌های روزانه», without the categories left out of the totals', async () => {
    const { todayIso } = await import('../../../web/src/shared/utils/dates.js');
    const today = todayIso();
    const earlier = today.endsWith('-01') ? today : `${today.slice(0, 8)}01`;
    daily.expenses = [
      { id: 'd1', groupId: 'exg_d', title: 'نان', category: 'groceries', amount: 70_000, currency: 'IRT', date: today },
      { id: 'd2', groupId: 'exg_d', title: 'تاکسی', category: 'transport', amount: 50_000, currency: 'IRT', date: today },
      { id: 'd3', groupId: 'exg_d', title: 'پیامک', category: 'rejected', amount: 9_000_000, currency: 'IRT', date: today },
      ...(earlier === today ? [] : [{ id: 'd4', groupId: 'exg_d', title: 'قبض', category: 'bills', amount: 1_000_000, currency: 'IRT', date: earlier }]),
    ];
    renderPage();
    const card = screen.getByText('هزینه‌های روزانه').closest('.ui-mini-card');
    expect(card.textContent).toContain((120_000).toLocaleString('fa-IR'));
    expect(card.textContent).toContain('امروز، ۲ هزینه');
  });

  it('projects are their own page: the expenses page has no projects switch', () => {
    renderPage();
    expect(screen.queryByText('پروژه‌ها')).toBeNull();
    cleanup();
    renderProjects();
    expect(screen.getByRole('heading', { name: 'پروژه‌ها' })).toBeTruthy();
  });

  it('shows budgets as progress and what was paid from each account', () => {
    accountState.accounts = [{ id: 'acc_1', name: 'ملت', type: 'bank', cardLast4: '1234' }];
    daily.budgets = { total: 1_000_000, dining: 100_000 };
    daily.expenses = [
      { id: 'd1', groupId: 'exg_d', title: 'کافه', category: 'dining', amount: 150_000, currency: 'IRT', date: '2026-09-24', accountId: 'acc_1' },
      { id: 'd2', groupId: 'exg_d', title: 'نان', category: 'groceries', amount: 50_000, currency: 'IRT', date: '2026-09-24' },
    ];
    renderPage();
    expect(screen.getByText('بودجه ماه')).toBeTruthy();
    // dining: 150,000 of 100,000 — over budget
    expect(screen.getByText(/بیش از بودجه/)).toBeTruthy();
    expect(screen.getAllByText('پرداخت از').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/ملت \(۱۲۳۴\)/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /ثبت هزینه/ }));
    expect(screen.getAllByText('نامشخص').length).toBeGreaterThan(0);
  });
});
