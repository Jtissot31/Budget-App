import { GlassFab } from '@/components/GlassFab';
import { VoiceCommandIcon } from '@/components/icons/VoiceCommandIcon';
import { VoiceTransactionSheet } from '@/components/VoiceTransactionSheet';
import { AddTransactionFab } from '@/components/tabbar/AddTransactionFab';
import { FabAutoHide } from '@/components/tabbar/FabAutoHide';
import { SpeedDialFab, type SpeedDialAction } from '@/components/tabbar/SpeedDialFab';
import type { RecurringPaymentAddVariant } from '@/components/RecurringPaymentsForm';
import { useShouldHideTabFabs } from '@/components/tabbar/floatingTabBarShared';
import {
  SHOW_TRANSACTIONS_TAB_FABS,
  TRANSACTIONS_FAB_SIZE,
  TRANSACTIONS_FAB_STACK_GAP,
  transactionsFabGlyphColor,
} from '@/constants/fabStyles';
import { uiEvents } from '@/lib/events';
import { resetFabScroll } from '@/lib/fabScrollVisibility';
import { tapHaptic } from '@/lib/haptics';
import { useAppTheme } from '@/lib/themeContext';
import { usePopOnActive } from '@/components/kit/motion';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type TabItem = {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
};

const TABS: TabItem[] = [
  { key: 'Home', label: 'ACCUEIL', icon: 'home-outline', activeIcon: 'home' },
  { key: 'Activity', label: 'ACTIVITÉ', icon: 'receipt-outline', activeIcon: 'receipt' },
  { key: 'Budget', label: 'BUDGET', icon: 'pie-chart-outline', activeIcon: 'pie-chart' },
  { key: 'Agenda', label: 'AGENDA', icon: 'calendar-outline', activeIcon: 'calendar' },
  { key: 'Balance', label: 'COMPTES', icon: 'wallet-outline', activeIcon: 'wallet' },
];

/** Expo-router screen names for the five existing tab destinations. */
const TAB_KEY_TO_ROUTE: Record<string, string> = {
  Home: 'index',
  Activity: 'transactions',
  Budget: 'budgets',
  Agenda: 'goals',
  Balance: 'accounts',
};

const ROUTE_TO_TAB_KEY: Record<string, string> = {
  index: 'Home',
  transactions: 'Activity',
  budgets: 'Budget',
  goals: 'Agenda',
  accounts: 'Balance',
};

interface BottomNavBarProps {
  currentTab: string;
  onTabPress: (tabKey: string) => void;
}

