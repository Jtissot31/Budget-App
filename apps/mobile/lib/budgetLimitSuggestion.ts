/**
 * A monthly limit to suggest for a new budget category: what the user actually spent on it,
 * averaged over the last three full months, rounded up to the next 10 $. Expenses count when
 * their category has that id or name, or when their label is inferred to it (merchant rules).
 */
import { inferCategoryId } from '@/lib/categoryInference';
import type { Category, Transaction } from '@/types';

const MONTHS = 3;

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export function suggestMonthlyLimit(
  transactions: readonly Transaction[],
  categoryName: string,
  now: Date = new Date(),
  categoryId?: string,
): number | null {
  const name = normalize(categoryName);
  if (name.length < 3) return null;
  const probe: Category = { id: '__suggest__', name: categoryName.trim(), icon: '', color: '' };
  const from = new Date(now.getFullYear(), now.getMonth() - MONTHS, 1);
  const to = new Date(now.getFullYear(), now.getMonth(), 1);

  let total = 0;
  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    const date = new Date(tx.date);
    if (Number.isNaN(date.getTime()) || date < from || date >= to) continue;
    const sameName = tx.categoryName != null && normalize(tx.categoryName) === name;
    const sameId = categoryId != null && tx.categoryId === categoryId;
    if (sameId || sameName || inferCategoryId(tx.label, [probe], null) === probe.id) total += Math.abs(tx.amount);
  }
  if (total <= 0) return null;
  return Math.ceil(total / MONTHS / 10) * 10;
}
