import type { TimetableClass } from './types';

export const MAX_IMPORTED_CUSTOM_CLASSES = 500;
const MAX_IMPORT_CHARACTERS = 1_000_000;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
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
    if (options.required) throw new Error(`Class ${index + 1} is missing "${key}".`);
    return options.fallback ?? '';
  }
  if (typeof value !== 'string') {
    throw new Error(`Class ${index + 1}: "${key}" must be text.`);
  }
  const trimmed = value.trim();
  if (options.required && !trimmed) {
    throw new Error(`Class ${index + 1} is missing "${key}".`);
  }
  if (trimmed.length > options.maxLength) {
    throw new Error(`Class ${index + 1}: "${key}" is too long (max ${options.maxLength} characters).`);
  }
  return trimmed;
}

function normalizeTime(value: string, index: number) {
  const match = value.match(TIME_RANGE);
  if (!match) {
    throw new Error(`Class ${index + 1}: "time" must look like "08:00-09:00".`);
  }
  const start = `${match[1].padStart(2, '0')}:${match[2]}`;
  const end = `${match[3].padStart(2, '0')}:${match[4]}`;
  const startMinutes = Number(match[1]) * 60 + Number(match[2]);
  const endMinutes = Number(match[3]) * 60 + Number(match[4]);
  if (endMinutes <= startMinutes) {
    throw new Error(`Class ${index + 1}: "time" must end after it starts.`);
  }
  return `CUSTOM | ${start}-${end}`;
}

/**
 * Parse and validate a personal-classes export. Unknown fields, oversized
 * values, invalid days/times, and excessive counts are rejected instead of
 * being spread into app state.
 */
export function parseCustomClassesJson(json: string): TimetableClass[] {
  if (json.length > MAX_IMPORT_CHARACTERS) {
    throw new Error('That file is too large to import.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (!Array.isArray(parsed)) {
    throw new Error('The file must contain an array of personal classes.');
  }
  if (parsed.length > MAX_IMPORTED_CUSTOM_CLASSES) {
    throw new Error(`You can import at most ${MAX_IMPORTED_CUSTOM_CLASSES} personal classes at once.`);
  }

  const seenIds = new Set<string>();
  return parsed.map((raw, index) => {
    if (!isRecord(raw)) {
      throw new Error(`Class ${index + 1} must be an object.`);
    }
    for (const key of Object.keys(raw)) {
      if (!ALLOWED_FIELDS.has(key)) {
        throw new Error(`Class ${index + 1} has an unsupported field: "${key}".`);
      }
    }

    if (raw.is_custom !== undefined && typeof raw.is_custom !== 'boolean') {
      throw new Error(`Class ${index + 1}: "is_custom" must be true or false.`);
    }
    if (raw.type !== undefined && raw.type !== 'CUSTOM') {
      throw new Error(`Class ${index + 1}: only personal classes (type "CUSTOM") can be imported.`);
    }
    if (raw.support_staff !== undefined) {
      if (!Array.isArray(raw.support_staff)) {
        throw new Error(`Class ${index + 1}: "support_staff" must be an array.`);
      }
      if (raw.support_staff.length > 0) {
        throw new Error(`Class ${index + 1}: personal classes cannot include support staff.`);
      }
    }

    const read = (key: FieldKey, required = false, fallback?: string) =>
      readString(raw, key, index, { maxLength: LIMITS[key], fallback, required });

    const day = readString(raw, 'day', index, { maxLength: 12, required: true });
    if (!(DAYS as readonly string[]).includes(day)) {
      throw new Error(`Class ${index + 1}: "day" must be a full weekday name.`);
    }
    const time = normalizeTime(readString(raw, 'time', index, { maxLength: 64, required: true }), index);
    const room = readString(raw, 'room', index, { maxLength: LIMITS.room, required: true });
    const courseName = readString(raw, 'course_name', index, { maxLength: LIMITS.course_name, required: true });

    let customId = read('custom_id');
    if (!customId || seenIds.has(customId)) {
      customId = `custom-import-${Date.now()}-${index}`;
    }
    seenIds.add(customId);

    // Keep the exported fields accepted for round-tripping, but personal
    // classes never carry section or staff details.
    read('section');
    read('faculty_code');
    read('faculty_mobile');

    return {
      custom_id: customId,
      is_custom: true,
      course: read('course', false, 'CUSTOM') || 'CUSTOM',
      course_name: courseName,
      section: '',
      faculty: read('faculty', false, 'Personal class') || 'Personal class',
      faculty_code: '',
      faculty_mobile: '',
      day,
      time,
      room,
      type: 'CUSTOM',
      support_staff: [],
    };
  });
}
