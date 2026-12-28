import { describe, expect, it } from 'vitest';
import { DEFAULT_ACCOUNTS } from '@/lib/categories';
import { summarize } from '@/lib/ledger';
import { parseMessage, walletIn } from '@/lib/parse';
import { addAccount, addEntry, applyChanges, edit, ingest } from '@/lib/service';
import { addStatement, readStatement } from '@/lib/statement';
import type { IncomingMessage, State } from '@/lib/types';

// bKash's wording and layout, with everything in them made up.
let n = 0;
const id = () => `id${++n}`;
const NOW = '2026-12-10T08:00:00Z';
const empty = (): State => ({ version: 0, me: 'a', members: [], accounts: [...DEFAULT_ACCOUNTS, { id: 'bk', name: 'bKash', kind: 'wallet', last4: '1234', memberId: 'a' }, { id: 'brac', name: 'BRAC', kind: 'bank', last4: '7788', memberId: 'a', bank: 'brac' }], categories: [], txns: [], messages: [], investments: [] });
const sms = (body: string): IncomingMessage => ({ externalId: id(), source: 'sms', sender: 'bKash', subject: '', body, receivedAt: NOW });
const mail = (sender: string, subject: string, body: string): IncomingMessage => ({ externalId: id(), source: 'email', sender, subject, body, receivedAt: NOW });
const run = (...m: IncomingMessage[]) => m.reduce((s, x) => applyChanges(s, ingest(s, x, 'a', id, NOW)), empty());
const run2 = (s: State, m: IncomingMessage) => applyChanges(s, ingest(s, m, 'a', id, NOW));
const spent = (s: State) => summarize(s.txns, '2026-12').spent / 100;
const counted = (s: State) => s.txns.filter((t) => t.status === 'counted');
const review = (s: State) => s.txns.filter((t) => t.status === 'review');
const END = (ref: string, time = '13:03') => `Balance Tk 2,210.42. TrxID ${ref} at 10/12/2026 ${time}`;

describe('bKash SMS', () => {
  it.each([
    [`Payment of Tk 480.00 to ROSE CAFE LIMITED is successful. ${END('BLA7K2M9QX')}`, { amount: 48000, type: 'expense', merchant: 'ROSE CAFE LIMITED', categoryId: 'eating', time: '13:03', ref: 'BLA7K2M9QX' }],
    [`Mobile Recharge of Tk 147.00 to 01711000000 is successful. ${END('BLA7K2M9QF')}`, { amount: 14700, type: 'expense', merchant: 'Mobile recharge', categoryId: 'phone', note: '01711000000' }],
    [`Mobile Recharge request of Tk 147.00 for 01711000000 has been received successfully. ${END('BLA7K2M9QG')}`, { amount: 14700, type: 'expense', merchant: 'Mobile recharge' }],
    ['Bill successfully paid.\nBiller: DESCO PREPAID\nMeter No: 661100000\nAmount: Tk 1,500.00\nFee: Tk 15.00\nTrxID: BLA7K2M9QE at 10/12/2026 13:03', { amount: 151500, type: 'expense', merchant: 'DESCO', categoryId: 'utilities', note: 'Includes ৳15.00 bKash charge', unsure: false }],
    [`You have received deposit from iBanking of Tk 5,000.00 from ROSE Bank Internet Banking. Fee Tk 0.00. ${END('BLA7K2M9QA')}`, { amount: 500000, type: 'income', merchant: 'ROSE Bank Internet Banking' }],
    [`You have received deposit of Tk 5,000.00 from VISA Card. Fee Tk 0.00. ${END('BLA7K2M9QB')}`, { type: 'transfer' }],
    [`You have received Cashback Tk 35.00. ${END('BLA7K2M9QZ')}`, { amount: 3500, type: 'income', categoryId: 'income-other' }],
  ])('%s', (body, want) => {
    const r = parseMessage(sms(body));
    expect(r.kind === 'txn' && r.txn).toMatchObject(want);
  });
  it('knows a pasted one by its TrxID', () => {
    expect([walletIn(`Payment of Tk 480.00 to ROSE is successful. ${END('BLA7K2M9QX')}`), walletIn('Nagad: TxnID 7ABC'), walletIn('BDT 50 debited')]).toEqual(['bKash', 'Nagad', '']);
  });
  it('counts an order, its receipt and its SMS once, whichever comes first', () => {
    const receipt = mail('foodpanda <info@mail.foodpanda.com.bd>', 'Your order has been placed', 'Order number: ab12-2650-cd34\nTotal BDT 480.00');
    const pay = sms(`Payment of Tk 480.00 to FOODPANDA BANGLADESH LIMITED is successful. ${END('BLA7K2M9QX', '14:00')}`);
    for (const s of [run(receipt, pay), run(pay, receipt)]) {
      expect([spent(s), s.txns.length]).toEqual([480, 1]);
      expect(spent(book(s, ROW('Payment', 'FOODPANDA BANGLADESH LIMITED / TRX ID:', '480.00', '', '2,210.42', '02:00:10 PM', 'BLA7K2M9QX')))).toBe(480);
    }
  });
  it('treats a top-up from our own bank as moving money, in either order', () => {
    const bank = mail('BRAC Bank Astha <astha@bracbank.com>', 'bKash Fund Transfer Success', 'Tk 10,000.00 has been transferred from your BBL A/C : 1**7788 to BKASH wallet: 01700001234. Your BBL A/C balance is now Tk. 90,000.00');
    const text = sms(`You have received deposit from iBanking of Tk 10,000.00 from BRAC Bank. Fee Tk 0.00. ${END('BLA7K2M9QA')}`);
    for (const s of [run(bank, text), run(text, bank)]) expect([counted(s).map((t) => t.type), review(s).length]).toEqual([['transfer'], 0]);
  });
});

