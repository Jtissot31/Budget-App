/**
 * GoalTile — savings goal card for 2-column grids: green progress ring around the
 * goal icon, big percentage, saved / target and what's left. Visual and quick to read.
 */
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '@/components/icons/AppIcon';
import { jakartaMediumText, jakartaSemiboldText, moneyAmountTypography } from '@/constants/theme';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import { tapHaptic } from '@/lib/haptics';
import { useAppTheme } from '@/lib/themeContext';
import { RingGauge } from './charts';
import { FitText } from './FitText';
import { PressScale } from './motion';

type Props = {
  name: string;
  icon: ReactNode;
  saved: number;
  target: number;
  /** Mask amounts (Wallet œil). */
  hidden?: boolean;
  selecting?: boolean;
  selected?: boolean;
  onPress: () => void;
};

export function GoalTile({ name, icon, saved, target, hidden = false, selecting = false, selected = false, nested = false, row = false, onPress }: Props & {
  /** Tile inside a container card (bento): one tone lighter, no border unless selected. */
  nested?: boolean;
  /** Full-width horizontal tile: ring, name and what's left, then the amount on the right. */
  row?: boolean;
}) {
  const { colors } = useAppTheme();
  const progress = target > 0 ? Math.min(1, saved / target) : 0;
  const pct = Math.round(progress * 100);
  const done = progress >= 1;
  const left = Math.max(0, target - saved);

  if (row) {
    return (
      <PressScale
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${pct} %`}
        scaleTo={0.98}
        onPress={() => {
          tapHaptic();
          onPress();
        }}
        style={[
          styles.rowTile,
          {
            backgroundColor: nested ? colors.surfaceElevated : colors.containerBackground,
            borderColor: selected ? colors.text : 'transparent',
          },
        ]}
      >
        <View style={styles.rowInner}>
          <RingGauge progress={progress} color={colors.accentGreen} size={50} stroke={4}>
            <View style={[styles.iconWell, { backgroundColor: nested ? colors.containerBackground : colors.surfaceElevated }]}>{icon}</View>
          </RingGauge>
          <View style={styles.rowCopy}>
            <Text style={[styles.rowName, jakartaSemiboldText, { color: colors.text }]} numberOfLines={2}>
              {name}
            </Text>
            <Text style={[styles.rowMeta, jakartaMediumText, { color: done ? colors.accentGreen : colors.textMuted }]} numberOfLines={1}>
              {done ? 'Objectif atteint' : hidden ? `${pct} %` : `${pct} % · encore ${formatDisplayMoneyAbsolute(left)}`}
            </Text>
          </View>
          <View style={styles.rowRight}>
            <Text style={[moneyAmountTypography({ tier: 'stat', fontSize: 18, lineHeight: 23 }), { color: colors.text }]} numberOfLines={1}>
              {hidden ? '••••' : formatDisplayMoneyAbsolute(saved)}
            </Text>
            <Text style={[styles.rowMeta, jakartaMediumText, { color: colors.textMuted }]} numberOfLines={1}>
              {hidden ? 'sur ••••' : `sur ${formatDisplayMoneyAbsolute(target)}`}
            </Text>
          </View>
        </View>
      </PressScale>
    );
  }

  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${pct} %`}
      scaleTo={0.96}
      containerStyle={styles.fill}
      onPress={() => {
        tapHaptic();
        onPress();
      }}
      style={[
        styles.fill,
        styles.tile,
        {
          backgroundColor: nested ? colors.surfaceElevated : colors.containerBackground,
          borderColor: selected ? colors.text : nested ? 'transparent' : done ? 'rgba(34,197,94,0.45)' : colors.containerBorder,
        },
      ]}
    >
      <View style={styles.top}>
        <RingGauge progress={progress} color={colors.accentGreen} size={54} stroke={4}>
          <View style={[styles.iconWell, { backgroundColor: nested ? colors.containerBackground : colors.surfaceElevated }]}>{icon}</View>
        </RingGauge>
        {selecting ? (
          <AppIcon
            family="ionicons"
            name={selected ? 'checkmark-circle' : 'ellipse-outline'}
            size={22}
            color={selected ? colors.text : colors.textMuted}
          />
        ) : (
          <Text style={[styles.pct, jakartaSemiboldText, { color: colors.accentGreen }]}>{`${pct} %`}</Text>
        )}
      </View>
      <Text style={[styles.name, jakartaSemiboldText, { color: colors.text }]} numberOfLines={3}>
        {name}
      </Text>
      <FitText
        style={[moneyAmountTypography({ tier: 'stat', fontSize: 20 }), { color: colors.text }]}
        fontSize={20}
        lineHeight={25}
        minScale={0.6}
      >
        {hidden ? '••••' : formatDisplayMoneyAbsolute(saved)}
      </FitText>
      <FitText style={[styles.meta, jakartaMediumText, { color: colors.textMuted }]}>
        {hidden ? 'sur ••••' : `sur ${formatDisplayMoneyAbsolute(target)}`}
      </FitText>
      <FitText
        style={[styles.left, jakartaMediumText, { color: done ? colors.accentGreen : colors.textSecondary }]}
      >
        {done ? 'Objectif atteint 🎉' : hidden ? '' : `Encore ${formatDisplayMoneyAbsolute(left)}`}
      </FitText>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  fill: { flexGrow: 1 },
  rowTile: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 12, paddingLeft: 12, paddingRight: 14 },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
  rowName: { fontSize: 15, lineHeight: 20, letterSpacing: -0.2 },
  rowMeta: { fontSize: 12.5, lineHeight: 17 },
  rowRight: { alignItems: 'flex-end', flexShrink: 0, gap: 1 },
  tile: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 2 },
  top: { flexGrow: 1, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 10 },
  iconWell: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  pct: { fontSize: 13 },
  name: { fontSize: 14, lineHeight: 18, letterSpacing: -0.2 },
  meta: { fontSize: 11.5, marginTop: -2 },
  left: { fontSize: 11.5, marginTop: 6 },
});
