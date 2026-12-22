import type { LatLng } from '../db/types';
import { fromLocal, toLocal } from './geo';

/**
 * Centre and zoom that fit `points` on screen with the map turned so that
 * `bearing` points up (tee at the bottom, green at the top).
 */
export function fitRotated(points: LatLng[], bearing: number, w: number, h: number, maxZoom = 20) {
  const ref = points[0];
  const t = (bearing * Math.PI) / 180; // turning by +bearing brings that direction to 'up'
  const rot = points.map((p) => {
    const { x, y } = toLocal(ref, p);
    return { x: x * Math.cos(t) - y * Math.sin(t), y: x * Math.sin(t) + y * Math.cos(t) };
  });
  const xs = rot.map((p) => p.x);
  const ys = rot.map((p) => p.y);
  const W = Math.max(...xs) - Math.min(...xs);
  const H = Math.max(...ys) - Math.min(...ys);
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  // Rotate the box centre back to real coordinates.
  const ux = cx * Math.cos(-t) - cy * Math.sin(-t);
  const uy = cx * Math.sin(-t) + cy * Math.cos(-t);
  const centre = fromLocal(ref, ux, uy);
  const mpp = Math.max(H / (h * 0.82), W / (w * 0.82), 0.05);
  const zoom = Math.log2((156543.03 * Math.cos((centre.lat * Math.PI) / 180)) / mpp);
  return { centre, zoom: Math.max(13, Math.min(maxZoom, zoom)) };
}
