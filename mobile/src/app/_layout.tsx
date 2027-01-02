import { Stack } from 'expo-router';
import { BlurTargetView } from 'expo-blur';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { THEME_TRANSITION_MS, ThemeView } from '@/components/theme-transition';
import { ErrorBoundary } from '@/components/error-boundary';
import { ThemeProvider, useAppTheme } from '@/context/theme-context';
import { LoginScreen } from '@/features/auth/login-screen';
import { TimetableProvider, useTimetable } from '@/features/timetable/timetable-context';

function RootNavigator() {
  const { isDark, colors, reducedMotion } = useAppTheme();
  const { ready, loginVisible, hideLogin } = useTimetable();
  const blurTarget = useRef<ComponentRef<typeof View>>(null);
  const [statusBarDark, setStatusBarDark] = useState(isDark);
  const prevIsDark = useRef(isDark);
  const themeFlash = useSharedValue(0);

  // Flash a full-screen overlay when the theme switches so every element can
  // snap to its new colors underneath without a visible "phased" transition.
  useEffect(() => {
    if (prevIsDark.current === isDark) return;
    prevIsDark.current = isDark;
    if (reducedMotion) return;
    const d = Math.round(THEME_TRANSITION_MS / 2);
    themeFlash.value = withTiming(1, { duration: d });
    const timeout = setTimeout(() => {
      themeFlash.value = withTiming(0, { duration: d });
    }, d);
    return () => clearTimeout(timeout);
  }, [isDark, reducedMotion, themeFlash]);

  useEffect(() => {
    // Wait until the app colors are most of the way through their fade before
    // flipping system bar icons, so they never briefly sit on the wrong color.
    const timeout = setTimeout(
      () => setStatusBarDark(isDark),
      reducedMotion ? 0 : Math.round(THEME_TRANSITION_MS / 2)
    );
    return () => clearTimeout(timeout);
  }, [isDark, reducedMotion]);

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeView
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}
      />
      <StatusBar style={statusBarDark ? 'light' : 'dark'} />
      {ready && (
        <BlurTargetView ref={blurTarget} style={StyleSheet.absoluteFill}>
        <Animated.View style={StyleSheet.absoluteFill}>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.background },
              freezeOnBlur: false,
            }}>
            <Stack.Screen name="index" />
          </Stack>
        </Animated.View>
        </BlurTargetView>
      )}
      <LoginScreen visible={ready && loginVisible} onClose={hideLogin} blurTarget={blurTarget} />
      {/* Theme flash overlay: covers the screen during light/dark switches so
          every element can snap to its new colors underneath invisibly. */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: colors.background,
            opacity: interpolate(themeFlash.value, [0, 0.25, 0.75, 1], [0, 1, 1, 0], Extrapolation.CLAMP),
          },
        ]}
      />
    </GestureHandlerRootView>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <TimetableProvider>
          <ErrorBoundary>
            <RootNavigator />
          </ErrorBoundary>
        </TimetableProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
