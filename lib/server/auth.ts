import 'server-only';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Query } from './db';

const derive = promisify(scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;
export const COOKIE = 'khata_session';
export const DAYS = 90;
export const secret = (bytes = 32) => randomBytes(bytes).toString('base64url');
/** Keys and session tokens are stored only as hashes, so a leaked database cannot sign anyone in. */
export const hash = (s: string) => createHash('sha256').update(s).digest('hex');

export async function hashPassword(p: string) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(p, salt, 64)).toString('hex')}`;
}
export async function checkPassword(p: string, stored: string) {
  const [salt, want] = stored.split(':').map((x) => Buffer.from(x, 'hex'));
  return timingSafeEqual(await derive(p, salt, 64), want);
}
const DUMMY = `${'00'.repeat(16)}:${'00'.repeat(64)}`;
export const wasteTime = (p: string) => checkPassword(p, DUMMY);

export async function startSession(q: Query, memberId: string) {
  const token = secret();
  await q('delete from sessions where expires_at < now()');
  await q(`insert into sessions values ($1, $2, now() + interval '${DAYS} days')`, [hash(token), memberId]);
  return token;
}

/** At most 8 tries in 15 minutes for one address or one connection. */
export async function tooMany(q: Query, keys: string[]) {
  await q("delete from attempts where at < now() - interval '15 minutes'");
  for (const k of keys) {
    const [{ n }] = await q<{ n: number }>('select count(*)::int as n from attempts where key = $1', [k]);
    if (n >= 8) return true;
  }
  for (const k of keys) await q('insert into attempts (key) values ($1)', [k]);
  return false;
}
