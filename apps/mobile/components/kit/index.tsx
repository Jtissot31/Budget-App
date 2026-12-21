/**
 * Budget-OX UI kit — primitives extracted from the Transactions history screens.
 *
 * Every hub/detail screen composes these so the app reads as one system:
 * - `PageHeader`     large title (+ optional subtitle / trailing icon buttons)
 * - `ListCard`       one glass card grouping many rows (hairline separators)
 * - `ListRow`        40px icon well · title/subtitle · right-aligned value
 * - `IconWell`       the 40px rounded square behind row glyphs
 * - `SummaryCard`    KPI card (label · hero amount · chart slot · stats)
 * - `SectionLabel`   uppercase muted eyebrow (re-export of ProtoSectionHeader)
 * - `EmptyRow`       muted single-line placeholder inside a ListCard
 *
 * Text never crops: titles and amounts go through `FitText`, which shrinks to the
 * available width on every screen size (see FitText.tsx).
 */
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppIcon } from '@/components/icons/AppIcon';
import { ProtoGlassCard, useInNestedCard } from '@/components/proto/ProtoGlassCard';
import { SCREEN_TOP_GUTTER } from '@/constants/ghostUi';
import {
  jakartaMediumText,
  jakartaSemiboldText,
  moneyAmountTypography,
  PAGE_TITLE_CONTENT_GAP,
  PAGE_TITLE_STYLE,
  spacing,
  transactionRowAmountTypography,
  typographyKit,
} from '@/constants/theme';
import { tapHaptic } from '@/lib/haptics';
import { useAppTheme } from '@/lib/themeContext';
import { FitText } from './FitText';
import { AnimatedBar, PressScale, Reveal, useCountUp } from './motion';

export { ProtoGlassCard as ListCard } from '@/components/proto/ProtoGlassCard';
export { ProtoSectionHeader as SectionLabel } from '@/components/proto/ProtoSectionHeader';
export { ProtoToolbarIconButton as HeaderIconButton } from '@/components/proto/ProtoSearchToolbar';
export { FitText, useScreenScale } from './FitText';
export { GoalTile } from './GoalTile';
export { PillButton } from './PillButton';
export {
  AnimatedBar,
  AnimatedFill,
  PressScale,
  Reveal,
  useCountUp,
  usePopOnActive,
  usePressScale,
} from './motion';
export {
  AreaSparkline,
  CHART_PALETTE,
  monoShade,
  RingGauge,
  SplitBar,
  SUBTLE_ACCENTS,
  accentForKey,
  withAlpha,
  type SplitSegment,
} from './charts';

type IoniconName = keyof typeof Ionicons.glyphMap;

export const ROW_ICON_WELL = 40;
const ROW_PAD_H = 14;
const ROW_GAP = 12;
/** Left edge of row copy — progress bars / sub-content align here. */
export const ROW_TEXT_INSET = ROW_PAD_H + ROW_ICON_WELL + ROW_GAP;

/* ───────────────────────── PageHeader ───────────────────────── */

type PageHeaderProps = {
  title: string;
  topInset: number;
  /** Small muted line under the title (e.g. « Octobre 2026 »). */
  subtitle?: string;
  /** Bigger subtitle, for a greeting rather than a date. */
  subtitleLarge?: boolean;
  trailing?: ReactNode;
};

/** Same metrics as `TransactionsViewHeader`. Parent owns horizontal padding. */
export function PageHeader({ title, topInset, subtitle, subtitleLarge = false, trailing }: PageHeaderProps) {
  const { colors } = useAppTheme();
  return (
    <View style={{ paddingTop: topInset + SCREEN_TOP_GUTTER }}>
      <View style={[styles.headerBar, { marginBottom: PAGE_TITLE_CONTENT_GAP }]}>
        <View style={styles.headerCopy}>
          <FitText
            style={[PAGE_TITLE_STYLE, styles.pageTitle, { color: colors.text }]}
            fontSize={PAGE_TITLE_STYLE.fontSize ?? 32}
            lineHeight={40}
            minScale={0.7}
            responsive
          >
            {title}
          </FitText>
          {subtitle ? (
            <FitText
              style={[styles.pageSubtitle, subtitleLarge && jakartaSemiboldText, { color: subtitleLarge ? colors.textSecondary : colors.textMuted }]}
              fontSize={subtitleLarge ? 17 : 13}
              lineHeight={subtitleLarge ? 22 : 17}
              minScale={0.85}
            >
              {subtitle}
            </FitText>
          ) : null}
        </View>
        {trailing ? <View style={styles.headerTrailing}>{trailing}</View> : null}
      </View>
    </View>
  );
}

