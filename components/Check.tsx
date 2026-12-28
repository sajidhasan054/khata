import { useState } from 'react';
import { accountName, dayShort, newId, taka, title, TYPE_NAME } from '@/lib/format';
import { INVESTED, LOANS } from '@/lib/ledger';
import { isMove } from '@/lib/parse';
import type { Resolution, State, Txn, TxnType } from '@/lib/types';
import type { Shared } from './App';

const unsorted = (t: Txn) => t.status === 'counted' && !t.categoryId && (t.type === 'expense' || t.type === 'income');
export const needsLook = (s: State) => s.txns.filter((t) => t.status === 'review' || unsorted(t)).sort((a, b) => b.date.localeCompare(a.date));

const from = (t: Txn, s: State) => {
  const who = s.members.find((m) => m.id === t.memberId)?.name ?? '';
  return t.source === 'manual' ? `Written down by ${who}` : t.source === 'email' ? `From ${who}'s email` : t.source === 'statement' ? 'From a card statement' : `From a message ${who} pasted`;
};

function Side({ t, s, held }: { t: Txn; s: State; held?: boolean }) {
  return (
    <div className="side">
      <p className="tag">{held ? 'Waiting' : 'Already counted'}</p>
      <p className="amt">{taka(t.amount)}</p>
      <p><b>{title(t, s.categories)}</b></p>
      <p>{dayShort(t.date)}{t.time ? ` at ${t.time}` : ''}, {accountName(t.accountId, s.accounts).replace('Account not known', 'account not known')}</p>
      <p>{from(t, s)}</p>
    </div>
  );
}

/** Paying a card is not spending: its purchases are. So a bill needs to know its card, and nothing else. */
function Bill({ t, state, api, run, close }: Shared & { t: Txn; close: () => void }) {
  const cards = state.accounts.filter((a) => a.kind === 'card' && a.last4);
  const end = isMove(t.merchant) ? t.merchant.match(/••(\d{4})$/)?.[1] ?? '' : '';
  const [other, setOther] = useState(!cards.length);
  const [name, setName] = useState('');
  const [last4, setLast4] = useState(end);
  const pay = (card: string) => run(() => api.edit(t.id, { type: 'card_payment', card }), 'Kept as a card bill');
  async function add() {
    const known = cards.find((a) => a.last4 === last4);
    if (known || await run(() => api.addAccount(newId(), `${name.trim()} ${last4}`, 'card'), 'Card added')) await pay(last4);
  }
  return (
    <div className="bill">
      <h3>Which card did it pay?</h3>
      <p>The bill is not counted as spending, only what you bought with the card. If it paid for more than the purchases we have, the rest shows as “Card spending not explained yet” until you add that card’s statement.</p>
      <div className="chips">
        {cards.map((a) => <button type="button" key={a.id} onClick={() => pay(a.last4!)}>{a.name}</button>)}
        <button type="button" className="plain" aria-expanded={other} onClick={() => setOther(!other)}>Another card</button>
        <button type="button" className="plain" onClick={close}>Cancel</button>
      </div>
      {other && (
        <form className="fresh" onSubmit={(e) => { e.preventDefault(); void add(); }}>
          <label><span>Card name</span><input id="b-name" maxLength={34} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label><span>Last 4 digits</span><input id="b-last" inputMode="numeric" maxLength={4} autoComplete="off" value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, ''))} /></label>
          <button className="btn" disabled={!name.trim() || last4.length !== 4}>Save</button>
        </form>
      )}
    </div>
  );
}

