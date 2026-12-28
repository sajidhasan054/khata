/** A credit card's monthly statement. Some banks send no alert for a card purchase, so this is where its shops come from. */
import { brandOf, GATEWAY } from './brands';
import { guessCategory } from './categories';
import { dayGap, validDate } from './dates';
import { applyChanges, file, fold, fromBefore, learned, none, sameEnding, type Books, type Changes } from './service';
import { asReported } from './match';
import { withCharge } from './parse';
import type { Account, Txn } from './types';

export interface StatementRow {
  date: string;
  merchant: string;
  /** What the bank billed, in poisha. */
  amount: number;
  credit: boolean;
  /** The amount in the shop's own currency, when that was not taka. */
  foreign: number | null;
  last4: string | null;
  /** Only on a bKash statement. */
  wallet?: { time: string; ref: string; how: string; fee: number };
}

/** Currencies a card is used in abroad. */
const ABROAD = 'USD|EUR|GBP|INR|SGD|AED|SAR|QAR|KWD|OMR|BHD|MYR|THB|TRY|CNY|HKD|JPY|KRW|AUD|CAD|CHF|LKR|NPR|PKR|IDR|MVR|VND';
const FOREIGN = new RegExp(String.raw`\b(?:${ABROAD})\b|\$`, 'i');
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY = String.raw`(?:\d{1,2}[-/. ](?:[A-Za-z]{3,9}|\d{1,2})(?:[-/., ]+(?:20\d{2}|\d{2})(?![\d,.]))?|[A-Za-z]{3,9} \d{1,2},? 20\d{2}|20\d{2}-\d{2}-\d{2})`;
const SUM = String.raw`(?:(?:BDT|${ABROAD}|Tk\.?|৳|\$)\s*)?[-+(]?\d[\d,]*\.\d{2}\)?-?(?:\s*(?:BDT|${ABROAD}))?(?:\s*(?:CR|DR)\b\.?)?`;
const ROW = new RegExp(String.raw`^(?:\d{1,3}[.)]?\s+)?(${DAY})\s+(?:${DAY}\s+)?(\S.*?)\s+(${SUM}(?:\s+${SUM})*)$`, 'i');
const NOT_A_PURCHASE = /\b(?:(?:opening|previous|closing|statement|current|total|available|outstanding|new) (?:balance|outstanding|due|amount|limit)|balance (?:brought|carried)|b\/f|sub-?total|total|minimum|credit limit|payment due)\b/i;

const poisha = (s: string) => Math.round(parseFloat(s.replace(/[^\d.]/g, '')) * 100);

/** The day in a row. A statement that leaves the year out means the last such day before it was made. */
function toDate(s: string, made: string): string | null {
  const iso = s.match(/^20\d{2}-\d{2}-\d{2}$/);
  if (iso) return validDate(s) ? s : null;
  const p = (n: number) => String(n).padStart(2, '0');
  const us = s.match(/^([A-Za-z]{3,9}) (\d{1,2}),? (20\d{2})$/);
  const m = us ? [s, us[2], us[1], us[3]] : s.match(/^(\d{1,2})[-/. ]([A-Za-z]{3,9}|\d{1,2})(?:[-/., ]+(\d{4}|\d{2}))?$/);
  if (!m) return null;
  const month = /^\d/.test(m[2]) ? +m[2] : MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1;
  const on = (y: string) => `${y}-${p(month)}-${p(+m[1])}`;
  if (m[3]) { const d = on(m[3].length === 2 ? `20${m[3]}` : m[3]); return validDate(d) ? d : null; }
  const d = on(made.slice(0, 4));
  const best = d > made ? on(String(+made.slice(0, 4) - 1)) : d;
  return validDate(best) ? best : null;
}

