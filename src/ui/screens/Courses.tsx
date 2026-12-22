import { useMemo, useState } from 'preact/hooks';
import { db } from '../../db/db';
import { addCourseFromIndex, importOsm, refreshCourseIndex } from '../../db/courses';
import type { CourseIndexEntry, LatLng } from '../../db/types';
import { distance } from '../../domain/geo';
import { unitLabel } from '../../domain/units';
import { useSettings } from '../../services/settings';
import { TabBar, errorText, toast } from '../components/common';
import { go, useLive } from '../hooks';

/** "Ōmārama" matches "omarama". */
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function Courses() {
  const settings = useSettings();
  const mine = useLive(() => db.courses.orderBy('name').toArray());
  const index = useLive(() => db.courseIndex.toArray());
  const indexAt = useLive(() => db.kv.get('courseIndexAt'));
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string>();
  const [near, setNear] = useState<LatLng>();

  const results = useMemo(() => {
    if (!index) return [];
    const words = norm(q).split(/\s+/).filter(Boolean);
    let list = index.filter((c) => words.every((w) => norm(`${c.name} ${c.city ?? ''}`).includes(w)));
    if (near) list = [...list].sort((a, b) => distance(near, a) - distance(near, b));
    return list.slice(0, 60);
  }, [index, q, near]);

  async function download() {
    setBusy('Downloading the list of NZ courses…');
    try {
      const n = await refreshCourseIndex();
      toast(`${n} courses found`);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(undefined);
    }
  }

  function nearMe() {
    setBusy('Finding where you are…');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setNear({ lat: p.coords.latitude, lon: p.coords.longitude });
        setBusy(undefined);
      },
      () => {
        toast('Location is off for this site. See Settings → Location help.');
        setBusy(undefined);
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 },
    );
  }

  async function pick(c: CourseIndexEntry) {
    setBusy(`Adding ${c.name}…`);
    const course = await addCourseFromIndex(c);
    if (!course.osmImportedAt) {
      setBusy(`Downloading holes and hazards for ${c.name}…`);
      try {
        const r = await importOsm(course.id);
        toast(r.holes ? `${r.holes} holes found on OpenStreetMap` : 'No holes on OpenStreetMap yet: you can map them yourself');
      } catch (e) {
        toast(`Saved the course, but the map download failed: ${errorText(e)}`);
      }
    }
    setBusy(undefined);
    go('course', course.id);
  }

  const mineIds = new Set((mine ?? []).map((c) => c.osmId));

  return (
    <div class="page">
      <h1>Courses</h1>

      {mine && mine.length > 0 && (
        <div class="section">
          <h2>My courses</h2>
          <ul class="list">
            {mine.map((c) => (
              <li>
                <button onClick={() => go('course', c.id)}>
                  <span>
                    {c.name}
                    <span class="sub">{c.osmImportedAt ? 'From OpenStreetMap' : 'Mapped by you'}</span>
                  </span>
                  <span class="end">Open</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div class="section">
        <h2>Find a NZ course</h2>
        {busy && <p class="hint">{busy}</p>}
        {index && index.length === 0 && !busy && (
          <div class="card stack">
            <p>First, download the list of every golf course in New Zealand from OpenStreetMap (about 400 courses). This is saved on your phone.</p>
            <button class="primary block" onClick={download}>
              Download course list
            </button>
          </div>
        )}
        {index && index.length > 0 && (
          <>
            <div class="row" style="margin-bottom:10px">
              <input class="grow" type="search" placeholder="Course or town name" value={q} onInput={(e) => setQ(e.currentTarget.value)} aria-label="Search courses" />
              <button onClick={nearMe} aria-pressed={!!near}>
                Near me
              </button>
            </div>
            <ul class="list">
              {results.map((c) => (
                <li>
                  <button onClick={() => pick(c)} disabled={!!busy}>
                    <span>
                      {c.name}
                      {c.city && <span class="sub">{c.city}</span>}
                    </span>
                    <span class="end">
                      {near ? `${(distance(near, c) / 1000).toFixed(1)} km` : mineIds.has(c.osmId) ? 'Saved' : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {results.length === 0 && <p class="muted">No course matches “{q}”.</p>}
            <p class="muted" style="margin-top:12px">
              List from OpenStreetMap{indexAt?.value ? `, downloaded ${new Date(indexAt.value as number).toLocaleDateString('en-NZ')}` : ''}.{' '}
              <a href="#" onClick={(e) => (e.preventDefault(), download())}>
                Refresh
              </a>
            </p>
          </>
        )}
      </div>

      <div class="section card stack">
        <h3>Course not listed?</h3>
        <p>Add it yourself, then tap in each tee and green on the satellite map.</p>
        <button class="block" onClick={() => go('new-course')}>
          Add a course by hand
        </button>
      </div>
      <p class="muted">Distances are in {unitLabel(settings.units)}.</p>
      <TabBar active="courses" />
    </div>
  );
}
