import * as Haptics from 'expo-haptics';
import { BlurView } from 'expo-blur';
import React, { useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, type StyleProp, type TextInputProps, type ViewStyle, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { Easing, Extrapolation, interpolate, interpolateColor, runOnJS, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

import { AppColors, useAppTheme } from '@/context/theme-context';
import { CustomClassInput, TimetableClass, useTimetable } from '@/features/timetable/timetable-context';
import { useAndroidBackHandler } from '@/hooks/use-android-back-handler';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHEET_TRAVEL = 460;
const DAY_CHIP_WIDTH = 54;
const DAY_CHIP_HEIGHT = 36;
const DAY_GAP = 7;
const DAY_CHIP_STEP = DAY_CHIP_WIDTH + DAY_GAP;
const MERIDIEM_OPTION_HEIGHT = 22;
type Meridiem = 'AM' | 'PM';

function DayLabel({ label, index, progress, colors }: { label: string; index: number; progress: SharedValue<number>; colors: AppColors }) {
  const textStyle = useAnimatedStyle(() => {
    const active = Math.max(0, Math.min(1, 1 - Math.abs(progress.value - index)));
    return { color: interpolateColor(active, [0, 1], [colors.secondaryText, '#FFFFFF']) };
  });
  return <Animated.Text style={[styles.dayText, textStyle]}>{label}</Animated.Text>;
}

function MeridiemToggle({ value, onChange, colors }: { value: Meridiem; onChange: (value: Meridiem) => void; colors: AppColors }) {
  const progress = useSharedValue(value === 'PM' ? 1 : 0);

  useEffect(() => {
    progress.value = withTiming(value === 'PM' ? 1 : 0, { duration: 220, easing: Easing.out(Easing.cubic) });
  }, [value, progress]);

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
      <Pressable onPress={() => onChange('AM')} style={styles.meridiemOption} accessibilityRole="button" accessibilityState={{ selected: value === 'AM' }}>
        <Animated.Text style={[styles.meridiemText, amTextStyle]}>AM</Animated.Text>
      </Pressable>
      <Pressable onPress={() => onChange('PM')} style={styles.meridiemOption} accessibilityRole="button" accessibilityState={{ selected: value === 'PM' }}>
        <Animated.Text style={[styles.meridiemText, pmTextStyle]}>PM</Animated.Text>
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
  const { colors, isDark } = useAppTheme();
  const { classes, addCustomClass, updateCustomClass } = useTimetable();
  const [mounted, setMounted] = useState(visible);
  const [day, setDay] = useState(DAYS[new Date().getDay()]);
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
  const progress = useSharedValue(0);
  const dragY = useSharedValue(0);
  const sheetHeight = useSharedValue(560);
  const scrollAtTop = useSharedValue(true);
  const closing = useSharedValue(false);
  const dayIndex = Math.max(0, DAYS.indexOf(day));
  const dayProgress = useSharedValue(dayIndex);

  useEffect(() => {
    dayProgress.value = withSpring(dayIndex, { damping: 24, stiffness: 240, mass: 0.8 });
  }, [dayIndex, dayProgress]);

  const dayIndicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: dayProgress.value * DAY_CHIP_STEP }],
  }));

  const nativeScrollGesture = useMemo(() => Gesture.Native(), []);

  const dragGesture = useMemo(() => {
    const springBack = () => {
      'worklet';
      dragY.value = withSpring(0, { damping: 24, stiffness: 230, mass: 0.85 });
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
        if (dragged > closeThreshold) {
          // Slow drag past the threshold: ease the rest of the way down.
          closing.value = true;
          const remaining = Math.max(0, target - dragged);
          const duration = Math.min(540, Math.max(400, 400 + remaining * 0.25));
          runOnJS(triggerDismissHaptic)();
          dragY.value = withTiming(
            target,
            { duration, easing: Easing.bezier(0.32, 0, 0.22, 1) },
            (finished) => {
              if (finished) runOnJS(onClose)();
            }
          );
        } else if (event.velocityY > 1100 && dragged > 10) {
          // Fast downward flick: keep moving immediately on release, then
          // accelerate through the middle and finish quickly.
          closing.value = true;
          dragY.value = withTiming(
            target,
            { duration: 300, easing: Easing.bezier(0.22, 0.12, 0.88, 0.6) },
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
  }, [closing, dragY, nativeScrollGesture, onClose, scrollAtTop, sheetHeight]);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollAtTop.value = event.contentOffset.y <= 1;
    },
  });

  useEffect(() => {
    if (!visible) return;
    setMounted(true);
    if (editingClass) {
      const [storedStart, storedEnd] = inputTime(editingClass);
      const start = from24Hour(storedStart);
      const end = from24Hour(storedEnd);
      const [campusPart, ...roomParts] = editingClass.room.split('-');
      setDay(editingClass.day); setCourseName(editingClass.course_name); setCourseCode(editingClass.course === 'CUSTOM' ? '' : editingClass.course);
      setStartTime(start.time); setStartMeridiem(start.meridiem); setEndTime(end.time); setEndMeridiem(end.meridiem);
      setCampus(/^C\d+$/i.test(campusPart) ? campusPart : ''); setRoom(roomParts.length ? roomParts.join('-') : editingClass.room);
      setFaculty(editingClass.faculty === 'Personal class' ? '' : editingClass.faculty);
    } else {
      setDay(DAYS[new Date().getDay()]); setCourseName(''); setCourseCode(''); setStartTime(''); setEndTime('');
      setStartMeridiem('AM'); setEndMeridiem('AM'); setRoom(''); setCampus(''); setFaculty('');
    }
    setError(''); setErrorField('');
    dragY.value = 0;
    scrollAtTop.value = true;
    closing.value = false;
    progress.value = 0;
    requestAnimationFrame(() => {
      progress.value = withTiming(1, { duration: 460, easing: Easing.bezier(0.16, 1, 0.3, 1) });
    });
  }, [visible, editingClass, progress]);

  useEffect(() => {
    if (!visible && mounted) {
      progress.value = withTiming(0, { duration: 320, easing: Easing.bezier(0.32, 0, 0.67, 0) }, (finished) => { if (finished) runOnJS(setMounted)(false); });
    }
  }, [visible, mounted, progress]);

  useAndroidBackHandler(mounted, () => {
    if (visible && !closing.value) onClose();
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
    if (!courseName.trim()) return fail('courseName', 'Course name is required.');
    if (!start) return fail('startTime', 'Enter a valid start time, such as 3:30.');
    if (!end) return fail('endTime', 'Enter a valid end time, such as 5.');
    if (!room.trim()) return fail('room', 'Classroom is required.');
    const startMinutes = minutes(start); const endMinutes = minutes(end);
    if (endMinutes <= startMinutes) return fail('endTime', 'End time must be later than start time.');

    const conflict = classes.find((item) => {
      if (item.day !== day || item.custom_id === editingClass?.custom_id) return false;
      const [existingStart, existingEnd] = inputTime(item).map(minutes);
      return existingStart >= 0 && existingEnd >= 0 && startMinutes < existingEnd && endMinutes > existingStart;
    });
    if (conflict) return fail('conflict', `This conflicts with ${conflict.course_name} (${conflict.time.split('|')[1]?.trim()}).`);

    const input: CustomClassInput = { day, startTime: start, endTime: end, room, campus, faculty, courseName, courseCode };
    if (editingClass) {
      const editId = editingClass.custom_id ?? `${editingClass.day}|${editingClass.time}|${editingClass.room}|${editingClass.course_name}`;
      await updateCustomClass(editId, input);
    }
    else await addCustomClass(input);
    onClose();
  };

  if (!mounted) return null;

  return (
      <GestureHandlerRootView style={styles.modalRoot}>
        <Animated.View pointerEvents="none" style={[styles.modalBackdrop, backdropStyle]}>
          <BlurView
            intensity={15}
            tint={isDark ? 'dark' : 'light'}
            blurMethod="dimezisBlurViewSdk31Plus"
            blurTarget={blurTarget}
            style={StyleSheet.absoluteFill}
          />
          <View style={[StyleSheet.absoluteFill, styles.modalTint]} />
        </Animated.View>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close add class" />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.keyboardWrap}
          pointerEvents="box-none">
        <GestureDetector gesture={dragGesture}>
        <Animated.View
          onLayout={(event) => { sheetHeight.value = event.nativeEvent.layout.height; }}
          style={[styles.sheet, { backgroundColor: colors.background, borderColor: colors.border }, panelStyle]}>
          <View style={[styles.handle, { backgroundColor: colors.mutedText }]} />
          <SafeAreaView edges={['bottom']} style={styles.overlay}>
          <GestureDetector gesture={nativeScrollGesture}>
          <Animated.ScrollView
            contentContainerStyle={styles.container}
            keyboardShouldPersistTaps="handled"
            onScroll={scrollHandler}
            scrollEventThrottle={16}
            bounces={false}
            showsVerticalScrollIndicator={false}>
            <View style={styles.header}><View><Text style={[styles.kicker, { color: colors.secondaryText }]}>PERSONAL ENTRY</Text><Text style={[styles.title, { color: colors.text }]}>{editingClass ? 'Edit class' : 'Add a class'}</Text><Text style={[styles.subtitle, { color: colors.mutedText }]}>Add classes not in Kaya Portal</Text></View><Pressable onPress={onClose} style={[styles.close, { backgroundColor: colors.surfaceMuted }]}><Text style={[styles.closeText, { color: colors.text }]}>×</Text></Pressable></View>
            <Text style={[styles.label, { color: colors.secondaryText }]}>DAY</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.daysTrack}>
                {DAYS.map((item) => (
                  <Pressable
                    key={item}
                    onPress={() => setDay(item)}
                    style={[styles.day, { backgroundColor: colors.surfaceMuted }]}
                    accessibilityRole="button"
                    accessibilityLabel={item}
                    accessibilityState={{ selected: day === item }}
                  />
                ))}
                <Animated.View
                  pointerEvents="none"
                  style={[styles.dayIndicator, { backgroundColor: colors.selectedPill }, dayIndicatorStyle]}
                />
                <View pointerEvents="none" style={styles.dayLabelsRow}>
                  {DAYS.map((item, index) => (
                    <View key={item} style={styles.dayLabelSlot}>
                      <DayLabel label={item.slice(0, 3)} index={index} progress={dayProgress} colors={colors} />
                    </View>
                  ))}
                </View>
              </View>
            </ScrollView>
            <Field label="Course name *" value={courseName} onChangeText={setCourseName} placeholder="e.g. Operating Systems" colors={colors} error={errorField === 'courseName'} />
            <Field label="Course shortcut" value={courseCode} onChangeText={setCourseCode} placeholder="Optional, e.g. OS" colors={colors} />
            <View style={styles.row}>
              <TimeField label="Start time *" value={startTime} onChangeText={setStartTime} placeholder="8" meridiem={startMeridiem} setMeridiem={(value) => { setStartMeridiem(value); setEndMeridiem(value); }} colors={colors} error={errorField === 'startTime' || errorField === 'conflict'} />
              <TimeField label="End time *" value={endTime} onChangeText={setEndTime} placeholder="9" meridiem={endMeridiem} setMeridiem={(value) => { setEndMeridiem(value); }} colors={colors} error={errorField === 'endTime' || errorField === 'conflict'} />
            </View>
            <Field label="Classroom *" value={room} onChangeText={setRoom} placeholder="e.g. A006" colors={colors} error={errorField === 'room'} />
            <Field label="Campus" value={campus} onChangeText={setCampus} placeholder="Optional" colors={colors} />
            <Field label="Faculty name" value={faculty} onChangeText={setFaculty} placeholder="Optional" colors={colors} />
            {!!error && <Text style={styles.error}>{error}</Text>}
            <Pressable onPress={save} style={[styles.save, { backgroundColor: colors.selectedPill }]}><Text style={styles.saveText}>{editingClass ? 'Save changes' : 'Add class'}</Text></Pressable>
          </Animated.ScrollView>
          </GestureDetector>
          </SafeAreaView>
        </Animated.View>
        </GestureDetector>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
  );
}

