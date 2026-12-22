// Reading and writing courses. Every write stamps updatedAt.
import { db, uid } from './db';
import type { Course, CourseIndexEntry, Feature, HoleGeometry, LatLng, TeeHole, TeeSet } from './types';
import { overpass } from '../services/overpass';
import { featuresQuery, NZ_COURSES_QUERY, parseCourseFeatures, parseCourseIndex } from '../services/osmParse';
import { boundsOf, destination } from '../domain/geo';

export async function refreshCourseIndex(): Promise<number> {
  const list = parseCourseIndex(await overpass(NZ_COURSES_QUERY));
  await db.transaction('rw', db.courseIndex, db.kv, async () => {
    await db.courseIndex.clear();
    await db.courseIndex.bulkPut(list);
    await db.kv.put({ key: 'courseIndexAt', value: Date.now() });
  });
  return list.length;
}

export function defaultTeeHoles(count: number, pars: (number | undefined)[] = [], sis: (number | undefined)[] = []): TeeHole[] {
  return Array.from({ length: count }, (_, i) => ({ number: i + 1, par: pars[i] ?? 4, strokeIndex: sis[i] }));
}

async function newCourse(c: Omit<Course, 'id' | 'createdAt' | 'updatedAt' | 'defaultTeeSetId'>): Promise<Course> {
  const now = Date.now();
  const course: Course = { ...c, id: uid(), createdAt: now, updatedAt: now };
  const tee: TeeSet = { id: uid(), courseId: course.id, name: 'Club tees', gender: 'M', holes: defaultTeeHoles(c.holeCount) };
  course.defaultTeeSetId = tee.id;
  await db.transaction('rw', db.courses, db.teeSets, async () => {
    await db.courses.put(course);
    await db.teeSets.put(tee);
  });
  return course;
}

export async function addCourseFromIndex(entry: CourseIndexEntry): Promise<Course> {
  const existing = await db.courses.where('osmId').equals(entry.osmId).first();
  if (existing) return existing;
  return newCourse({
    name: entry.name,
    osmId: entry.osmId,
    location: { lat: entry.lat, lon: entry.lon },
    bounds: entry.bounds,
    holeCount: 18,
    source: 'osm',
  });
}

export async function addManualCourse(name: string, location: LatLng, holeCount: number): Promise<Course> {
  const r = 900; // metres around the centre that the course probably covers
  const b = boundsOf([destination(location, 0, r), destination(location, 180, r), destination(location, 90, r), destination(location, 270, r)]);
  return newCourse({ name, location, bounds: b, holeCount, source: 'manual' });
}

/**
 * Downloads holes, greens, bunkers and water from OpenStreetMap.
 * Holes and hazards you mapped by hand are never overwritten.
 */
export async function importOsm(courseId: string): Promise<{ holes: number; features: number }> {
  const course = await db.courses.get(courseId);
  if (!course?.bounds) throw new Error('This course has no map area yet');
  const pad = 0.0015; // ~150 m
  const b = course.bounds;
  const parsed = parseCourseFeatures(courseId, await overpass(featuresQuery({ s: b.s - pad, w: b.w - pad, n: b.n + pad, e: b.e + pad })));

  await db.transaction('rw', [db.courses, db.holes, db.features, db.teeSets], async () => {
    const existing = await db.holes.where('courseId').equals(courseId).toArray();
    const manual = new Set(existing.filter((h) => h.source === 'manual').map((h) => h.number));
    await db.holes.bulkPut(parsed.holes.filter((h) => !manual.has(h.number)));
    const oldOsm = await db.features.where('courseId').equals(courseId).filter((f) => f.source === 'osm').primaryKeys();
    await db.features.bulkDelete(oldOsm);
    await db.features.bulkPut(parsed.features);

    const maxHole = Math.max(0, ...parsed.holes.map((h) => h.number));
    const holeCount = maxHole > 18 ? 27 : maxHole > 9 ? 18 : maxHole > 0 ? Math.max(9, maxHole) : course.holeCount;
    await db.courses.update(courseId, { osmImportedAt: Date.now(), updatedAt: Date.now(), holeCount });

    // Fill in par / stroke index from OSM where the scorecard still has the blank defaults.
    const tees = await db.teeSets.where('courseId').equals(courseId).toArray();
    for (const t of tees) {
      const holes = resizeTeeHoles(t.holes, holeCount).map((th) => {
        const o = parsed.holes.find((h) => h.number === th.number);
        const untouched = th.par === 4 && th.strokeIndex == null && th.lengthM == null;
        return o && untouched ? { ...th, par: o.osmPar ?? th.par, strokeIndex: o.osmStrokeIndex } : th;
      });
      await db.teeSets.put({ ...t, holes });
    }
  });
  return { holes: parsed.holes.length, features: parsed.features.length };
}

export function resizeTeeHoles(holes: TeeHole[], count: number): TeeHole[] {
  const out = holes.slice(0, count);
  for (let n = out.length + 1; n <= count; n++) out.push({ number: n, par: 4 });
  return out;
}

export async function setHoleCount(courseId: string, holeCount: number) {
  await db.transaction('rw', db.courses, db.teeSets, async () => {
    await db.courses.update(courseId, { holeCount, updatedAt: Date.now() });
    const tees = await db.teeSets.where('courseId').equals(courseId).toArray();
    await db.teeSets.bulkPut(tees.map((t) => ({ ...t, holes: resizeTeeHoles(t.holes, holeCount) })));
  });
}

export async function saveHole(courseId: string, number: number, patch: Partial<HoleGeometry>) {
  const id = `${courseId}:${number}`;
  const cur = await db.holes.get(id);
  const hole: HoleGeometry = { ...(cur ?? { id, courseId, number }), ...patch, source: 'manual', updatedAt: Date.now() };
  await db.holes.put(hole);
  await db.courses.update(courseId, { updatedAt: Date.now() });
}

export async function addFeature(f: Omit<Feature, 'id' | 'source'>): Promise<Feature> {
  const feature: Feature = { ...f, id: `${f.courseId}:m:${uid()}`, source: 'manual' };
  await db.features.put(feature);
  return feature;
}

export const deleteFeature = (id: string) => db.features.delete(id);

export async function saveTeeSet(t: TeeSet) {
  await db.teeSets.put(t);
  await db.courses.update(t.courseId, { updatedAt: Date.now() });
}

export async function deleteCourse(id: string) {
  await db.transaction('rw', [db.courses, db.holes, db.features, db.teeSets], async () => {
    await db.holes.where('courseId').equals(id).delete();
    await db.features.where('courseId').equals(id).delete();
    await db.teeSets.where('courseId').equals(id).delete();
    await db.courses.delete(id);
  });
}
