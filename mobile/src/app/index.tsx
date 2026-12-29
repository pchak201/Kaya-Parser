import * as Haptics from 'expo-haptics';
import { BlurTargetView } from 'expo-blur';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  ActivityIndicator,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ClassDetailModal, ClassEntry } from '@/features/custom-classes/class-detail-modal';
import { AddClassModal } from '@/features/custom-classes/add-class-modal';
import { SettingsView, StudentProfile } from '@/features/settings/settings-view';
import { AppColors, useAppTheme } from '@/context/theme-context';
import { useTimetable, TimetableClass } from '@/features/timetable/timetable-context';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const SHORT_DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
const DAY_LABELS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
type Day = (typeof DAYS)[number];
type ActiveTab = 'home' | 'settings';

const HORIZONTAL_PADDING = 18;
const PILL_GAP = 6;
const TAB_SPRING = { damping: 24, stiffness: 300, mass: 0.75 };
const DOCK_PADDING = 5;
const DOCK_TAB_WIDTH = 108;

// Silky exponential ease-out curve (industry standard iOS-like glide)
const SNAP_EASING = Easing.bezier(0.22, 1, 0.36, 1);

function formatTo12Hour(hhmm: string) {
  const [hRaw, mRaw] = hhmm.split(':').map(Number);
  const hours = hRaw || 0;
  const minutes = mRaw || 0;
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  const minStr = minutes.toString().padStart(2, '0');
  return `${hour12}:${minStr} ${suffix}`;
}

function parseTimeRange(time: string) {
  const range = time.split('|')[1]?.trim() ?? time;
  const [startRaw = '00:00', endRaw = '00:00'] = range.split('-').map((s) => s.trim());
  const [sh, sm] = startRaw.split(':').map(Number);
  const [eh, em] = endRaw.split(':').map(Number);
  const startMinutes = (sh || 0) * 60 + (sm || 0);
  const endMinutes = (eh || 0) * 60 + (em || 0);
  return {
    start12: formatTo12Hour(startRaw),
    end12: formatTo12Hour(endRaw),
    startMinutes,
    endMinutes,
  };
}

function clockFromMinutes(value: number) {
  const hour = Math.floor(value / 60).toString().padStart(2, '0');
  const minute = (value % 60).toString().padStart(2, '0');
  return `${hour}:${minute}`;
}

function fullLabEntry(entry: ClassEntry, allClasses: ClassEntry[]) {
  if (entry.type.toUpperCase() !== 'LAB') return entry;

  const matching = allClasses
    .filter((item) =>
      item.type.toUpperCase() === 'LAB' &&
      item.day === entry.day &&
      item.course_name === entry.course_name &&
      item.course === entry.course &&
      item.room === entry.room &&
      item.faculty === entry.faculty
    )
    .sort((a, b) => parseTimeRange(a.time).startMinutes - parseTimeRange(b.time).startMinutes);

  const selectedIndex = matching.findIndex((item) => item.time === entry.time);
  if (selectedIndex < 0) return entry;

  let first = selectedIndex;
  let last = selectedIndex;
  while (first > 0) {
    const previous = parseTimeRange(matching[first - 1].time);
    const current = parseTimeRange(matching[first].time);
    if (previous.endMinutes !== current.startMinutes) break;
    first -= 1;
  }
  while (last < matching.length - 1) {
    const current = parseTimeRange(matching[last].time);
    const next = parseTimeRange(matching[last + 1].time);
    if (current.endMinutes !== next.startMinutes) break;
    last += 1;
  }

  const start = parseTimeRange(matching[first].time).startMinutes;
  const end = parseTimeRange(matching[last].time).endMinutes;
  return { ...entry, time: `LAB | ${clockFromMinutes(start)}-${clockFromMinutes(end)}` };
}

function getLiveIndexes(classes: ClassEntry[], isToday: boolean) {
  if (!isToday) return { currentIndex: -1, nextIndex: -1, progress: 0 };
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  let nextIndex = -1;
  let currentIndex = -1;
  let progress = 0;
  classes.forEach((item, index) => {
    const { startMinutes, endMinutes } = parseTimeRange(item.time);
    if (nowMinutes >= startMinutes && nowMinutes < endMinutes) {
      currentIndex = index;
      progress = (nowMinutes - startMinutes) / Math.max(1, endMinutes - startMinutes);
    } else if (nextIndex === -1 && startMinutes > nowMinutes) {
      nextIndex = index;
    }
  });
  return { currentIndex, nextIndex, progress };
}

