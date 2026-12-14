/**
 * Messages filter chips — neutral pills; the selected one is filled with the text colour.
 * Severity chips carry a small coloured dot, never a coloured fill.
 */
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { jakartaSemiboldText, spacing } from '@/constants/theme';
import { tapHaptic } from '@/lib/haptics';
import { useAppTheme } from '@/lib/themeContext';
import type { AlertCenterFilter } from '@/lib/alertCenterFilters';

export type AlertFilterChip = {
  key: AlertCenterFilter;
  label: string;
  count?: number;
  dot?: string;
};

type Props = {
  chips: AlertFilterChip[];
  selected: AlertCenterFilter;
  onSelect: (filter: AlertCenterFilter) => void;
};

export function AlertFilterChips({ chips, selected, onSelect }: Props) {
  const { colors } = useAppTheme();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      accessibilityRole="tablist"
    >
      {chips.map((chip) => {
        const active = chip.key === selected;
        const fg = active ? colors.background : colors.text;
        return (
          <Pressable
            key={chip.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={chip.count != null ? `${chip.label}, ${chip.count}` : chip.label}
            hitSlop={4}
            onPress={() => {
              if (active) return;
              tapHaptic();
              onSelect(chip.key);
            }}
          >
            {({ pressed }) => (
              // Fill and layout on an inner View: Android ignores them in Pressable style functions.
              <View
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.text : colors.surfaceElevated,
                    borderColor: active ? colors.text : colors.containerBorder,
                  },
                  pressed && styles.pressed,
                ]}
              >
                {chip.dot ? <View style={[styles.dot, { backgroundColor: chip.dot }]} /> : null}
                <Text style={[styles.label, jakartaSemiboldText, { color: fg }]} numberOfLines={1}>
                  {chip.label}
                </Text>
                {chip.count != null ? (
                  <Text
                    style={[styles.count, jakartaSemiboldText, { color: active ? colors.background : colors.textMuted }]}
                    numberOfLines={1}
                  >
                    {chip.count}
                  </Text>
                ) : null}
              </View>
            )}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.sm, paddingVertical: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pressed: { opacity: 0.7 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  label: { fontSize: 13, lineHeight: 18 },
  count: { fontSize: 13, lineHeight: 18 },
});
