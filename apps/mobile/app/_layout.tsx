import 'react-native-gesture-handler';
/** Install web SQLite error guards before boot UI / LogBox mounts. */
import '@/lib/db';
import '../global.css';
import { Stack, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { loadAsync as loadFontAsync } from 'expo-font';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { runAfterInteractions } from '@/lib/runAfterInteractions';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { PortalHost } from '@rn-primitives/portal';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { DMMono_400Regular, DMMono_500Medium } from '@expo-google-fonts/dm-mono';
import { Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold } from '@expo-google-fonts/inter';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { AppBackgroundGradient } from '@/components/AppBackgroundGradient';
import { RootErrorBoundary } from '@/components/RootErrorBoundary';
import { SwipeBackHost } from '@/components/gestures/SwipeBackHost';
import { useInstantPop } from '@/lib/gestures/swipeBackPop';
import { ensureDbReady } from '@/lib/init';
import { preloadVectorIconFonts } from '@/lib/preloadVectorIconFonts';
import { useAppFonts } from '@/lib/useAppFonts';
import { ThemeProvider, useAppTheme } from '@/lib/themeContext';
import { configureSystemTypographyDefaults, configureTypographyDefaults } from '@/lib/typographyDefaults';
import { fontFamilies } from '@/constants/theme';
import { cn } from '@/lib/utils';
import { ToastHost } from '@/components/kit/Toast';
import { preloadCopilotData } from '@/components/copilot/CopilotCard';
import { preloadHomeData } from '@/components/dashboard/ProtoHomeHub';

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

/**
 * Splash stays up until Plus Jakarta is loaded (DB still runs in the background). Rendering
 * earlier laid text out with the system font, then the wider bold font swapped in and got
 * clipped (« Agend », « Demai »). Over a dev tunnel the fonts can take well over 3 s, and text
 * measured before they arrive stays cropped, so the cap is long. A load failure doesn't wait for
 * it (`fontError`); it only guards against a load that hangs.
 */
const FONT_WAIT_MAX_MS = 20_000;

configureTypographyDefaults();
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <RootErrorBoundary>
        <ThemeProvider>
          <ThemedRootShell />
        </ThemeProvider>
      </RootErrorBoundary>
    </GestureHandlerRootView>
  );
}

function ThemedRootShell() {
  const { colors, isLight } = useAppTheme();

  return (
    <SafeAreaProvider style={{ flex: 1, backgroundColor: colors.background }}>
      <View className={cn('flex-1', !isLight && 'dark')} style={{ flex: 1, backgroundColor: colors.background }}>
        <RootLayoutContent />
        <PortalHost />
      </View>
    </SafeAreaProvider>
  );
}

/** Content scrolled to the top must not run through the status bar's clock and icons. */
function StatusBarScrim() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: colors.background }}
    />
  );
}

/** Routes with their own bottom surface: the tab bar, or a sheet over the previous page. */
const ROUTES_WITHOUT_NAV_SCRIM = new Set(['(tabs)', 'add-transaction', 'add-budget-category', 'budget-category', 'payment-detail']);

/** Content scrolled to the bottom must not run under Android's navigation buttons. */
function NavigationBarScrim() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const route = useSegments()[0] as string | undefined;
  if (Platform.OS !== 'android' || (route != null && ROUTES_WITHOUT_NAV_SCRIM.has(route))) return null;
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: insets.bottom, backgroundColor: colors.background }}
    />
  );
}