/* ───────────────────────── IconWell ───────────────────────── */

type IconWellProps = {
  icon?: IoniconName;
  color?: string;
  /** Tinted background (e.g. category color at low alpha). Defaults to surfaceElevated. */
  background?: string;
  size?: number;
  children?: ReactNode;
};

export function IconWell({ icon, color, background, size = ROW_ICON_WELL, children }: IconWellProps) {
  const { colors } = useAppTheme();
  const nested = useInNestedCard();
  return (
    <View
      style={[
        styles.iconWell,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.3),
          // Dans une tuile (déjà un ton plus claire), le puits prend le ton de la carte.
          backgroundColor: background ?? (nested ? colors.containerBackground : colors.surfaceElevated),
        },
      ]}
    >
      {children ??
        (icon ? (
          <AppIcon
            family="ionicons"
            name={icon}
            size={Math.round(size * 0.5)}
            color={color ?? colors.textMuted}
          />
        ) : null)}
    </View>
  );
}

/** Calendar-style well: short month over day number (bills, échéances). */
export function DateWell({ month, day }: { month: string; day: string | number }) {
  const { colors } = useAppTheme();
  return (
    <IconWell>
      <Text style={[styles.dateMonth, { color: colors.textMuted }]}>{month}</Text>
      <Text style={[styles.dateDay, { color: colors.text }]}>{day}</Text>
    </IconWell>
  );
}

/* ───────────────────────── ListRow ───────────────────────── */

type ListRowProps = {
  title: string;
  subtitle?: string;
  /** Override the muted subtitle colour (e.g. amber for « Demain »). */
  subtitleColor?: string;
  leading?: ReactNode;
  /** Small tag on the title line, right after the name (e.g. a shortfall chip). */
  titleBadge?: ReactNode;
  /** Right column, primary line (money uses transaction-row amount face). */
  value?: string;
  valueColor?: string;
  /** Quieter value (15 px semibold) for balance lists where the amount shouldn't dominate. */
  compactValue?: boolean;
  /** Right column, small muted line above the value (e.g. « Dans 2 j »). */
  /** Small line above the value; a node (e.g. a countdown tag) renders as is. */
  valueAbove?: ReactNode;
  /** Right column, small muted second line. */
  valueSub?: string;
  valueSubColor?: string;
  /** 0..1 — thin animated bar under the copy, aligned with the title. */
  progress?: number;
  progressColor?: string;
  chevron?: boolean;
  /** Custom trailing node — replaces value/valueSub. */
  trailing?: ReactNode;
  isLast?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  /** Slightly larger title and subtitle (Wallet accounts, to match the cards around them). */
  large?: boolean;
  /** Value on the title line instead of centred on the row. */
  valueOnTitleLine?: boolean;
  /** Small muted subtitle above the title instead of below (Wallet: « Chèque ··4521 » over « Desjardins »). */
  subtitleAbove?: boolean;
};

