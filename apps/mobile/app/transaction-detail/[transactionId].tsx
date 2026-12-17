import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { AppIcon } from '@/components/icons/AppIcon';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type TextStyle,
} from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isInlineArticleScrollTargetReady, type InlineArticleScrollTarget } from '@/components/AddArticleSheet';
import { TransactionArticlesReceiptCard } from '@/components/TransactionArticlesReceiptCard';
import { ConfirmDeleteModal } from '@/components/ConfirmDeleteModal';
import { ThemedConfirmModal } from '@/components/ThemedConfirmModal';
import { DetailSectionsList } from '@/components/DetailSectionRows';
import type { DetailSection } from '@/components/DetailSectionRows';
import { EditableField, type EditableFieldHandle } from '@/components/EditableField';
import type { SettingsPickerOption } from '@/components/SettingsPickerSheet';
import type { TransactionInsight } from '@/lib/transactionInsight';
import { OverflowMenuButton } from '@/components/OverflowMenuButton';
import { SurfaceCard } from '@/components/SurfaceCard';
import { TransactionInsightCard } from '@/components/TransactionInsightCard';
import { PageTransition } from '@/components/PageTransition';
import { TransactionAvatar } from '@/components/TransactionAvatar';
import {
  TransactionAmountLabel,
  transactionAmountDirectionFromType,
} from '@/components/TransactionAmountLabel';
import { SCREEN_TOP_GUTTER } from '@/constants/ghostUi';
import { MANUAL_ENTRY_ACCOUNTS } from '@/constants/manualEntryAccounts';
import {
  accountDetailHeroBlockStyle,
  articlesReceiptTypography,
  detailSectionLabelStyle,
  detailSectionsCardStyle,
  detailSubSectionHeaderStyle,
  detailSubSectionsGap,
  FLOATING_NAV_CONTENT_PADDING,
  jakartaBoldText,
  jakartaExtraBoldText,
  jakartaMediumText,
  radius,
  spacing,
  transactionDetailHeroAmountTypography,
  typography,
  typographyKit,
  type AppColors,
} from '@/constants/theme';
import {
  FLOATING_FAB_ICON_SIZE,
  FLOATING_FAB_SIZE,
} from '@/constants/floatingGlassButton';
import { transactionsFabGlyphColor } from '@/constants/fabStyles';
import { GlassFab } from '@/components/GlassFab';
import {
  findInsufficientFundsViolation,
  getReceiptStatusLabel,
  getTransactionAccountDeltas,
  insufficientFundsAlertCopy,
  parseAccountIdFromNote,
  parseMotifFromNote,
  parseRaisonFromNote,
  parseTransferAccountsFromNote,
  resolveAccountIdLabel,
  resolveEndpointLabel,
} from '@/lib/accountTransactionFlow';
import { resolveContactPhotoUriForTransaction } from '@/lib/contactHistory';
import {
  buildArticlesNoteLine,
  deriveUniqueCategoriesFromArticles,
  getRemainingArticleBudget,
  isArticlePriceWithinBudget,
  parseItemizedNote,
  type DerivedArticleCategory,
  type ItemizedNote,
} from '@/lib/itemizedNote';
import {
  adjustSimulatedAccountBalance,
  deleteTransactionById,
  getSavingsGoals,
  getSimulatedAccounts,
  getTransactionById,
  getTransactions,
  insertTransaction,
  getMerchantOverrides,
} from '@/lib/db';
import { MerchantEditModal, type MerchantEditTarget } from '@/components/MerchantEditModal';
import { normalizeMerchantKey } from '@/lib/merchantLogo';
import { TimePickerSheet } from '@/components/TimePickerSheet';
import {
  BUDGET_CATEGORY_PICKER_EMPTY_HINT,
  ensureCategoryInPickerList,
  loadBudgetCategoriesForPicker,
} from '@/lib/budgetCategories';
import { INCOME_CATEGORY, TRANSFER_CATEGORY } from '@/constants/categoryOptions';
import { detailRowEditableContainer, detailRowValueMoney, detailRowSelectValueText, nativeTextColumnFlex } from '@/lib/textLayout';
import { receiptDownloadErrorMessage, saveReceiptToPhotos, shareReceiptImage } from '@/lib/receiptDownload';
import { EMPTY_DETAIL_VALUE } from '@/lib/detailDisplay';
import { HandledSaveError } from '@/lib/editableSaveError';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import { parseFormattedNumber } from '@/lib/formatNumber';
import { toLocalDateInputValue } from '@/lib/localDateInput';
import { getTransactionInsight, TRANSIT_MERCHANT } from '@/lib/transactionInsight';
import { tapHaptic, successHaptic } from '@/lib/haptics';
import { dataEvents } from '@/lib/events';
import { useAppTheme } from '@/lib/themeContext';
import { useContactPhotoMap } from '@/hooks/useContactPhotoMap';
import { accountPickerRowPresentation } from '@/lib/accountBalancePresentation';
import {
  countPaymentAccountUsage,
  sortByPaymentAccountUsage,
} from '@/lib/paymentAccountUsage';
import type { Category, MerchantOverride, SavingsGoal, SimulatedAccount, Transaction } from '@/types';

type PaymentAccountOption = SettingsPickerOption<string>;

type TransactionFieldEditors = {
  accountId: string | null;
  accountLabel: string;
  accountOptions: SettingsPickerOption<string>[];
  categoryId: string;
  categoryLabel: string;
  categoryOptions: SettingsPickerOption<string>[];
  onSaveAccount: (accountId: string) => Promise<void>;
  onSaveCategory: (categoryId: string) => Promise<void>;
};

type AmountFieldEditor = {
  amountValue: string;
  onSaveAmount: (amountStr: string) => Promise<void>;
  fieldRef?: RefObject<View | null>;
  onEditStart?: () => void;
  onFocusEdit?: () => void;
};

type DateFieldEditor = {
  dateValue: string;
  onSaveDate: (dayYmd: string) => Promise<void>;
  /** Opens the hour picker for the Heure row. */
  onOpenTime?: () => void;
  /** Saves the litres of a fuel purchase (stored as a « litres: » note line). */
  onSaveLitres?: (litres: string) => Promise<void>;
  /** Saves a price per litre: litres = amount ÷ price. */
  onSavePricePerLitre?: (price: string) => Promise<void>;
  /** Value colour for custom value content (the Heure text). */
  textColor?: string;
};

const FUEL_STATION_RE = /petro[- ]?canada|\besso\b|\bshell\b|ultramar|irving|\bsonic\b|crevier|\bolco\b|husky|chevron|costco (essence|gas)|harnois|pioneer|station[- ]service|\bessence\b|\bcarburant\b/i;
function formatPricePerLitre(price: number): string {
  return price.toLocaleString('fr-CA', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
}

const FUEL_CATEGORY_RE = /essence|carburant|gaz\b|fuel/i;

/** Gas purchase: fuel category, or a known station name. */
function isFuelTransaction(tx: Pick<Transaction, 'type' | 'label' | 'categoryName' | 'note'>): boolean {
  if (tx.type !== 'expense') return false;
  if (FUEL_STATION_RE.test(tx.label ?? '') || parseLitresFromNote(tx.note) != null) return true;
  if (TRANSIT_MERCHANT.test(tx.label ?? '')) return false;
  // Only a gas station: « Transport / essence » also holds the bus, parking, repairs…
  const category = tx.categoryName ?? '';
  return FUEL_CATEGORY_RE.test(category) && !/transport/i.test(category);
}

function parseLitresFromNote(note?: string): number | null {
  const line = note?.split('\n').find((part) => part.startsWith('litres:'));
  const value = line ? Number(line.slice('litres:'.length).trim().replace(',', '.')) : NaN;
  return Number.isFinite(value) && value > 0 ? value : null;
}

function noteWithLitres(note: string | undefined, litres: number | null): string {
  const lines = (note ?? '').split('\n').filter((line) => line && !line.startsWith('litres:'));
  if (litres != null) lines.push(`litres:${litres}`);
  return lines.join('\n');
}

const formatLitres = (litres: number) =>
  litres.toLocaleString('fr-CA', { minimumFractionDigits: 0, maximumFractionDigits: 3 });

const detailTimeValuePressable = { alignSelf: 'flex-end' as const, paddingHorizontal: 4, paddingVertical: 2 };

const detailRowSelectTextStyle: TextStyle = {
  ...detailRowSelectValueText,
  textAlign: 'right',
};

function transactionTypeLabel(type: Transaction['type']): string {
  if (type === 'income') return 'Revenu';
  if (type === 'transfer') return 'Virement';
  return 'Dépense';
}

function transactionTypeIcon(type: Transaction['type']): string {
  if (type === 'income') return 'arrow-down-outline';
  if (type === 'transfer') return 'swap-horizontal-outline';
  return 'arrow-up-outline';
}

function formatTransactionDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate.slice(0, 10);
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

function formatTransactionTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function mergeTransactionDate(isoDate: string, newDayYmd: string): string {
  const [year, month, day] = newDayYmd.split('-').map(Number);
  const existing = new Date(isoDate);
  if (Number.isNaN(existing.getTime())) {
    return new Date(`${newDayYmd}T12:00:00`).toISOString();
  }
  existing.setFullYear(year, month - 1, day);
  return existing.toISOString();
}

function buildPaymentAccountOptions(
  accounts: SimulatedAccount[],
  usageCounts: ReadonlyMap<string, number> = new Map(),
): PaymentAccountOption[] {
  const unsorted: PaymentAccountOption[] =
    accounts.length > 0
      ? accounts.map((account) => {
          const row = accountPickerRowPresentation(account);
          return {
            id: account.id,
            label: row.label,
            description: row.description,
            fieldLabel: row.fieldLabel,
            icon: row.icon,
            logoUrl: row.logoUrl,
            logoAsset: row.logoAsset,
          };
        })
      : (() => {
          const manualIcons: Record<string, string> = {
            checking: 'wallet-outline',
            credit: 'card-outline',
            savings: 'cash-outline',
          };
          return MANUAL_ENTRY_ACCOUNTS.map((account) => ({
            id: account.id,
            label: account.label,
            description: account.id === 'checking' ? 'Chèque' : account.id === 'credit' ? 'Crédit' : 'Épargne',
            icon: manualIcons[account.id] ?? 'wallet-outline',
          }));
        })();
  return sortByPaymentAccountUsage(unsorted, usageCounts);
}

function buildCategoryPickerOptions(categories: Category[]): SettingsPickerOption<string>[] {
  return categories.map((category) => ({
    id: category.id,
    label: category.name,
    budgetCategoryIcon: { icon: category.icon, name: category.name },
  }));
}

function formatDerivedCategoryLabel(categories: DerivedArticleCategory[]): string {
  return categories.map((category) => category.name).join(', ');
}

function resolveCategoryIdFromDerived(
  derived: DerivedArticleCategory,
  categories: Category[],
  fallbackId?: string | null,
): string {
  const derivedId = derived.id?.trim();
  if (derivedId) return derivedId;
  const byName = categories.find((category) => category.name === derived.name);
  if (byName) return byName.id;
  return fallbackId?.trim() || '';
}

type CategoryDetailRowState = {
  label: string;
  selectedId: string;
  compact: boolean;
  derivedChips: DerivedArticleCategory[] | null;
};

function resolveCategoryDetailRowState(
  articles: ItemizedNote[],
  editors: TransactionFieldEditors,
  categories: Category[],
): CategoryDetailRowState {
  const derived = deriveUniqueCategoriesFromArticles(articles);
  if (articles.length > 0 && derived.length === 1) {
    const single = derived[0];
    return {
      label: single.name,
      selectedId: resolveCategoryIdFromDerived(single, categories, editors.categoryId),
      compact: true,
      derivedChips: null,
    };
  }
  if (articles.length > 0 && derived.length > 1) {
    return {
      label: formatDerivedCategoryLabel(derived),
      selectedId: resolveCategoryIdFromDerived(derived[0], categories, editors.categoryId),
      compact: false,
      derivedChips: derived,
    };
  }
  return {
    label: editors.categoryLabel,
    selectedId: editors.categoryId?.trim() || '',
    compact: false,
    derivedChips: null,
  };
}

function TransactionCategoryChips({ categories }: { categories: DerivedArticleCategory[] }) {
  const { colors, isLight } = useAppTheme();
  const chipFill = isLight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.07)';
  const chipBorder = isLight ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.12)';
  const singleCategory = categories.length === 1;

  return (
    <View
      style={[
        styles.categoryChipsWrap,
        singleCategory ? styles.categoryChipsWrapSingle : styles.categoryChipsWrapMulti,
      ]}
      accessibilityLabel={`Catégories : ${formatDerivedCategoryLabel(categories)}`}
    >
      {categories.map((category) => (
        <View
          key={category.id ?? category.name}
          style={[styles.categoryChip, { backgroundColor: chipFill, borderColor: chipBorder }]}
        >
          <Text
            style={[styles.categoryChipText, detailRowSelectTextStyle, { color: colors.text }]}
            numberOfLines={1}
          >
            {category.name}
          </Text>
        </View>
      ))}
    </View>
  );
}

