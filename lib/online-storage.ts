import { betaDataDir } from './beta-db';
import { mode } from './beta-config';
import { postgresUrl } from './postgres-workspace';

export function onlineStorageReady() { return mode() === 'public' ? Boolean(postgresUrl()) : mode() === 'beta' && Boolean(betaDataDir()); }
