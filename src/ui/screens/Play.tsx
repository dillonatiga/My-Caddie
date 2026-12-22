import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { db } from '../../db/db';
import type { HoleGeometry, LatLng } from '../../db/types';
import { bearing, destination, distance, distanceToPolyline } from '../../domain/geo';
import { greenDistances } from '../../domain/green';
import { hazardsAhead, kindLabel } from '../../domain/hazards';
import { detectHole, initialState, manualSelect, playingOrder, type DetectState, type HoleRef } from '../../domain/holeDetection';
import { fmtDist, unitLabel } from '../../domain/units';
import { gps, keepScreenOn, type Fix, type GpsError, type GpsMode } from '../../services/location';
import { useSettings } from '../../services/settings';
import { IconBack, IconLeft, IconLocate, IconPin, IconRight, IconX } from '../icons';
import { go, useLive } from '../hooks';
import { MapView, type Shape } from '../map/MapView';
import { featureShapes, holeShapes, KIND_COLOUR } from '../map/shapes';
import { Modal } from '../components/common';

export const SESSION_KEY = 'nz-golf:session';

const mid = (a: LatLng, b: LatLng): LatLng => ({ lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 });

export function Play({ courseId, startHole, holesToPlay }: { courseId: string; startHole: number; holesToPlay: number }) {
  const settings = useSettings();
  const u = settings.units;
  const course = useLive(() => db.courses.get(courseId), [courseId]);
  const holes = useLive(() => db.holes.where('courseId').equals(courseId).toArray(), [courseId]);
  const features = useLive(() => db.features.where('courseId').equals(courseId).toArray(), [courseId]);
  const teeSet = useLive(async () => {
    const c = await db.courses.get(courseId);
    return c?.defaultTeeSetId ? db.teeSets.get(c.defaultTeeSetId) : undefined;
  }, [courseId]);

  const order = useMemo(() => playingOrder(course?.holeCount ?? 18, startHole, holesToPlay), [course?.holeCount, startHole, holesToPlay]);
  const [det, setDet] = useState<DetectState>(() => initialState(startHole));
  const detRef = useRef(det);
  detRef.current = det;
  const [fix, setFix] = useState<Fix>();
  const [status, setStatus] = useState<{ mode: GpsMode; error?: GpsError }>({ mode: 'off' });
  const [target, setTarget] = useState<LatLng>();
  const [moveMe, setMoveMe] = useState(false);
  const [recentre, setRecentre] = useState(0);
  const [help, setHelp] = useState(false);

  const refs: HoleRef[] = useMemo(
    () => (holes ?? []).map((h) => ({ number: h.number, tee: h.tee, green: h.green?.centre, line: h.line })),
    [holes],
  );
  const refsRef = useRef(refs);
  refsRef.current = refs;

  // Remember the round so "Continue" on the home screen brings you back.
  useEffect(() => {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({ hash: location.hash, courseId, at: Date.now() }));
    } catch {
      /* ignore */
    }
  }, [courseId]);

  useEffect(() => (settings.keepAwake ? keepScreenOn() : undefined), [settings.keepAwake]);

  useEffect(() => {
    const offStatus = gps.onStatus(setStatus);
    const off = gps.subscribe((f) => {
      setFix(f);
      if (refsRef.current.length === 0) return;
      const next = detectHole(detRef.current, f, f.accuracy, refsRef.current, order);
      if (next.current !== detRef.current.current) setTarget(undefined);
      setDet(next);
      const g = refsRef.current.find((h) => h.number === next.current)?.green;
      gps.setTransit(next.reachedGreen && !!g && distance(f, g) > 35);
    });
    return () => {
      off();
      offStatus();
      gps.setTransit(false);
    };
  }, [order]);

  useEffect(() => {
    if (!settings.fakeGps) gps.stopSimulating();
  }, [settings.fakeGps]);

  const holeNo = det.current;
  const h: HoleGeometry | undefined = holes?.find((x) => x.number === holeNo);
  const card = teeSet?.holes.find((x) => x.number === holeNo);
  const idx = order.indexOf(holeNo);
  const green = h?.green;
  const me = fix ? { lat: fix.lat, lon: fix.lon } : undefined;

  const nearHole = !!(me && h && (h.line || h.tee) && distanceToPolyline(me, h.line ?? [h.tee!, green?.centre ?? h.tee!]) < 150);
  // On the hole, everything is measured from you. Anywhere else (car park, at home),
  // from the tee, so the numbers stay useful and fit on screen.
  const from = me && nearHole ? me : (h?.tee ?? (me && green && distance(me, green.centre) < 1000 ? me : undefined));
  const fromTee = !!from && from === h?.tee;
  const gd = from && green ? greenDistances(from, green) : undefined;
  const hazards = from && green ? hazardsAhead(from, green.centre, features ?? [], h?.line, 40, (f) => f.source === 'manual' && f.holeNumber === holeNo).slice(0, 3) : [];

  // Map view: whole hole from the tee; closer in as you near the green.
  const band = !gd || !nearHole ? 0 : gd.centre > 230 ? 0 : gd.centre > 110 ? 1 : 2;
  const view = useMemo(() => {
    if (!h || !green) return { key: `none:${holeNo}`, points: me ? [me] : course ? [course.location] : [], zoom: 17 };
    const key = `${holeNo}:${band}:${recentre}`;
    if (band === 0 || !me) {
      const pts = [h.tee ?? green.centre, green.centre];
      if (me && nearHole) pts.push(me);
      return { key, points: pts, bearing: h.tee ? bearing(h.tee, green.centre) : 0 };
    }
    const b = bearing(me, green.centre);
    return { key, points: [me, destination(green.centre, b, 25)], bearing: b };
  }, [holeNo, band, recentre, !!green, !!course]);

  const shapes = useMemo<Shape[]>(() => {
    const s: Shape[] = featureShapes(features ?? []);
    for (const o of holes ?? []) if (o.number !== holeNo) s.push(...holeShapes(o, false));
    s.push(...holeShapes(h, true));
    if (me && fix) {
      if (fix.accuracy > 6) s.push({ t: 'circle', at: me, radius: Math.min(fix.accuracy, 60), color: '#4aa8ff' });
      s.push({ t: 'dot', at: me, color: '#1a7cff', stroke: '#fff', r: 10 });
    }
    if (target && green) {
      const start = from;
      if (start) {
        s.push({ t: 'line', pts: [start, target, green.centre], color: '#ffd400', weight: 3 });
        s.push({ t: 'label', at: mid(start, target), html: fmtDist(distance(start, target), u), cls: 'target' });
      }
      s.push({ t: 'label', at: mid(target, green.centre), html: fmtDist(distance(target, green.centre), u), cls: 'target' });
      s.push({ t: 'dot', at: target, color: '#ffd400', stroke: '#000', r: 11 });
    }
    return s;
  }, [features, holes, holeNo, fix, target, u]);

  function tap(p: LatLng) {
    if (moveMe) {
      gps.simulate(p);
      setMoveMe(false);
      return;
    }
    setTarget(p);
  }

  function step(dir: 1 | -1) {
    const i = Math.max(0, Math.min(order.length - 1, idx + dir));
    setDet(manualSelect(det, order[i] ?? holeNo));
    setTarget(undefined);
  }

  // Swipe left / right on the distances panel to change hole.
  const touch = useRef<{ x: number; y: number }>(undefined);
  const onTouchStart = (e: TouchEvent) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY });
  const onTouchEnd = (e: TouchEvent) => {
    const t = touch.current;
    if (!t) return;
    const dx = e.changedTouches[0].clientX - t.x;
    const dy = e.changedTouches[0].clientY - t.y;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  };

  const gpsLabel = status.error
    ? status.error === 'denied'
      ? 'Location off: tap for help'
      : 'No GPS signal'
    : fix?.simulated
      ? 'Practice position'
      : fix
        ? `GPS ±${Math.round(fix.accuracy)} m${status.mode === 'saver' ? ' · saver' : status.mode === 'transit' ? ' · walking' : ''}`
        : 'Finding GPS…';

  const lengthM = card?.lengthM ?? (h?.tee && green ? distance(h.tee, green.centre) : undefined);
  const awayKm = fromTee && me && green ? distance(me, green.centre) / 1000 : undefined;
  const dFront = fmtDist(gd?.front, u);
  const dCentre = fmtDist(gd?.centre, u);
  const dBack = fmtDist(gd?.back, u);
  const long = Math.max(dFront.length, dCentre.length, dBack.length) >= 4;

  return (
    <div class="screen">
      <div class="topbar">
        <button class="icon-btn ghost" aria-label="Leave the round" onClick={() => go()}>
          <IconBack />
        </button>
        <button class="icon-btn" aria-label="Previous hole" disabled={idx <= 0} onClick={() => step(-1)}>
          <IconLeft />
        </button>
        <div class="title">
          <b>Hole {holeNo}</b>
          <span>
            {[card?.par && `Par ${card.par}`, card?.strokeIndex && `SI ${card.strokeIndex}`, lengthM && `${fmtDist(lengthM, u)} ${unitLabel(u)}`]
              .filter(Boolean)
              .join(' · ')}
            {det.manual ? ' · picked' : ''}
          </span>
        </div>
        <button class="icon-btn" aria-label="Next hole" disabled={idx >= order.length - 1} onClick={() => step(1)}>
          <IconRight />
        </button>
      </div>

      <div class="map-wrap">
        <MapView shapes={shapes} view={view} onTap={tap} />
        <button class={`gps-chip ${status.error ? 'bad' : ''}`} style="border:0;min-height:0" onClick={() => setHelp(true)}>
          {gpsLabel}
        </button>
        <div class="map-tools">
          <button class="icon-btn" aria-label="Show the whole hole again" onClick={() => setRecentre((r) => r + 1)}>
            <IconLocate />
          </button>
          {settings.fakeGps && (
            <button class="icon-btn" aria-pressed={moveMe} aria-label="Move me: tap the map to pretend you are there" onClick={() => setMoveMe(!moveMe)}>
              <IconPin />
            </button>
          )}
        </div>
        {moveMe && <div class="map-hint">Tap the map where you want to pretend to stand.</div>}
        {!green && holes && (
          <div class="map-hint">
            Hole {holeNo} isn't mapped yet.{' '}
            <a href={`#/course/${courseId}/map/${holeNo}`} style="color:#ffd400">
              Map it now
            </a>
          </div>
        )}
      </div>

      <div class="panel" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div class={`dist${long ? ' long' : ''}`} aria-live="polite">
          <div class="front">
            <div class="n">{dFront}</div>
            <div class="l">Front</div>
          </div>
          <div class="centre">
            <div class="n">{dCentre}</div>
            <div class="l">Centre ({unitLabel(u)})</div>
          </div>
          <div class="back">
            <div class="n">{dBack}</div>
            <div class="l">Back</div>
          </div>
        </div>
        {fromTee && (
          <p class="note">
            From the tee{awayKm != null ? ` · you're ${awayKm < 10 ? awayKm.toFixed(1) : Math.round(awayKm)} km away` : ''}
          </p>
        )}

        {target && green && (
          <div class="target-row">
            <div>
              <b>{fmtDist(distance(from ?? target, target), u)}</b>
              <span>{fromTee ? 'Tee to target' : 'To target'}</span>
            </div>
            <div>
              <b>{fmtDist(distance(target, green.centre), u)}</b>
              <span>Target to green</span>
            </div>
            <button class="icon-btn" aria-label="Clear target" onClick={() => setTarget(undefined)}>
              <IconX />
            </button>
          </div>
        )}

        {hazards.length > 0 && (
          <div class="hz">
            {hazards.map((z) => (
              <div class="hz-row">
                <i class="sw" style={{ background: KIND_COLOUR[z.feature.kind] }} />
                <span class="k">
                  {z.feature.label ?? kindLabel[z.feature.kind]} <span class="s">{z.side === 'L' ? 'left' : z.side === 'R' ? 'right' : 'centre'}</span>
                </span>
                <span>
                  <span class="s">reach </span>
                  <b>{fmtDist(z.reach, u)}</b>
                </span>
                <span>
                  {z.carry != null && (
                    <>
                      <span class="s">carry </span>
                      <b>{fmtDist(z.carry, u)}</b>
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
        {!target && green && <p class="muted" style="text-align:center;margin:8px 0 0;font-size:14px">Tap the map for a target · swipe here to change hole</p>}
      </div>

      {help && (
        <Modal onClose={() => setHelp(false)}>
          <h2>GPS</h2>
          <div class="stack">
            <p>
              Status: <b>{gpsLabel}</b>
            </p>
            <p>The GPS runs only while this screen is on. It slows down when you stand still and between holes to save battery.</p>
            <h3>If location is off</h3>
            <p>
              On your iPhone open <b>Settings → Privacy &amp; Security → Location Services</b>, turn it on, then scroll to <b>Safari Websites</b> and choose <b>While Using the App</b>, with <b>Precise Location</b> on.
            </p>
            <p>Then close this app fully and open it again.</p>
            <button class="primary block" onClick={() => setHelp(false)}>
              OK
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