function DraggableInput({
  containerStyle,
  placeholder,
  accessibilityLabel,
  ...props
}: TextInputProps & { containerStyle?: StyleProp<ViewStyle> }) {
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  return (
    <View style={[styles.inputWrap, containerStyle]}>
      <TextInput ref={inputRef} placeholder={placeholder} accessibilityLabel={accessibilityLabel} {...props} />
      {/* Transparent hit layer: drags go to the sheet pan, taps focus the input. */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => inputRef.current?.focus()}
        accessibilityRole="text"
        accessibilityLabel={accessibilityLabel ?? placeholder}
      />
    </View>
  );
}

function TimeField({ label, value, onChangeText, placeholder, meridiem, setMeridiem, colors, error }: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; meridiem: Meridiem; setMeridiem: (value: Meridiem) => void; colors: AppColors; error?: boolean }) {
  return <View style={styles.timeField}><Text style={[styles.label, { color: error ? '#d14343' : colors.secondaryText }]}>{label}</Text><View style={styles.timeRow}><DraggableInput containerStyle={styles.timeInput} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.mutedText} keyboardType="numbers-and-punctuation" style={[styles.input, { color: colors.text, borderColor: error ? '#d14343' : colors.border, backgroundColor: colors.card }, error && styles.inputError]} /><MeridiemToggle value={meridiem} onChange={setMeridiem} colors={colors} /></View></View>;
}

