/**
 * AccountSettingsView.jsx — «تنظیمات»: a short list of sub-pages (profile and language, sign-in and
 * encryption, reminders, backup, leaving the account) instead of one long page. The open sub-page
 * is in the address (`/settings?section=…`, SETTINGS_SECTIONS), so «back» returns to the list.
 */

import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { User, ShieldCheck, Save, Settings, KeyRound, BellRing, DatabaseBackup, LogOut, ArrowRight } from 'lucide-react';
import RowCard from '../shared/ui/RowCard.jsx';
import { useVault } from '../shared/vault/useVault.js';
import Card from '../shared/ui/Card.jsx';
import AlertBanner from '../shared/ui/AlertBanner.jsx';
import Button from '../shared/ui/Button.jsx';
import Input from '../shared/ui/Input.jsx';
import FeaturePageHeader from '../shared/ui/FeaturePageHeader.jsx';
import { useAuth } from '../features/auth/index.js';
import { getUserSettings, updateUserSettings } from '../features/portfolio/api/portfolioApi.js';
import VaultSettingsSection from '../shared/vault/VaultSettingsSection.jsx';
import BackupSection from '../shared/vault/BackupSection.jsx';
import PasswordSettingsSection from '../features/auth/components/PasswordSettingsSection.jsx';
import DeleteAccountSection from '../features/auth/components/DeleteAccountSection.jsx';
import SignOutSection from '../features/auth/components/SignOutSection.jsx';
import { useFeature } from '../shared/features/useFeature.js';
import ProLockedCard from '../shared/plan/ProLockedCard.jsx';
import LanguageSwitch from '../shared/i18n/LanguageSwitch.jsx';
import { msg, t } from '../utils/i18n.js';
import EmailRemindersSection from '../features/alerts/components/EmailRemindersSection.jsx';
import WebPushRemindersSection from '../features/alerts/components/WebPushRemindersSection.jsx';

/**
 * The sub-pages, in the order of the list. `needsVault`: only once the vault is open (the backup
 * reads the decrypted records).
 */
export const SETTINGS_SECTIONS = [
  { key: 'profile', Icon: User, title: msg('پروفایل و زبان'), subtitle: msg('نام نمایشی و زبان برنامه') },
  { key: 'security', Icon: KeyRound, title: msg('ورود و رمزنگاری'), subtitle: msg('رمز ورود، رمز رمزنگاری و قفل خودکار') },
  { key: 'reminders', Icon: BellRing, title: msg('یادآوری‌ها'), subtitle: msg('ایمیل و اعلان سررسید اقساط، چک‌ها و اشتراک‌ها') },
  { key: 'backup', Icon: DatabaseBackup, title: msg('پشتیبان'), subtitle: msg('گرفتن و بازگرداندن نسخه‌ی پشتیبان'), needsVault: true },
  { key: 'account', Icon: LogOut, title: msg('خروج و حذف حساب'), subtitle: msg('خروج از این دستگاه یا حذف همیشگی حساب') },
];

/**
 * AccountSettingsView
 * Rendered directly as a tab view inside the unified SPA.
 */
