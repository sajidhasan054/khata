/** The few words the phone's home screen widget shows. They are made here, so they always match the Overview. */
import { monthOf } from './dates';
import { dayShort, monthName, takaRound } from './format';
import { spending, summarize, unexplained } from './ledger';
import type { Account, Txn } from './types';

export function widget({ txns, accounts }: { txns: Txn[]; accounts: Account[] }, today: string) {
  const left = unexplained(txns, accounts);
  const day = txns.filter((t) => t.status === 'counted' && t.date === today).reduce((n, t) => n + spending(t, left), 0);
  return {
    todayName: `Today, ${dayShort(today)}`, today: takaRound(day),
    monthName: `Spent in ${monthName(today)}`, month: takaRound(summarize(txns, monthOf(today), left).spent),
  };
}
