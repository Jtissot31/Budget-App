/**
 * Budget Proto glass card shell — 18px radius, hairline optional.
 *
 * `nested` : cartes imbriquées, couches tonales. La carte sert de fond et chaque enfant (une
 * ligne) devient une tuile un ton plus clair, séparée des autres par un petit espace. Les lignes
 * lisent `useInNestedCard()` pour ne plus tracer leurs filets de séparation.
 */
import { Children, createContext, isValidElement, useContext } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { RADIUS } from '@/constants/design-tokens';
import { useAppTheme } from '@/lib/themeContext';

type Props = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  padding?: number;
  nested?: boolean;
};

const NestedCardContext = createContext(false);

/** True dans une carte `nested` : pas de filet entre lignes, puits d'icône un ton plus sombre. */
export function useInNestedCard(): boolean {
  return useContext(NestedCardContext);
}

export function ProtoGlassCard({ children, style, padding = 0, nested = false }: Props) {
  const { colors } = useAppTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.containerBackground,
          borderColor: colors.containerBorder,
          padding,
        },
        nested && styles.nestedCard,
        style,
      ]}
    >
      {nested ? (
        <NestedCardContext.Provider value>
          {Children.toArray(children)
            .filter(isValidElement)
            .map((child) => (
              <View key={child.key ?? undefined} style={[styles.tile, { backgroundColor: colors.surfaceElevated }]}>
                {child}
              </View>
            ))}
        </NestedCardContext.Provider>
      ) : (
        children
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS.onyx,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  nestedCard: { padding: 8, gap: 6 },
  tile: { borderRadius: 14, overflow: 'hidden' },
});
