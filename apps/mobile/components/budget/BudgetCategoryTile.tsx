/**
 * Budget tab category tile — 2-column grid card: animated ring around the
 * category icon, name, what's left (or how much over), and spent / limit.
 * Icons stay neutral; only the ring carries colour (amber from 90 %, red when over).
 */
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BudgetCategoryIcon } from '@/components/budget/BudgetCategoryIcon';
import { AppIcon } from '@/components/icons/AppIcon';
import { FitText, PressScale, RingGauge } from '@/components/kit';
import { jakartaMediumText, jakartaSemiboldText, moneyAmountTypography } from '@/constants/theme';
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
  /** Row inside a shared ListCard (inset grouped list): no own card, hairline under it unless `isLast`. */
  grouped?: boolean;
  isLast?: boolean;
};

/** Muted amber that sits well on the dark theme. */

export const BudgetCategoryTile = memo(function BudgetCategoryTile({
  category,
  selecting = false,
  selected = false,
  onPress,
  layout = 'grid',
  grouped = false,
  isLast = false,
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
  // No minus sign: « −130 $ » read as a balance. The caption says which way it goes.
  const leftLabel = formatDisplayMoneyAbsolute(Math.abs(over ? left : Math.max(0, left)));
  // Read top to bottom as one phrase: « Dépassé de » 130 $, « Reste » 40 $.
  const leftCaption = over ? 'Dépassé de' : 'Reste';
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
          grouped
            ? [styles.rowGrouped, selected && { backgroundColor: colors.surfaceElevated }]
            : tileSurface,
        ]}
      >
        {grouped && !isLast ? (
          <View pointerEvents="none" style={[styles.rowDivider, { backgroundColor: colors.containerBorder }]} />
        ) : null}
        {ring}
        <View style={styles.rowCopy}>
          <Text style={[styles.rowName, jakartaSemiboldText, { color: colors.text }]} numberOfLines={2}>
            {category.name}
          </Text>
          <Text style={[styles.rowMeta, jakartaMediumText, { color: colors.textMuted }]} numberOfLines={1}>
            {`${formatDisplayMoneyAbsolute(category.spent)} sur ${formatDisplayMoneyAbsolute(category.limit)}`}
          </Text>
        </View>
        {selecting ? (
          selectMark
        ) : (
          <View style={styles.rowTrailing}>
            <Text style={[styles.pct, jakartaSemiboldText, { color: ringColor }]} numberOfLines={1}>{leftCaption}</Text>
            <Text style={[moneyAmountTypography({ tier: 'stat', fontSize: 18 }), styles.rowAmount, { color: colors.text }]} numberOfLines={1}>
              {leftLabel}
            </Text>
          </View>
        )}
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
    gap: 14,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  // Grouped: the shared card draws the surface; the hairline starts under the name (48 ring + 14 gap + 14 pad).
  rowGrouped: { borderRadius: 0, borderWidth: 0 },
  rowDivider: { position: 'absolute', left: 76, right: 0, bottom: 0, height: StyleSheet.hairlineWidth },
  rowCopy: { flexShrink: 1, flexGrow: 1, gap: 2 },
  rowName: { fontSize: 15, lineHeight: 20 },
  rowMeta: { fontSize: 12.5, lineHeight: 17 },
  rowTrailing: { alignItems: 'flex-end', gap: 2, flexShrink: 0 },
  rowAmount: { lineHeight: 23 },
});
