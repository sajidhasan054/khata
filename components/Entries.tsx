import { useMemo, useState } from 'react';
import { monthOf } from '@/lib/dates';
import { accountName, amountOf, dayLong, monthLong, taka, title, TYPE_NAME } from '@/lib/format';
import { INVESTED, LOANS, UNEXPLAINED, UNEXPLAINED_CARD, UNSORTED } from '@/lib/ledger';
import type { Txn } from '@/lib/types';
import type { EntryFilter, Shared } from './App';

const REMOVED = 'removed-by-us';

export function Entries({ state, filter, onEdit, cash }: Shared & { filter: EntryFilter; onEdit: (t: Txn) => void; cash: Map<string, number> }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState(filter.categoryId ?? '');
  const [month, setMonth] = useState(filter.month ?? '');
  const [limit, setLimit] = useState(150);
  const months = useMemo(() => [...new Set(state.txns.map((t) => monthOf(t.date)))].sort().reverse(), [state.txns]);

  const list = state.txns.filter((t) => {
    if (cat === REMOVED ? !t.gone : t.status === 'ignored') return false;
    if (month && monthOf(t.date) !== month) return false;
    if (cat === UNEXPLAINED_CARD) return t.type === 'card_payment' && (cash.get(t.id) ?? 0) > 0;
    if (cat === UNEXPLAINED) return t.type === 'cash_withdrawal' && (cash.get(t.id) ?? 0) > 0;
    if (cat === INVESTED) { if (t.type !== 'investment') return false; }
    else if (cat === LOANS) { if (t.type !== 'loan_out' && t.type !== 'loan_in') return false; }
    else if (cat === UNSORTED) { if (t.categoryId || t.type !== 'expense') return false; }
    else if (cat && cat !== REMOVED && t.categoryId !== cat) return false;
    return !q || `${title(t, state.categories)} ${t.note} ${accountName(t.accountId, state.accounts)} ${state.categories.find((c) => c.id === t.categoryId)?.name ?? ''} ${TYPE_NAME[t.type]} ${t.amount / 100}`.toLowerCase().includes(q.toLowerCase());
  }).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const days = list.slice(0, limit).reduce((m, t) => m.set(t.date, [...(m.get(t.date) ?? []), t]), new Map<string, Txn[]>());

  return (
    <div className="narrow">
      <h1>Entries</h1>
      <div className="filters">
        <input id="q" type="search" aria-label="Search" placeholder="Search a shop, category, note or amount" value={q} onChange={(e) => setQ(e.target.value)} />
        <select id="f-month" aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)}><option value="">All months</option>{months.map((m) => <option key={m} value={m}>{monthLong(m)}</option>)}</select>
        <select id="f-cat" aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">All categories</option><option value={UNEXPLAINED}>Cash not explained yet</option><option value={UNEXPLAINED_CARD}>Card spending not explained yet</option><option value={UNSORTED}>Not sorted yet</option><option value={INVESTED}>Put into investments</option><option value={LOANS}>Loans</option><option value={REMOVED}>Removed</option>
          {state.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      {!list.length && <p className="lead">Nothing matches. Clear the search or pick another month.</p>}
      {[...days].map(([d, txns]) => (
        <section className="day" key={d}>
          <h2>{dayLong(d)}</h2>
          <ul>
            {txns.map((t) => {
              const inward = t.type === 'income' || t.type === 'refund' || t.type === 'loan_in';
              const still = cash.get(t.id) ?? 0;
              const what = t.type === 'cash_withdrawal' ? (still ? `Took out cash, ${taka(still)} not explained` : 'Took out cash, all explained') : t.type === 'card_payment' && still ? `Paid card bill, ${taka(still)} not explained` : t.categoryId ? state.categories.find((c) => c.id === t.categoryId)?.name : t.type === 'expense' || t.type === 'income' ? 'Not sorted yet' : TYPE_NAME[t.type];
              return (
                <li key={t.id}><button onClick={() => onEdit(t)}>
                  <span className="n"><b>{title(t, state.categories)}</b><small>{what}, {accountName(t.accountId, state.accounts)}, {state.members.find((m) => m.id === t.memberId)?.name}</small></span>
                  <span className={`a${inward ? ' plus' : ''}`}>{inward ? '+' : ''}{amountOf(t)}{t.gone ? <small>Removed, not counted</small> : t.status === 'review' ? <small>Waiting</small> : t.type === 'loan_in' ? <small>Not income</small> : t.type === 'transfer' || t.type === 'investment' || t.type === 'loan_out' || (t.type === 'card_payment' && !still) ? <small>Not spending</small> : null}</span>
                </button></li>
              );
            })}
          </ul>
        </section>
      ))}
      {list.length > limit && <button className="btn" onClick={() => setLimit(limit + 150)}>Show older entries</button>}
    </div>
  );
}
