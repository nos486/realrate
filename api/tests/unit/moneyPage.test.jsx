// @vitest-environment happy-dom
/**
 * moneyPage.test.jsx — «دخل و خرج»: a month's incomes and expenses as one list, newest day first
 * (moneyTimeline.js), with what came in, what went out and what is left; a filter shows one side
 * and a row opens its own page
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

const data = vi.hoisted(() => ({ expenses: [], incomes: [], vault: 'unlocked' }));

vi.mock('../../../web/src/shared/vault/useVault.js', () => ({ useVault: () => ({ status: data.vault, epoch: 0 }) }));
vi.mock('../../../web/src/shared/vault/VaultUnlockCard.jsx', () => ({ default: ({ title }) => <p className="vault-unlock">{title}</p> }));
vi.mock('../../../web/src/shared/help/HelpButton.jsx', () => ({ default: () => null }));
vi.mock('../../../web/src/shared/salary/useSalaryMonths.js', () => ({ useSalaryMonths: () => ({ activeStarts: [] }) }));
vi.mock('../../../web/src/shared/categories/useCategories.js', () => ({ useCategories: () => [] }));
vi.mock('../../../web/src/features/expenses/hooks/useDailyExpenses.js', () => ({ useDailyExpenses: () => ({ expenses: data.expenses, loading: false }) }));
vi.mock('../../../web/src/features/dashboard/useMonthIncomes.js', () => ({ useMonthIncomes: () => ({ incomes: data.incomes, loading: false }) }));
vi.mock('../../../web/src/features/market/useFxRates.js', () => ({ useFxRates: () => ({}) }));
vi.mock('../../../web/src/features/market/dailyHistory.js', () => ({ useUsdAt: () => () => 0 }));

import { moneyTimeline } from '../../../web/src/features/money/moneyTimeline.js';
import MoneyPage from '../../../web/src/features/money/MoneyPage.jsx';

const expenses = [
  { id: 'e1', title: 'نان', category: 'groceries', amount: 100_000, currency: 'IRT', date: '2026-11-25', createdAt: '2026-11-25T08:00:00Z' },
  { id: 'e2', title: 'شام با دوستان', category: 'restaurant', amount: 900_000, myShare: 300_000, currency: 'IRT', date: '2026-11-28' },
  { id: 'e3', title: 'خرید طلا', category: 'investment', amount: 50_000_000, currency: 'IRT', date: '2026-11-28' },
];
const incomes = [{ id: 'i1', title: 'حقوق', category: 'salary', amount: 40_000_000, currency: 'IRT', incomeDate: '2026-11-25', createdAt: '2026-11-25T09:00:00Z' }];
const isExcluded = (kind, category) => category === 'investment';

afterEach(() => {
  cleanup();
  data.expenses = [];
  data.incomes = [];
  data.vault = 'unlocked';
});

describe('moneyTimeline', () => {
  it('lists both sides by day, newest first, and sums what is counted', () => {
    const timeline = moneyTimeline({ expenses, incomes, isExcluded });
    expect(timeline.days.map((d) => d.date)).toEqual(['2026-11-28', '2026-11-25']);
    expect(timeline.days[1].rows.map((r) => r.key)).toEqual(['income:i1', 'expense:e1']);
    // A shared expense counts the user's own part; an excluded category is listed but not summed
    expect(timeline.totals).toEqual({ income: 40_000_000, expense: 400_000, net: 39_600_000 });
    expect(timeline.days[0].net).toBe(-300_000);
    expect(timeline.days[0].rows.find((r) => r.id === 'e3').excluded).toBe(true);
  });

  it('a filter shows one side and keeps the totals of both', () => {
    const timeline = moneyTimeline({ expenses, incomes, isExcluded, filter: 'income' });
    expect(timeline.count).toBe(1);
    expect(timeline.days.map((d) => d.rows.map((r) => r.kind))).toEqual([['income']]);
    expect(timeline.totals.expense).toBe(400_000);
  });
});

describe('the page', () => {
  const renderPage = (props = {}) => {
    const onOpenTab = vi.fn();
    const onAdd = vi.fn();
    const view = render(<MoneyPage kinds={['expense', 'income']} onOpenTab={onOpenTab} onAdd={onAdd} {...props} />);
    return { ...view, onOpenTab, onAdd };
  };

  it('shows the totals and the rows; the filter narrows them and a row opens its page', () => {
    data.expenses = expenses;
    data.incomes = incomes;
    const { container, onOpenTab } = renderPage();
    expect(container.querySelectorAll('.row-card')).toHaveLength(4);
    expect(container.querySelector('.incomes-summary-card.is-primary')).not.toBeNull();
    fireEvent.click(screen.getAllByText('حقوق')[0]);
    expect(onOpenTab).toHaveBeenCalledWith('incomes');
    fireEvent.click(screen.getByRole('tab', { name: 'هزینه' }));
    expect(container.querySelectorAll('.row-card')).toHaveLength(3);
    fireEvent.click(screen.getByText('نان'));
    expect(onOpenTab).toHaveBeenCalledWith('expenses');
  });

  it('with only one side, shows no net and no filter', () => {
    data.expenses = expenses;
    const { container } = renderPage({ kinds: ['expense'] });
    expect(container.querySelector('.incomes-summary-card.is-primary')).toBeNull();
    expect(screen.queryByRole('tab', { name: 'درآمد' })).toBeNull();
  });

  it('an empty month offers to record the first one', () => {
    const { onAdd } = renderPage();
    fireEvent.click(screen.getByRole('button', { name: /ثبت هزینه/ }));
    expect(onAdd).toHaveBeenCalledWith('expense');
    fireEvent.click(screen.getByRole('button', { name: /ثبت درآمد/ }));
    expect(onAdd).toHaveBeenCalledWith('income');
  });

  it('shows the unlock card while the vault is locked', () => {
    data.vault = 'locked';
    const { container } = renderPage();
    expect(container.querySelector('.vault-unlock')).not.toBeNull();
  });
});
