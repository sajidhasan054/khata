import { describe, expect, it } from 'vitest';
import { DEFAULT_ACCOUNTS } from '@/lib/categories';
import { cashBook, previous, summarize } from '@/lib/ledger';
import { parseMessage } from '@/lib/parse';
import { addEntry, applyChanges, edit, editAccount, ingest, resolve } from '@/lib/service';
import type { IncomingMessage, NewEntry, State, Txn } from '@/lib/types';

let n = 0;
const id = () => `id${++n}`;
const NOW = '2026-12-10T06:00:00Z';
const empty = (): State => ({ version: 0, me: 'a', members: [], accounts: [...DEFAULT_ACCOUNTS], categories: [], txns: [], messages: [], investments: [] });
const msg = (body: string, o: Partial<IncomingMessage> = {}): IncomingMessage =>
  ({ externalId: id(), source: 'email', sender: 'City Bank Alerts <alert@citybank.example>', subject: 'Transaction alert', body, receivedAt: NOW, ...o });
const bkash = { sender: 'bKash', subject: '', source: 'sms' as const };
const send = (s: State, m: IncomingMessage, who = 'a') => applyChanges(s, ingest(s, m, who, id, NOW));
const write = (s: State, o: Partial<NewEntry>, who = 'a') =>
  applyChanges(s, addEntry(s, { id: id(), date: '2026-12-10', amount: 50000, type: 'expense', categoryId: 'eating', accountId: 'cash', merchant: '', note: '', ...o }, who, NOW));
const spent = (s: State, m = '2026-12') => summarize(s.txns, m).spent / 100;
const review = (s: State) => s.txns.filter((t) => t.status === 'review');

describe('reading alerts', () => {
  const cases: [string, IncomingMessage, Partial<Extract<ReturnType<typeof parseMessage>, { kind: 'txn' }>['txn']>][] = [
    ['card purchase', msg('Dear Customer, BDT 2,450.00 was spent on your credit card 4321****8876 at SHWAPNO GULSHAN on 09-Dec-2026 19:42. Available limit BDT 87,550.00.'),
      { amount: 245000, type: 'expense', last4: '8876', merchant: 'Shwapno', brand: 'shwapno', date: '2026-12-09', time: '19:42', categoryId: 'groceries' }],
    ['balance printed first', msg('Your A/C ***1234 balance is BDT 90,000.00 after BDT 1,500.00 debited on 10/12/2026 03:15 PM.'),
      { amount: 150000, type: 'expense', last4: '1234', time: '15:15' }],
    ['ATM', msg('BDT 10,000.00 withdrawn from your A/C ***1234 at ATM Banani on 10/12/2026.'), { amount: 1000000, type: 'cash_withdrawal' }],
    ['salary', msg('Your A/C ***1234 has been credited with BDT 120,000.00 being SALARY DEC on 01 Dec 2026.', { receivedAt: '2026-12-01T06:00:00Z' }), { amount: 12000000, type: 'income', categoryId: 'salary', date: '2026-12-01' }],
    ['card bill', msg('We have received your credit card payment of BDT 30,000.00 for card 4321****8876. Thank you.'), { amount: 3000000, type: 'card_payment' }],
    ['bKash payment', msg('Payment Tk 480.00 to Foodpanda Ltd successful. Ref 1. Fee Tk 0.00. Balance Tk 2,210.50. TrxID BLA7K2M9QX at 10/12/2026 13:05', bkash),
      { amount: 48000, type: 'expense', merchant: 'Foodpanda', ref: 'BLA7K2M9QX', categoryId: 'eating' }],
    ['bKash received', msg('You have received Tk 5,000.00 from 01711000000. Fee Tk 0.00. Balance Tk 7,210.50. TrxID BLA7K2M9QY at 10/12/2026 14:00', bkash), { amount: 500000, type: 'income' }],
    ['bKash cash out', msg('Cash Out Tk 3,000.00 to 01811000000 successful. Fee Tk 55.50. Balance Tk 1,000.00. TrxID BLA7K2M9QZ at 10/12/2026 15:00', bkash), { amount: 300000, type: 'cash_withdrawal' }],
    ['shop receipt', msg('Thanks for your order! Subtotal BDT 900.00 Delivery BDT 60.00 Total BDT 960.00. We received your payment.', { sender: 'Chaldal <orders@chaldal.example>', subject: 'Your receipt' }),
      { amount: 96000, type: 'expense', fromBank: false, categoryId: 'groceries' }],
    ['time straight after the shop', msg('BDT 1,850.00 was spent on your debit card ****5678 at ZEBRA HOUSE 21:14.'), { merchant: 'ZEBRA HOUSE', time: '21:14' }],
    ['refund', msg('A refund of BDT 700.00 has been credited to your card ****8876.'), { type: 'refund', amount: 70000 }],
    ['dollars without a taka amount', msg('USD 20.00 was spent on your card ****8876 at OPENAI on 10/12/2026.'), { foreign: 'USD', amount: 2000 }],
    ['dollars with a taka amount', msg('USD 20.00 (BDT 2,440.00) was spent on your card ****8876 at NETFLIX on 10/12/2026.'), { foreign: null, amount: 244000 }],
  ];
  it.each(cases)('%s', (_name, m, want) => {
    const r = parseMessage(m);
    expect(r.kind).toBe('txn');
    if (r.kind === 'txn') expect(r.txn).toMatchObject(want);
  });
  it.each([
    'Your OTP is 123456 for purchase of BDT 500.00',
    'Purchase of BDT 500.00 at DARAZ was declined.',
    'Your credit card e-statement is ready. Total outstanding BDT 30,000.00. Payment due date 25/12/2026.',
  ])('skips: %s', (b) => expect(parseMessage(msg(b)).kind).toBe('skip'));
});

