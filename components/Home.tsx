import { useState } from 'react';
import { Board, scale } from './Board';
import { addMonths, monthOf } from '@/lib/dates';
import { monthLong, monthName, monthShort, takaRound, takaShort } from '@/lib/format';
import { cashBook, INVESTED, LOANS, previous, summarize, trend, UNEXPLAINED_CARD, UNSORTED, type MonthSummary } from '@/lib/ledger';
import type { EntryFilter, Shared } from './App';
import { needsLook } from './Check';

interface Props extends Shared {
  cash: Map<string, number>; month: string; setMonth: (m: string) => void; who: string | null; setWho: (w: string | null) => void;
  go: (t: 'add' | 'entries' | 'check' | 'invest', f?: EntryFilter) => void;
}

const change = (now: number, before: number) => {
  const d = now - before;
  if (!before) return null;
  const pct = Math.round((Math.abs(d) / before) * 100);
  return pct === 0 ? 'about the same' : `${pct}% ${d > 0 ? 'more' : 'less'}`;
};

export function Home({ state, api, run, cash, month, setMonth, who, setWho, go, today }: Props) {
  const f = { memberId: who };
  const s = summarize(state.txns, month, cash, f);
  const { summary: before, throughDay } = previous(state.txns, month, today, cash, f);
  const prevName = monthName(addMonths(month, -1));
  const versus = throughDay ? `the first ${throughDay} days of ${prevName}` : prevName;
  const left = s.income - s.spent - s.invested - s.lent + s.repaid;
  const purse = cashBook(state.txns, month);
  const cashy = purse.inHand > 0 || purse.taken > 0 || purse.paid > 0;
  const aside = s.invested || s.lent;
  const name = (id: string) => (id === UNEXPLAINED_CARD ? 'Card spending not explained yet' : id === UNSORTED ? 'Not sorted yet' : state.categories.find((c) => c.id === id)?.name ?? 'Other');

  const ids = [...new Set([...s.byCategory.keys(), ...before.byCategory.keys()])];
  const rows = ids.map((id) => ({ id, now: s.byCategory.get(id) ?? 0, was: before.byCategory.get(id) ?? 0 })).sort((a, b) => b.now - a.now || b.was - a.was);
  const max = Math.max(1, ...rows.map((r) => Math.max(r.now, r.was)));

  const income = new Map<string, number>();
  for (const t of state.txns) if (t.status === 'counted' && t.type === 'income' && monthOf(t.date) === month && (!who || t.memberId === who)) {
    const k = t.categoryId ?? UNSORTED;
    income.set(k, (income.get(k) ?? 0) + t.amount);
  }
  const held = needsLook(state).filter((t) => t.status === 'review' && monthOf(t.date) === month);
  const diff = change(s.spent, before.spent);

  return (
    <>
      <header className="top">
        <div className="months">
          <button aria-label="Month before" onClick={() => setMonth(addMonths(month, -1))}>‹</button>
          <h1>{monthLong(month)}</h1>
          <button aria-label="Month after" disabled={month >= monthOf(today)} onClick={() => setMonth(addMonths(month, 1))}>›</button>
        </div>
        {state.members.length > 1 && (
          <div className="seg" role="group" aria-label="Whose money">
            <button aria-pressed={!who} onClick={() => setWho(null)}>Both</button>
            {state.members.map((m) => <button key={m.id} aria-pressed={who === m.id} onClick={() => setWho(m.id)}>{m.name}</button>)}
          </div>
        )}
      </header>

      <section className="book" aria-label={`Money in and out, ${monthLong(month)}`}>
        <div className="page in">
          <h2><span lang="bn">জমা</span> Came in</h2>
          <p className="big">{takaRound(s.income)}</p>
          <ul className="lines">
            {[...income].sort((a, b) => b[1] - a[1]).map(([id, n]) => <li key={id}><span>{name(id)}</span><span>{takaRound(n)}</span></li>)}
            {!income.size && <li className="none">No income recorded this month</li>}
          </ul>
          <dl className="left">
            {s.invested > 0 && <><dt>Put into investments</dt><dd><button className="link" onClick={() => go('entries', { categoryId: INVESTED, month })}>{takaRound(s.invested)}</button></dd></>}
            {s.lent > 0 && <><dt>Loans given</dt><dd><button className="link" onClick={() => go('entries', { categoryId: LOANS, month })}>{takaRound(s.lent)}</button></dd></>}
            {s.repaid > 0 && <><dt>Loans paid back</dt><dd><button className="link" onClick={() => go('entries', { categoryId: LOANS, month })}>{takaRound(s.repaid)}</button></dd></>}
            <dt>{left < 0 ? aside ? 'Went out beyond what came in' : 'Spent more than came in' : 'Left over'}</dt>
            <dd>{takaRound(Math.abs(left))}</dd>
          </dl>
        </div>
        <div className="page out">
          <h2><span lang="bn">খরচ</span> Went out</h2>
          <p className="big">{takaRound(s.spent)}</p>
          <p className="vs">{diff ? `${diff[0].toUpperCase()}${diff.slice(1)} than ${versus}`.replace('About the same than', 'About the same as') : `Nothing recorded for ${versus}`}</p>
          <ul className="cats">
            {rows.map((r) => (
              <li key={r.id}>
                <button onClick={() => go('entries', { categoryId: r.id, month })} title={`${name(r.id)}: ${takaRound(r.now)}, ${versus}: ${takaRound(r.was)}`}>
                  <span className="n">{name(r.id)}</span>
                  <span className="a">{takaRound(r.now)}</span>
                  <span className="bar" aria-hidden="true">
                    <i className={r.id === UNEXPLAINED_CARD ? 'hatch' : ''} style={{ width: `${(Math.max(0, r.now) / max) * 100}%` }} />
                    {r.was > 0 && <em style={{ left: `${(r.was / max) * 100}%` }} />}
                  </span>
                  <span className="w">{r.was ? `was ${takaRound(r.was)}` : 'new'}</span>
                </button>
              </li>
            ))}
            {!rows.length && <li className="none">Nothing spent yet. Add your first expense.</li>}
          </ul>
          {rows.some((r) => r.was > 0) && <p className="key"><i aria-hidden="true" /> The upright mark is {versus}</p>}
        </div>
        {(held.length > 0 || cashy || s.unexplainedCard > 0) && (
          <div className="page asks">
            {cashy && (
              <div className="purse">
                <h2>Cash in hand{month < monthOf(today) ? ` at the end of ${monthName(month)}` : ''}</h2>
                <p className="big">{takaRound(purse.inHand)}</p>
                <dl>
                  <dt>Taken out in {monthName(month)}</dt><dd>{takaRound(purse.taken)}</dd>
                  {purse.received > 0 && <><dt>Received in cash</dt><dd>{takaRound(purse.received)}</dd></>}
                  <dt>Paid in cash</dt><dd>{takaRound(purse.paid)}</dd>
                </dl>
                <p>Taking out cash is not spending. It counts once you write down what you paid for, such as a rickshaw or a doctor.</p>
                <button className="btn" onClick={() => go('add')}>Add a cash expense</button>
              </div>
            )}
            {s.unexplainedCard > 0 && (
              <div>
                <h2>What did {takaRound(s.unexplainedCard)} on your credit card buy?</h2>
                <p>You paid {takaRound(s.billed)} in card bills this month, and your bank sent no alert for this part of it. Add the card&apos;s statement and each purchase moves to its own day and category. Nothing is counted twice.</p>
                <button className="btn" onClick={() => go('add', { statement: true })}>Add the statement</button>
              </div>
            )}
            {held.length > 0 && (
              <div>
                <h2>{held.length === 1 ? '1 entry is' : `${held.length} entries are`} waiting for you</h2>
                <p>They may already be counted, or need an amount. They stay out of these totals until you decide.</p>
                <button className="btn" onClick={() => go('check')}>Check them</button>
              </div>
            )}
          </div>
        )}
      </section>

      <Board {...{ state, api, run, today, cash, month, who, name, go }} />
      <Trend data={trend(state.txns, monthOf(today), 12, cash, f)} month={month} setMonth={setMonth} running={monthOf(today)} />
    </>
  );
}

