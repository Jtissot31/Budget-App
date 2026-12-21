/**
 * Activité filters: type, then who (merchant / employer / contact — depends on the type),
 * period, budget category (expenses only) and amount range. Pure, so the sheet and the list share it.
 */
import {
  isContactTransferTx,
  parseIncomeSourceFromNote,
  resolveContactNameFromTransaction,
} from '@/lib/accountTransactionFlow';
import type { Transaction } from '@/types';

export type TxTypeFilter = 'all' | 'expense' | 'income' | 'transfer';
export type TxPeriodFilter = 'all' | 'this-month' | 'last-month' | 'last-3-months' | 'this-year' | 'custom';

export type TxFilters = {
  type: TxTypeFilter;
  /** Merchant, employer or contact name; '' = any. Only meaningful once a type is chosen. */
  name: string;
  period: TxPeriodFilter;
  /** Budget category id; '' = any. Expenses only. */
  categoryId: string;
  /** Custom period, « YYYY-MM-DD » day keys, both inclusive; '' = open end. */
  from: string;
  to: string;
  /** Amount range in dollars (absolute value), both inclusive; null = open end. */
  minAmount: number | null;
  maxAmount: number | null;
};

export const EMPTY_TX_FILTERS: TxFilters = { type: 'all', name: '', period: 'all', categoryId: '', from: '', to: '', minAmount: null, maxAmount: null };

export const TX_TYPE_OPTIONS: { id: TxTypeFilter; label: string }[] = [
  { id: 'all', label: 'Tout' },
  { id: 'expense', label: 'Dépenses' },
  { id: 'income', label: 'Revenus' },
  { id: 'transfer', label: 'Transferts' },
];

export const TX_PERIOD_OPTIONS: { id: TxPeriodFilter; label: string }[] = [
  { id: 'all', label: 'Tout' },
  { id: 'this-month', label: 'Ce mois-ci' },
  { id: 'last-month', label: 'Mois dernier' },
  { id: 'last-3-months', label: '3 derniers mois' },
  { id: 'this-year', label: 'Cette année' },
  { id: 'custom', label: 'Dates…' },
];

/** What the « who » filter is called for a type, or null when it does not apply. */
export function nameFilterLabel(type: TxTypeFilter): string | null {
  if (type === 'expense') return 'Marchand';
  if (type === 'income') return 'Employeur ou payeur';
  if (type === 'transfer') return 'Contact';
  return null;
}

/** Person transfers are stored as expenses with a « destinataire » note. */
export function txKind(tx: Transaction): Exclude<TxTypeFilter, 'all'> {
  if (tx.type === 'transfer' || isContactTransferTx(tx)) return 'transfer';
  return tx.type === 'income' ? 'income' : 'expense';
}

/** The merchant, employer or contact a transaction is about, for the « who » filter. */
export function txCounterparty(tx: Transaction): string | null {
  const kind = txKind(tx);
  if (kind === 'expense') return tx.label.trim() || null;
  if (kind === 'income') return (parseIncomeSourceFromNote(tx.note) ?? tx.label).trim() || null;
  return resolveContactNameFromTransaction(tx)?.trim() || null;
}

/** Local « YYYY-MM-DD » (same as transactionListUtils, which pulls in the DB and can't run in tests). */
function localDayKey(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate.slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function monthStartKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function txInPeriod(
  dayKey: string,
  period: TxPeriodFilter,
  now: Date = new Date(),
  range: { from: string; to: string } = { from: '', to: '' },
): boolean {
  if (period === 'all') return true;
  if (period === 'custom') return (!range.from || dayKey >= range.from) && (!range.to || dayKey <= range.to);
  const thisMonth = monthStartKey(now);
  if (period === 'this-month') return dayKey.startsWith(thisMonth);
  if (period === 'last-month') return dayKey.startsWith(monthStartKey(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
  if (period === 'last-3-months') return dayKey.slice(0, 7) >= monthStartKey(new Date(now.getFullYear(), now.getMonth() - 2, 1));
  return dayKey.startsWith(`${now.getFullYear()}-`);
}

export function txInAmountRange(tx: Transaction, filters: Pick<TxFilters, 'minAmount' | 'maxAmount'>): boolean {
  const amount = Math.abs(tx.amount);
  return (filters.minAmount == null || amount >= filters.minAmount) && (filters.maxAmount == null || amount <= filters.maxAmount);
}

/** `ignoreAmount`: everything but the amount range, for the amount histogram. */
export function matchesTxFilters(
  tx: Transaction,
  filters: TxFilters,
  now: Date = new Date(),
  { ignoreAmount = false }: { ignoreAmount?: boolean } = {},
): boolean {
  if (!ignoreAmount && !txInAmountRange(tx, filters)) return false;
  const kind = txKind(tx);
  if (filters.type !== 'all' && kind !== filters.type) return false;
  if (filters.type !== 'all' && filters.name && txCounterparty(tx) !== filters.name) return false;
  if (filters.type === 'expense' && filters.categoryId && tx.categoryId !== filters.categoryId) return false;
  return txInPeriod(localDayKey(tx.date), filters.period, now, filters);
}

export type CounterpartyStat = { name: string; count: number; /** Latest one, for the logo. */ sample: Transaction };

/** Names offered for the chosen type with how many transactions each has, most used first. */
export function counterpartyStats(transactions: readonly Transaction[], type: TxTypeFilter): CounterpartyStat[] {
  if (type === 'all') return [];
  const stats = new Map<string, CounterpartyStat>();
  for (const tx of transactions) {
    if (txKind(tx) !== type) continue;
    const name = txCounterparty(tx);
    if (!name) continue;
    const cur = stats.get(name);
    if (!cur) stats.set(name, { name, count: 1, sample: tx });
    else {
      cur.count += 1;
      if (tx.date > cur.sample.date) cur.sample = tx;
    }
  }
  return [...stats.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'fr'));
}

export function counterpartyOptions(transactions: readonly Transaction[], type: TxTypeFilter): string[] {
  return counterpartyStats(transactions, type).map((stat) => stat.name);
}

/** Amount histogram: `bins` equal buckets from 0 to the largest amount (absolute values). */
export function amountHistogram(transactions: readonly Transaction[], bins: number): { max: number; counts: number[] } {
  const counts = new Array<number>(bins).fill(0);
  const max = transactions.reduce((m, tx) => Math.max(m, Math.abs(tx.amount)), 0);
  if (max <= 0) return { max: 0, counts };
  for (const tx of transactions) {
    counts[Math.min(bins - 1, Math.floor((Math.abs(tx.amount) / max) * bins))] += 1;
  }
  return { max, counts };
}

/** Number of filters set beyond the type (shown on the filter button). */
export function activeTxFilterCount(filters: TxFilters): number {
  return (
    (filters.type !== 'all' ? 1 : 0) +
    (filters.name ? 1 : 0) +
    (filters.period !== 'all' ? 1 : 0) +
    (filters.categoryId ? 1 : 0) +
    (filters.minAmount != null || filters.maxAmount != null ? 1 : 0)
  );
}
