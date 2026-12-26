import { accountId, workspaceCookie } from './beta-config';

export function browserWorkspace() {
  if (typeof document === 'undefined') return '';
  const value = document.cookie.split(/;\s*/).find(part => part.startsWith(`${workspaceCookie}=`))?.slice(workspaceCookie.length + 1);
  return value && accountId(value) ? value : '';
}

export function browserStorageKey(key: string, workspace: string) {
  if (workspace === 'local') return key;
  if (!accountId(workspace)) throw new Error('Workspace scope required');
  return `${key}:${workspace}`;
}
