/**
 * AppShell.jsx — The Android app's frame: a top app bar, a strip of the open group's sections, a
 * bottom navigation bar with a central "+" button, and the sheets they open (shared/app/AppSheet.jsx)
 *
 * Inside the app it replaces the website's header, side menu and footer (AppLayout.jsx):
 *   top bar      the page's name · alerts · the account button (the menu below)
 *   strip        the sections of the open group (هزینه‌ها · درآمدها · حساب‌ها …), one tap apart
 *   bottom bar   خانه · پول · (+) · بازار · دارایی‌ها   (groups: shared/app/navGroups.js); a tap
 *                always opens a page: the group's first section
 *   +            quick add: an expense, an income, a portfolio asset, the bank messages waiting
 *   account menu the other groups with their sections (تعهدات، گزارش‌ها، ابزارها، حساب کاربری) and the
 *                page actions: refresh, hide values, lock
 * Sections come from the page's own `navItems` (MainPage), so a section a user does not have
 * (a feature not enabled) is simply not there.
 *
 * A form opened from "+" is reached with `?add=…` on the section's page (useQuickAddParam).
 */

import { intlLocale, t } from '../../utils/i18n.js';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  HandCoins, Wallet, Briefcase, Plus, Eye, EyeOff, Lock, RefreshCw,
  MessageSquareText, ChevronLeft, Mic, UserRound,
} from 'lucide-react';
import { useAuth } from '../../features/auth/index.js';
import { usePrivacyMode, setPrivacyMode } from '../../hooks/usePrivacyMode.js';
import { useVault } from '../vault/useVault.js';
import { lockAll } from '../vault/vaultStore.js';
import { appPath } from '../routes.js';
import { getPendingSms, SMS_INBOX_EVENT } from '../native/smsInbox.js';
import { tap, impact } from '../native/haptics.js';
import AppSheet from './AppSheet.jsx';
import AlertCenterButton from '../alerts/AlertCenter.jsx';
import { usePageRefresh } from '../refresh/pageRefresh.js';
import { APP_PRIVATE_VALUE_TABS } from './privacyTabs.js';
import AiAssistantOverlay from '../../features/ai/AiAssistantOverlay.jsx';
import AiHelpModal from '../../features/ai/AiHelpModal.jsx';
import { useAiAssistant } from '../../features/ai/useAiAssistant.js';
import { bottomNavGroups, buildNavGroups, groupOfTab } from './navGroups.js';

function usePendingSmsCount() {
  const [count, setCount] = useState(() => getPendingSms().length);
  useEffect(() => {
    const update = () => setCount(getPendingSms().length);
    window.addEventListener(SMS_INBOX_EVENT, update);
    return () => window.removeEventListener(SMS_INBOX_EVENT, update);
  }, []);
  return count;
}

const faNum = (n) => Number(n || 0).toLocaleString(intlLocale());

/** The account button's face: the user's picture, their initial, or a person for a guest */
function Avatar({ user, className }) {
  if (!user) return <span className={`${className} is-fallback`}><UserRound size={18} /></span>;
  if (user.picture) {
    return <img src={user.picture} alt="" width="32" height="32" className={className} onError={(e) => { e.target.style.display = 'none'; }} />;
  }
  return <span className={`${className} is-fallback`}>{(user.customName || user.name || user.email || 'U')[0]}</span>;
}

/**
 * The top bar: the page's name, the alerts and the account button, whose menu holds what the
 * bottom bar does not (the other groups, the account's pages and the page actions)
 * @param {{ activeTab: string, navItems?: Array, onSelect?: (tab: string) => void }} props
 */
