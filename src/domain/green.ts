import type { GreenGeometry, LatLng } from '../db/types';
import { alongCross, distance, fromLocal, samplePolygon, toLocal } from './geo';

export interface GreenDistances {
  front?: number;
  centre: number;
  back?: number;
  frontPoint?: LatLng;
  backPoint?: LatLng;
}

/**
 * Front / centre / back of the green as seen from where the player stands.
 *
 * - If the green outline is known (OSM), front and back are the nearest and
 *   farthest edge on the line from the player through the green centre, so
 *   they change correctly as you move around the hole.
 * - Otherwise the hand-mapped front/back points are used.
 */
export function greenDistances(me: LatLng, green: GreenGeometry): GreenDistances {
  const centre = distance(me, green.centre);
  if (green.outline && green.outline.length >= 3 && centre > 1) {
    const edge = edgesOnLine(me, green.centre, green.outline);
    if (edge) return { centre, front: edge.near, back: edge.far, frontPoint: edge.nearPoint, backPoint: edge.farPoint };
  }
  return {
    centre,
    front: green.front ? distance(me, green.front) : undefined,
    back: green.back ? distance(me, green.back) : undefined,
    frontPoint: green.front,
    backPoint: green.back,
  };
}

/**
 * Where the line from `from` through `through` enters and leaves a polygon.
 * Uses edge samples within a narrow strip (2 m) of the line.
 */
export function edgesOnLine(
  from: LatLng,
  through: LatLng,
  poly: LatLng[],
  halfWidth = 2,
): { near: number; far: number; nearPoint: LatLng; farPoint: LatLng } | undefined {
  const samples = samplePolygon(poly, 1);
  let near = Infinity;
  let far = -Infinity;
  for (const s of samples) {
    const { along, cross } = alongCross(from, through, s);
    if (Math.abs(cross) <= halfWidth && along > 0) {
      near = Math.min(near, along);
      far = Math.max(far, along);
    }
  }
  if (!Number.isFinite(near) || far - near < 0.5) return undefined;
  const T = toLocal(from, through);
  const len = Math.hypot(T.x, T.y);
  const at = (d: number) => fromLocal(from, (T.x / len) * d, (T.y / len) * d);
  return { near, far, nearPoint: at(near), farPoint: at(far) };
}
