/** Credit cards that send no alert for a purchase: counted from the bill, then from the statement. All made up. */
import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { DEFAULT_ACCOUNTS } from '@/lib/categories';
import { summarize, unexplained, UNEXPLAINED_CARD } from '@/lib/ledger';
import { addEntry, applyChanges, edit, ingest, resolve, wants } from '@/lib/service';
import { addStatement, readStatement } from '@/lib/statement';
import type { IncomingMessage, State } from '@/lib/types';

let n = 0;
const id = () => `k${++n}`;
const NOW = '2026-12-28T12:00:00Z';
const empty = (): State => ({ version: 0, me: 'a', members: [], accounts: [...DEFAULT_ACCOUNTS], categories: [], txns: [], messages: [], investments: [] });
const mail = (sender: string, body: string, date: string, subject = 'Alert', time = '12:00'): IncomingMessage => ({ externalId: id(), source: 'email', sender, subject, body, receivedAt: `${date}T${time}:00Z` });
const add = (s: State, m: IncomingMessage) => applyChanges(s, ingest(s, m, 'a', id, NOW));
const run = (...l: IncomingMessage[]) => l.reduce(add, empty());
const bill = (tk: string, date: string, card = '4321') => mail('BRAC Bank Astha <astha@bracbank.com>', `Dear Cardholder, Your BBL A/C: 1**0009 has been Debited by Tk ${tk} and Credited to Card No: 4000-00XX-XXXX-${card}. Your BBL A/C balance is now Tk 90000.00`, date, 'Credit Card Payment');
const order = (shop: 'foodpanda' | 'daraz', tk: number, date: string, ref = `ORD${1000000 + ++n}`, time?: string) => shop === 'foodpanda'
  ? mail('foodpanda <info@mail.foodpanda.com.bd>', `Your order has been placed. Order number ${ref} Order total Tk ${tk}.00`, date, 'Your order has been placed', time)
  : mail('Daraz <noreply@support.daraz.com.bd>', `Thank you for shopping. Order ${ref} Total: Tk ${tk}.00 Paid by card`, date, `Your Order ${ref} is confirmed`, time);
const sum = (s: State, month = '2026-12') => summarize(s.txns, month, unexplained(s.txns, s.accounts));
const spent = (s: State, month?: string) => sum(s, month).spent / 100;
const open = (s: State, month?: string) => sum(s, month).unexplainedCard / 100;
const statement = (s: State, text: string, card: string | null = null) => applyChanges(s, addStatement(s, readStatement(text, '2026-12-28'), card, 'a', id, NOW));

const HEAD = 'CREDIT CARD STATEMENT\nCard Number 4000-00XX-XXXX-4321\nPrevious Balance 5,000.00\n';

describe('a bill for purchases nobody told us about', () => {
  it('counts what the bill paid for, less what we know', () => {
    const s = run(order('foodpanda', 500, '2026-12-02'), bill('8000.00', '2026-12-06'));
    expect([spent(s), open(s)]).toEqual([8000, 7500]);
    expect(sum(s).byCategory.get(UNEXPLAINED_CARD)).toBe(750000);
  });
  it('gives the same total in any order, and when a purchase is written down later', () => {
    const l = [order('foodpanda', 500, '2026-12-02'), bill('8000.00', '2026-12-06'), order('daraz', 1200, '2026-12-03')];
    for (const x of [l, [...l].reverse()]) expect([spent(run(...x)), open(run(...x))]).toEqual([8000, 6300]);
    let s = run(...l);
    s = applyChanges(s, addEntry(s, { id: id(), date: '2026-12-04', amount: 300000, type: 'expense', categoryId: 'health', accountId: null, merchant: '', note: 'Hospital' }, 'a', NOW));
    expect([spent(s), open(s)]).toEqual([8000, 3300]);
  });
  it('leaves a purchase after the bill for the next one', () => {
    const a = run(bill('8000.00', '2026-12-06'), order('foodpanda', 500, '2026-12-09'));
    expect([spent(a), open(a)]).toEqual([8500, 8000]);
    const b = add(a, bill('600.00', '2026-12-20'));
    expect([spent(b), open(b)]).toEqual([8600, 8100]);
  });
  it('does not let cash or another bank’s card explain it', () => {
    const mtb = mail('MTB <noreply.transaction@mutualtrustbank.com>', 'Your MTB card ****7777 was used for a purchase of BDT 900.00 at ROSE STORE', '2026-12-03');
    let s = run(mtb, bill('8000.00', '2026-12-06'));
    s = applyChanges(s, addEntry(s, { id: id(), date: '2026-12-04', amount: 20000, type: 'expense', categoryId: 'transport', accountId: 'cash', merchant: '', note: '' }, 'a', NOW));
    expect([spent(s), open(s)]).toEqual([9100, 8000]);
  });
  it('nets off money the shop gave back', () => {
    let s = run(order('foodpanda', 500, '2026-12-02'), bill('8000.00', '2026-12-06'));
    s = applyChanges(s, addEntry(s, { id: id(), date: '2026-12-03', amount: 50000, type: 'refund', categoryId: 'eating', accountId: null, merchant: '', note: '' }, 'a', NOW));
    expect(spent(s)).toBe(8000);
  });
  it('learns which card an older bill was for when the email comes again', () => {
    const m = bill('8000.00', '2026-12-06');
    const now = run(m);
    const old: State = { ...now, txns: now.txns.map(({ card: _, ...t }) => t), messages: now.messages.map(({ reader: _, ...x }) => x) };
    expect(wants(old, 'a', m.externalId)).toBe(true);
    const s = add(old, m);
    expect(s.txns).toEqual(now.txns);
    expect(wants(s, 'a', m.externalId)).toBe(false);
  });
});

