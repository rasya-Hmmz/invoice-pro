export const LIST_VIEW_KEY = 'invoice-pro:list-view:v1';
export type InvoiceListView = {
  query: string;
  status: string;
  anchor: { id: number; top: number } | null;
};
export const emptyListView: InvoiceListView = { query: '', status: '', anchor: null };
const statuses = new Set(['draft', 'sent', 'paid', 'canceled', 'archived', 'overdue', 'partial']);

export const dueFilters = [
  ['due_now', 'Lewat jatuh tempo'],
  ['due_today', 'Jatuh tempo hari ini'],
  ['due_week', 'Jatuh tempo 7 hari ke depan'],
] as const;
export const agingFilters = [
  ['aging_current', 'Belum lewat jatuh tempo'],
  ['aging_1_30', 'Terlambat 1–30 hari'],
  ['aging_31_60', 'Terlambat 31–60 hari'],
  ['aging_61_90', 'Terlambat 61–90 hari'],
  ['aging_91_plus', 'Terlambat 91+ hari'],
  ['aging_undated', 'Tanggal jatuh tempo tidak valid'],
] as const;

export const collectionFilters = [...dueFilters, ...agingFilters];
export type CollectionFilter = typeof collectionFilters[number][0];

export function isCollectionFilter(status: string): status is CollectionFilter {
  return collectionFilters.some(([key]) => key === status);
}

export function orderList<T extends { due_date: string }>(rows: T[], status: string) {
  return status === 'overdue' || isCollectionFilter(status) ? rows.toSorted((a, b) => a.due_date.localeCompare(b.due_date)) : rows;
}

export function readListView(raw: string | null): InvoiceListView {
  try {
    const saved = raw ? JSON.parse(raw) as Partial<InvoiceListView> | null : null;
    if (!saved || typeof saved !== 'object') return emptyListView;
    const anchor = saved.anchor;
    return {
      query: typeof saved.query === 'string' ? saved.query.slice(0, 160) : '',
      status: typeof saved.status === 'string' && (statuses.has(saved.status) || isCollectionFilter(saved.status)) ? saved.status : '',
      anchor: anchor && Number.isSafeInteger(anchor.id) && anchor.id > 0 && Number.isFinite(anchor.top)
        ? { id: anchor.id, top: anchor.top } : null,
    };
  } catch { return emptyListView; }
}

export function returnScrollTop(scrollY: number, currentTop: number, rememberedTop: number, stickyHeader: number) {
  return Math.max(0, scrollY + currentTop - Math.max(rememberedTop, stickyHeader));
}