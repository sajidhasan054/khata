/** Every change to the books, as plain functions over the current state. The server and the demo both run these. */
import { brandOf } from './brands';
import { asReported, match } from './match';
import { clean, isMove, NO_REASON, parseMessage, type Parsed } from './parse';
import { addInvestment, applyReading, editInvestment, readInvestment, type InvestmentEdit } from './invest';
import { bankOf, isInvesting, trusted } from './senders';
import { dhaka } from './dates';
import type { Account, Editable, IncomingMessage, Investment, InvestmentFacts, Message, NewEntry, Resolution, State, Txn, TxnType } from './types';

export interface Changes { txns: Txn[]; accounts: Account[]; messages: Message[]; investments: Investment[]; /** Ids of accounts that never existed: a reader's mistake. */ dropped: string[] }
export type Books = Pick<State, 'txns' | 'accounts' | 'messages' | 'investments'>;
export const none = (): Changes => ({ txns: [], accounts: [], messages: [], investments: [], dropped: [] });

/** What this household last chose for the same shop. */
export const learned = (txns: Txn[], merchant: string, type: 'expense' | 'income' = 'expense') => {
  const key = merchant.trim().toLowerCase();
  if (!key || key === 'unknown') return null;
  return txns.filter((t) => t.categoryId && t.type === type && t.merchant.trim().toLowerCase() === key)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.categoryId ?? null;
};

/** Money from the same phone number, like a tenant's rent. A bank's name says nothing about who sent it. */
export const fromBefore = (txns: Txn[], merchant: string) => (/^01\d{9}$/.test(merchant) ? learned(txns, merchant, 'income') : null);

/**
 * What this household last said about money sent to the same place. A debit the bank gives no reason for is
 * recognised by its account and amount, like a monthly deposit. Many BRAC accounts end in 0001, so those never are.
 */
