/**
 * EntryFormActions.jsx — An entry form's footer. A new entry: «ثبت و بعدی» (saved, and the form
 * stays open, cleared for the next one — entering a day's receipts one after another) beside the
 * main button; the × in the header closes it. An edit (or an entry filled in from elsewhere, a
 * bank SMS): «انصراف» and save. While the form can't be saved yet, one line above the buttons
 * says what is missing, so a dimmed button never leaves the user guessing.
 */

import { t } from '../../utils/i18n.js';
import React from 'react';
import { Button } from '../ui/index.js';

/**
 * @param {{ submitLabel: string, valid: boolean, submitting: boolean, onCancel: () => void,
 *   onNext?: (() => void)|null, missing?: string|null }} props — onNext: offered only for a new
 *   entry; missing: what the form still needs (the form knows best), else a general line
 */
export default function EntryFormActions({ submitLabel, valid, submitting, onCancel, onNext = null, missing = null }) {
  const blocked = !valid && !submitting;
  return (
    <div className="entry-form-actions">
      {blocked && (
        <p className="entry-form-missing" aria-live="polite">{missing || t('برای ثبت، موارد ستاره‌دار را پر کنید.')}</p>
      )}
      <div className="modal-actions">
        {onNext ? (
          <Button variant="secondary" block disabled={!valid || submitting} onClick={onNext}>{t('ثبت و بعدی')}</Button>
        ) : (
          <Button variant="secondary" block disabled={submitting} onClick={onCancel}>{t('انصراف')}</Button>
        )}
        <Button type="submit" block loading={submitting} disabled={!valid}>{submitLabel}</Button>
      </div>
    </div>
  );
}
