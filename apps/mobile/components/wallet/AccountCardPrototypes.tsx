/**
 * Account balance containers — production MES COMPTES tiles + gallery variants.
 * Even grid cells use {@link AccountPatrimoineTile}; odd-last full-width rows
 * use {@link AccountLineTile}. Other variants stay in
 * `app/account-card-prototypes.tsx` for comparison.
 */
import { useEffect, useState, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityRole,
  type AccessibilityState,
} from 'react-native';
import { AnimatedFill } from '@/components/kit/motion';
import { AppIcon } from '@/components/icons/AppIcon';
import { RemoteLogoImage } from '@/components/IconFrame';
import { SummaryCard, type SummaryStat } from '@/components/kit';
import { OnyxContainer } from '@/components/OnyxContainer';
import { UserPickedIconWell } from '@/components/UserPickedIconWell';
import {
  ONYX_CONTAINER,
  onyxContainerCompactTilePaddingStyle,
  onyxContainerPressedStyle,
  onyxContainerRowLayoutStyle,
} from '@/constants/planFinanceKit';
import { ICON_WELL_SIZE, moneyAmountTypography, spacing, typographyKit } from '@/constants/theme';
import {
  accountBalanceIconTone,
  accountBalanceRowTitle,
  accountBalanceSubtitle,
  accountBalanceValueColor,
  accountKindTypeLabel,
  resolveSimulatedAccountLogoSources,
} from '@/lib/accountBalancePresentation';
import { creditLimitUtilizationPercent, creditUsedFromBalance } from '@/lib/creditLimitUtilization';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import { useAppTheme } from '@/lib/themeContext';
import {
  logoIconWellStyle,
  userPickedIconGlyphSize,
  userPickedIconWellStyle,
} from '@/lib/userPickedIcon';
import type { AccountKind, SimulatedAccount } from '@/types';
import { FitText } from '@/components/kit/FitText';

/** Compact tiles need a larger fill than the default 68% merchant inset. */
const INSTITUTION_LOGO_INSET_RATIO = 0.9;
/** Wide card-network wordmarks (Visa, etc.) — nearly full-well contain. */
const CARD_NETWORK_LOGO_INSET_RATIO = 0.96;
const CARD_NETWORK_LOGO_URI_RE = /visa|mastercard|amex|americanexpress|discover/i;
/**
 * Quiet « Solde dû » caption line — always reserved on patrimoine tiles so
 * credit owed and non-credit cells share one 2-col height (odd-last line tile
 * is a different format and is not constrained by this).
 */
const PATRIMOINE_CAPTION_LINE_HEIGHT = typographyKit.micro.lineHeight;
/** cardMetric (16) default line box — keeps the amount block floor stable. */
const PATRIMOINE_AMOUNT_LINE_HEIGHT = 20;
/** Onyx content floor: header + name + caption slot + amount (compact pad). */
const PATRIMOINE_TILE_MIN_HEIGHT = 132;

export type AccountCardPrototypeProps = {
  account: SimulatedAccount;
  onPress?: () => void;
};

export type AccountPatrimoineTileProps = {
  account: SimulatedAccount;
  onPress?: () => void;
  onLongPress?: () => void;
  /** Mask the amount (œil « masquer les soldes »). */
  hideBalance?: boolean;
  /**
   * Replaces the institution mark (e.g. manage-mode checkbox).
   * When omitted, the system logo / glyph well is shown.
   */
  headerAccessory?: ReactNode;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
  accessibilityLabel?: string;
  /**
   * When false, render the Onyx shell only — parent owns press/drag
   * (e.g. Sortable.Touchable in MES COMPTES).
   */
  pressable?: boolean;
};

/** Same production affordances as {@link AccountPatrimoineTile} for odd-last rows. */
export type AccountLineTileProps = AccountPatrimoineTileProps;

/** Even padding for logos inside the white app-icon tile. */
const TILE_LOGO_INSET_RATIO = 0.82;
/** Wide card wordmarks on their white plate — larger, still clear of the rounded edge. */
const TILE_CARD_NETWORK_LOGO_INSET_RATIO = 1;

