import 'server-only';
import { Pool } from 'pg';
import { DEFAULT_ACCOUNTS, DEFAULT_CATEGORIES } from '../categories';

export type Query = <R = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<R[]>;
interface Db { query: Query; tx<T>(fn: (q: Query) => Promise<T>): Promise<T> }

const SCHEMA = `
create table if not exists members (id text primary key, name text not null, email text not null unique, password text not null, ingest_key text unique);
create table if not exists sessions (token text primary key, member_id text not null references members(id), expires_at timestamptz not null);
create table if not exists phones (key text primary key, member_id text not null references members(id), added timestamptz not null default now());
create table if not exists mail_keys (key text primary key, member_id text not null references members(id), added timestamptz not null default now());
create table if not exists invites (code text primary key, expires_at timestamptz not null);
create table if not exists attempts (key text not null, at timestamptz not null default now());
create index if not exists attempts_key on attempts (key, at);
create table if not exists accounts (id text primary key, data jsonb not null);
create table if not exists categories (id text primary key, position serial, data jsonb not null);
create table if not exists txns (id text primary key, data jsonb not null);
create table if not exists messages (id text primary key, member_id text not null, external_id text not null, data jsonb not null, unique (member_id, external_id));
create table if not exists investments (id text primary key, data jsonb not null);
create table if not exists meta (id int primary key check (id = 1), version bigint not null);
insert into meta values (1, 1) on conflict do nothing;
`;

async function open(): Promise<Db> {
  let db: Db;
  if (process.env.DATABASE_URL) {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3, connectionTimeoutMillis: 10_000, query_timeout: 20_000 });
    pool.on('error', (e) => console.error(e.message)); // a connection the database closed while idle; the next query opens another
    const run = (c: { query: (s: string, p?: unknown[]) => Promise<{ rows: unknown[] }> }): Query => async (s, p) => (await c.query(s, p)).rows as never;
    db = {
      query: run(pool),
      async tx(fn) {
        const c = await pool.connect();
        try {
          await c.query('begin');
          const out = await fn(run(c));
          await c.query('commit');
          return out;
        } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
      },
    };
    // One transaction, so the lock ends with it even when this fails. Two servers starting together take turns.
    await pool.query(`begin; select pg_advisory_xact_lock(8); ${SCHEMA} commit;`);
  } else {
    if (process.env.VERCEL) throw new Error('DATABASE_URL is not set');
    // On a developer's machine: a real Postgres in a local folder, nothing to install.
    const { PGlite } = await import('@electric-sql/pglite');
    const lite = await PGlite.create(process.env.PGLITE_DIR ?? '.data');
    await lite.exec(SCHEMA);
    db = { query: async (s, p) => (await lite.query(s, p)).rows as never, tx: (fn) => lite.transaction((t) => fn(async (s, p) => (await t.query(s, p)).rows as never)) as never };
  }
  for (const c of DEFAULT_CATEGORIES) await db.query('insert into categories (id, data) values ($1, $2) on conflict do nothing', [c.id, JSON.stringify(c)]);
  for (const a of DEFAULT_ACCOUNTS) await db.query('insert into accounts values ($1, $2) on conflict do nothing', [a.id, JSON.stringify(a)]);
  return db;
}

const g = globalThis as { __db?: Promise<Db> };
export const database = () => (g.__db ??= open().catch((e) => { g.__db = undefined; throw e; }));
