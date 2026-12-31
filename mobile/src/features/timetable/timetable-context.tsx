import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { AppState, AppStateStatus, Networking, Platform } from 'react-native';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { parseCustomClassesJson } from '@/features/timetable/custom-classes';
import { KayaSyncError, syncKaya } from '@/features/timetable/kaya-client';
import type { TimetableClass, TimetableData } from '@/features/timetable/types';

export type { TimetableClass, TimetableData } from '@/features/timetable/types';

type TimetableContextValue = {
  data: TimetableData;
  ready: boolean;
  syncing: boolean;
  error: string | null;
  syncStatus: 'idle' | 'syncing' | 'offline' | 'error';
  needsLogin: boolean;
  hasCredentials: boolean;
  loginVisible: boolean;
  remindersEnabled: boolean;
  reminderMinutes: 5 | 10 | 15;
  syncNotice: string | null;
  login: (username: string, password: string) => Promise<void>;
  showLogin: () => void;
  hideLogin: () => void;
  refresh: () => Promise<void>;
  classes: TimetableData['classes'];
  addCustomClass: (input: CustomClassInput) => Promise<void>;
  updateCustomClass: (id: string, input: CustomClassInput) => Promise<void>;
  deleteCustomClass: (id: string) => Promise<void>;
  clearCustomClasses: () => Promise<void>;
  logout: () => Promise<void>;
  setRemindersEnabled: (enabled: boolean) => Promise<void>;
  setReminderMinutes: (minutes: 5 | 10 | 15) => Promise<void>;
  exportCustomClasses: () => string;
  importCustomClasses: (json: string) => Promise<void>;
};

const DATA_KEY = 'kaya.timetable.data';
const USERNAME_KEY = 'kaya.credentials.username';
const PASSWORD_KEY = 'kaya.credentials.password';
const REMINDERS_KEY = 'kaya.reminders.enabled';
const REMINDER_MINUTES_KEY = 'kaya.reminders.minutes';
const CUSTOM_CLASSES_KEY = 'kaya.custom.classes';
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

const emptyData: TimetableData = {
  last_updated: '',
  student_name: '',
  email: '',
  roll_number: '',
  section: '',
  semester: '',
  academic_session: '',
  year: '',
  term: '',
  timetable_published: '',
  holidays: [],
  classes: [],
};

function formatCampus(campus?: string) {
  const clean = campus?.trim().toUpperCase() ?? '';
  if (!clean) return '';
  return /^\d+$/.test(clean) ? `C${clean}` : clean;
}

function classIdentity(item: TimetableClass) {
  return `${item.day}|${item.time}|${item.room}|${item.course_name}`;
}

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

let notificationPermissionGranted = false;
let requestedNotificationPermission = false;

async function ensureNotificationPermission() {
  if (Platform.OS === 'web') return false;
  if (notificationPermissionGranted) return true;

  const current = await Notifications.getPermissionsAsync();
  if (current.granted) {
    notificationPermissionGranted = true;
    return true;
  }
  if (requestedNotificationPermission || !current.canAskAgain) return false;

  requestedNotificationPermission = true;
  const requested = await Notifications.requestPermissionsAsync();
  notificationPermissionGranted = requested.granted;
  return requested.granted;
}

async function cancelScheduledReminders() {
  if (Platform.OS === 'web') return;
  await Notifications.cancelAllScheduledNotificationsAsync();
}

function clearNetworkCookies() {
  if (Platform.OS === 'web') return Promise.resolve();
  return new Promise<void>((resolve) => {
    const networking = Networking as
      | { clearCookies?: (callback: (result: boolean) => void) => void }
      | undefined;
    if (!networking?.clearCookies) {
      resolve();
      return;
    }
    try {
      networking.clearCookies(() => resolve());
    } catch {
      resolve();
    }
  });
}

function getStartTime(time: string) {
  const range = time.split('|')[1]?.trim() ?? time;
  return range.split('-')[0]?.trim() ?? '00:00';
}

function dayNumber(day: string) {
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].indexOf(day) + 1;
}

