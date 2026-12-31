import { BlurTargetView, BlurView } from 'expo-blur';
import { useRef, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import type { AppColors } from '@/context/theme-context';
import { DayPillLabel } from '@/features/home/day-pill-label';
import { HORIZONTAL_PADDING, PILL_GAP } from '@/features/home/home-constants';
import { DAYS } from '@/features/timetable/time-utils';

const SHORT_DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
const DAY_LABELS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;

/** Rich frosted-glass backdrop sized for the small day pills. */
function DayPillGlass({ isDark, active = false }: { isDark: boolean; active?: boolean }) {
  const target = useRef<ComponentRef<typeof View>>(null);
  const supported = Platform.OS !== 'android' || Number(Platform.Version) >= 31;

  if (!supported) return null;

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
          base: '#EEF1FA',
          highlight: '#FFFFFF',
          accent: '#D9E1F8',
          accent2: '#DCEEF9',
          overlay: 'rgba(255, 255, 255, 0.42)',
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
        tint={isDark ? 'dark' : 'light'}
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
  onSelectDay: (index: number) => void;
};

export function DayPills({
  colors,
  isDark,
  screenWidth,
  translateX,
  todayIndex,
  onSelectDay,
}: DayPillsProps) {
  const totalGaps = PILL_GAP * (DAYS.length - 1);
  const pillWidth = Math.max(0, (screenWidth - HORIZONTAL_PADDING * 2 - totalGaps) / DAYS.length);
  const pillStep = pillWidth + PILL_GAP;
  const glassSupported = Platform.OS !== 'android' || Number(Platform.Version) >= 31;
  const glassBorder = glassSupported
    ? isDark
      ? 'rgba(255, 255, 255, 0.12)'
      : 'rgba(255, 255, 255, 0.78)'
    : colors.border;

  const pillIndicatorStyle = useAnimatedStyle(() => {
    if (screenWidth <= 0) return { opacity: 1, transform: [{ translateX: 0 }, { scaleX: 1 }] };
    const progress = -translateX.value / screenWidth - 1;
    const clamped = Math.max(0, Math.min(DAYS.length - 1, progress));
    // Subtle liquid stretch peaking at midpoint between two pills
    const midDistance = Math.abs((progress - Math.floor(progress)) - 0.5) * 2;
    const stretch = interpolate(midDistance, [0, 1], [1.06, 1], Extrapolation.CLAMP);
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
    const stretch = interpolate(midDistance, [0, 1], [1.06, 1], Extrapolation.CLAMP);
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

  return (
    <View style={styles.dayBar}>
      <View style={styles.dayBarInner}>
        {DAYS.map((day, index) => (
          <Pressable
            key={day}
            onPress={() => onSelectDay(index)}
            accessibilityRole="tab"
            accessibilityLabel={day}
            style={[
              styles.dayPill,
              {
                backgroundColor: glassSupported ? 'transparent' : colors.card,
                borderColor: glassBorder,
              },
            ]}>
            <DayPillGlass isDark={isDark} />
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
                    : 'rgba(255, 255, 255, 0.38)'
                  : colors.selectedPill,
                shadowColor: colors.selectedPill,
                shadowOpacity: isDark ? 0.5 : 0.35,
                shadowRadius: 10,
                shadowOffset: { width: 0, height: 4 },
              },
              pillIndicatorStyle,
            ]}>
            <View style={styles.indicatorGlassClip} pointerEvents="none">
              <DayPillGlass isDark={isDark} active />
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
                    : 'rgba(255, 255, 255, 0.38)'
                  : colors.selectedPill,
                shadowColor: colors.selectedPill,
                shadowOpacity: isDark ? 0.5 : 0.35,
                shadowRadius: 10,
                shadowOffset: { width: 0, height: 4 },
              },
              wrapIndicatorStyle,
            ]}>
            <View style={styles.indicatorGlassClip} pointerEvents="none">
              <DayPillGlass isDark={isDark} active />
            </View>
          </Animated.View>
        )}

        <View pointerEvents="none" style={styles.pillLabelsRow}>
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
}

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
  dayPill: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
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
