import { postgresWorkspace } from './postgres-workspace';
import type { SenderProfile } from './sender-profile';

const columns = 'sender_name, sender_address, sender_contact, payment_info, sender_logo';

function workspace() {
  const client = postgresWorkspace();
  if (!client) throw new Error('Business profile requires a verified Postgres workspace');
  return client;
}

export async function findBusinessProfile() {
  const { rows } = await workspace().query<SenderProfile>(`SELECT ${columns} FROM business_profiles
    WHERE owner_id = invoice_data.current_owner()`);
  return rows[0] ?? null;
}

export async function saveBusinessProfile(profile: SenderProfile) {
  const { rows } = await workspace().query<SenderProfile>(`INSERT INTO business_profiles (${columns})
    VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (owner_id) DO UPDATE SET
      sender_name = EXCLUDED.sender_name, sender_address = EXCLUDED.sender_address,
      sender_contact = EXCLUDED.sender_contact, payment_info = EXCLUDED.payment_info, sender_logo = EXCLUDED.sender_logo
    RETURNING ${columns}`, [profile.sender_name, profile.sender_address, profile.sender_contact, profile.payment_info, profile.sender_logo]);
  return rows[0];
}