function kindIcon(kind: AccountKind): string {
  if (kind === 'credit') return 'card-outline';
  if (kind === 'savings') return 'wallet-outline';
  return 'cash-outline';
}

/** Minus sign is U+2212 so it lines up with Inter numeric amounts. */
export function formatSignedBalance(balance: number): string {
  const amount = formatDisplayMoneyAbsolute(Math.abs(balance));
  return balance < 0 ? `−${amount}` : amount;
}

function institutionLogoInsetRatio(logoUrl: string, account: SimulatedAccount): number {
  const haystack = `${logoUrl} ${account.name} ${account.institution ?? ''}`;
  return CARD_NETWORK_LOGO_URI_RE.test(haystack)
    ? CARD_NETWORK_LOGO_INSET_RATIO
    : INSTITUTION_LOGO_INSET_RATIO;
}

/**
 * Institution mark — system logo well (`ICON_WELL_SIZE` / `logoIconWellStyle`).
 * Remote logos use a transparent plate; glyph fallbacks keep the charcoal/light well.
 * Pass `transparentWell` to also clear the glyph well fill on MES COMPTES tiles.
 */
export function InstitutionMark({
  account,
  size = ICON_WELL_SIZE,
  tinted = false,
  transparentWell = false,
  tile = false,
}: {
  account: SimulatedAccount;
  size?: number;
  tinted?: boolean;
  /** Tile-local: clear filled grey circle behind logos/icons. */
  transparentWell?: boolean;
  /** List-row look: logo on a transparent background with an even inset. */
  tile?: boolean;
}) {
  const { colors, isLight } = useAppTheme();
  const manualIcon = account.icon?.trim() || null;
  const { asset, urls } = resolveSimulatedAccountLogoSources(account);
  const [sourceIndex, setSourceIndex] = useState(0);
  const [assetFailed, setAssetFailed] = useState(false);
  const [remoteFailed, setRemoteFailed] = useState(false);

  useEffect(() => {
    setSourceIndex(0);
    setAssetFailed(false);
    setRemoteFailed(false);
  }, [asset, urls.join('|')]);

  if (manualIcon) {
    return (
      <UserPickedIconWell
        icon={manualIcon}
        size={size}
        style={transparentWell ? styles.transparentWell : undefined}
      />
    );
  }

  const preferAsset = asset != null && !assetFailed;
  const uri = !preferAsset && !remoteFailed ? urls[sourceIndex] : null;
  const showLogo = preferAsset || Boolean(uri);
  // Card-network marks (bundled Visa asset, or a visa/mastercard/amex logo URL) read best on white.
  const isCardNetworkLogo =
    account.kind !== 'cash' &&
    (preferAsset
      ? CARD_NETWORK_LOGO_URI_RE.test(`${account.institution ?? ''} ${account.name}`)
      : uri != null && CARD_NETWORK_LOGO_URI_RE.test(uri));
  // The bundled Visa PNG is transparent, so in list rows it is drawn as a single quiet colour
  // (like the other bank marks) instead of a bright white plate.
  const monochromeAsset = tile && preferAsset && isCardNetworkLogo;
  const glyphColor = tinted
    ? accountBalanceIconTone(account.kind, colors)
    : colors.textMuted;
  const insetRatio = uri
    ? institutionLogoInsetRatio(uri, account)
    : INSTITUTION_LOGO_INSET_RATIO;

  return (
    <View
      style={[
        showLogo ? logoIconWellStyle(size, isLight) : userPickedIconWellStyle(size, isLight),
        transparentWell && styles.transparentWell,
        tile && showLogo && {
          backgroundColor: isCardNetworkLogo && !monochromeAsset ? '#FFFFFF' : 'transparent',
          borderRadius: Math.round(size * 0.28),
          borderWidth: 0,
        },
        tile && !showLogo && { backgroundColor: colors.surfaceElevated, borderRadius: Math.round(size * 0.28), borderWidth: 0 },
        styles.mark,
      ]}
    >
      {preferAsset && asset != null ? (
        <RemoteLogoImage
          asset={asset}
          size={size}
          contentFit="contain"
          insetRatio={
            tile
              ? isCardNetworkLogo
                ? TILE_CARD_NETWORK_LOGO_INSET_RATIO
                : TILE_LOGO_INSET_RATIO
              : CARD_NETWORK_LOGO_INSET_RATIO
          }
          tintColor={monochromeAsset ? colors.textSecondary : undefined}
          onError={() => setAssetFailed(true)}
        />
      ) : uri ? (
        <RemoteLogoImage
          uri={uri}
          size={size}
          contentFit="contain"
          insetRatio={
            tile ? (isCardNetworkLogo ? TILE_CARD_NETWORK_LOGO_INSET_RATIO : TILE_LOGO_INSET_RATIO) : insetRatio
          }
          onError={() => {
            if (sourceIndex < urls.length - 1) {
              setSourceIndex((i) => i + 1);
            } else {
              setRemoteFailed(true);
            }
          }}
        />
      ) : (
        <AppIcon
          family="ionicons"
          name={kindIcon(account.kind)}
          size={userPickedIconGlyphSize(size)}
          color={glyphColor}
        />
      )}
    </View>
  );
}