export function ListRow({
  title,
  subtitle,
  subtitleColor,
  leading,
  titleBadge,
  value,
  valueColor,
  compactValue = false,
  valueAbove,
  valueSub,
  valueSubColor,
  progress,
  progressColor,
  chevron = false,
  trailing,
  isLast = false,
  onPress,
  accessibilityLabel,
  large = false,
  valueOnTitleLine = false,
  subtitleAbove = false,
}: ListRowProps) {
  const { colors } = useAppTheme();
  const nested = useInNestedCard();

  // Plain Text, wrapped to two lines: a shrinking FitText made long rows read smaller than their neighbours.
  const subtitleText = subtitle ? (
    <Text
      style={[
        styles.rowSubtitle,
        subtitleAbove && styles.rowSubtitleAbove,
        jakartaMediumText,
        { color: subtitleColor ?? colors.textMuted, fontSize: large ? 13 : 12.5, lineHeight: large ? 17 : 16 },
      ]}
      numberOfLines={2}
    >
      {subtitle}
    </Text>
  ) : null;

  const body = (
    <>
      <View style={styles.row}>
        {leading ? <View style={styles.leading}>{leading}</View> : null}
        <View style={styles.copy}>
          {subtitle && subtitleAbove ? subtitleText : null}
          <Text
            style={[
              styles.rowTitle,
              jakartaSemiboldText,
              { color: colors.text, fontSize: large ? 16 : 15, lineHeight: large ? 21 : 20 },
            ]}
            numberOfLines={2}
          >
            {title}
          </Text>
          {titleBadge ? <View style={styles.titleBadge}>{titleBadge}</View> : null}
          {subtitle && !subtitleAbove ? subtitleText : null}
        </View>
        {trailing ?? (
          value != null || valueSub != null || valueAbove != null ? (
            <View style={[styles.valueCol, valueOnTitleLine && (subtitleAbove ? styles.valueColBottom : styles.valueColTop)]}>
              {valueAbove != null && typeof valueAbove !== 'string' ? (
                <View style={styles.valueAboveNode}>{valueAbove}</View>
              ) : valueAbove ? (
                <FitText
                  align="right"
                  minScale={0.8}
                  style={[styles.rowSubtitle, jakartaSemiboldText, styles.valueAbove, { color: colors.textSecondary }]}
                >
                  {valueAbove}
                </FitText>
              ) : null}
              {value != null ? (
                <FitText
                  align="right"
                  minScale={0.8}
                  style={[
                    large
                      ? // Wallet balances: semibold like transaction amounts, so the card total above stays the boldest figure.
                        [
                          transactionRowAmountTypography({ fontSize: 16, lineHeight: 21 }),
                          { color: valueColor ?? colors.text, letterSpacing: -0.3 },
                        ]
                      : [
                          compactValue
                            ? [jakartaSemiboldText, { fontSize: 15, lineHeight: 20 }]
                            : transactionRowAmountTypography({ fontSize: 16.5, lineHeight: 22 }),
                          { color: valueColor ?? colors.text, letterSpacing: -0.3 },
                        ],
                  ]}
                >
                  {value}
                </FitText>
              ) : null}
              {valueSub ? (
                <FitText
                  align="right"
                  minScale={0.8}
                  style={[styles.rowSubtitle, jakartaMediumText, { color: valueSubColor ?? colors.textMuted }]}
                >
                  {valueSub}
                </FitText>
              ) : null}
            </View>
          ) : null
        )}
        {chevron ? (
          <AppIcon
            family="ionicons"
            name="chevron-forward"
            size={16}
            color={colors.textMuted}
            style={styles.chevron}
          />
        ) : null}
      </View>
      {progress != null ? (
        <AnimatedBar
          progress={progress}
          color={progressColor ?? colors.accentGreen}
          trackColor={colors.borderSubtle}
          height={5}
          style={[styles.progress, { marginLeft: leading ? ROW_TEXT_INSET : ROW_PAD_H }]}
        />
      ) : null}
    </>
  );

  const separator = !isLast && !nested && {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.containerBorder,
  };

  if (!onPress) {
    return (
      <View style={[styles.hit, separator]} accessibilityLabel={accessibilityLabel}>
        {body}
      </View>
    );
  }
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (value ? `${title}, ${value}` : title)}
      scaleTo={0.98}
      onPress={() => {
        tapHaptic();
        onPress();
      }}
      style={[styles.hit, separator]}
    >
      {body}
    </PressScale>
  );
}

