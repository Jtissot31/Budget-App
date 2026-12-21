/**
 * Objectifs — the hub the Wallet goals card opens: saved overall, what goes in each month,
 * the next goal to be reached, then every goal (closest to done first) and the ones reached.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddWideCard, GoalWideCard, GoalsOverview } from '@/components/dashboard/HomeUpcoming';
import {
  FixedScreenHeader,
  fixedHeaderScreenStyle,
  fixedHeaderScrollStyle,
} from '@/components/FixedScreenHeader';
import { IconWell, ListCard, ListRow, Reveal, SECTION_GAP, SectionLabel } from '@/components/kit';
import { PageTransition } from '@/components/PageTransition';
import {
  createNewGoalForm,
  SavingsGoalFormModal,
  saveSavingsGoalForm,
  type GoalForm,
} from '@/components/SavingsGoalsForm';
import { UserPickedIconWell } from '@/components/UserPickedIconWell';
import { PAGE_PADDING_HORIZONTAL, spacing } from '@/constants/theme';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import { getCategoryBudgets, getDashboard, getRecurringPayments, getSavingsGoals } from '@/lib/db';
import { dataEvents } from '@/lib/events';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import { isFormSaveSuccess, type FormFeedback } from '@/lib/formFeedback';
import { resolveSavingsGoalDisplayIcon } from '@/lib/getAutomaticGoalIcon';
import { useAppTheme } from '@/lib/themeContext';
import type { CategoryBudget, DashboardSummary, RecurringPayment, SavingsGoal } from '@/types';

const WEEKS_PER_MONTH = 52 / 12;

function progressOf(goal: SavingsGoal): number {
  return goal.targetAmount > 0 ? goal.currentAmount / goal.targetAmount : 0;
}

function isReached(goal: SavingsGoal): boolean {
  return goal.targetAmount > 0 && goal.currentAmount >= goal.targetAmount;
}

function monthsLabel(months: number): string {
  if (months <= 1) return 'moins d’un mois';
  if (months < 12) return `${months} mois`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const yearsText = `${years} an${years > 1 ? 's' : ''}`;
  return rest > 0 ? `${yearsText} et ${rest} mois` : yearsText;
}

export default function SavingsGoalsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isLight } = useAppTheme();
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [categoryBudgets, setCategoryBudgets] = useState<CategoryBudget[]>([]);
  const [recurringPayments, setRecurringPayments] = useState<RecurringPayment[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [form, setForm] = useState<GoalForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<FormFeedback | null>(null);

  const load = useCallback(async () => {
    const [nextGoals, nextDashboard, nextBudgets, nextPayments] = await Promise.all([
      getSavingsGoals(),
      getDashboard(),
      getCategoryBudgets(),
      getRecurringPayments(),
    ]);
    setGoals(nextGoals);
    setDashboard(nextDashboard);
    setCategoryBudgets(nextBudgets);
    setRecurringPayments(nextPayments);
  }, []);

  useEffect(() => {
    void load();
    return dataEvents.subscribe(() => void load());
  }, [load]);
  useRefreshOnFocus(load);

  const active = useMemo(
    () => goals.filter((goal) => !isReached(goal)).sort((a, b) => progressOf(b) - progressOf(a)),
    [goals],
  );
  const reached = useMemo(() => goals.filter(isReached), [goals]);

  const totals = useMemo(
    () => ({
      saved: goals.reduce((sum, goal) => sum + Math.min(goal.currentAmount, goal.targetAmount), 0),
      target: goals.reduce((sum, goal) => sum + goal.targetAmount, 0),
      count: goals.length,
      reached: reached.length,
    }),
    [goals, reached.length],
  );

  const monthly = useMemo(
    () => active.reduce((sum, goal) => sum + Math.max(0, goal.weeklyContribution ?? 0) * WEEKS_PER_MONTH, 0),
    [active],
  );

  // The next win: the goal reached first at its current pace, else the closest one.
  const nextWin = useMemo(() => {
    let best: { goal: SavingsGoal; months: number | null } | null = null;
    for (const goal of active) {
      const left = Math.max(0, goal.targetAmount - goal.currentAmount);
      const perMonth = Math.max(0, goal.weeklyContribution ?? 0) * WEEKS_PER_MONTH;
      const months = perMonth > 0 ? Math.ceil(left / perMonth) : null;
      if (!best) {
        best = { goal, months };
        continue;
      }
      if (months != null && (best.months == null || months < best.months)) best = { goal, months };
    }
    return best;
  }, [active]);

  const openGoal = (goal: SavingsGoal) => router.push({ pathname: '/goal-detail', params: { goalId: goal.id } });

  const openForm = () => {
    setFeedback(null);
    setForm(createNewGoalForm());
  };

  const closeForm = () => {
    setForm(null);
    setFeedback(null);
  };

  const save = async () => {
    if (!form) return;
    setSaving(true);
    setFeedback(null);
    try {
      const result = await saveSavingsGoalForm(form, isLight);
      if (isFormSaveSuccess(result)) {
        closeForm();
        await load();
        return;
      }
      setFeedback(result);
    } finally {
      setSaving(false);
    }
  };

  const renderGoal = (goal: SavingsGoal) => (
    <GoalWideCard
      key={goal.id}
      name={goal.name}
      icon={<UserPickedIconWell icon={resolveSavingsGoalDisplayIcon(goal)} size={32} />}
      saved={goal.currentAmount ?? 0}
      target={goal.targetAmount ?? 0}
      onPress={() => openGoal(goal)}
    />
  );

  const nextWinLeft = nextWin ? Math.max(0, nextWin.goal.targetAmount - nextWin.goal.currentAmount) : 0;

  return (
    <PageTransition>
      <View style={[fixedHeaderScreenStyle, styles.screen, { backgroundColor: colors.background }]}>
        <FixedScreenHeader title="Objectifs" onBack={() => router.back()} />
        <ScrollView
          style={fixedHeaderScrollStyle}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom + spacing.xl, 56) }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
              tintColor={colors.textMuted}
            />
          }
        >
          {goals.length > 0 ? (
            <Reveal index={0} style={styles.section}>
              <GoalsOverview {...totals} />
            </Reveal>
          ) : null}

          {active.length > 0 && (monthly > 0 || nextWin) ? (
            <Reveal index={1} style={styles.section}>
              <SectionLabel title="Épargne" />
              <ListCard nested>
                {monthly > 0 ? (
                  <ListRow
                    leading={<IconWell icon="calendar-outline" />}
                    title="Mis de côté par mois"
                    subtitle={`${active.length} objectif${active.length > 1 ? 's' : ''} en cours`}
                    value={formatDisplayMoneyAbsolute(monthly)}
                    isLast={!nextWin}
                  />
                ) : null}
                {nextWin ? (
                  <ListRow
                    leading={<IconWell icon="trophy-outline" color={colors.accentGreen} />}
                    title={nextWin.goal.name}
                    subtitle={
                      nextWin.months != null
                        ? `Prochain atteint · dans environ ${monthsLabel(nextWin.months)}`
                        : 'Le plus proche d’être atteint'
                    }
                    value={formatDisplayMoneyAbsolute(nextWinLeft)}
                    valueSub="restant"
                    isLast
                    onPress={() => openGoal(nextWin.goal)}
                  />
                ) : null}
              </ListCard>
            </Reveal>
          ) : null}

          <Reveal index={2} style={styles.section}>
            <SectionLabel title="En cours" />
            <View style={styles.list}>
              {active.map(renderGoal)}
              <AddWideCard label={goals.length === 0 ? 'Créer un objectif' : 'Ajouter un objectif'} onPress={openForm} />
            </View>
          </Reveal>

          {reached.length > 0 ? (
            <Reveal index={3} style={styles.section}>
              <SectionLabel title="Atteints" />
              <View style={styles.list}>{reached.map(renderGoal)}</View>
            </Reveal>
          ) : null}
        </ScrollView>

        <SavingsGoalFormModal
          form={form}
          setForm={setForm}
          goals={goals}
          dashboard={dashboard}
          categoryBudgets={categoryBudgets}
          recurringPayments={recurringPayments}
          saving={saving}
          onDismiss={closeForm}
          onSave={() => void save()}
          feedback={feedback}
        />
      </View>
    </PageTransition>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: PAGE_PADDING_HORIZONTAL, paddingTop: spacing.md },
  section: { marginBottom: SECTION_GAP },
  list: { gap: spacing.md },
});