describe('never counting twice', () => {
  const card = 'BDT 2,450.00 was spent on your card ****8876 at SHWAPNO on 10/12/2026 19:42.';

  it('ignores the same email arriving again', () => {
    const m = msg(card);
    expect(spent(send(send(empty(), m), m))).toBe(2450);
  });
  it('folds the SMS and the email about one payment', () => {
    const s = send(send(empty(), msg(card)), msg(card, { source: 'sms', sender: 'CITYBANK' }));
    expect(spent(s)).toBe(2450);
    expect(review(s)).toHaveLength(0);
  });
  it('keeps two real payments of the same amount', () => {
    const s = send(send(empty(), msg(card)), msg(card.replace('19:42', '21:10')));
    expect(spent(s)).toBe(4900);
  });
  it('holds a shop receipt until someone confirms it is the card payment', () => {
    let s = send(empty(), msg(card.replace('SHWAPNO', 'POS 5521')));
    s = send(s, msg('Order total BDT 2,450.00. Thank you.', { sender: 'Corner Books <no-reply@books.example>', subject: 'Receipt' }));
    expect(spent(s)).toBe(2450);
    const [r] = review(s);
    expect(r.reason).toBe('duplicate');
    expect(spent(applyChanges(s, resolve(s, r.id, 'same')))).toBe(2450);
    expect(spent(applyChanges(s, resolve(s, r.id, 'different')))).toBe(4900);
  });
  it('holds an entry written by hand that the bank also reports, and keeps the category someone chose', () => {
    let s = send(empty(), msg(card.replace('SHWAPNO', 'POS 5521')));
    s = write(s, { amount: 245000, accountId: null, categoryId: 'giving' });
    expect(spent(s)).toBe(2450);
    s = applyChanges(s, resolve(s, review(s)[0].id, 'same'));
    expect(summarize(s.txns, '2026-12').byCategory.get('giving')).toBe(245000);
  });
  it('does not confuse a cash expense with a card payment', () => {
    const s = write(send(empty(), msg(card)), { amount: 245000 });
    expect(spent(s)).toBe(4900);
  });
  it('asks when both people write down the same cash expense', () => {
    const s = write(write(empty(), {}), {}, 'b');
    expect(spent(s)).toBe(500);
    expect(review(s)).toHaveLength(1);
  });
  it('ignores a phone retrying the same entry', () => {
    const e = { id: 'phone-1' };
    expect(spent(write(write(empty(), e), e))).toBe(500);
  });
  it('does not count paying the card bill', () => {
    let s = send(empty(), msg(card));
    s = send(s, msg('We have received your credit card payment of BDT 2,450.00 for card ****8876 on 10/12/2026.'));
    expect(spent(s)).toBe(2450);
  });
  it('asks about the bank side of a card bill payment', () => {
    let s = send(empty(), msg('We have received your credit card payment of BDT 30,000.00 for card ****8876.'));
    s = send(s, msg('BDT 30,000.00 debited from your A/C ***1234 on 10/12/2026.'));
    expect(spent(s)).toBe(0);
    s = applyChanges(s, resolve(s, review(s)[0].id, 'transfer'));
    expect(spent(s)).toBe(0);
    expect(review(s)).toHaveLength(0);
  });
  it('sees money sent between husband and wife as a transfer', () => {
    let s = send(empty(), msg('Send Money Tk 5,000.00 to 01811000000 successful. Fee Tk 5.00. TrxID BLB1111111 at 10/12/2026 14:00', bkash), 'a');
    s = send(s, msg('You have received Tk 5,000.00 from 01711000000. TrxID BLB1111111 at 10/12/2026 14:00', bkash), 'b');
    const m = summarize(s.txns, '2026-12');
    expect([m.spent, m.income]).toEqual([0, 0]);
  });
  it('counts a held entry when the one it was compared with is removed', () => {
    let s = write(write(empty(), {}), {}, 'b');
    s = applyChanges(s, edit(s, review(s)[0].matchId!, { removed: true }));
    expect(spent(s)).toBe(500);
    expect(review(s)).toHaveLength(0);
  });
  it('waits for a taka amount on a foreign payment', () => {
    const s = send(empty(), msg('USD 20.00 was spent on your card ****8876 at OPENAI on 10/12/2026.'));
    expect(spent(s)).toBe(0);
    expect(review(s)[0].reason).toBe('currency');
    expect(spent(applyChanges(s, edit(s, review(s)[0].id, { amount: 244000 })))).toBe(2440);
  });
});

