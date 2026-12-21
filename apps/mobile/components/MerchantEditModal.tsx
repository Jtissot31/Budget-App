import { useEffect, useMemo, useState } from 'react';
import { AppIcon } from '@/components/icons/AppIcon';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConfirmDeleteModal } from '@/components/ConfirmDeleteModal';
import { LogoIconFrame } from '@/components/IconFrame';
import { MdiIcon } from '@/components/MdiIcon';
import { MdiIconPicker } from '@/components/MdiIconPicker';
import { PrimarySaveButton } from '@/components/PrimarySaveButton';
import { ThemedFormMessage } from '@/components/ThemedFormMessage';
import {
  destructiveIconColor,
  jakartaBoldText,
  jakartaSemiboldText,
  radius,
  spacing,
} from '@/constants/theme';
import { formValidationError, type FormFeedback } from '@/lib/formFeedback';
import {
  getMerchantLogoUrl,
  normalizeMerchantKey,
  searchMerchantNameSuggestions,
} from '@/lib/merchantLogo';
import { persistMerchantLogoUri } from '@/lib/merchantLogoStorage';
import { logoUrlForMerchantMemory } from '@/lib/merchantLogoMemory';
import { EXPENSE_MDI_ICON, type MdiIconName } from '@/lib/mdiIconCatalog';
import { successHaptic, tapHaptic } from '@/lib/haptics';
import { pickReceiptFromGallery } from '@/lib/receiptCapture';
import { upsertMerchantOverride } from '@/lib/db';
import { useAppTheme } from '@/lib/themeContext';
import type { MerchantOverride } from '@/types';

export type MerchantEditTarget = {
  originalName: string;
  displayName: string;
  override?: MerchantOverride;
};

type LogoMode = 'auto' | 'logo' | 'icon';

type Props = {
  visible: boolean;
  merchant: MerchantEditTarget | null;
  bottomInset?: number;
  showDelete?: boolean;
  resolveOriginalName?: (displayName: string) => string;
  /** Transaction labels merged into merchant name autocomplete (e.g. user's history). */
  transactionMerchantNames?: string[];
  onClose: () => void;
  onSaved: () => void | Promise<void>;
  onHidden?: () => void | Promise<void>;
};

function resolveInitialLogoMode(override?: MerchantOverride): LogoMode {
  if (override?.useAutoLogo === false) {
    if (override.logoUrl) return 'logo';
    if (override.icon) return 'icon';
  }
  return 'auto';
}

