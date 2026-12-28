/** Investments: what the emails say about them, and what they are worth today. None of this touches spending. */
import { dayGap, dhaka, validDate } from './dates';
import { clean } from './parse';
import { addressOf, bankOf } from './senders';
import type { Holding, IncomingMessage, Investment, InvestmentFacts, InvestmentKind } from './types';

export const KIND_NAME: Record<InvestmentKind, string> = {
  fdr: 'FDR', dps: 'DPS', certificate: 'Sanchayapatra', stocks: 'Stocks', fund: 'Mutual fund', bond: 'Bond or sukuk', gold: 'Gold', farm: 'Farm project', other: 'Other',
};
/** These run for a set time at a set rate. The rest are worth whatever the market says. */
export const FIXED: InvestmentKind[] = ['fdr', 'dps', 'certificate', 'bond', 'farm'];

// ---- Worth today

export const plusMonths = (date: string, n: number) => {
  const [y, m, d] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
};
const monthsBetween = (a: string, b: string) => {
  let n = (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));
  if (plusMonths(a, n) > b) n--;
  return Math.max(0, n);
};

export interface Standing {
  state: 'active' | 'waiting' | 'ended';
  putIn: number | null;
  worth: number | null;
  /** Worked out here from the rate, not reported by anyone. */
  estimated: boolean;
  gain: number | null;
  end: string | null;
  daysLeft: number | null;
  /** When the current term began. */
  since: string | null;
  atEnd: number | null;
  atEndEstimated: boolean;
  paid: number | null; // instalments so far
}

export function standing(i: Investment, today: string): Standing {
  const fixed = FIXED.includes(i.kind);
  let end = i.end ?? (i.start && i.months ? plusMonths(i.start, i.months) : null);
  let since = i.start;
  let rounds = 0;
  if (fixed && i.months && end) {
    const first = end;
    if (i.autoRenew && !i.closed) while (end <= today) end = plusMonths(first, ++rounds * i.months);
    // A bank gives the first opening date and the next end date, so the term in between is counted back from the end.
    const back = plusMonths(end, -i.months);
    if (since && back > since) since = back;
  }
  const waiting = i.kind === 'farm' && !i.start && !i.closed;
  const ended = !!i.closed || (fixed && !!end && end <= today);
  const until = i.closed ?? (end && end < today ? end : today);

  const paid = i.kind === 'dps' && i.monthly && i.start ? (i.start > today ? 0 : Math.min(monthsBetween(i.start, until) + 1, i.months && !rounds ? i.months : Infinity)) : null;
  const putIn = paid !== null ? paid * i.monthly! + (i.amount ?? 0) : i.amount;
  const rate = (i.rate ?? 0) / 100;

  let worth = i.value;
  let atEnd = i.endAmount && !rounds ? i.endAmount : null;
  let estimated = false;
  const atEndEstimated = atEnd === null;
  if (fixed && i.rate !== null) {
    if (i.kind === 'dps' && paid !== null) {
      const n = i.months ?? paid;
      const grown = (k: number, months: number) => { let sum = 0; for (let p = 0; p < k; p++) sum += i.monthly! * (1 + (rate * Math.max(0, months - p)) / 12); return sum; };
      if (i.months && !rounds) atEnd ??= Math.round(grown(n, n));
      if (worth === null) { worth = Math.round(grown(paid, monthsBetween(i.start!, until))); estimated = true; }
    } else if (i.rateOver === 'total') {
      if (i.amount !== null) atEnd ??= Math.round(i.amount * (1 + rate));
      if (worth === null && i.amount !== null) worth = ended ? atEnd : i.amount;
    } else {
      const base = i.value ?? i.amount;
      if (base !== null && i.months) {
        const term = 1 + (rate * i.months) / 12;
        // A balance someone read off the bank already holds the interest up to that day.
        const known = i.value !== null ? i.asOf : i.start;
        let before = 0;
        if (known && end) while (plusMonths(end, -(before + 1) * i.months) > known) before++;
        const now = base * term ** before;
        atEnd ??= Math.round(now * term);
        if ((worth === null || before) && since && since <= today) { worth = Math.round(now * (1 + (rate * dayGap(until, since)) / 365)); estimated = true; }
      }
    }
  }
  if (worth === null) worth = putIn;
  return {
    state: ended ? 'ended' : waiting ? 'waiting' : 'active', putIn, worth, estimated, gain: worth !== null && putIn !== null ? worth - putIn : null,
    end, daysLeft: end && !ended ? Math.round((Date.parse(end) - Date.parse(today)) / 86400_000) : null, since, atEnd, atEndEstimated, paid,
  };
}

