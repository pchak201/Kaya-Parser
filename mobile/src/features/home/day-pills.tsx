import { BlurTargetView, BlurView } from 'expo-blur';
import { memo, useEffect, useRef, type ComponentRef } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { ThemePressable as Pressable, ThemeView as View, themeColorTransition } from '@/components/theme-transition';
import { type AppColors, useAppTheme } from '@/context/theme-context';
import { DayPillLabel } from '@/features/home/day-pill-label';
import { HORIZONTAL_PADDING, PILL_GAP } from '@/features/home/home-constants';
import { hasNativeBlurSupport } from '@/features/settings/blur-support';
import { DAYS } from '@/features/timetable/time-utils';
import { strings } from '@/i18n/strings';

const SHORT_DAYS = strings.days.firstLetters;
const DAY_LABELS = strings.days.short.map((day) => day.toUpperCase());

/** Rich frosted-glass backdrop sized for the small day pills. */
function DayPillGlass({
  isDark,
  active = false,
  glassSupported,
}: {
  isDark: boolean;
  active?: boolean;
  glassSupported: boolean;
}) {
  const target = useRef<ComponentRef<typeof View>>(null);

  if (!glassSupported) return null;

  const palette = active
    ? isDark
      ? {
          base: '#5B5FE0',
          highlight: '#8E99F3',
          accent: '#4338CA',
          accent2: '#6E72E8',
          overlay: 'rgba(99, 102, 241, 0.34)',
        }
      : {
          base: '#4F46E5',
          highlight: '#818CF8',
          accent: '#3730A3',
          accent2: '#6366F1',
          overlay: 'rgba(79, 70, 229, 0.36)',
        }
    : isDark
      ? {
          base: '#1D202F',
          highlight: '#2A3048',
          accent: '#222A45',
          accent2: '#1F3140',
          overlay: 'rgba(17, 19, 29, 0.28)',
        }
      : {
          base: '#E4EAF6',
          highlight: '#FFFFFF',
          accent: '#C2D0F1',
          accent2: '#C4E0F2',
          overlay: 'rgba(255, 255, 255, 0.2)',
        };

  return (
    <>
      <BlurTargetView ref={target} style={StyleSheet.absoluteFill} pointerEvents="none">
        <View style={[StyleSheet.absoluteFill, { backgroundColor: palette.base }]} />
        <View
          style={[
            styles.glassBlob,
            styles.blobHighlight,
            { backgroundColor: palette.highlight },
          ]}
        />
        <View
          style={[
            styles.glassBlob,
            styles.blobAccent,
            { backgroundColor: palette.accent },
          ]}
        />
        <View
          style={[
            styles.glassBlob,
            styles.blobAccent2,
            { backgroundColor: palette.accent2 },
          ]}
        />
      </BlurTargetView>
      <BlurView
        intensity={active ? 32 : 40}
        blurMethod="dimezisBlurViewSdk31Plus"
        blurTarget={target}
        tint="default"
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: palette.overlay }]}
      />
    </>
  );
}

type DayPillsProps = {
  colors: AppColors;
  isDark: boolean;
  screenWidth: number;
  translateX: SharedValue<number>;
  todayIndex: number;
  selectedIndex: number;
  reducedMotion: boolean;
  /** Day indexes that currently have a class in progress (highlighted with a pulse). */
  liveDayIndexes: number[];
  onSelectDay: (index: number) => void;
};

