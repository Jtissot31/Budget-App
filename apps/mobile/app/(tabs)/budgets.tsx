// Budget tab — résumé du mois + une liste groupée de catégories (style historique).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConfirmDeleteModal } from '@/components/ConfirmDeleteModal';
import { BudgetCategoryDetailSheet } from '@/components/budget/BudgetCategoryDetailSheet';
import { BudgetCategoryIcon } from '@/components/budget/BudgetCategoryIcon';
import { BudgetCategoryTile } from '@/components/budget/BudgetCategoryTile';
import { LinearGradient } from 'expo-linear-gradient';
import { LoansSection } from '@/components/loans/LoansSection';
import { BudgetPieView } from '@/components/budget/BudgetPieView';
import { BudgetSuggestions } from '@/components/budget/BudgetSuggestions';
import { AppIcon } from '@/components/icons/AppIcon';
import {
  HeaderIconButton,
  ListCard,
  ListRow,
  PageHeader,
  RingGauge,
  SECTION_GAP,
  SectionLabel,
  SummaryCard,
  PillButton,
  PressScale,
  Reveal,
} from '@/components/kit';
import { PageTransition } from '@/components/PageTransition';
import {
} from '@/constants/categoryOptions';
import {
  FLOATING_NAV_CONTENT_PADDING,
  PAGE_PADDING_HORIZONTAL,
  destructiveIconColor,
  destructiveTextActionStyle,
  spacing,
  subtleDeleteButtonStyle,
  typographyKit,
  jakartaSemiboldText,
} from '@/constants/theme';
import { useRefreshOnFocus, useScrollToTopOnTabSwitch } from '@/hooks/useRefreshOnFocus';
import {
  deleteCategory,
  getCategoriesForMonth,
  initializeCategories,
} from '@/lib/budgetCategories';
import {
  canAddBudgetCategory,
  computeBudgetTotals,
  mapBudgetCategoriesToUi,
  sortBudgetCategoriesByPriority,
  type BudgetCategoryUiModel,
} from '@/lib/budgetCategoryModel';
import {
  isCurrentMonth,
  isMonthAfter,
  isMonthBefore,
  startOfMonth,
} from '@/lib/budgetMonth';
import { getMockBudgetEarliestMonthStart } from '@/lib/budgetMonthMock';
import { deleteCategoryBudget, getEarliestExpenseMonthStart } from '@/lib/db';
import { isDemoSeedEnabled } from '@/lib/demoSeedGate';
import { dataEvents } from '@/lib/events';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import { successHaptic, tapHaptic } from '@/lib/haptics';
import { BUDGET_NEAR, BUDGET_OVER } from '@/lib/budgetTone';
import { BUDGET_SCREEN_CACHE_KEY as BUDGET_CACHE_KEY, readScreenCache, writeScreenCache } from '@/lib/screenCache';
import { useAppTheme } from '@/lib/themeContext';

function currentMonthStart(): Date {
  return startOfMonth(new Date());
}