describe('supplementary card', () => {
  const spend = 'BDT 3,200.00 was spent on your credit card ****4455 at AARONG on 10/12/2026';
  const at = (t: string) => ({ receivedAt: `2026-12-10T${t}:00Z` });
  it('counts one purchase when both of us get the alert', () => {
    for (const body of [`${spend} 18:20.`, `${spend}.`]) {
      const s = send(send(empty(), msg(body, at('12:20')), 'a'), msg(body, at('12:22')), 'b');
      expect(spent(s)).toBe(3200);
      expect(review(s)).toHaveLength(0);
    }
  });
  it('still counts two purchases of the same amount, each reported twice', () => {
    let s = empty();
    for (const [t, who] of [['12:20', 'a'], ['12:21', 'b'], ['13:40', 'a'], ['13:41', 'b']] as const) s = send(s, msg(`${spend} ${t}.`, at(t)), who);
    expect(spent(s)).toBe(6400);
    expect(s.txns.filter((t) => t.status === 'counted')).toHaveLength(2);
  });
  it('asks when the two emails print different card numbers', () => {
    const s = send(send(empty(), msg(`${spend} 18:20.`, at('12:20')), 'a'), msg(`${spend.replace('4455', '9911')} 18:20.`, at('12:20')), 'b');
    expect(spent(s)).toBe(3200);
    expect(review(s)).toHaveLength(1);
  });
  it('gives the purchase to whoever uses the card, even for past ones', () => {
    let s = send(empty(), msg(`${spend} 18:20.`), 'a');
    s = applyChanges(s, editAccount(s, s.txns[0].accountId!, { memberId: 'b' }));
    expect(s.txns[0].memberId).toBe('b');
    s = send(s, msg(`${spend.replace('3,200', '900')} 19:20.`), 'a');
    expect(s.txns[1].memberId).toBe('b');
  });
});

