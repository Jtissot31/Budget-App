/**
 * Budget « Tarte » view — a bold donut of this month's spending by category.
 * Tap a slice or a legend row: it pops out, the others fade, and the centre shows
 * that category. Tap it again to open the category. Segments sweep in on mount.
 * Monochrome: the biggest slice is full text colour, each next one a step lighter, and the
 * legend glyphs take the same shade so each row maps to its slice.
 */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedProps, useSharedValue, withTiming, Easing, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, G } from 'react-native-svg';
import { BudgetCategoryIcon } from '@/components/budget/BudgetCategoryIcon';
import { jakartaMediumText, jakartaRegularText, jakartaSemiboldText, moneyAmountTypography } from '@/constants/theme';
import type { BudgetCategoryUiModel } from '@/lib/budgetCategoryModel';
import { withAlpha } from '@/components/kit';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import { tapHaptic } from '@/lib/haptics';
import { useAppTheme } from '@/lib/themeContext';

const SIZE = 236;
const STROKE = 30;
const STROKE_SELECTED = 40;
const RADIUS = (SIZE - STROKE_SELECTED) / 2;
const CIRC = 2 * Math.PI * RADIUS;
/** Shade of the biggest and of the smallest slice (alpha on the text colour). */
const SHADE_MAX = 1;
const SHADE_MIN = 0.16;
/** Gap between slices, in px along the ring. */
const GAP = 4;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

type Slice = { id: string; name: string; icon?: string | null; spent: number; share: number; start: number; color: string };

type Props = {
  categories: readonly BudgetCategoryUiModel[];
  onOpenCategory: (id: string) => void;
};

