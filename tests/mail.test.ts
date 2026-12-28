/** The layouts Bangladeshi banks and shops really send. Every name, number and amount here is made up. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_ACCOUNTS } from '@/lib/categories';
import { gmailScript } from '@/lib/gmail-script';
import { summarize, unexplained } from '@/lib/ledger';
import { parseMessage } from '@/lib/parse';
import { applyChanges, edit, ingest, resolve } from '@/lib/service';
import type { IncomingMessage, State } from '@/lib/types';

let n = 0;
const id = () => `m${++n}`;
const empty = (): State => ({ version: 0, me: 'a', members: [], accounts: [...DEFAULT_ACCOUNTS], categories: [], txns: [], messages: [], investments: [] });
/** `at` is Dhaka time. */
const mail = (sender: string, subject: string, body: string, at = '2026-12-10T14:36'): IncomingMessage =>
  ({ externalId: id(), source: 'email', sender, subject, body, receivedAt: new Date(`${at}:30+06:00`).toISOString() });
const run = (...list: IncomingMessage[]) => list.reduce((s, m) => add(s, m), empty());
const add = (s: State, m: IncomingMessage) => applyChanges(s, ingest(s, m, 'a', id, new Date(Date.UTC(2026, 11, 10, 0, 0, ++n)).toISOString()));
const totals = (s: State) => { const m = summarize(s.txns, '2026-12'); return [m.spent / 100, m.income / 100]; };
const review = (s: State) => s.txns.filter((t) => t.status === 'review');

const mtb = (amount: string, shop: string, when = '10-DEC-2026 14:36', at?: string) => mail('noreply.transaction@mutualtrustbank.com', 'MTB Card Transaction Alert(Purchase)',
  `| |\n\n| Dear *Valued Cardholder,* Thank you for choosing your MTB Card. Your transaction details are given below: |\n| *Particulars* | *Details* |\n| Transaction Date & Time | ${when} |\n| Transaction Type | Purchase |\n| Transaction Amount | BDT ${amount} |\n| Merchant Name | ${shop} |\n| Location | BANANI |\n| Card No. | 512345***4321 |\n| Available Balance | BDT 300,000.00 |\n\nPlease call 16219.`, at);
const astha = (subject: string, body: string, at?: string) => mail('BRAC Bank Astha <astha@bracbank.com>', subject, `Dear Customer,\n\n${body}\n\nFor queries: call 16221 (Local); +880255668055.\n\n**This is an auto generated e-mail.`, at);
const npsb = (amount: string, to: string, at?: string) => astha('NPSB Transaction completed successfully', `Your BBL A/C: 1**7788 has been Debited by Tk ${amount} (including charges) for an NPSB transfer to A/C: ${to} . Your available balance is Tk. 88,000.00.`, at);
const sc = (what: string, at = '2026-12-10T21:28') => mail('SMSBanking.BD@sc.com', 'Standard Chartered Transaction Alert', ` Alerts CASA\n\n| | [ ](#) | Alerts December 10 2026, 09:28 PM | |\n\n| Dear Client, |\n| |\n| ${what} |\n| |\n| Don't miss out on the latest promotions & benefits. |`, at);
const daraz = (order: string, total: string, o: { paid?: string; subject?: string; row?: string; at?: string; clock?: string } = {}) => mail('DARAZ Bangladesh <noreply@support.daraz.com.bd>', o.subject ?? `Yay, your Order ${order} is confirmed!`,
  `Yay, your Order #${order} is confirmed!\n[](https://c.daraz.example/t?url=https%3A%2F%2Fx)\nWe have received your Order *${order}* on ${o.clock ?? '10 December 2026 16:36'}.\n\n| Subtotal: | Tk | 1,000.00 |\n| Shipping fee: | Tk | 115.00 |\n| Total Saving: | Tk | (12.00) |\n| ${o.row ?? 'Total (inclusive of tax, if any):'} | Tk | ${total} |\n\n| Shipping option: | STANDARD |\n| Paid by: | ${o.paid ?? 'Credit or Debit Card'} |\n\n| *Note:* If you have selected * Cash on Delivery or Easy Monthly Installments (EMI) * a fee has been added. |`, o.at);
const panda = (order: string, total: string, at?: string) => mail('foodpanda <info@mail.foodpanda.com.bd>', 'Your order has been placed.',
  `foodpanda * { font-family: 'X', sans-serif; }\nYour order from\nRice House - Banani has been placed.\n\nOrder number\n\n${order}\n\nOrder time\n\n2026-12-10 13:03:36\n\n<tr>\n<td colspan="3" style="x"><strong>1 X</strong><strong>Tk 255.00</strong></td>\n</tr>\n\nSubtotal\nTk\n631.00\n\nPlatform fee\nTk\n24.00\n\nIncluding\ntax\nTk\n31.00\n\nOrder Total\nTk\n${total}\n`, at);
