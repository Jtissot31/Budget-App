/**
 * Portefeuille — patrimoine net, comptes, prêts et objectifs, au style de l'historique.
 *
 * Comptes : liste groupée (liquidités puis crédit). « Modifier » active la sélection
 * et le glisser-déposer pour réordonner.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Sortable, { type SortableGridRenderItem } from 'react-native-sortables';
import { ConfirmDeleteModal } from '@/components/ConfirmDeleteModal';
import { AppIcon } from '@/components/icons/AppIcon';
import {
  HeaderIconButton,
  IconWell,
  ListCard,
  ListRow,
  PageHeader,
  SECTION_GAP,
  SectionLabel,
  PillButton,
  Reveal,
} from '@/components/kit';
import { PageTransition } from '@/components/PageTransition';
import {
  createNewAccountForm,
  saveSimulatedAccountForm,
  SimulatedAccountFormModal,
  type AccountForm,
} from '@/components/SimulatedAccountForm';
import { AddAccountSheet } from '@/components/wallet/AddAccountSheet';
import {
  createNewGoalForm,
  SavingsGoalFormModal,
  saveSavingsGoalForm,
  type GoalForm,
} from '@/components/SavingsGoalsForm';
import { UserPickedIconWell } from '@/components/UserPickedIconWell';
import { AddWideCard, GoalWideCard, GoalsOverview, LoanWideCard, LoansOverview, NetWorthOverview } from '@/components/dashboard/HomeUpcoming';
import { LoanFormSheet } from '@/components/loans/LoanFormSheet';
import { InstitutionMark } from '@/components/wallet/AccountCardPrototypes';
import {
  destructiveIconColor,
  destructiveTextActionStyle,
  FLOATING_NAV_CONTENT_PADDING,
  PAGE_PADDING_HORIZONTAL,
  spacing,
  jakartaSemiboldText,
  subtleDeleteButtonStyle,
  typographyKit,
} from '@/constants/theme';
import { useRefreshOnFocus, useScrollToTopOnTabSwitch } from '@/hooks/useRefreshOnFocus';
import { accountBalanceDisplayName, accountKindTypeLabel } from '@/lib/accountBalancePresentation';
import { ensureDbReady } from '@/lib/init';
import {
  deleteSavingsGoal,
  deleteSimulatedAccount,
  getCategoryBudgets,
  getDashboard,
  getLoans,
  getRecurringPayments,
  getSavingsGoals,
  getSimulatedAccounts,
  getTransactionsSince,
  persistSimulatedAccountsDisplayOrder,
} from '@/lib/db';
import { dataEvents } from '@/lib/events';
import type { FormFeedback } from '@/lib/formFeedback';
import { isFormSaveSuccess } from '@/lib/formFeedback';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import { formatCompactCurrency } from '@/lib/formatCompactGainDollars';
import { buildNetWorthDailySeries } from '@/lib/buildNetWorthTrendSeries';
import { formatNumberDisplay } from '@/lib/formatNumber';
import { resolveSavingsGoalDisplayIcon } from '@/lib/getAutomaticGoalIcon';
import { buildGoalProgressions } from '@/lib/savingsGamification';
import { successHaptic, tapHaptic } from '@/lib/haptics';
import { resolveLoanIcon } from '@/lib/loanIcons';
import { formatLoanObligationName } from '@/lib/loanPresentation';
import { useAppTheme } from '@/lib/themeContext';
import type {
  AccountKind,
  CategoryBudget,
  DashboardSummary,
  Loan,
  RecurringPayment,
  SavingsGoal,
  SimulatedAccount,
  Transaction,
} from '@/types';

const ACCOUNT_DRAG_ACTIVATION_MS = 220;
const MASK = '••••';

function isLiquid(kind: AccountKind): boolean {
  return kind === 'checking' || kind === 'savings' || kind === 'cash';
}

function accountMeta(account: SimulatedAccount): string {
  const kind = accountKindTypeLabel(account.kind);
  const digits = (account.last4 ?? '').replace(/\D/g, '').slice(-4);
  return digits ? `${kind} ··${digits}` : kind;
}

/** Wide card-network wordmarks (Visa…) get the whole 40 px slot so they read as large as the bank marks. */
const CARD_NETWORK_RE = /visa|mastercard|amex|american express|discover/i;

