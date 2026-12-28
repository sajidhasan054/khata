import { useState } from 'react';
import { dayGap, monthOf } from '@/lib/dates';
import { dayFull, taka, takaRound } from '@/lib/format';
import { returnsIn } from '@/lib/board';
import { investTotals, KIND_NAME, standing, type Standing } from '@/lib/invest';
import type { Investment, InvestmentKind } from '@/lib/types';
import type { Shared } from './App';
import { InvestDialog } from './InvestDialog';

const signed = (n: number) => `${n > 0 ? '+' : ''}${takaRound(n)}`;
const share = (gain: number, of: number) => (of > 0 ? ` (${gain > 0 ? '+' : gain < 0 ? '−' : ''}${Math.abs((gain / of) * 100).toFixed(1)}%)` : '');
const tone = (n: number) => (n > 0 ? 'up' : n < 0 ? 'down' : undefined);
const left = (days: number) => (days > 60 ? `${Math.round(days / 30.4)} months left` : days === 1 ? '1 day left' : `${days} days left`);
const GROUPS: [string, InvestmentKind[]][] = [['Deposits and certificates', ['fdr', 'dps', 'certificate', 'bond']], ['Mutual funds', ['fund']], ['Stocks', ['stocks']], ['Everything else', ['gold', 'farm', 'other']]];

function One({ i, s, today, who, onEdit }: { i: Investment; s: Standing; today: string; who?: string; onEdit: () => void }) {
  const timed = !!s.end;
  const run = s.since && s.end && s.state === 'active' ? Math.min(100, (dayGap(today, s.since) / Math.max(1, dayGap(s.end, s.since))) * 100) : null;
  const facts: [string, React.ReactNode][] = [];
  if (i.monthly) facts.push(['Paid in each month', taka(i.monthly)]);
  facts.push(['Put in', s.putIn === null ? 'Not known yet' : `${taka(s.putIn)}${s.paid ? `, ${s.paid}${i.months ? ` of ${i.months}` : ''} payments` : ''}`]);
  if (s.gain !== null && s.state !== 'waiting' && i.kind !== 'farm') facts.push([s.gain < 0 ? 'Loss so far' : 'Gain so far', <span key="g" className={tone(s.gain)}>{signed(s.gain)}{share(s.gain, s.putIn ?? 0)}</span>]);
  if (i.rate !== null) facts.push(['Rate', `${i.rate}% ${i.rateOver === 'total' ? 'over the whole term' : 'a year'}`]);
  if (i.months) facts.push(['Term', `${i.months} ${i.months === 1 ? 'month' : 'months'}`]);
  if (i.start) facts.push(['Opened', dayFull(i.start)]);
  if (timed) facts.push([s.state === 'ended' ? 'Ended' : 'Ends', `${dayFull(i.closed ?? s.end!)}${s.daysLeft !== null ? `, ${left(s.daysLeft)}` : ''}`]);
  else if (i.closed) facts.push(['Ended', dayFull(i.closed)]);
  if (timed && s.state === 'active' && s.atEnd !== null) facts.push(['At the end', `${s.atEndEstimated ? 'about ' : ''}${takaRound(s.atEnd)}, before tax`]);
  if (timed && s.state === 'active') facts.push(['Renews by itself', i.autoRenew === null ? 'Not known yet' : i.autoRenew ? 'Yes' : 'No']);
  if (i.units) facts.push(['Units', i.units.toLocaleString('en-IN')]);
  if (i.hold) facts.push(['On hold at the bank', taka(i.hold)]);
  return (
    <li className="inv">
      <button onClick={onEdit} aria-label={`Change ${i.name}`}>
        <span><b>{i.name}</b><small>{KIND_NAME[i.kind]}{i.last4 ? ` ending ${i.last4}` : ''}{who ? `, ${who}` : ''}</small></span>
        <span className="a"><b>{s.worth === null ? 'No value yet' : `${s.estimated ? 'about ' : ''}${takaRound(s.worth)}`}</b><small>{s.state === 'waiting' ? 'Not started' : s.state === 'ended' ? 'Ended' : i.asOf && i.value !== null ? `on ${dayFull(i.asOf)}` : s.estimated ? 'worked out for today' : ''}</small></span>
      </button>
      {run !== null && <div className="term" role="img" aria-label={`${Math.round(run)}% of the term has passed`}><i style={{ width: `${run}%` }} /></div>}
      <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {i.note && <p className="hint">{i.note}</p>}
      {!!i.holdings?.length && (
        <details><summary>{i.holdings.length} {i.holdings.length === 1 ? 'company' : 'companies'}</summary>
          <div className="scroll"><table><thead><tr><th>Company</th><th>Shares</th><th>Cost</th><th>Now</th><th>Gain</th></tr></thead>
            <tbody>{[...i.holdings].sort((a, b) => b.value - a.value).map((h) => <tr key={h.name}><td>{h.name}</td><td>{h.units.toLocaleString('en-IN')}</td><td>{takaRound(h.cost)}</td><td>{takaRound(h.value)}</td><td className={tone(h.value - h.cost)}>{signed(h.value - h.cost)}</td></tr>)}</tbody></table></div>
        </details>
      )}
    </li>
  );
}

