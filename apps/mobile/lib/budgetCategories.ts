import AsyncStorage from '@react-native-async-storage/async-storage';
import { INCOME_CATEGORY } from '@/constants/categoryOptions';
import {
  deleteCategoryBudget,
  getCategoryBudgets,
  getCategorySpentForMonth,
  getDb,
  upsertCategory,
  upsertCategoryBudget,
} from '@/lib/db';
import { isSameMonth } from '@/lib/budgetMonth';
import { getMockBudgetSnapshotForMonth } from '@/lib/budgetMonthMock';
import { isDemoSeedEnabled } from '@/lib/demoSeedGate';
import type { Category } from '@/types';

/** French empty copy for category selectors when Budgets has no active categories. */
export const BUDGET_CATEGORY_PICKER_EMPTY_HINT =
  'Aucune catégorie budget — crée-en une dans Budgets';

export type BudgetCategory = {
  id: string;
  name: string;
  icon: string;
  color: string;
  limit: number;
  spent: number;
  period: 'monthly';
  created_by: 'user' | 'fyn';
  createdAt: string;
};

const STORAGE_KEY = 'budget_tracker_categories';
/**
 * v5: stop auto-seeding mock budget allocations when demo seed is off (release APK).
 * v6: the nine categories below replace every older one (see `migrateToNineCategories`).
 */
const MOCK_VERSION = '6';
const VERSION_KEY = 'budget_tracker_categories_version';

/** Green-toned palette — one unique color per mock category (shuffled). */
const MOCK_CATEGORY_COLORS = [
  '#22C55E',
  '#14532D',
  '#22C55E',
  '#3A4A40',
  '#16A34A',
  '#2A3530',
  '#15803D',
  '#4A5D52',
  '#166534',
] as const;

type MockCategoryDef = {
  id: string;
  name: string;
  icon: string;
  limit: number;
  spent: number;
};

/** Lucide icon names (PascalCase) — baseline mock budget categories. */
const MOCK_CATEGORY_DEFS: MockCategoryDef[] = [
  { id: 'cat-budget-logement', name: 'Logement', icon: 'House', limit: 1200, spent: 1200 },
  { id: 'cat-budget-epicerie', name: 'Épicerie', icon: 'ShoppingCart', limit: 400, spent: 450 },
  { id: 'cat-budget-transport', name: 'Transport / essence', icon: 'Car', limit: 300, spent: 245 },
  { id: 'cat-budget-restaurants', name: 'Restaurants / cafés', icon: 'Utensils', limit: 200, spent: 158 },
  { id: 'cat-budget-factures', name: 'Factures', icon: 'Receipt', limit: 250, spent: 210 },
  { id: 'cat-budget-sante', name: 'Santé', icon: 'HeartPulse', limit: 100, spent: 30 },
  { id: 'cat-budget-loisirs', name: 'Loisirs', icon: 'Gamepad2', limit: 150, spent: 87 },
  { id: 'cat-budget-shopping', name: 'Shopping', icon: 'ShoppingBag', limit: 150, spent: 95 },
  { id: 'cat-budget-epargne', name: 'Épargne', icon: 'PiggyBank', limit: 300, spent: 300 },
];

/**
 * Where every older category goes: previous budget categories and the legacy taxonomy
 * (`constants/categoryOptions`). Anything not listed is matched on its name, else Shopping.
 */
