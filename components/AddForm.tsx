import { useEffect, useMemo, useRef, useState } from 'react';
import { finds, INVEST_WORDS, LOAN_WORDS } from '@/lib/categories';
import { loans } from '@/lib/board';
import { addDays } from '@/lib/dates';
import { dayShort, newId, taka, toPoisha } from '@/lib/format';
import { addEntry } from '@/lib/service';
import type { AccountKind, NewEntry, TxnType } from '@/lib/types';
import type { Shared } from './App';
import { Statement } from './Statement';

interface Props extends Shared { statement?: boolean; add: (e: NewEntry) => Promise<void>; setToast: (t: { text: string; undo?: () => void }) => void }
const KINDS: [TxnType, string][] = [['expense', 'Spent'], ['income', 'Received'], ['cash_withdrawal', 'Took out cash']];

export function AddForm({ state, api, run, add, setToast, today, statement }: Props) {
  const [type, setType] = useState<TxnType>('expense');
  const [amount, setAmount] = useState('');
  const [cat, setCat] = useState<string | null>(null);
  const [find, setFind] = useState('');
  const [into, setInto] = useState('');
  const [person, setPerson] = useState('');
  const [account, setAccount] = useState('cash');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [paste, setPaste] = useState('');
  const [more, setMore] = useState(false);
  const [fresh, setFresh] = useState<{ name: string; kind: AccountKind } | null>(null);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!statement) first.current?.focus({ preventScroll: true }); }, [statement]);

  // Most used first, so the usual tap is near the top.
  const cats = useMemo(() => {
    const uses = new Map<string, number>();
    for (const t of state.txns) if (t.categoryId && t.source === 'manual') uses.set(t.categoryId, (uses.get(t.categoryId) ?? 0) + 1);
    return state.categories.filter((c) => c.kind === (type === 'income' || type === 'loan_in' ? 'income' : 'expense')).sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0));
  }, [state, type]);
  const investing = type === 'investment';
  const loan = type === 'loan_out' || type === 'loan_in';
  const inward = type === 'income' || type === 'loan_in';
  const spending = type === 'expense' || investing || type === 'loan_out';
  const shown = cats.filter((c) => finds(find, c.name, c.id));
  const offerInvest = spending && finds(find, INVEST_WORDS);
  const offerLoan = finds(find, LOAN_WORDS);
  const people = useMemo(() => loans(state.txns), [state.txns]);
  const theirs = people.find((l) => l.person.toLowerCase() === person.trim().toLowerCase());
  const held = [...new Set(state.investments.filter((i) => !i.removed && !i.closed).map((i) => `${i.name}${i.last4 ? ` ending ${i.last4}` : ''}`))];
  // Cash first, then what this person uses most, then the other person's.
  const accounts = useMemo(() => {
    const uses = new Map<string, number>();
    for (const t of state.txns) if (t.accountId) uses.set(t.accountId, (uses.get(t.accountId) ?? 0) + (t.source === 'manual' && t.memberId === state.me ? 100 : 1));
    const rank = (a: (typeof state.accounts)[number]) => (a.kind === 'cash' ? 0 : a.memberId === state.me ? 1 : 2);
    return state.accounts.filter((a) => type !== 'cash_withdrawal' || a.kind !== 'cash').sort((a, b) => rank(a) - rank(b) || (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0));
  }, [state, type]);
  const FEW = 5;
  const methods = more || accounts.length <= FEW + 1 ? accounts : accounts.filter((a, i) => i < FEW || a.id === account);

  /** What this person writes down again and again, like the rickshaw to work. */
  const usual = useMemo(() => {
    const seen = new Map<string, { t: (typeof state.txns)[number]; n: number }>();
    for (const t of state.txns) {
      if (t.source !== 'manual' || t.status !== 'counted' || t.type !== 'expense' || t.memberId !== state.me || !t.categoryId || t.date < addDays(today, -60)) continue;
      const k = `${t.amount}|${t.categoryId}|${t.accountId}|${t.note.toLowerCase()}`;
      const was = seen.get(k);
      seen.set(k, { t: was && was.t.createdAt > t.createdAt ? was.t : t, n: (was?.n ?? 0) + 1 });
    }
    return [...seen.values()].sort((a, b) => b.n - a.n || b.t.createdAt.localeCompare(a.t.createdAt)).slice(0, 4).map((x) => x.t);
  }, [state, today]);

  const pick = (t: TxnType) => { setType(t); setCat(null); setFind(''); setInto(''); setPerson(''); setAccount(t === 'cash_withdrawal' ? '' : 'cash'); setError(''); };

  /** No category means investments. */
  const choose = (id: string | null) => { setCat(id); setType(id ? (inward ? 'income' : 'expense') : 'investment'); setInto(''); setError(''); };
  const lend = () => { setCat(null); setType(inward ? 'loan_in' : 'loan_out'); setError(''); };

  async function addMethod() {
    if (!fresh?.name.trim()) return;
    const id = newId();
    if (await run(() => api.addAccount(id, fresh.name.trim(), fresh.kind), 'Added')) { setAccount(id); setFresh(null); setMore(false); }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const n = toPoisha(amount);
    if (n <= 0) return setError('Enter an amount above zero.');
    if (type !== 'cash_withdrawal' && !investing && !loan && !cat) return setError('Pick a category.');
    if (loan && !person.trim()) return setError('Write the name of the person.');
    setSaving(true);
    setError('');
    try {
      const entry: NewEntry = { id: newId(), date, amount: n, type, categoryId: cat, accountId: account || null, merchant: loan ? person.trim() : investing || cat === 'dividend' ? into : '', note: note.trim() };
      const waits = addEntry(state, entry, state.me, '').txns[0]?.status === 'review';
      await add(entry);
      setToast({ text: waits ? 'Saved, but it looks like one you already have. See To check.' : `Saved ${taka(n)}${investing ? ' as an investment' : loan ? ` ${type === 'loan_in' ? 'from' : 'to'} ${person.trim()}` : cat ? ` for ${cats.find((c) => c.id === cat)?.name}` : ' in cash'}`, undo: () => void run(() => api.edit(entry.id, { removed: true }), 'Removed') });
      setAmount(''); setNote(''); setCat(null); setFind(''); setInto(''); setPerson(''); if (type !== 'cash_withdrawal') setType(inward ? 'income' : 'expense');
    } catch (err) { setError((err as Error).message); } finally { setSaving(false); }
  }

  return (
    <div className="narrow">
      <h1>Add an entry</h1>
      <form className="add" onSubmit={save} noValidate>
        <div className="seg wide" role="group" aria-label="Kind of entry">
          {KINDS.map(([k, n]) => <button type="button" key={k} aria-pressed={type === k || (k === 'expense' && spending) || (k === 'income' && inward)} onClick={() => pick(k)}>{n}</button>)}
        </div>
        <label className="amount"><span>Amount</span><b aria-hidden="true">৳</b><input id="amount" inputMode="decimal" autoComplete="off" placeholder="0" ref={first} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        {type === 'expense' && !amount && usual.length > 0 && (
          <fieldset><legend>Same as before</legend>
            <div className="chips">{usual.map((t) => <button type="button" key={t.id} onClick={() => { setAmount(String(t.amount / 100)); setCat(t.categoryId); setAccount(t.accountId ?? ''); setNote(t.note); setError(''); }}>{t.note || state.categories.find((c) => c.id === t.categoryId)?.name} {taka(t.amount)}</button>)}</div>
          </fieldset>
        )}
        <fieldset className="methods"><legend>{spending ? 'Paid with' : inward ? 'Received in' : 'Taken from'}</legend>
          <div className="chips">
            {methods.map((a) => <button type="button" key={a.id} aria-pressed={account === a.id} onClick={() => { setAccount(a.id); setFresh(null); }}>{a.name}</button>)}
            {(more || type === 'cash_withdrawal') && <button type="button" aria-pressed={!account} onClick={() => setAccount('')}>Not sure</button>}
            {!more ? <button type="button" className="plain" onClick={() => setMore(true)}>More</button> : <button type="button" className="plain" aria-expanded={!!fresh} onClick={() => setFresh(fresh ? null : { name: '', kind: 'wallet' })}>Add a new one</button>}
          </div>
          {fresh && (
            <div className="fresh">
              <label><span>Its name</span><input id="m-name" maxLength={40} autoComplete="off" placeholder="Nagad" value={fresh.name} onChange={(e) => setFresh({ ...fresh, name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void addMethod(); } }} /></label>
              <label><span>Kind</span><select id="m-kind" value={fresh.kind} onChange={(e) => setFresh({ ...fresh, kind: e.target.value as AccountKind })}><option value="wallet">Mobile wallet</option><option value="card">Credit card</option><option value="bank">Bank or debit card</option></select></label>
              <button type="button" className="btn" disabled={!fresh.name.trim()} onClick={addMethod}>Add</button>
            </div>
          )}
        </fieldset>
        {type !== 'cash_withdrawal' && (
          <fieldset><legend>{inward ? 'Where from?' : 'What for?'}</legend>
            <input id="find" type="search" className="find" aria-label="Search categories" placeholder="Search categories" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (find && shown.length) choose(shown[0].id); else if (find && offerInvest) choose(null); else if (find && offerLoan) lend(); } }} />
            <div className="chips">
              {shown.map((c) => <button type="button" key={c.id} aria-pressed={cat === c.id} onClick={() => choose(c.id)}>{c.name}</button>)}
              {offerInvest && <button type="button" aria-pressed={investing} onClick={() => choose(null)}>Investments</button>}
              {offerLoan && <button type="button" aria-pressed={loan} onClick={lend}>{inward ? 'Loan paid back' : 'Loan to someone'}</button>}
            </div>
            {!shown.length && !offerInvest && !offerLoan && <p className="hint">No category matches. You can make a new one in Setup.</p>}
            {loan && <>
              <label><span>{inward ? 'Who paid you?' : 'Who is it for?'}</span><input id="person" list="people" maxLength={80} autoComplete="off" value={person} onChange={(e) => { setPerson(e.target.value); setError(''); }} /></label>
              <datalist id="people">{people.map((l) => <option key={l.person} value={l.person} />)}</datalist>
              <p className="hint">{theirs?.owed ? `${theirs.person} ${theirs.owed > 0 ? `owes you ${taka(theirs.owed)}` : `is owed ${taka(-theirs.owed)} by you`} now. ` : ''}{inward ? 'Not counted as income. Use this too when you borrow money.' : 'Not counted as spending. Use this too when you pay back money you borrowed.'}</p>
            </>}
            {cat === 'dividend' && <label><span>From which investment?</span><select id="into" value={into} onChange={(e) => setInto(e.target.value)}><option value="">Another one, or not sure</option>{held.map((n) => <option key={n}>{n}</option>)}</select></label>}
            {investing && <>
              <label><span>Which investment?</span><select id="into" value={into} onChange={(e) => setInto(e.target.value)}><option value="">Another one, or not sure</option>{held.map((n) => <option key={n}>{n}</option>)}</select></label>
              <p className="hint">This money is still yours, so it stays out of your spending. It does not change the amounts under Invested.</p>
            </>}
          </fieldset>
        )}
        {type === 'cash_withdrawal' && <p className="hint">This goes to your cash in hand, not your spending. Add what you pay for with it under Spent, paid with Cash.</p>}
        <div className="pairs">
          <label><span>Date</span><input id="date" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value || today)} /></label>
          <label><span>Note, if you want one</span><input id="note" value={note} maxLength={300} placeholder={investing ? 'Shares bought through my broker' : type === 'expense' ? 'Rickshaw to office' : ''} onChange={(e) => setNote(e.target.value)} /></label>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn main" disabled={saving}>{saving ? 'Saving' : date === today ? 'Save' : `Save for ${dayShort(date)}`}</button>
      </form>
      <details className="paste">
        <summary>Paste a bank or bKash message instead</summary>
        <p>Copy the SMS, paste it here, and the amount, date and account are read from it.</p>
        <label><span>Message</span><textarea id="paste" rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} /></label>
        <button className="btn" disabled={paste.trim().length < 5} onClick={async () => { if (await run(() => api.paste(paste), 'Message read. See Entries or To check.')) setPaste(''); }}>Read this message</button>
      </details>
      <Statement {...{ state, api, run, today }} open={statement} />
    </div>
  );
}