export default function AccountSettingsView() {
  const hasEmailReminders = useFeature('email_reminders');
  const { user, updateUser, triggerLogin } = useAuth();
  const vault = useVault();
  const [searchParams, setSearchParams] = useSearchParams();
  const sections = SETTINGS_SECTIONS.filter((section) => !section.needsVault || vault.status === 'unlocked');
  const open = sections.find((section) => section.key === searchParams.get('section')) || null;
  const openSection = (key) => {
    const next = new URLSearchParams(searchParams);
    if (key) next.set('section', key); else next.delete('section');
    setSearchParams(next);
  };
  const [customName, setCustomName] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState({ text: '', type: '' });

  // Load once per signed-in account. Keyed on the id, not the user object: saving calls
  // updateUser(), which must not reload the form and wipe the "saved" message.
  const userId = user?.id;
  const initialCustomName = user?.customName || '';
  useEffect(() => {
    if (!userId) return;
    setMsg({ text: '', type: '' });
    setCustomName(initialCustomName);
    setLoading(true);

    getUserSettings()
      .then((res) => {
        if (res?.success && res.settings) {
          setCustomName(res.settings.customName || initialCustomName);
        }
      })
      .catch((err) => {
        setMsg({ text: t('خطا در دریافت اطلاعات: {error}', { error: err.message }), type: 'error' });
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg({ text: '', type: '' });

    try {
      await updateUserSettings({ customName: customName.trim() });
      updateUser({ customName: customName.trim() });
      setMsg({ text: t('تنظیمات حساب کاربری با موفقیت ذخیره شد.'), type: 'success' });
    } catch (err) {
      setMsg({ text: err.message || t('خطای سرور'), type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  if (!user) {
    return (
      <Card className="admin-container" padding="lg" style={{ width: '100%', maxWidth: '100%', margin: '0 0 32px 0', textAlign: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '14px' }}>
          <User size={44} style={{ color: 'var(--color-primary, #38bdf8)' }} />
        </div>
        <h3 style={{ fontSize: '18px', fontWeight: 800, marginBottom: '8px' }}>
          {t('ورود به حساب کاربری')}
        </h3>
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '20px', lineHeight: '1.7' }}>
          {t('جهت مشاهده و مدیریت تنظیمات حساب، لطفاً ابتدا وارد حساب کاربری خود شوید.')}
        </p>
        <Button
          variant="secondary"
          size="lg"
          onClick={triggerLogin}
          style={{ margin: '0 auto' }}
          icon={
            <svg width="18" height="18" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
            </svg>
          }
        >
          {t('ورود یا ثبت‌نام')}
        </Button>
      </Card>
    );
  }

  return (
    <div className="account-settings-page">
    {/* Same page header as every other page */}
    <FeaturePageHeader
      icon={<Settings size={24} />}
      title={open ? t(open.title) : t('تنظیمات')}
      subtitle={open ? t(open.subtitle) : t('حساب کاربری، ورود و رمزنگاری')}
    />

    {!open && (
      <>
      {/* User Profile Overview */}
      <div className="account-user-card" style={{ marginBottom: '16px' }}>
        {user.picture ? (
          <img
            src={user.picture}
            alt={user.name}
            className="account-user-avatar"
            onError={(e) => { e.target.style.display = 'none'; }}
          />
        ) : (
          <div className="account-user-avatar" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--color-primary)', color: '#000', fontWeight: 800 }}>
            {user.name?.[0] || 'U'}
          </div>
        )}
        <div className="account-user-meta">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <strong className="account-user-name" style={{ fontSize: '15px' }}>
              {user.name || t('کاربر')}
            </strong>
            {user.role === 'admin' ? (
              <span className="admin-role-badge" style={{ fontSize: '10.5px' }}>
                <ShieldCheck size={11} style={{ verticalAlign: 'middle', marginInlineEnd: '3px' }} />
                {t('مدیر کل')}
              </span>
            ) : (
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', background: 'rgba(255,255,255,0.06)', padding: '2px 8px', borderRadius: '10px' }}>
                {user.emailVerified === false ? t('ایمیل تأییدنشده') : t('کاربر تأییدشده')}
              </span>
            )}
          </div>
          <span className="account-user-email" style={{ fontSize: '12px', direction: 'ltr', display: 'inline-block' }}>
            {user.email}
          </span>
        </div>
      </div>


        <ul className="row-card-list settings-menu">
          {sections.map(({ key, Icon, title, subtitle }) => (
            <RowCard
              key={key}
              as="li"
              icon={<Icon size={18} />}
              iconTone="primary"
              title={t(title)}
              subtitle={t(subtitle)}
              onClick={() => openSection(key)}
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter') openSection(key); }}
              chevron
            />
          ))}
        </ul>
      </>
    )}

    {open && (
    <>
    <Button variant="ghost" size="sm" icon={<ArrowRight size={14} />} onClick={() => openSection(null)} className="settings-back">
      {t('تنظیمات')}
    </Button>
    <Card className="admin-container account-settings-fullscreen-card settings-section-card" padding="lg" style={{ width: '100%', maxWidth: '100%', margin: '0 0 32px 0' }}>
      {open.key === 'profile' && (
        <>
      {msg.text && (
        <AlertBanner
          type={msg.type}
          message={msg.text}
          onClose={() => setMsg({ text: '', type: '' })}
          style={{ marginBottom: '18px' }}
        />
      )}


      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
        {/* Nickname / Display Name Input */}
        <Input
          label={t('نام مستعار نمایشی (Nickname)')}
          id="userCustomNickname"
          placeholder={t('مثلاً: آریا، سرمایه‌گذار…')}
          value={customName}
          onChange={(e) => setCustomName(e.target.value)}
          maxLength={40}
          disabled={loading || saving}
          hint={t('این نام در هدر، بخش پورتفوی شما و پورتفوهای به اشتراک‌گذاشته‌شده به عنوان نام مالک نمایش داده می‌شود.')}
        />

        {/* Action Button */}
        <Button
          type="submit"
          variant="primary"
          loading={saving}
          disabled={loading}
          icon={<Save size={16} />}
          block
          style={{ marginTop: '8px' }}
        >
          {t('ذخیره تنظیمات حساب')}
        </Button>
      </form>


      <div className="section-title">
        <span>{t('زبان')}</span>
      </div>
      <LanguageSwitch />
        </>
      )}

      {open.key === 'security' && (
        <>
          <PasswordSettingsSection />
          <VaultSettingsSection />
        </>
      )}

      {open.key === 'reminders' && (
        <>
          {hasEmailReminders ? <EmailRemindersSection /> : (
            <ProLockedCard title={t('یادآوری ایمیلی')} text={t('ایمیل روزانه‌ی سررسید اقساط، چک‌ها و اشتراک‌ها در پلن رایگان بسته است.')} />
          )}
          <WebPushRemindersSection />
        </>
      )}

      {open.key === 'backup' && <BackupSection />}

      {open.key === 'account' && (
        <>
          <SignOutSection />
          <DeleteAccountSection />
        </>
      )}
    </Card>
    </>
    )}
    </div>
  );
}
