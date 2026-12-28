import { GATEWAY } from './brands';
import { dayGap, minuteGap } from './dates';
import { isMove } from './parse';
import type { Account, Txn, TxnType } from './types';

/** Which way money moves through the account the alert is about. */
const direction = (t: TxnType) => (t === 'income' || t === 'refund' || t === 'loan_in' ? 'in' : 'out');
const neutral = (t: TxnType) => t === 'transfer' || t === 'card_payment';

export type Verdict =
  | { is: 'new' }
  | { is: 'same'; with: Txn } // certain: fold into the existing entry
  | { is: 'parts'; alert: Txn; parts: Txn[] } // certain: one card charge for several orders placed together
  | { is: 'transfer'; with: Txn } // certain: two ends of one move between our own accounts
  | { is: 'maybe-same'; with: Txn } // ask
  | { is: 'maybe-transfer'; with: Txn }; // ask

const minutesApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 60_000;
/** bKash's references mix O with 0 and I with 1, which people and scans misread. */
const loose = (ref: string) => ref.replace(/[OQ]/g, '0').replace(/[IL]/g, '1').replace(/B/g, '8').replace(/S/g, '5');
/** The same amount, give or take the charge that only one of the two records may include. */
const butForCharge = (a: number, b: number) => Math.abs(a - b) <= 500 + 0.02 * Math.max(a, b);
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Decides whether a new entry is money we already know about.
 *
 * Certain, and joined without asking:
 *  - the same bank or order reference
 *  - the same account, amount and minute (an SMS and an email)
 *  - the same alert landing in both our mailboxes (a supplementary card)
 *  - a bank's plain alert and its own email about the same transfer
 *  - money leaving one of our accounts and reaching another within minutes
 *  - a shop's receipt and the bank's alert for that shop, or for the gateway it uses, with the same amount
 * Everything else that looks alike is put to a person.
 */
export function match(c: Txn, existing: Txn[], accounts: Account[]): Verdict {
  const now = compare(c, existing, accounts);
  if (now.is === 'same' || now.is === 'parts' || now.is === 'transfer' || c.source === 'manual') return now;
  // Someone may have changed or removed the entry this is about. The bank still tells it the old way.
  const before = existing.filter((t) => (t.gone ? t.bank && c.bank : t.was && t.status !== 'ignored'));
  const then = before.length ? compare(c, before.map((t) => ({ ...asReported(t), status: 'counted' })), accounts) : now;
  return then.is === 'same' ? { is: 'same', with: existing.find((t) => t.id === then.with.id)! } : now;
}

/** The entry as the bank or shop told it, before anyone corrected it. */
export const asReported = (t: Txn): Txn => (t.was ? { ...t, ...t.was } : t);

