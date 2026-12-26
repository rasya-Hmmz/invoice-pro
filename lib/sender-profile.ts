export const logoPrefix = 'data:image/png;base64,';
export const logoEdge = 360;
export const logoMaxBytes = 80 * 1024;
export const senderLimits = { sender_name: 160, sender_address: 600, sender_contact: 240, payment_info: 1000 } as const;
export type SenderProfile = Record<keyof typeof senderLimits | 'sender_logo', string>;
export const emptySender: SenderProfile = { sender_name: '', sender_address: '', sender_contact: '', payment_info: '', sender_logo: '' };

export function isSenderLogo(value: unknown): value is string {
  if (typeof value !== 'string' || !value.startsWith(logoPrefix)) return false;
  const encoded = value.slice(logoPrefix.length);
  if (encoded.length > Math.ceil(logoMaxBytes / 3) * 4 || encoded.length % 4 || !/^[a-z0-9+/]+={0,2}$/i.test(encoded)) return false;
  const bytes = atob(encoded);
  if (bytes.length < 57 || bytes.length > logoMaxBytes || !bytes.startsWith('\x89PNG\r\n\x1a\n')) return false;
  const word = (i: number) => bytes.charCodeAt(i) * 16777216 + bytes.charCodeAt(i + 1) * 65536 + bytes.charCodeAt(i + 2) * 256 + bytes.charCodeAt(i + 3);
  if (word(8) !== 13 || bytes.slice(12, 16) !== 'IHDR' || !word(16) || !word(20) || word(16) > logoEdge || word(20) > logoEdge) return false;
  let hasImage = false;
  for (let i = 33; i + 12 <= bytes.length;) {
    const size = word(i), end = i + 12 + size, kind = bytes.slice(i + 4, i + 8);
    if (end > bytes.length) return false;
    if (kind === 'IDAT' && size) hasImage = true;
    if (kind === 'IEND') return hasImage && size === 0 && end === bytes.length;
    i = end;
  }
  return false;
}

export function getSender(value: unknown): SenderProfile {
  if (!value || typeof value !== 'object') return { ...emptySender };
  const data = value as Record<string, unknown>;
  const result = { ...emptySender, sender_logo: isSenderLogo(data.sender_logo) ? data.sender_logo : '' };
  for (const key of Object.keys(senderLimits) as (keyof typeof senderLimits)[]) {
    const text = data[key];
    if (typeof text === 'string') result[key] = text.trim().slice(0, senderLimits[key]);
  }
  return result;
}