export function BottomNavBar({ currentTab, onTabPress }: BottomNavBarProps) {
  const insets = useSafeAreaInsets();
  const { isLight } = useAppTheme();
  const activeColor = isLight ? '#1C1C21' : '#FFFFFF';
  const inactiveColor = isLight ? '#8E8E9A' : '#71717A';
  const solidFill = Platform.OS !== 'ios';

  return (
    <View
      style={[
        styles.container,
        solidFill && { backgroundColor: isLight ? '#FFFFFF' : '#09090B' },
        { borderTopColor: isLight ? 'rgba(15, 15, 30, 0.06)' : 'rgba(255, 255, 255, 0.06)' },
        // Breathing room above Android's system nav bar (insets alone put the labels right on it).
        { paddingBottom: Math.max(insets.bottom, 4) + 14 },
      ]}
    >
      {Platform.OS === 'ios' ? (
        <BlurView intensity={80} tint={isLight ? 'light' : 'dark'} style={StyleSheet.absoluteFill} />
      ) : null}

      <View style={styles.navRow}>
        {TABS.map((tab) => {
          const isActive = currentTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              activeOpacity={0.7}
              onPress={() => onTabPress(tab.key)}
              style={styles.tabButton}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={tab.label}
            >
              <TabIcon
                name={isActive ? tab.activeIcon : tab.icon}
                active={isActive}
                color={isActive ? activeColor : inactiveColor}
              />
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

/** The icon of the tab you land on gives a small bounce. */
function TabIcon({ name, active, color }: { name: TabItem['icon']; active: boolean; color: string }) {
  const pop = usePopOnActive(active, 1.14, true);
  return (
    <Animated.View style={pop}>
      <Ionicons name={name} size={TAB_ICON_SIZE} color={color} />
    </Animated.View>
  );
}

/**
 * Custom `Tabs` bar. The row is in normal flow so the navigator slot matches the
 * dock and does not leave an empty band above it. Web and Android use a solid fill;
 * iOS blurs the content behind the same row.
 * Voice dictation: a mic FAB on Home (alone) and on Activity (above « + »); one sheet for both.
 */
export function AppBottomTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const pathname = usePathname();
  const { colors } = useAppTheme();
  const hideTabFabs = useShouldHideTabFabs(pathname);
  /** Tab bar height = distance from the screen bottom to the FABs' baseline. */
  const [hostHeight, setHostHeight] = useState(0);
  const [agendaManaging, setAgendaManaging] = useState(false);
  const activeRouteName = state.routes[state.index]?.name ?? '';
  const currentTab = ROUTE_TO_TAB_KEY[activeRouteName] ?? '';
  const showVoice =
    SHOW_TRANSACTIONS_TAB_FABS && activeRouteName === 'transactions' && !hideTabFabs;
  const showHomeVoice = activeRouteName === 'index' && !hideTabFabs;
  const [voiceOpen, setVoiceOpen] = useState(false);

  const showAgendaAdd = activeRouteName === 'goals' && !hideTabFabs && !agendaManaging;

  useEffect(() => {
    resetFabScroll();
  }, [activeRouteName]);

  useEffect(() => uiEvents.subscribeVoiceTransaction(() => setVoiceOpen(true)), []);

  useEffect(() => uiEvents.subscribeAgendaManageFabState((state) => setAgendaManaging(state.managing)), []);

  const onTabPress = (tabKey: string) => {
    const routeName = TAB_KEY_TO_ROUTE[tabKey];
    if (!routeName) return;
    const route = state.routes.find((item) => item.name === routeName);
    if (!route) return;

    // SDK 58 tab bars get `emitter` + `navigateToTab` instead of `navigation`.
    const event = emitter.emit({
      type: 'tabPress',
      target: route.key,
      canPreventDefault: true,
    });
    if (event.defaultPrevented) return;
    if (state.routes[state.index]?.key === route.key) return;

    tapHaptic();
    navigateToTab(route.key);
  };

  const onVoicePress = () => {
    tapHaptic();
    uiEvents.requestVoiceTransaction();
  };

  return (
    <View
      pointerEvents="box-none"
      collapsable={false}
      style={styles.host}
      onLayout={(event) => setHostHeight(event.nativeEvent.layout.height)}
    >
      {showVoice ? (
        <FabAutoHide>
          <AddTransactionFab
            style={styles.addFab}
            bottomOffset={hostHeight + FAB_RIGHT_GAP_BOTTOM + TRANSACTIONS_FAB_SIZE + TRANSACTIONS_FAB_STACK_GAP}
            rightOffset={FAB_RIGHT}
          />
          <GlassFab
            onPress={onVoicePress}
            accessibilityLabel="Commande vocale"
            style={styles.voiceFab}
          >
            <VoiceCommandIcon size={22} color={transactionsFabGlyphColor(colors)} />
          </GlassFab>
        </FabAutoHide>
      ) : null}
      {showHomeVoice ? (
        <FabAutoHide>
          <GlassFab
            onPress={onVoicePress}
            accessibilityLabel="Ajouter une transaction à la voix"
            style={styles.homeVoiceFab}
          >
            <VoiceCommandIcon size={22} color={transactionsFabGlyphColor(colors)} />
          </GlassFab>
        </FabAutoHide>
      ) : null}
      {showAgendaAdd ? (
        <FabAutoHide>
          <SpeedDialFab
            actions={AGENDA_ADD_ACTIONS}
            accessibilityLabel="Ajouter un paiement récurrent"
            onChoose={uiEvents.requestNewRecurringPayment}
            style={styles.voiceFab}
            bottomOffset={hostHeight + FAB_RIGHT_GAP_BOTTOM}
            rightOffset={FAB_RIGHT}
          />
        </FabAutoHide>
      ) : null}
      <BottomNavBar currentTab={currentTab} onTabPress={onTabPress} />
      <VoiceTransactionSheet visible={voiceOpen} onClose={() => setVoiceOpen(false)} />
    </View>
  );
}

const AGENDA_ADD_ACTIONS: SpeedDialAction<RecurringPaymentAddVariant>[] = [
  { key: 'income', label: 'Revenu récurrent', icon: 'trending-up' },
  { key: 'bill', label: 'Facture récurrente', icon: 'document-text-outline' },
  { key: 'subscription', label: 'Abonnement', icon: 'repeat' },
];

const FAB_RIGHT = 20;
/** Smaller glyphs read calmer and leave room around each tab. */
const TAB_ICON_SIZE = 24;
const FAB_RIGHT_GAP_BOTTOM = 12;

const styles = StyleSheet.create({
  host: {
    width: '100%',
    backgroundColor: 'transparent',
  },
  container: {
    width: '100%',
    // Hairline instead of a hard 1 px rule, and more air above the icons.
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 14,
    overflow: 'hidden',
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    maxWidth: 480,
    alignSelf: 'center',
    width: '100%',
    paddingHorizontal: 20,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    minHeight: 48,
  },
  // « + » sits one FAB + gap above the voice button.
  addFab: {
    position: 'absolute',
    right: FAB_RIGHT,
    bottom: '100%',
    marginBottom: FAB_RIGHT_GAP_BOTTOM + TRANSACTIONS_FAB_SIZE + TRANSACTIONS_FAB_STACK_GAP,
    zIndex: 2,
  },
  // Home: alone, so lifted into the thumb's natural arc instead of hugging the tab bar.
  homeVoiceFab: {
    position: 'absolute',
    right: FAB_RIGHT,
    bottom: '100%',
    marginBottom: FAB_RIGHT_GAP_BOTTOM + 72,
    zIndex: 2,
  },
  voiceFab: {
    position: 'absolute',
    right: FAB_RIGHT,
    bottom: '100%',
    marginBottom: FAB_RIGHT_GAP_BOTTOM,
    zIndex: 2,
  },
});