/** Muted placeholder line inside a ListCard. */
export function EmptyRow({ label, actionLabel, onAction }: { label: string; actionLabel?: string; onAction?: () => void }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.emptyRow}>
      <Text style={[styles.rowSubtitle, jakartaMediumText, { color: colors.textMuted, flexShrink: 1, flexGrow: 1 }]}>
        {label}
      </Text>
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => {
            tapHaptic();
            onAction();
          }}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <Text style={[typographyKit.metaSemibold, { color: colors.text }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/* ───────────────────────── SummaryCard ───────────────────────── */

export type SummaryStat = { label: string; value: string; color?: string; dot?: string };

type SummaryCardProps = {
  label: string;
  amount: string;
  amountColor?: string;
  /**
   * Raw number behind `amount` — when set with `formatAmount`, the hero eases
   * (count-up) whenever the value changes.
   */
  amountValue?: number;
  formatAmount?: (value: number) => string;
  /** Small coloured text to the right of the label (e.g. trend « +2,3 % »). */
  badge?: { label: string; color: string };
  footer?: string;
  stats?: SummaryStat[];
  /** Chart / visual slot under the hero amount. */
  children?: ReactNode;
  /** Visual placed to the right of the hero amount (ring gauge…). */
  aside?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  /** Page hero: same content without the card container (sits directly on the canvas). */
  bare?: boolean;
  /** « title » = card-title label (same type as the Copilote widget header) instead of a muted caption. */
  labelVariant?: 'caption' | 'title';
  /** Center each stat's label and value within its column. */
  centerStats?: boolean;
  /** Drop the label + amount line when the page already shows that number above the card. */
  hideHero?: boolean;
  /** Type only, same as the Comptes « Valeur nette » card: caps eyebrow, 23 amount, money-face figures. */
  walletType?: boolean;
  /** Page hero (top of a tab): no card, 34 px amount — same as the Accueil / Portefeuille hero. */
  hero?: boolean;
};

function SummaryAmount({
  amount,
  amountValue,
  formatAmount,
  color,
  walletType = false,
  hero = false,
}: {
  amount: string;
  amountValue?: number;
  formatAmount?: (value: number) => string;
  color: string;
  walletType?: boolean;
  hero?: boolean;
}) {
  const animated = useCountUp(amountValue ?? 0);
  const text = amountValue != null && formatAmount ? formatAmount(animated) : amount;
  const size = hero ? 34 : walletType ? 23 : 28;
  return (
    <FitText
      style={[
        moneyAmountTypography({ tier: 'stat', fontSize: size }),
        { color },
        !walletType && !hero && { letterSpacing: -0.8 },
      ]}
      fontSize={size}
      lineHeight={Math.round(size * 1.24)}
      minScale={0.55}
      responsive
      accessibilityLabel={amount}
      measureText={amount}
    >
      {text}
    </FitText>
  );
}

/** Same shell as `SpendAndSaveCard`, with a larger hero amount and a chart slot. */
/** Container-less stand-in for ProtoGlassCard (same props) — used by `SummaryCard bare`. */
function BareShell({ children, style }: { children?: ReactNode; padding?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.bareShell, style]}>{children}</View>;
}

export function SummaryCard({
  label,
  amount,
  amountColor,
  amountValue,
  formatAmount,
  badge,
  footer,
  stats,
  children,
  aside,
  onPress,
  accessibilityLabel,
  style,
  bare = false,
  labelVariant = 'caption',
  centerStats = false,
  hideHero = false,
  walletType = false,
  hero = false,
}: SummaryCardProps) {
  const { colors } = useAppTheme();
  const Shell = bare || hero ? BareShell : ProtoGlassCard;
  const card = (
    <Shell padding={16} style={[styles.summaryCard, style]}>
      {hideHero ? null : (
      <View style={styles.summaryTop}>
        <View style={styles.summaryHero}>
          <View style={styles.summaryLabelRow}>
            <FitText
              style={
                walletType
                  ? [styles.summaryEyebrow, { color: colors.text }] // white: the muted caption was too faint
                  : labelVariant === 'title'
                    ? [styles.summaryTitle, jakartaSemiboldText, { color: colors.text }]
                    : [styles.summaryLabel, { color: colors.textMuted }]
              }
            >
              {label}
            </FitText>
            {badge && !aside ? (
              <Text style={[styles.summaryBadge, { color: badge.color }]}>
                {badge.label}
              </Text>
            ) : null}
          </View>
          <SummaryAmount
            amount={amount}
            amountValue={amountValue}
            formatAmount={formatAmount}
            color={amountColor ?? colors.text}
            walletType={walletType}
            hero={hero}
          />
          {badge && aside ? (
            <Text style={[styles.summaryBadge, { color: badge.color }]}>
              {badge.label}
            </Text>
          ) : null}
        </View>
        {aside}
      </View>
      )}
      {children}
      {stats && stats.length > 0 ? (
        <View style={[styles.statRow, { borderTopColor: colors.borderSubtle }]}>
          {stats.map((stat, index) => (
            <View
              key={stat.label}
              style={[
                styles.statCell,
                centerStats && styles.statCellCentered,
                index > 0 && {
                  borderLeftWidth: StyleSheet.hairlineWidth,
                  borderLeftColor: colors.borderSubtle,
                  paddingLeft: centerStats ? 0 : spacing.md,
                },
              ]}
            >
              {stat.dot ? (
                <View style={[styles.statLabelRow, centerStats && styles.statLabelRowCentered]}>
                  <View style={[styles.statDot, { backgroundColor: stat.dot }]} />
                  <Text style={[styles.statLabel, walletType && styles.statLabelWallet, { color: colors.textMuted }]} numberOfLines={1}>
                    {stat.label}
                  </Text>
                </View>
              ) : (
                <FitText align={centerStats ? 'center' : undefined} style={[styles.statLabel, walletType && styles.statLabelWallet, { color: colors.textMuted }]}>
                  {stat.label}
                </FitText>
              )}
              <FitText
                align={centerStats ? 'center' : undefined}
                style={
                  walletType
                    ? [moneyAmountTypography({ tier: 'row', fontSize: 16 }), { color: stat.color ?? colors.text }]
                    : [
                        transactionRowAmountTypography({ fontSize: 16, lineHeight: 21 }),
                        { color: stat.color ?? colors.text, letterSpacing: -0.3 },
                      ]
                }
                fontSize={16}
                lineHeight={21}
                minScale={0.6}
              >
                {stat.value}
              </FitText>
            </View>
          ))}
        </View>
      ) : null}
      {footer ? (
        <Text style={[styles.summaryFooter, { color: colors.textMuted }]} numberOfLines={2}>
          {footer}
        </Text>
      ) : null}
    </Shell>
  );
  if (!onPress) return <Reveal>{card}</Reveal>;
  return (
    <Reveal>
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? `${label}, ${amount}`}
      scaleTo={0.985}
      onPress={() => {
        tapHaptic();
        onPress();
      }}
      style={{ width: '100%' }}
    >
      {card}
    </PressScale>
    </Reveal>
  );
}