export function AppTopBar({ activeTab, navItems = [], onSelect }) {
  const hideValues = usePrivacyMode();
  const vault = useVault();
  const { user } = useAuth();
  const pendingSms = usePendingSmsCount();
  const pageRefresh = usePageRefresh();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), [setMenuOpen]);
  const canLock = Boolean(user) && vault.status === 'unlocked';
  const current = navItems.find((i) => i.value === activeTab);
  const isHome = activeTab === 'market';

  const groups = buildNavGroups(navItems);
  const bottom = bottomNavGroups(groups);
  const menuGroups = groups.filter((g) => !bottom.includes(g));
  // The waiting bank messages show here only when their section is not under the bottom bar
  const smsInMenu = menuGroups.includes(groupOfTab(groups, 'sms'));
  const go = (value) => {
    tap();
    setMenuOpen(false);
    if (value !== activeTab) onSelect?.(value);
  };

  return (
    <header className="app-topbar">
      <h1 className="app-topbar-title">
        {isHome ? (
          <>
            <span className="app-topbar-logo" aria-hidden="true" />
            RealRate
          </>
        ) : (
          current?.label || 'RealRate'
        )}
      </h1>
      <div className="app-topbar-actions">
        {user && <AlertCenterButton className="app-icon-btn" iconSize={20} />}
        <button
          type="button"
          className="app-icon-btn app-account-btn"
          onClick={() => { tap(); setMenuOpen(true); }}
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          aria-label={t('منوی حساب و بخش‌های دیگر')}
        >
          <Avatar user={user} className="app-account-avatar" />
          {smsInMenu && pendingSms > 0 && <span className="app-badge is-dot" aria-label={t('{n} مورد جدید', { n: faNum(pendingSms) })} />}
        </button>
      </div>

      <AppSheet open={menuOpen} onClose={closeMenu} title={t('منو')}>
        {user && (
          <div className="app-more-user">
            <Avatar user={user} className="app-more-avatar" />
            <div>
              <strong>{user.customName || user.name}</strong>
              <small>{user.email}</small>
            </div>
          </div>
        )}
        {/* One list: every section a row; a group of several is named, a single one needs no title */}
        {menuGroups.map((group) => (
          <div key={group.key} className="app-sheet-rows" role="group" aria-label={t(group.label)}>
            {group.items.length > 1 && <h3 className="app-sheet-rows-title">{t(group.label)}</h3>}
            <SectionRows items={group.items} activeTab={activeTab} pendingSms={pendingSms} onSelect={go} />
          </div>
        ))}
        <div className="app-sheet-rows">
          {pageRefresh.available && (
            <button
              type="button"
              className="app-sheet-row"
              disabled={pageRefresh.refreshing}
              aria-busy={pageRefresh.refreshing}
              onClick={() => { tap(); setMenuOpen(false); pageRefresh.refresh(); }}
            >
              <RefreshCw size={20} className={pageRefresh.refreshing ? 'is-spinning' : ''} />
              <span>{t('به‌روزرسانی این صفحه')}</span>
            </button>
          )}
          {user && APP_PRIVATE_VALUE_TABS.includes(activeTab) && (
            <button type="button" className="app-sheet-row" onClick={() => { tap(); setPrivacyMode(!hideValues); }} aria-pressed={hideValues}>
              {hideValues ? <Eye size={20} /> : <EyeOff size={20} />}
              <span>{hideValues ? t('نمایش مبالغ') : t('پنهان کردن مبالغ')}</span>
            </button>
          )}
          {canLock && (
            <button type="button" className="app-sheet-row" onClick={() => { tap(); setMenuOpen(false); lockAll(); }}>
              <Lock size={20} />
              <span>{t('قفل کردن اطلاعات رمزنگاری‌شده')}</span>
            </button>
          )}
        </div>
      </AppSheet>
    </header>
  );
}

/**
 * The open group's sections as a strip under the top bar (هزینه‌ها · درآمدها · حساب‌ها …): the
 * way from one section of a group to another. Nothing for a group with one section.
 * @param {{ activeTab: string, navItems?: Array, onSelect?: (tab: string) => void }} props
 */
