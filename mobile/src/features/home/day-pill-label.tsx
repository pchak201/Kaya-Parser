import { memo } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { ThemeText as Text, ThemeView as View } from '@/components/theme-transition';
import type { AppColors } from '@/context/theme-context';
import { DAYS } from '@/features/timetable/time-utils';

type DayPillLabelProps = {
  label: string;
  index: number;
  isToday: boolean;
  screenWidth: number;
  translateX: SharedValue<number>;
  colors: AppColors;
};

/** Lightweight GPU-only pill label overlay (opacity only, zero color repaint!) */
export const DayPillLabel = memo(function DayPillLabel({
  label,
  index,
  isToday,
  screenWidth,
  translateX,
  colors,
}: DayPillLabelProps) {
  const activeOpacityStyle = useAnimatedStyle(() => {
    const pos = screenWidth > 0 ? -translateX.value / screenWidth - 1 : index;
    const distance = Math.abs(pos - index);
    const wrappedDistance = Math.min(distance, DAYS.length - distance);
    const active = Math.max(0, Math.min(1, 1 - wrappedDistance));
    return { opacity: active };
  });

  const inactiveOpacityStyle = useAnimatedStyle(() => {
    const pos = screenWidth > 0 ? -translateX.value / screenWidth - 1 : index;
    const distance = Math.abs(pos - index);
    const wrappedDistance = Math.min(distance, DAYS.length - distance);
    const active = Math.max(0, Math.min(1, 1 - wrappedDistance));
    return { opacity: 1 - active };
  });

  return (
    <View style={styles.pillLabelSlot}>
      <Animated.View style={[styles.pillContentLayer, inactiveOpacityStyle]}>
        <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.dayPillText, { color: colors.pillText }]}>{label}</Text>
        {isToday && (
          <View style={[styles.todayDot, { backgroundColor: colors.selectedPill }]} />
        )}
      </Animated.View>

      <Animated.View style={[styles.pillContentLayer, activeOpacityStyle]}>
        <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.dayPillText, { color: '#FFFFFF' }]}>{label}</Text>
        {isToday && (
          <View style={[styles.todayDot, { backgroundColor: 'rgba(255,255,255,0.92)' }]} />
        )}
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  pillLabelSlot: {
    flex: 1,
    position: 'relative',
  },
  pillContentLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayPillText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  todayDot: {
    position: 'absolute',
    bottom: 5,
    width: 4,
    height: 4,
    borderRadius: 2,
  },
});
