import * as Haptics from 'expo-haptics';
import { BlurView } from 'expo-blur';
import { useEffect, useRef, type ComponentRef, type RefObject } from 'react';
import { Platform, StyleSheet, Text, type View as RNView } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { ThemePressable as Pressable, ThemeView as View } from '@/components/theme-transition';
import { type AppColors, useAppTheme } from '@/context/theme-context';
import { DOCK_HEIGHT, HORIZONTAL_PADDING } from '@/features/home/home-constants';
import { hasNativeBlurSupport } from '@/features/settings/blur-support';
import { useReducedMotionPreference } from '@/hooks/use-reduced-motion';
import { strings } from '@/i18n/strings';

export function AddClassButton({
  onPress,
  colors,
  isDark,
  blurTarget,
}: {
  onPress: () => void;
  colors: AppColors;
  isDark: boolean;
  blurTarget: RefObject<ComponentRef<typeof RNView> | null>;
}) {
  const { reduceTransparency } = useAppTheme();
  const blurSupported = hasNativeBlurSupport() && !reduceTransparency;
  const reducedMotion = useReducedMotionPreference();
  const scale = useSharedValue(1);
  const tooltipProgress = useSharedValue(0);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pressStyle = useAnimatedStyle(() => {
    if (reducedMotion) return {};
    return { transform: [{ scale: scale.value }] };
  });

  const tooltipStyle = useAnimatedStyle(() => ({
    opacity: tooltipProgress.value,
    transform: reducedMotion ? [] : [{ translateY: (1 - tooltipProgress.value) * 6 }],
  }));

  const clearHideTimer = () => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  };

  const hideTooltip = () => {
    clearHideTimer();
    tooltipProgress.value = reducedMotion ? 0 : withTiming(0, { duration: 160 });
  };

  const handleLongPress = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    clearHideTimer();
    tooltipProgress.value = reducedMotion ? 1 : withTiming(1, { duration: 180 });
    hideTimer.current = setTimeout(() => {
      tooltipProgress.value = reducedMotion ? 0 : withTiming(0, { duration: 160 });
      hideTimer.current = null;
    }, 2600);
  };

  const handlePress = () => {
    hideTooltip();
    onPress();
  };

  useEffect(() => clearHideTimer, []);

  const handlePressIn = () => {
    scale.value = withSpring(0.92, { damping: 16, stiffness: 320, mass: 0.6 });
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, { damping: 14, stiffness: 260, mass: 0.7 });
  };

  return (
    <View style={styles.addClassButtonSlot} pointerEvents="box-none">
      <Animated.View style={pressStyle}>
        <Pressable
          onPress={handlePress}
          onLongPress={handleLongPress}
          delayLongPress={400}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          accessibilityRole="button"
          accessibilityLabel={strings.home.addClassButton.a11yLabel}
          accessibilityHint={strings.home.addClassButton.a11yHint}
          hitSlop={8}
          style={[
            styles.addClassButton,
            {
              backgroundColor: blurSupported ? 'transparent' : colors.selectedPill,
              borderColor: blurSupported
                ? isDark
                  ? 'rgba(255, 255, 255, 0.28)'
                  : 'rgba(255, 255, 255, 0.48)'
                : colors.selectedPill,
              borderWidth: blurSupported ? 1 : 0,
            },
          ]}>
        {blurSupported && (
          <>
            <BlurView
              intensity={42}
              blurMethod="dimezisBlurViewSdk31Plus"
              blurTarget={blurTarget}
              tint="default"
              style={[StyleSheet.absoluteFill, styles.addClassGlass]}
              pointerEvents="none"
            />
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                styles.addClassGlassTint,
                {
                  backgroundColor: isDark
                    ? 'rgba(99, 102, 241, 0.58)'
                    : 'rgba(79, 70, 229, 0.52)',
                },
              ]}
            />
          </>
        )}
        <View pointerEvents="none" style={styles.addClassRing} />
        <View style={styles.addClassIcon}>
          <View pointerEvents="none" style={styles.addClassBarHorizontal} />
          <View pointerEvents="none" style={styles.addClassBarVertical} />
        </View>
        </Pressable>
      </Animated.View>

      <Animated.View pointerEvents="none" style={[styles.tooltip, tooltipStyle]}>
        <Text style={styles.tooltipText}>{strings.home.addClassButton.tooltip}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  addClassButtonSlot: {
    position: 'absolute',
    right: HORIZONTAL_PADDING,
    top: (DOCK_HEIGHT - (DOCK_HEIGHT - 6)) / 2,
    width: 240,
    alignItems: 'flex-end',
    zIndex: 20,
  },
  tooltip: {
    position: 'absolute',
    right: 0,
    bottom: DOCK_HEIGHT + 4,
    maxWidth: 224,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    backgroundColor: 'rgba(20, 22, 37, 0.94)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
    zIndex: 20,
  },
  tooltipText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: -0.1,
    textAlign: 'center',
  },
  addClassButton: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    height: DOCK_HEIGHT - 6,
    width: DOCK_HEIGHT - 6,
  },
  addClassGlass: {
    borderRadius: 999,
    overflow: 'hidden',
  },
  addClassGlassTint: {
    borderRadius: 999,
  },
  addClassRing: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  addClassIcon: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addClassBarHorizontal: {
    position: 'absolute',
    width: 20,
    height: 2.6,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
  },
  addClassBarVertical: {
    position: 'absolute',
    width: 2.6,
    height: 20,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
  },
});
