export function paymentDetail(value: unknown, limit: number) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > limit || /[\p{Cc}\p{Bidi_Control}]/u.test(value)) return null;
  return value.trim();
}
