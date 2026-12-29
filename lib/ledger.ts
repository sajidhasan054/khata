import { addMonths, dayGap, daysIn, monthOf } from './dates';
import type { Account, Txn } from './types';

export interface CashBook { inHand: number; taken: number; received: number; paid: number }

/**
 * Cash in hand at the end of a month, and what moved it that month.
 *
 * Taking out cash is not spending: the money is still ours, only in hand now. Paying with it is spending, and counts when it
 * is written down. The household shares one pool of cash, so it does not matter who withdrew it and who spent it.
 * Paying more than we know of means there was cash nobody wrote down, so the balance stops at zero and never goes below.
 */
export function cashBook(txns: Txn[], month: string): CashBook {
  const b: CashBook = { inHand: 0, taken: 0, received: 0, paid: 0 };
  const way = (t: Txn): 'taken' | 'received' | 'paid' | null =>
    t.type === 'cash_withdrawal' ? 'taken' : t.accountId !== 'cash' ? null : t.type === 'income' || t.type === 'refund' || t.type === 'loan_in' ? 'received' : 'paid';
  const moves = txns.filter((t) => t.status === 'counted' && monthOf(t.date) <= month && way(t))
    .sort((x, y) => x.date.localeCompare(y.date) || Number(way(x) === 'paid') - Number(way(y) === 'paid'));
  for (const t of moves) {
    const w = way(t)!;
    b.inHand = Math.max(0, b.inHand + (w === 'paid' ? -t.amount : t.amount));
    if (monthOf(t.date) === month) b[w] += t.amount;
  }
  return b;
}

/**
 * How a card that sends no alerts is still counted, once.
 *
 * Paying a card's bill is not spending: the purchases on it are. But some banks never tell us about those. So each
 * purchase we do know of explains part of the first bill paid after it, and whatever a bill paid for beyond that is
 * spending nobody told us about. A purchase found later moves the same amount from "not explained" to its category.
 *
 * A receipt that no bank or wallet has claimed was most likely paid with such a card, so it explains a bill too.
 * Were it left out, the same meal would be counted from its receipt and again from the bill.
 */
export function unexplained(txns: Txn[], accounts: Account[]): Map<string, number> {
  const account = (id: string | null) => accounts.find((a) => a.id === id);
  const live = txns.filter((t) => t.status === 'counted').sort((a, b) => a.date.localeCompare(b.date));
  const bills = live.filter((t) => t.type === 'card_payment').map((t) => {
    const from = account(t.accountId);
    const last4 = t.card ?? (from?.kind === 'card' ? from.last4 : null);
    const card = last4 ? accounts.find((a) => a.kind !== 'cash' && a.last4 && (a.last4.endsWith(last4) || last4.endsWith(a.last4))) : undefined;
    return { id: t.id, date: t.date, left: t.amount, last4, card, bank: card?.bank ?? from?.bank ?? null };
  });
  if (!bills.length) return new Map();
  const billed = new Set(bills.map((b) => b.card?.id));
  const paidBy = (b: (typeof bills)[number], t: Txn) => {
    if (b.date < t.date) return false;
    if (!t.accountId) return !t.bank && dayGap(t.date, b.date) <= 62;
    if (b.card?.id === t.accountId) return true;
    const a = account(t.accountId);
    if (a?.kind !== 'card') return false;
    // A supplementary card has its own number and shares the main card's bill.
    return !b.last4 || (!!a.bank && a.bank === b.bank && !billed.has(a.id));
  };
  for (const t of live) {
    if (t.type === 'refund') { const b = bills.find((x) => paidBy(x, t)); if (b) b.left += t.amount; continue; }
    if (t.type !== 'expense' && t.type !== 'cash_withdrawal' && t.type !== 'investment' && t.type !== 'loan_out') continue;
    let spend = t.amount;
    for (const b of bills) {
      if (!spend) break;
      if (!b.left || !paidBy(b, t)) continue;
      const used = Math.min(b.left, spend);
      b.left -= used;
      spend -= used;
    }
  }
  return new Map(bills.map((b) => [b.id, b.left]));
}

export const UNEXPLAINED_CARD = 'unexplained-card';
export const UNSORTED = 'unsorted';
export const INVESTED = 'invested';
export const LOANS = 'loans';

/** What one entry adds to spending. `bills` holds what is still unexplained for card bills. */
export const spending = (t: Txn, bills: Map<string, number>) =>
  t.type === 'expense' ? t.amount : t.type === 'refund' ? -t.amount : t.type === 'card_payment' ? bills.get(t.id) ?? 0 : 0;

export interface MonthSummary {
  month: string;
  income: number;
  spent: number;
  byCategory: Map<string, number>;
  billed: number;
  unexplainedCard: number;
  /** Put into investments. Not part of `spent`. */
  invested: number;
  /** Loans to and from people. Neither spending nor income. */
  lent: number;
  repaid: number;
}

export interface Filter { memberId?: string | null; throughDay?: number }

/** `bills` must come from the whole set of entries, so that a filter never changes what a purchase explains. */
export function summarize(txns: Txn[], month: string, bills = new Map<string, number>(), f: Filter = {}): MonthSummary {
  const s: MonthSummary = { month, income: 0, spent: 0, byCategory: new Map(), billed: 0, unexplainedCard: 0, invested: 0, lent: 0, repaid: 0 };
  const add = (cat: string, n: number) => { s.spent += n; s.byCategory.set(cat, (s.byCategory.get(cat) ?? 0) + n); };
  for (const t of txns) {
    if (t.status !== 'counted' || monthOf(t.date) !== month) continue;
    if (f.memberId && t.memberId !== f.memberId) continue;
    if (f.throughDay && +t.date.slice(8) > f.throughDay) continue;
    if (t.type === 'income') s.income += t.amount;
    else if (t.type === 'expense') add(t.categoryId ?? UNSORTED, t.amount);
    else if (t.type === 'refund') add(t.categoryId ?? UNSORTED, -t.amount);
    else if (t.type === 'investment') s.invested += t.amount;
    else if (t.type === 'loan_out') s.lent += t.amount;
    else if (t.type === 'loan_in') s.repaid += t.amount;
    else if (t.type === 'card_payment') {
      const left = bills.get(t.id) ?? 0;
      s.billed += t.amount;
      s.unexplainedCard += left;
      if (left) add(UNEXPLAINED_CARD, left);
    }
  }
  return s;
}

export const trend = (txns: Txn[], end: string, months: number, bills = new Map<string, number>(), f: Filter = {}) =>
  Array.from({ length: months }, (_, i) => summarize(txns, addMonths(end, i - months + 1), bills, f));

/** The month before, cut at the same day when this month is still running, so the comparison is fair. */
export function previous(txns: Txn[], month: string, today: string, bills = new Map<string, number>(), f: Filter = {}) {
  const running = monthOf(today) === month;
  const day = +today.slice(8);
  const partial = running && day < daysIn(month);
  return { summary: summarize(txns, addMonths(month, -1), bills, partial ? { ...f, throughDay: day } : f), throughDay: partial ? day : null };
}
