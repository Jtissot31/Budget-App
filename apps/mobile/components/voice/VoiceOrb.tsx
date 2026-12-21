/**
 * Voice waveform — a few monochrome bars that move with the live mic level.
 * Thinking: bars breathe one after another. Silence before auto-stop: bars settle and fade.
 * Kept under the old `VoiceOrb` name so the sheet API stays the same.
 */
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useAppTheme } from '@/lib/themeContext';

/** Per-bar reach: centre bars move most, like a voice envelope. */
const BAR_GAINS = [0.45, 0.75, 1, 0.75, 0.45];
const BAR_WIDTH = 5;
const BAR_GAP = 6;
const MIN_HEIGHT = 6;
const MAX_HEIGHT = 44;

type Props = {
  mode: 'listening' | 'thinking' | 'idle';
  /** 0..1 live mic level. */
  level: number;
  /** 0..1 silence countdown before auto-stop. */
  silenceProgress: number;
};

export function VoiceOrb({ mode, level, silenceProgress }: Props) {
  const { colors } = useAppTheme();
  const smooth = useSharedValue(0);
  const wave = useSharedValue(0);
  const fade = useSharedValue(1);

  useEffect(() => {
    smooth.value = withTiming(mode === 'listening' ? level : 0, { duration: 120, easing: Easing.out(Easing.quad) });
  }, [level, mode, smooth]);

  useEffect(() => {
    fade.value = withTiming(mode === 'listening' ? 1 - silenceProgress * 0.6 : 1, { duration: 160 });
  }, [fade, mode, silenceProgress]);

  useEffect(() => {
    if (mode === 'thinking') {
      wave.value = 0;
      wave.value = withRepeat(withTiming(1, { duration: 1100, easing: Easing.linear }), -1, false);
    } else {
      cancelAnimation(wave);
      wave.value = withTiming(0, { duration: 200 });
    }
  }, [mode, wave]);

  return (
    <View style={styles.row} accessible={false}>
      {BAR_GAINS.map((gain, index) => (
        <Bar
          key={index}
          index={index}
          gain={gain}
          level={smooth}
          wave={wave}
          fade={fade}
          thinking={mode === 'thinking'}
          color={colors.text}
        />
      ))}
    </View>
  );
}

function Bar({
  index,
  gain,
  level,
  wave,
  fade,
  thinking,
  color,
}: {
  index: number;
  gain: number;
  level: SharedValue<number>;
  wave: SharedValue<number>;
  fade: SharedValue<number>;
  thinking: boolean;
  color: string;
}) {
  const style = useAnimatedStyle(() => {
    let amount: number;
    if (thinking) {
      // Travelling bump: each bar peaks in turn.
      const phase = (wave.value * BAR_GAINS.length - index + BAR_GAINS.length) % BAR_GAINS.length;
      amount = Math.max(0, 1 - Math.abs(phase - 1)) * 0.55;
    } else {
      amount = Math.min(1, level.value * 1.4) * gain;
    }
    return {
      height: MIN_HEIGHT + amount * (MAX_HEIGHT - MIN_HEIGHT),
      opacity: thinking ? 0.45 + amount : fade.value,
    };
  });
  return <Animated.View style={[styles.bar, { backgroundColor: color }, style]} />;
}

const styles = StyleSheet.create({
  row: {
    height: MAX_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: BAR_GAP,
  },
  bar: { width: BAR_WIDTH, borderRadius: BAR_WIDTH / 2 },
});
