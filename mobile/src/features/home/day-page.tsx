import { memo, useMemo } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { ThemePressable as Pressable, ThemeText as Text, ThemeView as View } from '@/components/theme-transition';
import type { AppColors } from '@/context/theme-context';
import type { ClassEntry } from '@/features/custom-classes/class-detail-modal';
import { ClassCard } from '@/features/home/class-card';
import { FrostedBackdrop } from '@/features/settings/frosted-backdrop';
import { DAYS, formatDaySummary, parseTimeRange } from '@/features/timetable/time-utils';
import { strings } from '@/i18n/strings';

type DayPageProps = {
  index: number;
  position: number;
  screenWidth: number;
  translateX: SharedValue<number>;
  reducedMotion: boolean;
  dayClasses: ClassEntry[];
  /** Index of the live class in `dayClasses`, or -1 when none is in progress. */
  liveClassIndex: number;
  hasCredentials: boolean;
  colors: AppColors;
  isDark: boolean;
  onPressClass: (entry: ClassEntry) => void;
  onLogin: () => void;
};

/** Depth-carousel day page (GPU-only scale, translateY, and opacity = silky 120Hz!) */
export const DayPage = memo(function DayPage({
  index,
  position,
  screenWidth,
  translateX,
  reducedMotion,
  dayClasses,
  liveClassIndex,
  colors,
  isDark,
  onPressClass,
  hasCredentials,
  onLogin,
}: DayPageProps) {
  const summary = useMemo(
    () => (hasCredentials ? formatDaySummary(dayClasses) : strings.home.dayPage.summaryLocked),
    [dayClasses, hasCredentials],
  );
  const dayRange = dayClasses.length > 0
    ? strings.time.dayRange(
        parseTimeRange(dayClasses[0].time).start12,
        parseTimeRange(dayClasses[dayClasses.length - 1].time).end12,
      )
    : '';

  const depthStyle = useAnimatedStyle(() => {
    if (reducedMotion || screenWidth <= 0) return {};
    const pos = -translateX.value / screenWidth;
    const distance = Math.abs(pos - position);
    const clamped = Math.min(1, distance);

    return {
      opacity: interpolate(clamped, [0, 1], [1, 0.35], Extrapolation.CLAMP),
      transform: [
        { scale: interpolate(clamped, [0, 1], [1, 0.935], Extrapolation.CLAMP) },
        { translateY: interpolate(clamped, [0, 1], [0, 10], Extrapolation.CLAMP) },
      ],
    };
  });

  return (
    <Animated.View style={[{ width: screenWidth, flex: 1 }, depthStyle]}>
      <View style={[styles.stickySummary, { backgroundColor: colors.background }]}>
        <View
          style={styles.summaryRow}
          accessible
          accessibilityRole="summary"
          accessibilityLabel={strings.home.dayPage.summaryA11y(DAYS[index], summary, dayRange)}>
          <Text style={[styles.summaryText, { color: colors.secondaryText }]}>{summary}</Text>
          {dayClasses.length > 0 && (
            <Text style={[styles.summaryRange, { color: colors.mutedText }]}>
              {strings.time.dayRangeShort(
                parseTimeRange(dayClasses[0].time).start12,
                parseTimeRange(dayClasses[dayClasses.length - 1].time).end12,
              )}
            </Text>
          )}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.pageContent}
        showsVerticalScrollIndicator={false}
        bounces
        alwaysBounceVertical
        overScrollMode="always"
        decelerationRate="fast"
        removeClippedSubviews>
        {dayClasses.length === 0 ? (
          !hasCredentials ? (
            <Pressable
              onPress={onLogin}
              accessibilityRole="button"
              accessibilityLabel={strings.home.dayPage.lockedA11y}
              style={[
                styles.emptyState,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  shadowColor: colors.shadow,
                  shadowOpacity: isDark ? 0.22 : 0.06,
                },
              ]}>
              <FrostedBackdrop isDark={isDark} intensity={18} />
              <View
                pointerEvents="none"
                style={[styles.emptyOrb, styles.emptyOrbTop, { backgroundColor: colors.accentSoft }]}
              />
              <View
                pointerEvents="none"
                style={[styles.emptyOrb, styles.emptyOrbBottom, { backgroundColor: colors.surfaceMuted }]}
              />
              <View style={styles.emptyContent}>
                <View style={[styles.emptyIcon, { backgroundColor: colors.accentSoft }]}>
                  <View style={[styles.lockShackle, { borderColor: colors.selectedPill }]} />
                  <View style={[styles.lockBody, { backgroundColor: colors.selectedPill }]} />
                </View>
                <Text style={[styles.emptyEyebrow, { color: colors.accentText }]}>{strings.home.dayPage.lockedEyebrow}</Text>
                <Text style={[styles.emptyTitle, { color: colors.text }]}>{strings.home.dayPage.lockedTitle}</Text>
                <Text style={[styles.emptyText, { color: colors.emptyText }]}>
                  {strings.home.dayPage.lockedText}
                </Text>
              </View>
            </Pressable>
          ) : (
            <View
              style={[
                styles.emptyState,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  shadowColor: colors.shadow,
                  shadowOpacity: isDark ? 0.22 : 0.06,
                },
              ]}>
              <FrostedBackdrop isDark={isDark} intensity={18} />
              <View
                pointerEvents="none"
                style={[styles.emptyOrb, styles.emptyOrbTop, { backgroundColor: colors.accentSoft }]}
              />
              <View
                pointerEvents="none"
                style={[styles.emptyOrb, styles.emptyOrbBottom, { backgroundColor: colors.surfaceMuted }]}
              />
              <View style={styles.emptyContent}>
                <View style={[styles.emptyIcon, { backgroundColor: colors.accentSoft }]}>
                  <View style={[styles.calendarFrame, { borderColor: colors.selectedPill }]}>
                    <View style={[styles.calendarDivider, { backgroundColor: colors.selectedPill }]} />
                    <Text style={[styles.calendarCheck, { color: colors.selectedPill }]}>✓</Text>
                  </View>
                  <View style={[styles.calendarRing, styles.calendarRingLeft, { backgroundColor: colors.selectedPill }]} />
                  <View style={[styles.calendarRing, styles.calendarRingRight, { backgroundColor: colors.selectedPill }]} />
                </View>
                <Text style={[styles.emptyEyebrow, { color: colors.accentText }]}>{strings.home.dayPage.openDayEyebrow}</Text>
                <Text style={[styles.emptyTitle, { color: colors.text }]}>{strings.home.dayPage.openDayTitle}</Text>
                <Text style={[styles.emptyText, { color: colors.emptyText }]}>
                  {strings.home.dayPage.openDayText}
                </Text>
              </View>
            </View>
          )
        ) : (
          dayClasses.map((item, classIndex) => (
            <ClassCard
              key={`${item.day}-${item.time}-${item.course}`}
              item={item}
              colors={colors}
              isDark={isDark}
              onPress={onPressClass}
              isCurrent={classIndex === liveClassIndex}
            />
          ))
        )}
      </ScrollView>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  stickySummary: {
    paddingBottom: 2,
  },
  summaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 10,
    rowGap: 2,
    marginBottom: 14,
    paddingHorizontal: 14,
  },
  summaryText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
    flexShrink: 1,
  },
  summaryRange: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  pageContent: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 124,
  },
  emptyState: {
    alignItems: 'center',
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    paddingHorizontal: 28,
    paddingVertical: 44,
    marginTop: 6,
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 20,
    elevation: 2,
  },
  emptyOrb: {
    position: 'absolute',
    borderRadius: 999,
  },
  emptyOrbTop: {
    width: 152,
    height: 152,
    top: -76,
    right: -54,
  },
  emptyOrbBottom: {
    width: 176,
    height: 176,
    bottom: -104,
    left: -66,
  },
  emptyContent: {
    alignItems: 'center',
    zIndex: 1,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  calendarFrame: {
    width: 36,
    height: 32,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarDivider: {
    position: 'absolute',
    top: 7,
    left: 1,
    right: 1,
    height: 1.5,
    opacity: 0.35,
  },
  calendarCheck: {
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 17,
    marginTop: 7,
  },
  calendarRing: {
    position: 'absolute',
    top: 12,
    width: 2.5,
    height: 7,
    borderRadius: 1.25,
  },
  calendarRingLeft: {
    left: 21,
  },
  calendarRingRight: {
    right: 21,
  },
  lockShackle: {
    position: 'absolute',
    top: 14,
    left: 23,
    width: 18,
    height: 15,
    borderWidth: 3,
    borderBottomWidth: 0,
    borderTopLeftRadius: 9,
    borderTopRightRadius: 9,
  },
  lockBody: {
    position: 'absolute',
    top: 27,
    left: 19,
    width: 26,
    height: 21,
    borderRadius: 6,
  },
  emptyEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.4,
    marginBottom: 6,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  emptyText: {
    fontSize: 13.5,
    lineHeight: 19,
    marginTop: 6,
    maxWidth: 240,
    textAlign: 'center',
  },
});
