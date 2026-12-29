import { describe, expect, it } from 'vitest';
import { loans, pace, places, returnsIn } from '@/lib/board';
import { DEFAULT_ACCOUNTS, finds, LOAN_WORDS } from '@/lib/categories';
import { cashBook, summarize, unexplained } from '@/lib/ledger';
import { addEntry, applyChanges, edit, ingest, resolve } from '@/lib/service';
import type { NewEntry, State } from '@/lib/types';

let n = 0;
const id = () => `l${++n}`;
const NOW = '2026-12-10T06:00:00Z';
const empty = (): State => ({ version: 0, me: 'a', members: [], accounts: [...DEFAULT_ACCOUNTS, { id: 'card', name: 'Card', kind: 'card', last4: '1111', memberId: 'a' } as State['accounts'][number]], categories: [], txns: [], messages: [], investments: [] });
const write = (s: State, o: Partial<NewEntry>, by = 'a') => applyChanges(s, addEntry(s, { id: id(), date: '2026-12-10', amount: 50000, type: 'loan_out', categoryId: null, accountId: null, merchant: 'Rahim', note: '', ...o }, by, NOW));
const mail = (body: string) => ({ externalId: id(), source: 'email' as const, sender: 'City Bank Alerts <alert@citybank.example>', subject: 'Alert', body, receivedAt: NOW });
const dec = (s: State) => summarize(s.txns, '2026-12', unexplained(s.txns, s.accounts));

describe('loans', () => {
  it('are neither spending nor income', () => {
    const s = write(write(empty(), {}), { type: 'loan_in', amount: 20000, date: '2026-12-15' });
    expect(dec(s)).toMatchObject({ spent: 0, income: 0, lent: 50000, repaid: 20000 });
  });
  it('are settled person by person, however the name is typed', () => {
    let s = write(empty(), {});
    s = write(s, { type: 'loan_in', amount: 20000, merchant: ' rahim ', date: '2026-12-15' });
    s = write(s, { type: 'loan_in', amount: 90000, merchant: 'Karim' });
    s = write(s, { amount: 7000, merchant: 'Salma' });
    s = write(s, { type: 'loan_in', amount: 7000, merchant: 'Salma', date: '2026-12-20' });
    expect(loans(s.txns).map((l) => [l.person, l.owed])).toEqual([['Karim', -90000], ['Rahim', 30000], ['Salma', 0]]);
  });
  it('come off the cash in hand and explain the card bill they came from', () => {
    const cash = write(write(empty(), { type: 'cash_withdrawal', amount: 80000, merchant: '', date: '2026-12-09' }), { accountId: 'cash' });
    expect(dec(cash)).toMatchObject({ spent: 0, lent: 50000 });
    expect(cashBook(cash.txns, '2026-12').inHand).toBe(30000);
    const card = write(write(empty(), { accountId: 'card', date: '2026-12-05' }), { type: 'card_payment', accountId: 'card', merchant: '', date: '2026-12-20' });
    expect(dec(card)).toMatchObject({ spent: 0, lent: 50000 });
  });
  for (const [type, body] of [['loan_out', 'BDT 500.00 debited from your A/C ***1234 on 10/12/2026 03:15 PM.'], ['loan_in', 'Your A/C ***1234 has been credited with BDT 500.00 on 10/12/2026.']] as const) {
    it(`${type} is counted once with the bank's alert, whichever comes first`, () => {
      const settle = (s: State) => { const h = s.txns.find((t) => t.status === 'review' && t.matchId); return h ? applyChanges(s, resolve(s, h.id, 'same')) : s; };
      const a = write(empty(), { type });
      const first = settle(applyChanges(a, ingest(a, mail(body), 'a', id, NOW)));
      const b = applyChanges(empty(), ingest(empty(), mail(body), 'a', id, NOW));
      const second = settle(write(b, { type }));
      for (const s of [first, second]) {
        expect(dec(s)).toMatchObject({ spent: 0, income: 0, lent: type === 'loan_out' ? 50000 : 0, repaid: type === 'loan_in' ? 50000 : 0 });
        expect(loans(s.txns)).toHaveLength(1);
        expect(loans(s.txns)[0].person).toBe('Rahim');
      }
    });
  }
  it('can be said of money that already arrived as income', () => {
    const s = applyChanges(empty(), ingest(empty(), mail('Your A/C ***1234 has been credited with BDT 500.00 on 10/12/2026.'), 'a', id, NOW));
    const t = applyChanges(s, edit(s, s.txns[0].id, { type: 'loan_in', merchant: 'Rahim' }));
    expect(dec(t)).toMatchObject({ income: 0, repaid: 50000 });
  });
  it('are found by the words people use', () => {
    for (const q of ['loan', 'lend', 'borrow', 'dhar']) expect(finds(q, LOAN_WORDS)).toBe(true);
    expect(finds('rice', LOAN_WORDS)).toBe(false);
  });
});

describe('returns', () => {
  it('reads a dividend from the bank as its own income', () => {
    const s = applyChanges(empty(), ingest(empty(), mail('Your A/C ***1234 has been credited with BDT 350.00 being CASH DIVIDEND on 10/12/2026.'), 'a', id, NOW));
    expect(s.txns[0]).toMatchObject({ type: 'income', categoryId: 'dividend', amount: 35000 });
    expect(returnsIn(s.txns, '2026-12')).toBe(35000);
  });
  it('adds up twelve months and leaves salary out', () => {
    let s = write(empty(), { type: 'income', categoryId: 'dividend', amount: 100, date: '2026-01-05' });
    s = write(s, { type: 'income', categoryId: 'interest', amount: 200, date: '2026-08-05' });
    s = write(s, { type: 'income', categoryId: 'dividend', amount: 400, date: '2025-12-31' });
    s = write(s, { type: 'income', categoryId: 'salary', amount: 800, date: '2026-08-05' });
    expect(returnsIn(s.txns, '2026-12')).toBe(300);
  });
});

describe('overview figures', () => {
  const s = () => {
    let x = write(empty(), { type: 'cash_withdrawal', amount: 80000, merchant: '', date: '2026-12-02' });
    x = write(x, { type: 'expense', categoryId: 'eating', amount: 30000, accountId: 'cash', merchant: 'Demo Cafe', date: '2026-12-04' });
    x = write(x, { type: 'expense', categoryId: 'eating', amount: 5000, merchant: 'demo cafe', date: '2026-12-06' }, 'b');
    x = write(x, { type: 'refund', categoryId: 'shopping', amount: 1000, merchant: 'Demo Shop', date: '2026-12-07' });
    return write(x, { date: '2026-12-08' });
  };
  it('the daily line ends at the same total as the month', () => {
    const b = s(), bills = unexplained(b.txns, b.accounts);
    const line = pace(b.txns, '2026-12', '2026-12-10', bills);
    expect(line).toHaveLength(10);
    expect(line.at(-1)).toBe(dec(b).spent);
    expect(pace(b.txns, '2026-12', '2026-12-10', bills, { memberId: 'b' }).at(-1)).toBe(5000);
    expect(pace(b.txns, '2026-11', '2026-12-10', bills)).toHaveLength(30);
  });
  it('ranks places without loans, cash or empty names', () => {
    expect(places(s().txns, '2026-12')).toEqual([{ name: 'Demo Cafe', total: 35000, times: 2 }]);
  });
});