const PICKER_CARD_NETWORK_RE = /visa|mastercard|amex|american express|discover/i;

/** Same mark as the Portefeuille account list, sized for « Compte de paiement » sheet rows. */
export function AccountPickerMark({ account }: { account: SimulatedAccount }) {
  const network = PICKER_CARD_NETWORK_RE.test(`${account.institution ?? ''} ${account.name}`);
  return <InstitutionMark account={account} size={network ? 36 : 32} tile />;
}

/** Thin utilization track — credit only. */
function UtilizationTrack({ percent, tone }: { percent: number; tone: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.track, { backgroundColor: colors.borderSubtle }]}>
      <AnimatedFill progress={percent / 100} style={[styles.trackFill, { backgroundColor: tone }]} />
    </View>
  );
}

/** Keeping card usage under ~30 % of the limit is the usual healthy target. */
const CREDIT_HEALTHY_PCT = 30;

const SHORT_MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** Next statement due date from the card's due day — « 15 oct. · dans 2 j ». */
function nextDueDate(dueDay: number | undefined): { label: string; days: number } | null {
  if (typeof dueDay !== 'number' || dueDay < 1 || dueDay > 31) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const clampDay = (y: number, m: number) => Math.min(dueDay, new Date(y, m + 1, 0).getDate());
  let due = new Date(today.getFullYear(), today.getMonth(), clampDay(today.getFullYear(), today.getMonth()));
  if (due < today) {
    const y = today.getMonth() === 11 ? today.getFullYear() + 1 : today.getFullYear();
    const m = (today.getMonth() + 1) % 12;
    due = new Date(y, m, clampDay(y, m));
  }
  const days = Math.round((due.getTime() - today.getTime()) / 86_400_000);
  const when = days === 0 ? 'auj.' : days === 1 ? 'demain' : `dans ${days} j`;
  return { label: `${due.getDate()} ${SHORT_MONTHS[due.getMonth()]} · ${when}`, days };
}

function creditMeta(account: SimulatedAccount): {
  utilization: number | undefined;
  used: number;
  remaining: number | undefined;
} {
  const used = creditUsedFromBalance(account.balance);
  const utilization = creditLimitUtilizationPercent(account.balance, account.creditLimit);
  const remaining =
    typeof account.creditLimit === 'number' && account.creditLimit > 0
      ? Math.max(account.creditLimit - used, 0)
      : undefined;
  return { utilization, used, remaining };
}

function PrototypeShell({
  onPress,
  accessibilityLabel,
  children,
  style,
}: {
  onPress?: () => void;
  accessibilityLabel: string;
  children: React.ReactNode;
  style?: React.ComponentProps<typeof OnyxContainer>['style'];
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [pressed && onyxContainerPressedStyle()]}
    >
      <OnyxContainer style={style}>{children}</OnyxContainer>
    </Pressable>
  );
}

