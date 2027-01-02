import * as Haptics from 'expo-haptics';
import { BlurTargetView } from 'expo-blur';
import React, { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemeView } from '@/components/theme-transition';
import { useAppTheme } from '@/context/theme-context';
import { AddClassModal } from '@/features/custom-classes/add-class-modal';
import { ClassDetailModal, type ClassEntry } from '@/features/custom-classes/class-detail-modal';
import { BottomDock } from '@/features/home/bottom-dock';
import { SNAP_EASING } from '@/features/home/home-constants';
import { DayPage } from '@/features/home/day-page';
import { DayPills } from '@/features/home/day-pills';
import { HomeHeader } from '@/features/home/home-header';
import { SettingsView, type StudentProfile } from '@/features/settings/settings-view';
import { useTimetable, type TimetableClass } from '@/features/timetable/timetable-context';
import {
  DAYS,
  fullLabEntry,
  getLiveDayIndexes,
  getLiveIndexes,
  getLocalDayIndex,
  parseTimeRange,
  type Day,
} from '@/features/timetable/time-utils';
import { useAndroidBackHandler } from '@/hooks/use-android-back-handler';
import { useLocalClock } from '@/hooks/use-local-clock';
import { useReducedMotionPreference } from '@/hooks/use-reduced-motion';

type ActiveTab = 'home' | 'settings';

// Extended pages clone Saturday before Sunday and Sunday after Saturday so the
// pager can wrap seamlessly in both directions.
const LOOP_DAYS = [
  { day: DAYS[DAYS.length - 1], index: DAYS.length - 1, position: 0 },
  ...DAYS.map((day, index) => ({ day, index, position: index + 1 })),
  { day: DAYS[0], index: 0, position: DAYS.length + 1 },
];
const FIRST_REAL_POSITION = 1;
const LAST_REAL_POSITION = DAYS.length;
const LAST_LOOP_POSITION = LOOP_DAYS.length - 1;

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

