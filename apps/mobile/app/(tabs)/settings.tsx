import { useCallback, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View, type TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConfirmDeleteModal } from '@/components/ConfirmDeleteModal';
import { MinimalDatePicker } from '@/components/MinimalDatePicker';
import { NumericAmountInput } from '@/components/NumericAmountInput';
import { PageTransition } from '@/components/PageTransition';
import { RegionPickerSheet } from '@/components/RegionPickerSheet';
import { formatFriendlyDateLabel } from '@/lib/formatFriendlyDateLabel';
import { SettingsPickerSheet } from '@/components/SettingsPickerSheet';
import { HeaderIconButton, PageHeader } from '@/components/kit';
import { SettingsSection } from '@/components/SettingsSection';
import {
  SettingsNavigationRow,
  SettingsToggleRow,
} from '@/components/SettingsRow';
import { ThemedConfirmModal } from '@/components/ThemedConfirmModal';
import {
  CURRENCY_OPTIONS,
  DATE_FORMAT_OPTIONS,
  LANGUAGE_OPTIONS,
  NUMPAD_MODE_OPTIONS,
  labelForOption,
} from '@/constants/settingsOptions';
import { formatRegionLabel } from '@/constants/regions';
import {
  FLOATING_NAV_CONTENT_PADDING,
  PAGE_TITLE_CONTENT_GAP,
  radius,
  screenHorizontalGutter,
  spacing,
  typographyKit,
  type AppColors,
  type ThemePreference,
} from '@/constants/theme';
import {
  deleteCloudData,
  getAutocompleteEnabled,
  getCloudAccountConnected,
  getCountryRegion,
  getDateFormatPreference,
  getDisplayCurrency,
  getDisplayLanguage,
  getHapticFeedbackEnabled,
  getNumpadDefaultMode,
  setAutocompleteEnabled,
  setCloudAccountConnected,
  applyRegionSettings,
  setDateFormatPreference,
  setDisplayCurrency,
  setDisplayLanguage,
  setHapticFeedbackEnabled,
  setNumpadDefaultMode,
  type CountryRegion,
  type CurrencyCode,
  type DateFormatPreference,
  type DisplayLanguage,
  type NumpadDefaultMode,
} from '@/lib/settings';
import { successHaptic, tapHaptic } from '@/lib/haptics';
import { resetOnboarding } from '@/lib/onboarding';
import {
  getPayEstimationSettings,
  PAY_ESTIMATION_FREQUENCY_OPTIONS,
  payEstimationFrequencyLabel,
  setPayAverageAmount as persistPayAverageAmount,
  setPayEstimationFrequency as persistPayEstimationFrequency,
  setPayLastDate as persistPayLastDate,
  setPaySecondLastDate as persistPaySecondLastDate,
  type PayEstimationFrequency,
} from '@/lib/payEstimationSettings';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import { getGeminiApiKeySource, isGeminiApiKeyConfigured } from '@/lib/ai/env';
import {
  clearUserGeminiApiKey,
  hydrateUserApiKeys,
  setUserGeminiApiKey,
} from '@/lib/ai/userApiKeys';
import { GeminiApiKeySheet } from '@/components/GeminiApiKeySheet';
import { useAppTheme } from '@/lib/themeContext';

type PickerKind =
  | 'theme'
  | 'currency'
  | 'language'
  | 'region'
  | 'date_format'
  | 'numpad'
  | 'pay_frequency'
  | 'pay_last'
  | 'pay_second_last'
  | null;

