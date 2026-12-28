import { brandOf } from './brands';
import { guessCategory } from './categories';
import { dhaka, dayGap, validDate } from './dates';
import { bankOf } from './senders';
import type { IncomingMessage, TxnType } from './types';

export interface Parsed {
  amount: number;
  type: TxnType;
  date: string;
  time: string | null;
  last4: string | null;
  merchant: string;
  ref: string | null;
  categoryId: string | null;
  /** A bank or wallet telling us money moved, as opposed to a shop's receipt. */
  fromBank: boolean;
  /** Set when the amount is not in taka and the message gives no taka amount. */
  foreign: string | null;
  brand: string | null;
  /** A receipt that says it was paid in cash. */
  paidCash: boolean;
  /** Last digits of the account or wallet that received a bank transfer. */
  toLast4: string | null;
  /** Money left an account and the bank does not say what for: rent, savings, or our own other account. */
  unsure: boolean;
  note?: string;
}

/** What a bank calls a debit when it gives no reason for it. */
export const NO_REASON = 'Taken from account';
export const isMove = (merchant: string) => merchant.startsWith('Transfer to ');

/** Mail as plain lines: no tags, styles, links or table borders. */
export function clean(raw: string): string {
  let s = raw;
  if (/<(?:html|body|table|tr|td|div)\b/i.test(s)) s = s.replace(/<!--[\s\S]*?-->|<(style|script)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, '\n');
  return s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, ' ').replace(/\{[^{}]*\}/g, ' ')
    .replace(/&nbsp;|\u00a0/g, ' ').replace(/&amp;/g, '&').replace(/[\u034f\u200b-\u200f\ufeff]/g, '')
    .replace(/\|/g, ' ').replace(/\*(?=[A-Za-z])|(?<=[A-Za-z:.,])\*/g, '')
    .replace(/[ \t\r]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n').trim();
}

export type ParseResult = { kind: 'txn'; txn: Parsed } | { kind: 'cancelled'; ref: string; refund: Parsed | null } | { kind: 'skip'; why: string } | { kind: 'unread' };

const NUM = String.raw`(\d[\d,]*(?:\.\d{1,2})?)`;
const TAKA = String.raw`(?:BDT\.?|Tk\.?|৳|Taka)`;
const FOREIGN = String.raw`(?:USD|US\$|EUR|GBP|INR|SGD|AED|\$|€|£)`;

/** Amounts that are in the message but are not the payment. */
const NOT_THE_PAYMENT = /(?:balance|bal\.?|avail\w*|limit|outstanding|fee|(?<!re)charge|vat|due|commission|discount|delivery|sub-?total)\W*(?:(?:is|of|amount|now)\W*)*$/i;

function findAmount(text: string, currency: string): number | null {
  const re = new RegExp(`${currency}\\s*:?\\s*${NUM}|(?<![\\d,.-])${NUM}\\s*${currency}(?![\\w])`, 'gi');
  for (const m of text.matchAll(re)) {
    if (NOT_THE_PAYMENT.test(text.slice(Math.max(0, m.index - 28), m.index))) continue;
    const value = Math.round(parseFloat((m[1] ?? m[2]).replace(/,/g, '')) * 100);
    if (value > 0) return value;
  }
  return null;
}

/** The wallet a pasted message is from. bKash never names itself, but only bKash writes TrxID in one word. */
export const walletIn = (text: string) => text.match(/nagad|rocket|upay/i)?.[0] ?? (/bkash|\bTrxID\b/i.test(text) ? 'bKash' : '');

const chargeNote = (fee: number) => `Includes ৳${(fee / 100).toFixed(2)} bKash charge`;
export const withCharge = (note: string, fee: number) => (fee ? `${note ? `${note}. ` : ''}${chargeNote(fee)}` : note);

