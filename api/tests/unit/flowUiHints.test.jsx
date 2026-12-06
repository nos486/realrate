// @vitest-environment happy-dom
/**
 * flowUiHints.test.jsx — Small cues of the expense pages: the month's total is red only once it is
 * over the month's budget, and an entry form that can't be saved yet says what is missing
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';
import { FlowMonthCards } from '../../../web/src/shared/flow/FlowCards.jsx';
import EntryFormActions from '../../../web/src/shared/form/EntryFormActions.jsx';

afterEach(cleanup);

const month = (props) => render(
  <div className="expenses-page">
    <FlowMonthCards kind="expense" monthLabel="آذر" total={500} count={2} previousTotal={0} previousCount={0} current days={10} top={null} {...props} />
  </div>,
);
const totalCard = () => document.querySelector('.incomes-summary-card.is-primary');

describe('the month total', () => {
  it('is not red without a budget, or under it', () => {
    month();
    expect(totalCard().classList.contains('is-over-budget')).toBe(false);
    expect(totalCard().querySelector('.mini-card-value').className).toContain('val-default');
    cleanup();
    month({ budget: 1000 });
    expect(totalCard().classList.contains('is-over-budget')).toBe(false);
  });

  it('turns red over the budget', () => {
    month({ budget: 400 });
    expect(totalCard().classList.contains('is-over-budget')).toBe(true);
    expect(totalCard().querySelector('.mini-card-value').className).toContain('val-rose');
  });
});

describe('an entry form not ready to save', () => {
  it('says what is missing, and nothing once it is valid', () => {
    const { rerender } = render(<EntryFormActions submitLabel="ثبت" valid={false} submitting={false} onCancel={() => {}} missing="مبلغ را وارد کنید." />);
    expect(screen.getByText('مبلغ را وارد کنید.')).toBeTruthy();
    rerender(<EntryFormActions submitLabel="ثبت" valid={false} submitting={false} onCancel={() => {}} />);
    expect(screen.getByText('برای ثبت، موارد ستاره‌دار را پر کنید.')).toBeTruthy();
    rerender(<EntryFormActions submitLabel="ثبت" valid submitting={false} onCancel={() => {}} />);
    expect(document.querySelector('.entry-form-missing')).toBeNull();
  });
});
