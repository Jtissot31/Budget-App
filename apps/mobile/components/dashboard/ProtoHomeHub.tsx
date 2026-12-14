/**
 * Accueil — vue d'ensemble en un coup d'œil, au style de l'historique des transactions.
 *
 * 1. Patrimoine net (+ revenus / dépenses / épargne du mois)
 * 2. Budget du mois (une ligne, barre de progression)
 * 3. Prochain paiement (vedette + carrousel)
 * 4. Où va ton argent — top catégories du mois
 * 5. Objectifs d'épargne
 *
 * Les comptes vivent dans Portefeuille (pas de doublon ici).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  EmptyRow,
  GoalTile,
  HeaderIconButton,
  ListCard,
  ListRow,
  PageHeader,
  Reveal,
  RingGauge,
  SECTION_GAP,
  SectionLabel,
} from '@/components/kit';
import { GoalWideCard, GoalsOverview, NetWorthOverview, NextPayments, SpendingSnapshot } from '@/components/dashboard/HomeUpcoming';
import { CopilotWidget } from '@/components/copilot/CopilotCard';
import { SetupProgressCard, type SetupStep } from '@/components/dashboard/SetupProgressCard';
import { PageTransition } from '@/components/PageTransition';
import {
  createNewGoalForm,
  SavingsGoalFormModal,
  saveSavingsGoalForm,
  type GoalForm,
} from '@/components/SavingsGoalsForm';
import { UserPickedIconWell } from '@/components/UserPickedIconWell';
import { FLOATING_NAV_CONTENT_PADDING, PAGE_PADDING_HORIZONTAL, spacing, typographyKit } from '@/constants/theme';
import { useAlertCenter, useAlertCenterSources } from '@/hooks/useAlertCenter';
import { useRefreshOnFocus, useScrollToTopOnTabSwitch } from '@/hooks/useRefreshOnFocus';
import { getCategoriesForMonth, initializeCategories } from '@/lib/budgetCategories';
import { mapBudgetCategoriesToUi, type BudgetCategoryUiModel } from '@/lib/budgetCategoryModel';
import { startOfMonth } from '@/lib/budgetMonth';
import { BUDGET_NEAR } from '@/lib/budgetTone';
import { buildNetWorthDailySeries } from '@/lib/buildNetWorthTrendSeries';
import {
  getCategoryBudgets,
  getDashboard,
  getRecurringPayments,
  getSavingsGoals,
  getSimulatedAccounts,
  getTransactionsSince,
} from '@/lib/db';
import { dataEvents } from '@/lib/events';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import { formatNumberDisplay } from '@/lib/formatNumber';
import type { FormFeedback } from '@/lib/formFeedback';
import { isFormSaveSuccess } from '@/lib/formFeedback';
import { tapHaptic } from '@/lib/haptics';
import { ensureDbReady } from '@/lib/init';
import { buildRecurringBillsByDate } from '@/lib/protoAgendaBills';
import { buildGoalProgressions } from '@/lib/savingsGamification';
import { syncWithServer } from '@/lib/sync';
import { useAppTheme } from '@/lib/themeContext';
import { getUserDisplayName } from '@/lib/userDisplay';
import { BUDGET_SCREEN_CACHE_KEY, readScreenCache, refreshScreenCache, writeScreenCache } from '@/lib/screenCache';
import type {
  AgendaBill,
  CategoryBudget,
  DashboardSummary,
  RecurringPayment,
  SavingsGoal,
  SimulatedAccount,
  Transaction,
} from '@/types';

const TREND_DAY_COUNT = 30;
const UPCOMING_WINDOW_DAYS = 45;
/** Home shows only the next few payments — the full list lives in Agenda. */
const UPCOMING_SHOWN = 4;

