import { useEffect, useState } from 'preact/hooks';
import { db, uid } from '../../db/db';
import { resizeTeeHoles, saveTeeSet } from '../../db/courses';
import type { TeeHole, TeeSet } from '../../db/types';
import { fromMetres, toMetres, unitLabel } from '../../domain/units';
import { useSettings } from '../../services/settings';
import { PageHead, Seg, toast } from '../components/common';
import { useLive } from '../hooks';

const num = (s: string): number | undefined => {
  const n = parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
};

/** Stroke index must use each number once: list what is wrong. */
export function strokeIndexProblems(holes: TeeHole[]): string | undefined {
  const sis = holes.map((h) => h.strokeIndex).filter((x): x is number => x != null);
  if (sis.length === 0) return undefined;
  const dup = sis.filter((x, i) => sis.indexOf(x) !== i);
  if (dup.length) return `Stroke index ${[...new Set(dup)].join(', ')} is used twice`;
  const bad = sis.filter((x) => x < 1 || x > holes.length);
  if (bad.length) return `Stroke index must be 1 to ${holes.length}`;
  if (sis.length < holes.length) return `${holes.length - sis.length} holes have no stroke index yet`;
  return undefined;
}

export function Scorecard({ id }: { id: string }) {
  const settings = useSettings();
  const u = settings.units;
  const course = useLive(() => db.courses.get(id), [id]);
  const sets = useLive(() => db.teeSets.where('courseId').equals(id).toArray(), [id]);
  const [sel, setSel] = useState<string>();
  const [t, setT] = useState<TeeSet>();

  useEffect(() => {
    if (!sets || sets.length === 0) return;
    const pick = sets.find((s) => s.id === sel) ?? sets.find((s) => s.id === course?.defaultTeeSetId) ?? sets[0];
    if (pick.id !== t?.id) setT({ ...pick, holes: resizeTeeHoles(pick.holes, course?.holeCount ?? pick.holes.length) });
  }, [sets, sel, course?.holeCount]);

  if (!course || !t) return <div class="page" />;

  const update = (patch: Partial<TeeSet>) => {
    const next = { ...t, ...patch };
    setT(next);
    saveTeeSet(next);
  };
  const setHole = (n: number, patch: Partial<TeeHole>) => update({ holes: t.holes.map((h) => (h.number === n ? { ...h, ...patch } : h)) });

  async function addSet() {
    const copy: TeeSet = { ...t!, id: uid(), name: 'New tees', colour: undefined, courseRating: undefined, slopeRating: undefined, frontRating: undefined, frontSlope: undefined, backRating: undefined, backSlope: undefined, holes: t!.holes.map((h) => ({ number: h.number, par: h.par, strokeIndex: h.strokeIndex })) };
    await saveTeeSet(copy);
    setSel(copy.id);
    toast('Copied par and stroke index. Add the lengths and ratings for these tees.');
  }

  async function removeSet() {
    if (!sets || sets.length < 2) return toast('A course needs at least one set of tees');
    if (!confirm(`Delete the ${t!.name} tees?`)) return;
    await db.teeSets.delete(t!.id);
    const rest = sets.filter((s) => s.id !== t!.id);
    if (course!.defaultTeeSetId === t!.id) await db.courses.update(id, { defaultTeeSetId: rest[0].id });
    setSel(rest[0].id);
    setT(undefined);
  }

  const totals = (from: number, to: number) => {
    const hs = t.holes.filter((h) => h.number >= from && h.number <= to);
    const len = hs.reduce((s, h) => s + (h.lengthM ?? 0), 0);
    return { par: hs.reduce((s, h) => s + h.par, 0), len: len ? Math.round(fromMetres(len, u)) : '' };
  };
  const nine = t.holes.length >= 18;
  const siProblem = strokeIndexProblems(t.holes);
  const slopeBad = [t.slopeRating, t.frontSlope, t.backSlope].some((s) => s != null && (s < 55 || s > 155));

  const field = (label: string, value: number | undefined, onSet: (v?: number) => void, ph = '') => (
    <label class="field">
      <span>{label}</span>
      <input inputMode="decimal" value={value ?? ''} placeholder={ph} onChange={(e) => onSet(num(e.currentTarget.value))} />
    </label>
  );

  return (
    <div class="page">
      <PageHead title="Scorecard" backTo />
      <p class="muted">Copy these from the club's scorecard or the Golf NZ app. Saved as you type.</p>

      <div class="chips" style="margin-bottom:12px">
        {(sets ?? []).map((s) => (
          <button class="chip" aria-pressed={s.id === t.id} onClick={() => (setSel(s.id), setT(undefined))}>
            {s.name}
            {s.id === course.defaultTeeSetId ? ' (mine)' : ''}
          </button>
        ))}
        <button class="chip" onClick={addSet}>
          + Add tees
        </button>
      </div>

      <div class="card">
        <label class="field">
          <span>Tee name</span>
          <input value={t.name} onChange={(e) => update({ name: e.currentTarget.value || 'Tees' })} />
        </label>
        <div class="stack" style="margin-bottom:14px">
          <Seg label="Rated for" value={t.gender} options={[['M', 'Men'], ['F', 'Women'], ['X', 'Both']]} onChange={(g) => update({ gender: g })} />
        </div>
        <div class="grid2">
          {field('Course Rating', t.courseRating, (v) => update({ courseRating: v }), 'e.g. 70.4')}
          {field('Slope Rating', t.slopeRating, (v) => update({ slopeRating: v }), 'e.g. 124')}
        </div>
        {nine && (
          <details>
            <summary style="min-height:44px;font-weight:700">9-hole ratings (for 9-hole rounds)</summary>
            <div class="grid2" style="margin-top:10px">
              {field('Front 9 rating', t.frontRating, (v) => update({ frontRating: v }), 'e.g. 35.1')}
              {field('Front 9 slope', t.frontSlope, (v) => update({ frontSlope: v }))}
              {field('Back 9 rating', t.backRating, (v) => update({ backRating: v }))}
              {field('Back 9 slope', t.backSlope, (v) => update({ backSlope: v }))}
            </div>
          </details>
        )}
        {slopeBad && <p class="hint warn">Slope Rating is always between 55 and 155. Check the number.</p>}
        {course.defaultTeeSetId !== t.id && (
          <button class="block" onClick={() => db.courses.update(id, { defaultTeeSetId: t.id })}>
            These are the tees I play
          </button>
        )}
      </div>

      {siProblem && <p class="hint warn">{siProblem}.</p>}
      <table class="card-table">
        <thead>
          <tr>
            <th>Hole</th>
            <th>Par</th>
            <th>SI</th>
            <th>Length ({unitLabel(u)})</th>
          </tr>
        </thead>
        <tbody>
          {t.holes.map((h) => (
            <>
              <tr>
                <td>{h.number}</td>
                <td>
                  <select value={h.par} onChange={(e) => setHole(h.number, { par: Number(e.currentTarget.value) })} aria-label={`Par hole ${h.number}`}>
                    {[3, 4, 5, 6].map((p) => (
                      <option value={p}>{p}</option>
                    ))}
                  </select>
                </td>
                <td>
                  <input inputMode="numeric" value={h.strokeIndex ?? ''} aria-label={`Stroke index hole ${h.number}`} onChange={(e) => setHole(h.number, { strokeIndex: num(e.currentTarget.value) })} />
                </td>
                <td>
                  <input
                    inputMode="numeric"
                    value={h.lengthM != null ? Math.round(fromMetres(h.lengthM, u)) : ''}
                    aria-label={`Length hole ${h.number}`}
                    onChange={(e) => {
                      const v = num(e.currentTarget.value);
                      setHole(h.number, { lengthM: v == null ? undefined : toMetres(v, u) });
                    }}
                  />
                </td>
              </tr>
              {nine && h.number === 9 && (
                <tr class="total">
                  <td>Out</td>
                  <td>{totals(1, 9).par}</td>
                  <td />
                  <td>{totals(1, 9).len}</td>
                </tr>
              )}
            </>
          ))}
          {nine && (
            <tr class="total">
              <td>In</td>
              <td>{totals(10, 18).par}</td>
              <td />
              <td>{totals(10, 18).len}</td>
            </tr>
          )}
          <tr class="total">
            <td>Total</td>
            <td>{totals(1, 99).par}</td>
            <td />
            <td>{totals(1, 99).len}</td>
          </tr>
        </tbody>
      </table>

      <div class="section">
        <button class="danger block" onClick={removeSet}>
          Delete these tees
        </button>
      </div>
    </div>
  );
}