function Field({ label, value, onChangeText, placeholder, colors, half = false, error = false }: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; colors: AppColors; half?: boolean; error?: boolean }) {
  return <View style={[styles.field, half && styles.half]}><Text style={[styles.label, { color: error ? '#d14343' : colors.secondaryText }]}>{label}</Text><DraggableInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.mutedText} autoCapitalize="words" style={[styles.input, { color: colors.text, borderColor: error ? '#d14343' : colors.border, backgroundColor: colors.card }, error && styles.inputError]} /></View>;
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
  modalTint: { backgroundColor: 'rgba(0, 0, 0, 0.28)' },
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
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    opacity: 0.35,
    marginTop: 10,
    marginBottom: 2,
  },
  overlay: { flexShrink: 1 }, container: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 28 }, header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 24 }, kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 1.4 }, title: { fontSize: 28, fontWeight: '800', marginTop: 4 }, subtitle: { fontSize: 13, marginTop: 5 }, close: { alignItems: 'center', borderRadius: 18, height: 36, justifyContent: 'center', width: 36 }, closeText: { fontSize: 26, lineHeight: 28 }, label: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, marginBottom: 7, marginTop: 13 }, daysTrack: { flexDirection: 'row', gap: DAY_GAP, position: 'relative' }, day: { width: DAY_CHIP_WIDTH, height: DAY_CHIP_HEIGHT, borderRadius: 12 }, dayIndicator: { position: 'absolute', top: 0, left: 0, width: DAY_CHIP_WIDTH, height: DAY_CHIP_HEIGHT, borderRadius: 12, zIndex: 1 }, dayLabelsRow: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, flexDirection: 'row', gap: DAY_GAP, zIndex: 2 }, dayLabelSlot: { width: DAY_CHIP_WIDTH, height: DAY_CHIP_HEIGHT, alignItems: 'center', justifyContent: 'center' }, dayText: { fontSize: 12, fontWeight: '800' }, row: { flexDirection: 'row', gap: 12 }, timeField: { flex: 1 }, field: { flex: 1 }, half: { flex: 1 }, timeRow: { alignItems: 'center', flexDirection: 'row', gap: 6 }, input: { borderRadius: 11, borderWidth: 1, fontSize: 15, paddingHorizontal: 12, paddingVertical: 11 }, timeInput: { flex: 1, minWidth: 0 }, inputError: { shadowColor: '#d14343', shadowOpacity: 0.35, shadowRadius: 8, elevation: 4 }, meridiem: { borderRadius: 10, padding: 2, position: 'relative' }, meridiemIndicator: { position: 'absolute', top: 2, left: 2, right: 2, height: MERIDIEM_OPTION_HEIGHT, borderRadius: 8 }, meridiemOption: { height: MERIDIEM_OPTION_HEIGHT, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7, zIndex: 1 }, meridiemText: { fontSize: 10, fontWeight: '800' }, error: { color: '#d14343', fontSize: 13, marginTop: 16 }, save: { alignItems: 'center', borderRadius: 12, marginTop: 20, minHeight: 50, justifyContent: 'center' }, saveText: { color: '#fff', fontSize: 15, fontWeight: '800' },
});