const pandaRefund = (order: string, total: string, why = 'cancelled due to unforeseen circumstances, but we\'ve\nissued a full refund') => mail('foodpanda <info@mail.foodpanda.com.bd>', "Here's your refund💰🎉",
  `your order was ${why.split(' ')[0]}, here's your refund\n\nHey,\n Your\norder was ${why}. Check your refund\naccount ( https://foodpanda.example/refund-account/${order}/refund-to-wallet ).\n\nTotal refund:\nTk ${total}\nUse it on your next order.`, '2026-12-10T18:00');
const uber = (total: string, how: string) => mail('Uber Receipts <noreply@uber.com>', 'Your Thursday afternoon trip with Uber',
  `| Dec 10, 2026 2:35 PM |\n| Thanks for riding. |\n| Total | BDT ${total} |\n\n| Estimated fare: BDT 390.10 |\n| Base Fare | BDT 150.00 |\n| Booking Fee [](https://email.example/c/eJy) | BDT 9.00 |\n\n| Payments |\n\n| |\n| ${how} | BDT ${total} |\n| License Plate: |\n| DHM-GA-10-1111 |`, '2026-12-10T15:30');
const pathao = mail('Pathao Ride <no-reply@pathao.com>', 'Your December 10, 2026 Pathao trip!',
  `<!DOCTYPE html>\n<html><head><style>.a { width: 100% }</style></head><body><p>Thank you for riding Pathao Bike</p><div>\n Ride #KABC12\n</div><div>December 10, 2026</div><div>৳131.50</div><div>06:10 PM</div><div>Kacchi Restaurant, Banani</div><div>Sub Total</div>\n<div>160.00</div><div>Promo</div><div>-28.50</div><div class="t">\n Total\n</div>\n<div> ৳131.50 </div><div>Paid via</div><div>Cash</div></body></html>`, '2026-12-10T21:12');

