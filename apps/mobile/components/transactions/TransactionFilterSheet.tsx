/**
 * Activité filters: a floating panel that opens under the filter button, over the page.
 * Built from the page's own pieces (SegmentedTabs like Tout / Dépenses / Revenus, kit ListCard +
 * ListRow, the page background) so it reads as part of Activité.
 * Main view: the type tabs, then grouped rows (Période, the « who » row, Catégorie) that open a
 * sub-list with counts, and an amount range drawn as a histogram. Only what fits the type is
 * offered: the « who » row is Marchand / Employeur ou payeur / Contact, Catégorie is expenses only.
 * Choices are a draft until « Voir N » confirms them; tapping outside discards them.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, { FadeIn, FadeInUp, FadeOut } from 'react-native-reanimated';
import { BudgetCategoryIcon } from '@/components/budget/BudgetCategoryIcon';
import { ListCard, ListRow } from '@/components/kit';
import { SegmentedTabs } from '@/components/SegmentedTabs';
import { AppIcon } from '@/components/icons/AppIcon';
import { DatePickerField } from '@/components/MinimalDatePicker';
import { TransactionAvatar } from '@/components/TransactionAvatar';
import { jakartaMediumText, jakartaSemiboldText, typographyKit } from '@/constants/theme';
import { loadBudgetCategoriesForPicker } from '@/lib/budgetCategories';
import { tapHaptic } from '@/lib/haptics';
import { useAppTheme } from '@/lib/themeContext';
import {
  EMPTY_TX_FILTERS,
  TX_PERIOD_OPTIONS,
  TX_TYPE_OPTIONS,
  activeTxFilterCount,
  amountHistogram,
  counterpartyStats,
  matchesTxFilters,
  nameFilterLabel,
  txInAmountRange,
  type TxFilters,
  type TxPeriodFilter,
  type TxTypeFilter,
} from '@/lib/transactionFilters';
import type { Category, Transaction } from '@/types';

const PANEL_MARGIN = 16;
const HISTOGRAM_BINS = 28;
const HISTOGRAM_HEIGHT = 44;

type View_ = 'main' | 'period' | 'name' | 'category';

function NavRow({
  label,
  value,
  active,
  isLast,
  onPress,
}: {
  label: string;
  value: string;
  active: boolean;
  isLast?: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <ListRow
      title={label}
      value={value}
      compactValue
      valueColor={active ? colors.text : colors.textMuted}
      chevron
      isLast={isLast}
      onPress={onPress}
      accessibilityLabel={`${label} : ${value}`}
    />
  );
}

function CheckMark({ selected }: { selected: boolean }) {
  const { colors } = useAppTheme();
  return selected ? (
    <View style={[styles.check, { backgroundColor: colors.text }]}>
      <AppIcon family="ionicons" name="checkmark" size={14} color={colors.background} />
    </View>
  ) : (
    <View style={[styles.check, styles.checkEmpty, { borderColor: colors.borderStrong }]} />
  );
}

function PickRow({
  leading,
  label,
  count,
  selected,
  isLast,
  onPress,
}: {
  leading?: ReactNode;
  label: string;
  count?: number;
  selected: boolean;
  isLast?: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <ListRow
      title={label}
      leading={leading}
      isLast={isLast}
      onPress={onPress}
      accessibilityLabel={count != null ? `${label}, ${count} transactions` : label}
      trailing={
        <View style={styles.pickTrailing}>
          {count != null ? <Text style={[styles.pickCount, jakartaMediumText, { color: colors.textMuted }]}>{count}</Text> : null}
          <CheckMark selected={selected} />
        </View>
      }
    />
  );
}

function AmountField({ label, value, placeholder, onChange }: { label: string; value: number | null; placeholder: string; onChange: (v: number | null) => void }) {
  const { colors } = useAppTheme();
  const [text, setText] = useState(value == null ? '' : String(value));
  useEffect(() => {
    setText(value == null ? '' : String(value));
  }, [value]);
  return (
    <View style={[styles.amountField, { backgroundColor: colors.input, borderColor: colors.containerBorder }]}>
      <Text style={[styles.amountFieldLabel, jakartaMediumText, { color: colors.textMuted }]}>{label}</Text>
      <View style={styles.amountFieldRow}>
        <TextInput
          value={text}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          keyboardType="decimal-pad"
          accessibilityLabel={`Montant ${label.toLowerCase()}`}
          onChangeText={(next) => {
            const clean = next.replace(',', '.').replace(/[^0-9.]/g, '');
            setText(clean);
            const parsed = parseFloat(clean);
            onChange(clean === '' || Number.isNaN(parsed) ? null : parsed);
          }}
          style={[styles.amountInput, jakartaSemiboldText, { color: colors.text }]}
        />
        <Text style={[styles.amountSuffix, jakartaSemiboldText, { color: colors.textMuted }]}>$</Text>
      </View>
    </View>
  );
}

/** Amount spread for the current filters; bars inside the chosen range light up. */
function AmountHistogram({ transactions, filters }: { transactions: readonly Transaction[]; filters: TxFilters }) {
  const { colors } = useAppTheme();
  const [width, setWidth] = useState(0);
  const { max, counts } = useMemo(() => amountHistogram(transactions, HISTOGRAM_BINS), [transactions]);
  const peak = Math.max(1, ...counts);
  const gap = 3;
  const bar = width > 0 ? Math.max(2, Math.floor((width - gap * (HISTOGRAM_BINS - 1)) / HISTOGRAM_BINS)) : 0;
  return (
    <View
      style={[styles.histogram, { height: HISTOGRAM_HEIGHT, gap }]}
      onLayout={(event) => setWidth(Math.floor(event.nativeEvent.layout.width))}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {bar > 0
        ? counts.map((count, index) => {
            const mid = ((index + 0.5) / HISTOGRAM_BINS) * max;
            const inRange = txInAmountRange({ amount: mid } as Transaction, filters);
            return (
              <View
                key={index}
                style={{
                  width: bar,
                  height: count === 0 ? 2 : Math.max(4, Math.round((count / peak) * HISTOGRAM_HEIGHT)),
                  borderRadius: 2,
                  backgroundColor: inRange ? colors.success : colors.borderStrong,
                }}
              />
            );
          })
        : null}
    </View>
  );
}

