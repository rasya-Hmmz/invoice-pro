'use client';

import { useEffect, useRef } from 'react';
import { confirmationEmailKey, readConfirmationEmail } from '@/lib/auth-email-handoff';

export default function ConfirmationEmail() {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    try {
      const cached = sessionStorage.getItem(confirmationEmailKey);
      sessionStorage.removeItem(confirmationEmailKey);
      const email = readConfirmationEmail(cached, Date.now());
      if (email && field.current && !field.current.value) field.current.value = email;
    } catch { /* Manual entry still works. */ }
  }, []);
  return <label>Email<input ref={field} name="email" type="email" autoComplete="email" maxLength={254} required /></label>;
}
