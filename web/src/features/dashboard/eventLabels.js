/**
 * eventLabels.js — What a dated event (calendarEvents.js) is called and where it opens: one table
 * for the calendar widget and the «سررسیدها» page
 */

import { t } from '../../utils/i18n.js';

/** What each kind of event is called and where it opens */
export const EVENT_KINDS = {
  loan: { label: t('قسط وام'), path: (e) => `/loans/${e.recordId}` },
  cheque: { label: t('سررسید چک'), path: () => '/cheques' },
  subscription: { label: t('تمدید اشتراک'), path: () => '/subscriptions' },
  goal: { label: t('تاریخ هدف'), path: () => '/goals' },
};

/** What a kind's event is for the user: a payment, or money coming in (a received cheque) */
export const toneOf = (event) => (event.kind === 'cheque' && event.direction === 'received' ? 'in' : event.kind === 'goal' ? 'goal' : 'out');

/** What a kind of event is called; a cheque also says which way the money goes */
export const kindLabel = (event) => (event.kind === 'cheque' ? (event.direction === 'received' ? t('چک دریافتی') : t('چک پرداختی')) : EVENT_KINDS[event.kind].label);

/** Where an event stands, when it is behind: finished, or still owed after its day */
export const stateLabel = (event) => (event.state === 'done' ? t('تمام‌شده') : event.state === 'overdue' ? t('عقب‌افتاده') : '');