describe('shop receipts', () => {
  const alert = (shop: string, amount: string, o = {}) => msg(`BDT ${amount} was spent on your card ****8876 at ${shop} on 10/12/2026 13:05.`, o);
  const shop = (sender: string, subject: string, body: string, o = {}) => msg(body, { sender: sender.includes('<') ? sender : `${sender} <mail@shop.example>`, subject, ...o });
  const uber = (total: string, extra = 'Payments: Visa ****8876') => shop('Uber Receipts <noreply@uber.example>', 'Your trip with Uber', `Thanks for riding. Trip fare BDT 200.00\nTotal BDT ${total}\n${extra}`);
  const panda = shop('foodpanda <info@foodpanda.example>', 'Your order is confirmed', 'Order number: A1B2-7788\nSubtotal Tk 700.00\nDelivery fee Tk 40.00\nTotal Tk 740.00');

  it('pairs a receipt with its card alert, whichever comes first', () => {
    for (const pair of [[uber('240.00'), alert('UBER *TRIP HELP', '240.00')], [alert('UBER *TRIP HELP', '240.00'), uber('240.00')], [panda, alert('FOODPANDA BD', '740.00')]]) {
      const s = pair.reduce((x, m) => send(x, m), empty());
      expect(s.txns.filter((t) => t.status === 'counted')).toHaveLength(1);
      expect(review(s)).toHaveLength(0);
      expect(s.txns[0]).toMatchObject({ bank: true, receipt: true });
      expect(s.txns[0].accountId).not.toBeNull();
    }
  });
  it('names the shop when the bank only names the payment gateway', () => {
    const s = send(send(empty(), alert('SSLCOMMERZ', '1,250.00')), shop('Daraz <order@daraz.example>', 'Order placed', 'Order #60012345\nTotal: Tk 1,250.00'));
    expect(spent(s)).toBe(1250);
    expect(s.txns[0]).toMatchObject({ merchant: 'Daraz', categoryId: 'shopping' });
  });
  it('counts two equal rides as two', () => {
    const later = msg('BDT 240.00 was spent on your card ****8876 at UBER on 10/12/2026 19:45.');
    const s = [alert('UBER', '240.00'), uber('240.00'), later, uber('240.00')].reduce((x, m) => send(x, m), empty());
    expect(spent(s)).toBe(480);
    expect(review(s)).toHaveLength(0);
  });
  it('asks when the fare changed, and uses what the bank took', () => {
    let s = send(send(empty(), uber('240.00')), alert('UBER', '260.00'));
    expect(spent(s)).toBe(240);
    s = applyChanges(s, resolve(s, review(s)[0].id, 'same'));
    expect(spent(s)).toBe(260);
  });
  it('counts an order once across its confirmation and delivery emails', () => {
    const o = (subject: string, d: string) => shop('Daraz', subject, 'Order no. 60099999\nTotal Tk 900.00', { receivedAt: `2026-12-${d}T06:00:00Z` });
    expect(spent(send(send(empty(), o('Order placed', '02')), o('Delivered', '09')))).toBe(900);
  });
  it('takes cash rides and cash on delivery out of the cash we withdrew', () => {
    let s = send(empty(), msg('BDT 5,000.00 withdrawn from your A/C ***1234 at ATM on 10/12/2026.'));
    s = send(s, uber('300.00', 'Payment method: Cash'));
    s = send(s, shop('Foodi', 'Order receipt', 'Total Tk 700.00\nCash on delivery'));
    expect(summarize(s.txns, '2026-12')).toMatchObject({ spent: 100000 });
    expect(cashBook(s.txns, '2026-12')).toEqual({ inHand: 400000, taken: 500000, received: 0, paid: 100000 });
  });
  it('drops a cancelled order', () => {
    let s = send(empty(), panda);
    s = send(s, shop('foodpanda', 'Order cancelled', 'Your order number: A1B2-7788 has been cancelled.'));
    expect(spent(s)).toBe(0);
  });
  it('sorts Pathao rides and Pathao Food apart', () => {
    const s = send(send(empty(), shop('Pathao', 'Ride receipt', 'Total fare Tk 150.00')), shop('Pathao', 'Your food order', 'Order total Tk 520.00'));
    expect(s.txns.map((t) => t.categoryId)).toEqual(['transport', 'eating']);
  });
  it.each([
    ['foodpanda', 'Get Tk 150 off tonight', 'Use code YUM. Minimum spend Tk 500.'],
    ['Daraz', '11.11 is here', 'Orders above Tk 999 ship free. Save Tk 300 today.'],
    ['DESCO', 'Your electricity bill', 'Your bill has been generated. Bill amount Tk 2,900.00. Due date 25/12/2026.'],
  ])('ignores %s: %s', (sender, subject, body) => expect(parseMessage(shop(sender, subject, body)).kind).toBe('skip'));
  it('pairs a bill confirmation with the bKash payment', () => {
    let s = send(empty(), msg('Bill Pay Tk 2,900.00 to DESCO successful. Fee Tk 0.00. TrxID BLC2222222 at 10/12/2026 14:00', bkash));
    s = send(s, shop('DESCO', 'Payment received', 'Thank you for your payment. Amount paid Tk 2,900.00'));
    expect(spent(s)).toBe(2900);
    expect(review(s)).toHaveLength(0);
  });
});

