/**
 * navGroups.js — The app's sections gathered into a few groups
 *
 *   خانه · بازار · پول روزانه · سرمایه و اهداف · تعهدات · گزارش‌ها      ·  ابزارها  (+ حساب کاربری: a menu)
 *
 * One table for every navigation surface: the website's group tabs with their dropdowns (GroupTabs), the
 * account menu under the avatar (Header), and the app frame's bottom bar, section strip and account
 * menu (AppShell). A section keeps its own URL (/expenses, /loans, ...); its group is looked up from
 * its tab. The sections a user has come from the page's `navItems`, so a group with none of them
 * is not shown. A group always opens a page: its first section, the others one tap away (a dropdown
 * on the website, a strip of the group's sections under the top bar in the app frame).
 */

import { Home, TrendingUp, Wallet, Briefcase, CalendarClock, ChartColumn, Calculator, UserRound } from 'lucide-react';
import { msg } from '../../utils/i18n.js';

/**
 * The groups, in order; `tabs` are MainPage's tab values ('market' is the home dashboard)
 * `short` is the label on the bottom bar; `menu` groups (the account) are not a tab of their own:
 * the avatar's menu on the website, a part of «بیشتر» in the app frame.
 */
export const NAV_GROUPS = [
  { key: 'home', label: msg('خانه'), Icon: Home, tabs: ['market'] },
  { key: 'market', label: msg('بازار'), Icon: TrendingUp, tabs: ['rates', 'explore', 'news'] },
  { key: 'money', label: msg('پول روزانه'), short: msg('پول'), Icon: Wallet, tabs: ['cashflow', 'expenses', 'incomes', 'accounts', 'projects', 'sms'] },
  { key: 'wealth', label: msg('سرمایه و اهداف'), short: msg('دارایی‌ها'), Icon: Briefcase, tabs: ['portfolio', 'goals'] },
  { key: 'plans', label: msg('تعهدات'), Icon: CalendarClock, tabs: ['dues', 'loans', 'cheques', 'subscriptions'] },
  { key: 'reports', label: msg('گزارش‌ها'), Icon: ChartColumn, tabs: ['reports'] },
  { key: 'tools', label: msg('ابزارها'), Icon: Calculator, tabs: ['tools'] },
  { key: 'account', label: msg('حساب کاربری'), Icon: UserRound, tabs: ['settings', 'app-settings', 'pro', 'admin'], menu: true },
];

/** The groups on the app frame's bottom bar, in order (the next ones fill in for a group the user
 * does not have); the others open from the account menu in the top bar */
export const BOTTOM_NAV_GROUPS = ['home', 'money', 'market', 'wealth'];

/** How many groups the bottom bar holds, around its central «+» */
export const BOTTOM_NAV_SIZE = 4;

/**
 * The groups that have at least one of the user's sections, each with its `items` (the
 * `navItems` entries, in the group's order); a section in no group is left out
 * @param {Array<{ value: string, label: string, icon?: any }>} navItems
 * @returns {Array<typeof NAV_GROUPS[number] & { items: typeof navItems }>}
 */
export function buildNavGroups(navItems = []) {
  const byValue = new Map(navItems.map((item) => [item.value, item]));
  return NAV_GROUPS
    .map((group) => ({ ...group, items: group.tabs.map((tab) => byValue.get(tab)).filter(Boolean) }))
    .filter((group) => group.items.length > 0);
}

/**
 * The group a tab belongs to
 * @param {ReturnType<typeof buildNavGroups>} groups
 * @param {string} tab
 */
export function groupOfTab(groups, tab) {
  return groups.find((group) => group.tabs.includes(tab)) || null;
}

/**
 * The groups on the app frame's bottom bar: the preferred ones the user has, then the next ones
 * @param {ReturnType<typeof buildNavGroups>} groups
 */
export function bottomNavGroups(groups) {
  const tabs = groups.filter((g) => !g.menu);
  const preferred = BOTTOM_NAV_GROUPS.map((key) => tabs.find((g) => g.key === key)).filter(Boolean);
  return [...preferred, ...tabs.filter((g) => !preferred.includes(g))].slice(0, BOTTOM_NAV_SIZE);
}
