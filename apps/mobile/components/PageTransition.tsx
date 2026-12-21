import type { ReactNode } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { PAGE_PADDING_HORIZONTAL } from '@/constants/theme';
import { useAppTheme } from '@/lib/themeContext';

type PageTransitionProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Kept for callers; pages no longer animate here. */
  animate?: boolean;
};

/**
 * Page shell: opaque background from the first frame. Web: horizontal margin on an inner shell.
 *
 * No enter animation: the navigator already slides the page in, and sections use `Reveal`.
 * The tree never changes with focus. It used to swap a static shell for an animated one on
 * focus / blur, which remounted the whole page on every open and every back.
 */
export function PageTransition({ children, style }: PageTransitionProps) {
  const { colors } = useAppTheme();
  return (
    <View style={[{ flex: 1, backgroundColor: colors.background }, style]} collapsable={false}>
      {Platform.OS === 'web' ? (
        <View style={{ flex: 1, marginHorizontal: PAGE_PADDING_HORIZONTAL, minWidth: 0 }}>{children}</View>
      ) : (
        children
      )}
    </View>
  );
}
