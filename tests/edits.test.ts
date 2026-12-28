/** What a person changes or removes stays that way, whatever arrives later. Everything here is made up. */
import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { DEFAULT_ACCOUNTS } from '@/lib/categories';
import { addInvest, applyChanges, edit, editAccount, editInvest, ingest, resolve, type Edit } from '@/lib/service';
import { addStatement, readStatement, type StatementRow } from '@/lib/statement';
import type { IncomingMessage, InvestmentFacts, State } from '@/lib/types';

let n = 0;
const id = () => `e${++n}`;
const NOW = '2026-12-28T12:00:00Z';
const empty = (): State => ({ version: 0, me: 'a', members: [], accounts: [...DEFAULT_ACCOUNTS, { id: 'bk', name: 'bKash', kind: 'wallet', last4: '1234', memberId: 'a' }, { id: 'c1', name: 'MTB 4321', kind: 'card', last4: '4321', memberId: 'a', bank: 'mtb' }], categories: [], txns: [], messages: [], investments: [] });
const add = (s: State, m: IncomingMessage, who = 'a') => applyChanges(s, ingest(s, m, who, id, NOW));
const sms = (ref: string, tk = '480.00'): IncomingMessage => ({ externalId: id(), source: 'sms', sender: 'bKash', subject: '', body: `Payment of Tk ${tk} to ROSE CAFE LIMITED is successful. Balance Tk 2,210.42. TrxID ${ref} at 10/12/2026 13:03`, receivedAt: NOW });
const walletRow = (ref: string, amount = 48000): StatementRow => ({ date: '2026-12-10', merchant: 'ROSE CAFE LIMITED', amount, credit: false, foreign: null, last4: '1234', wallet: { time: '13:03', ref, how: 'Payment', fee: 0 } });
const rows = (s: State, r: StatementRow[]) => applyChanges(s, addStatement(s, r, null, 'a', id, NOW));
const card = (s: State, text: string) => rows(s, readStatement(`CREDIT CARD STATEMENT\nCard Number 4000-00XX-XXXX-4321\n${text}`, '2026-12-28'));
const ed = (s: State, p: Edit, at = 0) => applyChanges(s, edit(s, s.txns[at].id, p));
const live = (s: State) => s.txns.filter((t) => t.status !== 'ignored');
const alert = (amount: number): State => ({ ...empty(), txns: [{ id: id(), date: '2026-12-05', time: '12:00', amount, type: 'expense', categoryId: null, accountId: 'c1', memberId: 'a', merchant: 'ROSE BOOKS', note: '', ref: null, source: 'email', status: 'counted', reason: null, matchId: null, bank: true, receipt: false, brand: null, seenBy: ['a'], arrived: '2026-12-05T06:00:00Z', createdAt: NOW }] });

const CHANGES: [string, Edit][] = [
  ['amount', { amount: 12300 }], ['date', { date: '2026-11-20' }], ['kind', { type: 'loan_out', merchant: 'Rafi' }], ['account', { accountId: 'cash' }],
  ['person', { memberId: 'b' }], ['shop', { merchant: 'Lunch' }], ['note', { note: 'With friends' }], ['category', { categoryId: 'gifts' }],
];

describe('an entry someone changed', () => {
  it.each(CHANGES)('keeps its new %s when the bKash statement lists it', (_, p) => {
    let s = ed(add(empty(), sms('BLA7K2M9QX')), p);
    s = rows(s, [walletRow('BLA7K2M9QX')]);
    expect(s.txns).toHaveLength(1);
    expect(s.txns[0]).toMatchObject(p);
    expect(rows(s, [walletRow('BLA7K2M9QX')]).txns).toEqual(s.txns);
  });
  it.each(CHANGES)('keeps its new %s when the card statement lists it', (_, p) => {
    const s = card(ed(alert(48000), p), '05-Dec-2026 ROSE BOOKS DHAKA BD 480.00');
    expect(s.txns).toHaveLength(1);
    expect(s.txns[0]).toMatchObject(p);
  });
  it('keeps the taka someone typed for a payment in dollars', () => {
    const start = alert(1000);
    start.txns[0] = { ...start.txns[0], status: 'review', reason: 'currency', note: 'USD 10.00' };
    const s = card(ed(start, { amount: 121000 }), '05-Dec-2026 ROSE BOOKS SG USD 10.00 1,234.00');
    expect(s.txns.map((t) => [t.amount, t.status])).toEqual([[121000, 'counted']]);
  });
  it('still lets a second purchase in', () => {
    const s = card(ed(alert(48000), { amount: 12300 }), '05-Dec-2026 ROSE BOOKS DHAKA BD 480.00\n05-Dec-2026 ROSE BOOKS DHAKA BD 480.00');
    expect(s.txns.map((t) => t.amount).sort()).toEqual([12300, 48000]);
  });
  it('forgets the change when it is undone', () => {
    const s = ed(ed(alert(48000), { amount: 12300 }), { amount: 48000 });
    expect(s.txns[0].was).toBeUndefined();
  });
  it('keeps the person when its account changes hands', () => {
    const s = ed(alert(48000), { memberId: 'b' });
    expect(applyChanges(s, editAccount(s, 'c1', { memberId: 'c' })).txns[0].memberId).toBe('b');
  });
});

