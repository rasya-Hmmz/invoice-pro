import { isCalendarDate } from './invoice-calendar';

export const recurrenceLabels = { weekly: 'Mingguan', monthly: 'Bulanan' } as const;
export type Frequency = keyof typeof recurrenceLabels;
export type RecurringSchedule = {
  source_id: number;
  client_name: string;
  source_number: string;
  frequency: Frequency;
  first_date: string;
  next_date: string;
  paused: number;
  last_invoice_id: number | null;
};

export const recurringDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export function canGenerateDraft(schedule: RecurringSchedule, today: string) {
  return !schedule.paused && isCalendarDate(schedule.next_date) && schedule.next_date <= today;
}

export function addCalendarDays(value: string, days: number) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  const next = date.toISOString().split('T')[0];
  return isCalendarDate(next) ? next : '';
}

export function nextRecurringDate(frequency: Frequency, firstDate: string, occurrence: string) {
  if (frequency === 'weekly') return addCalendarDays(occurrence, 7);
  const month = new Date(`${occurrence.slice(0, 7)}-01T00:00:00Z`);
  month.setUTCMonth(month.getUTCMonth() + 2, 0);
  const day = String(Math.min(Number(firstDate.slice(-2)), month.getUTCDate())).padStart(2, '0');
  const next = `${month.toISOString().split('T')[0].slice(0, -2)}${day}`;
  return isCalendarDate(next) ? next : '';
}
