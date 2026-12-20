/**
 * Create a loan or an obligation in two steps: first « Quel type ? », then the form for that type
 * (a mortgage asks for amortization, a line of credit for its limit, a debt to a relative for the
 * person, child support only for the payment). Duration comes from the balance and the payment.
 */
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconWell, withAlpha } from '@/components/kit';
import type { Ionicons } from '@expo/vector-icons';

type IoniconName = keyof typeof Ionicons.glyphMap;
import { DraggableSheetScrollView, DraggableSheetSurface } from '@/components/DraggableSheetSurface';
import { NumericAmountInput } from '@/components/NumericAmountInput';
import { PrimarySaveButton } from '@/components/PrimarySaveButton';
import { jakartaMediumText, jakartaSemiboldText, radius, spacing } from '@/constants/theme';
import { upsertLoan } from '@/lib/db';
import { RemoteLogoImage } from '@/components/IconFrame';
import {
  BANK_INSTITUTIONS,
  faviconUrlsForDomain,
  normalizeInstitutionKey,
  type BankInstitution,
} from '@/lib/bankInstitutions';
import { dataEvents } from '@/lib/events';
import { parseFormattedNumber } from '@/lib/formatNumber';
import { successHaptic, tapHaptic } from '@/lib/haptics';
import { defaultLoanIcon } from '@/lib/loanIcons';
import {
  FORM_SHEET_CONTENT_PADDING_TOP,
  FormSheetChromeHeader,
  FormSheetModalBody,
  formSheetScrollContentStyle,
  formSheetScrollPaddingBottom,
  formSheetScrollViewStyle,
  useFormSheetHeight,
  useFormSheetKeyboardInset,
} from '@/lib/sheet/formSheetScroll';
import { useAppTheme } from '@/lib/themeContext';
import type { Loan, LoanPaymentFrequency, LoanType, SimulatedAccount } from '@/types';
import { MinimalDatePicker } from '@/components/MinimalDatePicker';
import { AppIcon } from '@/components/icons/AppIcon';
import { accountPickerRowPresentation } from '@/lib/accountBalancePresentation';
import { AccountPickerMark } from '@/components/wallet/AccountCardPrototypes';
import { EditableField } from '@/components/EditableField';
import type { SettingsPickerOption } from '@/components/SettingsPickerSheet';
import { getPaymentsPerYear } from '@/lib/mortgageAmortization';

type TypeSpec = {
  id: LoanType;
  label: string;
  /** Tile label. */
  short: string;
  hint: string;
  icon: IoniconName;
  /** Sheet title once the type is chosen. */
  title: string;
  nameLabel: string;
  namePlaceholder: string;
  principalLabel?: string;
  balanceLabel?: string;
  lender?: boolean;
  rate?: boolean;
  amortization?: boolean;
  /** Payment required (child support has nothing else). */
  paymentRequired?: boolean;
};

