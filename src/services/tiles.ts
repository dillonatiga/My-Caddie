// Satellite imagery and "save this course for offline use".
import type { Settings } from './settings';

export interface Imagery {
  url: string;
  attribution: string;
  maxNativeZoom: number;
}

export function imageryFor(s: Settings): Imagery {
  if (s.imagery === 'linz' && s.linzKey.trim()) {
    return {
      url: `https://basemaps.linz.govt.nz/v1/tiles/aerial/WebMercatorQuad/{z}/{x}/{y}.webp?api=${encodeURIComponent(s.linzKey.trim())}`,
      attribution: 'Imagery © LINZ CC BY 4.0',
      maxNativeZoom: 19, // same as what is saved offline, so the map looks the same without signal
    };
  }
  return {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
    maxNativeZoom: 19,
  };
}

function tileXY(lat: number, lon: number, z: number) {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return { x, y };
}

export function tileUrls(b: { s: number; w: number; n: number; e: number }, img: Imagery, minZ = 14, maxZ = img.maxNativeZoom): string[] {
  const urls: string[] = [];
  for (let z = minZ; z <= maxZ; z++) {
    const a = tileXY(b.n, b.w, z);
    const c = tileXY(b.s, b.e, z);
    for (let x = a.x; x <= c.x; x++)
      for (let y = a.y; y <= c.y; y++) urls.push(img.url.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)));
  }
  return urls;
}

/**
 * Downloads every satellite tile for the course area into the same cache the
 * map reads from, so the course still shows with no reception.
 */
export async function saveTilesOffline(
  urls: string[],
  onProgress: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<{ saved: number; failed: number }> {
  if (!('caches' in window)) throw new Error('This browser cannot save maps for offline use');
  const cache = await caches.open('tiles');
  let done = 0;
  let failed = 0;
  let i = 0;
  const worker = async () => {
    while (i < urls.length && !signal?.aborted) {
      const url = urls[i++];
      try {
        if (!(await cache.match(url))) {
          let res = await fetch(url, { mode: 'cors' }).catch(() => fetch(url, { mode: 'no-cors' }));
          if (res.type !== 'opaque' && !res.ok) throw new Error(String(res.status));
          await cache.put(url, res);
        }
      } catch {
        failed++;
      }
      onProgress(++done, urls.length);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return { saved: done - failed, failed };
}
