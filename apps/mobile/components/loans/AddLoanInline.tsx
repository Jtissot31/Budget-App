import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AddWideCard } from '@/components/dashboard/HomeUpcoming';
import { AppIcon } from '@/components/icons/AppIcon';
import { LOAN_TYPES, LoanFormSheet } from '@/components/loans/LoanFormSheet';
import { jakartaSemiboldText } from '@/constants/theme';
import { tapHaptic } from '@/lib/haptics';
import { useAppTheme } from '@/lib/themeContext';
import type { LoanType, SimulatedAccount } from '@/types';

/**
 * « + » for loans. One tap turns the + row into a strip of type chips right on the page
 * (no sheet to open first); one more tap opens the form already on that type.
 * Static Pressable styles only (Android drops function styles).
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
  const { colors } = useAppTheme();
  const [picking, setPicking] = useState(false);
  const [formType, setFormType] = useState<LoanType | null>(null);

  return (
    <>
      {picking ? (
        <View style={[styles.strip, grouped ? null : { backgroundColor: colors.containerBackground, borderRadius: 18 }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {LOAN_TYPES.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`Ajouter : ${item.label}`}
                onPress={() => {
                  tapHaptic();
                  setPicking(false);
                  setFormType(item.id);
                }}
                style={[styles.chip, { backgroundColor: colors.surfaceElevated }]}
              >
                <AppIcon family="ionicons" name={item.icon} size={16} color={colors.text} />
                <Text style={[styles.chipText, { color: colors.text }]}>{item.short}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Annuler"
            hitSlop={8}
            onPress={() => setPicking(false)}
            style={[styles.cancel, { backgroundColor: colors.surfaceElevated }]}
          >
            <AppIcon family="ionicons" name="close" size={16} color={colors.textSecondary} />
          </Pressable>
        </View>
      ) : (
        <AddWideCard grouped={grouped} label={label} onPress={() => setPicking(true)} />
      )}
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
  strip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingLeft: 12, paddingRight: 12 },
  chips: { gap: 8, paddingRight: 4 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: 20 },
  chipText: { ...jakartaSemiboldText, fontSize: 14 },
  cancel: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
});
