import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MdiIconGlyph } from '@/components/MdiIconGlyph';
import { ICON_WELL_SIZE, jakartaMediumText, radius, spacing, typography } from '@/constants/theme';
import { searchMdiIcons, type MdiIconName } from '@/lib/mdiIconCatalog';
import { tapHaptic } from '@/lib/haptics';
import { userPickedIconWellStyle } from '@/lib/userPickedIcon';
import { useAppTheme } from '@/lib/themeContext';

type Props = {
  selectedIcon?: string | null;
  onSelect: (icon: MdiIconName) => void;
  maxHeight?: number;
};

export function MdiIconPicker({ selectedIcon, onSelect, maxHeight = 220 }: Props) {
  const { colors, isLight } = useAppTheme();
  const [query, setQuery] = useState('');
  const icons = useMemo(() => searchMdiIcons(query), [query]);
  // Cells share the full width (no empty strip on the right): as many ≥ well-size columns as fit.
  const [width, setWidth] = useState(0);
  const gap = spacing.sm;
  const columns = width > 0 ? Math.max(4, Math.floor((width + gap) / (ICON_WELL_SIZE + 12 + gap))) : 5;
  const cell = width > 0 ? Math.floor((width - gap * (columns - 1)) / columns) : ICON_WELL_SIZE;

  return (
    <View style={styles.wrap} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <View style={[styles.searchRow, { backgroundColor: colors.surfaceElevated }]}>
        <Ionicons name="search-outline" size={16} color={colors.textMuted} />
        <TextInput
          style={[styles.searchInput, { color: colors.text }]}
          placeholder="Rechercher une icône"
          placeholderTextColor={colors.textMuted}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          autoCapitalize="none"
        />
        {query ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Effacer la recherche"
            hitSlop={8}
            onPress={() => setQuery('')}
          >
            <Ionicons name="close-circle" size={16} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <FlatList
        data={icons}
        extraData={selectedIcon}
        keyExtractor={(item) => item.name}
        keyboardShouldPersistTaps="handled"
        style={{ maxHeight }}
        nestedScrollEnabled
        key={`cols-${columns}`}
        numColumns={columns}
        columnWrapperStyle={styles.iconRow}
        contentContainerStyle={styles.iconGrid}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: colors.textMuted }]}>Aucune icône trouvée</Text>
        }
        renderItem={({ item }) => {
          const selected = selectedIcon === item.name;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Choisir l'icône ${item.label}`}
              onPress={() => {
                tapHaptic();
                onSelect(item.name);
              }}
              style={[
                userPickedIconWellStyle(ICON_WELL_SIZE, isLight),
                styles.iconCell,
                {
                  width: cell,
                  height: cell,
                  borderRadius: Math.round(cell * 0.3),
                  // Monochrome: the chosen one is a white outline on a lighter well.
                  borderColor: selected ? colors.text : 'transparent',
                  backgroundColor: selected ? colors.surfaceElevated : undefined,
                },
              ]}
            >
              <MdiIconGlyph name={item.name} size={18} color={colors.text} />
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    minHeight: 40,
  },
  searchInput: {
    ...jakartaMediumText,
    flex: 1,
    fontSize: typography.caption,
    paddingVertical: spacing.sm,
  },
  iconGrid: { gap: spacing.sm, paddingBottom: spacing.xs },
  iconRow: { gap: spacing.sm, justifyContent: 'flex-start' },
  iconCell: {
    borderWidth: 1.5,
  },
  empty: {
    ...jakartaMediumText,
    textAlign: 'center',
    fontSize: typography.meta,
    paddingVertical: spacing.lg,
  },
});