function compare(c: Txn, existing: Txn[], accounts: Account[]): Verdict {
  const live = existing.filter((t) => t.id !== c.id && t.status !== 'ignored');
  const kind = (id: string | null) => accounts.find((a) => a.id === id)?.kind;

  const moments = (t: Txn) => (t.time && c.time ? (t.date === c.date ? minuteGap(t.time, c.time) : Infinity) : t.arrived && c.arrived ? minutesApart(t.arrived, c.arrived) : Infinity);

  if (c.ref) {
    // A delivery email can print another total than the order did, after a voucher. It is still that order.
    const order = c.receipt && live.find((x) => x.ref === c.ref && x.receipt && x.type === c.type && x.brand === c.brand && dayGap(x.date, c.date) <= 45);
    if (order) return { is: 'same', with: order };
    // One order can send several emails over weeks.
    const t = live.find((x) => x.ref && dayGap(x.date, c.date) <= 30 && (x.ref === c.ref || (x.bank && c.bank && x.accountId === c.accountId && kind(c.accountId) === 'wallet' && loose(x.ref) === loose(c.ref!)))
      && (x.amount === c.amount || (x.bank && c.bank && butForCharge(x.amount, c.amount))));
    if (t) {
      const opposite = direction(t.type) !== direction(c.type) && !neutral(t.type) && !neutral(c.type);
      if (!opposite) return { is: 'same', with: t };
      if (t.type !== 'refund' && c.type !== 'refund') return { is: 'transfer', with: t };
    }
  }

  const near = live.filter((t) => t.amount === c.amount && dayGap(t.date, c.date) <= 3).sort((a, b) => dayGap(a.date, c.date) - dayGap(b.date, c.date));

  // A receipt and an alert, each still missing the other.
  const halves = (t: Txn) => t.type === c.type && t.reason !== 'currency' && ((c.receipt && !c.bank && t.bank && !t.receipt) || (c.bank && !c.receipt && t.receipt && !t.bank));
  const accountsAgree = (t: Txn) => !t.accountId || !c.accountId || t.accountId === c.accountId;
  if (c.bank !== c.receipt) {
    const pair = near.find((t) => halves(t) && accountsAgree(t) && t.brand && t.brand === c.brand);
    if (pair) return { is: 'same', with: pair };
    const viaGateway = near.filter((t) => halves(t) && accountsAgree(t) && dayGap(t.date, c.date) <= 1 && GATEWAY.test((t.bank ? t : c).merchant));
    if (viaGateway.length === 1) return { is: 'same', with: viaGateway[0] };
    if (c.brand) {
      const together = live.filter((t) => halves(t) || (t.receipt && !t.bank && t.type === c.type)).filter((t) => t.brand === c.brand && accountsAgree(t) && t.arrived && c.arrived && minutesApart(t.arrived, c.arrived) <= 15);
      const receipts = [...together, c].filter((t) => t.receipt);
      const alert = c.bank ? c : together.find((t) => t.bank);
      if (alert && receipts.length > 1 && receipts.reduce((n, t) => n + t.amount, 0) === alert.amount) return { is: 'parts', alert, parts: receipts };
    }
  }

  if (c.bank) {
    const ours = (t: Txn) => t.bank && t.accountId && c.accountId && moments(t) <= 10;
    const detail = near.find((t) => ours(t) && t.accountId === c.accountId && direction(t.type) === direction(c.type) && isMove(t.merchant) !== isMove(c.merchant) && !t.brand && !c.brand && (t.reason === 'unsure' || c.reason === 'unsure'));
    if (detail) return { is: 'same', with: detail };
    // Banks add a small fee to what leaves, so the two ends can differ a little.
    const ends = live.find((t) => {
      const [out, into] = direction(t.type) === 'out' ? [t, c] : [c, t];
      return ours(t) && t.accountId !== c.accountId && into.type === 'income' && isMove(out.merchant) && out.amount >= into.amount && out.amount - into.amount <= 2000;
    });
    if (ends) return { is: 'transfer', with: ends };
    // A bank's email about a top-up has no time in it, but it says bKash.
    const topUp = near.find((t) => {
      const [out, into] = direction(t.type) === 'out' ? [t, c] : [c, t];
      const wallet = accounts.find((a) => a.id === into.accountId && a.kind === 'wallet');
      return t.bank && t.date === c.date && into.type === 'income' && !!wallet && out.accountId !== into.accountId && isMove(out.merchant) && out.merchant.toLowerCase().includes(wallet.name.toLowerCase().split(' ')[0]);
    });
    if (topUp) return { is: 'transfer', with: topUp };
  }

  // Written down by hand and then told by the bank or bKash: one payment, when the day, the account and the amount agree.
  if (c.accountId && kind(c.accountId) !== 'cash') {
    const byHand = live.filter((t) => (t.source === 'manual') !== (c.source === 'manual') && t.bank !== c.bank && t.accountId === c.accountId && t.date === c.date && t.type === c.type && !(t.brand && c.brand && t.brand !== c.brand));
    const exact = byHand.filter((t) => t.amount === c.amount);
    if (exact.length === 1) return { is: 'same', with: exact[0] };
    const charged = kind(c.accountId) === 'wallet' && byHand.find((t) => butForCharge(t.amount, c.amount));
    if (!exact.length && charged) return { is: 'maybe-same', with: charged };
  }

  let maybe: Verdict = { is: 'new' };
  for (const t of near) {
    const bothKnown = t.accountId && c.accountId;
    const sameAccount = bothKnown && t.accountId === c.accountId;
    // An alert already joined to its receipt cannot also belong to a second receipt, and so on.
    if (c.receipt && t.receipt && t.ref && c.ref) continue;
    if (c.receipt && !c.bank && t.receipt && t.bank && t.brand !== c.brand) continue;

    if (direction(t.type) === direction(c.type) || neutral(t.type) || neutral(c.type)) {
      // A refund is never the same event as income, nor a purchase the same as a bill payment.
      if ((t.type === 'refund') !== (c.type === 'refund')) continue;
      const otherMailbox = c.source === 'email' && t.source === 'email' && !c.seenBy.some((m) => t.seenBy.includes(m));
      const together = t.time && c.time ? t.date === c.date && minuteGap(t.time, c.time) <= 1 : !!t.arrived && !!c.arrived && minutesApart(t.arrived, c.arrived) <= 10;
      if (sameAccount && otherMailbox && together && t.bank && c.bank && (!t.ref || !c.ref)) return { is: 'same', with: t };
      // The bank's "debited" and the card's "payment received" are one bill payment.
      const twoEnds = bothKnown && !sameAccount && (neutral(t.type) || neutral(c.type)) && dayGap(t.date, c.date) <= 2;
      // Two card numbers, both of us told at once about one shop: the main and supplementary numbers of one card.
      const twoNumbers = !sameAccount && otherMailbox && together && kind(t.accountId) === 'card' && kind(c.accountId) === 'card' && plain(t.merchant) === plain(c.merchant);
      if (bothKnown && !sameAccount && !twoEnds && !twoNumbers) continue;
      if (sameAccount && t.source !== 'manual' && c.source !== 'manual' && t.bank && c.bank) {
        if (t.date === c.date && t.time && c.time && minuteGap(t.time, c.time) <= 1 && (!t.ref || !c.ref || t.receipt !== c.receipt)) return { is: 'same', with: t };
        // Once joined to its receipt, an entry carries the shop's order number, which says nothing about the bank's.
        // One account, two alerts, different times or references: two real payments.
        if ((t.ref && c.ref) || (t.time && c.time)) continue;
      }
      // Different shops are different payments, whatever the amount.
      if (t.brand && c.brand && t.brand !== c.brand) continue;
      // Two cash entries by hand are only suspicious when both people wrote the same thing down.
      if (t.source === 'manual' && c.source === 'manual' && (t.memberId === c.memberId || t.categoryId !== c.categoryId)) continue;
      if (dayGap(t.date, c.date) <= 2 && maybe.is === 'new') maybe = { is: twoEnds ? 'maybe-transfer' : 'maybe-same', with: t };
    } else if (bothKnown && !sameAccount && t.type !== 'refund' && c.type !== 'refund' && dayGap(t.date, c.date) <= 1) {
      // Out of one of our accounts and into another.
      if (kind(t.accountId) !== 'cash' && kind(c.accountId) !== 'cash' && maybe.is === 'new') maybe = { is: 'maybe-transfer', with: t };
    }
  }
  if (maybe.is !== 'new' || c.bank === c.receipt || !c.brand) return maybe;

  // Tips and changed fares: the same shop within a day, a little apart. Ask.
  const close = live.find((t) => halves(t) && accountsAgree(t) && t.brand === c.brand && dayGap(t.date, c.date) <= 1 && Math.abs(t.amount - c.amount) <= 0.2 * Math.max(t.amount, c.amount));
  return close ? { is: 'maybe-same', with: close } : maybe;
}
