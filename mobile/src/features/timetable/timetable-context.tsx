import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import {
  AndroidAudioContentType,
  AndroidAudioUsage,
  AndroidImportance,
  AndroidNotificationPriority,
} from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { AppState, AppStateStatus, Networking, Platform } from 'react-native';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { KayaSyncError, syncKaya } from '@/features/timetable/kaya-client';
import { getReminderNotifications } from '@/features/timetable/reminder-utils';
import type { TimetableClass, TimetableData } from '@/features/timetable/types';
import { strings } from '@/i18n/strings';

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
  notificationPermissionDenied: boolean;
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
  classes: [],
};

const PROFILE_FIELDS: (keyof TimetableData)[] = [
  'student_name',
  'email',
  'roll_number',
  'section',
  'semester',
  'academic_session',
  'year',
  'term',
  'timetable_published',
  'last_updated',
];

/** Minimal runtime guard: ensures cached data is an object with expected profile fields. */
function isTimetableData(value: unknown): value is TimetableData {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  if (!Array.isArray(obj.classes)) return false;
  return PROFILE_FIELDS.every((key) => obj[key] === undefined || typeof obj[key] === 'string');
}

function formatCampus(campus?: string) {
  const clean = campus?.trim().toUpperCase() ?? '';
  if (!clean) return '';
  return /^\d+$/.test(clean) ? `C${clean}` : clean;
}

const REMINDER_CHANNEL_ID = 'class-reminders';
const REMINDER_VIBRATION_PATTERN = [0, 250, 200, 250];

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      // Let the OS decide whether to play the default sound, vibrate, or stay
      // silent based on the device's sound/vibrate/silent mode.
      shouldPlaySound: true,
      shouldSetBadge: false,
      priority: AndroidNotificationPriority.HIGH,
    }),
  });
}

let notificationPermissionGranted = false;
let requestedNotificationPermission = false;

async function ensureReminderChannel() {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
      name: strings.reminders.channelName,
      description: strings.reminders.channelDescription,
      importance: AndroidImportance.HIGH,
      // `sound` is omitted so the channel uses the system default notification
      // sound, paired with explicit audio attributes required by Android.
      audioAttributes: {
        usage: AndroidAudioUsage.NOTIFICATION,
        contentType: AndroidAudioContentType.SONIFICATION,
        flags: {
          enforceAudibility: false,
          requestHardwareAudioVideoSynchronization: false,
        },
      },
      vibrationPattern: REMINDER_VIBRATION_PATTERN,
      enableVibrate: true,
      showBadge: false,
    });
  } catch {
    // Keep reminders working with the system fallback channel if a device
    // rejects custom channel setup.
  }
}

