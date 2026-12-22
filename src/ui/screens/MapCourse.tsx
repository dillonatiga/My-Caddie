import { useMemo, useState } from 'preact/hooks';
import { db } from '../../db/db';
import { addFeature, deleteFeature, saveHole } from '../../db/courses';
import type { Feature, FeatureKind, HoleGeometry, LatLng } from '../../db/types';
import { bearing } from '../../domain/geo';
import { kindLabel } from '../../domain/hazards';
import { IconBack, IconLeft, IconLocate, IconRight } from '../icons';
import { go, useLive } from '../hooks';
import { MapView, type Shape } from '../map/MapView';
import { featureShapes, holeShapes } from '../map/shapes';
import { toast } from '../components/common';

type Tool = 'tee' | 'green' | 'front' | 'back' | 'bunker' | 'water' | 'ob' | 'trees' | 'other' | 'look';

const TOOLS: [Tool, string][] = [
  ['tee', 'Tee'],
  ['green', 'Green centre'],
  ['front', 'Front'],
  ['back', 'Back'],
  ['bunker', 'Bunker'],
  ['water', 'Water'],
  ['trees', 'Trees'],
  ['ob', 'Out of bounds'],
  ['other', 'Other hazard'],
  ['look', 'Just look'],
];

const HINT: Record<Tool, string> = {
  tee: 'Tap where you tee off (the middle of the tee you normally use).',
  green: 'Tap the middle of the green.',
  front: 'Optional: tap the front edge of the green, on the line you approach from.',
  back: 'Optional: tap the back edge of the green.',
  bunker: 'Tap each bunker you might reach. Tap one again to select it.',
  water: 'Tap the front of any water, creek or pond in play.',
  trees: 'Tap trees that block a shot.',
  ob: 'Tap where out of bounds comes into play.',
  other: 'Tap anything else to know the distance to.',
  look: 'Move and zoom the map. Nothing is changed.',
};

