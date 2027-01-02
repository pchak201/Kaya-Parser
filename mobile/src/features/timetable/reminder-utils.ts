import { strings } from '../../i18n/strings.ts';
import type { TimetableClass } from './types';

const DAY_NAMES: readonly string[] = strings.days.names;

export type ReminderNotification = {
  title: string;
  body: string;
  weekday: number;
  hour: number;
  minute: number;
};

type ParsedClass = {
  item: TimetableClass;
  dayNumber: number;
  startMinutes: number;
  endMinutes: number;
};

type ReminderSession = {
  item: TimetableClass;
  dayNumber: number;
  startMinutes: number;
  endMinutes: number;
};

function parseTimeRange(time: string) {
  const range = time.split('|')[1]?.trim() ?? time;
  const [startRaw = '', endRaw = ''] = range.split('-').map((part) => part.trim());
  const parse = (value: string) => {
    const [hour, minute] = value.split(':').map(Number);
    return Number.isFinite(hour) && Number.isFinite(minute) ? hour * 60 + minute : -1;
  };
  return { startMinutes: parse(startRaw), endMinutes: parse(endRaw) };
}

function normalize(value?: string) {
  return (value ?? '').trim().toLowerCase();
}

function isLab(item: TimetableClass) {
  return item.type.toUpperCase() === 'LAB';
}

/**
 * Rows share a session when every identifying field matches, or when two
 * consecutive theory classes stay in the same classroom (no need to move).
 * This merges consecutive periods of one lab (even across 3+ periods),
 * consecutive periods of the same theory class, and back-to-back theory
 * classes already in the same room. Different rooms remain separate.
 */
function sessionIdentity(item: TimetableClass) {
  return [
    normalize(item.type),
    normalize(item.course),
    normalize(item.course_name),
    normalize(item.section),
    normalize(item.faculty),
    normalize(item.room),
  ].join('|');
}

function getReminderSessions(classes: TimetableClass[]) {
  const parsed: ParsedClass[] = classes
    .map((item) => {
      const { startMinutes, endMinutes } = parseTimeRange(item.time);
      const dayNumber = DAY_NAMES.indexOf(item.day) + 1;
      return { item, dayNumber, startMinutes, endMinutes };
    })
    .filter((entry) => entry.dayNumber > 0 && entry.startMinutes >= 0 && entry.endMinutes > entry.startMinutes)
    .sort(
      (a, b) =>
        a.dayNumber - b.dayNumber ||
        a.startMinutes - b.startMinutes ||
        a.endMinutes - b.endMinutes
    );

  const sessions: ReminderSession[] = [];

  for (const entry of parsed) {
    const previous = sessions[sessions.length - 1];
    const isContiguous = !!previous &&
      previous.dayNumber === entry.dayNumber &&
      previous.endMinutes === entry.startMinutes;
    const sameIdentity = previous !== undefined &&
      sessionIdentity(previous.item) === sessionIdentity(entry.item);
    const sameRoomTheoryBlock = !!previous &&
      !isLab(previous.item) &&
      !isLab(entry.item) &&
      normalize(previous.item.room) !== '' &&
      normalize(previous.item.room) === normalize(entry.item.room);
    const isSameSession = isContiguous && (sameIdentity || sameRoomTheoryBlock);

    if (isSameSession && previous) {
      previous.endMinutes = Math.max(previous.endMinutes, entry.endMinutes);
      continue;
    }

    sessions.push({
      item: entry.item,
      dayNumber: entry.dayNumber,
      startMinutes: entry.startMinutes,
      endMinutes: entry.endMinutes,
    });
  }

  return sessions;
}

function getReminderTrigger(dayNumber: number, startMinutes: number, leadMinutes: number) {
  const reminderMinutes = startMinutes - leadMinutes;
  const wrapped = reminderMinutes < 0;
  const normalized = wrapped ? reminderMinutes + 24 * 60 : reminderMinutes;
  return {
    weekday: wrapped ? (dayNumber === 1 ? 7 : dayNumber - 1) : dayNumber,
    hour: Math.floor(normalized / 60),
    minute: normalized % 60,
  };
}

export function getReminderNotifications(
  classes: TimetableClass[],
  leadMinutes: 5 | 10 | 15
): ReminderNotification[] {
  const sessions = getReminderSessions(classes);

  return sessions.map((session, index) => {
    const previous = index > 0 ? sessions[index - 1] : null;
    const backToBack = !!previous &&
      previous.dayNumber === session.dayNumber &&
      previous.endMinutes === session.startMinutes;
    const room = session.item.room.trim();
    const previousRoom = previous?.item.room.trim() ?? '';
    const labToClass = backToBack && previous
      ? isLab(previous.item) && !isLab(session.item)
      : false;
    const roomChanged = backToBack && normalize(previousRoom) !== normalize(room);
    const moveNote = roomChanged && !labToClass;
    const trigger = getReminderTrigger(session.dayNumber, session.startMinutes, leadMinutes);

    let body = strings.reminders.notificationBody(session.item.course_name, leadMinutes);
    if (moveNote) {
      body += room
        ? strings.reminders.moveToRoom(room)
        : strings.reminders.moveToDifferentRoom;
    } else if (room) {
      body += strings.reminders.roomSuffix(room);
    }

    return {
      title: strings.reminders.notificationTitle(session.item.course),
      body,
      ...trigger,
    };
  });
}