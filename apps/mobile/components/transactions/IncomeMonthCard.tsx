/**
 * Activité summary on the Revenus tab, same look as `SpendIncomeRatioCard`: income received this
 * month and how it compares with last month, then the last 6 months as bars (this month in green,
 * the others neutral, a dashed line at the average) so the trend reads at a glance, then the
 * monthly average and the best month. Tapping it opens the analysis.
 */
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppIcon } from '@/components/icons/AppIcon';
import { FitText, ListCard, PressScale, withAlpha } from '@/components/kit';
import { SummaryStat } from '@/components/transactions/SpendIncomeRatioCard';
import { jakartaRegularText, jakartaSemiboldText, moneyAmountTypography, typographyKit } from '@/constants/theme';
import { BUDGET_NEAR } from '@/lib/budgetTone';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import { tapHaptic } from '@/lib/haptics';
import { useAppTheme } from '@/lib/themeContext';
import type { Transaction } from '@/types';

const MONTHS = 6;
const CHART_HEIGHT = 84;
const MONTH_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** « YYYY-MM » `offset` months before `monthKey`, with its short French name. */
function monthBefore(monthKey: string, offset: number): { key: string; short: string } {
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(year, month - 1 - offset, 1);
  return {
    key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`,
    short: MONTH_SHORT[date.getMonth()],
  };
}

export function IncomeMonthCard({
  transactions,
  monthKey,
  dayKeyOf,
}: {
  transactions: readonly Transaction[];
  /** « YYYY-MM » of the month to summarize. */
  monthKey: string;
  /** Local day key (« YYYY-MM-DD ») of a transaction date. */
  dayKeyOf: (date: string) => string;
}) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const months = useMemo(() => {
    const list = Array.from({ length: MONTHS }, (_, i) => ({ ...monthBefore(monthKey, MONTHS - 1 - i), total: 0 }));
    const index = new Map(list.map((m, i) => [m.key, i]));
    for (const tx of transactions) {
      if (tx.type !== 'income') continue;
      const i = index.get(dayKeyOf(tx.date).slice(0, 7));
      if (i != null) list[i].total += Math.abs(tx.amount);
    }
    return list;
  }, [dayKeyOf, monthKey, transactions]);

  const total = months[MONTHS - 1].total;
  const previous = months[MONTHS - 2].total;
  // Average over the past months that had income (this month is still running).
  const past = months.slice(0, -1).filter((m) => m.total > 0);
  const average = past.length > 0 ? past.reduce((sum, m) => sum + m.total, 0) / past.length : 0;
  const best = months.reduce((top, m) => (m.total > top.total ? m : top), months[0]);
  const peak = Math.max(1, ...months.map((m) => m.total), average);

  // Up is good news (green); down only asks for attention (amber, never red).
  const change = previous > 0 ? Math.round(((total - previous) / previous) * 100) : null;
  const up = change != null && change >= 0;
  const tone = up ? colors.accentGreen : BUDGET_NEAR;

  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={`Revenus ce mois : ${formatDisplayMoneyAbsolute(total)}. Moyenne ${formatDisplayMoneyAbsolute(Math.round(average))} par mois. Voir l’analyse`}
      scaleTo={0.98}
      onPress={() => {
        tapHaptic();
        router.push('/transactions-insights');
      }}
    >
      <ListCard padding={16}>
        <View style={styles.headRow}>
          <View style={styles.headCopy}>
            <FitText style={[styles.eyebrow, { color: colors.textMuted }]}>Revenus du mois</FitText>
            <FitText
              style={[moneyAmountTypography({ tier: 'stat', fontSize: 23 }), { color: colors.text }]}
              fontSize={23}
              lineHeight={29}
              minScale={0.6}
            >
              {`${total > 0 ? '+' : ''}${formatDisplayMoneyAbsolute(Math.round(total))}`}
            </FitText>
          </View>
          {change != null ? (
            <View style={[styles.pill, { backgroundColor: withAlpha(tone, 0.16) }]}>
              <AppIcon family="ionicons" name={up ? 'trending-up' : 'trending-down'} size={13} color={tone} />
              <Text style={[styles.pillText, { color: tone }]}>{`${up ? '+' : '−'}${Math.abs(change)} % vs mois passé`}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.chart} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {average > 0 ? (
            <View
              pointerEvents="none"
              style={[styles.average, { bottom: Math.round((average / peak) * CHART_HEIGHT), borderColor: colors.textMuted }]}
            />
          ) : null}
          {months.map((m, i) => (
            <View key={m.key} style={styles.barCol}>
              <View
                style={[
                  styles.bar,
                  {
                    height: m.total > 0 ? Math.max(4, Math.round((m.total / peak) * CHART_HEIGHT)) : 3,
                    backgroundColor:
                      i === MONTHS - 1 ? colors.accentGreen : m.total > 0 ? colors.borderStrong : colors.borderSubtle,
                  },
                ]}
              />
            </View>
          ))}
        </View>
        <View style={styles.labels}>
          {months.map((m, i) => (
            <Text
              key={m.key}
              style={[
                styles.monthLabel,
                i === MONTHS - 1 ? jakartaSemiboldText : jakartaRegularText,
                { color: i === MONTHS - 1 ? colors.text : colors.textMuted },
              ]}
              numberOfLines={1}
            >
              {m.short}
            </Text>
          ))}
        </View>

        <View style={styles.stats}>
          <SummaryStat
            label="Moyenne / mois"
            value={average > 0 ? formatDisplayMoneyAbsolute(Math.round(average)) : '—'}
            dot={colors.textMuted}
          />
          <SummaryStat
            label={best.total > 0 ? `Meilleur mois · ${best.short}` : 'Meilleur mois'}
            value={best.total > 0 ? formatDisplayMoneyAbsolute(Math.round(best.total)) : '—'}
            dot={colors.accentGreen}
          />
        </View>
      </ListCard>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  headCopy: { flexShrink: 1, flexGrow: 1, minWidth: 0 },
  eyebrow: { ...typographyKit.eyebrow, fontSize: 11, letterSpacing: 0.6, marginBottom: 2 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 28, paddingHorizontal: 11, borderRadius: 14, flexShrink: 0 },
  pillText: { ...typographyKit.metaSemibold, fontSize: 12.5, lineHeight: 16 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: CHART_HEIGHT, marginTop: 16, gap: 10 },
  barCol: { flexGrow: 1, flexBasis: 0, alignItems: 'center', justifyContent: 'flex-end', height: CHART_HEIGHT },
  bar: { alignSelf: 'stretch', borderRadius: 6 },
  // Dashed average line across the bars.
  average: { position: 'absolute', left: 0, right: 0, height: 0, borderTopWidth: 1, borderStyle: 'dashed', opacity: 0.6 },
  labels: { flexDirection: 'row', gap: 10, marginTop: 6 },
  monthLabel: { flexGrow: 1, flexBasis: 0, textAlign: 'center', fontSize: 11.5, lineHeight: 15 },
  stats: { flexDirection: 'row', gap: 16, marginTop: 14 },
});