/** What bKash's own messages say that a bank's do not. */
function readBkash(p: Parsed, body: string): Parsed {
  const fee = Math.round(parseFloat(body.match(/\bfee:?\s*(?:Tk|BDT|৳)\.?\s*([\d,]+(?:\.\d{1,2})?)/i)?.[1].replace(/,/g, '') ?? '0') * 100);
  // The charge on a payment is part of what it cost.
  const paid = (o: Partial<Parsed>): Parsed => ({ ...p, type: 'expense', unsure: false, amount: p.amount + fee, note: withCharge(o.note ?? '', fee), ...(({ note: _, ...rest }) => rest)(o) });
  if (/mobile recharge|\brecharge (?:of|request)\b/i.test(body)) return paid({ merchant: 'Mobile recharge', brand: null, categoryId: 'phone', note: body.match(/\b01\d{9}\b/)?.[0] ?? '' });
  const biller = body.match(/\bbiller(?: name)?\s*:\s*([^\n]{2,60}?)\s*(?=\n|$|[,.;]|\s(?:meter|account|amount|a\/c|customer|bill)\b)/i)?.[1];
  if (biller) { const b = brandOf(biller); return paid({ merchant: b?.name ?? biller, brand: b?.key ?? null, categoryId: b?.category ?? guessCategory(biller) }); }
  if (/received[^.\n]{0,20}cash ?back/i.test(body)) return { ...p, type: 'income', merchant: 'bKash cashback', categoryId: 'income-other', brand: null, unsure: false };
  if (/received[^.\n]{0,20}\bdeposit\b/i.test(body)) {
    const from = [...body.matchAll(/\bfrom\s+(?!i?banking\b)([^.\n]{2,60}?)\s*(?=\.|\n|$)/gi)].at(-1)?.[1].trim() ?? 'Bank to bKash';
    // From a card it is always our own. A bank transfer can come from someone else.
    return { ...p, type: /\b(?:card|visa|mastercard|amex)\b/i.test(from) ? 'transfer' : 'income', merchant: from, brand: null, unsure: false };
  }
  return p.type === 'expense' ? paid({ unsure: p.unsure }) : p;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function findWhen(text: string, receivedAt: string): { date: string; time: string | null } {
  const got = dhaka(receivedAt);
  const p = (n: string | number) => String(n).padStart(2, '0');
  const year = (y: string) => (y.length === 2 ? `20${y}` : y);
  const options: string[] = [];
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) options.push(`${m[1]}-${m[2]}-${m[3]}`);
  for (const m of text.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g)) options.push(`${year(m[3])}-${p(m[2])}-${p(m[1])}`);
  for (const m of text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3})[a-z]*[\s,-]+(\d{4}|\d{2})\b/g)) {
    const i = MONTHS.indexOf(m[2].toLowerCase());
    if (i >= 0) options.push(`${year(m[3])}-${p(i + 1)}-${p(m[1])}`);
  }
  for (const m of text.matchAll(/\b([A-Za-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{4})\b/g)) {
    const i = MONTHS.indexOf(m[1].toLowerCase());
    if (i >= 0) options.push(`${m[3]}-${p(i + 1)}-${p(m[2])}`);
  }
  // An alert arrives close to the payment. A date far from arrival is a due date or an expiry.
  const date = options.find((d) => validDate(d) && dayGap(d, got.date) <= 5) ?? got.date;

  const t = text.match(/\b(\d{1,2}):(\d{2})(?::\d{2})?\s*([AP]M)?\b/i);
  let time: string | null = null;
  if (t) {
    let h = +t[1];
    if (t[3]) h = (h % 12) + (/pm/i.test(t[3]) ? 12 : 0);
    if (h < 24 && +t[2] < 60) time = `${p(h)}:${t[2]}`;
  }
  return { date, time };
}

