import type { LatLng } from '../db/types';

const R = 6371008.8; // mean Earth radius, metres
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Great-circle distance in metres. */
export function distance(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial bearing from a to b, degrees clockwise from north (0..360). */
export function bearing(a: LatLng, b: LatLng): number {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x =
    Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** Point reached by going `dist` metres from `a` on bearing `brg`. */
export function destination(a: LatLng, brg: number, dist: number): LatLng {
  const d = dist / R;
  const t = rad(brg);
  const lat1 = rad(a.lat);
  const lon1 = rad(a.lon);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(t));
  const lon2 = lon1 + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: deg(lat2), lon: ((deg(lon2) + 540) % 360) - 180 };
}

/**
 * Flat x/y (metres, x = east, y = north) around a reference point.
 * Accurate to well under a metre across a golf course.
 */
export function toLocal(ref: LatLng, p: LatLng): { x: number; y: number } {
  return {
    x: rad(p.lon - ref.lon) * R * Math.cos(rad(ref.lat)),
    y: rad(p.lat - ref.lat) * R,
  };
}

export function fromLocal(ref: LatLng, x: number, y: number): LatLng {
  return {
    lat: ref.lat + deg(y / R),
    lon: ref.lon + deg(x / (R * Math.cos(rad(ref.lat)))),
  };
}

/** Shortest distance from p to the segment a-b, metres. */
export function distanceToSegment(p: LatLng, a: LatLng, b: LatLng): number {
  const A = toLocal(p, a);
  const B = toLocal(p, b);
  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(A.x * dx + A.y * dy) / len2));
  return Math.hypot(A.x + t * dx, A.y + t * dy);
}

/** Shortest distance from p to a polyline, metres. */
export function distanceToPolyline(p: LatLng, line: LatLng[]): number {
  if (line.length === 0) return Infinity;
  if (line.length === 1) return distance(p, line[0]);
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) best = Math.min(best, distanceToSegment(p, line[i], line[i + 1]));
  return best;
}

/**
 * Position of p relative to the line from `from` towards `to`:
 * along = metres along the line (negative = behind `from`), cross = metres to the side (positive = right).
 */
export function alongCross(from: LatLng, to: LatLng, p: LatLng): { along: number; cross: number } {
  const T = toLocal(from, to);
  const P = toLocal(from, p);
  const len = Math.hypot(T.x, T.y) || 1;
  const ux = T.x / len;
  const uy = T.y / len;
  return { along: P.x * ux + P.y * uy, cross: P.x * uy - P.y * ux };
}

export function pointInPolygon(p: LatLng, poly: LatLng[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.lat > p.lat !== b.lat > p.lat && p.lon < ((b.lon - a.lon) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lon) inside = !inside;
  }
  return inside;
}

/** Area-weighted centroid of a polygon (falls back to the vertex average). */
export function centroid(poly: LatLng[]): LatLng {
  if (poly.length === 0) throw new Error('empty polygon');
  const ref = poly[0];
  let a = 0;
  let cx = 0;
  let cy = 0;
  const pts = poly.map((p) => toLocal(ref, p));
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const f = pts[j].x * pts[i].y - pts[i].x * pts[j].y;
    a += f;
    cx += (pts[j].x + pts[i].x) * f;
    cy += (pts[j].y + pts[i].y) * f;
  }
  if (Math.abs(a) < 1e-6) {
    const n = poly.length;
    return { lat: poly.reduce((s, p) => s + p.lat, 0) / n, lon: poly.reduce((s, p) => s + p.lon, 0) / n };
  }
  return fromLocal(ref, cx / (3 * a), cy / (3 * a));
}

/** Every segment of a closed polygon, sampled every `step` metres (for edge distances). */
export function samplePolygon(poly: LatLng[], step = 2): LatLng[] {
  const out: LatLng[] = [];
  if (poly.length < 2) return [...poly];
  const ref = poly[0];
  for (let i = 0; i < poly.length; i++) {
    const a = toLocal(ref, poly[i]);
    const b = toLocal(ref, poly[(i + 1) % poly.length]);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n; k++) out.push(fromLocal(ref, a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n));
  }
  return out;
}

export function boundsOf(points: LatLng[]): { s: number; w: number; n: number; e: number } {
  return {
    s: Math.min(...points.map((p) => p.lat)),
    n: Math.max(...points.map((p) => p.lat)),
    w: Math.min(...points.map((p) => p.lon)),
    e: Math.max(...points.map((p) => p.lon)),
  };
}
