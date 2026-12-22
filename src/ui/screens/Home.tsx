import { useState } from 'preact/hooks';
import { db } from '../../db/db';
import type { Course } from '../../db/types';
import { TabBar, Seg, Modal } from '../components/common';
import { go, useLive } from '../hooks';
import { SESSION_KEY } from './Play';

/** A round opened in the last 6 hours, to jump straight back into. */
function recentSession(): { hash: string; courseId: string } | undefined {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null');
    return s && Date.now() - s.at < 6 * 3600 * 1000 ? s : undefined;
  } catch {
    return undefined;
  }
}

export function Home() {
  const courses = useLive(() => db.courses.orderBy('updatedAt').reverse().toArray());
  const [start, setStart] = useState<Course>();
  const session = recentSession();
  const sessionCourse = courses?.find((c) => c.id === session?.courseId);

  return (
    <div class="page">
      <h1>NZ Golf</h1>
      {session && sessionCourse && (
        <button class="primary block" style="min-height:72px;font-size:20px;margin-bottom:18px" onClick={() => (location.hash = session.hash)}>
          Continue at {sessionCourse.name}
        </button>
      )}
      {courses && courses.length === 0 && (
        <div class="card stack">
          <h2>Pick your course</h2>
          <p>Find any New Zealand course, check its holes on the satellite map, then play.</p>
          <button class="primary block" onClick={() => go('courses')}>
            Find a course
          </button>
        </div>
      )}
      {courses && courses.length > 0 && (
        <div class="section">
          <h2>Play a course</h2>
          <ul class="list">
            {courses.map((c) => (
              <li>
                <button onClick={() => setStart(c)}>
                  <span>
                    {c.name}
                    <span class="sub">{c.holeCount} holes</span>
                  </span>
                  <span class="end">Play</span>
                </button>
              </li>
            ))}
          </ul>
          <button class="block" style="margin-top:14px" onClick={() => go('courses')}>
            Find another course
          </button>
        </div>
      )}
      {start && <StartSheet course={start} onClose={() => setStart(undefined)} />}
      <TabBar active="home" />
    </div>
  );
}

export function StartSheet({ course, onClose }: { course: Course; onClose: () => void }) {
  const [holes, setHoles] = useState(course.holeCount >= 18 ? 18 : 9);
  const [startHole, setStartHole] = useState(1);
  const canBack = course.holeCount >= 18;
  return (
    <Modal onClose={onClose}>
      <h2>{course.name}</h2>
      <div class="stack">
        <span class="muted">Holes</span>
        <Seg label="Holes" value={holes} options={[[18, '18 holes'], [9, '9 holes']]} onChange={setHoles} />
        <span class="muted">Start on</span>
        <Seg label="Start hole" value={startHole} options={canBack ? [[1, 'Hole 1'], [10, 'Hole 10']] : [[1, 'Hole 1']]} onChange={setStartHole} />
        <button class="primary block" onClick={() => go('play', course.id, startHole, holes)}>
          Start
        </button>
        <button class="block" onClick={() => go('course', course.id)}>
          Course setup
        </button>
      </div>
    </Modal>
  );
}
