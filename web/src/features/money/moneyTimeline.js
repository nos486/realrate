/**
 * moneyTimeline.js — A month's incomes and expenses as one list, newest day first («دخل و خرج»)
 *
 * Pure: the decrypted records and the rates in, the rows gathered by day out, with what came in,
 * what went out and what is left. A row's amount is in tomans (a foreign record at its day's
 * rate; an expense shared with others counts the user's own part). The totals leave out the
 * categories the user excludes from them («سرمایه‌گذاری», «فروش دارایی», …: `isExcluded`); their
 * rows are still listed, marked `excluded`.
 */

import { expenseInToman } from '../../utils/expenseDocument.js';
import { incomeInToman } from '../../utils/incomeDocument.js';

/** The list's filters: everything, or one side */
export const MONEY_FILTERS = ['all', 'expense', 'income'];

/**
 * @param {{ expenses?: object[], incomes?: object[], rates?: object, filter?: 'all'|'expense'|'income',
 *   isExcluded?: (kind: 'expense'|'income', category: string) => boolean }} input
 * @returns {{ days: Array<{ date: string, rows: object[], net: number }>, count: number,
 *   totals: { income: number, expense: number, net: number } }} rows: `{ key, kind, id, date,
 *   title, category, toman, excluded }` (toman null: a foreign record with no rate); a day's
 *   `net` and the totals count what is not excluded, whatever the filter shows
 */
export function moneyTimeline({ expenses = [], incomes = [], rates = {}, filter = 'all', isExcluded = () => false }) {
  const rows = [
    ...expenses.map((e) => ({
      key: `expense:${e.id}`, kind: 'expense', id: e.id, date: e.date, title: e.title || '', category: e.category || '',
      toman: expenseInToman(e, rates), excluded: isExcluded('expense', e.category), createdAt: String(e.createdAt || ''),
    })),
    ...incomes.map((i) => ({
      key: `income:${i.id}`, kind: 'income', id: i.id, date: i.incomeDate, title: i.title || '', category: i.category || '',
      toman: incomeInToman(i, rates), excluded: isExcluded('income', i.category), createdAt: String(i.createdAt || ''),
    })),
  ].filter((row) => row.date);

  const totals = { income: 0, expense: 0, net: 0 };
  for (const row of rows) if (!row.excluded && row.toman !== null) totals[row.kind] += row.toman;
  totals.net = totals.income - totals.expense;

  const shown = rows
    .filter((row) => filter === 'all' || row.kind === filter)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const days = [];
  for (const row of shown) {
    const last = days[days.length - 1];
    const day = last?.date === row.date ? last : days[days.push({ date: row.date, rows: [], net: 0 }) - 1];
    day.rows.push(row);
    if (!row.excluded && row.toman !== null) day.net += row.kind === 'income' ? row.toman : -row.toman;
  }
  return { days, count: shown.length, totals };
}