/** The bank prints 25 letters of the shop's name, then its town and country, with no space between when the name is long. */
const TOWN = String.raw`dhaka|>d ?aka|chattogram|chittagong|sylhet|gazipur|khulna|rajshahi|singapore|bangkok|kuala lumpur|dubai|doha|riyadh|jeddah|makkah|madina|istanbul|delhi|kolkata|mumbai|london|(?:mirpur|banani|gulshan|tejgaon|uttara|dhanmondi|mohammadpur|badda|motijheel|ramna|pallabi) ?tso`;
const AT_TOWN = new RegExp(String.raw`\s*(?:${TOWN})(?:\s+\d{3})?$`, 'i');
/** "SQUARE STORES LTD DHAKA BD" is "SQUARE STORES LTD". */
const shopName = (s: string) => {
  const t = s.replace(/\b\d{10,}\b/g, ' ').replace(/\s+/g, ' ').trim();
  return (t.replace(/(?:\s+|(?<=\s\d{3}|\.(?:com|COM)))[A-Z]{2}$/, '').replace(AT_TOWN, '').replace(/\s+\+?[\d-]{7,}$/, '').trim() || t).slice(0, 80);
};

/** Reads the purchases out of a statement's lines. `made` is the day it is read, or any later day than its rows. */
export function readStatement(lines: string, made: string): StatementRow[] {
  if (/\bbKash Statement\b/i.test(lines) && /\bTRX ID\b/i.test(lines)) return readWallet(lines);
  const rows: StatementRow[] = [];
  let last4: string | null = null, main: string | null = null, paying = false;
  for (const raw of lines.split('\n')) {
    const line = raw.replace(/\s+/g, ' ').trim();
    const m = line.match(ROW);
    const date = m && toDate(m[1], made);
    if (!m || !date || date > made) {
      // One statement can list the main card and then a supplementary one, each under its own number.
      const seen = line.match(/\b\d{4}[- ]?\d{0,2}[xX*]{2,}[-\sxX*]*(\d{4})\b/)?.[1] ?? line.match(/\bcard\b.{0,20}?[xX*]{2,}[-\s]*(\d{4})\b/i)?.[1];
      main ??= seen ?? null;
      // The top of each page names the main card again, in the middle of a supplementary card's list.
      if (seen && !(last4 && seen === main && /card (?:number|no)\b/i.test(line))) last4 = seen;
      if (/^payments?(?: received| details)?$/i.test(line)) paying = true;
      else if (seen || /^(?:interests?|fees|charges|refunds?|reversals?|credits|purchases|transactions|cash advances?|basic card|supplementary)\b/i.test(line)) paying = false;
      continue;
    }
    if (NOT_A_PURCHASE.test(m[2])) continue;
    const sums = [...m[3].matchAll(new RegExp(SUM, 'gi'))].map((x) => x[0]);
    const billed = sums[sums.length - 1];
    if (!poisha(billed)) continue;
    const other = sums.length > 1 && FOREIGN.test(`${sums[0]} ${m[2]}`) && poisha(sums[0]) !== poisha(billed) ? poisha(sums[0]) : null;
    // A lone amount in dollars has no taka to count.
    if (!other && FOREIGN.test(billed)) continue;
    // Payments have a list of their own, where nothing marks them as money in.
    const paid = paying || /^payment received\b|\bpayment\b.*\bthank you\b/i.test(m[2]);
    const name = shopName(m[2]);
    rows.push({ date, merchant: paid && !PAID.test(name) ? `Payment ${name}`.slice(0, 80) : name, amount: poisha(billed), credit: paid || /CR\b|-|\(/i.test(billed), foreign: other, last4 });
  }
  return rows;
}

const HOW = 'Bank to bKash|Card to bKash|bKash to Bank|Mobile Recharge|Merchant Payment|Payment|Pay Bill|Bill Pay|Send Money|Received Money|Request Money|Add Money|Transfer Money|Cash Out|Cash In|Cashback|Refund|Reversal|Savings|Donation|Remittance|Education Fee';
const MONEY = String.raw`-?[\d,]+\.\d{2}`;
const WALLET_ROW = new RegExp(String.raw`^(\d{2}-[A-Za-z]{3}-\d{2})\s+(?:(${HOW})\s+)?(.*?)\s*(${MONEY})(?:\s+(-${MONEY.slice(2)}))?\s+(${MONEY})$`, 'i');
const INWARD = /^(?:(?:bank|card) to bkash|add money|cash in|cashback|received|refund|reversal|remittance)/i;

/**
 * bKash prints each payment over two lines: the day above the time, the details wrapped beside them. Whether money
 * came or went is only in the column, so the running balance decides.
 */
function readWallet(lines: string): StatementRow[] {
  const last4 = lines.match(/account number:?\s*\d*(\d{4})\b/i)?.[1] ?? null;
  const found: { date: string; how: string; text: string; time: string; amount: number; fee: number; balance: number }[] = [];
  let open = false;
  for (const raw of lines.split('\n')) {
    const line = raw.replace(/\s+/g, ' ').trim();
    const m = line.match(WALLET_ROW);
    const date = m && toDate(m[1], '');
    if (m && date) {
      found.push({ date, how: m[2] ?? '', text: m[3], time: '', amount: poisha(m[4]), fee: m[5] ? poisha(m[5]) : 0, balance: poisha(m[6]) });
      open = true;
      continue;
    }
    if (/^(?:bKash Statement|Date & Time|www\.|16247|Page \d|End of Statement|Thank you)/i.test(line)) { open = false; continue; }
    if (!open) continue;
    const row = found[found.length - 1];
    const t = line.match(/^(\d{1,2}):(\d{2})(?::\d{2})? ([AP])M\b\s*(.*)$/i);
    if (t && !row.time) { row.time = `${String((+t[1] % 12) + (/p/i.test(t[3]) ? 12 : 0)).padStart(2, '0')}:${t[2]}`; row.text += ` ${t[4]}`; } else row.text += ` ${line}`;
  }
  return found.flatMap((r, i) => {
    const before = found[i - 1]?.balance;
    const credit = before === undefined ? INWARD.test(r.how) : r.balance > before;
    const ref = r.text.match(/\bTRX ID:?\s*([A-Z0-9]{8,12})\b/i)?.[1].toUpperCase();
    if (!ref || !r.time || !r.amount) return [];
    const who = r.text.split(/\s*\/\s*|\s*\bTRX ID\b/)[0].replace(/\s*-\s*RM\d+$/i, '').replace(/\s*\([^)]*\)$/, '').trim();
    return [{ date: r.date, merchant: (who || r.how || 'bKash').slice(0, 80), amount: r.amount, credit, foreign: null, last4, wallet: { time: r.time, ref, how: r.how, fee: r.fee } }];
  });
}