const NINE_CATEGORY_REMAP: Record<string, string> = {
  'cat-budget-telephone': 'cat-budget-factures',
  'cat-budget-vetements': 'cat-budget-shopping',
  'cat-budget-depenses-inutiles': 'cat-budget-shopping',
  'cat-home': 'cat-budget-logement',
  'cat-home-maintenance': 'cat-budget-logement',
  'cat-food': 'cat-budget-epicerie',
  'cat-rest': 'cat-budget-restaurants',
  'cat-gas': 'cat-budget-transport',
  'cat-transport': 'cat-budget-transport',
  'cat-travel': 'cat-budget-transport',
  'cat-car-payment': 'cat-budget-transport',
  'cat-car-insurance': 'cat-budget-transport',
  'cat-car-emergency': 'cat-budget-transport',
  'cat-utilities': 'cat-budget-factures',
  'cat-phone': 'cat-budget-factures',
  'cat-insurance': 'cat-budget-factures',
  'cat-taxes-fees': 'cat-budget-factures',
  'cat-debt': 'cat-budget-factures',
  'cat-bank-loan': 'cat-budget-factures',
  'cat-health': 'cat-budget-sante',
  'cat-personal-care': 'cat-budget-sante',
  'cat-fun': 'cat-budget-loisirs',
  'cat-sports': 'cat-budget-loisirs',
  'cat-shopping': 'cat-budget-shopping',
  'cat-clothing': 'cat-budget-shopping',
  'cat-electronics': 'cat-budget-shopping',
  'cat-gifts': 'cat-budget-shopping',
  'cat-pets': 'cat-budget-shopping',
  'cat-family': 'cat-budget-shopping',
  'cat-education': 'cat-budget-shopping',
  'cat-savings': 'cat-budget-epargne',
};

/** Ids never remapped: income, transfers, uncategorized. */
const KEEP_CATEGORY_IDS = new Set([INCOME_CATEGORY.id, 'cat-transfer', 'cat-uncategorized']);

const NAME_HINTS: [RegExp, string][] = [
  [/loge|loyer|hypoth|maison|appart/i, 'cat-budget-logement'],
  [/[ée]picerie|courses|march[ée]/i, 'cat-budget-epicerie'],
  [/transport|essence|auto|voiture|bus|taxi|uber|gaz/i, 'cat-budget-transport'],
  [/resto|restaurant|caf[ée]|bouffe|livraison/i, 'cat-budget-restaurants'],
  [/facture|t[ée]l[ée]phone|internet|hydro|[ée]lectricit|assurance|abonnement|dette|pr[êe]t/i, 'cat-budget-factures'],
  [/sant[ée]|pharma|m[ée]dic|dentist|soin/i, 'cat-budget-sante'],
  [/loisir|sport|gym|sortie|jeu|divertis/i, 'cat-budget-loisirs'],
  [/[ée]pargne|[ée]conomie|placement/i, 'cat-budget-epargne'],
];

function remapCategoryId(id: string, name: string): string {
  const known = NINE_CATEGORY_REMAP[id];
  if (known) return known;
  return NAME_HINTS.find(([pattern]) => pattern.test(name))?.[1] ?? 'cat-budget-shopping';
}

/**
 * Replaces every expense category with the nine above. Transactions, recurring payments and
 * budget limits move to the closest new category (limits add up), so no history is lost.
 */
async function migrateToNineCategories(): Promise<BudgetCategory[]> {
  const nineIds = new Set(MOCK_CATEGORY_DEFS.map((def) => def.id));
  const stored = await readStoredCategories();
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string; name: string }>('SELECT id, name FROM categories');
  const nameById = new Map<string, string>([
    ...rows.map((row) => [row.id, row.name] as [string, string]),
    ...stored.map((category) => [category.id, category.name] as [string, string]),
  ]);

  // Limits carried over from the old categories (demo starts from its baseline instead).
  const carried = new Map<string, number>();
  if (!isDemoSeedEnabled()) {
    for (const category of stored) {
      const target = nineIds.has(category.id) ? category.id : remapCategoryId(category.id, category.name);
      carried.set(target, (carried.get(target) ?? 0) + category.limit);
    }
  }

  for (const def of MOCK_CATEGORY_DEFS) {
    await upsertCategory({ id: def.id, name: def.name, icon: def.icon, color: colorFor(def.id) });
  }

  for (const [id, name] of nameById) {
    if (nineIds.has(id) || KEEP_CATEGORY_IDS.has(id)) continue;
    const target = remapCategoryId(id, name);
    await db.runAsync('UPDATE transactions SET category_id = ? WHERE category_id = ?', [target, id]);
    await db.runAsync('UPDATE recurring_payments SET category_id = ? WHERE category_id = ?', [target, id]);
    await db.runAsync('DELETE FROM category_budgets WHERE category_id = ?', [id]);
    await db.runAsync('DELETE FROM categories WHERE id = ?', [id]);
  }

  const next = MOCK_BUDGET_CATEGORIES.map((category) =>
    isDemoSeedEnabled() ? { ...category } : { ...category, limit: carried.get(category.id) ?? 0, spent: 0 },
  );
  for (const category of next) {
    if (category.limit > 0) await upsertCategoryBudget(category.id, category.limit);
  }
  return next;
}