export const LOAN_TYPES: TypeSpec[] = [
  {
    id: 'personal_loan',
    short: 'Prêt',
    label: 'Prêt',
    hint: 'Auto, études, rénovation…',
    icon: 'cash-outline',
    title: 'Nouveau prêt',
    nameLabel: 'Nom',
    namePlaceholder: 'Ex. : Auto',
    principalLabel: 'Montant emprunté',
    balanceLabel: 'Solde restant',
    lender: true,
    rate: true,
  },
  {
    id: 'mortgage',
    short: 'Hypothèque',
    label: 'Hypothèque',
    hint: 'Maison, condo, chalet',
    icon: 'home-outline',
    title: 'Nouvelle hypothèque',
    nameLabel: 'Nom',
    namePlaceholder: 'Ex. : Maison',
    principalLabel: 'Montant de l’hypothèque',
    balanceLabel: 'Solde restant',
    lender: true,
    rate: true,
    amortization: true,
  },
  {
    id: 'line_of_credit',
    short: 'Marge',
    label: 'Marge de crédit',
    hint: 'Une limite, tu rembourses ce que tu utilises',
    icon: 'card-outline',
    title: 'Nouvelle marge de crédit',
    nameLabel: 'Nom',
    namePlaceholder: 'Ex. : Marge Desjardins',
    principalLabel: 'Limite',
    balanceLabel: 'Solde utilisé',
    lender: true,
    rate: true,
  },
  {
    id: 'friend_debt',
    short: 'Proches',
    label: 'Entre proches',
    hint: 'De l’argent qu’un proche t’a prêté',
    icon: 'people-outline',
    title: 'Dette entre proches',
    nameLabel: 'À qui tu dois',
    namePlaceholder: 'Ex. : Maman',
    principalLabel: 'Montant emprunté',
    balanceLabel: 'Reste à rembourser',
  },
  {
    id: 'child_support',
    short: 'Pension',
    label: 'Pension alimentaire',
    hint: 'Une obligation chaque mois',
    icon: 'heart-outline',
    title: 'Pension alimentaire',
    nameLabel: 'Nom',
    namePlaceholder: 'Ex. : Pension des enfants',
    paymentRequired: true,
  },
];

const LENDER_POOL = BANK_INSTITUTIONS.filter((entry) => entry.kind !== 'card_network');
const MAX_LENDER_SUGGESTIONS = 6;

/** Banks that match what is typed (the Québec / Canada ones first, as in the catalog). Empty: the usual ones. */
function lenderSuggestions(text: string): BankInstitution[] {
  const query = normalizeInstitutionKey(text);
  if (!query) return LENDER_POOL.slice(0, MAX_LENDER_SUGGESTIONS);
  if (LENDER_POOL.some((entry) => normalizeInstitutionKey(entry.displayName) === query)) return [];
  return LENDER_POOL.filter(
    (entry) =>
      normalizeInstitutionKey(entry.displayName).includes(query) ||
      entry.aliases.some((alias) => normalizeInstitutionKey(alias).startsWith(query)),
  ).slice(0, MAX_LENDER_SUGGESTIONS);
}

/** Small bank mark: bundled asset, else the favicon chain, else the initial. */
function LenderLogo({ institution, size, textColor }: { institution: BankInstitution; size: number; textColor: string }) {
  const [attempt, setAttempt] = useState(0);
  const urls = faviconUrlsForDomain(institution.domain);
  const uri = urls[attempt];
  if (institution.localAsset == null && !uri) {
    return (
      <Text style={[styles.lenderInitial, { color: textColor, width: size, lineHeight: size }]}>
        {institution.displayName.charAt(0)}
      </Text>
    );
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size / 4, overflow: 'hidden' }}>
      <RemoteLogoImage
        asset={institution.localAsset ?? null}
        uri={uri}
        size={size}
        fullSize
        onError={() => setAttempt((value) => value + 1)}
      />
    </View>
  );
}

const FREQUENCY_CHOICES: { id: LoanPaymentFrequency; short: string; paymentLabel: string }[] = [
  { id: 'weekly', short: 'Sem.', paymentLabel: 'Paiement hebdo' },
  { id: 'biweekly', short: '2 sem.', paymentLabel: 'Paiement aux 2 sem.' },
  { id: 'monthly', short: 'Mois', paymentLabel: 'Paiement mensuel' },
];

const SHORT_MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** « 31 déc. », with the year only when it is not this year (« 20 janv. 2027 »): fits the row. */
function shortDateLabel(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  if (!year || !month || !day) return dateKey;
  const label = `${day} ${SHORT_MONTHS[month - 1]}`;
  return year === new Date().getFullYear() ? label : `${label} ${year}`;
}

function defaultPaymentAccountId(accounts: readonly SimulatedAccount[]): string {
  const visible = accounts.filter((account) => !account.hidden);
  return visible.find((account) => account.kind === 'checking')?.id ?? visible[0]?.id ?? accounts[0]?.id ?? '';
}

