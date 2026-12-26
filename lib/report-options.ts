export const reportLabels = { issued: 'Invoice terbit', paid: 'Pembayaran masuk' } as const;
export type ReportKind = keyof typeof reportLabels;

export function isReportKind(value: unknown): value is ReportKind {
  return value === 'issued' || value === 'paid';
}

export function isReportMonth(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(value) && value.slice(0, 4) !== '0000';
}

export function reportFilename(kind: ReportKind, month: string) {
  return `rekap-${kind === 'issued' ? 'invoice-terbit' : 'pembayaran-masuk'}-${month}.csv`;
}