function colorFor(id: string): string {
  const index = MOCK_CATEGORY_DEFS.findIndex((def) => def.id === id);
  return MOCK_CATEGORY_COLORS[index] ?? MOCK_CATEGORY_COLORS[0];
}

export const MOCK_BUDGET_CATEGORIES: BudgetCategory[] = MOCK_CATEGORY_DEFS.map((def, index) => ({
  ...def,
  color: MOCK_CATEGORY_COLORS[index] ?? MOCK_CATEGORY_COLORS[0],
  period: 'monthly' as const,
  created_by: 'fyn' as const,
  createdAt: '2026-06-26T00:00:00.000Z',
}));

function buildBaselineCategories(): BudgetCategory[] {
  return MOCK_BUDGET_CATEGORIES.map((category) => ({ ...category }));
}

async function readStoredCategories(): Promise<BudgetCategory[]> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isBudgetCategory);
  } catch {
    return [];
  }
}

function isBudgetCategory(value: unknown): value is BudgetCategory {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<BudgetCategory>;
  return (
    typeof entry.id === 'string' &&
    typeof entry.name === 'string' &&
    typeof entry.icon === 'string' &&
    typeof entry.color === 'string' &&
    typeof entry.limit === 'number' &&
    typeof entry.spent === 'number' &&
    entry.period === 'monthly' &&
    (entry.created_by === 'user' || entry.created_by === 'fyn') &&
    typeof entry.createdAt === 'string'
  );
}

async function enrichFromDatabase(categories: BudgetCategory[]): Promise<BudgetCategory[]> {
  try {
    const sqliteBudgets = await getCategoryBudgets();
    if (sqliteBudgets.length === 0) return categories;

    const byId = new Map(sqliteBudgets.map((budget) => [budget.categoryId, budget]));
    return categories.map((category) => {
      const fromDb = byId.get(category.id);
      if (!fromDb) return category;
      return {
        ...category,
        name: fromDb.categoryName || category.name,
        icon: fromDb.categoryIcon || category.icon,
        color: fromDb.categoryColor?.trim() || category.color,
        limit: fromDb.limitAmount,
        spent: fromDb.spent,
      };
    });
  } catch {
    return categories;
  }
}

/** Several screens initialise at boot in parallel: the migration must run once. */
let initializing: Promise<void> | null = null;

export function initializeCategories(): Promise<void> {
  initializing ??= runInitializeCategories().finally(() => {
    initializing = null;
  });
  return initializing;
}

async function runInitializeCategories(): Promise<void> {
  try {
    const version = await AsyncStorage.getItem(VERSION_KEY);
    if (version === MOCK_VERSION) return;

    const initial = await migrateToNineCategories();
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
    await AsyncStorage.setItem(VERSION_KEY, MOCK_VERSION);
  } catch (error) {
    console.warn('[budgetCategories] initializeCategories failed', error);
  }
}

export async function getCategories(): Promise<BudgetCategory[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw != null) {
      // Explicit stored list — including `[]` after clear-all.
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          return parsed.filter(isBudgetCategory);
        }
      } catch {
        return [];
      }
      return [];
    }
    if (isDemoSeedEnabled()) return buildBaselineCategories();
    return [];
  } catch (error) {
    console.warn('[budgetCategories] getCategories failed', error);
    return isDemoSeedEnabled() ? buildBaselineCategories() : [];
  }
}

function applyMonthSnapshot(
  categories: BudgetCategory[],
  snapshot: NonNullable<ReturnType<typeof getMockBudgetSnapshotForMonth>>,
): BudgetCategory[] {
  return categories.map((category) => {
    const entry = snapshot.categories[category.id];
    if (!entry) return category;
    return { ...category, limit: entry.limit, spent: entry.spent };
  });
}