describe('cash', () => {
  const atm = msg('BDT 10,000.00 withdrawn from your A/C ***1234 at ATM on 28/11/2026.', { receivedAt: '2026-11-28T06:00:00Z' });
  const atm2 = msg('BDT 5,000.00 withdrawn from your A/C ***1234 at ATM on 04/12/2026.', { receivedAt: '2026-12-04T06:00:00Z' });
  it('taken out is in hand, not spent', () => {
    const s = send(empty(), atm);
    expect(summarize(s.txns, '2026-11')).toMatchObject({ spent: 0 });
    expect(summarize(s.txns, '2026-11').byCategory.size).toBe(0);
    expect(cashBook(s.txns, '2026-12').inHand).toBe(1000000);
  });
  it('is spent when written down, in its own month and category', () => {
    let s = send(empty(), atm);
    s = write(s, { amount: 600000, categoryId: 'staff', date: '2026-11-30' });
    s = write(s, { amount: 300000, date: '2026-12-02' }, 'b');
    expect([spent(s, '2026-11'), spent(s, '2026-12')]).toEqual([6000, 3000]);
    expect(summarize(s.txns, '2026-11').byCategory).toEqual(new Map([['staff', 600000]]));
    expect(['2026-10', '2026-11', '2026-12'].map((m) => cashBook(s.txns, m).inHand)).toEqual([0, 400000, 100000]);
  });
  it('carries over, and only cash moves it', () => {
    let s = send(send(empty(), atm), atm2);
    s = write(s, { amount: 400000, date: '2026-12-05' });
    s = write(s, { amount: 200000, date: '2026-12-05', accountId: null });
    s = write(s, { amount: 50000, date: '2026-12-06', type: 'income', categoryId: 'income-other' });
    s = write(s, { amount: 70000, date: '2026-12-07', type: 'loan_in', categoryId: null, merchant: 'Rahim' });
    expect(cashBook(s.txns, '2026-12')).toEqual({ inHand: 1500000 - 400000 + 50000 + 70000, taken: 500000, received: 120000, paid: 400000 });
  });
  it('spent beyond what was taken out still counts, and does not eat the next withdrawal', () => {
    let s = write(send(empty(), atm), { amount: 1200000, date: '2026-11-30' });
    expect(spent(s, '2026-11')).toBe(12000);
    expect(cashBook(s.txns, '2026-12').inHand).toBe(0);
    s = send(s, atm2);
    expect(cashBook(s.txns, '2026-12').inHand).toBe(500000);
  });
  it('leaves out what is waiting or removed', () => {
    let s = write(send(empty(), atm), { amount: 100000, date: '2026-11-30' });
    s = applyChanges(s, edit(s, s.txns.find((t) => t.type === 'expense')!.id, { removed: true }));
    expect(cashBook(s.txns, '2026-12').inHand).toBe(1000000);
  });
});

it('compares a running month with the same days of the month before', () => {
  let s = empty();
  for (const [date, amount] of [['2026-11-05', 100], ['2026-11-25', 900], ['2026-12-05', 300]] as const) s = write(s, { date, amount });
  expect(previous(s.txns, '2026-12', '2026-12-10')).toMatchObject({ throughDay: 10, summary: { spent: 100 } });
  expect(previous(s.txns, '2026-12', '2027-01-03')).toMatchObject({ throughDay: null, summary: { spent: 1000 } });
});

it('remembers the category someone chose for a shop', () => {
  let s = send(empty(), msg('BDT 100.00 was spent on your card ****8876 at ZEBRA MART on 08/12/2026 10:00.'));
  s = { ...s, txns: s.txns.map((t: Txn) => ({ ...t, categoryId: 'groceries' })) };
  s = send(s, msg('BDT 250.00 was spent on your card ****8876 at ZEBRA MART on 10/12/2026 10:00.'));
  expect(s.txns[1].categoryId).toBe('groceries');
});
