import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { LayoutAnimation, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { AppColors, useAppTheme } from '@/context/theme-context';
import { CustomClassInput, TimetableClass, useTimetable } from '@/features/timetable/timetable-context';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
type Meridiem = 'AM' | 'PM';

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

type Props = { visible: boolean; onClose: () => void; editingClass?: TimetableClass | null };
type ErrorField = 'courseName' | 'startTime' | 'endTime' | 'room' | 'conflict' | '';

export function AddClassModal({ visible, onClose, editingClass = null }: Props) {
  const { colors } = useAppTheme();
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
  const progress = useSharedValue(visible ? 1 : 0);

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
    progress.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) });
  }, [visible, editingClass, progress]);

  useEffect(() => {
    if (!visible && mounted) progress.value = withTiming(0, { duration: 220, easing: Easing.in(Easing.cubic) }, (finished) => { if (finished) runOnJS(setMounted)(false); });
  }, [visible, mounted, progress]);

  const panelStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      { translateY: (1 - progress.value) * 34 },
      { scale: 0.985 + progress.value * 0.015 },
    ],
  }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.value * 0.72,
  }));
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
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Animated.View pointerEvents="none" style={[styles.modalBackdrop, { backgroundColor: colors.background }, backdropStyle]} />
        <Animated.View style={[styles.modalContent, { backgroundColor: colors.background }, panelStyle]}>
          <SafeAreaView style={styles.overlay}>
          <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
            <View style={styles.header}><View><Text style={[styles.kicker, { color: colors.secondaryText }]}>PERSONAL ENTRY</Text><Text style={[styles.title, { color: colors.text }]}>{editingClass ? 'Edit class' : 'Add a class'}</Text><Text style={[styles.subtitle, { color: colors.mutedText }]}>Add classes not in Kaya Portal</Text></View><Pressable onPress={onClose} style={[styles.close, { backgroundColor: colors.surfaceMuted }]}><Text style={[styles.closeText, { color: colors.text }]}>×</Text></Pressable></View>
            <Text style={[styles.label, { color: colors.secondaryText }]}>DAY</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days}>{DAYS.map((item) => <Pressable key={item} onPress={() => setDay(item)} style={[styles.day, { backgroundColor: day === item ? colors.selectedPill : colors.surfaceMuted }]}><Text style={[styles.dayText, { color: day === item ? '#fff' : colors.secondaryText }]}>{item.slice(0, 3)}</Text></Pressable>)}</ScrollView>
            <Field label="Course name *" value={courseName} onChangeText={setCourseName} placeholder="e.g. Operating Systems" colors={colors} error={errorField === 'courseName'} />
            <Field label="Course shortcut" value={courseCode} onChangeText={setCourseCode} placeholder="Optional, e.g. OS" colors={colors} />
            <View style={styles.row}>
              <TimeField label="Start time *" value={startTime} onChangeText={setStartTime} placeholder="8" meridiem={startMeridiem} setMeridiem={(value) => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setStartMeridiem(value); setEndMeridiem(value); }} colors={colors} error={errorField === 'startTime' || errorField === 'conflict'} />
              <TimeField label="End time *" value={endTime} onChangeText={setEndTime} placeholder="9" meridiem={endMeridiem} setMeridiem={(value) => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setEndMeridiem(value); }} colors={colors} error={errorField === 'endTime' || errorField === 'conflict'} />
            </View>
            <Field label="Classroom *" value={room} onChangeText={setRoom} placeholder="e.g. A006" colors={colors} error={errorField === 'room'} />
            <Field label="Campus" value={campus} onChangeText={setCampus} placeholder="Optional" colors={colors} />
            <Field label="Faculty name" value={faculty} onChangeText={setFaculty} placeholder="Optional" colors={colors} />
            {!!error && <Text style={styles.error}>{error}</Text>}
            <Pressable onPress={save} style={[styles.save, { backgroundColor: colors.selectedPill }]}><Text style={styles.saveText}>{editingClass ? 'Save changes' : 'Add class'}</Text></Pressable>
          </ScrollView>
          </SafeAreaView>
        </Animated.View>
      </View>
    </Modal>
  );
}

function TimeField({ label, value, onChangeText, placeholder, meridiem, setMeridiem, colors, error }: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; meridiem: Meridiem; setMeridiem: (value: Meridiem) => void; colors: AppColors; error?: boolean }) {
  return <View style={styles.timeField}><Text style={[styles.label, { color: error ? '#d14343' : colors.secondaryText }]}>{label}</Text><View style={styles.timeRow}><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.mutedText} keyboardType="numbers-and-punctuation" style={[styles.input, styles.timeInput, { color: colors.text, borderColor: error ? '#d14343' : colors.border, backgroundColor: colors.card }, error && styles.inputError]} /><View style={[styles.meridiem, { backgroundColor: colors.surfaceMuted }]}>{(['AM', 'PM'] as Meridiem[]).map((item) => <Pressable key={item} onPress={() => setMeridiem(item)} style={[styles.meridiemOption, meridiem === item && { backgroundColor: colors.selectedPill }]}><Text style={[styles.meridiemText, { color: meridiem === item ? '#fff' : colors.secondaryText }]}>{item}</Text></Pressable>)}</View></View></View>;
}

function Field({ label, value, onChangeText, placeholder, colors, half = false, error = false }: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; colors: AppColors; half?: boolean; error?: boolean }) {
  return <View style={[styles.field, half && styles.half]}><Text style={[styles.label, { color: error ? '#d14343' : colors.secondaryText }]}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.mutedText} autoCapitalize="words" style={[styles.input, { color: colors.text, borderColor: error ? '#d14343' : colors.border, backgroundColor: colors.card }, error && styles.inputError]} /></View>;
}

const styles = StyleSheet.create({
  modalRoot: { flex: 1 }, modalBackdrop: StyleSheet.absoluteFill, modalContent: { flex: 1 }, overlay: { flex: 1 }, container: { padding: 20, paddingBottom: 40 }, header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 24 }, kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 1.4 }, title: { fontSize: 28, fontWeight: '800', marginTop: 4 }, subtitle: { fontSize: 13, marginTop: 5 }, close: { alignItems: 'center', borderRadius: 18, height: 36, justifyContent: 'center', width: 36 }, closeText: { fontSize: 26, lineHeight: 28 }, label: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, marginBottom: 7, marginTop: 13 }, days: { gap: 7 }, day: { borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10 }, dayText: { fontSize: 12, fontWeight: '800' }, row: { flexDirection: 'row', gap: 12 }, timeField: { flex: 1 }, field: { flex: 1 }, half: { flex: 1 }, timeRow: { alignItems: 'center', flexDirection: 'row', gap: 6 }, input: { borderRadius: 11, borderWidth: 1, fontSize: 15, paddingHorizontal: 12, paddingVertical: 11 }, timeInput: { flex: 1, minWidth: 0 }, inputError: { shadowColor: '#d14343', shadowOpacity: 0.35, shadowRadius: 8, elevation: 4 }, meridiem: { borderRadius: 10, padding: 2 }, meridiemOption: { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 5 }, meridiemText: { fontSize: 10, fontWeight: '800' }, error: { color: '#d14343', fontSize: 13, marginTop: 16 }, save: { alignItems: 'center', borderRadius: 12, marginTop: 20, minHeight: 50, justifyContent: 'center' }, saveText: { color: '#fff', fontSize: 15, fontWeight: '800' },
});
