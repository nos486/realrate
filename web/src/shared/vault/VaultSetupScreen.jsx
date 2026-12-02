/**
 * VaultSetupScreen.jsx — A new account chooses its encryption passphrase before it records
 * anything of its own, so no data of theirs is ever stored unencrypted. Shown when they open a
 * section that holds their records, or ask for it from the home (MainPage.jsx); «بعداً» goes back
 * to the sections that need no passphrase.
 */

import React from 'react';
import { ShieldCheck, LogOut, ArrowRight } from 'lucide-react';
import Button from '../ui/Button.jsx';
import { useFeedback } from '../ui/FeedbackProvider.jsx';
import { useAuth } from '../../features/auth/index.js';
import { useConfirmedLogout } from '../../features/auth/useConfirmedLogout.js';
import VaultEnableForm from './VaultEnableForm.jsx';
import { t } from '../../utils/i18n.js';

/**
 * @param {{ onLater?: () => void }} props - onLater: leave without choosing a passphrase (back to
 *   the home); without it the screen has no way out but signing out
 */
export default function VaultSetupScreen({ onLater }) {
  const { user } = useAuth();
  const logout = useConfirmedLogout();
  const { toast } = useFeedback();

  return (
    <section className="vault-setup" aria-labelledby="vault-setup-title">
      <div className="vault-setup-card">
        <div className="vault-setup-icon" aria-hidden="true">
          <ShieldCheck size={28} />
        </div>
        <h2 id="vault-setup-title">{t('یک رمز برای اطلاعات مالی‌تان بسازید')}</h2>
        <p className="vault-settings-text">
          {t('هرچه ثبت می‌کنید پیش از ارسال، در همین دستگاه با این رمز رمزنگاری می‌شود؛ بدون آن هیچ‌کس، حتی ما، نمی‌تواند آن را بخواند. این رمز جدا از رمز ورود است.')}
        </p>
        <VaultEnableForm
          submitLabel={t('ساخت رمز و شروع')}
          onDone={() => toast.success(t('رمزنگاری سرتاسری فعال شد؛ از این پس همه اطلاعات شما رمزشده ذخیره می‌شود.'))}
        />
        <div className="vault-setup-footer">
          {onLater ? (
            <Button variant="ghost" size="sm" icon={<ArrowRight size={14} />} onClick={onLater}>
              {t('بعداً')}
            </Button>
          ) : <span dir="ltr">{user?.email}</span>}
          <Button variant="ghost" size="sm" icon={<LogOut size={14} />} onClick={logout}>
            {t('خروج از حساب')}
          </Button>
        </div>
      </div>
    </section>
  );
}
