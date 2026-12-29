import { describe, expect, it } from 'vitest';
import { DEFAULT_ACCOUNTS, DEFAULT_CATEGORIES, finds, INVEST_WORDS } from '@/lib/categories';
import { cashBook, summarize } from '@/lib/ledger';
import { addEntry, applyChanges, edit, ingest, resolve } from '@/lib/service';
import type { NewEntry, State } from '@/lib/types';

let n = 0;
const id = () => `v${++n}`;
const NOW = '2026-12-10T06:00:00Z';
const empty = (): State => ({ version: 0, me: 'a', members: [], accounts: [...DEFAULT_ACCOUNTS, { id: 'card', name: 'Card', kind: 'card', last4: '1111', memberId: 'a' } as State['accounts'][number]], categories: [], txns: [], messages: [], investments: [] });
const write = (s: State, o: Partial<NewEntry>) => applyChanges(s, addEntry(s, { id: id(), date: '2026-12-10', amount: 50000, type: 'investment', categoryId: null, accountId: null, merchant: '', note: '', ...o }, 'a', NOW));
const dec = (s: State) => summarize(s.txns, '2026-12');

describe('money put into investments', () => {
  it('is shown, and is not spending', () => {
    const s = write(write(empty(), {}), { type: 'expense', categoryId: 'eating', amount: 20000 });
    expect(dec(s)).toMatchObject({ spent: 20000, invested: 50000, income: 0 });
  });
  it('comes off the cash in hand it was paid with', () => {
    const s = write(write(empty(), { type: 'cash_withdrawal', amount: 80000, date: '2026-12-09' }), { accountId: 'cash' });
    expect(dec(s)).toMatchObject({ spent: 0, invested: 50000 });
    expect(cashBook(s.txns, '2026-12').inHand).toBe(30000);
  });
  it('explains the card bill it was paid with', () => {
    const s = write(write(empty(), { accountId: 'card', date: '2026-12-05' }), { type: 'card_payment', accountId: 'card', amount: 50000, date: '2026-12-20' });
    expect(dec(s)).toMatchObject({ spent: 0, invested: 50000 });
  });
  it('stays an investment when the bank alert for it arrives', () => {
    const alert = { externalId: id(), source: 'email' as const, sender: 'City Bank Alerts <alert@citybank.example>', subject: 'Alert', body: 'BDT 500.00 debited from your A/C ***1234 on 10/12/2026 03:15 PM.', receivedAt: NOW };
    let s = write(empty(), {});
    s = applyChanges(s, ingest(s, alert, 'a', id, NOW));
    const held = s.txns.find((t) => t.status === 'review');
    if (held) s = applyChanges(s, resolve(s, held.id, 'same'));
    expect(dec(s)).toMatchObject({ spent: 0, invested: 50000 });
    // The other way round: the alert first, then the person writes it down.
    let r = applyChanges(empty(), ingest(empty(), alert, 'a', id, NOW));
    r = write(r, {});
    const h = r.txns.find((t) => t.status === 'review' && t.source === 'manual');
    if (h) r = applyChanges(r, resolve(r, h.id, 'same'));
    expect(dec(r)).toMatchObject({ spent: 0, invested: 50000 });
  });
  it('can be corrected from spending, which drops its category', () => {
    const s = write(empty(), { type: 'expense', categoryId: 'other' });
    const t = applyChanges(s, edit(s, s.txns[0].id, { type: 'investment' }));
    expect(t.txns[0]).toMatchObject({ type: 'investment', categoryId: null });
    expect(dec(t)).toMatchObject({ spent: 0, invested: 50000 });
  });
});

describe('searching categories', () => {
  const hits = (q: string) => DEFAULT_CATEGORIES.filter((c) => c.kind === 'expense' && finds(q, c.name, c.id)).map((c) => c.id);
  it('finds by name and by everyday words', () => {
    expect(hits('')).toHaveLength(DEFAULT_CATEGORIES.filter((c) => c.kind === 'expense').length);
    expect(hits('rick')).toEqual(['transport']);
    expect(hits('Medicine')).toEqual(['health']);
    expect(hits('maids')).toEqual(['staff']);
    expect(hits('zzz')).toEqual([]);
  });
  it('finds investments', () => {
    for (const q of ['stock', 'stocks', 'Share', 'fdr', 'mutual fund', 'invest', 'inv']) expect(finds(q, INVEST_WORDS)).toBe(true);
    expect(finds('rice', INVEST_WORDS)).toBe(false);
  });
});
