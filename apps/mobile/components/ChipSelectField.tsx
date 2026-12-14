/**
 * Single-choice field: shows only the current choice plus « Changer »; the full list opens in a sheet.
 * Same props/options as `SettingsSelectField`, so call sites can swap freely.
 */
import { useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { BudgetCategoryIcon } from '@/components/budget/BudgetCategoryIcon';
import { PressScale } from '@/components/kit/motion';
import { AppIcon } from '@/components/icons/AppIcon';
import { PickerLeadingTile, SettingsPickerSheet, type SettingsPickerOption } from '@/components/SettingsPickerSheet';
import { FORM_SECTION_LABEL_STYLE, jakartaMediumText, jakartaSemiboldText, spacing, typography } from '@/constants/theme';
import { tapHaptic } from '@/lib/haptics';
import { useAppTheme } from '@/lib/themeContext';

const CHIP_HEIGHT = 38;
const CHIP_ICON = 18;

type Props = {
  label: string;
  options: SettingsPickerOption<string>[];
  selectedId: string;
  onSelect: (id: string) => void;
  emptyHint?: string;
  labelStyle?: StyleProp<TextStyle>;
  style?: StyleProp<ViewStyle>;
  /** Sheet title; defaults to `label`. */
  pickerTitle?: string;
  placeholder?: string;
  /** Hide the section label (e.g. inside a Settings row that already shows one). */
  showLabel?: boolean;
};

export function ChipSelectField({
  label,
  options,
  selectedId,
  onSelect,
  emptyHint,
  labelStyle,
  style,
  pickerTitle,
  placeholder,
  showLabel = true,
}: Props) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.id === selectedId) ?? null;
  const fg = selected ? colors.background : colors.text;

  const openPicker = () => {
    tapHaptic();
    setOpen(true);
  };

  return (
    <View style={[styles.field, style]}>
      {showLabel ? <Text style={[styles.label, { color: colors.textMuted }, labelStyle]}>{label}</Text> : null}
      {options.length === 0 ? (
        <Text style={[styles.emptyHint, { color: colors.textMuted }]}>{emptyHint ?? 'Aucune option disponible.'}</Text>
      ) : (
        // Only the current choice shows; the full list lives in a sheet behind « Changer ».
        <View style={styles.row}>
          <PressScale
            accessibilityRole="button"
            accessibilityLabel={`${label} : ${selected ? selected.label : 'aucun choix'}. Changer`}
            onPress={openPicker}
            scaleTo={0.96}
            style={[
              styles.chip,
              styles.chipShrink,
              { backgroundColor: selected ? colors.text : colors.surfaceElevated },
            ]}
          >
            {selected?.budgetCategoryIcon ? (
              <BudgetCategoryIcon
                icon={selected.budgetCategoryIcon.icon}
                name={selected.budgetCategoryIcon.name ?? selected.label}
                id={selected.id}
                tint={fg}
                bare
                wellSize={CHIP_ICON}
                glyphSize={16}
              />
            ) : selected && (selected.logoAsset != null || selected.logoUrl || selected.icon) ? (
              <PickerLeadingTile
                icon={selected.icon}
                logoUrl={selected.logoUrl}
                logoAsset={selected.logoAsset}
                label={selected.label}
                iconColor={fg}
                wellBackground="transparent"
                // Card-network wordmarks (Visa) are wide: a bigger box, in the label colour.
                size={selected.logoAsset != null ? CHIP_ICON + 12 : CHIP_ICON + 2}
                logoTint={selected.logoAsset != null ? fg : undefined}
              />
            ) : null}
            <Text
              style={[selected ? styles.chipTextSelected : styles.chipText, styles.chipLabel, { color: fg }]}
              numberOfLines={1}
            >
              {selected ? selected.fieldLabel?.trim() || selected.label : placeholder?.trim() || 'Choisir'}
            </Text>
          </PressScale>
          {options.length > 1 ? (
            <PressScale
              accessibilityRole="button"
              accessibilityLabel={`Voir toutes les options : ${label}`}
              onPress={openPicker}
              scaleTo={0.96}
              style={[styles.chip, styles.changeChip, { borderColor: colors.containerBorder }]}
            >
              <Text style={[styles.chipText, { color: colors.textMuted }]} numberOfLines={1}>
                Changer
              </Text>
              <AppIcon family="ionicons" name="chevron-down" size={14} color={colors.textMuted} />
            </PressScale>
          ) : null}
        </View>
      )}

      <SettingsPickerSheet
        visible={open}
        title={pickerTitle?.trim() || label}
        options={options}
        selectedId={selectedId}
        onClose={() => setOpen(false)}
        onSelect={(id) => {
          if (id !== selectedId) onSelect(id);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  label: { ...FORM_SECTION_LABEL_STYLE },
  emptyHint: { ...jakartaMediumText, fontSize: typography.meta, lineHeight: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chipShrink: { flexShrink: 1, minWidth: 0 },
  chipLabel: { flexShrink: 1 },
  changeChip: { gap: 4, paddingLeft: 14, borderWidth: StyleSheet.hairlineWidth, backgroundColor: 'transparent' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: CHIP_HEIGHT,
    paddingLeft: 11,
    paddingRight: 14,
    borderRadius: CHIP_HEIGHT / 2,
  },
  // Android pads custom fonts above the glyphs: drop it so the label sits on the chip's centre line.
  chipText: { ...jakartaMediumText, fontSize: 14, lineHeight: 18, includeFontPadding: false, textAlignVertical: 'center' },
  chipTextSelected: { ...jakartaSemiboldText, fontSize: 14, lineHeight: 18, includeFontPadding: false, textAlignVertical: 'center' },
});
