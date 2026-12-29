import { expect, it } from 'vitest';
import { DEFAULT_ACCOUNTS } from '@/lib/categories';
import type { Txn } from '@/lib/types';
import { widget } from '@/lib/widget';

const t = (x: Partial<Txn>): Txn => ({ id: crypto.randomUUID(), amount: 0, type: 'expense', status: 'counted', date: '2026-12-05', time: null, merchant: 'Rose Cafe', note: '', categoryId: null, accountId: null, memberId: 'a', ref: null, brand: null, reason: null, matchId: null, source: 'manual', bank: false, receipt: false, seenBy: ['a'], arrived: null, createdAt: '2026-12-05T00:00:00Z', ...x }) as Txn;

it('shows what counts as spending today and this month', () => {
  const txns = [
    t({ amount: 12_345_600 }), t({ amount: 50_000, date: '2026-12-09' }), t({ amount: 10_000, date: '2026-12-09', type: 'refund' }),
    t({ amount: 99_900, date: '2026-12-09', type: 'investment' }), t({ amount: 70_000, date: '2026-12-09', status: 'review' }), t({ amount: 80_000, date: '2026-11-09' }),
    t({ amount: 200_000, date: '2026-12-09', type: 'income' }), t({ amount: 6_000_000, date: '2026-12-09', type: 'cash_withdrawal' }),
  ];
  expect(widget({ txns, accounts: DEFAULT_ACCOUNTS }, '2026-12-09')).toEqual({ todayName: 'Today, 9 Dec', today: '৳400', monthName: 'Spent in December', month: '৳1,23,856' });
  expect(widget({ txns: [], accounts: DEFAULT_ACCOUNTS }, '2026-12-09')).toMatchObject({ today: '৳0', month: '৳0' });
});