function reminderTrigger(day: string, startTime: string, leadMinutes: number) {
  const [hour, minute] = startTime.split(':').map(Number);
  const startMinutes = hour * 60 + minute;
  const reminderMinutes = startMinutes - leadMinutes;
  const weekday = dayNumber(day);
  const normalized = reminderMinutes < 0 ? reminderMinutes + 24 * 60 : reminderMinutes;
  return {
    weekday: reminderMinutes < 0 ? (weekday === 1 ? 7 : weekday - 1) : weekday,
    hour: Math.floor(normalized / 60),
    minute: normalized % 60,
  };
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

async function scheduleReminders(data: TimetableData, leadMinutes: 5 | 10 | 15) {
  if (Platform.OS === 'web') return false;
  const granted = await ensureNotificationPermission();
  if (!granted) return false;

  await Notifications.cancelAllScheduledNotificationsAsync();

  for (const item of getReminderClasses(data.classes)) {
    const trigger = reminderTrigger(item.day, getStartTime(item.time), leadMinutes);
    if (!Number.isFinite(trigger.hour) || !Number.isFinite(trigger.minute)) continue;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: `Upcoming: ${item.course}`,
        body: `${item.course_name} starts in ${leadMinutes} minutes · ${item.room}`,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        ...trigger,
      },
    });
  }
  return true;
}

const TimetableContext = createContext<TimetableContextValue | null>(null);

