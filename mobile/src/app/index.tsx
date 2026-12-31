import * as Haptics from 'expo-haptics';
import { BlurTargetView } from 'expo-blur';
import React, { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/context/theme-context';
import { AddClassModal } from '@/features/custom-classes/add-class-modal';
import { ClassDetailModal, type ClassEntry } from '@/features/custom-classes/class-detail-modal';
import { BottomDock } from '@/features/home/bottom-dock';
import { SNAP_EASING, TAB_SPRING } from '@/features/home/home-constants';
import { DayPage } from '@/features/home/day-page';
import { DayPills } from '@/features/home/day-pills';
import { HomeHeader } from '@/features/home/home-header';
import { SettingsView, type StudentProfile } from '@/features/settings/settings-view';
import { useTimetable, type TimetableClass } from '@/features/timetable/timetable-context';
import { DAYS, fullLabEntry, parseTimeRange, type Day } from '@/features/timetable/time-utils';
import { useAndroidBackHandler } from '@/hooks/use-android-back-handler';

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
  const { data, classes, hasCredentials, showLogin, deleteCustomClass, refresh, syncing, syncStatus, syncNotice, error } = useTimetable();
  const { width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const todayIndex = new Date().getDay();
  const [selectedClass, setSelectedClass] = useState<ClassEntry | null>(null);
  const [addClassVisible, setAddClassVisible] = useState(false);
  const [editingClass, setEditingClass] = useState<TimetableClass | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const detailBlurTarget = useRef<ComponentRef<typeof View>>(null);

  // Single GPU-only transform value for the entire pager (extended loop positions 0 .. 8)
  const currentPositionShared = useSharedValue(todayIndex + FIRST_REAL_POSITION);
  const translateX = useSharedValue(-(todayIndex + FIRST_REAL_POSITION) * screenWidth);
  const dragStartX = useSharedValue(-(todayIndex + FIRST_REAL_POSITION) * screenWidth);
  const tabProgress = useSharedValue(0);

  const profile = data as unknown as StudentProfile;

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
          { duration, easing: SNAP_EASING },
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
              runOnJS(onDaySettled)();
            }
          }
        );
      });
  }, [screenWidth, translateX, dragStartX, currentPositionShared, onDaySettled]);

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
      if (target === current) return;

      currentPositionShared.value = target;
      triggerHaptic();

      translateX.value = withTiming(-target * screenWidth, {
        duration: 280,
        easing: SNAP_EASING,
      });
    },
    [screenWidth, currentPositionShared, translateX]
  );

  // Only TWO GPU transform styles update per frame!
  const pagerTrackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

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
      handleSwitchTab('home');
      return true;
    }
    return false;
  }, [addClassVisible, selectedClass, activeTab, handleSwitchTab]);
  useAndroidBackHandler(true, handleHardwareBack);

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
            <HomeHeader
              colors={colors}
              isDark={isDark}
              profile={profile}
              syncing={syncing}
              syncStatus={syncStatus}
              syncNotice={syncNotice}
              error={error}
              hasCredentials={hasCredentials}
              onRefresh={handleRefresh}
            />

            <DayPills
              colors={colors}
              isDark={isDark}
              screenWidth={screenWidth}
              translateX={translateX}
              todayIndex={todayIndex}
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
  pagerViewport: {
    flex: 1,
    overflow: 'hidden',
  },
  pagerTrack: {
    flex: 1,
    flexDirection: 'row',
  },
});
