/**
 * Missing amount per upcoming payment when its paying account can't cover it.
 * Earlier payments on the same account count first; income rows are ignored.
 * Credit cards use limit + balance as what's available; no limit → no warning.
 *
 * Key: `${sourceId}:${dateKey}`.
 */
import type { AgendaBill, RecurringPayment, SimulatedAccount } from '@/types';

export type ShortfallRow = { dateKey: string; bill: AgendaBill };

export function shortfallKey(row: ShortfallRow): string {
  return `${row.bill.sourceId}:${row.dateKey}`;
}

export function computePaymentShortfalls(
  rows: readonly ShortfallRow[],
  recurringPayments: readonly Pick<RecurringPayment, 'id' | 'accountId'>[],
  accounts: readonly SimulatedAccount[],
): Map<string, number> {
  const accountIdByPayment = new Map(recurringPayments.map((p) => [p.id, p.accountId]));
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const spentByAccount = new Map<string, number>();
  const result = new Map<string, number>();
  const ordered = [...rows].sort((a, b) => (a.dateKey < b.dateKey ? -1 : a.dateKey > b.dateKey ? 1 : 0));
  for (const row of ordered) {
    if ((row.bill.kind ?? 'payment') === 'income') continue;
    const accountId = row.bill.sourceId ? accountIdByPayment.get(row.bill.sourceId) : undefined;
    const account = accountId ? accountById.get(accountId) : undefined;
    if (!account) continue;
    let available: number;
    if (account.kind === 'credit') {
      if (!(typeof account.creditLimit === 'number' && account.creditLimit > 0)) continue;
      available = account.creditLimit + account.balance;
    } else {
      available = account.balance;
    }
    const amount = Math.abs(row.bill.amount);
    const needed = (spentByAccount.get(account.id) ?? 0) + amount;
    spentByAccount.set(account.id, needed);
    if (needed > available) result.set(shortfallKey(row), Math.min(amount, needed - Math.max(0, available)));
  }
  return result;
}
