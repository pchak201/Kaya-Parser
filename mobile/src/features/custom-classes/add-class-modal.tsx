import * as Haptics from 'expo-haptics';
import { BlurView } from 'expo-blur';
import React, { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, type StyleProp, type TextInputProps, type ViewStyle, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { Easing, Extrapolation, interpolate, interpolateColor, ReduceMotion, runOnJS, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

import { AppColors, useAppTheme } from '@/context/theme-context';
import { hasNativeBlurSupport } from '@/features/settings/blur-support';
import { ConfirmDialog } from '@/features/settings/settings-dialogs';
import { CustomClassInput, TimetableClass, useTimetable } from '@/features/timetable/timetable-context';
import { useAndroidBackHandler } from '@/hooks/use-android-back-handler';
import { useReducedMotionPreference } from '@/hooks/use-reduced-motion';
import { strings } from '@/i18n/strings';

const DAYS: readonly string[] = strings.days.names;
const SHEET_TRAVEL = 460;
const DAY_CHIP_WIDTH = 54;
const DAY_CHIP_HEIGHT = 36;
const DAY_GAP = 7;
const DAY_CHIP_STEP = DAY_CHIP_WIDTH + DAY_GAP;
const MERIDIEM_OPTION_HEIGHT = 22;
type Meridiem = 'AM' | 'PM';
type FormSnapshot = {
  day: string;
  courseName: string;
  courseCode: string;
  startTime: string;
  endTime: string;
  startMeridiem: Meridiem;
  endMeridiem: Meridiem;
  room: string;
  campus: string;
  faculty: string;
};

function DayLabel({ label, index, progress, colors }: { label: string; index: number; progress: SharedValue<number>; colors: AppColors }) {
  const textStyle = useAnimatedStyle(() => {
    const active = Math.max(0, Math.min(1, 1 - Math.abs(progress.value - index)));
    return { color: interpolateColor(active, [0, 1], [colors.secondaryText, '#FFFFFF']) };
  });
  return <Animated.Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.dayText, textStyle]}>{label}</Animated.Text>;
}

function MeridiemToggle({ value, onChange, colors }: { value: Meridiem; onChange: (value: Meridiem) => void; colors: AppColors }) {
  const reducedMotion = useReducedMotionPreference();
  const progress = useSharedValue(value === 'PM' ? 1 : 0);

  useEffect(() => {
    progress.value = withTiming(value === 'PM' ? 1 : 0, {
      duration: 220,
      easing: Easing.out(Easing.cubic),
      reduceMotion: reducedMotion ? ReduceMotion.Always : ReduceMotion.System,
    });
  }, [value, progress, reducedMotion]);

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(progress.value, [0, 1], [0, MERIDIEM_OPTION_HEIGHT]) }],
  }));
  const amTextStyle = useAnimatedStyle(() => ({
    color: interpolateColor(progress.value, [0, 1], ['#FFFFFF', colors.secondaryText]),
  }));
  const pmTextStyle = useAnimatedStyle(() => ({
    color: interpolateColor(progress.value, [0, 1], [colors.secondaryText, '#FFFFFF']),
  }));

  return (
    <View style={[styles.meridiem, { backgroundColor: colors.surfaceMuted }]}>
      <Animated.View pointerEvents="none" style={[styles.meridiemIndicator, { backgroundColor: colors.selectedPill }, indicatorStyle]} />
      <Pressable onPress={() => onChange('AM')} style={styles.meridiemOption} accessibilityRole="button" accessibilityLabel={strings.addClass.meridiem.am} accessibilityState={{ selected: value === 'AM' }}>
        <Animated.Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.meridiemText, amTextStyle]}>{strings.addClass.meridiem.am}</Animated.Text>
      </Pressable>
      <Pressable onPress={() => onChange('PM')} style={styles.meridiemOption} accessibilityRole="button" accessibilityLabel={strings.addClass.meridiem.pm} accessibilityState={{ selected: value === 'PM' }}>
        <Animated.Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.meridiemText, pmTextStyle]}>{strings.addClass.meridiem.pm}</Animated.Text>
      </Pressable>
    </View>
  );
}

