import assert from 'node:assert/strict';
import test from 'node:test';

import {
  clockFromMinutes,
  formatDaySummary,
  formatGreeting,
  formatLastSyncedTimestamp,
  formatTodayHeader,
  formatTo12Hour,
  fullLabEntry,
  getLiveDayIndexes,
  getLiveIndexes,
  msUntilNextClockTick,
  msUntilNextLocalMidnight,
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

test('formatGreeting switches between day periods and late-night welcome', () => {
  assert.equal(formatGreeting('Ada Lovelace', 5), 'Good morning, Ada');
  assert.equal(formatGreeting('Ada Lovelace', 11), 'Good morning, Ada');
  assert.equal(formatGreeting('Ada Lovelace', 12), 'Good afternoon, Ada');
  assert.equal(formatGreeting('Ada Lovelace', 16), 'Good afternoon, Ada');
  assert.equal(formatGreeting('Ada Lovelace', 17), 'Good evening, Ada');
  assert.equal(formatGreeting('Ada Lovelace', 19), 'Good evening, Ada');
  assert.equal(formatGreeting('Ada Lovelace', 20), 'Welcome back, Ada');
  assert.equal(formatGreeting('Ada Lovelace', 4), 'Welcome back, Ada');
  assert.equal(formatGreeting('', 20), 'Welcome back');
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

test('date/time formatting uses the fixed app locale', () => {
  const date = new Date(2026, 0, 5, 9, 5, 0);
  assert.equal(formatTodayHeader(date), 'Mon, Jan 5');
  const datePart = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date);
  const timePart = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(date);
  assert.equal(formatLastSyncedTimestamp(date.toISOString()), `${datePart} at ${timePart}`);
  assert.equal(formatLastSyncedTimestamp('not-a-date'), 'Last sync unavailable');
});

test('getLiveIndexes honors the supplied clock value', () => {
  const now = new Date(2026, 0, 5, 9, 45, 0);
  const classes = [
    { type: 'TH', time: 'P1 | 09:00-10:30' },
    { type: 'TH', time: 'P2 | 11:00-12:00' },
  ];
  assert.deepEqual(getLiveIndexes(classes, true, now), {
    currentIndex: 0,
    nextIndex: 1,
    progress: 0.5,
  });
});

test('msUntilNextLocalMidnight reaches the next local day', () => {
  const now = new Date(2026, 0, 5, 23, 59, 30, 0);
  assert.equal(msUntilNextLocalMidnight(now), 30_000);
});

test('msUntilNextClockTick targets class boundaries, greeting periods and midnight', () => {
  const mondayMorning = new Date(2026, 0, 5, 10, 0, 0);
  const classToday = [{ type: 'TH', time: 'P1 | 11:00-12:00' }];
  assert.equal(msUntilNextClockTick(classToday, mondayMorning), 60 * 60 * 1000);
  assert.equal(
    msUntilNextClockTick(classToday, new Date(2026, 0, 5, 11, 30, 0)),
    30 * 60 * 1000
  );
  // No classes: next greeting boundary (noon).
  assert.equal(msUntilNextClockTick([], mondayMorning), 2 * 60 * 60 * 1000);
  // Before the morning greeting period.
  assert.equal(
    msUntilNextClockTick([], new Date(2026, 0, 5, 4, 30, 0)),
    30 * 60 * 1000
  );
  // Late evening: next boundary is midnight.
  assert.equal(
    msUntilNextClockTick([], new Date(2026, 0, 5, 21, 0, 0)),
    3 * 60 * 60 * 1000
  );
  // Multiple classes: earliest upcoming boundary wins.
  assert.equal(
    msUntilNextClockTick(
      [
        { type: 'TH', time: 'P1 | 11:00-12:00' },
        { type: 'TH', time: 'CUSTOM | 10:30-11:00' },
      ],
      mondayMorning
    ),
    30 * 60 * 1000
  );
});

test('getLiveDayIndexes pulses today only when today is selected and a class is live', () => {
  const classesByDay = {
    Sunday: [],
    Monday: [{ type: 'TH', time: 'P1 | 11:00-12:00' }],
    Tuesday: [{ type: 'TH', time: 'CUSTOM | 01:00-03:00' }],
    Wednesday: [],
    Thursday: [],
    Friday: [],
    Saturday: [],
  };
  const mondayLive = new Date(2026, 0, 5, 11, 30, 0);
  assert.deepEqual(getLiveDayIndexes(classesByDay, 1, 1, mondayLive), [1]);
  // End time is exclusive.
  assert.deepEqual(getLiveDayIndexes(classesByDay, 1, 1, new Date(2026, 0, 5, 12, 0, 0)), []);
  // Before the class starts.
  assert.deepEqual(getLiveDayIndexes(classesByDay, 1, 1, new Date(2026, 0, 5, 10, 59, 0)), []);
  // Another day selected even though Monday has a live class.
  assert.deepEqual(getLiveDayIndexes(classesByDay, 2, 1, mondayLive), []);
  // Custom class with CUSTOM | prefix on today's selected day.
  assert.deepEqual(
    getLiveDayIndexes(classesByDay, 2, 2, new Date(2026, 0, 6, 1, 15, 0)),
    [2]
  );
  // Today selected but no class on today's schedule.
  assert.deepEqual(getLiveDayIndexes(classesByDay, 3, 3, mondayLive), []);
});
