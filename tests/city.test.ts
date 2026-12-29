/** City Bank, Othoba and Pickaboo mail as they really lay it out, and who may send mail at all. Every name, number and amount is made up. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_ACCOUNTS } from '@/lib/categories';
import { gmailScript } from '@/lib/gmail-script';
import { cashBook, summarize } from '@/lib/ledger';
import { parseMessage } from '@/lib/parse';
import { trusted } from '@/lib/senders';
import { applyChanges, edit, ingest } from '@/lib/service';
import type { IncomingMessage, State } from '@/lib/types';

let n = 0;
const id = () => `c${++n}`;
const NOW = '2026-12-10T12:00:00Z';
const empty = (): State => ({ version: 0, me: 'a', members: [], accounts: [...DEFAULT_ACCOUNTS], categories: [], txns: [], messages: [], investments: [] });
const mail = (sender: string, subject: string, body: string, at = '2026-12-10T16:20:00+06:00'): IncomingMessage => ({ externalId: id(), source: 'email', sender, subject, body, receivedAt: new Date(at).toISOString() });
const add = (s: State, m: IncomingMessage) => applyChanges(s, ingest(s, m, 'a', id, NOW));
const run = (...l: IncomingMessage[]) => l.reduce(add, empty());
const totals = (s: State) => { const m = summarize(s.txns, '2026-12'); return [m.spent / 100, m.income / 100]; };
const txn = (m: IncomingMessage) => { const r = parseMessage(m); return r.kind === 'txn' ? r.txn : r; };

const CITY = 'City Bank PLC <noreply@citybankplc.com>';
const TOUCH = 'CITYTOUCH <citytouch@thecitybank.com>';
const FOOT = '\nFor further assistance, please contact our 24/7 Call Center at 16234 or *+88 02 5550000*.';
const withdrawal = mail(CITY, 'BDT 7,500.00 Withdrawn from Your Account Ending in **4002', `| Transaction Alert |\n| You have withdrawn BDT 7,500.00 |\n| Card | 370000XXXXX5151 CityMaxx American Express Debit Card |\n| Date | 10-DEC-2026 04:19 PM |\n| Location | BANANI ATM |\n| Amount | BDT 7,500.00 |${FOOT}`);
const deposit = mail(CITY, 'BDT 61,000.00 Deposited to A/C 23111*****002', `| Deposit Alert |\n| You received BDT 61,000.00 as Deposit |\n| Account | 23111*****002 GENERAL SAVINGS A/C |\n| Date | 09-DEC-2026 07:06 PM |\n| Amount | BDT 61,000.00 |\n| Available Balance | BDT 90,000.00 |${FOOT}`);
const purchase = (shop: string) => mail(CITY, 'BDT 640.00 Transaction from Your Card Ending in **5151', `<html><body><table><tr><td>Transaction Alert</td></tr><tr><td>You made a BDT 640.00 Transaction</td></tr><tr><td>Card</td><td>370000XXXXX5151 CityMaxx American Express Debit Card</td></tr><tr><td>Date</td><td>10-DEC-2026 06:43 PM</td></tr><tr><td>Merchant</td><td>${shop}</td></tr><tr><td>Amount</td><td>BDT 640.00</td></tr></table><p>For further assistance, please contact us.</p></body></html>`);
const move = (to: string, amount = '9,000.00') => mail(TOUCH, 'You made a Fund Transfer', `| Citytouch Alert |\n| You have transferred BDT ${amount} to Account/Card ${to} |\n| Transaction Type | City Bank Transfer |\n| Transferred Amount | BDT ${amount} |\n| Service Charge | BDT 0.00 |\n| VAT | BDT 0.00 |\n| Grand Total | BDT ${amount} |\n| Remarks | |\n| From Account/Card | 231110***4002 |\n| To Account | ${to} |\n| Date & Time | 2026-12-10 11:09:25 |\n| Reference Number | CT10002600000${n} |${FOOT}`);
const wallet = mail(TOUCH, 'You made a Mobile Wallet Transfer', `| Citytouch Alert |\n| You have transferred BDT 2,000.00 to 017000*7788 |\n| Transaction Type | bKash Transfer |\n| Total Amount | BDT 2,000.00 |\n| From Account/Card | 231110***4002 |\n| Beneficiary Wallet Number | 017000*7788 |\n| Date and Time | 10-DEC-2026 08:21 PM |\n| Reference Number | CT200026000001 |${FOOT}`);

describe('City Bank', () => {
  it('reads each kind of alert', () => {
    expect(txn(withdrawal)).toMatchObject({ amount: 750000, type: 'cash_withdrawal', last4: '4002', date: '2026-12-10', time: '16:19' });
    expect(txn(deposit)).toMatchObject({ amount: 6100000, type: 'income', last4: '002', date: '2026-12-09' });
    expect(txn(purchase('SHWAPNO BANANI'))).toMatchObject({ amount: 64000, type: 'expense', last4: '5151', merchant: 'Shwapno', categoryId: 'groceries', unsure: false });
    expect(txn(purchase(''))).toMatchObject({ amount: 64000, type: 'expense', merchant: 'Card payment', unsure: false });
    expect(txn(move('110999***6001'))).toMatchObject({ amount: 900000, type: 'expense', last4: '4002', toLast4: '6001', merchant: 'Transfer to ••6001', unsure: true });
    expect(txn(wallet)).toMatchObject({ amount: 200000, last4: '4002', merchant: 'Transfer to bKash ••7788', unsure: true });
  });
  it('knows one account by three digits or four, and keeps other banks apart', () => {
    const brac = mail('BRAC Bank Astha <astha@bracbank.com>', 'Transaction', 'Your A/C: 1**0002 has been debited by Tk 100.00 for a purchase at ROSE PHARMACY.');
    for (const l of [[brac, deposit, withdrawal], [withdrawal, deposit, brac], [deposit, brac, withdrawal]]) {
      const banks = run(...l).accounts.filter((a) => a.kind !== 'cash').map((a) => `${a.bank} ${a.last4}`).sort();
      expect(banks).toEqual(['brac 0002', 'city 4002']);
    }
  });
  it('asks about a transfer and counts nothing until then', () => {
    const s = run(deposit, move('110999***6001'));
    expect(totals(s)).toEqual([0, 61000]);
    expect(s.txns.filter((t) => t.status === 'review')).toHaveLength(1);
  });
  it('leaves notices alone', () => {
    for (const subject of ['Notice of the 40th Annual General Meeting', 'Important Notice: Scheduled Maintenance', 'Dividend Tax Certificate'])
      expect(txn(mail(CITY, subject, 'Cash dividend BDT 500.00 credited to your account'))).toMatchObject({ kind: 'skip' });
  });
  it('puts right the transfers an older reader filed as spending', () => {
    const m = move('110999***6001');
    const s0 = empty();
    const old: State = { ...s0, accounts: [...s0.accounts, { id: 'x', name: 'CITYTOUCH 6001', kind: 'card', last4: '6001', memberId: 'a' }],
      txns: [{ ...run(withdrawal).txns[0], id: 't', type: 'expense', amount: 900000, merchant: 'further assistance', accountId: 'x', ref: null, time: null }],
      messages: [{ id: 'm', memberId: 'a', externalId: m.externalId, source: 'email', sender: TOUCH, subject: m.subject, snippet: '', receivedAt: m.receivedAt, outcome: 'added', txnId: 't' }] };
    expect(totals(old)).toEqual([9000, 0]);
    const s = add(old, m);
    expect(totals(s)).toEqual([0, 0]);
    expect(s.accounts.map((a) => a.last4)).toEqual([null, '4002']);
    expect(s.messages).toHaveLength(1);
    expect(s.txns.filter((t) => t.status !== 'ignored')).toHaveLength(1);
    expect(ingest(s, m, 'a', id, NOW).txns).toEqual([]); // and only once
  });
  it('reads again what an older reader skipped, but never what a person settled', () => {
    const m = withdrawal;
    const base = { id: 'm', memberId: 'a', externalId: m.externalId, source: 'email' as const, sender: CITY, subject: '', snippet: '', receivedAt: m.receivedAt, txnId: null };
    const inHand = (x: State) => cashBook(x.txns, '2026-12').inHand / 100;
    expect(inHand(add({ ...empty(), messages: [{ ...base, outcome: 'skipped' }] }, m))).toBe(7500);
    const s = run(m);
    const off = applyChanges(s, edit(s, s.txns[0].id, { removed: true }));
    expect(inHand(add(off, m))).toBe(0);
  });
});

describe('shops', () => {
  const othoba = (ref: string, subject: string, total: string, at?: string) => mail('Othoba <support@othoba.com>', subject, `Order Number: ${ref} Date Ordered: Thursday, December 10, 2026\n| *Sub-Total:* | *Tk ${+total - 60}* |\n| *Shipping:* | *Tk 60* |\n| *Order Total:* | *Tk ${total}* |`, at);
  it('counts an Othoba order once, however many parcels it comes in', () => {
    const s = run(othoba('7000001', 'Your order 7000001 has been placed on othoba.com', '1500'), othoba('7000001-1', 'Your order from othoba.com has been delivered.', '900', '2026-12-13T10:00:00+06:00'), othoba('7000001-2', 'Your order from othoba.com has been delivered.', '660', '2026-12-14T10:00:00+06:00'));
    expect(totals(s)).toEqual([1500, 0]);
    expect(s.txns[0]).toMatchObject({ merchant: 'Othoba', categoryId: 'shopping', ref: '7000001' });
  });
  it('reads a Pickaboo order as paid by card', () => {
    const m = mail('Pickaboo <support@pickaboo.com>', 'Your Pickaboo order confirmation', 'Your Order #8100000001 Placed on Dec 10, 2026, 2:35:43 AM\nPayment Method\nCard On Delivery\nShipping Method\nHome\n| Subtotal | BDT 2,500.00 |\n| Discount | -BDT 200.00 |\n| *Grand Total* | *BDT 2,300.00* |');
    expect(txn(m)).toMatchObject({ amount: 230000, brand: 'pickaboo', paidCash: false, ref: '8100000001' });
  });
});

describe('who may send mail', () => {
  it.each([
    ['City Bank <noreply@citybankplc.com>', true], ['noreply@alerts.bracbank.com', true],
    ['City Bank PLC <noreply@citybankplc.com.win-prize.top>', false], ['"noreply@citybankplc.com" <x@mail.top>', false], ['City Bank <alert@notcitybankplc.com>', false],
    ['bKash Reward <win@gmail.com>', false], ['City Bank <promotions@citybankplc.com>', false], ['BRAC Bank', false], ['<a@bracbank.com> <b@spam.top>', false],
  ])('%s', (from, yes) => expect(trusted(from)).toBe(yes));
  it('adds nothing from anyone else, whatever it says', () => {
    const s = run({ ...withdrawal, externalId: id(), sender: 'City Bank PLC <noreply@citybank-alerts.top>' });
    expect(s.txns).toEqual([]);
    expect(s.messages[0]).toMatchObject({ outcome: 'skipped', snippet: 'Not from a bank or shop we know' });
  });
});

describe('the Gmail importer', () => {
  const start = (inbox: { id: string; from: string; subject?: string; plain?: string; html?: string; files?: string[]; age?: number; trash?: boolean }[]) => {
    const sent: { externalId: string; body: string; file?: string }[] = [], asked: string[] = [], props: Record<string, string> = {};
    const letters = inbox.map((m) => ({
      getId: () => m.id, getFrom: () => m.from, getSubject: () => m.subject ?? '', getPlainBody: () => m.plain ?? '', getBody: () => m.html ?? '', isInTrash: () => !!m.trash,
      getDate: () => new Date(Date.now() - (m.age ?? 0) * 86400000), getAttachments: () => (m.files ?? []).map((f) => ({ getName: () => f, getSize: () => 60000, getBytes: () => f })),
    }));
    const world = {
      PropertiesService: { getUserProperties: () => ({ getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: string) => { props[k] = v; } }) },
      GmailApp: { search: (q: string, from: number) => { asked.push(q); return from ? [] : [letters]; }, getMessagesForThreads: (t: unknown[]) => t },
      UrlFetchApp: { fetch: (_: string, o: { payload: string }) => { sent.push(...JSON.parse(o.payload).messages); return { getResponseCode: () => 200 }; } },
      Utilities: { base64Encode: (b: string) => `b64:${b}` },
    };
    const sync = new Function(...Object.keys(world), `${gmailScript('https://x.example', 'k')}; return sync;`)(...Object.values(world)) as () => void;
    return { sync, sent, asked };
  };
  it('never asks for spam, and drops strangers in the same conversation', () => {
    const g = start([{ id: '1', from: CITY, plain: 'x'.repeat(300) }, { id: '2', from: 'City Bank <a@spam.top>', plain: 'x'.repeat(300) }, { id: '3', from: CITY, trash: true }]);
    g.sync();
    expect(g.asked.every((q) => q.includes('-in:spam') && q.includes('from:'))).toBe(true);
    expect(new Set(g.sent.map((m) => m.externalId))).toEqual(new Set(['1']));
  });
  it('reads the web version when the plain one is empty', () => {
    const g = start([{ id: '1', from: CITY, plain: 'To view the message, please use an HTML compatible email viewer!', html: '<table><tr><td>You made a BDT 640.00 Transaction</td></tr></table>' }]);
    g.sync();
    expect(g.sent[0].body).toContain('BDT 640.00');
  });
  it('sends a statement file once, and only the portfolio', () => {
    const g = start([{ id: '1', from: 'CBL <cblportfolio@citybrokerageltd.com>', plain: 'x'.repeat(300), files: ['News.pdf', 'Portfolio_X1.pdf'] }]);
    g.sync(); g.sync();
    expect(g.sent.filter((m) => m.file)).toEqual([expect.objectContaining({ file: 'b64:Portfolio_X1.pdf' })]);
  });
});
