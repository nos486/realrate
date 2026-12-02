/**
 * dueTimeline.js — What is owed and when, across loans, cheques and subscriptions, as one list in
 * the order of its days («سررسیدها»)
 *
 * Pure: the events of the calendar (features/dashboard/calendarEvents.js, the one place that
 * knows what is dated) in, the open ones out, gathered by how near they are: behind, this week,
 * the next 30 days, later. Finished ones (a paid installment, a closed cheque) are left out.
 */

import { calendarEvents } from '../dashboard/calendarEvents.js';
import { toneOf } from '../dashboard/eventLabels.js';

const DAY_MS = 86_400_000;
const addDays = (iso, n) => new Date(Date.parse(iso) + n * DAY_MS).toISOString().slice(0, 10);

/** How far behind and ahead the page looks (days) */
export const DUE_WINDOW = { behind: 365, ahead: 90 };

/** The groups, in order: `until` is the last day of the group, counted from today */
export const DUE_GROUPS = [
  { key: 'overdue', until: -1 },
  { key: 'week', until: 7 },
  { key: 'month', until: 30 },
  { key: 'later', until: DUE_WINDOW.ahead },
];

/**
 * @param {{ loans?: object[], cheques?: object[], subscriptions?: object[], today: string }} input
 * @returns {{ groups: Array<{ key: string, events: object[] }>, count: number,
 *   totals: { out: Record<string, number>, in: Record<string, number> } }} groups: the non-empty
 *   ones, each event with its `day` and `daysLeft` (negative when behind); totals: what is behind
 *   or due within 30 days, per currency — `out` paid by the user, `in` coming to them
 */
export function dueTimeline({ loans = [], cheques = [], subscriptions = [], today }) {
  const byDay = calendarEvents({ loans, cheques, subscriptions, today, from: addDays(today, -DUE_WINDOW.behind), to: addDays(today, DUE_WINDOW.ahead) });
  const events = [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .flatMap(([day, list]) => list.filter((e) => e.state !== 'done').map((e) => ({
      ...e, day, daysLeft: Math.round((Date.parse(day) - Date.parse(today)) / DAY_MS),
    })));
  const groups = DUE_GROUPS.map((group, i) => {
    const after = i === 0 ? -Infinity : DUE_GROUPS[i - 1].until;
    return { key: group.key, events: events.filter((e) => e.daysLeft > after && e.daysLeft <= group.until) };
  }).filter((group) => group.events.length > 0);
  const totals = { out: {}, in: {} };
  for (const event of events) {
    if (event.amount === null || event.daysLeft > 30) continue;
    const side = toneOf(event) === 'in' ? totals.in : totals.out;
    side[event.currency] = (side[event.currency] || 0) + event.amount;
  }
  return { groups, count: events.length, totals };
}
