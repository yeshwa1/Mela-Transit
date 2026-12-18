import type { TransitMode } from './types';

interface FareBand {
  maxKm: number;
  fareEtb: number;
}

const FARE_BANDS: Record<TransitMode, FareBand[]> = {
  minibus: [
    { maxKm: 3, fareEtb: 7 },
    { maxKm: 8, fareEtb: 10 },
    { maxKm: 15, fareEtb: 15 },
    { maxKm: 30, fareEtb: 20 },
  ],
  higer: [
    { maxKm: 5, fareEtb: 10 },
    { maxKm: 15, fareEtb: 20 },
    { maxKm: 30, fareEtb: 25 },
  ],
  sheger: [{ maxKm: 100, fareEtb: 10 }],
  anbessa: [{ maxKm: 100, fareEtb: 10 }],
  lrt: [{ maxKm: 100, fareEtb: 6 }],
};

export function expectedFare(mode: TransitMode, distanceKm: number): number {
  const bands = FARE_BANDS[mode];
  const match = bands.find((band) => distanceKm <= band.maxKm);
  return match?.fareEtb ?? bands[bands.length - 1].fareEtb;
}

export function fareHint(fareEtb: number): string {
  return `Have ${fareEtb} ETB ready — exact change helps.`;
}
