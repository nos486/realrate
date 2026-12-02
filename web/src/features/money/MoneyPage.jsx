/**
 * MoneyPage.jsx — «دخل و خرج»: the month's incomes and expenses in one list, newest day first,
 * under one line saying what came in, what went out and what is left
 *
 * The first page of «پول روزانه»: what happened to the month's money without opening two pages.
 * «همه / هزینه / درآمد» filters the list (moneyTimeline.js); ‹ › move between months (the user's
 * salary months, like the two pages). A row opens its own page (the expenses or the incomes),
 * where it is edited; nothing is changed here, and «+» adds as everywhere. Records are decrypted
 * in the browser, so a locked vault shows the unlock card.
 */

import { t } from '../../utils/i18n.js';
import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, HandCoins, Wallet } from 'lucide-react';
import { EmptyState, FeaturePageHeader, FilterPills } from '../../shared/ui/index.js';
import { SkeletonRows } from '../../shared/ui/Skeleton.jsx';
import VaultUnlockCard from '../../shared/vault/VaultUnlockCard.jsx';
import { useVault } from '../../shared/vault/useVault.js';
import { usePrivacyMode } from '../../hooks/usePrivacyMode.js';
import { todayIso } from '../../shared/utils/dates.js';
import PeriodSwitcher from '../../shared/flow/PeriodSwitcher.jsx';
import { useSalaryMonths } from '../../shared/salary/useSalaryMonths.js';
import { salaryMonthRange, currentSalaryMonth } from '../../utils/salaryMonth.js';
import { isExcludedCategory } from '../../shared/categories/categoryStore.js';
import { useCategories } from '../../shared/categories/useCategories.js';
import { formatShamsiDisplay } from '../portfolio/components/ShamsiDatePicker.jsx';
import { getExpenseCategory } from '../expenses/constants/expenseCategories.js';
import { getIncomeCategory } from '../incomes/constants/incomeCategories.js';
import { useDailyExpenses } from '../expenses/hooks/useDailyExpenses.js';
import { useMonthIncomes } from '../dashboard/useMonthIncomes.js';
import { moneyText } from '../dashboard/dashboardFormat.js';
import { useFxRates } from '../market/useFxRates.js';
import { useUsdAt } from '../market/dailyHistory.js';
import { moneyTimeline } from './moneyTimeline.js';

const FILTERS = [
  { value: 'all', label: t('همه') },
  { value: 'expense', label: t('هزینه') },
  { value: 'income', label: t('درآمد') },
];

const HEADER = {
  icon: <ArrowLeftRight size={22} />,
  title: t('دخل و خرج'),
  subtitle: t('درآمدها و هزینه‌های ماه در یک فهرست'),
};

/** Each side's category lookup, the page it opens (MainPage's tab) and its sign */
const KIND_VIEWS = {
  expense: { categoryOf: getExpenseCategory, tab: 'expenses', sign: '−', tone: '' },
  income: { categoryOf: getIncomeCategory, tab: 'incomes', sign: '+', tone: 'is-in' },
};

/**
 * @param {{ kinds: Array<'expense'|'income'>, usdToman?: number, onOpenTab: (tab: string) => void,
 *   onAdd: (kind: 'expense'|'income') => void }} props — kinds: the sides the user has
 */