const findLast4 = (text: string) =>
  text.match(/\bfrom(?: account(?:\/card)?(?: number)?)?[\s:]+[\dxX*]*[xX*]{2,}(\d{3,4})\b/i)?.[1] ??
  text.match(/(?:card|a\/c|acc(?:oun)?t|acct|\bac)\b[^\d\n]{0,25}(?:\d{0,6}[*xX•#.]{2,}[-\s]?)(\d{3,4})\b/i)?.[1] ??
  text.match(/(?:ending|ends)\s*(?:in|with)?\s*[*xX]*(\d{4})\b/i)?.[1] ??
  text.match(/\b\d{0,6}[*xX•]{2,}[*xX•\s-]*(\d{3,4})\b/)?.[1] ??
  null;

/** Where a bank transfer went. */
function findTo(text: string): { last4: string; name: string } | null {
  const wallet = text.match(/\bto (bkash|nagad|rocket|upay) (?:wallet|account)\s*:?\s*\d*(\d{4})\b/i);
  if (wallet) return { last4: wallet[2], name: `${{ bkash: 'bKash', nagad: 'Nagad', rocket: 'Rocket', upay: 'Upay' }[wallet[1].toLowerCase()]} ••${wallet[2]}` };
  const city = text.match(/\bbeneficiary wallet number[\s:]*[\dxX*]*?(\d{4})\b(?![*xX\d])/i);
  if (city) return { last4: city[1], name: `${text.match(/\btransaction type[\s:]+(bkash|nagad|rocket|upay)/i)?.[1].replace(/bkash/i, 'bKash') ?? 'Wallet'} ••${city[1]}` };
  const m = text.match(/\b(?:transfer|instruction|credited) to (?:a\/c|account|card)?(?: no\.?| number)?[\s:]*[\dxX*-]*?(\d{3,4})\b(?![*xX\d-])/i) ?? text.match(/\bto account(?:\/card)?(?: number)?[\s:]*[\dxX*]*?(\d{3,4})\b(?![*xX])/i);
  return m ? { last4: m[1], name: `••${m[1]}` } : null;
}

const label = (text: string, name: string, stop: string) =>
  text.match(new RegExp(`\\b(?:${name})[\\s:]+([^\\n]{2,60}?)(?=\\n|\\s+(?:${stop})\\b|\\s*$)`, 'i'))?.[1].trim() ?? null;

function findRef(text: string): string | null {
  const m =
    text.match(/\b(IRM-\d+)\b/) ??
    text.match(/\b(?:trx|txn|transaction)\s*(?:id|no|number)?\.?\s*[:#]?[\s*]*((?=[A-Z0-9_-]*\d)[A-Z0-9][A-Z0-9_-]{5,})\b/i) ??
    text.match(/\b(?:ref(?:erence)?|rrn|order|invoice)\s*(?:id|no|number)?\.?\s*[:#]?\s*((?=[A-Z0-9-]*\d)[A-Z0-9][A-Z0-9-]{5,})\b/i) ??
    text.match(/\b(?:ride|trip)\s*#\s*([A-Z0-9]{5,})\b/i);
  return m ? m[1].toUpperCase() : null;
}

function findMerchant(text: string, type: TxnType, sender: string): string {
  const name = String.raw`([A-Z0-9][\w&'’.*/\- ]{1,38}?)`;
  const end = String.raw`(?=\s+(?:on|using|with|via|for|from|dated|successful|is|has|was|ref|trx|txn|bdt|tk)\b|\s+\d{1,2}[:/.-]\d|\s*[,;:(\n]|\.\s|\.?$)`;
  const words = type === 'income' ? ['from', 'by'] : ['at', 'to', 'for'];
  for (const w of words) {
    for (const m of text.matchAll(new RegExp(`\\b${w}\\s+${name}${end}`, 'gi'))) {
      const s = m[1].trim();
      if (!/^(?:https?:|www\.|your?|further|the|a|an|this|any|bdt|tk|a\/c|ac|acc\w*|card|\d{1,2}[:/-].*|details|dear)\b/i.test(s)) return s;
    }
  }
  return sender.replace(/<[^>]*>/, '').replace(/["']/g, '').trim() || 'Unknown';
}

/** Shops print many amounts. Only one that is labelled as the total or as paid is the payment. */
function findTotal(text: string, currency: string): number | null {
  for (const name of ['total refund(?:ed| amount)?', 'grand total|total payable|amount (?:paid|charged)|you paid|total paid|paid amount', '(?<!sub)(?<!sub[- ])total(?: (?:amount|fare|price|bill))?|order (?:total|amount)', 'fare|trip (?:cost|price)|paid|payment of|bill amount']) {
    const m = text.match(new RegExp(`(?:${name})\\b[^\\d\\n]{0,45}\\n?\\s*(?:${currency}\\s*${NUM}|${NUM}\\s*${currency})`, 'i'));
    const value = m ? Math.round(parseFloat((m[1] ?? m[2]).replace(/,/g, '')) * 100) : 0;
    if (value > 0) return value;
  }
  return null;
}

export function parseMessage(msg: IncomingMessage): ParseResult {
  const body = clean(msg.body).slice(0, 6000);
  const text = `${msg.subject}\n${body}`;
  const has = (re: RegExp) => re.test(text);

  if (has(/\bOTP\b|one[- ]time pass|verification code|do not share (?:this|your) (?:code|pin)/i)) return { kind: 'skip', why: 'A sign-in or payment code' };
  if (has(/logged in|password (?:will|has|was)|beneficiary (?:addition|added)|reward points?|pre-notification|submitted for processing|submission of|return request received|received your return request/i)) return { kind: 'skip', why: 'News from the bank or shop, not a payment' };
  if (has(/dividend (?:notice|warrant|certificate|intimation|tax)|general meeting|\b(?:AGM|EGM)\b|tax certificate|balance certificate|scheduled maintenance/i)) return { kind: 'skip', why: 'A notice, not a payment' };
  // Foodpanda first says "here is your refund" and later that it was transferred. It is one refund.
  if (has(/refund transfer is complete|transferred your refund/i)) return { kind: 'skip', why: 'A second email about one refund' };
  if (has(/\b(?:declined|unsuccessful|failed|could not be (?:completed|processed)|insufficient)\b/i)) return { kind: 'skip', why: 'The payment did not go through' };

  const city = bankOf(msg.sender)?.key === 'city';
  const sentBy = brandOf(msg.sender);
  if (/uber@uber\./i.test(msg.sender)) return { kind: 'skip', why: 'An offer or news, not a payment' }; // receipts come from another address
  // Foodpanda's refund emails carry the order number only inside a link.
  const linked = msg.body.match(/(?:refund-account|order-tracking)(?:\/|%2F)([a-z0-9]{4}-\d{4}-[a-z0-9]{4})/i)?.[1].toUpperCase() ?? null;
  // Shops say "your card" and print its last digits too, so a known shop is never taken for a bank.
  const fromBank = !sentBy && (/bank|bkash|nagad|rocket|upay|\bcard\b|amex|visa|mastercard|alert/i.test(msg.sender) || has(/\bdebited\b|\bcredited\b|avail\w* (?:bal|limit)|\bTrxID\b|(?:from|on|in|to) your (?:[a-z]+ )?(?:a\/c|account|card)/i));

  if (has(/e-?statement|statement (?:for|of|is|date)|minimum (?:payment|amount) due|(?:payment )?due (?:date|on|by)|will be (?:debited|charged)|bill (?:is|has been) (?:ready|generated|issued)|please pay|last date/i) && !has(/payment (?:was |is )?(?:successful|received|confirmed)|thank you for your payment/i))
    return { kind: 'skip', why: 'A statement or reminder, not a payment' };
  if (!fromBank && has(/(?:order|trip|ride|booking)[^.\n]{0,60}\bcancel+ed\b|\bcancel+ed\b[^.\n]{0,30}(?:order|trip|ride)/i)) {
    const ref = linked ?? findRef(text);
    if (!ref) return { kind: 'skip', why: 'A cancelled order' };
    const back = has(/refund/i) ? findTotal(text, TAKA) : null;
    return { kind: 'cancelled', ref, refund: back === null ? null : { amount: back, type: 'refund', ...findWhen('', msg.receivedAt), last4: null, merchant: sentBy?.name ?? findMerchant('', 'refund', msg.sender), ref, categoryId: sentBy?.category ?? null, fromBank: false, foreign: null, brand: sentBy?.key ?? null, paidCash: false, toLast4: null, unsure: false } };
  }

  const amountIn = (currency: string) => (fromBank ? findAmount(text, currency) : findTotal(text, currency));
  if (!fromBank && !has(/receipt|invoice|\border\b|\btrip\b|\bride\b|payment|\bpaid\b|refund/i)) return { kind: 'skip', why: 'An offer or news, not a payment' };
  if (fromBank && findAmount(text, TAKA) === null && findAmount(text, FOREIGN) === null) return { kind: 'skip', why: 'No amount in it' };
  if (fromBank && !has(/debited|credited|withdraw|withdrawn|deposited|purchase|spent|\bpaid\b|payment|received|charged|cash ?(?:in|out)|send money|sent|transferred|refund|revers|salary|recharge|made a\b[^\n]{0,40}\btransaction\b/i)) return { kind: 'unread' };

  // City adds its charge and VAT at the end. That is what leaves the account.
  let amount = (city ? findTotal(text, TAKA) : null) ?? amountIn(TAKA);
  let foreign: string | null = null;
  if (amount === null) {
    amount = amountIn(FOREIGN);
    if (amount === null) return fromBank ? { kind: 'unread' } : { kind: 'skip', why: 'A shop email with no total in it' };
    foreign = text.match(new RegExp(FOREIGN, 'i'))![0].toUpperCase().replace('US$', 'USD').replace(/^\$/, 'USD');
  }

  const debit = text.search(/debited|purchase|spent|\bpaid\b|charged|sent\b|send money|deducted|transferred|made a\b/i);
  const credit = text.search(/credited|deposited|received/i);

  let type: TxnType;
  if (has(/refund(?:ed)?\b(?! policy)|revers(?:ed|al)/i) && (fromBank || has(/refund(?:ed)?\b[^.\n]{0,40}(?:processed|issued|completed|sent|successful|of)|issued[^.\n]{0,30}refund|total refund/i))) type = 'refund';
  else if (!fromBank) type = 'expense'; // a shop's "we received your payment" is money leaving us
  else if (has(/(?:card (?:bill )?payment|payment (?:to|for|towards|against|of)[^.\n]{0,40}credit card|credit card bill)|payment[^.\n]{0,60}received[^.\n]{0,40}card|received[^.\n]{0,30}payment[^.\n]{0,40}card|credited to card/i)) type = 'card_payment';
  else if (has(/\bATM\b|cash withdraw|withdrawn|withdrawal|cash ?out/i)) type = 'cash_withdrawal';
  else if (has(/cash ?in\b|add(?:ed)? money|fund transfer to own|own account/i)) type = 'transfer';
  else if (credit >= 0 && (debit < 0 || credit < debit)) type = 'income';
  else type = 'expense';

  const to = fromBank && (type === 'expense' || type === 'card_payment') ? findTo(text) : null;
  const named = label(text, 'merchant name', 'location|merchant (?:id|city)|date of payment|card no') ?? (type === 'income' ? label(text, 'sender name', 'for any')?.replace(/[.,]*\s*For any.*$/i, '') ?? null : null);
  // City prints the shop on its own line, and sometimes leaves it empty.
  const shop = city && !to && type === 'expense' ? body.match(/\bMerchant\s*:?\s+(?!Amount\b)([^\n]{2,60}?)\s*(?=\n|\bAmount\b|$)/)?.[1] ?? 'Card payment' : null;
  let merchant = shop ? shop : type === 'cash_withdrawal' ? 'Cash withdrawal' : type === 'card_payment' ? 'Card bill' : to ? `Transfer to ${to.name}` : named?.replace(/^M\/S\.?\s+/i, '') ?? findMerchant(fromBank ? body.split(/\bfor (?:any )?(?:enquir|quer)|don['’]t miss out|to learn more|to unsubscribe/i)[0] : '', type, msg.sender);
  const nameless = fromBank && !to && !named && !shop && merchant === findMerchant('', type, msg.sender);
  if (nameless && type === 'expense' && !has(/\bcard\b/i)) merchant = NO_REASON;
  const known = sentBy ?? brandOf(merchant);
  const brand = type !== 'expense' && type !== 'refund' ? null : known?.key === 'pathao' && !fromBank && has(/\bfood\b|restaurant/i) && !has(/riding|\bride #/i) ? brandOf('pathao food') : known;
  if (brand) merchant = brand.name;

  let categoryId: string | null = null;
  if (type === 'income') categoryId = has(/salary|payroll|\b(?:deel|payoneer|gusto|remote\.com)\b/i) ? 'salary' : has(/dividend/i) ? 'dividend' : has(/interest|profit/i) ? 'interest' : null;
  else if (type === 'expense' || type === 'refund') categoryId = brand?.category ?? guessCategory(`${merchant} ${msg.sender}`);

  // Daraz explains cash on delivery in every email, so what "Paid by" says comes first.
  const how = label(text, 'paid (?:by|via)|payment (?:method|mode|type)', 'note|date');
  const paidCash = !fromBank && (how ? /\bcash\b|\bCOD\b/i.test(how) : has(/cash on delivery|\bCOD\b|(?:paid|payments?|pay)(?: (?:method|mode|type|by|with|via|in))*\s*:?\s*cash\b|\bcash (?:payment|trip)\b/i));
  let when = findWhen(text, msg.receivedAt);
  // Daraz prints Chinese time. A receipt cannot be from after it arrived.
  if (!fromBank && when.time && Date.parse(`${when.date}T${when.time}:00+06:00`) > Date.parse(msg.receivedAt) + 5 * 60_000) when = dhaka(msg.receivedAt);
  const txn: Parsed = { amount, type, ...when, last4: paidCash ? null : findLast4(text), merchant, ref: linked ?? (brand?.key === 'othoba' ? findRef(text)?.replace(/-\d$/, '') ?? null : findRef(text)), categoryId, fromBank, foreign, brand: brand?.key ?? null, paidCash, toLast4: to?.last4 ?? null, unsure: type === 'expense' && (!!to || merchant === NO_REASON) };
  return { kind: 'txn', txn: msg.source === 'sms' && /bkash/i.test(msg.sender) ? readBkash(txn, body) : txn };
}
