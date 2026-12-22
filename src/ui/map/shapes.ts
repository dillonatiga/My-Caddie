import type { Feature, HoleGeometry } from '../../db/types';
import type { Shape } from './MapView';

export const KIND_COLOUR: Record<string, string> = {
  bunker: '#f5dc8c',
  water: '#38a3ff',
  fairway: '#8be08b',
  green: '#46f08a',
  tee: '#ffffff',
  ob: '#ffffff',
  trees: '#1f8a3a',
  other: '#ff7a59',
};

/** Course features drawn on the satellite picture. */
export function featureShapes(features: Feature[], opts: { selectedId?: string; onTapManual?: (f: Feature) => void } = {}): Shape[] {
  const out: Shape[] = [];
  const order = ['fairway', 'water', 'green', 'tee', 'bunker', 'ob', 'trees', 'other'];
  const sorted = [...features].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  for (const f of sorted) {
    const color = KIND_COLOUR[f.kind] ?? '#fff';
    if (f.points.length >= 3) {
      out.push({ t: 'poly', pts: f.points, color, fill: f.kind === 'fairway' ? 0.08 : 0.25, weight: f.kind === 'fairway' ? 1 : 2, dash: f.kind === 'ob' ? '6 6' : undefined });
    } else if (f.points.length === 1) {
      const sel = f.id === opts.selectedId;
      out.push({
        t: 'dot',
        at: f.points[0],
        color,
        r: sel ? 12 : 9,
        stroke: sel ? '#ffd400' : '#000',
        onTap: opts.onTapManual && f.source === 'manual' ? () => opts.onTapManual!(f) : undefined,
      });
    }
  }
  return out;
}

/** Tee, line and green for one hole. */
export function holeShapes(h: HoleGeometry | undefined, highlight: boolean): Shape[] {
  if (!h) return [];
  const out: Shape[] = [];
  if (h.line && h.line.length >= 2) out.push({ t: 'line', pts: h.line, color: '#ffffff', weight: highlight ? 2 : 1, dash: '4 6' });
  else if (h.tee && h.green) out.push({ t: 'line', pts: [h.tee, h.green.centre], color: '#ffffff', weight: highlight ? 2 : 1, dash: '4 6' });
  if (h.tee) out.push({ t: 'dot', at: h.tee, color: '#ffffff', stroke: '#000', r: highlight ? 9 : 5 });
  if (h.green) {
    out.push({ t: 'dot', at: h.green.centre, color: '#e0262b', stroke: '#fff', r: highlight ? 9 : 5 });
    if (highlight && h.green.front) out.push({ t: 'dot', at: h.green.front, color: '#46f08a', stroke: '#000', r: 6 });
    if (highlight && h.green.back) out.push({ t: 'dot', at: h.green.back, color: '#0d6b33', stroke: '#fff', r: 6 });
    if (!highlight) out.push({ t: 'label', at: h.green.centre, html: String(h.number), cls: 'small hole' });
  }
  return out;
}
