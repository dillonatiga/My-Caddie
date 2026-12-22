// GPS with battery saving.
//
//  live   – continuous high-accuracy updates (walking to the ball, lining up a shot)
//  saver  – standing still for 40 s: one high-accuracy reading every 15 s
//  transit– walking between a green and the next tee: one reading every 6 s
//  off    – app in the background / screen off: no GPS at all
//
// A browser can't run GPS with the screen locked, and we don't try to.

import type { LatLng } from '../db/types';
import { distance } from '../domain/geo';

export interface Fix extends LatLng {
  accuracy: number; // metres
  altitude?: number | null;
  time: number;
  simulated?: boolean;
}

export type GpsMode = 'off' | 'live' | 'saver' | 'transit';
export type GpsError = 'denied' | 'unavailable' | 'timeout' | 'unsupported';

type Listener = (fix: Fix) => void;
type StatusListener = (s: { mode: GpsMode; error?: GpsError }) => void;

const STILL_MS = 40000;
const SAVER_POLL_MS = 15000;
const TRANSIT_POLL_MS = 6000;
const OPTS: PositionOptions = { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 };

class LocationService {
  private listeners = new Set<Listener>();
  private statusListeners = new Set<StatusListener>();
  private watchId?: number;
  private timer?: ReturnType<typeof setInterval>;
  private mode: GpsMode = 'off';
  private error?: GpsError;
  private anchor?: Fix; // where we started standing still
  private wantTransit = false;
  private simulated = false;
  last?: Fix;

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (this.listeners.size === 0) return;
      if (document.hidden) this.stopHardware();
      else this.goLive();
    });
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    if (this.last) l(this.last);
    if (this.listeners.size === 1 && !this.simulated) this.goLive();
    return () => {
      this.listeners.delete(l);
      if (this.listeners.size === 0) this.stopHardware();
    };
  }

  onStatus(l: StatusListener): () => void {
    this.statusListeners.add(l);
    l({ mode: this.mode, error: this.error });
    return () => void this.statusListeners.delete(l);
  }

  /** Hole detection tells us when you are walking off a green towards the next tee. */
  setTransit(on: boolean) {
    if (on === this.wantTransit) return;
    this.wantTransit = on;
    if (this.simulated || this.mode === 'off') return;
    if (on) this.poll('transit', TRANSIT_POLL_MS);
    else this.goLive();
  }

  /** Practice mode: pretend to be at a spot (GPS hardware is switched off). */
  simulate(p: LatLng) {
    this.simulated = true;
    this.stopHardware();
    this.emit({ ...p, accuracy: 3, time: Date.now(), simulated: true });
  }

  stopSimulating() {
    if (!this.simulated) return;
    this.simulated = false;
    this.last = undefined;
    if (this.listeners.size > 0) this.goLive();
  }

  get isSimulated() {
    return this.simulated;
  }

  private setMode(mode: GpsMode, error?: GpsError) {
    this.mode = mode;
    this.error = error;
    this.statusListeners.forEach((l) => l({ mode, error }));
  }

  private emit(fix: Fix) {
    this.last = fix;
    this.listeners.forEach((l) => l(fix));
  }

  private onPosition = (p: GeolocationPosition) => {
    const fix: Fix = {
      lat: p.coords.latitude,
      lon: p.coords.longitude,
      accuracy: p.coords.accuracy,
      altitude: p.coords.altitude,
      time: p.timestamp || Date.now(),
    };
    if (this.error) this.setMode(this.mode);
    this.emit(fix);
    this.checkMovement(fix);
  };

  private onError = (e: GeolocationPositionError) => {
    const err: GpsError = e.code === 1 ? 'denied' : e.code === 3 ? 'timeout' : 'unavailable';
    this.setMode(this.mode, err);
  };

  private checkMovement(fix: Fix) {
    const moved = !this.anchor || distance(this.anchor, fix) > Math.max(8, Math.min(fix.accuracy, 25));
    if (moved) {
      this.anchor = fix;
      if (this.mode === 'saver') this.goLive();
      return;
    }
    if (this.mode === 'live' && fix.time - this.anchor!.time >= STILL_MS) this.poll('saver', SAVER_POLL_MS);
  }

  private goLive() {
    if (this.simulated || document.hidden) return;
    if (!('geolocation' in navigator)) return this.setMode('off', 'unsupported');
    if (this.wantTransit) return this.poll('transit', TRANSIT_POLL_MS);
    this.clearTimers();
    this.anchor = undefined;
    this.watchId = navigator.geolocation.watchPosition(this.onPosition, this.onError, OPTS);
    // Phones often stop sending updates while you stand still, so check the clock too.
    this.timer = setInterval(() => {
      if (this.mode === 'live' && this.anchor && Date.now() - this.anchor.time >= STILL_MS) this.poll('saver', SAVER_POLL_MS);
    }, 10000);
    this.setMode('live');
  }

  private poll(mode: 'saver' | 'transit', every: number) {
    this.clearTimers();
    const once = () => navigator.geolocation.getCurrentPosition(this.onPosition, this.onError, OPTS);
    this.timer = setInterval(once, every);
    this.setMode(mode);
  }

  private clearTimers() {
    if (this.watchId != null) navigator.geolocation.clearWatch(this.watchId);
    if (this.timer) clearInterval(this.timer);
    this.watchId = undefined;
    this.timer = undefined;
  }

  private stopHardware() {
    this.clearTimers();
    this.setMode('off');
  }
}

export const gps = new LocationService();

/** Keeps the screen on while a round is open (where the browser allows it). */
export function keepScreenOn(): () => void {
  let lock: WakeLockSentinel | undefined;
  let stopped = false;
  const acquire = async () => {
    try {
      if (!document.hidden && 'wakeLock' in navigator) lock = await navigator.wakeLock.request('screen');
    } catch {
      /* not allowed right now (e.g. Low Power Mode) */
    }
  };
  const onVis = () => !stopped && !document.hidden && acquire();
  document.addEventListener('visibilitychange', onVis);
  acquire();
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', onVis);
    lock?.release().catch(() => {});
  };
}