function timeOfDayGreeting(now: Date): string {
  const hour = now.getHours();
  if (hour < 12) return 'Bonjour';
  if (hour < 18) return 'Bon après-midi';
  return 'Bonsoir';
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

function trendSinceIso(dayCount: number): string {
  const since = new Date();
  since.setDate(since.getDate() - (dayCount + 1));
  since.setHours(0, 0, 0, 0);
  return since.toISOString();
}

function signedMoney(value: number): string {
  return `${value < 0 ? "−" : ""}${formatDisplayMoneyAbsolute(Math.abs(value))}`;
}

function formatSignedPct(pct: number): string {
  const sign = pct > 0 ? '+' : pct < 0 ? '−' : '';
  const body = formatNumberDisplay(Math.abs(pct), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return `${sign}${body} %`;
}

/** One upcoming money-out occurrence per recurring payment, soonest first. */
function upcomingPaymentRows(
  payments: readonly RecurringPayment[],
  now: Date,
): { dateKey: string; bill: AgendaBill }[] {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + UPCOMING_WINDOW_DAYS);
  const byDate = buildRecurringBillsByDate(payments, start, end);
  const rows: { dateKey: string; bill: AgendaBill }[] = [];
  const seen = new Set<string>();
  for (const dateKey of Object.keys(byDate).sort()) {
    for (const bill of byDate[dateKey] ?? []) {
      if ((bill.kind ?? 'payment') === 'income') continue;
      const id = bill.sourceId ?? `${bill.name}:${bill.account}:${bill.amount}`;
      if (seen.has(id)) continue;
      seen.add(id);
      rows.push({ dateKey, bill });
    }
  }
  return rows;
}

type HomeSnapshot = {
  displayName: string;
  accounts: SimulatedAccount[];
  goals: SavingsGoal[];
  dashboard: DashboardSummary | null;
  categoryBudgets: CategoryBudget[];
  recurringPayments: RecurringPayment[];
  trendTransactions: Transaction[];
  budgetCategories: BudgetCategoryUiModel[];
};

const HOME_CACHE_KEY = 'home';

async function fetchHomeSnapshot(): Promise<HomeSnapshot> {
  await ensureDbReady();
  await initializeCategories();
  const [name, accounts, goals, dashboard, categoryBudgets, recurringPayments, trendTransactions, monthCats] =
    await Promise.all([
      getUserDisplayName(),
      getSimulatedAccounts(),
      getSavingsGoals(),
      getDashboard(),
      getCategoryBudgets(),
      getRecurringPayments(),
      getTransactionsSince(trendSinceIso(TREND_DAY_COUNT)),
      // Same source as the Budget tab so both screens show identical numbers.
      getCategoriesForMonth(startOfMonth(new Date())),
    ]);
  const budgetCategories = mapBudgetCategoriesToUi(monthCats);
  // Seeds the Budget tab so its first open paints immediately, like Accueil.
  writeScreenCache(BUDGET_SCREEN_CACHE_KEY, budgetCategories);
  return {
    displayName: name,
    accounts,
    goals,
    dashboard,
    categoryBudgets,
    recurringPayments,
    trendTransactions,
    budgetCategories,
  };
}

/** Boot preload — Accueil then opens with real data instead of an empty first frame. */
export function preloadHomeData(): Promise<unknown> {
  return refreshScreenCache(HOME_CACHE_KEY, fetchHomeSnapshot);
}

export function ProtoHomeHub() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isLight } = useAppTheme();
  const greeting = timeOfDayGreeting(new Date());
  // Start from the last snapshot (preloaded at boot) so the first frame is already right.
  const [cached] = useState(() => readScreenCache<HomeSnapshot>(HOME_CACHE_KEY));

  const [displayName, setDisplayName] = useState(cached?.displayName ?? '');
  const [accounts, setAccounts] = useState<SimulatedAccount[]>(cached?.accounts ?? []);
  const [goals, setGoals] = useState<SavingsGoal[]>(cached?.goals ?? []);
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(cached?.dashboard ?? null);
  const [categoryBudgets, setCategoryBudgets] = useState<CategoryBudget[]>(cached?.categoryBudgets ?? []);
  const [recurringPayments, setRecurringPayments] = useState<RecurringPayment[]>(cached?.recurringPayments ?? []);
  const [trendTransactions, setTrendTransactions] = useState<Transaction[]>(cached?.trendTransactions ?? []);
  const [refreshing, setRefreshing] = useState(false);
  /** False until real data exists — the wins card waits so it never flashes an empty state. */
  const [hasLoaded, setHasLoaded] = useState(cached != null);
  /** True after a real load (not the boot snapshot): the setup card waits for it so it never flashes. */
  const [freshLoaded, setFreshLoaded] = useState(false);

  const [goalForm, setGoalForm] = useState<GoalForm | null>(null);
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalFormFeedback, setGoalFormFeedback] = useState<FormFeedback | null>(null);

  const [budgetCategories, setBudgetCategories] = useState<BudgetCategoryUiModel[]>(cached?.budgetCategories ?? []);

  const load = useCallback(async () => {
    const snapshot = await refreshScreenCache(HOME_CACHE_KEY, fetchHomeSnapshot);
    writeScreenCache(HOME_CACHE_KEY, snapshot);
    setDisplayName(snapshot.displayName);
    setAccounts(snapshot.accounts);
    setGoals(snapshot.goals);
    setDashboard(snapshot.dashboard);
    setCategoryBudgets(snapshot.categoryBudgets);
    setBudgetCategories(snapshot.budgetCategories);
    setRecurringPayments(snapshot.recurringPayments);
    setTrendTransactions(snapshot.trendTransactions);
    setHasLoaded(true);
    setFreshLoaded(true);
  }, []);

  useEffect(() => {
    void load();
    return dataEvents.subscribe(() => {
      void load();
    });
  }, [load]);

  useRefreshOnFocus(load, { minIntervalMs: 5_000 });
  const pageScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  useScrollToTopOnTabSwitch(
    '/',
    useCallback(() => pageScrollRef.current?.scrollTo({ y: 0, animated: false }), []),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await syncWithServer().catch(() => undefined);
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  const visibleAccounts = useMemo(
    () => accounts.filter((account) => !account.hidden),
    [accounts],
  );

  const totalNetWorth = useMemo(
    () => visibleAccounts.reduce((sum, account) => sum + account.balance, 0),
    [visibleAccounts],
  );

  const netWorthSeries = useMemo(() => {
    if (visibleAccounts.length === 0) return [] as number[];
    return buildNetWorthDailySeries(
      'accounts_only',
      totalNetWorth,
      visibleAccounts,
      0,
      trendTransactions,
      new Date(),
      TREND_DAY_COUNT,
    ).map((point) => point.value);
  }, [totalNetWorth, trendTransactions, visibleAccounts]);

  const netWorthPct = useMemo(() => {
    if (netWorthSeries.length < 2) return null;
    const first = netWorthSeries[0] ?? 0;
    const last = netWorthSeries[netWorthSeries.length - 1] ?? 0;
    if (first === 0 || Math.abs(last - first) < 0.01) return null;
    const pct = ((last - first) / Math.abs(first)) * 100;
    return Number.isFinite(pct) ? pct : null;
  }, [netWorthSeries]);

  const monthlyIncome = dashboard?.monthlyIncome ?? 0;
  const monthlyExpenses = dashboard?.monthlyExpenses ?? 0;
  const savingsRate =
    monthlyIncome > 0 ? Math.round(((monthlyIncome - monthlyExpenses) / monthlyIncome) * 100) : null;

  const budget = useMemo(() => {
    const limit = budgetCategories.reduce((sum, b) => sum + Math.max(0, b.limit), 0);
    const spent = budgetCategories.reduce((sum, b) => sum + Math.max(0, b.spent), 0);
    const over = budgetCategories.filter((b) => b.limit > 0 && b.spent > b.limit).length;
    return { limit, spent, remaining: limit - spent, over };
  }, [budgetCategories]);

  const goalProgressions = useMemo(
    () => buildGoalProgressions(goals).filter((goal) => !goal.completed),
    [goals],
  );

  /** The two goals closest to the finish line — the full list lives in Wallet. */
  const homeGoals = useMemo(
    () =>
      [...goalProgressions]
        .sort((a, b) => b.currentAmount / (b.targetAmount || 1) - a.currentAmount / (a.targetAmount || 1))
        .slice(0, 2),
    [goalProgressions],
  );

  const upcoming = useMemo(
    () => upcomingPaymentRows(recurringPayments, new Date()).slice(0, UPCOMING_SHOWN),
    [recurringPayments],
  );

  /** Missing amount per upcoming row, if the paying account can't cover it (earlier bills on the same account count first). */
  const shortfalls = useMemo(() => {
    const accountIdByPayment = new Map(recurringPayments.map((p) => [p.id, p.accountId]));
    const accountById = new Map(accounts.map((a) => [a.id, a]));
    const spentByAccount = new Map<string, number>();
    const result = new Map<string, number>();
    for (const row of upcoming) {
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
      const alreadyDue = spentByAccount.get(account.id) ?? 0;
      const needed = alreadyDue + row.bill.amount;
      spentByAccount.set(account.id, needed);
      if (needed > available) {
        result.set(`${row.bill.sourceId}:${row.dateKey}`, Math.min(row.bill.amount, needed - Math.max(0, available)));
      }
    }
    return result;
  }, [accounts, recurringPayments, upcoming]);
  const goalTotals = useMemo(() => {
    const all = buildGoalProgressions(goals);
    return {
      saved: all.reduce((sum, goal) => sum + Math.min(goal.currentAmount, goal.targetAmount), 0),
      target: all.reduce((sum, goal) => sum + goal.targetAmount, 0),
      count: all.length,
      reached: all.filter((goal) => goal.completed).length,
    };
  }, [goals]);

  const alertSources = useAlertCenterSources();
  const { unreadCount: unreadAlerts } = useAlertCenter({
    recurringPayments: alertSources.recurringPayments,
    simulatedAccounts: alertSources.simulatedAccounts,
    incomeTransactions: alertSources.incomeTransactions,
    enabled: alertSources.ready,
  });

  const name = firstName(displayName);

  const go = useCallback(
    (href: Parameters<typeof router.push>[0]) => {
      tapHaptic();
      router.push(href);
    },
    [router],
  );

  const setupSteps = useMemo<SetupStep[]>(
    () => [
      { key: 'app', label: 'Budget-OX installé', hint: 'C’est fait', icon: 'checkmark', done: true },
      {
        key: 'account',
        label: 'Ajoute ton compte',
        hint: 'Chèque, épargne ou carte',
        icon: 'wallet-outline',
        done: accounts.length > 0,
        onPress: () => router.navigate('/accounts'),
      },
      {
        key: 'budget',
        label: 'Crée ton budget',
        hint: 'Une limite par catégorie',
        icon: 'pie-chart-outline',
        done: budgetCategories.some((category) => category.limit > 0),
        onPress: () => router.navigate('/budgets'),
      },
      {
        key: 'bill',
        label: 'Ajoute une facture récurrente',
        hint: 'Loyer, cellulaire, abonnement…',
        icon: 'calendar-outline',
        done: recurringPayments.length > 0,
        onPress: () => router.navigate('/goals'),
      },
      {
        key: 'goal',
        label: 'Choisis ton premier objectif',
        hint: 'Fonds d’urgence, voyage…',
        icon: 'flag-outline',
        done: goals.length > 0,
        onPress: () => openNewGoalForm(),
      },
      {
        key: 'expense',
        label: 'Note ta première dépense',
        hint: 'Quelques secondes',
        icon: 'add',
        done: trendTransactions.length > 0,
        onPress: () => router.push({ pathname: '/add-transaction', params: { type: 'expense' } }),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [accounts.length, budgetCategories, goals.length, recurringPayments.length, router, trendTransactions.length],
  );

  const openNewGoalForm = useCallback(() => {
    setGoalFormFeedback(null);
    setGoalForm(createNewGoalForm());
  }, []);

  const closeGoalForm = useCallback(() => {
    setGoalForm(null);
    setGoalFormFeedback(null);
  }, []);

  const saveGoal = useCallback(async () => {
    if (!goalForm) return;
    setSavingGoal(true);
    setGoalFormFeedback(null);
    try {
      const result = await saveSavingsGoalForm(goalForm, isLight);
      if (isFormSaveSuccess(result)) {
        closeGoalForm();
        dataEvents.emit();
        await load();
        return;
      }
      setGoalFormFeedback(result);
    } finally {
      setSavingGoal(false);
    }
  }, [closeGoalForm, goalForm, isLight, load]);

  // Accueil is encouraging, not alarming: dips are shown in neutral grey, never red.
  const budgetRatio = budget.limit > 0 ? budget.spent / budget.limit : 0;
  const budgetPct = Math.round(budgetRatio * 100);
  const budgetColor = budgetPct <= 102 ? colors.accentGreen : '#F59E0B';

  // Says « utilisé » so the ring's percentage can't be read as « remaining » — kept short for phones.
  const budgetSubtitle =
    budget.over > 0
      ? `${budgetPct} % utilisé · ${budget.over} à revoir`
      : `${formatDisplayMoneyAbsolute(budget.spent)} sur ${formatDisplayMoneyAbsolute(budget.limit)} utilisés`;

  return (
    <PageTransition>
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        <ScrollView
          ref={pageScrollRef}
          style={styles.screen}
          contentContainerStyle={{
            paddingBottom: insets.bottom + FLOATING_NAV_CONTENT_PADDING + spacing.lg,
            paddingHorizontal: PAGE_PADDING_HORIZONTAL,
          }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
          }
        >
          <PageHeader
            topInset={insets.top}
            title="Accueil"
            subtitle={name ? `${greeting}, ${name}` : greeting}
            subtitleLarge
            trailing={
              <>
                <View>
                  <HeaderIconButton
                    icon="notifications-outline"
                    accessibilityLabel={
                      unreadAlerts > 0 ? `Ouvrir les messages, ${unreadAlerts} non lus` : 'Ouvrir les messages'
                    }
                    onPress={() => go('/alert-center')}
                  />
                  {unreadAlerts > 0 ? (
                    <View
                      pointerEvents="none"
                      style={[styles.bellBadge, { backgroundColor: colors.text, borderColor: colors.background }]}
                    >
                      <Text style={[styles.bellBadgeText, { color: colors.background }]}>{unreadAlerts > 9 ? '9+' : unreadAlerts}</Text>
                    </View>
                  ) : null}
                </View>
                <HeaderIconButton
                  icon="settings-outline"
                  accessibilityLabel="Ouvrir les réglages"
                  onPress={() => go('/settings')}
                />
              </>
            }
          />

          {/* Cold start: nothing but the title until real data is ready, then every section
              appears at once — no empty values, no late pop-in. Later visits use the cache. */}
          {hasLoaded ? (
            <>
            <Reveal index={0} style={styles.section}>
              {/* Same card, type and hierarchy as the Comptes « Valeur nette » card. */}
              <NetWorthOverview
                label="Patrimoine net"
                amount={signedMoney(Math.round(totalNetWorth))}
                trend={netWorthPct != null ? `${formatSignedPct(netWorthPct)} · 30 j` : null}
                trendUp={(netWorthPct ?? 0) >= 0}
                series={netWorthSeries}
                stats={[
                  {
                    label: 'Revenus',
                    value: `${monthlyIncome > 0 ? '+' : ''}${formatDisplayMoneyAbsolute(Math.round(monthlyIncome))}`,
                    dot: colors.accentGreen,
                  },
                  {
                    label: 'Dépenses',
                    value: `${monthlyExpenses > 0 ? '−' : ''}${formatDisplayMoneyAbsolute(Math.round(monthlyExpenses))}`,
                    dot: BUDGET_NEAR,
                  },
                  {
                    label: 'Épargne',
                    value:
                      savingsRate == null
                        ? '—'
                        : `${savingsRate < 0 ? '−' : ''}${formatNumberDisplay(Math.abs(savingsRate))} %`,
                    dot: '#3B82F6',
                    valueColor: savingsRate == null ? colors.textMuted : undefined,
                  },
                ]}
                onPress={() => router.navigate('/accounts')}
                accessibilityLabel="Patrimoine net, ouvrir le portefeuille"
              />
            </Reveal>

            {freshLoaded && setupSteps.some((step) => !step.done) ? (
              <Reveal index={1} style={styles.section}>
                <SetupProgressCard steps={setupSteps} />
              </Reveal>
            ) : null}

            <Reveal index={1} style={styles.section}>
              <CopilotWidget gentle />
            </Reveal>

            <Reveal index={2} style={styles.section}>
              <SectionLabel title="Budget du mois" actionLabel="Détails" onAction={() => router.navigate('/budgets')} />
              <ListCard>
                {budget.limit > 0 ? (
                  <ListRow
                    leading={
                      <RingGauge progress={budgetRatio} color={budgetColor} size={48} stroke={4}>
                        <Text style={[styles.ringText, { color: colors.text }]}>
                          {`${Math.min(999, Math.round(budgetRatio * 100))}%`}
                        </Text>
                      </RingGauge>
                    }
                    title={
                      budget.remaining < 0
                        ? `${formatDisplayMoneyAbsolute(-budget.remaining)} au-delà du plan`
                        : `${signedMoney(budget.remaining)} restants`
                    }
                    subtitle={budgetSubtitle}
                    isLast
                    chevron
                    onPress={() => router.navigate('/budgets')}
                  />
                ) : (
                  <EmptyRow
                    label="Aucun budget défini"
                    actionLabel="Créer"
                    onAction={() => router.navigate('/budgets')}
                  />
                )}
              </ListCard>
            </Reveal>

            <Reveal index={3} style={styles.section}>
              <SectionLabel title="Prochain paiement" actionLabel="Agenda" onAction={() => router.navigate('/goals')} />
              {upcoming.length === 0 ? (
                <ListCard>
                  <EmptyRow label="Rien à payer d’ici 45 jours" />
                </ListCard>
              ) : (
                <NextPayments
                  rows={upcoming}
                  shortfallFor={(row) => shortfalls.get(`${row.bill.sourceId}:${row.dateKey}`) ?? 0}
                  onOpen={(row) =>
                    row?.bill.sourceId
                      ? router.push({ pathname: '/payment-detail', params: { id: row.bill.sourceId, date: row.dateKey } })
                      : router.navigate('/goals')
                  }
                />
              )}
            </Reveal>

            {budget.spent > 0 ? (
              <Reveal index={4} style={styles.section}>
                <SectionLabel
                  title="Où va ton argent"
                  actionLabel="Analyse"
                  onAction={() => go('/transactions-insights')}
                />
                <SpendingSnapshot
                  categories={budgetCategories}
                  onOpenCategory={(id) => router.push({ pathname: '/budget-category', params: { id } })}
                />
              </Reveal>
            ) : null}

            <Reveal index={5} style={styles.section}>
              <SectionLabel
                title="Objectifs"
                actionLabel={goalProgressions.length > 0 ? 'Tout voir' : 'Nouveau'}
                onAction={goalProgressions.length > 0 ? () => router.navigate('/accounts') : openNewGoalForm}
              />
              {goalTotals.count > 1 ? (
                <View style={styles.goalSummary}>
                  <GoalsOverview {...goalTotals} />
                </View>
              ) : null}
              {goalProgressions.length === 0 ? (
                <ListCard>
                  <EmptyRow label="Aucun objectif en cours" actionLabel="Créer" onAction={openNewGoalForm} />
                </ListCard>
              ) : homeGoals.length === 1 && homeGoals[0] ? (
                <GoalWideCard
                  name={homeGoals[0].name}
                  icon={<UserPickedIconWell icon={homeGoals[0].icon} size={32} />}
                  saved={homeGoals[0].currentAmount}
                  target={homeGoals[0].targetAmount}
                  onPress={() => go({ pathname: '/goal-detail', params: { goalId: homeGoals[0]!.goalId } })}
                />
              ) : (
                // Inset grouped list, like Portefeuille.
                <ListCard>
                  {homeGoals.map((goal, index) => (
                    <GoalWideCard
                      key={goal.goalId}
                      grouped
                      isLast={index === homeGoals.length - 1}
                      name={goal.name}
                      icon={<UserPickedIconWell icon={goal.icon} size={32} />}
                      saved={goal.currentAmount}
                      target={goal.targetAmount}
                      onPress={() => go({ pathname: '/goal-detail', params: { goalId: goal.goalId } })}
                    />
                  ))}
                </ListCard>
              )}
            </Reveal>
            </>
          ) : null}
        </ScrollView>

        <SavingsGoalFormModal
          form={goalForm}
          setForm={setGoalForm}
          goals={goals}
          dashboard={dashboard}
          categoryBudgets={categoryBudgets}
          recurringPayments={recurringPayments}
          saving={savingGoal}
          onDismiss={closeGoalForm}
          onSave={() => void saveGoal()}
          feedback={goalFormFeedback}
        />
      </View>
    </PageTransition>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  section: { marginBottom: SECTION_GAP + spacing.sm },
  goalGrid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5 },
  goalCell: { width: '50%', paddingHorizontal: 5, paddingBottom: 10 },
  goalSummary: { marginBottom: 10 },
  bellBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 2,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadgeText: { color: '#FFFFFF', fontSize: 9.5, fontWeight: '700', lineHeight: 12 },
  ringText: { ...typographyKit.metaSemibold, fontSize: 11 },
});
