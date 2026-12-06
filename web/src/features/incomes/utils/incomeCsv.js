/**
 * incomeCsv.js — The incomes' CSV export: its columns and one income's cells (its amount in its
 * own currency). IncomeCsvImportButton.jsx reads the same columns back.
 */

import { t } from '../../../utils/i18n.js';
import { getIncomeCategory } from '../constants/incomeCategories.js';
import { currencyLabel } from '../../../utils/currencies.js';

/** The columns, in order */
const HEADERS = [t('عنوان'), t('دسته‌بندی'), t('مبلغ'), t('ارز'), t('تاریخ دریافت'), t('یادداشت')];

/** One income's cells: its amount in its own currency */
const incomeRow = (income) => [
  income.title,
  getIncomeCategory(income.category).label,
  income.amount,
  currencyLabel(income.currency),
  income.incomeDate,
  income.notes || '',
];

/** The export's options, for exportCsv (a menu) or the button: every income (all dates), fetched when run */
export const incomeCsvExport = (loadIncomes) => ({ loadItems: loadIncomes, headers: HEADERS, mapRow: incomeRow, fileBaseName: 'incomes' });