export default function HomeScreen() {
  const { colors, isDark } = useAppTheme();
  const { data, classes, hasCredentials, needsLogin, showLogin, deleteCustomClass, refresh, syncing, syncStatus, syncNotice, error } = useTimetable();
  const { width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();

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

  const now = useLocalClock(classesByDay);
  const todayIndex = getLocalDayIndex(now);
  const previousTodayIndex = useRef(todayIndex);
  const reducedMotion = useReducedMotionPreference();
  const [selectedClass, setSelectedClass] = useState<ClassEntry | null>(null);
  const [addClassVisible, setAddClassVisible] = useState(false);
  const [editingClass, setEditingClass] = useState<TimetableClass | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [selectedDayIndex, setSelectedDayIndex] = useState(todayIndex);
  const detailBlurTarget = useRef<ComponentRef<typeof View>>(null);

  // Single GPU-only transform value for the entire pager (extended loop positions 0 .. 8)
  const currentPositionShared = useSharedValue(todayIndex + FIRST_REAL_POSITION);
  const translateX = useSharedValue(-(todayIndex + FIRST_REAL_POSITION) * screenWidth);
  const dragStartX = useSharedValue(-(todayIndex + FIRST_REAL_POSITION) * screenWidth);
  const tabProgress = useSharedValue(0);

  const profile = data as unknown as StudentProfile;

  const todayLiveIndex = useMemo(() => {
    const todayClasses = classesByDay[DAYS[todayIndex]] ?? [];
    return getLiveIndexes(todayClasses, true, now).currentIndex;
  }, [classesByDay, todayIndex, now]);

  const liveDayIndexes = useMemo(
    () => getLiveDayIndexes(classesByDay, selectedDayIndex, todayIndex, now),
    [classesByDay, selectedDayIndex, todayIndex, now]
  );

  // Keep translateX aligned if screen width changes (e.g. orientation/split-screen)
  useEffect(() => {
    if (screenWidth > 0) {
      translateX.value = -currentPositionShared.value * screenWidth;
    }
  }, [screenWidth, translateX, currentPositionShared]);

  const handlePressClass = useCallback((entry: ClassEntry) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setSelectedClass(fullLabEntry(entry, classes));
  }, [classes]);

  const handleEditClass = useCallback((entry: ClassEntry) => {
    setSelectedClass(null);
    setEditingClass(entry as TimetableClass);
    setAddClassVisible(true);
  }, []);

  const handleDeleteClass = useCallback(async (entry: ClassEntry) => {
    const deleteId = entry.custom_id ?? `${entry.day}|${entry.time}|${entry.room}|${entry.course_name}`;
    // Close the detail sheet immediately so it cannot briefly reappear while storage updates.
    setSelectedClass(null);
    await deleteCustomClass(deleteId);
  }, [deleteCustomClass]);

  const handleSwitchTab = useCallback(
    (tab: ActiveTab, options?: { haptic?: boolean }) => {
      if (tab === activeTab) return;
      // Suppressing the app haptic avoids a double buzz when the OS already
      // plays one for the hardware back button / back gesture.
      if (options?.haptic !== false) triggerHaptic();
      setActiveTab(tab);
      const target = tab === 'settings' ? 1 : 0;
      if (reducedMotion) {
        tabProgress.value = target;
      } else {
        tabProgress.value = withTiming(target, {
          duration: 300,
          easing: SNAP_EASING,
        });
      }
    },
    [activeTab, reducedMotion, tabProgress]
  );

  const onDaySettled = useCallback((position: number) => {
    const index = position === 0
      ? DAYS.length - 1
      : position === LAST_LOOP_POSITION
        ? 0
        : position - FIRST_REAL_POSITION;
    setSelectedDayIndex(index);
    triggerHaptic();
  }, []);

  // Low-force, logarithmic rubber-band pan gesture (pure GPU translateX = 120Hz!)
  const panGesture = useMemo(() => {
    const minX = -LAST_LOOP_POSITION * screenWidth;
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

        const current = currentPositionShared.value;
        const dx = event.translationX;
        const vx = event.velocityX;

        // Low-force threshold: just 18% drag OR gentle flick (220 px/s)
        const distanceThreshold = screenWidth * 0.18;
        const velocityThreshold = 220;

        let target = current;
        if (dx < -distanceThreshold || vx < -velocityThreshold) {
          target = Math.min(LAST_LOOP_POSITION, current + 1);
        } else if (dx > distanceThreshold || vx > velocityThreshold) {
          target = Math.max(0, current - 1);
        }

        const didChange = target !== current;
        currentPositionShared.value = target;

        // Dynamic duration scaled logarithmically by velocity for natural glide
        const speedFactor = Math.min(1, Math.abs(vx) / 2200);
        const duration = Math.round(280 - speedFactor * 100);

        translateX.value = withTiming(
          -target * screenWidth,
          {
            duration,
            easing: SNAP_EASING,
            reduceMotion: reducedMotion ? ReduceMotion.Always : ReduceMotion.System,
          },
          (finished) => {
            if (!finished) return;
            // A cloned edge page is showing now; swap to its real counterpart
            // at the opposite end so the loop stays seamless.
            if (target === 0) {
              currentPositionShared.value = LAST_REAL_POSITION;
              translateX.value = -LAST_REAL_POSITION * screenWidth;
            } else if (target === LAST_LOOP_POSITION) {
              currentPositionShared.value = FIRST_REAL_POSITION;
              translateX.value = -FIRST_REAL_POSITION * screenWidth;
            }
            if (didChange) {
              runOnJS(onDaySettled)(target);
            }
          }
        );
      });
  }, [screenWidth, translateX, dragStartX, currentPositionShared, onDaySettled, reducedMotion]);

  const handleSelectDay = useCallback(
    (index: number) => {
      let current = currentPositionShared.value;
      // Normalize a cloned edge page before animating to a tapped day.
      if (current === 0) {
        current = LAST_REAL_POSITION;
        translateX.value = -LAST_REAL_POSITION * screenWidth;
      } else if (current === LAST_LOOP_POSITION) {
        current = FIRST_REAL_POSITION;
        translateX.value = -FIRST_REAL_POSITION * screenWidth;
      }

      const target = index + FIRST_REAL_POSITION;
      if (target === current) {
        setSelectedDayIndex(index);
        return;
      }

      currentPositionShared.value = target;
      setSelectedDayIndex(index);
      triggerHaptic();

      if (reducedMotion) {
        translateX.value = -target * screenWidth;
      } else {
        translateX.value = withTiming(-target * screenWidth, {
          duration: 280,
          easing: SNAP_EASING,
        });
      }
    },
    [screenWidth, currentPositionShared, translateX, reducedMotion]
  );

  useEffect(() => {
    const previous = previousTodayIndex.current;
    if (previous === todayIndex) return;
    previousTodayIndex.current = todayIndex;
    if (selectedDayIndex === previous) {
      handleSelectDay(todayIndex);
    }
  }, [todayIndex, selectedDayIndex, handleSelectDay]);

  // Only TWO GPU transform styles update per frame!
  const pagerTrackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  // Settings slides in as an opaque panel over the fully visible Home screen,
  // avoiding a cross-fade of two translucent layers (which flashes in light mode).
  const settingsScreenStyle = useAnimatedStyle(() => ({
    opacity: tabProgress.value > 0.001 ? 1 : 0,
    transform: [
      {
        translateX: interpolate(
          tabProgress.value,
          [0, 1],
          [screenWidth, 0],
          Extrapolation.CLAMP
        ),
      },
    ],
  }));

  const isHomeActive = activeTab === 'home';

  // Android back / back gesture closes the topmost menu, returns Settings to
  // Home, and otherwise falls through so the system exits the app only when
  // already on Home with nothing open.
  const handleHardwareBack = useCallback(() => {
    if (addClassVisible) {
      setAddClassVisible(false);
      setEditingClass(null);
      return true;
    }
    if (selectedClass !== null) {
      setSelectedClass(null);
      return true;
    }
    if (activeTab === 'settings') {
      handleSwitchTab('home', { haptic: false });
      return true;
    }
    return false;
  }, [addClassVisible, selectedClass, activeTab, handleSwitchTab]);
  useAndroidBackHandler(true, handleHardwareBack);

  const handleRefresh = useCallback(() => {
    refresh().catch(() => {});
  }, [refresh]);

  return (
    <View style={styles.screen}>
      <ThemeView
        pointerEvents="none"
        style={[styles.screenBackdrop, { backgroundColor: colors.background }]}
      />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
      <BlurTargetView ref={detailBlurTarget} style={styles.blurTarget}>
        <View style={styles.sceneContainer}>
          {/* Shared animated base layer inside the blur target so the dock's
              blurred backdrop is identical on Home and Settings. */}
          <ThemeView
            pointerEvents="none"
            style={[styles.sceneBackdrop, { backgroundColor: colors.background }]}
          />
          {/* Home view */}
          <View
            style={styles.sceneLayer}
            pointerEvents={isHomeActive ? 'auto' : 'none'}
            accessibilityElementsHidden={!isHomeActive}
            importantForAccessibility={isHomeActive ? 'auto' : 'no-hide-descendants'}>
            <HomeHeader
              colors={colors}
              isDark={isDark}
              now={now}
              profile={profile}
              syncing={syncing}
              syncStatus={syncStatus}
              syncNotice={syncNotice}
              error={error}
              hasCredentials={hasCredentials}
              needsLogin={needsLogin}
              onRefresh={handleRefresh}
              onLogin={showLogin}
            />

            <DayPills
              colors={colors}
              isDark={isDark}
              screenWidth={screenWidth}
              translateX={translateX}
              todayIndex={todayIndex}
              selectedIndex={selectedDayIndex}
              reducedMotion={reducedMotion}
              liveDayIndexes={liveDayIndexes}
              onSelectDay={handleSelectDay}
            />

            {/* Pure GPU translateX pager with logarithmic edge resistance */}
            <View style={styles.pagerViewport}>
              <GestureDetector gesture={panGesture}>
                <Animated.View
                  style={[
                    styles.pagerTrack,
                    { width: screenWidth * LOOP_DAYS.length },
                    pagerTrackStyle,
                  ]}>
                  {LOOP_DAYS.map(({ day, index, position }) => (
                    <DayPage
                      key={`${day}-${position}`}
                      index={index}
                      position={position}
                      screenWidth={screenWidth}
                      translateX={translateX}
                      reducedMotion={reducedMotion}
                      dayClasses={classesByDay[day]}
                      liveClassIndex={index === todayIndex ? todayLiveIndex : -1}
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
          </View>

          {/* Settings view */}
          <Animated.View
            style={[styles.sceneLayer, settingsScreenStyle]}
            pointerEvents={!isHomeActive ? 'auto' : 'none'}
            accessibilityElementsHidden={isHomeActive}
            importantForAccessibility={isHomeActive ? 'no-hide-descendants' : 'auto'}>
            <ThemeView
              pointerEvents="none"
              style={[
                styles.settingsBackdrop,
                {
                  backgroundColor: colors.background,
                  borderLeftColor: colors.border,
                },
              ]}
            />
            <SettingsView profile={profile} active={!isHomeActive} />
          </Animated.View>
        </View>
      </BlurTargetView>

      <BottomDock
        colors={colors}
        isDark={isDark}
        isHomeActive={isHomeActive}
        bottomInset={insets.bottom}
        tabProgress={tabProgress}
        blurTarget={detailBlurTarget}
        onSwitchTab={handleSwitchTab}
        onAddClass={() => setAddClassVisible(true)}
      />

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
        blurTarget={detailBlurTarget}
        onClose={() => { setAddClassVisible(false); setEditingClass(null); }}
      />
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  screenBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  safeArea: {
    flex: 1,
  },
  blurTarget: {
    flex: 1,
  },
  sceneContainer: {
    flex: 1,
    position: 'relative',
  },
  sceneBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  sceneLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  settingsBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  pagerViewport: {
    flex: 1,
    overflow: 'hidden',
  },
  pagerTrack: {
    flex: 1,
    flexDirection: 'row',
  },
});
