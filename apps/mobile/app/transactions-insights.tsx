import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppIcon } from '@/components/icons/AppIcon';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DashboardCard } from '@/components/DashboardCard';
import {
  FixedScreenHeader,
  fixedHeaderScrollStyle,
  fixedHeaderScreenStyle,
} from '@/components/FixedScreenHeader';
import { MonthSelector } from '@/components/MonthSelector';
import { MerchantLogo } from '@/components/MerchantLogo';
import { PageTransition } from '@/components/PageTransition';
import { EmptyRow, IconWell, ListCard, ListRow, SectionLabel } from '@/components/kit';
import { SpendIncomeRatioCard } from '@/components/transactions/SpendIncomeRatioCard';
import { getLocalDayKey } from '@/lib/transactionListUtils';
import { startOfWeekMonday } from '@/lib/buildMonthSpendSeries';
import { BUDGET_NEAR } from '@/lib/budgetTone';
import { SegmentedTabs } from '@/components/SegmentedTabs';
import { TransactionRow } from '@/components/TransactionRow';
import { BudgetCategoryIcon } from '@/components/budget/BudgetCategoryIcon';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import { CumulativeSpendStepChart } from '@/components/transactions/CumulativeSpendStepChart';
import { SCREEN_TOP_GUTTER } from '@/constants/ghostUi';
import {
  FLOATING_NAV_CONTENT_PADDING,
  PAGE_PADDING_HORIZONTAL,
  PAGE_TITLE_STYLE,
  PORTFOLIO_SECTION_GAP,
  radius,
  spacing,
  typographyKit,
} from '@/constants/theme';
import { useContactPhotoMap } from '@/hooks/useContactPhotoMap';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import { useSavingsGoals } from '@/hooks/useSavingsGoals';
import { useTransactionReviewQueue } from '@/hooks/useTransactionReviewQueue';
import {
  buildSpendTrendBundle,
  isSpendTrendAnchorAfter,
  isSpendTrendAnchorBefore,
  shiftSpendTrendAnchor,
  snapSpendTrendAnchor,
  spendTrendNavigatorLabels,
  spendTrendPriorPeriodLabel,
  spendTrendScrubLabel,
  type SpendTrendGranularity,
} from '@/lib/buildMonthSpendSeries';
import {
  getEarliestExpenseMonthStart,
  getSimulatedAccounts,
  getTransactions,
} from '@/lib/db';
import { dataEvents } from '@/lib/events';
import { tapHaptic } from '@/lib/haptics';
import { openTransactionDetail } from '@/lib/openTransactionDetail';
import { ensureDbReady } from '@/lib/init';
import { normalizeMerchantKey } from '@/lib/merchantLogo';
import {
  getTransactionValidationIssues,
  REVIEW_TRANSACTION_WINDOW,
  validationIssueLabel,
} from '@/lib/transactionInsights';
import { useAppTheme } from '@/lib/themeContext';
import type { SimulatedAccount, Transaction } from '@/types';

const TOP_MERCHANTS = 5;
const TOP_CATEGORIES = 5;

const SPEND_TREND_TABS: { id: SpendTrendGranularity; label: string }[] = [
  { id: 'week', label: 'Semaine' },
  { id: 'month', label: 'Mois' },
  { id: 'year', label: 'Année' },
];

function currentPeriodAnchor(granularity: SpendTrendGranularity): Date {
  return snapSpendTrendAnchor(new Date(), granularity);
}

function shouldOpenValidation(validate?: string | string[]) {
  const value = Array.isArray(validate) ? validate[0] : validate;
  return value === '1' || value === 'true';
}

function formatReviewScopeLine(count: number): string {
  const noun = count > 1 ? 'transactions' : 'transaction';
  return `${count} ${noun} · ${REVIEW_TRANSACTION_WINDOW} dernières dépenses`;
}

