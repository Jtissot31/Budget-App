/**
 * Accueil — Copilote : même carte qu'avant (en-tête, deux tuiles côte à côte, pastille « + »),
 * mais les tuiles montrent ce que le Copilote sait faire plutôt que des avertissements.
 * Le reste (conseils, autres stratégies) est dans le hub Copilote.
 */

import { StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';

import { AppIcon } from '@/components/icons/AppIcon';
import { ListCard } from '@/components/kit';
import { PressScale } from '@/components/kit/motion';
import { jakartaMediumText, jakartaSemiboldText } from '@/constants/theme';
import { tapHaptic } from '@/lib/haptics';
import { useAppTheme } from '@/lib/themeContext';

type Strategy = { key: string; icon: string; title: string; href: Href };

const STRATEGIES: Strategy[] = [
  {
    key: 'debt',
    icon: 'trending-down-outline',
    title: 'Rembourser mes dettes',
    href: { pathname: '/plans/create', params: { category: 'dette', subtype: 'avalanche' } },
  },
  {
    key: 'cushion',
    icon: 'shield-checkmark-outline',
    title: 'Fonds d’urgence',
    href: { pathname: '/plans/create', params: { category: 'epargne', subtype: 'fonds_urgence' } },
  },
];

export function CopilotStrategiesWidget() {
  const router = useRouter();
  const { colors } = useAppTheme();

  const go = (href: Href) => {
    tapHaptic();
    router.push(href);
  };

  return (
    <ListCard>
      <PressScale
        accessibilityRole="button"
        accessibilityLabel="Copilote, ouvrir toutes les stratégies"
        scaleTo={0.985}
        onPress={() => go('/copilot')}
      >
        <View style={styles.head}>
          <View style={[styles.spark, { backgroundColor: colors.surfaceElevated }]}>
            <AppIcon family="ionicons" name="sparkles" size={15} color={colors.text} />
          </View>
          <View style={styles.headCopy}>
            <Text style={[styles.headTitle, { color: colors.text }]} numberOfLines={1}>
              Copilote
            </Text>
            <Text style={[styles.headSub, { color: colors.textMuted }]} numberOfLines={1}>
              Des stratégies pour ton argent
            </Text>
          </View>
          <AppIcon family="ionicons" name="chevron-forward" size={16} color={colors.textMuted} />
        </View>
      </PressScale>

      {/* Deux tuiles côte à côte, comme avant : icône, titre court. */}
      <View style={styles.tiles}>
        {STRATEGIES.map((strategy) => (
          <View key={strategy.key} style={styles.cell}>
            <PressScale
              accessibilityRole="button"
              accessibilityLabel={strategy.title}
              scaleTo={0.96}
              onPress={() => go(strategy.href)}
              style={styles.fill}
            >
              <View style={[styles.tile, { backgroundColor: colors.surfaceElevated }]}>
                <View style={[styles.tileIcon, { backgroundColor: colors.containerBackground }]}>
                  <AppIcon family="ionicons" name={strategy.icon as never} size={17} color={colors.text} />
                </View>
                <Text style={[styles.tileTitle, { color: colors.text }]} numberOfLines={2}>
                  {strategy.title}
                </Text>
              </View>
            </PressScale>
          </View>
        ))}
      </View>

      <View style={styles.moreRow}>
        <PressScale accessibilityRole="button" accessibilityLabel="Plus de stratégies" scaleTo={0.95} onPress={() => go('/copilot')}>
          <View style={[styles.moreChip, { backgroundColor: colors.surfaceElevated }]}>
            <Text style={[styles.moreChipText, { color: colors.textMuted }]} numberOfLines={1}>
              Plus de stratégies
            </Text>
            <AppIcon family="ionicons" name="chevron-forward" size={13} color={colors.textMuted} />
          </View>
        </PressScale>
      </View>
    </ListCard>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 12 },
  spark: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  headCopy: { flex: 1, minWidth: 0, gap: 1 },
  headTitle: { ...jakartaSemiboldText, fontSize: 15, lineHeight: 20, letterSpacing: -0.2 },
  headSub: { ...jakartaMediumText, fontSize: 12.5, lineHeight: 16 },
  tiles: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingBottom: 12 },
  // Les deux tuiles ont toujours la même taille : même hauteur fixe, titres sur 2 lignes max.
  cell: { flex: 1, minWidth: 0 },
  fill: { flex: 1 },
  tile: { flex: 1, height: 112, borderRadius: 16, padding: 12, justifyContent: 'space-between' },
  tileIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  tileTitle: { ...jakartaSemiboldText, fontSize: 14, lineHeight: 19, letterSpacing: -0.1 },
  moreRow: { flexDirection: 'row', paddingHorizontal: 12, paddingBottom: 14 },
  moreChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 30,
    paddingLeft: 12,
    paddingRight: 9,
    borderRadius: 15,
  },
  moreChipText: { ...jakartaSemiboldText, fontSize: 12.5, lineHeight: 16, includeFontPadding: false },
});