export function MerchantEditModal({
  visible,
  merchant,
  bottomInset = 0,
  showDelete = true,
  resolveOriginalName,
  transactionMerchantNames = [],
  onClose,
  onSaved,
  onHidden,
}: Props) {
  const insets = useSafeAreaInsets();
  const { colors, isLight } = useAppTheme();
  const [nameDraft, setNameDraft] = useState('');
  const [logoMode, setLogoMode] = useState<LogoMode>('auto');
  const [selectedLogoUrl, setSelectedLogoUrl] = useState<string | null>(null);
  const [customLogoUri, setCustomLogoUri] = useState<string | null>(null);
  const [selectedIcon, setSelectedIcon] = useState<MdiIconName>(EXPENSE_MDI_ICON);
  const [pickerTab, setPickerTab] = useState<'logo' | 'icon'>('logo');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [feedback, setFeedback] = useState<FormFeedback | null>(null);
  const [importingLogo, setImportingLogo] = useState(false);
  // Name suggestions only once the name is being typed, not on opening the sheet.
  const [nameEditing, setNameEditing] = useState(false);

  useEffect(() => {
    if (!merchant) return;
    const override = merchant.override;
    setNameDraft(override?.displayName?.trim() || merchant.displayName);
    setLogoMode(resolveInitialLogoMode(override));
    setSelectedLogoUrl(override?.logoUrl ?? null);
    setCustomLogoUri(null);
    setSelectedIcon((override?.icon as MdiIconName | undefined) ?? EXPENSE_MDI_ICON);
    setPickerTab(resolveInitialLogoMode(override) === 'icon' ? 'icon' : 'logo');
    setShowDeleteConfirm(false);
    setFeedback(null);
    setImportingLogo(false);
    setNameEditing(false);
  }, [merchant]);

  const isCreate = merchant?.originalName === '';
  const hasEnteredName = nameDraft.trim().length > 0;
  const normalizedNameKey = useMemo(() => normalizeMerchantKey(nameDraft), [nameDraft]);
  const nameSuggestions = useMemo(
    () => searchMerchantNameSuggestions(nameDraft, transactionMerchantNames, 8),
    [nameDraft, transactionMerchantNames],
  );
  const autoLogoUrl = useMemo(
    () => (normalizedNameKey ? getMerchantLogoUrl(nameDraft.trim()) : null),
    [nameDraft, normalizedNameKey],
  );

  useEffect(() => {
    if (!isCreate) return;
    setCustomLogoUri(null);
    setLogoMode('auto');
    setSelectedLogoUrl(null);
  }, [isCreate, normalizedNameKey]);

  const createPreviewLogoUrl = customLogoUri ?? autoLogoUrl;
  const previewLogoUrl = isCreate
    ? createPreviewLogoUrl
    : logoMode === 'logo'
      ? selectedLogoUrl
      : logoMode === 'auto'
        ? autoLogoUrl
        : null;

  const importCustomLogo = async () => {
    try {
      setImportingLogo(true);
      const result = await pickReceiptFromGallery();
      if (result.cancelled || !result.uri) return;
      setCustomLogoUri(result.uri);
      setLogoMode('logo');
      setSelectedLogoUrl(result.uri);
      tapHaptic();
    } catch {
      Alert.alert('Erreur', 'Impossible d’accéder à la galerie.');
    } finally {
      setImportingLogo(false);
    }
  };

  const save = async () => {
    if (!merchant) return;
    const displayName = nameDraft.trim();
    if (!displayName) {
      setFeedback(formValidationError('Nom requis', 'Entre un nom de marchand à afficher.'));
      return;
    }

    setFeedback(null);

    if (isCreate) {
      const originalName = resolveOriginalName?.(displayName) ?? displayName;
      let logoUrl: string | null = null;
      let useAutoLogo = true;

      if (customLogoUri) {
        logoUrl = await persistMerchantLogoUri(customLogoUri, originalName);
        useAutoLogo = false;
      } else if (autoLogoUrl) {
        logoUrl = logoUrlForMerchantMemory(originalName, autoLogoUrl);
        useAutoLogo = true;
      }

      await upsertMerchantOverride({
        originalName,
        displayName: originalName === displayName ? null : displayName,
        logoUrl,
        icon: null,
        useAutoLogo,
        hidden: false,
        updatedAt: new Date().toISOString(),
      });
    } else {
      await upsertMerchantOverride({
        originalName: merchant.originalName,
        displayName: displayName === merchant.originalName ? null : displayName,
        logoUrl:
          logoMode === 'logo'
            ? customLogoUri && selectedLogoUrl === customLogoUri
              ? await persistMerchantLogoUri(customLogoUri, merchant.originalName)
              : selectedLogoUrl
            : logoMode === 'auto'
              ? logoUrlForMerchantMemory(displayName, autoLogoUrl)
              : null,
        icon: logoMode === 'icon' ? selectedIcon : logoMode === 'auto' ? selectedIcon : null,
        useAutoLogo: logoMode === 'auto',
        hidden: false,
        updatedAt: new Date().toISOString(),
      });
    }

    successHaptic();
    onClose();
    await onSaved();
  };

  const hideMerchant = async () => {
    if (!merchant) return;
    const override = merchant.override;
    await upsertMerchantOverride({
      originalName: merchant.originalName,
      displayName: override?.displayName ?? null,
      logoUrl: override?.logoUrl ?? null,
      icon: override?.icon ?? null,
      useAutoLogo: override?.useAutoLogo !== false,
      hidden: true,
      updatedAt: new Date().toISOString(),
    });
    successHaptic();
    setShowDeleteConfirm(false);
    onClose();
    await onHidden?.();
    await onSaved();
  };

  const selectNameSuggestion = (name: string) => {
    tapHaptic();
    setNameEditing(false);
    setNameDraft(name);
    setFeedback(null);
  };

  if (!merchant) return null;

  const iconTabOpen = !isCreate && pickerTab === 'icon';
  const content = (
    <>
            {/* Identity: the current logo next to the name, one tile. */}
            <View style={[styles.card, { backgroundColor: colors.containerBackground }]}>
              <View style={[styles.identityTile, { backgroundColor: colors.surfaceElevated }]}>
                {previewLogoUrl ? (
                  <LogoIconFrame uri={previewLogoUrl} size={48} />
                ) : (
                  <View style={[styles.previewWell, { backgroundColor: colors.containerBackground }]}>
                    <MdiIcon
                      name={logoMode === 'icon' || logoMode === 'auto' ? selectedIcon : EXPENSE_MDI_ICON}
                      size={22}
                      color={colors.text}
                    />
                  </View>
                )}
                <TextInput
                  style={[styles.input, { color: colors.text }]}
                  value={nameDraft}
                  onChangeText={(value) => {
                    setNameEditing(true);
                    setNameDraft(value);
                    setFeedback(null);
                  }}
                  placeholder="Nom du marchand"
                  placeholderTextColor={colors.textMuted}
                  autoFocus={isCreate}
                  autoCorrect={false}
                  autoCapitalize="words"
                  accessibilityLabel="Nom du marchand"
                />
              </View>
              {nameEditing && nameSuggestions.length > 0 ? (
                <ScrollView
                  nestedScrollEnabled
                  keyboardShouldPersistTaps="handled"
                  style={styles.suggestionsList}
                  contentContainerStyle={styles.suggestionsContent}
                  showsVerticalScrollIndicator={nameSuggestions.length > 5}
                >
                  {nameSuggestions.map((name) => (
                    <Pressable
                      key={name}
                      accessibilityRole="button"
                      accessibilityLabel={`Sélectionner ${name}`}
                      onPress={() => selectNameSuggestion(name)}
                      style={[styles.suggestionItem, { backgroundColor: colors.surfaceElevated }]}
                    >
                      <Text style={[styles.suggestionText, { color: colors.text }]} numberOfLines={1}>
                        {name}
                      </Text>
                      <AppIcon family="ionicons" name="arrow-up-outline" size={15} color={colors.textMuted} style={styles.suggestionArrow} />
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
              {isCreate && hasEnteredName && !autoLogoUrl ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={customLogoUri ? 'Retirer le logo importé' : 'Importer un logo'}
                  disabled={importingLogo}
                  onPress={() => {
                    if (customLogoUri) {
                      tapHaptic();
                      setCustomLogoUri(null);
                      setSelectedLogoUrl(null);
                      setLogoMode('auto');
                    } else {
                      void importCustomLogo();
                    }
                  }}
                  style={[styles.actionTile, { backgroundColor: colors.surfaceElevated, opacity: importingLogo ? 0.56 : 1 }]}
                >
                  <AppIcon
                    family="ionicons"
                    name={customLogoUri ? 'close' : 'images-outline'}
                    size={18}
                    color={colors.text}
                  />
                  <Text style={[styles.actionText, { color: colors.text }]}>
                    {importingLogo ? 'Ouverture…' : customLogoUri ? 'Retirer le logo' : 'Importer un logo'}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {!isCreate ? (
              <View style={[styles.card, { backgroundColor: colors.containerBackground }]}>
                <View style={[styles.segment, { backgroundColor: colors.surfaceElevated }]}>
                  {(['logo', 'icon'] as const).map((tab) => {
                    const active = pickerTab === tab;
                    return (
                      <Pressable
                        key={tab}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          tapHaptic();
                          setPickerTab(tab);
                        }}
                        style={[styles.segmentItem, { backgroundColor: active ? colors.text : 'transparent' }]}
                      >
                        <Text style={[styles.segmentText, { color: active ? colors.background : colors.textSecondary }]}>
                          {tab === 'logo' ? 'Logo' : 'Icône'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {pickerTab === 'logo' ? (
                  // No logo list: an automatic logo would already show above. Import one, or go back to automatic.
                  <View style={styles.logoActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Importer un logo depuis la galerie"
                      disabled={importingLogo}
                      onPress={() => void importCustomLogo()}
                      style={[styles.actionTile, { backgroundColor: colors.surfaceElevated, opacity: importingLogo ? 0.56 : 1 }]}
                    >
                      <AppIcon family="ionicons" name="images-outline" size={18} color={colors.text} />
                      <Text style={[styles.actionText, { color: colors.text }]}>
                        {importingLogo ? 'Ouverture…' : 'Importer un logo'}
                      </Text>
                    </Pressable>
                    {logoMode !== 'auto' ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Revenir au logo automatique"
                        onPress={() => {
                          tapHaptic();
                          setCustomLogoUri(null);
                          setSelectedLogoUrl(null);
                          setLogoMode('auto');
                        }}
                        style={[styles.actionTile, { backgroundColor: colors.surfaceElevated }]}
                      >
                        <AppIcon family="ionicons" name="refresh" size={17} color={colors.textSecondary} />
                        <Text style={[styles.actionText, { color: colors.textSecondary }]}>Automatique</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : (
                  <MdiIconPicker
                    selectedIcon={logoMode === 'icon' ? selectedIcon : null}
                    onSelect={(icon) => {
                      setLogoMode('icon');
                      setSelectedIcon(icon);
                      setSelectedLogoUrl(null);
                    }}
                  />
                )}
              </View>
            ) : null}

            {feedback ? (
              <ThemedFormMessage
                variant={feedback.variant}
                title={feedback.title}
                message={feedback.message}
              />
            ) : null}

            <PrimarySaveButton
              label="Enregistrer"
              onPress={() => void save()}
              disabled={!hasEnteredName}
            />

            {showDelete && !isCreate ? (
              <Pressable
                accessibilityRole="button"
                style={styles.deleteLink}
                onPress={() => {
                  tapHaptic();
                  setShowDeleteConfirm(true);
                }}
              >
                <Text style={[styles.deleteText, { color: destructiveIconColor(isLight) }]}>Retirer de la liste</Text>
              </Pressable>
            ) : null}
    </>
  );

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={showDeleteConfirm ? () => setShowDeleteConfirm(false) : onClose}
    >
      <View style={styles.modalBackdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              // Opaque: the card tone is translucent and let the page show through.
              backgroundColor: colors.background,
              paddingBottom: Math.max(bottomInset || insets.bottom, spacing.md),
            },
          ]}
        >
          <View style={styles.modalHandle} />
          <View style={styles.modalTitleRow}>
            <Text style={[styles.formTitle, { color: colors.text }]} numberOfLines={1}>
              {isCreate ? 'Ajouter un marchand' : 'Modifier le marchand'}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fermer"
              style={[styles.closeBtn, { backgroundColor: colors.surfaceElevated }]}
              onPress={onClose}
            >
              <AppIcon family="ionicons" name="close" size={20} color={colors.text} />
            </Pressable>
          </View>

          {/* The icon grid is a FlatList: never inside a ScrollView. Everything fits then, so a plain View. */}
          {iconTabOpen ? (
            <View style={styles.modalContent}>{content}</View>
          ) : (
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalContent}
            >
              {content}
            </ScrollView>
          )}
        </View>

        <ConfirmDeleteModal
          embedded
          visible={showDeleteConfirm}
          title="Retirer ce marchand ?"
          message={`${merchant.displayName} sera retiré de la liste Marchands. Les transactions existantes restent conservées.`}
          confirmLabel="Retirer"
          onConfirm={() => void hideMerchant()}
          onCancel={() => setShowDeleteConfirm(false)}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    backgroundColor: 'rgba(0, 0, 0, 0.68)',
  },
  sheet: {
    maxHeight: '90%',
    borderRadius: 30,
    paddingTop: spacing.sm,
    paddingHorizontal: 16,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.32,
    shadowRadius: 20,
    elevation: 10,
  },
  modalHandle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.16)',
    marginBottom: spacing.md,
  },
  modalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: 14,
    paddingLeft: 4,
  },
  closeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  modalContent: { gap: 12, paddingBottom: spacing.md },
  formTitle: { ...jakartaBoldText, flex: 1, minWidth: 0, fontSize: 20, lineHeight: 26, letterSpacing: -0.3 },
  card: { borderRadius: 24, padding: 8, gap: 6 },
  identityTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  previewWell: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  input: {
    ...jakartaBoldText,
    flex: 1,
    minWidth: 0,
    fontSize: 18,
    paddingVertical: 6,
    includeFontPadding: false,
  },
  suggestionsList: { maxHeight: 220 },
  suggestionsContent: { gap: 6 },
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: 16,
    paddingHorizontal: 14,
    minHeight: 48,
  },
  suggestionText: { ...jakartaSemiboldText, flex: 1, minWidth: 0, fontSize: 15 },
  suggestionArrow: { transform: [{ rotate: '-45deg' }] },
  actionTile: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    borderRadius: 16,
  },
  actionText: { ...jakartaSemiboldText, fontSize: 15 },
  segment: { flexDirection: 'row', borderRadius: 18, padding: 4, gap: 4 },
  segmentItem: { flex: 1, height: 38, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  segmentText: { ...jakartaSemiboldText, fontSize: 14, includeFontPadding: false },
  logoActions: { gap: 6 },
  deleteLink: { alignSelf: 'center', paddingVertical: 6, paddingHorizontal: 12 },
  deleteText: { ...jakartaSemiboldText, fontSize: 14 },
});
