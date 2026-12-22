import { describe, expect, it } from 'vitest';
import { destination } from '../src/domain/geo';
import {
  detectHole,
  initialState,
  manualSelect,
  playingOrder,
  type DetectState,
  type HoleRef,
} from '../src/domain/holeDetection';
import type { LatLng } from '../src/db/types';

const O: LatLng = { lat: -43.53, lon: 172.63 }; // Christchurch-ish
const at = (northM: number, eastM: number): LatLng => destination(destination(O, 0, northM), 90, eastM);

/**
 * Three parallel 300 m holes running north/south, 60 m apart (typical tight
 * parkland layout), played 1 (north), 2 (south), 3 (north).
 */
const holes: HoleRef[] = [
  { number: 1, tee: at(0, 0), green: at(300, 0), line: [at(0, 0), at(300, 0)] },
  { number: 2, tee: at(320, 60), green: at(20, 60), line: [at(320, 60), at(20, 60)] },
  { number: 3, tee: at(0, 120), green: at(300, 120), line: [at(0, 120), at(300, 120)] },
];
const order = [1, 2, 3];

function walk(state: DetectState, points: LatLng[], acc = 5): DetectState {
  return points.reduce((s, p) => detectHole(s, p, acc, holes, order), state);
}
const repeat = (p: LatLng, n: number) => Array.from({ length: n }, () => p);

describe('playing order', () => {
  it('handles starting on 1 and 10, 9 and 18 holes', () => {
    expect(playingOrder(18, 1, 18)).toEqual([...Array(18)].map((_, i) => i + 1));
    expect(playingOrder(18, 10, 18)).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(playingOrder(18, 10, 9)).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18]);
    expect(playingOrder(9, 1, 18)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});

describe('hole detection', () => {
  it('stays on hole 1 while walking down its fairway', () => {
    const s = walk(initialState(1), [at(0, 0), at(100, 5), at(200, -10), at(290, 0)]);
    expect(s.current).toBe(1);
    expect(s.reachedGreen).toBe(true);
  });

  it('moves to hole 2 when I reach its tee (needs 2 fixes)', () => {
    let s = walk(initialState(1), [at(0, 0), at(290, 0)]);
    s = detectHole(s, at(320, 60), 5, holes, order);
    expect(s.current).toBe(1);
    s = detectHole(s, at(321, 61), 5, holes, order);
    expect(s.current).toBe(2);
  });

  it('a wild shot onto the next fairway does not change the hole', () => {
    // Ball sliced 45 m right onto hole 2's fairway; I walk there and hit from it.
    const s = walk(initialState(1), [at(0, 0), ...repeat(at(150, 45), 6)]);
    expect(s.current).toBe(1);
  });

  it('switches by corridor after the green, without a tee fix', () => {
    // Tee for hole 2 not visited (GPS gap); I appear on hole 2's fairway.
    const s = walk(initialState(1), [at(295, 0), ...repeat(at(200, 60), 3)]);
    expect(s.current).toBe(2);
  });

  it('does not jump to a hole already played on a single stray fix', () => {
    let s = walk(initialState(1), [at(295, 0), at(320, 60), at(320, 60)]);
    expect(s.current).toBe(2);
    // One noisy fix in hole 1's corridor while walking hole 2.
    s = walk(s, [at(250, 60), at(200, 2), at(150, 60)]);
    expect(s.current).toBe(2);
  });

  it('a 40 m GPS error near a tee does not count as standing on it', () => {
    const s = walk(initialState(1), repeat(at(0, 120 - 40), 3), 8);
    expect(s.current).toBe(1);
  });

  it('manual pick sticks until I stand on a different tee', () => {
    let s = manualSelect(initialState(1), 3);
    s = walk(s, repeat(at(150, 0), 5)); // walking hole 1's fairway
    expect(s.current).toBe(3);
    s = walk(s, repeat(at(0, 0), 2)); // on hole 1's tee
    expect(s.current).toBe(1);
    expect(s.manual).toBe(false);
  });

  it('keeps the current hole when far from everything (car park, clubhouse)', () => {
    const s = walk(initialState(2), repeat(at(-400, -300), 5));
    expect(s.current).toBe(2);
  });

  it('prefers the next hole when two tees are side by side', () => {
    const tight: HoleRef[] = [
      { number: 1, tee: at(0, 0), green: at(300, 0) },
      { number: 4, tee: at(0, 8), green: at(-300, 8) },
      { number: 2, tee: at(0, 12), green: at(300, 30) },
    ];
    let s: DetectState = { ...initialState(1), reachedGreen: true, current: 1 };
    s = [at(0, 10), at(0, 10)].reduce((st, p) => detectHole(st, p, 5, tight, [1, 2, 3, 4]), s);
    expect(s.current).toBe(1); // still on 1's tee (within 18 m)
    const far = [at(2, 14), at(2, 14)].reduce(
      (st, p) => detectHole(st, p, 5, tight, [1, 2, 3, 4]),
      { ...initialState(3), current: 3 } as DetectState,
    );
    expect(far.current).toBe(4);
  });
});