const settledBefore = (txns: Txn[], c: Txn) =>
  /••0?00\d$/.test(c.merchant) ? undefined : txns
    .filter((t) => t.id !== c.id && t.status === 'counted' && t.source !== 'manual' && asReported(t).merchant === c.merchant && (t.type === 'transfer' || t.type === 'investment' || (t.type === 'card_payment' && t.card) || (t.type === 'expense' && t.categoryId)) && (isMove(c.merchant) || (t.accountId === c.accountId && asReported(t).amount === c.amount)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

/** Only a person can say these. */
const isLoan = (t: TxnType) => t === 'loan_out' || t === 'loan_in';
const OWN_WORD: TxnType[] = ['investment', 'loan_out', 'loan_in'];

/** Keep the first entry and fill its gaps from the second. What a person changed stays as they put it. */
export const fold = (keep: Txn, extra: Txn): Txn => {
  if (!keep.was || extra.source === 'manual') return join(keep, extra);
  const told = join(asReported(keep), extra);
  const only = (t: Txn) => Object.fromEntries(Object.keys(keep.was!).map((k) => [k, t[k as Editable] ?? null]));
  return { ...told, ...only(keep), was: only(told) };
};

const join = (keep: Txn, extra: Txn): Txn => ({
  ...keep,
  // What the bank took is what it cost. Of two bKash records of one payment, the higher one has the charge in it.
  amount: extra.bank && !keep.bank ? extra.amount : extra.bank && keep.ref && keep.ref === extra.ref ? Math.max(keep.amount, extra.amount) : keep.amount,
  bank: keep.bank || extra.bank,
  receipt: keep.receipt || extra.receipt,
  brand: keep.brand ?? extra.brand,
  // A receipt knows the shop; the bank may only know the gateway.
  ...(keep.reason === 'unsure' && (extra.status === 'counted' || extra.source === 'manual') ? { type: extra.type, status: 'counted' as const, reason: null } : {}),
  // Someone said this money was invested or lent. The bank's alert cannot know that, nor who it went to.
  ...(OWN_WORD.includes(extra.type) ? { type: extra.type, categoryId: null } : {}),
  merchant: (keep.merchant === NO_REASON || isLoan(extra.type)) && extra.merchant ? extra.merchant : extra.receipt && !keep.receipt && extra.brand && keep.source !== 'manual' ? extra.merchant : keep.merchant || extra.merchant,
  seenBy: [...new Set([...keep.seenBy, ...extra.seenBy])],
  time: keep.time ?? extra.time,
  ...(keep.card ?? extra.card ? { card: keep.card ?? extra.card } : {}),
  ref: keep.ref ?? extra.ref,
  accountId: keep.accountId ?? extra.accountId,
  categoryId: keep.source !== 'manual' && extra.source === 'manual' && extra.categoryId ? extra.categoryId : keep.categoryId ?? extra.categoryId,
  note: keep.note || extra.note,
});

/** Files a new entry against what is already there. `kept` is the entry that now holds the money. */
export function file(c: Txn, books: Books): { txns: Txn[]; outcome: Message['outcome']; kept: Txn } {
  const v = match(c, books.txns, books.accounts);
  switch (v.is) {
    case 'new': return { txns: [c], outcome: c.status === 'review' ? 'review' : 'added', kept: c };
    case 'same': { const kept = fold(v.with, c); return { txns: [kept], outcome: 'merged', kept }; }
    case 'parts': {
      const one = (t: Txn): Txn => ({ ...t, bank: true, accountId: t.accountId ?? v.alert.accountId, status: 'counted', reason: null, matchId: null });
      const parts = v.parts.map(one);
      const waiting = release(books, v.alert.id, null).filter((t) => !parts.some((x) => x.id === t.id));
      return { txns: [...waiting, ...(v.alert.id === c.id ? [] : [{ ...v.alert, status: 'ignored', reason: null, matchId: null } as Txn]), ...parts], outcome: 'merged', kept: parts[parts.length - 1] };
    }
    case 'transfer': {
      const kept: Txn = { ...v.with, ref: v.with.ref ?? c.ref, ...(v.with.was && 'type' in v.with.was ? {} : { type: 'transfer' as const, categoryId: null }), status: 'counted', reason: null, matchId: null };
      return { txns: [kept], outcome: 'merged', kept };
    }
    default: {
      const kept: Txn = { ...c, status: 'review', reason: v.is === 'maybe-same' ? 'duplicate' : 'transfer', matchId: v.with.id };
      return { txns: [kept], outcome: 'review', kept };
    }
  }
}

export function addEntry(books: Books, e: NewEntry, memberId: string, now: string): Changes {
  if (books.txns.some((t) => t.id === e.id)) return none(); // the phone retried
  const c: Txn = { ...e, memberId, time: null, ref: null, source: 'manual', status: 'counted', reason: null, matchId: null, bank: false, receipt: false, brand: brandOf(e.merchant || e.note)?.key ?? null, seenBy: [], arrived: null, createdAt: now };
  return { ...none(), txns: file(c, books).txns };
}

/** Raise this when the reader learns new mail. What an older reader could not use is then read again when the importer sends it. */
export const READER = 2;

/** The first reader filed City Bank transfers under the account that received them, as spending at "further assistance". */
const misread = (books: Books, x: Message) => (bankOf(x.sender)?.key === 'city' && !x.reader ? books.txns.find((t) => t.id === x.txnId && t.merchant === 'further assistance') : undefined);

/** The first reader did not keep which card a bill payment was for. */
const cardless = (books: Pick<State, 'txns'>, x: Message) => (!x.reader ? books.txns.find((t) => t.id === x.txnId && t.type === 'card_payment' && !t.card && !(t.was && 'card' in t.was)) : undefined);

/** Whether this email still has something to tell us. */
export const wants = (books: Pick<State, 'txns' | 'messages'>, memberId: string, externalId: string) => {
  const x = books.messages.find((y) => y.memberId === memberId && y.externalId === externalId);
  return !x || ((x.reader ?? 1) < READER && (((x.outcome === 'skipped' || x.outcome === 'unread') && !x.txnId) || !!misread(books as Books, x) || !!cardless(books, x)));
};

export function ingest(books: Books, m: IncomingMessage, memberId: string, newId: () => string, now: string): Changes {
  if (!wants(books, memberId, m.externalId)) return none();
  const before = books.messages.find((x) => x.memberId === memberId && x.externalId === m.externalId);
  const bill = before && cardless(books, before);
  if (bill) {
    const r = parseMessage(m);
    return { ...none(), txns: r.kind === 'txn' && r.txn.toLast4 ? [{ ...bill, card: r.txn.toLast4 }] : [], messages: [{ ...before, reader: READER }] };
  }
  const wrong = before && misread(books, before);
  if (!wrong) return read(books, m, memberId, before?.id ?? newId(), newId, now);
  // Take back what was read wrongly, then read it again.
  const undone = edit(books, wrong.id, { removed: true });
  const dropped = wrong.accountId && wrong.accountId !== 'cash' && books.txns.every((t) => t.id === wrong.id || t.accountId !== wrong.accountId) ? [wrong.accountId] : [];
  const undoing: Changes = { ...undone, txns: undone.txns.map((t) => (t.id === wrong.id ? { ...t, accountId: null, gone: false } : t)), dropped };
  const again = read(applyChanges(books, undoing), m, memberId, before.id, newId, now);
  const later = new Set(again.txns.map((t) => t.id));
  return { ...again, txns: [...undoing.txns.filter((t) => !later.has(t.id)), ...again.txns], dropped };
}

function read(books: Books, m: IncomingMessage, memberId: string, messageId: string, newId: () => string, now: string): Changes {
  const message: Message = {
    id: messageId, memberId, externalId: m.externalId, source: m.source, sender: m.sender.slice(0, 200), subject: m.subject.slice(0, 200),
    snippet: clean(m.body).replace(/\s+/g, ' ').slice(0, 280), receivedAt: m.receivedAt, outcome: 'skipped', txnId: null, reader: READER,
  };
  if (m.source === 'email' && !trusted(m.sender)) return { ...none(), messages: [{ ...message, snippet: 'Not from a bank or shop we know' }] };
  const invest = readInvestment(m);
  if (invest || (m.source === 'email' && isInvesting(m.sender))) {
    const investments = invest ? applyReading(books.investments, invest, memberId, newId, now) : [];
    return { ...none(), investments, messages: [{ ...message, ...(invest?.reports.length ? { outcome: 'invested', snippet: [...new Set(invest.reports.map((r) => r.name))].join(', ').slice(0, 280) } : { snippet: 'News about investments' }) }] };
  }
  const r = parseMessage(m);
  if (r.kind === 'skip') {
    // Codes and statements are not ours to keep.
    return { ...none(), messages: [{ ...message, snippet: r.why }] };
  }
  if (r.kind === 'unread') return { ...none(), messages: [{ ...message, outcome: 'unread' }] };

  if (r.kind === 'cancelled') {
    // Undo the order if we counted it. If the bank already took the money, wait for the refund instead.
    // A shop that names the refund has already given it, often as credit for the next order.
    const paid = books.txns.find((x) => x.ref === r.ref && x.type === 'expense' && x.receipt && x.bank && x.status !== 'ignored');
    if (paid && r.refund) return record(books, m, message, r.refund, memberId, newId, now);
    const t = books.txns.find((x) => x.ref === r.ref && x.receipt && !x.bank && x.type === 'expense' && x.status !== 'ignored');
    return { ...none(), txns: t ? edit(books, t.id, { removed: true }).txns : [], messages: [{ ...message, snippet: 'A cancelled order', txnId: t?.id ?? null }] };
  }

  // The order was already taken out when it was cancelled, so its refund has nothing left to undo.
  const p = r.txn;
  if (p.type === 'refund' && p.ref && !p.fromBank) {
    const orders = books.txns.filter((x) => x.ref === p.ref && x.type === 'expense');
    if (orders.length && orders.every((x) => x.status === 'ignored')) return { ...none(), messages: [{ ...message, snippet: 'A cancelled order' }] };
  }
  return record(books, m, message, p, memberId, newId, now);
}

/** Whether an ending is this account's. Three digits, or two banks with one ending, are not enough on their own. */
export const sameEnding = (a: Account, last4: string, bank: string | null) =>
  !!a.last4 && (a.last4.endsWith(last4) || last4.endsWith(a.last4)) && (a.bank && bank ? a.bank === bank : a.last4.length === last4.length || !/0\d$/.test(last4));

function record(books: Books, m: IncomingMessage, message: Message, p: Parsed, memberId: string, newId: () => string, now: string): Changes {
  const accounts: Account[] = [];
  let accountId: string | null = null;
  const bank = m.source === 'email' ? bankOf(m.sender) : null;
  const wallet = `${m.sender} ${m.subject}`.match(/bkash|nagad|rocket|upay/i)?.[0].toLowerCase();
  if (p.paidCash) accountId = 'cash';
  else if (p.last4) {
    const known = books.accounts.find((a) => sameEnding(a, p.last4!, p.fromBank ? bank?.key ?? null : null));
    if (known) {
      accountId = known.id;
      // City prints three digits in one email and four in another.
      const longer = p.last4.length > known.last4!.length;
      if (longer || (p.fromBank && bank && !known.bank)) accounts.push({ ...known, last4: longer ? p.last4 : known.last4, name: longer && known.name.endsWith(` ${known.last4}`) ? `${known.name.slice(0, -known.last4!.length)}${p.last4}` : known.name, bank: known.bank ?? bank?.key ?? null });
    }
    else if (p.fromBank) {
      const isCard = /\bcard\b/i.test(`${m.subject} ${m.body}`) && !/debit card/i.test(m.body);
      const sender = bank?.key === 'city' ? bank.name : m.sender.replace(/<[^>]*>/, '').replace(/["']/g, '').replace(/\b(?:alerts?|notifications?|no-?reply)\b/gi, '').trim();
      accounts.push({ id: newId(), name: `${sender.includes('@') || !sender ? bank?.name ?? 'Account' : sender} ${p.last4}`, kind: isCard ? 'card' : 'bank', last4: p.last4, memberId, bank: bank?.key ?? null });
      accountId = accounts[0].id;
    }
  } else if (wallet && p.fromBank) {
    const known = books.accounts.find((a) => a.kind === 'wallet' && a.memberId === memberId && a.name.toLowerCase().includes(wallet));
    if (known) accountId = known.id;
    else {
      accounts.push({ id: newId(), name: { bkash: 'bKash', nagad: 'Nagad', rocket: 'Rocket', upay: 'Upay' }[wallet]!, kind: 'wallet', last4: null, memberId });
      accountId = accounts[0].id;
    }
  }

  // The card a bill payment went to is a credit card, whatever we took it for.
  const paidCard = p.type === 'card_payment' && p.toLast4 ? books.accounts.find((a) => a.last4 === p.toLast4 && a.kind === 'bank' && a.id !== accountId) : undefined;
  if (paidCard) accounts.push({ ...paidCard, kind: 'card' });
  const toOurs = p.toLast4 && p.toLast4 !== p.last4 && !/^0?00\d$/.test(p.toLast4) && books.accounts.some((a) => a.last4 && a.id !== accountId && (a.last4.endsWith(p.toLast4!) || p.toLast4!.endsWith(a.last4)));

  // A card belongs to whoever uses it, whichever mailbox its alert reaches first.
  const user = books.accounts.find((a) => a.id === accountId)?.memberId ?? memberId;
  let c: Txn = {
    id: newId(), date: p.date, time: p.time, amount: p.amount, type: p.type,
    categoryId: p.type === 'expense' || p.type === 'refund' ? learned(books.txns, p.merchant) ?? p.categoryId : p.categoryId ?? (p.type === 'income' ? fromBefore(books.txns, p.merchant) : null),
    accountId, memberId: user, merchant: p.merchant, note: p.foreign ? `${p.foreign} ${(p.amount / 100).toFixed(2)}` : p.note ?? '',
    ref: p.ref, source: m.source, status: p.foreign || p.unsure ? 'review' : 'counted', reason: p.foreign ? 'currency' : p.unsure ? 'unsure' : null, matchId: null,
    bank: p.fromBank, receipt: !p.fromBank, brand: p.brand, seenBy: [memberId], arrived: m.source === 'email' ? m.receivedAt : null, createdAt: now, ...(p.type === 'card_payment' && p.toLast4 ? { card: p.toLast4 } : {}),
  };
  if (c.reason === 'unsure') {
    const before = settledBefore(books.txns, c);
    // What a person said comes first: a card we know of is ours too, but paying it is a bill, not a move.
    if (before) c = { ...c, type: before.type, categoryId: before.categoryId, status: 'counted', reason: null, ...(before.card ? { card: before.card } : {}),
      // A name someone gave a debit that had none goes with it, month after month.
      ...(c.merchant === NO_REASON && before.merchant !== NO_REASON ? { merchant: before.merchant, note: before.note, was: { merchant: NO_REASON, note: c.note } } : {}) };
    else if (toOurs) c = { ...c, type: 'transfer', categoryId: null, status: 'counted', reason: null };
  }
  const f = file(c, { ...books, accounts: [...books.accounts, ...accounts] });
  return { ...none(), txns: f.txns, accounts, messages: [{ ...message, outcome: f.outcome, txnId: f.kept.id }] };
}

/** When an entry is set aside, anything waiting on a comparison with it must not be left hanging. */
const release = (books: Books, goneId: string, to: string | null): Txn[] =>
  books.txns.filter((t) => t.status === 'review' && t.matchId === goneId)
    .map((t) => (to && t.id !== to ? { ...t, matchId: to } : { ...t, status: 'counted', reason: null, matchId: null }));

const EDITABLE: Editable[] = ['date', 'amount', 'type', 'categoryId', 'accountId', 'memberId', 'merchant', 'note', 'card'];
export type Edit = Partial<Pick<Txn, Editable>> & { removed?: boolean };

export function edit(books: Books, id: string, { removed, ...patch }: Edit): Changes {
  const t = books.txns.find((x) => x.id === id);
  if (!t) return none();
  if (removed) return { ...none(), txns: [{ ...t, status: 'ignored', reason: null, matchId: null, gone: true }, ...release(books, id, null)] };
  const next: Txn = { ...t, ...patch };
  // Saying what it was is the answer it was waiting for.
  if (t.reason === 'unsure' && (patch.categoryId || (patch.type && patch.type !== t.type))) Object.assign(next, { status: 'counted', reason: null });
  if (removed === false && t.status === 'ignored') Object.assign(next, { status: 'counted', gone: false });
  // Typing the taka amount is what a foreign payment was waiting for.
  if (t.reason === 'currency' && patch.amount) Object.assign(next, { status: 'counted', reason: null });
  if (next.type !== 'expense' && next.type !== 'refund' && next.type !== 'income') next.categoryId = null;
  if (next.type !== 'card_payment' && next.card) next.card = null;
  if (t.bank || t.receipt || t.source !== 'manual') {
    const told = asReported(t);
    const was = Object.fromEntries(EDITABLE.filter((k) => (next[k] ?? null) !== (told[k] ?? null)).map((k) => [k, told[k] ?? null]));
    if (Object.keys(was).length) next.was = was; else delete next.was;
  }
  // One answer settles every bill to that card that was waiting.
  const alike = t.reason === 'unsure' && next.type === 'card_payment' && next.card && isMove(t.merchant) && !/••0?00\d$/.test(t.merchant)
    ? books.txns.filter((x) => x.id !== id && x.status === 'review' && x.reason === 'unsure' && x.merchant === t.merchant).map((x): Txn => ({ ...x, type: 'card_payment', card: next.card, categoryId: null, status: 'counted', reason: null })) : [];
  return { ...none(), txns: [next, ...alike] };
}

/** One someone pays with that no email or message has mentioned yet. */
export const addAccount = (id: string, name: string, kind: Account['kind'], memberId: string): Changes =>
  ({ ...none(), accounts: [{ id, name, kind, last4: kind === 'wallet' ? null : name.match(/(\d{4})$/)?.[1] ?? null, memberId }] });

/** Renames an account, or says who uses it, which also moves what its alerts already recorded. */
export function editAccount(books: Books, id: string, patch: Partial<Pick<Account, 'name' | 'kind' | 'memberId'>>): Changes {
  const a = books.accounts.find((x) => x.id === id);
  if (!a || a.kind === 'cash') return none();
  const moved = patch.memberId && patch.memberId !== a.memberId ? books.txns.filter((t) => t.accountId === id && t.source !== 'manual' && !(t.was && 'memberId' in t.was)).map((t) => ({ ...t, memberId: patch.memberId! })) : [];
  return { ...none(), accounts: [{ ...a, ...patch }], txns: moved };
}

export function resolve(books: Books, id: string, answer: Resolution): Changes {
  const t = books.txns.find((x) => x.id === id);
  if (!t || t.status !== 'review') return none();
  const other = books.txns.find((x) => x.id === t.matchId);
  const settled = { reason: null, matchId: null } as const;
  const aside: Txn = { ...t, ...settled, status: 'ignored' };
  if (answer === 'ignore') return { ...none(), txns: [{ ...aside, gone: true }, ...release(books, id, null)] };
  if (answer === 'same' && other) return { ...none(), txns: [...release(books, id, other.id), fold(other, t), aside] };
  if (answer === 'transfer') {
    // One move, one line: the first entry becomes the transfer and the second is set aside.
    if (other) {
      const type = other.type === 'card_payment' || t.type === 'card_payment' ? 'card_payment' : 'transfer';
      return { ...none(), txns: [...release(books, id, other.id), { ...other, type, categoryId: null }, aside] };
    }
    return { ...none(), txns: [{ ...t, ...settled, type: 'transfer', categoryId: null, status: 'counted' }] };
  }
  return { ...none(), txns: [{ ...t, ...settled, status: 'counted' }] };
}

export const addInvest = (books: Books, id: string, f: InvestmentFacts, now: string): Changes => ({ ...none(), investments: addInvestment(books.investments, id, f, dhaka(now).date, now) });
export const editInvest = (books: Books, id: string, f: InvestmentEdit, now: string): Changes => ({ ...none(), investments: editInvestment(books.investments, id, f, dhaka(now).date) });

export function applyChanges<T extends Books>(books: T, c: Changes): T {
  const upsert = <R extends { id: string }>(rows: R[], next: R[]) => {
    const map = new Map(rows.map((r) => [r.id, r]));
    for (const r of next) map.set(r.id, r);
    return [...map.values()];
  };
  return { ...books, txns: upsert(books.txns, c.txns), accounts: upsert(books.accounts.filter((a) => !c.dropped.includes(a.id)), c.accounts), messages: upsert(books.messages, c.messages), investments: upsert(books.investments, c.investments) };
}
