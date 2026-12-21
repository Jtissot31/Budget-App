/**
 * Payment tags shared by Accueil (HomeUpcoming) and Agenda: when it is due, and
 * « Insuffisant −X$ » when the paying account can't cover it.
 */
import { StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '@/components/icons/AppIcon';
import { withAlpha } from '@/components/kit';
import { jakartaExtraBoldText, jakartaSemiboldText } from '@/constants/theme';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import { useAppTheme } from '@/lib/themeContext';

const AMBER = '#F59E0B';

export function daysUntil(dateKey: string, now = new Date()): number {
  const due = new Date(`${dateKey}T12:00:00`);
  const today = new Date(now);
  today.setHours(12, 0, 0, 0);
  return Math.max(0, Math.round((due.getTime() - today.getTime()) / 86_400_000));
}

const SHORT_MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** « Aujourd'hui », « Demain », the weekday within the week (« Jeudi »), then the date (« Lundi 28 déc. »). */
export function countdownLabel(days: number, dateKey?: string): string {
  if (days === 0) return 'Aujourd’hui';
  if (days === 1) return 'Demain';
  if (dateKey && days > 1 && days < 7) {
    const day = new Date(`${dateKey}T12:00:00`).toLocaleDateString('fr-CA', { weekday: 'long' });
    return day.charAt(0).toUpperCase() + day.slice(1);
  }
  if (dateKey) {
    const due = new Date(`${dateKey}T12:00:00`);
    const day = due.toLocaleDateString('fr-CA', { weekday: 'long' });
    const year = due.getFullYear() !== new Date().getFullYear() ? ` ${due.getFullYear()}` : '';
    return `${day.charAt(0).toUpperCase()}${day.slice(1)} ${due.getDate()} ${SHORT_MONTHS[due.getMonth()]}${year}`;
  }
  return `Dans ${days} j`;
}

/**
 * When a payment is due, as a solid tag above its amount — read first, before the amount.
 * Today / tomorrow invert (white tag) so the urgent ones jump out; later ones sit on grey.
 */
export function CountdownTag({ days, dateKey }: { days: number; dateKey?: string }) {
  const { colors } = useAppTheme();
  const urgent = days <= 1;
  // Hiérarchie sans bloc blanc : aujourd'hui / demain = pilule plus claire + texte blanc ;
  // plus tard = pilule un ton au-dessus de la tuile + texte clair, lisible même dans une carte imbriquée.
  return (
    <View style={[styles.countdownTag, { backgroundColor: withAlpha(colors.text, urgent ? 0.22 : 0.12) }]}>
      <Text style={[styles.countdownTagText, { color: urgent ? colors.text : colors.textSecondary }]} numberOfLines={1}>
        {countdownLabel(days, dateKey)}
      </Text>
    </View>
  );
}

export function ShortfallChip({ amount }: { amount: number }) {
  return (
    <View
      style={[styles.shortChip, { backgroundColor: withAlpha(AMBER, 0.14) }]}
      accessibilityLabel={`Il manque ${formatDisplayMoneyAbsolute(Math.ceil(amount))}`}
    >
      <AppIcon family="ionicons" name="warning" size={12} color={AMBER} />
      <Text style={[styles.shortChipText, jakartaSemiboldText, { color: AMBER }]} numberOfLines={1}>
        {`Insuffisant −${formatDisplayMoneyAbsolute(Math.ceil(amount))}`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  countdownTag: { height: 24, paddingHorizontal: 10, borderRadius: 12, justifyContent: 'center' },
  countdownTagText: { ...jakartaExtraBoldText, fontSize: 13, lineHeight: 16 },
  shortChip: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 22, paddingHorizontal: 8, borderRadius: 11 },
  shortChipText: { fontSize: 12, lineHeight: 15 },
});
