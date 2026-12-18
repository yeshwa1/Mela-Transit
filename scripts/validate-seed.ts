import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { assertGraphIntegrity } from '../lib/integrity';
import { seedSchema } from '../lib/validation';

async function main(): Promise<void> {
  const raw = await readFile(path.join(process.cwd(), 'data', 'seed.json'), 'utf8');
  const seed = seedSchema.parse(JSON.parse(raw));
  const issues = assertGraphIntegrity({ ...seed, reports: [] });

  console.log(`Nodes: ${seed.nodes.length}`);
  console.log(`Edges: ${seed.edges.length}`);
  console.log(`Errors: ${issues.filter((issue) => issue.severity === 'error').length}`);
  console.log(`Warnings: ${issues.filter((issue) => issue.severity === 'warning').length}`);

  for (const issue of issues) {
    console.log(`[${issue.severity.toUpperCase()}] ${issue.code}: ${issue.message}`);
  }

  if (issues.some((issue) => issue.severity === 'error')) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
