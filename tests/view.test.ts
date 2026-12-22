import { describe, expect, it } from 'vitest';
import { bearing, destination, distance } from '../src/domain/geo';
import { fitRotated } from '../src/domain/view';

describe('rotated hole view', () => {
  const tee = { lat: -45.87, lon: 170.5 };
  const green = destination(tee, 60, 400); // a 400 m hole heading north-east

  it('centres between tee and green', () => {
    const f = fitRotated([tee, green], bearing(tee, green), 390, 420);
    expect(distance(f.centre, destination(tee, 60, 200))).toBeLessThan(1);
  });

  it('turns the hole upright, so its full length fits the map height', () => {
    const turned = fitRotated([tee, green], bearing(tee, green), 390, 420);
    // 400 m over 344 px (82% of 420) = 1.163 m per pixel -> zoom 16.52 at this latitude.
    // A wrong turn would leave the hole on a slant and give a different zoom.
    const expected = Math.log2((156543.03 * Math.cos((turned.centre.lat * Math.PI) / 180)) / (400 / (420 * 0.82)));
    expect(turned.zoom).toBeCloseTo(expected, 2);
    expect(fitRotated([tee, green], bearing(tee, green) + 90, 390, 420).zoom).not.toBeCloseTo(expected, 1);
  });
});
