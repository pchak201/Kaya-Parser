import { BlurTargetView, BlurView } from 'expo-blur';
import { useRef, type ComponentRef } from 'react';
import { StyleSheet } from 'react-native';

import { ThemeView as View } from '@/components/theme-transition';
import { useAppTheme } from '@/context/theme-context';
import { hasNativeBlurSupport } from '@/features/settings/blur-support';

/**
 * Subtle neutral frosted-glass layer for settings cards. Render it as the first
 * (absolutely positioned) child of a card with `overflow: 'hidden'` and a
 * `colors.card` fallback background. Falls back to that solid background on
 * Android versions without native blur support, when Reduce Motion is on, or
 * when "Reduce transparency" is enabled in Settings.
 */
export function FrostedBackdrop({
  isDark,
  intensity = 26,
}: {
  isDark: boolean;
  intensity?: number;
}) {
  const target = useRef<ComponentRef<typeof View>>(null);
  const { reduceTransparency } = useAppTheme();
  const supported = hasNativeBlurSupport() && !reduceTransparency;

  if (!supported) return null;

  return (
    <>
      <BlurTargetView ref={target} style={StyleSheet.absoluteFill} pointerEvents="none">
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: isDark ? '#171923' : '#ECF1FB' },
          ]}
        />
        <View
          style={[
            styles.shape,
            {
              top: -120,
              left: -80,
              backgroundColor: isDark ? '#1E2230' : '#F9FBFF',
            },
          ]}
        />
        <View
          style={[
            styles.shape,
            {
              bottom: -150,
              right: -90,
              backgroundColor: isDark ? '#12141C' : '#D7E1F3',
            },
          ]}
        />
      </BlurTargetView>
      <BlurView
        intensity={intensity}
        blurMethod="dimezisBlurViewSdk31Plus"
        blurTarget={target}
        // A fixed tint avoids an abrupt native blur-tint jump during theme
        // transitions; the animated overlay below carries the theme change.
        tint="default"
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: isDark ? 'rgba(18, 20, 29, 0.34)' : 'rgba(255, 255, 255, 0.31)' },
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