describe('an entry someone removed', () => {
  it('stays removed when a statement lists it', () => {
    expect(live(rows(ed(add(empty(), sms('BLA7K2M9QX')), { removed: true }), [walletRow('BLA7K2M9QX')]))).toEqual([]);
    expect(live(card(ed(alert(48000), { removed: true }), '05-Dec-2026 ROSE BOOKS DHAKA BD 480.00'))).toEqual([]);
  });
  it('stays removed when it was changed first, or set aside in To check', () => {
    expect(live(card(ed(ed(alert(48000), { amount: 100 }), { removed: true }), '05-Dec-2026 ROSE BOOKS DHAKA BD 480.00'))).toEqual([]);
    const w = alert(48000);
    w.txns[0] = { ...w.txns[0], status: 'review', reason: 'unsure' };
    expect(live(card(applyChanges(w, resolve(w, w.txns[0].id, 'ignore')), '05-Dec-2026 ROSE BOOKS DHAKA BD 480.00'))).toEqual([]);
  });
  it('does not swallow another purchase of the same amount', () => {
    const s = card(ed(alert(48000), { removed: true }), '05-Dec-2026 ROSE BOOKS DHAKA BD 480.00\n06-Dec-2026 ROSE BOOKS DHAKA BD 480.00');
    expect(live(s)).toHaveLength(1);
  });
  it('comes back when asked', () => {
    const s = ed(ed(alert(48000), { removed: true }), { removed: false });
    expect(s.txns[0]).toMatchObject({ status: 'counted', gone: false });
  });
});

describe('an investment someone changed', () => {
  const edge = (value: string, date: string): IncomingMessage => ({ externalId: id(), source: 'email', sender: 'EDGE AMC Limited <no-reply@edgeamc.app>', subject: 'EDGE Example Income Fund | Weekly Investment Update', body: `details of your investment in EDGE Example Income Fund as on December ${date}, 2026.\n| Number of units | 700 |\n| Investment value at cost | BDT. 9,000.00 |\n| Market value | BDT. ${value} |`, receivedAt: `2026-12-${date}T09:00:00Z` });
  it.each([['owner', { memberId: 'b' }], ['kind', { kind: 'other' }], ['name', { name: 'Savings' }], ['cost', { amount: 800000 }], ['units', { units: 650 }]] as const)('keeps its new %s, is not added again, and takes the new price', (_, p) => {
    let s = add(empty(), edge('9,500.00', '10'));
    s = applyChanges(s, editInvest(s, s.investments[0].id, p, '2026-12-11T00:00:00Z'));
    s = add(s, edge('9,700.00', '17'));
    expect(s.investments).toHaveLength(1);
    expect(s.investments[0]).toMatchObject({ ...p, value: 970000 });
  });
  it("does not take the other person's fund for one moved to them", () => {
    let s = add(empty(), edge('9,500.00', '10'));
    s = applyChanges(s, editInvest(s, s.investments[0].id, { memberId: 'b' }, NOW));
    expect(add(s, edge('5,000.00', '17'), 'b').investments).toHaveLength(2);
  });
  it('keeps the units someone typed for their own', () => {
    const f: InvestmentFacts = { kind: 'fund', name: 'Rose Fund', memberId: 'a', amount: 1000, monthly: null, rate: null, rateOver: 'year', start: null, months: null, end: null, autoRenew: null, value: null, hold: null, last4: null, note: '', units: 12.5 };
    expect(applyChanges(empty(), addInvest(empty(), 'x', f, NOW)).investments[0].units).toBe(12.5);
  });
});

describe('a monthly debit the bank gives no reason for', () => {
  const debit = (tk: string, month: string): IncomingMessage => ({ externalId: id(), source: 'email', sender: 'SMSBanking.BD@sc.com', subject: 'Standard Chartered Transaction Alert', body: `Alerts CASA\n| Dear Client, |\n| BDT ${tk} was debited from Acc. ending xxxxxxx9901 on 01-${month}-26. Available balance is now BDT 50,000.05. For enquiries, please call 16233. |\n| Don't miss out on promotions. Log on to www.sc.com/bd/ to find out more! |\n| To learn more on [legal notices](https://www.sc.com/bd/), visit our website on online security tips at www.sc.com/bd/ |`, receivedAt: `2026-${month === 'Nov' ? '11' : '12'}-01T14:00:00Z` });
  it('is asked about once, then filed the same way with the name it was given', () => {
    let s = add(empty(), debit('7,000.00', 'Nov'));
    expect(s.txns[0]).toMatchObject({ merchant: 'Taken from account', status: 'review', reason: 'unsure' });
    s = ed(s, { type: 'investment', merchant: 'Rose Fund', note: 'Monthly SIP' });
    s = add(s, debit('7,000.00', 'Dec'));
    expect(s.txns[1]).toMatchObject({ type: 'investment', merchant: 'Rose Fund', note: 'Monthly SIP', status: 'counted', date: '2026-12-01' });
    s = add(s, debit('6,500.00', 'Dec'));
    expect(s.txns[2]).toMatchObject({ status: 'review', reason: 'unsure' });
  });
});
