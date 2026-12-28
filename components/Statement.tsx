import { useState } from 'react';
import { dayFull, taka } from '@/lib/format';
import { isBillPayment, type StatementRow } from '@/lib/statement';
import type { Shared } from './App';

const toBase64 = (f: File) => new Promise<string>((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1] ?? '');
  r.onerror = () => no(new Error('That file could not be opened.'));
  r.readAsDataURL(f);
});

/** Adds a month of card purchases from the bank's PDF. Nothing is saved until the person has seen the rows. */
export function Statement({ state, api, run, open }: Shared & { open?: boolean }) {
  const cards = state.accounts.filter((a) => a.kind !== 'cash' && a.kind !== 'wallet').sort((a, b) => Number(b.kind === 'card') - Number(a.kind === 'card'));
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [rows, setRows] = useState<StatementRow[] | null>(null);
  const [card, setCard] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function read(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setError('Choose the statement file.');
    if (file.size > 1_400_000) return setError('That file is too large. A statement is usually under 1 MB.');
    setBusy(true); setError('');
    try {
      const found = await api.readStatement(await toBase64(file), password.trim());
      if (found.some((r) => !isBillPayment(r))) setRows(found); else setError('No purchases could be found in this file. Nothing was added.');
    } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  }

  const buys = rows?.filter((r) => !isBillPayment(r)) ?? [];
  const spent = buys.reduce((n, r) => n + (r.credit ? -r.amount : r.amount), 0);
  const wallet = buys.some((r) => r.wallet);
  const unnamed = !wallet && buys.some((r) => !r.last4);
  const what = wallet ? 'payment' : 'purchase';
  const count = `${buys.length} ${buys.length === 1 ? what : `${what}s`}`;
  const sum = (credit: boolean) => buys.reduce((n, r) => n + (r.credit === credit ? r.amount + (r.credit ? 0 : r.wallet?.fee ?? 0) : 0), 0);

  return (
    <details className="paste statement" open={open}>
      <summary>Add a card or bKash statement</summary>
      {!rows ? (
        <form onSubmit={read} noValidate>
          <p>For payments that send no alert. Choose the monthly PDF from your bank, or from bKash: in its app, open Statement, then Statement requests. You see what is in it before anything is added.</p>
          <label><span>Statement, PDF</span><input id="st-file" type="file" accept="application/pdf,.pdf" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError(''); }} /></label>
          <label><span>Its password, if it has one</span><input id="st-password" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <p className="hint">The file and its password are used once to read it, and are not kept.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn" disabled={busy}>{busy ? 'Reading' : 'Read the statement'}</button>
        </form>
      ) : (
        <>
          <p><b>{wallet ? `${count}: ${taka(sum(false))} out and ${taka(sum(true))} in.` : `${count}, ${taka(spent)} in all.`}</b> Compare this with the {wallet ? 'totals' : 'total'} on the statement. Any you already have are not counted again.</p>
          <ul className="rows">{buys.map((r, i) => <li key={i}><span>{r.merchant}<small>{dayFull(r.date)}{r.wallet ? `, ${r.wallet.how || 'bKash'}` : r.last4 ? `, card ${r.last4}` : ''}</small></span><b className={r.credit ? 'up' : undefined}>{r.credit ? '+' : ''}{taka(r.amount)}</b></li>)}</ul>
          {unnamed && <label><span>Which card is this?</span><select id="st-card" value={card} onChange={(e) => setCard(e.target.value)}><option value="">Choose a card</option>{cards.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
          <div className="acts">
            <button className="btn main" disabled={busy || (unnamed && !card)} onClick={async () => { setBusy(true); if (await run(() => api.addStatement(rows, card || null), `Statement added. ${count} checked.`)) { setRows(null); setFile(null); setPassword(''); } setBusy(false); }}>Add {count}</button>
            <button className="btn" onClick={() => setRows(null)}>Cancel</button>
          </div>
        </>
      )}
    </details>
  );
}
