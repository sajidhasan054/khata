import { useState } from 'react';
import { addMonths, daysIn, monthOf } from '@/lib/dates';
import { dayFull, dayShort, monthName, monthShort, takaRound, takaShort } from '@/lib/format';
import { loans, pace, places, returnsIn } from '@/lib/board';
import { investTotals, standing } from '@/lib/invest';
import { INVESTED, LOANS, previous, summarize, trend } from '@/lib/ledger';
import type { EntryFilter, Shared } from './App';

/** Round steps for a scale that starts at zero. */
export function scale(top: number) {
  const step = [1, 2, 2.5, 5, 10].map((m) => m * 10 ** Math.floor(Math.log10(top / 3))).find((x) => top / x <= 4) ?? top;
  const max = Math.ceil(top / step) * step;
  return { max, marks: Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step) };
}

interface Props extends Shared { cash: Map<string, number>; month: string; who: string | null; name: (id: string) => string; go: (t: 'entries' | 'invest' | 'add', f?: EntryFilter) => void }

export function Board(p: Props) {
  return (
    <div className="board">
      <Pace {...p} />
      <Kinds {...p} />
      <div className="stack"><Places {...p} /></div>
      <div className="stack">{p.state.members.length > 1 && !p.who && <People {...p} />}<Owned {...p} /><Loans {...p} /></div>
    </div>
  );
}

/** The month's spending building up day by day, against the month before. */
function Pace({ state, cash, month, who, today }: Props) {
  const [at, setAt] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const f = { memberId: who };
  const last = addMonths(month, -1);
  const now = pace(state.txns, month, today, cash, f);
  const was = pace(state.txns, last, today, cash, f);
  const days = Math.max(daysIn(month), was.length);
  const { max, marks } = scale(Math.max(100, ...now, ...was));
  const x = (d: number) => ((d - 1) / (days - 1)) * 100;
  const y = (n: number) => 100 - (Math.max(0, n) / max) * 100;
  const line = (a: number[]) => a.map((n, i) => `${i ? 'L' : 'M'}${x(i + 1).toFixed(2)} ${y(n).toFixed(2)}`).join('');
  const on = at ?? now.length;
  const value = (a: number[], d: number) => (d <= a.length ? takaRound(a[d - 1]) : d > daysIn(a === now ? month : last) ? 'no such day' : 'not yet');
  const from = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.min(days, Math.max(1, Math.round(((e.clientX - r.left) / r.width) * (days - 1)) + 1))); };
  if (!now.at(-1) && !was.at(-1)) return null;
  return (
    <section className="panel wide">
      <header><h2>Spending through the month</h2><button className="link" onClick={() => setTable(!table)}>{table ? 'Show chart' : 'Show as table'}</button></header>
      {table ? (
        <table>
          <thead><tr><th>Up to day</th><th>{monthName(month)}</th><th>{monthName(last)}</th></tr></thead>
          <tbody>{[5, 10, 15, 20, 25, days].map((d) => <tr key={d}><th>{d}</th><td>{value(now, d)}</td><td>{value(was, d)}</td></tr>)}</tbody>
        </table>
      ) : <>
        <div className="legend"><span><i className="c-out" />{monthName(month)}</span><span><i className="c-was" />{monthName(last)}</span><output>By day {on}: {value(now, on)}, against {value(was, on)}</output></div>
        <div className="plot">
          {marks.map((n) => <span key={n} className="grid" style={{ bottom: `${(n / max) * 100}%` }}><b>{takaShort(n)}</b></span>)}
          <div className="lines2" role="slider" tabIndex={0} aria-label="Day of the month" aria-valuemin={1} aria-valuemax={days} aria-valuenow={on} aria-valuetext={`Day ${on}: ${value(now, on)}, last month ${value(was, on)}`}
            onPointerMove={from} onPointerDown={from} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
            onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); setAt(Math.min(days, Math.max(1, on + d))); } }}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path className="was" d={line(was)} /><path className="now" d={line(now)} /></svg>
            <i className="at" style={{ left: `${x(on)}%` }} />
            {on <= was.length && <i className="dot c-was" style={{ left: `${x(on)}%`, top: `${y(was[on - 1])}%` }} />}
            {on <= now.length && <i className="dot c-out" style={{ left: `${x(on)}%`, top: `${y(now[on - 1])}%` }} />}
          </div>
          {[1, 10, 20, days].map((d) => <span key={d} className="day-n" style={{ left: `${x(d)}%` }}>{d}</span>)}
        </div>
      </>}
    </section>
  );
}

