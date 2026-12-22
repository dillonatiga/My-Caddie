// leaflet-rotate expects a global L, so Leaflet is exposed before it loads.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
(globalThis as unknown as { L: typeof L }).L = L;
export default L;
