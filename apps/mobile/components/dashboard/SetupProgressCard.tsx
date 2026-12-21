/**
 * Accueil « Ton plan » card for a new user: how far the setup is, then the next steps.
 * It never starts at 0 % (the app being ready counts as a done step), the bar shows the
 * progress, and the wording makes it the user's own plan. It hides once everything is done.
 */
import { StyleSheet, Text, View } from 'react-native';
import { AnimatedBar, IconWell, ListCard, ListRow } from '@/components/kit';
import { jakartaSemiboldText, typographyKit } from '@/constants/theme';
import { useAppTheme } from '@/lib/themeContext';

export type SetupStep = {
  key: string;
  label: string;
  hint: string;
  icon: string;
  done: boolean;
  onPress?: () => void;
};

/** Steps still to do shown at once: enough to act, not a checklist wall. */
const NEXT_STEPS_SHOWN = 2;

export function SetupProgressCard({ steps }: { steps: SetupStep[] }) {
  const { colors } = useAppTheme();
  const done = steps.filter((step) => step.done).length;
  if (steps.length === 0 || done === steps.length) return null;
  const progress = done / steps.length;
  const next = steps.filter((step) => !step.done).slice(0, NEXT_STEPS_SHOWN);

  return (
    <ListCard>
      <View style={styles.head}>
        <Text style={[styles.eyebrow, { color: colors.textMuted }]}>Ton plan</Text>
        <View style={styles.headRow}>
          <Text style={[styles.headline, jakartaSemiboldText, { color: colors.text }]}>
            {`Prêt à ${Math.round(progress * 100)} %`}
          </Text>
          <Text style={[styles.count, { color: colors.textMuted }]}>{`${done}/${steps.length}`}</Text>
        </View>
        <AnimatedBar progress={progress} color={colors.accentGreen} trackColor={colors.borderSubtle} height={8} style={styles.bar} />
      </View>
      {next.map((step, index) => (
        <ListRow
          key={step.key}
          leading={<IconWell icon={step.icon as never} />}
          title={step.label}
          subtitle={step.hint}
          chevron
          isLast={index === next.length - 1}
          onPress={step.onPress}
        />
      ))}
    </ListCard>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
  eyebrow: { ...typographyKit.eyebrow, fontSize: 11, letterSpacing: 0.6, marginBottom: 2 },
  headRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  headline: { fontSize: 19, lineHeight: 25, flexShrink: 1 },
  count: { ...typographyKit.metaSemibold, fontSize: 13, lineHeight: 18 },
  bar: { marginTop: 12, marginBottom: 6 },
});
