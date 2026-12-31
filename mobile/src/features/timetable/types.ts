import type { KayaClass, KayaTimetableData } from './kaya-client';

export type TimetableClass = KayaClass & {
  custom_id?: string;
  is_custom?: boolean;
};

export type TimetableData = Omit<KayaTimetableData, 'classes'> & {
  classes: TimetableClass[];
};
