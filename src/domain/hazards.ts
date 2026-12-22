import type { Feature, LatLng } from '../db/types';
import { alongCross, distance, distanceToPolyline, samplePolygon } from './geo';

export interface HazardInfo {
  feature: Feature;
  /** Metres to the nearest edge (to reach it). */
  reach: number;
  /** Metres to the far edge (to carry it). Undefined for a single mapped spot. */
  carry?: number;
  side: 'L' | 'R' | 'C';
}

const HAZARD_KINDS = new Set(['bunker', 'water', 'ob', 'trees', 'other']);

/**
 * Hazards between the player and the green that matter for the next shot.
 *
 * A hazard counts if part of it lies within `corridor` metres of the route
 * still to play (the player's position, the rest of the hole's centre line,
 * then the green) and it is not beyond the green. Hazards for which
 * `always(f)` is true (ones you tapped in for this hole) count wherever they are.
 */
export function hazardsAhead(
  me: LatLng,
  green: LatLng,
  features: Feature[],
  holeLine: LatLng[] = [],
  corridor = 40,
  always: (f: Feature) => boolean = () => false,
): HazardInfo[] {
  const toGreen = distance(me, green);
  // The route still to play: skip hole-line points that are behind us.
  const rest = holeLine.filter((p) => distance(p, green) < toGreen - 5 && distance(p, green) > 5);
  const route = [me, ...rest, green];
  const out: HazardInfo[] = [];

  for (const f of features) {
    if (!HAZARD_KINDS.has(f.kind) || f.points.length === 0) continue;
    const pts = f.points.length >= 3 ? samplePolygon(f.points, 2) : f.points;
    const near = always(f) ? pts : pts.filter((p) => distanceToPolyline(p, route) <= corridor);
    if (near.length === 0) continue;
    const dists = near.map((p) => distance(me, p));
    const reach = Math.min(...dists);
    if (reach > toGreen + 15) continue; // behind the green
    if (always(f) && near.every((p) => alongCross(me, green, p).along < 0)) continue; // behind me
    const carry = f.points.length >= 3 ? Math.max(...dists) : undefined;
    const avgCross = near.reduce((s, p) => s + alongCross(me, green, p).cross, 0) / near.length;
    const side = Math.abs(avgCross) < 8 ? 'C' : avgCross > 0 ? 'R' : 'L';
    out.push({ feature: f, reach, carry, side });
  }
  return out.sort((a, b) => a.reach - b.reach);
}

export const kindLabel: Record<string, string> = {
  bunker: 'Bunker',
  water: 'Water',
  ob: 'Out of bounds',
  trees: 'Trees',
  other: 'Hazard',
  fairway: 'Fairway',
  green: 'Green',
  tee: 'Tee',
};