/** Lets the Modal's slide-in finish; Android ignores a focus request made before that. */
const FOCUS_DELAY_MS = 320;
const DEFAULT_DURATION_MONTHS = 60;

function amountFrom(text: string): number {
  const parsed = parseFormattedNumber(text || '0');
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function monthsBetween(fromKey: string, toKey: string): number {
  const [fy, fm, fd] = fromKey.split('-').map(Number);
  const [ty, tm, td] = toKey.split('-').map(Number);
  if (!fy || !ty) return 0;
  return (ty - fy) * 12 + ((tm ?? 1) - (fm ?? 1)) - ((td ?? 1) < (fd ?? 1) ? 1 : 0);
}

function dateKeyPlusMonths(from: Date, months: number): string {
  const next = new Date(from);
  next.setMonth(next.getMonth() + months);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
}

export function LoanFormSheet({
  visible,
  accounts,
  onClose,
  initialType = null,
}: {
  visible: boolean;
  accounts: readonly SimulatedAccount[];
  onClose: () => void;
  /** Type already chosen on the page (inline + picker): the form opens straight on it, no type grid. */
  initialType?: LoanType | null;
}) {
  const { colors, isLight } = useAppTheme();
  const insets = useSafeAreaInsets();
  const sheetHeight = useFormSheetHeight(0.92);
  const keyboardInset = useFormSheetKeyboardInset();
  const nameInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const principalInputRef = useRef<ComponentRef<typeof NumericAmountInput>>(null);
  const [lenderFocused, setLenderFocused] = useState(false);
  /** The field blurs as soon as a chip is touched: keep the chips a moment so the tap lands. */
  const lenderBlurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (lenderBlurTimerRef.current) clearTimeout(lenderBlurTimerRef.current);
    },
    [],
  );
  // RN 0.88 types the forwarded TextInput without focus(); the instance has it.
  const focusPrincipal = () => (principalInputRef.current as unknown as { focus?: () => void } | null)?.focus?.();
  // null = step 1, « Quel type ? ».
  const [type, setType] = useState<LoanType | null>(null);
  const [name, setName] = useState('');
  const [lender, setLender] = useState('');
  const [amortization, setAmortization] = useState('');
  const [principal, setPrincipal] = useState('');
  const [balance, setBalance] = useState('');
  const [payment, setPayment] = useState('');
  const [rate, setRate] = useState('');
  const [frequency, setFrequency] = useState<LoanPaymentFrequency>('monthly');
  const [nextDate, setNextDate] = useState('');
  const [accountId, setAccountId] = useState('');
  const [startDate, setStartDate] = useState('');
  /** Empty = worked out from the balance and the payment (or the amortization). */
  const [endDate, setEndDate] = useState('');
  /** Which date the calendar is editing. */
  const [dateTarget, setDateTarget] = useState<'start' | 'end' | 'next' | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName('');
    setType(initialType);
    setLender('');
    setAmortization('');
    setPrincipal('');
    setBalance('');
    setPayment('');
    setRate('');
    setFrequency('monthly');
    setNextDate(dateKeyPlusMonths(new Date(), 1));
    setAccountId(defaultPaymentAccountId(accounts));
    setStartDate(dateKeyPlusMonths(new Date(), 0));
    setEndDate('');
    setDateTarget(null);
    setSaving(false);
    // Accounts are read once per opening; a reload while the sheet is open must not wipe the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, initialType]);

  // The keyboard opens on the name only once a type is chosen, not on the type list.
  useEffect(() => {
    if (!visible || !type) return;
    const timer = setTimeout(() => nameInputRef.current?.focus(), FOCUS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [visible, type]);

  if (!visible) return null;

  const spec = LOAN_TYPES.find((item) => item.id === type) ?? null;
  const principalValue = amountFrom(principal);
  const paymentEntered = amountFrom(payment);
  const canSave =
    spec != null &&
    name.trim().length > 0 &&
    (spec.paymentRequired ? paymentEntered > 0 : principalValue > 0) &&
    !saving;
  // Type tiles stay on top: one tap picks (or switches) the type, its fields appear right below.
  const back = onClose;

  const save = async () => {
    if (!canSave || !spec) return;
    setSaving(true);
    const loanType = spec.id;
    const now = new Date();
    const isCredit = loanType === 'line_of_credit';
    const isSupport = loanType === 'child_support';
    // Left empty, the balance is the full amount borrowed (a line of credit: nothing used yet).
    const balanceValue = isSupport ? 0 : balance.trim() ? amountFrom(balance) : isCredit ? 0 : principalValue;
    const paymentValue = paymentEntered;
    const amortizationYears = spec.amortization ? Math.round(amountFrom(amortization)) : 0;
    const startKey = startDate || dateKeyPlusMonths(now, 0);
    // No end date given: amortization runs from the start; otherwise the balance runs out from today.
    const endKey =
      endDate ||
      (amortizationYears > 0
        ? dateKeyPlusMonths(new Date(`${startKey}T12:00:00`), amortizationYears * 12)
        : dateKeyPlusMonths(
            now,
            paymentValue > 0 && balanceValue > 0
              ? Math.max(1, Math.round((Math.ceil(balanceValue / paymentValue) * 12) / getPaymentsPerYear(frequency)))
              : DEFAULT_DURATION_MONTHS,
          ));
    const durationMonths = Math.max(1, monthsBetween(startKey, endKey));
    const reason = name.trim();
    const loan: Loan = {
      id: `loan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type: loanType,
      ...(loanType === 'friend_debt' ? { friendDebtMode: paymentValue > 0 ? 'payment_plan' : 'open' } : null),
      ...(amortizationYears > 0 ? { amortizationYears } : null),
      name: reason,
      reason,
      // Between relatives, the person is the lender.
      lender: loanType === 'friend_debt' ? reason : lender.trim(),
      principal: isSupport ? 0 : principalValue,
      balanceRemaining: balanceValue,
      interestRate: spec.rate ? amountFrom(rate) : 0,
      monthlyPayment: paymentValue,
      startDate: startKey,
      endDate: endKey,
      durationAmount: durationMonths,
      durationUnit: 'months',
      paymentFrequency: frequency,
      paymentAccountId: accountId || defaultPaymentAccountId(accounts),
      nextPaymentDate: nextDate || dateKeyPlusMonths(now, 1),
      icon: defaultLoanIcon(loanType),
      createdAt: now.toISOString(),
    };
    await upsertLoan(loan);
    dataEvents.emit();
    successHaptic();
    onClose();
  };

  // One quiet card, one line per field: label on the left, value on the right, a hairline between.
  const row = (key: string, label: string, input: React.ReactNode, first = false) => (
    <View key={key} style={[styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSubtle }]}>
      <Text style={[styles.rowLabel, { color: colors.textSecondary }]} numberOfLines={1}>
        {label}
      </Text>
      <View style={styles.rowValue}>{input}</View>
    </View>
  );
  const placeholderColor = withAlpha(colors.text, 0.3);
  const dateRow = (key: 'start' | 'end' | 'next', label: string, value: string, emptyLabel: string) =>
    row(
      key,
      label,
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label} : ${value ? shortDateLabel(value) : emptyLabel}`}
        onPress={() => {
          tapHaptic();
          setDateTarget(key);
        }}
        style={styles.valueButton}
      >
        <Text style={[styles.valueText, { color: value ? colors.text : placeholderColor }]} numberOfLines={1}>
          {value ? shortDateLabel(value) : emptyLabel}
        </Text>
        <AppIcon family="ionicons" name="chevron-forward" size={15} color={colors.textMuted} />
      </Pressable>,
    );
  // Same rows as « Compte de paiement » in the transaction detail: logo or icon, name, ••last4.
  const accountOptions: SettingsPickerOption<string>[] = accounts
    .filter((account) => !account.hidden)
    .map((account) => {
      const presentation = accountPickerRowPresentation(account);
      return {
        id: account.id,
        label: presentation.label,
        description: presentation.description,
        fieldLabel: presentation.fieldLabel,
        icon: presentation.icon,
        logoUrl: presentation.logoUrl,
        logoAsset: presentation.logoAsset,
        leading: <AccountPickerMark account={account} />,
      };
    });
  const pickLender = (institution: BankInstitution) => {
    if (lenderBlurTimerRef.current) clearTimeout(lenderBlurTimerRef.current);
    tapHaptic();
    setLender(institution.displayName);
    setLenderFocused(false);
    focusPrincipal();
  };
  const suggestions = spec?.lender ? lenderSuggestions(lender) : [];
  const amountField = (
    label: string,
    value: string,
    onChange: (next: string) => void,
    suffix: string,
    placeholder = '0',
  ) =>
    row(
      label,
      label,
      <>
        <NumericAmountInput
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={placeholderColor}
          keyboardType="decimal-pad"
          style={[styles.input, { color: colors.text }]}
          accessibilityLabel={label}
        />
        <Text style={[styles.suffix, { color: colors.textMuted }]}>{suffix}</Text>
      </>,
    );

  return (
    <Modal visible animationType="slide" transparent onRequestClose={back}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View style={[styles.backdrop, { backgroundColor: isLight ? 'rgba(25, 22, 18, 0.30)' : 'rgba(0, 0, 0, 0.62)' }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Fermer" />
          <FormSheetModalBody>
            <DraggableSheetSurface
              onClose={onClose}
              sheetHeight={sheetHeight}
              style={[styles.sheet, { backgroundColor: colors.background }]}
            >
              <FormSheetChromeHeader
                title={spec ? spec.title : 'Nouveau prêt'}
                onClose={onClose}
                titleColor={colors.text}
                closeIconColor={colors.textMuted}
                handleColor={colors.borderStrong}
                closeButtonStyle={{ backgroundColor: colors.surfaceElevated }}
                headerStyle={styles.headerPad}
              />
              <DraggableSheetScrollView
                style={formSheetScrollViewStyle()}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={[
                  styles.content,
                  formSheetScrollContentStyle,
                  { paddingBottom: formSheetScrollPaddingBottom(insets.bottom, keyboardInset) },
                ]}
              >
                {initialType ? null : (
                <View style={[styles.typeGrid, { backgroundColor: colors.containerBackground }]}>
                  {LOAN_TYPES.map((item) => {
                    const active = item.id === type;
                    return (
                      <Pressable
                        key={item.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={`${item.label}, ${item.hint}`}
                        onPress={() => setType(item.id)}
                        style={[
                          styles.typeTile,
                          { backgroundColor: active ? colors.text : colors.surfaceElevated },
                        ]}
                      >
                        <IconWell
                          icon={item.icon}
                          color={active ? colors.background : colors.text}
                          size={30}
                          background="transparent"
                        />
                        <Text
                          style={[styles.typeTileText, { color: active ? colors.background : colors.text }]}
                          numberOfLines={2}
                        >
                          {item.short}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                )}
                {!spec ? (
                  <Text style={[styles.typeHint, { color: colors.textMuted }]}>Choisis un type pour commencer.</Text>
                ) : (
                  <>

                    <View style={[styles.card, { backgroundColor: colors.containerBackground }]}>
                      {row(
                        'name',
                        spec.nameLabel,
                        <TextInput
                          ref={nameInputRef}
                          value={name}
                          onChangeText={setName}
                          placeholder={spec.namePlaceholder}
                          placeholderTextColor={placeholderColor}
                          maxLength={40}
                          returnKeyType="done"
                          style={[styles.input, { color: colors.text }]}
                          accessibilityLabel={spec.nameLabel}
                        />,
                        true,
                      )}
                      {spec.lender
                        ? row(
                            'lender',
                            'Prêteur',
                            <TextInput
                              value={lender}
                              onChangeText={setLender}
                              placeholder="Facultatif"
                              placeholderTextColor={placeholderColor}
                              maxLength={40}
                              returnKeyType="done"
                              style={[styles.input, { color: colors.text }]}
                              accessibilityLabel="Prêteur"
                              onFocus={() => {
                                if (lenderBlurTimerRef.current) clearTimeout(lenderBlurTimerRef.current);
                                setLenderFocused(true);
                              }}
                              onBlur={() => {
                                if (lenderBlurTimerRef.current) clearTimeout(lenderBlurTimerRef.current);
                                lenderBlurTimerRef.current = setTimeout(() => setLenderFocused(false), 400);
                              }}
                              onSubmitEditing={() => focusPrincipal()}
                            />,
                          )
                        : null}
                      {spec.lender && lenderFocused && suggestions.length > 0 ? (
                        // Plain wrapped rows, no nested scroller: a horizontal ScrollView inside the
                        // sheet took the touch and dismissed the keyboard before the chip got it.
                        <View style={styles.lenderWrap}>
                          {suggestions.map((institution) => (
                            <Pressable
                              key={institution.id}
                              accessibilityRole="button"
                              accessibilityLabel={`Prêteur : ${institution.displayName}`}
                              // Raw touch-down on the native view: it fires before the sheet's scroller or the
                              // field's blur can take the touch away. onPress stays for accessibility.
                              onTouchStart={() => pickLender(institution)}
                              onPress={() => pickLender(institution)}
                              style={[styles.lenderChip, { backgroundColor: colors.surfaceElevated }]}
                            >
                              <LenderLogo institution={institution} size={18} textColor={colors.text} />
                              <Text style={[styles.lenderChipText, { color: colors.text }]} numberOfLines={1}>
                                {institution.displayName}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      ) : null}
                      {spec.principalLabel
                        ? row(
                            'principal',
                            spec.principalLabel,
                            <>
                              <NumericAmountInput
                                ref={principalInputRef}
                                value={principal}
                                onChangeText={setPrincipal}
                                placeholder="0"
                                placeholderTextColor={placeholderColor}
                                keyboardType="decimal-pad"
                                style={[styles.input, { color: colors.text }]}
                                accessibilityLabel={spec.principalLabel}
                              />
                              <Text style={[styles.suffix, { color: colors.textMuted }]}>$</Text>
                            </>,
                          )
                        : null}
                      {spec.balanceLabel
                        ? amountField(
                            spec.balanceLabel,
                            balance,
                            setBalance,
                            '$',
                            spec.id === 'line_of_credit' ? '0' : principal || '0',
                          )
                        : null}
                      {spec.rate ? amountField('Taux', rate, setRate, '%') : null}
                      {spec.amortization ? amountField('Amortissement', amortization, setAmortization, 'ans', '25') : null}
                      {dateRow('start', 'Début', startDate, 'Aujourd’hui')}
                      {dateRow('end', 'Fin', endDate, 'Automatique')}
                    </View>

                    {/* Payments: how much, how often, when next, from which account. */}
                    <View style={[styles.card, { backgroundColor: colors.containerBackground }]}>
                      {row(
                        'frequency',
                        'Fréquence',
                        <View style={[styles.segment, { backgroundColor: colors.surfaceElevated }]}>
                          {FREQUENCY_CHOICES.map((choice) => {
                            const active = choice.id === frequency;
                            return (
                              <Pressable
                                key={choice.id}
                                accessibilityRole="button"
                                accessibilityState={{ selected: active }}
                                onPress={() => {
                                  tapHaptic();
                                  setFrequency(choice.id);
                                }}
                                style={[styles.segmentItem, active && { backgroundColor: colors.text }]}
                              >
                                <Text style={[styles.segmentText, { color: active ? colors.background : colors.textSecondary }]}>
                                  {choice.short}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>,
                        true,
                      )}
                      {amountField(
                        FREQUENCY_CHOICES.find((choice) => choice.id === frequency)?.paymentLabel ?? 'Paiement',
                        payment,
                        setPayment,
                        '$',
                      )}
                      {dateRow('next', 'Prochain paiement', nextDate, 'Choisir')}
                      {accounts.length > 0
                        ? row(
                            'account',
                            'Prélevé sur',
                            <EditableField
                              type="select"
                              value={accountOptions.find((option) => option.id === accountId)?.fieldLabel ?? ''}
                              selectedId={accountId}
                              selectOptions={accountOptions}
                              pickerTitle="Compte de paiement"
                              onSave={(id) => setAccountId(id)}
                              align="right"
                              accessibilityLabel="Choisir le compte prélevé"
                              containerStyle={styles.selectContainer}
                              textStyle={styles.valueText}
                            />,
                          )
                        : null}
                    </View>

                    <PrimarySaveButton label="Ajouter" onPress={() => void save()} loading={saving} disabled={!canSave} />
                  </>
                )}
              </DraggableSheetScrollView>
            </DraggableSheetSurface>
          </FormSheetModalBody>
          <MinimalDatePicker
            visible={dateTarget != null}
            value={(dateTarget === 'start' ? startDate : dateTarget === 'end' ? endDate : nextDate) || dateKeyPlusMonths(new Date(), 0)}
            // The end date can go back to automatic.
            allowClear={dateTarget === 'end'}
            onCancel={() => setDateTarget(null)}
            onConfirm={(value) => {
              const target = dateTarget;
              setDateTarget(null);
              if (target === 'end') setEndDate(value);
              else if (!value) return;
              else if (target === 'start') setStartDate(value);
              else setNextDate(value);
            }}
          />
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    paddingTop: FORM_SHEET_CONTENT_PADDING_TOP,
  },
  headerPad: { paddingHorizontal: spacing.lg, marginBottom: spacing.md },
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg },
  card: { borderRadius: 20, paddingHorizontal: 16 },
  // Bank suggestions under « Prêteur »: a quiet strip of small logo chips, edge to edge in the card.
  lenderWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingBottom: 12 },
  lenderChip: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 34, paddingLeft: 8, paddingRight: 12, borderRadius: 17 },
  lenderChipText: { ...jakartaSemiboldText, fontSize: 13.5, lineHeight: 18 },
  accountChip: { paddingLeft: 14, paddingRight: 14 },
  segment: { flexDirection: 'row', borderRadius: 16, padding: 3 },
  segmentItem: { height: 28, paddingHorizontal: 11, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  segmentText: { ...jakartaSemiboldText, fontSize: 13, lineHeight: 17 },
  valueButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 14, minWidth: 0, flexShrink: 1 },
  valueText: { ...jakartaSemiboldText, fontSize: 16, lineHeight: 21, flexShrink: 1, textAlign: 'right' },
  lenderInitial: { ...jakartaSemiboldText, fontSize: 12, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 54, gap: spacing.md },
  rowLabel: { ...jakartaMediumText, fontSize: 15, lineHeight: 20, flexShrink: 0, maxWidth: '55%' },
  rowValue: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  input: {
    ...jakartaSemiboldText,
    flex: 1,
    minWidth: 0,
    fontSize: 16,
    lineHeight: 21,
    textAlign: 'right',
    // Fixed height, centred, no Android font padding: the figure sits on the same line as its $.
    height: 54,
    paddingVertical: 0,
    paddingHorizontal: 0,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  suffix: { ...jakartaMediumText, fontSize: 15, lineHeight: 21, marginLeft: 4, includeFontPadding: false },
  selectContainer: { flex: 1, minWidth: 0, minHeight: 54, justifyContent: 'center' },
  // Five tiles in one bento card: 3 on the first row, 2 on the second (each a third wide).
  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 8, borderRadius: 22 },
  typeTile: {
    flexBasis: '30%',
    flexGrow: 1,
    minHeight: 78,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 10,
  },
  typeTileText: { ...jakartaSemiboldText, fontSize: 13.5, textAlign: 'center' },
  typeHint: { ...jakartaMediumText, fontSize: 14, textAlign: 'center' },
});
