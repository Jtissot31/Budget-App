/**
 * Budget tab category tile — 2-column grid card: animated ring around the
 * category icon, name, what's left (or how much over), and spent / limit.
 * Icons stay neutral; only the ring carries colour (amber from 90 %, red when over).
 */
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BudgetCategoryIcon } from '@/components/budget/BudgetCategoryIcon';
import { AppIcon } from '@/components/icons/AppIcon';
import { AnimatedBar, FitText, PressScale, RingGauge, withAlpha } from '@/components/kit';
import { jakartaSemiboldText, moneyAmountTypography } from '@/constants/theme';
import type { BudgetCategoryUiModel } from '@/lib/budgetCategoryModel';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import { tapHaptic } from '@/lib/haptics';
import { BUDGET_NEAR } from '@/lib/budgetTone';
import { useAppTheme } from '@/lib/themeContext';

type Props = {
  category: BudgetCategoryUiModel;
  selecting?: boolean;
  selected?: boolean;
  onPress: (id: string) => void;
  /** `row`: one wide card per line (ring, name and budget on the left, what's left on the right). */
  layout?: 'grid' | 'row';
  /** Row inside a shared ListCard: no own card. `isLast` is kept for callers; rows no longer draw hairlines. */
  grouped?: boolean;
  isLast?: boolean;
  /** Tuile un ton plus claire posée dans la carte (cartes imbriquées, couches tonales). */
  nested?: boolean;
};

/** Muted amber that sits well on the dark theme. */