/** Categories with spent totals for the given calendar month (SQLite transactions when available). */
export async function getCategoriesForMonth(monthDate: Date): Promise<BudgetCategory[]> {
  const categories = await getCategories();
  const viewingCurrentMonth = isSameMonth(monthDate, new Date());
  const mockSnapshot = getMockBudgetSnapshotForMonth(monthDate);

  if (mockSnapshot) {
    return applyMonthSnapshot(categories, mockSnapshot);
  }

  try {
    const spentByCategory = await getCategorySpentForMonth(monthDate);
    if (spentByCategory.size === 0 && viewingCurrentMonth) {
      // Release: never show baked mock `spent` from AsyncStorage seed.
      if (!isDemoSeedEnabled()) {
        return categories.map((category) => ({ ...category, spent: 0 }));
      }
      return categories;
    }

    return categories.map((category) => {
      const fromDb = spentByCategory.get(category.id);
      if (fromDb !== undefined) {
        return { ...category, spent: fromDb };
      }
      if (viewingCurrentMonth) {
        return isDemoSeedEnabled() ? category : { ...category, spent: 0 };
      }
      return { ...category, spent: 0 };
    });
  } catch (error) {
    console.warn('[budgetCategories] getCategoriesForMonth failed', error);
    return categories;
  }
}

export async function saveCategories(categories: BudgetCategory[]): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(categories));
  } catch (error) {
    console.warn('[budgetCategories] saveCategories failed', error);
  }
}

export async function addCategory(category: BudgetCategory): Promise<void> {
  try {
    const categories = await readStoredCategories();
    const next = [...categories.filter((entry) => entry.id !== category.id), category];
    await saveCategories(next);
  } catch (error) {
    console.warn('[budgetCategories] addCategory failed', error);
  }
}

/** The nine categories, offered as one-tap suggestions on the Budget tab. `starterLimit` is a
 * typical starting amount, used when the user has no spending history for that category. */
export const BUDGET_STARTER_CATEGORIES: readonly { id: string; name: string; icon: string; starterLimit: number }[] =
  MOCK_CATEGORY_DEFS.map((def) => ({ id: def.id, name: def.name, icon: def.icon, starterLimit: def.limit }));

/** Adds starter categories with their limits in one go (one storage write, so no lost updates).
 * Uses the fixed ids, so transactions already filed under them count right away. */
export async function addStarterBudgetCategories(items: readonly { id: string; limit: number }[]): Promise<void> {
  const defs = items
    .map((item) => ({ item, def: MOCK_CATEGORY_DEFS.find((def) => def.id === item.id) }))
    .filter((entry): entry is { item: { id: string; limit: number }; def: MockCategoryDef } => entry.def != null);
  if (defs.length === 0) return;
  for (const { item, def } of defs) {
    await upsertCategory({ id: def.id, name: def.name, icon: def.icon, color: colorFor(def.id) });
    await upsertCategoryBudget(def.id, item.limit);
  }
  const stored = await readStoredCategories();
  const ids = new Set(defs.map(({ def }) => def.id));
  const now = new Date().toISOString();
  await saveCategories([
    ...stored.filter((entry) => !ids.has(entry.id)),
    ...defs.map(({ item, def }) => ({
      id: def.id,
      name: def.name,
      icon: def.icon,
      color: colorFor(def.id),
      limit: item.limit,
      spent: 0,
      period: 'monthly' as const,
      created_by: 'user' as const,
      createdAt: now,
    })),
  ]);
}

export async function updateCategoryLimit(id: string, limit: number): Promise<void> {
  try {
    const categories = await readStoredCategories();
    const next = categories.map((category) =>
      category.id === id ? { ...category, limit } : category,
    );
    await saveCategories(next);
  } catch (error) {
    console.warn('[budgetCategories] updateCategoryLimit failed', error);
  }
}

export async function updateCategoryName(id: string, name: string): Promise<void> {
  try {
    const categories = await readStoredCategories();
    const next = categories.map((category) =>
      category.id === id ? { ...category, name } : category,
    );
    await saveCategories(next);
  } catch (error) {
    console.warn('[budgetCategories] updateCategoryName failed', error);
  }
}

export async function updateCategorySpent(id: string, spent: number): Promise<void> {
  try {
    const categories = await readStoredCategories();
    const next = categories.map((category) =>
      category.id === id ? { ...category, spent } : category,
    );
    await saveCategories(next);
  } catch (error) {
    console.warn('[budgetCategories] updateCategorySpent failed', error);
  }
}