function triggerDismissHaptic() {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

function normalizeClock(value: string) {
  const clean = value.trim();
  if (/^\d{1,2}$/.test(clean)) return `${clean.padStart(2, '0')}:00`;
  if (/^\d{1,2}:\d{1,2}$/.test(clean)) {
    const [hour, minute] = clean.split(':').map(Number);
    if (hour <= 12 && minute <= 59) return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  }
  return clean;
}

function to24Hour(value: string, meridiem: Meridiem) {
  const normalized = normalizeClock(value);
  const [rawHour, minute] = normalized.split(':').map(Number);
  if (!Number.isFinite(rawHour) || !Number.isFinite(minute) || rawHour < 1 || rawHour > 12 || minute > 59) return '';
  let hour = rawHour;
  if (meridiem === 'AM' && hour === 12) hour = 0;
  if (meridiem === 'PM' && hour !== 12) hour += 12;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function from24Hour(value: string) {
  const [rawHour, minute] = value.split(':').map(Number);
  const meridiem: Meridiem = rawHour >= 12 ? 'PM' : 'AM';
  const hour = rawHour % 12 || 12;
  return { time: `${hour}:${String(minute).padStart(2, '0')}`, meridiem };
}

function minutes(value: string) {
  const [hour, minute] = value.split(':').map(Number);
  return Number.isFinite(hour) && Number.isFinite(minute) ? hour * 60 + minute : -1;
}

function inputTime(item: { time: string }) {
  const range = item.time.split('|')[1]?.trim() ?? '';
  return range.split('-').map((part) => part.trim());
}

type Props = {
  visible: boolean;
  onClose: () => void;
  editingClass?: TimetableClass | null;
  blurTarget?: RefObject<ComponentRef<typeof View> | null>;
};
type ErrorField = 'courseName' | 'startTime' | 'endTime' | 'room' | 'conflict' | '';

export function AddClassModal({ visible, onClose, editingClass = null, blurTarget }: Props) {
  const { colors, isDark, reduceTransparency } = useAppTheme();
  const blurEnabled = hasNativeBlurSupport() && !reduceTransparency;
  const reducedMotion = useReducedMotionPreference();
  const reduceMotionMode = reducedMotion ? ReduceMotion.Always : ReduceMotion.System;
  const { classes, addCustomClass, updateCustomClass } = useTimetable();
  const [mounted, setMounted] = useState(visible);
  const [day, setDay] = useState<string>(DAYS[new Date().getDay()]);
  const [courseName, setCourseName] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [startMeridiem, setStartMeridiem] = useState<Meridiem>('AM');
  const [endMeridiem, setEndMeridiem] = useState<Meridiem>('AM');
  const [room, setRoom] = useState('');
  const [campus, setCampus] = useState('');
  const [faculty, setFaculty] = useState('');
  const [error, setError] = useState('');
  const [errorField, setErrorField] = useState<ErrorField>('');
  const [initialForm, setInitialForm] = useState<FormSnapshot | null>(null);
  const [discardVisible, setDiscardVisible] = useState(false);
  const progress = useSharedValue(0);
  const dragY = useSharedValue(0);
  const sheetHeight = useSharedValue(560);
  const scrollAtTop = useSharedValue(true);
  const closing = useSharedValue(false);
  const dirtyShared = useSharedValue(false);
  const dayIndex = Math.max(0, DAYS.indexOf(day));
  const dayProgress = useSharedValue(dayIndex);

  const isDirty = useMemo(() => {
    if (!initialForm || !visible) return false;
    return (
      day !== initialForm.day ||
      courseName !== initialForm.courseName ||
      courseCode !== initialForm.courseCode ||
      startTime !== initialForm.startTime ||
      endTime !== initialForm.endTime ||
      startMeridiem !== initialForm.startMeridiem ||
      endMeridiem !== initialForm.endMeridiem ||
      room !== initialForm.room ||
      campus !== initialForm.campus ||
      faculty !== initialForm.faculty
    );
  }, [
    visible,
    initialForm,
    day,
    courseName,
    courseCode,
    startTime,
    endTime,
    startMeridiem,
    endMeridiem,
    room,
    campus,
    faculty,
  ]);

  useEffect(() => {
    dirtyShared.value = isDirty;
  }, [dirtyShared, isDirty]);

  useEffect(() => {
    dayProgress.value = withSpring(dayIndex, {
      damping: 24,
      stiffness: 240,
      mass: 0.8,
      reduceMotion: reduceMotionMode,
    });
  }, [dayIndex, dayProgress, reduceMotionMode]);

  const dayIndicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: dayProgress.value * DAY_CHIP_STEP }],
  }));

  const nativeScrollGesture = useMemo(() => Gesture.Native(), []);

  const requestClose = useCallback(() => {
    if (isDirty) {
      setDiscardVisible(true);
      return;
    }
    onClose();
  }, [isDirty, onClose]);

  const dragGesture = useMemo(() => {
    const springBack = () => {
      'worklet';
      dragY.value = withSpring(0, {
        damping: 24,
        stiffness: 230,
        mass: 0.85,
        reduceMotion: reduceMotionMode,
      });
    };

    return Gesture.Pan()
      .activeOffsetY(8)
      .failOffsetX([-24, 24])
      .simultaneousWithExternalGesture(nativeScrollGesture)
      .onUpdate((event) => {
        if (!scrollAtTop.value || event.translationY <= 0) return;
        dragY.value = Math.min(event.translationY, sheetHeight.value * 0.95);
      })
      .onEnd((event) => {
        if (closing.value || !scrollAtTop.value) return;
        const dragged = dragY.value;
        const closeThreshold = Math.max(220, sheetHeight.value * 0.5);
        const target = sheetHeight.value + 60;
        const pastThreshold = dragged > closeThreshold;
        const fastFlick = event.velocityY > 1100 && dragged > 10;

        if ((pastThreshold || fastFlick) && dirtyShared.value) {
          springBack();
          setDiscardVisible(true);
          return;
        }

        if (pastThreshold) {
          // Slow drag past the threshold: ease the rest of the way down.
          closing.value = true;
          const remaining = Math.max(0, target - dragged);
          const duration = Math.min(540, Math.max(400, 400 + remaining * 0.25));
          runOnJS(triggerDismissHaptic)();
          dragY.value = withTiming(
            target,
            {
              duration,
              easing: Easing.bezier(0.32, 0, 0.22, 1),
              reduceMotion: reduceMotionMode,
            },
            (finished) => {
              if (finished) runOnJS(onClose)();
            }
          );
        } else if (fastFlick) {
          // Fast downward flick: keep moving immediately on release, then
          // accelerate through the middle and finish quickly.
          closing.value = true;
          dragY.value = withTiming(
            target,
            {
              duration: 300,
              easing: Easing.bezier(0.22, 0.12, 0.88, 0.6),
              reduceMotion: reduceMotionMode,
            },
            (finished) => {
              if (finished) runOnJS(onClose)();
            }
          );
          runOnJS(triggerDismissHaptic)();
        } else {
          springBack();
        }
      })
      .onFinalize(() => {
        if (!closing.value && dragY.value > 0) {
          springBack();
        }
      });
  }, [closing, dirtyShared, dragY, nativeScrollGesture, onClose, reduceMotionMode, scrollAtTop, sheetHeight]);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollAtTop.value = event.contentOffset.y <= 1;
    },
  });

  useEffect(() => {
    if (!visible) return;
    // Keep the sheet mounted while its exit animation runs.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
    let next: FormSnapshot;
    if (editingClass) {
      const [storedStart, storedEnd] = inputTime(editingClass);
      const start = from24Hour(storedStart);
      const end = from24Hour(storedEnd);
      const [campusPart, ...roomParts] = editingClass.room.split('-');
      next = {
        day: editingClass.day,
        courseName: editingClass.course_name,
        courseCode: editingClass.course === strings.personalClass.defaultCourse ? '' : editingClass.course,
        startTime: start.time,
        endTime: end.time,
        startMeridiem: start.meridiem,
        endMeridiem: end.meridiem,
        room: roomParts.length ? roomParts.join('-') : editingClass.room,
        campus: /^C\d+$/i.test(campusPart) ? campusPart : '',
        faculty: editingClass.faculty === strings.personalClass.defaultFaculty ? '' : editingClass.faculty,
      };
    } else {
      next = {
        day: DAYS[new Date().getDay()],
        courseName: '',
        courseCode: '',
        startTime: '',
        endTime: '',
        startMeridiem: 'AM',
        endMeridiem: 'AM',
        room: '',
        campus: '',
        faculty: '',
      };
    }
    setInitialForm(next);
    setDay(next.day);
    setCourseName(next.courseName);
    setCourseCode(next.courseCode);
    setStartTime(next.startTime);
    setStartMeridiem(next.startMeridiem);
    setEndTime(next.endTime);
    setEndMeridiem(next.endMeridiem);
    setRoom(next.room);
    setCampus(next.campus);
    setFaculty(next.faculty);
    setError('');
    setErrorField('');
    dirtyShared.value = false;
    dragY.value = 0;
    scrollAtTop.value = true;
    closing.value = false;
    progress.value = 0;
    requestAnimationFrame(() => {
      progress.value = withTiming(1, {
        duration: 460,
        easing: Easing.bezier(0.16, 1, 0.3, 1),
        reduceMotion: reduceMotionMode,
      });
    });
  }, [visible, editingClass, progress, dirtyShared, closing, dragY, reduceMotionMode, scrollAtTop]);

  useEffect(() => {
    if (!visible && mounted) {
      progress.value = withTiming(
        0,
        {
          duration: 320,
          easing: Easing.bezier(0.32, 0, 0.67, 0),
          reduceMotion: reduceMotionMode,
        },
        (finished) => { if (finished) runOnJS(setMounted)(false); }
      );
    }
  }, [visible, mounted, progress, reduceMotionMode]);

  useAndroidBackHandler(mounted, () => {
    if (discardVisible) {
      setDiscardVisible(false);
      return true;
    }
    if (visible && !closing.value) requestClose();
    return true;
  });

  const panelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.35, 1], [0, 1, 1], Extrapolation.CLAMP),
    transform: [
      {
        translateY:
          interpolate(progress.value, [0, 1], [SHEET_TRAVEL, 0], Extrapolation.CLAMP) +
          Math.max(0, dragY.value),
      },
    ],
  }));
  const backdropStyle = useAnimatedStyle(() => {
    const fadeDistance = Math.max(1, sheetHeight.value * 0.9);
    return {
      opacity:
        interpolate(progress.value, [0, 1], [0, 1], Extrapolation.CLAMP) *
        interpolate(dragY.value, [0, fadeDistance], [1, 0], Extrapolation.CLAMP),
    };
  });
  const fail = (field: ErrorField, message: string) => {
    setErrorField(field); setError(message);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  };

  const save = async () => {
    setError(''); setErrorField('');
    const start = to24Hour(startTime, startMeridiem);
    const end = to24Hour(endTime, endMeridiem);
    if (!courseName.trim()) return fail('courseName', strings.addClass.errors.courseNameRequired);
    if (!start) return fail('startTime', strings.addClass.errors.startTimeInvalid);
    if (!end) return fail('endTime', strings.addClass.errors.endTimeInvalid);
    if (!room.trim()) return fail('room', strings.addClass.errors.roomRequired);
    const startMinutes = minutes(start); const endMinutes = minutes(end);
    if (endMinutes <= startMinutes) return fail('endTime', strings.addClass.errors.endBeforeStart);

    const conflict = classes.find((item) => {
      if (item.day !== day || item.custom_id === editingClass?.custom_id) return false;
      const [existingStart, existingEnd] = inputTime(item).map(minutes);
      return existingStart >= 0 && existingEnd >= 0 && startMinutes < existingEnd && endMinutes > existingStart;
    });
    if (conflict) return fail('conflict', strings.addClass.errors.conflict(conflict.course_name, conflict.time.split('|')[1]?.trim() ?? conflict.time));

    const input: CustomClassInput = { day, startTime: start, endTime: end, room, campus, faculty, courseName, courseCode };
    if (editingClass) {
      const editId = editingClass.custom_id ?? `${editingClass.day}|${editingClass.time}|${editingClass.room}|${editingClass.course_name}`;
      await updateCustomClass(editId, input);
    }
    else await addCustomClass(input);
    setInitialForm(null);
    dirtyShared.value = false;
    onClose();
  };

  if (!mounted) return null;

  return (
    <>
      <GestureHandlerRootView style={styles.modalRoot}>
        <Animated.View pointerEvents="none" style={[styles.modalBackdrop, backdropStyle]}>
          {blurEnabled && (
            <BlurView
              intensity={15}
              tint={isDark ? 'dark' : 'light'}
              blurMethod="dimezisBlurViewSdk31Plus"
              blurTarget={blurTarget}
              style={StyleSheet.absoluteFill}
            />
          )}
          <View
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: blurEnabled
                  ? 'rgba(0, 0, 0, 0.28)'
                  : isDark
                    ? 'rgba(0, 0, 0, 0.58)'
                    : 'rgba(15, 23, 42, 0.34)',
              },
            ]}
          />
        </Animated.View>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={requestClose}
          accessibilityRole="button"
          accessibilityLabel={strings.addClass.closeA11y}
        />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.keyboardWrap}
          pointerEvents="box-none">
        <GestureDetector gesture={dragGesture}>
        <Animated.View
          accessibilityViewIsModal
          onLayout={(event) => { sheetHeight.value = event.nativeEvent.layout.height; }}
          style={[styles.sheet, { backgroundColor: colors.background, borderColor: colors.border }, panelStyle]}>
          <View style={styles.handleArea}>
            <View style={[styles.handle, { backgroundColor: colors.mutedText }]} />
            <Text style={[styles.dismissHint, { color: colors.mutedText }]}>{strings.addClass.swipeHint}</Text>
          </View>
          <SafeAreaView edges={['bottom']} style={styles.overlay}>
          <GestureDetector gesture={nativeScrollGesture}>
          <Animated.ScrollView
            style={styles.scrollArea}
            contentContainerStyle={styles.container}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            onScroll={scrollHandler}
            scrollEventThrottle={16}
            bounces={false}
            showsVerticalScrollIndicator={false}>
            <View style={styles.header}><View><Text style={[styles.kicker, { color: colors.secondaryText }]}>{strings.addClass.kicker}</Text><Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{editingClass ? strings.addClass.editTitle : strings.addClass.addTitle}</Text><Text style={[styles.subtitle, { color: colors.mutedText }]}>{strings.addClass.subtitle}</Text></View></View>
            <Text style={[styles.label, { color: colors.secondaryText }]}>{strings.addClass.dayLabel}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" accessibilityLabel={strings.addClass.dayA11y}>
              <View style={styles.daysTrack}>
                {DAYS.map((item) => (
                  <Pressable
                    key={item}
                    onPress={() => setDay(item)}
                    style={[styles.day, { backgroundColor: colors.surfaceMuted }]}
                    accessibilityRole="radio"
                    accessibilityLabel={item}
                    accessibilityState={{ checked: day === item }}
                  />
                ))}
                <Animated.View
                  pointerEvents="none"
                  style={[styles.dayIndicator, { backgroundColor: colors.selectedPill }, dayIndicatorStyle]}
                />
                <View pointerEvents="none" style={styles.dayLabelsRow}>
                  {DAYS.map((item, index) => (
                    <View key={item} style={styles.dayLabelSlot}>
                      <DayLabel label={strings.days.short[index]} index={index} progress={dayProgress} colors={colors} />
                    </View>
                  ))}
                </View>
              </View>
            </ScrollView>
            <Field label={strings.addClass.courseNameLabel} value={courseName} onChangeText={setCourseName} placeholder={strings.addClass.courseNamePlaceholder} colors={colors} error={errorField === 'courseName'} />
            <Field label={strings.addClass.courseShortcutLabel} value={courseCode} onChangeText={setCourseCode} placeholder={strings.addClass.courseShortcutPlaceholder} colors={colors} />
            <View style={styles.row}>
              <TimeField label={strings.addClass.startTimeLabel} value={startTime} onChangeText={setStartTime} placeholder={strings.addClass.startTimePlaceholder} meridiem={startMeridiem} setMeridiem={(value) => { setStartMeridiem(value); setEndMeridiem(value); }} colors={colors} error={errorField === 'startTime' || errorField === 'conflict'} />
              <TimeField label={strings.addClass.endTimeLabel} value={endTime} onChangeText={setEndTime} placeholder={strings.addClass.endTimePlaceholder} meridiem={endMeridiem} setMeridiem={(value) => { setEndMeridiem(value); }} colors={colors} error={errorField === 'endTime' || errorField === 'conflict'} />
            </View>
            <Field label={strings.addClass.classroomLabel} value={room} onChangeText={setRoom} placeholder={strings.addClass.classroomPlaceholder} colors={colors} error={errorField === 'room'} />
            <Field label={strings.addClass.campusLabel} value={campus} onChangeText={setCampus} placeholder={strings.addClass.campusPlaceholder} colors={colors} />
            <Field label={strings.addClass.facultyLabel} value={faculty} onChangeText={setFaculty} placeholder={strings.addClass.facultyPlaceholder} colors={colors} />
            {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
          </Animated.ScrollView>
          </GestureDetector>
          <View style={[styles.footer, { backgroundColor: colors.background, borderTopColor: colors.border }]}>
            <Pressable
              onPress={save}
              accessibilityRole="button"
              accessibilityLabel={editingClass ? strings.addClass.saveChangesA11y : strings.addClass.addClassA11y}
              style={[styles.save, { backgroundColor: colors.selectedPill }]}>
              <Text style={styles.saveText}>{editingClass ? strings.addClass.saveChanges : strings.addClass.addClass}</Text>
            </Pressable>
          </View>
          </SafeAreaView>
        </Animated.View>
        </GestureDetector>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
      <ConfirmDialog
        visible={discardVisible}
        onCancel={() => setDiscardVisible(false)}
        onConfirm={() => {
          setDiscardVisible(false);
          onClose();
        }}
        blurTarget={blurTarget}
        colors={colors}
        isDark={isDark}
        title={strings.addClass.discardTitle}
        message={strings.addClass.discardMessage}
        cancelLabel={strings.addClass.keepEditing}
        confirmLabel={strings.addClass.discard}
        confirmDestructive
      />
    </>
  );
}