/**
 * Production MES COMPTES odd-last row — dense full-width « ligne éditoriale »
 * (WealthHoldingTile rhythm): mark · name + type · balance. Used when the
 * accounts grid has an odd count so the last cell is not a stretched patrimoine tile.
 * Colors via {@link accountBalanceValueColor} — crédit dû stays neutral.
 */
export function AccountLineTile({
  account,
  onPress,
  onLongPress,
  hideBalance = false,
  headerAccessory,
  accessibilityRole = 'button',
  accessibilityState,
  accessibilityLabel,
  pressable = true,
}: AccountLineTileProps) {
  const { colors } = useAppTheme();
  const title = accountBalanceRowTitle(account);
  const institution = accountBalanceSubtitle(account);
  const meta = [accountKindTypeLabel(account.kind), institution].filter(Boolean).join(' · ');
  const label =
    accessibilityLabel ?? `${title}, ${formatDisplayMoneyAbsolute(account.balance)}`;

  const body = (
    <OnyxContainer style={onyxContainerRowLayoutStyle()}>
      {headerAccessory ?? (
        <InstitutionMark account={account} size={36} transparentWell />
      )}
      <View style={styles.rowCopy}>
        <FitText
          style={[typographyKit.rowTitle, styles.rowTitleTight, { color: colors.text }]}
        >
          {title}
        </FitText>
        <FitText style={[typographyKit.micro, { color: colors.textMuted }]}>
          {meta}
        </FitText>
      </View>
      <FitText
        style={[
          moneyAmountTypography({ tier: 'row' }),
          { color: accountBalanceValueColor(account, colors.text), flexShrink: 0 },
        ]}
      >
        {hideBalance ? '••••' : formatSignedBalance(account.balance)}
      </FitText>
    </OnyxContainer>
  );

  if (!pressable) {
    return <View style={styles.linePress}>{body}</View>;
  }

  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityState}
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={380}
      style={({ pressed }) => [styles.linePress, pressed && onyxContainerPressedStyle()]}
    >
      {body}
    </Pressable>
  );
}

/**
 * Variante 1 — Ligne éditoriale (gallery).
 * Same shell as production {@link AccountLineTile}.
 */
export function AccountLinePrototype({ account, onPress }: AccountCardPrototypeProps) {
  return <AccountLineTile account={account} onPress={onPress} />;
}

/**
 * Variante 2 — Solde monument.
 * Balance is the only hero. Quiet type eyebrow + mark; name as caption.
 * Credit debt is labeled « Solde dû » — not reddened — with a utilization track.
 */
export function AccountMonumentPrototype({ account, onPress }: AccountCardPrototypeProps) {
  const { colors } = useAppTheme();
  const title = accountBalanceRowTitle(account);
  const institution = accountBalanceSubtitle(account);
  const isCredit = account.kind === 'credit';
  const owed = isCredit && account.balance < 0;
  const { utilization, remaining } = creditMeta(account);
  const tone = accountBalanceIconTone(account.kind, colors);

  return (
    <PrototypeShell
      onPress={onPress}
      accessibilityLabel={`${title}, ${formatDisplayMoneyAbsolute(account.balance)}`}
      style={styles.cardPad}
    >
      <View style={styles.monumentTop}>
        <FitText style={[typographyKit.eyebrow, styles.eyebrowFlex, { color: colors.textMuted }]}>
          {accountKindTypeLabel(account.kind).toUpperCase()}
        </FitText>
        <InstitutionMark account={account} size={ICON_WELL_SIZE} />
      </View>

      <View style={styles.amountStack}>
        <Text style={[typographyKit.micro, { color: colors.textMuted }]}>
          {owed ? 'Solde dû' : 'Solde disponible'}
        </Text>
        <FitText
          style={[
            moneyAmountTypography({ tier: 'hero' }),
            { color: accountBalanceValueColor(account, colors.text) },
          ]}
        >
          {formatDisplayMoneyAbsolute(Math.abs(account.balance))}
        </FitText>
      </View>

      <FitText style={[typographyKit.metaMedium, { color: colors.textSecondary }]}>
        {institution ? `${title} · ${institution}` : title}
      </FitText>

      {isCredit && utilization != null ? (
        <View style={styles.trackBlock}>
          <UtilizationTrack percent={utilization} tone={tone} />
          <FitText style={[typographyKit.micro, { color: colors.textMuted }]}>
            {Math.round(utilization)} % de la limite
            {remaining != null ? ` · ${formatDisplayMoneyAbsolute(remaining)} de marge` : ''}
          </FitText>
        </View>
      ) : null}
    </PrototypeShell>
  );
}

