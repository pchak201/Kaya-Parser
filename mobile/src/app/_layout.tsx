import { Stack } from 'expo-router';
import { BlurTargetView } from 'expo-blur';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useRef, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider, useAppTheme } from '@/context/theme-context';
import { LoginScreen } from '@/features/auth/login-screen';
import { TimetableProvider, useTimetable } from '@/features/timetable/timetable-context';

function RootNavigator() {
  const { isDark, colors } = useAppTheme();
  const { ready, loginVisible, hideLogin } = useTimetable();
  const blurTarget = useRef<ComponentRef<typeof View>>(null);

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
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
            <Stack.Screen name="settings" options={{ presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' } }} />
          </Stack>
        </Animated.View>
        </BlurTargetView>
      )}
      <LoginScreen visible={ready && loginVisible} onClose={hideLogin} blurTarget={blurTarget} />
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
