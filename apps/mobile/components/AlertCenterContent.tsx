import { StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '@/components/icons/AppIcon';
import { HomeAlertGlyph } from '@/components/alerts/HomeAlertGlyph';
import { ListCard, PressScale, SectionLabel } from '@/components/kit';
import { jakartaMediumText, jakartaRegularText, jakartaSemiboldText, spacing, typographyKit } from '@/constants/theme';
import { useAppTheme } from '@/lib/themeContext';
import { formatAlertClockTime, type AlertCenterItem, type AlertCenterSeverity } from '@/lib/alerts';
import {
  ALERT_SEVERITY_GROUP_LABELS,
  groupAlertsBySeverity,
} from '@/lib/alertCenterFilters';
import { alertHomePrimaryTitle, homeAlertPreviewAccent } from '@/lib/alertPresentation';
import { tapHaptic } from '@/lib/haptics';

type Props = {
  items: AlertCenterItem[];
  onOpenAlert: (item: AlertCenterItem) => void;
  /** Shown when `items` is empty (e.g. a filter with no match). */
  emptyTitle?: string;
  emptyMessage?: string;
};

const WARN_TONE = '#E0B354';

function severityTone(
  severity: AlertCenterSeverity,
  colors: { danger: string; accentGreen: string; textMuted: string },
): string {
  if (severity === 'danger') return colors.danger;
  if (severity === 'warning') return WARN_TONE;
  if (severity === 'success') return colors.accentGreen;
  return colors.textMuted;
}

function AlertRow({ item, isLast, onPress }: { item: AlertCenterItem; isLast: boolean; onPress: () => void }) {
  const { colors, isLight } = useAppTheme();
  const accent = homeAlertPreviewAccent(item, colors, isLight);
  const tone = severityTone(item.severity, colors);
  const title = alertHomePrimaryTitle(item);
  const rawClock = formatAlertClockTime(item.timestamp);
  // Date-only alerts are stamped at midnight — the time adds nothing.
  const clock = rawClock && rawClock !== '00:00' ? rawClock : null;

  return (
    <PressScale
      onPress={onPress}
      scaleTo={0.985}
      accessibilityRole="button"
      accessibilityLabel={`Ouvrir l'alerte ${title}`}
      accessibilityState={{ selected: !item.read }}
    >
      <View
        style={[
          styles.row,
          !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.containerBorder },
        ]}
      >
        {/* Bare glyph, no tinted well: only urgent keeps colour, the rest stays grey. */}
        <View style={styles.icon}>
          <HomeAlertGlyph icon={accent.icon} color={item.severity === 'danger' ? tone : colors.textMuted} size={20} />
        </View>
        <View style={styles.copy}>
          <View style={styles.titleRow}>
            <Text
              style={[styles.title, item.read ? jakartaMediumText : jakartaSemiboldText, { color: colors.text }]}
              numberOfLines={2}
            >
              {title}
            </Text>
            <View style={styles.trailing}>
              {clock ? <Text style={[styles.time, { color: colors.textMuted }]}>{clock}</Text> : null}
              {!item.read ? (
                <View style={[styles.unread, { backgroundColor: colors.text }]} accessibilityLabel="Non lu" />
              ) : null}
            </View>
          </View>
          <Text style={[styles.body, jakartaRegularText, { color: colors.textMuted }]} numberOfLines={2}>
            {item.message}
          </Text>
        </View>
        <AppIcon family="ionicons" name="chevron-forward" size={16} color={colors.textMuted} />
      </View>
    </PressScale>
  );
}

export function AlertCenterContent({
  items,
  onOpenAlert,
  emptyTitle = 'Aucune alerte',
  emptyMessage = 'On te prévient dès qu’un paiement, un solde ou un budget mérite ton attention.',
}: Props) {
  const { colors } = useAppTheme();
  const groups = groupAlertsBySeverity(items);

  if (items.length === 0) {
    return (
      <ListCard padding={20}>
        <View style={styles.empty}>
          <Text style={[styles.emptyTitle, jakartaSemiboldText, { color: colors.text }]}>{emptyTitle}</Text>
          <Text style={[styles.emptyMessage, jakartaRegularText, { color: colors.textMuted }]}>{emptyMessage}</Text>
        </View>
      </ListCard>
    );
  }

  return (
    <View style={styles.list}>
      {groups.map((group) => {
        const unread = group.items.filter((item) => !item.read).length;
        return (
        <View key={group.group}>
          <SectionLabel
            title={ALERT_SEVERITY_GROUP_LABELS[group.group]}
            trailing={
              <Text style={[styles.groupCount, jakartaRegularText, { color: colors.textMuted }]} numberOfLines={1}>
                {unread > 0 ? `${unread} non lu${unread > 1 ? 's' : ''}` : String(group.items.length)}
              </Text>
            }
          />
          <ListCard>
            {group.items.map((item, index) => (
              <AlertRow
                key={item.id}
                item={item}
                isLast={index === group.items.length - 1}
                onPress={() => {
                  tapHaptic();
                  onOpenAlert(item);
                }}
              />
            ))}
          </ListCard>
        </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.lg },
  groupCount: { fontSize: 12, lineHeight: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  icon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  copy: { flexShrink: 1, flexGrow: 1, minWidth: 0, gap: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  title: { fontSize: 14, lineHeight: 18, letterSpacing: -0.15, flexShrink: 1, flexGrow: 1 },
  trailing: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0, marginTop: 2 },
  time: { ...typographyKit.micro, fontSize: 11 },
  unread: { width: 8, height: 8, borderRadius: 4 },
  body: { fontSize: 12, lineHeight: 16 },
  empty: { alignItems: 'center', gap: spacing.sm },
  emptyTitle: { fontSize: 15 },
  emptyMessage: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
});