export function TransactionFilterSheet({
  visible,
  transactions,
  value,
  onApply,
  onClose,
  anchorY,
}: {
  visible: boolean;
  transactions: readonly Transaction[];
  value: TxFilters;
  onApply: (next: TxFilters) => void;
  onClose: () => void;
  /** Window Y just under the filter button; the panel opens there. */
  anchorY: number;
}) {
  const { colors } = useAppTheme();
  // The modal draws under the status bar (statusBarTranslucent) while measureInWindow on Android
  // does not count it: add it back so the panel opens just under the button, not over the search.
  const top = anchorY + (Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0) + 8;
  const { height } = useWindowDimensions();
  const [categories, setCategories] = useState<Category[]>([]);
  const [draft, setDraft] = useState<TxFilters>(value);
  const [view, setView] = useState<View_>('main');
  const [query, setQuery] = useState('');
  const [keyboard, setKeyboard] = useState(0);

  useEffect(() => {
    if (!visible) return;
    setDraft(value);
    setView('main');
    setQuery('');
    void loadBudgetCategoriesForPicker().then(setCategories).catch(() => setCategories([]));
  }, [value, visible]);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (event) => setKeyboard(event.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const nameLabel = nameFilterLabel(draft.type);
  const resultCount = useMemo(() => transactions.filter((tx) => matchesTxFilters(tx, draft)).length, [draft, transactions]);
  // Each list counts what it would show with its own choice cleared.
  const nameStats = useMemo(
    () => counterpartyStats(transactions.filter((tx) => matchesTxFilters(tx, { ...draft, name: '' })), draft.type),
    [draft, transactions],
  );
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tx of transactions) {
      if (!matchesTxFilters(tx, { ...draft, categoryId: '' })) continue;
      counts.set(tx.categoryId, (counts.get(tx.categoryId) ?? 0) + 1);
    }
    return counts;
  }, [draft, transactions]);
  const amountBase = useMemo(
    () => transactions.filter((tx) => matchesTxFilters(tx, draft, undefined, { ignoreAmount: true })),
    [draft, transactions],
  );
  const amountMax = useMemo(() => Math.ceil(amountBase.reduce((m, tx) => Math.max(m, Math.abs(tx.amount)), 0)), [amountBase]);

  const set = (patch: Partial<TxFilters>) => {
    tapHaptic();
    setDraft((current) => ({ ...current, ...patch }));
  };
  const open = (next: View_) => {
    tapHaptic();
    setQuery('');
    setView(next);
  };
  const back = () => {
    Keyboard.dismiss();
    setView('main');
  };

  const activeCount = activeTxFilterCount(draft);
  const periodLabel = (TX_PERIOD_OPTIONS.find((option) => option.id === draft.period)?.label ?? 'Tout').replace('…', '');
  const categoryName = categories.find((category) => category.id === draft.categoryId)?.name;
  const filteredNames = query.trim()
    ? nameStats.filter((stat) => stat.name.toLocaleLowerCase('fr').includes(query.trim().toLocaleLowerCase('fr')))
    : nameStats;

  const title =
    view === 'period' ? 'Période' : view === 'name' ? nameLabel ?? '' : view === 'category' ? 'Catégorie' : 'Filtres';

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={view === 'main' ? onClose : back}>
      <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(120)} style={StyleSheet.absoluteFill}>
        <Pressable accessibilityLabel="Fermer les filtres" style={[StyleSheet.absoluteFill, styles.backdrop]} onPress={onClose} />
      </Animated.View>
      <Animated.View
        entering={FadeInUp.duration(180)}
        exiting={FadeOut.duration(120)}
        style={[
          styles.panel,
          {
            top,
            maxHeight: Math.max(240, height - top - 32 - keyboard),
            // Opaque: the page must not show through the panel.
            backgroundColor: colors.background,
            borderColor: colors.containerBorder,
          },
        ]}
      >
        <View style={styles.header}>
          {view !== 'main' ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Retour aux filtres" hitSlop={10} onPress={back}>
              <View style={[styles.headerButton, { backgroundColor: colors.containerBackground, borderColor: colors.containerBorder }]}>
                <AppIcon family="ionicons" name="chevron-back" size={18} color={colors.text} />
              </View>
            </Pressable>
          ) : null}
          <Text style={[styles.title, jakartaSemiboldText, { color: colors.text }]} numberOfLines={1}>
            {title}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Fermer les filtres" hitSlop={10} onPress={onClose}>
            <View style={[styles.headerButton, { backgroundColor: colors.containerBackground, borderColor: colors.containerBorder }]}>
              <AppIcon family="ionicons" name="close" size={18} color={colors.text} />
            </View>
          </Pressable>
        </View>

        <Animated.View key={view} entering={FadeIn.duration(160)} style={styles.body}>
          {view === 'main' ? (
            <ScrollView style={styles.scroll} contentContainerStyle={styles.sections} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {/* A new type changes what « who » and « category » mean: start them over. */}
              <SegmentedTabs
                tabs={TX_TYPE_OPTIONS}
                active={draft.type}
                onChange={(type) => set({ type, name: '', categoryId: '' })}
                size="section"
                variant="section"
                showDivider={false}
              />
              <ListCard>
                <NavRow
                  label="Période"
                  value={draft.period === 'custom' ? 'Dates choisies' : periodLabel}
                  active={draft.period !== 'all'}
                  isLast={!(nameLabel && nameStats.length > 0) && !(draft.type === 'expense' && categories.length > 0)}
                  onPress={() => open('period')}
                />
                {nameLabel && nameStats.length > 0 ? (
                  <NavRow
                    label={nameLabel}
                    value={draft.name || 'Tous'}
                    active={Boolean(draft.name)}
                    isLast={!(draft.type === 'expense' && categories.length > 0)}
                    onPress={() => open('name')}
                  />
                ) : null}
                {draft.type === 'expense' && categories.length > 0 ? (
                  <NavRow label="Catégorie" value={categoryName ?? 'Toutes'} active={Boolean(categoryName)} isLast onPress={() => open('category')} />
                ) : null}
              </ListCard>
              {amountMax > 0 ? (
                <ListCard padding={16} style={styles.amountCard}>
                  <Text style={[styles.eyebrow, { color: colors.textMuted }]}>Montant</Text>
                  <AmountHistogram transactions={amountBase} filters={draft} />
                  <View style={styles.amountRow}>
                    <AmountField label="Min" value={draft.minAmount} placeholder="0" onChange={(minAmount) => setDraft((c) => ({ ...c, minAmount }))} />
                    <View style={[styles.amountDash, { backgroundColor: colors.borderStrong }]} />
                    <AmountField label="Max" value={draft.maxAmount} placeholder={String(amountMax)} onChange={(maxAmount) => setDraft((c) => ({ ...c, maxAmount }))} />
                  </View>
                </ListCard>
              ) : null}
            </ScrollView>
          ) : null}

          {view === 'period' ? (
            <ScrollView style={styles.scroll} contentContainerStyle={styles.sections} showsVerticalScrollIndicator={false}>
              <ListCard>
                {TX_PERIOD_OPTIONS.map((option, index) => (
                  <PickRow
                    key={option.id}
                    isLast={index === TX_PERIOD_OPTIONS.length - 1}
                    label={option.label.replace('…', '')}
                    selected={draft.period === option.id}
                    onPress={() => {
                      set({ period: option.id as TxPeriodFilter });
                      if (option.id !== 'custom') setView('main');
                    }}
                  />
                ))}
              </ListCard>
              {draft.period === 'custom' ? (
                <View style={styles.dates}>
                  <View style={styles.dateField}>
                    <DatePickerField label="Du" value={draft.from} placeholder="Début" allowClear onChangeDate={(from) => set({ from })} />
                  </View>
                  <View style={styles.dateField}>
                    <DatePickerField label="Au" value={draft.to} placeholder="Aujourd’hui" allowClear onChangeDate={(to) => set({ to })} />
                  </View>
                </View>
              ) : null}
            </ScrollView>
          ) : null}

          {view === 'name' ? (
            <>
              {nameStats.length > 6 ? (
                <View style={[styles.search, { backgroundColor: colors.input, borderColor: colors.containerBorder }]}>
                  <AppIcon family="ionicons" name="search" size={16} color={colors.textMuted} />
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Rechercher"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.searchInput, jakartaMediumText, { color: colors.text }]}
                  />
                </View>
              ) : null}
              <ScrollView style={styles.scroll} contentContainerStyle={styles.sections} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <ListCard>
                  {!query.trim() ? (
                    <PickRow label="Tous" selected={!draft.name} onPress={() => { set({ name: '' }); back(); }} />
                  ) : null}
                  {filteredNames.map((stat, index) => (
                    <PickRow
                      key={stat.name}
                      isLast={index === filteredNames.length - 1}
                      leading={<TransactionAvatar transaction={stat.sample} size={30} preferContactIcon />}
                      label={stat.name}
                      count={stat.count}
                      selected={draft.name === stat.name}
                      onPress={() => {
                        set({ name: stat.name });
                        back();
                      }}
                    />
                  ))}
                </ListCard>
              </ScrollView>
            </>
          ) : null}

          {view === 'category' ? (
            <ScrollView style={styles.scroll} contentContainerStyle={styles.sections} showsVerticalScrollIndicator={false}>
              <ListCard>
                <PickRow label="Toutes" selected={!draft.categoryId} onPress={() => { set({ categoryId: '' }); back(); }} />
                {categories.map((category, index) => (
                  <PickRow
                    key={category.id}
                    isLast={index === categories.length - 1}
                    leading={<BudgetCategoryIcon icon={category.icon} name={category.name} id={category.id} wellSize={30} glyphSize={15} />}
                    label={category.name}
                    count={categoryCounts.get(category.id) ?? 0}
                    selected={draft.categoryId === category.id}
                    onPress={() => {
                      set({ categoryId: category.id });
                      back();
                    }}
                  />
                ))}
              </ListCard>
            </ScrollView>
          ) : null}
        </Animated.View>

        <View style={styles.footer}>
          <Pressable accessibilityRole="button" disabled={activeCount === 0} onPress={() => set(EMPTY_TX_FILTERS)} style={styles.footerHit}>
            {/* Fill on a plain View: Android drops it from a Pressable style function. */}
            <View style={[styles.footerButton, { backgroundColor: colors.containerBackground, borderColor: colors.containerBorder, borderWidth: StyleSheet.hairlineWidth }]}>
              <Text style={[styles.footerText, jakartaSemiboldText, { color: activeCount === 0 ? colors.textMuted : colors.text }]} numberOfLines={1}>
                {activeCount > 0 ? `Effacer (${activeCount})` : 'Effacer'}
              </Text>
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={resultCount === 0}
            onPress={() => {
              tapHaptic();
              onApply(draft);
              onClose();
            }}
            style={styles.footerHitWide}
          >
            <View style={[styles.footerButton, { backgroundColor: resultCount === 0 ? colors.surfaceElevated : colors.text }]}>
              <Text
                style={[styles.footerText, jakartaSemiboldText, { color: resultCount === 0 ? colors.textMuted : colors.background }]}
                numberOfLines={1}
              >
                {resultCount === 0 ? 'Aucun résultat' : `Voir ${resultCount}`}
              </Text>
            </View>
          </Pressable>
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(0,0,0,0.45)' },
  panel: {
    position: 'absolute',
    left: PANEL_MARGIN,
    right: PANEL_MARGIN,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 14,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerButton: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  title: { flexShrink: 1, flexGrow: 1, fontSize: 17, lineHeight: 22 },
  body: { flexShrink: 1, gap: 12 },
  scroll: { flexGrow: 0 },
  sections: { gap: 12, paddingBottom: 2 },
  eyebrow: { ...typographyKit.eyebrow, fontSize: 11, lineHeight: 14, letterSpacing: 0.6 },
  pickTrailing: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 0 },
  pickCount: { fontSize: 13, lineHeight: 17 },
  check: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  checkEmpty: { borderWidth: 1.5 },
  amountCard: { gap: 12 },
  histogram: { flexDirection: 'row', alignItems: 'flex-end' },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  amountDash: { width: 10, height: 2, borderRadius: 1 },
  amountField: { flexGrow: 1, flexShrink: 1, flexBasis: 0, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 8 },
  amountFieldLabel: { fontSize: 11.5, lineHeight: 15 },
  amountFieldRow: { flexDirection: 'row', alignItems: 'center' },
  amountInput: { flexGrow: 1, flexShrink: 1, fontSize: 16, lineHeight: 21, paddingVertical: 2, paddingHorizontal: 0, includeFontPadding: false },
  amountSuffix: { fontSize: 15, lineHeight: 20 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 42, borderRadius: 21, paddingHorizontal: 14, borderWidth: StyleSheet.hairlineWidth },
  searchInput: { flexGrow: 1, flexShrink: 1, fontSize: 15, lineHeight: 20, paddingVertical: 0, includeFontPadding: false },
  dates: { flexDirection: 'row', gap: 10 },
  dateField: { flex: 1, minWidth: 0 },
  footer: { flexDirection: 'row', gap: 10 },
  footerHit: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  footerHitWide: { flexGrow: 1.6, flexShrink: 1, flexBasis: 0 },
  footerButton: { height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  footerText: { fontSize: 15.5, lineHeight: 20, includeFontPadding: false, textAlignVertical: 'center' },
});