export function BudgetPieView({ categories, onOpenCategory }: Props) {
  const { colors } = useAppTheme();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const reveal = useSharedValue(0);

  useEffect(() => {
    reveal.value = withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) });
  }, [reveal]);

  const { slices, total } = useMemo(() => {
    const spending = categories.filter((c) => c.spent > 0).sort((a, b) => b.spent - a.spent);
    const sum = spending.reduce((acc, c) => acc + c.spent, 0);
    const shares = spending.map((c) => (sum > 0 ? c.spent / sum : 0));
    const list: Slice[] = spending.map((c, index) => ({
      id: c.id,
      name: c.name,
      icon: c.icon,
      spent: c.spent,
      share: shares[index]!,
      start: shares.slice(0, index).reduce((acc, value) => acc + value, 0),
      color: withAlpha(
        colors.text,
        spending.length > 1 ? SHADE_MAX - ((SHADE_MAX - SHADE_MIN) * index) / (spending.length - 1) : SHADE_MAX,
      ),
    }));
    return { slices: list, total: sum };
  }, [categories, colors.text]);

  const selected = slices.find((s) => s.id === selectedId) ?? null;

  const choose = (id: string) => {
    tapHaptic();
    if (selectedId === id) onOpenCategory(id);
    else setSelectedId(id);
  };

  if (total <= 0) {
    return (
      <View style={styles.empty}>
        <Text style={[styles.emptyText, jakartaMediumText, { color: colors.textMuted }]}>Aucune dépense ce mois-ci</Text>
      </View>
    );
  }

  // Any tap in the card that isn't a slice or a legend row resets to the total.
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Revenir au total"
      onPress={() => setSelectedId(null)}
      style={styles.wrap}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Tout afficher"
        onPress={() => setSelectedId(null)}
        style={styles.chart}
      >
        <Svg width={SIZE} height={SIZE}>
          <G rotation={-90} origin={`${SIZE / 2}, ${SIZE / 2}`}>
            {slices.map((slice) => (
              <PieSlice
                key={slice.id}
                slice={slice}
                reveal={reveal}
                dimmed={selected != null && selected.id !== slice.id}
                active={selected?.id === slice.id}
                onPress={() => choose(slice.id)}
              />
            ))}
          </G>
        </Svg>
        {/* Centre: total, or the chosen category. */}
        <View style={styles.center} pointerEvents="none">
          {selected ? (
            <>
              <BudgetCategoryIcon icon={selected.icon ?? undefined} name={selected.name} id={selected.id} tint={selected.color} bare wellSize={28} glyphSize={22} />
              <Text style={[moneyAmountTypography({ tier: 'stat', fontSize: 30 }), { color: colors.text }]} numberOfLines={1}>
                {formatDisplayMoneyAbsolute(Math.round(selected.spent))}
              </Text>
              <Text style={[styles.centerSub, jakartaSemiboldText, { color: colors.textSecondary }]} numberOfLines={1}>
                {`${Math.round(selected.share * 100)} % · ${selected.name}`}
              </Text>
            </>
          ) : (
            <>
              <Text style={[styles.centerLabel, jakartaRegularText, { color: colors.textMuted }]}>Dépensé</Text>
              <Text style={[moneyAmountTypography({ tier: 'stat', fontSize: 32 }), { color: colors.text }]} numberOfLines={1}>
                {formatDisplayMoneyAbsolute(Math.round(total))}
              </Text>
              <Text style={[styles.centerSub, jakartaRegularText, { color: colors.textMuted }]}>
                {`${slices.length} catégorie${slices.length > 1 ? 's' : ''}`}
              </Text>
            </>
          )}
        </View>
      </Pressable>

      {/* Legend: two columns, same glyph colours; the chosen one stays bright. */}
      <View style={styles.legend}>
        {slices.map((slice) => {
          const dim = selected != null && selected.id !== slice.id;
          return (
            <Pressable
              key={slice.id}
              accessibilityRole="button"
              accessibilityLabel={`${slice.name}, ${formatDisplayMoneyAbsolute(Math.round(slice.spent))}, ${Math.round(slice.share * 100)} pour cent`}
              onPress={() => choose(slice.id)}
              style={styles.legendCell}
            >
              <View style={[styles.legendItem, { opacity: dim ? 0.4 : 1 }]}>
                <BudgetCategoryIcon icon={slice.icon ?? undefined} name={slice.name} id={slice.id} tint={slice.color} bare wellSize={24} glyphSize={18} />
                <View style={styles.legendCopy}>
                  <Text style={[styles.legendName, jakartaSemiboldText, { color: colors.text }]} numberOfLines={1}>
                    {slice.name}
                  </Text>
                  <Text style={[styles.legendPct, jakartaRegularText, { color: colors.textMuted }]}>
                    {`${Math.round(slice.share * 100)} %`}
                  </Text>
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
    </Pressable>
  );
}

function PieSlice({
  slice,
  reveal,
  dimmed,
  active,
  onPress,
}: {
  slice: Slice;
  reveal: SharedValue<number>;
  dimmed: boolean;
  active: boolean;
  onPress: () => void;
}) {
  const length = Math.max(0, slice.share * CIRC - GAP);
  const animatedProps = useAnimatedProps(() => ({
    strokeDasharray: [length * reveal.value, CIRC],
    strokeDashoffset: -slice.start * CIRC * reveal.value,
  }));
  return (
    <AnimatedCircle
      cx={SIZE / 2}
      cy={SIZE / 2}
      r={RADIUS}
      fill="none"
      stroke={slice.color}
      strokeWidth={active ? STROKE_SELECTED : STROKE}
      strokeLinecap="butt"
      opacity={dimmed ? 0.28 : 1}
      animatedProps={animatedProps}
      onPress={onPress}
    />
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: 20, paddingHorizontal: 16, gap: 20 },
  chart: { alignSelf: 'center', width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  center: { position: 'absolute', alignItems: 'center', justifyContent: 'center', gap: 2, maxWidth: SIZE - 2 * STROKE_SELECTED - 12 },
  centerLabel: { fontSize: 13 },
  centerSub: { fontSize: 13, lineHeight: 17 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  legendCell: { width: '50%' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingRight: 8 },
  legendCopy: { flexShrink: 1, minWidth: 0 },
  legendName: { fontSize: 14, lineHeight: 19 },
  legendPct: { fontSize: 12, lineHeight: 16 },
  empty: { paddingVertical: 32, alignItems: 'center' },
  emptyText: { fontSize: 14 },
});
