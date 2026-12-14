import { assignCategoryColor, getColorForCategoryIndex } from '@/constants/budgetCategoryColors';
import type { BudgetCategory } from '@/lib/budgetCategories';
import {
  getCategoryBudgetUsage,
  type CategoryBudgetUsage,
} from '@/lib/categoryBudgetUsage';
import type { CategoryBudget } from '@/types';

export const MAX_BUDGET_CATEGORIES = 30;

export type BudgetCategoryUiModel = {
  id: string;
  name: string;
  icon: string;
  color: string;
  limit: number;
  spent: number;
  usage: CategoryBudgetUsage;
  /** Share of total allocated limits (0–1) for donut proportions. */
  limitFraction: number;
};

export type BudgetCategoryTotals = {
  totalAllocated: number;
  totalSpent: number;
};

function resolveDisplayColor(budget: CategoryBudget, index: number): string {
  const stored = budget.categoryColor?.trim();
  if (stored) return stored;
  return getColorForCategoryIndex(index);
}

function mapBudgetEntryToUi(
  entry: {
    id: string;
    name: string;
    icon: string;
    color: string;
    limit: number;
    spent: number;
  },
  index: number,
  totalAllocated: number,
): BudgetCategoryUiModel {
  const limit = Math.max(0, entry.limit);
  const spent = Math.max(0, entry.spent);
  const usage = getCategoryBudgetUsage(limit, spent);
  const limitFraction = totalAllocated > 0 && limit > 0 ? limit / totalAllocated : 0;
  const storedColor = entry.color?.trim();

  return {
    id: entry.id,
    name: entry.name,
    icon: entry.icon,
    color: storedColor || getColorForCategoryIndex(index),
    limit,
    spent,
    usage,
    limitFraction,
  };
}

/** Map AsyncStorage budget categories to UI models with usage + donut fractions. */
export function mapBudgetCategoriesToUi(
  categories: readonly BudgetCategory[],
): BudgetCategoryUiModel[] {
  const withLimits = categories.filter((category) => category.limit > 0);
  const totalAllocated = withLimits.reduce((sum, category) => sum + category.limit, 0);

  return categories.map((category, index) =>
    mapBudgetEntryToUi(category, index, totalAllocated),
  );
}

/** Map SQLite category budgets to UI models with usage + donut fractions. */
export function mapCategoryBudgetsToUi(budgets: readonly CategoryBudget[]): BudgetCategoryUiModel[] {
  const withLimits = budgets.filter((budget) => budget.limitAmount > 0);
  const totalAllocated = withLimits.reduce((sum, budget) => sum + budget.limitAmount, 0);

  return budgets.map((budget, index) =>
    mapBudgetEntryToUi(
      {
        id: budget.categoryId,
        name: budget.categoryName,
        icon: budget.categoryIcon,
        color: resolveDisplayColor(budget, index),
        limit: budget.limitAmount,
        spent: budget.spent,
      },
      index,
      totalAllocated,
    ),
  );
}

export function sortBudgetCategoriesByLimitDesc(
  categories: readonly BudgetCategoryUiModel[],
): BudgetCategoryUiModel[] {
  return [...categories].sort((a, b) => {
    if (b.limit !== a.limit) return b.limit - a.limit;
    return a.name.localeCompare(b.name, 'fr');
  });
}

/** Spent / limit, as the Budget ring shows it (an overspent zero-limit category counts as full). */
function spendRatio(category: BudgetCategoryUiModel): number {
  if (category.limit > 0) return category.spent / category.limit;
  return category.spent > 0 ? Infinity : 0;
}

/**
 * Budget list groups, in display order:
 * 0 to watch (over the limit, or 90 % and more without having reached it),
 * 1 under way (started, under 90 %), 2 not used yet, 3 done (at the limit, not over).
 * Same thresholds as the tile ring (`BudgetCategoryTile`).
 */
export function budgetCategoryProgressGroup(category: BudgetCategoryUiModel): 0 | 1 | 2 | 3 {
  const ratio = spendRatio(category);
  if (category.usage.isOverBudget || (ratio >= 0.9 && ratio < 0.995)) return 0;
  if (category.spent <= 0) return 2;
  if (ratio >= 0.995) return 3;
  return 1;
}

/**
 * Category list order: to watch → under way → not used yet → done.
 * Within a group: highest usage first, then limit desc, then name (fr).
 */
export function sortBudgetCategoriesByPriority(
  categories: readonly BudgetCategoryUiModel[],
): BudgetCategoryUiModel[] {
  return [...categories].sort((a, b) => {
    const groupDiff = budgetCategoryProgressGroup(a) - budgetCategoryProgressGroup(b);
    if (groupDiff !== 0) return groupDiff;

    const ratioDiff = spendRatio(b) - spendRatio(a);
    if (ratioDiff !== 0 && Number.isFinite(ratioDiff)) return ratioDiff;
    if (b.limit !== a.limit) return b.limit - a.limit;
    return a.name.localeCompare(b.name, 'fr');
  });
}

export function computeBudgetTotals(categories: readonly BudgetCategoryUiModel[]): BudgetCategoryTotals {
  return categories.reduce(
    (acc, category) => ({
      totalAllocated: acc.totalAllocated + category.limit,
      totalSpent: acc.totalSpent + category.spent,
    }),
    { totalAllocated: 0, totalSpent: 0 },
  );
}

/** Pick the next palette color not already assigned to existing categories. */
export function pickNextCategoryColor(existing: readonly BudgetCategoryUiModel[]): string {
  return assignCategoryColor(existing.map((category) => category.color));
}

export function canAddBudgetCategory(count: number): boolean {
  return count < MAX_BUDGET_CATEGORIES;
}
