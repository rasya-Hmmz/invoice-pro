'use client';

import { useEffect, useState } from 'react';
import { useInvoiceWorkspace } from '@/components/WorkspaceBoundary';
import { catalogApiPath, type CatalogItem } from '@/lib/item-catalog';

type CatalogState = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; items: CatalogItem[] };

export function useItemCatalog() {
  const { request } = useInvoiceWorkspace();
  const [catalog, setCatalog] = useState<CatalogState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    request(catalogApiPath, { signal: controller.signal, cache: 'no-store' }).then(async response => {
      if (!response.ok) throw new Error('Catalog unavailable');
      const items = await response.json() as CatalogItem[];
      if (!controller.signal.aborted) setCatalog({ kind: 'ready', items });
    }).catch(() => { if (!controller.signal.aborted) setCatalog({ kind: 'error' }); });
    return () => controller.abort();
  }, [request, attempt]);

  function reload() {
    setCatalog({ kind: 'loading' });
    setAttempt(value => value + 1);
  }

  return { catalog, reload };
}
