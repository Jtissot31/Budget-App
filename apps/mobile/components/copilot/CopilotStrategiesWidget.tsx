/**
 * Accueil — Copilote : ce qu'il sait faire pour toi, plutôt qu'une liste d'avertissements.
 * Quatre stratégies financières à ouvrir d'un toucher, puis « Demander à l'assistant ».
 * Les conseils détaillés restent dans le hub Copilote (chevron de l'en-tête).
 */

import { StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';

import { AppIcon } from '@/components/icons/AppIcon';
import { ListCard } from '@/components/kit';
import { PressScale } from '@/components/kit/motion';
import { jakartaBoldText, jakartaMediumText, jakartaSemiboldText } from '@/constants/theme';
import { tapHaptic } from '@/lib/haptics';
import { useAppTheme } from '@/lib/themeContext';

type Strategy = { key: string; icon: string; title: string; detail: string; href: Href };

const STRATEGIES: Strategy[] = [
  {
    key: 'debt',
    icon: 'trending-down-outline',
    title: 'Rembourser mes dettes',
    detail: 'Avalanche ou boule de neige',
    href: { pathname: '/plans/create', params: { category: 'dette', subtype: 'avalanche' } },
  },
  {
    key: 'cushion',
    icon: 'shield-checkmark-outline',
    title: 'Fonds d’urgence',
    detail: '3 à 6 mois de dépenses',
    href: { pathname: '/plans/create', params: { category: 'epargne', subtype: 'fonds_urgence' } },
  },
  {
    key: 'paycheck',
    icon: 'git-branch-outline',
    title: 'Répartir ma paie',
    detail: 'Factures, épargne, plaisir',
    href: '/paycheck-allocation',
  },
  {
    key: 'invest',
    icon: 'leaf-outline',
    title: 'CELI ou REER',
    detail: 'Où placer mon épargne',
    href: { pathname: '/plans/create', params: { category: 'investissement', subtype: 'celi' } },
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
        accessibilityLabel="Copilote, ouvrir tous les conseils"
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

      <View style={styles.grid}>
        {STRATEGIES.map((strategy) => (
          <PressScale
            key={strategy.key}
            accessibilityRole="button"
            accessibilityLabel={`${strategy.title}, ${strategy.detail}`}
            scaleTo={0.96}
            onPress={() => go(strategy.href)}
            style={styles.cell}
          >
            <View style={[styles.tile, { backgroundColor: colors.surfaceElevated }]}>
              <AppIcon family="ionicons" name={strategy.icon as never} size={20} color={colors.text} />
              <View style={styles.tileCopy}>
                <Text style={[styles.tileTitle, { color: colors.text }]} numberOfLines={2}>
                  {strategy.title}
                </Text>
                <Text style={[styles.tileDetail, { color: colors.textMuted }]} numberOfLines={2}>
                  {strategy.detail}
                </Text>
              </View>
            </View>
          </PressScale>
        ))}
      </View>

      <PressScale
        accessibilityRole="button"
        accessibilityLabel="Demander à l’assistant"
        scaleTo={0.98}
        onPress={() => go('/assistant')}
        style={styles.askWrap}
      >
        <View style={[styles.ask, { backgroundColor: colors.surfaceElevated }]}>
          <AppIcon family="ionicons" name="chatbubble-ellipses-outline" size={18} color={colors.text} />
          <Text style={[styles.askText, { color: colors.text }]} numberOfLines={1}>
            Demander à l’assistant
          </Text>
          <AppIcon family="ionicons" name="arrow-forward" size={16} color={colors.textMuted} />
        </View>
      </PressScale>
    </ListCard>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 12 },
  spark: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  headCopy: { flex: 1, minWidth: 0, gap: 1 },
  headTitle: { ...jakartaSemiboldText, fontSize: 15, lineHeight: 20, letterSpacing: -0.2 },
  headSub: { ...jakartaMediumText, fontSize: 12.5, lineHeight: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, gap: 8 },
  cell: { width: '48.5%', flexGrow: 1 },
  tile: { borderRadius: 16, padding: 12, gap: 12, minHeight: 112 },
  tileCopy: { gap: 2 },
  tileTitle: { ...jakartaBoldText, fontSize: 14, lineHeight: 18, letterSpacing: -0.1 },
  tileDetail: { ...jakartaMediumText, fontSize: 12, lineHeight: 16 },
  askWrap: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12 },
  ask: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, borderRadius: 24, paddingHorizontal: 16 },
  askText: { ...jakartaSemiboldText, fontSize: 14, lineHeight: 18, flex: 1 },
});
