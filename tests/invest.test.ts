/** Investment emails and statements as the banks, brokers and funds lay them out. Every name, number and amount is made up. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_ACCOUNTS } from '@/lib/categories';
import { investTotals, standing } from '@/lib/invest';
import { addInvest, applyChanges, editInvest, ingest } from '@/lib/service';
import type { IncomingMessage, InvestmentFacts, State } from '@/lib/types';

let n = 0;
const id = () => `i${++n}`;
const NOW = '2026-12-26T12:00:00Z';
const TODAY = '2026-12-26';
const empty = (): State => ({ version: 0, me: 'a', members: [], accounts: [...DEFAULT_ACCOUNTS], categories: [], txns: [], messages: [], investments: [] });
const mail = (sender: string, subject: string, body: string, date = '2026-12-24', statement?: string): IncomingMessage => ({ externalId: id(), source: 'email', sender, subject, body, receivedAt: `${date}T09:00:00Z`, statement });
const add = (s: State, m: IncomingMessage, who = 'a') => applyChanges(s, ingest(s, m, who, id, NOW));
const run = (...l: IncomingMessage[]) => l.reduce((s, m) => add(s, m), empty());
const facts = (f: Partial<InvestmentFacts>): InvestmentFacts => ({ kind: 'fdr', name: 'FDR', memberId: 'a', amount: null, monthly: null, rate: null, rateOver: 'year', start: null, months: null, end: null, autoRenew: null, value: null, hold: null, last4: null, note: '', ...f });
const typed = (f: Partial<InvestmentFacts>, s = empty()) => applyChanges(s, addInvest(s, id(), facts(f), NOW));

const advice = mail('City Bank <no-reply@citybankplc.com>', 'DPS e-advice', '| Particulars | Details |\n| DPS Account Number | 900******004 |\n| DPS Account Title | A PERSON |\n| Issuance Date | 12-MAY-26 |\n| Transaction Amount | BDT 4,000.00 |\n| Period (Tenure) | 12 Months |\n| Maturity Date | 12-MAY-27 |\n| Maturity Amount | BDT 50,300.00 |\n| Auto Renewal | No |\n| Interest Rate | 7 % |', '2026-05-12');
const notice = mail('City Bank <noreply@citybankplc.com>', 'Advance notice for DPS Payment', '<html><body><p>This is a reminder that the installment payment of BDT 4000 for your DPS (9000*****2004) is due on 15-DEC-26.</p></body></html>', '2026-12-12');
const opened = mail('CITYTOUCH <citytouch@thecitybank.com>', 'You opened a Monthly Deposit Account', '| Your Monthly DPS has been opened |\n| DPS Account Number | 9000000002001 |\n| Installment Amount | BDT 3,000.00 |\n| Tenure | 9 Months |\n| Interest Rate | 8.00 % |\n| Installment Start Date | 03-SEP-2024 |\n| Source Account | 231110***4002 |', '2024-09-03');
const edge = (units: string, cost: string, value: string, on: string, date: string) => mail('EDGE AMC Limited <no-reply@edgeamc.app>', 'EDGE Example Income Fund | Weekly Investment Update', `Dear A Person,\nThe table below summarizes details of your investment in EDGE Example Income Fund as on ${on}.\n| Investment Summary |\n| Number of units | ${units} |\n| Average cost/ unit | BDT. 13.10 |\n| NAV/ unit | BDT. 14.00 |\n| Investment value at cost | BDT. ${cost} |\n| Market value | BDT. ${value} |\n| Unrealized gain | BDT. 900.00 |`, date);
const sip = mail('EDGE AMC Limited <no-reply@edgeamc.app>', 'Reminder of SIP Investment | EDGE Mutual Funds', 'As instructed, your SIP payments of BDT 3000.00 will be executed on 10th of each month.', '2026-12-09');
const vipb = (rows: string, on = '24 December 2026', date = '2026-12-24') => mail('VIPB <no-reply@vipbamc.com>', `Your VIPB Portfolio Statement — ${on}`, 'Please find attached.', date, `Portfolio Statement\nGenerated on: ${on}\nFund Name Units\n${rows}\nTotal Portfolio 900 — — 11,000.00 12,000.00 0.00 +5.69%`);
const GROWTH = 'VIPB Example Growth Fund 1,000 12.00 13.00 12,000.00 13,000.00 310.00 +8.33%';
const INCOME = 'VIPB Example Income Unit Fund 2,000 12.50 13.10 25,000.00 26,200.00 — +4.80%';
const shares = (rows: string, total: string, on = '24-Dec-2026') => mail('CBL <cblportfolio@citybrokerageltd.com>', 'Daily Statements from CBL', 'Attached.', '2026-12-24', `Portfolio Statement\nClient Code : X0001 Name : A PERSON Date : ${on}\nCompany Name Group Total Saleable\n${rows}\nAs per Rule 9, Sub-5(g)\nGrand Total : ${total}`);
const idlc = mail('IDLC Securities Limited <idlcslcs@idlc.com>', 'Portfolio Statement', 'Attached.', '2026-12-24', 'Client Wise Portfolio Statement\nAs on : 24-Dec-2026\nClient Code : X0002 BO ID : 1\nGrand Total :\nUnit Fund Holding\nInstrument Name Total Quantity\nEDGE Example IF 700\nIDLC AM Example Fund 5,100\nVIPB EXAMPLE GROWTH FUND 1,000\nBank Accounts for Fund Deposit:\nSome Other Fund 9');

describe('deposits from email', () => {
  it('reads a DPS and joins its reminders, in any order', () => {
    for (const l of [[advice, notice], [notice, advice]]) {
      const s = run(...l);
      expect(s.investments).toHaveLength(1);
      expect(s.investments[0]).toMatchObject({ kind: 'dps', name: 'City Bank DPS', monthly: 400000, rate: 7, months: 12, start: '2026-05-12', end: '2027-05-12', endAmount: 5030000, autoRenew: false, last4: '2004' });
      expect(s.txns).toEqual([]); // saving is not spending
      expect(standing(s.investments[0], TODAY)).toMatchObject({ state: 'active', paid: 8, putIn: 3200000, daysLeft: 137, atEnd: 5030000, atEndEstimated: false, estimated: true });
    }
  });
  it('shows one that ran out as ended', () => {
    const [i] = run(opened).investments;
    expect(standing(i, TODAY)).toMatchObject({ state: 'ended', end: '2025-06-03', paid: 9, putIn: 2700000 });
    expect(investTotals([i], TODAY).active).toBe(0);
  });
  it('does not open a deposit from an old reminder alone', () => {
    expect(run({ ...notice, externalId: id(), receivedAt: '2026-03-12T09:00:00Z' }).investments).toEqual([]);
  });
});

describe('funds and shares', () => {
  it('keeps the newest weekly figure, whatever order they come in', () => {
    const a = edge('500', '6,550.00', '7,000.00', 'December 10, 2026', '2026-12-10'), b = edge('700', '9,170.00', '9,800.00', 'December 24, 2026', '2026-12-24');
    for (const l of [[a, sip, b], [a, b, sip]]) {
      const s = run(...l);
      expect(s.investments).toHaveLength(1);
      expect(s.investments[0]).toMatchObject({ kind: 'fund', units: 700, amount: 917000, value: 980000, asOf: '2026-12-24', monthly: 300000 });
      expect(standing(s.investments[0], TODAY)).toMatchObject({ putIn: 917000, worth: 980000, gain: 63000 });
    }
    expect(run(b, a).investments[0]).toMatchObject({ units: 700, value: 980000 });
  });
  it('counts a fund once when a broker lists it too', () => {
    const list = [edge('700', '9,170.00', '9,800.00', 'December 24, 2026', '2026-12-24'), vipb(`${GROWTH}\n${INCOME}`), idlc];
    for (const l of [list, [...list].reverse()]) {
      const s = run(...l);
      expect(s.investments.map((i) => i.name).sort()).toEqual(['EDGE Example Income Fund', 'IDLC AM Example Fund', 'VIPB Example Income Unit Fund', 'VIPB Example Growth Fund'].sort());
      expect(s.investments.find((i) => i.name.startsWith('IDLC'))).toMatchObject({ units: 5100, amount: null, value: null });
      expect(investTotals(s.investments, TODAY)).toMatchObject({ putIn: 4617000, worth: 4900000, gain: 283000, noCost: 1 });
    }
  });
  it('closes a fund that was sold', () => {
    const s = run(vipb(`${GROWTH}\n${INCOME}`, '17 December 2026', '2026-12-17'), vipb(GROWTH));
    expect(s.investments.find((i) => i.name.includes('Income'))?.closed).toBe('2026-12-24');
    expect(investTotals(s.investments, TODAY).worth).toBe(1300000);
  });
  it('reads every share, long names and losses included', () => {
    const s = run(shares('North Steel Re-Rolling A 245 245 92.00 22,540.00 99.00 24,255.00 1,715.00 7.61\nMills Ltd\nDelta Bank PLC B 1,000 800 11.00 11,000.00 10.50 10,500.00 -500.00 -4.55', '33,540.00 34,755.00 1,215.00 3.62'));
    expect(s.investments).toHaveLength(1);
    expect(s.investments[0]).toMatchObject({ kind: 'stocks', name: 'City Brokerage shares', amount: 3354000, value: 3475500 });
    expect(s.investments[0].holdings).toEqual([{ name: 'North Steel Re-Rolling Mills Ltd', units: 245, cost: 2254000, value: 2425500 }, { name: 'Delta Bank PLC', units: 1000, cost: 1100000, value: 1050000 }]);
  });
  it('leaves newsletters out', () => {
    const s = run(mail('EDGE AMC <info@edgeamc.com>', 'The Daily EDGE', 'Market value BDT 5,000.00'), mail('VIPB <info@vipbamc.com>', 'Client Portal Now Live', 'Order now, total BDT 900'));
    expect([s.investments, s.txns]).toEqual([[], []]);
  });
});

it('follows a farm from booking to payout', () => {
  const from = 'iFarmer <hello@ifarmer.asia>';
  const booked = mail(from, 'Order #5001 Successfully Booked!', 'Thank you for booking Green Valley Farm\nOrder ID - 5001\nTotal price - BDT 50000.0', '2026-10-01');
  const live = mail(from, 'Congratulations! Your Farm #5001 is Now LIVE', 'Farm Duration: 9 Months\nReturn: 14%', '2026-10-10');
  const done = mail(from, 'Congratulations! Your funded order #5001 has reached maturity', 'Your order has reached maturity.', '2027-07-10');
  expect(standing(run(booked).investments[0], TODAY).state).toBe('waiting');
  const s = run(live, booked);
  expect(s.investments[0]).toMatchObject({ name: 'Green Valley Farm', amount: 5000000, rate: 14, rateOver: 'total', months: 9 });
  expect(standing(s.investments[0], TODAY)).toMatchObject({ state: 'active', end: '2027-07-10', atEnd: 5700000 });
  expect(standing(add(s, done).investments[0], '2027-07-11').state).toBe('ended');
});

describe('typed in by hand', () => {
  it('works out an FDR and rolls an automatic one forward', () => {
    const f = { amount: 10000000, rate: 8, months: 6, start: '2026-01-10' };
    expect(standing(typed({ ...f, autoRenew: false }).investments[0], TODAY)).toMatchObject({ state: 'ended', end: '2026-07-10' });
    const s = standing(typed({ ...f, autoRenew: true }).investments[0], TODAY);
    expect(s).toMatchObject({ state: 'active', end: '2027-01-10', daysLeft: 15, since: '2026-07-10', putIn: 10000000, atEnd: 10816000 });
    expect(s.worth).toBeGreaterThan(10400000);
    expect(s.worth).toBeLessThan(10816000);
  });
  it('takes a renewed FDR as its bank app shows it: first opening date, next end date, balance now', () => {
    const [i] = typed({ value: 15000000, rate: 7, months: 6, start: '2025-09-05', end: '2027-03-05', hold: 3000000 }).investments;
    expect(standing(i, TODAY)).toMatchObject({ state: 'active', putIn: null, worth: 15000000, estimated: false, gain: null, since: '2026-09-05', end: '2027-03-05', atEnd: 15525000 });
    expect(investTotals([i], TODAY)).toMatchObject({ worth: 15000000, noCost: 1, gain: 0 });
  });
  it('keeps what a person typed when an email disagrees, and still takes new prices', () => {
    let s = typed({ kind: 'fund', name: 'EDGE Example Income Fund', amount: 900000 });
    s = add(s, edge('700', '9,170.00', '9,800.00', 'December 24, 2026', '2026-12-24'));
    expect(s.investments).toHaveLength(1);
    expect(s.investments[0]).toMatchObject({ amount: 900000, value: 980000 });
  });
  it('joins a deposit typed with its last digits to its emails', () => {
    const s = add(typed({ kind: 'dps', name: 'Holiday savings', monthly: 400000, last4: '2004' }), advice);
    expect(s.investments).toHaveLength(1);
    expect(s.investments[0]).toMatchObject({ name: 'Holiday savings', end: '2027-05-12' });
  });
  it('never brings back what someone removed', () => {
    let s = run(advice);
    s = applyChanges(s, editInvest(s, s.investments[0].id, { removed: true }, NOW));
    s = add(s, notice);
    expect(s.investments).toHaveLength(1);
    expect(s.investments[0].removed).toBe(true);
  });
  it("keeps two people's holdings apart", () => {
    expect(add(run(vipb(GROWTH)), vipb(GROWTH), 'b').investments.map((i) => i.memberId)).toEqual(['a', 'b']);
  });
});
