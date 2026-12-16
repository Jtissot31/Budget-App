import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddWideCard } from '@/components/dashboard/HomeUpcoming';
import { AppIcon } from '@/components/icons/AppIcon';
import { LOAN_TYPES, LoanFormSheet } from '@/components/loans/LoanFormSheet';
import { jakartaBoldText, jakartaMediumText, jakartaSemiboldText, spacing } from '@/constants/theme';
import { tapHaptic } from '@/lib/haptics';
import { useAppTheme } from '@/lib/themeContext';
import type { LoanType, SimulatedAccount } from '@/types';

/**
 * « + » for loans: opens a short sheet (a short list of the 5 types), one tap on a type
 * opens the form already on that type. Static Pressable styles only (Android drops function styles).
 */
export function AddLoanInline({
  label,
  grouped = false,
  accounts,
}: {
  label: string;
  grouped?: boolean;
  accounts: readonly SimulatedAccount[];
}) {
  const { colors, isLight } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [picking, setPicking] = useState(false);
  const [formType, setFormType] = useState<LoanType | null>(null);

  return (
    <>
      <AddWideCard grouped={grouped} label={label} onPress={() => setPicking(true)} />

      <Modal visible={picking} animationType="slide" transparent onRequestClose={() => setPicking(false)}>
        <View style={[styles.backdrop, { backgroundColor: isLight ? 'rgba(25,22,18,0.30)' : 'rgba(0,0,0,0.62)' }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPicking(false)} accessibilityLabel="Fermer" />
          <View
            style={[
              styles.sheet,
              { backgroundColor: colors.background, paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.sm },
            ]}
          >
            <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />
            <View style={styles.header}>
              <Text style={[styles.title, { color: colors.text }]}>Quel type ?</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Fermer"
                hitSlop={10}
                onPress={() => setPicking(false)}
                style={[styles.close, { backgroundColor: colors.surfaceElevated }]}
              >
                <AppIcon family="ionicons" name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>
            <View style={[styles.grid, { backgroundColor: colors.containerBackground }]}>
              {LOAN_TYPES.map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.label}, ${item.hint}`}
                  onPress={() => {
                    tapHaptic();
                    setPicking(false);
                    setFormType(item.id);
                  }}
                  style={[styles.tile, { backgroundColor: colors.surfaceElevated }]}
                >
                  <View style={styles.tileRow}>
                    <View style={[styles.iconWell, { backgroundColor: colors.containerBackground }]}>
                      <AppIcon family="ionicons" name={item.icon} size={18} color={colors.text} />
                    </View>
                    <View style={styles.tileCopy}>
                      <Text style={[styles.tileText, { color: colors.text }]} numberOfLines={1}>
                        {item.label}
                      </Text>
                      <Text style={[styles.tileHint, { color: colors.textMuted }]} numberOfLines={1}>
                        {item.hint}
                      </Text>
                    </View>
                    <AppIcon family="ionicons" name="chevron-forward" size={16} color={colors.textMuted} />
                  </View>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      </Modal>

      <LoanFormSheet
        visible={formType != null}
        accounts={accounts}
        initialType={formType}
        onClose={() => setFormType(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: spacing.lg },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginTop: spacing.sm, marginBottom: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  title: { ...jakartaBoldText, fontSize: 20, letterSpacing: -0.3 },
  close: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  // A list of tiles in one card (bento), one type per row.
  grid: { gap: 6, padding: 8, borderRadius: 22 },
  tile: { borderRadius: 16, paddingVertical: 10, paddingHorizontal: 12 },
  tileRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconWell: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  tileCopy: { flex: 1, minWidth: 0, gap: 1 },
  tileText: { ...jakartaSemiboldText, fontSize: 15, lineHeight: 20 },
  tileHint: { ...jakartaMediumText, fontSize: 12.5, lineHeight: 17 },
});
