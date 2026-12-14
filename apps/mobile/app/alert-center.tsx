import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  FixedScreenHeader,
  fixedHeaderScrollStyle,
  fixedHeaderScreenStyle,
} from '@/components/FixedScreenHeader';
import {
  HeaderIconButton,
  IconWell,
  ListCard,
  ListRow,
} from '@/components/kit';
import { AlertCenterContent } from '@/components/AlertCenterContent';
import { CopilotCard, useCopilotInsights } from '@/components/copilot/CopilotCard';
import { AlertFilterChips, type AlertFilterChip } from '@/components/alerts/AlertFilterChips';
import { alertFilterCounts, filterAlertItems, type AlertCenterFilter } from '@/lib/alertCenterFilters';
import { AlertTypePreferencesSheet } from '@/components/AlertTypePreferencesSheet';
import { PageTransition } from '@/components/PageTransition';
import {
  jakartaExtraBoldText,
  jakartaRegularText,
  jakartaSemiboldText,
  PAGE_PADDING_HORIZONTAL,
  spacing,
} from '@/constants/theme';
import { useAlertCenter, useAlertCenterSources } from '@/hooks/useAlertCenter';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import { alertDetailRouteParams } from '@/lib/alerts';
import { tapHaptic } from '@/lib/haptics';
import { useAppTheme } from '@/lib/themeContext';

export default function AlertCenterScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const [prefsVisible, setPrefsVisible] = useState(false);
  const { recurringPayments, simulatedAccounts, incomeTransactions, ready, refresh: refreshSources } =
    useAlertCenterSources();
  const { items, unreadCount, markRead, markAllRead, refresh } = useAlertCenter({
    recurringPayments,
    simulatedAccounts,
    incomeTransactions,
    enabled: ready,
  });

  const [filter, setFilter] = useState<AlertCenterFilter>('all');
  const insights = useCopilotInsights();
  const counts = useMemo(() => alertFilterCounts(items), [items]);
  const urgentCount = counts.urgent;
  const watchCount = counts.watch;
  const visibleItems = useMemo(() => filterAlertItems(items, filter), [items, filter]);

  const chips: AlertFilterChip[] = [
    { key: 'all', label: 'Tout', count: counts.all },
    { key: 'urgent', label: 'Urgents', count: urgentCount },
    { key: 'watch', label: 'À surveiller', count: watchCount },
    { key: 'unread', label: 'Non lus', count: counts.unread },
    { key: 'tips', label: 'Conseils', count: insights?.length ?? undefined },
  ];

  const emptyByFilter: Record<AlertCenterFilter, { title: string; message: string } | undefined> = {
    all: undefined,
    urgent: { title: 'Rien d’urgent', message: 'Aucun paiement, solde ou budget ne demande d’action maintenant.' },
    watch: { title: 'Rien à surveiller', message: 'Tout roule de ce côté.' },
    unread: { title: 'Tout est lu', message: 'Tu es à jour dans tes messages.' },
    tips: undefined,
  };
  const empty = emptyByFilter[filter];

  const refreshOnFocus = useCallback(() => {
    void refreshSources();
    void refresh();
  }, [refresh, refreshSources]);

  useRefreshOnFocus(refreshOnFocus);

  return (
    <PageTransition>
      <View style={[fixedHeaderScreenStyle, styles.screen, { backgroundColor: colors.background }]}>
        <FixedScreenHeader
          title="Messages"
          onBack={() => router.back()}
          trailing={
            <HeaderIconButton
              icon="options-outline"
              accessibilityLabel="Préférences des alertes"
              onPress={() => {
                tapHaptic();
                setPrefsVisible(true);
              }}
            />
          }
        />

        <ScrollView
          style={fixedHeaderScrollStyle}
          contentContainerStyle={[
            styles.content,
            {
              paddingHorizontal: PAGE_PADDING_HORIZONTAL,
              paddingBottom: Math.max(insets.bottom + spacing.xl, 56),
            },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Typographic hero: one bold figure, one line, no card or colour. */}
          <View style={styles.hero}>
            <View style={styles.heroLine}>
              <Text style={[styles.heroNumber, jakartaExtraBoldText, { color: colors.text }]} numberOfLines={1}>
                {urgentCount > 0 ? urgentCount : unreadCount > 0 ? unreadCount : '0'}
              </Text>
              <Text style={[styles.heroLabel, jakartaSemiboldText, { color: colors.text }]} numberOfLines={2}>
                {urgentCount > 0
                  ? `urgent${urgentCount > 1 ? 's' : ''} à régler`
                  : unreadCount > 0
                    ? `non lu${unreadCount > 1 ? 's' : ''}`
                    : 'Tout est lu'}
              </Text>
            </View>
            <View style={styles.heroMetaRow}>
              <Text style={[styles.heroMeta, jakartaRegularText, { color: colors.textMuted }]} numberOfLines={1}>
                {`${unreadCount} non lu${unreadCount > 1 ? 's' : ''} · ${items.length} message${items.length > 1 ? 's' : ''}`}
              </Text>
              {unreadCount > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Tout marquer comme lu"
                  hitSlop={10}
                  onPress={() => {
                    tapHaptic();
                    void markAllRead();
                  }}
                >
                  {({ pressed }) => (
                    <Text
                      style={[styles.heroAction, jakartaSemiboldText, { color: colors.text }, pressed && { opacity: 0.6 }]}
                      numberOfLines={1}
                    >
                      Tout lire
                    </Text>
                  )}
                </Pressable>
              ) : null}
            </View>
          </View>
          <AlertFilterChips chips={chips} selected={filter} onSelect={setFilter} />

          {filter === 'tips' ? (
            <CopilotCard limit={20} />
          ) : (
            <AlertCenterContent
              items={visibleItems}
              emptyTitle={empty?.title}
              emptyMessage={empty?.message}
              onOpenAlert={(item) => {
                void markRead(item);
                router.push({
                  pathname: '/alert-detail',
                  params: alertDetailRouteParams(item),
                });
              }}
            />
          )}

          {/* Tips come after the alerts, so urgent items are never pushed down. */}
          {filter === 'all' ? <CopilotCard limit={3} /> : null}

          <ListCard style={styles.typesShortcut}>
            <ListRow
              leading={<IconWell icon="notifications-outline" />}
              title="Types d’alertes"
              subtitle="Ce que l’app peut t’envoyer, et ce que tu reçois"
              chevron
              isLast
              onPress={() => router.push('/alert-types')}
            />
          </ListCard>
        </ScrollView>

        <AlertTypePreferencesSheet
          visible={prefsVisible}
          onClose={() => setPrefsVisible(false)}
          unreadCount={unreadCount}
          onMarkAllRead={() => {
            void markAllRead();
          }}
        />
      </View>
    </PageTransition>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: spacing.md },
  typesShortcut: { marginTop: spacing.sm },
  hero: { gap: 6, paddingTop: spacing.sm, paddingBottom: spacing.xs },
  heroLine: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  heroNumber: { fontSize: 44, lineHeight: 50 },
  heroLabel: { fontSize: 18, lineHeight: 23, flexShrink: 1 },
  heroMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  heroMeta: { fontSize: 13, lineHeight: 18, flexShrink: 1 },
  heroAction: { fontSize: 13, lineHeight: 18 },
});
