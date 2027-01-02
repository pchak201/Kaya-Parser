import type { AppColors } from '../../context/theme-context';
import type { ClassEntry } from '../custom-classes/class-detail-modal';
import { formatLocaleDate, formatLocaleTime, strings } from '../../i18n/strings.ts';

export const DAYS = strings.days.names;
export type Day = (typeof DAYS)[number];

export function formatTo12Hour(hhmm: string) {
  const [hRaw, mRaw] = hhmm.split(':').map(Number);
  const hours = hRaw || 0;
  const minutes = mRaw || 0;
  const suffix = hours >= 12 ? strings.addClass.meridiem.pm : strings.addClass.meridiem.am;
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  const minStr = minutes.toString().padStart(2, '0');
  return `${hour12}:${minStr} ${suffix}`;
}

export function parseTimeRange(time: string) {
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

export function clockFromMinutes(value: number) {
  const hour = Math.floor(value / 60).toString().padStart(2, '0');
  const minute = (value % 60).toString().padStart(2, '0');
  return `${hour}:${minute}`;
}

export function fullLabEntry(entry: ClassEntry, allClasses: ClassEntry[]) {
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

export function getLiveIndexes(classes: ClassEntry[], isToday: boolean, now = new Date()) {
  if (!isToday) return { currentIndex: -1, nextIndex: -1, progress: 0 };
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

/**
 * Returns the day pill indexes that should pulse right now.
 * Only today's pill can pulse, and only while today is the selected day and a
 * class on today's schedule is in progress at `now`.
 */
export function getLiveDayIndexes(
  classesByDay: Record<Day, ClassEntry[]>,
  selectedDayIndex: number,
  todayIndex: number,
  now = new Date()
) {
  if (selectedDayIndex !== todayIndex) return [];
  const today = DAYS[todayIndex];
  if (!today) return [];
  const todayClasses = classesByDay[today];
  if (!todayClasses || todayClasses.length === 0) return [];
  const { currentIndex } = getLiveIndexes(todayClasses, true, now);
  return currentIndex >= 0 ? [todayIndex] : [];
}

export function getTypeStyle(type: string, colors: AppColors) {
  const key = type.toUpperCase() as keyof AppColors['types'];
  return colors.types[key] ?? colors.types.DEFAULT;
}

/**
 * Milliseconds until the next moment the UI actually needs to update:
 * midnight rollover, greeting period changes, or the start/end of a class on
 * today's schedule. Avoids polling on a fixed interval and the full-screen
 * re-renders that come with it.
 */
export function msUntilNextClockTick(todayClasses: ClassEntry[], now = new Date()) {
  const nowMs = now.getTime();
  let next = nowMs + msUntilNextLocalMidnight(now);

  const consider = (boundary: number) => {
    if (boundary > nowMs && boundary < next) next = boundary;
  };

  for (const hour of [5, 12, 17, 20]) {
    consider(new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, 0, 0, 0).getTime());
  }

  for (const item of todayClasses) {
    const { startMinutes, endMinutes } = parseTimeRange(item.time);
    for (const minutes of [startMinutes, endMinutes]) {
      consider(
        new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate(),
          Math.floor(minutes / 60),
          minutes % 60,
          0,
          0
        ).getTime()
      );
    }
  }

  return Math.max(0, next - nowMs);
}

export function getLocalDayIndex(date = new Date()) {
  return date.getDay();
}

export function localDayKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isSameLocalDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
}

/** Milliseconds from `now` until the next local midnight (handles DST changes). */
export function msUntilNextLocalMidnight(now = new Date()) {
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    0
  );
  return Math.max(0, nextMidnight.getTime() - now.getTime());
}

export function formatTodayHeader(now = new Date()) {
  return formatLocaleDate(now, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatClockTime(now: Date) {
  return formatLocaleTime(now, { hour: 'numeric', minute: '2-digit' });
}

export function formatGreeting(fullName?: string, hour = new Date().getHours()) {
  let prefix: string;
  if (hour >= 5 && hour < 12) prefix = strings.time.greetings.morning;
  else if (hour >= 12 && hour < 17) prefix = strings.time.greetings.afternoon;
  else if (hour >= 17 && hour < 20) prefix = strings.time.greetings.evening;
  else prefix = strings.time.greetings.late;

  const firstName = fullName?.trim().split(/\s+/)[0];
  return firstName ? `${prefix}, ${firstName}` : prefix;
}

/** Date/time portion of the last sync, using the app's fixed locale. */
export function formatLastSyncedTimestamp(value?: string) {
  if (!value) return strings.settings.profile.notSynced;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return strings.settings.profile.lastSyncUnavailable;
  const datePart = formatLocaleDate(date, { month: 'short', day: 'numeric' });
  const timePart = formatClockTime(date);
  return strings.time.lastSyncedTimestamp(datePart, timePart);
}

export function formatLastSynced(value?: string) {
  if (!value) return strings.settings.profile.notSynced;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return strings.settings.profile.lastSyncUnavailable;
  return strings.time.lastSynced(formatLastSyncedTimestamp(value));
}

export function formatDaySummary(entries: ClassEntry[]) {
  if (entries.length === 0) return strings.time.freeDay;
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
  const durationLabel = strings.time.hours(hours);
  const labLabel = strings.time.labCount(labCount);
  const classLabel = strings.time.classCount(classCount);
  let countLabel = classLabel;
  if (labCount > 0 && classCount > 0) {
    countLabel = `${labLabel}${strings.time.summaryJoin}${classLabel}`;
  } else if (labCount > 0) {
    countLabel = labLabel;
  }
  return `${countLabel}${strings.time.summarySeparator}${durationLabel}`;
}
