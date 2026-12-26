export const MAX_HISTORY_REASON = 250;

export function auditReason(value: unknown) {
  if (typeof value !== 'string') return null;
  const reason = value.trim();
  return reason && reason.length <= MAX_HISTORY_REASON ? reason : null;
}

export function isAuditTime(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}
