import { NextResponse } from 'next/server';
import { privateResponse } from '@/lib/beta-auth';
import { mode } from '@/lib/beta-config';
import { readBusinessProfile, BusinessProfileInputError } from '@/lib/business-profile-input';
import { findBusinessProfile, saveBusinessProfile } from '@/lib/business-profile-store';
import { withInvoiceAccess } from '@/lib/invoice-access';

const reply = (data: unknown, status = 200) => privateResponse(NextResponse.json(data, { status }));

async function handle(request: Request) {
  if (mode() !== 'public') return reply({ error: 'Profil akun tidak tersedia di mode ini.' }, 404);
  try {
    const profile = request.method === 'PUT'
      ? await saveBusinessProfile(await readBusinessProfile(request))
      : await findBusinessProfile();
    return reply({ profile });
  } catch (error) {
    if (error instanceof BusinessProfileInputError) return reply({ error: error.message }, error.status);
    console.error('Business profile request failed');
    return reply({ error: 'Profil bisnis belum bisa diproses. Coba lagi.' }, 500);
  }
}

export const GET = withInvoiceAccess(handle);
export const PUT = withInvoiceAccess(handle);
