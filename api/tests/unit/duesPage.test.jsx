// @vitest-environment happy-dom
/**
 * duesPage.test.jsx — «سررسیدها»: loan installments, cheques and subscription renewals as one
 * list in the order of their days (dueTimeline.js), grouped by how near they are, with what the
 * next 30 days ask to pay; a row opens its own page
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

const TODAY = '2026-12-02';
const data = vi.hoisted(() => ({ loans: [], cheques: [], vault: 'unlocked' }));

vi.mock('../../../web/src/shared/utils/dates.js', async (importOriginal) => ({ ...(await importOriginal()), todayIso: () => '2026-12-02' }));
vi.mock('../../../web/src/features/loans/context/LoansContext.jsx', () => ({ useOptionalLoans: () => data.loans }));
vi.mock('../../../web/src/features/cheques/context/ChequesContext.jsx', () => ({ useOptionalCheques: () => data.cheques }));
vi.mock('../../../web/src/features/subscriptions/context/SubscriptionsContext.jsx', () => ({ useOptionalSubscriptions: () => [] }));
vi.mock('../../../web/src/shared/vault/useVault.js', () => ({ useVault: () => ({ status: data.vault }) }));
vi.mock('../../../web/src/shared/vault/VaultUnlockCard.jsx', () => ({ default: ({ title }) => <p className="vault-unlock">{title}</p> }));
vi.mock('../../../web/src/shared/help/HelpButton.jsx', () => ({ default: () => null }));

import { dueTimeline } from '../../../web/src/features/dues/dueTimeline.js';
import DuesPage from '../../../web/src/features/dues/DuesPage.jsx';

const loans = [{
  id: 'loan_car', title: 'وام خودرو',
  installments: [
    { dueDate: '2026-10-20', totalAmount: 4_000_000, isPaid: true, paidAmount: 4_000_000 },
    { dueDate: '2026-11-20', totalAmount: 4_000_000, isPaid: false },
    { dueDate: '2026-12-05', totalAmount: 4_000_000, isPaid: false },
    { dueDate: '2027-01-20', totalAmount: 4_000_000, isPaid: false },
  ],
}];
const cheques = [
  { id: 'chq_in', counterparty: 'مشتری', amount: 9_000_000, dueDate: '2026-12-20', direction: 'received', status: 'pending' },
  { id: 'chq_out', counterparty: 'صاحب‌خانه', amount: 15_000_000, dueDate: '2026-12-02', direction: 'issued', status: 'pending' },
];

afterEach(() => {
  cleanup();
  data.loans = [];
  data.cheques = [];
  data.vault = 'unlocked';
});

describe('dueTimeline', () => {
  const timeline = dueTimeline({ loans, cheques, today: TODAY });

  it('lists the open ones in the order of their days, grouped by how near they are', () => {
    expect(timeline.groups.map((g) => g.key)).toEqual(['overdue', 'week', 'month', 'later']);
    expect(timeline.groups.map((g) => g.events.map((e) => e.day))).toEqual([['2026-11-20'], ['2026-12-02', '2026-12-05'], ['2026-12-20'], ['2027-01-20']]);
    // The paid installment is left out
    expect(timeline.count).toBe(5);
    expect(timeline.groups[0].events[0].daysLeft).toBe(-12);
    expect(timeline.groups[1].events[0]).toMatchObject({ kind: 'cheque', daysLeft: 0 });
  });

  it('sums what is behind or due within 30 days: paid by the user, and coming to them', () => {
    expect(timeline.totals.out).toEqual({ IRT: 23_000_000 });
    expect(timeline.totals.in).toEqual({ IRT: 9_000_000 });
  });

  it('is empty without records', () => {
    expect(dueTimeline({ today: TODAY })).toMatchObject({ groups: [], count: 0 });
  });
});

describe('the page', () => {
  const renderPage = (props = {}) => {
    const onOpen = vi.fn();
    const onOpenTab = vi.fn();
    const view = render(<DuesPage kinds={['loan', 'cheque', 'subscription']} onOpen={onOpen} onOpenTab={onOpenTab} {...props} />);
    return { ...view, onOpen, onOpenTab };
  };

  it('shows the groups with their rows, and a row opens its own page', () => {
    data.loans = loans;
    data.cheques = cheques;
    const { container, onOpen } = renderPage();
    expect([...container.querySelectorAll('.dues-group-title')].map((n) => n.firstChild.textContent.trim())).toEqual(['عقب‌افتاده', '۷ روز آینده', 'تا ۳۰ روز آینده', 'بعدتر']);
    expect(container.querySelectorAll('.row-card')).toHaveLength(5);
    expect(container.querySelector('.dues-summary').textContent).toMatch(/باید بپردازید/);
    fireEvent.click(screen.getAllByText('وام خودرو')[0]);
    expect(onOpen).toHaveBeenCalledWith('/loans/loan_car');
    fireEvent.click(screen.getByText('مشتری'));
    expect(onOpen).toHaveBeenCalledWith('/cheques');
  });

  it('leaves out the sections the user does not have', () => {
    data.loans = loans;
    data.cheques = cheques;
    const { container } = renderPage({ kinds: ['cheque'] });
    expect(container.querySelectorAll('.row-card')).toHaveLength(2);
  });

  it('with nothing due, offers the sections to add to', () => {
    const { onOpenTab } = renderPage({ kinds: ['loan', 'cheque'] });
    expect(screen.getByText('سررسیدی در پیش نیست')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /قسط وام/ }));
    expect(onOpenTab).toHaveBeenCalledWith('loans');
    expect(screen.queryByRole('button', { name: /تمدید اشتراک/ })).toBeNull();
  });

  it('shows the unlock card while the vault is locked', () => {
    data.vault = 'locked';
    data.loans = loans;
    const { container } = renderPage();
    expect(container.querySelector('.vault-unlock')).not.toBeNull();
    expect(container.querySelector('.row-card')).toBeNull();
  });
});