function Trend({ data, month, setMonth, running }: { data: MonthSummary[]; month: string; setMonth: (m: string) => void; running: string }) {
  const [tip, setTip] = useState<string | null>(null);
  const [table, setTable] = useState(false);
  const first = data.findIndex((d) => d.income || d.spent);
  const shown = data.slice(first < 0 ? -6 : Math.min(first, 6));
  const top = Math.max(1, ...shown.flatMap((d) => [d.income, d.spent]));
  const { max, marks } = scale(top);
  const full = shown.filter((d) => d.month !== running && (d.income || d.spent));
  const avg = full.length ? full.reduce((n, d) => n + d.spent, 0) / full.length : 0;
  const on = shown.find((d) => d.month === (tip ?? month));

  return (
    <section className="trend panel">
      <header>
        <h2>Month by month</h2>
        <button className="link" onClick={() => setTable(!table)}>{table ? 'Show chart' : 'Show as table'}</button>
      </header>
      {avg > 0 && <p>You spend {takaRound(avg)} in a usual month.</p>}
      {table ? (
        <table>
          <thead><tr><th>Month</th><th>Came in</th><th>Went out</th><th>Difference</th></tr></thead>
          <tbody>{[...shown].reverse().map((d) => <tr key={d.month}><th>{monthShort(d.month)} {d.month.slice(2, 4)}</th><td>{takaRound(d.income)}</td><td>{takaRound(d.spent)}</td><td>{takaRound(d.income - d.spent)}</td></tr>)}</tbody>
        </table>
      ) : (
        <>
          <div className="legend">
            <span><i className="c-in" />Came in</span><span><i className="c-out" />Went out</span>
            {on && <output>{monthLong(on.month)}: {takaRound(on.income)} in, {takaRound(on.spent)} out{on.month === running ? ' so far' : ''}</output>}
          </div>
          <div className="plot">
            {marks.map((n) => <span key={n} className="grid" style={{ bottom: `${(n / max) * 100}%` }}><b>{takaShort(n)}</b></span>)}
            <div className="cols">
              {shown.map((d) => (
                <button key={d.month} aria-pressed={d.month === month} aria-label={`${monthLong(d.month)}: ${takaRound(d.income)} in, ${takaRound(d.spent)} out`}
                  onClick={() => { setMonth(d.month); window.scrollTo({ top: 0, behavior: 'smooth' }); }} onPointerEnter={() => setTip(d.month)} onPointerLeave={() => setTip(null)} onFocus={() => setTip(d.month)} onBlur={() => setTip(null)}>
                  <span className="pair"><i className="c-in" style={{ height: `${(d.income / max) * 100}%` }} /><i className="c-out" style={{ height: `${(Math.max(0, d.spent) / max) * 100}%` }} /></span>
                  <span className="m">{monthShort(d.month)}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
