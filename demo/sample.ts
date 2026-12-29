/** A made-up year for a made-up couple, put through the same reader and duplicate checks as the real app. */
import { DEFAULT_ACCOUNTS, DEFAULT_CATEGORIES } from '../lib/categories';
import { addMonths, daysIn, dhaka, monthOf } from '../lib/dates';
import { addEntry, addInvest, applyChanges, ingest } from '../lib/service';
import type { InvestmentFacts, State } from '../lib/types';

export function sample(): State {
  let seed = 7, n = 0;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const near = (x: number, by = 0.2, to = 10) => Math.round((x * (1 - by + rnd() * by * 2)) / to) * to;
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const id = () => `s${++n}`;
  const money = (x: number) => x.toLocaleString('en-US', { minimumFractionDigits: 2 });
  const today = dhaka().date;
  let s: State = {
    version: 1, me: 'rafi', members: [{ id: 'rafi', name: 'Rafi' }, { id: 'nadia', name: 'Nadia' }], categories: DEFAULT_CATEGORIES, txns: [], messages: [], investments: [],
    accounts: [...DEFAULT_ACCOUNTS, { id: 'bank-r', name: "Rafi's bank", kind: 'bank', last4: '1234', memberId: 'rafi' }, { id: 'bank-n', name: "Nadia's bank", kind: 'bank', last4: '5678', memberId: 'nadia' },
      { id: 'card', name: 'Credit card', kind: 'card', last4: '8876', memberId: 'rafi' }, { id: 'bk-r', name: "Rafi's bKash", kind: 'wallet', last4: null, memberId: 'rafi' }, { id: 'bk-n', name: "Nadia's bKash", kind: 'wallet', last4: null, memberId: 'nadia' }],
  };
  const events: [string, () => void][] = [];
  const on = (date: string, fn: (d: string, time: string) => void) => { if (date <= today) events.push([date, () => fn(date.split('-').reverse().join('/'), `${10 + Math.floor(rnd() * 11)}:${10 + Math.floor(rnd() * 49)}`)]); };
  const mail = (who: string, date: string, body: string, sender = 'Demo Bank Alerts <alerts@bank.example>', subject = 'Transaction alert') => { s = applyChanges(s, ingest(s, { externalId: id(), source: 'email', sender, subject, body, receivedAt: `${date}T15:00:00Z` }, who, id, `${date}T15:00:00Z`)); };
  const hand = (who: string, date: string, categoryId: string, taka: number, note: string, accountId = 'cash') => { s = applyChanges(s, addEntry(s, { id: id(), date, amount: taka * 100, type: 'expense', categoryId, accountId, merchant: '', note }, who, `${date}T16:00:00Z`)); };
  const ref = () => `DM${(1e8 + Math.floor(rnd() * 9e8)).toString(36).toUpperCase()}7`;

  for (let i = 11; i >= 0; i--) {
    const m = addMonths(monthOf(today), -i);
    const day = (d: number) => `${m}-${String(Math.min(d, daysIn(m))).padStart(2, '0')}`;
    const card = (d: number, shop: string, x: number) => on(day(d), (dt, t) => mail('rafi', day(d), `BDT ${money(x)} was spent on your credit card ****8876 at ${shop} on ${dt} ${t}.`));
    const bkash = (who: string, d: number, to: string, x: number) => on(day(d), (dt, t) => mail(who, day(d), `Payment Tk ${money(x)} to ${to} successful. Fee Tk 0.00. TrxID ${ref()} at ${dt} ${t}`, 'bKash <alerts@bkash.example>', ''));
    const cash = (who: string, d: number, c: string, x: number, note: string) => on(day(d), () => hand(who, day(d), c, x, note));

    on(day(1), (dt) => mail('rafi', day(1), `Your A/C ***1234 has been credited with BDT ${money(i > 5 ? 118000 : 126000)} being SALARY on ${dt}.`));
    on(day(2), (dt) => mail('nadia', day(2), `Your A/C ***5678 has been credited with BDT 84,000.00 being SALARY on ${dt}.`));
    on(day(3), (dt, t) => mail('rafi', day(3), `BDT 38,000.00 debited from your A/C ***1234 for HOUSE RENT on ${dt} ${t}.`));
    on(day(4), (dt, t) => mail('rafi', day(4), `BDT 18,000.00 withdrawn from your A/C ***1234 at ATM Dhanmondi on ${dt} ${t}.`));
    on(day(16), (dt, t) => mail('nadia', day(16), `BDT 10,000.00 withdrawn from your A/C ***5678 at ATM Banani on ${dt} ${t}.`));
    on(day(12), (dt) => mail('rafi', day(12), `We have received your credit card payment of BDT ${money(near(30000, 0.2, 500))} for card ****8876 on ${dt}.`));
    on(day(20), (dt, t) => mail('rafi', day(20), `Send Money Tk 5,000.00 to 01800000000 successful. TrxID DMSEND${i}77 at ${dt} ${t}`, 'bKash <alerts@bkash.example>', ''));
    on(day(20), (dt, t) => mail('nadia', day(20), `You have received Tk 5,000.00 from 01700000000. TrxID DMSEND${i}77 at ${dt} ${t}`, 'bKash <alerts@bkash.example>', ''));
    cash('nadia', 5, 'staff', 7000, 'Cook, monthly'); cash('rafi', 5, 'staff', 5000, 'Cleaner, monthly'); cash('rafi', 6, 'staff', 3000, 'Building guard');
    for (const d of [4, 8, 13, 18, 23, 28]) card(d, pick(['SHWAPNO', 'CHALDAL', 'UNIMART']), near(4200, 0.35));
    for (const d of [5, 11, 17, 22, 27]) card(d, pick(['PIZZA HOUSE', 'NORTH END COFFEE', 'KACCHI BARI RESTAURANT']), near(1700, 0.5));
    for (const d of [7, 14, 21, 26]) bkash('nadia', d, 'Foodpanda', near(720, 0.4));
    for (const d of [3, 6, 9, 12, 15, 19, 24, 25]) bkash(pick(['rafi', 'nadia']), d, pick(['Uber', 'Pathao']), near(380, 0.4));
    for (const d of [4, 7, 10, 15, 18, 22]) cash(pick(['rafi', 'nadia']), d, 'transport', near(420, 0.4), pick(['Rickshaw', 'CNG', 'Rickshaw to the market']));
    for (const d of [6, 13, 20, 26]) cash('nadia', d, 'groceries', near(2300, 0.3), 'Fish and vegetables');
    bkash('rafi', 9, 'DESCO', near(i > 3 && i < 9 ? 5600 : 2900)); bkash('rafi', 10, 'Link3 Internet', 1500);
    card(15, 'AARONG', near(i === 9 ? 24000 : 4800, 0.4)); if (i % 3 === 0) card(19, 'LAZZ PHARMA', near(3600, 0.4)); if (i === 2) card(21, 'BIMAN AIRLINES', 31000);
    on(day(10), () => hand('rafi', day(10), 'family', 15000, 'Sent to parents', 'bank-r'));
  }
  events.sort((a, b) => a[0].localeCompare(b[0])).forEach(([, f]) => f());

  // A few loose ends, so "To check" has something in it.
  const last = s.txns.filter((t) => t.merchant === 'SHWAPNO' || t.merchant === 'CHALDAL' || t.merchant === 'UNIMART').at(-1)!;
  mail('nadia', last.date, `Thanks for shopping with us. Order total BDT ${money(last.amount / 100)}.`, 'Supershop receipts <orders@supershop.example>', 'Your receipt');
  mail('rafi', today, 'USD 22.00 was spent on your credit card ****8876 at CLOUD STORAGE CO.');
  mail('nadia', today, 'BDT 1,850.00 was spent on your debit card ****5678 at ZEBRA HOUSE 21:14.');

  const from = (months: number, day: number) => `${addMonths(monthOf(today), months)}-${String(day).padStart(2, '0')}`;
  // Money that is not spending or salary: dividends, and loans to people.
  const put = (months: number, day: number, type: 'income' | 'loan_out' | 'loan_in', taka: number, merchant: string, categoryId: string | null = null) => {
    if (from(months, day) <= today) s = applyChanges(s, addEntry(s, { id: id(), date: from(months, day), amount: taka * 100, type, categoryId, accountId: 'bank-r', merchant, note: '' }, 'rafi', new Date().toISOString()));
  };
  put(-9, 14, 'income', 6400, 'Demo Broker shares', 'dividend'); put(-5, 18, 'income', 9100, 'Demo Growth Fund', 'dividend'); put(-1, 11, 'income', 7350, 'Demo Broker shares', 'dividend');
  put(-4, 9, 'loan_out', 40000, 'Tareq'); put(-2, 9, 'loan_in', 15000, 'Tareq'); put(-1, 9, 'loan_in', 10000, 'Tareq'); put(-1, 21, 'loan_out', 12000, 'Mitu'); put(-7, 8, 'loan_out', 5000, 'Shila'); put(-6, 8, 'loan_in', 5000, 'Shila');
  const own = (f: Partial<InvestmentFacts> & Pick<InvestmentFacts, 'kind' | 'name'>) => { s = applyChanges(s, addInvest(s, id(), { memberId: 'rafi', amount: null, monthly: null, rate: null, rateOver: 'year', start: null, months: null, end: null, autoRenew: null, value: null, hold: null, last4: null, note: '', ...f }, `${today}T10:00:00Z`)); };
  own({ kind: 'fdr', name: 'Demo Bank FDR', amount: 20000000, rate: 8.5, months: 6, start: from(-8, 12), autoRenew: true, last4: '4410' });
  own({ kind: 'dps', name: 'Holiday savings', memberId: 'nadia', monthly: 500000, rate: 9, months: 24, start: from(-9, 10), autoRenew: false });
  own({ kind: 'certificate', name: 'Family savings certificate', memberId: 'nadia', amount: 30000000, rate: 11, months: 60, start: from(-26, 5), autoRenew: false });
  own({ kind: 'fund', name: 'Demo Growth Fund', amount: 12000000, value: 12960000 });
  own({ kind: 'stocks', name: 'Demo Broker shares', amount: 18500000, value: 17720000 });
  return s;
}
