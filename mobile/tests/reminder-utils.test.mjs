import assert from 'node:assert/strict';
import test from 'node:test';

import { getReminderNotifications } from '../src/features/timetable/reminder-utils.ts';

function classRow(overrides = {}) {
  return {
    course: 'CS',
    course_name: 'Operating Systems',
    section: 'S6-CS1',
    faculty: 'Prof. Ada',
    faculty_code: '',
    faculty_mobile: '',
    day: 'Monday',
    time: 'P1 | 09:00-10:00',
    room: 'C1-A101',
    type: 'TH',
    support_staff: [],
    ...overrides,
  };
}

test('merges any number of consecutive periods of the same lab', () => {
  const lab = {
    course: 'CSL',
    course_name: 'Networks Lab',
    faculty: 'Prof. X',
    room: 'Lab 1',
    type: 'LAB',
  };
  const reminders = getReminderNotifications(
    [
      classRow({ ...lab, time: 'LAB | 09:00-10:00' }),
      classRow({ ...lab, time: 'LAB | 10:00-11:00' }),
      classRow({ ...lab, time: 'LAB | 11:00-12:00' }),
    ],
    5
  );

  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].title, 'Upcoming: CSL');
  assert.equal(reminders[0].body, 'Networks Lab starts in 5 minutes · Lab 1');
  assert.deepEqual(
    { weekday: reminders[0].weekday, hour: reminders[0].hour, minute: reminders[0].minute },
    { weekday: 2, hour: 8, minute: 55 }
  );
});

test('merges consecutive periods of the same theory class', () => {
  const reminders = getReminderNotifications(
    [
      classRow({ time: 'P1 | 09:00-10:00' }),
      classRow({ time: 'P2 | 10:00-11:00' }),
      classRow({ time: 'P3 | 11:00-12:00' }),
    ],
    10
  );

  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].body, 'Operating Systems starts in 10 minutes · C1-A101');
  assert.deepEqual(
    { weekday: reminders[0].weekday, hour: reminders[0].hour, minute: reminders[0].minute },
    { weekday: 2, hour: 8, minute: 50 }
  );
});

test('lab followed by a class sends one reminder for each without a move note', () => {
  const reminders = getReminderNotifications(
    [
      classRow({ type: 'LAB', course: 'CSL', course_name: 'Networks Lab', room: 'Lab 1', time: 'LAB | 09:00-10:00' }),
      classRow({ type: 'LAB', course: 'CSL', course_name: 'Networks Lab', room: 'Lab 1', time: 'LAB | 10:00-11:00' }),
      classRow({ type: 'TH', course: 'CS', course_name: 'Operating Systems', room: 'C1-A101', time: 'P3 | 11:00-12:00' }),
    ],
    5
  );

  assert.equal(reminders.length, 2);
  assert.equal(reminders[0].body, 'Networks Lab starts in 5 minutes · Lab 1');
  assert.equal(reminders[1].body, 'Operating Systems starts in 5 minutes · C1-A101');
  assert.doesNotMatch(reminders[1].body, /move/i);
});

test('back-to-back different classes include a move note when the room changes', () => {
  const reminders = getReminderNotifications(
    [
      classRow({ course: 'OS', course_name: 'Operating Systems', section: 'S6-OS1', room: 'C1-A101', time: 'P1 | 09:00-10:00' }),
      classRow({ course: 'CC', course_name: 'Cloud & Computing', section: 'S6-CC8', room: 'C2-B201', time: 'P2 | 10:00-11:00' }),
    ],
    5
  );

  assert.equal(reminders.length, 2);
  assert.equal(reminders[0].body, 'Operating Systems starts in 5 minutes · C1-A101');
  assert.equal(reminders[1].body, 'Cloud & Computing starts in 5 minutes · Move to C2-B201');
});

test('back-to-back different subjects in the same classroom count as one session', () => {
  const reminders = getReminderNotifications(
    [
      classRow({ course: 'OS', section: 'S6-OS1', room: 'C1-A101', time: 'P1 | 09:00-10:00' }),
      classRow({ course: 'CC', course_name: 'Cloud & Computing', section: 'S6-CC8', room: 'C1-A101', time: 'P2 | 10:00-11:00' }),
    ],
    5
  );

  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].body, 'Operating Systems starts in 5 minutes · C1-A101');
});

test('lab followed by a class in the same room still sends separate reminders', () => {
  const reminders = getReminderNotifications(
    [
      classRow({ type: 'LAB', course: 'CSL', course_name: 'Networks Lab', room: 'C1-A101', time: 'LAB | 09:00-10:00' }),
      classRow({ type: 'TH', course: 'CS', course_name: 'Operating Systems', room: 'C1-A101', time: 'P2 | 10:00-11:00' }),
    ],
    5
  );

  assert.equal(reminders.length, 2);
  assert.doesNotMatch(reminders[1].body, /move/i);
});

test('classes separated by a gap remain separate reminders', () => {
  const reminders = getReminderNotifications(
    [
      classRow({ course: 'OS', course_name: 'Operating Systems', room: 'C1-A101', time: 'P1 | 09:00-10:00' }),
      classRow({ course: 'OS', course_name: 'Operating Systems', room: 'C1-A101', time: 'P3 | 11:00-12:00' }),
    ],
    5
  );

  assert.equal(reminders.length, 2);
});

test('lead time wraps to the previous weekday when it crosses midnight', () => {
  const reminders = getReminderNotifications(
    [classRow({ day: 'Monday', time: 'P1 | 00:05-01:00' })],
    10
  );

  assert.equal(reminders.length, 1);
  assert.deepEqual(
    { weekday: reminders[0].weekday, hour: reminders[0].hour, minute: reminders[0].minute },
    { weekday: 1, hour: 23, minute: 55 }
  );
});