/** Files a bKash statement. Every row has bKash's own reference, so what an SMS already brought in is recognised. */
function addWallet(books: Books, rows: StatementRow[], memberId: string, newId: () => string, now: string): Changes {
  let s = books;
  const last4 = rows[0].last4;
  const mine = books.accounts.filter((a) => a.kind === 'wallet' && /bkash/i.test(a.name));
  const known = mine.find((a) => a.last4 && a.last4 === last4) ?? mine.find((a) => !a.last4 && a.memberId === memberId);
  const wallet: Account = known ? { ...known, last4: known.last4 ?? last4 } : { id: newId(), name: mine.length && last4 ? `bKash ${last4}` : 'bKash', kind: 'wallet', last4, memberId };
  const all: Changes = { ...none(), accounts: wallet.last4 === known?.last4 ? [] : [wallet] };
  s = applyChanges(s, all);
  for (const r of rows) {
    const { time, ref, how, fee } = r.wallet!;
    const line = `${wallet.id}|${ref}`;
    // Also what someone removed: it stays removed.
    if (s.txns.some((t) => t.line === line || (t.status === 'ignored' && t.ref === ref && t.accountId === wallet.id))) continue;
    const type: Txn['type'] = r.credit ? (/^refund|^reversal/i.test(how) ? 'refund' : /^(?:card to bkash|add money|cash in)/i.test(how) ? 'transfer' : 'income') : /^cash out/i.test(how) ? 'cash_withdrawal' : 'expense';
    const recharge = /recharge/i.test(how), cashback = /cashback/i.test(how), toBank = !r.credit && /to bank|transfer money/i.test(how);
    const brand = type === 'expense' || type === 'refund' ? brandOf(r.merchant) : null;
    const merchant = type === 'cash_withdrawal' ? 'Cash withdrawal' : recharge ? 'Mobile recharge' : cashback ? 'bKash cashback' : toBank ? 'Transfer to bank' : brand?.name ?? r.merchant;
    const c: Txn = {
      id: newId(), date: r.date, time, amount: r.amount + (type === 'expense' ? fee : 0), type, accountId: wallet.id, memberId: wallet.memberId ?? memberId, merchant,
      categoryId: type === 'expense' || type === 'refund' ? learned(s.txns, merchant) ?? (recharge ? 'phone' : brand?.category ?? guessCategory(merchant)) : cashback ? 'income-other' : type === 'income' ? fromBefore(s.txns, merchant) : null,
      note: type === 'expense' ? withCharge(recharge ? r.merchant : /send money/i.test(how) ? 'Send Money' : '', fee) : '', ref, source: 'statement', status: toBank ? 'review' : 'counted', reason: toBank ? 'unsure' : null, matchId: null,
      bank: true, receipt: false, brand: brand?.key ?? null, seenBy: [memberId], arrived: null, createdAt: now, line,
    };
    const f = file(c, s);
    const txns = f.txns.map((t) => (t.id === f.kept.id ? { ...t, line } : t));
    s = applyChanges(s, { ...none(), txns });
    const later = new Set(txns.map((t) => t.id));
    all.txns = [...all.txns.filter((t) => !later.has(t.id)), ...txns];
  }
  return all;
}

