/**
 * IncomesPage.jsx — Incomes, one Shamsi month at a time (the same layout as the everyday expenses:
 * shared/flow). The year month by month is on the reports page (features/reports).
 *
 * - The month's total, the change from the same days of the month before, the daily
 *   average and the largest category; the chart of the year so far (the month highlighted, a tap
 *   opens another month); the month's categories as a donut; the month's incomes, filterable by
 *   category, with search, CSV export / import and the form
 * - Categories left out of the totals («فروش دارایی» by default) are listed with a badge (or
 *   hidden with «خارج از جمع») but not counted; their own sums show in «خارج از جمع»
 * - One download per year (the year and the month before it); amounts and titles are encrypted,
 *   so everything else — paging, sorting, search — works in the browser
 */

import { intlLocale, t } from '../../../utils/i18n.js';
import React, { useMemo, useRef, useState } from 'react';
import { Wallet, Plus, Tags, Eye, EyeOff, Download, Upload, MoreHorizontal } from 'lucide-react';
import { useIncomes } from '../hooks/useIncomes.js';
import { usePricing } from '../../market/index.js';
import { useUsdAt } from '../../market/dailyHistory.js';
import { summarizeDollarValues } from '../../../utils/dollarValue.js';
import { incomeDollarValue, incomeInToman } from '../../../utils/incomeDocument.js';
import { useFxRates } from '../../market/useFxRates.js';
import { usePrivacyMode } from '../../../hooks/usePrivacyMode.js';
import { ActionMenu, LoadErrorBanner, Button, EmptyState, FeaturePageHeader, IconButton, Pagination, SearchBar, SplitPageLayout } from '../../../shared/ui/index.js';
import DonutChart from '../../../shared/ui/DonutChart.jsx';
import IncomeForm from './IncomeForm.jsx';
import IncomesTable from './IncomesTable.jsx';
import { incomeCsvExport } from '../utils/incomeCsv.js';
import { exportCsv } from '../../../shared/utils/csv.js';
import IncomeCsvImportButton from './IncomeCsvImportButton.jsx';
import { getIncomeCategory } from '../constants/incomeCategories.js';
import { useCategories } from '../../../shared/categories/useCategories.js';
import { splitCounted } from '../../../shared/categories/categoryStore.js';
import { useShowExcluded } from '../../../shared/categories/useShowExcluded.js';
import CategoryManagerModal from '../../../shared/categories/CategoryManagerModal.jsx';
import { useFeedback } from '../../../shared/ui/FeedbackProvider.jsx';
import { SkeletonRows } from '../../../shared/ui/Skeleton.jsx';
import VaultUnlockCard from '../../../shared/vault/VaultUnlockCard.jsx';
import { useDemo } from '../../demo/index.js';
import { useQuickAddParam } from '../../../shared/hooks/useQuickAddParam.js';
import { todayIso } from '../../../shared/utils/dates.js';
import PeriodSwitcher from '../../../shared/flow/PeriodSwitcher.jsx';
import SalaryMonthBar from '../../../shared/flow/SalaryMonthBar.jsx';
import { useSalaryMonths } from '../../../shared/salary/useSalaryMonths.js';
import YearFlowChart from '../../../shared/flow/YearFlowChart.jsx';
import { FlowMonthCards, CategoryPills, ExcludedBox } from '../../../shared/flow/FlowCards.jsx';
import { formatAmountMasked } from '../../../shared/flow/flowFormat.js';
import {
  buildYearSeries,
  flowWindow,
  formatShamsiMonth,
  monthIndex,
  monthProgress,
  currentSalaryMonth,
} from '../../../shared/flow/flowYear.js';

const HEADER = {
  icon: <Wallet size={24} />,
  title: t('درآمدها'),
  help: 'incomes',
  subtitle: t('ورودی‌ها ماه‌به‌ماه، به تفکیک منبع'),
};

const inRange = (income, { from, to }) => income.incomeDate >= from && income.incomeDate <= to;
const labelOf = (category) => getIncomeCategory(category).label;
/** An income in tomans (a foreign one at its day's rate, utils/incomeDocument.js) */
const tomanOf = (income, rates) => incomeInToman(income, rates) || 0;
const toPoint = (income, rates) => ({ date: income.incomeDate, amount: tomanOf(income, rates), category: income.category });