const THEME_OPTIONS: { id: ThemePreference; label: string }[] = [
  { id: 'light', label: 'Clair' },
  { id: 'dark', label: 'Sombre' },
];

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, mode, setMode } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const scrollRef = useRef<ScrollView>(null);
  const payAmountRef = useRef<TextInput>(null);

  const [currency, setCurrency] = useState<CurrencyCode>('CAD');
  const [language, setLanguage] = useState<DisplayLanguage>('fr-CA');
  const [region, setRegion] = useState<CountryRegion>('CA-QC');
  const [dateFormat, setDateFormat] = useState<DateFormatPreference>('friendly');
  const [numpadMode, setNumpadMode] = useState<NumpadDefaultMode>('decimal');
  const [hapticEnabled, setHapticEnabled] = useState(true);
  const [autocompleteEnabled, setAutocompleteEnabledState] = useState(true);
  const [cloudConnected, setCloudConnected] = useState(false);
  const [geminiApiKeyConfigured, setGeminiApiKeyConfigured] = useState(false);
  const [geminiApiKeySource, setGeminiApiKeySource] = useState<'user' | 'env' | null>(null);
  const [geminiKeySheetOpen, setGeminiKeySheetOpen] = useState(false);

  const [payFrequency, setPayFrequency] = useState<PayEstimationFrequency | null>(null);
  const [paySecondLastDate, setPaySecondLastDate] = useState('');
  const [payLastDate, setPayLastDate] = useState('');
  const [payAverageAmount, setPayAverageAmount] = useState('');

  const [activePicker, setActivePicker] = useState<PickerKind>(null);
  const [confirmDeleteVisible, setConfirmDeleteVisible] = useState(false);
  const [deletingCloud, setDeletingCloud] = useState(false);
  const [connecting, setConnecting] = useState(false);

  const [feedbackVisible, setFeedbackVisible] = useState(false);
  const [feedbackTitle, setFeedbackTitle] = useState('');
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [feedbackVariant, setFeedbackVariant] = useState<'success' | 'error' | 'warning' | 'info'>('success');

  const showFeedback = (
    title: string,
    message: string,
    variant: 'success' | 'error' | 'warning' | 'info' = 'success',
  ) => {
    setFeedbackTitle(title);
    setFeedbackMessage(message);
    setFeedbackVariant(variant);
    setFeedbackVisible(true);
  };

  const load = useCallback(async () => {
    const [
      storedCurrency,
      storedLanguage,
      storedRegion,
      storedDateFormat,
      storedNumpadMode,
      storedHaptic,
      storedAutocomplete,
      storedCloud,
      paySettings,
    ] = await Promise.all([
      getDisplayCurrency(),
      getDisplayLanguage(),
      getCountryRegion(),
      getDateFormatPreference(),
      getNumpadDefaultMode(),
      getHapticFeedbackEnabled(),
      getAutocompleteEnabled(),
      getCloudAccountConnected(),
      getPayEstimationSettings(),
    ]);

    setCurrency(storedCurrency);
    setLanguage(storedLanguage);
    setRegion(storedRegion);
    setDateFormat(storedDateFormat);
    setNumpadMode(storedNumpadMode);
    setHapticEnabled(storedHaptic);
    setAutocompleteEnabledState(storedAutocomplete);
    setCloudConnected(storedCloud);
    await hydrateUserApiKeys();
    setGeminiApiKeyConfigured(isGeminiApiKeyConfigured());
    setGeminiApiKeySource(getGeminiApiKeySource());
    setPayFrequency(paySettings.frequency);
    setPaySecondLastDate(paySettings.secondLastDate ?? '');
    setPayLastDate(paySettings.lastDate ?? '');
    setPayAverageAmount(
      paySettings.averageAmount != null && paySettings.averageAmount > 0
        ? String(paySettings.averageAmount)
        : '',
    );
  }, []);

  useRefreshOnFocus(load, { minIntervalMs: 8_000 });

  const handleConnectAccount = async () => {
    if (cloudConnected) {
      await setCloudAccountConnected(false);
      setCloudConnected(false);
      showFeedback('Déconnecté', 'Ton compte a été déconnecté de cet appareil.', 'info');
      return;
    }

    setConnecting(true);
    tapHaptic();
    await new Promise((resolve) => setTimeout(resolve, 650));
    await setCloudAccountConnected(true);
    setCloudConnected(true);
    setConnecting(false);
    successHaptic();
    showFeedback(
      'Compte connecté',
      'La connexion cloud est simulée pour l’instant. Tes données locales restent disponibles hors ligne.',
      'success',
    );
  };

  const handleConfirmDeleteCloud = async () => {
    setDeletingCloud(true);
    const result = await deleteCloudData();
    setDeletingCloud(false);
    setConfirmDeleteVisible(false);
    setCloudConnected(false);
    showFeedback(result.ok ? 'Données cloud' : 'Impossible', result.message, result.ok ? 'warning' : 'error');
  };

  /** Web: PageTransition already applies horizontal gutter — avoid double inset. */
  const contentGutter = Platform.OS === 'web' ? 0 : screenHorizontalGutter(insets);

  return (
    <PageTransition>
      <View style={styles.screen}>
        <ScrollView
          ref={scrollRef}
          style={styles.screen}
          contentContainerStyle={[
            styles.content,
            {
              paddingBottom: insets.bottom + FLOATING_NAV_CONTENT_PADDING,
              paddingHorizontal: contentGutter,
            },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <PageHeader
            title="Réglages"
            topInset={insets.top}
            trailing={
              <HeaderIconButton
                icon="close"
                accessibilityLabel="Quitter les réglages"
                onPress={() => {
                  tapHaptic();
                  if (router.canGoBack()) router.back();
                  else router.navigate('/');
                }}
              />
            }
          />

          <SettingsSection title="Compte">
            <SettingsNavigationRow
              label={cloudConnected ? 'Compte connecté' : 'Se connecter'}
              icon="person-circle-outline"
              value={cloudConnected ? 'Actif' : connecting ? 'Connexion…' : undefined}
              onPress={() => void handleConnectAccount()}
              isLast
            />
          </SettingsSection>

          <SettingsSection title="Apparence et région">
            {/* Two choices only: switched right here instead of opening a picker. */}
            <SettingsToggleRow
              label="Thème sombre"
              icon="moon-outline"
              value={mode === 'dark'}
              onValueChange={(dark) => void setMode(dark ? 'dark' : 'light')}
              accessibilityLabel="Thème sombre"
            />
            <SettingsNavigationRow
              label="Région"
              icon="globe-outline"
              value={formatRegionLabel(region)}
              onPress={() => setActivePicker('region')}
            />
            <SettingsNavigationRow
              label="Devise"
              icon="cash-outline"
              value={currency}
              onPress={() => setActivePicker('currency')}
            />
            <SettingsNavigationRow
              label="Langue"
              icon="language-outline"
              value={labelForOption(LANGUAGE_OPTIONS, language)}
              onPress={() => setActivePicker('language')}
              isLast
            />
          </SettingsSection>

          <SettingsSection title="Saisie">
            <SettingsToggleRow
              label="Vibrations"
              icon="phone-portrait-outline"
              value={hapticEnabled}
              onValueChange={(enabled) => {
                setHapticEnabled(enabled);
                void setHapticFeedbackEnabled(enabled);
              }}
            />
            <SettingsToggleRow
              label="Suggestions"
              icon="bulb-outline"
              value={autocompleteEnabled}
              onValueChange={(enabled) => {
                setAutocompleteEnabledState(enabled);
                void setAutocompleteEnabled(enabled);
              }}
            />
            <SettingsNavigationRow
              label="Format des dates"
              icon="calendar-outline"
              value={labelForOption(DATE_FORMAT_OPTIONS, dateFormat)}
              onPress={() => setActivePicker('date_format')}
            />
            <SettingsNavigationRow
              label="Clavier des montants"
              icon="keypad-outline"
              value={labelForOption(NUMPAD_MODE_OPTIONS, numpadMode)}
              onPress={() => setActivePicker('numpad')}
              isLast
            />
          </SettingsSection>

          <SettingsSection title="Revenus">
            <SettingsNavigationRow
              label="Fréquence des paies"
              icon="repeat-outline"
              value={payFrequency ? payEstimationFrequencyLabel(payFrequency) : 'Choisir'}
              onPress={() => setActivePicker('pay_frequency')}
            />
            <SettingsNavigationRow
              label="Dernière paie"
              icon="wallet-outline"
              value={payLastDate ? formatFriendlyDateLabel(payLastDate) : 'Choisir'}
              onPress={() => setActivePicker('pay_last')}
            />
            <SettingsNavigationRow
              label="Paie d’avant"
              icon="time-outline"
              value={paySecondLastDate ? formatFriendlyDateLabel(paySecondLastDate) : 'Choisir'}
              onPress={() => setActivePicker('pay_second_last')}
            />
            <SettingsNavigationRow
              label="Montant moyen"
              icon="stats-chart-outline"
              onPress={() => payAmountRef.current?.focus()}
              isLast
              accessory={
                <NumericAmountInput
                  ref={payAmountRef}
                  value={payAverageAmount}
                  onChangeText={(next) => {
                    setPayAverageAmount(next);
                    const parsed = Number(next);
                    void persistPayAverageAmount(Number.isFinite(parsed) && parsed > 0 ? parsed : null);
                  }}
                  placeholder="Optionnel"
                  placeholderTextColor={colors.textMuted}
                  style={styles.amountInput}
                  keyboardType="decimal-pad"
                  accessibilityLabel="Montant moyen des paies"
                />
              }
            />
          </SettingsSection>

          <SettingsSection title="Saisie vocale">
            <SettingsNavigationRow
              label="Clé Gemini"
              icon="key-outline"
              value={
                geminiApiKeyConfigured
                  ? geminiApiKeySource === 'user'
                    ? 'Personnelle'
                    : 'Env'
                  : 'Absente'
              }
              onPress={() => {
                tapHaptic();
                setGeminiKeySheetOpen(true);
              }}
              isLast
            />
          </SettingsSection>

          <SettingsSection title="Autre">
            <SettingsNavigationRow
              label="Revoir l’introduction"
              icon="play-circle-outline"
              onPress={() => {
                tapHaptic();
                void (async () => {
                  await resetOnboarding();
                  router.replace('/onboarding');
                })();
              }}
            />
            {__DEV__ ? (
              <SettingsNavigationRow
                label="Catalogue icônes Lucide"
                icon="grid-outline"
                onPress={() => {
                  tapHaptic();
                  router.push('/lucide-icons');
                }}
              />
            ) : null}
            <SettingsNavigationRow
              label={deletingCloud ? 'Suppression…' : 'Supprimer les données cloud'}
              icon="trash-outline"
              destructive
              onPress={() => {
                if (deletingCloud) return;
                setConfirmDeleteVisible(true);
              }}
              isLast
            />
          </SettingsSection>

          <Text style={[styles.footer, { color: colors.textMuted }]}>Budget-OX · v1.0</Text>
        </ScrollView>

        <SettingsPickerSheet
          visible={activePicker === 'theme'}
          title="Thème"
          options={THEME_OPTIONS}
          selectedId={mode}
          onClose={() => setActivePicker(null)}
          onSelect={(id) => {
            void setMode(id);
          }}
        />

        <SettingsPickerSheet
          visible={activePicker === 'date_format'}
          title="Format des dates"
          options={DATE_FORMAT_OPTIONS}
          selectedId={dateFormat}
          onClose={() => setActivePicker(null)}
          onSelect={(id) => {
            setDateFormat(id);
            void setDateFormatPreference(id);
          }}
        />

        <SettingsPickerSheet
          visible={activePicker === 'numpad'}
          title="Clavier des montants"
          options={NUMPAD_MODE_OPTIONS}
          selectedId={numpadMode}
          onClose={() => setActivePicker(null)}
          onSelect={(id) => {
            setNumpadMode(id);
            void setNumpadDefaultMode(id);
          }}
        />

        <MinimalDatePicker
          visible={activePicker === 'pay_last'}
          value={payLastDate}
          allowClear={false}
          onCancel={() => setActivePicker(null)}
          onConfirm={(next) => {
            setPayLastDate(next);
            void persistPayLastDate(next);
            setActivePicker(null);
          }}
        />

        <MinimalDatePicker
          visible={activePicker === 'pay_second_last'}
          value={paySecondLastDate}
          allowClear={false}
          onCancel={() => setActivePicker(null)}
          onConfirm={(next) => {
            setPaySecondLastDate(next);
            void persistPaySecondLastDate(next);
            setActivePicker(null);
          }}
        />

        <SettingsPickerSheet
          visible={activePicker === 'currency'}
          title="Devise"
          options={CURRENCY_OPTIONS}
          selectedId={currency}
          onClose={() => setActivePicker(null)}
          onSelect={(id) => {
            setCurrency(id);
            void setDisplayCurrency(id);
          }}
        />

        <SettingsPickerSheet
          visible={activePicker === 'language'}
          title="Langue"
          options={LANGUAGE_OPTIONS}
          selectedId={language}
          onClose={() => setActivePicker(null)}
          onSelect={(id) => {
            setLanguage(id);
            void setDisplayLanguage(id);
          }}
        />

        <RegionPickerSheet
          visible={activePicker === 'region'}
          selectedId={region}
          onClose={() => setActivePicker(null)}
          onSelect={(id) => {
            void applyRegionSettings(id).then((linked) => {
              setRegion(linked.region);
              setCurrency(linked.currency);
              setDateFormat(linked.dateFormat);
              setNumpadMode(linked.numpadMode);
            });
          }}
        />

        <SettingsPickerSheet
          visible={activePicker === 'pay_frequency'}
          title="Fréquence des paies"
          options={PAY_ESTIMATION_FREQUENCY_OPTIONS}
          selectedId={payFrequency ?? PAY_ESTIMATION_FREQUENCY_OPTIONS[1].id}
          onClose={() => setActivePicker(null)}
          onSelect={(id) => {
            const next = id as PayEstimationFrequency;
            setPayFrequency(next);
            void persistPayEstimationFrequency(next);
          }}
        />

        <GeminiApiKeySheet
          visible={geminiKeySheetOpen}
          hasKey={geminiApiKeyConfigured}
          keySource={geminiApiKeySource}
          onClose={() => setGeminiKeySheetOpen(false)}
          onSave={async (key) => {
            await setUserGeminiApiKey(key);
            setGeminiApiKeyConfigured(isGeminiApiKeyConfigured());
            setGeminiApiKeySource(getGeminiApiKeySource());
            showFeedback(
              'Clé enregistrée',
              'La dictée vocale utilisera cette clé directement depuis l’appareil.',
              'success',
            );
          }}
          onClear={async () => {
            await clearUserGeminiApiKey();
            setGeminiApiKeyConfigured(isGeminiApiKeyConfigured());
            setGeminiApiKeySource(getGeminiApiKeySource());
            showFeedback('Clé supprimée', 'La clé personnelle a été retirée de cet appareil.', 'info');
          }}
        />

        <ConfirmDeleteModal
          visible={confirmDeleteVisible}
          title="Supprimer les données cloud ?"
          message="Cette action est irréversible. Toutes les données synchronisées sur le serveur seront effacées. Tes données locales restent sur cet appareil."
          confirmLabel="Supprimer"
          onConfirm={() => void handleConfirmDeleteCloud()}
          onCancel={() => setConfirmDeleteVisible(false)}
        />

        <ThemedConfirmModal
          visible={feedbackVisible}
          title={feedbackTitle}
          message={feedbackMessage}
          variant={feedbackVariant}
          confirmLabel="OK"
          onConfirm={() => setFeedbackVisible(false)}
          onCancel={() => setFeedbackVisible(false)}
        />
      </View>
    </PageTransition>
  );
}

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      minWidth: 0,
      width: '100%',
      maxWidth: '100%',
      backgroundColor: colors.background,
    },
    content: {
      alignSelf: 'stretch',
      width: '100%',
      maxWidth: '100%',
      minWidth: 0,
      gap: PAGE_TITLE_CONTENT_GAP,
    },
    title: {
      ...typographyKit.pageTitle,
      color: colors.text,
      flexShrink: 1,
      minWidth: 0,
      maxWidth: '100%',
    },
    dangerBlock: {
      padding: spacing.lg,
      gap: spacing.md,
      width: '100%',
      maxWidth: '100%',
      minWidth: 0,
    },
    dangerHint: {
      ...typographyKit.metaMedium,
      lineHeight: typographyKit.metaMedium.fontSize + 6,
      flexShrink: 1,
      minWidth: 0,
    },
    statusBadge: {
      borderRadius: radius.pill,
      paddingHorizontal: spacing.sm,
      paddingVertical: 3,
      flexShrink: 0,
      maxWidth: '100%',
    },
    statusBadgeText: {
      ...typographyKit.microMedium,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    footer: {
      ...typographyKit.microMedium,
      textAlign: 'center',
      marginTop: spacing.sm,
      alignSelf: 'stretch',
    },
    /** Borderless, right-aligned — reads like the other rows' values. */
    amountInput: {
      minWidth: 96,
      maxWidth: 160,
      paddingVertical: 0,
      paddingHorizontal: 0,
      textAlign: 'right',
      color: colors.text,
      ...typographyKit.metaMedium,
      lineHeight: typographyKit.metaMedium.fontSize + 4,
    },
    pressed: {
      opacity: 0.82,
    },
    disabled: {
      opacity: 0.55,
    },
  });
