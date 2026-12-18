import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { findRoutes } from '../lib/routing';
import { seedSchema } from '../lib/validation';

const seed = seedSchema.parse(
  JSON.parse(readFileSync(path.join(process.cwd(), 'data', 'seed.json'), 'utf8')),
);
const snapshot = { ...seed, reports: [] };

test('fastest route from Bole Brass to Piassa uses the minibus via Mexico', () => {
  const result = findRoutes(snapshot, {
    start: 'bole_brass',
    end: 'piassa',
    lang: 'en',
  });
  const fastest = result.options.find((option) => option.labels.includes('fastest'));
  assert.ok(fastest, 'expected a fastest option');

  const edgeIds = fastest.legs
    .filter((leg) => leg.type === 'transit')
    .map((leg) => (leg.type === 'transit' ? leg.edgeId : ''));
  assert.deepEqual(edgeIds, [
    'mb_bolebrass_med',
    'mb_med_mexico',
    'mb_mexico_piassa',
  ]);
  assert.equal(fastest.totalFareEtb, 35);
  assert.equal(fastest.transfers, 2);
});

test('cheapest route from Bole Medhanialem to Piassa is the direct 10 ETB bus', () => {
  const result = findRoutes(snapshot, {
    start: 'bole_medhanialem',
    end: 'piassa',
    lang: 'en',
  });
  const cheapest = result.options.find((option) => option.labels.includes('cheapest'));
  assert.ok(cheapest, 'expected a cheapest option');

  const transitLegs = cheapest.legs.filter((leg) => leg.type === 'transit');
  assert.equal(transitLegs.length, 1);
  assert.equal(cheapest.totalFareEtb, 10);
  assert.equal(cheapest.transfers, 0);
});

test('CMC to Sidist Kilo resolves within two transfers', () => {
  const result = findRoutes(snapshot, {
    start: 'cmc',
    end: 'sidist_kilo',
    lang: 'en',
  });
  assert.ok(result.options.length >= 1);
  assert.ok(result.options.every((option) => option.transfers <= 2));
});

test('latest reported boarding time is attached to transit legs', () => {
  const observedAt = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  const result = findRoutes(
    {
      ...snapshot,
      reports: [
        {
          id: 'report-boarding-1',
          targetType: 'edge',
          targetId: 'mb_bolebrass_med',
          reportType: 'boarding_time',
          observedAt,
          userHash: 'test-user-hash-1234',
          trustWeight: 1,
          createdAt: observedAt,
        },
      ],
    },
    { start: 'bole_brass', end: 'piassa', lang: 'en' },
  );

  const leg = result.options
    .flatMap((option) => option.legs)
    .find(
      (item) => item.type === 'transit' && item.edgeId === 'mb_bolebrass_med',
    );
  assert.ok(
    leg && leg.type === 'transit',
    'expected the minibus leg to be present',
  );
  assert.equal(leg.observedBoardingAt, observedAt);
});

test('unknown landmarks are rejected', () => {
  assert.throws(
    () => findRoutes(snapshot, { start: 'nowhere', end: 'piassa' }),
    /Unknown landmark/,
  );
});
