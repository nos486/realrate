/**
 * VaultStartCard.jsx — The home of a new account, before its encryption passphrase is chosen: one
 * line on what the passphrase is for and a button to choose it. The market, news and tools are open
 * without it; the passphrase is asked when the user first goes to record something of their own.
 */

import React from 'react';
import { ShieldCheck } from 'lucide-react';
import Button from '../ui/Button.jsx';
import { t } from '../../utils/i18n.js';

/**
 * @param {{ onStart: () => void }} props - onStart: open the passphrase form
 */
export default function VaultStartCard({ onStart }) {
  return (
    <section className="vault-start-card" aria-labelledby="vault-start-title">
      <span className="vault-start-icon" aria-hidden="true"><ShieldCheck size={22} /></span>
      <div className="vault-start-text">
        <h2 id="vault-start-title">{t('برای ثبت هزینه و دارایی، یک رمز بسازید')}</h2>
        <p>{t('اطلاعات مالی شما با این رمز در همین دستگاه رمزنگاری می‌شود و جز شما کسی آن را نمی‌خواند.')}</p>
      </div>
      <Button variant="primary" onClick={onStart}>{t('ساخت رمز')}</Button>
    </section>
  );
}
