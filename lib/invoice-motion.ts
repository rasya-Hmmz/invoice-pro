export function previewScrollBehavior(matchMedia?: (query: string) => { matches: boolean }): ScrollBehavior {
  return matchMedia?.('(prefers-reduced-motion: no-preference)').matches ? 'smooth' : 'instant';
}
