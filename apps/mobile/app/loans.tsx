/**
 * Prêts — the hub the Wallet loans card opens: what is left overall, what goes out each month,
 * the next loan to be paid off, then every loan (smallest balance first) and the ones already repaid.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddWideCard, LoanWideCard, LoansOverview } from '@/components/dashboard/HomeUpcoming';
import {
  FixedScreenHeader,
  fixedHeaderScreenStyle,
  fixedHeaderScrollStyle,
} from '@/components/FixedScreenHeader';
import { IconWell, ListCard, ListRow, Reveal, SECTION_GAP, SectionLabel } from '@/components/kit';
import { LoanFormSheet } from '@/components/loans/LoanFormSheet';
import { PageTransition } from '@/components/PageTransition';
import { UserPickedIconWell } from '@/components/UserPickedIconWell';
import { PAGE_PADDING_HORIZONTAL, spacing } from '@/constants/theme';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import { getLoans, getSimulatedAccounts } from '@/lib/db';
import { dataEvents } from '@/lib/events';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import { resolveLoanIcon } from '@/lib/loanIcons';
import { formatLoanObligationName } from '@/lib/loanPresentation';
import { useAppTheme } from '@/lib/themeContext';
import type { Loan, SimulatedAccount } from '@/types';

const PAID_OFF_EPSILON = 0.005;

function isPaidOff(loan: Loan): boolean {
  return loan.principal > 0 && loan.balanceRemaining <= PAID_OFF_EPSILON;
}

/** Months of payments left at the current monthly payment, or null when it is not known. */
function monthsLeft(loan: Loan): number | null {
  if (!(loan.monthlyPayment > 0)) return null;
  return Math.ceil(Math.max(0, loan.balanceRemaining) / loan.monthlyPayment);
}

function monthsLabel(months: number): string {
  if (months < 12) return `${months} mois`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const yearsText = `${years} an${years > 1 ? 's' : ''}`;
  return rest > 0 ? `${yearsText} et ${rest} mois` : yearsText;
}

export default function LoansScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const [loans, setLoans] = useState<Loan[]>([]);
  const [accounts, setAccounts] = useState<SimulatedAccount[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [formOpen, setFormOpen] = useState(false);

  const load = useCallback(async () => {
    const [nextLoans, nextAccounts] = await Promise.all([getLoans(), getSimulatedAccounts()]);
    setLoans(nextLoans);
    setAccounts(nextAccounts);
  }, []);

  useEffect(() => {
    void load();
    return dataEvents.subscribe(() => void load());
  }, [load]);
  useRefreshOnFocus(load);

  const active = useMemo(
    () =>
      loans
        .filter((loan) => !isPaidOff(loan))
        .sort((a, b) => Math.max(0, a.balanceRemaining) - Math.max(0, b.balanceRemaining)),
    [loans],
  );
  const repaid = useMemo(() => loans.filter(isPaidOff), [loans]);

  const totals = useMemo(
    () => ({
      remaining: loans.reduce((sum, loan) => sum + Math.max(0, loan.balanceRemaining), 0),
      principal: loans.reduce((sum, loan) => sum + loan.principal, 0),
      count: loans.length,
      paidOff: repaid.length,
    }),
    [loans, repaid.length],
  );

  const monthly = useMemo(
    () => active.reduce((sum, loan) => sum + Math.max(0, loan.monthlyPayment), 0),
    [active],
  );

  // The next win: the loan that will be repaid first at its current payment.
  const nextWin = useMemo(() => {
    let best: { loan: Loan; months: number } | null = null;
    for (const loan of active) {
      const months = monthsLeft(loan);
      if (months == null) continue;
      if (!best || months < best.months) best = { loan, months };
    }
    return best;
  }, [active]);

  const openLoan = (loan: Loan) => router.push({ pathname: '/loan-detail', params: { loanId: loan.id } });

  const renderLoan = (loan: Loan) => (
    <LoanWideCard
      key={loan.id}
      name={formatLoanObligationName(loan)}
      icon={<UserPickedIconWell icon={resolveLoanIcon(loan)} size={34} iconSize={17} noBackground wellGlyphWhite />}
      principal={loan.principal}
      remaining={loan.balanceRemaining}
      onPress={() => openLoan(loan)}
    />
  );

  return (
    <PageTransition>
      <View style={[fixedHeaderScreenStyle, styles.screen, { backgroundColor: colors.background }]}>
        <FixedScreenHeader title="Prêts" onBack={() => router.back()} />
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
          {loans.length > 0 ? (
            <Reveal index={0} style={styles.section}>
              <LoansOverview {...totals} />
            </Reveal>
          ) : null}

          {active.length > 0 && (monthly > 0 || nextWin) ? (
            <Reveal index={1} style={styles.section}>
              <SectionLabel title="Remboursement" />
              <ListCard nested>
                {monthly > 0 ? (
                  <ListRow
                    leading={<IconWell icon="calendar-outline" />}
                    title="Versements par mois"
                    subtitle={`${active.length} prêt${active.length > 1 ? 's' : ''} en cours`}
                    value={formatDisplayMoneyAbsolute(monthly)}
                    isLast={!nextWin}
                  />
                ) : null}
                {nextWin ? (
                  <ListRow
                    leading={<IconWell icon="trophy-outline" color={colors.accentGreen} />}
                    title={formatLoanObligationName(nextWin.loan)}
                    subtitle={`Prochain remboursé · dans environ ${monthsLabel(nextWin.months)}`}
                    value={formatDisplayMoneyAbsolute(Math.max(0, nextWin.loan.balanceRemaining))}
                    valueSub="restant"
                    isLast
                    onPress={() => openLoan(nextWin.loan)}
                  />
                ) : null}
              </ListCard>
            </Reveal>
          ) : null}

          <Reveal index={2} style={styles.section}>
            <SectionLabel title="En cours" />
            <View style={styles.list}>
              {active.map(renderLoan)}
              <AddWideCard label={loans.length === 0 ? 'Créer un prêt' : 'Ajouter un prêt'} onPress={() => setFormOpen(true)} />
            </View>
          </Reveal>

          {repaid.length > 0 ? (
            <Reveal index={3} style={styles.section}>
              <SectionLabel title="Remboursés" />
              <View style={styles.list}>{repaid.map(renderLoan)}</View>
            </Reveal>
          ) : null}
        </ScrollView>

        <LoanFormSheet visible={formOpen} accounts={accounts} onClose={() => setFormOpen(false)} />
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
