/**
 * Budget tab: the nine categories the user doesn't have yet, each with a suggested monthly amount
 * (their 3-month average when there is spending, else a typical starting amount). One tap on the
 * pill adds it with that amount; « Tout ajouter » adds them all; tapping the row opens the form
 * prefilled, to change the amount first.
 */
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BudgetCategoryIcon } from '@/components/budget/BudgetCategoryIcon';
import { ListCard, ListRow, PillButton, SectionLabel } from '@/components/kit';
import { suggestMonthlyLimit } from '@/lib/budgetLimitSuggestion';
import { BUDGET_STARTER_CATEGORIES, addStarterBudgetCategories } from '@/lib/budgetCategories';
import { MAX_BUDGET_CATEGORIES } from '@/lib/budgetCategoryModel';
import { getTransactions } from '@/lib/db';
import { dataEvents } from '@/lib/events';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import { successHaptic } from '@/lib/haptics';
import type { Transaction } from '@/types';

export type BudgetStarterSuggestion = { id: string; name: string; icon: string; limit: number; fromHistory: boolean };

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export function BudgetSuggestions({
  existing,
  title = 'Suggestions',
  onOpen,
}: {
  existing: readonly { id: string; name: string }[];
  title?: string;
  /** Row tap: open the form prefilled with this suggestion. */
  onOpen: (suggestion: BudgetStarterSuggestion) => void;
}) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getTransactions().then(setTransactions).catch(() => setTransactions([]));
  }, [existing]);

  const suggestions = useMemo((): BudgetStarterSuggestion[] => {
    const names = new Set(existing.map((category) => normalize(category.name)));
    const ids = new Set(existing.map((category) => category.id));
    return BUDGET_STARTER_CATEGORIES.filter((def) => !ids.has(def.id) && !names.has(normalize(def.name))).map((def) => {
      const average = suggestMonthlyLimit(transactions, def.name, new Date(), def.id);
      return { id: def.id, name: def.name, icon: def.icon, limit: average ?? def.starterLimit, fromHistory: average != null };
    });
  }, [existing, transactions]);

  const room = Math.max(0, MAX_BUDGET_CATEGORIES - existing.length);
  if (suggestions.length === 0 || room === 0) return null;

  const add = async (items: readonly BudgetStarterSuggestion[]) => {
    if (busy || items.length === 0) return;
    setBusy(true);
    try {
      await addStarterBudgetCategories(items.slice(0, room).map((item) => ({ id: item.id, limit: item.limit })));
      successHaptic();
      dataEvents.emit();
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.section}>
      <SectionLabel
        title={title}
        actionLabel={suggestions.length > 1 ? 'Tout ajouter' : undefined}
        onAction={suggestions.length > 1 ? () => void add(suggestions) : undefined}
      />
      <ListCard nested>
        {suggestions.map((suggestion, index) => (
          <ListRow
            key={suggestion.id}
            leading={<BudgetCategoryIcon icon={suggestion.icon} name={suggestion.name} id={suggestion.id} wellSize={40} glyphSize={18} />}
            title={suggestion.name}
            subtitle={suggestion.fromHistory ? 'Ta moyenne des 3 derniers mois' : 'Montant de départ suggéré'}
            trailing={
              <PillButton
                label={formatDisplayMoneyAbsolute(suggestion.limit)}
                icon="add"
                accessibilityLabel={`Ajouter ${suggestion.name} à ${formatDisplayMoneyAbsolute(suggestion.limit)} par mois`}
                onPress={() => void add([suggestion])}
              />
            }
            isLast={index === suggestions.length - 1}
            onPress={() => onOpen(suggestion)}
            accessibilityLabel={`${suggestion.name}, modifier le montant avant d’ajouter`}
          />
        ))}
      </ListCard>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
});
