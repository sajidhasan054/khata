import type { Account, Category, Txn, TxnType } from './types';
const whole = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Lakh grouping, as on a Bangladeshi bank statement. Paisa only when there are any. */
export const taka = (n: number) => `${n < 0 ? '−' : ''}৳${(n % 100 ? exact : whole).format(Math.abs(n) / 100)}`;
export const takaRound = (n: number) => `${n < 0 ? '−' : ''}৳${whole.format(Math.round(Math.abs(n) / 100))}`;
export const takaShort = (n: number) => {
  const t = Math.abs(n) / 100;
  const f = (x: number) => String(+x.toFixed(1));
  return t >= 1e7 ? `${f(t / 1e7)} cr` : t >= 1e5 ? `${f(t / 1e5)} lakh` : t >= 1e3 ? `${f(t / 1e3)}k` : String(Math.round(t));
};
const at = (d: string) => new Date(`${d.length === 7 ? `${d}-01` : d}T00:00:00Z`);
const fmt = (o: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }); return (d: string) => f.format(at(d)); };
export const monthLong = fmt({ month: 'long', year: 'numeric' });
export const monthName = fmt({ month: 'long' });
export const monthShort = (d: string) => monthName(d).slice(0, 3);
export const dayLong = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
export const dayShort = fmt({ day: 'numeric', month: 'short' });
export const dayFull = fmt({ day: 'numeric', month: 'short', year: 'numeric' });

export const TYPE_NAME: Record<TxnType, string> = {
  expense: 'Spent', income: 'Received', cash_withdrawal: 'Took out cash', refund: 'Refund', card_payment: 'Paid card bill', transfer: 'Moved between our accounts', investment: 'Put into investments', loan_out: 'Loan given', loan_in: 'Loan paid back',
};
export const title = (t: Txn, cats: Category[]) => t.merchant || t.note || cats.find((c) => c.id === t.categoryId)?.name || TYPE_NAME[t.type];
/** A foreign payment has no taka amount until someone enters it. */
export const amountOf = (t: Txn) => (t.reason === 'currency' ? t.note : taka(t.amount));
export const accountName = (id: string | null, list: Account[]) => list.find((a) => a.id === id)?.name ?? 'Account not known';
export const toPoisha = (s: string) => { const n = Number(s.replace(/[,\s৳]/g, '')); return Number.isFinite(n) ? Math.round(n * 100) : 0; };
export const newId = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
