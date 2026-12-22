// Turns Overpass API JSON into our course data. Pure functions, unit-tested.
import type { CourseIndexEntry, Feature, FeatureKind, HoleGeometry, LatLng } from '../db/types';
import { centroid, distance, distanceToPolyline, pointInPolygon } from '../domain/geo';

export interface OsmGeomPoint {
  lat: number;
  lon: number;
}
export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: OsmGeomPoint;
  bounds?: { minlat: number; minlon: number; maxlat: number; maxlon: number };
  geometry?: (OsmGeomPoint | null)[];
  members?: { type: string; ref: number; role: string; geometry?: (OsmGeomPoint | null)[] }[];
  tags?: Record<string, string>;
}

export function parseCourseIndex(elements: OsmElement[]): CourseIndexEntry[] {
  const out: CourseIndexEntry[] = [];
  for (const el of elements) {
    const name = el.tags?.name?.trim();
    if (!name) continue;
    // Areas come back with a bounding box only; points come back with lat/lon.
    const b = el.bounds;
    const c =
      el.center ??
      (b ? { lat: (b.minlat + b.maxlat) / 2, lon: (b.minlon + b.maxlon) / 2 } : undefined) ??
      (el.lat != null && el.lon != null ? { lat: el.lat, lon: el.lon } : undefined);
    if (!c) continue;
    out.push({
      osmId: `${el.type}/${el.id}`,
      name,
      lat: c.lat,
      lon: c.lon,
      bounds: el.bounds ? { s: el.bounds.minlat, w: el.bounds.minlon, n: el.bounds.maxlat, e: el.bounds.maxlon } : undefined,
      city: el.tags?.['addr:city'] || el.tags?.['addr:suburb'] || el.tags?.['addr:town'],
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function kindOf(tags: Record<string, string>): FeatureKind | 'hole' | 'pin' | undefined {
  const g = tags.golf;
  if (g === 'hole') return 'hole';
  if (g === 'pin') return 'pin';
  if (g === 'green') return 'green';
  if (g === 'tee') return 'tee';
  if (g === 'bunker') return 'bunker';
  if (g === 'fairway') return 'fairway';
  if (g === 'water_hazard' || g === 'lateral_water_hazard') return 'water';
  if (g === 'out_of_bounds') return 'ob';
  if (tags.natural === 'water' || tags.water || tags.landuse === 'reservoir' || tags.landuse === 'basin') return 'water';
  return undefined;
}

const clean = (g: (OsmGeomPoint | null)[] | undefined): LatLng[] =>
  (g ?? []).filter((p): p is OsmGeomPoint => !!p).map((p) => ({ lat: p.lat, lon: p.lon }));

/** Closed ring without the repeated last point. */
function ring(points: LatLng[]): LatLng[] {
  if (points.length > 3 && distance(points[0], points[points.length - 1]) < 0.01) return points.slice(0, -1);
  return points;
}

/** The shapes an element stands for: one polyline/polygon, a point, or a relation's outer rings. */
function shapesOf(el: OsmElement): LatLng[][] {
  if (el.type === 'node' && el.lat != null && el.lon != null) return [[{ lat: el.lat, lon: el.lon }]];
  if (el.type === 'way') return [clean(el.geometry)];
  if (el.type === 'relation') {
    return (el.members ?? [])
      .filter((m) => m.type === 'way' && m.role !== 'inner')
      .map((m) => ring(clean(m.geometry)))
      .filter((r) => r.length >= 3);
  }
  return [];
}

export function holeNumberOf(tags: Record<string, string>): number | undefined {
  const raw = tags.ref ?? tags.name ?? '';
  const m = raw.match(/\d+/);
  if (!m) return undefined;
  const n = parseInt(m[0], 10);
  return n >= 1 && n <= 36 ? n : undefined;
}

const int = (v: string | undefined) => {
  const n = v == null ? NaN : parseInt(v, 10);
  return Number.isFinite(n) ? n : undefined;
};

export interface ParsedCourse {
  holes: HoleGeometry[];
  features: Feature[];
}

export function parseCourseFeatures(courseId: string, elements: OsmElement[], now = Date.now()): ParsedCourse {
  const holeEls: { n: number; line: LatLng[]; tags: Record<string, string> }[] = [];
  const features: Feature[] = [];
  const pins: LatLng[] = [];

  for (const el of elements) {
    const tags = el.tags ?? {};
    const kind = kindOf(tags);
    if (!kind) continue;
    if (kind === 'hole') {
      const n = holeNumberOf(tags);
      const line = clean(el.geometry);
      if (n && line.length >= 2 && !holeEls.some((h) => h.n === n)) holeEls.push({ n, line, tags });
      continue;
    }
    if (kind === 'pin') {
      if (el.lat != null && el.lon != null) pins.push({ lat: el.lat, lon: el.lon });
      continue;
    }
    shapesOf(el).forEach((shape, i) => {
      const points = shape.length >= 3 ? ring(shape) : shape;
      if (points.length === 0 || points.length === 2) return; // a 2-point way is not an area
      features.push({
        id: `${courseId}:osm:${el.type}/${el.id}${i ? `:${i}` : ''}`,
        courseId,
        kind,
        label: tags.name,
        points,
        source: 'osm',
      });
    });
  }

  const greens = features.filter((f) => f.kind === 'green' && f.points.length >= 3);

  const holes: HoleGeometry[] = holeEls
    .sort((a, b) => a.n - b.n)
    .map(({ n, line, tags }) => {
      const end = line[line.length - 1];
      let green = greens.find((g) => pointInPolygon(end, g.points));
      if (!green) {
        const near = greens
          .map((g) => ({ g, d: distance(end, centroid(g.points)) }))
          .filter((x) => x.d <= 50)
          .sort((a, b) => a.d - b.d)[0];
        green = near?.g;
      }
      return {
        id: `${courseId}:${n}`,
        courseId,
        number: n,
        tee: line[0],
        line,
        green: green ? { centre: centroid(green.points), outline: green.points } : { centre: end },
        osmPar: int(tags.par),
        osmStrokeIndex: int(tags.handicap ?? tags.stroke_index),
        source: 'osm' as const,
        updatedAt: now,
      };
    });

  // Best guess of the hole each feature belongs to.
  for (const f of features) {
    const c = f.points.length >= 3 ? centroid(f.points) : f.points[0];
    let best: { n: number; d: number } | undefined;
    for (const h of holes) {
      const d = distanceToPolyline(c, h.line ?? []);
      if (d <= 80 && (!best || d < best.d)) best = { n: h.number, d };
    }
    f.holeNumber = best?.n;
  }

  return { holes, features };
}

/**
 * Overpass query for every golf course in New Zealand.
 * `out bb` gives each area's bounding box (needed to download its holes); an
 * `out` line takes only one geometry option, so the centre is worked out from the box.
 */
export const NZ_COURSES_QUERY = `[out:json][timeout:120];
area["ISO3166-1"="NZ"][admin_level=2]->.nz;
nwr["leisure"="golf_course"](area.nz);
out tags bb;`;

/** Overpass query for the golf features inside a bounding box. */
export function featuresQuery(b: { s: number; w: number; n: number; e: number }): string {
  const bb = `(${b.s},${b.w},${b.n},${b.e})`;
  return `[out:json][timeout:90];
(
  nwr["golf"]${bb};
  nwr["natural"="water"]${bb};
  nwr["water"]${bb};
  nwr["landuse"~"^(reservoir|basin)$"]${bb};
);
out geom;`;
}