describe('the statement', () => {
  it('reads the usual layouts', () => {
    const rows = readStatement(`${HEAD}15-DEC-2026 16-DEC-2026 ROSE HOSPITALS LTD DHAKA BD 14,350.00\n15/12/2026 CODE SCHOOL INC. 929-5550100 US 75.00 USD 9,408.00\n17 Dec GREEN'S DHAKA BD 2,000.00 DR\n1 18-Dec-26 PAYMENT RECEIVED - THANK YOU 8,000.00 CR\n19 Dec 2026 DARAZ SEBL_BD DHAKA BD BDT 1,390.00\n20-12-26 REFUND ROSE STORE DHAKA BD 100.00CR\nTotal Outstanding 27,146.00\n20-12-2026 Closing Balance 27,146.00\nCard No: 4000 00** **** 8765\n21 DEC 2026 LAZZ PHARMA 74839201746352819 DHAKA BD 285.00\n05 Jan 2027 PAYMENT DUE DATE 500.00`, '2026-12-28');
    expect(rows.map((r) => [r.date, r.merchant, r.amount / 100, r.credit, r.foreign && r.foreign / 100, r.last4])).toEqual([
      ['2026-12-15', 'ROSE HOSPITALS LTD', 14350, false, null, '4321'], ['2026-12-15', 'CODE SCHOOL INC.', 9408, false, 75, '4321'], ['2026-12-17', "GREEN'S", 2000, false, null, '4321'],
      ['2026-12-18', 'PAYMENT RECEIVED - THANK YOU', 8000, true, null, '4321'], ['2026-12-19', 'DARAZ SEBL_BD', 1390, false, null, '4321'], ['2026-12-20', 'REFUND ROSE STORE', 100, true, null, '4321'], ['2026-12-21', 'LAZZ PHARMA', 285, false, null, '8765'],
    ]);
  });
  const PAGE = `${HEAD}01-DEC-2026 ROSE HOSPITALS LTD DHAKA BD 6,000.00\n02-DEC-2026 FOODPANDA BANGLADESH LIMI DHAKA BD 500.00\n03-DEC-2026 DARAZ SEBL_BD DHAKA BD 1,390.00\n04-DEC-2026 TEA CORNER DHAKA BD 55.00\n04-DEC-2026 TEA CORNER DHAKA BD 55.00`;
  const known = () => [order('foodpanda', 500, '2026-12-02'), order('daraz', 140, '2026-12-03'), order('daraz', 230, '2026-12-03'), order('daraz', 1020, '2026-12-03')];
  it('fills in the shops without changing the total', () => {
    const before = run(...known(), bill('8000.00', '2026-12-06'));
    expect([spent(before), open(before)]).toEqual([8000, 6110]);
    const s = statement(before, PAGE);
    expect([spent(s), open(s)]).toEqual([8000, 0]);
    expect(s.txns.filter((t) => t.type === 'expense' && t.status === 'counted')).toHaveLength(7); // 4 we had, the hospital and two teas
    expect(s.txns.find((t) => t.merchant.startsWith('ROSE'))).toMatchObject({ categoryId: 'health', date: '2026-12-01' });
  });
  it('changes nothing when added twice, or when the receipts come after it', () => {
    const s = statement(run(...known(), bill('8000.00', '2026-12-06')), PAGE);
    expect(addStatement(s, readStatement(PAGE, '2026-12-28'), null, 'a', id, NOW).txns).toEqual([]);
    const late = [bill('8000.00', '2026-12-06'), known()[0]].reduce(add, statement(empty(), PAGE));
    expect([spent(late), open(late)]).toEqual([8000, 0]);
  });
  it('knows an alert for the same purchase, posted a day or two later', () => {
    const s = run(mail('BRAC Bank Astha <astha@bracbank.com>', 'Your card ****4321 was used for a purchase of BDT 6,000.00 at ROSE HOSPITAL on 30/11/2026 18:20', '2026-11-30'));
    const t = statement(s, `${HEAD}01-DEC-2026 ROSE HOSPITALS LTD DHAKA BD 6,000.00`);
    expect([spent(t, '2026-11'), spent(t)]).toEqual([6000, 0]);
  });
  it('gives a dollar payment its taka amount', () => {
    const s = run(mail('BRAC Bank Astha <astha@bracbank.com>', 'USD 75.00 was spent on your credit card ****4321 at CODE SCHOOL INC', '2026-12-15'));
    expect(spent(s)).toBe(0);
    const t = statement(s, `${HEAD}15-DEC-2026 CODE SCHOOL INC. US 75.00 USD 9,408.00`);
    expect(spent(t)).toBe(9408);
    expect(t.txns).toHaveLength(1);
  });
  it('asks when a purchase only looks like one we have, and never takes one from cash', () => {
    let s = run(bill('8000.00', '2026-12-06'));
    const put = (accountId: string | null) => { s = applyChanges(s, addEntry(s, { id: id(), date: '2026-12-01', amount: 600000, type: 'expense', categoryId: 'health', accountId, merchant: '', note: 'Doctor' }, 'a', NOW)); };
    put(null);
    let t = statement(s, `${HEAD}01-DEC-2026 ROSE HOSPITALS LTD DHAKA BD 6,000.00`);
    const held = t.txns.find((x) => x.status === 'review')!;
    expect([held.reason, spent(t)]).toEqual(['duplicate', 8000]);
    t = applyChanges(t, resolve(t, held.id, 'same'));
    expect(spent(t)).toBe(8000);
    expect(statement(t, `${HEAD}01-DEC-2026 ROSE HOSPITALS LTD DHAKA BD 6,000.00`).txns).toEqual(t.txns);
  });
  it('does not bring back a purchase someone removed', () => {
    const s = statement(empty(), PAGE);
    const gone = applyChanges(s, edit(s, s.txns[0].id, { removed: true }));
    expect(spent(statement(gone, PAGE))).toBe(2000);
  });
  // The layout of a real BRAC statement, with everything in it made up.
  const BRAC = `Statement Date 05-Dec-2026 Previous Balance BDT 9,000.00
Card Number 400000******4321 + Interest BDT 0.00
PAYMENTS
Payment Date Description of Payment Payment Currency Payment Amount
20-11-2026 PAYMENT RECEIVED BY AUTODEBIT-THANK YOU BDT 700.00
21-11-2026 PAYMENT RECEIVED FROM IB BDT 9,000.00
22-11-2026 BKASH TRANSFER BDT 100.00
INTERESTS, FEES & VAT
29-11-2026 VAT ON NETFLIX.COM SINGAPORE SG BDT 150.00 150.00
REFUND, REVERSAL & CREDITS
17-11-2026 RWR ROSE CAFE DHAKA BD BDT -690.00 690.00 CR
BASIC CARD (400000******4321) A PERSON
09-11-2026 SOFTWARE* MONTHLY SOFT.COMUS USD 23.00 2,750.40
10-11-2026 ROSE DATES AND SWEETS LTDDUBAI 201AE AED 100.00 3,400.00
11-11-2026 LONG NAME OF A ROSE STOREBANANI TSO BD BDT 500.00 500.00
12-11-2026 ROSE GRILL >D AKA BD BDT 400.00 400.00
SUPPLEMENTARY CARD (400000******8765) ANOTHER PERSON
13-11-2026 ROSE PHARMACY DHAKA BD BDT 60.00 60.00
Card Number 400000******4321 + Interest BDT 0.00
14-11-2026 ROSE BOOKS DHAKA BD BDT 70.00 70.00`;
  it('reads the BRAC layout: payments in their own list, dirhams, long names and a second card', () => {
    expect(readStatement(BRAC, '2026-12-28').map((r) => [r.merchant, r.amount / 100, r.credit, r.foreign && r.foreign / 100, r.last4])).toEqual([
      ['PAYMENT RECEIVED BY AUTODEBIT-THANK YOU', 700, true, null, '4321'], ['PAYMENT RECEIVED FROM', 9000, true, null, '4321'], ['Payment BKASH TRANSFER', 100, true, null, '4321'],
      ['VAT ON NETFLIX.COM', 150, false, null, '4321'], ['RWR ROSE CAFE', 690, true, null, '4321'], ['SOFTWARE* MONTHLY SOFT.COM', 2750.4, false, 23, '4321'],
      ['ROSE DATES AND SWEETS LTD', 3400, false, 100, '4321'], ['LONG NAME OF A ROSE STORE', 500, false, null, '4321'], ['ROSE GRILL', 400, false, null, '4321'],
      ['ROSE PHARMACY', 60, false, null, '8765'], ['ROSE BOOKS', 70, false, null, '8765'],
    ]);
    expect(spent(statement(empty(), BRAC), '2026-11')).toBe(150 - 690 + 2750.4 + 3400 + 500 + 400 + 60 + 70);
  });
  it('asks about a receipt that came more than a week after the same charge', () => {
    const s = statement(run(order('daraz', 1150, '2026-12-11')), `${HEAD}02-DEC-2026 DARAZ SEBL_BD DHAKA BD 1,150.00`);
    const held = s.txns.find((t) => t.status === 'review')!;
    expect([held.receipt, held.reason, spent(s)]).toEqual([true, 'duplicate', 1150]);
    expect(spent(applyChanges(s, resolve(s, held.id, 'same')))).toBe(1150);
    expect(spent(applyChanges(s, resolve(s, held.id, 'different')))).toBe(2300);
  });
});
