import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Calendar from 'expo-calendar';
import { deleteEventAsync } from 'expo-calendar/legacy';
import { Platform } from 'react-native';

import { DAYS, parseTimeRange, type Day } from '@/features/timetable/time-utils';
import type { TimetableClass } from '@/features/timetable/types';

/** How many weekly occurrences to create for each personal class. */
const EXPORT_OCCURRENCES = 16;
const EXPORTED_EVENT_IDS_KEY = 'kaya.calendar.exportedEventIds';

async function loadExportedEventIds(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(EXPORTED_EVENT_IDS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** Removes events created by a previous export so re-exporting never duplicates them. */
async function deleteExportedEvents(ids: string[]) {
  for (const id of ids) {
    try {
      if (Platform.OS === 'ios') {
        // EventKit needs `.futureEvents` to remove an entire weekly series.
        await deleteEventAsync(id, { futureEvents: true });
      } else {
        const event = await Calendar.ExpoCalendarEvent.get(id);
        await event.delete();
      }
    } catch {
      // Event was already removed by the user or its calendar no longer exists.
    }
  }
}

/**
 * Requests calendar permission and replaces any previously exported events
 * with weekly recurring events for the current personal timetable classes.
 * Returns the number of events created.
 */
export async function exportClassesToCalendar(classes: TimetableClass[]): Promise<number> {
  if (Platform.OS === 'web') {
    throw new Error('Calendar export is not supported on web.');
  }

  const { status } = await Calendar.requestCalendarPermissions();
  if (status !== 'granted') {
    throw new Error('Calendar permission was denied.');
  }

  let calendar;
  if (Platform.OS === 'ios') {
    calendar = Calendar.getDefaultCalendarSync();
  } else {
    const calendars = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
    calendar =
      calendars.find((item) => item.allowsModifications && item.isPrimary) ??
      calendars.find((item) => item.allowsModifications);
  }
  if (!calendar) {
    throw new Error('No writable calendar is available on this device.');
  }

  const previousEventIds = await loadExportedEventIds();
  await deleteExportedEvents(previousEventIds);

  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  let created = 0;
  let lastError: unknown = null;
  const newEventIds: string[] = [];

  try {
    for (const cls of classes) {
      if (!cls.is_custom) continue;

      const dayIndex = DAYS.indexOf(cls.day as Day);
      if (dayIndex < 0) continue;

      const { startMinutes, endMinutes } = parseTimeRange(cls.time);
      const start = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        Math.floor(startMinutes / 60),
        startMinutes % 60,
        0,
        0
      );
      const daysAhead = (dayIndex - now.getDay() + 7) % 7;
      start.setDate(start.getDate() + daysAhead);
      if (daysAhead === 0 && startMinutes < nowMinutes) {
        start.setDate(start.getDate() + 7);
      }

      const durationMinutes = Math.max(1, endMinutes - startMinutes);
      const end = new Date(start.getTime() + durationMinutes * 60_000);

      try {
        const event = await calendar.createEvent({
          title: cls.course_name || cls.course || 'Class',
          startDate: start,
          endDate: end,
          location: cls.room || undefined,
          notes: cls.faculty ? `Faculty: ${cls.faculty}` : undefined,
          recurrenceRule: {
            frequency: Calendar.Frequency.WEEKLY,
            occurrence: EXPORT_OCCURRENCES,
          },
        });
        if (event?.id) newEventIds.push(event.id);
        created++;
      } catch (eventError) {
        lastError = eventError;
      }
    }

    if (created === 0 && lastError) throw lastError;
    return created;
  } finally {
    await AsyncStorage.setItem(EXPORTED_EVENT_IDS_KEY, JSON.stringify(newEventIds)).catch(() => {});
  }
}
