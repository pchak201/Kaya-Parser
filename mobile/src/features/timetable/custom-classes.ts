import { strings } from '../../i18n/strings.ts';
import type { TimetableClass } from './types';

export const MAX_IMPORTED_CUSTOM_CLASSES = 500;
const MAX_IMPORT_CHARACTERS = 1_000_000;
const DAYS = strings.days.names;
const TIME_RANGE = /^(?:CUSTOM \| )?([01]?\d|2[0-3]):([0-5]\d)-([01]?\d|2[0-3]):([0-5]\d)$/;

const ALLOWED_FIELDS = new Set([
  'custom_id',
  'is_custom',
  'course',
  'course_name',
  'section',
  'faculty',
  'faculty_code',
  'faculty_mobile',
  'day',
  'time',
  'room',
  'type',
  'support_staff',
]);

const LIMITS = {
  custom_id: 100,
  course: 40,
  course_name: 120,
  section: 40,
  faculty: 120,
  faculty_code: 40,
  faculty_mobile: 40,
  room: 80,
} as const;

type FieldKey = keyof typeof LIMITS;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(
  item: Record<string, unknown>,
  key: string,
  index: number,
  options: { maxLength: number; fallback?: string; required?: boolean },
) {
  const value = item[key];
  if (value === undefined || value === null) {
    if (options.required) throw new Error(strings.errors.import.missingField(index + 1, key));
    return options.fallback ?? '';
  }
  if (typeof value !== 'string') {
    throw new Error(strings.errors.import.fieldMustBeText(index + 1, key));
  }
  const trimmed = value.trim();
  if (options.required && !trimmed) {
    throw new Error(strings.errors.import.missingField(index + 1, key));
  }
  if (trimmed.length > options.maxLength) {
    throw new Error(strings.errors.import.fieldTooLong(index + 1, key, options.maxLength));
  }
  return trimmed;
}

function normalizeTime(value: string, index: number) {
  const match = value.match(TIME_RANGE);
  if (!match) {
    throw new Error(strings.errors.import.timeFormat(index + 1));
  }
  const start = `${match[1].padStart(2, '0')}:${match[2]}`;
  const end = `${match[3].padStart(2, '0')}:${match[4]}`;
  const startMinutes = Number(match[1]) * 60 + Number(match[2]);
  const endMinutes = Number(match[3]) * 60 + Number(match[4]);
  if (endMinutes <= startMinutes) {
    throw new Error(strings.errors.import.timeOrder(index + 1));
  }
  return `${strings.personalClass.defaultCourse} | ${start}-${end}`;
}

/**
 * Parse and validate a personal-classes export. Unknown fields, oversized
 * values, invalid days/times, and excessive counts are rejected instead of
 * being spread into app state.
 */
export function parseCustomClassesJson(json: string): TimetableClass[] {
  if (json.length > MAX_IMPORT_CHARACTERS) {
    throw new Error(strings.errors.import.tooLarge);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error(strings.errors.import.invalidJson);
  }
  if (!Array.isArray(parsed)) {
    throw new Error(strings.errors.import.notAnArray);
  }
  if (parsed.length > MAX_IMPORTED_CUSTOM_CLASSES) {
    throw new Error(strings.errors.import.tooMany(MAX_IMPORTED_CUSTOM_CLASSES));
  }

  const seenIds = new Set<string>();
  const classes: TimetableClass[] = [];
  const errors: string[] = [];

  parsed.forEach((raw, index) => {
    try {
      if (!isRecord(raw)) {
        throw new Error(strings.errors.import.classNotObject(index + 1));
      }
      for (const key of Object.keys(raw)) {
        if (!ALLOWED_FIELDS.has(key)) {
          throw new Error(strings.errors.import.unsupportedField(index + 1, key));
        }
      }

      if (raw.is_custom !== undefined && typeof raw.is_custom !== 'boolean') {
        throw new Error(strings.errors.import.isCustomBoolean(index + 1));
      }
      if (raw.type !== undefined && raw.type !== strings.personalClass.defaultCourse) {
        throw new Error(strings.errors.import.onlyCustom(index + 1));
      }
      if (raw.support_staff !== undefined) {
        if (!Array.isArray(raw.support_staff)) {
          throw new Error(strings.errors.import.supportStaffArray(index + 1));
        }
        if (raw.support_staff.length > 0) {
          throw new Error(strings.errors.import.noSupportStaff(index + 1));
        }
      }

      const read = (key: FieldKey, required = false, fallback?: string) =>
        readString(raw, key, index, { maxLength: LIMITS[key], fallback, required });

      const day = readString(raw, 'day', index, { maxLength: 12, required: true });
      if (!(DAYS as readonly string[]).includes(day)) {
        throw new Error(strings.errors.import.dayInvalid(index + 1));
      }
      const time = normalizeTime(readString(raw, 'time', index, { maxLength: 64, required: true }), index);
      const room = readString(raw, 'room', index, { maxLength: LIMITS.room, required: true });
      const courseName = readString(raw, 'course_name', index, { maxLength: LIMITS.course_name, required: true });

      const rawCustomId = read('custom_id');
      // Keep the exported fields accepted for round-tripping, but personal
      // classes never carry section or staff details.
      read('section');
      read('faculty_code');
      read('faculty_mobile');

      const course = read('course', false, strings.personalClass.defaultCourse) || strings.personalClass.defaultCourse;
      const faculty = read('faculty', false, strings.personalClass.defaultFaculty) || strings.personalClass.defaultFaculty;

      let customId = rawCustomId;
      if (!customId || seenIds.has(customId)) {
        customId = `custom-import-${Date.now()}-${index}`;
      }
      seenIds.add(customId);

      classes.push({
        custom_id: customId,
        is_custom: true,
        course,
        course_name: courseName,
        section: '',
        faculty,
        faculty_code: '',
        faculty_mobile: '',
        day,
        time,
        room,
        type: strings.personalClass.defaultCourse,
        support_staff: [],
      });
    } catch (error) {
      errors.push(error instanceof Error ? error.message : strings.errors.import.invalidClass(index + 1));
    }
  });

  if (errors.length > 0) {
    const shown = errors.slice(0, 4);
    const remaining = errors.length - shown.length;
    const lines = shown.map((message) => `${strings.errors.import.bulletPrefix}${message}`);
    if (remaining > 0) {
      lines.push(`${strings.errors.import.bulletPrefix}${strings.common.moreIssue(remaining)}`);
    }
    throw new Error(strings.errors.import.fixIssues(lines.join('\n')));
  }

  return classes;
}