function EditableCategoryDetailValue({
  label,
  selectedId,
  categoryOptions,
  onSaveCategory,
  derivedChips,
}: {
  label: string;
  selectedId: string;
  categoryOptions: SettingsPickerOption<string>[];
  onSaveCategory: (categoryId: string) => Promise<void>;
  derivedChips: DerivedArticleCategory[] | null;
}) {
  const { colors } = useAppTheme();
  const editHandleRef = useRef<EditableFieldHandle>(null);
  const showDerivedChips = derivedChips != null && derivedChips.length > 1;

  if (categoryOptions.length === 0) {
    return (
      <Text style={[detailRowSelectTextStyle, { color: colors.textMuted, textAlign: 'right' }]}>
        {BUDGET_CATEGORY_PICKER_EMPTY_HINT}
      </Text>
    );
  }

  const pickerField = (
    <EditableField
      editHandleRef={editHandleRef}
      type="select"
      value={label}
      selectedId={selectedId}
      selectOptions={categoryOptions}
      pickerTitle="Catégorie"
      onSave={onSaveCategory}
      align="right"
      accessibilityLabel="Modifier la catégorie"
      containerStyle={[
        detailRowEditableContainer,
        showDerivedChips && styles.hiddenCategoryPicker,
      ]}
      textStyle={detailRowSelectTextStyle}
    />
  );

  if (showDerivedChips) {
    return (
      <View style={styles.categoryRowValueWrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Modifier la catégorie"
          onPress={() => editHandleRef.current?.startEditing()}
          style={({ pressed }) => [styles.categoryChipsPressable, pressed && styles.pressed]}
        >
          <TransactionCategoryChips categories={derivedChips} />
        </Pressable>
        {pickerField}
      </View>
    );
  }

  return pickerField;
}

function updateAccountInNote(note: string | undefined, newAccountId: string): string {
  const lines = (note ?? '').split('\n');
  const hasCompte = lines.some((line) => line.startsWith('compte:'));
  if (hasCompte) {
    return lines.map((line) => (line.startsWith('compte:') ? `compte:${newAccountId}` : line)).join('\n');
  }
  const trimmed = (note ?? '').trim();
  return trimmed ? `compte:${newAccountId}\n${trimmed}` : `compte:${newAccountId}`;
}

function buildTransferDetailSection(
  tx: Transaction,
  accounts: SimulatedAccount[],
  savingsGoals: readonly Pick<SavingsGoal, 'id' | 'name'>[],
): DetailSection | null {
  if (tx.type !== 'transfer') return null;

  const { sourceId, destinationId } = parseTransferAccountsFromNote(tx.note);
  const sourceLabel = sourceId ? resolveEndpointLabel(sourceId, accounts, savingsGoals) : null;
  const destinationLabel = destinationId ? resolveEndpointLabel(destinationId, accounts, savingsGoals) : null;
  const motif = parseMotifFromNote(tx.note);

  const rows = [
    sourceLabel
      ? { label: 'De', value: sourceLabel, icon: 'wallet-outline' as const }
      : null,
    destinationLabel
      ? { label: 'À', value: destinationLabel, icon: 'arrow-forward-outline' as const }
      : null,
    motif
      ? { label: 'Motif', value: motif, icon: 'chatbubble-ellipses-outline' as const }
      : null,
  ].filter(Boolean) as DetailSection['rows'];

  if (rows.length === 0) return null;
  return { title: 'Virement', rows };
}

function buildTransactionDetailSections(
  tx: Transaction,
  accounts: SimulatedAccount[],
  savingsGoals: readonly Pick<SavingsGoal, 'id' | 'name'>[],
  amountColor: string,
  editors?: TransactionFieldEditors,
  amountEditor?: AmountFieldEditor,
  dateEditor?: DateFieldEditor,
  articles: ItemizedNote[] = [],
  categories: Category[] = [],
): DetailSection[] {
  const transferSection = buildTransferDetailSection(tx, accounts, savingsGoals);
  const accountId = tx.type !== 'transfer' ? parseAccountIdFromNote(tx.note) : null;
  const accountLabel = accountId ? resolveAccountIdLabel(accountId, accounts) : null;

  const transactionSection: DetailSection = {
    title: 'Transaction',
    rows: [
      {
        label: 'Montant',
        value: formatDisplayMoneyAbsolute(tx.amount),
        icon: 'cash-outline' as const,
        valueColor: amountColor,
        valueLayout: 'amount' as const,
        ...(amountEditor
          ? {
              valueContent: (
                <EditableField
                  type="money"
                  value={amountEditor.amountValue}
                  onSave={amountEditor.onSaveAmount}
                  align="right"
                  accessibilityLabel="Modifier le montant"
                  containerStyle={detailRowEditableContainer}
                  textStyle={[detailRowValueMoney, { color: amountColor }]}
                  fieldRef={amountEditor.fieldRef}
                  onEditStart={amountEditor.onEditStart}
                  onFocusEdit={amountEditor.onFocusEdit}
                />
              ),
            }
          : null),
      },
      {
        label: 'Type',
        value: transactionTypeLabel(tx.type),
        icon: transactionTypeIcon(tx.type) as any,
      },
      {
        label: 'Date',
        value: formatTransactionDate(tx.date),
        icon: 'calendar-outline',
        ...(dateEditor
          ? {
              valueContent: (
                <EditableField
                  type="date"
                  value={dateEditor.dateValue}
                  formatDateLabel={formatTransactionDate}
                  onSave={dateEditor.onSaveDate}
                  align="right"
                  accessibilityLabel="Modifier la date"
                  containerStyle={detailRowEditableContainer}
                  textStyle={detailRowSelectTextStyle}
                />
              ),
            }
          : null),
      },
      {
        label: 'Heure',
        value: formatTransactionTime(tx.date),
        icon: 'time-outline',
        ...(dateEditor?.onOpenTime
          ? {
              valueContent: (
                <Pressable
                  onPress={dateEditor.onOpenTime}
                  accessibilityRole="button"
                  accessibilityLabel="Modifier l’heure"
                  hitSlop={8}
                  style={detailTimeValuePressable}
                >
                  <Text style={[detailRowSelectTextStyle, { color: dateEditor.textColor }]}>{formatTransactionTime(tx.date)}</Text>
                </Pressable>
              ),
            }
          : null),
      },
    ].filter((row) => row.value !== ''),
  };

  const compteSection: DetailSection = {
    title: 'Compte',
    rows:
      tx.type !== 'transfer' && editors
        ? [
            {
              label: 'Compte',
              value: editors.accountLabel,
              icon: 'wallet-outline' as const,
              valueContent: (
                <EditableField
                  type="select"
                  value={editors.accountLabel}
                  selectedId={editors.accountId ?? editors.accountOptions[0]?.id ?? ''}
                  selectOptions={editors.accountOptions}
                  pickerTitle="Compte de paiement"
                  onSave={editors.onSaveAccount}
                  align="right"
                  accessibilityLabel="Modifier le compte de paiement"
                  containerStyle={detailRowEditableContainer}
                  textStyle={detailRowSelectTextStyle}
                />
              ),
            },
          ]
        : accountLabel
          ? [{ label: 'Compte', value: accountLabel, icon: 'wallet-outline' as const }]
          : [],
  };

  const categorySection: DetailSection = {
    title: 'Catégorie',
    rows:
      tx.type === 'income'
        ? []
        : tx.type !== 'transfer' && editors
          ? (() => {
              const categoryRow = resolveCategoryDetailRowState(articles, editors, categories);
              return [
                {
                  label: 'Catégorie',
                  value: categoryRow.label,
                  icon: 'pricetag-outline' as const,
                  valueLayout: 'text' as const,
                  compact: categoryRow.compact,
                  valueContent: (
                    <EditableCategoryDetailValue
                      label={categoryRow.label}
                      selectedId={categoryRow.selectedId}
                      categoryOptions={editors.categoryOptions}
                      onSaveCategory={editors.onSaveCategory}
                      derivedChips={categoryRow.derivedChips}
                    />
                  ),
                },
              ];
            })()
          : [
              tx.categoryName
                ? { label: 'Catégorie', value: tx.categoryName, icon: 'pricetag-outline' as const }
                : null,
            ].filter(Boolean) as DetailSection['rows'],
  };

  const incomeReason = tx.type === 'income' ? parseRaisonFromNote(tx.note) : null;
  const incomeSection: DetailSection = {
    title: 'Revenu',
    rows: [
      incomeReason
        ? { label: 'Raison du revenu', value: incomeReason, icon: 'information-circle-outline' as const }
        : null,
    ].filter(Boolean) as DetailSection['rows'],
  };

  // Gas: litres (editable) and the price per litre worked out from the amount.
  const litres = parseLitresFromNote(tx.note);
  const fuelSection: DetailSection | null = isFuelTransaction(tx)
    ? {
        title: 'Essence',
        rows: [
          {
            label: 'Litres',
            value: litres != null ? `${formatLitres(litres)} L` : 'Ajouter',
            icon: 'water-outline' as const,
            ...(dateEditor?.onSaveLitres
              ? {
                  valueContent: (
                    <EditableField
                      type="text"
                      value={litres != null ? formatLitres(litres) : ''}
                      onSave={dateEditor.onSaveLitres}
                      allowEmpty
                      align="right"
                      keyboardType="decimal-pad"
                      placeholder="Ajouter"
                      accessibilityLabel="Modifier les litres"
                      containerStyle={detailRowEditableContainer}
                      textStyle={detailRowSelectTextStyle}
                    />
                  ),
                }
              : null),
          },
          ...(tx.amount > 0
            ? [
                {
                  label: 'Prix au litre',
                  value: litres != null ? `${formatPricePerLitre(tx.amount / litres)}$/L` : 'Ajouter',
                  icon: 'speedometer-outline' as const,
                  ...(dateEditor?.onSavePricePerLitre
                    ? {
                        valueContent: (
                          <EditableField
                            type="text"
                            value={litres != null ? formatPricePerLitre(tx.amount / litres) : ''}
                            onSave={dateEditor.onSavePricePerLitre}
                            allowEmpty
                            align="right"
                            keyboardType="decimal-pad"
                            placeholder="Ajouter"
                            accessibilityLabel="Modifier le prix au litre"
                            containerStyle={detailRowEditableContainer}
                            textStyle={detailRowSelectTextStyle}
                          />
                        ),
                      }
                    : null),
                },
              ]
            : []),
        ],
      }
    : null;

  const sections = [transactionSection];
  if (fuelSection) sections.push(fuelSection);
  if (transferSection) sections.push(transferSection);
  else if (compteSection.rows.length > 0) sections.push(compteSection);
  if (categorySection.rows.length > 0) sections.push(categorySection);
  if (incomeSection.rows.length > 0) sections.push(incomeSection);
  return sections;
}

const NOTE_METADATA_PREFIXES = [
  'compte:', 'transfert:', 'asset:', 'goal:', 'articles:',
  'raison:', 'source:', 'contact:', 'destinataire:', 'expediteur:', 'motif:', 'litres:',
];

function parseVisibleNoteText(note: string | undefined): string {
  if (!note) return '';
  return note
    .split('\n')
    .filter((line) => !NOTE_METADATA_PREFIXES.some((p) => line.startsWith(p)))
    .join('\n')
    .trim();
}

function buildNoteWithUpdatedVisibleText(existingNote: string | undefined, newVisibleText: string): string {
  const metadataLines = (existingNote ?? '')
    .split('\n')
    .filter((line) => NOTE_METADATA_PREFIXES.some((p) => line.startsWith(p)));
  const trimmedText = newVisibleText.trim();
  if (!trimmedText && metadataLines.length === 0) return '';
  if (!trimmedText) return metadataLines.join('\n');
  return [trimmedText, ...metadataLines].join('\n');
}

function isPreviewableReceipt(uri?: string | null) {
  const trimmed = uri?.trim();
  return Boolean(trimmed && (trimmed.startsWith('file:') || trimmed.startsWith('http')));
}

function hasAttachedReceipt(transaction: Transaction) {
  return Boolean(transaction.receiptUri?.trim() || transaction.receiptStatus);
}

type DetailCardColors = Pick<AppColors, 'text' | 'textMuted' | 'border' | 'surfaceElevated'>;

function TransactionDetailCard({
  sections,
  noteText,
  colors,
  onSaveNote,
  notesFieldRef,
  onNotesEditStart,
  onNotesFocusEdit,
  compactCategoryToNotesGap = false,
}: {
  sections: DetailSection[];
  noteText: string;
  colors: DetailCardColors;
  onSaveNote: (text: string) => Promise<void>;
  notesFieldRef?: RefObject<View | null>;
  onNotesEditStart?: () => void;
  onNotesFocusEdit?: () => void;
  compactCategoryToNotesGap?: boolean;
}) {
  return (
    <SurfaceCard style={[detailSectionsCardStyle(), { gap: spacing.md }]}>
      <DetailSectionsList sections={sections} colors={colors} />
      <View style={compactCategoryToNotesGap ? styles.notesSectionCompact : styles.notesSection}>
        <Text style={[detailSubSectionHeaderStyle(), { color: colors.textMuted }]}>Notes</Text>
        <View style={[styles.notesBlock, { borderTopColor: colors.border }]}>
          <EditableField
            type="text"
            multiline
            allowEmpty
            value={noteText}
            onSave={onSaveNote}
            placeholder="Ajouter une note"
            accessibilityLabel="Modifier la note"
            textStyle={noteText ? styles.noteBody : styles.notePlaceholder}
            containerStyle={styles.noteEditableField}
            fieldRef={notesFieldRef}
            onEditStart={onNotesEditStart}
            onFocusEdit={onNotesFocusEdit}
          />
        </View>
      </View>
    </SurfaceCard>
  );
}

function ReceiptPreviewModal({
  visible,
  receiptUri,
  onClose,
}: {
  visible: boolean;
  receiptUri: string;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { colors, isLight } = useAppTheme();
  const [downloading, setDownloading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const receiptFabBottom = Math.max(insets.bottom, 20) + 100;
  const previewFrame = useMemo(() => {
    const horizontalPadding = spacing.lg * 2;
    const chromeHeight =
      insets.top
      + insets.bottom
      + spacing.sm
      + 34
      + spacing.md
      + 52
      + spacing.md
      + spacing.xl;
    return {
      width: Math.max(0, windowWidth - horizontalPadding),
      height: Math.max(240, windowHeight - chromeHeight),
    };
  }, [insets.bottom, insets.top, windowHeight, windowWidth]);

  const handleDownload = async () => {
    if (downloading || sharing) return;
    tapHaptic();
    setDownloading(true);
    try {
      const result = await saveReceiptToPhotos(receiptUri);
      successHaptic();
      if (result.method === 'photos') {
        Alert.alert('Enregistré', 'Le reçu a été ajouté à votre photothèque.');
      } else {
        Alert.alert(
          'Enregistrer le reçu',
          'Choisissez « Enregistrer l’image » ou une app de fichiers dans le menu de partage.',
        );
      }
    } catch (error) {
      Alert.alert(
        'Erreur',
        receiptDownloadErrorMessage(error, 'Impossible d’enregistrer le reçu dans la photothèque.'),
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleShareReceipt = async () => {
    if (sharing || downloading) return;
    tapHaptic();
    setSharing(true);
    try {
      await shareReceiptImage(receiptUri);
      successHaptic();
    } catch (error) {
      Alert.alert(
        'Erreur',
        receiptDownloadErrorMessage(error, 'Impossible de partager le reçu.'),
      );
    } finally {
      setSharing(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View
        style={[
          styles.receiptPreviewBackdrop,
          {
            backgroundColor: isLight ? 'rgba(13, 17, 23, 0.94)' : colors.screenCanvas,
            paddingTop: insets.top + spacing.sm,
            paddingBottom: Math.max(insets.bottom + spacing.md, spacing.xl),
          },
        ]}
      >
        <View style={styles.receiptPreviewHeader}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fermer"
            hitSlop={16}
            onPress={onClose}
            style={({ pressed }) => [
              styles.receiptPreviewCloseButton,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
              },
              pressed && styles.pressed,
            ]}
          >
            <AppIcon family="ionicons" name="close" size={19} color={colors.textMuted} />
          </Pressable>
        </View>

        <View style={styles.receiptPreviewImageWrap}>
          <Image
            source={{ uri: receiptUri, cacheKey: `${receiptUri}#fullscreen` }}
            style={previewFrame}
            contentFit="contain"
            allowDownscaling={false}
            recyclingKey={`${receiptUri}#fullscreen`}
            transition={0}
            priority="high"
            accessibilityLabel="Reçu en plein écran"
          />
        </View>

        <View style={[styles.receiptFabRow, { bottom: receiptFabBottom }]}>
          <GlassFab
            size={FLOATING_FAB_SIZE}
            tone="neutral"
            accessibilityLabel="Partager le reçu"
            onPress={() => {
              if (sharing || downloading) return;
              void handleShareReceipt();
            }}
            style={(sharing || downloading) ? { opacity: 0.55 } : undefined}
          >
            {sharing ? (
              <ActivityIndicator color={colors.text} size="small" />
            ) : (
              <AppIcon family="ionicons" name="share-outline" size={FLOATING_FAB_ICON_SIZE} color={colors.text} />
            )}
          </GlassFab>

          <GlassFab
            size={FLOATING_FAB_SIZE}
            tone="accentGreen"
            accessibilityLabel="Télécharger le reçu"
            onPress={() => {
              if (downloading || sharing) return;
              void handleDownload();
            }}
            style={(downloading || sharing) ? { opacity: 0.55 } : undefined}
          >
            {downloading ? (
              <ActivityIndicator color={transactionsFabGlyphColor(colors)} size="small" />
            ) : (
              <AppIcon
                family="ionicons"
                name="download-outline"
                size={FLOATING_FAB_ICON_SIZE}
                color={transactionsFabGlyphColor(colors)}
              />
            )}
          </GlassFab>
        </View>
      </View>
    </Modal>
  );
}

function updateArticlesInNote(note: string | undefined, articles: ItemizedNote[]): string {
  const lines = (note ?? '').split('\n').filter(Boolean);
  const withoutArticles = lines.filter((l) => !l.startsWith('articles:'));
  if (articles.length === 0) return withoutArticles.join('\n');
  const articleLine = buildArticlesNoteLine(articles);
  return [...withoutArticles, articleLine].join('\n');
}

/** Fixed card width for the shareable screenshot — standard content width */
const SHARE_CARD_WIDTH = 360;

const SHARE_THEME = {
  screenBg: '#070709',
  surface: '#111111',
  surfaceElevated: '#181818',
  border: '#1c1c1c',
  text: '#FFFFFF',
  textMuted: '#666666',
  success: '#22C55E',
  successMuted: 'rgba(0, 230, 100, 0.12)',
} as const;

type ShareRichSegment = { text: string; bold?: boolean };

function parseShareRichText(text: string): ShareRichSegment[] {
  const segments: ShareRichSegment[] = [];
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

function ShareInsightText({ text }: { text: string }) {
  const segments = parseShareRichText(text);

  return (
    <Text style={[shareCardStyles.insightText, { color: SHARE_THEME.text }]}>
      {segments.map((segment, index) => (
        <Text key={`share-insight-${index}`} style={segment.bold ? jakartaBoldText : undefined}>
          {segment.text}
        </Text>
      ))}
    </Text>
  );
}

/**
 * Off-screen card captured as a PNG for sharing.
 * Mirrors the transaction detail screen content without chrome (nav bar, status bar, menus).
 * Height is fully dynamic — no fixed height so captureRef includes all content.
 */
function TransactionShareCard({
  transaction,
  noteText,
  accounts,
  savingsGoals,
  insight,
  articles,
  contactPhotoUri,
  innerRef,
}: {
  transaction: Transaction;
  noteText: string;
  accounts: SimulatedAccount[];
  savingsGoals: readonly Pick<SavingsGoal, 'id' | 'name'>[];
  insight: TransactionInsight | null;
  articles: ItemizedNote[];
  contactPhotoUri: string | null;
  innerRef: React.RefObject<View | null>;
}) {
  const isIncome = transaction.type === 'income';
  const isTransfer = transaction.type === 'transfer';
  const shareAmountColor = isIncome ? SHARE_THEME.success : isTransfer ? SHARE_THEME.textMuted : SHARE_THEME.text;
  const amountPrefix = isIncome ? '+' : isTransfer ? '' : '−';
  const detailSections = buildTransactionDetailSections(
    transaction,
    accounts,
    savingsGoals,
    shareAmountColor,
    undefined,
    undefined,
    undefined,
    articles,
  );
  const shareColors = {
    text: SHARE_THEME.text,
    textMuted: SHARE_THEME.textMuted,
    border: SHARE_THEME.border,
  };
  const articlesTotal = articles.reduce((sum, article) => sum + article.price, 0);
  const receiptAttached = hasAttachedReceipt(transaction);
  const receiptLabel = receiptAttached
    ? getReceiptStatusLabel(transaction.receiptStatus, transaction.receiptUri)
    : null;
  const canPreviewReceipt = isPreviewableReceipt(transaction.receiptUri);

  return (
    <View
      ref={innerRef}
      collapsable={false}
      style={[shareCardStyles.root, { width: SHARE_CARD_WIDTH, backgroundColor: SHARE_THEME.screenBg }]}
    >
      <View style={shareCardStyles.heroBlock}>
        <View style={shareCardStyles.heroIdentityRow}>
          <TransactionAvatar
            transaction={transaction}
            contactPhotoUri={contactPhotoUri}
            size={isTransfer ? 46 : 56}
          />
          <Text style={[shareCardStyles.heroLabel, { color: SHARE_THEME.text }]}>
            {transaction.label}
          </Text>
        </View>

        <Text style={[shareCardStyles.heroAmount, { color: shareAmountColor }]}>
          {amountPrefix}{formatDisplayMoneyAbsolute(transaction.amount)}
        </Text>
      </View>

      {insight ? (
        <View style={[shareCardStyles.surfaceCard, { backgroundColor: SHARE_THEME.surface, borderColor: SHARE_THEME.border }]}>
          <View style={shareCardStyles.insightHeader}>
            <View
              style={[
                shareCardStyles.insightIconWell,
                { backgroundColor: SHARE_THEME.successMuted, borderColor: `${SHARE_THEME.success}33` },
              ]}
            >
              <AppIcon family="ionicons" name="sparkles-outline" size={14} color={SHARE_THEME.success} />
            </View>
            <Text style={[detailSectionLabelStyle(), shareCardStyles.insightEyebrow, { color: SHARE_THEME.textMuted }]}>
              {insight.title}
            </Text>
          </View>
          <ShareInsightText text={insight.tip} />
        </View>
      ) : null}

      <View style={[shareCardStyles.surfaceCard, { backgroundColor: SHARE_THEME.surface, borderColor: SHARE_THEME.border }]}>
        <Text style={[detailSectionLabelStyle(), { color: SHARE_THEME.textMuted }]}>DÉTAILS</Text>
        <DetailSectionsList sections={detailSections} colors={shareColors} />
        <View style={shareCardStyles.shareNotesSection}>
          <Text style={[detailSubSectionHeaderStyle(), { color: SHARE_THEME.textMuted }]}>Notes</Text>
          <View style={[shareCardStyles.shareNotesBlock, { borderTopColor: SHARE_THEME.border }]}>
            <Text
              style={[
                typographyKit.metaMedium,
                shareCardStyles.shareNoteBody,
                { color: noteText ? SHARE_THEME.text : SHARE_THEME.textMuted },
              ]}
            >
              {noteText || EMPTY_DETAIL_VALUE}
            </Text>
          </View>
        </View>
      </View>

      {transaction.type === 'expense' ? (
        <View style={[shareCardStyles.surfaceCard, { backgroundColor: SHARE_THEME.surface, borderColor: SHARE_THEME.border }]}>
          <View style={shareCardStyles.articlesHeader}>
            <AppIcon family="ionicons" name="receipt-outline" size={12} color={SHARE_THEME.textMuted} />
            <Text style={[detailSectionLabelStyle(), { color: SHARE_THEME.textMuted }]}>ARTICLES</Text>
          </View>

          <View style={[shareCardStyles.articlesTearLine, { borderColor: SHARE_THEME.border }]} />

          {articles.length > 0 ? (
            <View>
              {articles.map((article, index) => (
              <View
                key={`${article.name}-${index}`}
                style={[
                  shareCardStyles.shareArticleRow,
                  index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: SHARE_THEME.border },
                ]}
              >
                <View style={shareCardStyles.shareArticleCopy}>
                  <Text style={[shareCardStyles.shareArticleName, articlesReceiptTypography('regular'), { color: SHARE_THEME.text }]}>
                    {article.name}
                  </Text>
                  {article.categoryName ? (
                    <Text style={[shareCardStyles.shareArticleCategory, articlesReceiptTypography('regular'), { color: SHARE_THEME.textMuted }]}>
                      {article.categoryName}
                    </Text>
                  ) : null}
                </View>
                <Text style={[shareCardStyles.shareArticlePrice, articlesReceiptTypography('medium'), { color: SHARE_THEME.text }]}>
                  {formatDisplayMoneyAbsolute(article.price)}
                </Text>
              </View>
              ))}
              {articlesTotal > 0 ? (
                <View style={[shareCardStyles.shareArticleTotalRow, { borderTopColor: SHARE_THEME.border }]}>
                  <Text style={[shareCardStyles.shareArticleTotalLabel, articlesReceiptTypography('medium'), { color: SHARE_THEME.textMuted }]}>TOTAL</Text>
                  <Text style={[shareCardStyles.shareArticleTotalValue, articlesReceiptTypography('medium'), { color: SHARE_THEME.text }]}>
                    {formatDisplayMoneyAbsolute(articlesTotal)}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : (
            <Text style={[shareCardStyles.shareArticlesEmpty, articlesReceiptTypography('regular'), { color: SHARE_THEME.textMuted }]}>Aucun article</Text>
          )}

          {receiptLabel ? (
            <>
              <View style={[shareCardStyles.articlesTearLine, { borderColor: SHARE_THEME.border }]} />
              <View style={shareCardStyles.shareReceiptRow}>
                {canPreviewReceipt ? (
                  <Image
                    source={{ uri: transaction.receiptUri ?? '', cacheKey: `${transaction.receiptUri}#share-thumb` }}
                    style={shareCardStyles.shareReceiptThumbnail}
                    contentFit="cover"
                    recyclingKey={`${transaction.receiptUri}#share-thumb`}
                  />
                ) : (
                  <View style={[shareCardStyles.shareReceiptThumbnailFallback, { backgroundColor: SHARE_THEME.surfaceElevated }]}>
                    <AppIcon family="ionicons" name="receipt-outline" size={16} color={SHARE_THEME.textMuted} />
                  </View>
                )}
                <View style={shareCardStyles.shareReceiptCopy}>
                  <Text style={[shareCardStyles.shareReceiptLabel, articlesReceiptTypography('medium'), { color: SHARE_THEME.text }]}>{receiptLabel}</Text>
                </View>
              </View>
            </>
          ) : null}
        </View>
      ) : null}

      <View style={shareCardStyles.footer}>
        <AppIcon family="ionicons" name="wallet-outline" size={13} color={SHARE_THEME.textMuted} />
        <Text style={[shareCardStyles.footerText, { color: SHARE_THEME.textMuted }]}>Budget OS</Text>
      </View>
    </View>
  );
}

function TransactionReceiptCard({
  transaction,
  colors,
  articles,
  inlineArticleExpanded,
  onOpenInlineArticle,
  onCloseInlineArticle,
  onInlineArticleAdd,
  onInlineArticleScrollTargetChange,
  onInlineArticleScrollToOffset,
  inlineArticleFormRef,
  onInlineArticleNameFocusChange,
  onInlineArticleContentLayout,
  onRemoveArticle,
  onScanArticles,
  onViewReceipt,
}: {
  transaction: Transaction;
  colors: DetailCardColors;
  articles: ItemizedNote[];
  inlineArticleExpanded: boolean;
  onOpenInlineArticle: () => void;
  onCloseInlineArticle: () => void;
  onInlineArticleAdd: (name: string, price: string, categoryId: string | null, categoryName: string | null) => void;
  onInlineArticleScrollTargetChange?: (target: InlineArticleScrollTarget) => void;
  onInlineArticleScrollToOffset?: (localY: number, offset?: number) => void;
  inlineArticleFormRef?: RefObject<View | null>;
  onInlineArticleNameFocusChange?: (focused: boolean) => void;
  onInlineArticleContentLayout?: () => void;
  onRemoveArticle: (index: number) => void;
  onScanArticles: (source: 'gallery' | 'camera') => void;
  onViewReceipt: () => void;
}) {
  const { isLight } = useAppTheme();
  const receiptAttached = hasAttachedReceipt(transaction);
  const receiptLabel = receiptAttached
    ? getReceiptStatusLabel(transaction.receiptStatus, transaction.receiptUri)
    : null;
  const canPreviewReceipt = isPreviewableReceipt(transaction.receiptUri);
  const maxArticlePrice = useMemo(
    () => getRemainingArticleBudget(transaction.amount, articles),
    [articles, transaction.amount],
  );
  const receiptWell = isLight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)';
  const [scanSourcePickerOpen, setScanSourcePickerOpen] = useState(false);

  return (
    <TransactionArticlesReceiptCard
      articles={articles}
      colors={colors}
      inlineArticleExpanded={inlineArticleExpanded}
      maxArticlePrice={maxArticlePrice}
      inlineArticleFormRef={inlineArticleFormRef}
      onInlineScrollTargetChange={onInlineArticleScrollTargetChange}
      scrollToOffset={onInlineArticleScrollToOffset}
      onNameFocusChange={onInlineArticleNameFocusChange}
      onContentLayout={onInlineArticleContentLayout}
      onOpenInlineArticle={onOpenInlineArticle}
      onCloseInlineArticle={onCloseInlineArticle}
      onAddArticle={onInlineArticleAdd}
      onRemoveArticle={onRemoveArticle}
    >
      {receiptLabel ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={canPreviewReceipt ? 'Voir le reçu' : receiptLabel}
            disabled={!canPreviewReceipt}
            onPress={onViewReceipt}
            style={({ pressed }) => [
              styles.rowHit,
              canPreviewReceipt && pressed && styles.pressed,
            ]}
          >
            <View style={styles.receiptAttachmentRow}>
              {canPreviewReceipt ? (
                <Image
                  source={{ uri: transaction.receiptUri ?? '', cacheKey: `${transaction.receiptUri}#thumb` }}
                  style={styles.receiptThumbnail}
                  contentFit="cover"
                  recyclingKey={`${transaction.receiptUri}#thumb`}
                  accessibilityLabel="Aperçu du reçu"
                />
              ) : (
                <View style={[styles.receiptThumbnailFallback, { backgroundColor: receiptWell }]}>
                  <AppIcon family="ionicons" name="receipt-outline" size={16} color={colors.textMuted} />
                </View>
              )}
              <View style={styles.receiptStatusCopy}>
                <Text style={[styles.receiptStatusLabel, typographyKit.caption, { color: colors.text }]} numberOfLines={1}>
                  {receiptLabel}
                </Text>
                <Text
                  style={[styles.receiptStatusHint, typographyKit.metaMedium, { color: colors.textMuted }]}
                  numberOfLines={1}
                >
                  {canPreviewReceipt ? 'Appuyer pour voir' : 'Remplacer via Ajouter'}
                </Text>
              </View>
              {canPreviewReceipt ? (
                <AppIcon family="ionicons" name="chevron-forward" size={15} color={colors.textMuted} />
              ) : null}
            </View>
          </Pressable>
        </>
      ) : !inlineArticleExpanded ? (
        <View style={styles.receiptScanBlock}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Scan automatique des articles"
            accessibilityState={{ expanded: scanSourcePickerOpen }}
            onPress={() => {
              tapHaptic();
              setScanSourcePickerOpen((open) => !open);
            }}
            style={({ pressed }) => [
              styles.rowHit,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.receiptScanButton}>
              <AppIcon family="ionicons" name="scan-outline" size={16} color={colors.textMuted} />
              <View style={styles.receiptScanCopy}>
                <Text style={[styles.receiptScanLabel, typographyKit.bodyMedium, { color: colors.text }]} numberOfLines={1}>
                  Scan automatique des articles
                </Text>
                <Text style={[styles.receiptScanHint, typographyKit.microMedium, { color: colors.textMuted }]} numberOfLines={1}>
                  Galerie ou caméra
                </Text>
              </View>
              <AppIcon family="ionicons"
                name={scanSourcePickerOpen ? 'chevron-up' : 'chevron-down'}
                size={15}
                color={colors.textMuted}
              />
            </View>
          </Pressable>
          {scanSourcePickerOpen ? (
            <View style={styles.receiptScanSourceRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Galerie"
                onPress={() => {
                  tapHaptic();
                  setScanSourcePickerOpen(false);
                  onScanArticles('gallery');
                }}
                style={({ pressed }) => [
                  styles.receiptScanSourceOption,
                  { borderWidth: 0, backgroundColor: receiptWell },
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.receiptScanSourceInner}>
                  <AppIcon family="ionicons" name="images-outline" size={16} color={colors.text} />
                  <Text style={[styles.receiptScanSourceLabel, typographyKit.metaMedium, { color: colors.text }]} numberOfLines={1}>
                    Galerie
                  </Text>
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Caméra"
                onPress={() => {
                  tapHaptic();
                  setScanSourcePickerOpen(false);
                  onScanArticles('camera');
                }}
                style={({ pressed }) => [
                  styles.receiptScanSourceOption,
                  { borderWidth: 0, backgroundColor: receiptWell },
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.receiptScanSourceInner}>
                  <AppIcon family="ionicons" name="camera-outline" size={16} color={colors.text} />
                  <Text style={[styles.receiptScanSourceLabel, typographyKit.metaMedium, { color: colors.text }]} numberOfLines={1}>
                    Caméra
                  </Text>
                </View>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}
    </TransactionArticlesReceiptCard>
  );
}

export default function TransactionDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ transactionId?: string | string[] }>();
  const transactionIdRaw = params.transactionId;
  const transactionId =
    typeof transactionIdRaw === 'string'
      ? transactionIdRaw.trim()
      : Array.isArray(transactionIdRaw)
        ? (transactionIdRaw[0] ?? '').trim()
        : '';
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const [transaction, setTransaction] = useState<Transaction | null>(null);
  const [logoEditTarget, setLogoEditTarget] = useState<MerchantEditTarget | null>(null);
  // The merchant's saved logo / icon: the avatar must show it (and follow a change made here).
  const [merchantOverride, setMerchantOverride] = useState<MerchantOverride | null>(null);
  const merchantKey = transaction && transaction.type !== 'transfer' ? normalizeMerchantKey(transaction.label.trim()) : '';
  const refreshMerchantOverride = useCallback(async () => {
    if (!merchantKey) {
      setMerchantOverride(null);
      return;
    }
    const overrides = await getMerchantOverrides();
    setMerchantOverride(overrides.find((item) => normalizeMerchantKey(item.originalName) === merchantKey) ?? null);
  }, [merchantKey]);
  useEffect(() => {
    void refreshMerchantOverride();
  }, [refreshMerchantOverride]);
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  // One tap on the logo opens the merchant's logo options.
  const openLogoEditor = async () => {
    if (!transaction || transaction.type === 'transfer') return;
    const key = transaction.label.trim();
    if (!key) return;
    tapHaptic();
    const overrides = await getMerchantOverrides();
    const override = overrides.find((item) => normalizeMerchantKey(item.originalName) === normalizeMerchantKey(key));
    setLogoEditTarget({ originalName: override?.originalName ?? key, displayName: override?.displayName?.trim() || key, override });
  };
  const [accounts, setAccounts] = useState<SimulatedAccount[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [paymentAccountUsageCounts, setPaymentAccountUsageCounts] = useState<Map<string, number>>(
    () => new Map(),
  );
  const [refreshing, setRefreshing] = useState(false);
  const [confirmDeleteVisible, setConfirmDeleteVisible] = useState(false);
  const [insufficientFundsAlert, setInsufficientFundsAlert] = useState<{
    title: string;
    message: string;
  } | null>(null);
  const [receiptPreviewVisible, setReceiptPreviewVisible] = useState(false);
  const [inlineArticleExpanded, setInlineArticleExpanded] = useState(false);
  const [sharing, setSharing] = useState(false);
  const shareCardRef = useRef<View>(null);
  const { height: windowHeight } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const scrollContentRef = useRef<View>(null);
  const heroLabelFieldRef = useRef<View>(null);
  const amountFieldRef = useRef<View>(null);
  const notesFieldRef = useRef<View>(null);
  const inlineArticleFormRef = useRef<View>(null);
  const inlineArticleEditingRef = useRef(false);
  const inlineArticleScrollTargetRef = useRef<InlineArticleScrollTarget>({
    nameTop: 0,
    nameBottom: 0,
    extentBottom: 0,
  });
  const inlineArticleScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inlineArticleScrollRafRef = useRef<number | null>(null);
  const notesFieldActiveRef = useRef(false);
  const [topBarHeight, setTopBarHeight] = useState(0);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const [notesEditingActive, setNotesEditingActive] = useState(false);

  const load = useCallback(async () => {
    if (!transactionId) {
      setTransaction(null);
      setAccounts([]);
      setCategories([]);
      setSavingsGoals([]);
      setPaymentAccountUsageCounts(new Map());
      return;
    }
    const [nextTransaction, nextAccounts, nextBudgetCategories, nextSavingsGoals, nextTransactions] =
      await Promise.all([
        getTransactionById(transactionId),
        getSimulatedAccounts(),
        loadBudgetCategoriesForPicker(),
        getSavingsGoals(),
        getTransactions(),
      ]);
    setTransaction(nextTransaction);
    setAccounts(nextAccounts);
    const pickerCategories = ensureCategoryInPickerList(nextBudgetCategories, nextTransaction
      ? {
          id: nextTransaction.categoryId,
          name: nextTransaction.categoryName ?? '',
          icon: nextTransaction.categoryIcon,
          color: nextTransaction.categoryColor,
        }
      : null);
    // Income / transfer keep system categories available for display & edit.
    const withSystem =
      nextTransaction?.type === 'income'
        ? ensureCategoryInPickerList(pickerCategories, INCOME_CATEGORY)
        : nextTransaction?.type === 'transfer'
          ? ensureCategoryInPickerList(pickerCategories, TRANSFER_CATEGORY)
          : pickerCategories;
    setCategories(withSystem);
    setSavingsGoals(nextSavingsGoals);
    setPaymentAccountUsageCounts(countPaymentAccountUsage(nextTransactions));
  }, [transactionId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => dataEvents.subscribe(load), [load]);

  const isIncome = transaction?.type === 'income';
  const isTransfer = transaction?.type === 'transfer';
  const amountColor = isIncome ? colors.success : isTransfer ? colors.textMuted : colors.text;

  const contactPhotoByKey = useContactPhotoMap();
  const contactPhotoUri = useMemo(
    () => (transaction ? resolveContactPhotoUriForTransaction(transaction, contactPhotoByKey) : null),
    [transaction, contactPhotoByKey],
  );

  const accountOptions = useMemo(
    () => buildPaymentAccountOptions(accounts, paymentAccountUsageCounts),
    [accounts, paymentAccountUsageCounts],
  );
  const categoryOptions = useMemo(() => buildCategoryPickerOptions(categories), [categories]);

  const persistTransactionUpdate = useCallback(
    async (
      updates: Partial<
        Pick<Transaction, 'label' | 'note' | 'amount' | 'date' | 'categoryId' | 'categoryName' | 'categoryIcon' | 'categoryColor'>
      >,
      options?: { previousTx?: Transaction; adjustAccountBalances?: boolean },
    ) => {
      if (!transaction) return;
      const previousTx = options?.previousTx ?? transaction;
      const nextTx: Transaction = { ...transaction, ...updates };
      setTransaction(nextTx);

      try {
        await insertTransaction({
          id: nextTx.id,
          label: nextTx.label,
          amount: nextTx.amount,
          type: nextTx.type,
          date: nextTx.date,
          categoryId: nextTx.categoryId,
          transactionIcon: nextTx.transactionIcon,
          receiptUri: nextTx.receiptUri,
          receiptStatus: nextTx.receiptStatus,
          note: nextTx.note,
          wealthAssetId: nextTx.wealthAssetId,
          savingsGoalId: nextTx.savingsGoalId,
          syncStatus: 'pending',
        });

        if (
          options?.adjustAccountBalances
          && (updates.note !== undefined || updates.amount !== undefined)
        ) {
          const previousDeltas = getTransactionAccountDeltas(previousTx);
          const nextDeltas = getTransactionAccountDeltas(nextTx);
          for (const delta of previousDeltas) {
            await adjustSimulatedAccountBalance(delta.id, -delta.delta, { emit: false });
          }
          for (const delta of nextDeltas) {
            await adjustSimulatedAccountBalance(delta.id, delta.delta, { emit: false });
          }
          dataEvents.emit();
        }

        successHaptic();
      } catch {
        setTransaction(previousTx);
        throw new Error('save failed');
      }
    },
    [transaction],
  );

  const handleSaveAccount = useCallback(
    async (newAccountId: string) => {
      if (!transaction || transaction.type === 'transfer') return;
      const newNote = updateAccountInNote(transaction.note, newAccountId);
      const violation = findInsufficientFundsViolation(
        accounts,
        getTransactionAccountDeltas({ ...transaction, note: newNote }),
        transaction,
      );
      if (violation) {
        setInsufficientFundsAlert(insufficientFundsAlertCopy(violation));
        throw new HandledSaveError();
      }

      await persistTransactionUpdate(
        { note: newNote },
        { previousTx: transaction, adjustAccountBalances: true },
      );
    },
    [accounts, persistTransactionUpdate, transaction],
  );

  const handleSaveCategory = useCallback(
    async (newCategoryId: string) => {
      if (!transaction || transaction.type === 'transfer') return;
      const category = categories.find((item) => item.id === newCategoryId);
      if (!category) throw new Error('category not found');

      const existingArticles = parseItemizedNote(transaction.note);
      const articleUpdates =
        existingArticles.length > 0
          ? {
              note: updateArticlesInNote(
                transaction.note,
                existingArticles.map((article) => ({
                  ...article,
                  categoryId: category.id,
                  categoryName: category.name,
                })),
              ),
            }
          : {};

      await persistTransactionUpdate({
        categoryId: category.id,
        categoryName: category.name,
        categoryIcon: category.icon,
        categoryColor: category.color,
        ...articleUpdates,
      });
    },
    [categories, persistTransactionUpdate, transaction],
  );

  const handleSaveLitres = useCallback(
    async (raw: string) => {
      if (!transaction) return;
      const cleaned = raw.replace(/\s/g, '').replace(',', '.').replace(/[^0-9.]/g, '');
      const value = cleaned ? Number(cleaned) : null;
      if (value != null && (!Number.isFinite(value) || value <= 0 || value > 2000)) {
        Alert.alert('Litres invalides', 'Entre un nombre de litres, par exemple 42,5.');
        throw new HandledSaveError();
      }
      await persistTransactionUpdate({ note: noteWithLitres(transaction.note, value) });
    },
    [persistTransactionUpdate, transaction],
  );

  const handleSavePricePerLitre = useCallback(
    async (raw: string) => {
      if (!transaction) return;
      const cleaned = raw.replace(/\s/g, '').replace(',', '.').replace(/[^0-9.]/g, '');
      if (!cleaned) {
        await persistTransactionUpdate({ note: noteWithLitres(transaction.note, null) });
        return;
      }
      const price = Number(cleaned);
      if (!Number.isFinite(price) || price <= 0 || price > 10 || transaction.amount <= 0) {
        Alert.alert('Prix invalide', 'Entre le prix au litre, par exemple 1,609.');
        throw new HandledSaveError();
      }
      const litres = Math.round((transaction.amount / price) * 100) / 100;
      await persistTransactionUpdate({ note: noteWithLitres(transaction.note, litres) });
    },
    [persistTransactionUpdate, transaction],
  );

  const handleSaveDate = useCallback(
    async (newDayYmd: string) => {
      if (!transaction) return;
      if (newDayYmd === toLocalDateInputValue(transaction.date)) return;
      await persistTransactionUpdate({ date: mergeTransactionDate(transaction.date, newDayYmd) });
    },
    [persistTransactionUpdate, transaction],
  );

  const handleSaveAmount = useCallback(
    async (newAmountStr: string) => {
      if (!transaction) return;
      const parsed = parseFormattedNumber(newAmountStr);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        Alert.alert('Montant invalide', 'Le montant doit être supérieur à 0.');
        throw new HandledSaveError();
      }
      if (parsed === transaction.amount) return;

      const nextTx = { ...transaction, amount: parsed };
      const violation = findInsufficientFundsViolation(
        accounts,
        getTransactionAccountDeltas(nextTx),
        transaction,
      );
      if (violation) {
        setInsufficientFundsAlert(insufficientFundsAlertCopy(violation));
        throw new HandledSaveError();
      }

      await persistTransactionUpdate(
        { amount: parsed },
        { previousTx: transaction, adjustAccountBalances: true },
      );
    },
    [accounts, persistTransactionUpdate, transaction],
  );

  const handleSaveLabel = useCallback(
    async (newLabel: string) => {
      if (!transaction) return;
      const trimmed = newLabel.trim();
      if (!trimmed) {
        Alert.alert('Nom requis', 'Le nom de la transaction ne peut pas être vide.');
        throw new HandledSaveError();
      }
      if (trimmed === transaction.label) return;
      await persistTransactionUpdate({ label: trimmed });
    },
    [persistTransactionUpdate, transaction],
  );

  const NOTES_SCROLL_OFFSET = 120;
  const INLINE_ARTICLE_SCROLL_OFFSET = 24;
  const INLINE_ARTICLE_FORM_PADDING = 96;
  const INLINE_ARTICLE_FORM_TOP_OFFSET = 16;
  const INLINE_ARTICLE_NAME_VIEWPORT_RATIO = 0.24;
  const INLINE_ARTICLE_NAME_MIN_TOP = spacing.lg + INLINE_ARTICLE_FORM_TOP_OFFSET;
  const inlineArticleForcedScrollExtent = Math.round(windowHeight * 0.12);

  const estimateInlineArticleKeyboardInset = useCallback(() => {
    if (keyboardInset > 0) return keyboardInset;
    if (!inlineArticleEditingRef.current) return 0;
    return Math.min(Math.round(windowHeight * 0.38), 360);
  }, [keyboardInset, windowHeight]);

  const scrollFieldIntoView = useCallback((fieldRef: RefObject<View | null>, offset = 48) => {
    const content = scrollContentRef.current;
    const field = fieldRef.current;
    if (!content || !field) return;

    field.measureLayout(
      content,
      (_x, y) => {
        requestAnimationFrame(() => {
          scrollRef.current?.scrollTo({
            y: Math.max(y - offset, 0),
            animated: true,
          });
        });
      },
      () => {},
    );
  }, []);

  const scrollNotesIntoView = useCallback(() => {
    scrollFieldIntoView(notesFieldRef, NOTES_SCROLL_OFFSET);
  }, [scrollFieldIntoView]);

  const cancelPendingInlineArticleScroll = useCallback(() => {
    if (inlineArticleScrollTimerRef.current != null) {
      clearTimeout(inlineArticleScrollTimerRef.current);
      inlineArticleScrollTimerRef.current = null;
    }
    if (inlineArticleScrollRafRef.current != null) {
      cancelAnimationFrame(inlineArticleScrollRafRef.current);
      inlineArticleScrollRafRef.current = null;
    }
  }, []);

  const performInlineArticleScroll = useCallback(() => {
    const content = scrollContentRef.current;
    const field = inlineArticleFormRef.current;
    if (!content || !field) return;

    const { nameTop, nameBottom, extentBottom } = inlineArticleScrollTargetRef.current;
    if (!isInlineArticleScrollTargetReady({ nameTop, nameBottom, extentBottom })) return;

    field.measureLayout(
      content,
      (_x, formY) => {
        const viewportHeight = Math.max(windowHeight - topBarHeight, 1);
        const effectiveKeyboardInset = estimateInlineArticleKeyboardInset();
        const visibleBottom = viewportHeight - effectiveKeyboardInset;

        const nameTopY = formY + nameTop;
        const extentBottomY = formY + (extentBottom > 0 ? extentBottom : nameBottom);

        const desiredNameTop = Math.max(
          INLINE_ARTICLE_NAME_MIN_TOP,
          Math.round(visibleBottom * INLINE_ARTICLE_NAME_VIEWPORT_RATIO),
        );

        let scrollY = Math.max(nameTopY - desiredNameTop, 0);

        if (effectiveKeyboardInset > 0 && extentBottom > 0) {
          const scrollForKeyboard = extentBottomY - visibleBottom + INLINE_ARTICLE_SCROLL_OFFSET;
          if (scrollForKeyboard > 0) {
            scrollY = Math.max(scrollY, scrollForKeyboard);
          }
        }

        const maxScrollBeforeOvershoot = Math.max(nameTopY - INLINE_ARTICLE_NAME_MIN_TOP, 0);
        if (effectiveKeyboardInset <= 0) {
          scrollY = Math.min(scrollY, maxScrollBeforeOvershoot);
        }

        scrollRef.current?.scrollTo({
          y: Math.max(scrollY, 0),
          animated: true,
        });
      },
      () => {},
    );
  }, [
    estimateInlineArticleKeyboardInset,
    topBarHeight,
    windowHeight,
  ]);

  const scheduleInlineArticleScroll = useCallback((delayMs = 100) => {
    cancelPendingInlineArticleScroll();
    inlineArticleScrollTimerRef.current = setTimeout(() => {
      inlineArticleScrollTimerRef.current = null;
      inlineArticleScrollRafRef.current = requestAnimationFrame(() => {
        inlineArticleScrollRafRef.current = requestAnimationFrame(() => {
          inlineArticleScrollRafRef.current = null;
          performInlineArticleScroll();
        });
      });
    }, delayMs);
  }, [cancelPendingInlineArticleScroll, performInlineArticleScroll]);

  const handleInlineArticleScrollTargetChange = useCallback((target: InlineArticleScrollTarget) => {
    if (!isInlineArticleScrollTargetReady(target)) return;
    const prev = inlineArticleScrollTargetRef.current;
    const changed =
      prev.nameTop !== target.nameTop
      || prev.nameBottom !== target.nameBottom
      || prev.extentBottom !== target.extentBottom;
    inlineArticleScrollTargetRef.current = target;
    if (changed) {
      scheduleInlineArticleScroll();
    }
  }, [scheduleInlineArticleScroll]);

  const scrollToInlineArticleOffset = useCallback((localY: number, offset = 16) => {
    const content = scrollContentRef.current;
    const field = inlineArticleFormRef.current;
    if (!content || !field) return;

    field.measureLayout(
      content,
      (_x, formY) => {
        requestAnimationFrame(() => {
          scrollRef.current?.scrollTo({
            y: Math.max(formY + localY - offset, 0),
            animated: true,
          });
        });
      },
      () => {},
    );
  }, []);

  const handleInlineArticleContentLayout = useCallback(() => {
    if (!inlineArticleExpanded) return;
    scheduleInlineArticleScroll();
  }, [inlineArticleExpanded, scheduleInlineArticleScroll]);

  const handleInlineArticleNameFocusChange = useCallback((focused: boolean) => {
    inlineArticleEditingRef.current = focused;
    if (focused) {
      scheduleInlineArticleScroll();
    }
  }, [scheduleInlineArticleScroll]);

  const scheduleNotesScrollIntoView = useCallback(() => {
    scrollNotesIntoView();
    setTimeout(scrollNotesIntoView, 120);
    setTimeout(scrollNotesIntoView, 280);
    setTimeout(scrollNotesIntoView, 450);
  }, [scrollNotesIntoView]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (event) => {
      setKeyboardInset(event.endCoordinates.height);
      if (notesFieldActiveRef.current) {
        scheduleNotesScrollIntoView();
      }
      if (inlineArticleEditingRef.current) {
        scheduleInlineArticleScroll();
      }
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardInset(0);
      notesFieldActiveRef.current = false;
      setNotesEditingActive(false);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [scheduleInlineArticleScroll, scheduleNotesScrollIntoView]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const viewport = window.visualViewport;
    if (!viewport) return;

    const syncWebKeyboardInset = () => {
      if (!inlineArticleExpanded && !notesEditingActive) return;
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      setKeyboardInset((current) => {
        const next = inset > 72 ? Math.round(inset) : 0;
        return current === next ? current : next;
      });
      if (inset > 72 && inlineArticleEditingRef.current) {
        scheduleInlineArticleScroll();
      }
    };

    viewport.addEventListener('resize', syncWebKeyboardInset);
    viewport.addEventListener('scroll', syncWebKeyboardInset);
    return () => {
      viewport.removeEventListener('resize', syncWebKeyboardInset);
      viewport.removeEventListener('scroll', syncWebKeyboardInset);
    };
  }, [inlineArticleExpanded, notesEditingActive, scheduleInlineArticleScroll]);

  useEffect(() => () => cancelPendingInlineArticleScroll(), [cancelPendingInlineArticleScroll]);

  const makeFieldScrollHandlers = useCallback(
    (fieldRef: RefObject<View | null>) => ({
      onEditStart: () => {
        scrollFieldIntoView(fieldRef);
        setTimeout(() => scrollFieldIntoView(fieldRef), 250);
      },
      onFocusEdit: () => scrollFieldIntoView(fieldRef),
    }),
    [scrollFieldIntoView],
  );

  const heroLabelScrollHandlers = useMemo(
    () => makeFieldScrollHandlers(heroLabelFieldRef),
    [makeFieldScrollHandlers],
  );
  const amountScrollHandlers = useMemo(
    () => makeFieldScrollHandlers(amountFieldRef),
    [makeFieldScrollHandlers],
  );
  const notesScrollHandlers = useMemo(
    () => ({
      onEditStart: () => {
        notesFieldActiveRef.current = true;
        setNotesEditingActive(true);
        scheduleNotesScrollIntoView();
      },
      onFocusEdit: () => {
        notesFieldActiveRef.current = true;
        setNotesEditingActive(true);
        scheduleNotesScrollIntoView();
      },
    }),
    [scheduleNotesScrollIntoView],
  );

  const scrollContentContainerStyle = useMemo(() => {
    const basePaddingBottom = insets.bottom + FLOATING_NAV_CONTENT_PADDING;
    const keyboardPaddingBottom =
      keyboardInset > 0 ? Math.max(basePaddingBottom, keyboardInset + spacing.xl) : basePaddingBottom;
    let activePaddingBottom = keyboardPaddingBottom;

    if (notesEditingActive && keyboardInset > 0) {
      activePaddingBottom = Math.max(activePaddingBottom, keyboardInset + spacing.xxl * 2);
    }

    if (inlineArticleExpanded) {
      activePaddingBottom = Math.max(
        activePaddingBottom,
        basePaddingBottom + INLINE_ARTICLE_FORM_PADDING,
        inlineArticleForcedScrollExtent,
      );
    }

    if (inlineArticleExpanded && keyboardInset > 0) {
      activePaddingBottom = Math.max(
        activePaddingBottom,
        keyboardInset + spacing.xl + INLINE_ARTICLE_FORM_PADDING,
      );
    }

    const minHeightFromNotes =
      notesEditingActive && keyboardInset > 0 && topBarHeight > 0
        ? windowHeight - topBarHeight + keyboardInset + NOTES_SCROLL_OFFSET
        : undefined;
    const minHeightFromInlineArticle =
      inlineArticleExpanded && keyboardInset > 0 && topBarHeight > 0
        ? windowHeight - topBarHeight + keyboardInset + spacing.lg
        : undefined;
    const minHeight = Math.max(minHeightFromNotes ?? 0, minHeightFromInlineArticle ?? 0) || undefined;

    return [
      styles.content,
      {
        paddingBottom: activePaddingBottom,
        ...(minHeight != null ? { minHeight } : {}),
      },
    ];
  }, [
    insets.bottom,
    inlineArticleExpanded,
    keyboardInset,
    notesEditingActive,
    topBarHeight,
    windowHeight,
    inlineArticleForcedScrollExtent,
  ]);

  const handleScrollContentSizeChange = useCallback(() => {
    if (!inlineArticleExpanded) return;
    scheduleInlineArticleScroll();
  }, [inlineArticleExpanded, scheduleInlineArticleScroll]);

  const fieldEditors = useMemo<TransactionFieldEditors | undefined>(() => {
    if (!transaction || transaction.type === 'transfer') return undefined;
    const accountId = parseAccountIdFromNote(transaction.note);
    const accountLabel = accountId
      ? resolveAccountIdLabel(accountId, accounts)
      : accountOptions[0]?.label ?? EMPTY_DETAIL_VALUE;
    const categoryLabel = transaction.categoryName?.trim() || EMPTY_DETAIL_VALUE;
    const resolvedCategoryOptions =
      categoryOptions.length > 0
        ? categoryOptions
        : transaction.categoryId && transaction.categoryName
          ? [{ id: transaction.categoryId, label: transaction.categoryName }]
          : [];
    return {
      accountId,
      accountLabel,
      accountOptions: accountOptions.map((option) => ({
        id: option.id,
        label: option.label,
        description: option.description,
        fieldLabel: option.fieldLabel,
        icon: option.icon,
      })),
      categoryId: transaction.categoryId?.trim() || '',
      categoryLabel,
      categoryOptions: resolvedCategoryOptions,
      onSaveAccount: handleSaveAccount,
      onSaveCategory: handleSaveCategory,
    };
  }, [
    accountOptions,
    accounts,
    categoryOptions,
    handleSaveAccount,
    handleSaveCategory,
    transaction,
  ]);

  const amountEditor = useMemo<AmountFieldEditor | undefined>(() => {
    if (!transaction) return undefined;
    return {
      amountValue: String(transaction.amount),
      onSaveAmount: handleSaveAmount,
      fieldRef: amountFieldRef,
      onEditStart: amountScrollHandlers.onEditStart,
      onFocusEdit: amountScrollHandlers.onFocusEdit,
    };
  }, [amountScrollHandlers.onEditStart, amountScrollHandlers.onFocusEdit, handleSaveAmount, transaction]);

  const dateEditor = useMemo<DateFieldEditor | undefined>(() => {
    if (!transaction) return undefined;
    return {
      dateValue: transaction.date,
      onSaveDate: handleSaveDate,
      onOpenTime: () => setTimePickerOpen(true),
      onSaveLitres: handleSaveLitres,
      onSavePricePerLitre: handleSavePricePerLitre,
      textColor: colors.text,
    };
  }, [colors.text, handleSaveDate, handleSaveLitres, handleSavePricePerLitre, transaction]);

  const handleSaveTime = useCallback(
    async (hour: number, minute: number) => {
      if (!transaction) return;
      const next = new Date(transaction.date);
      if (Number.isNaN(next.getTime())) return;
      if (next.getHours() === hour && next.getMinutes() === minute) return;
      next.setHours(hour, minute, 0, 0);
      await persistTransactionUpdate({ date: next.toISOString() });
    },
    [persistTransactionUpdate, transaction],
  );

  const articles = useMemo(
    () => (transaction ? parseItemizedNote(transaction.note) : []),
    [transaction],
  );

  const detailSections = useMemo(
    () =>
      transaction
        ? buildTransactionDetailSections(
            transaction,
            accounts,
            savingsGoals,
            amountColor,
            fieldEditors,
            amountEditor,
            dateEditor,
            articles,
            categories,
          )
        : [],
    [transaction, accounts, savingsGoals, amountColor, fieldEditors, amountEditor, dateEditor, articles, categories],
  );

  const compactCategoryToNotesGap = useMemo(() => {
    if (!transaction || transaction.type === 'transfer') return false;
    const derivedCategories = deriveUniqueCategoriesFromArticles(articles);
    return articles.length > 0 && derivedCategories.length === 1;
  }, [transaction, articles]);

  const insight = useMemo(
    () => (transaction ? getTransactionInsight(transaction, parseItemizedNote(transaction.note)) : null),
    [transaction],
  );

  const navigateToEdit = () => {
    if (!transaction) return;
    tapHaptic();
    router.push({
      pathname: '/add-transaction',
      params: {
        editId: transaction.id,
        mode: 'edit',
        type: transaction.type,
      },
    });
  };

  const handleScanReceipt = useCallback(
    (source: 'gallery' | 'camera') => {
      if (!transaction || transaction.type !== 'expense') return;
      tapHaptic();
      router.push({
        pathname: '/scan',
        params: {
          editId: transaction.id,
          merchant: transaction.label,
          amount: String(transaction.amount),
          source,
        },
      });
    },
    [router, transaction],
  );

  const persistNoteUpdate = useCallback(
    async (newNote: string) => {
      if (!transaction) return;
      await insertTransaction({
        id: transaction.id,
        label: transaction.label,
        amount: transaction.amount,
        type: transaction.type,
        date: transaction.date,
        categoryId: transaction.categoryId,
        transactionIcon: transaction.transactionIcon,
        receiptUri: transaction.receiptUri,
        receiptStatus: transaction.receiptStatus,
        note: newNote,
        wealthAssetId: transaction.wealthAssetId,
        savingsGoalId: transaction.savingsGoalId,
        syncStatus: 'pending',
      });
      successHaptic();
      await load();
    },
    [load, transaction],
  );

  const handleAddArticle = useCallback(
    async (name: string, price: string, categoryId: string | null, categoryName: string | null) => {
      if (!transaction) return;
      const priceValue = parseFormattedNumber(price);
      if (!Number.isFinite(priceValue) || priceValue <= 0) return;
      const existing = parseItemizedNote(transaction.note);
      const remaining = getRemainingArticleBudget(transaction.amount, existing);
      if (!isArticlePriceWithinBudget(priceValue, remaining)) return;
      const updated: ItemizedNote[] = [
        ...existing,
        {
          name,
          price: priceValue,
          categoryId,
          categoryName,
        },
      ];
      const newNote = updateArticlesInNote(transaction.note, updated);
      await persistNoteUpdate(newNote);
    },
    [persistNoteUpdate, transaction],
  );

  const handleRemoveArticle = useCallback(
    async (index: number) => {
      if (!transaction) return;
      tapHaptic();
      const existing = parseItemizedNote(transaction.note);
      const updated = existing.filter((_, i) => i !== index);
      const newNote = updateArticlesInNote(transaction.note, updated);
      await persistNoteUpdate(newNote);
    },
    [persistNoteUpdate, transaction],
  );

  const handleSaveNote = useCallback(
    async (newVisibleText: string) => {
      if (!transaction) return;
      const newNote = buildNoteWithUpdatedVisibleText(transaction.note, newVisibleText);
      await persistNoteUpdate(newNote);
    },
    [persistNoteUpdate, transaction],
  );

  const handleShareTransaction = useCallback(async () => {
    if (!transaction || sharing) return;
    tapHaptic();
    setSharing(true);
    try {
      const uri = await captureRef(shareCardRef, {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
      });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, {
          mimeType: 'image/png',
          dialogTitle: 'Partager la transaction',
          UTI: 'public.png',
        });
      } else {
        await Share.share({
          message: `${transaction.label} — ${formatDisplayMoneyAbsolute(transaction.amount)} — ${formatTransactionDate(transaction.date)}`,
        });
      }
    } catch {
      Alert.alert('Erreur', 'Impossible de partager la transaction.');
    } finally {
      setSharing(false);
    }
  }, [transaction, sharing]);

  const confirmDelete = () => {
    tapHaptic();
    setConfirmDeleteVisible(true);
  };

  return (
    <PageTransition>
      <View style={[styles.screen, { backgroundColor: 'transparent' }]}>
        <View
          style={[styles.topBar, { paddingTop: insets.top + SCREEN_TOP_GUTTER + spacing.lg + spacing.md }]}
          onLayout={(event) => {
            const nextHeight = event.nativeEvent.layout.height;
            setTopBarHeight((current) => (current === nextHeight ? current : nextHeight));
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retour"
            hitSlop={12}
            style={({ pressed }) => [
              styles.backButton,
              { backgroundColor: colors.containerBackground, borderColor: colors.containerBorder },
              pressed && styles.pressed,
            ]}
            onPress={() => router.back()}
          >
            <AppIcon family="ionicons" name="chevron-back" size={22} color={colors.text} />
          </Pressable>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            Détail de transaction
          </Text>
          {transaction ? (
            <OverflowMenuButton
              accessibilityLabel="Options de la transaction"
              items={[
                {
                  key: 'share',
                  label: sharing ? 'Partager…' : 'Partager la transaction',
                  icon: 'share-outline',
                  onPress: () => void handleShareTransaction(),
                },
                {
                  key: 'edit',
                  label: 'Modifier',
                  onPress: navigateToEdit,
                },
                {
                  key: 'delete',
                  label: 'Supprimer',
                  icon: 'trash-outline',
                  destructive: true,
                  onPress: confirmDelete,
                },
              ]}
            />
          ) : (
            <View style={styles.topBarSpacer} />
          )}
        </View>

        <KeyboardAvoidingView
          style={[styles.keyboardAvoid, { backgroundColor: colors.background }]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={Platform.OS === 'ios' ? topBarHeight : 0}
        >
          {transaction ? (
            <TimePickerSheet
              visible={timePickerOpen}
              hour={new Date(transaction.date).getHours() || 0}
              minute={new Date(transaction.date).getMinutes() || 0}
              onClose={() => setTimePickerOpen(false)}
              onSave={handleSaveTime}
            />
          ) : null}
          <MerchantEditModal
            visible={Boolean(logoEditTarget)}
            merchant={logoEditTarget}
            showDelete={false}
            transactionMerchantNames={transaction ? [transaction.label] : []}
            onClose={() => setLogoEditTarget(null)}
            onSaved={async () => {
              await refreshMerchantOverride();
              await load();
            }}
          />
          <ScrollView
            ref={scrollRef}
            style={[styles.scroll, { backgroundColor: colors.background }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            contentContainerStyle={scrollContentContainerStyle}
            onContentSizeChange={handleScrollContentSizeChange}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={async () => {
                  setRefreshing(true);
                  await load();
                  setRefreshing(false);
                }}
                tintColor={colors.primary}
              />
            }
          >
            <View ref={scrollContentRef} collapsable={false}>
              {transaction ? (
                <View style={styles.scrollContent}>
                  <View style={[accountDetailHeroBlockStyle(), { gap: spacing.lg }]}>
                    <View style={styles.heroIdentityRow}>
                      <Pressable
                        onPress={() => void openLogoEditor()}
                        disabled={isTransfer}
                        accessibilityRole="button"
                        accessibilityLabel="Changer le logo"
                        hitSlop={6}
                      >
                        <TransactionAvatar transaction={transaction} contactPhotoUri={contactPhotoUri} merchantOverride={merchantOverride} size={isTransfer ? 46 : 56} />
                      </Pressable>
                      <View style={styles.heroIdentityCopy}>
                        <EditableField
                          type="text"
                          value={transaction.label}
                          onSave={handleSaveLabel}
                          accessibilityLabel="Modifier le nom de la transaction"
                          textStyle={styles.heroLabel}
                          containerStyle={styles.heroLabelField}
                          placeholder="Nom de transaction"
                          fieldRef={heroLabelFieldRef}
                          onEditStart={heroLabelScrollHandlers.onEditStart}
                          onFocusEdit={heroLabelScrollHandlers.onFocusEdit}
                        />
                      </View>
                    </View>

                    <TransactionAmountLabel
                      amount={formatDisplayMoneyAbsolute(transaction.amount)}
                      direction={transactionAmountDirectionFromType(transaction.type)}
                      color={amountColor}
                      textStyle={styles.heroAmount}
                      iconSize={16}
                      containerStyle={styles.heroAmountContainer}
                      showDirectionIcon={!isTransfer}
                    />
                  </View>

                  {insight ? (
                    // Folded card right above the details; the arrow opens it.
                    <TransactionInsightCard insight={insight} />
                  ) : null}

                  <TransactionDetailCard
                    sections={detailSections}
                    noteText={parseVisibleNoteText(transaction.note)}
                    colors={colors}
                    onSaveNote={handleSaveNote}
                    notesFieldRef={notesFieldRef}
                    onNotesEditStart={notesScrollHandlers.onEditStart}
                    onNotesFocusEdit={notesScrollHandlers.onFocusEdit}
                    compactCategoryToNotesGap={compactCategoryToNotesGap}
                  />

                  {transaction.type === 'expense' ? (
                    <TransactionReceiptCard
                      transaction={transaction}
                      colors={colors}
                      articles={articles}
                      inlineArticleExpanded={inlineArticleExpanded}
                      inlineArticleFormRef={inlineArticleFormRef}
                      onInlineArticleScrollTargetChange={handleInlineArticleScrollTargetChange}
                      onInlineArticleScrollToOffset={scrollToInlineArticleOffset}
                      onInlineArticleNameFocusChange={handleInlineArticleNameFocusChange}
                      onInlineArticleContentLayout={handleInlineArticleContentLayout}
                      onOpenInlineArticle={() => {
                        tapHaptic();
                        setInlineArticleExpanded(true);
                        scheduleInlineArticleScroll(120);
                      }}
                      onCloseInlineArticle={() => {
                        setInlineArticleExpanded(false);
                        inlineArticleEditingRef.current = false;
                        inlineArticleScrollTargetRef.current = {
                          nameTop: 0,
                          nameBottom: 0,
                          extentBottom: 0,
                        };
                      }}
                      onInlineArticleAdd={(name, price, categoryId, categoryName) =>
                        void handleAddArticle(name, price, categoryId, categoryName)
                      }
                      onRemoveArticle={(index) => void handleRemoveArticle(index)}
                      onScanArticles={handleScanReceipt}
                      onViewReceipt={() => {
                        if (!isPreviewableReceipt(transaction.receiptUri)) return;
                        tapHaptic();
                        setReceiptPreviewVisible(true);
                      }}
                    />
                  ) : null}
                </View>
              ) : (
                <Text style={[styles.empty, { color: colors.textMuted }]}>
                  {transactionId ? 'Transaction introuvable.' : 'Aucune transaction sélectionnée.'}
                </Text>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>

        <ConfirmDeleteModal
          visible={confirmDeleteVisible}
          title="Supprimer cette transaction ?"
          message={transaction ? `Supprimer « ${transaction.label} » ? Cette action est irréversible.` : undefined}
          onConfirm={async () => {
            if (!transaction) return;
            setConfirmDeleteVisible(false);
            await deleteTransactionById(transaction.id);
            successHaptic();
            router.back();
          }}
          onCancel={() => setConfirmDeleteVisible(false)}
        />

        <ThemedConfirmModal
          visible={insufficientFundsAlert !== null}
          title={insufficientFundsAlert?.title ?? ''}
          message={insufficientFundsAlert?.message ?? ''}
          confirmLabel="Compris"
          variant="warning"
          onConfirm={() => setInsufficientFundsAlert(null)}
        />

        {transaction && isPreviewableReceipt(transaction.receiptUri) ? (
          <ReceiptPreviewModal
            visible={receiptPreviewVisible}
            receiptUri={transaction.receiptUri ?? ''}
            onClose={() => setReceiptPreviewVisible(false)}
          />
        ) : null}

        {/* Off-screen share card — captured by react-native-view-shot */}
        {transaction ? (
          <View style={styles.shareCardOffscreen} pointerEvents="none">
            <TransactionShareCard
              transaction={transaction}
              noteText={parseVisibleNoteText(transaction.note)}
              accounts={accounts}
              savingsGoals={savingsGoals}
              insight={insight}
              articles={parseItemizedNote(transaction.note)}
              contactPhotoUri={contactPhotoUri}
              innerRef={shareCardRef}
            />
          </View>
        ) : null}
      </View>
    </PageTransition>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  keyboardAvoid: { flex: 1 },
  scroll: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    textAlign: 'center',
    marginHorizontal: spacing.sm,
    ...jakartaExtraBoldText,
    fontSize: typography.body,
    letterSpacing: -0.2,
  },
  heroIdentityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  heroIdentityCopy: {
    ...(Platform.OS === 'web' ? { flex: 1, minWidth: 0 } : nativeTextColumnFlex),
    gap: 4,
  },
  heroLabel: {
    ...jakartaExtraBoldText,
    fontSize: typography.dashboardGreeting,
    letterSpacing: -0.4,
  },
  heroLabelField: Platform.OS === 'web' ? { flex: 1, minWidth: 0 } : nativeTextColumnFlex,
  topBarSpacer: { width: 38 },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  scrollContent: {
    gap: spacing.xl,
  },
  heroAmountContainer: {
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  heroAmount: {
    ...transactionDetailHeroAmountTypography(),
  },
  empty: {
    fontSize: typography.caption,
    lineHeight: 20,
    textAlign: 'center',
    paddingVertical: spacing.lg,
  },
  notesSection: {
    marginTop: detailSubSectionsGap,
  },
  notesSectionCompact: {
    marginTop: 0,
  },
  noteEditableField: {
    width: '100%',
  },
  notesBlock: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.md,
  },
  receiptTearLine: {
    borderTopWidth: 1,
    borderStyle: 'dashed' as const,
  },
  noteBody: {
    ...typographyKit.body,
  },
  // Empty note: quiet, row-sized hint instead of a big grey headline.
  notePlaceholder: {
    ...jakartaMediumText,
    fontSize: 15,
    lineHeight: 21,
  },
  rowHit: {
    alignSelf: 'stretch' as const,
    width: '100%',
  },
  receiptAttachmentRow: {
    flexDirection: 'row' as const,
    flexWrap: 'nowrap' as const,
    alignItems: 'center' as const,
    width: '100%',
    gap: spacing.md,
  },
  receiptThumbnail: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
  },
  receiptThumbnailFallback: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  receiptStatusCopy: {
    ...(Platform.OS === 'web' ? { flex: 1, minWidth: 0 } : nativeTextColumnFlex),
    gap: 2,
  },
  receiptScanBlock: {
    gap: spacing.xs,
  },
  receiptScanButton: {
    flexDirection: 'row' as const,
    flexWrap: 'nowrap' as const,
    alignItems: 'center' as const,
    width: '100%',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  receiptScanCopy: {
    ...(Platform.OS === 'web' ? { flex: 1, minWidth: 0 } : nativeTextColumnFlex),
    gap: 1,
  },
  receiptScanLabel: {
    letterSpacing: 0.1,
  },
  receiptScanHint: {
    letterSpacing: 0.15,
  },
  receiptScanSourceRow: {
    flexDirection: 'row' as const,
    gap: spacing.sm,
  },
  receiptScanSourceOption: {
    ...(Platform.OS === 'web' ? { flex: 1 } : nativeTextColumnFlex),
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    minHeight: 42,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  receiptScanSourceInner: {
    flexDirection: 'row' as const,
    flexWrap: 'nowrap' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: spacing.xs,
  },
  receiptScanSourceLabel: {
    letterSpacing: 0.15,
  },
  receiptPreviewBackdrop: {
    flex: 1,
    paddingHorizontal: spacing.lg,
  },
  receiptPreviewHeader: {
    alignItems: 'flex-end',
    marginBottom: spacing.sm,
    zIndex: 10,
  },
  receiptPreviewCloseButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  receiptPreviewImageWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  receiptFabRow: {
    position: 'absolute',
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pressed: { opacity: 0.78 },

  categoryChipsWrap: {
    minWidth: 0,
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    justifyContent: 'flex-end' as const,
    gap: 6,
  },
  categoryChipsWrapMulti: Platform.OS === 'web' ? { flex: 1 } : nativeTextColumnFlex,
  categoryChipsWrapSingle: {
    flexWrap: 'nowrap' as const,
    alignSelf: 'flex-end' as const,
  },
  categoryChip: {
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 4,
    maxWidth: '100%',
  },
  categoryChipText: {
    fontSize: typography.caption,
    letterSpacing: 0.1,
  },
  categoryRowValueWrap: {
    ...(Platform.OS === 'web' ? { flex: 1, minWidth: 0 } : nativeTextColumnFlex),
    alignSelf: 'stretch' as const,
  },
  categoryChipsPressable: {
    alignSelf: 'stretch' as const,
  },
  hiddenCategoryPicker: {
    position: 'absolute' as const,
    width: 1,
    height: 1,
    opacity: 0,
    overflow: 'hidden' as const,
  },

  receiptStatusLabel: {
    lineHeight: 18,
  },
  receiptStatusHint: {
    lineHeight: 15,
  },

  // ── AddArticleSheet ────────────────────────────────────────────────────────
  articleSheet: {
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
    maxHeight: '88%',
  },
  articleSheetHandle: {
    width: 38,
    height: 4,
    borderRadius: radius.pill,
    alignSelf: 'center' as const,
    marginBottom: spacing.sm,
  },
  articleSheetHeader: {
    gap: spacing.xs,
  },
  articleSheetFixedTop: {
    gap: spacing.md,
  },
  articleSheetScroll: {
    flexShrink: 1,
    flexGrow: 0,
  },
  articleSheetScrollContent: {
    gap: spacing.md,
    paddingBottom: spacing.xs,
  },
  articleFieldGroup: {
    gap: spacing.xs,
  },
  articleSuggestionsGroup: {
    gap: spacing.xs,
  },
  articleInputShell: {
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 48,
    justifyContent: 'center' as const,
  },
  articleNameInput: {
    ...typographyKit.bodyMedium,
    paddingVertical: spacing.sm,
    backgroundColor: 'transparent',
  },
  articleChipsContent: {
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  articleCategoryShell: {
    borderRadius: radius.md,
    overflow: 'hidden' as const,
  },
  articleCategoryContent: {
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  articleCategoryChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    borderRadius: radius.pill,
    paddingVertical: spacing.sm,
  },
  articleCategoryChipText: {
    ...jakartaBoldText,
    fontSize: typography.micro,
    letterSpacing: 0.1,
  },
  articlePriceShell: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 56,
  },
  articleCurrencySymbol: {
    fontSize: 24,
    letterSpacing: -0.5,
  },
  articlePriceInput: {
    flex: 1,
    fontSize: 32,
    letterSpacing: -1,
    paddingVertical: spacing.sm,
    minHeight: 48,
  },
  articlePressed: {
    opacity: 0.75,
  },
  articleSheetActions: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  articleCancelButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  articleCancelButtonText: {
    ...typographyKit.metaMedium,
  },
  articleSaveButton: {
    flex: 1.35,
    minHeight: 48,
    borderRadius: radius.lg,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  articleSaveButtonText: {
    ...typographyKit.caption,
    color: '#000000',
    letterSpacing: 0.1,
  },
  articleSaveButtonDisabled: {
    opacity: 0.35,
  },

  // Off-screen capture container for the share card
  shareCardOffscreen: {
    position: 'absolute' as const,
    left: -9999,
    top: 0,
  },
});

const shareCardStyles = StyleSheet.create({
  root: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
    gap: spacing.xl,
  },
  heroBlock: {
    gap: spacing.lg,
  },
  heroIdentityRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.md,
  },
  heroLabel: {
    ...jakartaExtraBoldText,
    ...(Platform.OS === 'web' ? { flex: 1, minWidth: 0 } : nativeTextColumnFlex),
    fontSize: typography.dashboardGreeting,
    letterSpacing: -0.4,
    lineHeight: 28,
  },
  heroAmount: {
    ...transactionDetailHeroAmountTypography(),
    alignSelf: 'stretch' as const,
    textAlign: 'center' as const,
  },
  surfaceCard: {
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    gap: spacing.sm,
  },
  insightHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
  },
  insightIconWell: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  insightEyebrow: Platform.OS === 'web' ? { flex: 1, minWidth: 0 } : nativeTextColumnFlex,
  insightText: {
    ...jakartaMediumText,
    ...typographyKit.metaMedium,
    lineHeight: typography.meta + 6,
    marginTop: spacing.xs,
  },
  shareNotesSection: {
    marginTop: detailSubSectionsGap,
  },
  shareNotesBlock: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.md,
  },
  shareNoteBody: {
    lineHeight: 21,
  },
  articlesHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.xs,
  },
  articlesTearLine: {
    borderTopWidth: 1,
    borderStyle: 'dashed' as const,
  },
  shareArticleRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingVertical: 9,
    gap: spacing.sm,
  },
  shareArticleCopy: {
    ...(Platform.OS === 'web' ? { flex: 1, minWidth: 0 } : nativeTextColumnFlex),
    gap: 2,
  },
  shareArticleName: {
    fontSize: 13,
    letterSpacing: 0.3,
    lineHeight: 18,
  },
  shareArticleCategory: {
    fontSize: 10,
    letterSpacing: 0.4,
    lineHeight: 14,
  },
  shareArticlePrice: {
    fontSize: 13,
    letterSpacing: 0.3,
    flexShrink: 0,
  },
  shareArticleTotalRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingTop: spacing.sm,
    marginTop: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  shareArticleTotalLabel: {
    fontSize: 10,
    textTransform: 'uppercase' as const,
    letterSpacing: 1.2,
  },
  shareArticleTotalValue: {
    fontSize: 13,
    letterSpacing: 0.4,
  },
  shareArticlesEmpty: {
    fontSize: 12,
    textAlign: 'center' as const,
    paddingVertical: spacing.md,
    letterSpacing: 0.4,
  },
  shareReceiptRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.md,
  },
  shareReceiptThumbnail: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
  },
  shareReceiptThumbnailFallback: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  shareReceiptCopy: Platform.OS === 'web' ? { flex: 1, minWidth: 0 } : nativeTextColumnFlex,
  shareReceiptLabel: {
    fontSize: 13,
    letterSpacing: 0.3,
    lineHeight: 18,
  },
  footer: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: spacing.xs,
    paddingTop: spacing.xs,
  },
  footerText: {
    fontFamily: 'PlusJakartaSans_500Medium',
    fontWeight: 'normal' as const,
    fontSize: 11,
    letterSpacing: 0.3,
  },
});