/** Totals of what is running now. An investment nobody knows the cost of counts in its worth, never in the gain. */
export function investTotals(list: Investment[], today: string) {
  const t = { putIn: 0, worth: 0, gain: 0, gainOn: 0, noCost: 0, active: 0 };
  for (const i of list) {
    if (i.removed) continue;
    const s = standing(i, today);
    if (s.state !== 'active') continue;
    t.active++;
    t.worth += s.worth ?? 0;
    if (s.putIn === null) t.noCost++;
    else { t.putIn += s.putIn; t.gain += s.gain ?? 0; t.gainOn += s.putIn; }
  }
  return t;
}

// ---- What the emails say

type Facts = Partial<Omit<Investment, 'id' | 'own' | 'source' | 'createdAt' | 'removed'>>;
export interface Report {
  kind: InvestmentKind;
  name: string;
  key: string;
  asOf: string;
  /** Deposits are recognised by the last digits, because banks hide a different part of the number each time. */
  last4?: string;
  /** Things that stay true, and only fill gaps. */
  facts: Facts;
  /** Things that change with every statement. */
  now?: Facts;
  /** Enough to start a new entry, or only news about one we have. */
  starts: boolean;
}
export interface Reading { reports: Report[]; /** The statement lists everything held there, so what is missing was sold. */ allOf?: string }

const MONTHS = 'janfebmaraprmayjunjulaugsepoctnovdec';
function day(s: string | null | undefined): string | null {
  if (!s) return null;
  const p = (y: string, m: string | number, d: string) => { const x = `${y.length === 2 ? `20${y}` : y}-${String(m).padStart(2, '0')}-${d.padStart(2, '0')}`; return validDate(x) ? x : null; };
  const mon = (x: string) => MONTHS.indexOf(x.slice(0, 3).toLowerCase()) / 3 + 1;
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return p(m[1], m[2], m[3]);
  m = s.match(/(\d{1,2})[\s-]+([A-Za-z]{3})[a-z]*[\s,-]+(\d{4}|\d{2})\b/);
  if (m) return p(m[3], mon(m[2]), m[1]);
  m = s.match(/([A-Za-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{4})/);
  return m ? p(m[3], mon(m[1]), m[2]) : null;
}
const num = (s: string | null | undefined) => {
  if (!s) return null;
  const n = parseFloat(s.replace(/[,\s+]/g, '').replace(/^\((.*)\)$/, '-$1'));
  return Number.isFinite(n) ? n : null;
};
const money = (s: string | null | undefined) => { const n = num(s); return n === null ? null : Math.round(n * 100); };

/** One spelling for a fund, however each house writes it. */
export const plainName = (s: string) => s.toLowerCase().replace(/\bif\b/g, 'income fund').replace(/\bam\b/g, 'asset management').replace(/\bunit\b/g, '').replace(/[^a-z0-9]/g, '');
const fundKey = (name: string) => `fund:${plainName(name)}`;
const tidy = (raw: string) => { const s = raw.replace(/\bIF$/, 'Income Fund'); return s === s.toUpperCase() ? s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\b(Vipb|Idlc|Edge|Am|Plc)\b/g, (w) => w.toUpperCase()) : s; };

