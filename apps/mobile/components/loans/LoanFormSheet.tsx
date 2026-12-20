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
import { jakartaBoldText, jakartaMediumText, jakartaSemiboldText, radius, spacing } from '@/constants/theme';
import { upsertLoan } from '@/lib/db';
import { dataEvents } from '@/lib/events';
import { parseFormattedNumber } from '@/lib/formatNumber';
import { successHaptic } from '@/lib/haptics';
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
import type { Loan, LoanType, SimulatedAccount } from '@/types';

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

/** Lets the Modal's slide-in finish; Android ignores a focus request made before that. */
const FOCUS_DELAY_MS = 320;
const DEFAULT_DURATION_MONTHS = 60;

function amountFrom(text: string): number {
  const parsed = parseFormattedNumber(text || '0');
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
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
  // null = step 1, « Quel type ? ».
  const [type, setType] = useState<LoanType | null>(null);
  const [name, setName] = useState('');
  const [lender, setLender] = useState('');
  const [amortization, setAmortization] = useState('');
  const [principal, setPrincipal] = useState('');
  const [balance, setBalance] = useState('');
  const [payment, setPayment] = useState('');
  const [rate, setRate] = useState('');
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
    setSaving(false);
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
  const tileSurface = { backgroundColor: colors.surfaceElevated };
  const cardSurface = { backgroundColor: colors.containerBackground };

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
    const durationMonths =
      amortizationYears > 0
        ? amortizationYears * 12
        : paymentValue > 0 && balanceValue > 0
          ? Math.max(1, Math.ceil(balanceValue / paymentValue))
          : DEFAULT_DURATION_MONTHS;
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
      startDate: dateKeyPlusMonths(now, 0),
      endDate: dateKeyPlusMonths(now, durationMonths),
      durationAmount: durationMonths,
      durationUnit: 'months',
      paymentFrequency: 'monthly',
      paymentAccountId: accounts.find((account) => account.kind === 'checking')?.id ?? accounts[0]?.id ?? '',
      nextPaymentDate: dateKeyPlusMonths(now, 1),
      icon: defaultLoanIcon(loanType),
      createdAt: now.toISOString(),
    };
    await upsertLoan(loan);
    dataEvents.emit();
    successHaptic();
    onClose();
  };

  // Bento: each field is a tile one tone lighter than its card, its label inside, no border.
  const amountField = (label: string, value: string, onChange: (next: string) => void, suffix: string, placeholder = '0') => (
    <View key={label} style={[styles.tile, styles.half, tileSurface]}>
      <Text style={[styles.tileLabel, { color: colors.textMuted }]} numberOfLines={1}>
        {label}
      </Text>
      <View style={styles.amountLine}>
        <NumericAmountInput
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={withAlpha(colors.text, 0.28)}
          keyboardType="decimal-pad"
          style={[styles.amountInput, { color: colors.text }]}
          accessibilityLabel={label}
        />
        <Text style={[styles.suffix, { color: colors.textMuted }]}>{suffix}</Text>
      </View>
    </View>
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

                    <View style={[styles.card, cardSurface]}>
                    <View style={[styles.tile, tileSurface]}>
                      <Text style={[styles.tileLabel, { color: colors.textMuted }]}>{spec.nameLabel}</Text>
                        <TextInput
                          ref={nameInputRef}
                          value={name}
                          onChangeText={setName}
                          placeholder={spec.namePlaceholder}
                          placeholderTextColor={withAlpha(colors.text, 0.28)}
                          maxLength={40}
                          returnKeyType="done"
                          style={[styles.input, { color: colors.text }]}
                          accessibilityLabel={spec.nameLabel}
                        />
                    </View>

                    {spec.lender ? (
                      <View style={[styles.tile, tileSurface]}>
                        <Text style={[styles.tileLabel, { color: colors.textMuted }]}>Prêteur · facultatif</Text>
                          <TextInput
                            value={lender}
                            onChangeText={setLender}
                            placeholder="Ex. : Desjardins"
                            placeholderTextColor={withAlpha(colors.text, 0.28)}
                            maxLength={40}
                            returnKeyType="done"
                            style={[styles.input, { color: colors.text }]}
                            accessibilityLabel="Prêteur"
                          />
                      </View>
                    ) : null}
                    </View>

                    <View style={[styles.card, cardSurface]}>
                    {spec.principalLabel && spec.balanceLabel ? (
                      <View style={styles.row}>
                        {amountField(spec.principalLabel, principal, setPrincipal, '$')}
                        {amountField(
                          spec.balanceLabel,
                          balance,
                          setBalance,
                          '$',
                          spec.id === 'line_of_credit' ? '0' : principal || '0',
                        )}
                      </View>
                    ) : null}
                    <View style={styles.row}>
                      {amountField('Paiement mensuel', payment, setPayment, '$')}
                      {spec.rate ? amountField('Taux', rate, setRate, '%') : null}
                    </View>
                    {spec.amortization ? (
                      <View style={styles.row}>{amountField('Amortissement', amortization, setAmortization, 'ans', '25')}</View>
                    ) : null}
                    </View>

                    <PrimarySaveButton label="Créer" onPress={() => void save()} loading={saving} disabled={!canSave} />
                  </>
                )}
              </DraggableSheetScrollView>
            </DraggableSheetSurface>
          </FormSheetModalBody>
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
  // A card (one tone up from the sheet) holding field tiles (one more tone up).
  card: { borderRadius: 24, padding: 8, gap: 6 },
  tile: { borderRadius: 16, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10, gap: 2 },
  tileLabel: { ...jakartaMediumText, fontSize: 12.5, lineHeight: 16 },
  row: { flexDirection: 'row', gap: 6 },
  half: { flexGrow: 1, flexBasis: 0, minWidth: 0 },
  input: { ...jakartaSemiboldText, fontSize: 17, lineHeight: 22, minHeight: 30, paddingVertical: 4, paddingHorizontal: 0 },
  amountLine: { flexDirection: 'row', alignItems: 'baseline' },
  amountInput: {
    ...jakartaBoldText,
    flexGrow: 1,
    flexShrink: 1,
    fontSize: 22,
    lineHeight: 28,
    minHeight: 34,
    paddingVertical: 2,
    paddingHorizontal: 0,
  },
  suffix: { ...jakartaMediumText, fontSize: 16, lineHeight: 20, marginLeft: 6 },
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