export function Invest(shared: Shared) {
  const { state, today } = shared;
  const [who, setWho] = useState<string | null>(null);
  const [open, setOpen] = useState<Investment | 'new' | null>(null);
  const list = state.investments.filter((i) => !i.removed && (!who || i.memberId === who)).map((i) => ({ i, s: standing(i, today) }));
  const gone = state.investments.filter((i) => i.removed && (!who || i.memberId === who)).map((i) => ({ i, s: standing(i, today) }));
  const t = investTotals(list.map((x) => x.i), today);
  const back = returnsIn(state.txns, monthOf(today), { memberId: who });
  // What ends first needs a decision first.
  const order = (a: (typeof list)[number], b: (typeof list)[number]) => (a.s.end ?? '9').localeCompare(b.s.end ?? '9') || (b.s.worth ?? 0) - (a.s.worth ?? 0);
  const running = list.filter((x) => x.s.state !== 'ended');
  const ended = list.filter((x) => x.s.state === 'ended').sort((a, b) => (b.i.closed ?? b.s.end ?? '').localeCompare(a.i.closed ?? a.s.end ?? ''));
  const name = (id: string) => (state.members.length > 1 ? state.members.find((m) => m.id === id)?.name : undefined);
  const row = ({ i, s }: (typeof list)[number]) => <One key={i.id} i={i} s={s} today={today} who={name(i.memberId)} onEdit={() => setOpen(i)} />;

  return (
    <div className="invest">
      <div className="head"><h1>Investments</h1><button className="btn main" onClick={() => setOpen('new')}>Add an investment</button></div>
      {state.members.length > 1 && <div className="seg" role="group" aria-label="Whose" style={{ marginBottom: 18 }}><button aria-pressed={!who} onClick={() => setWho(null)}>Both</button>{state.members.map((m) => <button key={m.id} aria-pressed={who === m.id} onClick={() => setWho(m.id)}>{m.name}</button>)}</div>}
      {!list.length ? <p className="lead">Nothing here yet. DPS, fund and share statements in your email appear by themselves. Add an FDR, Sanchayapatra or anything else with the button above.</p> : (
        <dl className="sums">
          <div><dt>Worth now</dt><dd>{takaRound(t.worth)}</dd></div>
          <div><dt>Put in</dt><dd>{takaRound(t.putIn)}</dd></div>
          <div><dt>{t.gain < 0 ? 'Loss' : 'Gain'}</dt><dd className={tone(t.gain)}>{signed(t.gain)}{share(t.gain, t.gainOn)}</dd></div>
          <div><dt>Dividends and profit, last 12 months</dt><dd>{takaRound(back)}</dd></div>
          {t.noCost > 0 && <p>{t.noCost === 1 ? 'One investment has' : `${t.noCost} investments have`} no cost yet, so {t.noCost === 1 ? 'it is' : 'they are'} left out of Put in and {t.gain < 0 ? 'Loss' : 'Gain'}.</p>}
        </dl>
      )}
      {GROUPS.map(([title, kinds]) => {
        const some = running.filter((x) => kinds.includes(x.i.kind)).sort(order);
        return some.length > 0 && <section key={title}><h2>{title}<span>{takaRound(some.reduce((n, x) => n + (x.s.state === 'active' ? x.s.worth ?? 0 : 0), 0))}</span></h2><ul>{some.map(row)}</ul></section>;
      })}
      {ended.length > 0 && <section><h2>Ended</h2><p className="hint">Not in the totals above. If one was renewed, open it and set its new end date.</p><ul>{ended.map(row)}</ul></section>}
      {gone.length > 0 && <details><summary>Removed ({gone.length})</summary><p className="hint">Not in the totals above. Open one to put it back.</p><ul>{gone.map(row)}</ul></details>}
      {open && <InvestDialog key={open === 'new' ? 'new' : open.id} item={open === 'new' ? null : open} {...shared} close={() => setOpen(null)} />}
    </div>
  );
}
