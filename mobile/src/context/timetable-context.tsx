import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import bundledData from '@/data/timetable.json';

export type TimetableClass = typeof bundledData.classes[number] & {
  custom_id?: string;
  is_custom?: boolean;
};

export type TimetableData = Omit<typeof bundledData, 'holidays' | 'exam_venues' | 'classes'> & {
  holidays: Record<string, unknown>[];
  classes: TimetableClass[];
};

type TimetableContextValue = {
  data: TimetableData;
  ready: boolean;
  syncing: boolean;
  error: string | null;
  hasCredentials: boolean;
  remindersEnabled: boolean;
  login: (username: string, password: string) => Promise<void>;
  refresh: () => Promise<void>;
  classes: TimetableData['classes'];
  addCustomClass: (input: CustomClassInput) => Promise<void>;
  updateCustomClass: (id: string, input: CustomClassInput) => Promise<void>;
  deleteCustomClass: (id: string) => Promise<void>;
  logout: () => Promise<void>;
  setRemindersEnabled: (enabled: boolean) => Promise<void>;
};

const DATA_KEY = 'kaya.timetable.data';
const USERNAME_KEY = 'kaya.credentials.username';
const PASSWORD_KEY = 'kaya.credentials.password';
const REMINDERS_KEY = 'kaya.reminders.enabled';
const CUSTOM_CLASSES_KEY = 'kaya.custom.classes';
const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '');

export type CustomClassInput = {
  day: string;
  startTime: string;
  endTime: string;
  room: string;
  campus?: string;
  faculty?: string;
  courseName: string;
  courseCode?: string;
};

function formatCampus(campus?: string) {
  const clean = campus?.trim().toUpperCase() ?? '';
  if (!clean) return '';
  return /^\d+$/.test(clean) ? `C${clean}` : clean;
}

function classIdentity(item: TimetableClass) {
  return `${item.day}|${item.time}|${item.room}|${item.course_name}`;
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

function getStartTime(time: string) {
  const range = time.split('|')[1]?.trim() ?? time;
  return range.split('-')[0]?.trim() ?? '00:00';
}

function dayNumber(day: string) {
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].indexOf(day) + 1;
}

function getReminderClasses(data: TimetableData['classes']) {
  const sorted = [...data].sort((a, b) => {
    const dayDiff = dayNumber(a.day) - dayNumber(b.day);
    if (dayDiff !== 0) return dayDiff;
    return getStartTime(a.time).localeCompare(getStartTime(b.time));
  });
  const reminders: TimetableData['classes'] = [];

  for (const item of sorted) {
    const previous = reminders[reminders.length - 1];
    const previousRange = previous?.time.split('|')[1]?.trim().split('-').map((part) => part.trim());
    const currentStart = getStartTime(item.time);
    const sameLabSession = previous &&
      item.type === 'LAB' &&
      previous.type === 'LAB' &&
      previous.day === item.day &&
      previous.course === item.course &&
      previous.room === item.room &&
      previous.faculty === item.faculty &&
      previousRange?.[1] === currentStart;

    if (!sameLabSession) reminders.push(item);
  }

  return reminders;
}

async function scheduleReminders(data: TimetableData) {
  const permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) return;

  await Notifications.cancelAllScheduledNotificationsAsync();

  for (const item of getReminderClasses(data.classes)) {
    const [hour, minute] = getStartTime(item.time).split(':').map(Number);
    const reminderMinute = minute - 10;
    const triggerHour = reminderMinute < 0 ? hour - 1 : hour;
    const triggerMinute = reminderMinute < 0 ? reminderMinute + 60 : reminderMinute;
    if (triggerHour < 0) continue;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: `Upcoming: ${item.course}`,
        body: `${item.course_name} starts in 10 minutes · ${item.room}`,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        weekday: dayNumber(item.day),
        hour: triggerHour,
        minute: triggerMinute,
      },
    });
  }
}

