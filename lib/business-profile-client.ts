import { emptySender, getSender, type SenderProfile } from './sender-profile';

const endpoint = '/api/business-profile';

async function profileResponse(response: Response): Promise<SenderProfile | null> {
  const body = await response.json();
  if (!response.ok) throw new Error(typeof body?.error === 'string' ? body.error : 'Profil bisnis tidak tersedia.');
  if (body?.profile === null) return null;
  if (!body?.profile || !Object.keys(emptySender).every(key => typeof body.profile[key] === 'string')) throw new Error('Profil bisnis tidak valid.');
  return getSender(body.profile);
}

export async function loadAccountProfile(request: typeof fetch, signal?: AbortSignal) {
  return profileResponse(await request(endpoint, { cache: 'no-store', signal }));
}

export async function saveAccountProfile(request: typeof fetch, profile: SenderProfile) {
  const saved = await profileResponse(await request(endpoint, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(profile),
  }));
  if (!saved) throw new Error('Profil bisnis belum tersimpan.');
  return saved;
}
