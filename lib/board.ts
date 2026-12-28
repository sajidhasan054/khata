/** What the dashboard shows beside the month's own totals. Every figure comes from counted entries only. */
import { addMonths, daysIn, monthOf } from './dates';
import { spending, type Filter } from './ledger';
import { brandOf } from './brands';
import type { Txn } from './types';

const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const mine = (t: Txn, f: Filter) => t.status === 'counted' && (!f.memberId || t.memberId === f.memberId);

export interface Loan { person: string; given: number; back: number; /** Above zero they owe us, below zero we owe them. */ owed: number; last: string }

/** One line for each person. Money out to them and money in from them settle against each other. */
export function loans(txns: Txn[], f: Filter = {}): Loan[] {
  const by = new Map<string, Loan>();
  for (const t of txns) {
    if (!mine(t, f) || (t.type !== 'loan_out' && t.type !== 'loan_in')) continue;
    const k = key(t.merchant);
    const l = by.get(k) ?? { person: t.merchant.trim() || 'No name yet', given: 0, back: 0, owed: 0, last: t.date };
    if (t.type === 'loan_out') l.given += t.amount; else l.back += t.amount;
    l.owed = l.given - l.back;
    if (t.date > l.last) l.last = t.date;
    by.set(k, l);
  }
  return [...by.values()].sort((a, b) => Math.abs(b.owed) - Math.abs(a.owed) || b.last.localeCompare(a.last));
}

/** Income that came from investments: dividends, profit and interest. */
export const RETURNS = ['dividend', 'interest'];
export const isReturn = (t: Txn) => t.type === 'income' && !!t.categoryId && RETURNS.includes(t.categoryId);
/** Paid out in the twelve months ending with this one. */
export const returnsIn = (txns: Txn[], month: string, f: Filter = {}) => {
  const from = addMonths(month, -11);
  return txns.filter((t) => mine(t, f) && isReturn(t) && monthOf(t.date) >= from && monthOf(t.date) <= month).reduce((n, t) => n + t.amount, 0);
};

/** Spending added up day by day. The running month stops at today. */
export function pace(txns: Txn[], month: string, today: string, cash: Map<string, number>, f: Filter = {}): number[] {
  const days = monthOf(today) === month ? +today.slice(8) : daysIn(month);
  const each = Array<number>(days).fill(0);
  for (const t of txns) if (mine(t, f) && monthOf(t.date) === month && +t.date.slice(8) <= days) each[+t.date.slice(8) - 1] += spending(t, cash);
  let sum = 0;
  return each.map((n) => (sum += n));
}

/** Where the most money went. One shop under several spellings of its branch counts once when it is a brand we know. */
export function places(txns: Txn[], month: string, f: Filter = {}, top = 6) {
  const by = new Map<string, { name: string; total: number; times: number }>();
  for (const t of txns) {
    if (!mine(t, f) || monthOf(t.date) !== month || (t.type !== 'expense' && t.type !== 'refund') || !t.merchant.trim()) continue;
    const k = t.brand ?? key(t.merchant);
    const p = by.get(k) ?? { name: t.brand ? brandOf(t.merchant)?.name ?? t.merchant : t.merchant, total: 0, times: 0 };
    p.total += t.type === 'refund' ? -t.amount : t.amount;
    if (t.type === 'expense') p.times++;
    by.set(k, p);
  }
  return [...by.values()].filter((p) => p.total > 0).sort((a, b) => b.total - a.total).slice(0, top);
}