const TOP = 'bKash Statement\nA PERSON User Type: Customer\nbKash Account Number: 01700001234 Statement Period: 01 Dec 2026 to 10 Dec 2026\nOverview\nTotal Out: 3,000.00\nDate & Time Transaction Type Transaction Details Out In Charge/Fee Balance\n';
const ROW = (how: string, details: string, sum: string, fee: string, balance: string, time: string, rest: string) => `10-Dec-26 ${how} ${details} ${sum}${fee && ` -${fee}`} ${balance}\n${time} ${rest}\n`;
const PAGE = TOP
  + '10-Dec-26 Pay Bill Dhaka Electric Supply Company Limited 1,500.00 -15.00 8,485.00\n10:52:03 AM DESCO / TRX ID: DLA1U5E3U9\n'
  + '10-Dec-26 Bank to bKash TRX ID: DLA08PJWO2 5,000.00 13,485.00\n11:03:39 AM\n'
  + '10-Dec-26 Send Money 01711000000 / TRX ID: DLA54DUL9D 1,000.00 -5.00 12,480.00\n12:10:31 PM\n'
  + 'bKash Statement - A PERSON Page 1 of 2\nwww.bkash.com\n16247\nDate & Time Transaction Type Transaction Details Out In Charge/Fee Balance\n'
  + '10-Dec-26 Send Money 01722000000 / TRX ID: DLA421P7T4 100.00 12,580.00\n12:49:03 PM\n'
  + '10-Dec-26 Payment ROSE STORE-RM10786 / 01733000000 / 280.00 12,300.00\n12:58:40 PM TRX ID: DLA3TLFBMZ / 3746245\n'
  + 'End of Statement\n';
const book = (s: State, page: string) => applyChanges(s, addStatement(s, readStatement(page.startsWith('bKash') ? page : TOP + page, '2026-12-28'), null, 'a', id, NOW));

describe('money from the same phone number', () => {
  it('goes where it went last time', () => {
    const rent = (ref: string) => sms(`You have received Tk 4,500.00 from 01722000000. Fee Tk 0.00. ${END(ref)}`);
    let s = run(rent('BLA7K2M9QA'));
    expect(s.txns[0]).toMatchObject({ type: 'income', merchant: '01722000000', categoryId: null });
    s = run2(applyChanges(s, edit(s, s.txns[0].id, { categoryId: 'rent-in' })), rent('BLA7K2M9QB'));
    expect(s.txns.map((t) => t.categoryId)).toEqual(['rent-in', 'rent-in']);
  });
});

