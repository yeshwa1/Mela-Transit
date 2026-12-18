import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { loadEnvConfig } from '@next/env';
import { Pool } from 'pg';
import { assertGraphIntegrity, assertNoErrors } from '../lib/integrity';
import { seedSchema } from '../lib/validation';

loadEnvConfig(process.cwd());

const FARE_RULES: Array<{ mode: string; band: number; fare: number }> = [
  { mode: 'minibus', band: 3, fare: 7 },
  { mode: 'minibus', band: 8, fare: 10 },
  { mode: 'minibus', band: 15, fare: 15 },
  { mode: 'minibus', band: 30, fare: 20 },
  { mode: 'higer', band: 5, fare: 10 },
  { mode: 'higer', band: 15, fare: 20 },
  { mode: 'higer', band: 30, fare: 25 },
  { mode: 'sheger', band: 100, fare: 10 },
  { mode: 'anbessa', band: 100, fare: 10 },
  { mode: 'lrt', band: 100, fare: 6 },
];

async function main(): Promise<void> {
  const raw = await readFile(path.join(process.cwd(), 'data', 'seed.json'), 'utf8');
  const seed = seedSchema.parse(JSON.parse(raw));
  assertNoErrors(assertGraphIntegrity({ ...seed, reports: [] }), 'seed.json');

  const connectionString = process.env.DATABASE_URL?.trim();
  const apply = process.argv.includes('--apply');

  if (!connectionString) {
    console.log('DATABASE_URL is not set — seed validated but not applied.');
    console.log('Set DATABASE_URL and run `npm run seed -- --apply` to insert it.');
    return;
  }
  if (!apply) {
    console.log('Dry run only. Pass --apply to replace database contents.');
    return;
  }

  const pool = new Pool({
    connectionString,
    ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined,
  });
  const client = await pool.connect();

  try {
    await client.query('begin');

    await client.query(`
      truncate table
        audit_log, route_submissions, transit_reports,
        transit_edges, transit_nodes, fare_rules
      restart identity cascade
    `);

    for (const node of seed.nodes) {
      await client.query(
        `insert into transit_nodes (
           id, name_en, name_am, aliases, lat, lng,
           is_major_transfer_hub, kind, notes_en, notes_am, verified_at
         ) values ($1, $2, $3, $4, $5, $6, $7, $8::node_kind, $9, $10, $11)`,
        [
          node.id,
          node.nameEn,
          node.nameAm,
          node.aliases,
          node.lat,
          node.lng,
          node.isMajorTransferHub,
          node.kind,
          node.notesEn ?? null,
          node.notesAm ?? null,
          node.verifiedAt ?? null,
        ],
      );
    }

    for (const edge of seed.edges) {
      await client.query(
        `insert into transit_edges (
           id, mode, line_label, origin_node, destination_node,
           intermediate_landmarks, fare_etb, duration_mins,
           boarding_notes_en, boarding_notes_am, conductor_call_am,
           directional, active, source, verified_at, version
         ) values (
           $1, $2::transit_mode, $3, $4, $5, $6::text[], $7, $8,
           $9, $10, $11, $12, $13, $14::edge_source, $15, $16
         )`,
        [
          edge.id,
          edge.mode,
          edge.lineLabel ?? null,
          edge.origin,
          edge.destination,
          edge.intermediate,
          edge.fareEtb,
          edge.durationMins,
          edge.boardingNotesEn,
          edge.boardingNotesAm,
          edge.conductorCallAm ?? null,
          edge.directional,
          edge.active,
          edge.source,
          edge.verifiedAt ?? null,
          edge.version,
        ],
      );
    }

    for (const rule of FARE_RULES) {
      await client.query(
        `insert into fare_rules (mode, distance_band_km, fare_etb)
         values ($1::transit_mode, $2, $3)`,
        [rule.mode, rule.band, rule.fare],
      );
    }

    await client.query('commit');
    console.log(
      `Seeded ${seed.nodes.length} nodes, ${seed.edges.length} edges, and ${FARE_RULES.length} fare rules.`,
    );
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
