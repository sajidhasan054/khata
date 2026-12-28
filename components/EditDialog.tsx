import { useEffect, useRef, useState } from 'react';
import { toPoisha, TYPE_NAME } from '@/lib/format';
import { loans } from '@/lib/board';
import { isMove, NO_REASON } from '@/lib/parse';
import type { Edit } from '@/lib/service';
import type { Txn, TxnType } from '@/lib/types';
import type { Shared } from './App';

export function EditDialog({ txn: t, state, api, run, today, close, as }: Shared & { txn: Txn; /** What the person already said it was. */ as?: TxnType; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const foreign = t.reason === 'currency';
  const [amount, setAmount] = useState(foreign ? '' : String(t.amount / 100));
  const [v, setV] = useState({ type: as ?? t.type, categoryId: as ? null : t.categoryId, accountId: t.accountId, memberId: t.memberId, date: t.date, merchant: as && as !== 'card_payment' && (isMove(t.merchant) || t.merchant === NO_REASON) ? '' : t.merchant, note: t.note, card: t.card ?? null });
  const [error, setError] = useState('');
  useEffect(() => { ref.current?.showModal(); }, []);
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p });
  const loan = v.type === 'loan_out' || v.type === 'loan_in';
  const people = loans(state.txns).map((l) => l.person);
  const sorted = v.type === 'expense' || v.type === 'income' || v.type === 'refund';

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const n = toPoisha(amount);
    if (n <= 0) return setError('Enter an amount above zero.');
    if (loan && !v.merchant.trim()) return setError('Write the name of the person.');
    const patch: Edit = { ...v, amount: n };
    const before: Edit = { type: t.type, categoryId: t.categoryId, accountId: t.accountId, memberId: t.memberId, date: t.date, merchant: t.merchant, note: t.note, card: t.card ?? null, amount: t.amount };
    if (await run(() => api.edit(t.id, patch), 'Changes saved', foreign ? undefined : () => api.edit(t.id, before))) close();
  }

  return (
    <dialog ref={ref} onClose={close} aria-labelledby="edit-h">
      <form onSubmit={save} noValidate>
        <h2 id="edit-h">{t.merchant || 'Edit entry'}</h2>
        {foreign && <p>The message gave {t.note}. Enter what it cost in taka.</p>}
        <label><span>Amount in taka</span><input id="e-amount" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label><span>Kind</span><select id="e-type" value={v.type} onChange={(e) => set({ type: e.target.value as TxnType, categoryId: null })}>{Object.entries(TYPE_NAME).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        {sorted && <label><span>Category</span><select id="e-cat" value={v.categoryId ?? ''} onChange={(e) => set({ categoryId: e.target.value || null })}><option value="">Not sorted yet</option>{state.categories.filter((c) => c.kind === (v.type === 'income' ? 'income' : 'expense')).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        {v.type === 'card_payment' && <label><span>Which card did it pay?</span><select id="e-card" value={v.card ?? ''} onChange={(e) => set({ card: e.target.value || null })}><option value="">Not sure</option>{state.accounts.filter((a) => a.kind === 'card' && a.last4).map((a) => <option key={a.id} value={a.last4!}>{a.name}</option>)}</select></label>}
        <div className="pairs">
          <label><span>Account</span><select id="e-acc" value={v.accountId ?? ''} onChange={(e) => set({ accountId: e.target.value || null })}><option value="">Not sure</option>{state.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <label><span>Date</span><input id="e-date" type="date" max={today} value={v.date} onChange={(e) => e.target.value && set({ date: e.target.value })} /></label>
        </div>
        <label><span>{loan ? 'Who is it with?' : 'Shop or person'}</span><input id="e-shop" list={loan ? 'e-people' : undefined} maxLength={80} value={v.merchant} onChange={(e) => set({ merchant: e.target.value })} /></label>
        {loan && <datalist id="e-people">{people.map((n) => <option key={n} value={n} />)}</datalist>}
        {state.members.length > 1 && <label><span>Whose</span><select id="e-who" value={v.memberId} onChange={(e) => set({ memberId: e.target.value })}>{state.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
        <label><span>Note</span><input id="e-note" maxLength={300} value={v.note} onChange={(e) => set({ note: e.target.value })} /></label>
        {(t.source !== 'manual' || t.bank) && !t.gone && <p className="hint">What you change here stays, even when another email or statement mentions this payment.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="acts">
          <button className="btn main">Save changes</button>
          <button type="button" className="btn" onClick={() => ref.current?.close()}>Cancel</button>
          {t.gone ? <button type="button" className="link" onClick={async () => { if (await run(() => api.edit(t.id, { removed: false }), 'Put back')) close(); }}>Put it back</button> : <button type="button" className="link danger" onClick={async () => { if (await run(() => api.edit(t.id, { removed: true }), 'Removed', () => api.edit(t.id, { removed: false }))) close(); }}>Remove</button>}
        </div>
      </form>
    </dialog>
  );
}
