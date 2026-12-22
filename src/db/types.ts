// Data model. Every distance is stored in metres; yards are only a display setting.

export interface LatLng {
  lat: number;
  lon: number;
}

export type DataSource = 'osm' | 'manual';

export interface Course {
  id: string;
  name: string;
  osmId?: string; // e.g. "way/123456"
  location: LatLng;
  bounds?: { s: number; w: number; n: number; e: number };
  holeCount: number; // 9, 18, 27...
  source: DataSource;
  defaultTeeSetId?: string;
  osmImportedAt?: number;
  tilesSavedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface TeeHole {
  number: number;
  par: number;
  strokeIndex?: number;
  lengthM?: number;
}

export interface TeeSet {
  id: string;
  courseId: string;
  name: string; // "Blue", "White men"...
  colour?: string; // CSS colour for the chip
  gender: 'M' | 'F' | 'X';
  courseRating?: number;
  slopeRating?: number;
  // 9-hole ratings, needed for 9-hole handicap rounds (Phase 4)
  frontRating?: number;
  frontSlope?: number;
  backRating?: number;
  backSlope?: number;
  holes: TeeHole[];
}

export interface GreenGeometry {
  centre: LatLng;
  front?: LatLng; // mapped by hand
  back?: LatLng; // mapped by hand
  outline?: LatLng[]; // polygon from OSM, used for live front/back
}

export interface HoleGeometry {
  id: string; // `${courseId}:${number}`
  courseId: string;
  number: number;
  tee?: LatLng;
  green?: GreenGeometry;
  line?: LatLng[]; // OSM golf=hole way, tee -> green
  osmPar?: number;
  osmStrokeIndex?: number;
  source: DataSource;
  updatedAt: number;
}

export type FeatureKind = 'bunker' | 'water' | 'fairway' | 'green' | 'tee' | 'trees' | 'ob' | 'other';

export interface Feature {
  id: string;
  courseId: string;
  holeNumber?: number; // best guess of the hole it belongs to
  kind: FeatureKind;
  label?: string;
  points: LatLng[]; // 1 point = a spot, 3+ points = a polygon outline
  source: DataSource;
}

/** One entry in the cached list of every NZ golf course from OpenStreetMap. */
export interface CourseIndexEntry {
  osmId: string;
  name: string;
  lat: number;
  lon: number;
  bounds?: { s: number; w: number; n: number; e: number };
  city?: string;
}

export interface KeyValue {
  key: string;
  value: unknown;
}