function monthTitle(month: Date): string {
  const raw = month.toLocaleDateString('fr-CA', { month: 'long', year: 'numeric' });
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function monthParam(month: Date): string {
  return `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
}

function signedMoney(value: number): string {
  return `${value < 0 ? '−' : ''}${formatDisplayMoneyAbsolute(Math.abs(value))}`;
}

export default function BudgetScreen() {
  const router = useRouter();
  /** Deep link: `/budgets?category=<id>` opens that category's detail. */
  const { category: categoryParam } = useLocalSearchParams<{ category?: string }>();
  const insets = useSafeAreaInsets();
  const { colors, isLight } = useAppTheme();
  const scrollRef = useRef<ScrollView>(null);

  /** Catégories as a donut (« Tarte ») instead of the list. */
  const [pieView, setPieView] = useState(false);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [cached] = useState(() => readScreenCache<BudgetCategoryUiModel[]>(BUDGET_CACHE_KEY));
  const [categories, setCategories] = useState<BudgetCategoryUiModel[]>(cached ?? []);
  /** False until the first month finishes loading — avoids flashing the empty state. */
  const [hasLoaded, setHasLoaded] = useState(cached != null);
  const [detailCategoryId, setDetailCategoryId] = useState<string | null>(null);
  const [managingCategories, setManagingCategories] = useState(false);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [confirmDeleteSelectedVisible, setConfirmDeleteSelectedVisible] = useState(false);
  const [deletingSelected, setDeletingSelected] = useState(false);
  /** Month shown in the summary and category list — always matches `categories`. */
  const [displayMonth, setDisplayMonth] = useState(currentMonthStart);
  /** Month shown in the selector — may lead `displayMonth` while data loads. */
  const [pendingMonth, setPendingMonth] = useState(currentMonthStart);
  const [earliestMonth, setEarliestMonth] = useState(currentMonthStart);
  const latestMonth = currentMonthStart();

  const pendingMonthRef = useRef(pendingMonth);
  const loadRequestIdRef = useRef(0);

  useEffect(() => {
    void (async () => {
      const dbEarliest = await getEarliestExpenseMonthStart();
      if (isDemoSeedEnabled()) {
        const mockEarliest = getMockBudgetEarliestMonthStart();
        setEarliestMonth(isMonthBefore(mockEarliest, dbEarliest) ? mockEarliest : dbEarliest);
      } else {
        setEarliestMonth(dbEarliest);
      }
    })();
  }, []);

  const loadMonth = useCallback(async (targetMonth: Date) => {
    const month = startOfMonth(targetMonth);
    const requestId = ++loadRequestIdRef.current;

    await initializeCategories();
    const budgets = await getCategoriesForMonth(month);
    if (requestId !== loadRequestIdRef.current) return;

    const uiCategories = mapBudgetCategoriesToUi(budgets);
    if (month.getTime() === currentMonthStart().getTime()) {
      writeScreenCache(BUDGET_CACHE_KEY, uiCategories);
    }
    setDisplayMonth(month);
    setCategories(uiCategories);
    setHasLoaded(true);
  }, []);

  const navigateToMonth = useCallback(
    (month: Date) => {
      const next = startOfMonth(month);
      pendingMonthRef.current = next;
      setPendingMonth(next);
      setDetailCategoryId(null);
      setManagingCategories(false);
      setSelectedCategoryIds([]);
      void loadMonth(next);
    },
    [loadMonth],
  );

  useRefreshOnFocus(
    useCallback(() => {
      navigateToMonth(currentMonthStart());
    }, [navigateToMonth]),
    { minIntervalMs: 5_000 },
  );

  const refreshDisplayedMonth = useCallback(() => {
    void loadMonth(pendingMonthRef.current);
  }, [loadMonth]);

  useEffect(() => dataEvents.subscribe(refreshDisplayedMonth), [refreshDisplayedMonth]);

  useScrollToTopOnTabSwitch(
    '/budgets',
    useCallback(() => scrollRef.current?.scrollTo({ y: 0, animated: false }), []),
  );


  const totals = useMemo(() => computeBudgetTotals(categories), [categories]);
  const listCategories = useMemo(() => sortBudgetCategoriesByPriority(categories), [categories]);

  useEffect(() => {
    if (!categoryParam || !categories.some((c) => c.id === categoryParam)) return;
    setDetailCategoryId(categoryParam);
    router.setParams({ category: undefined });
  }, [categories, categoryParam, router]);
  const showAddButton = canAddBudgetCategory(categories.length);
  /** Collapsed list: the first four, then a faded peek of the fifth and « Voir plus ». */
  const collapsed = !managingCategories && !showAllCategories && listCategories.length > CATEGORY_PREVIEW_COUNT;
  const shownCategories = collapsed ? listCategories.slice(0, CATEGORY_PREVIEW_COUNT) : listCategories;
  const peekCategory = collapsed ? listCategories[CATEGORY_PREVIEW_COUNT] : undefined;

  const toggleManagingCategories = useCallback(() => {
    tapHaptic();
    setManagingCategories((prev) => {
      if (prev) setSelectedCategoryIds([]);
      return !prev;
    });
  }, []);

  const onCategoryRowPress = useCallback(
    (id: string) => {
      if (managingCategories) {
        setSelectedCategoryIds((prev) =>
          prev.includes(id) ? prev.filter((entry) => entry !== id) : [...prev, id],
        );
        return;
      }
      setDetailCategoryId(id);
    },
    [managingCategories],
  );

  const openBlankCreate = useCallback(() => {
    if (!showAddButton) return;
    tapHaptic();
    router.push({ pathname: '/add-budget-category', params: { month: monthParam(displayMonth) } });
  }, [displayMonth, router, showAddButton]);

  const openSuggestionCreate = useCallback(
    (suggestion: { name: string; icon: string; limit?: number }) => {
      router.push({
        pathname: '/add-budget-category',
        params: {
          name: suggestion.name,
          icon: suggestion.icon,
          ...(suggestion.limit != null ? { limit: String(suggestion.limit) } : {}),
          month: monthParam(displayMonth),
        },
      });
    },
    [displayMonth, router],
  );

  const handleConfirmDeleteSelected = useCallback(async () => {
    if (deletingSelected || selectedCategoryIds.length === 0) return;
    const ids = [...selectedCategoryIds];
    setConfirmDeleteSelectedVisible(false);
    setDeletingSelected(true);
    try {
      setDetailCategoryId(null);
      await Promise.all(ids.flatMap((id) => [deleteCategoryBudget(id), deleteCategory(id)]));
      setSelectedCategoryIds([]);
      setManagingCategories(false);
      successHaptic();
      refreshDisplayedMonth();
    } finally {
      setDeletingSelected(false);
    }
  }, [deletingSelected, refreshDisplayedMonth, selectedCategoryIds]);

  const detailCategory = useMemo(
    () => categories.find((category) => category.id === detailCategoryId) ?? null,
    [categories, detailCategoryId],
  );

  const budgetMonth = startOfMonth(pendingMonth);
  const canGoPrevious = isMonthAfter(budgetMonth, startOfMonth(earliestMonth));
  const canGoNext = isMonthBefore(budgetMonth, startOfMonth(latestMonth));
  const viewingCurrent = isCurrentMonth(displayMonth);

  const remaining = totals.totalAllocated - totals.totalSpent;
  const usedRatio = totals.totalAllocated > 0 ? totals.totalSpent / totals.totalAllocated : 0;
  const usedPct = Math.round(usedRatio * 100);
  /** Summary ring: green up to 102 %, orange 103–110 %, red beyond. */
  const usedPctRounded = Math.round(usedRatio * 100);
  const summaryRingColor =
    usedPctRounded <= 102 ? colors.accentGreen : usedPctRounded <= 110 ? BUDGET_NEAR : BUDGET_OVER;

  const daysLeft = useMemo(() => {
    if (!viewingCurrent) return 0;
    const now = new Date();
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    return lastDay - now.getDate() + 1;
  }, [viewingCurrent]);


  return (
    <PageTransition>
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        <ScrollView
          ref={scrollRef}
          style={styles.screen}
          contentContainerStyle={{
            paddingHorizontal: PAGE_PADDING_HORIZONTAL,
            paddingBottom: insets.bottom + FLOATING_NAV_CONTENT_PADDING + spacing.xl,
          }}
          showsVerticalScrollIndicator={false}
        >
          <PageHeader
            topInset={insets.top}
            title="Budget"
            subtitle={monthTitle(budgetMonth)}
            trailing={
              <>
                <HeaderIconButton
                  icon="chevron-back"
                  accessibilityLabel="Mois précédent"
                  onPress={() => {
                    if (!canGoPrevious) return;
                    tapHaptic();
                    navigateToMonth(new Date(budgetMonth.getFullYear(), budgetMonth.getMonth() - 1, 1));
                  }}
                />
                <HeaderIconButton
                  icon="chevron-forward"
                  accessibilityLabel="Mois suivant"
                  onPress={() => {
                    if (!canGoNext) return;
                    tapHaptic();
                    navigateToMonth(new Date(budgetMonth.getFullYear(), budgetMonth.getMonth() + 1, 1));
                  }}
                />
              </>
            }
          />

          {!hasLoaded ? null : listCategories.length > 0 ? (
            <>
              <Reveal index={0} style={styles.section}>
                <SummaryCard
                  walletType
                  centerStats
                  label={remaining < 0 ? 'Dépassement' : 'Il te reste'}
                  amount={signedMoney(Math.round(remaining))}
                  amountValue={Math.round(remaining)}
                  formatAmount={signedMoney}
                  amountColor={colors.text}
                  aside={
                    <RingGauge progress={usedRatio} color={summaryRingColor} size={92} stroke={8}>
                      <Text style={[styles.ringValue, { color: colors.text }]}>{usedPct}%</Text>
                      <Text style={[styles.ringCaption, { color: colors.textMuted }]}>utilisé</Text>
                    </RingGauge>
                  }
                  stats={[
                    { label: 'Dépensé', value: formatDisplayMoneyAbsolute(Math.round(totals.totalSpent)) },
                    { label: 'Prévu', value: formatDisplayMoneyAbsolute(Math.round(totals.totalAllocated)) },
                    viewingCurrent && remaining > 0 && daysLeft > 0
                      ? { label: 'Par jour', value: formatDisplayMoneyAbsolute(Math.round(remaining / daysLeft)) }
                      : { label: 'Catégories', value: String(listCategories.length) },
                  ]}
                />

              </Reveal>

              <Reveal index={1} style={styles.section}>
                <SectionLabel
                  title="Catégories"
                  trailing={
                    <View style={styles.sectionActions}>
                      {!managingCategories ? (
                        <PillButton
                          label={pieView ? 'Liste' : 'Tarte'}
                          icon={pieView ? 'list' : 'pie-chart'}
                          accessibilityLabel={pieView ? 'Afficher en liste' : 'Afficher en tarte'}
                          onPress={() => setPieView((value) => !value)}
                        />
                      ) : null}
                      {!pieView || managingCategories ? (
                        <TextAction
                          label={managingCategories ? 'Terminé' : 'Modifier'}
                          onPress={toggleManagingCategories}
                        />
                      ) : null}
                    </View>
                  }
                />
                {pieView && !managingCategories ? (
                  <ListCard>
                    <BudgetPieView categories={listCategories} onOpenCategory={onCategoryRowPress} />
                  </ListCard>
                ) : (
                /* Same card as « Où va ton argent »: rows stacked with air, no hairlines. */
                <ListCard style={styles.categoryCard}>
                  {shownCategories.map((category, index) => (
                    <Reveal key={category.id} index={3 + index}>
                      <BudgetCategoryTile
                        layout="row"
                        grouped
                        isLast={index === shownCategories.length - 1 && !(!managingCategories && showAddButton)}
                        category={category}
                        selecting={managingCategories}
                        selected={selectedCategoryIds.includes(category.id)}
                        onPress={onCategoryRowPress}
                      />
                    </Reveal>
                  ))}
                  {peekCategory ? (
                    <View>
                      {/* The fifth row fades out under a horizontal band, « Voir plus » on top. */}
                      <View style={styles.peek} pointerEvents="none">
                        <BudgetCategoryTile layout="row" grouped category={peekCategory} onPress={() => undefined} />
                        <LinearGradient
                          colors={[withAlphaHex(colors.containerBackground, 0), colors.containerBackground]}
                          locations={[0, 0.85]}
                          style={StyleSheet.absoluteFill}
                        />
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Voir les ${listCategories.length} catégories`}
                        onPress={() => setShowAllCategories(true)}
                        hitSlop={8}
                        style={styles.moreButton}
                      >
                        <Text style={[styles.moreText, { color: colors.text }]}>
                          {`Voir plus · ${listCategories.length - CATEGORY_PREVIEW_COUNT}`}
                        </Text>
                        <AppIcon family="ionicons" name="chevron-down" size={16} color={colors.text} />
                      </Pressable>
                    </View>
                  ) : null}
                  {!collapsed && showAllCategories && !managingCategories ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Voir moins de catégories"
                      onPress={() => setShowAllCategories(false)}
                      hitSlop={8}
                      style={styles.moreButton}
                    >
                      <Text style={[styles.moreText, { color: colors.textMuted }]}>Voir moins</Text>
                      <AppIcon family="ionicons" name="chevron-up" size={16} color={colors.textMuted} />
                    </Pressable>
                  ) : null}
                  {!managingCategories && showAddButton && !collapsed ? (
                    <View>
                      <PressScale
                        accessibilityRole="button"
                        accessibilityLabel="Créer une catégorie"
                        onPress={openBlankCreate}
                        scaleTo={0.98}
                        style={styles.newRow}
                      >
                        {/* Same card as a category row, without the ring. */}
                        <View style={styles.newRowLead}>
                          <View style={[styles.newRowWell, { backgroundColor: colors.surfaceElevated }]}>
                            <AppIcon family="ionicons" name="add" size={20} color={colors.text} />
                          </View>
                        </View>
                        <Text style={[styles.newRowTitle, { color: colors.text }]} numberOfLines={1}>
                          Nouvelle catégorie
                        </Text>
                      </PressScale>
                    </View>
                  ) : null}
                </ListCard>
                )}

                {managingCategories ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={deletingSelected || selectedCategoryIds.length === 0}
                    onPress={() => {
                      tapHaptic();
                      setConfirmDeleteSelectedVisible(true);
                    }}
                    style={({ pressed }) => [
                      styles.deleteButton,
                      pressed && styles.pressed,
                      (deletingSelected || selectedCategoryIds.length === 0) && styles.disabled,
                    ]}
                  >
                    <View style={subtleDeleteButtonStyle(isLight, { alignSelf: 'stretch' })}>
                      <AppIcon family="ionicons" name="trash-outline" size={16} color={destructiveIconColor(isLight)} />
                      <Text style={destructiveTextActionStyle(isLight)}>
                        {deletingSelected
                          ? 'Suppression…'
                          : selectedCategoryIds.length === 0
                            ? 'Sélectionne des catégories'
                            : `Supprimer ${selectedCategoryIds.length} catégorie${selectedCategoryIds.length > 1 ? 's' : ''}`}
                      </Text>
                    </View>
                  </Pressable>
                ) : null}
              </Reveal>

              {!managingCategories ? (
                <Reveal index={2} style={styles.section}>
                  <BudgetSuggestions existing={categories} onOpen={openSuggestionCreate} />
                </Reveal>
              ) : null}
            </>
          ) : (
            <View style={[styles.section, styles.starterSection]}>
              <BudgetSuggestions existing={categories} title="Commencer avec" onOpen={openSuggestionCreate} />
              <View style={styles.customRow}>
                <PillButton label="Catégorie personnalisée" icon="add" onPress={openBlankCreate} />
              </View>
            </View>
          )}

          {/* Loan payments are monthly obligations: they live with the budget, not the wallet. */}
          {hasLoaded && !managingCategories ? (
            <Reveal index={3} style={styles.section}>
              <LoansSection />
            </Reveal>
          ) : null}
        </ScrollView>

        <BudgetCategoryDetailSheet
          category={detailCategory}
          visible={detailCategory != null}
          onClose={() => setDetailCategoryId(null)}
          onSaved={refreshDisplayedMonth}
          displayMonth={displayMonth}
          isCurrentMonth={viewingCurrent}
        />

        <ConfirmDeleteModal
          visible={confirmDeleteSelectedVisible}
          title={
            selectedCategoryIds.length <= 1
              ? 'Supprimer cette catégorie ?'
              : `Supprimer ${selectedCategoryIds.length} catégories ?`
          }
          message="Retirer ces allocations budget ? Les transactions existantes restent dans l'historique."
          confirmLabel="Supprimer"
          onConfirm={() => void handleConfirmDeleteSelected()}
          onCancel={() => setConfirmDeleteSelectedVisible(false)}
        />
      </View>
    </PageTransition>
  );
}