/** Vertical rhythm between page sections (matches Transactions day groups). */
export const SECTION_GAP = spacing.lg;

const styles = StyleSheet.create({
  titleBadge: { flexDirection: 'row', marginTop: 4 },
  valueAbove: { marginBottom: 4 },
  valueAboveNode: { alignSelf: 'flex-end', marginBottom: 6 },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.lg,
    gap: spacing.sm,
  },
  headerCopy: { flex: 1, minWidth: 0 },
  headerTrailing: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pageTitle: { paddingVertical: 2 },
  pageSubtitle: { ...typographyKit.metaMedium, marginTop: 2 },
  iconWell: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  dateMonth: {
    ...jakartaMediumText,
    fontSize: 9,
    lineHeight: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  dateDay: {
    ...jakartaSemiboldText,
    fontSize: 15,
    lineHeight: 18,
  },
  hit: { alignSelf: 'stretch', width: '100%' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    paddingHorizontal: ROW_PAD_H,
    paddingVertical: 12,
    minHeight: 64,
  },
  leading: { marginRight: ROW_GAP, flexShrink: 0 },
  copy: { flex: 1, minWidth: 0, justifyContent: 'center', marginRight: ROW_GAP },
  rowTitle: { letterSpacing: -0.2 },
  rowSubtitle: { fontSize: 12.5, lineHeight: 16, marginTop: 2 },
  rowSubtitleAbove: { marginTop: 0, marginBottom: 2 },
  valueCol: { alignItems: 'flex-end', flexShrink: 1, minWidth: 0, maxWidth: '50%' },
  // The copy is taller than the logo, so the row top is the title line.
  valueColTop: { alignSelf: 'flex-start' },
  valueColBottom: { alignSelf: 'flex-end' },
  chevron: { marginLeft: spacing.xs },
  progress: { marginRight: ROW_PAD_H, marginTop: -4, marginBottom: 12 },
  emptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: ROW_PAD_H,
    paddingVertical: 18,
    gap: spacing.sm,
  },
  summaryCard: { gap: 12 },
  bareShell: { paddingVertical: 4 },
  summaryTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  summaryHero: { flex: 1, minWidth: 0, gap: 4 },
  summaryLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  summaryLabel: { ...typographyKit.metaMedium, fontSize: 12, letterSpacing: -0.1, flexShrink: 1 },
  summaryEyebrow: { ...typographyKit.eyebrow, fontSize: 11, letterSpacing: 0.6, marginBottom: 2, flexShrink: 1 },
  summaryBadge: { ...typographyKit.metaSemibold, fontSize: 12.5, lineHeight: 16, flexShrink: 0 },
  summaryFooter: { ...typographyKit.metaMedium, fontSize: 11.5, letterSpacing: -0.1 },
  statRow: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.md,
  },
  statCell: { flex: 1, minWidth: 0, gap: 3 },
  statCellCentered: { alignItems: 'center' },
  summaryTitle: { fontSize: 15, lineHeight: 20, letterSpacing: -0.2, flexShrink: 1 },
  statLabel: { ...typographyKit.metaMedium, fontSize: 11, lineHeight: 14 },
  statLabelWallet: { ...jakartaMediumText, fontSize: 12, lineHeight: 16 },
  statLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  statLabelRowCentered: { alignSelf: 'center' },
  statDot: { width: 6, height: 6, borderRadius: 3 },
  pressed: { opacity: 0.78 },
});
