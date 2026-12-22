import L from './leafletGlobal';
import 'leaflet-rotate/dist/leaflet-rotate-src.js';
import { useEffect, useRef } from 'preact/hooks';
import type { LatLng } from '../../db/types';
import { fitRotated } from '../../domain/view';
import { imageryFor } from '../../services/tiles';
import { useSettings } from '../../services/settings';

export type Shape =
  | { t: 'poly'; pts: LatLng[]; color: string; fill?: number; weight?: number; dash?: string }
  | { t: 'line'; pts: LatLng[]; color: string; weight?: number; dash?: string }
  | { t: 'dot'; at: LatLng; color: string; r?: number; stroke?: string; onTap?: () => void }
  | { t: 'circle'; at: LatLng; radius: number; color: string }
  | { t: 'label'; at: LatLng; html: string; cls?: string };

export interface MapViewProps {
  shapes: Shape[];
  /** The view refits only when `key` changes, so panning by hand is not undone on every GPS fix. */
  view: { key: string; points: LatLng[]; bearing?: number; zoom?: number };
  onTap?: (p: LatLng) => void;
  /** Called with the map centre after every pan / zoom. */
  onMove?: (centre: LatLng) => void;
  class?: string;
}

const toLL = (p: LatLng): L.LatLngExpression => [p.lat, p.lon];
type RotMap = L.Map & { setBearing?: (deg: number) => void };

export function MapView({ shapes, view, onTap, onMove, class: cls }: MapViewProps) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<RotMap>(undefined);
  const layer = useRef<L.LayerGroup>(undefined);
  const tiles = useRef<L.TileLayer>(undefined);
  const tapRef = useRef(onTap);
  tapRef.current = onTap;
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const settings = useSettings();
  const img = imageryFor(settings);

  useEffect(() => {
    const m = L.map(el.current!, {
      zoomControl: false,
      attributionControl: true,
      doubleClickZoom: false,
      zoomSnap: 0,
      maxZoom: 21,
      rotate: true,
      touchRotate: false,
      rotateControl: false,
      bearing: 0,
    } as L.MapOptions) as RotMap;
    m.attributionControl.setPrefix(false);
    layer.current = L.layerGroup().addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => tapRef.current?.({ lat: e.latlng.lat, lon: e.latlng.lng }));
    m.on('moveend', () => {
      const c = m.getCenter();
      moveRef.current?.({ lat: c.lat, lon: c.lng });
    });
    // Once you drag or pinch the map, leave your view alone until the next hole.
    m.on('dragstart', () => (userMoved.current = true));
    el.current!.addEventListener('touchstart', (e) => e.touches.length > 1 && (userMoved.current = true), { passive: true });
    map.current = m;
    // When the space for the map changes (the panel below grows), frame the hole again.
    const ro = new ResizeObserver(() => {
      m.invalidateSize();
      if (!userMoved.current) fitRef.current();
    });
    ro.observe(el.current!);
    return () => {
      ro.disconnect();
      m.remove();
    };
  }, []);

  useEffect(() => {
    const m = map.current!;
    tiles.current?.remove();
    tiles.current = L.tileLayer(img.url, { maxNativeZoom: img.maxNativeZoom, maxZoom: 21, attribution: img.attribution, crossOrigin: true }).addTo(m);
  }, [img.url]);

  const userMoved = useRef(false);
  const fitRef = useRef(() => {});
  fitRef.current = () => {
    const m = map.current;
    const pts = view.points;
    if (!m || pts.length === 0) return;
    const bearing = view.bearing ?? 0;
    // leaflet-rotate turns the picture clockwise by its bearing, so turn the other way to bring `bearing` to the top.
    m.setBearing?.((360 - bearing) % 360);
    const size = m.getSize();
    if (pts.length === 1 || view.zoom != null) {
      m.setView(toLL(pts[0]), view.zoom ?? 17, { animate: false });
    } else {
      const f = fitRotated(pts, bearing, size.x || 360, size.y || 400);
      m.setView(toLL(f.centre), f.zoom, { animate: false });
    }
  };

  useEffect(() => {
    userMoved.current = false;
    fitRef.current();
  }, [view.key]);

  useEffect(() => {
    const g = layer.current!;
    g.clearLayers();
    for (const s of shapes) {
      if (s.t === 'poly')
        L.polygon(s.pts.map(toLL), { color: s.color, weight: s.weight ?? 2, fillOpacity: s.fill ?? 0.25, dashArray: s.dash, interactive: false }).addTo(g);
      else if (s.t === 'line')
        L.polyline(s.pts.map(toLL), { color: s.color, weight: s.weight ?? 3, dashArray: s.dash, interactive: false }).addTo(g);
      else if (s.t === 'circle')
        L.circle(toLL(s.at), { radius: s.radius, color: s.color, weight: 1, fillOpacity: 0.12, interactive: false }).addTo(g);
      else if (s.t === 'dot') {
        const c = L.circleMarker(toLL(s.at), {
          radius: s.r ?? 7,
          color: s.stroke ?? '#fff',
          weight: 2.5,
          fillColor: s.color,
          fillOpacity: 1,
          interactive: !!s.onTap,
        }).addTo(g);
        if (s.onTap) c.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          s.onTap!();
        });
      } else if (s.t === 'label')
        L.marker(toLL(s.at), {
          interactive: false,
          icon: L.divIcon({ className: `map-label ${s.cls ?? ''}`, html: `<span>${s.html}</span>`, iconSize: null as unknown as L.PointExpression }),
        }).addTo(g);
    }
  }, [shapes]);

  return <div ref={el} class={`map ${cls ?? ''}`} />;
}