describe('real layouts', () => {
  it.each<[string, IncomingMessage, object]>([
    ['MTB card purchase', mtb('540.00', 'MR D I Y BANANI'), { amount: 54000, type: 'expense', last4: '4321', merchant: 'MR D I Y BANANI', time: '14:36', categoryId: 'shopping', unsure: false }],
    ['MTB names a shop it cuts short', mtb('265.00', 'Foodpanda Bangladesh L'), { merchant: 'Foodpanda', brand: 'foodpanda' }],
    ['BRAC cash machine, lakh commas', mail('BRAC Bank Info <noreply@bracbank.com>', 'Transaction Alert for your BRAC Bank Debit Card', 'Dear Customer,\n\nTK 1,20,000.00 withdrawn from A/C#12345**7788 on 10-12-26 @ 05:20 PM from BANANI ATM DHAKA BD. Balance TK 2,50,000.00.'), { amount: 12000000, type: 'cash_withdrawal', last4: '7788', time: '17:20' }],
    ['BRAC QR payment', astha('QR  Payment', '| *From :* | | A PERSON 4111-92XX-XXXX-2222 |\n| *Merchant Name* | | M/S ROSE PHARMACY |\n| *Merchant ID* | | 4427130002540000 |\n| *Amount* | | BDT 640.00 |\n| *Available Balance* | | BDT 77,000.00 |\n| *Payment Date* | | 10-Dec-2026 06:15:20 PM |\n| *Reference Number* | | S5410000 |'), { amount: 64000, type: 'expense', last4: '2222', merchant: 'ROSE PHARMACY', categoryId: 'health', ref: 'S5410000' }],
    ['BRAC card bill', astha('Credit Card Payment', 'Your BBL A/C: 1**7788 has been Debited by Tk 21,500.25 and Credited to Card No: 4088-60XX-XXXX-3333. Your BBL A/C balance is now Tk 66,000.00'), { amount: 2150025, type: 'card_payment', last4: '7788', toLast4: '3333' }],
    ['BRAC to bKash', astha('bKash Fund Transfer Success', 'Tk 10,000.00 has been transferred from your BBL A/C : 1**7788 to BKASH wallet: 01700001234. Your BBL A/C balance is now Tk. 90,000.00'), { merchant: 'Transfer to bKash ••1234', last4: '7788', unsure: true }],
    ['BRAC salary from abroad', mail('FXPAY <noreply.remittance@bracbank.com>', 'Inward remittance transaction complete IRM-400001 A PERSON', 'Dear Customer,Greetings from BRAC Bank LimitedYour remittance has been deposited successfully, IRM-400001 BDT:150000.50, Sender Name: PAYROLL CO.For any query, please call- +880960'), { amount: 15000050, type: 'income', categoryId: 'salary', ref: 'IRM-400001' }],
    ['MTB transfer to another bank', mail('MTB <adc.admin@mutualtrustbank.com>', 'Other Bank Fund Transfer Through NPSB is Successful', 'You have successfully completed a transaction to Other Bank Account/Card. Details Below :\n\n| From account number | : | 131*****555 |\n| To account number | : | 105*****788 |\n| Amount transferred | : | BDT. 100,000.00 |\n| Transaction date and time | : | 12/10/2026 2:36:31 PM |\n| *Transaction id* | : | *29400000* |'), { amount: 10000000, last4: '555', toLast4: '788', date: '2026-12-10', unsure: true }],
    ['Standard Chartered debit', sc('BDT 6500.00 was debited from Acc. ending xxxxxxx9900 on 10-Dec-26. Available balance is now BDT 41,000.00.'), { amount: 650000, type: 'expense', last4: '9900', time: '21:28', unsure: true }],
    ['Standard Chartered deposit', sc('BDT 815.00 was deposited to Acc. ending xxxxxxx9900. Available balance is now BDT 42,000.00'), { amount: 81500, type: 'income', last4: '9900' }],
    ['Daraz order, in Chinese time', daraz('690000000000001', '1,120.00'), { amount: 112000, merchant: 'Daraz', ref: '690000000000001', paidCash: false, time: '14:36' }],
    ['Daraz delivery', daraz('690000000000001', '1,080.00', { row: 'Total (GST Incl.):' }), { amount: 108000 }],
    ['Daraz paid in cash', daraz('690000000000002', '500.00', { paid: 'Cash on Delivery' }), { paidCash: true }],
    ['Foodpanda order', panda('abcd-2650-wxyz', '655.00'), { amount: 65500, ref: 'ABCD-2650-WXYZ', time: '13:03' }],
    ['Uber cash ride', uber('412.30', 'Cash'), { amount: 41230, brand: 'uber', paidCash: true, time: '14:35' }],
    ['Pathao ride sent as a web page', pathao, { amount: 13150, merchant: 'Pathao', categoryId: 'transport', paidCash: true, ref: 'KABC12' }],
    ['payment gateway receipt', mail('SSLCOMMERZ <onlinepayment@sslcommerz.com>', 'Payment Received For Transaction ID 2612101606260000WBX', 'body {\n font-size: 10px;\n}\nInvoice\n Merchant Name\n Gadget Shop\n Payment Type\n bKash\n Sub Total:\n Total:\n 2310.00\n BDT 0.00\n Amount paid\n\n BDT 2310.00\n For refund policy please visit the website'), { amount: 231000, type: 'expense', merchant: 'Gadget Shop', fromBank: false }],
  ])('reads %s', (_name, m, want) => {
    const r = parseMessage(m);
    expect(r.kind).toBe('txn');
    if (r.kind === 'txn') expect(r.txn).toMatchObject(want);
  });

  it.each<[string, IncomingMessage]>([
    ['a sign-in notice', astha('Login successfully', 'You successfully logged in to BRAC Bank Internet Banking on 10 December,2026 at 07:48:36 PM.')],
    ['reward points', astha('Redeem Transactions against Reward Point', 'Transaction redeem request of BDT 150 against reward points 500 has been executed successfully.')],
    ['money that is still on its way', mail('noreply.remittance@bracbank.com', 'Pre-notification of Inward remittance IRM-400001', 'We have received an inward remittance of USD 1000.00. This is only a pre-notification')],
    ['a transfer only submitted', mail('iBanking.Bangladesh@sc.com', 'Domestic Transfer - NPS -Submitted', 'Your NPS Fund Transfer request has been submitted for processing. Payment Amount BDT 50,000.00')],
    ['a transfer that failed', mail('iBanking.Bangladesh@sc.com', 'Domestic Transfer - NPS -Failed', 'Your NPS Fund Transfer request has failed. Payment Amount BDT 50,000.00')],
    ['a card offer', mail('MTB Card <card@mutualtrustbank.com>', 'Dine, Pay & Win a Scooter', '')],
    ['an Uber offer', mail('Uber <uber@uber.com>', 'Year-end getaway?', 'Save on Intercity trips. Total savings Tk 1000 when you ride. Receipt')],
    ['a return request', mail('noreply@support.daraz.com.bd', 'Your refund is on the way!', 'Return Request Received\nWe have received your Return Request from Order 690000000000001.\nTotal: Tk. 275.00')],
    ['the second email about a refund', mail('info@mail.foodpanda.com.bd', 'Your refund transfer is complete. 💰', "We've transferred your refund of Tk 500.00 back to your original payment method")],
  ])('leaves out %s', (_name, m) => expect(parseMessage(m).kind).toBe('skip'));
});

