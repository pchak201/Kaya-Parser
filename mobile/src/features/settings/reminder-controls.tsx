import { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { ThemeText as Text, ThemeView as View } from '@/components/theme-transition';
import type { AppColors } from '@/context/theme-context';
import { FrostedBackdrop } from '@/features/settings/frosted-backdrop';
import { strings } from '@/i18n/strings';

const TOGGLE_WIDTH = 52;
const TOGGLE_HEIGHT = 30;
const TOGGLE_PADDING = 3;
const KNOB_SIZE = 24;
const KNOB_TRAVEL = TOGGLE_WIDTH - TOGGLE_PADDING * 2 - KNOB_SIZE;

const TOGGLE_SPRING = { damping: 18, stiffness: 260, mass: 0.7 };
const PANEL_OPEN_EASING = Easing.bezier(0.22, 1, 0.36, 1);
const PANEL_CLOSE_EASING = Easing.in(Easing.cubic);

/** Smoothly animated switch that slides its knob and fades the track color. */
export function AnimatedToggle({ value, colors }: { value: boolean; colors: AppColors }) {
  const progress = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    progress.value = withSpring(value ? 1 : 0, TOGGLE_SPRING);
  }, [value, progress]);

  const activeOpacityStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  const knobStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: progress.value * KNOB_TRAVEL },
      // Subtle squish mid-travel, settles back to 1 at either end.
      { scale: 1 + Math.sin(progress.value * Math.PI) * 0.06 },
    ],
  }));

  return (
    <View style={[styles.toggle, { backgroundColor: colors.surfaceMuted }]}>
      <Animated.View
        pointerEvents="none"
        style={[styles.toggleActiveLayer, activeOpacityStyle]}>
        <View style={[styles.toggleActiveLayer, { backgroundColor: colors.selectedPill }]} />
      </Animated.View>
      <Animated.View style={[styles.toggleKnob, knobStyle]} />
    </View>
  );
}

const TIMING_OPTIONS = [5, 10, 15] as const;
const TIMING_TRACK_PADDING = 3;
const TIMING_OPTION_GAP = 8;
const TIMING_SPRING = { damping: 20, stiffness: 210, mass: 0.85 };

function TimingOptionLabel({
  minutes,
  index,
  progress,
  colors,
}: {
  minutes: 5 | 10 | 15;
  index: number;
  progress: SharedValue<number>;
  colors: AppColors;
}) {
  // Cross-fade the label color continuously as the sliding pill travels between options.
  const inactiveOpacityStyle = useAnimatedStyle(() => {
    const active = Math.max(0, Math.min(1, 1 - Math.abs(progress.value - index)));
    return { opacity: 1 - active };
  });
  const activeOpacityStyle = useAnimatedStyle(() => {
    const active = Math.max(0, Math.min(1, 1 - Math.abs(progress.value - index)));
    return { opacity: active };
  });

  return (
    <View style={styles.timingOptionLabelWrap}>
      <Animated.View style={inactiveOpacityStyle}>
        <Text style={[styles.timingOptionText, { color: colors.secondaryText }]}>
          {strings.settings.reminders.optionText(minutes)}
        </Text>
      </Animated.View>
      <Animated.View style={[styles.timingOptionLabelOverlay, activeOpacityStyle]}>
        <Text style={[styles.timingOptionText, { color: '#FFFFFF' }]}>
          {strings.settings.reminders.optionText(minutes)}
        </Text>
      </Animated.View>
    </View>
  );
}

