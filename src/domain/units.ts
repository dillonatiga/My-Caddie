export type Units = 'm' | 'yd';

export const M_PER_YD = 0.9144;

export function fromMetres(m: number, units: Units): number {
  return units === 'yd' ? m / M_PER_YD : m;
}

export function toMetres(v: number, units: Units): number {
  return units === 'yd' ? v * M_PER_YD : v;
}

/** Rounded whole number for display, or an em dash when unknown. */
export function fmtDist(m: number | undefined | null, units: Units): string {
  if (m == null || !Number.isFinite(m)) return '—';
  return String(Math.round(fromMetres(m, units)));
}

export const unitLabel = (u: Units) => (u === 'yd' ? 'yd' : 'm');