describe('real mail, counted once', () => {
  it('pairs a Foodpanda order with its MTB alert', () => {
    const s = run(panda('abcd-2650-wxyz', '655.00', '2026-12-10T13:03'), mtb('655.00', 'Foodpanda Bangladesh L', '10-DEC-2026 13:03', '2026-12-10T13:04'));
    expect(totals(s)).toEqual([655, 0]);
    expect(review(s)).toHaveLength(0);
  });
  it('knows one card charge for several Daraz orders, in any order', () => {
    const a = daraz('690000000000001', '900.00'), b = daraz('690000000000003', '350.00'), c = mtb('1,250.00', 'Daraz Bangladesh Limit');
    for (const list of [[a, b, c], [c, a, b], [a, c, b]]) {
      const s = run(...list);
      expect(totals(s)).toEqual([1250, 0]);
      expect(review(s)).toHaveLength(0);
      expect(s.txns.filter((t) => t.status === 'counted').every((t) => t.bank && t.accountId)).toBe(true);
    }
  });
  it('counts a Daraz order once when delivery prints another total', () => {
    expect(totals(run(daraz('690000000000001', '1,120.00'), daraz('690000000000001', '1,080.00', { subject: 'Delivery of your Order 690000000000001', at: '2026-12-14T12:00' })))).toEqual([1120, 0]);
  });
  it('takes back a cancelled Foodpanda order once', () => {
    const order = panda('abcd-2650-wxyz', '420.00', '2026-12-10T13:03'), back = pandaRefund('abcd-2650-wxyz', '420.00');
    expect(totals(run(order, back, back))).toEqual([0, 0]);
    expect(totals(run(order, mtb('420.00', 'Foodpanda Bangladesh L', '10-DEC-2026 13:03'), back))).toEqual([0, 0]);
  });
  it('takes a part refund off the order', () => {
    expect(totals(run(panda('abcd-2650-wxyz', '655.00', '2026-12-10T13:03'), pandaRefund('abcd-2650-wxyz', '15.00', "modified, so we've issued a partial refund")))).toEqual([640, 0]);
  });
  it('does not refund a Daraz order that cancelling already took out', () => {
    const from = 'DARAZ Bangladesh <noreply@support.daraz.com.bd>';
    const cancel = mail(from, 'Your cancellation request is successful', 'Item(s) from your order has been successfully cancelled. The item(s) from your *Order 690000000000001* has been cancelled.');
    const refund = mail(from, 'Your refund is on the way!', 'Your refund is being processed into your account!\n*Order Number:* 690000000000001\n*Total Refund Amount:* 275\n| Total (GST Incl.): | Tk. | 275.00 |\n| Total refunded: | Tk. | 275.00 |', '2026-12-12T14:00');
    expect(totals(run(daraz('690000000000001', '275.00'), cancel, refund))).toEqual([0, 0]);
    expect(totals(run(daraz('690000000000001', '275.00'), refund))).toEqual([0, 0]);
  });
});

