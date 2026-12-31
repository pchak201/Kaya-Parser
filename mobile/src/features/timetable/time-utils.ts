import type { AppColors } from '../../context/theme-context';
import type { ClassEntry } from '../custom-classes/class-detail-modal';

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export type Day = (typeof DAYS)[number];

export function formatTo12Hour(hhmm: string) {
  const [hRaw, mRaw] = hhmm.split(':').map(Number);
  const hours = hRaw || 0;
  const minutes = mRaw || 0;
  const suffix = hours >= 12 ? 'PM' : 'AM';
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

export function getLiveIndexes(classes: ClassEntry[], isToday: boolean) {
  if (!isToday) return { currentIndex: -1, nextIndex: -1, progress: 0 };
  const now = new Date();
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

export function getTypeStyle(type: string, colors: AppColors) {
  const key = type.toUpperCase() as keyof AppColors['types'];
  return colors.types[key] ?? colors.types.DEFAULT;
}

export function formatTodayHeader() {
  return new Date().toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatGreeting(fullName?: string) {
  const hour = new Date().getHours();
  let prefix = 'Good evening';
  if (hour >= 5 && hour < 12) prefix = 'Good morning';
  else if (hour >= 12 && hour < 17) prefix = 'Good afternoon';

  const firstName = fullName?.trim().split(/\s+/)[0];
  return firstName ? `${prefix}, ${firstName}` : prefix;
}

export function formatLastSynced(value?: string) {
  if (!value) return 'Not synced yet';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Last sync unavailable';
  return `Last synced ${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} at ${date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}

export function formatDaySummary(entries: ClassEntry[]) {
  if (entries.length === 0) return 'Free day';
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
  const durationLabel = Number.isInteger(hours)
    ? `${hours} ${hours === 1 ? 'hour' : 'hours'}`
    : `${hours.toFixed(1)} hours`;
  const labLabel = `${labCount} ${labCount === 1 ? 'lab' : 'labs'}`;
  const classLabel = `${classCount} ${classCount === 1 ? 'class' : 'classes'}`;
  let countLabel = classLabel;
  if (labCount > 0 && classCount > 0) countLabel = `${labLabel} and ${classLabel}`;
  else if (labCount > 0) countLabel = labLabel;
  return `${countLabel} · ${durationLabel}`;
}