describe('written down by hand as well', () => {
  const hand = (s: State, amount: number, accountId: string, o = {}) => applyChanges(s, addEntry(s, { id: id(), date: '2026-12-10', amount: amount * 100, type: 'expense', categoryId: 'eating', accountId, merchant: '', note: 'Lunch', ...o }, 'a', NOW));
  const pay = () => sms(`Payment of Tk 480.00 to ROSE STORE is successful. ${END('BLA7K2M9QX')}`);
  it('joins the message to what was written, and keeps the category', () => {
    for (const s of [run2(hand(empty(), 480, 'bk'), pay()), hand(run(pay()), 480, 'bk')]) {
      expect([spent(s), counted(s).length, review(s).length, counted(s)[0].categoryId]).toEqual([480, 1, 0, 'eating']);
    }
  });
  it('asks when only the charge is between them, and leaves cash and other accounts alone', () => {
    const s = run2(hand(empty(), 1500, 'bk'), sms(`Bill Payment of Tk 1,500.00 to DESCO is successful. Fee Tk 15.00. ${END('BLA7K2M9QE')}`));
    expect([spent(s), review(s).length]).toEqual([1500, 1]);
    expect(counted(run2(hand(empty(), 480, 'cash'), pay()))).toHaveLength(2);
  });
  it('counts two equal payments on one day as two', () => {
    let s = run2(hand(empty(), 480, 'bk'), pay());
    s = run2(s, sms(`Payment of Tk 480.00 to ROSE STORE is successful. ${END('BLA7K2M9QY', '19:03')}`));
    expect(s.txns).toHaveLength(2);
  });
  it('keeps the last digits of a card added by name', () => {
    expect(addAccount('x', 'City Amex 9876', 'card', 'a').accounts[0]).toMatchObject({ last4: '9876', kind: 'card', memberId: 'a' });
  });
});

describe('bKash statement', () => {
  it('reads every row, and the balance says which way money went', () => {
    expect(readStatement(PAGE, '2026-12-28').map((r) => [r.merchant, r.amount / 100, r.credit, r.wallet!.time, r.wallet!.ref, r.wallet!.fee / 100])).toEqual([
      ['Dhaka Electric Supply Company Limited DESCO', 1500, false, '10:52', 'DLA1U5E3U9', 15], ['Bank to bKash', 5000, true, '11:03', 'DLA08PJWO2', 0], ['01711000000', 1000, false, '12:10', 'DLA54DUL9D', 5],
      ['01722000000', 100, true, '12:49', 'DLA421P7T4', 0], ['ROSE STORE', 280, false, '12:58', 'DLA3TLFBMZ', 0],
    ]);
  });
  it('adds what no SMS told us, once, with its charges', () => {
    const s = book(run(sms(`Send Money Tk 1,000.00 to 01711000000 successful. Ref 1. Fee Tk 5.00. ${END('DLA54DUL9D', '12:10')}`)), PAGE);
    expect(spent(s)).toBe(1515 + 1005 + 280);
    expect(s.txns.every((t) => t.accountId === 'bk')).toBe(true);
    expect(book(s, PAGE).txns).toEqual(s.txns);
    // The SMS that turns up after the statement adds nothing either.
    const late = applyChanges(s, ingest(s, sms(`Payment of Tk 280.00 to ROSE STORE is successful. ${END('DLA3TLFBMZ', '12:58')}`), 'a', id, NOW));
    expect([late.txns.length, spent(late)]).toEqual([s.txns.length, spent(s)]);
  });
  it('knows a payment whose SMS left the charge out, or whose reference was misread', () => {
    const s = book(run(sms(`Bill Payment of Tk 1,500.00 to DESCO is successful. ${END('DLA1U5E3U9', '10:52')}`)), PAGE);
    expect(spent(s)).toBe(1515 + 1005 + 280);
    const o = { ...s, txns: s.txns.map((t) => ({ ...t, line: undefined, ref: t.ref!.replace('0', 'O') })) };
    expect(book(o, PAGE).txns).toHaveLength(s.txns.length);
  });
  it('does not bring back what someone removed', () => {
    const s = book(empty(), PAGE);
    const gone = applyChanges(s, edit(s, s.txns.find((t) => t.amount === 28000)!.id, { removed: true }));
    expect(spent(book(gone, PAGE))).toBe(1515 + 1005);
  });
  it('gives another person their own wallet', () => {
    const s = applyChanges(empty(), addStatement(empty(), readStatement(PAGE.replace('01700001234', '01700005678'), '2026-12-28'), null, 'b', id, NOW));
    expect(s.accounts.filter((a) => a.kind === 'wallet').map((a) => [a.name, a.memberId])).toEqual([['bKash', 'a'], ['bKash 5678', 'b']]);
  });
});