function DraggableInput({
  containerStyle,
  placeholder,
  accessibilityLabel,
  ...props
}: TextInputProps & { containerStyle?: StyleProp<ViewStyle> }) {
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const focusInput = () => {
    const input = inputRef.current;
    if (!input) return;
    // Dismissing the keyboard (back button, drag-to-dismiss, etc.) can leave
    // this input focused. focus() is then a no-op and does not reopen the
    // keyboard, so blur first and focus again on the next frame.
    if (!Keyboard.isVisible()) {
      input.blur();
      requestAnimationFrame(() => inputRef.current?.focus());
      return;
    }
    input.focus();
  };
  return (
    <View style={[styles.inputWrap, containerStyle]}>
      <TextInput ref={inputRef} placeholder={placeholder} accessibilityLabel={accessibilityLabel} {...props} />
      {/* Transparent hit layer: drags go to the sheet pan, taps focus the input. */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={focusInput}
        accessible={false}
      />
    </View>
  );
}

function TimeField({ label, value, onChangeText, placeholder, meridiem, setMeridiem, colors, error }: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; meridiem: Meridiem; setMeridiem: (value: Meridiem) => void; colors: AppColors; error?: boolean }) {
  return <View style={styles.timeField}><Text style={[styles.label, { color: error ? '#d14343' : colors.secondaryText }]}>{label}</Text><View style={styles.timeRow}><DraggableInput accessibilityLabel={label.replace(' *', '')} containerStyle={styles.timeInput} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.mutedText} keyboardType="numbers-and-punctuation" style={[styles.input, { color: colors.text, borderColor: error ? '#d14343' : colors.border, backgroundColor: colors.card }, error && styles.inputError]} /><MeridiemToggle value={meridiem} onChange={setMeridiem} colors={colors} /></View></View>;
}

