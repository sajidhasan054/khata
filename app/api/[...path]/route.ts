import { randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { validDate } from '@/lib/dates';
import { COOKIE, DAYS, checkPassword, hash, hashPassword, secret, startSession, tooMany, wasteTime } from '@/lib/server/auth';
import { change, readState, save } from '@/lib/server/books';
import { database } from '@/lib/server/db';
import { pdfLines } from '@/lib/server/pdf';
import { walletIn } from '@/lib/parse';
import { KIND_NAME, type InvestmentEdit } from '@/lib/invest';
import { isInvesting } from '@/lib/senders';
import { addAccount, addEntry, addInvest, applyChanges, edit, editAccount, editInvest, ingest, READER, resolve, type Edit } from '@/lib/service';
import { addStatement, readStatement, type StatementRow } from '@/lib/statement';
import { dhaka } from '@/lib/dates';
import { widget } from '@/lib/widget';
import type { IncomingMessage, InvestmentFacts, InvestmentKind, NewEntry, Resolution, State, TxnType } from '@/lib/types';

export const maxDuration = 60;

class Fail extends Error { constructor(public status: number, message: string) { super(message); } }
type Body = Record<string, unknown>;
type Ctx = RouteContext<'/api/[...path]'>;

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(data, { status, headers: { 'cache-control': 'no-store', ...headers } });
const text = (v: unknown, max: number, what: string, min = 0) => {
  if (typeof v !== 'string' || v.trim().length < min || v.length > max) throw new Fail(400, `Check the ${what}.`);
  return v.trim();
};
const TYPES: TxnType[] = ['expense', 'refund', 'income', 'cash_withdrawal', 'card_payment', 'transfer', 'investment', 'loan_out', 'loan_in'];
const amount = (v: unknown) => {
  if (!Number.isSafeInteger(v) || (v as number) <= 0 || (v as number) > 1e12) throw new Fail(400, 'Enter an amount above zero.');
  return v as number;
};
const date = (v: unknown) => { if (!validDate(v)) throw new Fail(400, 'Check the date.'); return v; };
const type = (v: unknown) => { if (!TYPES.includes(v as TxnType)) throw new Fail(400, 'Check the kind of entry.'); return v as TxnType; };
const link = (v: unknown, list: { id: string }[], what: string) => {
  if (v === null || v === undefined) return null;
  if (!list.some((x) => x.id === v)) throw new Fail(400, `That ${what} no longer exists.`);
  return v as string;
};

/** Checks whichever details of an investment were sent. */
function investment(p: Body, s: State): InvestmentEdit {
  const f: InvestmentEdit = {};
  const maybe = <T,>(v: unknown, check: (v: unknown) => T) => (v === null ? null : check(v));
  const between = (v: unknown, max: number, what: string, whole = false) => {
    if (typeof v !== 'number' || !(v >= 0) || v > max || (whole && !Number.isInteger(v))) throw new Fail(400, `Check the ${what}.`);
    return v;
  };
  if ('kind' in p) { if (!Object.hasOwn(KIND_NAME, String(p.kind))) throw new Fail(400, 'Check the kind.'); f.kind = p.kind as InvestmentKind; }
  if ('name' in p) f.name = text(p.name, 80, 'name', 1);
  if ('memberId' in p) f.memberId = link(p.memberId, s.members, 'person') ?? s.me;
  for (const k of ['amount', 'monthly'] as const) if (k in p) f[k] = maybe(p[k], amount);
  for (const k of ['value', 'hold'] as const) if (k in p) f[k] = maybe(p[k], (v) => between(v, 1e12, 'amounts', true));
  if ('rate' in p) f.rate = maybe(p.rate, (v) => between(v, 200, 'percentage'));
  if ('units' in p) f.units = maybe(p.units, (v) => between(v, 1e10, 'units'));
  if ('rateOver' in p) f.rateOver = p.rateOver === 'total' ? 'total' : 'year';
  if ('months' in p) f.months = maybe(p.months, (v) => between(v, 600, 'number of months', true) || null);
  for (const k of ['start', 'end', 'closed'] as const) if (k in p) f[k] = maybe(p[k], date);
  if ('autoRenew' in p) f.autoRenew = typeof p.autoRenew === 'boolean' ? p.autoRenew : null;
  if ('last4' in p) f.last4 = maybe(p.last4, (v) => { if (!/^\d{3,4}$/.test(String(v))) throw new Fail(400, 'Enter the last 3 or 4 digits of the account.'); return String(v); });
  if ('note' in p) f.note = text(p.note, 300, 'note');
  if (typeof p.removed === 'boolean') f.removed = p.removed;
  return f;
}

const onWallet = (w: Body): NonNullable<StatementRow['wallet']> => {
  if (!/^\d{2}:\d{2}$/.test(String(w.time)) || !/^[A-Z0-9]{8,12}$/.test(String(w.ref)) || !Number.isSafeInteger(w.fee) || (w.fee as number) < 0 || (w.fee as number) > 1e8) throw new Fail(400, 'Bad request.');
  return { time: String(w.time), ref: String(w.ref), how: text(w.how, 40, 'kind of payment'), fee: w.fee as number };
};

const cookie = (value: string, seconds: number) => ({
  'set-cookie': `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${process.env.NODE_ENV === 'production' && !process.env.ALLOW_HTTP ? '; Secure' : ''}`,
});

async function member(req: NextRequest) {
  const token = req.cookies.get(COOKIE)?.value;
  if (!token) return null;
  const { query } = await database();
  return (await query<{ member_id: string }>('select member_id from sessions where token = $1 and expires_at > now()', [hash(token)]))[0]?.member_id ?? null;
}
const mustBeIn = async (req: NextRequest) => { const m = await member(req); if (!m) throw new Fail(401, 'Sign in first.'); return m; };
const members = async () => (await (await database()).query<{ n: number }>('select count(*)::int as n from members'))[0].n;
const ip = (req: NextRequest) => `ip:${req.headers.get('x-real-ip') ?? 'local'}`;

const handle = (fn: (req: NextRequest, path: string) => Promise<Response>) => async (req: NextRequest, ctx: Ctx) => {
  try {
    return await fn(req, (await ctx.params).path.join('/'));
  } catch (e) {
    if (e instanceof Fail) return json({ error: e.message }, e.status);
    console.error(e instanceof Error ? e.message : 'error'); // never the request: it holds private data
    return json({ error: 'Something went wrong on the server. Try again.' }, 500);
  }
};

export const GET = handle(async (req, path) => {
  if (path === 'status') return json({ needsSetup: (await members()) === 0, signedIn: !!(await member(req)) });
  if (path === 'state') {
    const me = await mustBeIn(req);
    const { query } = await database();
    const [{ version }] = await query<{ version: string }>('select version from meta');
    if (Number(version) === Number(req.nextUrl.searchParams.get('since'))) return json({ state: null });
    return json({ state: await readState(query, me) });
  }
  if (path === 'widget') return json(widget(await readState((await database()).query, await mustBeIn(req)), dhaka().date));
  throw new Fail(404, 'Not found.');
});

/** bKash messages from a phone: many from the Android app, or one from an iPhone automation. Anything else is not kept. */
async function fromPhone(memberId: string, body: Body, now: string) {
  const all = Array.isArray(body.messages) ? (body.messages as Body[]) : [{ body: body.text }];
  if (all.length > 100) throw new Fail(400, 'Send up to 100 messages at a time.');
  const list = all.map((x): IncomingMessage => {
    const t = String(x?.body ?? '').trim().slice(0, 2000);
    const at = new Date(String(x?.receivedAt ?? now));
    return { source: 'sms', externalId: `paste:${hash(t)}`, sender: 'bKash', subject: '', body: t, receivedAt: Number.isNaN(at.getTime()) ? now : at.toISOString() };
  }).filter((x) => /\bTrxID\b/i.test(x.body)).sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  const { query } = await database();
  const seen = await query<{ external_id: string }>('select external_id from messages where member_id = $1 and external_id = any($2)', [memberId, list.map((x) => x.externalId)]);
  const fresh = list.filter((x) => !seen.some((s) => s.external_id === x.externalId));
  if (fresh.length) await change(memberId, async (s, q) => {
    for (const m of fresh) { const c = ingest(s, m, memberId, randomUUID, now); await save(q, c); s = applyChanges(s, c); }
  });
  return { received: all.length, new: fresh.length };
}

export const POST = handle(async (req, path) => {
  if (Number(req.headers.get('content-length') ?? 0) > 2_000_000) throw new Fail(413, 'That is too large.');
  const body = (await req.json().catch(() => { throw new Fail(400, 'Bad request.'); })) as Body;
  if (!body || typeof body !== 'object') throw new Fail(400, 'Bad request.');
  const now = new Date().toISOString();

  // The importer has no browser and signs in with its own key.
  if (path === 'ingest') {
    const key = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
    const { query } = await database();
    const [m] = await query<{ id: string }>('select id from members where ingest_key = $1 union select member_id from mail_keys where key = $1', [hash(key)]);
    if (!m) {
      const [phone] = await query<{ member_id: string }>('select member_id from phones where key = $1', [hash(key)]);
      if (phone) return json(await fromPhone(phone.member_id, body, now));
      throw new Fail(401, 'This script has an old key. In Khata open Setup, press Make a new script once, copy it, and replace everything here with it.');
    }
    if (!Array.isArray(body.messages) || body.messages.length > 100) throw new Fail(400, 'Send up to 100 messages at a time.');
    const files = new Map<string, string>();
    const list = (body.messages as Body[]).map((x): IncomingMessage => {
      const at = new Date(String(x.receivedAt));
      if (Number.isNaN(at.getTime())) throw new Fail(400, 'A message has no date.');
      if (typeof x.file === 'string' && isInvesting(String(x.sender))) files.set(String(x.externalId).trim(), x.file);
      return { source: 'email', externalId: text(x.externalId, 200, 'message id', 1), sender: String(x.sender ?? '').slice(0, 300), subject: String(x.subject ?? '').slice(0, 300), body: String(x.body ?? '').slice(0, 20000), receivedAt: at.toISOString() };
    }).sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
    const seen = await query<{ external_id: string }>(`select external_id from messages where member_id = $1 and external_id = any($2)
      and (data->>'reader')::int >= $3`, [m.id, list.map((x) => x.externalId), READER]);
    const fresh = list.filter((x) => !seen.some((s) => s.external_id === x.externalId));
    for (const x of fresh) {
      const file = files.get(x.externalId);
      // A file that cannot be read is skipped like any other mail. It must not stop the rest.
      if (file) x.statement = await pdfLines(new Uint8Array(Buffer.from(file, 'base64'))).catch(() => '');
    }
    if (fresh.length) {
      await change(m.id, async (s, q) => {
        for (const msg of fresh) {
          const c = ingest(s, msg, m.id, randomUUID, now);
          await save(q, c);
          s = applyChanges(s, c);
        }
      });
    }
    return json({ received: list.length, new: fresh.length });
  }

  // Everything else comes from our own pages only.
  const origin = req.headers.get('origin');
  if (!origin || new URL(origin).host !== req.headers.get('host')) throw new Fail(403, 'Open the app to do this.');

  if (path === 'sign-in') {
    const email = text(body.email, 200, 'email', 3).toLowerCase();
    const password = text(body.password, 200, 'password', 1);
    const { query } = await database();
    if (await tooMany(query, [ip(req), `email:${email}`])) throw new Fail(429, 'Too many tries. Wait 15 minutes.');
    const [m] = await query<{ id: string; password: string }>('select id, password from members where email = $1', [email]);
    if (!(m ? await checkPassword(password, m.password) : (await wasteTime(password), false))) throw new Fail(400, 'That email and password do not match.');
    await query('delete from attempts where key = any($1)', [[ip(req), `email:${email}`]]);
    return json({}, 200, cookie(await startSession(query, m.id), DAYS * 86400));
  }

  if (path === 'join') {
    const name = text(body.name, 40, 'name', 1);
    const email = text(body.email, 200, 'email', 3).toLowerCase();
    if (!email.includes('@')) throw new Fail(400, 'Check the email.');
    if (typeof body.password !== 'string' || body.password.trim().length < 10) throw new Fail(400, 'Use a password of at least 10 characters.');
    const password = await hashPassword(text(body.password, 200, 'password'));
    const code = text(body.code, 200, 'code', 1);
    const db = await database();
    if (await tooMany(db.query, [ip(req)])) throw new Fail(429, 'Too many tries. Wait 15 minutes.');
    const token = await db.tx(async (q) => {
      await q('update meta set version = version + 1');
      const [{ n }] = await q<{ n: number }>('select count(*)::int as n from members');
      if (n === 0) {
        const want = process.env.SETUP_CODE ?? (process.env.NODE_ENV === 'production' ? null : 'setup');
        if (!want || hash(code) !== hash(want)) throw new Fail(400, 'That setup code is not right.');
      } else {
        const used = await q('delete from invites where code = $1 and expires_at > now() returning code', [hash(code)]);
        if (!used.length) throw new Fail(400, 'That invite has expired or was already used. Ask for a new one.');
      }
      if ((await q('select id from members where email = $1', [email])).length) throw new Fail(400, 'That email already has a login.');
      const id = randomUUID();
      await q('insert into members (id, name, email, password) values ($1, $2, $3, $4)', [id, name, email, password]);
      return startSession(q, id);
    });
    return json({}, 200, cookie(token, DAYS * 86400));
  }

  const me = await mustBeIn(req);

  switch (path) {
    case 'add':
      await change(me, async (s, q) => {
        const e: NewEntry = {
          id: text(body.id, 60, 'entry', 8), date: date(body.date), amount: amount(body.amount), type: type(body.type),
          categoryId: link(body.categoryId, s.categories, 'category'), accountId: link(body.accountId, s.accounts, 'account'),
          merchant: text(body.merchant ?? '', 80, 'name'), note: text(body.note ?? '', 300, 'note'),
        };
        await save(q, addEntry(s, e, me, now));
      });
      return json({});
    case 'edit':
      await change(me, async (s, q) => {
        const p = (body.patch ?? {}) as Body;
        const patch: Edit = {};
        if ('date' in p) patch.date = date(p.date);
        if ('amount' in p) patch.amount = amount(p.amount);
        if ('type' in p) patch.type = type(p.type);
        if ('categoryId' in p) patch.categoryId = link(p.categoryId, s.categories, 'category');
        if ('accountId' in p) patch.accountId = link(p.accountId, s.accounts, 'account');
        if ('memberId' in p) patch.memberId = link(p.memberId, s.members, 'person') ?? me;
        if ('merchant' in p) patch.merchant = text(p.merchant, 80, 'name');
        if ('note' in p) patch.note = text(p.note, 300, 'note');
        if ('card' in p) {
          if (p.card !== null && !s.accounts.some((a) => a.kind === 'card' && a.last4 && a.last4 === p.card)) throw new Fail(400, 'That card no longer exists.');
          patch.card = p.card as string | null;
        }
        if (typeof p.removed === 'boolean') patch.removed = p.removed;
        await save(q, edit(s, String(body.id), patch));
      });
      return json({});
    case 'invest':
      await change(me, async (s, q) => {
        if (body.patch) return save(q, editInvest(s, String(body.id), investment(body.patch as Body, s), now));
        const f = investment((body.facts ?? {}) as Body, s);
        if (!f.kind || !f.name) throw new Fail(400, 'Say what kind it is and give it a name.');
        const none: Omit<InvestmentFacts, 'kind' | 'name'> = { memberId: me, amount: null, monthly: null, rate: null, rateOver: 'year', start: null, months: null, end: null, autoRenew: null, value: null, hold: null, last4: null, note: '' };
        const { removed: _, closed: __, ...given } = f;
        await save(q, addInvest(s, text(body.id, 60, 'investment', 8), { ...none, ...given, kind: f.kind, name: f.name }, now));
      });
      return json({});
    case 'resolve':
      if (!['same', 'different', 'transfer', 'ignore'].includes(String(body.answer))) throw new Fail(400, 'Bad request.');
      await change(me, async (s, q) => save(q, resolve(s, String(body.id), body.answer as Resolution)));
      return json({});
    case 'paste': {
      const t = text(body.text, 6000, 'message', 5);
      await change(me, async (s, q) => save(q, ingest(s, { externalId: `paste:${hash(t)}`, source: 'sms', sender: walletIn(t), subject: '', body: t, receivedAt: now }, me, randomUUID, now)));
      return json({});
    }
    case 'statement': {
      // Read only. The person looks at the rows before anything is added. Neither the file nor its password is kept.
      if (typeof body.file !== 'string' || !body.file) throw new Fail(400, 'Choose the statement file.');
      const lines = await pdfLines(new Uint8Array(Buffer.from(body.file, 'base64')), typeof body.password === 'string' ? body.password.slice(0, 100) : undefined).catch((e: Error) => {
        throw new Fail(400, /password/i.test(`${e.name} ${e.message}`) ? (body.password ? 'That password does not open this file.' : 'This file needs its password.') : 'This is not a PDF that can be read.');
      });
      return json({ rows: readStatement(lines, dhaka(now).date) });
    }
    case 'statement-add': {
      if (!Array.isArray(body.rows) || !body.rows.length || body.rows.length > 500) throw new Fail(400, 'There is nothing to add.');
      const rows = (body.rows as Body[]).map((r): StatementRow => ({
        date: date(r.date), merchant: text(r.merchant, 80, 'shop', 1), amount: amount(r.amount), credit: r.credit === true, foreign: r.foreign == null ? null : amount(r.foreign),
        last4: typeof r.last4 === 'string' && /^\d{4}$/.test(r.last4) ? r.last4 : null,
        ...(r.wallet ? { wallet: onWallet(r.wallet as Body) } : {}),
      }));
      await change(me, async (s, q) => {
        const card = link(body.cardId, s.accounts, 'card');
        if (rows.some((r) => !r.last4 && !r.wallet) && !card) throw new Fail(400, 'Choose which card this is for.');
        await save(q, addStatement(s, rows, card, me, randomUUID, now));
      });
      return json({});
    }
    case 'category': {
      const name = text(body.name, 40, 'name', 1);
      const kind = body.kind === 'income' ? 'income' : 'expense';
      await change(me, async (s, q) => {
        if (s.categories.some((c) => c.kind === kind && c.name.toLowerCase() === name.toLowerCase())) throw new Fail(400, 'You already have that category.');
        const id = randomUUID();
        await q('insert into categories (id, data) values ($1, $2)', [id, JSON.stringify({ id, name, kind })]);
      });
      return json({});
    }
    case 'account-add': {
      const id = text(body.id, 60, 'account', 8), name = text(body.name, 40, 'name', 1), kind = body.kind;
      if (kind !== 'bank' && kind !== 'card' && kind !== 'wallet') throw new Fail(400, 'Check the kind of account.');
      await change(me, async (s, q) => {
        if (s.accounts.some((a) => a.id === id)) return; // the phone retried
        if (s.accounts.some((a) => a.name.toLowerCase() === name.toLowerCase())) throw new Fail(400, 'You already have one with that name.');
        await save(q, addAccount(id, name, kind, me));
      });
      return json({});
    }
    case 'account':
      await change(me, async (s, q) => {
        const a = s.accounts.find((x) => x.id === body.id);
        const p = (body.patch ?? {}) as Body;
        if (!a || a.kind === 'cash') throw new Fail(400, 'That account cannot be changed.');
        const kind = p.kind === undefined ? a.kind : p.kind;
        if (kind !== 'bank' && kind !== 'card' && kind !== 'wallet') throw new Fail(400, 'Check the kind of account.');
        const memberId = p.memberId === undefined ? a.memberId : link(p.memberId, s.members, 'person');
        await save(q, editAccount(s, a.id, { kind, memberId, name: p.name === undefined ? a.name : text(p.name, 40, 'name', 1) }));
      });
      return json({});
    case 'gmail-key': {
      const key = secret();
      // The script already running keeps working until it is replaced: only the two keys before this one still count.
      await (await database()).tx(async (q) => {
        await q('insert into mail_keys (key, member_id) select ingest_key, id from members where id = $1 and ingest_key is not null', [me]);
        await q('delete from mail_keys where member_id = $1 and key not in (select key from mail_keys where member_id = $1 order by added desc limit 2)', [me]);
        await q('update members set ingest_key = $1 where id = $2', [hash(key), me]);
      });
      return json({ key });
    }
    case 'phone-key': {
      // Its own key, so a phone and the Gmail script never stop each other.
      const key = secret();
      const { query } = await database();
      await query('delete from phones where member_id = $1 and key not in (select key from phones where member_id = $1 order by added desc limit 3)', [me]);
      await query('insert into phones (key, member_id) values ($1, $2)', [hash(key), me]);
      return json({ key });
    }
    case 'phone-stop':
      await (await database()).query('delete from phones where member_id = $1', [me]);
      return json({});
    case 'invite': {
      const code = secret(12);
      const { query } = await database();
      await query('delete from invites'); // one open invite at a time
      await query("insert into invites values ($1, now() + interval '3 days')", [hash(code)]);
      return json({ code });
    }
    case 'sign-out':
      await (await database()).query('delete from sessions where token = $1', [hash(req.cookies.get(COOKIE)!.value)]);
      return json({}, 200, cookie('', 0));
  }
  throw new Fail(404, 'Not found.');
});
