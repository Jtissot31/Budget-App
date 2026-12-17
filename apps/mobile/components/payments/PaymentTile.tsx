import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { AppIcon } from '@/components/icons/AppIcon';
import { FitText, PressScale } from '@/components/kit';
import { CountdownTag, ShortfallChip, countdownLabel } from '@/components/payments/PaymentTags';
import { jakartaMediumText, jakartaSemiboldText, moneyAmountTypography } from '@/constants/theme';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import { tapHaptic } from '@/lib/haptics';

const SHORTFALL_AMBER = '#F59E0B';
import { useAppTheme } from '@/lib/themeContext';

/**
 * One payment, the same layout everywhere (the big « Prochain paiement » of Accueil):
 *   tags on top: shortfall on the left, day on the right;
 *   then logo · name over payment method · amount, all on one centre line.
 * `hero` is the larger featured size; `row` is compact: day over the amount,
 * shortfall under the name, smaller type and padding.
 */
export function PaymentTile({
  leading,
  name,
  subtitle,
  amount,
  amountColor,
  days,
  dateKey,
  shortfall = 0,
  size = 'row',
  onPress,
  accessibilityLabel,
  style,
  eyebrow,
}: {
  /** Small label above everything, e.g. « Prochain paiement ». */
  eyebrow?: string;
  leading: ReactNode;
  name: string;
  /** Payment method (« Visa · 9104 »), or « Payé · 3 déc. ». */
  subtitle?: string | null;
  /** Already signed, e.g. « −20,99$ ». */
  amount: string;
  amountColor?: string;
  /** Countdown tag; omitted (paid) when `days` is undefined. */
  days?: number;
  dateKey?: string;
  shortfall?: number;
  size?: 'hero' | 'row';
  onPress: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useAppTheme();
  const hero = size === 'hero';
  const showTag = days !== undefined;
  // A shortfall only matters when the payment is close: 7 days or less.
  const warn = shortfall > 0 && days !== undefined && days <= 7;
  const showTags = showTag || warn;

  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? `${name}, ${amount}`}
      scaleTo={0.98}
      onPress={() => {
        tapHaptic();
        onPress();
      }}
      style={[hero ? styles.hero : styles.row, style]}
    >
      {eyebrow ? <Text style={[styles.eyebrow, { color: colors.textMuted }]}>{eyebrow}</Text> : null}
      {hero && showTags ? (
        <View style={[styles.tags, hero ? styles.tagsHero : null]}>
          {warn ? <ShortfallChip amount={shortfall} /> : <View />}
          {days !== undefined ? <CountdownTag days={days} dateKey={dateKey} /> : null}
        </View>
      ) : null}
      <View style={styles.main}>
        {leading}
        <View style={styles.copy}>
          <FitText
            style={[styles.name, jakartaSemiboldText, { color: colors.text }]}
            fontSize={hero ? 16 : 14.5}
            lineHeight={hero ? 21 : 19}
            minScale={0.7}
          >
            {name}
          </FitText>
          {subtitle ? (
            <Text style={[styles.sub, jakartaMediumText, { color: colors.textMuted }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {hero ? (
        <Text
          style={[
            moneyAmountTypography(hero ? { tier: 'stat', fontSize: 22, lineHeight: 27 } : { tier: 'stat', fontSize: 17, lineHeight: 22 }),
            styles.amount,
            { color: amountColor ?? colors.text },
          ]}
          numberOfLines={1}
        >
          {amount}
        </Text>
        ) : (
          <View style={styles.rowRight}>
            {showTag ? (
              <View style={styles.rowDayLine}>
                {/* Compact rows: only the triangle, the amount missing is in the detail. */}
                {warn ? (
                  <AppIcon
                    family="ionicons"
                    name="warning"
                    size={13}
                    color={SHORTFALL_AMBER}
                  />
                ) : null}
                <Text style={[styles.rowDay, { color: colors.textSecondary }]} numberOfLines={1}>
                  {countdownLabel(days, dateKey)}
                </Text>
              </View>
            ) : null}
            <Text
              style={[
                moneyAmountTypography({ tier: 'stat', fontSize: 16, lineHeight: 21 }),
                { color: amountColor ?? colors.text },
              ]}
              numberOfLines={1}
            >
              {amount}
            </Text>
          </View>
        )}
      </View>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  hero: { padding: 16 },
  row: { paddingVertical: 12, paddingHorizontal: 14 },
  rowRight: { flexShrink: 0, alignItems: 'flex-end' },
  rowDayLine: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 2 },
  rowDay: { ...jakartaSemiboldText, fontSize: 12.5, lineHeight: 16 },
  eyebrow: { ...jakartaSemiboldText, fontSize: 12, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 10 },
  tags: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 },
  tagsHero: { marginBottom: 12 },
  main: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  copy: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  name: { letterSpacing: -0.2 },
  sub: { fontSize: 13, lineHeight: 17, marginTop: 1 },
  amount: { flexShrink: 0 },
});