export function Check({ state, api, run, today, onEdit }: Shared & { onEdit: (t: Txn, as?: TxnType) => void }) {
  const list = needsLook(state);
  const [bill, setBill] = useState<string | null>(null);
  const review = list.filter((t) => t.status === 'review');
  const sort = list.filter(unsorted);
  const unread = state.messages.filter((m) => m.outcome === 'unread').sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)).slice(0, 20);
  const answer = (t: Txn, a: Resolution, done: string) => run(() => api.resolve(t.id, a), done);

  return (
    <div className="narrow">
      <h1>To check</h1>
      {!list.length && <p className="lead">All clear. Every entry is sorted and nothing looks counted twice.</p>}
      {review.length > 0 && <p className="lead">These stay out of your totals until you decide.</p>}
      {review.map((t) => {
        const other = state.txns.find((x) => x.id === t.matchId);
        if (t.reason === 'unsure') return (
          <article className="ask" key={t.id}>
            <h2>What was this money for?</h2>
            <p>{taka(t.amount)} left {accountName(t.accountId, state.accounts)} on {dayShort(t.date)}. {isMove(t.merchant) ? `It went to ${t.merchant.slice(12)}. We remember your answer for that account.` : 'The bank gave no reason.'}</p>
            <div className="acts">
              <button className="btn main" onClick={() => answer(t, 'transfer', 'Kept as your own money')}>Our own money, moved or saved</button>
              <button className="btn" aria-expanded={bill === t.id} onClick={() => setBill(bill === t.id ? null : t.id)}>A credit card bill</button>
              <button className="btn" onClick={() => run(() => api.edit(t.id, { type: 'investment' }), 'Kept as an investment')}>An investment</button>
              <button className="btn" onClick={() => onEdit(t, 'loan_out')}>A loan to someone</button>
              <select aria-label="It was spending. Pick a category" value="" onChange={(e) => run(() => api.edit(t.id, { categoryId: e.target.value }), 'Counted as spending')}>
                <option value="" disabled>It was spending on…</option>
                {state.categories.filter((c) => c.kind === 'expense').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            {bill === t.id && <Bill t={t} state={state} api={api} run={run} today={today} close={() => setBill(null)} />}
          </article>
        );
        if (t.reason === 'currency' || !other) return (
          <article className="ask" key={t.id}>
            <h2>What did this cost in taka?</h2>
            <p>{title(t, state.categories)}, {dayShort(t.date)}. The message only gave {t.note || 'a foreign amount'}.</p>
            <div className="acts"><button className="btn main" onClick={() => onEdit(t)}>Enter the taka amount</button><button className="btn" onClick={() => answer(t, 'ignore', 'Left out')}>Leave it out</button></div>
          </article>
        );
        const transfer = t.reason === 'transfer';
        return (
          <article className="ask" key={t.id}>
            <h2>{transfer ? 'Is this your own money moving?' : 'Is this the same payment?'}</h2>
            <div className="sides"><Side t={other} s={state} /><Side t={t} s={state} held /></div>
            <div className="acts">
              {transfer
                ? <button className="btn main" onClick={() => answer(t, 'transfer', 'Kept as a move between your accounts')}>Yes, between our accounts</button>
                : <button className="btn main" onClick={() => answer(t, 'same', 'Counted once')}>Same, count once</button>}
              <button className="btn" onClick={() => answer(t, 'different', 'Counted both')}>Different, count both</button>
            </div>
          </article>
        );
      })}
      {sort.length > 0 && (
        <section>
          <h2>Pick a category</h2>
          <p>We remember your choice for the same shop next time.</p>
          <ul className="sort">
            {sort.map((t) => (
              <li key={t.id}>
                <div><b>{title(t, state.categories)}</b><span>{TYPE_NAME[t.type]} {taka(t.amount)}, {dayShort(t.date)}</span></div>
                <select aria-label={`Category for ${title(t, state.categories)}`} value="" onChange={(e) => (e.target.value === 'bill' ? onEdit(t, 'card_payment') : e.target.value === LOANS ? onEdit(t, t.type === 'income' ? 'loan_in' : 'loan_out') : void run(() => api.edit(t.id, e.target.value === INVESTED ? { type: 'investment' } : { categoryId: e.target.value }), 'Sorted'))}>
                  <option value="" disabled>Choose</option>
                  {state.categories.filter((c) => c.kind === (t.type === 'income' ? 'income' : 'expense')).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  {t.type === 'expense' && <option value={INVESTED}>Investments, not spending</option>}
                  {t.type === 'expense' && <option value="bill">A credit card bill, not spending</option>}
                  <option value={LOANS}>{t.type === 'income' ? 'A loan paid back, not income' : 'A loan, not spending'}</option>
                </select>
              </li>
            ))}
          </ul>
        </section>
      )}
      {unread.length > 0 && (
        <details className="paste"><summary>{unread.length} {unread.length === 1 ? 'message' : 'messages'} we could not read</summary>
          <p>Nothing was added from these. If one is a payment, add it by hand.</p>
          <ul className="msgs">{unread.map((m) => <li key={m.id}><b>{m.subject || m.sender || 'Message'}</b><p>{m.snippet}</p></li>)}</ul>
        </details>
      )}
    </div>
  );
}
