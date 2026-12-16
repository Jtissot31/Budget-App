/**
 * « Prêts » — every loan in one grouped card, with a total overview when there are
 * several. Loads its own data so any page (Budget) can drop it in.
 */
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AddWideCard, LoanWideCard, LoansOverview } from '@/components/dashboard/HomeUpcoming';
import { ListCard, SectionLabel } from '@/components/kit';
import { LoanFormSheet } from '@/components/loans/LoanFormSheet';
import { UserPickedIconWell } from '@/components/UserPickedIconWell';
import { getLoans, getSimulatedAccounts } from '@/lib/db';
import { dataEvents } from '@/lib/events';
import { ensureDbReady } from '@/lib/init';
import { resolveLoanIcon } from '@/lib/loanIcons';
import { formatLoanObligationName } from '@/lib/loanPresentation';
import type { Loan, SimulatedAccount } from '@/types';

export function LoansSection() {
  const router = useRouter();
  const [loans, setLoans] = useState<Loan[]>([]);
  const [accounts, setAccounts] = useState<SimulatedAccount[]>([]);
  const [formOpen, setFormOpen] = useState(false);

  // Reload on any data change (a loan added from its sheet, a payment recorded elsewhere).
  useEffect(() => {
    let alive = true;
    const run = async () => {
      await ensureDbReady();
      const [nextLoans, nextAccounts] = await Promise.all([getLoans(), getSimulatedAccounts()]);
      if (!alive) return;
      setLoans(nextLoans);
      setAccounts(nextAccounts);
    };
    void run();
    const unsubscribe = dataEvents.subscribe(() => void run());
    return () => {
      alive = false;
      unsubscribe();
    };
  }, []);

  const totals = useMemo(
    () => ({
      remaining: loans.reduce((sum, loan) => sum + Math.max(0, loan.balanceRemaining), 0),
      principal: loans.reduce((sum, loan) => sum + loan.principal, 0),
      count: loans.length,
      paidOff: loans.filter((loan) => loan.principal > 0 && loan.balanceRemaining <= 0.005).length,
    }),
    [loans],
  );
  const sorted = useMemo(
    () => [...loans].sort((a, b) => Math.max(0, a.balanceRemaining) - Math.max(0, b.balanceRemaining)),
    [loans],
  );

  return (
    <View>
      <SectionLabel title="Prêts" />
      {totals.count > 1 ? (
        <View style={styles.overview}>
          <LoansOverview {...totals} onPress={() => router.push('/loans')} />
        </View>
      ) : null}
      <ListCard nested>
        {sorted.map((loan) => (
          <View key={loan.id}>
            <LoanWideCard
              grouped
              name={formatLoanObligationName(loan)}
              icon={<UserPickedIconWell icon={resolveLoanIcon(loan)} size={34} iconSize={17} noBackground wellGlyphWhite />}
              principal={loan.principal}
              remaining={loan.balanceRemaining}
              onPress={() => router.push({ pathname: '/loan-detail', params: { loanId: loan.id } })}
            />
          </View>
        ))}
        <AddWideCard grouped label={loans.length === 0 ? 'Créer un prêt' : 'Ajouter un prêt'} onPress={() => setFormOpen(true)} />
      </ListCard>
      <LoanFormSheet visible={formOpen} accounts={accounts} onClose={() => setFormOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  overview: { marginBottom: 10 },
});
