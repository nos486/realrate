/**
 * DuesPage.jsx — «سررسیدها»: every payment that is owed, in the order of its day — loan
 * installments, cheques and subscription renewals in one list instead of three pages to check
 *
 * The first page of «تعهدات». Grouped by how near each one is (behind, this week, the next 30 days,
 * later: dueTimeline.js), with one line on top saying what the next 30 days ask to pay and bring
 * in. A row opens its own page (the loan, the cheques, the subscriptions), where it is paid or
 * edited; nothing is changed here. Records are decrypted in the browser, so a locked vault shows
 * the unlock card.
 */

import { intlLocale, t } from '../../utils/i18n.js';
import React, { useMemo } from 'react';
import { CalendarClock, CalendarSync, Landmark, ReceiptText } from 'lucide-react';
import { EmptyState, FeaturePageHeader } from '../../shared/ui/index.js';
import RowCard, { RowCardBadge, RowCardBlock } from '../../shared/ui/RowCard.jsx';
import VaultUnlockCard from '../../shared/vault/VaultUnlockCard.jsx';
import { useVault } from '../../shared/vault/useVault.js';
import { usePrivacyMode } from '../../hooks/usePrivacyMode.js';
import { todayIso } from '../../shared/utils/dates.js';
import { formatMoney, formatCurrencyAmounts } from '../../utils/currencies.js';
import { formatShamsiDisplay } from '../portfolio/components/ShamsiDatePicker.jsx';
import { useOptionalLoans } from '../loans/context/LoansContext.jsx';
import { useOptionalCheques } from '../cheques/context/ChequesContext.jsx';
import { useOptionalSubscriptions } from '../subscriptions/context/SubscriptionsContext.jsx';
import { EVENT_KINDS, kindLabel, toneOf } from '../dashboard/eventLabels.js';
import { dueTimeline } from './dueTimeline.js';

const MASK = '••••••';

/** Each kind's icon, and the section it belongs to (MainPage's tab) */
const KIND_VIEWS = {
  loan: { Icon: Landmark, tab: 'loans' },
  cheque: { Icon: ReceiptText, tab: 'cheques' },
  subscription: { Icon: CalendarSync, tab: 'subscriptions' },
};

/** The groups' titles and the tone of their rows */
const GROUP_VIEWS = {
  overdue: { title: t('عقب‌افتاده'), tone: 'negative' },
  week: { title: t('۷ روز آینده'), tone: 'warning' },
  month: { title: t('تا ۳۰ روز آینده'), tone: 'primary' },
  later: { title: t('بعدتر'), tone: 'muted' },
};

const HEADER = {
  icon: <CalendarClock size={22} />,
  title: t('سررسیدها'),
  subtitle: t('اقساط، چک‌ها و تمدید اشتراک‌ها به ترتیب تاریخ'),
};

const count = (n) => n.toLocaleString(intlLocale());

/** How far an event's day is: «امروز», «فردا», «۳ روز دیگر», «۵ روز پیش» */
function whenText(daysLeft) {
  if (daysLeft === 0) return t('امروز');
  if (daysLeft === 1) return t('فردا');
  if (daysLeft === -1) return t('دیروز');
  return daysLeft > 0 ? t('{n} روز دیگر', { n: count(daysLeft) }) : t('{n} روز پیش', { n: count(-daysLeft) });
}

/**
 * @param {{ kinds: string[], onOpen: (path: string) => void, onOpenTab: (tab: string) => void }} props
 *   kinds: the sections the user has ('loan', 'cheque', 'subscription'); onOpen: open an in-app
 *   path (an event's own page); onOpenTab: open a section (to add its first record)
 */
export default function DuesPage({ kinds, onOpen, onOpenTab }) {
  const vault = useVault();
  const hidden = usePrivacyMode();
  const today = todayIso();
  const loans = useOptionalLoans();
  const cheques = useOptionalCheques();
  const subscriptions = useOptionalSubscriptions();

  const timeline = useMemo(() => dueTimeline({
    loans: kinds.includes('loan') ? loans : [],
    cheques: kinds.includes('cheque') ? cheques : [],
    subscriptions: kinds.includes('subscription') ? subscriptions : [],
    today,
  }), [kinds, loans, cheques, subscriptions, today]);

  if (vault.status === 'locked') {
    return (
      <div className="incomes-page-container">
        <FeaturePageHeader {...HEADER} />
        <VaultUnlockCard title={t('سررسیدهای شما رمزنگاری شده‌اند')} />
      </div>
    );
  }

  const paying = formatCurrencyAmounts(timeline.totals.out);
  const coming = formatCurrencyAmounts(timeline.totals.in);

  return (
    <div className="incomes-page-container dues-page">
      <FeaturePageHeader {...HEADER} />

      {timeline.count === 0 ? (
        <EmptyState
          icon={<CalendarClock size={38} strokeWidth={1.5} />}
          title={t('سررسیدی در پیش نیست')}
          description={t('وام، چک یا اشتراک را ثبت کنید تا قسط‌ها، سررسیدها و تمدیدها این‌جا به ترتیب تاریخ بیایند و یادآوری شوند.')}
          action={(
            <div className="dues-empty-actions">
              {kinds.map((kind) => {
                const { Icon, tab } = KIND_VIEWS[kind];
                return (
                  <button key={kind} type="button" className="btn-secondary dues-empty-btn" onClick={() => onOpenTab(tab)}>
                    <Icon size={16} aria-hidden="true" /> {EVENT_KINDS[kind].label}
                  </button>
                );
              })}
            </div>
          )}
        />
      ) : (
        <>
          {(paying || coming) && (
            <p className="dues-summary">
              {paying && (
                <span>
                  {t('تا ۳۰ روز آینده باید بپردازید:')} <strong className="text-negative">{hidden ? MASK : paying}</strong>
                </span>
              )}
              {coming && (
                <span>
                  {t('دریافتنی:')} <strong className="text-positive">{hidden ? MASK : coming}</strong>
                </span>
              )}
            </p>
          )}

          {timeline.groups.map((group) => {
            const view = GROUP_VIEWS[group.key];
            return (
              <section key={group.key} className="dues-group" aria-labelledby={`dues-${group.key}`}>
                <h2 className="dues-group-title" id={`dues-${group.key}`}>
                  {view.title} <small>{count(group.events.length)}</small>
                </h2>
                <ul className="row-card-list">
                  {group.events.map((event) => {
                    const { Icon } = KIND_VIEWS[event.kind];
                    const tone = toneOf(event);
                    return (
                      <RowCard
                        key={event.key}
                        as="li"
                        icon={<Icon size={18} />}
                        iconTone={view.tone}
                        title={event.title || EVENT_KINDS[event.kind].label}
                        subtitle={`${kindLabel(event)} · ${formatShamsiDisplay(`${event.day}T00:00:00`)}`}
                        badge={<RowCardBadge tone={view.tone}>{whenText(event.daysLeft)}</RowCardBadge>}
                        onClick={() => onOpen(EVENT_KINDS[event.kind].path(event))}
                        tabIndex={0}
                        onKeyDown={(e) => { if (e.key === 'Enter') onOpen(EVENT_KINDS[event.kind].path(event)); }}
                        chevron
                      >
                        {event.amount !== null && (
                          <RowCardBlock
                            label={tone === 'in' ? t('دریافتنی') : t('پرداختنی')}
                            value={hidden ? MASK : formatMoney(event.amount, event.currency)}
                            valueTone={tone === 'in' ? 'positive' : ''}
                          />
                        )}
                      </RowCard>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