/** The biggest categories, each over six months, so a slow climb is visible. */
function Kinds({ state, cash, month, who, name, go }: Props) {
  const [table, setTable] = useState(false);
  const [tip, setTip] = useState<{ id: string; m: number } | null>(null);
  const all = trend(state.txns, month, 6, cash, { memberId: who });
  const first = all.findIndex((d) => d.spent || d.income);
  const data = first < 0 ? all : all.slice(Math.min(first, 4));
  const total = new Map<string, number>();
  for (const d of data) for (const [id, n] of d.byCategory) total.set(id, (total.get(id) ?? 0) + n);
  const ids = [...total].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([id]) => id);
  if (!ids.length) return null;
  const at = (id: string, m: number) => data[m].byCategory.get(id) ?? 0;
  return (
    <section className="panel wide">
      <header><h2>Biggest categories over time</h2><button className="link" onClick={() => setTable(!table)}>{table ? 'Show charts' : 'Show as table'}</button></header>
      {table ? (
        <div className="scroll"><table>
          <thead><tr><th>Category</th>{data.map((d) => <th key={d.month}>{monthShort(d.month)}</th>)}</tr></thead>
          <tbody>{ids.map((id) => <tr key={id}><th>{name(id)}</th>{data.map((d, m) => <td key={d.month}>{takaRound(at(id, m))}</td>)}</tr>)}</tbody>
        </table></div>
      ) : <>
        <ul className="minis">
          {ids.slice(0, 6).map((id) => {
            const top = Math.max(1, ...data.map((_, m) => at(id, m)));
            const m = tip?.id === id ? tip.m : data.length - 1;
            return (
              <li key={id}>
                <h3><button className="link" onClick={() => go('entries', { categoryId: id })}>{name(id)}</button></h3>
                <p>{takaRound(at(id, m))} <small>in {monthName(data[m].month)}</small></p>
                <div className="mini" onPointerLeave={() => setTip(null)}>
                  {data.map((d, k) => <span key={d.month} data-on={k === m} role="img" aria-label={`${monthName(d.month)}: ${takaRound(at(id, k))}`} onPointerEnter={() => setTip({ id, m: k })} onPointerDown={() => setTip({ id, m: k })}><i style={{ height: `calc((100% - 22px) * ${Math.max(0, at(id, k)) / top})` }} /><b>{monthShort(d.month)}</b></span>)}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="hint">Each chart has its own height, so compare months within one, not one chart with another.</p>
      </>}
    </section>
  );
}

function Places({ state, month, who }: Props) {
  const list = places(state.txns, month, { memberId: who });
  if (!list.length) return null;
  return (
    <section className="panel">
      <header><h2>Where the most went</h2></header>
      <ul className="rank">{list.map((p) => <li key={p.name}><span>{p.name}<small>{p.times === 1 ? 'once' : `${p.times} times`}</small></span><b>{takaRound(p.total)}</b><span className="bar" aria-hidden="true"><i style={{ width: `${(p.total / list[0].total) * 100}%` }} /></span></li>)}</ul>
    </section>
  );
}

function People({ state, cash, month, today }: Props) {
  const rows = state.members.map((m) => ({ m, s: summarize(state.txns, month, cash, { memberId: m.id }), b: previous(state.txns, month, today, cash, { memberId: m.id }) }));
  if (!rows.some((r) => r.s.spent || r.s.income)) return null;
  const last = monthName(addMonths(month, -1));
  const day = rows[0].b.throughDay;
  return (
    <section className="panel">
      <header><h2>Each of you</h2></header>
      <div className="scroll"><table>
        <thead><tr><th>Name</th><th>Came in</th><th>Went out</th><th>{day ? `${last}, to day ${day}` : `Out in ${last}`}</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.m.id}><th>{r.m.name}</th><td>{takaRound(r.s.income)}</td><td>{takaRound(r.s.spent)}</td><td>{takaRound(r.b.summary.spent)}</td></tr>)}</tbody>
      </table></div>
      <p className="hint">Spending belongs to whoever&apos;s card or account paid.</p>
    </section>
  );
}

