import { browserWorkspace } from './browser-workspace';
import { expectedWorkspaceHeader } from './workspace-headers';

const sessionInterval = 30_000;
const sessionTimeout = 10_000;

export function watchWorkspaceSession(id: string, onStale: () => void) {
  if (id === 'local') return;

  let stopped = false;
  let active: AbortController | undefined;
  let timeout: number | undefined;

  const finish = () => {
    window.clearTimeout(timeout);
    timeout = undefined;
    const previous = active;
    active = undefined;
    return previous;
  };
  const cancel = () => finish()?.abort();
  const lock = () => {
    stopped = true;
    cancel();
    onStale();
  };
  const checkCookie = () => {
    if (stopped) return false;
    if (!id || browserWorkspace() !== id) {
      lock();
      return false;
    }
    return true;
  };

  const checkSession = async () => {
    if (!checkCookie() || document.visibilityState !== 'visible' || active) return;
    const controller = new AbortController();
    active = controller;
    timeout = window.setTimeout(cancel, sessionTimeout);
    try {
      const response = await fetch('/api/session/check', {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { [expectedWorkspaceHeader]: id },
        redirect: 'error',
        signal: controller.signal,
      });
      if (active !== controller) return;
      // Only an explicit auth denial or scope mismatch should lock the tab.
      if ([401, 403, 409].includes(response.status)) lock();
    } catch {
      // A temporary network failure is retried at the next check.
    } finally {
      if (active === controller) finish();
    }
  };
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) void checkSession();
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') void checkSession();
    else {
      cancel();
      checkCookie();
    }
  };

  const cookieTimer = window.setInterval(checkCookie, 800);
  const sessionTimer = window.setInterval(checkSession, sessionInterval);
  window.addEventListener('focus', checkSession);
  window.addEventListener('pagehide', cancel);
  window.addEventListener('pageshow', onPageShow);
  document.addEventListener('visibilitychange', onVisibilityChange);
  void checkSession();

  return () => {
    stopped = true;
    cancel();
    window.clearInterval(cookieTimer);
    window.clearInterval(sessionTimer);
    window.removeEventListener('focus', checkSession);
    window.removeEventListener('pagehide', cancel);
    window.removeEventListener('pageshow', onPageShow);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}
