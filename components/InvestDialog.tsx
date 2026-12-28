import { useEffect, useRef, useState } from 'react';
import { newId, toPoisha } from '@/lib/format';
import { FIXED, KIND_NAME } from '@/lib/invest';
import type { Investment, InvestmentFacts, InvestmentKind } from '@/lib/types';
import type { Shared } from './App';

const show = (n: number | null) => (n === null ? '' : String(n / 100));
const HINT: Partial<Record<InvestmentKind, string>> = { fdr: 'Six-month FDR', dps: 'Holiday DPS', certificate: 'Five-year Sanchayapatra', stocks: 'Shares at my broker', fund: 'Growth fund', gold: 'Gold coins' };

export function InvestDialog({ item, state, api, run, today, close }: Shared & { item: Investment | null; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState<InvestmentKind>(item?.kind ?? 'fdr');
  const [v, setV] = useState({
    name: item?.name ?? '', memberId: item?.memberId ?? state.me, amount: show(item?.amount ?? null), monthly: show(item?.monthly ?? null), value: show(item?.value ?? null), hold: show(item?.hold ?? null),
    rate: item?.rate?.toString() ?? '', months: item?.months?.toString() ?? '', start: item?.start ?? '', end: item?.end ?? '', renew: item?.autoRenew == null ? '' : item.autoRenew ? 'yes' : 'no', last4: item?.last4 ?? '', units: item?.units?.toString() ?? '', note: item?.note ?? '',
  });
  const [error, setError] = useState('');
  useEffect(() => { ref.current?.showModal(); }, []);
  const on = (k: keyof typeof v) => ({ id: `i-${k}`, value: v[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value }) });
  const timed = FIXED.includes(kind);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const wrong = (['amount', 'monthly', 'value', 'hold', 'rate', 'units'] as const).some((k) => v[k].trim() && !(Number(v[k].replace(/[,\s৳%]/g, '')) >= 0));
    if (wrong) return setError('Use numbers only for amounts, units and the percentage.');
    const cash = (s: string) => (s.trim() && toPoisha(s) > 0 ? toPoisha(s) : null);
    const facts: InvestmentFacts = {
      kind, name: v.name.trim() || KIND_NAME[kind], memberId: v.memberId, amount: cash(v.amount), monthly: kind === 'dps' || kind === 'fund' ? cash(v.monthly) : null, value: v.value.trim() ? toPoisha(v.value) : null, hold: timed ? cash(v.hold) : null,
      rate: timed && v.rate.trim() ? Number(v.rate.replace(/[,\s%]/g, '')) : null, rateOver: kind === 'farm' ? 'total' : item?.kind === kind ? item.rateOver : 'year', months: timed && v.months ? Math.round(Number(v.months)) || null : null,
      start: v.start || null, end: timed ? v.end || null : null, autoRenew: timed && v.renew ? v.renew === 'yes' : null, last4: v.last4.replace(/\D/g, '').slice(-4) || null, note: v.note.trim(),
      ...(kind === 'fund' ? { units: Number(v.units.replace(/[,\s]/g, '')) || null } : {}),
    };
    if (facts.last4 && facts.last4.length < 3) return setError('Enter the last 3 or 4 digits of the account, or leave it empty.');
    if (!facts.amount && !facts.monthly && !facts.value && !item) return setError(kind === 'dps' ? 'Enter the monthly payment.' : 'Enter what you put in, or what it is worth now.');
    if (facts.start && facts.end && facts.end <= facts.start) return setError('The end date must be after the opening date.');
    if (await run(() => (item ? api.editInvestment(item.id, facts) : api.addInvestment(newId(), facts)), item ? 'Changes saved' : `Added ${facts.name}`)) close();
  }

  return (
    <dialog ref={ref} onClose={close} aria-labelledby="inv-h">
      <form onSubmit={save} noValidate>
        <h2 id="inv-h">{item ? item.name : 'Add an investment'}</h2>
        <div className="pairs">
          <label><span>Kind</span><select id="i-kind" value={kind} onChange={(e) => setKind(e.target.value as InvestmentKind)}>{Object.entries(KIND_NAME).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          <label><span>Whose</span><select {...on('memberId')}>{state.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
        </div>
        <label><span>Name</span><input {...on('name')} maxLength={80} placeholder={HINT[kind] ?? ''} /></label>
        {(kind === 'dps' || kind === 'fund') && <label><span>Paid in each month</span><input {...on('monthly')} inputMode="decimal" autoComplete="off" /></label>}
        <div className="pairs">
          {kind !== 'dps' && <label><span>Put in at the start</span><input {...on('amount')} inputMode="decimal" autoComplete="off" /></label>}
          <label><span>Worth now</span><input {...on('value')} inputMode="decimal" autoComplete="off" /></label>
        </div>
        {kind === 'fund' && <label><span>Units</span><input {...on('units')} inputMode="decimal" autoComplete="off" /></label>}
        <p className="hint">{item?.key ? `The next statement in your email updates Worth now${kind === 'stocks' ? ' and the list of companies' : ''}. Everything else you change here stays.` : timed ? 'Leave Worth now empty and it is worked out from the rate. If your bank shows a balance, enter that.' : 'Leave what you do not know empty. A statement in your email fills it in.'}</p>
        {timed && <>
          <div className="pairs">
            <label><span>{kind === 'farm' ? 'Return, % in total' : 'Rate, % a year'}</span><input {...on('rate')} inputMode="decimal" autoComplete="off" /></label>
            <label><span>Term in months</span><input {...on('months')} inputMode="numeric" autoComplete="off" /></label>
          </div>
          <div className="pairs">
            <label><span>Opened on</span><input {...on('start')} type="date" /></label>
            <label><span>Ends on</span><input {...on('end')} type="date" /></label>
          </div>
          <div className="pairs">
            <label><span>Renews by itself</span><select {...on('renew')}><option value="">Not sure</option><option value="yes">Yes</option><option value="no">No</option></select></label>
            <label><span>On hold, if any</span><input {...on('hold')} inputMode="decimal" autoComplete="off" /></label>
          </div>
        </>}
        <div className="pairs">
          <label><span>Last 4 digits</span><input {...on('last4')} inputMode="numeric" maxLength={20} autoComplete="off" /></label>
          <label><span>Note</span><input {...on('note')} maxLength={300} /></label>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="acts">
          <button className="btn main">{item ? 'Save changes' : 'Add'}</button>
          <button type="button" className="btn" onClick={() => ref.current?.close()}>Cancel</button>
          {item?.removed && <button type="button" className="link" onClick={async () => { if (await run(() => api.editInvestment(item.id, { removed: false }), 'Put back')) close(); }}>Put it back</button>}
          {item && !item.removed && !item.closed && <button type="button" className="link" onClick={async () => { if (await run(() => api.editInvestment(item.id, { closed: today }), 'Moved to Ended', () => api.editInvestment(item.id, { closed: null }))) close(); }}>I took the money out</button>}
          {item?.closed && !item.removed && <button type="button" className="link" onClick={async () => { if (await run(() => api.editInvestment(item.id, { closed: null }), 'Running again')) close(); }}>It is still running</button>}
          {item && !item.removed && <button type="button" className="link danger" onClick={async () => { if (await run(() => api.editInvestment(item.id, { removed: true }), 'Removed', () => api.editInvestment(item.id, { removed: false }))) close(); }}>Remove</button>}
        </div>
      </form>
    </dialog>
  );
}
