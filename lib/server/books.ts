import 'server-only';
import type { Changes } from '../service';
import type { Account, Category, Investment, Message, State, Txn } from '../types';
import { database, type Query } from './db';

const rows = async <T>(q: Query, sql: string) => (await q<{ data: T }>(sql)).map((r) => r.data);

export async function readState(q: Query, me: string): Promise<State> {
  const [{ version }] = await q<{ version: string }>('select version from meta');
  return {
    version: Number(version), me,
    members: await q('select id, name from members order by id'),
    accounts: await rows<Account>(q, 'select data from accounts'),
    categories: await rows<Category>(q, 'select data from categories order by position'),
    txns: await rows<Txn>(q, 'select data from txns'),
    messages: await rows<Message>(q, 'select data from messages'),
    investments: await rows<Investment>(q, 'select data from investments'),
  };
}

export async function save(q: Query, c: Changes) {
  for (const id of c.dropped) await q('delete from accounts where id = $1', [id]);
  for (const a of c.accounts) await q('insert into accounts values ($1, $2) on conflict (id) do update set data = excluded.data', [a.id, JSON.stringify(a)]);
  for (const t of c.txns) await q('insert into txns values ($1, $2) on conflict (id) do update set data = excluded.data', [t.id, JSON.stringify(t)]);
  for (const m of c.messages) await q('insert into messages values ($1, $2, $3, $4) on conflict (id) do update set data = excluded.data', [m.id, m.memberId, m.externalId, JSON.stringify(m)]);
  for (const i of c.investments) await q('insert into investments values ($1, $2) on conflict (id) do update set data = excluded.data', [i.id, JSON.stringify(i)]);
}

/** One change at a time: two phones or two importers can never both miss the other's entry. */
export async function change<T>(me: string, fn: (s: State, q: Query) => Promise<T>): Promise<T> {
  return (await database()).tx(async (q) => {
    await q('update meta set version = version + 1'); // also takes the row lock
    return fn(await readState(q, me), q);
  });
}