function RootLayoutContent() {
  const { colors, statusBarStyle } = useAppTheme();
  const [fontWaitExpired, setFontWaitExpired] = useState(false);
  // Critical path fonts only — DM Mono is receipt/articles-only (deferred).
  const [fontsLoaded, fontError] = useAppFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });

  useEffect(() => {
    preloadVectorIconFonts();
    void (async () => {
      try {
        await ensureDbReady();
        console.log('[Boot] database ready');
        // Warm Accueil + Copilote so they open with real content (no empty first frame).
        void Promise.all([preloadHomeData(), preloadCopilotData()]).catch(() => undefined);
      } catch (error) {
        console.warn('[Boot] database init failed', error);
      }
    })();
    const idle = runAfterInteractions(() => {
      void loadFontAsync({
        DMMono_400Regular,
        DMMono_500Medium,
      }).catch((error: unknown) => {
        console.warn('[Boot] deferred DM Mono load failed', error);
      });
    });
    const timer = setTimeout(() => {
      console.log('[Boot] font wait expired — rendering with fallback');
      setFontWaitExpired(true);
    }, Platform.OS === 'web' ? 1_200 : FONT_WAIT_MAX_MS);
    return () => {
      idle.cancel();
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (fontsLoaded) {
      configureTypographyDefaults();
      return;
    }
    if (fontError) {
      configureSystemTypographyDefaults();
    }
  }, [fontsLoaded, fontError]);

  const ready = fontsLoaded || fontError != null || fontWaitExpired;
  const instantPop = useInstantPop();

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <AppBackgroundGradient />
        <StatusBar style={statusBarStyle} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={statusBarStyle} />
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <AppBackgroundGradient />
        <View style={{ flex: 1, zIndex: 1 }}>
          <SwipeBackHost>
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: 'transparent' },
              headerTransparent: true,
              headerTintColor: colors.text,
              headerTitleStyle: {
                fontFamily: fontFamilies.bold,
                fontWeight: 'normal',
                fontSize: 17,
              },
              // Pages slide in from the right, like the swipe that closes them.
              animation: instantPop ? 'none' : 'ios_from_right',
              animationDuration: 300,
              // iOS interactive pop (full-width). Android uses SwipeBackHost.
              gestureEnabled: true,
              fullScreenGestureEnabled: true,
              // Opaque from the first frame: a transparent scene let the screen below
              // (often the last tab, e.g. Wallet) flash through while a detail page opened.
              // Sheets/modals keep their own transparent contentStyle.
              contentStyle: { backgroundColor: colors.background },
            }}
          >
            <Stack.Screen
              name="(tabs)"
              options={{ headerShown: false, gestureEnabled: false }}
            />
            <Stack.Screen
              name="onboarding"
              options={{
                headerShown: false,
                gestureEnabled: false,
                animation: 'fade',
              }}
            />
            <Stack.Screen
              name="add-transaction"
              options={{
                headerShown: false,
                presentation: 'transparentModal',
                animation: 'fade_from_bottom',
                contentStyle: { backgroundColor: 'transparent' },
              }}
            />
            <Stack.Screen
              name="add-budget-category"
              options={{
                headerShown: false,
                presentation: 'transparentModal',
                animation: 'fade_from_bottom',
                contentStyle: { backgroundColor: 'transparent' },
              }}
            />
            <Stack.Screen name="account-detail" options={{ headerShown: false }} />
            <Stack.Screen name="envelope-detail" options={{ headerShown: false }} />
            <Stack.Screen name="merchant-detail" options={{ headerShown: false }} />
            <Stack.Screen name="contact-detail" options={{ headerShown: false }} />
            <Stack.Screen name="merchant-receipts" options={{ headerShown: false }} />
            <Stack.Screen name="wealth-asset-detail" options={{ headerShown: false }} />
            <Stack.Screen name="loan-detail" options={{ headerShown: false }} />
            <Stack.Screen name="loans" options={{ headerShown: false }} />
            <Stack.Screen name="stock" options={{ headerShown: false }} />
            <Stack.Screen name="transaction-detail" options={{ headerShown: false }} />
            <Stack.Screen name="wealth-asset-transactions" options={{ headerShown: false }} />
            <Stack.Screen name="goal-detail" options={{ headerShown: false }} />
            <Stack.Screen name="savings-goal-transactions" options={{ headerShown: false }} />
            <Stack.Screen name="budget-category-transactions" options={{ headerShown: false }} />
            <Stack.Screen name="savings-goals" options={{ headerShown: false }} />
            <Stack.Screen name="transactions-insights" options={{ headerShown: false }} />
            <Stack.Screen name="subscriptions-insights" options={{ headerShown: false }} />
            <Stack.Screen name="copilot" options={{ headerShown: false }} />
            <Stack.Screen name="assistant" options={{ headerShown: false }} />
            <Stack.Screen name="documents-library" options={{ headerShown: false }} />
            <Stack.Screen name="paycheck-allocation" options={{ headerShown: false }} />
            <Stack.Screen name="lucide-icons" options={{ headerShown: false }} />
            <Stack.Screen name="fyn-ui-lab" options={{ headerShown: false }} />
            <Stack.Screen name="account-card-prototypes" options={{ headerShown: false }} />
            <Stack.Screen name="patrimoine" options={{ headerShown: false }} />
            <Stack.Screen name="plans" options={{ headerShown: false }} />
            <Stack.Screen name="scan" options={{ headerShown: false, presentation: 'modal' }} />
            <Stack.Screen name="connect-bank" options={{ headerShown: false, presentation: 'modal', gestureEnabled: false }} />
            <Stack.Screen
              name="budget-category"
              options={{
                headerShown: false,
                presentation: 'transparentModal',
                // The sheet animates itself — no scene transition, nothing flashes behind it.
                animation: 'none',
                contentStyle: { backgroundColor: 'transparent' },
              }}
            />
            <Stack.Screen
              name="payment-detail"
              options={{
                headerShown: false,
                presentation: 'transparentModal',
                // The sheet animates itself — no scene transition, nothing flashes behind it.
                animation: 'none',
                contentStyle: { backgroundColor: 'transparent' },
              }}
            />
            <Stack.Screen name="alert-center" options={{ headerShown: false }} />
            <Stack.Screen name="alert-detail" options={{ headerShown: false }} />
            <Stack.Screen name="alert-types" options={{ headerShown: false }} />
          </Stack>
          </SwipeBackHost>
          <StatusBarScrim />
          <NavigationBarScrim />
          <ToastHost />
        </View>
      </View>
    </>
  );
}
