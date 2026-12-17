/**
 * Budget Proto transaction row — square arrow well, payment method (transfers: their route), signed amount.
 * Merchant logos replace the income glyph / expense arrow when a logo is available.
 */
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '@/components/icons/AppIcon';
import { IncomeIcon } from '@/components/icons/IncomeIcon';
import { RemoteLogoImage } from '@/components/IconFrame';
import {
  jakartaMediumText,
  jakartaRegularText,
  jakartaSemiboldText,
  transactionRowAmountTypography,
} from '@/constants/theme';
import {
  getTransactionTypeLabel,
  resolveTransactionPaymentMethodLabel,
} from '@/lib/accountTransactionFlow';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import { tapHaptic } from '@/lib/haptics';
import { MdiIcon } from '@/components/MdiIcon';
import { useMerchantOverrideMap } from '@/hooks/useMerchantOverrideMap';
import {
  getLocalMerchantLogoAsset,
  getMerchantLogoUrls,
  normalizeMerchantKey,
  resolveTransactionMerchantLogo,
} from '@/lib/merchantLogo';
import type { MdiIconName } from '@/lib/mdiIconCatalog';
import { userPickedIconLogoInset, userPickedIconLogoSize } from '@/lib/userPickedIcon';
import { useInNestedCard } from '@/components/proto/ProtoGlassCard';
import { useAppTheme } from '@/lib/themeContext';
import type { SimulatedAccount, Transaction } from '@/types';

const ICON_WELL = 40;
/** Same inset as `remoteLogoImageStyle`, laid out in flow so native matches web. */
const LOGO_SIDE = userPickedIconLogoSize(ICON_WELL);
const LOGO_INSET = userPickedIconLogoInset(ICON_WELL);
/** Glyph size for rows without a logo. */
const ICON_GLYPH_FALLBACK = 24;

type Props = {
  transaction: Transaction;
  accounts: readonly SimulatedAccount[];
  savingsGoals: readonly { id: string; name: string }[];
  isLast: boolean;
  onPressId: (transactionId: string) => void;
  /** Date under the amount, when the list has no day headers. Also draws the row separator. */
  dateLabel?: string;
};