function Field({ label, value, onChangeText, placeholder, colors, half = false, error = false }: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; colors: AppColors; half?: boolean; error?: boolean }) {
  return <View style={[styles.field, half && styles.half]}><Text style={[styles.label, { color: error ? '#d14343' : colors.secondaryText }]}>{label}</Text><DraggableInput accessibilityLabel={label.replace(' *', '')} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.mutedText} autoCapitalize="words" style={[styles.input, { color: colors.text, borderColor: error ? '#d14343' : colors.border, backgroundColor: colors.card }, error && styles.inputError]} /></View>;
}

const styles = StyleSheet.create({
  modalRoot: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'flex-end',
    zIndex: 40,
    elevation: 40,
  },
  modalBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, opacity: 0 },
  keyboardWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '92%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 24,
  },
  inputWrap: {
    position: 'relative',
  },
  handleArea: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    opacity: 0.35,
  },
  dismissHint: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginTop: 5,
    opacity: 0.85,
  },
  overlay: { flexShrink: 1 }, scrollArea: { flexShrink: 1 }, container: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 20 }, footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12 }, header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 24 }, kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 1.4 }, title: { fontSize: 28, fontWeight: '800', marginTop: 4 }, subtitle: { fontSize: 13, marginTop: 5 }, label: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, marginBottom: 7, marginTop: 13 }, daysTrack: { flexDirection: 'row', gap: DAY_GAP, position: 'relative' }, day: { width: DAY_CHIP_WIDTH, height: DAY_CHIP_HEIGHT, borderRadius: 12 }, dayIndicator: { position: 'absolute', top: 0, left: 0, width: DAY_CHIP_WIDTH, height: DAY_CHIP_HEIGHT, borderRadius: 12, zIndex: 1 }, dayLabelsRow: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, flexDirection: 'row', gap: DAY_GAP, zIndex: 2 }, dayLabelSlot: { width: DAY_CHIP_WIDTH, height: DAY_CHIP_HEIGHT, alignItems: 'center', justifyContent: 'center' }, dayText: { fontSize: 12, fontWeight: '800' }, row: { flexDirection: 'row', gap: 12 }, timeField: { flex: 1 }, field: { flex: 1 }, half: { flex: 1 }, timeRow: { alignItems: 'center', flexDirection: 'row', gap: 6 }, input: { borderRadius: 11, borderWidth: 1, fontSize: 15, paddingHorizontal: 12, paddingVertical: 11 }, timeInput: { flex: 1, minWidth: 0 }, inputError: { shadowColor: '#d14343', shadowOpacity: 0.35, shadowRadius: 8, elevation: 4 }, meridiem: { borderRadius: 10, padding: 2, position: 'relative' }, meridiemIndicator: { position: 'absolute', top: 2, left: 2, right: 2, height: MERIDIEM_OPTION_HEIGHT, borderRadius: 8 }, meridiemOption: { height: MERIDIEM_OPTION_HEIGHT, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7, zIndex: 1 }, meridiemText: { fontSize: 10, fontWeight: '800' }, error: { color: '#d14343', fontSize: 13, marginTop: 16 }, save: { alignItems: 'center', borderRadius: 12, minHeight: 50, justifyContent: 'center' }, saveText: { color: '#fff', fontSize: 15, fontWeight: '800' },
});