/**
 * Production MES COMPTES tile — compact Onyx 2-column patrimoine rhythm
 * (StockHoldingTile): type + mark on top, name, balance anchored bottom-right.
 * Credit debt stays neutral via {@link accountBalanceValueColor}; quiet
 * « Solde dû » caption when owed — caption line slot is always reserved so
 * 2-col tiles stay equal height.
 */
export function AccountPatrimoineTile({
  account,
  onPress,
  onLongPress,
  hideBalance = false,
  headerAccessory,
  accessibilityRole = 'button',
  accessibilityState,
  accessibilityLabel,
  pressable = true,
}: AccountPatrimoineTileProps) {
  const { colors } = useAppTheme();
  const title = accountBalanceRowTitle(account);
  const typeLabel = accountKindTypeLabel(account.kind);
  const showOwedCaption = account.kind === 'credit' && account.balance < 0 && !hideBalance;
  const label =
    accessibilityLabel ?? `${title}, ${formatDisplayMoneyAbsolute(account.balance)}`;

  const body = (
    <OnyxContainer style={styles.patrimoineCard}>
      <View style={styles.patrimoineHeader}>
        <FitText
          style={[typographyKit.microUpper, { color: colors.textMuted, flex: 1, minWidth: 0 }]}
        >
          {typeLabel}
        </FitText>
        {headerAccessory ?? (
          <InstitutionMark account={account} size={ICON_WELL_SIZE} transparentWell />
        )}
      </View>

      <FitText style={[typographyKit.listPrimary, { color: colors.text }]}>
        {title}
      </FitText>

      <View style={styles.patrimoineValueRow}>
        <View style={styles.patrimoineCaptionSlot} accessibilityElementsHidden={!showOwedCaption}>
          {showOwedCaption ? (
            <FitText style={[typographyKit.micro, { color: colors.textMuted }]}>
              Solde dû
            </FitText>
          ) : null}
        </View>
        <FitText
          style={[
            moneyAmountTypography({ tier: 'card', textAlign: 'right' }),
            { color: accountBalanceValueColor(account, colors.text) },
          ]}
        >
          {hideBalance ? '••••' : formatSignedBalance(account.balance)}
        </FitText>
      </View>
    </OnyxContainer>
  );

  if (!pressable) {
    return <View style={styles.patrimoinePress}>{body}</View>;
  }

  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityState}
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={380}
      style={({ pressed }) => [styles.patrimoinePress, pressed && onyxContainerPressedStyle()]}
    >
      {body}
    </Pressable>
  );
}

/** Gallery alias — same shell as production MES COMPTES. */
export function AccountPatrimoinePrototype({ account, onPress }: AccountCardPrototypeProps) {
  return <AccountPatrimoineTile account={account} onPress={onPress} />;
}

export function accountDetailBalanceCaption(account: SimulatedAccount): string {
  if (account.kind === 'credit') {
    return account.balance < 0 ? 'Solde dû' : 'Solde';
  }
  if (account.kind === 'savings') return 'Solde';
  return 'Solde disponible';
}

/**
 * Account detail hero — Onyx monument (not the old dashed wallet / ID-1 card).
 * Display-only; parent owns edit / overflow.
 */
