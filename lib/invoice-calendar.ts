export function localDate(date: Date) {
  return [String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '0001-01-01') return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

// Calendar-only arithmetic avoids daylight saving and local timezone shifts.
export function calendarDaysBetween(start: string, end: string) {
  return (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000;
}

export function isOverdue(invoice: { status: string; total: number; balance_due?: number; due_date: string }, today: string) {
  return invoice.status === 'sent' && (invoice.balance_due ?? invoice.total) > 0 && Boolean(today) && invoice.due_date < today && isCalendarDate(invoice.due_date);
}
