import assert from 'node:assert/strict';
import test from 'node:test';

import { parseCustomClassesJson, MAX_IMPORTED_CUSTOM_CLASSES } from '../src/features/timetable/custom-classes.ts';

const VALID_CLASS = {
  day: 'Monday',
  time: '09:00-10:00',
  room: 'A101',
  course_name: 'Operating Systems',
};

test('parseCustomClassesJson parses a valid single class', () => {
  const result = parseCustomClassesJson(JSON.stringify([VALID_CLASS]));
  assert.equal(result.length, 1);
  assert.equal(result[0].day, 'Monday');
  assert.equal(result[0].time, 'CUSTOM | 09:00-10:00');
  assert.equal(result[0].room, 'A101');
  assert.equal(result[0].course_name, 'Operating Systems');
  assert.equal(result[0].is_custom, true);
  assert.equal(result[0].type, 'CUSTOM');
  assert.ok(result[0].custom_id.startsWith('custom-import-'));
});

test('parseCustomClassesJson parses time with CUSTOM | prefix', () => {
  const result = parseCustomClassesJson(JSON.stringify([{ ...VALID_CLASS, time: 'CUSTOM | 14:30-15:30' }]));
  assert.equal(result[0].time, 'CUSTOM | 14:30-15:30');
});

test('parseCustomClassesJson rejects invalid JSON', () => {
  assert.throws(() => parseCustomClassesJson('{not json'), /not valid JSON/);
});

test('parseCustomClassesJson rejects non-array', () => {
  assert.throws(() => parseCustomClassesJson(JSON.stringify({ foo: 'bar' })), /must contain a list/);
});

test('parseCustomClassesJson rejects too many classes', () => {
  const many = Array(MAX_IMPORTED_CUSTOM_CLASSES + 1).fill(VALID_CLASS);
  assert.throws(() => parseCustomClassesJson(JSON.stringify(many)), /Too many classes/);
});

test('parseCustomClassesJson rejects missing required fields', () => {
  const { day, ...rest } = VALID_CLASS;
  assert.throws(() => parseCustomClassesJson(JSON.stringify([rest])), /missing required field "day"/);
});

test('parseCustomClassesJson rejects invalid day', () => {
  assert.throws(() => parseCustomClassesJson(JSON.stringify([{ ...VALID_CLASS, day: 'Funday' }])), /invalid day/);
});

test('parseCustomClassesJson rejects invalid time format', () => {
  assert.throws(() => parseCustomClassesJson(JSON.stringify([{ ...VALID_CLASS, time: '9am-10am' }])), /use the format/);
});

test('parseCustomClassesJson rejects end before start', () => {
  assert.throws(() => parseCustomClassesJson(JSON.stringify([{ ...VALID_CLASS, time: '10:00-09:00' }])), /end time must be after/);
});

test('parseCustomClassesJson rejects unknown fields', () => {
  assert.throws(() => parseCustomClassesJson(JSON.stringify([{ ...VALID_CLASS, foo: 'bar' }])), /unsupported field/);
});

test('parseCustomClassesJson rejects is_custom that is not boolean', () => {
  assert.throws(() => parseCustomClassesJson(JSON.stringify([{ ...VALID_CLASS, is_custom: 'yes' }])), /is_custom must be/);
});

test('parseCustomClassesJson rejects type that is not CUSTOM', () => {
  assert.throws(() => parseCustomClassesJson(JSON.stringify([{ ...VALID_CLASS, type: 'LAB' }])), /type must be "CUSTOM"/);
});

test('parseCustomClassesJson rejects support_staff that is not empty', () => {
  assert.throws(() => parseCustomClassesJson(JSON.stringify([{ ...VALID_CLASS, support_staff: [{ name: 'X' }] }])), /support_staff must be empty/);
});

test('parseCustomClassesJson trims and normalizes input', () => {
  const result = parseCustomClassesJson(JSON.stringify([{ ...VALID_CLASS, day: '  Monday  ', room: '  A101  ' }]));
  assert.equal(result[0].day, 'Monday');
  assert.equal(result[0].room, 'A101');
});

test('parseCustomClassesJson applies defaults for optional fields', () => {
  const result = parseCustomClassesJson(JSON.stringify([VALID_CLASS]));
  assert.equal(result[0].course, 'CUSTOM');
  assert.equal(result[0].faculty, 'Personal class');
  assert.equal(result[0].section, '');
});

test('parseCustomClassesJson enforces field length limits', () => {
  const longName = 'A'.repeat(121);
  assert.throws(() => parseCustomClassesJson(JSON.stringify([{ ...VALID_CLASS, course_name: longName }])), /too long/);
});

test('parseCustomClassesJson deduplicates custom_id', () => {
  const result = parseCustomClassesJson(JSON.stringify([
    { ...VALID_CLASS, custom_id: 'same-id' },
    { ...VALID_CLASS, custom_id: 'same-id' },
  ]));
  assert.equal(result.length, 2);
  assert.notEqual(result[0].custom_id, result[1].custom_id);
  assert.ok(result[1].custom_id.startsWith('custom-import-'));
});

test('MAX_IMPORTED_CUSTOM_CLASSES is a positive limit', () => {
  assert.ok(MAX_IMPORTED_CUSTOM_CLASSES > 0);
  assert.ok(MAX_IMPORTED_CUSTOM_CLASSES <= 1000);
});
