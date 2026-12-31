import assert from 'node:assert/strict';
import test from 'node:test';

import { MAX_IMPORTED_CUSTOM_CLASSES, parseCustomClassesJson } from '../src/features/timetable/custom-classes.ts';

function validClass(overrides = {}) {
  return {
    custom_id: 'custom-1',
    is_custom: true,
    course: 'MATH',
    course_name: 'Linear Algebra',
    section: '',
    faculty: 'Prof. Ada',
    faculty_code: '',
    faculty_mobile: '',
    day: 'Monday',
    time: 'CUSTOM | 08:00-09:30',
    room: 'C1-A101',
    type: 'CUSTOM',
    support_staff: [],
    ...overrides,
  };
}

test('parseCustomClassesJson accepts a valid export and normalizes fields', () => {
  const result = parseCustomClassesJson(JSON.stringify([validClass({ time: '08:00-09:30', section: 'ignored' })]));
  assert.equal(result.length, 1);
  assert.equal(result[0].course_name, 'Linear Algebra');
  assert.equal(result[0].time, 'CUSTOM | 08:00-09:30');
  assert.equal(result[0].section, '');
  assert.equal(result[0].is_custom, true);
  assert.equal(result[0].type, 'CUSTOM');
  assert.deepEqual(result[0].support_staff, []);
});

test('parseCustomClassesJson accepts minimal class objects and generates missing ids', () => {
  const result = parseCustomClassesJson(JSON.stringify([
    { day: 'Friday', time: '10:00-11:00', room: 'B202', course_name: 'Physics' },
  ]));
  assert.equal(result.length, 1);
  assert.match(result[0].custom_id, /^custom-import-/);
  assert.equal(result[0].course, 'CUSTOM');
  assert.equal(result[0].faculty, 'Personal class');
});

test('parseCustomClassesJson rejects invalid JSON and non-arrays', () => {
  assert.throws(() => parseCustomClassesJson('{bad'), /not valid JSON/);
  assert.throws(() => parseCustomClassesJson(JSON.stringify({ day: 'Monday' })), /array/);
});

test('parseCustomClassesJson rejects unknown fields', () => {
  assert.throws(
    () => parseCustomClassesJson(JSON.stringify([validClass({ surprise: 'value' })])),
    /unsupported field: "surprise"/,
  );
});

test('parseCustomClassesJson validates day, time, room and course name', () => {
  assert.throws(() => parseCustomClassesJson(JSON.stringify([validClass({ day: 'Funday' })])), /"day"/);
  assert.throws(() => parseCustomClassesJson(JSON.stringify([validClass({ time: 'lunch' })])), /"time"/);
  assert.throws(() => parseCustomClassesJson(JSON.stringify([validClass({ time: '10:00-09:00' })])), /end after/);
  assert.throws(() => parseCustomClassesJson(JSON.stringify([validClass({ time: 'LAB | 10:00-11:00' })])), /"time"/);
  assert.throws(() => parseCustomClassesJson(JSON.stringify([validClass({ room: '   ' })])), /missing "room"/);
  assert.throws(() => parseCustomClassesJson(JSON.stringify([validClass({ course_name: '' })])), /missing "course_name"/);
});

test('parseCustomClassesJson rejects oversized strings, wrong types and unsupported fields', () => {
  assert.throws(
    () => parseCustomClassesJson(JSON.stringify([validClass({ course_name: 'x'.repeat(121) })])),
    /too long/,
  );
  assert.throws(
    () => parseCustomClassesJson(JSON.stringify([validClass({ room: 123 })])),
    /must be text/,
  );
  assert.throws(
    () => parseCustomClassesJson(JSON.stringify([validClass({ type: 'LAB' })])),
    /only personal classes/,
  );
  assert.throws(
    () => parseCustomClassesJson(JSON.stringify([validClass({ support_staff: [{ name: 'TA' }] })])),
    /support staff/,
  );
  assert.throws(
    () => parseCustomClassesJson(JSON.stringify([validClass({ is_custom: 'yes' })])),
    /"is_custom"/,
  );
});

test('parseCustomClassesJson rejects excessive class counts and duplicate ids are made unique', () => {
  const tooMany = Array.from({ length: MAX_IMPORTED_CUSTOM_CLASSES + 1 }, (_, index) =>
    validClass({ custom_id: `id-${index}` }),
  );
  assert.throws(() => parseCustomClassesJson(JSON.stringify(tooMany)), /at most 500/);

  const duplicateIds = parseCustomClassesJson(JSON.stringify([
    validClass({ custom_id: 'same' }),
    validClass({ custom_id: 'same' }),
  ]));
  assert.equal(duplicateIds.length, 2);
  assert.notEqual(duplicateIds[0].custom_id, duplicateIds[1].custom_id);
});
