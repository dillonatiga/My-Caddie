import { describe, expect, it } from 'vitest';
import {
  alongCross,
  bearing,
  centroid,
  destination,
  distance,
  distanceToPolyline,
  pointInPolygon,
} from '../src/domain/geo';
import { fmtDist, fromMetres, toMetres } from '../src/domain/units';
import { greenDistances } from '../src/domain/green';
import { hazardsAhead } from '../src/domain/hazards';
import type { Feature, LatLng } from '../src/db/types';

// A spot near Auckland: everything below is built from it in metres.
const O: LatLng = { lat: -36.85, lon: 174.76 };
const north = (m: number, from = O) => destination(from, 0, m);
const east = (m: number, from = O) => destination(from, 90, m);

/** Square of side 2r centred on c. */
const square = (c: LatLng, r: number): LatLng[] => [
  east(-r, north(-r, c)),
  east(r, north(-r, c)),
  east(r, north(r, c)),
  east(-r, north(r, c)),
];

describe('geo', () => {
  it('measures distance in metres', () => {
    expect(distance(O, north(150))).toBeCloseTo(150, 1);
    expect(distance(O, east(320))).toBeCloseTo(320, 1);
    // Known value: one degree of latitude is about 111.2 km.
    expect(distance({ lat: -36, lon: 174 }, { lat: -37, lon: 174 })).toBeCloseTo(111195, -2);
  });

  it('gets bearings', () => {
    expect(bearing(O, north(100))).toBeCloseTo(0, 1);
    expect(bearing(O, east(100))).toBeCloseTo(90, 1);
    expect(bearing(north(100), O)).toBeCloseTo(180, 1);
  });

  it('splits a point into along / across a line', () => {
    const p = east(10, north(60));
    const r = alongCross(O, north(200), p);
    expect(r.along).toBeCloseTo(60, 0);
    expect(r.cross).toBeCloseTo(10, 0); // right of the line
  });

  it('distance to a polyline uses the nearest segment', () => {
    const line = [O, north(200), east(100, north(200))];
    expect(distanceToPolyline(east(30, north(100)), line)).toBeCloseTo(30, 0);
    expect(distanceToPolyline(north(250, east(50)), line)).toBeCloseTo(50, 0);
  });

  it('finds the centroid and tests point-in-polygon', () => {
    const sq = square(north(100), 15);
    const c = centroid(sq);
    expect(distance(c, north(100))).toBeLessThan(0.5);
    expect(pointInPolygon(north(100), sq)).toBe(true);
    expect(pointInPolygon(north(130), sq)).toBe(false);
  });
});

describe('units', () => {
  it('converts metres and yards', () => {
    expect(fromMetres(91.44, 'yd')).toBeCloseTo(100, 6);
    expect(toMetres(100, 'yd')).toBeCloseTo(91.44, 6);
    expect(fmtDist(142.4, 'm')).toBe('142');
    expect(fmtDist(142.4, 'yd')).toBe('156');
    expect(fmtDist(undefined, 'm')).toBe('—');
  });
});

describe('green front / centre / back', () => {
  const centre = north(150);
  it('uses the outline edges on the line of play', () => {
    const g = greenDistances(O, { centre, outline: square(centre, 12) });
    expect(g.centre).toBeCloseTo(150, 0);
    expect(g.front!).toBeCloseTo(138, 0);
    expect(g.back!).toBeCloseTo(162, 0);
  });

  it('changes with the angle of approach', () => {
    // Coming in from the side, the same green is entered on its east edge.
    const me = east(100, centre);
    const g = greenDistances(me, { centre, outline: square(centre, 12) });
    expect(g.front!).toBeCloseTo(88, 0);
    expect(g.back!).toBeCloseTo(112, 0);
  });

  it('falls back to hand-mapped front/back points', () => {
    const g = greenDistances(O, { centre, front: north(140), back: north(165) });
    expect(g.front!).toBeCloseTo(140, 0);
    expect(g.back!).toBeCloseTo(165, 0);
  });

  it('gives only the centre when nothing else is known', () => {
    const g = greenDistances(O, { centre });
    expect(g.front).toBeUndefined();
    expect(g.back).toBeUndefined();
  });
});

describe('hazards ahead', () => {
  const green = north(300);
  const f = (id: string, kind: Feature['kind'], points: LatLng[]): Feature => ({
    id,
    courseId: 'c',
    kind,
    points,
    source: 'manual',
  });

  it('gives reach and carry for a bunker on the line, sorted by distance', () => {
    const hz = hazardsAhead(O, green, [
      f('far', 'bunker', square(north(250), 5)),
      f('near', 'water', square(north(180), 10)),
    ]);
    expect(hz.map((h) => h.feature.id)).toEqual(['near', 'far']);
    expect(hz[0].reach).toBeCloseTo(170, 0);
    expect(hz[0].carry!).toBeGreaterThan(189);
    expect(hz[0].side).toBe('C');
  });

  it('labels the side and skips hazards behind me, behind the green or far away', () => {
    const hz = hazardsAhead(O, green, [
      f('right', 'bunker', square(east(25, north(200)), 4)),
      f('wide', 'bunker', square(east(120, north(200)), 4)),
      f('behind-green', 'bunker', square(north(340), 4)),
      f('behind-me', 'bunker', square(north(-80), 4)),
      f('a fairway', 'fairway', square(north(150), 20)),
    ]);
    expect(hz.map((h) => h.feature.id)).toEqual(['right']);
    expect(hz[0].side).toBe('R');
  });

  it('always lists a hazard you mapped for this hole, even wide of the line', () => {
    const wide = f('mine', 'water', [east(60, north(200))]);
    const behind = f('old', 'water', [north(-60)]);
    expect(hazardsAhead(O, green, [wide, behind])).toHaveLength(0);
    const hz = hazardsAhead(O, green, [wide, behind], [], 40, () => true);
    expect(hz.map((h) => [h.feature.id, h.side])).toEqual([['mine', 'R']]);
  });

  it('handles a single mapped spot (no carry)', () => {
    const hz = hazardsAhead(O, green, [f('spot', 'water', [north(200)])]);
    expect(hz[0].reach).toBeCloseTo(200, 0);
    expect(hz[0].carry).toBeUndefined();
  });

  it('follows a dogleg hole line', () => {
    // Hole goes north 200 m then east 150 m. A bunker at the corner is far from the straight line.
    const bend = north(200);
    const g2 = east(150, bend);
    const hz = hazardsAhead(O, g2, [f('corner', 'bunker', square(north(10, bend), 5))], [O, bend, g2]);
    expect(hz).toHaveLength(1);
  });
});