function TextAction({ label, onPress }: { label: string; onPress: () => void }) {
  return <PillButton label={label} onPress={onPress} />;
}

const CATEGORY_PREVIEW_COUNT = 4;

/** #RRGGBB(AA) or rgba() → same colour at `alpha` (gradient start must be the card colour, fully clear). */
function withAlphaHex(color: string, alpha: number): string {
  const hex = color.match(/^#([0-9a-f]{6})/i);
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }
  const rgba = color.match(/^rgba?\(([^,]+),([^,]+),([^,)]+)/);
  return rgba ? `rgba(${rgba[1]},${rgba[2]},${rgba[3]}, ${alpha})` : 'transparent';
}

const styles = StyleSheet.create({
  peek: { height: 46, overflow: 'hidden' },
  moreButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 4,
    paddingBottom: 12,
  },
  moreText: { ...jakartaSemiboldText, fontSize: 14 },
  screen: { flex: 1 },
  section: { marginBottom: SECTION_GAP + spacing.sm },
  starterSection: { gap: spacing.md },
  customRow: { flexDirection: 'row' },
  // Last row of the categories card; matches BudgetCategoryTile layout="row": 48 px lead, 12/14 padding.
  categoryCard: { paddingVertical: 6 },
  newRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  newRowLead: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  newRowWell: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  newRowTitle: { ...jakartaSemiboldText, fontSize: 15, lineHeight: 20, flexShrink: 1 },
  sectionActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  textAction: { fontSize: 11 },
  ringValue: { ...typographyKit.metaSemibold, fontSize: 15 },
  ringCaption: { ...typographyKit.metaMedium, fontSize: 9 },
  deleteButton: { marginTop: spacing.md },
  pressed: { opacity: 0.78 },
  disabled: { opacity: 0.55 },
});