/** Totals per category in tomans, largest first */
function byCategory(incomes, rates) {
  const map = new Map();
  for (const i of incomes) {
    const key = i.category || 'other';
    const entry = map.get(key) || { category: key, total: 0, count: 0 };
    entry.total += tomanOf(i, rates);
    entry.count += 1;
    map.set(key, entry);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

const sumOf = (incomes, rates) => incomes.reduce((sum, i) => sum + tomanOf(i, rates), 0);

export default function IncomesPage() {
  const { readOnly } = useDemo();
  // Re-renders with the user's category names (their own categories included)
  const categories = useCategories('income', { includeHidden: true });
  // Recompute the split when a category is switched in or out of the totals
  const exclusionKey = categories.filter((c) => c.excluded).map((c) => c.value).join(',');
  const [showExcluded, setShowExcluded] = useShowExcluded('income');
  const [managingCategories, setManagingCategories] = useState(false);
  // The CSV import, started from the tools menu
  const importRef = useRef(null);
  const hideValues = usePrivacyMode();
  const today = todayIso();
  const salary = useSalaryMonths();
  const thisMonth = useMemo(() => currentSalaryMonth(today, salary.activeStarts), [today, salary.activeStarts]);
  // The month browsed to; none picked follows the current one (the salary days load after the page)
  const [picked, setMonth] = useState({ for: null, month: null });
  const month = picked.for === salary.activeStarts ? picked.month : thisMonth;
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [order, setOrder] = useState('desc');
  const [paging, setPaging] = useState({ key: '', page: 1 });
  const [formOpen, setFormOpen] = useState(false);
  const [editingIncome, setEditingIncome] = useState(null);

  const loadWindow = useMemo(() => flowWindow(month.jy, 1, salary.activeStarts), [month.jy, salary.activeStarts]);
  const {
    incomes: loaded,
    pageSize,
    loadAllIncomes,
    vaultLocked,
    loadingIncomes,
    submitting,
    deletingId,
    error,
    clearError,
    fetchIncomes,
    saveIncome,
    deleteIncome,
  } = useIncomes(loadWindow);

  // Each income in dollars at its day's rate, and what those dollars are worth today
  const pricing = usePricing();
  const usdToman = Number(pricing?.getAssetPrice?.('usd')) || 0;
  const usdAt = useUsdAt(loaded.length > 0);
  // The rates bag (utils/currencies.js): the dollar's, and every other currency the incomes are in
  const fx = useFxRates(loaded);
  const rates = useMemo(() => ({ usdToman, usdAt, ...fx }), [usdToman, usdAt, fx]);

  const progress = useMemo(() => monthProgress(month, today, salary.activeStarts), [month, today, salary.activeStarts]);
  const monthLabel = formatShamsiMonth(month.jy, month.jm);

  // What the page shows: the month; the totals count only what is income
  const scopeRange = progress.range;
  const scoped = useMemo(() => loaded.filter((i) => inRange(i, scopeRange)), [loaded, scopeRange.from, scopeRange.to]); // eslint-disable-line react-hooks/exhaustive-deps
  const split = useMemo(
    () => splitCounted('income', scoped),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scoped, exclusionKey],
  );
  const counted = split.counted;
  const total = sumOf(counted, rates);
  const categoryTotals = useMemo(() => byCategory(counted, rates), [counted, rates]);
  const excludedTotals = useMemo(() => byCategory(split.excluded, rates), [split, rates]);
  const dollar = useMemo(() => summarizeDollarValues(counted.map((i) => incomeDollarValue(i, rates)), usdToman), [counted, rates, usdToman]);

  // The month before, cut at the same day while this month is still running
  const previous = useMemo(() => {
    const list = splitCounted('income', loaded.filter((i) => i.incomeDate >= progress.prevRange.from && i.incomeDate <= progress.cutoff)).counted;
    return { total: sumOf(list, rates), count: list.length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, progress, exclusionKey, rates]);

  // The year so far, month by month (counted incomes only), in the months the page shows
  const series = useMemo(() => {
    const points = splitCounted('income', loaded).counted.map((i) => toPoint(i, rates));
    return buildYearSeries(points, month.jy, { throughMonth: month.jy === thisMonth.jy ? thisMonth.jm : 12, starts: salary.activeStarts });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, month.jy, thisMonth, exclusionKey, rates, salary.activeStarts]);
  const categoryOrder = useMemo(() => categoryTotals.map((c) => c.category), [categoryTotals]);

  // The list: the month, without the excluded categories unless shown, filtered, searched, sorted
  const shown = showExcluded ? scoped : counted;
  const shownByCategory = useMemo(() => byCategory(shown, rates), [shown, rates]);
  const query = searchQuery.trim().toLowerCase();
  const searching = Boolean(query);
  const listed = useMemo(() => {
    const dir = order === 'asc' ? 1 : -1;
    const matches = shown.filter((income) => {
      if (categoryFilter !== 'all' && (income.category || 'other') !== categoryFilter) return false;
      if (!query) return true;
      return [income.title, income.notes, labelOf(income.category)].some((f) => String(f || '').toLowerCase().includes(query));
    });
    return [...matches].sort((a, b) =>
      dir * (String(a.incomeDate).localeCompare(String(b.incomeDate)) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
    );
  }, [shown, categoryFilter, query, order]);
  const listKey = `${query}|${monthIndex(month)}|${categoryFilter}|${order}|${showExcluded}`;
  const lastPage = Math.max(1, Math.ceil(listed.length / pageSize));
  const page = Math.min(paging.key === listKey ? paging.page : 1, lastPage);
  const setPage = (next) => setPaging({ key: listKey, page: next });
  const listRows = listed.slice((page - 1) * pageSize, page * pageSize);

  const donutItems = categoryTotals.map((c) => {
    const meta = getIncomeCategory(c.category);
    return { key: c.category, label: meta.label, value: c.total, icon: <meta.Icon size={12} /> };
  });
  const top = categoryTotals[0] ? { label: labelOf(categoryTotals[0].category), total: categoryTotals[0].total } : null;

  const changeMonth = (next) => {
    setCategoryFilter('all');
    setSearchQuery('');
    setMonth({ for: salary.activeStarts, month: next });
  };
  const openMonth = (jm) => changeMonth({ jy: month.jy, jm });

  const openForm = (income = null) => {
    setEditingIncome(income);
    setFormOpen(true);
  };
  // The app's "+" button: /incomes?add=income
  useQuickAddParam('income', () => openForm(), !vaultLocked && !readOnly);

  const { confirm } = useFeedback();
  const handleDelete = async (income) => {
    const confirmed = await confirm({
      title: t('حذف درآمد'),
      message: t('آیا از حذف درآمد «{title}» اطمینان دارید؟', { title: income.title }),
      confirmLabel: t('حذف'),
      danger: true,
    });
    if (!confirmed) return;
    try {
      await deleteIncome(income.id);
    } catch {
      // Surfaced through the hook's `error` banner
    }
  };

  if (vaultLocked) {
    return (
      <div className="incomes-page-container">
        <FeaturePageHeader {...HEADER} />
        <VaultUnlockCard title={t('درآمدهای شما رمزنگاری شده‌اند')} />
      </div>
    );
  }

  const excludedFooter = split.excluded.length > 0 && (
    <span>{t('{amount} تومان خارج از جمع', { amount: formatAmountMasked(sumOf(split.excluded, rates), hideValues) })}</span>
  );

  const monthSidebar = (
    <>
      <FlowMonthCards
        kind="income"
        periodStart={salary.activeStarts.length ? progress.range.from : null}
        monthLabel={monthLabel}
        total={total}
        count={counted.length}
        previousTotal={previous.total}
        previousCount={previous.count}
        current={progress.current}
        days={progress.days}
        top={top}
        hideValues={hideValues}
        totalFooter={excludedFooter}
        dollar={dollar}
      />
      <YearFlowChart series={series} kind="income" labelOf={labelOf} categoryOrder={categoryOrder} selectedMonth={month.jm} onOpenMonth={openMonth} hideValues={hideValues} />
      {donutItems.length > 0 && <DonutChart title={t('تفکیک دسته‌ها')} items={donutItems} centerLabel={t('جمع ماه')} masked={hideValues} />}
      <ExcludedBox kind="income" items={excludedTotals} metaOf={getIncomeCategory} hideValues={hideValues} />
    </>
  );

  const list = (
    <div className="portfolio-table-card">
      <div className="portfolio-table-header">
        <div className="table-title">
          <div className="table-title-main">
            <h3>{t('درآمدهای {month}', { month: monthLabel })}</h3>
          </div>
          {counted.length > 0 && (
            <p className="expense-month-total">{t('جمع:')} <strong>{formatAmountMasked(total, hideValues)}</strong> {t('تومان')}</p>
          )}
        </div>
        <div className="expense-table-tools">
          {scoped.length > 0 && (
            <SearchBar
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('جستجو در عنوان، دسته یا یادداشت…')}
              badge={t('{n} مورد', { n: listed.length.toLocaleString(intlLocale()) })}
              className="incomes-search"
            />
          )}
          {split.excluded.length > 0 && (
            <IconButton
                    icon={showExcluded ? <Eye size={15} /> : <EyeOff size={15} />}
                    label={showExcluded ? t('خارج از جمع: نمایش داده می‌شود') : t('خارج از جمع: {n} مورد پنهان', { n: split.excluded.length.toLocaleString(intlLocale()) })}
                    title={showExcluded ? t('پنهان کردن دسته‌های خارج از جمع') : t('نمایش دسته‌های خارج از جمع')}
                    active={!showExcluded}
                    pressed={!showExcluded}
                    badge={showExcluded ? null : split.excluded.length.toLocaleString(intlLocale())}
                    onClick={() => setShowExcluded(!showExcluded)}
                  />
          )}
          {/* The page's less frequent tools, named, behind one button */}
          <ActionMenu
            label={t('گزینه‌های بیشتر')}
            trigger={<MoreHorizontal size={16} />}
            triggerClassName="ui-icon-btn"
            items={[
              !readOnly && { key: 'categories', label: t('مدیریت دسته‌ها'), icon: <Tags size={16} />, onClick: () => setManagingCategories(true) },
              { key: 'export', label: t('خروجی CSV'), icon: <Download size={16} />, onClick: () => exportCsv(incomeCsvExport(loadAllIncomes)) },
              !readOnly && { key: 'import', label: t('درون‌ریزی از فایل CSV'), icon: <Upload size={16} />, onClick: () => importRef.current?.open() },
            ]}
          />
          <IncomeCsvImportButton ref={importRef} showButton={false} saveIncome={saveIncome} onImported={fetchIncomes} disabled={readOnly} />
          {/* An empty list offers its first one in its own place: one button, not two */}
          {(loadingIncomes || scoped.length > 0) && (
            <Button
              icon={<Plus size={16} />}
              onClick={() => openForm()}
              disabled={readOnly}
              title={readOnly ? t('در نسخه دمو غیرفعال است') : undefined}
            >
              {t('ثبت درآمد')}
            </Button>
          )}
        </div>
      </div>

      <div className="table-card-body">
        <CategoryPills items={shownByCategory} total={shown.length} value={categoryFilter} onChange={setCategoryFilter} labelOf={labelOf} />

        {loadingIncomes && scoped.length === 0 ? (
          <SkeletonRows rows={5} columns={4} label={t('در حال دریافت درآمدها')} />
        ) : scoped.length === 0 ? (
          <EmptyState
            icon={<Wallet size={40} strokeWidth={1.5} />}
            title={t('درآمدی در {month} ثبت نشده', { month: monthLabel })}
            description={t('حقوق، فروش، اجاره و … را با دسته‌بندی ثبت کنید تا ببینید درآمدتان از کجاست و چطور تغییر می‌کند.')}
            action={!readOnly && <Button icon={<Plus size={16} />} onClick={() => openForm()}>{t('ثبت درآمد')}</Button>}
          />
        ) : searching && listed.length === 0 ? (
          <EmptyState title={t('موردی یافت نشد')} description={t('هیچ درآمدی با عبارت جستجو شده مطابقت ندارد.')} />
        ) : listed.length === 0 ? (
          <EmptyState title={t('موردی در این فیلتر یافت نشد')} description={t('برای این دسته درآمدی ثبت نشده است.')} />
        ) : (
          <div className={loadingIncomes ? 'is-refreshing' : ''} aria-busy={loadingIncomes}>
            <IncomesTable
              incomes={listRows}
              onEdit={openForm}
              onDelete={handleDelete}
              deletingId={deletingId}
              hideValues={hideValues}
              readOnly={readOnly}
              sortState={{ key: 'date', dir: order }}
              onSortChange={() => setOrder(order === 'desc' ? 'asc' : 'desc')}
              rates={rates}
            />
            <Pagination page={page} pageSize={pageSize} total={listed.length} loading={loadingIncomes} onChange={setPage} label={t('صفحه‌بندی درآمدها')} />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="incomes-page-container">
      <FeaturePageHeader {...HEADER} />

      <PeriodSwitcher month={month} thisMonth={thisMonth} onMonthChange={changeMonth} extra={<SalaryMonthBar salary={salary} disabled={readOnly} />} />

      <LoadErrorBanner error={error} onClose={clearError} onRetry={fetchIncomes} />

      <SplitPageLayout sidebar={monthSidebar}>{list}</SplitPageLayout>

      {formOpen && (
        <IncomeForm
          key={editingIncome?.id || 'new'}
          onClose={() => setFormOpen(false)}
          onSubmit={(data) => saveIncome(data, editingIncome?.id)}
          editingIncome={editingIncome}
          submitting={submitting}
        />
      )}
      {managingCategories && <CategoryManagerModal kind="income" onClose={() => setManagingCategories(false)} />}
    </div>
  );
}