const TimetableContext = createContext<TimetableContextValue | null>(null);

export function TimetableProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<TimetableData>(bundledData as TimetableData);
  const [ready, setReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [credentials, setCredentials] = useState<{ username: string; password: string } | null>(null);
  const [remindersEnabled, setReminders] = useState(false);
  const [customClasses, setCustomClasses] = useState<TimetableClass[]>([]);

  const saveData = useCallback(async (nextData: TimetableData) => {
    setData(nextData);
    await AsyncStorage.setItem(DATA_KEY, JSON.stringify(nextData));
  }, []);

  const requestSync = useCallback(async (username: string, password: string) => {
    if (!API_URL) {
      throw new Error('Set EXPO_PUBLIC_API_URL to the address of your Kaya API.');
    }

    const response = await fetch(`${API_URL}/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.EXPO_PUBLIC_API_KEY ? { 'X-API-Key': process.env.EXPO_PUBLIC_API_KEY } : {}),
      },
      body: JSON.stringify({ username, password }),
    });
    const body = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(body.detail ?? 'Could not sync with Kaya.');
    }

    return body as TimetableData;
  }, []);

  const syncWithCredentials = useCallback(async (username: string, password: string) => {
    setSyncing(true);
    setError(null);
    try {
      const nextData = await requestSync(username, password);
      await saveData(nextData);
      if (remindersEnabled) await scheduleReminders({ ...nextData, classes: [...nextData.classes, ...customClasses] });
    } catch (syncError) {
      const message = syncError instanceof Error ? syncError.message : 'Sync failed.';
      setError(message);
      throw syncError;
    } finally {
      setSyncing(false);
    }
  }, [requestSync, remindersEnabled, saveData, customClasses]);

  const login = useCallback(async (username: string, password: string) => {
    const cleanUsername = username.trim();
    if (!cleanUsername || !password) throw new Error('Enter both username and password.');

    await syncWithCredentials(cleanUsername, password);
    await SecureStore.setItemAsync(USERNAME_KEY, cleanUsername);
    await SecureStore.setItemAsync(PASSWORD_KEY, password);
    setCredentials({ username: cleanUsername, password });
  }, [syncWithCredentials]);

  const refresh = useCallback(async () => {
    if (!credentials) throw new Error('Log in before syncing.');
    await syncWithCredentials(credentials.username, credentials.password);
  }, [credentials, syncWithCredentials]);

  const logout = useCallback(async () => {
    await SecureStore.deleteItemAsync(USERNAME_KEY);
    await SecureStore.deleteItemAsync(PASSWORD_KEY);
    setCredentials(null);
  }, []);

  const setRemindersEnabled = useCallback(async (enabled: boolean) => {
    setReminders(enabled);
    await AsyncStorage.setItem(REMINDERS_KEY, String(enabled));
    if (enabled) await scheduleReminders({ ...data, classes: [...data.classes, ...customClasses] });
    else await Notifications.cancelAllScheduledNotificationsAsync();
  }, [data, customClasses]);

  const addCustomClass = useCallback(async (input: CustomClassInput) => {
    const campus = formatCampus(input.campus);
    const room = campus ? `${campus}-${input.room.trim()}` : input.room.trim();
    const nextClass: TimetableClass = {
      custom_id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      is_custom: true,
      course: input.courseCode?.trim() || 'CUSTOM',
      course_name: input.courseName.trim(),
      section: '',
      faculty: input.faculty?.trim() || 'Personal class',
      faculty_code: '',
      faculty_mobile: '',
      day: input.day,
      time: `CUSTOM | ${input.startTime}-${input.endTime}`,
      room,
      type: 'CUSTOM',
      support_staff: [],
    };
    const nextCustomClasses = [...customClasses, nextClass];
    setCustomClasses(nextCustomClasses);
    await AsyncStorage.setItem(CUSTOM_CLASSES_KEY, JSON.stringify(nextCustomClasses));
    if (remindersEnabled) await scheduleReminders({ ...data, classes: [...data.classes, ...nextCustomClasses] });
  }, [customClasses, data, remindersEnabled]);

  const updateCustomClass = useCallback(async (id: string, input: CustomClassInput) => {
    const campus = formatCampus(input.campus);
    const room = campus ? `${campus}-${input.room.trim()}` : input.room.trim();
    const nextCustomClasses = customClasses.map((item) => (item.custom_id === id || classIdentity(item) === id) ? {
      ...item,
      course: input.courseCode?.trim() || 'CUSTOM',
      course_name: input.courseName.trim(),
      faculty: input.faculty?.trim() || 'Personal class',
      day: input.day,
      time: `CUSTOM | ${input.startTime}-${input.endTime}`,
      room,
    } : item);
    setCustomClasses(nextCustomClasses);
    await AsyncStorage.setItem(CUSTOM_CLASSES_KEY, JSON.stringify(nextCustomClasses));
    if (remindersEnabled) await scheduleReminders({ ...data, classes: [...data.classes, ...nextCustomClasses] });
  }, [customClasses, data, remindersEnabled]);

  const deleteCustomClass = useCallback(async (id: string) => {
    const nextCustomClasses = customClasses.filter((item) => item.custom_id !== id && classIdentity(item) !== id);
    setCustomClasses(nextCustomClasses);
    await AsyncStorage.setItem(CUSTOM_CLASSES_KEY, JSON.stringify(nextCustomClasses));
    if (remindersEnabled) await scheduleReminders({ ...data, classes: [...data.classes, ...nextCustomClasses] });
  }, [customClasses, data, remindersEnabled]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [savedData, username, password, savedReminders, savedCustomClasses] = await Promise.all([
        AsyncStorage.getItem(DATA_KEY),
        SecureStore.getItemAsync(USERNAME_KEY),
        SecureStore.getItemAsync(PASSWORD_KEY),
        AsyncStorage.getItem(REMINDERS_KEY),
        AsyncStorage.getItem(CUSTOM_CLASSES_KEY),
      ]);

      if (!mounted) return;
      if (savedData) {
        try { setData(JSON.parse(savedData) as TimetableData); } catch { /* bundled fallback */ }
      }
      if (username && password) setCredentials({ username, password });
      setReminders(savedReminders === 'true');
      if (savedCustomClasses) {
        try {
          const parsed = JSON.parse(savedCustomClasses) as TimetableClass[];
          const normalized = parsed.map((item, index) => ({
            ...item,
            custom_id: item.custom_id ?? `custom-legacy-${index}-${Date.now()}`,
            is_custom: true,
          }));
          setCustomClasses(normalized);
          await AsyncStorage.setItem(CUSTOM_CLASSES_KEY, JSON.stringify(normalized));
        } catch { /* empty fallback */ }
      }
      setReady(true);
    })();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (ready && credentials) {
      syncWithCredentials(credentials.username, credentials.password).catch(() => {});
    }
  }, [ready, credentials, syncWithCredentials]);

  const classes = useMemo(() => [...data.classes, ...customClasses], [data.classes, customClasses]);
  const value = useMemo(() => ({
    data, ready, syncing, error, hasCredentials: credentials !== null, remindersEnabled, classes,
    login, refresh, logout, setRemindersEnabled, addCustomClass, updateCustomClass, deleteCustomClass,
  }), [data, ready, syncing, error, credentials, remindersEnabled, classes, login, refresh, logout, setRemindersEnabled, addCustomClass, updateCustomClass, deleteCustomClass]);

  return <TimetableContext.Provider value={value}>{children}</TimetableContext.Provider>;
}

export function useTimetable() {
  const context = useContext(TimetableContext);
  if (!context) throw new Error('useTimetable must be used inside TimetableProvider');
  return context;
}
