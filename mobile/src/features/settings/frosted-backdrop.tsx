import { BlurTargetView, BlurView } from 'expo-blur';
import { useRef, type ComponentRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

/**
 * Subtle neutral frosted-glass layer for settings cards. Render it as the first
 * (absolutely positioned) child of a card with `overflow: 'hidden'` and a
 * `colors.card` fallback background. Falls back to that solid background on
 * Android versions without native blur support.
 */
export function FrostedBackdrop({
  isDark,
  intensity = 26,
}: {
  isDark: boolean;
  intensity?: number;
}) {
  const target = useRef<ComponentRef<typeof View>>(null);
  const supported = Platform.OS !== 'android' || Number(Platform.Version) >= 31;

  if (!supported) return null;

  return (
    <>
      <BlurTargetView ref={target} style={StyleSheet.absoluteFill} pointerEvents="none">
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: isDark ? '#171923' : '#F8F9FD' },
          ]}
        />
        <View
          style={[
            styles.shape,
            {
              top: -120,
              left: -80,
              backgroundColor: isDark ? '#1E2230' : '#FFFFFF',
            },
          ]}
        />
        <View
          style={[
            styles.shape,
            {
              bottom: -150,
              right: -90,
              backgroundColor: isDark ? '#12141C' : '#EDEFF7',
            },
          ]}
        />
      </BlurTargetView>
      <BlurView
        intensity={intensity}
        blurMethod="dimezisBlurViewSdk31Plus"
        blurTarget={target}
        tint={isDark ? 'dark' : 'light'}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: isDark ? 'rgba(23, 25, 35, 0.22)' : 'rgba(255, 255, 255, 0.2)' },
        ]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  shape: {
    position: 'absolute',
    width: 240,
    height: 240,
    borderRadius: 120,
  },
});
