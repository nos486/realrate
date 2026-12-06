/**
 * DailyExpensesView.jsx — Everyday expenses, one Shamsi month at a time (the same layout as the
 * incomes page: shared/flow). The year month by month is on the reports page (features/reports).
 *
 * - The month shown; only it and the month before are loaded
 * - The month's total, today's total («هزینه‌های روزانه», in the current month), the change from
 *   the same days of last month, the daily average and the largest category; a donut of the categories; the monthly budgets (total and per category) as
 *   progress bars; and, with accounts, how much was paid from each
 * - The month's expenses, filterable by category and account, with the form to add and edit
 *   them and a CSV export of the month
 * - Expenses can be picked (one by one, the page's rows, or every one listed) and moved into a
 *   project (MoveToProjectModal): they leave the everyday expenses
 * - All spending is in this list: categories left out of the totals («سرمایه‌گذاری» by
 *   default) and the projects' expenses (with their category and project) are
 *   listed with a badge (or hidden with «خارج از جمع») but not counted in the total, the
 *   comparison, the budgets or the donut; the categories' own sums show in «خارج از جمع». The form
 *   adds and edits either: its «پروژه» puts an expense in a project or back in the everyday ones
 * - «دنگ»: shared expenses count only the user's share; «طلب‌های دنگ» shows the month's and opens
 *   every open one (OpenSharesModal), and each expense's «دریافتی‌ها» (ReimbursementsModal)
 */

import { intlLocale, t } from '../../../utils/i18n.js';
import { useOptionalLoans } from '../../loans/context/LoansContext.jsx';
import { expenseCsvHeaders, expenseCsvRow } from '../utils/expenseCsv.js';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useUsdAt } from '../../market/dailyHistory.js';
import { useFxRates } from '../../market/useFxRates.js';
import { formatCurrencyAmounts } from '../../../utils/currencies.js';
import { Plus, Coins, Tags, Target, HandCoins, Eye, EyeOff, FolderInput, X, Download, Upload, MoreHorizontal } from 'lucide-react';
import { ActionMenu, LoadErrorBanner, Button, EmptyState, IconButton, Pagination, SearchBar, SplitPageLayout } from '../../../shared/ui/index.js';
import { exportCsv } from '../../../shared/utils/csv.js';
import DonutChart from '../../../shared/ui/DonutChart.jsx';
import { useFeedback } from '../../../shared/ui/FeedbackProvider.jsx';
import { SkeletonRows } from '../../../shared/ui/Skeleton.jsx';
import { todayIso } from '../../../shared/utils/dates.js';
import { toEnglishDigits } from '../../../shared/utils/formatters.js';
import {
  summarizeExpenses,
  summarizeByCategory,
  summarizeByAccount,
  expenseAccountIds,
  summarizeReceivables,
  summarizeDollarValue,
} from '../../../utils/expenseDocument.js';
import PeriodSwitcher from '../../../shared/flow/PeriodSwitcher.jsx';
import SalaryMonthBar from '../../../shared/flow/SalaryMonthBar.jsx';
import { useSalaryMonths } from '../../../shared/salary/useSalaryMonths.js';
import { FlowMonthCards, CategoryPills, ExcludedBox } from '../../../shared/flow/FlowCards.jsx';
import { formatShamsiMonth, monthIndex, monthProgress, currentSalaryMonth } from '../../../shared/flow/flowYear.js';
import { useDemo } from '../../demo/index.js';
import { useDailyExpenses } from '../hooks/useDailyExpenses.js';
import { useAccounts } from '../../accounts/hooks/useAccounts.js';
import { accountLabel } from '../../accounts/constants/accountDisplay.js';
import { getExpenseCategory } from '../constants/expenseCategories.js';
import { formatAmount } from '../utils/format.js';
import ExpenseForm from './ExpenseForm.jsx';
import ExpenseCsvImportButton from './ExpenseCsvImportButton.jsx';
import ExpensesTable from './ExpensesTable.jsx';
import BudgetForm from './BudgetForm.jsx';
import BudgetProgress from './BudgetProgress.jsx';
import ReimbursementsModal from './ReimbursementsModal.jsx';
import OpenSharesModal from './OpenSharesModal.jsx';
import MoveToProjectModal from './MoveToProjectModal.jsx';
import { useCategories } from '../../../shared/categories/useCategories.js';
import { splitCounted } from '../../../shared/categories/categoryStore.js';
import { useShowExcluded } from '../../../shared/categories/useShowExcluded.js';
import CategoryManagerModal from '../../../shared/categories/CategoryManagerModal.jsx';
import { useQuickAddParam } from '../../../shared/hooks/useQuickAddParam.js';
import { recordOwnerOf } from '../../../utils/recordOwners.js';

