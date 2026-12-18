import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { assertGraphIntegrity } from '../lib/integrity';
import { seedSchema } from '../lib/validation';

const seed = seedSchema.parse(
  JSON.parse(readFileSync(path.join(process.cwd(), 'data', 'seed.json'), 'utf8')),
);

test('seeded graph has no integrity errors', () => {
  const issues = assertGraphIntegrity({ ...seed, reports: [] });
  assert.equal(issues.filter((issue) => issue.severity === 'error').length, 0);
});

test('negative fare is an integrity error', () => {
  const edges = seed.edges.map((edge, index) =>
    index === 0 ? { ...edge, fareEtb: -5 } : edge,
  );
  const issues = assertGraphIntegrity({ ...seed, edges, reports: [] });
  assert.ok(
    issues.some(
      (issue) => issue.code === 'NON_POSITIVE_EDGE_VALUE' && issue.severity === 'error',
    ),
  );
});

test('duplicate node id is an integrity error', () => {
  const nodes = [...seed.nodes, { ...seed.nodes[0] }];
  const issues = assertGraphIntegrity({ ...seed, nodes, reports: [] });
  assert.ok(issues.some((issue) => issue.code === 'DUPLICATE_NODE'));
});