async function ensureNotificationPermission() {
  if (Platform.OS === 'web') return false;
  // Android 13+ only shows the permission prompt after a channel exists.
  await ensureReminderChannel();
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

async function scheduleReminders(data: TimetableData, leadMinutes: 5 | 10 | 15) {
  if (Platform.OS === 'web') return false;
  const granted = await ensureNotificationPermission();
  if (!granted) return false;

  await Notifications.cancelAllScheduledNotificationsAsync();

  for (const reminder of getReminderNotifications(data.classes, leadMinutes)) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: reminder.title,
        body: reminder.body,
        sound: 'default',
        vibrate: REMINDER_VIBRATION_PATTERN,
        priority: AndroidNotificationPriority.HIGH,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        channelId: REMINDER_CHANNEL_ID,
        weekday: reminder.weekday,
        hour: reminder.hour,
        minute: reminder.minute,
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
  const [username, setUsername] = useState<string | null>(null);
  const [loginVisible, setLoginVisible] = useState(false);
  const [remindersEnabled, setReminders] = useState(false);
  const [reminderMinutes, setReminderMinutesState] = useState<5 | 10 | 15>(10);
  const [notificationPermissionDenied, setNotificationPermissionDenied] = useState(false);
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
      setSyncNotice(strings.errors.sync.noticeSynced);
      setTimeout(() => setSyncNotice(null), 3500);
      if (remindersEnabled) await scheduleReminders({ ...nextData, classes: [...nextData.classes, ...customClasses] }, reminderMinutes);
      return true;
    } catch (syncError) {
      if (session !== sessionVersion.current) return false;
      const message = syncError instanceof Error ? syncError.message : strings.errors.sync.failed;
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
    if (!cleanUsername || !password) throw new Error(strings.login.enterCredentials);

    const session = sessionVersion.current;
    const synced = await syncWithCredentials(cleanUsername, password);
    if (session !== sessionVersion.current) return;
    if (!synced) throw new Error(strings.login.syncInProgress);
    await SecureStore.setItemAsync(USERNAME_KEY, cleanUsername);
    await SecureStore.setItemAsync(PASSWORD_KEY, password);
    if (session !== sessionVersion.current) return;
    // Password is kept only in SecureStore, never in React state.
    setUsername(cleanUsername);
    setNeedsLogin(false);
    setLoginVisible(false);
  }, [syncWithCredentials]);

  const showLogin = useCallback(() => setLoginVisible(true), []);
  const hideLogin = useCallback(() => setLoginVisible(false), []);

  const checkNotificationPermission = useCallback(async () => {
    if (Platform.OS === 'web') {
      setNotificationPermissionDenied(false);
      return;
    }
    try {
      const permissions = await Notifications.getPermissionsAsync();
      notificationPermissionGranted = permissions.granted;
      setNotificationPermissionDenied(!permissions.granted);
    } catch {
      // Keep the last known state if the OS query fails.
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!username) throw new Error(strings.errors.sync.loginRequired);
    const password = await SecureStore.getItemAsync(PASSWORD_KEY);
    if (!password) throw new Error(strings.errors.sync.loginRequired);
    await syncWithCredentials(username, password);
  }, [username, syncWithCredentials]);

  const logout = useCallback(async () => {
    sessionVersion.current += 1;
    activeSync.current = 0;
    lastForegroundSync.current = 0;
    setUsername(null);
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
      if (!scheduled) {
        setNotificationPermissionDenied(true);
        throw new Error(strings.errors.sync.notificationsDisabled);
      }
      setNotificationPermissionDenied(false);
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
      const scheduled = await scheduleReminders({ ...data, classes: [...data.classes, ...customClasses] }, minutes);
      setNotificationPermissionDenied(!scheduled);
    }
  }, [data, customClasses, remindersEnabled]);

  const addCustomClass = useCallback(async (input: CustomClassInput) => {
    const campus = formatCampus(input.campus);
    const room = campus ? `${campus}-${input.room.trim()}` : input.room.trim();
    const nextClass: TimetableClass = {
      custom_id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      is_custom: true,
      course: input.courseCode?.trim() || strings.personalClass.defaultCourse,
      course_name: input.courseName.trim(),
      section: '',
      faculty: input.faculty?.trim() || strings.personalClass.defaultFaculty,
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
    const nextCustomClasses = customClasses.map((item) => (item.custom_id === id) ? {
      ...item,
      is_custom: true,
      type: 'CUSTOM',
      course: input.courseCode?.trim() || strings.personalClass.defaultCourse,
      course_name: input.courseName.trim(),
      faculty: input.faculty?.trim() || strings.personalClass.defaultFaculty,
      day: input.day,
      time: `CUSTOM | ${input.startTime}-${input.endTime}`,
      room,
    } : item);
    setCustomClasses(nextCustomClasses);
    await AsyncStorage.setItem(CUSTOM_CLASSES_KEY, JSON.stringify(nextCustomClasses));
    if (remindersEnabled) await scheduleReminders({ ...data, classes: [...data.classes, ...nextCustomClasses] }, reminderMinutes);
  }, [customClasses, data, remindersEnabled, reminderMinutes]);

  const deleteCustomClass = useCallback(async (id: string) => {
    const nextCustomClasses = customClasses.filter((item) => item.custom_id !== id);
    setCustomClasses(nextCustomClasses);
    await AsyncStorage.setItem(CUSTOM_CLASSES_KEY, JSON.stringify(nextCustomClasses));
    if (remindersEnabled) await scheduleReminders({ ...data, classes: [...data.classes, ...nextCustomClasses] }, reminderMinutes);
  }, [customClasses, data, remindersEnabled, reminderMinutes]);

  const clearCustomClasses = useCallback(async () => {
    setCustomClasses([]);
    await AsyncStorage.removeItem(CUSTOM_CLASSES_KEY);
    if (remindersEnabled) await scheduleReminders({ ...data, classes: data.classes }, reminderMinutes);
  }, [data, remindersEnabled, reminderMinutes]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [savedData, storedUsername, storedPassword, savedReminders, savedReminderMinutes, savedCustomClasses] = await Promise.all([
        AsyncStorage.getItem(DATA_KEY),
        SecureStore.getItemAsync(USERNAME_KEY),
        SecureStore.getItemAsync(PASSWORD_KEY),
        AsyncStorage.getItem(REMINDERS_KEY),
        AsyncStorage.getItem(REMINDER_MINUTES_KEY),
        AsyncStorage.getItem(CUSTOM_CLASSES_KEY),
      ]);

      if (!mounted) return;
      if (storedUsername) {
        if (savedData) {
          try {
            const parsed = JSON.parse(savedData);
            if (isTimetableData(parsed)) {
              setData(parsed);
            } else {
              setData(emptyData);
            }
          } catch { setData(emptyData); }
        }
        // Password is kept only in SecureStore, never in React state.
        setUsername(storedUsername);
      } else {
        setData(emptyData);
      }
      setReminders(savedReminders === 'true' && !!storedUsername && !!storedPassword);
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
    if (!ready || !username) return;
    // Intentionally sync once when credentials are restored or changed, not
    // whenever a callback dependency such as custom classes changes.
    // Password is fetched from SecureStore so it never lives in React state.
    (async () => {
      const password = await SecureStore.getItemAsync(PASSWORD_KEY);
      if (!password) return;
      syncWithCredentials(username, password).catch(() => {});
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, username]);

  useEffect(() => {
    if (!ready) return;
    // Sync notification permission state with the OS and keep listening for changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    checkNotificationPermission();
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') checkNotificationPermission();
    });
    return () => subscription.remove();
  }, [ready, checkNotificationPermission]);

  useEffect(() => {
    if (!ready || !username) return;
    const onAppStateChange = async (nextState: AppStateStatus) => {
      if (nextState !== 'active' || Date.now() - lastForegroundSync.current < 30_000) return;
      lastForegroundSync.current = Date.now();
      const password = await SecureStore.getItemAsync(PASSWORD_KEY);
      if (!password) return;
      syncWithCredentials(username, password).catch(() => {});
    };
    const subscription = AppState.addEventListener('change', onAppStateChange);
    return () => subscription.remove();
  }, [ready, username, syncWithCredentials]);

  const classes = useMemo(() => [...data.classes, ...customClasses], [data.classes, customClasses]);
  const value = useMemo(() => ({
    data, ready, syncing, error, syncStatus, syncNotice, needsLogin, hasCredentials: username !== null, loginVisible, remindersEnabled, reminderMinutes, notificationPermissionDenied, classes,
    login, showLogin, hideLogin, refresh, logout, setRemindersEnabled, setReminderMinutes, addCustomClass, updateCustomClass, deleteCustomClass, clearCustomClasses,
  }), [data, ready, syncing, error, syncStatus, syncNotice, needsLogin, username, loginVisible, remindersEnabled, reminderMinutes, notificationPermissionDenied, classes, login, showLogin, hideLogin, refresh, logout, setRemindersEnabled, setReminderMinutes, addCustomClass, updateCustomClass, deleteCustomClass, clearCustomClasses]);

  return <TimetableContext.Provider value={value}>{children}</TimetableContext.Provider>;
}

export function useTimetable() {
  const context = useContext(TimetableContext);
  if (!context) throw new Error('useTimetable must be used inside TimetableProvider');
  return context;
}
