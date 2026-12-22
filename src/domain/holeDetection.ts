import type { LatLng } from '../db/types';
import { distance, distanceToPolyline } from './geo';

export interface HoleRef {
  number: number;
  tee?: LatLng;
  green?: LatLng;
  line?: LatLng[];
}

export interface DetectState {
  current: number;
  /** True after the golfer picked the hole by hand: then only standing on another tee moves on. */
  manual: boolean;
  candidate?: number;
  candidateCount: number;
  /** Has the golfer been on/near the current hole's green yet? */
  reachedGreen: boolean;
}

export const DETECT = {
  teeRadius: 18, // metres: standing on a tee
  stayCorridor: 35, // metres: still playing the current hole
  switchCorridor: 28, // metres: clearly on another hole
  leaveCorridor: 80, // metres: before the green, you must be this far off the hole to leave it
  greenRadius: 30, // metres: around the current green
  teeFixes: 2, // consecutive fixes needed on a new tee
  corridorFixes: 3, // consecutive fixes needed inside another hole's corridor
};

/** Order holes are played in, e.g. 18 holes starting on 10 -> 10..18, 1..9. */
export function playingOrder(holeCount: number, startHole: number, holesToPlay: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < holesToPlay; i++) out.push(((startHole - 1 + i) % holeCount) + 1);
  return out;
}

export function initialState(startHole: number): DetectState {
  return { current: startHole, manual: false, candidateCount: 0, reachedGreen: false };
}

export function manualSelect(_state: DetectState, hole: number): DetectState {
  return { current: hole, manual: true, candidateCount: 0, reachedGreen: false };
}

function pathOf(h: HoleRef): LatLng[] {
  if (h.line && h.line.length >= 2) return h.line;
  return [h.tee, h.green].filter((p): p is LatLng => !!p);
}

/**
 * Works out which hole the golfer is on from one GPS fix.
 *
 * Signals, strongest first:
 *  1. Standing on a tee (within ~18 m) for 2 fixes: that hole. If several tees
 *     are close together, the next hole in playing order wins.
 *  2. Still near the current hole's centre line: stay put. Before its green is
 *     reached the margin is ~80 m, so a wild shot onto the next fairway does
 *     not change the hole; after the green it shrinks to ~35 m.
 *  3. Clearly inside another hole's corridor for 3 fixes: switch, preferring the
 *     next hole in order (strongly, once the current green was reached) and
 *     disliking holes already played.
 * After a manual pick only signal 1 applies, until the golfer reaches a new tee.
 */
export function detectHole(
  state: DetectState,
  me: LatLng,
  accuracy: number,
  holes: HoleRef[],
  order: number[],
): DetectState {
  const s = { ...state };
  const cur = holes.find((h) => h.number === s.current);
  if (cur?.green && distance(me, cur.green) <= DETECT.greenRadius) s.reachedGreen = true;

  const idx = order.indexOf(s.current);
  const next = idx >= 0 && idx < order.length - 1 ? order[idx + 1] : undefined;
  const played = new Set(idx >= 0 ? order.slice(0, idx) : []);

  // 1. On a tee?
  const teeR = Math.max(DETECT.teeRadius, Math.min(accuracy, 30));
  const onTees = holes
    .filter((h) => h.tee && distance(me, h.tee) <= teeR)
    .sort((a, b) => {
      const pa = a.number === next ? -1 : 0;
      const pb = b.number === next ? -1 : 0;
      return pa - pb || distance(me, a.tee!) - distance(me, b.tee!);
    });
  if (onTees.length > 0) {
    if (onTees.some((h) => h.number === s.current)) return reset(s);
    return countTowards(s, onTees[0].number, DETECT.teeFixes);
  }

  if (s.manual) return reset(s);

  // 2. Still on the current hole? Before reaching its green, a ball sprayed
  //    onto a neighbouring fairway is still this hole, so the margin is wider.
  if (cur) {
    const path = pathOf(cur);
    const d = path.length > 0 ? distanceToPolyline(me, path) : Infinity;
    if (d <= (s.reachedGreen ? DETECT.stayCorridor : DETECT.leaveCorridor)) return reset(s);
  }

  // 3. Inside another hole's corridor?
  let best: { n: number; score: number; d: number } | undefined;
  for (const h of holes) {
    if (h.number === s.current) continue;
    const path = pathOf(h);
    if (path.length === 0) continue;
    const d = distanceToPolyline(me, path);
    let score = d;
    if (h.number === next) score -= s.reachedGreen ? 25 : 10;
    if (played.has(h.number)) score += 30;
    if (!best || score < best.score) best = { n: h.number, score, d };
  }
  if (best && best.d <= DETECT.switchCorridor) return countTowards(s, best.n, DETECT.corridorFixes);
  return reset(s); // between holes or off the course: keep the current hole
}

function reset(s: DetectState): DetectState {
  return { ...s, candidate: undefined, candidateCount: 0 };
}

function countTowards(s: DetectState, hole: number, needed: number): DetectState {
  const count = s.candidate === hole ? s.candidateCount + 1 : 1;
  if (count >= needed) return { current: hole, manual: false, candidateCount: 0, reachedGreen: false };
  return { ...s, candidate: hole, candidateCount: count };
}
