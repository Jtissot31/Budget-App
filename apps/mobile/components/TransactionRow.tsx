import { memo, useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TransactionAvatar, shouldFramelessMerchantLogo } from '@/components/TransactionAvatar';
import {
  TransactionAmountLabel,
  transactionAmountDirectionFromType,
} from '@/components/TransactionAmountLabel';
import type { MerchantOverride, SimulatedAccount, Transaction } from '@/types';
import { getMerchantOverrideForLabel } from '@/lib/merchantLogo';
import { TYPOGRAPHY } from '@/constants/design-tokens';
import {
  ICON_WELL_SIZE,
  jakartaMediumText,
  jakartaSemiboldText,
  spacing,
  transactionRowAmountTypography,
  typographyKit,
} from '@/constants/theme';
import { resolveContactPhotoUriForTransaction } from '@/lib/contactHistory';
import { useContactPhotoMap } from '@/hooks/useContactPhotoMap';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import {
  getTransactionTypeLabel,
  isLikelySavingsGoalId,
  parseAccountIdFromNote,
  parseTransferAccountsFromNote,
  resolveTransactionHistorySubtitle,
} from '@/lib/accountTransactionFlow';
import { useSavingsGoals } from '@/hooks/useSavingsGoals';
import { pressableRowMotionStyle } from '@/constants/motionKit';
import { tapHaptic } from '@/lib/haptics';
import { userPickedIconLogoSize } from '@/lib/userPickedIcon';
import { useAppTheme } from '@/lib/themeContext';
import { useMerchantOverrideMap } from '@/hooks/useMerchantOverrideMap';

const EMBEDDED_ICON_WELL_SIZE = 40;
const EMBEDDED_ROW_TITLE_SIZE = 15.5;
const EMBEDDED_ROW_META_SIZE = 12.5;

type Props = {
  transaction: Transaction;
  accounts?: readonly SimulatedAccount[];
  /** Pass from list parent to avoid per-row store subscriptions. */
  savingsGoals?: readonly { id: string; name: string }[];
  /** Pass from list parent to avoid per-row store subscriptions. */
  contactPhotoByKey?: ReadonlyMap<string, string>;
  /** Pass from list parent for merchant logo overrides in Historique. */
  merchantOverrideByLabel?: ReadonlyMap<string, MerchantOverride>;
  onPress?: () => void;
  /** Stable list handler — preferred over inline `onPress` closures in virtualized lists. */
  onPressId?: (transactionId: string) => void;
  /** Flat row inside a parent card — matches agenda/history list layout. */
  embedded?: boolean;
};

function isUnresolvedHistorySubtitle(transaction: Transaction, label: string): boolean {
  if (transaction.type === 'transfer') {
    const { sourceId, destinationId } = parseTransferAccountsFromNote(transaction.note);
    const rawIds = [sourceId, destinationId].filter(Boolean) as string[];
    if (rawIds.some((id) => label === id || label.includes(id))) {
      return true;
    }
    if (rawIds.some(isLikelySavingsGoalId) && (label.includes('goal-') || label.includes('goal_'))) {
      return true;
    }
  }

  const accountId = parseAccountIdFromNote(transaction.note);
  return Boolean(
    accountId &&
      (label === accountId || (isLikelySavingsGoalId(accountId) && label.includes(accountId))),
  );
}

function getTransactionRowMeta(
  transaction: Transaction,
  accounts?: readonly SimulatedAccount[],
  savingsGoals?: readonly { id: string; name: string }[],
): string | null {
  if (transaction.type === 'transfer') {
    const subtitle = resolveTransactionHistorySubtitle(transaction, { accounts, savingsGoals });
    const resolvedSubtitle =
      subtitle && !isUnresolvedHistorySubtitle(transaction, subtitle) ? subtitle : null;
    return resolvedSubtitle ?? getTransactionTypeLabel('transfer');
  }

  return (
    transaction.categoryName?.trim() || getTransactionTypeLabel(transaction.type)
  );
}

type TransactionRowBaseProps = Props & {
  savingsGoals: readonly { id: string; name: string }[];
  contactPhotoByKey: ReadonlyMap<string, string>;
  merchantOverrideByLabel?: ReadonlyMap<string, MerchantOverride>;
};