export function AppSectionStrip({ activeTab, navItems = [], onSelect }) {
  const pendingSms = usePendingSmsCount();
  const activeRef = useRef(null);
  const group = groupOfTab(buildNavGroups(navItems), activeTab);
  const shown = Boolean(group) && !group.menu && group.items.length > 1;

  // The open section stays in view when the strip is wider than the screen
  useEffect(() => {
    if (shown) activeRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [shown, activeTab]);

  if (!shown) return null;
  return (
    <nav className="app-section-strip" aria-label={t(group.label)}>
      {group.items.map((item) => {
        const active = item.value === activeTab;
        return (
          <button
            key={item.value}
            ref={active ? activeRef : null}
            type="button"
            className={`app-section-pill ${active ? 'is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
            onClick={() => { tap(); if (!active) onSelect?.(item.value); }}
          >
            {item.label}
            {item.value === 'sms' && pendingSms > 0 && <span className="app-section-count">{faNum(pendingSms)}</span>}
          </button>
        );
      })}
    </nav>
  );
}

export function AppBottomNav({ activeTab, navItems = [], onSelect }) {
  const navigate = useNavigate();
  const pendingSms = usePendingSmsCount();
  const assistant = useAiAssistant();
  const [sheet, setSheet] = useState(null); // null | 'add'
  const closeSheet = useCallback(() => setSheet(null), [setSheet]);

  const groups = buildNavGroups(navItems);
  const bottom = bottomNavGroups(groups);
  const activeGroup = groupOfTab(groups, activeTab);
  const tabs = bottom.map((g) => ({ value: g.key, label: t(g.short || g.label), Icon: g.Icon, group: g }));
  const smsGroup = groupOfTab(groups, 'sms');
  const has = (value) => navItems.some((i) => i.value === value);
  // The «+» sits in the middle of the groups
  const half = Math.ceil(tabs.length / 2);

  // A group opens its first section; the others are on the strip under the top bar
  const openGroup = (group) => {
    tap();
    setSheet(null);
    const first = group.items[0].value;
    if (first !== activeTab) onSelect?.(first);
  };
  const open = (path) => {
    tap();
    setSheet(null);
    navigate(appPath(path));
  };
  const navButton = (tab) => (
    <NavButton key={tab.value} tab={tab} active={activeGroup === tab.group} badge={smsGroup === tab.group ? pendingSms : 0} onClick={() => openGroup(tab.group)} />
  );

  const quickAdd = [
    has('expenses') && { key: 'expense', label: t('هزینه'), hint: t('خرید، قبض، رفت‌وآمد…'), Icon: HandCoins, tone: 'rose', path: '/expenses?add=expense' },
    has('incomes') && { key: 'income', label: t('درآمد'), hint: t('حقوق، فروش، سود…'), Icon: Wallet, tone: 'green', path: '/incomes?add=income' },
    has('portfolio') && { key: 'holding', label: t('پورتفو'), hint: t('طلا، سکه، ارز…'), Icon: Briefcase, tone: 'amber', path: '/portfolio?add=holding' },
  ].filter(Boolean);

  return (
    <>
      <nav className="app-bottom-nav" aria-label={t('بخش‌های اصلی')}>
        {tabs.slice(0, half).map(navButton)}
        <div className="app-bottom-nav-center">
          <button
            type="button"
            className={`app-fab ${sheet === 'add' ? 'is-open' : ''} ${assistant.state?.stage === 'recording' ? 'is-listening' : ''} ${assistant.hinting && sheet !== 'add' ? 'is-hinting' : ''}`}
            {...assistant.fabProps}
            onClick={() => {
              if (assistant.takeClick()) return; // the end of a hold to talk, not a tap
              impact();
              if (sheet !== 'add' && assistant.helpFirst()) return; // the first tap: what the voice AI can do
              setSheet((s) => (s === 'add' ? null : 'add'));
            }}
            aria-label={t('ثبت سریع')}
            aria-expanded={sheet === 'add'}
          >
            <Plus size={26} strokeWidth={2.4} />
          </button>
        </div>
        {tabs.slice(half).map(navButton)}
      </nav>

      <AiAssistantOverlay assistant={assistant} />
      <AiHelpModal open={assistant.helpOpen} onClose={assistant.closeHelp} />

      <AppSheet open={sheet === 'add'} onClose={closeSheet} title={t('ثبت سریع')}>
        <div className="app-quick-add">
          {quickAdd.map((q) => (
            <button key={q.key} type="button" className={`app-quick-add-item tone-${q.tone}`} onClick={() => open(q.path)}>
              <span className="app-quick-add-icon"><q.Icon size={22} /></span>
              <strong>{q.label}</strong>
              <small>{q.hint}</small>
            </button>
          ))}
        </div>
        {assistant.enabled && (
          <button type="button" className="app-sheet-row" onClick={() => { closeSheet(); assistant.openHelp(); }}>
            <Mic size={20} />
            <span>{t('دستیار صوتی چه کارهایی می‌کند؟')}</span>
            <ChevronLeft size={18} className="app-sheet-row-chevron" />
          </button>
        )}
        {has('sms') && pendingSms > 0 && (
          <button type="button" className="app-sheet-row is-highlight" onClick={() => open('/sms')}>
            <MessageSquareText size={20} />
            <span>{t('{n} پیامک بانکی منتظر ثبت', { n: faNum(pendingSms) })}</span>
            <ChevronLeft size={18} className="app-sheet-row-chevron" />
          </button>
        )}
      </AppSheet>

    </>
  );
}

/** A group's sections as rows (each part of the account menu) */
function SectionRows({ items, activeTab, pendingSms, onSelect }) {
  return items.map((item) => (
    <button
      key={item.value}
      type="button"
      className={`app-sheet-row ${item.value === activeTab ? 'is-highlight' : ''}`}
      aria-current={item.value === activeTab ? 'page' : undefined}
      onClick={() => onSelect(item.value)}
    >
      {item.icon}
      <span>{item.label}</span>
      {item.value === 'sms' && pendingSms > 0 && <span className="app-badge">{faNum(pendingSms)}</span>}
      <ChevronLeft size={18} className="app-sheet-row-chevron" aria-hidden="true" />
    </button>
  ));
}

function NavButton({ tab, active, onClick, badge = 0 }) {
  const { Icon } = tab;
  return (
    <button
      type="button"
      className={`app-bottom-nav-item ${active ? 'is-active' : ''}`}
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
    >
      <span className="app-bottom-nav-icon">
        <Icon size={22} strokeWidth={active ? 2.4 : 2} />
        {badge > 0 && <span className="app-badge is-dot" aria-label={t('{n} مورد جدید', { n: faNum(badge) })} />}
      </span>
      <span className="app-bottom-nav-label">{tab.label}</span>
    </button>
  );
}