export async function deleteCategory(id: string): Promise<void> {
  try {
    const categories = await readStoredCategories();
    await saveCategories(categories.filter((category) => category.id !== id));
  } catch (error) {
    console.warn('[budgetCategories] deleteCategory failed', error);
  }
}

/**
 * Removes every budget allocation (AsyncStorage list + SQLite `category_budgets`).
 * Does not delete transactions — same semantics as single-category delete.
 */
export async function clearAllBudgetCategories(): Promise<void> {
  try {
    const [stored, sqliteBudgets] = await Promise.all([
      readStoredCategories(),
      getCategoryBudgets(),
    ]);
    const ids = [
      ...new Set([
        ...stored.map((category) => category.id),
        ...sqliteBudgets.map((budget) => budget.categoryId),
      ]),
    ];
    await saveCategories([]);
    await Promise.all(ids.map((id) => deleteCategoryBudget(id)));
  } catch (error) {
    console.warn('[budgetCategories] clearAllBudgetCategories failed', error);
    throw error;
  }
}

export async function resetMonthlySpent(): Promise<void> {
  try {
    const categories = await readStoredCategories();
    await saveCategories(categories.map((category) => ({ ...category, spent: 0 })));
  } catch (error) {
    console.warn('[budgetCategories] resetMonthlySpent failed', error);
  }
}

/** Keeps AsyncStorage spent/limit aligned with SQLite transaction totals. */
export async function syncSpentFromDatabase(): Promise<void> {
  try {
    const categories = await readStoredCategories();
    if (categories.length === 0) return;

    const sqliteBudgets = await getCategoryBudgets();
    const byId = new Map(sqliteBudgets.map((budget) => [budget.categoryId, budget]));
    let changed = false;

    const next = categories.map((category) => {
      const fromDb = byId.get(category.id);
      if (!fromDb) return category;
      if (fromDb.spent === category.spent && fromDb.limitAmount === category.limit) {
        return category;
      }
      changed = true;
      return {
        ...category,
        spent: fromDb.spent,
        limit: fromDb.limitAmount,
        name: fromDb.categoryName || category.name,
        icon: fromDb.categoryIcon || category.icon,
        color: fromDb.categoryColor?.trim() || category.color,
      };
    });

    if (changed) {
      await saveCategories(next);
    }
  } catch (error) {
    console.warn('[budgetCategories] syncSpentFromDatabase failed', error);
  }
}

export function mapBudgetCategoryToCategory(budgetCategory: BudgetCategory): Category {
  return {
    id: budgetCategory.id,
    name: budgetCategory.name,
    icon: budgetCategory.icon,
    color: budgetCategory.color,
  };
}

/** Budget page categories (AsyncStorage), shaped for pickers and inference. */
export async function loadBudgetCategoriesForPicker(monthDate = new Date()): Promise<Category[]> {
  await initializeCategories();
  const budgets = await getCategoriesForMonth(monthDate);
  return budgets.map(mapBudgetCategoryToCategory);
}

/**
 * Same as {@link loadBudgetCategoriesForPicker}, plus Revenus for income recurring forms.
 * Never includes inactive Budgets taxonomy presets.
 */
export async function loadRecurringPickerCategories(monthDate = new Date()): Promise<Category[]> {
  const budgets = await loadBudgetCategoriesForPicker(monthDate);
  if (budgets.some((c) => c.id === INCOME_CATEGORY.id || c.name === INCOME_CATEGORY.name)) {
    return budgets;
  }
  return [...budgets, INCOME_CATEGORY];
}

/** Keep a currently selected category visible even if it was removed from Budgets. */
export function ensureCategoryInPickerList(
  categories: Category[],
  ensure?: Pick<Category, 'id' | 'name' | 'icon' | 'color'> | null,
): Category[] {
  if (!ensure?.id || !ensure.name?.trim()) return categories;
  if (categories.some((c) => c.id === ensure.id)) return categories;
  return [
    {
      id: ensure.id,
      name: ensure.name,
      icon: ensure.icon || 'pricetag-outline',
      color: ensure.color || '#64748B',
    },
    ...categories,
  ];
}
