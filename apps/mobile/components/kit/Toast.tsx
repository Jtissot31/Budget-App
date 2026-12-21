/**
 * App-wide confirmation toast — slides down from the top, auto-dismisses.
 *
 * Mount `<ToastHost />` once (root layout); call `showToast({...})` from anywhere
 * (e.g. after saving a transaction) for instant, rewarding feedback.
 */
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '@/components/icons/AppIcon';
import { typographyKit } from '@/constants/theme';
import { useAppTheme } from '@/lib/themeContext';

export type ToastOptions = {
  title: string;
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Accent for the icon disc (defaults to green). */
  tone?: string;
  durationMs?: number;
  /** Wait before appearing, e.g. until the sheet that triggered it has finished closing. */
  delayMs?: number;
};

type Listener = (toast: ToastOptions & { id: number }) => void;
const listeners = new Set<Listener>();
let nextId = 1;

export function showToast(options: ToastOptions) {
  const toast = { ...options, id: nextId++ };
  const notify = () => listeners.forEach((listener) => listener(toast));
  if (options.delayMs) setTimeout(notify, options.delayMs);
  else notify();
}

export function ToastHost() {
  const insets = useSafeAreaInsets();
  const { colors, isLight } = useAppTheme();
  const [toast, setToast] = useState<(ToastOptions & { id: number }) | null>(null);
  const progress = useSharedValue(0);
  const latestId = useRef(0);

  useEffect(() => {
    const listener: Listener = (next) => {
      latestId.current = next.id;
      setToast(next);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = toast.id;
    const clear = () => {
      if (latestId.current === id) setToast(null);
    };
    progress.set(0);
    progress.set(
      withSequence(
        withTiming(1, { duration: 280, easing: Easing.out(Easing.back(1.2)) }),
        withDelay(
          toast.durationMs ?? 3200,
          withTiming(0, { duration: 220, easing: Easing.in(Easing.cubic) }, (done) => {
            if (done) runOnJS(clear)();
          }),
        ),
      ),
    );
  }, [progress, toast]);

  const animated = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (progress.value - 1) * 60 }, { scale: 0.94 + progress.value * 0.06 }],
  }));

  if (!toast) return null;
  const tone = toast.tone ?? colors.accentGreen;

  return (
    <View pointerEvents="none" style={[styles.host, { top: insets.top + 8 }]}>
      <Animated.View
        style={[
          styles.toast,
          { backgroundColor: isLight ? '#FFFFFF' : TOAST_DARK, borderColor: `${tone}59` },
          animated,
        ]}
      >
        <View style={[styles.iconDisc, { backgroundColor: `${tone}2E` }]}>
          <AppIcon family="ionicons" name={toast.icon ?? 'checkmark'} size={22} color={tone} />
        </View>
        <View style={styles.copy}>
          {/* Plain Text: FitText measures after mount, which resized the toast mid-animation. */}
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
            {toast.title}
          </Text>
          {toast.subtitle ? (
            <Text style={[styles.subtitle, { color: colors.textMuted }]} numberOfLines={2}>
              {toast.subtitle}
            </Text>
          ) : null}
        </View>
      </Animated.View>
    </View>
  );
}

/** Opaque and a step lighter than the cards, so the toast stands out on a dark page. */
const TOAST_DARK = '#202024';

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 16, right: 16, alignItems: 'center', zIndex: 1000, elevation: 1000 },
  // Full width of the screen (within the margins), so it reads at a glance.
  toast: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 22,
    borderWidth: 1,
    paddingVertical: 16,
    paddingLeft: 14,
    paddingRight: 20,
    maxWidth: 520,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 14,
  },
  iconDisc: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  copy: { flexShrink: 1, minWidth: 0 },
  title: { ...typographyKit.metaSemibold, fontSize: 16, lineHeight: 21 },
  subtitle: { ...typographyKit.metaMedium, fontSize: 14, lineHeight: 19, marginTop: 2 },
});