export default function MoneyPage({ kinds, usdToman = 0, onOpenTab, onAdd }) {
  const vault = useVault();
  const unlocked = vault.status === 'unlocked';
  const hidden = usePrivacyMode();
  const starts = useSalaryMonths().activeStarts;
  const thisMonth = useMemo(() => currentSalaryMonth(todayIso(), starts), [starts]);
  // The month picked stays while the salary months do; else the current one
  const [picked, setPicked] = useState({ for: null, month: null });
  const month = picked.for === starts ? picked.month : thisMonth;
  const range = useMemo(() => salaryMonthRange(month.jy, month.jm, starts), [month, starts]);
  const [filter, setFilter] = useState('all');

  const hasExpenses = kinds.includes('expense');
  const hasIncomes = kinds.includes('income');
  const { expenses, loading: loadingExpenses } = useDailyExpenses(month, { enabled: hasExpenses && unlocked, salaryStarts: starts });
  const monthIncomes = useMonthIncomes(range, hasIncomes && unlocked);
  const incomes = hasIncomes ? monthIncomes.incomes : [];
  const loading = unlocked && ((hasExpenses && loadingExpenses) || (hasIncomes && monthIncomes.loading));

  // The user's categories (which of them are left out of the totals) are read with the vault
  const expenseCategories = useCategories('expense');
  const incomeCategories = useCategories('income');
  const records = useMemo(() => [...(expenses || []), ...incomes], [expenses, incomes]);
  const usdAt = useUsdAt(records.some((r) => r.currency === 'USD'));
  const fx = useFxRates(records);
  const timeline = useMemo(
    () => moneyTimeline({ expenses: hasExpenses ? expenses || [] : [], incomes, rates: { usdToman, usdAt, ...fx }, filter, isExcluded: isExcludedCategory }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [expenses, incomes, usdToman, usdAt, fx, filter, hasExpenses, expenseCategories, incomeCategories],
  );

  if (vault.status === 'locked') {
    return (
      <div className="incomes-page-container">
        <FeaturePageHeader {...HEADER} />
        <VaultUnlockCard title={t('درآمدها و هزینه‌های شما رمزنگاری شده‌اند')} />
      </div>
    );
  }

  const { totals } = timeline;
  const anyRecord = records.length > 0;

  return (
    <div className="incomes-page-container money-page">
      <FeaturePageHeader {...HEADER} />
      <PeriodSwitcher month={month} thisMonth={thisMonth} onMonthChange={(next) => setPicked({ for: starts, month: next })} />

      {loading ? (
        <SkeletonRows />
      ) : !anyRecord ? (
        <EmptyState
          icon={<ArrowLeftRight size={38} strokeWidth={1.5} />}
          title={t('این ماه هنوز چیزی ثبت نشده')}
          description={t('هزینه‌ها و درآمدهای ماه را ثبت کنید تا ببینید چقدر آمده، چقدر رفته و چقدر مانده.')}
          action={(
            <div className="dues-empty-actions">
              {hasExpenses && (
                <button type="button" className="btn-primary dues-empty-btn" onClick={() => onAdd('expense')}>
                  <HandCoins size={16} aria-hidden="true" /> {t('ثبت هزینه')}
                </button>
              )}
              {hasIncomes && (
                <button type="button" className="btn-secondary dues-empty-btn" onClick={() => onAdd('income')}>
                  <Wallet size={16} aria-hidden="true" /> {t('ثبت درآمد')}
                </button>
              )}
            </div>
          )}
        />
      ) : (
        <>
          <dl className="money-totals">
            {hasIncomes && (
              <div>
                <dt>{t('درآمد')}</dt>
                <dd className="text-positive">{moneyText(totals.income, hidden)}</dd>
              </div>
            )}
            {hasExpenses && (
              <div>
                <dt>{t('هزینه')}</dt>
                <dd>{moneyText(totals.expense, hidden)}</dd>
              </div>
            )}
            {hasIncomes && hasExpenses && (
              <div className="money-totals-net">
                <dt>{t('مانده')}</dt>
                <dd className={totals.net < 0 ? 'text-negative' : ''}>
                  {totals.net < 0 && !hidden ? '−' : ''}{moneyText(Math.abs(totals.net), hidden)} <small>{t('تومان')}</small>
                </dd>
              </div>
            )}
          </dl>

          {hasIncomes && hasExpenses && (
            <FilterPills variant="segmented" size="sm" options={FILTERS} activeValue={filter} onChange={setFilter} />
          )}

          {timeline.count === 0 ? (
            <EmptyState title={filter === 'income' ? t('این ماه درآمدی ثبت نشده') : t('این ماه هزینه‌ای ثبت نشده')} />
          ) : (
            timeline.days.map((day) => (
              <section key={day.date} className="money-day" aria-label={formatShamsiDisplay(`${day.date}T00:00:00`)}>
                <h2 className="money-day-title">
                  {formatShamsiDisplay(`${day.date}T00:00:00`)}
                  {day.date === todayIso() && <small>{t('امروز')}</small>}
                </h2>
                <ul className="app-home-list money-day-list">
                  {day.rows.map((row) => {
                    const view = KIND_VIEWS[row.kind];
                    const category = view.categoryOf(row.category);
                    return (
                      <li key={row.key}>
                        <button type="button" className={`app-home-row money-row ${row.excluded ? 'is-excluded' : ''}`} onClick={() => onOpenTab(view.tab)}>
                          <span className="app-home-row-icon"><category.Icon size={18} /></span>
                          <span className="app-home-row-text">
                            <strong>{row.title || category.label}</strong>
                            <small>{row.excluded ? t('{label} · خارج از جمع', { label: category.label }) : category.label}</small>
                          </span>
                          <span className={`app-home-row-amount money-row-amount ${view.tone}`}>
                            {row.toman === null ? '—' : <>{hidden ? '' : view.sign}{moneyText(row.toman, hidden)}</>}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </>
      )}
    </div>
  );
}