/** Segmented timing selector with a pill that slides smoothly between options. */
function TimingSelector({
  reminderMinutes,
  onSelect,
  colors,
}: {
  reminderMinutes: 5 | 10 | 15;
  onSelect: (minutes: 5 | 10 | 15) => void;
  colors: AppColors;
}) {
  const selectedIndex = Math.max(0, TIMING_OPTIONS.indexOf(reminderMinutes));
  const progress = useSharedValue(selectedIndex);
  const trackWidth = useSharedValue(0);

  useEffect(() => {
    progress.value = withSpring(selectedIndex, TIMING_SPRING);
  }, [selectedIndex, progress]);

  const indicatorStyle = useAnimatedStyle(() => {
    const innerWidth = Math.max(0, trackWidth.value - TIMING_TRACK_PADDING * 2);
    const optionWidth = Math.max(
      0,
      (innerWidth - TIMING_OPTION_GAP * (TIMING_OPTIONS.length - 1)) / TIMING_OPTIONS.length
    );
    // Gentle stretch while gliding between options, settles to normal width at rest.
    const distanceToRest = Math.abs(progress.value - Math.round(progress.value));
    const stretch = 1 + distanceToRest * 0.08;
    return {
      width: optionWidth,
      transform: [
        { translateX: progress.value * (optionWidth + TIMING_OPTION_GAP) },
        { scaleX: stretch },
      ],
    };
  });

  return (
    <View
      style={[styles.timingTrack, { backgroundColor: colors.surfaceMuted }]}
      onLayout={(event) => {
        trackWidth.value = event.nativeEvent.layout.width;
      }}>
      <Animated.View
        pointerEvents="none"
        style={[styles.timingIndicator, indicatorStyle]}>
        <View
          style={[
            styles.timingIndicatorFill,
            {
              backgroundColor: colors.selectedPill,
              shadowColor: colors.selectedPill,
            },
          ]}
        />
      </Animated.View>
      {TIMING_OPTIONS.map((minutes, index) => (
        <Pressable
          key={minutes}
          onPress={() => onSelect(minutes)}
          accessibilityRole="radio"
          accessibilityLabel={strings.settings.reminders.optionLabel(minutes)}
          accessibilityState={{ checked: reminderMinutes === minutes }}
          style={styles.timingOptionPressable}>
          <TimingOptionLabel
            minutes={minutes}
            index={index}
            progress={progress}
            colors={colors}
          />
        </Pressable>
      ))}
    </View>
  );
}

/** Collapsible reminder timing card that expands/collapses smoothly. */
export function ReminderTimingPanel({
  visible,
  reminderMinutes,
  onSelect,
  colors,
  isDark,
}: {
  visible: boolean;
  reminderMinutes: 5 | 10 | 15;
  onSelect: (minutes: 5 | 10 | 15) => void;
  colors: AppColors;
  isDark: boolean;
}) {
  const progress = useSharedValue(visible ? 1 : 0);
  const contentHeight = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      progress.value = withTiming(1, { duration: 320, easing: PANEL_OPEN_EASING });
    } else {
      progress.value = withTiming(0, { duration: 220, easing: PANEL_CLOSE_EASING });
    }
  }, [visible, progress]);

  const collapseStyle = useAnimatedStyle(() => ({
    height: progress.value * contentHeight.value,
    opacity: progress.value,
  }));

  const innerStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.4, 1], [0, 0.7, 1]),
    transform: [{ translateY: interpolate(progress.value, [0, 1], [-10, 0]) }],
  }));

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      accessibilityElementsHidden={!visible}
      style={[styles.collapseOuter, collapseStyle]}>
      <View
        style={styles.collapseContent}
        onLayout={(event) => {
          contentHeight.value = event.nativeEvent.layout.height;
        }}>
        <Animated.View style={innerStyle}>
          <View style={[styles.reminderTiming, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <FrostedBackdrop isDark={isDark} intensity={18} />
            <Text style={[styles.reminderTimingLabel, { color: colors.secondaryText }]}>{strings.settings.reminders.timingLabel}</Text>
            <TimingSelector
              reminderMinutes={reminderMinutes}
              onSelect={onSelect}
              colors={colors}
            />
          </View>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toggle: {
    position: 'relative',
    borderRadius: TOGGLE_HEIGHT / 2,
    height: TOGGLE_HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: TOGGLE_PADDING,
    width: TOGGLE_WIDTH,
  },
  toggleActiveLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: TOGGLE_HEIGHT / 2,
  },
  toggleKnob: {
    backgroundColor: '#FFFFFF',
    borderRadius: KNOB_SIZE / 2,
    height: KNOB_SIZE,
    width: KNOB_SIZE,
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  collapseOuter: {
    overflow: 'hidden',
  },
  collapseContent: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 10,
  },
  reminderTiming: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    padding: 12,
  },
  reminderTimingLabel: {
    fontSize: 12.5,
  },
  timingTrack: {
    flexDirection: 'row',
    gap: TIMING_OPTION_GAP,
    marginTop: 9,
    padding: TIMING_TRACK_PADDING,
    borderRadius: 11,
    position: 'relative',
  },
  timingIndicator: {
    position: 'absolute',
    top: TIMING_TRACK_PADDING,
    bottom: TIMING_TRACK_PADDING,
    left: TIMING_TRACK_PADDING,
  },
  timingIndicatorFill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 8,
    shadowOpacity: 0.28,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  timingOptionLabelWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  timingOptionLabelOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timingOptionPressable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    zIndex: 1,
  },
  timingOptionText: {
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
  },
});