function Owned({ state, month, who, today, go }: Props) {
  const mine = state.investments.filter((i) => !i.removed && (!who || i.memberId === who));
  const t = investTotals(mine, today);
  const back = returnsIn(state.txns, month, { memberId: who });
  const next = mine.map((i) => ({ i, s: standing(i, today) })).filter((x) => x.s.state === 'active' && x.s.end).sort((a, b) => a.s.end!.localeCompare(b.s.end!))[0];
  const put = summarize(state.txns, month, new Map(), { memberId: who }).invested;
  if (!t.active && !back && !put) return null;
  return (
    <section className="panel">
      <header><h2>Investments</h2><button className="link" onClick={() => go('invest')}>See them all</button></header>
      <dl className="facts">
        {t.active > 0 && <><dt>Worth now</dt><dd className="lead-n">{takaRound(t.worth)}</dd></>}
        {t.gainOn > 0 && <><dt>{t.gain < 0 ? 'Loss so far' : 'Gain so far'}</dt><dd>{takaRound(Math.abs(t.gain))}</dd></>}
        <dt>Dividends and profit, 12 months to {monthShort(month)}</dt><dd>{takaRound(back)}</dd>
        {put > 0 && <><dt>Put in during {monthName(month)}</dt><dd><button className="link" onClick={() => go('entries', { categoryId: INVESTED, month })}>{takaRound(put)}</button></dd></>}
        {next && <><dt>{next.i.name} ends</dt><dd>{dayFull(next.s.end!)}</dd></>}
      </dl>
    </section>
  );
}

function Loans({ state, who, go }: Props) {
  const all = loans(state.txns, { memberId: who });
  const open = all.filter((l) => l.owed);
  const done = all.length - open.length;
  const sum = (sign: number) => open.filter((l) => l.owed * sign > 0).reduce((n, l) => n + Math.abs(l.owed), 0);
  return (
    <section className="panel">
      <header><h2>Loans</h2>{all.length > 0 && <button className="link" onClick={() => go('entries', { categoryId: LOANS })}>See entries</button>}</header>
      {!all.length ? <><p>Lent someone money? Write it down under Add as &ldquo;Loan to someone&rdquo;. What they still owe shows here, and it never counts as spending.</p><p><button className="btn" onClick={() => go('add')}>Add a loan</button></p></> : <>
        <p className="lead-n">{sum(1) ? `${takaRound(sum(1))} owed to you` : sum(-1) ? `You owe ${takaRound(sum(-1))}` : 'All paid back'}</p>
        {sum(1) > 0 && sum(-1) > 0 && <p>You owe {takaRound(sum(-1))}.</p>}
        <ul className="rank">{open.map((l) => (
          <li key={l.person}><span>{l.person}<small>{l.owed > 0 ? `${takaRound(l.given)} given, ${takaRound(l.back)} back` : `${takaRound(l.back)} from them, ${takaRound(l.given)} to them`}, last on {dayShort(l.last)}</small></span><b>{l.owed > 0 ? takaRound(l.owed) : <>you owe {takaRound(-l.owed)}</>}</b></li>
        ))}</ul>
        {done > 0 && <p className="hint">{done === 1 ? '1 person has' : `${done} people have`} nothing left to settle.</p>}
      </>}
    </section>
  );
}