/** null: this message is not about an investment. An empty list: it is, but there is nothing to record. */
export function readInvestment(m: IncomingMessage): Reading | null {
  if (m.source !== 'email') return null;
  const from = addressOf(m.sender);
  const body = clean(m.body).slice(0, 8000);
  const today = dhaka(m.receivedAt).date;
  const NUM = String.raw`([\d,]+(?:\.\d+)?)`;
  const TK = String.raw`(?:BDT\.?|Tk\.?)?\s*`;
  const get = (label: string, value: string) => body.match(new RegExp(`${label}[\\s:]*${value}`, 'i'))?.[1] ?? null;

  if (m.statement !== undefined) return readStatement(from, m.statement, today);

  // City Bank writes these three. Another bank's advice with the same labels reads the same way.
  const bank = bankOf(m.sender);
  if (bank) {
    const account = body.match(/\b(DPS|FDR|fixed deposit|term deposit) account (?:number|no\.?)[\s:]*[\dxX*]*?(\d{3,4})\b(?![*xX\d])/i);
    const months = get(String.raw`(?:tenure|period(?: \(tenure\))?)`, String.raw`(\d{1,3}) months?`);
    if (account && months) {
      const dps = /dps/i.test(account[1]);
      const paid = money(get('(?:installment|instalment|transaction|principal|deposit) amount', TK + NUM));
      const start = day(get('(?:issuance|(?:installment )?start|opening) date', String.raw`([^\n]{6,20})`)) ?? today;
      const again = get('auto[- ]?renewal', '(yes|no)');
      return { reports: [{
        kind: dps ? 'dps' : 'fdr', name: `${bank.name} ${dps ? 'DPS' : 'FDR'}`, key: `deposit:${bank.key}`, asOf: today, last4: account[2], starts: true,
        facts: { [dps ? 'monthly' : 'amount']: paid, start, months: +months, end: day(get('maturity date', String.raw`([^\n]{6,20})`)), endAmount: money(get('maturity amount', TK + NUM)), rate: num(get('interest rate', NUM)), autoRenew: again ? /yes/i.test(again) : null },
      }] };
    }
    const due = body.match(/install?ment payment of\s*(?:BDT\.?|Tk\.?)?\s*([\d,]+(?:\.\d+)?)\s*for your DPS\s*\(?[\dxX*]*?(\d{3,4})\)?(?![*xX\d])/i);
    if (due) return { reports: [{ kind: 'dps', name: `${bank.name} DPS`, key: `deposit:${bank.key}`, asOf: today, last4: due[2], starts: true, facts: { monthly: money(due[1]) } }] };
    return /\b(?:DPS|FDR)\b.*(?:advice|notice|payment|opened)|monthly deposit account/i.test(m.subject) ? { reports: [] } : null;
  }

  if (from.endsWith('@edgeamc.app')) {
    const name = body.match(/investment in (EDGE [\w &-]{3,50}? Fund)\b/i)?.[1] ?? m.subject.match(/^(EDGE [\w &-]{3,50}? Fund)\b/i)?.[1];
    const value = money(get('market value', TK + NUM));
    if (name && value !== null) {
      const asOf = day(body.match(/as (?:on|of) ([A-Za-z]+ \d{1,2},? \d{4})/i)?.[1]) ?? today;
      return { reports: [{ kind: 'fund', name, key: fundKey(name), asOf, starts: true, facts: {}, now: { value, amount: money(get('investment value at cost', TK + NUM)), units: num(get('number of units', NUM)) } }] };
    }
    const sip = money(body.match(/SIP payments? of\s*(?:BDT\.?|Tk\.?)?\s*([\d,]+(?:\.\d+)?)/i)?.[1]);
    return { reports: sip ? [{ kind: 'fund', name: 'EDGE', key: 'fund:edge*', asOf: today, starts: false, facts: {}, now: { monthly: sip } }] : [] };
  }

  if (/@(?:.*\.)?ifarmer\.asia$/.test(from)) {
    const order = `${m.subject}\n${body}`.match(/(?:order|farm)\s*#\s*(\d+)/i)?.[1];
    const say = (r: Partial<Report>): Reading => ({ reports: order ? [{ kind: 'farm', name: 'iFarmer farm', key: `ifarmer:${order}`, asOf: today, starts: true, facts: {}, ...r }] : [] });
    if (/successfully booked/i.test(m.subject)) {
      const name = body.match(/thank you for booking\s+([^\n.!]{3,60})/i)?.[1].trim();
      return say({ ...(name ? { name } : {}), facts: { amount: money(get('total price[\\s-]*', TK + NUM)), rateOver: 'total' } });
    }
    if (/reached maturity/i.test(`${m.subject}\n${body}`)) return say({ facts: { rateOver: 'total' }, now: { closed: today } });
    if (/\blive\b/i.test(m.subject)) return say({ facts: { start: today, months: num(get('duration', NUM)), rate: num(get('return', NUM)), rateOver: 'total' } });
    return { reports: [] };
  }
  return null;
}

const N = String.raw`([\d,]+(?:\.\d+)?)`;
const SIGNED = String.raw`(\(?[-+−]?[\d,]+(?:\.\d+)?\)?)`;
// Company, group, total and free quantity, average rate, cost, price, value, gain, gain %, and at some brokers the share of the whole.
const SHARE = new RegExp(`^(.+?) ([A-Z]{1,2}) ${N} ${N} ${N} ${N} ${N} ${N} ${SIGNED} ${SIGNED}(?: ${N})?$`);
// Fund, units, average cost, price, cost, value, dividends, return.
const FUND = new RegExp(`^(.*Fund) ${N} ${N} ${N} ${N} ${N} (?:[—–-]|${N}) [-+−]?[\\d.]+%$`, 'i');

function readStatement(from: string, text: string, today: string): Reading {
  const lines = text.split('\n').map((l) => l.trim());
  const asOf = day(text.match(/(?:generated on|as on|\bdate)\s*:\s*([^\n]{8,30})/i)?.[1]) ?? today;

  if (from.endsWith('@vipbamc.com')) {
    const reports = lines.map((l) => l.match(FUND)).filter((r) => r !== null)
      .map((r): Report => ({ kind: 'fund', name: r[1], key: fundKey(r[1]), asOf, starts: true, facts: {}, now: { units: num(r[2]), amount: money(r[5]), value: money(r[6]) } }));
    return { reports, ...(reports.length ? { allOf: 'fund:vipb' } : {}) };
  }

  const broker = from.endsWith('@citybrokerageltd.com') ? 'City Brokerage' : from.endsWith('@idlc.com') ? 'IDLC Securities' : null;
  if (!broker) return { reports: [] };
  const reports: Report[] = [];
  const holdings: Holding[] = [];
  lines.forEach((l, i) => {
    const r = l.match(SHARE);
    if (!r) return;
    // A long company name runs on to the next line.
    const rest = /^[A-Za-z.,&()' -]{2,30}$/.test(lines[i + 1] ?? '') ? ` ${lines[i + 1]}` : '';
    holdings.push({ name: `${r[1].replace(/^\d{1,3} (?=\D)/, '')}${rest}`, units: num(r[3])!, cost: money(r[6])!, value: money(r[8])! });
  });
  const code = text.match(/client code\s*:\s*(\w+)/i)?.[1] ?? '';
  const total = text.match(new RegExp(`grand total\\s*:\\s*${N} ${N}`, 'i'));
  const sum = (k: 'cost' | 'value') => holdings.reduce((n, h) => n + h[k], 0);
  // An account that never held a share says nothing; one that sold them all still has to go to zero.
  // A layout that cannot be read must not look like everything was sold.
  if (holdings.length || (!total && /grand total\s*:/i.test(text))) reports.push({ kind: 'stocks', name: `${broker} shares`, key: `stocks:${broker}:${code}`, asOf, starts: holdings.length > 0, facts: {}, now: { amount: total ? money(total[1]) : sum('cost'), value: total ? money(total[2]) : sum('value'), holdings } });

  // Funds a broker keeps for us are listed by units only. The fund's own email says what they are worth.
  const at = lines.findIndex((l) => /^unit fund holding/i.test(l));
  if (at >= 0) for (const l of lines.slice(at + 1)) {
    const r = l.match(/^([A-Za-z][\w .&-]*(?:Fund|IF)) ([\d,]+)$/i);
    if (r) reports.push({ kind: 'fund', name: tidy(r[1]), key: fundKey(r[1]), asOf, starts: true, facts: { units: num(r[2]) } });
    else if (!/^instrument name/i.test(l)) break;
  }
  return { reports };
}

const ending = (a: string | null, b: string | null | undefined) => !!a && !!b && (a.endsWith(b) || b.endsWith(a));

const blank = (r: { kind: InvestmentKind; name: string }, memberId: string): Omit<Investment, 'id' | 'source' | 'createdAt'> => ({
  key: null, kind: r.kind, name: r.name, memberId, amount: null, monthly: null, rate: null, rateOver: 'year', start: null, months: null, end: null, endAmount: null, autoRenew: null,
  value: null, asOf: null, units: null, holdings: null, hold: null, last4: null, closed: null, removed: false, own: [], note: '',
});

/** Puts what an email says into the list. Emails arrive in any order and more than once, so the result never depends on either. */
export function applyReading(list: Investment[], { reports, allOf }: Reading, memberId: string, newId: () => string, now: string): Investment[] {
  const all = [...list];
  const changed = new Set<string>();
  const put = (i: Investment) => { const at = all.findIndex((x) => x.id === i.id); if (at < 0) all.push(i); else all[at] = i; changed.add(i.id); };

  // Emails know an investment by the name, kind and owner it had before anyone changed them.
  const told = (i: Investment): Investment => ({ ...i, ...i.was });

  for (const r of reports) {
    const mine = all.map(told).filter((i) => i.memberId === memberId && i.kind === r.kind);
    let old = r.last4 ? mine.find((i) => ending(i.last4, r.last4) && (!i.key || i.key === r.key))
      : r.key.endsWith('*') ? (() => { const some = mine.filter((i) => i.key?.startsWith(r.key.slice(0, -1)) && !i.closed); return some.length === 1 ? some[0] : undefined; })()
      : mine.find((i) => i.key === r.key) ?? mine.find((i) => r.kind === 'fund' && plainName(i.name) === plainName(r.name));
    old &&= all.find((i) => i.id === old!.id);
    if (!old) {
      // An old reminder about a deposit we know nothing else of is not worth an entry.
      if (!r.starts || (r.kind === 'dps' && !r.facts.months && dayGap(r.asOf, dhaka(now).date) > 45)) continue;
      old = { ...blank(r, memberId), id: newId(), source: 'email', createdAt: now };
    }
    const next: Investment = { ...old, key: old.key ?? r.key };
    const set = (k: string, v: unknown) => { if (v !== null && v !== undefined && !old!.own.includes(k)) (next as unknown as Record<string, unknown>)[k] = v; };
    if (r.last4 && !(old.was && 'last4' in old.was) && (old.last4 ?? '').length < r.last4.length) next.last4 = r.last4;
    if (r.kind === 'farm' && r.name !== 'iFarmer farm') set('name', r.name);
    for (const [k, v] of Object.entries(r.facts)) {
      const have = (old as unknown as Record<string, unknown>)[k];
      // Units from a broker keep moving when nothing better reports the fund.
      if (have === null || k === 'rateOver' || (k === 'units' && old.asOf === null)) set(k, v);
    }
    if (r.now) {
      if ('monthly' in r.now || 'closed' in r.now) for (const [k, v] of Object.entries(r.now)) set(k, v);
      else if (r.asOf >= (old.asOf ?? '')) {
        for (const [k, v] of Object.entries(r.now)) if (k === 'value') next.value = v as number; else set(k, v);
        next.asOf = r.asOf;
        if (next.closed && next.closed < r.asOf && old.source === 'email' && !old.own.includes('closed') && next.value) next.closed = null;
      }
    }
    if (JSON.stringify(next) !== JSON.stringify(old) || !list.some((x) => x.id === old!.id)) put(next);
  }

  if (allOf) {
    const { asOf } = reports[0];
    for (const i of all) if (told(i).memberId === memberId && !i.own.includes('closed') && i.key?.startsWith(allOf) && !i.closed && i.asOf && i.asOf < asOf && !reports.some((r) => r.key === i.key)) put({ ...i, closed: asOf });
  }
  return all.filter((i) => changed.has(i.id));
}

// ---- What a person types

export type InvestmentEdit = Partial<InvestmentFacts> & { closed?: string | null; removed?: boolean };
const typed = (f: InvestmentEdit) => Object.entries(f).filter(([k, v]) => k !== 'removed' && k !== 'value' && v !== null && v !== '').map(([k]) => k);

export function addInvestment(list: Investment[], id: string, f: InvestmentFacts, today: string, now: string): Investment[] {
  if (list.some((i) => i.id === id)) return []; // the phone retried
  return [{ ...blank(f, f.memberId), ...f, id, asOf: f.value === null ? null : today, own: typed(f), source: 'manual', createdAt: now }];
}

export function editInvestment(list: Investment[], id: string, f: InvestmentEdit, today: string): Investment[] {
  const old = list.find((i) => i.id === id);
  if (!old) return [];
  const diff = Object.fromEntries(Object.entries(f).filter(([k, v]) => (old as unknown as Record<string, unknown>)[k] !== v)) as InvestmentEdit;
  const next: Investment = { ...old, ...diff, own: [...new Set([...old.own, ...Object.keys(diff).filter((k) => k !== 'removed' && k !== 'value')])] };
  if (old.key) {
    const told = { ...old, ...old.was };
    const was = Object.fromEntries((['memberId', 'kind', 'name', 'last4'] as const).filter((k) => next[k] !== told[k]).map((k) => [k, told[k]]));
    if (Object.keys(was).length) next.was = was; else delete next.was;
  }
  if ('value' in diff) next.asOf = diff.value === null ? null : today;
  // The bank's own figure for the end belongs to the old terms.
  if (['amount', 'monthly', 'rate', 'months', 'start', 'end'].some((k) => k in diff)) next.endAmount = null;
  return [next];
}