export const ProtoTransactionRow = memo(function ProtoTransactionRow({
  transaction,
  accounts,
  savingsGoals,
  isLast,
  onPressId,
  dateLabel,
}: Props) {
  const nested = useInNestedCard();
  const { colors } = useAppTheme();
  const isIncome = transaction.type === 'income';
  const isTransfer = transaction.type === 'transfer';

  const handlePress = useCallback(() => {
    tapHaptic();
    onPressId(transaction.id);
  }, [onPressId, transaction.id]);

  const title = isTransfer ? getTransactionTypeLabel('transfer') : transaction.label;

  const subtitle = useMemo(() => {
    if (isTransfer) {
      return (
        resolveTransactionPaymentMethodLabel(transaction, { accounts, savingsGoals }) ??
        getTransactionTypeLabel('transfer')
      );
    }
    // Payment method, not the category (owner's call: « Visa · 9104 »); the detail page has the category.
    return (
      resolveTransactionPaymentMethodLabel(transaction, { accounts, savingsGoals }) ??
      getTransactionTypeLabel(transaction.type)
    );
  }, [accounts, isTransfer, savingsGoals, transaction]);

  // The logo / icon the user picked for this merchant wins over the automatic one.
  const overrideMap = useMerchantOverrideMap();
  const merchantOverride = isTransfer ? undefined : overrideMap.get(normalizeMerchantKey(transaction.label));
  const resolvedOverride = useMemo(
    () => (merchantOverride ? resolveTransactionMerchantLogo(transaction.label, merchantOverride) : null),
    [merchantOverride, transaction.label],
  );
  const manualChoice = merchantOverride?.useAutoLogo === false;
  const manualIcon = (resolvedOverride?.manualIcon ?? (merchantOverride?.icon || null)) as MdiIconName | null;

  const localLogoAsset = useMemo(() => {
    if (isTransfer || manualChoice) return null;
    return getLocalMerchantLogoAsset(transaction.label);
  }, [isTransfer, manualChoice, transaction.label]);

  const merchantLogoUrls = useMemo(() => {
    if (isTransfer) return [] as string[];
    const savedLogo = resolvedOverride?.logoUrl ?? null;
    if (manualChoice) return savedLogo ? [savedLogo] : ([] as string[]);
    // Prefer remote candidates only — bundled assets load via `asset` module id.
    // getMerchantLogoUrls still includes a Metro URI for locals; skip those when we
    // already have a require() module (avoids the flaky Asset.uri path).
    const auto = getMerchantLogoUrls(transaction.label);
    const urls = savedLogo ? [savedLogo, ...auto.filter((url) => url !== savedLogo)] : auto;
    if (localLogoAsset == null) return urls;
    return urls.filter((url) => /^https?:\/\//i.test(url));
  }, [isTransfer, localLogoAsset, manualChoice, resolvedOverride, transaction.label]);

  const [logoSourceIndex, setLogoSourceIndex] = useState(0);
  const [localFailed, setLocalFailed] = useState(false);
  const [remoteGiveUp, setRemoteGiveUp] = useState(false);

  useEffect(() => {
    setLogoSourceIndex(0);
    setLocalFailed(false);
    setRemoteGiveUp(false);
  }, [localLogoAsset, merchantLogoUrls]);

  const logoUri = merchantLogoUrls[logoSourceIndex];
  const showLocalLogo = localLogoAsset != null && !localFailed;
  const showRemoteLogo = !showLocalLogo && Boolean(logoUri) && !remoteGiveUp;
  const showMerchantLogo = showLocalLogo || showRemoteLogo;

  const amountColor = isIncome ? colors.accentGreen : isTransfer ? colors.textMuted : colors.text;
  const abs = Math.abs(transaction.amount);
  const signed =
    isIncome
      ? `+${formatDisplayMoneyAbsolute(abs)}`
      : isTransfer
        ? formatDisplayMoneyAbsolute(abs)
        : `−${formatDisplayMoneyAbsolute(abs)}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${signed}`}
      onPress={handlePress}
      style={({ pressed }) => [styles.hit, pressed && styles.pressed]}
    >
      {/* Layout lives on a plain View. Pressable on Android does not reliably
          apply flexDirection, which stacked the logo above the amount. */}
      <View
        style={styles.row}
      >
      {/* Subtle divider under the text (not under the logo), on a plain View: Android drops
          borders set in a Pressable style function. */}
      {!isLast && !nested ? (
        <View pointerEvents="none" style={[styles.divider, { backgroundColor: colors.borderSubtle }]} />
      ) : null}
      <View
        collapsable={false}
        style={[
          styles.iconWell,
          // Income sits frameless like the logos; its green stays on the amount.
          !showMerchantLogo && !isIncome && { backgroundColor: colors.surfaceElevated },
          showMerchantLogo && styles.iconWellLogo,
        ]}
      >
        {showLocalLogo && localLogoAsset != null ? (
          <View style={styles.logoFrame} collapsable={false}>
            <RemoteLogoImage
              asset={localLogoAsset}
              size={LOGO_SIDE}
              fullSize
              recyclingKey={`merchant-local-${transaction.label}`}
              onError={() => setLocalFailed(true)}
            />
          </View>
        ) : showRemoteLogo && logoUri ? (
          <View style={styles.logoFrame} collapsable={false}>
            <RemoteLogoImage
              uri={logoUri}
              size={LOGO_SIDE}
              fullSize
              recyclingKey={logoUri}
              onError={() => {
                if (logoSourceIndex < merchantLogoUrls.length - 1) {
                  setLogoSourceIndex((i) => i + 1);
                } else {
                  setRemoteGiveUp(true);
                }
              }}
            />
          </View>
        ) : manualIcon ? (
          <MdiIcon name={manualIcon} size={ICON_GLYPH_FALLBACK} color={colors.text} />
        ) : isIncome ? (
          <IncomeIcon size={ICON_GLYPH_FALLBACK} color={colors.textMuted} />
        ) : (
          <AppIcon family="ionicons" name="trending-down" size={ICON_GLYPH_FALLBACK} color={colors.textMuted} />
        )}
      </View>
      <View style={styles.copy} collapsable={false}>
        <Text
          style={[styles.title, jakartaSemiboldText, { color: colors.text }]}
          numberOfLines={2}
          ellipsizeMode="tail"
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            style={[styles.subtitle, jakartaRegularText, { color: colors.textMuted }]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={styles.amountCol}>
        <Text
          style={[
            styles.amount,
            transactionRowAmountTypography({ fontSize: 15, lineHeight: 20 }),
            { color: amountColor, letterSpacing: -0.3 },
          ]}
          numberOfLines={1}
        >
          {signed}
        </Text>
        {dateLabel ? (
          <Text style={[styles.date, jakartaMediumText, { color: colors.textMuted }]} numberOfLines={1}>
            {dateLabel}
          </Text>
        ) : null}
      </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  divider: {
    position: 'absolute',
    left: 14 + ICON_WELL + 12,
    right: 14,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
  },
  hit: {
    alignSelf: 'stretch',
    width: '100%',
  },
  // Web: CSS flex + gap. Native Yoga 3: `flex: 1` is basis 0, and `minWidth: 0`
  // collapses this column to nothing so only the logo and amount remain.
  row: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'flex-start',
    width: '100%',
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 64,
    ...(Platform.OS === 'web' ? { gap: 12 } : null),
  },
  iconWell: {
    width: ICON_WELL,
    height: ICON_WELL,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 0,
    flexShrink: 0,
    overflow: 'hidden',
    ...(Platform.OS === 'web' ? null : { marginRight: 12 }),
  },
  iconWellLogo: {
    alignItems: 'flex-start',
    justifyContent: 'flex-start',
    paddingTop: LOGO_INSET,
    paddingLeft: LOGO_INSET,
  },
  logoFrame: {
    width: LOGO_SIDE,
    height: LOGO_SIDE,
    overflow: 'hidden',
  },
  copy: Platform.OS === 'web'
    ? {
        flex: 1,
        flexShrink: 1,
        flexDirection: 'column',
        minWidth: 0,
        gap: 2,
      }
    : {
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: 'auto',
        flexDirection: 'column',
        minWidth: 72,
        marginRight: 12,
        justifyContent: 'center',
      },
  title: {
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.2,
    ...(Platform.OS === 'web' ? null : { flexShrink: 1 }),
  },
  subtitle: {
    fontSize: 12.5,
    lineHeight: 16,
    ...(Platform.OS === 'web' ? null : { flexShrink: 1, marginTop: 2 }),
  },
  amountCol: {
    flexGrow: 0,
    flexShrink: 0,
    alignItems: 'flex-end',
  },
  amount: {
    flexGrow: 0,
    flexShrink: 0,
  },
  date: {
    fontSize: 12.5,
    lineHeight: 16,
    marginTop: 2,
  },
  pressed: { opacity: 0.78 },
});
