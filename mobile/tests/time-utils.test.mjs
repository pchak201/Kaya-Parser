import assert from 'node:assert/strict';
import test from 'node:test';

import {
  clockFromMinutes,
  formatDaySummary,
  formatTo12Hour,
  fullLabEntry,
  getLiveIndexes,
  parseTimeRange,
} from '../src/features/timetable/time-utils.ts';

test('parseTimeRange handles timetable and personal-class formats', () => {
  assert.deepEqual(parseTimeRange('P2 | 09:00-10:30'), {
    start12: '9:00 AM',
    end12: '10:30 AM',
    startMinutes: 540,
    endMinutes: 630,
  });
  assert.deepEqual(parseTimeRange('CUSTOM | 13:05-14:15'), {
    start12: '1:05 PM',
    end12: '2:15 PM',
    startMinutes: 785,
    endMinutes: 855,
  });
  assert.equal(formatTo12Hour('00:00'), '12:00 AM');
  assert.equal(clockFromMinutes(615), '10:15');
});

test('fullLabEntry merges consecutive rows of the same lab session', () => {
  const base = {
    course: 'CS',
    course_name: 'Networks Lab',
    faculty: 'Prof. X',
    room: 'Lab 1',
    type: 'LAB',
    day: 'Monday',
  };
  const rows = [
    { ...base, time: 'LAB | 09:00-10:00' },
    { ...base, time: 'LAB | 10:00-11:00' },
    { ...base, time: 'LAB | 11:00-12:00' },
  ];
  assert.equal(fullLabEntry(rows[1], rows).time, 'LAB | 09:00-12:00');

  const nonLab = { ...base, type: 'TH', time: 'P1 | 09:00-10:00' };
  assert.equal(fullLabEntry(nonLab, [nonLab]), nonLab);
});

test('getLiveIndexes finds the current and next class', () => {
  const RealDate = globalThis.Date;
  const fixed = new RealDate('2026-01-05T09:45:00').getTime();
  class FakeDate extends RealDate {
    constructor(...args) {
      super(...(args.length > 0 ? args : [fixed]));
    }
    static now() {
      return fixed;
    }
  }
  globalThis.Date = FakeDate;
  try {
    const classes = [
      { type: 'TH', time: 'P1 | 09:00-10:30' },
      { type: 'TH', time: 'P2 | 11:00-12:00' },
    ];
    assert.deepEqual(getLiveIndexes(classes, true), {
      currentIndex: 0,
      nextIndex: 1,
      progress: 0.5,
    });
    assert.deepEqual(getLiveIndexes(classes, false), { currentIndex: -1, nextIndex: -1, progress: 0 });
  } finally {
    globalThis.Date = RealDate;
  }
});

test('formatDaySummary counts merged labs and total duration', () => {
  const entries = [
    { type: 'LAB', time: 'LAB | 09:00-10:00' },
    { type: 'LAB', time: 'LAB | 10:00-11:00' },
    { type: 'TH', time: 'P3 | 11:00-12:00' },
  ];
  assert.equal(formatDaySummary(entries), '1 lab and 1 class · 3 hours');
  assert.equal(formatDaySummary([]), 'Free day');
});
