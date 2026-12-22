import { useState } from 'preact/hooks';
import { db } from '../../db/db';
import { addManualCourse, deleteCourse, importOsm, setHoleCount } from '../../db/courses';
import type { HoleGeometry, LatLng } from '../../db/types';
import { boundsOf } from '../../domain/geo';
import { getSettings } from '../../services/settings';
import { imageryFor, saveTilesOffline, tileUrls } from '../../services/tiles';
import { PageHead, Seg, errorText, toast } from '../components/common';
import { MapView } from '../map/MapView';
import { go, useLive } from '../hooks';
import { StartSheet } from './Home';

const NZ: LatLng = { lat: -41.0, lon: 174.0 };

export function NewCourse() {
  const [name, setName] = useState('');
  const [holes, setHoles] = useState(18);
  const [centre, setCentre] = useState<LatLng>(NZ);
  const [view, setView] = useState({ key: 'nz', points: [NZ], zoom: 5 });

  const locate = () =>
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const here = { lat: p.coords.latitude, lon: p.coords.longitude };
        setView({ key: `me${Date.now()}`, points: [here], zoom: 16 });
      },
      () => toast('Location is off for this site'),
      { enableHighAccuracy: true, timeout: 15000 },
    );

  async function save() {
    if (!name.trim()) return toast('Give the course a name');
    const c = await addManualCourse(name.trim(), centre, holes);
    go('course', c.id);
  }

  return (
    <div class="page">
      <PageHead title="Add a course" backTo />
      <label class="field">
        <span>Course name</span>
        <input value={name} onInput={(e) => setName(e.currentTarget.value)} placeholder="e.g. Hokowhitu Golf Club" />
      </label>
      <div class="stack">
        <Seg label="Holes" value={holes} options={[[18, '18 holes'], [9, '9 holes'], [27, '27 holes']]} onChange={setHoles} />
        <p class="muted">Move the map so the cross is over the middle of the course.</p>
      </div>
      <div style="position:relative;height:46vh;border-radius:14px;overflow:hidden;margin:8px 0 12px">
        <MapView shapes={[]} view={view} onMove={setCentre} />
        <div class="crosshair" aria-hidden="true" />
      </div>
      <div class="row">
        <button class="grow" onClick={locate}>
          I'm at the course
        </button>
        <button class="primary grow" onClick={save}>
          Save course
        </button>
      </div>
    </div>
  );
}

const done = (h?: HoleGeometry) => (h?.tee ? 1 : 0) + (h?.green ? 1 : 0);