const TransactionRowBase = memo(function TransactionRowBase({
  transaction,
  accounts,
  savingsGoals,
  contactPhotoByKey,
  merchantOverrideByLabel,
  onPress,
  onPressId,
  embedded = false,
}: TransactionRowBaseProps) {
  const { colors } = useAppTheme();
  const isTransfer = transaction.type === 'transfer';
  const isIncome = transaction.type === 'income';

  const handlePress = useCallback(() => {
    tapHaptic();
    if (onPressId) {
      onPressId(transaction.id);
      return;
    }
    onPress?.();
  }, [onPress, onPressId, transaction.id]);

  const contactPhotoUri = useMemo(
    () => resolveContactPhotoUriForTransaction(transaction, contactPhotoByKey),
    [transaction, contactPhotoByKey],
  );

  const name = isTransfer ? getTransactionTypeLabel('transfer') : transaction.label;
  const meta = useMemo(
    () => getTransactionRowMeta(transaction, accounts, savingsGoals),
    [transaction, accounts, savingsGoals],
  );
  const direction = transactionAmountDirectionFromType(transaction.type);

  const amountColor =
    isIncome ? colors.success : isTransfer ? colors.textMuted : colors.text;

  const pressable = onPress || onPressId;
  const avatarSize = embedded ? EMBEDDED_ICON_WELL_SIZE : ICON_WELL_SIZE;
  // Amounts: Inter 600 SemiBold (merchant name/subtitle stay Jakarta).
  const amountTextStyle = embedded
    ? styles.embeddedAmount
    : transactionRowAmountTypography();
  const embeddedAmountDirection = embedded ? 'neutral' : direction;
  // The user's saved logos everywhere (Activité, accounts…), not only where a screen passes them.
  const sharedOverrides = useMerchantOverrideMap();
  const merchantOverride = isTransfer
    ? undefined
    : getMerchantOverrideForLabel(transaction.label, merchantOverrideByLabel ?? sharedOverrides);
  const framelessLogo =
    embedded &&
    shouldFramelessMerchantLogo(transaction, {
      contactPhotoUri,
      preferContactIcon: true,
      merchantOverride,
    });

  return (
    <Pressable
      accessibilityRole={pressable ? 'button' : undefined}
      onPress={pressable ? handlePress : undefined}
      style={({ pressed }) => [
        styles.row,
        embedded && styles.rowEmbedded,
        pressableRowMotionStyle(pressed),
      ]}
    >
      <View style={[styles.mainRow, embedded && styles.mainRowEmbedded]}>
        <TransactionAvatar
          transaction={transaction}
          contactPhotoUri={contactPhotoUri}
          merchantOverride={merchantOverride}
          size={avatarSize}
          iconSize={framelessLogo ? userPickedIconLogoSize(avatarSize) : 18}
          preferContactIcon
          wellGlyphWhite
          framelessRemoteLogo={embedded}
          style={[
            styles.avatar,
            embedded && !framelessLogo && styles.avatarEmbedded,
            embedded &&
              !framelessLogo && {
                borderColor: colors.containerBorder,
                backgroundColor: colors.surfaceElevated,
              },
          ]}
        />

        <View style={[styles.content, embedded && styles.contentEmbedded]}>
          <View style={[styles.titleRow, embedded && styles.titleRowEmbedded]}>
            <View style={styles.nameCol}>
              <Text
                style={[
                  styles.name,
                  embedded && styles.nameEmbedded,
                  embedded ? jakartaSemiboldText : typographyKit.captionSemibold,
                  { color: colors.text },
                ]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {name}
              </Text>
            </View>
            <View style={styles.amountCol}>
              <TransactionAmountLabel
                amount={formatDisplayMoneyAbsolute(Math.abs(transaction.amount))}
                direction={embeddedAmountDirection}
                color={amountColor}
                textStyle={amountTextStyle}
                showDirectionIcon={false}
              />
            </View>
          </View>

          {meta ? (
            <Text
              style={[
                styles.meta,
                embedded && styles.metaEmbedded,
                embedded ? jakartaMediumText : typographyKit.caption,
                { color: colors.textMuted },
              ]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {meta}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
});

const TransactionRowWithStores = memo(function TransactionRowWithStores(props: Props) {
  const contactPhotoByKey = useContactPhotoMap();
  const savingsGoals = useSavingsGoals();
  return (
    <TransactionRowBase
      {...props}
      contactPhotoByKey={contactPhotoByKey}
      savingsGoals={savingsGoals}
    />
  );
});

export const TransactionRow = memo(function TransactionRow({
  savingsGoals: savingsGoalsProp,
  contactPhotoByKey: contactPhotoByKeyProp,
  ...rest
}: Props) {
  if (savingsGoalsProp && contactPhotoByKeyProp) {
    return (
      <TransactionRowBase
        {...rest}
        savingsGoals={savingsGoalsProp}
        contactPhotoByKey={contactPhotoByKeyProp}
      />
    );
  }
  return <TransactionRowWithStores {...rest} />;
});

const styles = StyleSheet.create({
  row: {
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  rowEmbedded: {
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  contentEmbedded: {
    gap: 2, // keep — list density
  },
  avatarEmbedded: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 9, // keep — near sm(8)
    flexShrink: 0,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  mainRowEmbedded: {
    alignItems: 'center',
  },
  avatar: {
    flexShrink: 0,
  },
  content: {
    flex: 1,
    minWidth: 0,
    gap: 5, // keep — list density
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titleRowEmbedded: {
    alignItems: 'center',
  },
  nameCol: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontSize: TYPOGRAPHY.sizes.caption,
    lineHeight: 18,
  },
  nameEmbedded: {
    fontSize: EMBEDDED_ROW_TITLE_SIZE,
    lineHeight: 20,
    letterSpacing: -0.1,
  },
  embeddedAmount: {
    ...transactionRowAmountTypography({
      fontSize: EMBEDDED_ROW_TITLE_SIZE,
      lineHeight: 20,
      letterSpacing: -0.2,
    }),
  },
  amountCol: {
    flexShrink: 0,
    alignItems: 'flex-end',
  },
  meta: {
    fontSize: TYPOGRAPHY.sizes.micro,
    lineHeight: 16,
  },
  metaEmbedded: {
    fontSize: EMBEDDED_ROW_META_SIZE,
    lineHeight: 16,
  },
});
