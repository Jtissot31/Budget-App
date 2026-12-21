/**
 * Activité summary, in the same family as the « Valeur nette » card: what is left this month
 * (income minus expenses), how much of the income was kept, the tick meter (income green from
 * the left, expenses amber from the right), then income and expenses with their colour dots.
 * Transfers count on neither side: they only move money between accounts.
 * Tapping it opens the transactions analysis.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppIcon } from '@/components/icons/AppIcon';
import { FitText, ListCard, PressScale, withAlpha } from '@/components/kit';
import {
  jakartaRegularText,
  moneyAmountTypography,
  transactionRowAmountTypography,
  typographyKit,
} from '@/constants/theme';
import { BUDGET_NEAR } from '@/lib/budgetTone';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import { tapHaptic } from '@/lib/haptics';
import { useAppTheme } from '@/lib/themeContext';
import type { Transaction } from '@/types';

const TICK_WIDTH = 3;
const TICK_GAP = 3;
const METER_HEIGHT = 26;

export function SpendIncomeRatioCard({
  transactions,
  monthKey,
  dayKeyOf,
  includes,
  label = 'Solde du mois',
  pressable = true,
}: {
  transactions: readonly Transaction[];
  /** « YYYY-MM » of the month to summarize. */
  monthKey: string;
  /** Local day key (« YYYY-MM-DD ») of a transaction date. */
  dayKeyOf: (date: string) => string;
  /** Other period than a month (analysis: week, year): whether a day key is in it. */
  includes?: (dayKey: string) => boolean;
  label?: string;
  /** Activité: opens the analysis. Off on the analysis page itself. */
  pressable?: boolean;
}) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [meterWidth, setMeterWidth] = useState(0);
  const { income, expenses } = useMemo(() => {
    let incomeTotal = 0;
    let expenseTotal = 0;
    for (const tx of transactions) {
      const key = dayKeyOf(tx.date);
      if (includes ? !includes(key) : !key.startsWith(monthKey)) continue;
      if (tx.type === 'income') incomeTotal += Math.abs(tx.amount);
      else if (tx.type === 'expense') expenseTotal += Math.abs(tx.amount);
    }
    return { income: incomeTotal, expenses: expenseTotal };
  }, [dayKeyOf, includes, monthKey, transactions]);

  const net = income - expenses;
  const total = income + expenses;
  const tickCount = Math.max(0, Math.floor((meterWidth + TICK_GAP) / (TICK_WIDTH + TICK_GAP)));
  const bothSides = income > 0 && expenses > 0;
  // When both sides exist, one tick stays empty to separate the two colours.
  const fillable = bothSides ? tickCount - 1 : tickCount;
  // A side with money always keeps at least one tick, however small its share.
  const incomeTicks =
    total === 0
      ? 0
      : bothSides
        ? Math.min(fillable - 1, Math.max(1, Math.round((fillable * income) / total)))
        : income > 0
          ? fillable
          : 0;
  const expenseStart = bothSides ? incomeTicks + 1 : incomeTicks;
  // Share of the income kept; amber (never red) when more went out than came in.
  const kept = income > 0 ? Math.round((net / income) * 100) : null;
  const tone = net >= 0 ? colors.accentGreen : BUDGET_NEAR;
  const signed = `${net < 0 ? '−' : net > 0 ? '+' : ''}${formatDisplayMoneyAbsolute(Math.round(Math.abs(net)))}`;

  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={`Ce mois : revenus ${formatDisplayMoneyAbsolute(income)}, dépenses ${formatDisplayMoneyAbsolute(expenses)}. Voir l’analyse`}
      scaleTo={pressable ? 0.98 : 1}
      disabled={!pressable}
      onPress={() => {
        tapHaptic();
        router.push('/transactions-insights');
      }}
    >
      <ListCard padding={16}>
        <View style={styles.headRow}>
          <View style={styles.headCopy}>
            <FitText style={[styles.eyebrow, { color: colors.textMuted }]}>{label}</FitText>
            <FitText
              style={[moneyAmountTypography({ tier: 'stat', fontSize: 23 }), { color: colors.text }]}
              fontSize={23}
              lineHeight={29}
              minScale={0.6}
            >
              {signed}
            </FitText>
          </View>
          {kept != null ? (
            <View style={[styles.pill, { backgroundColor: withAlpha(tone, 0.16) }]}>
              <AppIcon family="ionicons" name={net >= 0 ? 'trending-up' : 'trending-down'} size={13} color={tone} />
              <Text style={[styles.pillText, { color: tone }]}>
                {net >= 0 ? `${kept} % gardé` : `${Math.abs(kept)} % de trop`}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.meter} onLayout={(event) => setMeterWidth(Math.floor(event.nativeEvent.layout.width))}>
          {Array.from({ length: tickCount }, (_, index) => {
            const color =
              total === 0
                ? colors.borderSubtle
                : index < incomeTicks
                  ? colors.accentGreen
                  : index >= expenseStart
                    ? BUDGET_NEAR
                    : 'transparent';
            return <View key={index} style={[styles.tick, { backgroundColor: color }]} />;
          })}
        </View>

        <View style={styles.stats}>
          <SummaryStat label="Revenus" value={`${income > 0 ? '+' : ''}${formatDisplayMoneyAbsolute(Math.round(income))}`} dot={colors.accentGreen} />
          <SummaryStat label="Dépenses" value={`${expenses > 0 ? '−' : ''}${formatDisplayMoneyAbsolute(Math.round(expenses))}`} dot={BUDGET_NEAR} />
        </View>
      </ListCard>
    </PressScale>
  );
}

/** `dot` is kept for call sites but no longer drawn: labels stay plain (no colour legend without a chart). */
export function SummaryStat({ label, value }: { label: string; value: string; dot?: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.stat}>
      <View style={styles.statLabel}>
        {/* Hierarchy: label regular, value semibold — the card's hero stays the only extra-bold figure. */}
        <Text style={[styles.sub, jakartaRegularText, { color: colors.textMuted }]} numberOfLines={1}>
          {label}
        </Text>
      </View>
      <FitText
        style={[transactionRowAmountTypography({ fontSize: 15, lineHeight: 20 }), { color: colors.text }]}
        fontSize={15}
        lineHeight={20}
        minScale={0.6}
      >
        {value}
      </FitText>
    </View>
  );
}

// Same metrics as `NetWorthOverview` (components/dashboard/HomeUpcoming.tsx).
const styles = StyleSheet.create({
  headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  headCopy: { flexShrink: 1, flexGrow: 1, minWidth: 0 },
  eyebrow: { ...typographyKit.eyebrow, fontSize: 11, letterSpacing: 0.6, marginBottom: 2 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 28,
    paddingHorizontal: 11,
    borderRadius: 14,
    flexShrink: 0,
  },
  pillText: { ...typographyKit.metaSemibold, fontSize: 12.5 },
  meter: { flexDirection: 'row', justifyContent: 'space-between', height: METER_HEIGHT, marginTop: 14 },
  tick: { width: TICK_WIDTH, height: METER_HEIGHT, borderRadius: TICK_WIDTH / 2 },
  stats: { flexDirection: 'row', gap: 16, marginTop: 12 },
  stat: { flexGrow: 1, flexBasis: 0, minWidth: 0, gap: 2 },
  statLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  sub: { fontSize: 12, lineHeight: 16, letterSpacing: 0 },
});