export function MapCourse({ id, hole }: { id: string; hole: number }) {
  const course = useLive(() => db.courses.get(id), [id]);
  const holes = useLive(() => db.holes.where('courseId').equals(id).toArray(), [id]);
  const features = useLive(() => db.features.where('courseId').equals(id).toArray(), [id]);
  const tee = useLive(async () => {
    const c = await db.courses.get(id);
    return c?.defaultTeeSetId ? db.teeSets.get(c.defaultTeeSetId) : undefined;
  }, [id]);
  const [tool, setTool] = useState<Tool>('tee');
  const [selected, setSelected] = useState<Feature>();
  const [locating, setLocating] = useState(false);

  const h = holes?.find((x) => x.number === hole);
  const prev = holes?.find((x) => x.number === hole - 1);
  const count = course?.holeCount ?? 18;
  const par = tee?.holes.find((x) => x.number === hole)?.par;

  // First tool to show when arriving at a hole: whatever is still missing.
  const [lastHole, setLastHole] = useState(-1);
  if (lastHole !== hole && holes) {
    setLastHole(hole);
    setTool(!h?.tee ? 'tee' : !h?.green ? 'green' : 'look');
    setSelected(undefined);
  }

  const view = useMemo(() => {
    if (!holes || !course) return { key: 'wait', points: [] as LatLng[] };
    const key = `${hole}`;
    if (h?.tee && h.green) return { key, points: [h.tee, h.green.centre], bearing: bearing(h.tee, h.green.centre) };
    const one = h?.tee ?? h?.green?.centre;
    if (one) return { key, points: [one], zoom: 18 };
    if (prev?.green) return { key, points: [prev.green.centre], zoom: 17.5 };
    return { key, points: [course.location], zoom: 16 };
  }, [hole, !!holes, !!course]);

  const shapes = useMemo<Shape[]>(() => {
    const s: Shape[] = featureShapes(features ?? [], { selectedId: selected?.id, onTapManual: (f) => setSelected(f) });
    for (const o of holes ?? []) if (o.number !== hole) s.push(...holeShapes(o, false));
    s.push(...holeShapes(h, true));
    return s;
  }, [features, holes, hole, selected?.id]);

  async function place(p: LatLng) {
    setSelected(undefined);
    const patch = (x: Partial<HoleGeometry>) => saveHole(id, hole, x);
    switch (tool) {
      case 'look':
        return;
      case 'tee':
        await patch({ tee: p });
        if (!h?.green) setTool('green');
        return;
      case 'green':
        await patch({ green: { ...h?.green, centre: p } });
        toast(`Hole ${hole} green set. Add hazards, or go to the next hole.`);
        setTool('bunker');
        return;
      case 'front':
      case 'back':
        if (!h?.green) return toast('Set the green centre first');
        await patch({ green: { ...h.green, [tool]: p } });
        return;
      default:
        await addFeature({ courseId: id, holeNumber: hole, kind: tool as FeatureKind, points: [p] });
    }
  }

  function hereNow() {
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        if (pos.coords.accuracy > 15) toast(`GPS is only accurate to ${Math.round(pos.coords.accuracy)} m right now: check it on the map`);
        place({ lat: pos.coords.latitude, lon: pos.coords.longitude });
      },
      () => {
        setLocating(false);
        toast('Could not get your location');
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  }

  async function clearPoint() {
    if (tool === 'tee') await saveHole(id, hole, { tee: undefined });
    else if (tool === 'green') await saveHole(id, hole, { green: undefined });
    else if ((tool === 'front' || tool === 'back') && h?.green) await saveHole(id, hole, { green: { ...h.green, [tool]: undefined } });
  }
  const canClear =
    (tool === 'tee' && h?.tee) || (tool === 'green' && h?.green) || (tool === 'front' && h?.green?.front) || (tool === 'back' && h?.green?.back);

  return (
    <div class="screen">
      <div class="topbar">
        <button class="icon-btn ghost" aria-label="Done" onClick={() => go('course', id)}>
          <IconBack />
        </button>
        <button class="icon-btn" aria-label="Previous hole" disabled={hole <= 1} onClick={() => go('course', id, 'map', hole - 1)}>
          <IconLeft />
        </button>
        <div class="title">
          <b>Hole {hole}</b>
          <span>
            {par ? `Par ${par} · ` : ''}Mapping {course?.name ?? ''}
          </span>
        </div>
        <button class="icon-btn" aria-label="Next hole" disabled={hole >= count} onClick={() => go('course', id, 'map', hole + 1)}>
          <IconRight />
        </button>
      </div>

      <div class="map-wrap fill">
        <MapView shapes={shapes} view={view} onTap={place} />
        <div class="map-tools">
          <button class="icon-btn" aria-label="Use my GPS position for this" onClick={hereNow} disabled={tool === 'look' || locating}>
            <IconLocate />
          </button>
        </div>
        <div class="map-hint">{locating ? 'Getting your position…' : HINT[tool]}</div>
      </div>

      <div class="tool-bar stack">
        <div class="chips" role="toolbar" aria-label="What to place">
          {TOOLS.map(([t, label]) => (
            <button class="chip" aria-pressed={tool === t} onClick={() => (setTool(t), setSelected(undefined))}>
              {label}
            </button>
          ))}
        </div>
        <div class="row">
          {selected ? (
            <button class="danger grow" onClick={() => (deleteFeature(selected.id), setSelected(undefined))}>
              Delete this {kindLabel[selected.kind]?.toLowerCase()}
            </button>
          ) : canClear ? (
            <button class="grow" onClick={clearPoint}>
              Remove {TOOLS.find((t) => t[0] === tool)![1].toLowerCase()}
            </button>
          ) : null}
          {hole < count ? (
            <button class="primary grow" onClick={() => go('course', id, 'map', hole + 1)}>
              Next hole
            </button>
          ) : (
            <button class="primary grow" onClick={() => go('course', id)}>
              Finished
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
