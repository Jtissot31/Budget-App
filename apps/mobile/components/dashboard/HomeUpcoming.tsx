/**
 * Accueil — sections du bas, plus visuelles :
 * - NextPayments : le prochain paiement en vedette + les suivants en carrousel.
 * - SpendingSnapshot : où va l'argent ce mois (top catégories).
 * - GoalsOverview : progression globale de l'épargne au-dessus de la grille d'objectifs.
 */
import { type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { PayIcon } from '@/components/agenda/ProtoAgendaScreen';
import { BudgetCategoryIcon } from '@/components/budget/BudgetCategoryIcon';
import { AppIcon } from '@/components/icons/AppIcon';
import { AnimatedBar, AreaSparkline, FitText, ListCard, ListRow, PressScale, RingGauge, withAlpha } from '@/components/kit';
import {
  jakartaMediumText,
  jakartaRegularText,
  jakartaExtraBoldText,
  jakartaSemiboldText,
  moneyAmountTypography,
  PAGE_PADDING_HORIZONTAL,
  transactionRowAmountTypography,
  typographyKit,
} from '@/constants/theme';
import type { BudgetCategoryUiModel } from '@/lib/budgetCategoryModel';
import { formatDisplayMoneyAbsolute, formatDisplayMoneyAbsoluteExact } from '@/lib/formatDisplayMoney';
import { tapHaptic } from '@/lib/haptics';
import { BUDGET_NEAR } from '@/lib/budgetTone';
import { useAppTheme } from '@/lib/themeContext';
import type { AgendaBill } from '@/types';

const AMBER = '#F59E0B';
const CAROUSEL_MAX = 3;
/** Low-balance warnings cover the next payment and anything due up to this many days after it. */
const WARN_WINDOW_DAYS = 3;
/** Fallback until the row is measured; then two cards fill it exactly, margin to margin. */
const CARD_WIDTH = 136;
const CARD_GAP = 10;
const TOP_CATEGORIES = 4;
/** Monochrome steps for « Où va ton argent » — biggest category brightest, no bright hues. */
const MONO_TONES_DARK = ['#D4D4D8', '#A1A1AA', '#71717A', '#52525B'];
const MONO_TONES_LIGHT = ['#27272A', '#52525B', '#A1A1AA', '#D4D4D8'];

export type UpcomingRow = { dateKey: string; bill: AgendaBill };

export function daysUntil(dateKey: string, now = new Date()): number {
  const due = new Date(`${dateKey}T12:00:00`);
  const today = new Date(now);
  today.setHours(12, 0, 0, 0);
  return Math.max(0, Math.round((due.getTime() - today.getTime()) / 86_400_000));
}

/** « Aujourd'hui », « Demain », the weekday within the week (« Jeudi »), then « Dans N j ». */
export function countdownLabel(days: number, dateKey?: string): string {
  if (days === 0) return 'Aujourd’hui';
  if (days === 1) return 'Demain';
  if (dateKey && days > 1 && days < 7) {
    const day = new Date(`${dateKey}T12:00:00`).toLocaleDateString('fr-CA', { weekday: 'long' });
    return day.charAt(0).toUpperCase() + day.slice(1);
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
  return (
    <View style={[styles.countdownTag, { backgroundColor: urgent ? colors.text : colors.surfaceElevated }]}>
      <Text style={[styles.countdownTagText, { color: urgent ? colors.background : colors.text }]} numberOfLines={1}>
        {countdownLabel(days, dateKey)}
      </Text>
    </View>
  );
}

function weekdayLabel(dateKey: string): string {
  const label = new Date(`${dateKey}T12:00:00`).toLocaleDateString('fr-CA', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function open(action: () => void) {
  tapHaptic();
  action();
}

/* ───────────────────────── Prochain paiement ───────────────────────── */

/** Compact amber tag: warning glyph + « Insuffisant −65$ ». */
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

export function NextPayments({
  rows,
  onOpen,
  shortfallFor,
}: {
  rows: readonly UpcomingRow[];
  /** Opens that payment in Agenda; no row → the Agenda itself. */
  onOpen: (row?: UpcomingRow) => void;
  /** Amount missing in the paying account for that row (0 = covered). */
  shortfallFor?: (row: UpcomingRow) => number;
}) {
  const { colors } = useAppTheme();
  const [next, ...rest] = rows;
  if (!next) return null;
  const nextDays = daysUntil(next.dateKey);
  const nextShortfall = shortfallFor?.(next) ?? 0;
  const others = rest.slice(0, CAROUSEL_MAX);

  // Inset grouped list: the next payment leads the card, the following ones are rows under it.
  return (
    <ListCard>
      <PressScale
        accessibilityRole="button"
        accessibilityLabel={`Prochain paiement : ${next.bill.name}, ${formatDisplayMoneyAbsolute(next.bill.amount)}, ${countdownLabel(nextDays)}`}
        scaleTo={0.98}
        onPress={() => open(() => onOpen(next))}
        style={[styles.featured, others.length > 0 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.containerBorder }]}
      >
        {/* One row like the list below, just larger: name + chip / date · account, countdown over the amount. */}
        <View style={styles.heroTop}>
          <PayIcon bill={next.bill} />
          <View style={styles.heroCopy}>
            <FitText
              style={[styles.heroName, jakartaSemiboldText, { color: colors.text }]}
              fontSize={16}
              lineHeight={21}
              minScale={0.7}
            >
              {next.bill.name}
            </FitText>
            <FitText style={[styles.sub, jakartaRegularText, { color: colors.textMuted }]}>
              {[weekdayLabel(next.dateKey), next.bill.account].filter(Boolean).join(' · ')}
            </FitText>
            {nextShortfall > 0 ? (
              <View style={styles.chipRow}>
                <ShortfallChip amount={nextShortfall} />
              </View>
            ) : null}
          </View>
          <View style={styles.heroRight}>
            <View style={styles.countdownLift}>
              <CountdownTag days={nextDays} dateKey={next.dateKey} />
            </View>
            <FitText
              style={[moneyAmountTypography({ tier: 'stat', fontSize: 22 }), { color: colors.text }]}
              fontSize={22}
              lineHeight={27}
              minScale={0.6}
              align="right"
            >
              {`−${formatDisplayMoneyAbsolute(next.bill.amount)}`}
            </FitText>
          </View>
        </View>
      </PressScale>
      {others.map(({ dateKey, bill }, index) => {
        const days = daysUntil(dateKey);
        // Warn only for what's actually due soon: within 3 days of the featured payment.
        const missing = shortfallFor?.({ dateKey, bill }) ?? 0;
        const short = days - nextDays <= WARN_WINDOW_DAYS && missing > 0;
        return (
          <ListRow
            key={`${bill.sourceId ?? bill.name}:${dateKey}`}
            leading={<PayIcon bill={bill} />}
            title={bill.name}
            // Shortfall as a small chip under the name; the countdown sits above the amount.
            titleBadge={short ? <ShortfallChip amount={missing} /> : undefined}
            valueAbove={<CountdownTag days={days} dateKey={dateKey} />}
            value={`−${formatDisplayMoneyAbsolute(bill.amount)}`}
            compactValue
            isLast={index === others.length - 1}
            onPress={() => onOpen({ dateKey, bill })}
            accessibilityLabel={`${bill.name}, ${formatDisplayMoneyAbsolute(bill.amount)}, ${countdownLabel(days)}${short ? `, il manque ${formatDisplayMoneyAbsolute(Math.ceil(missing))}` : ''}`}
          />
        );
      })}
    </ListCard>
  );
}

/* ───────────────────────── Où va l'argent ───────────────────────── */

export function SpendingSnapshot({
  categories,
  onOpenCategory,
}: {
  categories: readonly BudgetCategoryUiModel[];
  /** Opens that category's budget detail. */
  onOpenCategory: (categoryId: string) => void;
}) {
  const { colors, isLight } = useAppTheme();
  const spending = categories.filter((c) => c.spent > 0).sort((a, b) => b.spent - a.spent);
  const total = spending.reduce((sum, c) => sum + c.spent, 0);
  if (total <= 0) return null;
  const top = spending.slice(0, TOP_CATEGORIES);
  const otherSpent = total - top.reduce((sum, c) => sum + c.spent, 0);
  const tones = isLight ? MONO_TONES_LIGHT : MONO_TONES_DARK;
  const segments = [
    ...top.map((c, i) => ({ key: c.id, share: c.spent / total, color: tones[i % tones.length]! })),
    ...(otherSpent > 0 ? [{ key: 'other', share: otherSpent / total, color: colors.borderStrong }] : []),
  ];

  return (
    <ListCard padding={16}>
        <View style={styles.stack}>
          {segments.map((s) => (
            <View key={s.key} style={{ flex: s.share, backgroundColor: s.color }} />
          ))}
        </View>
        {top.map((c, i) => {
          const share = c.spent / total;
          const color = tones[i % tones.length]!;
          return (
            <PressScale
              key={c.id}
              accessibilityRole="button"
              accessibilityLabel={`${c.name}, ${formatDisplayMoneyAbsolute(c.spent)}, ouvrir le budget`}
              scaleTo={0.98}
              onPress={() => open(() => onOpenCategory(c.id))}
            >
            <View style={[styles.catRow, i === 0 && { marginTop: 14 }]}>
              {/* Same bare, colour-coded glyph as the Budget list. */}
              <View style={styles.catIcon}>
                <BudgetCategoryIcon icon={c.icon} name={c.name} id={c.id} tint={colors.text} bare wellSize={36} glyphSize={24} />
              </View>
              <View style={styles.catBody}>
                <View style={styles.catLine}>
                  <FitText style={[styles.catName, jakartaSemiboldText, { color: colors.text }]}>
                    {c.name}
                  </FitText>
                  <Text style={[moneyAmountTypography({ tier: 'card', fontSize: 14 }), styles.catAmount, { color: colors.text }]}>
                    {formatDisplayMoneyAbsolute(c.spent)}
                  </Text>
                </View>
                <View style={styles.catLine}>
                  <AnimatedBar
                    progress={share}
                    color={color}
                    trackColor={colors.borderSubtle}
                    height={5}
                    delay={i * 80}
                    style={styles.catBar}
                  />
                  <Text style={[styles.catPct, { color: colors.textMuted }]}>{`${Math.round(share * 100)} %`}</Text>
                </View>
              </View>
            </View>
            </PressScale>
          );
        })}
    </ListCard>
  );
}

/* ───────────────────────── Objectifs ───────────────────────── */

/** Single goal → one full-width landscape card: ring on the left, numbers on the right. */
export function GoalWideCard({
  name,
  icon,
  saved,
  target,
  hidden = false,
  selecting = false,
  selected = false,
  onPress,
  grouped = false,
  isLast = false,
}: {
  /** Row inside a shared ListCard (inset grouped list): no own card, hairline under it unless `isLast`. */
  grouped?: boolean;
  isLast?: boolean;
  name: string;
  icon: React.ReactNode;
  saved: number;
  target: number;
  /** Wallet « hide balances » mode — amounts masked, ring/percent stay. */
  hidden?: boolean;
  /** Wallet « Modifier »: a check replaces the percentage. */
  selecting?: boolean;
  selected?: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  const progress = target > 0 ? Math.min(1, saved / target) : 0;
  const left = Math.max(0, target - saved);
  const show = (value: number) => (hidden ? '••••' : formatDisplayMoneyAbsolute(value));
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${Math.round(progress * 100)} %`}
      scaleTo={0.97}
      onPress={() => open(onPress)}
      style={[
        styles.goalWide,
        grouped
          ? [styles.groupedRow, selecting && selected && { backgroundColor: colors.surfaceElevated }]
          : [
              { backgroundColor: colors.containerBackground },
              selecting && { borderWidth: StyleSheet.hairlineWidth, borderColor: selected ? colors.text : colors.containerBorder },
            ],
      ]}
    >
      <GroupedDivider show={grouped && !isLast} />
      <RingGauge progress={progress} color={colors.accentGreen} size={54} stroke={4}>
        <View style={[styles.goalIconWell, { backgroundColor: colors.surfaceElevated }]}>{icon}</View>
      </RingGauge>
      <View style={styles.goalWideBody}>
        <View style={styles.catLine}>
          <Text style={[styles.goalWideName, jakartaSemiboldText, { color: colors.text }]} numberOfLines={2}>{name}</Text>
          {selecting ? (
            <AppIcon
              family="ionicons"
              name={selected ? 'checkmark-circle' : 'ellipse-outline'}
              size={22}
              color={selected ? colors.text : colors.textMuted}
            />
          ) : (
            <Text style={[styles.goalWidePct, jakartaSemiboldText, { color: colors.accentGreen }]}>
              {`${Math.round(progress * 100)} %`}
            </Text>
          )}
        </View>
        <FitText
          style={[moneyAmountTypography({ tier: 'stat', fontSize: 19 }), { color: colors.text }]}
          fontSize={19}
          lineHeight={25}
          minScale={0.6}
        >
          {`${show(saved)} `}
          <Text style={[styles.sub, jakartaMediumText, { color: colors.textMuted }]}>
            {`sur ${show(target)}`}
          </Text>
        </FitText>
        <AnimatedBar
          progress={progress}
          color={colors.accentGreen}
          trackColor={colors.borderSubtle}
          height={6}
          style={styles.goalWideBar}
        />
        <Text style={[styles.sub, jakartaMediumText, { color: colors.textMuted }]}>
          {left > 0 ? `Encore ${show(left)}` : 'Objectif atteint'}
        </Text>
      </View>
    </PressScale>
  );
}

/** « Ajouter » as the last card of a list: same card as a goal / loan, a + where the ring goes. */
export function AddWideCard({
  label,
  onPress,
  grouped = false,
}: {
  label: string;
  onPress: () => void;
  /** Last row of a shared ListCard (inset grouped list) instead of its own card. */
  grouped?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={label}
      scaleTo={0.98}
      onPress={() => open(onPress)}
      style={[styles.goalWide, styles.addWide, grouped ? styles.groupedRow : { backgroundColor: colors.containerBackground }]}
    >
      <View style={styles.addWideLead}>
        <View style={[styles.goalIconWell, { backgroundColor: colors.surfaceElevated }]}>
          <AppIcon family="ionicons" name="add" size={20} color={colors.text} />
        </View>
      </View>
      <Text style={[styles.goalWideName, jakartaSemiboldText, { color: colors.text }]} numberOfLines={1}>
        {label}
      </Text>
    </PressScale>
  );
}

/** Loan card → one full-width landscape card: ring on the left showing repayment %, numbers on the right. */
export function LoanWideCard({
  name,
  icon,
  principal,
  remaining,
  hidden = false,
  onPress,
  grouped = false,
  isLast = false,
}: {
  /** Row inside a shared ListCard (inset grouped list): no own card, hairline under it unless `isLast`. */
  grouped?: boolean;
  isLast?: boolean;
  name: string;
  icon: React.ReactNode;
  principal: number;
  remaining: number;
  /** Wallet « hide balances » mode — amounts masked, ring/percent stay. */
  hidden?: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  const progress = principal > 0 ? Math.min(1, Math.max(0, principal - remaining) / principal) : 0;
  const done = principal > 0 && remaining <= 0.005;
  const show = (value: number) => (hidden ? '••••' : formatDisplayMoneyAbsoluteExact(value));
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${Math.round(progress * 100)} % remboursé`}
      scaleTo={0.97}
      onPress={() => open(onPress)}
      style={[styles.goalWide, grouped ? styles.groupedRow : { backgroundColor: colors.containerBackground }]}
    >
      <GroupedDivider show={grouped && !isLast} />
      <RingGauge progress={progress} color={colors.accentGreen} size={54} stroke={4}>
        <View style={[styles.goalIconWell, { backgroundColor: colors.surfaceElevated }]}>{icon}</View>
      </RingGauge>
      <View style={styles.goalWideBody}>
        <View style={styles.catLine}>
          <Text style={[styles.goalWideName, jakartaSemiboldText, { color: colors.text }]} numberOfLines={2}>{name}</Text>
          <Text style={[styles.goalWidePct, jakartaSemiboldText, { color: colors.accentGreen }]}>
            {`${Math.round(progress * 100)} % payé`}
          </Text>
        </View>
        {/* What matters first: paid out of the total, then what is left, both as real amounts. */}
        <FitText
          style={[moneyAmountTypography({ tier: 'stat', fontSize: 19 }), { color: colors.text }]}
          fontSize={19}
          lineHeight={25}
          minScale={0.6}
        >
          {`${show(Math.max(0, principal - remaining))} `}
          <Text style={[styles.sub, jakartaMediumText, { color: colors.textMuted }]}>
            {`payé sur ${show(principal)}`}
          </Text>
        </FitText>
        <AnimatedBar
          progress={progress}
          color={colors.accentGreen}
          trackColor={colors.borderSubtle}
          height={6}
          style={styles.goalWideBar}
        />
        {done ? (
          <Text style={[styles.loanLeftLabel, jakartaSemiboldText, { color: colors.accentGreen }]}>Remboursé !</Text>
        ) : (
          <View style={styles.loanLeftRow}>
            <Text style={[styles.loanLeftLabel, jakartaMediumText, { color: colors.textMuted }]}>Reste à payer</Text>
            <Text style={[moneyAmountTypography({ tier: 'row', fontSize: 15 }), styles.loanLeftAmount, { color: colors.text }]} numberOfLines={1}>
              {show(remaining)}
            </Text>
          </View>
        )}
      </View>
    </PressScale>
  );
}

/** Hairline under a grouped row, starting under the text (16 pad + 54 ring + 16 gap). */
function GroupedDivider({ show }: { show: boolean }) {
  const { colors } = useAppTheme();
  if (!show) return null;
  return <View pointerEvents="none" style={[styles.groupedDivider, { backgroundColor: colors.containerBorder }]} />;
}

export type NetWorthStat = { label: string; value: string; dot: string; valueColor?: string };

/**
 * Net worth card (Wallet header, Accueil first card): label, amount, 30-day trend pill, sparkline,
 * then two or three figures with colour dots. Wallet passes assets / debts (and gets the split bar).
 */
export function NetWorthOverview({
  label = 'Valeur nette',
  amount,
  trend,
  trendUp,
  series,
  assets,
  debts,
  assetsValue = 0,
  debtsValue = 0,
  stats,
  subtitle,
  pill,
  chart,
  hidden = false,
  onPress,
  accessibilityLabel,
  hero = false,
}: {
  /** Page hero (Accueil, Portefeuille): bigger amount, stats under it, sparkline edge to edge at the bottom. */
  hero?: boolean;
  label?: string;
  /** Short line under the amount (Budget: « Shopping à revoir »). */
  subtitle?: { text: string; color?: string };
  /** Replaces the trend pill. */
  pill?: { label: string; color: string };
  /** Replaces the sparkline (Budget: a progress bar). */
  chart?: ReactNode;
  /** Already formatted (signed). */
  amount: string;
  /** « +3,3 % · 30 j », or null without history. */
  trend: string | null;
  trendUp: boolean;
  series: readonly number[];
  assets?: string;
  debts?: string | null;
  /** Raw totals for the assets / debts bar. */
  assetsValue?: number;
  debtsValue?: number;
  /** Replaces the assets / debts figures (Accueil: Revenus, Dépenses, Épargne). */
  stats?: NetWorthStat[];
  /** Mask amounts (Wallet œil). */
  hidden?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const { colors } = useAppTheme();
  // Colour on the pill, the line and the bar only: green going up, amber (not red) going down.
  const tone = trendUp ? colors.accentGreen : BUDGET_NEAR;
  const totalSides = assetsValue + debtsValue;
  const assetsShare = totalSides > 0 ? assetsValue / totalSides : 1;
  const showSplit = !stats && !hidden && debtsValue > 0;
  const items: NetWorthStat[] =
    stats ??
    [
      { label: 'Actifs', value: assets ?? '', dot: colors.accentGreen },
      ...(debts ? [{ label: 'Dettes', value: debts, dot: BUDGET_NEAR }] : []),
    ];
  const amountSize = hero ? 30 : 23;
  const head = (
    <View style={styles.headRow}>
      <View style={styles.headCopy}>
        <FitText style={[styles.eyebrow, { color: colors.textMuted }]}>{label}</FitText>
        <FitText
          style={[moneyAmountTypography({ tier: 'stat', fontSize: amountSize }), { color: colors.text }]}
          fontSize={amountSize}
          lineHeight={Math.round(amountSize * 1.25)}
          minScale={0.6}
        >
          {hidden ? '••••' : amount}
        </FitText>
        {subtitle ? (
          <Text style={[styles.sub, jakartaMediumText, { color: subtitle.color ?? colors.textMuted }]} numberOfLines={2}>
            {subtitle.text}
          </Text>
        ) : null}
      </View>
      {pill ? (
        <View style={styles.headPills}>
          <View style={[styles.pill, { backgroundColor: withAlpha(pill.color, 0.16) }]}>
            <Text style={[styles.pillText, { color: pill.color }]}>{pill.label}</Text>
          </View>
        </View>
      ) : trend && !hidden ? (
        <View style={styles.headPills}>
          <View style={[styles.pill, { backgroundColor: withAlpha(tone, 0.16) }]}>
            <AppIcon family="ionicons" name={trendUp ? 'trending-up' : 'trending-down'} size={13} color={tone} />
            <Text style={[styles.pillText, { color: tone }]}>{trend}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
  const split = showSplit ? (
    <View style={[styles.netWorthSplit, { backgroundColor: colors.borderSubtle }]}>
      {/* Monochrome split: assets white, debts grey — matches the labels below without a colour legend. */}
      <View style={{ flexGrow: assetsShare, backgroundColor: colors.text }} />
      <View style={{ flexGrow: 1 - assetsShare, backgroundColor: colors.borderStrong }} />
    </View>
  ) : null;
  const statCells = items.map((item) => (
    <View key={item.label} style={styles.netWorthStat}>
      <View style={styles.netWorthLabel}>
        <Text style={[styles.sub, jakartaRegularText, { color: colors.textMuted }]} numberOfLines={1}>
          {item.label}
        </Text>
      </View>
      {/* Secondary figures: semibold and smaller, so the hero total stays the only extra-bold number. */}
      <FitText
        style={[transactionRowAmountTypography({ fontSize: 15, lineHeight: 20 }), { color: item.valueColor ?? colors.text }]}
        fontSize={15}
        lineHeight={20}
        minScale={0.6}
      >
        {hidden ? '••••' : item.value}
      </FitText>
    </View>
  ));
  const sparkline = !chart && !hidden && series.length > 1;
  // Hero (Accueil, Portefeuille), Stocks-widget style: figures on top, the line runs edge to edge
  // along the bottom of the card and its fill fades into the card's bottom edge.
  const body = hero ? (
    <ListCard padding={0}>
      <View style={styles.nwHeroTop}>
        {head}
        <View style={styles.heroStats}>{statCells}</View>
        {split}
      </View>
      {chart ? <View style={styles.heroCustomChart}>{chart}</View> : null}
      {sparkline ? (
        <View style={styles.heroChart}>
          <AreaSparkline data={series} color={tone} height={72} />
        </View>
      ) : (
        <View style={styles.heroBottomPad} />
      )}
    </ListCard>
  ) : (
    <ListCard padding={16}>
      {head}
      {chart ? (
        <View style={styles.netWorthChart}>{chart}</View>
      ) : sparkline ? (
        <View style={styles.netWorthChart}>
          <AreaSparkline data={series} color={tone} height={44} />
        </View>
      ) : null}
      {split}
      <View
        style={[
          styles.netWorthStats,
          showSplit ? null : { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSubtle, paddingTop: 12 },
        ]}
      >
        {statCells}
      </View>
    </ListCard>
  );
  if (!onPress) return body;
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      scaleTo={0.98}
      onPress={() => open(onPress)}
    >
      {body}
    </PressScale>
  );
}

/** Wallet Prêts: same card as GoalsOverview, led by what is left to pay. */
export function LoansOverview({
  remaining,
  principal,
  count,
  paidOff,
  hidden = false,
  onPress,
}: {
  remaining: number;
  principal: number;
  count: number;
  paidOff: number;
  /** Mask amounts (Wallet œil). */
  hidden?: boolean;
  /** Wallet: opens the loans hub. */
  onPress?: () => void;
}) {
  const { colors } = useAppTheme();
  const progress = principal > 0 ? Math.min(1, Math.max(0, principal - remaining) / principal) : 0;
  const card = (
    <ListCard padding={16}>
      <View style={styles.headRow}>
        <View style={styles.headCopy}>
          <FitText style={[styles.eyebrow, { color: colors.textMuted }]}>
            Reste à payer au total
          </FitText>
          <FitText
            style={[moneyAmountTypography({ tier: 'stat', fontSize: 23 }), { color: colors.text }]}
            fontSize={23}
            lineHeight={29}
            minScale={0.6}
          >
            {hidden ? '••••' : formatDisplayMoneyAbsoluteExact(remaining)}
          </FitText>
          <FitText style={[styles.sub, jakartaMediumText, { color: colors.textMuted }]}>
            {hidden ? 'sur ••••' : `sur ${formatDisplayMoneyAbsoluteExact(principal)}`}
          </FitText>
        </View>
        <View style={styles.headPills}>
          <View style={[styles.pill, { backgroundColor: withAlpha('#22C55E', 0.16) }]}>
            <Text style={[styles.pillText, { color: colors.accentGreen }]}>{`${Math.round(progress * 100)} % payé`}</Text>
          </View>
          <View style={[styles.pill, { backgroundColor: colors.surfaceElevated }]}>
            <AppIcon family="ionicons" name="trophy-outline" size={12} color={colors.textSecondary} />
            <Text style={[styles.pillText, { color: colors.textSecondary }]}>
              {`${paidOff}/${count}`}
            </Text>
          </View>
        </View>
      </View>
      <AnimatedBar
        progress={progress}
        color={colors.accentGreen}
        trackColor={colors.borderSubtle}
        height={8}
        style={styles.goalBar}
      />
    </ListCard>
  );
  if (!onPress) return card;
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel="Ouvrir les prêts"
      scaleTo={0.98}
      onPress={() => open(onPress)}
    >
      {card}
    </PressScale>
  );
}

export function GoalsOverview({
  saved,
  target,
  count,
  reached,
  hidden = false,
  onPress,
}: {
  saved: number;
  target: number;
  count: number;
  reached: number;
  /** Mask amounts (Wallet œil). */
  hidden?: boolean;
  /** Wallet: opens the goals hub. */
  onPress?: () => void;
}) {
  const { colors } = useAppTheme();
  const progress = target > 0 ? Math.min(1, saved / target) : 0;
  const card = (
    <ListCard padding={16}>
      <View style={styles.headRow}>
        <View style={styles.headCopy}>
          <FitText style={[styles.eyebrow, { color: colors.textMuted }]}>
            Épargné au total
          </FitText>
          <FitText
            style={[moneyAmountTypography({ tier: 'stat', fontSize: 23 }), { color: colors.text }]}
            fontSize={23}
            lineHeight={29}
            minScale={0.6}
          >
            {hidden ? '••••' : formatDisplayMoneyAbsolute(saved)}
          </FitText>
          <FitText style={[styles.sub, jakartaMediumText, { color: colors.textMuted }]}>
            {hidden ? 'sur ••••' : `sur ${formatDisplayMoneyAbsolute(target)}`}
          </FitText>
        </View>
        <View style={styles.headPills}>
          <View style={[styles.pill, { backgroundColor: withAlpha('#22C55E', 0.16) }]}>
            <Text style={[styles.pillText, { color: colors.accentGreen }]}>{`${Math.round(progress * 100)} %`}</Text>
          </View>
          <View style={[styles.pill, { backgroundColor: colors.surfaceElevated }]}>
            <AppIcon family="ionicons" name="trophy-outline" size={12} color={colors.textSecondary} />
            <Text style={[styles.pillText, { color: colors.textSecondary }]}>
              {`${reached}/${count}`}
            </Text>
          </View>
        </View>
      </View>
      <AnimatedBar
        progress={progress}
        color={colors.accentGreen}
        trackColor={colors.borderSubtle}
        height={8}
        style={styles.goalBar}
      />
    </ListCard>
  );
  if (!onPress) return card;
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel="Ouvrir les objectifs"
      scaleTo={0.98}
      onPress={() => open(onPress)}
    >
      {card}
    </PressScale>
  );
}

const styles = StyleSheet.create({
  nwHeroTop: { padding: 16, paddingBottom: 0, gap: 14 },
  heroStats: { flexDirection: 'row', gap: 16 },
  heroCustomChart: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 },
  // Edge to edge inside the card; the area fill meets the card's rounded bottom.
  heroChart: { marginTop: 10 },
  heroBottomPad: { height: 16 },
  goalWide: { flexDirection: 'row', alignItems: 'center', gap: 16, borderRadius: 18, padding: 16 },
  groupedRow: { borderRadius: 0, backgroundColor: 'transparent' },
  groupedDivider: { position: 'absolute', left: 86, right: 0, bottom: 0, height: StyleSheet.hairlineWidth },
  goalIconWell: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  goalWideBody: { flex: 1, minWidth: 0, gap: 2 },
  goalWideName: { fontSize: 15, lineHeight: 20, flexShrink: 1 },
  goalWidePct: { fontSize: 13, flexShrink: 0 },
  featured: { padding: 16 },
  hero: { gap: 16 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroRight: { alignItems: 'flex-end', flexShrink: 0, maxWidth: '45%' },
  countdownLift: { marginBottom: 6, alignSelf: 'flex-end' },
  countdownTag: { height: 24, paddingHorizontal: 10, borderRadius: 12, justifyContent: 'center' },
  countdownTagText: { ...jakartaExtraBoldText, fontSize: 13, lineHeight: 16 },
  chipRow: { flexDirection: 'row', marginTop: 6 },
  shortChip: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 22, paddingHorizontal: 8, borderRadius: 11 },
  shortChipText: { fontSize: 12, lineHeight: 15 },
  heroCopy: { flexShrink: 1, flexGrow: 1, minWidth: 0 },
  heroName: { letterSpacing: -0.2 },
  heroBottom: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  heroAmount: { flexShrink: 1, flexGrow: 1 },
  countdown: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 28,
    paddingHorizontal: 11,
    borderRadius: 14,
    flexShrink: 0,
  },
  countdownDot: { width: 6, height: 6, borderRadius: 3 },
  countdownText: { ...typographyKit.metaSemibold, fontSize: 12.5, lineHeight: 16 },
  warning: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 10, borderRadius: 10 },
  warningText: { ...typographyKit.metaSemibold, fontSize: 12.5, flexShrink: 1 },
  cardWhenRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  headCopy: { flexShrink: 1, flexGrow: 1, minWidth: 0 },
  headPills: { alignItems: 'flex-end', gap: 6, flexShrink: 0 },
  eyebrow: { ...typographyKit.eyebrow, fontSize: 11, letterSpacing: 0.6, marginBottom: 2 },
  // letterSpacing reset: nested in tight-tracked amounts, it would swallow the thousands space (« 10000$ »).
  sub: { fontSize: 12, marginTop: 1, letterSpacing: 0 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 28,
    paddingHorizontal: 11,
    borderRadius: 14,
    flexShrink: 0,
  },
  pillText: { ...typographyKit.metaSemibold, fontSize: 12.5 },
  carousel: { marginTop: 10 },
  carouselContent: { gap: CARD_GAP },
  card: {
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 2,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 6,
  },
  cardWhen: { ...typographyKit.metaSemibold, fontSize: 12, flexShrink: 0 },
  cardName: { letterSpacing: -0.2 },
  stack: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2 },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  catIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  catBody: { flexShrink: 1, flexGrow: 1, minWidth: 0, gap: 6 },
  catLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  catName: { fontSize: 14, flexShrink: 1, flexGrow: 1 },
  catAmount: { flexShrink: 0 },
  catBar: { flexGrow: 1, flexShrink: 1 },
  catPct: { ...typographyKit.metaSemibold, fontSize: 11, minWidth: 38, textAlign: 'right' },
  goalBar: { marginTop: 14 },
  goalWideBar: { marginTop: 6, marginBottom: 4 },
  addWide: { paddingVertical: 12 },
  loanLeftRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  loanLeftLabel: { fontSize: 13, lineHeight: 18 },
  loanLeftAmount: { lineHeight: 20, flexShrink: 1 },
  addWideLead: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center' },
  netWorthChart: { marginTop: 12, marginHorizontal: -2 },
  netWorthStats: { flexDirection: 'row', gap: 16, marginTop: 12 },
  netWorthSplit: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', gap: 2, marginTop: 14 },
  netWorthLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  netWorthDot: { width: 7, height: 7, borderRadius: 3.5 },
  netWorthStat: { flexGrow: 1, flexBasis: 0, minWidth: 0, gap: 2 },
});