describe('money leaving a bank account', () => {
  it('waits for an answer, then remembers it for that account', () => {
    let s = run(npsb('12,010.00', '0**6420'));
    expect(totals(s)).toEqual([0, 0]);
    expect(review(s)[0].reason).toBe('unsure');
    const spent = add(applyChanges(s, edit(s, s.txns[0].id, { categoryId: 'home' })), npsb('8,010.00', '0**6420', '2026-12-10T19:00'));
    expect(totals(spent)).toEqual([20020, 0]);
    s = add(applyChanges(s, resolve(s, s.txns[0].id, 'transfer')), npsb('8,010.00', '0**6420', '2026-12-10T19:00'));
    expect(totals(s)).toEqual([0, 0]);
    expect(review(s)).toHaveLength(0);
  });
  it('takes a card bill as a bill, and only counts what the card bought', () => {
    const card = { id: 'k', name: 'City card 6420', kind: 'card' as const, last4: '6420', memberId: 'a' };
    let s = run(npsb('12,010.00', '3**6420'), npsb('5,010.00', '3**6420', '2026-12-10T17:00'));
    s = { ...s, accounts: [...s.accounts, card] };
    s = applyChanges(s, edit(s, s.txns[0].id, { type: 'card_payment', card: '6420' }));
    expect(review(s)).toHaveLength(0); // one answer for both
    s = add(s, npsb('8,010.00', '3**6420', '2026-12-11T19:00')); // and for the next one
    expect(s.txns.map((t) => [t.type, t.card, t.status])).toEqual(Array(3).fill(['card_payment', '6420', 'counted']));
    const spent = () => summarize(s.txns, '2026-12', unexplained(s.txns, s.accounts)).spent / 100;
    expect(spent()).toBe(25030); // no purchases known yet, so the bills stand for them
    s = applyChanges(s, { txns: [{ ...s.txns[0], id: 'p', type: 'expense', categoryId: 'shopping', accountId: 'k', card: null, amount: 2503000, date: '2026-12-05', merchant: 'Shop' }], accounts: [], messages: [], investments: [], dropped: [] });
    expect(spent()).toBe(25030); // the purchases, once
    s = applyChanges(s, edit(s, s.txns[0].id, { type: 'transfer' }));
    expect(s.txns[0].card).toBeNull();
  });
  it('never guesses for account endings that many people share', () => {
    let s = run(npsb('4,000.00', '1**0001'));
    s = add(applyChanges(s, edit(s, s.txns[0].id, { categoryId: 'home' })), npsb('5,000.00', '1**0001', '2026-12-10T19:00'));
    expect(review(s)).toHaveLength(1);
  });
  it('knows our own accounts', () => {
    const s = run(sc('BDT 815.00 was deposited to Acc. ending xxxxxxx9900. Available balance is now BDT 42,000.00', '2026-12-09T10:00'), npsb('12,010.00', '1**9900'));
    expect(review(s)).toHaveLength(0);
    expect(totals(s)).toEqual([0, 815]);
  });
  it('joins the two ends of a move, fee or not, in either order', () => {
    const out = npsb('12,010.00', '1**9900', '2026-12-10T21:28');
    const into = sc('BDT 12000.00 was deposited to Acc. ending xxxxxxx9900. Available balance is now BDT 52,000.00');
    for (const list of [[out, into], [into, out]]) {
      const s = run(...list);
      expect(totals(s)).toEqual([0, 0]);
      expect(review(s)).toHaveLength(0);
    }
  });
  it('joins the alert and the bank email about one transfer', () => {
    const alert = sc('BDT 50000.00 was debited from Acc. ending xxxxxxx9900 on 10-Dec-26. Available balance is now BDT 9,000.00.');
    const email = mail('iBanking.Bangladesh@sc.com', 'Domestic Transfer - NPS -Successful', '| Your NPS Fund Transfer request has been processed successfully. |\n| | Transfer To | XXXXXXXXX2468 |\n| | Payment Reference Number | fte96283dc500000 |\n| | Payment Amount | BDT 50,000.00 |\n| | Transfer From | XXXXXXX9900 |\n| | Status | Successful |', '2026-12-10T21:29');
    for (const list of [[alert, email], [email, alert]]) {
      const s = run(...list);
      expect(s.txns).toHaveLength(1);
      expect(s.txns[0]).toMatchObject({ merchant: 'Transfer to ••2468', status: 'review' });
    }
  });
  it('calls the card a bill payment went to a card', () => {
    const s = run(astha('QR  Payment', '| *From :* | | A PERSON 4088-60XX-XXXX-3333 |\n| *Merchant Name* | | ROSE PHARMACY |\n| *Amount* | | BDT 100.00 |'),
      astha('Credit Card Payment', 'Your BBL A/C: 1**7788 has been Debited by Tk 100.00 and Credited to Card No: 4088-60XX-XXXX-3333. Your BBL A/C balance is now Tk 66,000.00', '2026-12-10T19:00'));
    expect(totals(s)).toEqual([100, 0]);
    expect(s.accounts.find((a) => a.last4 === '3333')?.kind).toBe('card');
  });
});

it('gives people an importer that runs', () => {
  const code = gmailScript('https://x.example', 'k');
  expect(() => new Function(code)).not.toThrow();
  const words = new Function(`${code}; return words;`)() as (s: string) => string;
  expect(words('<html><style>.a { b }</style><td>Total</td>\n\n<td>5</td></html>')).toBe('\nTotal\n5\n');
});
