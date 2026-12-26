import { emptySender, isSenderLogo, senderLimits, type SenderProfile } from './sender-profile';

const maxBodyBytes = 128 * 1024;
const invalidData = 'Format data profil bisnis tidak valid.';

export class BusinessProfileInputError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function readBusinessProfile(request: Request): Promise<SenderProfile> {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json' || !request.body) {
    throw new BusinessProfileInputError(invalidData);
  }
  const tooLarge = () => new BusinessProfileInputError('Data profil bisnis terlalu besar.', 413);
  if (Number(request.headers.get('content-length')) > maxBodyBytes) throw tooLarge();
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let count = 0;
  let content = '';
  let input: unknown;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      count += value.byteLength;
      if (count > maxBodyBytes) throw tooLarge();
      content += decoder.decode(value, { stream: true });
    }
    input = JSON.parse(content + decoder.decode());
  } catch (error) {
    void reader.cancel().catch(() => {});
    if (error instanceof BusinessProfileInputError) throw error;
    throw new BusinessProfileInputError(invalidData);
  } finally { reader.releaseLock(); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new BusinessProfileInputError(invalidData);
  const data = input as Record<string, unknown>;
  if (Object.keys(data).length !== Object.keys(emptySender).length) throw new BusinessProfileInputError(invalidData);
  const profile = { ...emptySender };
  for (const key of Object.keys(senderLimits) as (keyof typeof senderLimits)[]) {
    const text = data[key];
    if (typeof text !== 'string' || text.trim().length > senderLimits[key] || /[\uD800-\uDFFF]/u.test(text) || text.includes('\0')) {
      throw new BusinessProfileInputError(`Isian profil bisnis tidak valid (maksimal ${senderLimits[key]} karakter).`);
    }
    profile[key] = text.trim();
  }
  if (data.sender_logo !== '' && !isSenderLogo(data.sender_logo)) throw new BusinessProfileInputError('Logo pengirim tidak valid. Pilih ulang gambar logo.');
  profile.sender_logo = data.sender_logo;
  return profile;
}