export function AccountDetailHeroCard({ account }: { account: SimulatedAccount }) {
  const { colors } = useAppTheme();
  const isCredit = account.kind === 'credit';
  const { remaining } = creditMeta(account);
  const creditLimit =
    typeof account.creditLimit === 'number' && account.creditLimit > 0
      ? account.creditLimit
      : undefined;
  const showCreditMeta = isCredit && (remaining != null || creditLimit != null);

  return (
    <OnyxContainer style={styles.cardPad}>
      <View style={styles.monumentTop}>
        <FitText
          style={[typographyKit.eyebrow, styles.eyebrowFlex, { color: colors.textMuted }]}
        >
          {accountKindTypeLabel(account.kind)}
        </FitText>
        <InstitutionMark account={account} size={ICON_WELL_SIZE} transparentWell />
      </View>

      <View style={[styles.amountStack, showCreditMeta && styles.amountStackCredit]}>
        <Text style={[typographyKit.micro, { color: colors.textMuted }]}>
          {accountDetailBalanceCaption(account)}
        </Text>
        <FitText
          style={[
            moneyAmountTypography({ tier: 'hero' }),
            { color: accountBalanceValueColor(account, colors.text) },
          ]}
        >
          {formatSignedBalance(account.balance)}
        </FitText>
        {showCreditMeta ? (
          <View style={styles.creditMetaStack}>
            {remaining != null ? (
              <View style={styles.creditAvailableBlock}>
                <Text style={[typographyKit.microUpper, { color: colors.textMuted }]}>Disponible</Text>
                <FitText
                  style={[moneyAmountTypography({ tier: 'card' }), { color: colors.text }]}
                >
                  {formatDisplayMoneyAbsolute(remaining)}
                </FitText>
              </View>
            ) : null}
            {creditLimit != null ? (
              <FitText style={[typographyKit.micro, { color: colors.textMuted }]}>
                Limite · {formatDisplayMoneyAbsolute(creditLimit)}
              </FitText>
            ) : null}
          </View>
        ) : null}
      </View>
    </OnyxContainer>
  );
}

/**
 * Account detail summary — same shell as the tab summaries (kit SummaryCard), under the
 * bank card, which already shows the balance. Credit accounts show available / limit;
 * callers append monthly flow stats.
 */
