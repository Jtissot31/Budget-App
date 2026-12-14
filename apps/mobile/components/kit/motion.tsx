/**
 * Motion primitives — one consistent feel across the app.
 *
 * - `PressScale`    spring scale-down on press (replaces flat opacity feedback)
 * - `Reveal`        fade + rise on mount, staggered by `index`
 * - `AnimatedBar`   progress fill that grows from 0 when it mounts / changes
 * - `useCountUp`    eases a number toward its target (hero amounts)
 *
 * One timing for every fill (bars, rings): they start once the card has faded in, so the
 * eye sees the card, then the progress growing. A block only reveals once: a Reveal inside
 * another Reveal renders as is (no double fade).
 */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle, type PressableProps } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

const SPRING = { damping: 18, stiffness: 320, mass: 0.6 };

/** Shared timings. */
export const MOTION = {
  reveal: { duration: 380, easing: Easing.out(Easing.cubic) },
  /** Gap between staggered blocks, and the last index that still waits. */
  stagger: 55,
  maxStagger: 6,
  fill: { duration: 900, easing: Easing.out(Easing.cubic) },
  /** Fills wait for their card to be mostly visible. */
  fillDelay: 180,
} as const;

/* ───────────────────────── PressScale ───────────────────────── */

type PressScaleProps = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  /**
   * Style for the outer touch target. `style` lands on the inner animated view, so a tile with
   * `flex: 1` only fills its grid cell when the target stretches too — pass `{ flex: 1 }` here.
   */
  containerStyle?: StyleProp<ViewStyle>;
  /** Scale while pressed (0.97 rows, 0.94 buttons). */
  scaleTo?: number;
  children: ReactNode;
};

export function PressScale({ style, containerStyle, scaleTo = 0.97, children, onPressIn, onPressOut, ...rest }: PressScaleProps) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      {...rest}
      style={containerStyle}
      onPressIn={(e) => {
        scale.set(withSpring(scaleTo, SPRING));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.set(withSpring(1, SPRING));
        onPressOut?.(e);
      }}
    >
      <Animated.View style={[style, animated]}>{children}</Animated.View>
    </Pressable>
  );
}

/**
 * Spring press feedback for components that must keep their own (static) Pressable style.
 * Spread the handlers on the Pressable and put `animatedStyle` on an inner `Animated.View`.
 */
export function usePressScale(scaleTo = 0.95) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return {
    animatedStyle,
    onPressIn: () => scale.set(withSpring(scaleTo, SPRING)),
    onPressOut: () => scale.set(withSpring(1, SPRING)),
  };
}

/**
 * Bouncy pop (1 → `peak` → 1) every time `active` turns true — tab icons, selections.
 * `skipInitial`: no pop for an item that is already active when it mounts.
 */
export function usePopOnActive(active: boolean, peak = 1.18, skipInitial = false) {
  const scale = useSharedValue(1);
  const mounted = useRef(false);
  useEffect(() => {
    const first = !mounted.current;
    mounted.current = true;
    if (!active || (first && skipInitial)) return;
    scale.set(
      withSequence(
        withTiming(peak, { duration: 120, easing: Easing.out(Easing.quad) }),
        withSpring(1, { damping: 9, stiffness: 260, mass: 0.6 }),
      ),
    );
  }, [active, peak, scale, skipInitial]);
  return useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
}

/* ───────────────────────── Reveal ───────────────────────── */

const InsideReveal = createContext(false);

export function Reveal({
  index = 0,
  children,
  style,
}: {
  index?: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const nested = useContext(InsideReveal);
  const progress = useSharedValue(nested ? 1 : 0);
  useEffect(() => {
    if (nested) return;
    progress.value = withDelay(Math.min(index, MOTION.maxStagger) * MOTION.stagger, withTiming(1, MOTION.reveal));
  }, [index, nested, progress]);
  const animated = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 14 }],
  }));
  if (nested) return <View style={style}>{children}</View>;
  return (
    <InsideReveal.Provider value>
      <Animated.View style={[style, animated]}>{children}</Animated.View>
    </InsideReveal.Provider>
  );
}

/* ───────────────────────── AnimatedBar ───────────────────────── */

export function AnimatedBar({
  progress,
  color,
  trackColor,
  height = 4,
  delay = 0,
  style,
}: {
  progress: number;
  color: string;
  trackColor: string;
  height?: number;
  delay?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const clamped = Math.max(0, Math.min(1, progress));
  const fill = useSharedValue(0);
  useEffect(() => {
    fill.value = withDelay(MOTION.fillDelay + delay, withTiming(clamped, MOTION.fill));
  }, [clamped, delay, fill]);
  const animated = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));
  return (
    <View
      style={[
        { height, borderRadius: height / 2, overflow: 'hidden', backgroundColor: trackColor },
        style,
      ]}
    >
      <Animated.View style={[{ height: '100%', borderRadius: height / 2, backgroundColor: color }, animated]} />
    </View>
  );
}

/**
 * Drop-in animated replacement for a static `<View style={{ width: 'N%' }} />` fill:
 * keeps the caller's styling, grows the width from 0 on mount and eases on change.
 */
export function AnimatedFill({
  progress,
  style,
  delay = 0,
}: {
  /** 0..1 */
  progress: number;
  style?: StyleProp<ViewStyle>;
  delay?: number;
}) {
  const clamped = Math.max(0, Math.min(1, progress));
  const fill = useSharedValue(0);
  useEffect(() => {
    fill.value = withDelay(MOTION.fillDelay + delay, withTiming(clamped, MOTION.fill));
  }, [clamped, delay, fill]);
  const animated = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));
  return <Animated.View style={[style, animated]} />;
}

/* ───────────────────────── useCountUp ───────────────────────── */

/** Eases from the previous value to `target` over `duration` ms (JS-driven, one number). */
export function useCountUp(target: number, duration = 800): number {
  const [value, setValue] = useState(target);
  const fromRef = useRef(target);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    const from = fromRef.current;
    if (from === target) return;
    const start = Date.now();
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      const eased = 1 - Math.pow(1 - t, 4);
      const next = from + (target - from) * eased;
      setValue(next);
      if (t < 1) frameRef.current = requestAnimationFrame(tick);
      else fromRef.current = target;
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
      fromRef.current = target;
    };
  }, [duration, target]);

  return value;
}
