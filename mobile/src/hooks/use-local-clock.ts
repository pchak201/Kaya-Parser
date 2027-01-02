import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { DAYS, msUntilNextClockTick, type Day } from '@/features/timetable/time-utils';
import type { ClassEntry } from '@/features/custom-classes/class-detail-modal';

/**
 * Wall clock for date, greeting, and "now"/"next" class state. Instead of
 * polling on a fixed interval, it schedules a single timeout for the next
 * meaningful boundary (midnight, a greeting period change, or a class
 * start/end on today's schedule). Re-runs when today's classes change.
 */
export function useLocalClock(classesByDay: Record<Day, ClassEntry[]>) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;

    const schedule = (current: Date) => {
      const todayClasses = classesByDay[DAYS[current.getDay()]] ?? [];
      const delay = Math.max(250, msUntilNextClockTick(todayClasses, current) + 50);
      timer = setTimeout(tick, delay);
    };

    const tick = () => {
      const current = new Date();
      setNow(current);
      schedule(current);
    };

    // Refresh once when the schedule changes so newly added/removed classes
    // are reflected immediately, then wait for the next boundary.
    timer = setTimeout(tick, 0);

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        clearTimeout(timer);
        tick();
      }
    });

    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [classesByDay]);

  return now;
}