const PAID = /\b(?:payment|paid|thank you|fund transfer|auto ?debit|deposit)\b/i;
const CASH = /\bATM\b|cash (?:advance|withdraw)/i;
const FEE = /\b(?:fees?|vat|interest|charges?|excise|insurance|penalty)\b/i;
/** Paying the bill is already known from the bank account it left. */
export const isBillPayment = (r: StatementRow) => !r.wallet && r.credit && PAID.test(r.merchant) && !/refund|revers/i.test(r.merchant);

/**
 * Files a statement's purchases. The bank lists each purchase once, so each row takes at most one entry we already
 * have for that card, or one shop receipt nobody's alert has claimed. Only what is left over is new.
 * `cardId` is the card for rows that do not name one.
 */
export function addStatement(books: Books, rows: StatementRow[], cardId: string | null, memberId: string, newId: () => string, now: string): Changes {
  if (rows[0]?.wallet) return addWallet(books, rows.filter((r) => r.wallet), memberId, newId, now);
  let s = books;
  const all: Changes = none();
  const put = (c: Partial<Changes>) => {
    const full = { ...none(), ...c };
    s = applyChanges(s, full);
    const later = new Set(full.txns.map((t) => t.id));
    all.txns = [...all.txns.filter((t) => !later.has(t.id)), ...full.txns];
    all.accounts = [...all.accounts, ...full.accounts];
  };
  const taken = new Set(books.txns.filter((t) => t.line).map((t) => t.id));
  const lines = new Set(books.txns.flatMap((t) => (t.line ? [t.line] : [])));
  const copies = new Map<string, number>();
  const fresh: string[] = [];

  for (const r of rows) {
    if (isBillPayment(r)) continue;
    let card = r.last4 ? s.accounts.find((a) => a.kind !== 'cash' && a.kind !== 'wallet' && sameEnding(a, r.last4!, null)) : undefined;
    if (!card && r.last4) {
      card = { id: newId(), name: `Credit card ${r.last4}`, kind: 'card', last4: r.last4, memberId } satisfies Account;
      put({ accounts: [card] });
    }
    card ??= s.accounts.find((a) => a.id === cardId);
    if (!card) continue;
    if (card.kind !== 'card') { card = { ...card, kind: 'card' }; put({ accounts: [card] }); }

    // Two coffees at one shop on one day are two rows. The same statement added twice is not.
    const base = `${card.id}|${r.date}|${r.credit ? '-' : ''}${r.amount}|${r.merchant.toLowerCase()}`;
    const nth = (copies.get(base) ?? 0) + 1;
    copies.set(base, nth);
    const line = `${base}|${nth}`;
    if (lines.has(line)) continue;

    const brand = brandOf(r.merchant);
    const merchant = brand?.name ?? r.merchant;
    const type = r.credit ? 'refund' : CASH.test(r.merchant) ? 'cash_withdrawal' : 'expense';
    const c: Txn = {
      id: newId(), date: r.date, time: null, amount: r.amount, type, accountId: card.id, memberId: card.memberId ?? memberId, merchant: type === 'cash_withdrawal' ? 'Cash withdrawal' : merchant,
      categoryId: type === 'cash_withdrawal' ? null : learned(s.txns, merchant) ?? brand?.category ?? (FEE.test(r.merchant) ? 'fees' : guessCategory(merchant)),
      note: '', ref: null, source: 'statement', status: 'counted', reason: null, matchId: null, bank: true, receipt: false, brand: brand?.key ?? null, seenBy: [memberId], arrived: null, createdAt: now, line,
    };
    // An entry someone changed is looked for both as it stands and as the bank first told it. One they removed stays removed.
    const free = s.txns.filter((t) => !taken.has(t.id) && (t.status !== 'ignored' || (t.gone && t.bank))).flatMap((t) => (t.was ? [t, asReported(t)] : [t])).filter((t) => t.type === type && (t.accountId === card!.id || (t.accountId === null && !t.bank)));
    const near = (t: Txn, days: number) => dayGap(t.date, r.date) <= days;
    const nearest = (l: Txn[]) => l.sort((a, b) => Number(!!a.gone) - Number(!!b.gone) || Number(b.brand === c.brand) - Number(a.brand === c.brand) || dayGap(a.date, r.date) - dayGap(b.date, r.date))[0];
    const claim = ({ id }: Txn, x: Partial<Txn> = {}) => {
      const t = s.txns.find((y) => y.id === id)!;
      const own = t.was ?? {};
      const { amount, ...rest } = x;
      taken.add(id);
      put({ txns: [t.gone ? { ...t, line } : { ...fold(t, c), line, ...('accountId' in own ? {} : { accountId: card!.id }), ...(amount && !('amount' in own) ? { amount } : {}), ...rest }] });
    };

    const abroad = r.foreign ? nearest(free.filter((t) => (t.reason === 'currency' || (t.was && 'amount' in t.was) || t.gone) && t.amount === r.foreign && near(t, 4))) : undefined;
    const same = nearest(free.filter((t) => t.amount === r.amount && near(t, 4) && (t.status === 'counted' || t.reason === 'unsure' || t.gone) && !(t.brand && c.brand && t.brand !== c.brand)
      && (t.accountId === card!.id || (!!t.brand && t.brand === c.brand) || GATEWAY.test(r.merchant))));
    // Several orders placed together are charged once.
    const orders = c.brand ? free.filter((t, i) => free.findIndex((y) => y.id === t.id) === i && t.receipt && !t.bank && t.status === 'counted' && t.brand === c.brand && near(t, 1)) : [];
    const together = orders.length > 1 && orders.reduce((n, t) => n + t.amount, 0) === r.amount;

    lines.add(line);
    if (abroad) claim(abroad, { amount: r.amount, status: 'counted', reason: null });
    else if (same) claim(same);
    else if (together) for (const t of orders) { taken.add(t.id); put({ txns: [{ ...t, bank: true, accountId: card.id, line }] }); }
    else {
      // Anything that only looks alike is put to a person, as everywhere else.
      const f = file(c, { ...s, txns: s.txns.filter((t) => free.some((y) => y.id === t.id)) });
      put({ txns: f.txns.map((t) => (t.id === f.kept.id ? { ...t, line } : t)) });
      taken.add(f.kept.id);
      fresh.push(f.kept.id);
    }
  }
  // Some shops email only when the parcel leaves, days after the charge. That is too far apart to join without asking.
  for (const at of fresh) {
    const row = s.txns.find((t) => t.id === at)!;
    if (!row.brand || row.status !== 'counted') continue;
    const late = s.txns.find((t) => !taken.has(t.id) && t.receipt && !t.bank && !t.accountId && t.status === 'counted' && t.type === row.type && t.brand === row.brand && t.amount === row.amount && dayGap(t.date, row.date) <= 14);
    if (late) { taken.add(late.id); put({ txns: [{ ...late, status: 'review', reason: 'duplicate', matchId: row.id }] }); }
  }
  return all;
}