export function CourseDetail({ id }: { id: string }) {
  const course = useLive(() => db.courses.get(id).then((c) => c ?? null), [id]);
  const holes = useLive(() => db.holes.where('courseId').equals(id).toArray(), [id]);
  const features = useLive(() => db.features.where('courseId').equals(id).toArray(), [id]);
  const [busy, setBusy] = useState<string>();
  const [progress, setProgress] = useState<[number, number]>();
  const [start, setStart] = useState(false);

  if (course === undefined) return <div class="page" />;
  if (course === null) return <div class="page">Course not found.</div>;

  const byNum = new Map((holes ?? []).map((h) => [h.number, h]));
  const nums = Array.from({ length: course.holeCount }, (_, i) => i + 1);
  const ready = nums.filter((n) => done(byNum.get(n)) === 2).length;
  const count = (k: string) => (features ?? []).filter((f) => f.kind === k).length;

  async function reimport() {
    setBusy('Downloading from OpenStreetMap…');
    try {
      const r = await importOsm(id);
      toast(`${r.holes} holes and ${r.features} features downloaded. Your own mapping was kept.`);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(undefined);
    }
  }

  function areaPoints(): LatLng[] {
    const pts: LatLng[] = [];
    for (const h of holes ?? []) {
      if (h.tee) pts.push(h.tee);
      if (h.green) pts.push(h.green.centre);
      h.line?.forEach((p) => pts.push(p));
    }
    if (course!.bounds) pts.push({ lat: course!.bounds.s, lon: course!.bounds.w }, { lat: course!.bounds.n, lon: course!.bounds.e });
    return pts;
  }

  async function saveOffline() {
    const pts = areaPoints();
    if (pts.length < 2) return toast('Map a few holes first, so I know the area to save');
    const pad = 0.0012;
    const b = boundsOf(pts);
    const urls = tileUrls({ s: b.s - pad, w: b.w - pad, n: b.n + pad, e: b.e + pad }, imageryFor(getSettings()));
    setBusy(`Saving ${urls.length} map tiles (about ${Math.round((urls.length * 25) / 1024)} MB). Keep this screen open.`);
    setProgress([0, urls.length]);
    try {
      const r = await saveTilesOffline(urls, (d, t) => setProgress([d, t]));
      await db.courses.update(id, { tilesSavedAt: Date.now() });
      toast(r.failed ? `Saved ${r.saved} tiles, ${r.failed} failed. Try again with better signal.` : 'Map saved: it will work without signal');
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(undefined);
      setProgress(undefined);
    }
  }

  async function remove() {
    if (!confirm(`Delete ${course!.name} and everything you mapped for it?`)) return;
    await deleteCourse(id);
    go('courses');
  }

  return (
    <div class="page">
      <PageHead title={course.name} backTo />
      <button class="primary block" onClick={() => setStart(true)} style="font-size:20px;min-height:64px">
        Play this course
      </button>

      <div class="section">
        <h2>Holes mapped: {ready} of {course.holeCount}</h2>
        <p class="muted">A hole needs its tee and green centre for distances. Tap a hole to map or fix it.</p>
        <div class="hole-grid">
          {nums.map((n) => {
            const d = done(byNum.get(n));
            return (
              <button class={`hole-cell s${d}`} onClick={() => go('course', id, 'map', n)} aria-label={`Hole ${n}: ${d === 2 ? 'mapped' : d === 1 ? 'half mapped' : 'not mapped'}`}>
                {n}
              </button>
            );
          })}
        </div>
        <p class="muted" style="margin-top:8px">
          Solid = tee and green set · outline = one of them · faded = not mapped. Bunkers {count('bunker')}, water {count('water')}.
        </p>
        <button class="block" onClick={() => go('course', id, 'map', nums.find((n) => done(byNum.get(n)) < 2) ?? 1)}>
          Map this course
        </button>
      </div>

      <div class="section stack">
        <button class="block" onClick={() => go('course', id, 'card')}>
          Scorecard, ratings and slope
        </button>
        <span class="muted">Holes on this course</span>
        <Seg label="Holes on this course" value={course.holeCount} options={[[9, '9'], [18, '18'], [27, '27']]} onChange={(n) => setHoleCount(id, n)} />
      </div>

      <div class="section card stack">
        <h3>Use without signal</h3>
        <p>
          Courses, holes and distances always work offline. The satellite picture needs saving first.
          {course.tilesSavedAt ? ` Saved ${new Date(course.tilesSavedAt).toLocaleDateString('en-NZ')}.` : ''}
        </p>
        {progress && (
          <div class="progress" aria-label="Saving map">
            <i style={{ width: `${(progress[0] / progress[1]) * 100}%` }} />
          </div>
        )}
        {busy && <p class="hint">{busy}</p>}
        <button class="block" onClick={saveOffline} disabled={!!busy}>
          Save map for offline use
        </button>
        {course.bounds && (
          <button class="block" onClick={reimport} disabled={!!busy}>
            {course.osmImportedAt ? 'Update from OpenStreetMap' : 'Download from OpenStreetMap'}
          </button>
        )}
      </div>

      <button class="danger block" onClick={remove}>
        Delete course
      </button>
      {start && <StartSheet course={course} onClose={() => setStart(false)} />}
    </div>
  );
}
