export const BACKUP_FORMAT = 'invoice-pro-backup';
export const BACKUP_VERSION = 3;
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;
export const MAX_PUBLIC_BACKUP_BYTES = 4 * 1024 * 1024;
export const backupByteLimit = (hosted: boolean) => hosted ? MAX_PUBLIC_BACKUP_BYTES : MAX_BACKUP_BYTES;
