import { calendarDaysBetween, isCalendarDate } from './invoice-calendar';
import { toMinor } from './payment-amount';

import { collectionFilters, type CollectionFilter } from './invoice-list-view';

type Collectible = { status: string; due_date: string; total: number; balance_due?: number };

function openMinor(invoice: Collectible) {
  const balance = invoice.balance_due ?? invoice.total;
  return invoice.status === 'sent' && Number.isFinite(balance) ? toMinor(balance) : 0;
}

export function collectionGroup(invoice: Collectible, today: string): CollectionFilter | null {
  if (!isCalendarDate(today) || openMinor(invoice) <= 0) return null;
  if (!isCalendarDate(invoice.due_date)) return 'aging_undated';
  const overdue = calendarDaysBetween(invoice.due_date, today);
  if (overdue === 0) return 'due_today';
  if (overdue >= -7 && overdue < 0) return 'due_week';
  if (overdue < 0) return 'aging_current';
  if (overdue <= 30) return 'aging_1_30';
  if (overdue <= 60) return 'aging_31_60';
  if (overdue <= 90) return 'aging_61_90';
  return 'aging_91_plus';
}

export function matchesCollection(invoice: Collectible, today: string, filter: CollectionFilter) {
  const group = collectionGroup(invoice, today);
  if (filter === 'due_now') return Boolean(group && invoice.due_date < today && group !== 'aging_undated');
  return group === filter || (filter === 'aging_current' && (group === 'due_today' || group === 'due_week'));
}

export function collectionSummary(rows: Collectible[], today: string) {
  const summary = Object.fromEntries(collectionFilters.map(([key]) => [key, { count: 0, minor: 0 }])) as Record<CollectionFilter, { count: number; minor: number }>;
  const add = (key: CollectionFilter, minor: number) => { summary[key].count++; summary[key].minor += minor; };
  for (const row of rows) {
    const group = collectionGroup(row, today);
    if (!group) continue;
    const minor = openMinor(row);
    add(group, minor);
    if (group !== 'aging_undated' && row.due_date < today) add('due_now', minor);
    if (group === 'due_today' || group === 'due_week') add('aging_current', minor);
  }
  return summary;
}