const DayPills = memo(function DayPills({
  colors,
  isDark,
  screenWidth,
  translateX,
  todayIndex,
  selectedIndex,
  reducedMotion,
  liveDayIndexes,
  onSelectDay,
}: DayPillsProps) {
  const { reduceTransparency } = useAppTheme();
  const liveDayKey = liveDayIndexes.join(',');
  const totalGaps = PILL_GAP * (DAYS.length - 1);
  const pillWidth = Math.max(0, (screenWidth - HORIZONTAL_PADDING * 2 - totalGaps) / DAYS.length);
  const pillStep = pillWidth + PILL_GAP;
  const glassSupported = hasNativeBlurSupport() && !reduceTransparency;
  const glassBorder = glassSupported
    ? isDark
      ? 'rgba(255, 255, 255, 0.12)'
      : 'rgba(91, 105, 136, 0.32)'
    : colors.border;

  const hasLive = liveDayKey.length > 0;

  // Continuous pulse for the day that currently has a class in progress.
  // 0 = dot at its smallest, 1 = dot at its largest.
  const livePulse = useSharedValue(0);
  const liveVisibility = useSharedValue(hasLive ? 1 : 0);

  useEffect(() => {
    if (!hasLive) return;
    cancelAnimation(livePulse);
    if (reducedMotion) {
      livePulse.value = 1;
      return;
    }
    livePulse.value = 1;
    livePulse.value = withRepeat(
      withTiming(0, { duration: 1200, easing: Easing.inOut(Easing.cubic) }),
      -1,
      true
    );
  }, [hasLive, reducedMotion, livePulse]);

  // Enter smoothly while live. On exit, shrink the dot's current size straight
  // to nothing and fade the ring in the same 300ms window — no extra cycles,
  // no JS-thread reads, all handled on the UI thread.
  useEffect(() => {
    cancelAnimation(liveVisibility);
    if (hasLive) {
      if (reducedMotion) {
        liveVisibility.value = 1;
        return;
      }
      liveVisibility.value = withTiming(1, {
        duration: 220,
        easing: Easing.out(Easing.cubic),
      });
      return;
    }

    if (reducedMotion) {
      cancelAnimation(livePulse);
      livePulse.value = 0;
      liveVisibility.value = 0;
      return;
    }

    // Assigning a new timing replaces the running pulse from its current value.
    livePulse.value = withTiming(0, {
      duration: 300,
      easing: Easing.out(Easing.cubic),
    });
    liveVisibility.value = withTiming(0, {
      duration: 300,
      easing: Easing.in(Easing.cubic),
    });
  }, [hasLive, reducedMotion, liveVisibility, livePulse]);

  const pillIndicatorStyle = useAnimatedStyle(() => {
    if (screenWidth <= 0) return { opacity: 1, transform: [{ translateX: 0 }, { scaleX: 1 }] };
    const progress = -translateX.value / screenWidth - 1;
    const clamped = Math.max(0, Math.min(DAYS.length - 1, progress));
    // Subtle liquid stretch peaking at midpoint between two pills
    const midDistance = Math.abs((progress - Math.floor(progress)) - 0.5) * 2;
    const stretch = reducedMotion ? 1 : interpolate(midDistance, [0, 1], [1.06, 1], Extrapolation.CLAMP);
    let x = clamped;
    let opacity = 1;
    if (progress > DAYS.length - 1) {
      x = DAYS.length - 1;
      opacity = Math.max(0, 1 - (progress - (DAYS.length - 1)));
    } else if (progress < 0) {
      x = 0;
      opacity = Math.max(0, 1 + progress);
    }

    return {
      opacity,
      transform: [{ translateX: x * pillStep }, { scaleX: stretch }],
    };
  });

  const wrapIndicatorStyle = useAnimatedStyle(() => {
    if (screenWidth <= 0) return { opacity: 0 };
    const progress = -translateX.value / screenWidth - 1;
    const midDistance = Math.abs((progress - Math.floor(progress)) - 0.5) * 2;
    const stretch = reducedMotion ? 1 : interpolate(midDistance, [0, 1], [1.06, 1], Extrapolation.CLAMP);
    let x = 0;
    let opacity = 0;
    if (progress > DAYS.length - 1) {
      x = 0;
      opacity = Math.min(1, Math.max(0, progress - (DAYS.length - 1)));
    } else if (progress < 0) {
      x = DAYS.length - 1;
      opacity = Math.min(1, Math.max(0, -progress));
    }

    return {
      opacity,
      transform: [{ translateX: x * pillStep }, { scaleX: stretch }],
    };
  });

  // Pulsing ring + dot drawn above the selected-day indicator so it is always visible.
  const liveRingStyle = useAnimatedStyle(() => {
    const pulseOpacity = reducedMotion
      ? 1
      : interpolate(livePulse.value, [0, 1], [0.35, 1], Extrapolation.CLAMP);
    return { opacity: liveVisibility.value * pulseOpacity };
  });
  const liveDotStyle = useAnimatedStyle(() => {
    const pulseScale = reducedMotion
      ? 1
      : interpolate(livePulse.value, [0, 1], [0.75, 1.25], Extrapolation.CLAMP);
    return {
      transform: [{ scale: pulseScale * liveVisibility.value }],
      opacity: liveVisibility.value,
    };
  });

  return (
    <View style={styles.dayBar}>
      <View
        style={styles.dayBarInner}
        accessibilityRole="tablist"
        accessibilityLabel={strings.home.dayPills.tablistA11y}>
        {DAYS.map((day, index) => (
          <Pressable
            key={day}
            onPress={() => onSelectDay(index)}
            accessibilityRole="tab"
            accessibilityLabel={strings.home.dayPills.dayA11y(day, todayIndex === index)}
            accessibilityHint={strings.home.dayPills.dayHint(day)}
            accessibilityState={{
              selected: selectedIndex === index,
            }}
            containerStyle={styles.dayPillSlot}
            style={[
              styles.dayPill,
              {
                backgroundColor: glassSupported ? 'transparent' : colors.card,
                borderColor: glassBorder,
              },
            ]}>
            <DayPillGlass isDark={isDark} glassSupported={glassSupported} />
          </Pressable>
        ))}

        {pillWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activeDayIndicator,
              {
                width: pillWidth,
                backgroundColor: glassSupported ? 'transparent' : colors.selectedPill,
                borderColor: glassSupported
                  ? isDark
                    ? 'rgba(255, 255, 255, 0.24)'
                    : 'rgba(255, 255, 255, 0.58)'
                  : colors.selectedPill,
                shadowColor: colors.selectedPill,
                shadowOpacity: isDark ? 0.5 : 0.35,
                shadowRadius: 10,
                shadowOffset: { width: 0, height: 4 },
              },
              themeColorTransition,
              pillIndicatorStyle,
            ]}>
            <View style={styles.indicatorGlassClip} pointerEvents="none">
              <DayPillGlass isDark={isDark} active glassSupported={glassSupported} />
            </View>
          </Animated.View>
        )}

        {pillWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activeDayIndicator,
              {
                width: pillWidth,
                backgroundColor: glassSupported ? 'transparent' : colors.selectedPill,
                borderColor: glassSupported
                  ? isDark
                    ? 'rgba(255, 255, 255, 0.24)'
                    : 'rgba(255, 255, 255, 0.58)'
                  : colors.selectedPill,
                shadowColor: colors.selectedPill,
                shadowOpacity: isDark ? 0.5 : 0.35,
                shadowRadius: 10,
                shadowOffset: { width: 0, height: 4 },
              },
              themeColorTransition,
              wrapIndicatorStyle,
            ]}>
            <View style={styles.indicatorGlassClip} pointerEvents="none">
              <DayPillGlass isDark={isDark} active glassSupported={glassSupported} />
            </View>
          </Animated.View>
        )}

        {pillWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.liveRing,
              {
                width: pillWidth,
                left: todayIndex * pillStep,
                borderColor: '#FFFFFF',
              },
              liveRingStyle,
            ]}>
            <Animated.View style={[styles.liveDot, liveDotStyle]} />
          </Animated.View>
        )}

        <View
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={styles.pillLabelsRow}>
          {DAYS.map((day, index) => (
            <DayPillLabel
              key={day}
              label={screenWidth < 360 ? SHORT_DAYS[index] : DAY_LABELS[index]}
              index={index}
              isToday={todayIndex === index}
              screenWidth={screenWidth}
              translateX={translateX}
              colors={colors}
            />
          ))}
        </View>
      </View>
    </View>
  );
});

export { DayPills };

const styles = StyleSheet.create({
  dayBar: {
    paddingHorizontal: HORIZONTAL_PADDING,
    marginBottom: 14,
  },
  dayBarInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: PILL_GAP,
    position: 'relative',
  },
  activeDayIndicator: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: 12,
    borderWidth: 1,
    zIndex: 1,
  },
  indicatorGlassClip: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 11,
    overflow: 'hidden',
  },
  dayPillSlot: {
    flex: 1,
    position: 'relative',
  },
  dayPill: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  liveRing: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: 12,
    borderWidth: 2,
    zIndex: 3,
  },
  liveDot: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#22C55E',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  glassBlob: {
    position: 'absolute',
  },
  blobHighlight: {
    width: 34,
    height: 34,
    borderRadius: 17,
    top: -11,
    left: -7,
  },
  blobAccent: {
    width: 32,
    height: 32,
    borderRadius: 16,
    bottom: -13,
    right: -9,
  },
  blobAccent2: {
    width: 24,
    height: 24,
    borderRadius: 12,
    top: 13,
    right: -2,
  },
  pillLabelsRow: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
    gap: PILL_GAP,
    zIndex: 4,
    elevation: 4,
  },
});
