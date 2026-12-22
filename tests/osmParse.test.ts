import { describe, expect, it } from 'vitest';
import { featuresQuery, holeNumberOf, parseCourseFeatures, parseCourseIndex, type OsmElement } from '../src/services/osmParse';
import { destination, distance } from '../src/domain/geo';
import type { LatLng } from '../src/db/types';

const O: LatLng = { lat: -41.29, lon: 174.78 };
const at = (n: number, e: number) => destination(destination(O, 0, n), 90, e);
const g = (p: LatLng) => ({ lat: p.lat, lon: p.lon });
const box = (n: number, e: number, r: number) => {
  const pts = [at(n - r, e - r), at(n - r, e + r), at(n + r, e + r), at(n + r, e - r)];
  return [...pts, pts[0]].map(g); // closed way
};

const elements: OsmElement[] = [
  { type: 'way', id: 1, tags: { golf: 'hole', ref: '1', par: '4', handicap: '7' }, geometry: [g(at(0, 0)), g(at(200, 20)), g(at(350, 20))] },
  { type: 'way', id: 2, tags: { golf: 'hole', ref: '2', par: '3' }, geometry: [g(at(380, 60)), g(at(380, 220))] },
  { type: 'way', id: 3, tags: { golf: 'hole', ref: '1' }, geometry: [g(at(0, 500)), g(at(10, 500))] }, // duplicate ref: ignored
  { type: 'way', id: 10, tags: { golf: 'green' }, geometry: box(352, 20, 12) },
  { type: 'way', id: 11, tags: { golf: 'green' }, geometry: box(380, 230, 10) }, // hole 2's end is 10 m short of it
  { type: 'way', id: 20, tags: { golf: 'bunker' }, geometry: box(330, 40, 5) },
  { type: 'node', id: 21, lat: at(380, 150).lat, lon: at(380, 150).lon, tags: { golf: 'bunker' } },
  {
    type: 'relation',
    id: 30,
    tags: { natural: 'water', type: 'multipolygon', name: 'Duck pond' },
    members: [
      { type: 'way', ref: 300, role: 'outer', geometry: box(150, -40, 15) },
      { type: 'way', ref: 301, role: 'inner', geometry: box(150, -40, 3) },
    ],
  },
  { type: 'way', id: 40, tags: { golf: 'cartpath' }, geometry: [g(at(0, 0)), g(at(1, 1))] }, // ignored
];

describe('OSM course features', () => {
  const { holes, features } = parseCourseFeatures('c1', elements, 1000);

  it('builds holes from golf=hole lines with par and stroke index', () => {
    expect(holes.map((h) => h.number)).toEqual([1, 2]);
    expect(holes[0].osmPar).toBe(4);
    expect(holes[0].osmStrokeIndex).toBe(7);
    expect(holes[1].osmStrokeIndex).toBeUndefined();
    expect(distance(holes[0].tee!, at(0, 0))).toBeLessThan(0.01);
  });

  it('matches greens containing the hole end, or nearby', () => {
    expect(holes[0].green!.outline).toHaveLength(4);
    expect(distance(holes[0].green!.centre, at(352, 20))).toBeLessThan(0.5);
    expect(distance(holes[1].green!.centre, at(380, 230))).toBeLessThan(0.5);
  });

  it('keeps hazards and assigns them to the nearest hole', () => {
    const kinds = features.map((f) => f.kind).sort();
    expect(kinds).toEqual(['bunker', 'bunker', 'green', 'green', 'water']);
    const pond = features.find((f) => f.kind === 'water')!;
    expect(pond.label).toBe('Duck pond');
    expect(pond.points).toHaveLength(4); // inner ring ignored, closing point dropped
    expect(pond.holeNumber).toBe(1);
    expect(features.find((f) => f.id.endsWith('node/21'))!.holeNumber).toBe(2);
  });
});

describe('OSM helpers', () => {
  it('reads hole numbers', () => {
    expect(holeNumberOf({ ref: '12' })).toBe(12);
    expect(holeNumberOf({ name: 'Hole 3' })).toBe(3);
    expect(holeNumberOf({ name: 'Practice' })).toBeUndefined();
  });

  it('builds the course index, skipping unnamed courses', () => {
    const list = parseCourseIndex([
      { type: 'way', id: 5, tags: { name: 'Zeta Golf Club', 'addr:city': 'Nelson' }, center: { lat: -41.2, lon: 173.2 }, bounds: { minlat: -41.21, minlon: 173.19, maxlat: -41.19, maxlon: 173.21 } },
      { type: 'relation', id: 6, tags: { name: 'Alpha Golf Course' }, center: { lat: -37, lon: 175 } },
      { type: 'way', id: 7, tags: {}, center: { lat: -37, lon: 175 } },
    ]);
    expect(list.map((c) => c.name)).toEqual(['Alpha Golf Course', 'Zeta Golf Club']);
    // An area returned with a bounding box only (what `out tags bb` gives) still counts.
    const fromBox = parseCourseIndex([
      { type: 'way', id: 8, tags: { name: 'Boxed GC' }, bounds: { minlat: -41.22, minlon: 173.18, maxlat: -41.2, maxlon: 173.2 } },
    ]);
    expect(fromBox).toHaveLength(1);
    expect(fromBox[0].lat).toBeCloseTo(-41.21, 6);
    expect(fromBox[0].lon).toBeCloseTo(173.19, 6);
    expect(list[1]).toMatchObject({ osmId: 'way/5', city: 'Nelson', bounds: { s: -41.21, n: -41.19 } });
  });

  it('writes a bounding-box query', () => {
    expect(featuresQuery({ s: -41.3, w: 174.7, n: -41.2, e: 174.8 })).toContain('nwr["golf"](-41.3,174.7,-41.2,174.8)');
  });
});
