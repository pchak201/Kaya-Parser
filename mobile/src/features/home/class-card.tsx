import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import type { AppColors } from '@/context/theme-context';
import type { ClassEntry } from '@/features/custom-classes/class-detail-modal';
import { getTypeStyle, parseTimeRange } from '@/features/timetable/time-utils';

type ClassCardProps = {
  item: ClassEntry;
  colors: AppColors;
  isDark: boolean;
  onPress: (entry: ClassEntry) => void;
  isCurrent: boolean;
};

/** Smoothly animated class card */
export const ClassCard = memo(function ClassCard({ item, colors, isDark, onPress, isCurrent }: ClassCardProps) {
  const pressProgress = useSharedValue(0);
  const typeStyle = getTypeStyle(item.type, colors);
  const { start12, end12 } = parseTimeRange(item.time);

  const animatedCardStyle = useAnimatedStyle(() => {
    const scale = interpolate(pressProgress.value, [0, 1], [1, 0.976], Extrapolation.CLAMP);
    const backgroundColor = interpolateColor(
      pressProgress.value,
      [0, 1],
      [colors.card, colors.surfaceMuted]
    );
    const borderColor = interpolateColor(
      pressProgress.value,
      [0, 1],
      [isCurrent ? colors.selectedPill : colors.border, typeStyle.bar]
    );

    return {
      transform: [{ scale }],
      backgroundColor,
      borderColor,
    };
  });

  return (
    <View style={styles.timelineRow}>
      <View style={styles.timeRail}>
        <Text style={[styles.startTime, { color: colors.text }]}>{start12}</Text>
        <Text style={[styles.endTime, { color: colors.mutedText }]}>{end12}</Text>
      </View>

      <View style={styles.railTrack}>
        <View style={[styles.accentLine, { backgroundColor: typeStyle.bar }]} />
      </View>

      <Pressable
        style={styles.cardWrap}
        onPress={() => onPress(item)}
        onPressIn={() => {
          pressProgress.value = withTiming(1, {
            duration: 110,
            easing: Easing.out(Easing.quad),
          });
        }}
        onPressOut={() => {
          pressProgress.value = withTiming(0, {
            duration: 240,
            easing: Easing.out(Easing.cubic),
          });
        }}
        accessibilityRole="button"
        accessibilityLabel={`${item.course_name}, ${start12} to ${end12}, room ${item.room}`}>
        <Animated.View
          style={[
            styles.card,
            {
              shadowColor: colors.shadow,
              shadowOpacity: isDark ? 0.2 : 0.04,
            },
            animatedCardStyle,
          ]}>
            <View style={styles.cardMainRow}>
            <View style={styles.cardMainLeft}>
              <Text style={[styles.courseCode, { color: typeStyle.text }]}>{item.course}</Text>
              <Text style={[styles.courseName, { color: colors.text }]} numberOfLines={2}>
                {item.course_name}
              </Text>
            </View>

            <View style={[styles.roomChip, { backgroundColor: colors.surfaceMuted }]}>
              <Text style={[styles.roomText, { color: colors.text }]}>{item.room}</Text>
            </View>
          </View>

          <View style={[styles.cardFooter, { borderTopColor: colors.border }]}>
            <Text
              style={[styles.faculty, { color: colors.secondaryText }]}
              numberOfLines={1}>
              {item.faculty}
            </Text>
            <View style={[styles.typeBadge, { backgroundColor: typeStyle.bg }]}>
              <Text style={[styles.typeBadgeText, { color: typeStyle.text }]}>{item.is_custom ? 'PERSONAL' : item.type}</Text>
            </View>
          </View>
        </Animated.View>
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  timelineRow: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  timeRail: {
    width: 64,
    justifyContent: 'center',
    alignItems: 'flex-start',
    paddingRight: 8,
  },
  startTime: {
    fontSize: 12.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.2,
  },
  endTime: {
    fontSize: 11,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    marginTop: 3,
  },
  railTrack: {
    width: 3.5,
    marginRight: 10,
    paddingVertical: 12,
  },
  accentLine: {
    flex: 1,
    borderRadius: 2,
  },
  cardWrap: {
    flex: 1,
  },
  card: {
    borderRadius: 15,
    borderWidth: 1,
    padding: 14,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 10,
    elevation: 1,
  },
  cardMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  cardMainLeft: {
    flex: 1,
  },
  courseCode: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  courseName: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
    letterSpacing: -0.2,
  },
  roomChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    alignSelf: 'center',
  },
  roomText: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.25,
    fontVariant: ['tabular-nums'],
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    gap: 8,
  },
  faculty: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
  },
  typeBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  typeBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
});
