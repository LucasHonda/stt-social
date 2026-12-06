import fs from 'node:fs';
import path from 'node:path';
import { EngineError } from './contracts';

export function safeRelative(value: unknown): string {
  if (typeof value !== 'string' || !value || value.startsWith('/') || /[\\\x00-\x1f]/.test(value) || value.split('/').some(p => !p || p==='.' || p==='..'))
    throw new EngineError('INVALID_PATH','Expected a safe relative path');
  return value;
}
export function mediaPath(value: string, root = process.env.CACHE_ROOT || '/data/apps/stt-social/cache'): string {
  const base=path.resolve(root), target=path.resolve(value);
  if (!target.startsWith(base+path.sep)) throw new EngineError('INVALID_PATH','Path outside authorized cache');
  let current=target;
  for (;;) {
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) throw new EngineError('INVALID_PATH','Symlinks are not permitted');
    if (current===base) break;
    current=path.dirname(current);
  }
  return target;
}