function getTypeStyle(type: string, colors: AppColors) {
  const key = type.toUpperCase() as keyof AppColors['types'];
  return colors.types[key] ?? colors.types.DEFAULT;
}

function formatTodayHeader() {
  return new Date().toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function formatGreeting(fullName?: string) {
  const hour = new Date().getHours();
  let prefix = 'Good evening';
  if (hour >= 5 && hour < 12) prefix = 'Good morning';
  else if (hour >= 12 && hour < 17) prefix = 'Good afternoon';

  const firstName = fullName?.trim().split(/\s+/)[0];
  return firstName ? `${prefix}, ${firstName}` : prefix;
}

function formatLastSynced(value?: string) {
  if (!value) return 'Not synced yet';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Last sync unavailable';
  return `Last synced ${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} at ${date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}

function formatDaySummary(entries: ClassEntry[]) {
  if (entries.length === 0) return 'Free day';
  const totalMinutes = entries.reduce((sum, item) => {
    const { startMinutes, endMinutes } = parseTimeRange(item.time);
    return sum + Math.max(0, endMinutes - startMinutes);
  }, 0);
  let labCount = 0;
  let classCount = 0;
  let lastLabEnd = -1;

  [...entries]
    .sort((a, b) => parseTimeRange(a.time).startMinutes - parseTimeRange(b.time).startMinutes)
    .forEach((item) => {
      const { startMinutes, endMinutes } = parseTimeRange(item.time);
      if (item.type.toUpperCase() === 'LAB') {
        // Consecutive timetable rows belonging to one lab count as one lab.
        if (startMinutes > lastLabEnd) labCount += 1;
        lastLabEnd = Math.max(lastLabEnd, endMinutes);
      } else {
        classCount += 1;
      }
    });

  const hours = totalMinutes / 60;
  const durationLabel = Number.isInteger(hours)
    ? `${hours} ${hours === 1 ? 'hour' : 'hours'}`
    : `${hours.toFixed(1)} hours`;
  const labLabel = `${labCount} ${labCount === 1 ? 'lab' : 'labs'}`;
  const classLabel = `${classCount} ${classCount === 1 ? 'class' : 'classes'}`;
  let countLabel = classLabel;
  if (labCount > 0 && classCount > 0) countLabel = `${labLabel} and ${classLabel}`;
  else if (labCount > 0) countLabel = labLabel;
  return `${countLabel} · ${durationLabel}`;
}

function triggerHaptic() {
  if (Platform.OS !== 'web') {
    Haptics.selectionAsync().catch(() => {});
  }
}

/** Logarithmic resistance helper for buttery edge rubber-banding */
function rubberBand(overshoot: number, dimension: number) {
  'worklet';
  const k = Math.max(120, dimension * 0.35);
  return Math.sign(overshoot) * k * Math.log(1 + Math.abs(overshoot) / k);
}

/** Crisp minimalist home icon */
function HomeIcon({ color }: { color: string }) {
  return (
    <View style={navIconStyles.wrap}>
      <View
        style={[
          navIconStyles.roof,
          { borderLeftColor: color, borderTopColor: color },
        ]}
      />
      <View style={[navIconStyles.base, { borderColor: color }]} />
    </View>
  );
}

/** Crisp minimalist sliders icon for Settings */
function SlidersIcon({ color, bg }: { color: string; bg: string }) {
  return (
    <View style={navIconStyles.slidersWrap}>
      <View style={[navIconStyles.line, { backgroundColor: color }]}>
        <View style={[navIconStyles.knob, { backgroundColor: bg, borderColor: color, left: 2 }]} />
      </View>
      <View style={[navIconStyles.line, { backgroundColor: color }]}>
        <View style={[navIconStyles.knob, { backgroundColor: bg, borderColor: color, right: 2 }]} />
      </View>
    </View>
  );
}

const navIconStyles = StyleSheet.create({
  wrap: {
    width: 16,
    height: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roof: {
    width: 9,
    height: 9,
    borderLeftWidth: 1.8,
    borderTopWidth: 1.8,
    transform: [{ rotate: '45deg' }, { translateY: 2.5 }, { translateX: 2.5 }],
  },
  base: {
    width: 10.5,
    height: 7.5,
    borderWidth: 1.6,
    borderTopWidth: 0,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    marginTop: -2,
  },
  slidersWrap: {
    width: 15,
    height: 12,
    justifyContent: 'space-between',
    paddingVertical: 1,
  },
  line: {
    height: 1.6,
    borderRadius: 1,
    justifyContent: 'center',
  },
  knob: {
    position: 'absolute',
    width: 5.5,
    height: 5.5,
    borderRadius: 3,
    borderWidth: 1.4,
  },
});

/** Lightweight GPU-only pill label overlay (opacity only, zero color repaint!) */
type DayPillLabelProps = {
  label: string;
  index: number;
  isToday: boolean;
  screenWidth: number;
  translateX: ReturnType<typeof useSharedValue<number>>;
  colors: AppColors;
};

const DayPillLabel = memo(function DayPillLabel({
  label,
  index,
  isToday,
  screenWidth,
  translateX,
  colors,
}: DayPillLabelProps) {
  const activeOpacityStyle = useAnimatedStyle(() => {
    const pos = screenWidth > 0 ? -translateX.value / screenWidth : index;
    const active = Math.max(0, Math.min(1, 1 - Math.abs(pos - index)));
    return { opacity: active };
  });

  const inactiveOpacityStyle = useAnimatedStyle(() => {
    const pos = screenWidth > 0 ? -translateX.value / screenWidth : index;
    const active = Math.max(0, Math.min(1, 1 - Math.abs(pos - index)));
    return { opacity: 1 - active };
  });

  return (
    <View style={styles.pillLabelSlot}>
      <Animated.View style={[styles.pillContentLayer, inactiveOpacityStyle]}>
        <Text style={[styles.dayPillText, { color: colors.pillText }]}>{label}</Text>
        {isToday && (
          <View style={[styles.todayDot, { backgroundColor: colors.selectedPill }]} />
        )}
      </Animated.View>

      <Animated.View style={[styles.pillContentLayer, activeOpacityStyle]}>
        <Text style={[styles.dayPillText, { color: '#FFFFFF' }]}>{label}</Text>
        {isToday && (
          <View style={[styles.todayDot, { backgroundColor: 'rgba(255,255,255,0.92)' }]} />
        )}
      </Animated.View>
    </View>
  );
});

/** Smoothly animated class card */
type ClassCardProps = {
  item: ClassEntry;
  colors: AppColors;
  isDark: boolean;
  onPress: (entry: ClassEntry) => void;
  isCurrent: boolean;
  isNext: boolean;
};

const ClassCard = memo(function ClassCard({ item, colors, isDark, onPress, isCurrent, isNext }: ClassCardProps) {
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
            {isNext && (
              <View style={[styles.liveLabel, { backgroundColor: colors.accentSoft }]}>
                <View style={[styles.liveDot, { backgroundColor: colors.accentText }]} />
                <Text style={[styles.liveLabelText, { color: colors.accentText }]}>UP NEXT</Text>
              </View>
            )}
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

/** Depth-carousel day page (GPU-only scale, translateY, and opacity = silky 120Hz!) */
type DayPageProps = {
  index: number;
  screenWidth: number;
  translateX: ReturnType<typeof useSharedValue<number>>;
  dayClasses: ClassEntry[];
  isToday: boolean;
  hasCredentials: boolean;
  colors: AppColors;
  isDark: boolean;
  onPressClass: (entry: ClassEntry) => void;
  onLogin: () => void;
};

const DayPage = memo(function DayPage({
  index,
  screenWidth,
  translateX,
  dayClasses,
  colors,
  isDark,
  onPressClass,
  isToday,
  hasCredentials,
  onLogin,
}: DayPageProps) {
  const summary = useMemo(() => hasCredentials ? formatDaySummary(dayClasses) : 'Timetable locked', [dayClasses, hasCredentials]);
  const live = useMemo(() => getLiveIndexes(dayClasses, isToday), [dayClasses, isToday]);

  const depthStyle = useAnimatedStyle(() => {
    if (screenWidth <= 0) return {};
    const pos = -translateX.value / screenWidth;
    const distance = Math.abs(pos - index);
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
        <View style={styles.summaryRow}>
          <Text style={[styles.summaryText, { color: colors.secondaryText }]}>{summary}</Text>
          {dayClasses.length > 0 && (
            <Text style={[styles.summaryRange, { color: colors.mutedText }]}>
              {parseTimeRange(dayClasses[0].time).start12} –{' '}
              {parseTimeRange(dayClasses[dayClasses.length - 1].time).end12}
            </Text>
          )}
        </View>

        {isToday && live.nextIndex >= 0 && (
          <View style={[styles.nextBanner, { backgroundColor: colors.accentSoft }]}>
            <Text style={[styles.nextBannerTitle, { color: colors.accentText }]}>Up next</Text>
            <Text style={[styles.nextBannerText, { color: colors.text }]} numberOfLines={1}>
              {dayClasses[live.nextIndex].course} · starts at {parseTimeRange(dayClasses[live.nextIndex].time).start12} · {dayClasses[live.nextIndex].room}
            </Text>
          </View>
        )}
      </View>
      <ScrollView
        contentContainerStyle={styles.pageContent}
        showsVerticalScrollIndicator={false}
        bounces
        alwaysBounceVertical
        overScrollMode="always"
        decelerationRate="fast">
        {dayClasses.length === 0 ? (
          !hasCredentials ? (
          <Pressable
            onPress={onLogin}
            accessibilityRole="button"
            accessibilityLabel="Log in to view timetable"
            style={[
              styles.emptyState,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}>
            <View style={[styles.lockBadge, { backgroundColor: colors.surfaceMuted }]}>
              <View style={[styles.lockShackle, { borderColor: colors.mutedText }]} />
              <View style={[styles.lockBody, { backgroundColor: colors.mutedText }]} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>Login to view timetable</Text>
            <Text style={[styles.emptyText, { color: colors.emptyText }]}>
              Your schedule will appear here after you sign in.
            </Text>
          </Pressable>
          ) : (
          <View
            style={[
              styles.emptyState,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}>
            <View style={[styles.emptyBadge, { backgroundColor: colors.surfaceMuted }]}>
              <View style={[styles.emptyDash, { backgroundColor: colors.mutedText }]} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>Nothing scheduled</Text>
            <Text style={[styles.emptyText, { color: colors.emptyText }]}>Enjoy the open day and recharge.</Text>
          </View>
          )
        ) : (
          dayClasses.map((item) => (
            <ClassCard
              key={`${item.day}-${item.time}-${item.course}`}
              item={item}
              colors={colors}
              isDark={isDark}
              onPress={onPressClass}
              isCurrent={index === live.currentIndex}
              isNext={index === live.nextIndex}
            />
          ))
        )}
      </ScrollView>
    </Animated.View>
  );
});

export default function HomeScreen() {
  const { colors, isDark } = useAppTheme();
  const { data, classes, hasCredentials, showLogin, deleteCustomClass, refresh, syncing, syncStatus, syncNotice, error } = useTimetable();
  const { width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const todayIndex = new Date().getDay();
  const [selectedClass, setSelectedClass] = useState<ClassEntry | null>(null);
  const [addClassVisible, setAddClassVisible] = useState(false);
  const [editingClass, setEditingClass] = useState<TimetableClass | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const detailBlurTarget = useRef<ComponentRef<typeof View>>(null);

  // Single GPU-only transform value for the entire pager (0 .. 6)
  const currentIndexShared = useSharedValue(todayIndex);
  const translateX = useSharedValue(-todayIndex * screenWidth);
  const dragStartX = useSharedValue(-todayIndex * screenWidth);
  const tabProgress = useSharedValue(0);

  const profile = data as unknown as StudentProfile;

  // Compute exact pill width for the single sliding GPU indicator
  const totalGaps = PILL_GAP * (DAYS.length - 1);
  const pillWidth = Math.max(0, (screenWidth - HORIZONTAL_PADDING * 2 - totalGaps) / DAYS.length);
  const pillStep = pillWidth + PILL_GAP;

  const classesByDay = useMemo(() => {
    const grouped: Record<Day, ClassEntry[]> = {
      Sunday: [],
      Monday: [],
      Tuesday: [],
      Wednesday: [],
      Thursday: [],
      Friday: [],
      Saturday: [],
    };

    for (const entry of classes) {
      if (entry.day in grouped) {
        grouped[entry.day as Day].push(entry as ClassEntry);
      }
    }

    for (const day of DAYS) {
      grouped[day].sort(
        (a, b) => parseTimeRange(a.time).startMinutes - parseTimeRange(b.time).startMinutes
      );
    }

    return grouped;
  }, [classes]);

  // Keep translateX aligned if screen width changes (e.g. orientation/split-screen)
  useEffect(() => {
    if (screenWidth > 0) {
      translateX.value = -currentIndexShared.value * screenWidth;
    }
  }, [screenWidth, translateX, currentIndexShared]);

  const handlePressClass = useCallback((entry: ClassEntry) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setSelectedClass(fullLabEntry(entry, classes));
  }, [classes]);

  const handleEditClass = useCallback((entry: ClassEntry) => {
    setSelectedClass(null);
    setTimeout(() => {
      setEditingClass(entry as TimetableClass);
      setAddClassVisible(true);
    }, 230);
  }, []);

  const handleDeleteClass = useCallback(async (entry: ClassEntry) => {
    const deleteId = entry.custom_id ?? `${entry.day}|${entry.time}|${entry.room}|${entry.course_name}`;
    // Close the detail sheet immediately so it cannot briefly reappear while storage updates.
    setSelectedClass(null);
    await deleteCustomClass(deleteId);
  }, [deleteCustomClass]);

  const handleSwitchTab = useCallback(
    (tab: ActiveTab) => {
      if (tab === activeTab) return;
      triggerHaptic();
      setActiveTab(tab);
      tabProgress.value = withSpring(tab === 'settings' ? 1 : 0, TAB_SPRING);
    },
    [activeTab, tabProgress]
  );

  const onDaySettled = useCallback(() => {
    triggerHaptic();
  }, []);

  // Low-force, logarithmic rubber-band pan gesture (pure GPU translateX = 120Hz!)
  const panGesture = useMemo(() => {
    const minX = -(DAYS.length - 1) * screenWidth;
    const maxX = 0;

    return Gesture.Pan()
      .activeOffsetX([-8, 8])
      .failOffsetY([-12, 12])
      .onStart(() => {
        dragStartX.value = translateX.value;
      })
      .onUpdate((event) => {
        const nextX = dragStartX.value + event.translationX;

        if (nextX > maxX) {
          translateX.value = maxX + rubberBand(nextX - maxX, screenWidth);
        } else if (nextX < minX) {
          translateX.value = minX + rubberBand(nextX - minX, screenWidth);
        } else {
          translateX.value = nextX;
        }
      })
      .onEnd((event) => {
        if (screenWidth <= 0) return;

        const current = currentIndexShared.value;
        const dx = event.translationX;
        const vx = event.velocityX;

        // Low-force threshold: just 18% drag OR gentle flick (220 px/s)
        const distanceThreshold = screenWidth * 0.18;
        const velocityThreshold = 220;

        let target = current;
        if (dx < -distanceThreshold || vx < -velocityThreshold) {
          target = Math.min(DAYS.length - 1, current + 1);
        } else if (dx > distanceThreshold || vx > velocityThreshold) {
          target = Math.max(0, current - 1);
        }

        const didChange = target !== current;
        currentIndexShared.value = target;

        // Dynamic duration scaled logarithmically by velocity for natural glide
        const speedFactor = Math.min(1, Math.abs(vx) / 2200);
        const duration = Math.round(280 - speedFactor * 100);

        translateX.value = withTiming(
          -target * screenWidth,
          { duration, easing: SNAP_EASING },
          (finished) => {
            if (finished && didChange) {
              runOnJS(onDaySettled)();
            }
          }
        );
      });
  }, [screenWidth, translateX, dragStartX, currentIndexShared, onDaySettled]);

  const handleSelectDay = useCallback(
    (index: number) => {
      const current = currentIndexShared.value;
      if (index === current) return;

      currentIndexShared.value = index;
      triggerHaptic();

      translateX.value = withTiming(-index * screenWidth, {
        duration: 280,
        easing: SNAP_EASING,
      });
    },
    [screenWidth, currentIndexShared, translateX]
  );

  // Only TWO GPU transform styles update per frame!
  const pagerTrackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const pillIndicatorStyle = useAnimatedStyle(() => {
    if (screenWidth <= 0) return { transform: [{ translateX: 0 }, { scaleX: 1 }] };
    const progress = -translateX.value / screenWidth;
    const clamped = Math.max(0, Math.min(DAYS.length - 1, progress));
    // Subtle liquid stretch peaking at midpoint between two pills
    const midDistance = Math.abs((clamped % 1) - 0.5) * 2;
    const stretch = interpolate(midDistance, [0, 1], [1.06, 1], Extrapolation.CLAMP);

    return {
      transform: [{ translateX: clamped * pillStep }, { scaleX: stretch }],
    };
  });

  const homeScreenStyle = useAnimatedStyle(() => ({
    opacity: interpolate(tabProgress.value, [0, 0.7, 1], [1, 0.25, 0], Extrapolation.CLAMP),
    transform: [
      { translateX: interpolate(tabProgress.value, [0, 1], [0, -24]) },
      { scale: interpolate(tabProgress.value, [0, 1], [1, 0.975], Extrapolation.CLAMP) },
    ],
  }));

  const settingsScreenStyle = useAnimatedStyle(() => ({
    opacity: interpolate(tabProgress.value, [0, 0.3, 1], [0, 0.25, 1], Extrapolation.CLAMP),
    transform: [
      { translateX: interpolate(tabProgress.value, [0, 1], [24, 0]) },
      { scale: interpolate(tabProgress.value, [0, 1], [0.975, 1], Extrapolation.CLAMP) },
    ],
  }));

  const dockIndicatorStyle = useAnimatedStyle(() => {
    const midDistance = Math.abs((tabProgress.value % 1) - 0.5) * 2;
    const stretch = interpolate(midDistance, [0, 1], [1.1, 1], Extrapolation.CLAMP);
    return {
      transform: [{ translateX: tabProgress.value * DOCK_TAB_WIDTH }, { scaleX: stretch }],
    };
  });

  const isHomeActive = activeTab === 'home';

  const handleRefresh = useCallback(() => {
    refresh().catch(() => {});
  }, [refresh]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}>
      <BlurTargetView ref={detailBlurTarget} style={styles.blurTarget}>
      <View style={styles.sceneContainer}>
        {/* Home view */}
        <Animated.View
          style={[styles.sceneLayer, homeScreenStyle]}
          pointerEvents={isHomeActive ? 'auto' : 'none'}>
          <View style={styles.header}>
            <View style={styles.headerTopRow}>
              <Text style={[styles.kicker, { color: colors.secondaryText }]}>
                {formatTodayHeader().toUpperCase()}
              </Text>
              {hasCredentials && (
                <Pressable
                  onPress={handleRefresh}
                  disabled={syncing}
                  accessibilityRole="button"
                  accessibilityLabel="Sync timetable"
                  style={[styles.syncButton, { backgroundColor: colors.surfaceMuted, opacity: syncing ? 0.65 : 1 }]}>
                  {syncing ? <ActivityIndicator size="small" color={colors.accentText} /> : <Text style={[styles.syncButtonText, { color: colors.accentText }]}>Sync</Text>}
                </Pressable>
              )}
            </View>
            <Text
              style={[styles.title, { color: colors.text }]}
              numberOfLines={1}
              adjustsFontSizeToFit>
              {formatGreeting(profile.student_name)}
            </Text>
            <View style={styles.syncRow}>
              <Text style={[styles.syncLabel, { color: syncStatus === 'offline' ? '#C98222' : colors.mutedText }]}>
                {syncStatus === 'offline' ? 'Offline · showing saved timetable' : formatLastSynced(profile.last_updated)}
              </Text>
            </View>
            {!!syncNotice && <Text style={[styles.syncSuccess, { color: colors.accentText }]}>{syncNotice}</Text>}
            {!!error && syncStatus !== 'offline' && <Text style={[styles.syncError, { color: '#C98222' }]} numberOfLines={2}>{error}</Text>}
            {syncStatus === 'offline' && hasCredentials && (
              <Pressable onPress={handleRefresh} disabled={syncing} style={[styles.retryButton, { borderColor: colors.border }]} accessibilityLabel="Retry timetable sync">
                <Text style={[styles.retryButtonText, { color: colors.accentText }]}>Retry sync</Text>
              </Pressable>
            )}
          </View>

          {/* Day pills: Layer 0 = tappable cards, Layer 1 = sliding purple pill, Layer 2 = GPU opacity labels */}
          <View style={styles.dayBar}>
            <View style={styles.dayBarInner}>
              {DAYS.map((day, index) => (
                <Pressable
                  key={day}
                  onPress={() => handleSelectDay(index)}
                  accessibilityRole="tab"
                  accessibilityLabel={day}
                  style={[
                    styles.dayPill,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.border,
                    },
                  ]}
                />
              ))}

              {pillWidth > 0 && (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.activeDayIndicator,
                    {
                      width: pillWidth,
                      backgroundColor: colors.selectedPill,
                      borderColor: colors.selectedPill,
                      shadowColor: colors.selectedPill,
                      shadowOpacity: isDark ? 0.5 : 0.35,
                      shadowRadius: 10,
                      shadowOffset: { width: 0, height: 4 },
                    },
                    pillIndicatorStyle,
                  ]}
                />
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

          {/* Pure GPU translateX pager with logarithmic edge resistance */}
          <View style={styles.pagerViewport}>
            <GestureDetector gesture={panGesture}>
              <Animated.View
                style={[
                  styles.pagerTrack,
                  { width: screenWidth * DAYS.length },
                  pagerTrackStyle,
                ]}>
                {DAYS.map((day, index) => (
                  <DayPage
                    key={day}
                    index={index}
                    screenWidth={screenWidth}
                    translateX={translateX}
                    dayClasses={classesByDay[day]}
                    isToday={todayIndex === index}
                    hasCredentials={hasCredentials}
                    colors={colors}
                    isDark={isDark}
                    onPressClass={handlePressClass}
                    onLogin={showLogin}
                  />
                ))}
              </Animated.View>
            </GestureDetector>
          </View>
        </Animated.View>

        {/* Settings view */}
        <Animated.View
          style={[styles.sceneLayer, settingsScreenStyle]}
          pointerEvents={!isHomeActive ? 'auto' : 'none'}>
          <SettingsView profile={profile} />
        </Animated.View>
      </View>

      {/* Bottom floating pill island */}
      <View
        style={[
          styles.dockWrapper,
          { bottom: insets.bottom + 20 },
        ]}
        pointerEvents="box-none">
        <View
          style={[
            styles.dock,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              shadowColor: colors.shadow,
              shadowOpacity: isDark ? 0.42 : 0.12,
            },
          ]}>
          <Animated.View
            style={[
              styles.dockIndicator,
              {
                backgroundColor: colors.selectedPill,
                shadowColor: colors.selectedPill,
                shadowOpacity: isDark ? 0.5 : 0.35,
                shadowRadius: 10,
                shadowOffset: { width: 0, height: 4 },
              },
              dockIndicatorStyle,
            ]}
          />

          <Pressable
            onPress={() => handleSwitchTab('home')}
            accessibilityRole="tab"
            accessibilityState={{ selected: isHomeActive }}
            style={styles.dockTab}>
            <HomeIcon color={isHomeActive ? '#FFFFFF' : colors.secondaryText} />
            <Text
              style={[
                styles.dockLabel,
                { color: isHomeActive ? '#FFFFFF' : colors.secondaryText },
              ]}>
              Home
            </Text>
          </Pressable>

          <Pressable
            onPress={() => handleSwitchTab('settings')}
            accessibilityRole="tab"
            accessibilityState={{ selected: !isHomeActive }}
            style={styles.dockTab}>
            <SlidersIcon
              color={!isHomeActive ? '#FFFFFF' : colors.secondaryText}
              bg={!isHomeActive ? colors.selectedPill : colors.card}
            />
            <Text
              style={[
                styles.dockLabel,
                { color: !isHomeActive ? '#FFFFFF' : colors.secondaryText },
              ]}>
              Settings
            </Text>
          </Pressable>

        </View>
      </View>

      <Pressable
        onPress={() => setAddClassVisible(true)}
        accessibilityRole="button"
        accessibilityLabel="Add personal class"
        hitSlop={8}
        style={[styles.addClassButton, { backgroundColor: colors.selectedPill, bottom: insets.bottom + 27 }]}> 
        <Text style={styles.addClassText}>+</Text>
      </Pressable>
      </BlurTargetView>

      <ClassDetailModal
        item={selectedClass}
        visible={selectedClass !== null}
        onClose={() => setSelectedClass(null)}
        colors={colors}
        isDark={isDark}
        formatTime12={parseTimeRange}
        blurTarget={detailBlurTarget}
        onEdit={handleEditClass}
        onDelete={handleDeleteClass}
      />
      <AddClassModal
        visible={addClassVisible}
        editingClass={editingClass}
        onClose={() => { setAddClassVisible(false); setEditingClass(null); }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  blurTarget: {
    flex: 1,
  },
  sceneContainer: {
    flex: 1,
    position: 'relative',
  },
  sceneLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  header: {
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingTop: 18,
    paddingBottom: 20,
  },
  headerTopRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  kicker: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 5,
  },
  title: {
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  syncLabel: { fontSize: 12, fontWeight: '500', marginTop: 6 },
  syncRow: { alignItems: 'center', flexDirection: 'row', gap: 10, marginTop: 2 },
  syncButton: { borderRadius: 9, minWidth: 48, paddingHorizontal: 10, paddingVertical: 6 },
  syncButtonText: { fontSize: 11, fontWeight: '800', textAlign: 'center' },
  syncSuccess: { fontSize: 11, fontWeight: '700', marginTop: 5 },
  syncError: { fontSize: 11, lineHeight: 15, marginTop: 6, maxWidth: '92%' },
  retryButton: { alignSelf: 'flex-start', borderRadius: 9, borderWidth: 1, marginTop: 7, paddingHorizontal: 10, paddingVertical: 6 },
  retryButtonText: { fontSize: 11, fontWeight: '800' },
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
  dayPill: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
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
  pagerViewport: {
    flex: 1,
    overflow: 'hidden',
  },
  pagerTrack: {
    flex: 1,
    flexDirection: 'row',
  },
  pageContent: {
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingTop: 10,
    paddingBottom: 124,
  },
  stickySummary: {
    paddingBottom: 2,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    paddingHorizontal: 14,
  },
  summaryText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  summaryRange: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  nextBanner: {
    borderRadius: 12,
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  nextBannerTitle: { fontSize: 10, fontWeight: '900', letterSpacing: 0.7, textTransform: 'uppercase' },
  nextBannerText: { fontSize: 12, fontWeight: '700', marginTop: 3 },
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
  liveLabel: {
    alignItems: 'center',
    flexDirection: 'row',
    alignSelf: 'flex-start',
    borderRadius: 6,
    marginBottom: 10,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  liveLabelText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  liveDot: { borderRadius: 3, height: 6, marginRight: 5, width: 6 },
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
  emptyState: {
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 28,
    paddingVertical: 56,
    marginTop: 6,
  },
  emptyBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyDash: {
    width: 14,
    height: 2,
    borderRadius: 1,
  },
  lockBadge: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  lockShackle: {
    position: 'absolute',
    top: 10,
    width: 16,
    height: 14,
    borderWidth: 3,
    borderBottomWidth: 0,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
  },
  lockBody: {
    width: 24,
    height: 19,
    borderRadius: 5,
    marginTop: 11,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 5,
    textAlign: 'center',
  },
  dockWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  dock: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    padding: DOCK_PADDING,
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 24,
    elevation: 10,
  },
  dockIndicator: {
    position: 'absolute',
    top: DOCK_PADDING,
    bottom: DOCK_PADDING,
    left: DOCK_PADDING,
    width: DOCK_TAB_WIDTH,
    borderRadius: 999,
  },
  dockTab: {
    width: DOCK_TAB_WIDTH,
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    zIndex: 1,
  },
  dockLabel: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  addClassButton: {
    alignItems: 'center',
    borderRadius: 30,
    elevation: 8,
    height: 52,
    justifyContent: 'center',
    position: 'absolute',
    right: 18,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    width: 52,
  },
  addClassText: { color: '#FFFFFF', fontSize: 32, fontWeight: '300', lineHeight: 34 },
});
