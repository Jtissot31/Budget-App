import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '@/components/icons/AppIcon';
import { jakartaBoldText, jakartaSemiboldText, spacing } from '@/constants/theme';
import { tapHaptic } from '@/lib/haptics';
import { useAppTheme } from '@/lib/themeContext';

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const pad = (n: number) => String(n).padStart(2, '0');

type Props = {
  visible: boolean;
  hour: number;
  minute: number;
  onClose: () => void;
  onSave: (hour: number, minute: number) => void | Promise<void>;
};

/**
 * Hour picker: two bento columns (hours, minutes by 5) of tiles, white fill on the choice.
 * Static Pressable styles only (function styles drop on Android).
 */
export function TimePickerSheet({ visible, hour, minute, onClose, onSave }: Props) {
  const { colors, isLight } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [h, setH] = useState(hour);
  const [m, setM] = useState(minute);

  useEffect(() => {
    if (!visible) return;
    setH(hour);
    // Off-grid minutes (14:07) snap to the nearest 5 in the picker.
    setM(Math.min(55, Math.round(minute / 5) * 5));
  }, [visible, hour, minute]);

  const tile = (label: string, selected: boolean, onPress: () => void, key: string) => (
    <Pressable
      key={key}
      onPress={() => {
        tapHaptic();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.tile, { backgroundColor: selected ? colors.text : colors.surfaceElevated }]}
    >
      <Text style={[styles.tileText, { color: selected ? colors.background : colors.text }]}>{label}</Text>
    </Pressable>
  );

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: isLight ? 'rgba(25,22,18,0.30)' : 'rgba(0,0,0,0.62)' }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Fermer" />
        <View
          style={[
            styles.sheet,
            { backgroundColor: colors.background, paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.sm },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]}>Heure</Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Fermer"
              hitSlop={10}
              style={[styles.close, { backgroundColor: colors.surfaceElevated }]}
            >
              <AppIcon family="ionicons" name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          <Text style={[styles.preview, { color: colors.text }]}>
            {pad(h)}:{pad(m)}
          </Text>

          <View style={styles.columns}>
            <View style={[styles.group, { backgroundColor: colors.containerBackground }]}>
              <Text style={[styles.groupLabel, { color: colors.textMuted }]}>Heures</Text>
              <ScrollView style={styles.scroll} contentContainerStyle={styles.grid} nestedScrollEnabled>
                {HOURS.map((value) => tile(pad(value), value === h, () => setH(value), `h${value}`))}
              </ScrollView>
            </View>
            <View style={[styles.group, { backgroundColor: colors.containerBackground }]}>
              <Text style={[styles.groupLabel, { color: colors.textMuted }]}>Minutes</Text>
              <ScrollView style={styles.scroll} contentContainerStyle={styles.grid} nestedScrollEnabled>
                {MINUTES.map((value) => tile(pad(value), value === m, () => setM(value), `m${value}`))}
              </ScrollView>
            </View>
          </View>

          <Pressable
            onPress={() => {
              void onSave(h, m);
              onClose();
            }}
            accessibilityRole="button"
            style={[styles.save, { backgroundColor: colors.text }]}
          >
            <Text style={[styles.saveText, { color: colors.background }]}>Enregistrer</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: spacing.lg },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginTop: spacing.sm, marginBottom: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  title: { ...jakartaBoldText, fontSize: 20, letterSpacing: -0.3 },
  close: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  preview: { fontFamily: 'Inter_800ExtraBold', fontSize: 44, textAlign: 'center', marginVertical: spacing.md },
  columns: { flexDirection: 'row', gap: spacing.sm },
  group: { flex: 1, borderRadius: 22, padding: 8, gap: 6 },
  groupLabel: { ...jakartaSemiboldText, fontSize: 12, paddingHorizontal: 6, paddingTop: 2 },
  scroll: { maxHeight: 248 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tile: { width: '31%', flexGrow: 1, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  tileText: { ...jakartaSemiboldText, fontSize: 16 },
  save: { marginTop: spacing.lg, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  saveText: { ...jakartaBoldText, fontSize: 16 },
});