function signedMoney(value: number): string {
  return `${value < 0 ? '−' : ''}${formatDisplayMoneyAbsolute(Math.abs(value))}`;
}

function mergeVisibleAccountsOrder(
  fullOrdered: readonly SimulatedAccount[],
  nextVisible: readonly SimulatedAccount[],
): SimulatedAccount[] {
  const visibleIds = new Set(nextVisible.map((account) => account.id));
  return [...nextVisible, ...fullOrdered.filter((account) => !visibleIds.has(account.id))];
}

function SelectWell({ selected }: { selected: boolean }) {
  const { colors } = useAppTheme();
  return (
    <IconWell
      icon={selected ? 'checkmark-circle' : 'ellipse-outline'}
      color={selected ? colors.text : colors.textMuted}
    />
  );
}

export function ProtoWalletHub() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isLight } = useAppTheme();
  const [accounts, setAccounts] = useState<SimulatedAccount[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [loanFormOpen, setLoanFormOpen] = useState(false);
  // Prêts en cours, le plus petit solde d'abord (le prochain remboursé en haut).
  const activeLoans = useMemo(
    () =>
      loans
        .filter((loan) => !(loan.principal > 0 && loan.balanceRemaining <= 0.005))
        .sort((a, b) => a.balanceRemaining - b.balanceRemaining),
    [loans],
  );
  const [trendTx, setTrendTx] = useState<Transaction[]>([]);
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [categoryBudgets, setCategoryBudgets] = useState<CategoryBudget[]>([]);
  const [recurringPayments, setRecurringPayments] = useState<RecurringPayment[]>([]);
  const [hideBalances, setHideBalances] = useState(false);
  /** False until the first load: the page shows only its title, never « 0 $ » placeholders. */
  const [hasLoaded, setHasLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [managingAccounts, setManagingAccounts] = useState(false);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [confirmDeleteAccountsVisible, setConfirmDeleteAccountsVisible] = useState(false);
  const [deletingAccounts, setDeletingAccounts] = useState(false);
  const [accountsDragging, setAccountsDragging] = useState(false);

  const [managingGoals, setManagingGoals] = useState(false);
  const [selectedGoalIds, setSelectedGoalIds] = useState<string[]>([]);
  const [confirmDeleteGoalsVisible, setConfirmDeleteGoalsVisible] = useState(false);
  const [deletingGoals, setDeletingGoals] = useState(false);

  const [goalForm, setGoalForm] = useState<GoalForm | null>(null);
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalFormFeedback, setGoalFormFeedback] = useState<FormFeedback | null>(null);

  const [accountTypePickerVisible, setAccountTypePickerVisible] = useState(false);
  const [accountForm, setAccountForm] = useState<AccountForm | null>(null);
  const [accountFormLockedType, setAccountFormLockedType] = useState(false);
  const [savingAccount, setSavingAccount] = useState(false);
  const [accountFormFeedback, setAccountFormFeedback] = useState<FormFeedback | null>(null);

  const load = useCallback(async () => {
    await ensureDbReady();
    const since = new Date();
    since.setDate(since.getDate() - 31);
    const [nextAccounts, nextGoals, nextDashboard, nextBudgets, nextPayments, nextLoans, nextTrend] =
      await Promise.all([
        getSimulatedAccounts(),
        getSavingsGoals(),
        getDashboard(),
        getCategoryBudgets(),
        getRecurringPayments(),
        getLoans(),
        getTransactionsSince(since.toISOString()),
      ]);
    setAccounts(nextAccounts);
    setGoals(nextGoals);
    setDashboard(nextDashboard);
    setCategoryBudgets(nextBudgets);
    setRecurringPayments(nextPayments);
    setLoans(nextLoans);
    setTrendTx(nextTrend);
    setHasLoaded(true);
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
    '/accounts',
    useCallback(() => pageScrollRef.current?.scrollTo({ y: 0, animated: false }), []),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  /* ── Accounts: create ── */

  const openAddAccount = useCallback(() => {
    setAccountFormFeedback(null);
    setAccountTypePickerVisible(true);
  }, []);

  const handleSelectAccountType = useCallback(
    (kind: AccountKind) => {
      setAccountFormFeedback(null);
      setAccountFormLockedType(true);
      // Let the type picker Modal dismiss before presenting the form sheet.
      setTimeout(() => {
        setAccountForm(createNewAccountForm(accounts.length, kind));
      }, 280);
    },
    [accounts.length],
  );

  /** Plaid bank-sync flow (preview data until the backend exists). */
  const handleConnectBank = useCallback(() => {
    // Let the sheet Modal dismiss before presenting the flow.
    setTimeout(() => router.push('/connect-bank'), 280);
  }, [router]);

  const closeAccountForm = useCallback(() => {
    setAccountForm(null);
    setAccountFormLockedType(false);
    setAccountFormFeedback(null);
  }, []);

  const saveAccount = useCallback(async () => {
    if (!accountForm) return;
    setSavingAccount(true);
    setAccountFormFeedback(null);
    try {
      await ensureDbReady();
      const result = await saveSimulatedAccountForm(accountForm);
      if (isFormSaveSuccess(result)) {
        const accountId = accountForm.id;
        closeAccountForm();
        dataEvents.emit();
        await load();
        router.push({ pathname: '/account-detail', params: { accountId } });
        return;
      }
      setAccountFormFeedback(result);
    } finally {
      setSavingAccount(false);
    }
  }, [accountForm, closeAccountForm, load, router]);

  /* ── Manage modes (one section at a time) ── */

  const toggleManagingAccounts = useCallback(() => {
    tapHaptic();
    setManagingGoals(false);
    setSelectedGoalIds([]);
    setManagingAccounts((prev) => {
      if (prev) setSelectedAccountIds([]);
      return !prev;
    });
  }, []);

  const toggleManagingGoals = useCallback(() => {
    tapHaptic();
    setManagingAccounts(false);
    setSelectedAccountIds([]);
    setManagingGoals((prev) => {
      if (prev) setSelectedGoalIds([]);
      return !prev;
    });
  }, []);

  const toggleIn = (setter: typeof setSelectedAccountIds) => (id: string) => {
    tapHaptic();
    setter((prev) => (prev.includes(id) ? prev.filter((entry) => entry !== id) : [...prev, id]));
  };

  const handleConfirmDeleteAccounts = useCallback(async () => {
    if (deletingAccounts || selectedAccountIds.length === 0) return;
    const ids = [...selectedAccountIds];
    setConfirmDeleteAccountsVisible(false);
    setDeletingAccounts(true);
    try {
      await Promise.all(ids.map((id) => deleteSimulatedAccount(id)));
      setSelectedAccountIds([]);
      setManagingAccounts(false);
      successHaptic();
      dataEvents.emit();
      await load();
    } finally {
      setDeletingAccounts(false);
    }
  }, [deletingAccounts, load, selectedAccountIds]);

  const handleConfirmDeleteGoals = useCallback(async () => {
    if (deletingGoals || selectedGoalIds.length === 0) return;
    const ids = [...selectedGoalIds];
    setConfirmDeleteGoalsVisible(false);
    setDeletingGoals(true);
    try {
      await Promise.all(ids.map((id) => deleteSavingsGoal(id)));
      setSelectedGoalIds([]);
      setManagingGoals(false);
      successHaptic();
      dataEvents.emit();
      await load();
    } finally {
      setDeletingGoals(false);
    }
  }, [deletingGoals, load, selectedGoalIds]);

  const handleAccountsDragEnd = useCallback(({ data }: { data: SimulatedAccount[] }) => {
    setAccountsDragging(false);
    setAccounts((prev) => {
      const next = mergeVisibleAccountsOrder(prev, data);
      if (next.length === prev.length && next.every((a, i) => a.id === prev[i]?.id)) return prev;
      void persistSimulatedAccountsDisplayOrder(next);
      return next;
    });
  }, []);

  /* ── Goals: create ── */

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
        await load();
        return;
      }
      setGoalFormFeedback(result);
    } finally {
      setSavingGoal(false);
    }
  }, [closeGoalForm, goalForm, isLight, load]);

  /* ── Derived numbers ── */

  // Smallest balance left first: the next win is at the top.
  // Closest to done first, then under way, then not started; reached goals last.
  const sortedGoals = useMemo(() => {
    const progressOf = (goal: (typeof goals)[number]) =>
      (goal.targetAmount ?? 0) > 0 ? (goal.currentAmount ?? 0) / (goal.targetAmount ?? 0) : 0;
    return [...goals].sort((a, b) => {
      const pa = progressOf(a);
      const pb = progressOf(b);
      const doneA = pa >= 1 ? 1 : 0;
      const doneB = pb >= 1 ? 1 : 0;
      if (doneA !== doneB) return doneA - doneB;
      return pb - pa;
    });
  }, [goals]);

  const goalTotals = useMemo(() => {
    const all = buildGoalProgressions(goals);
    return {
      saved: all.reduce((sum, goal) => sum + Math.min(goal.currentAmount, goal.targetAmount), 0),
      target: all.reduce((sum, goal) => sum + goal.targetAmount, 0),
      count: all.length,
      reached: all.filter((goal) => goal.completed).length,
    };
  }, [goals]);

  const listedAccounts = useMemo(() => accounts.filter((a) => !a.hidden), [accounts]);
  const liquidAccounts = useMemo(() => listedAccounts.filter((a) => isLiquid(a.kind)), [listedAccounts]);
  const creditAccounts = useMemo(() => listedAccounts.filter((a) => !isLiquid(a.kind)), [listedAccounts]);
  const orderedAccounts = useMemo(() => [...liquidAccounts, ...creditAccounts], [liquidAccounts, creditAccounts]);

  const liquidCash = liquidAccounts.reduce((sum, a) => sum + a.balance, 0);
  const creditTotal = creditAccounts.reduce((sum, a) => sum + a.balance, 0);
  const netWorth = liquidCash + creditTotal;
  const creditUsed = creditAccounts.reduce((sum, a) => sum + Math.max(0, -a.balance), 0);
  const netWorthSeries = useMemo(
    () =>
      listedAccounts.length === 0
        ? []
        : buildNetWorthDailySeries('accounts_only', netWorth, listedAccounts, 0, trendTx, new Date(), 30).map(
            (point) => point.value,
          ),
    [listedAccounts, netWorth, trendTx],
  );
  const netWorthPct = useMemo(() => {
    if (netWorthSeries.length < 2) return null;
    const first = netWorthSeries[0] ?? 0;
    const last = netWorthSeries[netWorthSeries.length - 1] ?? 0;
    if (first === 0 || Math.abs(last - first) < 0.01) return null;
    const pct = ((last - first) / Math.abs(first)) * 100;
    return Number.isFinite(pct) ? pct : null;
  }, [netWorthSeries]);

  const money = (value: number) => (hideBalances ? MASK : signedMoney(value));

  /* ── Rows ── */

  const renderAccountRow = (account: SimulatedAccount, isLast: boolean, interactive = true) => {
    const selected = selectedAccountIds.includes(account.id);
    const title = accountBalanceDisplayName(account) || 'Compte';
    const meta = accountMeta(account);
    const row = (
      <ListRow
        key={account.id}
        leading={managingAccounts ? <SelectWell selected={selected} /> : <View style={styles.logoSlot}><InstitutionMark account={account} size={CARD_NETWORK_RE.test(`${account.institution ?? ''} ${account.name}`) ? 40 : 36} tile /></View>}
        title={title}
        subtitle={meta}
        subtitleAbove
        value={money(account.balance)}
        // The minus already says it is owed; colour stays off the amount.
        valueColor={colors.text}
        large
        valueOnTitleLine
        trailing={
          managingAccounts && listedAccounts.length > 1 ? (
            <View style={styles.dragHandle}>
              <Text style={[styles.manageValue, { color: colors.textMuted }]}>{money(account.balance)}</Text>
              <AppIcon family="ionicons" name="reorder-two" size={20} color={colors.textMuted} />
            </View>
          ) : undefined
        }
        isLast={isLast}
        onPress={
          interactive
            ? () => router.push({ pathname: '/account-detail', params: { accountId: account.id } })
            : undefined
        }
      />
    );
    return row;
  };

  const renderSortableAccount = useCallback<SortableGridRenderItem<SimulatedAccount>>(
    ({ item, index }) => (
      <Sortable.Touchable onTap={() => toggleIn(setSelectedAccountIds)(item.id)}>
        <ListCard>{renderAccountRow(item, true, false)}</ListCard>
      </Sortable.Touchable>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [colors, hideBalances, listedAccounts.length, managingAccounts, selectedAccountIds],
  );

  const addAccountRow = (
    <ListRow
      leading={<View style={styles.logoSlot}><IconWell icon="add" color={colors.text} /></View>}
      title={listedAccounts.length === 0 ? 'Créer un compte' : 'Ajouter un compte'}
      isLast
      large
      onPress={openAddAccount}
    />
  );

  return (
    <PageTransition animate={false}>
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        <ScrollView
          ref={pageScrollRef}
          style={styles.screen}
          contentContainerStyle={{
            paddingBottom: insets.bottom + FLOATING_NAV_CONTENT_PADDING,
            paddingHorizontal: PAGE_PADDING_HORIZONTAL,
          }}
          scrollEnabled={!accountsDragging}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
          }
          showsVerticalScrollIndicator={false}
        >
          <PageHeader
            topInset={insets.top}
            title="Portefeuille"
            trailing={
              <HeaderIconButton
                icon={hideBalances ? 'eye-off-outline' : 'eye-outline'}
                active={hideBalances}
                accessibilityLabel={hideBalances ? 'Afficher les soldes' : 'Masquer les soldes'}
                onPress={() => {
                  tapHaptic();
                  setHideBalances((value) => !value);
                }}
              />
            }
          />

          {hasLoaded ? (
          <>
          <Reveal index={0} style={styles.section}>
            <NetWorthOverview
              amount={signedMoney(Math.round(netWorth))}
              trend={
                netWorthPct != null
                  ? `${netWorthPct >= 0 ? '+' : '−'}${Math.abs(netWorthPct).toFixed(1).replace('.', ',')} % · 30 j`
                  : null
              }
              trendUp={(netWorthPct ?? 0) >= 0}
              series={netWorthSeries}
              assets={formatCompactCurrency(Math.round(liquidCash))}
              debts={creditUsed > 0 ? formatCompactCurrency(Math.round(creditUsed)) : null}
              assetsValue={liquidCash}
              debtsValue={creditUsed}
              hidden={hideBalances}
            />
          </Reveal>

          <Reveal index={1} style={styles.section}>
            <SectionLabel
              title="Comptes"
              trailing={
                listedAccounts.length > 0 ? (
                  <View style={styles.headerActions}>
                    <TextAction
                      label={managingAccounts ? 'Terminé' : 'Modifier'}
                      onPress={toggleManagingAccounts}
                    />
                  </View>
                ) : undefined
              }
            />
            {managingAccounts ? (
              <>
                <View>
                  <Sortable.Grid
                    columns={1}
                    data={listedAccounts}
                    keyExtractor={(item) => item.id}
                    renderItem={renderSortableAccount}
                    rowGap={spacing.sm}
                    itemEntering={null}
                    sortEnabled={listedAccounts.length > 1}
                    dragActivationDelay={ACCOUNT_DRAG_ACTIVATION_MS}
                    activeItemScale={1.02}
                    activeItemOpacity={0.96}
                    inactiveItemOpacity={1}
                    inactiveItemScale={1}
                    overDrag="vertical"
                    onDragStart={() => {
                      tapHaptic();
                      setAccountsDragging(true);
                    }}
                    onDragEnd={handleAccountsDragEnd}
                  />
                </View>
                <Text style={[styles.hint, { color: colors.textMuted }]}>
                  Touche pour sélectionner · maintiens pour réordonner
                </Text>
                <DeleteButton
                  isLight={isLight}
                  count={selectedAccountIds.length}
                  busy={deletingAccounts}
                  noun="compte"
                  onPress={() => setConfirmDeleteAccountsVisible(true)}
                />
              </>
            ) : (
              <>
                {/* One list: liquid accounts first, credit cards last (the row already says « Crédit ··9104 »). */}
                {/* Inset grouped list: accounts then « Ajouter », one card. */}
                {/* Chaque compte dans son propre conteneur, « Ajouter » aussi. */}
                <View style={styles.cardStack}>
                  {orderedAccounts.map((account) => (
                    <ListCard key={account.id}>{renderAccountRow(account, true)}</ListCard>
                  ))}
                  <ListCard>{addAccountRow}</ListCard>
                </View>
              </>
            )}
          </Reveal>

          <Reveal index={2} style={styles.section}>
            <SectionLabel
              title="Objectifs"
              trailing={
                <View style={styles.sectionActions}>
                  {goals.length > 0 ? (
                    <TextAction label={managingGoals ? 'Terminé' : 'Modifier'} onPress={toggleManagingGoals} />
                  ) : null}
                </View>
              }
            />
            {goalTotals.count > 1 && !managingGoals ? (
              <View style={styles.goalSummary}>
                <GoalsOverview {...goalTotals} hidden={hideBalances} onPress={() => router.push('/savings-goals')} />
              </View>
            ) : null}
            {
              // Cartes imbriquées, comme les prêts ; « Ajouter » est la dernière tuile.
              <ListCard nested>
                {sortedGoals.map((goal, index) => (
                  <View key={goal.id}>
                    <GoalWideCard
                      grouped
                      isLast={managingGoals && index === sortedGoals.length - 1}
                      name={goal.name}
                      icon={<UserPickedIconWell icon={resolveSavingsGoalDisplayIcon(goal)} size={32} />}
                      saved={goal.currentAmount ?? 0}
                      target={goal.targetAmount ?? 0}
                      hidden={hideBalances}
                      selecting={managingGoals}
                      selected={selectedGoalIds.includes(goal.id)}
                      onPress={() =>
                        managingGoals
                          ? toggleIn(setSelectedGoalIds)(goal.id)
                          : router.push({ pathname: '/goal-detail', params: { goalId: goal.id } })
                      }
                    />
                  </View>
                ))}
                {!managingGoals ? (
                  <AddWideCard grouped label={goals.length === 0 ? 'Créer un objectif' : 'Ajouter un objectif'} onPress={openNewGoalForm} />
                ) : null}
              </ListCard>
            }
            {managingGoals ? (
              <DeleteButton
                isLight={isLight}
                count={selectedGoalIds.length}
                busy={deletingGoals}
                noun="objectif"
                onPress={() => setConfirmDeleteGoalsVisible(true)}
              />
            ) : null}
          </Reveal>

          <Reveal index={3} style={styles.section}>
            <SectionLabel
              title="Prêts et obligations"
              trailing={
                loans.length > 0 ? <TextAction label="Tout voir" onPress={() => router.push('/loans')} /> : undefined
              }
            />
            {/* Même présentation que les objectifs : résumé, puis une liste groupée avec « Ajouter » en dernier. */}
            {loans.length > 1 ? (
              <View style={styles.goalSummary}>
                <LoansOverview
                  remaining={loans.reduce((sum, loan) => sum + Math.max(0, loan.balanceRemaining), 0)}
                  principal={loans.reduce((sum, loan) => sum + loan.principal, 0)}
                  count={loans.length}
                  paidOff={loans.length - activeLoans.length}
                  hidden={hideBalances}
                  onPress={() => router.push('/loans')}
                />
              </View>
            ) : null}
            <ListCard nested>
              {activeLoans.map((loan) => (
                <LoanWideCard
                  key={loan.id}
                  grouped
                  name={formatLoanObligationName(loan)}
                  icon={<UserPickedIconWell icon={resolveLoanIcon(loan)} size={34} iconSize={17} noBackground wellGlyphWhite />}
                  principal={loan.principal}
                  remaining={loan.balanceRemaining}
                  hidden={hideBalances}
                  onPress={() => router.push({ pathname: '/loan-detail', params: { loanId: loan.id } })}
                />
              ))}
              <AddWideCard
                grouped
                label="Ajouter un prêt"
                onPress={() => {
                  tapHaptic();
                  setLoanFormOpen(true);
                }}
              />
            </ListCard>
          </Reveal>

          </>
          ) : null}

        </ScrollView>

        <ConfirmDeleteModal
          visible={confirmDeleteAccountsVisible}
          title={
            selectedAccountIds.length === 1
              ? 'Supprimer ce compte ?'
              : `Supprimer ${selectedAccountIds.length} comptes ?`
          }
          message="Les transactions existantes restent dans l'historique général."
          confirmLabel={selectedAccountIds.length === 1 ? 'Supprimer' : 'Supprimer la sélection'}
          onConfirm={() => void handleConfirmDeleteAccounts()}
          onCancel={() => setConfirmDeleteAccountsVisible(false)}
        />

        <ConfirmDeleteModal
          visible={confirmDeleteGoalsVisible}
          title={
            selectedGoalIds.length === 1
              ? 'Supprimer cet objectif d’épargne ?'
              : `Supprimer ${selectedGoalIds.length} objectifs d’épargne ?`
          }
          message="Les transactions liées restent dans l’historique."
          confirmLabel={selectedGoalIds.length === 1 ? 'Supprimer' : 'Supprimer la sélection'}
          onConfirm={() => void handleConfirmDeleteGoals()}
          onCancel={() => setConfirmDeleteGoalsVisible(false)}
        />

        <LoanFormSheet visible={loanFormOpen} accounts={accounts} onClose={() => setLoanFormOpen(false)} />

        <AddAccountSheet
          visible={accountTypePickerVisible}
          onClose={() => setAccountTypePickerVisible(false)}
          onSelectKind={handleSelectAccountType}
          onConnectBank={handleConnectBank}
        />


        <SimulatedAccountFormModal
          form={accountForm}
          setForm={setAccountForm}
          saving={savingAccount}
          onDismiss={closeAccountForm}
          onSave={() => void saveAccount()}
          feedback={accountFormFeedback}
          lockedType={accountFormLockedType}
        />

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

function TextAction({ label, onPress }: { label: string; onPress: () => void }) {
  return <PillButton label={label} onPress={onPress} />;
}

function DeleteButton({
  isLight,
  count,
  busy,
  noun,
  onPress,
}: {
  isLight: boolean;
  count: number;
  busy: boolean;
  noun: string;
  onPress: () => void;
}) {
  const disabled = busy || count === 0;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={() => {
        tapHaptic();
        onPress();
      }}
      style={({ pressed }) => [
        subtleDeleteButtonStyle(isLight, { alignSelf: 'stretch' }),
        styles.deleteButton,
        pressed && { opacity: 0.82 },
        disabled && { opacity: 0.55 },
      ]}
    >
      <AppIcon family="ionicons" name="trash-outline" size={16} color={destructiveIconColor(isLight)} />
      <Text style={destructiveTextActionStyle(isLight)}>
        {busy
          ? 'Suppression…'
          : count === 0
            ? `Sélectionne des ${noun}s`
            : `Supprimer ${count} ${noun}${count > 1 ? 's' : ''}`}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  section: { marginBottom: SECTION_GAP + spacing.sm },
  sectionActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cardStack: { gap: spacing.sm },
  /** 44×44 target centred on the 28pt chevron (row padding is 14, so 14 − 8 = 6 from the edge). */
  cardGap: { marginBottom: spacing.md },
  subLabel: {
    ...typographyKit.metaMedium,
    fontSize: 13.5,
    lineHeight: 18,
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  hint: { ...typographyKit.metaMedium, fontSize: 11, marginTop: spacing.sm, paddingHorizontal: 2 },
  goalSummary: { marginBottom: 10 },
  loanGrid: { flexDirection: 'column', gap: spacing.md },
  loanCell: { width: '100%' },
  logoSlot: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  dragHandle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  manageValue: { ...typographyKit.metaSemibold, fontSize: 13 },
  deleteButton: { marginTop: spacing.md },
});