export const BudgetCategoryTile = memo(function BudgetCategoryTile({
  category,
  selecting = false,
  selected = false,
  onPress,
  layout = 'grid',
  grouped = false,
  nested = false,
}: Props) {
  const { colors } = useAppTheme();
  const over = category.usage.isOverBudget;
  const left = category.limit - category.spent;
  const ratio = category.limit > 0 ? category.spent / category.limit : over ? 1 : 0;
  // Status lives on the ring only: green when healthy, amber near or over the limit.
  // Exactly at the limit (rent, phone paid in full) is fine — only « almost there » gets the amber ring.
  const nearLimit = !over && ratio >= 0.9 && ratio < 0.995;
  // Budget tab only: red once over the limit (Accueil and Copilote keep amber), amber from 90 %, green otherwise.
  const ringColor = over ? colors.danger : nearLimit ? BUDGET_NEAR : colors.accentGreen;
  const pct = Math.round(ratio * 100);
  // One number: what's left, or the overrun in red with a minus. Whole dollars — the meta line has the detail.
  // Over by a few cents still reads « −1$ », never « −0$ ».
  const leftAmount = formatDisplayMoneyAbsolute(over ? Math.max(1, Math.ceil(Math.abs(left))) : Math.round(Math.max(0, left)));
  const leftLabel = over ? `−${leftAmount}` : leftAmount;
  const ring = (
    <RingGauge progress={ratio} color={ringColor} size={layout === 'row' ? 48 : 54} stroke={4}>
      {/* Round tinted well — same shape as the savings-goal tile. */}
      <View style={[styles.iconWell, { backgroundColor: colors.surfaceElevated }]}>
        <BudgetCategoryIcon
          icon={category.icon}
          name={category.name}
          id={category.id}
          tint={colors.text}
          bare
          wellSize={34}
          glyphSize={17}
        />
      </View>
    </RingGauge>
  );
  const selectMark = (
    <AppIcon
      family="ionicons"
      name={selected ? 'checkmark-circle' : 'ellipse-outline'}
      size={22}
      color={selected ? colors.text : colors.textMuted}
    />
  );
  const accessibilityLabel = `${category.name}, ${formatDisplayMoneyAbsolute(category.spent)} sur ${formatDisplayMoneyAbsolute(category.limit)}, ${over ? 'dépassement de' : 'reste'} ${formatDisplayMoneyAbsolute(Math.abs(left))}`;
  const tileSurface = {
    backgroundColor: colors.containerBackground,
    borderColor: selected ? colors.text : colors.containerBorder,
  };

  if (layout === 'row') {
    // Same anatomy as « Où va ton argent » on Accueil: icon · name … amount, then a thin bar … percent.
    const barColor = over ? colors.danger : nearLimit ? BUDGET_NEAR : colors.text;
    return (
      <PressScale
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        scaleTo={0.98}
        onPress={() => {
          tapHaptic();
          onPress(category.id);
        }}
        style={[
          styles.row,
          nested
            ? [styles.rowNested, { backgroundColor: selected ? withAlpha(colors.text, 0.14) : colors.surfaceElevated }]
            : grouped
              ? [styles.rowGrouped, selected && { backgroundColor: colors.surfaceElevated }]
              : tileSurface,
        ]}
      >
        {/* Bare glyph, no well or frame — larger so it reads on its own. */}
        <View style={styles.rowIcon}>
          <BudgetCategoryIcon icon={category.icon} name={category.name} id={category.id} tint={colors.text} bare wellSize={36} glyphSize={24} />
        </View>
        <View style={styles.rowBody}>
          <View style={styles.rowLine}>
            <FitText style={[styles.rowName, jakartaSemiboldText, { color: colors.text }]}>{category.name}</FitText>
            {selecting ? (
              selectMark
            ) : (
              <Text
                style={[moneyAmountTypography({ tier: 'card', fontSize: 14 }), styles.rowAmount, { color: over ? colors.danger : colors.text }]}
                numberOfLines={1}
              >
                {leftLabel}
              </Text>
            )}
          </View>
          <View style={styles.rowLine}>
            <AnimatedBar
              progress={Math.min(1, ratio)}
              color={barColor}
              trackColor={colors.borderSubtle}
              height={5}
              style={styles.rowBar}
            />
            <Text style={[styles.rowPct, jakartaSemiboldText, { color: over ? colors.danger : colors.textMuted }]}>
              {`${pct} %`}
            </Text>
          </View>
        </View>
      </PressScale>
    );
  }
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      scaleTo={0.96}
      onPress={() => {
        tapHaptic();
        onPress(category.id);
      }}
      style={[styles.tile, tileSurface]}
    >
      <View style={styles.top}>
        {ring}
        {selecting ? (
          selectMark
        ) : (
          <Text style={[styles.pct, jakartaSemiboldText, { color: ringColor }]}>
            {`${pct} %`}
          </Text>
        )}
      </View>

      <FitText
        style={[styles.name, jakartaSemiboldText, { color: colors.text }]}
        fontSize={14}
        lineHeight={18}
        minScale={0.75}
      >
        {category.name}
      </FitText>

      <FitText
        style={[moneyAmountTypography({ tier: 'stat', fontSize: 22 }), { color: colors.text }]}
        fontSize={22}
        lineHeight={27}
        minScale={0.6}
      >
        {leftLabel}
      </FitText>
    </PressScale>
  );
});

const styles = StyleSheet.create({
  tile: {
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 2,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  pct: { fontSize: 12, lineHeight: 16 },
  iconWell: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  name: { letterSpacing: -0.2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  rowIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  rowBody: { flexShrink: 1, flexGrow: 1, minWidth: 0, gap: 6 },
  rowLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  rowBar: { flexGrow: 1, flexShrink: 1 },
  rowPct: { fontSize: 11, lineHeight: 14, minWidth: 38, textAlign: 'right' },
  // Grouped: the shared card draws the surface; the hairline starts under the name (48 ring + 14 gap + 14 pad).
  rowGrouped: { borderRadius: 0, borderWidth: 0 },
  rowNested: { borderRadius: 16, borderWidth: 0, paddingVertical: 12, paddingHorizontal: 14 },
  rowName: { fontSize: 14, flexShrink: 1, flexGrow: 1 },
  rowAmount: { flexShrink: 0 },
});