const CSV_HEADERS = expenseCsvHeaders({ withCategory: true });
const EXPENSES_PAGE_SIZE = 20;

const MASK = '****';
const labelOf = (category) => getExpenseCategory(category).label;

export default function DailyExpensesView({ usdToman = 0, hideValues = false }) {
  const { readOnly } = useDemo();
  // Re-renders with the user's category names (their own categories included)
  const categories = useCategories('expense', { includeHidden: true });
  // Recompute the split when a category is switched in or out of the totals
  const exclusionKey = categories.filter((c) => c.excluded).map((c) => c.value).join(',');
  const [showExcluded, setShowExcluded] = useShowExcluded('expense');
  const [managingCategories, setManagingCategories] = useState(false);
  const { confirm, toast } = useFeedback();
  const today = todayIso();
  const salary = useSalaryMonths();
  const thisMonth = useMemo(() => currentSalaryMonth(today, salary.activeStarts), [today, salary.activeStarts]);
  // The month browsed to; none picked follows the current one (the salary days load after the page)
  const [browsed, setMonth] = useState({ for: null, month: null });
  const month = browsed.for === salary.activeStarts ? browsed.month : thisMonth;
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [accountFilter, setAccountFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [order, setOrder] = useState('desc');
  const [paging, setPaging] = useState({ key: '', page: 1 });
  const [form, setForm] = useState(null); // null | { expense: object|null }
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [reimburse, setReimburse] = useState(null); // a shared expense whose «دریافتی‌ها» are open
  const [sharesOpen, setSharesOpen] = useState(false);
  // Picked expenses (ids, kept across the list's pages) and the ones being moved to a project
  // The CSV import, started from the tools menu
  const importRef = useRef(null);
  const [selected, setSelected] = useState(() => new Set());
  const [moving, setMoving] = useState(null); // null | string[]
  // The app's "+" button: /expenses?add=expense (this view shows only once the vault is open)
  useQuickAddParam('expense', () => setForm({ expense: null }), !readOnly);
  const {
    expenses, previousExpenses, projectExpenses = [], budgets, projects = [], loading, submitting, deletingId, error, clearError, fetchMonth,
    saveExpense, saveBudgets, deleteExpense, moveToProject,
  } = useDailyExpenses(month, { salaryStarts: salary.activeStarts });
  // The dollar's rate on each expense's day, from the price history (each one in dollars)
  const usdAt = useUsdAt(expenses.length > 0);
  // Every currency the loaded expenses are in: the dollar's rates, and the others'
  const fx = useFxRates(useMemo(() => [...expenses, ...previousExpenses, ...projectExpenses], [expenses, previousExpenses, projectExpenses]));
  const rates = useMemo(() => ({ usdToman, usdAt, ...fx }), [usdToman, usdAt, fx]);
  const { accounts } = useAccounts();
  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  // Loan names for the CSV's «تأمین از»
  const loans = useOptionalLoans();
  const loanById = useMemo(() => new Map(loans.map((l) => [l.id, l])), [loans]);

  const progress = useMemo(() => monthProgress(month, today, salary.activeStarts), [month, today, salary.activeStarts]);
  const isThisMonth = progress.current;
  const daysElapsed = progress.days;
  // Spending only: the categories left out of the totals are summed on their own
  const split = useMemo(
    () => splitCounted('expense', expenses),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [expenses, exclusionKey],
  );
  const summary = useMemo(() => summarizeExpenses(split.counted, rates), [split, rates]);
  // Today's spending (the user's own calendar day), only while the current month is shown
  const todaySummary = useMemo(
    () => (isThisMonth ? summarizeExpenses(split.counted.filter((e) => e.date === today), rates) : null),
    [isThisMonth, split, rates, today],
  );
  const dollar = useMemo(() => summarizeDollarValue(split.counted, rates), [split, rates]);
  const byCategory = useMemo(() => summarizeByCategory(split.counted, rates), [split, rates]);
  const excludedByCategory = useMemo(() => summarizeByCategory(split.excluded, rates), [split, rates]);
  // All spending is in the list: the projects' expenses too, left out of the totals like the
  // excluded categories (counted only in their project)
  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const projectOf = useCallback((e) => projectById.get(e.groupId) || null, [projectById]);
  const hiddenCount = split.excluded.length + projectExpenses.length;
  // What the list shows: everything, or without the excluded categories and the projects'
  const shown = useMemo(() => (showExcluded ? [...expenses, ...projectExpenses] : split.counted), [showExcluded, expenses, projectExpenses, split]);
  const shownByCategory = useMemo(() => summarizeByCategory(shown, rates), [shown, rates]);

  // The month before, cut at the same day while this month is still running
  const previous = useMemo(
    () => summarizeExpenses(splitCounted('expense', previousExpenses).counted.filter((e) => e.date <= progress.cutoff), rates),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [previousExpenses, rates, progress.cutoff, exclusionKey],
  );
  const top = byCategory[0] ? { label: labelOf(byCategory[0].category), total: byCategory[0].totalToman } : null;
  const money = (v) => (hideValues ? MASK : formatAmount(v));

  // The account pills follow the list; «پرداخت از» sums the spending only
  const byAccount = useMemo(() => summarizeByAccount(shown, rates), [shown, rates]);
  const spentByAccount = useMemo(() => summarizeByAccount(split.counted, rates), [split, rates]);
  const receivables = useMemo(() => summarizeReceivables(expenses, rates), [expenses, rates]);
  const usesAccounts = expenses.some((e) => expenseAccountIds(e).length > 0);
  const budgetKeys = Object.keys(budgets).filter((k) => k !== 'total');
  // A category's own budget follows its spending even when it is left out of the month's total
  const spentIn = new Map([...byCategory, ...excludedByCategory].map((c) => [c.category, c.totalToman]));

  const query = toEnglishDigits(searchQuery.trim().toLowerCase());
  const searching = Boolean(query);
  const listed = useMemo(() => {
    const dir = order === 'asc' ? 1 : -1;
    const matches = shown.filter((e) => {
      const matchCat = categoryFilter === 'all' || (e.category || 'other') === categoryFilter;
      // An expense paid from several sources is under each of its accounts
      const ids = expenseAccountIds(e);
      const matchAcc = accountFilter === 'all' || (accountFilter ? ids.includes(accountFilter) : ids.length === 0);
      if (!matchCat || !matchAcc) return false;
      if (!query) return true;
      const catLabel = getExpenseCategory(e.category).label;
      const accLabel = ids.map((id) => accountLabel(accountById.get(id))).join(' ');
      return [e.title, e.notes, catLabel, accLabel]
        .some((f) => String(f || '').toLowerCase().includes(query));
    });
    return [...matches].sort((a, b) =>
      dir * (String(a.date).localeCompare(String(b.date)) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
    );
  }, [shown, categoryFilter, accountFilter, query, order, accountById]);

  const listKey = `${query}|${monthIndex(month)}|${categoryFilter}|${accountFilter}|${order}|${showExcluded}`;
  const lastPage = Math.max(1, Math.ceil(listed.length / EXPENSES_PAGE_SIZE));
  const page = Math.min(paging.key === listKey ? paging.page : 1, lastPage);
  const setPage = (next) => setPaging({ key: listKey, page: next });
  const listRows = listed.slice((page - 1) * EXPENSES_PAGE_SIZE, page * EXPENSES_PAGE_SIZE);

  const donutItems = byCategory.map((c) => {
    const meta = getExpenseCategory(c.category);
    return { key: c.category, label: meta.label, value: c.totalToman, icon: <meta.Icon size={12} /> };
  });

  const changeMonth = (next) => {
    setCategoryFilter('all');
    setAccountFilter('all');
    setSearchQuery('');
    setSelected(new Set());
    setMonth({ for: salary.activeStarts, month: next });
  };

  // Picking: one, the page's rows, or every expense listed; only the month's own count
  const picked = useMemo(() => expenses.filter((e) => selected.has(e.id)), [expenses, selected]);
  const pickedTotal = useMemo(() => summarizeExpenses(picked, rates).totalToman, [picked, rates]);
  const toggle = (e) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(e.id)) next.delete(e.id);
    else next.add(e.id);
    return next;
  });
  const togglePage = (checked) => setSelected((prev) => {
    const next = new Set(prev);
    for (const e of listRows.filter((row) => !projectOf(row) && !recordOwnerOf(row))) {
      if (checked) next.add(e.id);
      else next.delete(e.id);
    }
    return next;
  });
  // A project's expense is moved by its form («پروژه»): only the everyday ones are picked to move
  // …and not one another feature recorded (recordOwners.js: changed only from its page)
  const movable = useMemo(() => listed.filter((e) => !projectOf(e) && !recordOwnerOf(e)), [listed, projectOf]);
  const selection = readOnly ? null : { selected, onToggle: toggle, onToggleAll: togglePage, label: (e) => t('انتخاب «{title}»', { title: e.title }), canSelect: (e) => !projectOf(e) && !recordOwnerOf(e) };
  const movingTotal = useMemo(() => {
    if (!moving) return 0;
    const ids = new Set(moving);
    return summarizeExpenses(expenses.filter((e) => ids.has(e.id)), rates).totalToman;
  }, [moving, expenses, rates]);

  const handleMove = async (target) => {
    const { group, moved } = await moveToProject(moving, target);
    setSelected((prev) => new Set([...prev].filter((id) => !moving.includes(id))));
    toast.success(t('{n} هزینه به پروژه‌ی «{name}» منتقل شد.', { n: moved.toLocaleString(intlLocale()), name: group.name }));
  };

  const handleDelete = async (expense) => {
    const ok = await confirm({
      title: t('حذف هزینه'),
      message: t('هزینه «{title}» حذف شود؟', { title: expense.title }),
      confirmLabel: t('حذف'),
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteExpense(expense.id);
    } catch {
      // Surfaced through the hook's `error` banner
    }
  };

  const monthSidebar = (
    <>
      <FlowMonthCards
        kind="expense"
        periodStart={salary.activeStarts.length ? progress.range.from : null}
        monthLabel={formatShamsiMonth(month.jy, month.jm)}
        total={summary.totalToman}
        count={summary.count}
        previousTotal={previous.totalToman}
        previousCount={previous.count}
        current={isThisMonth}
        days={daysElapsed}
        top={top}
        hideValues={hideValues}
        totalFooter={Object.keys(summary.unpriced).length > 0 && <span>{t('{amount} بدون نرخ حساب نشده', { amount: formatCurrencyAmounts(summary.unpriced) })}</span>}
        dollar={dollar}
        today={todaySummary && { total: todaySummary.totalToman, count: todaySummary.count }}
        budget={budgets.total || 0}
      />
      {donutItems.length > 0 && (
        <DonutChart title={t('تفکیک دسته‌ها')} items={donutItems} centerLabel={t('جمع ماه')} masked={hideValues} />
      )}
      <div className="expense-side-card">
        <div className="expense-side-card-head">
          <h4><Target size={14} /> {t('بودجه ماه')}</h4>
          {!readOnly && (
            <Button size="sm" variant="secondary" onClick={() => setBudgetOpen(true)}>
              {budgets.total || budgetKeys.length ? t('ویرایش') : t('تعیین بودجه')}
            </Button>
          )}
        </div>
        {budgets.total || budgetKeys.length ? (
          <>
            {budgets.total > 0 && (
              <BudgetProgress label={t('کل ماه')} spent={summary.totalToman} budget={budgets.total} hideValues={hideValues} />
            )}
            {budgetKeys.map((key) => {
              const meta = getExpenseCategory(key);
              return (
                <BudgetProgress
                  key={key}
                  label={meta.label}
                  icon={<meta.Icon size={12} />}
                  spent={spentIn.get(key) || 0}
                  budget={budgets[key]}
                  hideValues={hideValues}
                />
              );
            })}
          </>
        ) : (
          <p className="expense-side-card-empty">{t('برای کل ماه یا هر دسته سقف خرج بگذارید تا نزدیک شدن به آن را ببینید.')}</p>
        )}
      </div>
      {/* Explained once there is something to share: an empty month keeps to its list */}
      {(summary.count > 0 || receivables.count > 0) && (
      <div className="expense-side-card">
        <div className="expense-side-card-head">
          <h4><HandCoins size={14} /> {t('طلب‌های دنگ')}</h4>
          <Button size="sm" variant="secondary" onClick={() => setSharesOpen(true)}>{t('همه‌ی طلب‌ها')}</Button>
        </div>
        {receivables.count > 0 ? (
          <ul className="expense-account-breakdown">
            <li><span>{t('سهم دیگران در این ماه')}</span><strong>{money(receivables.owedToman)} <small>{t('تومان')}</small></strong></li>
            <li><span>{t('دریافت‌شده')}</span><strong>{money(receivables.receivedToman)} <small>{t('تومان')}</small></strong></li>
            <li><span>{t('مانده‌ی طلب')}</span><strong className={receivables.remainingToman > 0 ? 'text-loss' : ''}>{money(receivables.remainingToman)} <small>{t('تومان')}</small></strong></li>
          </ul>
        ) : (
          <p className="expense-side-card-empty">{t('پول کل جمع را دادید؟ هزینه را با «سهم: با دیگران» ثبت کنید؛ فقط سهم خودتان هزینه حساب می‌شود و دریافتی‌ها درآمد نیستند.')}</p>
        )}
      </div>
      )}
      <ExcludedBox kind="expense" items={excludedByCategory.map((c) => ({ category: c.category, total: c.totalToman }))} metaOf={getExpenseCategory} hideValues={hideValues} />
      {usesAccounts && (
        <div className="expense-side-card">
          <div className="expense-side-card-head"><h4>{t('پرداخت از')}</h4></div>
          <ul className="expense-account-breakdown">
            {spentByAccount.map((a) => (
              <li key={a.accountId || 'none'}>
                <span>{a.accountId ? accountLabel(accountById.get(a.accountId)) : t('نامشخص')}</span>
                <strong>{money(a.totalToman)} <small>{t('تومان')}</small></strong>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );

  return (
    <>
      <PeriodSwitcher month={month} thisMonth={thisMonth} onMonthChange={changeMonth} extra={<SalaryMonthBar salary={salary} disabled={readOnly} />} />

      <LoadErrorBanner error={error} onClose={clearError} onRetry={fetchMonth} />

      <div className="expenses-daily">
        <SplitPageLayout sidebar={monthSidebar}>
          <div className="portfolio-table-card">
            <div className="portfolio-table-header">
              <div className="table-title">
                <div className="table-title-main">
                  <h3>{t('هزینه‌های {month}', { month: formatShamsiMonth(month.jy, month.jm) })}</h3>
                </div>
                {summary.count > 0 && (
                  <p className="expense-month-total">
                    {t('جمع:')} <strong>{money(summary.totalToman)}</strong> {t('تومان')}
                  </p>
                )}
              </div>
              <div className="expense-table-tools">
                {expenses.length > 0 && (
                  <SearchBar
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('جستجو در عنوان، دسته یا یادداشت…')}
                    badge={t('{n} مورد', { n: listed.length.toLocaleString(intlLocale()) })}
                    className="incomes-search"
                  />
                )}
                {hiddenCount > 0 && (
                  <IconButton
                    icon={showExcluded ? <Eye size={15} /> : <EyeOff size={15} />}
                    label={showExcluded ? t('خارج از جمع: نمایش داده می‌شود') : t('خارج از جمع: {n} مورد پنهان', { n: hiddenCount.toLocaleString(intlLocale()) })}
                    title={showExcluded ? t('پنهان کردن سرمایه‌گذاری، هزینه‌های پروژه‌ها و دیگر موارد خارج از جمع') : t('نمایش موارد خارج از جمع (سرمایه‌گذاری، هزینه‌های پروژه‌ها…)')}
                    active={!showExcluded}
                    pressed={!showExcluded}
                    badge={showExcluded ? null : hiddenCount.toLocaleString(intlLocale())}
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
                    {
                      key: 'export',
                      label: t('خروجی CSV'),
                      icon: <Download size={16} />,
                      disabled: listed.length === 0,
                      onClick: () => exportCsv({
                        items: listed,
                        headers: CSV_HEADERS,
                        fileBaseName: `${t('هزینه‌های-روزمره')}-${formatShamsiMonth(month.jy, month.jm)}`,
                        mapRow: (e) => expenseCsvRow(e, { withCategory: true, accountById, loanById }),
                      }),
                    },
                    !readOnly && { key: 'import', label: t('درون‌ریزی از فایل CSV'), icon: <Upload size={16} />, onClick: () => importRef.current?.open() },
                  ]}
                />
                <ExpenseCsvImportButton ref={importRef} showButton={false} saveExpense={saveExpense} accounts={accounts} onImported={fetchMonth} disabled={readOnly} />
                {/* An empty list offers its first one in its own place: one button, not two */}
                {(loading || expenses.length > 0) && (
                  <Button
                    icon={<Plus size={16} />}
                    onClick={() => setForm({ expense: null })}
                    disabled={readOnly}
                    title={readOnly ? t('در نسخه دمو غیرفعال است') : undefined}
                  >
                    {t('ثبت هزینه')}
                  </Button>
                )}
              </div>
            </div>

            <div className="table-card-body">
              <CategoryPills
                items={shownByCategory}
                total={shown.length}
                value={categoryFilter}
                onChange={setCategoryFilter}
                labelOf={labelOf}
              />

              {usesAccounts && (
                <div className="tx-filter-pills-bar expense-category-filter" role="group" aria-label={t('پرداخت از')}>
                  {[{ accountId: 'all', count: shown.length }, ...byAccount].map(({ accountId, count }) => (
                    <button
                      key={accountId || 'none'}
                      type="button"
                      className={`tx-filter-pill ${accountFilter === accountId ? 'active' : ''}`}
                      aria-pressed={accountFilter === accountId}
                      onClick={() => setAccountFilter(accountId)}
                    >
                      {accountId === 'all' ? t('همه حساب‌ها') : accountId ? accountLabel(accountById.get(accountId)) : t('نامشخص')}
                      <span className="cheque-filter-count">{count.toLocaleString(intlLocale())}</span>
                    </button>
                  ))}
                </div>
              )}

              {loading && expenses.length === 0 ? (
                <SkeletonRows rows={5} columns={4} label={t('در حال دریافت هزینه‌ها')} />
              ) : expenses.length === 0 ? (
                <EmptyState
                  icon={<Coins size={40} strokeWidth={1.5} />}
                  title={t('هزینه‌ای در {month} ثبت نشده', { month: formatShamsiMonth(month.jy, month.jm) })}
                  description={t('خرید روزانه، قبض، رفت‌وآمد و … را با دسته‌بندی ثبت کنید تا ببینید پولتان کجا خرج می‌شود.')}
                  action={!readOnly && (
                    <Button icon={<Plus size={16} />} onClick={() => setForm({ expense: null })}>{t('ثبت اولین هزینه')}</Button>
                  )}
                />
              ) : searching && listed.length === 0 ? (
                <EmptyState
                  title={t('موردی یافت نشد')}
                  description={t('هیچ هزینه‌ای با عبارت جستجو شده مطابقت ندارد.')}
                />
              ) : listed.length === 0 ? (
                <EmptyState
                  title={t('موردی در این فیلتر یافت نشد')}
                  description={t('برای این دسته‌بندی یا حساب انتخابی هزینه‌ای ثبت نشده است.')}
                />
              ) : (
                <>
                  {picked.length > 0 && (
                    <div className="expense-selection-bar" role="region" aria-label={t('هزینه‌های انتخاب‌شده')}>
                      <span className="expense-selection-count">
                        <strong>{picked.length.toLocaleString(intlLocale())}</strong> {t('هزینه انتخاب شد')}
                        {pickedTotal > 0 && <> · {money(pickedTotal)} {t('تومان')}</>}
                      </span>
                      {picked.length < movable.length && (
                        <Button size="sm" variant="secondary" onClick={() => setSelected(new Set(movable.map((e) => e.id)))}>
                          {t('انتخاب همه‌ی {n} مورد', { n: movable.length.toLocaleString(intlLocale()) })}
                        </Button>
                      )}
                      <Button size="sm" icon={<FolderInput size={15} />} onClick={() => setMoving(picked.map((e) => e.id))}>
                        {t('انتقال به پروژه')}
                      </Button>
                      <IconButton icon={<X size={15} />} label={t('لغو انتخاب')} onClick={() => setSelected(new Set())} />
                    </div>
                  )}
                  <ExpensesTable
                    expenses={listRows}
                    rates={rates}
                    onEdit={(expense) => setForm({ expense })}
                    onDelete={handleDelete}
                    onReimburse={setReimburse}
                    deletingId={deletingId}
                    hideValues={hideValues}
                    readOnly={readOnly}
                    showCategory
                    markExcluded
                    accounts={accounts.length ? accounts : null}
                    sortState={{ key: 'date', dir: order }}
                    onSortChange={() => setOrder(order === 'desc' ? 'asc' : 'desc')}
                    selection={selection}
                    onMove={readOnly ? null : (e) => setMoving([e.id])}
                    projectOf={projectOf}
                  />
                  <Pagination
                    page={page}
                    pageSize={EXPENSES_PAGE_SIZE}
                    total={listed.length}
                    loading={loading}
                    onChange={setPage}
                    label={t('صفحه‌بندی هزینه‌های روزمره')}
                  />
                </>
              )}
            </div>
          </div>
        </SplitPageLayout>
      </div>

      {form && (
        <ExpenseForm
          key={form.expense?.id || 'new'}
          daily
          projects={projects}
          expense={form.expense}
          usdToman={usdToman}
          accounts={accounts.filter((a) => !a.archived || expenseAccountIds(form.expense).includes(a.id))}
          onSubmit={(input) => saveExpense(input, form.expense)}
          onClose={() => setForm(null)}
          submitting={submitting}
        />
      )}
      {reimburse && (
        <ReimbursementsModal
          expense={reimburse}
          accounts={accounts.filter((a) => !a.archived || (reimburse.reimbursements || []).some((r) => r.accountId === a.id))}
          readOnly={readOnly}
          onSave={(input, existing) => saveExpense(input, existing)}
          onClose={() => setReimburse(null)}
        />
      )}
      {sharesOpen && (
        <OpenSharesModal
          accounts={accounts.filter((a) => !a.archived)}
          usdToman={usdToman}
          hideValues={hideValues}
          readOnly={readOnly}
          onChanged={fetchMonth}
          onClose={() => setSharesOpen(false)}
        />
      )}
      {moving && (
        <MoveToProjectModal
          count={moving.length}
          totalToman={movingTotal}
          projects={projects}
          hideValues={hideValues}
          onSubmit={handleMove}
          onClose={() => setMoving(null)}
          submitting={submitting}
        />
      )}
      {managingCategories && <CategoryManagerModal kind="expense" onClose={() => setManagingCategories(false)} />}
      {budgetOpen && (
        <BudgetForm budgets={budgets} onSubmit={saveBudgets} onClose={() => setBudgetOpen(false)} submitting={submitting} />
      )}
    </>
  );
}
