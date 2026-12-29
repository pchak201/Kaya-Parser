import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider, useAppTheme } from '@/context/theme-context';
import { LoginScreen } from '@/features/auth/login-screen';
import { TimetableProvider, useTimetable } from '@/features/timetable/timetable-context';

function RootNavigator() {
  const { isDark, colors } = useAppTheme();
  const { ready, hasCredentials } = useTimetable();
  const authProgress = useSharedValue(hasCredentials ? 1 : 0);

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background]);

  useEffect(() => {
    if (ready) authProgress.value = withTiming(hasCredentials ? 1 : 0, { duration: 420 });
  }, [ready, hasCredentials, authProgress]);

  const loginStyle = useAnimatedStyle(() => ({
    opacity: 1 - authProgress.value,
    transform: [{ translateY: authProgress.value * -18 }, { scale: 1 - authProgress.value * 0.02 }],
  }));
  const appStyle = useAnimatedStyle(() => ({
    opacity: authProgress.value,
    transform: [{ translateY: (1 - authProgress.value) * 18 }, { scale: 0.98 + authProgress.value * 0.02 }],
  }));

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {ready && (
        <>
          <Animated.View style={[{ flex: 1 }, loginStyle]} pointerEvents={hasCredentials ? 'none' : 'auto'}>
            <LoginScreen />
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, appStyle]} pointerEvents={hasCredentials ? 'auto' : 'none'}>
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.background },
                freezeOnBlur: false,
              }}>
              <Stack.Screen name="index" />
              <Stack.Screen name="settings" options={{ presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' } }} />
            </Stack>
          </Animated.View>
        </>
      )}
    </GestureHandlerRootView>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <TimetableProvider>
          <RootNavigator />
        </TimetableProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
