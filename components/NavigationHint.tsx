'use client';

import { useLinkStatus } from 'next/link';

export default function NavigationHint() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span className="navigation-pending" aria-hidden="true" />
  ) : null;
}