export function TimetableProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<TimetableData>(emptyData);
  const [ready, setReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'offline' | 'error'>('idle');
  const [needsLogin, setNeedsLogin] = useState(false);
  const [credentials, setCredentials] = useState<{ username: string; password: string } | null>(null);
  const [loginVisible, setLoginVisible] = useState(false);
  const [remindersEnabled, setReminders] = useState(false);
  const [reminderMinutes, setReminderMinutesState] = useState<5 | 10 | 15>(10);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [customClasses, setCustomClasses] = useState<TimetableClass[]>([]);
  const activeSync = useRef(0);
  const syncCounter = useRef(0);
  const sessionVersion = useRef(0);
  const lastForegroundSync = useRef(0);

  const saveData = useCallback(async (nextData: TimetableData) => {
    setData(nextData);
    await AsyncStorage.setItem(DATA_KEY, JSON.stringify(nextData));
  }, []);

  const syncWithCredentials = useCallback(async (username: string, password: string) => {
    if (activeSync.current !== 0) return false;
    const session = sessionVersion.current;
    const syncId = ++syncCounter.current;
    activeSync.current = syncId;
    setSyncing(true);
    setSyncStatus('syncing');
    setError(null);
    try {
      const nextData = await syncKaya(username, password);
      // A logout or newer session happened while the request was in flight;
      // never restore stale data into the cleared state.
      if (session !== sessionVersion.current) return false;
      await saveData(nextData);
      setNeedsLogin(false);
      setSyncStatus('idle');
      setSyncNotice('Timetable synced just now.');
      setTimeout(() => setSyncNotice(null), 3500);
      if (remindersEnabled) await scheduleReminders({ ...nextData, classes: [...nextData.classes, ...customClasses] }, reminderMinutes);
      return true;
    } catch (syncError) {
      if (session !== sessionVersion.current) return false;
      const message = syncError instanceof Error ? syncError.message : 'Sync failed.';
      setError(message);
      if (syncError instanceof KayaSyncError && syncError.code === 'AUTH') {
        setNeedsLogin(true);
        setSyncStatus('error');
      } else if (syncError instanceof KayaSyncError && syncError.code === 'NETWORK') {
        setSyncStatus('offline');
      } else {
        setSyncStatus('error');
      }
      throw syncError;
    } finally {
      if (session === sessionVersion.current) setSyncing(false);
      if (activeSync.current === syncId) activeSync.current = 0;
    }
  }, [remindersEnabled, reminderMinutes, saveData, customClasses]);

  const login = useCallback(async (username: string, password: string) => {
    const cleanUsername = username.trim();
    if (!cleanUsername || !password) throw new Error('Enter both username and password.');

    const session = sessionVersion.current;
    const synced = await syncWithCredentials(cleanUsername, password);
    if (session !== sessionVersion.current) return;
    if (!synced) throw new Error('A sync is already in progress. Try again in a moment.');
    await SecureStore.setItemAsync(USERNAME_KEY, cleanUsername);
    await SecureStore.setItemAsync(PASSWORD_KEY, password);
    if (session !== sessionVersion.current) return;
    setCredentials({ username: cleanUsername, password });
    setNeedsLogin(false);
    setLoginVisible(false);
  }, [syncWithCredentials]);

  const showLogin = useCallback(() => setLoginVisible(true), []);
  const hideLogin = useCallback(() => setLoginVisible(false), []);

  const refresh = useCallback(async () => {
    if (!credentials) throw new Error('Log in before syncing.');
    await syncWithCredentials(credentials.username, credentials.password);
  }, [credentials, syncWithCredentials]);

  const logout = useCallback(async () => {
    sessionVersion.current += 1;
    activeSync.current = 0;
    lastForegroundSync.current = 0;
    setCredentials(null);
    setCustomClasses([]);
    setData(emptyData);
    setNeedsLogin(false);
    setError(null);
    setSyncStatus('idle');
    setSyncNotice(null);
    setSyncing(false);
    setLoginVisible(false);
    setReminders(false);

    await Promise.all([
      SecureStore.deleteItemAsync(USERNAME_KEY),
      SecureStore.deleteItemAsync(PASSWORD_KEY),
      AsyncStorage.removeItem(DATA_KEY),
      AsyncStorage.removeItem(CUSTOM_CLASSES_KEY),
      AsyncStorage.removeItem(REMINDERS_KEY),
      AsyncStorage.removeItem(REMINDER_MINUTES_KEY),
      clearNetworkCookies(),
      cancelScheduledReminders(),
    ]);
  }, []);

  const setRemindersEnabled = useCallback(async (enabled: boolean) => {
    if (enabled) {
      const scheduled = await scheduleReminders({ ...data, classes: [...data.classes, ...customClasses] }, reminderMinutes);
      if (!scheduled) throw new Error('Notifications are disabled. Allow them in Android Settings to use class reminders.');
    } else {
      await cancelScheduledReminders();
    }
    setReminders(enabled);
    await AsyncStorage.setItem(REMINDERS_KEY, String(enabled));
  }, [data, customClasses, reminderMinutes]);

  const setReminderMinutes = useCallback(async (minutes: 5 | 10 | 15) => {
    setReminderMinutesState(minutes);
    await AsyncStorage.setItem(REMINDER_MINUTES_KEY, String(minutes));
    if (remindersEnabled) {
      await scheduleReminders({ ...data, classes: [...data.classes, ...customClasses] }, minutes);
    }
  }, [data, customClasses, remindersEnabled]);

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
    if (remindersEnabled) await scheduleReminders({ ...data, classes: [...data.classes, ...nextCustomClasses] }, reminderMinutes);
  }, [customClasses, data, remindersEnabled, reminderMinutes]);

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
    if (remindersEnabled) await scheduleReminders({ ...data, classes: [...data.classes, ...nextCustomClasses] }, reminderMinutes);
  }, [customClasses, data, remindersEnabled, reminderMinutes]);

  const deleteCustomClass = useCallback(async (id: string) => {
    const nextCustomClasses = customClasses.filter((item) => item.custom_id !== id && classIdentity(item) !== id);
    setCustomClasses(nextCustomClasses);
    await AsyncStorage.setItem(CUSTOM_CLASSES_KEY, JSON.stringify(nextCustomClasses));
    if (remindersEnabled) await scheduleReminders({ ...data, classes: [...data.classes, ...nextCustomClasses] }, reminderMinutes);
  }, [customClasses, data, remindersEnabled, reminderMinutes]);

  const clearCustomClasses = useCallback(async () => {
    setCustomClasses([]);
    await AsyncStorage.removeItem(CUSTOM_CLASSES_KEY);
    if (remindersEnabled) await scheduleReminders({ ...data, classes: data.classes }, reminderMinutes);
  }, [data, remindersEnabled, reminderMinutes]);

  const exportCustomClasses = useCallback(() => JSON.stringify(customClasses, null, 2), [customClasses]);

  const importCustomClasses = useCallback(async (json: string) => {
    const normalized = parseCustomClassesJson(json);
    setCustomClasses(normalized);
    await AsyncStorage.setItem(CUSTOM_CLASSES_KEY, JSON.stringify(normalized));
    if (remindersEnabled) await scheduleReminders({ ...data, classes: [...data.classes, ...normalized] }, reminderMinutes);
  }, [data, remindersEnabled, reminderMinutes]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [savedData, username, password, savedReminders, savedReminderMinutes, savedCustomClasses] = await Promise.all([
        AsyncStorage.getItem(DATA_KEY),
        SecureStore.getItemAsync(USERNAME_KEY),
        SecureStore.getItemAsync(PASSWORD_KEY),
        AsyncStorage.getItem(REMINDERS_KEY),
        AsyncStorage.getItem(REMINDER_MINUTES_KEY),
        AsyncStorage.getItem(CUSTOM_CLASSES_KEY),
      ]);

      if (!mounted) return;
      if (username && password) {
        if (savedData) {
          try { setData(JSON.parse(savedData) as TimetableData); } catch { /* empty fallback */ }
        }
        setCredentials({ username, password });
      } else {
        setData(emptyData);
      }
      setReminders(savedReminders === 'true' && !!username && !!password);
      const parsedReminderMinutes = Number(savedReminderMinutes);
      if (parsedReminderMinutes === 5 || parsedReminderMinutes === 10 || parsedReminderMinutes === 15) {
        setReminderMinutesState(parsedReminderMinutes);
      }
      if (savedCustomClasses) {
        try {
          const parsed: unknown = JSON.parse(savedCustomClasses);
          if (Array.isArray(parsed)) {
            const normalized = parsed
              .filter((item): item is TimetableClass =>
                !!item && typeof item === 'object' && typeof (item as TimetableClass).day === 'string' &&
                typeof (item as TimetableClass).time === 'string' &&
                typeof (item as TimetableClass).room === 'string' &&
                typeof (item as TimetableClass).course_name === 'string')
              .map((item, index) => ({
                ...item,
                custom_id: item.custom_id ?? `custom-legacy-${index}-${Date.now()}`,
                is_custom: true,
              }));
            setCustomClasses(normalized);
            await AsyncStorage.setItem(CUSTOM_CLASSES_KEY, JSON.stringify(normalized));
          }
        } catch { /* empty fallback */ }
      }
      setReady(true);
    })();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!ready || !credentials) return;
    syncWithCredentials(credentials.username, credentials.password).catch(() => {});
  }, [ready, credentials]); // Intentionally sync once when credentials are restored or changed.

  useEffect(() => {
    if (!ready || !credentials) return;
    const onAppStateChange = (nextState: AppStateStatus) => {
      if (nextState !== 'active' || Date.now() - lastForegroundSync.current < 30_000) return;
      lastForegroundSync.current = Date.now();
      syncWithCredentials(credentials.username, credentials.password).catch(() => {});
    };
    const subscription = AppState.addEventListener('change', onAppStateChange);
    return () => subscription.remove();
  }, [ready, credentials, syncWithCredentials]);

  const classes = useMemo(() => [...data.classes, ...customClasses], [data.classes, customClasses]);
  const value = useMemo(() => ({
    data, ready, syncing, error, syncStatus, syncNotice, needsLogin, hasCredentials: credentials !== null, loginVisible, remindersEnabled, reminderMinutes, classes,
    login, showLogin, hideLogin, refresh, logout, setRemindersEnabled, setReminderMinutes, addCustomClass, updateCustomClass, deleteCustomClass, clearCustomClasses, exportCustomClasses, importCustomClasses,
  }), [data, ready, syncing, error, syncStatus, syncNotice, needsLogin, credentials, loginVisible, remindersEnabled, reminderMinutes, classes, login, showLogin, hideLogin, refresh, logout, setRemindersEnabled, setReminderMinutes, addCustomClass, updateCustomClass, deleteCustomClass, clearCustomClasses, exportCustomClasses, importCustomClasses]);

  return <TimetableContext.Provider value={value}>{children}</TimetableContext.Provider>;
}

export function useTimetable() {
  const context = useContext(TimetableContext);
  if (!context) throw new Error('useTimetable must be used inside TimetableProvider');
  return context;
}