function periodNavA11y(granularity: SpendTrendGranularity, direction: 'prev' | 'next'): string {
  if (granularity === 'week') {
    return direction === 'prev' ? 'Semaine précédente' : 'Semaine suivante';
  }
  if (granularity === 'year') {
    return direction === 'prev' ? 'Année précédente' : 'Année suivante';
  }
  return direction === 'prev' ? 'Mois précédent' : 'Mois suivant';
}

export default function TransactionsInsightsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ validate?: string | string[] }>();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const savingsGoals = useSavingsGoals();
  const contactPhotoByKey = useContactPhotoMap();
  const openValidationOnFocus = shouldOpenValidation(params.validate);
  const isReviewMode = openValidationOnFocus;

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<SimulatedAccount[]>([]);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [granularity, setGranularity] = useState<SpendTrendGranularity>('month');
  const [displayAnchor, setDisplayAnchor] = useState(() => currentPeriodAnchor('month'));
  const [pendingAnchor, setPendingAnchor] = useState(() => currentPeriodAnchor('month'));
  const [earliestMonth, setEarliestMonth] = useState(() => currentPeriodAnchor('month'));
  const reviewSeenMarkedRef = useRef(false);

  const latestAnchor = currentPeriodAnchor(granularity);
  const earliestAnchor = snapSpendTrendAnchor(earliestMonth, granularity);

  const loadInFlightRef = useRef<Promise<void> | null>(null);
  const needsReloadRef = useRef(false);

  const load = useCallback(async () => {
    if (loadInFlightRef.current) {
      needsReloadRef.current = true;
      return loadInFlightRef.current;
    }

    const run = (async () => {
      do {
        needsReloadRef.current = false;
        await ensureDbReady();
        const [txs, simulatedAccounts] = await Promise.all([
          getTransactions(),
          getSimulatedAccounts(),
        ]);
        setTransactions(txs);
        setAccounts(simulatedAccounts);
      } while (needsReloadRef.current);
    })();

    loadInFlightRef.current = run;
    try {
      await run;
    } finally {
      if (loadInFlightRef.current === run) {
        loadInFlightRef.current = null;
      }
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const earliest = await getEarliestExpenseMonthStart();
      setEarliestMonth(earliest);
    })();
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useRefreshOnFocus(load, { skipInitial: true });
  useEffect(() => dataEvents.subscribe(load), [load]);

  const { summary: spendSummary, comparisonSeries: priorSpendSeries } = useMemo(
    () => buildSpendTrendBundle(transactions, granularity, displayAnchor),
    [displayAnchor, granularity, transactions],
  );

  const {
    series: spendSeries,
    activeIndex: spendActiveIndex,
    total: spendPeriodTotal,
  } = spendSummary;

  const navLabels = useMemo(
    () => spendTrendNavigatorLabels(granularity, displayAnchor),
    [displayAnchor, granularity],
  );

  const getScrubLabel = useCallback(
    (index: number) => spendTrendScrubLabel(granularity, index, displayAnchor),
    [displayAnchor, granularity],
  );

  const {
    pendingReview,
    markAllPendingSeen,
    markSeen,
    ignoreTransaction,
  } = useTransactionReviewQueue(transactions);

  const pendingValidation = isReviewMode ? pendingReview : [];

  useFocusEffect(
    useCallback(() => {
      reviewSeenMarkedRef.current = false;
      const anchor = currentPeriodAnchor(granularity);
      setDisplayAnchor(anchor);
      setPendingAnchor(anchor);
      return () => {
        reviewSeenMarkedRef.current = false;
      };
    }, [granularity]),
  );

  useEffect(() => {
    if (!openValidationOnFocus || pendingReview.length === 0 || reviewSeenMarkedRef.current) return;
    reviewSeenMarkedRef.current = true;
    void markAllPendingSeen();
  }, [markAllPendingSeen, openValidationOnFocus, pendingReview.length]);

  const showValidationList = isReviewMode;

  const budgetAnchor = snapSpendTrendAnchor(pendingAnchor, granularity);

  // Income vs expenses card for the period on screen (same card as Activité).
  const ratioPeriod = useMemo(() => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const year = budgetAnchor.getFullYear();
    if (granularity === 'year') {
      return { label: 'Solde de l’année', monthKey: String(year), includes: (key: string) => key.startsWith(`${year}-`) };
    }
    if (granularity === 'week') {
      const start = startOfWeekMonday(budgetAnchor);
      const end = new Date(start);
      end.setDate(end.getDate() + 6);
      const from = keyOf(start);
      const to = keyOf(end);
      return { label: 'Solde de la semaine', monthKey: from.slice(0, 7), includes: (key: string) => key >= from && key <= to };
    }
    const monthKey = `${year}-${pad(budgetAnchor.getMonth() + 1)}`;
    return { label: 'Solde du mois', monthKey, includes: undefined };
  }, [budgetAnchor, granularity]);

  const periodFacts = useMemo(() => {
    const inPeriod = (tx: Transaction) => {
      const key = getLocalDayKey(tx.date);
      return ratioPeriod.includes ? ratioPeriod.includes(key) : key.startsWith(ratioPeriod.monthKey);
    };
    const expenses = transactions.filter((tx) => tx.type === 'expense' && inPeriod(tx));
    const incomeCount = transactions.filter((tx) => tx.type === 'income' && inPeriod(tx)).length;
    const spent = expenses.reduce((sum, tx) => sum + Math.abs(tx.amount), 0);
    const biggest = expenses.reduce<Transaction | null>(
      (best, tx) => (!best || Math.abs(tx.amount) > Math.abs(best.amount) ? tx : best),
      null,
    );
    // Days so far in the current period, every day of a past one.
    const start = new Date(budgetAnchor);
    start.setHours(0, 0, 0, 0);
    const length =
      granularity === 'week'
        ? 7
        : granularity === 'year'
          ? (new Date(start.getFullYear() + 1, 0, 1).getTime() - new Date(start.getFullYear(), 0, 1).getTime()) / 86_400_000
          : new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    const periodStart = granularity === 'week' ? startOfWeekMonday(start) : granularity === 'year' ? new Date(start.getFullYear(), 0, 1) : new Date(start.getFullYear(), start.getMonth(), 1);
    const elapsed = Math.floor((Date.now() - periodStart.getTime()) / 86_400_000) + 1;
    const days = Math.max(1, Math.min(length, elapsed));
    const prior = priorSpendSeries.reduce<number>((max, value) => Math.max(max, value ?? 0), 0);
    const change = prior > 0 ? Math.round(((spent - prior) / prior) * 100) : null;
    return { spent, biggest, perDay: spent / days, expenseCount: expenses.length, incomeCount, change };
  }, [budgetAnchor, granularity, priorSpendSeries, ratioPeriod, transactions]);
  const canGoPrevious = isSpendTrendAnchorAfter(budgetAnchor, earliestAnchor, granularity);
  const canGoNext = isSpendTrendAnchorBefore(budgetAnchor, latestAnchor, granularity);

  const navigateToAnchor = useCallback(
    (next: Date) => {
      const snapped = snapSpendTrendAnchor(next, granularity);
      setPendingAnchor(snapped);
      setDisplayAnchor(snapped);
    },
    [granularity],
  );

  const goPrevious = useCallback(() => {
    navigateToAnchor(shiftSpendTrendAnchor(budgetAnchor, granularity, -1));
  }, [budgetAnchor, granularity, navigateToAnchor]);

  const goNext = useCallback(() => {
    navigateToAnchor(shiftSpendTrendAnchor(budgetAnchor, granularity, 1));
  }, [budgetAnchor, granularity, navigateToAnchor]);

  const handleGranularityChange = useCallback(
    (next: SpendTrendGranularity) => {
      if (next === granularity) return;
      tapHaptic();
      setGranularity(next);
      const anchor = currentPeriodAnchor(next);
      setPendingAnchor(anchor);
      setDisplayAnchor(anchor);
    },
    [granularity],
  );

  const handleEnterInfo = useCallback(
    (transactionId: string) => {
      tapHaptic();
      void markSeen([transactionId]);
      openTransactionDetail(transactionId);
    },
    [markSeen],
  );

  const handleIgnore = useCallback(
    (transactionId: string) => {
      tapHaptic();
      void ignoreTransaction(transactionId);
    },
    [ignoreTransaction],
  );

  const actionTiles = useMemo(
    () =>
      [
        {
          key: 'analyze-subscriptions',
          label: 'Abonnements',
          icon: 'repeat-outline',
          accessibilityLabel: 'Analyser mes abonnements',
          onPress: () => router.push('/subscriptions-insights'),
        },
        {
          key: 'categories',
          label: 'Budget',
          icon: 'pie-chart-outline',
          accessibilityLabel: 'Voir le budget par catégorie',
          onPress: () => router.push('/budgets'),
        },
      ] as const,
    [router],
  );

  /** Expense totals per category for the displayed period (week / month / year). */
  const categoryBreakdown = useMemo(() => {
    const start = snapSpendTrendAnchor(displayAnchor, granularity);
    const end = shiftSpendTrendAnchor(start, granularity, 1);
    const byKey = new Map<
      string,
      { key: string; name: string; icon: string; color?: string; total: number; count: number }
    >();
    let grand = 0;
    for (const tx of transactions) {
      if (tx.type !== 'expense') continue;
      const when = new Date(tx.date);
      if (when < start || when >= end) continue;
      const amount = Math.abs(tx.amount);
      const key = tx.categoryId || tx.categoryName || 'autre';
      const entry = byKey.get(key) ?? {
        key,
        name: tx.categoryName?.trim() || 'Autre',
        icon: tx.categoryIcon || 'pricetag-outline',
        color: tx.categoryColor,
        total: 0,
        count: 0,
      };
      entry.total += amount;
      entry.count += 1;
      byKey.set(key, entry);
      grand += amount;
    }
    const rows = [...byKey.values()]
      .sort((a, b) => b.total - a.total)
      .map((row) => ({ ...row, share: grand > 0 ? row.total / grand : 0 }));
    return { rows, grand };
  }, [displayAnchor, granularity, transactions]);

  /** Where the money went, by merchant, for the same period. */
  const merchantBreakdown = useMemo(() => {
    const start = snapSpendTrendAnchor(displayAnchor, granularity);
    const end = shiftSpendTrendAnchor(start, granularity, 1);
    const byKey = new Map<string, { key: string; name: string; total: number; count: number }>();
    for (const tx of transactions) {
      if (tx.type !== 'expense') continue;
      const when = new Date(tx.date);
      if (when < start || when >= end) continue;
      const name = tx.label?.trim();
      if (!name) continue;
      const key = normalizeMerchantKey(name);
      const entry = byKey.get(key) ?? { key, name, total: 0, count: 0 };
      entry.total += Math.abs(tx.amount);
      entry.count += 1;
      byKey.set(key, entry);
    }
    return [...byKey.values()].sort((a, b) => b.total - a.total).slice(0, TOP_MERCHANTS);
  }, [displayAnchor, granularity, transactions]);

  const fixedPageHeader = isReviewMode ? (
    <View
      style={[
        styles.reviewPageHeader,
        { paddingTop: insets.top + SCREEN_TOP_GUTTER },
      ]}
    >
      <View style={styles.reviewTitleRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retour"
          hitSlop={12}
          onPress={() => {
            tapHaptic();
            router.back();
          }}
          style={({ pressed }) => [styles.reviewBackHit, pressed && styles.pressed]}
        >
          <AppIcon family="ionicons" name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.reviewPageTitle, { color: colors.text }]} numberOfLines={1}>
          À compléter
        </Text>
      </View>
      <Text style={[typographyKit.caption, styles.reviewScope, { color: colors.textMuted }]}>
        {pendingValidation.length > 0
          ? formatReviewScopeLine(pendingValidation.length)
          : 'Toutes vos dépenses récentes sont complètes.'}
      </Text>
    </View>
  ) : (
    <FixedScreenHeader title="Analyse des transactions" onBack={() => router.back()} />
  );

  const visibleCategories = showAllCategories
    ? categoryBreakdown.rows
    : categoryBreakdown.rows.slice(0, TOP_CATEGORIES);
  // A single row is always 100 %: its bar and share say nothing.
  const showCategoryShare = categoryBreakdown.rows.length > 1;

  const listHeader = isReviewMode ? null : (
    <View>
      <View style={styles.periodSection}>
        <SegmentedTabs
          tabs={SPEND_TREND_TABS}
          active={granularity}
          onChange={handleGranularityChange}
          size="section"
          showDivider={false}
        />
        <MonthSelector
          appearance="compact"
          centered
          month={budgetAnchor}
          onPrevious={goPrevious}
          onNext={goNext}
          canGoPrevious={canGoPrevious}
          canGoNext={canGoNext}
          primaryLabel={navLabels.primary}
          secondaryLabel={navLabels.secondary}
          periodAccessibilityLabel={navLabels.a11y}
          previousAccessibilityLabel={periodNavA11y(granularity, 'prev')}
          nextAccessibilityLabel={periodNavA11y(granularity, 'next')}
        />
      </View>
      <View style={styles.chartCardSection}>
        <SpendIncomeRatioCard
          transactions={transactions}
          monthKey={ratioPeriod.monthKey}
          includes={ratioPeriod.includes}
          label={ratioPeriod.label}
          dayKeyOf={getLocalDayKey}
          pressable={false}
        />
      </View>
      {periodFacts.expenseCount + periodFacts.incomeCount > 0 ? (
        <View style={styles.actionSection}>
          <SectionLabel title="En bref" />
          <ListCard>
            <ListRow
              leading={<IconWell icon="swap-vertical-outline" />}
              title="Transactions"
              subtitle={`${periodFacts.expenseCount} dépense${periodFacts.expenseCount > 1 ? 's' : ''} · ${periodFacts.incomeCount} revenu${periodFacts.incomeCount > 1 ? 's' : ''}`}
              value={String(periodFacts.expenseCount + periodFacts.incomeCount)}
            />
            <ListRow
              leading={<IconWell icon="calendar-outline" />}
              title="Dépensé par jour"
              subtitle="En moyenne sur la période"
              value={formatDisplayMoneyAbsolute(periodFacts.perDay)}
            />
            {periodFacts.change != null ? (
              <ListRow
                leading={
                  <IconWell
                    icon={periodFacts.change > 0 ? 'trending-up-outline' : 'trending-down-outline'}
                    color={periodFacts.change > 0 ? BUDGET_NEAR : colors.accentGreen}
                  />
                }
                title={periodFacts.change > 0 ? 'Plus que la période d’avant' : 'Moins que la période d’avant'}
                subtitle={spendTrendPriorPeriodLabel(granularity)}
                value={`${periodFacts.change > 0 ? '+' : '−'}${Math.abs(periodFacts.change)} %`}
                valueColor={periodFacts.change > 0 ? BUDGET_NEAR : colors.accentGreen}
                isLast={!periodFacts.biggest}
              />
            ) : null}
            {periodFacts.biggest ? (
              <ListRow
                leading={<IconWell icon="flash-outline" />}
                title={periodFacts.biggest.label}
                subtitle="Plus grosse dépense"
                value={`−${formatDisplayMoneyAbsolute(Math.abs(periodFacts.biggest.amount))}`}
                isLast
                onPress={() => openTransactionDetail(periodFacts.biggest!.id)}
              />
            ) : null}
          </ListCard>
        </View>
      ) : null}
      <View style={styles.actionSection}>
        <SectionLabel title="Évolution des dépenses" />
        <ListCard padding={spacing.lg}>
          <CumulativeSpendStepChart
            series={spendSeries}
            comparisonSeries={priorSpendSeries}
            periodTotal={spendPeriodTotal}
            activeIndex={spendActiveIndex}
            granularity={granularity}
            getScrubLabel={getScrubLabel}
            priorPeriodPhrase={spendTrendPriorPeriodLabel(granularity)}
          />
        </ListCard>
      </View>
      <View style={styles.actionSection}>
        <SectionLabel
          title="Catégories"
          actionLabel={
            categoryBreakdown.rows.length > TOP_CATEGORIES
              ? showAllCategories
                ? 'Réduire'
                : `Tout voir (${categoryBreakdown.rows.length})`
              : undefined
          }
          onAction={() => setShowAllCategories((all) => !all)}
        />
        <ListCard>
          {visibleCategories.length === 0 ? (
            <EmptyRow label="Aucune dépense sur cette période" />
          ) : (
            visibleCategories.map((row, index) => (
              <ListRow
                key={row.key}
                leading={
                  // Category icons may be Lucide names (« Utensils »); BudgetCategoryIcon resolves every format.
                  <BudgetCategoryIcon
                    icon={row.icon}
                    name={row.name}
                    id={row.key}
                    wellSize={40}
                    glyphSize={18}
                  />
                }
                title={row.name}
                subtitle={`${row.count} transaction${row.count > 1 ? 's' : ''}`}
                value={`−${formatDisplayMoneyAbsolute(row.total)}`}
                valueSub={showCategoryShare ? `${Math.round(row.share * 100)} %` : undefined}
                progress={showCategoryShare ? row.share : undefined}
                progressColor={colors.primary}
                isLast={index === visibleCategories.length - 1}
                onPress={() => {
                  tapHaptic();
                  router.push({ pathname: '/budget-category', params: { id: row.key, name: row.name } });
                }}
              />
            ))
          )}
        </ListCard>
      </View>
      {merchantBreakdown.length > 0 ? (
        <View style={styles.actionSection}>
          <SectionLabel title="Marchands" />
          <ListCard>
            {merchantBreakdown.map((row, index) => (
              <ListRow
                key={row.key}
                leading={<MerchantLogo name={row.name} size={40} />}
                title={row.name}
                subtitle={`${row.count} achat${row.count > 1 ? 's' : ''}`}
                value={`−${formatDisplayMoneyAbsolute(row.total)}`}
                isLast={index === merchantBreakdown.length - 1}
                onPress={() => {
                  tapHaptic();
                  router.push({ pathname: '/merchant-detail', params: { merchant: row.name } });
                }}
              />
            ))}
          </ListCard>
        </View>
      ) : null}
      <View style={styles.actionSection}>
        <ListCard>
          {actionTiles.map((tile, index) => (
            <ListRow
              key={tile.key}
              leading={<IconWell icon={tile.icon} />}
              title={tile.label}
              chevron
              isLast={index === actionTiles.length - 1}
              accessibilityLabel={tile.accessibilityLabel}
              onPress={tile.onPress}
            />
          ))}
        </ListCard>
      </View>
    </View>
  );

  const listEmpty = showValidationList ? (
    <DashboardCard
      padding={spacing.lg}
      innerStyle={[styles.emptyCard, styles.emptyCardReview]}
    >
      <View style={[styles.emptyIcon, { backgroundColor: colors.surfaceElevated }]}>
        <AppIcon family="ionicons"
          name="checkmark-done-outline"
          size={22}
          color={colors.accentGreen}
        />
      </View>
      <Text style={[styles.emptyTitle, typographyKit.bodyBold, { color: colors.text }]}>
        Tout est à jour
      </Text>
      <Text style={[styles.emptyHint, typographyKit.caption, { color: colors.textMuted }]}>
        {`Les ${REVIEW_TRANSACTION_WINDOW} dernières dépenses ont une catégorie et une description.`}
      </Text>
    </DashboardCard>
  ) : null;

  return (
    <PageTransition>
      <View style={[fixedHeaderScreenStyle, styles.screen, { backgroundColor: colors.background }]}>
        {fixedPageHeader}

        <FlatList
          style={fixedHeaderScrollStyle}
          data={showValidationList ? pendingValidation : []}
          keyExtractor={(item) => item.id}
          removeClippedSubviews={false}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={listEmpty}
          contentContainerStyle={{
            paddingBottom: insets.bottom + FLOATING_NAV_CONTENT_PADDING + spacing.xl,
            ...(isReviewMode && showValidationList
              ? { paddingHorizontal: PAGE_PADDING_HORIZONTAL, paddingTop: spacing.md }
              : null),
          }}
          showsVerticalScrollIndicator={false}
          ItemSeparatorComponent={() => (
            <View style={isReviewMode ? styles.reviewRowGap : styles.rowGap} />
          )}
          renderItem={({ item }) => {
            const issues = getTransactionValidationIssues(item).filter(
              (issue) => issue !== 'article_category',
            );

            return (
              <View style={styles.validationRowWrap}>
                <TransactionRow
                  transaction={item}
                  accounts={accounts}
                  savingsGoals={savingsGoals}
                  contactPhotoByKey={contactPhotoByKey}
                  onPressId={handleEnterInfo}
                />
                {issues.length > 0 ? (
                  <View style={styles.issueChips}>
                    {issues.map((issue) => (
                      <View
                        key={issue}
                        style={[
                          styles.issueChip,
                          {
                            backgroundColor: colors.surfaceElevated,
                            borderColor: colors.containerBorder,
                          },
                        ]}
                      >
                        <Text style={[typographyKit.caption, { color: colors.textMuted }]}>
                          {validationIssueLabel(issue, item)}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                <View style={styles.reviewActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Ignorer cette transaction"
                    onPress={() => handleIgnore(item.id)}
                    style={({ pressed }) => [styles.reviewActionHit, pressed && styles.pressed]}
                  >
                    <Text style={[typographyKit.metaMedium, { color: colors.textMuted }]}>
                      Ignorer
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Entrer les infos manquantes"
                    onPress={() => handleEnterInfo(item.id)}
                    style={({ pressed }) => [styles.reviewActionHit, pressed && styles.pressed]}
                  >
                    <Text style={[typographyKit.captionSemibold, { color: colors.text }]}>
                      Entrer les infos
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          }}
        />
      </View>
    </PageTransition>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  reviewPageHeader: {
    paddingHorizontal: PAGE_PADDING_HORIZONTAL,
    marginBottom: spacing.lg,
  },
  reviewTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  reviewBackHit: {
    padding: 4,
    marginLeft: -4,
  },
  reviewPageTitle: {
    ...PAGE_TITLE_STYLE,
    flex: 1,
    minWidth: 0,
  },
  reviewScope: {
    lineHeight: 18,
  },
  periodSection: {
    marginTop: spacing.sm,
    paddingHorizontal: PAGE_PADDING_HORIZONTAL,
    gap: spacing.sm,
    zIndex: 1,
  },
  chartCardSection: {
    marginTop: spacing.md,
    paddingHorizontal: PAGE_PADDING_HORIZONTAL,
  },
  actionSection: {
    paddingHorizontal: PAGE_PADDING_HORIZONTAL,
    marginTop: PORTFOLIO_SECTION_GAP,
  },
  rowGap: {
    height: spacing.md,
  },
  reviewRowGap: {
    height: spacing.lg,
  },
  validationRowWrap: {
    gap: spacing.xs,
  },
  validationRowInset: {
    paddingHorizontal: PAGE_PADDING_HORIZONTAL,
  },
  issueChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  issueChip: {
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  reviewActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.lg,
    paddingTop: spacing.xs,
    paddingRight: spacing.xs,
  },
  reviewActionHit: {
    paddingVertical: spacing.xs,
  },
  emptyCard: {
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: PAGE_PADDING_HORIZONTAL,
    marginTop: spacing.xxl,
    paddingVertical: spacing.lg,
  },
  emptyCardReview: {
    marginHorizontal: 0,
  },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  emptyTitle: {
    textAlign: 'center',
  },
  emptyHint: {
    textAlign: 'center',
    lineHeight: 20,
  },
  pressed: {
    opacity: 0.78,
  },
});
