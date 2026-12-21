import { LayoutAnimation, Platform, Pressable, StyleSheet, Text, UIManager, View } from 'react-native';
import { AppIcon } from '@/components/icons/AppIcon';
import { useState } from 'react';
import { SurfaceCard } from '@/components/SurfaceCard';
import {
  jakartaBoldText,
  jakartaExtraBoldText,
  jakartaMediumText,
} from '@/constants/plusJakartaFonts';
import {
  detailSectionLabelStyle,
  detailSectionsCardStyle,
  radius,
  spacing,
  typography,
  typographyKit,
} from '@/constants/theme';
import { nativeTextColumnFlex } from '@/lib/textLayout';
import { useAppTheme } from '@/lib/themeContext';
import type { TransactionInsight } from '@/lib/transactionInsight';

if (Platform.OS === 'android') {
  UIManager.setLayoutAnimationEnabledExperimental?.(true);
}

type RichSegment = { text: string; bold?: boolean };

function parseRichText(text: string): RichSegment[] {
  const segments: RichSegment[] = [];
  const regex = /\*\*(.+?)\*\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, match.index) });
    }
    segments.push({ text: match[1], bold: true });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex) });
  }

  return segments.length ? segments : [{ text }];
}

function stripMarkdown(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, '$1');
}

function InsightTipText({ text, color }: { text: string; color: string }) {
  const segments = parseRichText(text);

  return (
    <Text style={[styles.tipText, { color }]}>
      {segments.map((segment, index) => (
        <Text key={`seg-${index}`} style={segment.bold ? jakartaBoldText : undefined}>
          {segment.text}
        </Text>
      ))}
    </Text>
  );
}

type Props = {
  insight: TransactionInsight;
  /** Controlled: the screen shows {@link InsightBulbButton} elsewhere (e.g. beside the title)
   * and this renders only the open tip. Uncontrolled: the bulb sits here, folded. */
  open?: boolean;
  onToggle?: () => void;
};

/** The tip folded into a lightbulb: one tap shows the message. */
export function InsightBulbButton({ open, onPress }: { open: boolean; onPress: () => void }) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={open ? 'Masquer le conseil' : 'Voir le conseil'}
      accessibilityState={{ expanded: open }}
      style={({ pressed }) => [pressed && styles.pressed]}
    >
      {/* Fill on a plain View: Android drops it from a Pressable style function. */}
      <View style={[styles.bulb, { backgroundColor: open ? colors.warningMuted : colors.surfaceElevated }]}>
        <AppIcon family="ionicons" name={open ? 'bulb' : 'bulb-outline'} size={18} color={colors.warning} />
      </View>
    </Pressable>
  );
}

export function TransactionInsightCard({ insight, open, onToggle }: Props) {
  const { colors } = useAppTheme();
  const [ownOpen, setOwnOpen] = useState(false);
  const controlled = open !== undefined;
  const expanded = controlled ? open : ownOpen;

  function toggle() {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    if (controlled) onToggle?.();
    else setOwnOpen((prev) => !prev);
  }

  if (!expanded && controlled) return null;

  return (
    <SurfaceCard style={detailSectionsCardStyle()}>
      <Pressable
        onPress={toggle}
        style={({ pressed }) => [styles.rowHit, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={expanded ? 'Masquer le conseil' : 'Afficher le conseil'}
        accessibilityState={{ expanded }}
      >
        {/* Row layout stays on a View. Pressable drops flexDirection on Android. */}
        <View style={styles.expandedHeaderRow}>
          <View style={[styles.iconWell, { backgroundColor: colors.surfaceElevated }]}>
            <AppIcon family="ionicons" name="sparkles" size={14} color={colors.text} />
          </View>
          <Text style={[detailSectionLabelStyle(), styles.expandedEyebrow, { color: colors.textMuted }]}>
            {insight.title}
          </Text>
          {/* Starts folded: the arrow opens and closes the tip. */}
          <AppIcon
            family="ionicons"
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={colors.textSecondary}
            style={styles.chevronMuted}
          />
        </View>
      </Pressable>
      {expanded ? <InsightTipText text={insight.tip} color={colors.text} /> : null}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  bulb: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  bulbAlone: { alignSelf: 'flex-start' },
  rowHit: {
    alignSelf: 'stretch',
    width: '100%',
  },
  chevronMuted: {
    opacity: 1,
    flexGrow: 0,
    flexShrink: 0,
  },
  expandedHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    width: '100%',
    gap: spacing.sm,
    minHeight: 36,
  },
  iconWell: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 0,
    flexShrink: 0,
  },
  expandedEyebrow: Platform.OS === 'web' ? { flex: 1, minWidth: 0 } : nativeTextColumnFlex,
  tipText: {
    ...jakartaMediumText,
    ...typographyKit.metaMedium,
    lineHeight: typography.meta + 6,
    marginTop: spacing.sm,
  },
  pressed: {
    opacity: 0.78,
  },
});
