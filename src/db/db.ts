import Dexie, { type Table } from 'dexie';
import type { Course, CourseIndexEntry, Feature, HoleGeometry, KeyValue, TeeSet } from './types';

/**
 * On-device database (IndexedDB). Later phases add tables with db.version(2)...
 * never change an existing version's schema, so saved data always loads.
 */
export class GolfDB extends Dexie {
  courses!: Table<Course, string>;
  teeSets!: Table<TeeSet, string>;
  holes!: Table<HoleGeometry, string>;
  features!: Table<Feature, string>;
  courseIndex!: Table<CourseIndexEntry, string>;
  kv!: Table<KeyValue, string>;

  constructor(name = 'nz-golf') {
    super(name);
    this.version(1).stores({
      courses: 'id, name, osmId, updatedAt',
      teeSets: 'id, courseId',
      holes: 'id, courseId, number',
      features: 'id, courseId, holeNumber, kind',
      courseIndex: 'osmId, name',
      kv: 'key',
    });
  }
}

export const db = new GolfDB();

export const uid = () =>
  (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`).replace(/-/g, '').slice(0, 16);

/** Ask the browser not to clear our data when storage is low (Safari honours this for Home Screen apps). */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