export function AccountDetailSummaryCard({
  account,
  stats = [],
  footer,
  children,
}: {
  account: SimulatedAccount;
  stats?: SummaryStat[];
  footer?: string;
  children?: ReactNode;
}) {
  const { colors } = useAppTheme();
  const { remaining, utilization } = creditMeta(account);
  const creditLimit =
    typeof account.creditLimit === 'number' && account.creditLimit > 0 ? account.creditLimit : undefined;
  const isCredit = account.kind === 'credit';
  const due = isCredit ? nextDueDate(account.dueDay) : null;
  const creditStats: SummaryStat[] = isCredit
    ? [
        ...(remaining != null ? [{ label: 'Disponible', value: formatDisplayMoneyAbsolute(remaining) }] : []),
        ...(creditLimit != null ? [{ label: 'Limite', value: formatDisplayMoneyAbsolute(creditLimit) }] : []),
        ...(due ? [{ label: 'Échéance', value: due.label }] : []),
      ]
    : [];
  // Calm palette: green under the healthy 30 % mark, amber above — never alarm red.
  const tone = utilization == null || utilization < CREDIT_HEALTHY_PCT ? colors.accentGreen : '#F59E0B';
  const owed = isCredit ? Math.abs(Math.min(0, account.balance)) : 0;
  const overLimit = creditLimit != null ? owed - creditLimit : 0;
  const monthlyInterest =
    isCredit && typeof account.interestRate === 'number' && account.interestRate > 0 && owed > 0
      ? (owed * account.interestRate) / 100 / 12
      : null;

  return (
    <SummaryCard
      label={accountDetailBalanceCaption(account)}
      amount={formatSignedBalance(account.balance)}
      amountValue={account.balance}
      formatAmount={formatSignedBalance}
      amountColor={accountBalanceValueColor(account, colors.text)}
      hideHero
      stats={[...creditStats, ...stats]}
      footer={footer}
    >
      {utilization != null ? (
        <View style={styles.creditBlock}>
          <View style={styles.creditTrackWrap}>
            <View style={[styles.creditTrack, { backgroundColor: colors.borderSubtle }]}>
              <AnimatedFill progress={Math.min(1, utilization / 100)} style={[styles.trackFill, { backgroundColor: tone }]} />
            </View>
            {/* Healthy-usage marker at 30 % of the limit */}
            <View style={[styles.creditMarker, { left: `${CREDIT_HEALTHY_PCT}%`, backgroundColor: colors.text }]} />
          </View>
          <View style={styles.creditLegend}>
            {overLimit > 0 ? (
              <Text style={[styles.creditLegendText, { color: colors.text }]}>
                {formatDisplayMoneyAbsolute(overLimit)} au-dessus de la limite
              </Text>
            ) : (
              <>
                <Text style={[styles.creditLegendText, { color: colors.text }]}>Utilisé {Math.round(utilization)} %</Text>
                <Text style={[styles.creditLegendText, { color: colors.textMuted }]}>Idéal sous {CREDIT_HEALTHY_PCT} %</Text>
              </>
            )}
          </View>
          {monthlyInterest != null ? (
            <View style={[styles.creditInterest, { backgroundColor: colors.surfaceElevated }]}>
              <AppIcon family="ionicons" name="information-circle-outline" size={14} color={colors.textMuted} />
              <Text style={[styles.creditInterestText, { color: colors.textSecondary }]} numberOfLines={2}>
                ≈ {formatDisplayMoneyAbsolute(monthlyInterest)} d’intérêts / mois si non remboursé
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
      {children}
    </SummaryCard>
  );
}

/**
 * Variante 4 — Colonnes.
 * Bilateral split: identity left, amount right, hairline divider. Quiet and
 * scannable — balance never fights the name for horizontal space.
 */
export function AccountSplitPrototype({ account, onPress }: AccountCardPrototypeProps) {
  const { colors } = useAppTheme();
  const title = accountBalanceRowTitle(account);
  const institution = accountBalanceSubtitle(account);
  const isCredit = account.kind === 'credit';
  const owed = isCredit && account.balance < 0;
  const meta = [accountKindTypeLabel(account.kind), institution].filter(Boolean).join(' · ');

  return (
    <PrototypeShell
      onPress={onPress}
      accessibilityLabel={`${title}, ${formatDisplayMoneyAbsolute(account.balance)}`}
      style={styles.splitCard}
    >
      <View style={styles.splitLeft}>
        <InstitutionMark account={account} size={36} />
        <View style={styles.rowCopy}>
          <FitText style={[typographyKit.rowTitle, styles.rowTitleTight, { color: colors.text }]}>
            {title}
          </FitText>
          <FitText style={[typographyKit.micro, { color: colors.textMuted }]}>
            {meta}
          </FitText>
        </View>
      </View>

      <View style={[styles.splitRule, { backgroundColor: colors.borderSubtle }]} />

      <View style={styles.splitRight}>
        <FitText style={[typographyKit.micro, { color: colors.textMuted }]}>
          {owed ? 'Dû' : 'Solde'}
        </FitText>
        <FitText
          style={[
            moneyAmountTypography({ tier: 'card', textAlign: 'right' }),
            { color: accountBalanceValueColor(account, colors.text) },
          ]}
        >
          {formatDisplayMoneyAbsolute(Math.abs(account.balance))}
        </FitText>
      </View>
    </PrototypeShell>
  );
}

/**
 * Variante 5 — Rail discret.
 * Single kind-tone hairline on the left — no wash, no badge. Balance mid-weight
 * (`stat`); credit shows utilization only. Premium cue without loud chrome.
 */
export function AccountQuietRailPrototype({ account, onPress }: AccountCardPrototypeProps) {
  const { colors } = useAppTheme();
  const title = accountBalanceRowTitle(account);
  const institution = accountBalanceSubtitle(account);
  const isCredit = account.kind === 'credit';
  const owed = isCredit && account.balance < 0;
  const { utilization, remaining } = creditMeta(account);
  const tone = accountBalanceIconTone(account.kind, colors);

  return (
    <PrototypeShell
      onPress={onPress}
      accessibilityLabel={`${title}, ${formatDisplayMoneyAbsolute(account.balance)}`}
      style={styles.railCard}
    >
      <View pointerEvents="none" style={[styles.quietRail, { backgroundColor: tone }]} />

      <View style={styles.railHeader}>
        <InstitutionMark account={account} size={34} tinted />
        <View style={styles.rowCopy}>
          <FitText style={[typographyKit.rowTitle, styles.rowTitleTight, { color: colors.text }]}>
            {title}
          </FitText>
          <FitText style={[typographyKit.micro, { color: colors.textMuted }]}>
            {[accountKindTypeLabel(account.kind), institution].filter(Boolean).join(' · ')}
          </FitText>
        </View>
      </View>

      <View style={styles.railAmountRow}>
        <Text style={[typographyKit.micro, { color: colors.textMuted }]}>
          {owed ? 'Dû' : 'Disponible'}
        </Text>
        <FitText
          style={[
            moneyAmountTypography({ tier: 'stat' }),
            { color: accountBalanceValueColor(account, colors.text), flexShrink: 1 },
          ]}
        >
          {formatDisplayMoneyAbsolute(Math.abs(account.balance))}
        </FitText>
      </View>

      {isCredit && utilization != null ? (
        <View style={styles.trackBlock}>
          <UtilizationTrack percent={utilization} tone={tone} />
          <FitText style={[typographyKit.micro, { color: colors.textMuted }]}>
            {remaining != null
              ? `${formatDisplayMoneyAbsolute(remaining)} de marge restante`
              : `${Math.round(utilization)} % de la limite`}
          </FitText>
        </View>
      ) : null}
    </PrototypeShell>
  );
}

const styles = StyleSheet.create({
  mark: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
  /** MES COMPTES only — keep 34px hit box, drop solid grey fill. */
  transparentWell: {
    backgroundColor: 'transparent',
  },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
  rowTitleTight: { fontSize: 14, lineHeight: 18 },
  eyebrowFlex: { flex: 1, minWidth: 0 },
  cardPad: { padding: ONYX_CONTAINER.padding.card, gap: spacing.md },
  monumentTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  amountStack: { gap: 2 },
  amountStackCredit: { gap: 6 },
  creditMetaStack: { gap: 4, marginTop: 2 },
  creditAvailableBlock: { gap: 2 },
  trackBlock: { gap: 6 },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  creditBlock: { gap: 8 },
  creditTrackWrap: { height: 14, justifyContent: 'center' },
  creditTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  creditMarker: { position: 'absolute', top: 0, bottom: 0, width: 2, borderRadius: 1, marginLeft: -1, opacity: 0.55 },
  creditLegend: { flexDirection: 'row', justifyContent: 'space-between' },
  creditLegendText: { ...typographyKit.metaMedium, fontSize: 12 },
  creditInterest: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8 },
  creditInterestText: { ...typographyKit.metaMedium, fontSize: 12.5, flexShrink: 1 },
  trackFill: { height: '100%', borderRadius: 2 },

  linePress: { width: '100%' },
  patrimoinePress: { width: '100%' },
  patrimoineCard: {
    width: '100%',
    ...onyxContainerCompactTilePaddingStyle(),
    minHeight: PATRIMOINE_TILE_MIN_HEIGHT,
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  patrimoineHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  /** Caption slot + amount — same floor with or without « Solde dû ». */
  patrimoineValueRow: {
    alignItems: 'flex-end',
    gap: 2,
    minHeight: PATRIMOINE_CAPTION_LINE_HEIGHT + 2 + PATRIMOINE_AMOUNT_LINE_HEIGHT,
  },
  patrimoineCaptionSlot: {
    minHeight: PATRIMOINE_CAPTION_LINE_HEIGHT,
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    alignSelf: 'stretch',
  },

  splitCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: ONYX_CONTAINER.padding.row,
    gap: spacing.md,
  },
  splitLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  splitRule: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch' },
  splitRight: {
    flexShrink: 0,
    alignItems: 'flex-end',
    gap: 2,
    maxWidth: '42%',
  },

  railCard: {
    paddingVertical: ONYX_CONTAINER.padding.row + 2,
    paddingRight: ONYX_CONTAINER.padding.row + 2,
    paddingLeft: ONYX_CONTAINER.padding.row + 6,
    gap: spacing.md,
  },
  quietRail: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: StyleSheet.hairlineWidth * 3,
  },
  railHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  railAmountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
});
