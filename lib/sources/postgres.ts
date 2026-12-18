import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import type {
  DataSource,
  NewReport,
  SubmissionDecision,
} from '../data-source';
import { HttpError } from '../http-error';
import { assertGraphIntegrity } from '../integrity';
import { seedSchema, transitEdgeSchema } from '../validation';
import type {
  GraphSnapshot,
  NodeKind,
  RouteSubmission,
  StoredSubmission,
  SubmissionStatus,
  TransitEdge,
  TransitMode,
  TransitNode,
  TransitReport,
} from '../types';

const MAX_REPORTS_PER_MINUTE = 1;

interface NodeRow extends QueryResultRow {
  id: string;
  name_en: string;
  name_am: string;
  aliases: string[] | null;
  lat: string | number;
  lng: string | number;
  is_major_transfer_hub: boolean;
  kind: NodeKind;
  notes_en: string | null;
  notes_am: string | null;
  verified_at: Date | string | null;
}

interface EdgeRow extends QueryResultRow {
  id: string;
  mode: TransitMode;
  line_label: string | null;
  origin: string;
  destination: string;
  intermediate: string[] | null;
  fare_etb: string | number;
  duration_mins: string | number;
  boarding_notes_en: string;
  boarding_notes_am: string;
  conductor_call_am: string | null;
  directional: boolean;
  active: boolean;
  source: TransitEdge['source'];
  verified_at: Date | string | null;
  version: number | string;
}

interface ReportRow extends QueryResultRow {
  id: string;
  target_type: TransitReport['targetType'];
  target_id: string;
  report_type: TransitReport['reportType'];
  value_minutes: number | string | null;
  observed_fare_etb: string | number | null;
  observed_at: Date | string | null;
  user_hash: string;
  trust_weight: string | number;
  created_at: Date | string;
}

interface SubmissionRow extends QueryResultRow {
  id: string;
  proposed_edge: unknown;
  note: string | null;
  submitter_hash: string;
  status: SubmissionStatus;
  version: number | string;
  created_at: Date | string;
  decided_at: Date | string | null;
  decided_by: string | null;
}

function iso(value: Date | string | null | undefined): string | undefined {
  if (!value) return undefined;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapNode(row: NodeRow): TransitNode {
  return {
    id: row.id,
    nameEn: row.name_en,
    nameAm: row.name_am,
    aliases: row.aliases ?? [],
    lat: Number(row.lat),
    lng: Number(row.lng),
    isMajorTransferHub: Boolean(row.is_major_transfer_hub),
    kind: row.kind,
    notesEn: row.notes_en ?? undefined,
    notesAm: row.notes_am ?? undefined,
    verifiedAt: iso(row.verified_at),
  };
}

function mapEdge(row: EdgeRow): TransitEdge {
  return {
    id: row.id,
    mode: row.mode,
    lineLabel: row.line_label ?? undefined,
    origin: row.origin,
    destination: row.destination,
    intermediate: row.intermediate ?? [],
    fareEtb: Number(row.fare_etb),
    durationMins: Number(row.duration_mins),
    boardingNotesEn: row.boarding_notes_en,
    boardingNotesAm: row.boarding_notes_am,
    conductorCallAm: row.conductor_call_am ?? undefined,
    directional: Boolean(row.directional),
    active: Boolean(row.active),
    source: row.source,
    verifiedAt: iso(row.verified_at),
    version: Number(row.version),
  };
}

function mapReport(row: ReportRow): TransitReport {
  return {
    id: row.id,
    targetType: row.target_type,
    targetId: row.target_id,
    reportType: row.report_type,
    valueMinutes: row.value_minutes === null ? undefined : Number(row.value_minutes),
    observedFareEtb:
      row.observed_fare_etb === null ? undefined : Number(row.observed_fare_etb),
    observedAt: iso(row.observed_at),
    userHash: row.user_hash,
    trustWeight: Number(row.trust_weight),
    createdAt: iso(row.created_at)!,
  };
}

function mapSubmission(row: SubmissionRow): StoredSubmission {
  return {
    id: row.id,
    proposedEdge: transitEdgeSchema.parse(row.proposed_edge),
    note: row.note ?? undefined,
    submitterHash: row.submitter_hash,
    status: row.status,
    version: Number(row.version),
    createdAt: iso(row.created_at)!,
    decidedAt: iso(row.decided_at),
    decidedBy: row.decided_by ?? undefined,
  };
}

export class PostgresDataSource implements DataSource {
  readonly kind = 'postgres' as const;
  private readonly pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
      max: 5,
      ssl:
        process.env.PGSSL === 'true'
          ? { rejectUnauthorized: false }
          : undefined,
    });
  }

  async getSnapshot(): Promise<GraphSnapshot> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await client.query(`set local app.role = 'admin'`);
      const [nodes, edges, reports] = await Promise.all([
        client.query<NodeRow>(`
          select id, name_en, name_am, aliases, lat, lng, is_major_transfer_hub,
                 kind, notes_en, notes_am, verified_at
          from transit_nodes
          order by name_en
        `),
        client.query<EdgeRow>(`
          select id, mode, line_label,
                 origin_node as origin, destination_node as destination,
                 intermediate_landmarks as intermediate, fare_etb, duration_mins,
                 boarding_notes_en, boarding_notes_am, conductor_call_am,
                 directional, active, source, verified_at, version
          from transit_edges
          where active = true
          order by id
        `),
        client.query<ReportRow>(`
          select id, target_type, target_id, report_type, value_minutes,
                 observed_fare_etb, observed_at, user_hash, trust_weight, created_at
          from transit_reports
          where created_at > now() - interval '24 hours'
          order by created_at desc
        `),
      ]);
      await client.query('commit');

      return {
        nodes: nodes.rows.map(mapNode),
        edges: edges.rows.map(mapEdge),
        reports: reports.rows.map(mapReport),
      };
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  private async targetExists(
    client: Pool | PoolClient,
    targetType: 'node' | 'edge',
    targetId: string,
  ): Promise<boolean> {
    const table = targetType === 'node' ? 'transit_nodes' : 'transit_edges';
    const result = await client.query(`select 1 from ${table} where id = $1`, [
      targetId,
    ]);
    return result.rowCount !== null && result.rowCount > 0;
  }

  async createReport(input: NewReport): Promise<TransitReport> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await client.query(`set local app.role = 'admin'`);

      if (
        !(await this.targetExists(client, input.targetType, input.targetId))
      ) {
        throw new HttpError(404, `Unknown ${input.targetType}: ${input.targetId}`);
      }

      const duplicate = await client.query<ReportRow>(
        `select id, target_type, target_id, report_type, value_minutes,
                observed_fare_etb, observed_at, user_hash, trust_weight, created_at
         from transit_reports where idempotency_key = $1`,
        [input.idempotencyKey],
      );
      if (duplicate.rows[0]) {
        await client.query('commit');
        return mapReport(duplicate.rows[0]);
      }

      const recent = await client.query<{ count: string }>(
        `select count(*)::text as count from transit_reports
         where user_hash = $1 and target_id = $2 and report_type = $3::report_type
           and created_at > now() - interval '1 minute'`,
        [input.userHash, input.targetId, input.reportType],
      );
      if (Number(recent.rows[0]?.count ?? 0) >= MAX_REPORTS_PER_MINUTE) {
        throw new HttpError(429, 'Too many similar reports. Try again shortly.');
      }

      const result = await client.query<ReportRow>(
        `insert into transit_reports (
           target_type, target_id, report_type, value_minutes, observed_fare_etb,
           observed_at, user_hash, trust_weight, idempotency_key
         ) values (
           $1::report_target, $2, $3::report_type, $4, $5, $6, $7, $8, $9
         )
         returning id, target_type, target_id, report_type, value_minutes,
                   observed_fare_etb, observed_at, user_hash, trust_weight, created_at`,
        [
          input.targetType,
          input.targetId,
          input.reportType,
          input.valueMinutes ?? null,
          input.observedFareEtb ?? null,
          input.observedAt ?? null,
          input.userHash,
          input.trustWeight,
          input.idempotencyKey,
        ],
      );
      await client.query('commit');
      return mapReport(result.rows[0]);
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async createSubmission(
    input: RouteSubmission,
    submitterHash: string,
  ): Promise<StoredSubmission> {
    const edge = transitEdgeSchema.parse(input.proposedEdge);
    const duplicate = await this.pool.query(
      `select 1 from transit_edges where id = $1`,
      [edge.id],
    );
    if ((duplicate.rowCount ?? 0) > 0) {
      throw new HttpError(409, `Edge id already exists: ${edge.id}`);
    }

    const snapshot = await this.getSnapshot();
    snapshot.edges.push(edge);
    const issues = assertGraphIntegrity(snapshot);
    if (issues.some((issue) => issue.severity === 'error')) {
      throw new HttpError(
        400,
        `Submission failed integrity check: ${issues
          .filter((issue) => issue.severity === 'error')
          .map((issue) => issue.message)
          .join('; ')}`,
      );
    }

    const result = await this.pool.query<SubmissionRow>(
      `insert into route_submissions (proposed_edge, submitter_hash, note)
       values ($1::jsonb, $2, $3)
       returning id, proposed_edge, note, submitter_hash, status, version,
                 created_at, decided_at, decided_by`,
      [JSON.stringify(edge), submitterHash, input.note ?? null],
    );
    return mapSubmission(result.rows[0]);
  }

  async listSubmissions(status?: SubmissionStatus): Promise<StoredSubmission[]> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await client.query(`set local app.role = 'admin'`);
      const result = await client.query<SubmissionRow>(
        `select id, proposed_edge, note, submitter_hash, status, version,
                created_at, decided_at, decided_by
         from route_submissions
         where ($1::text is null or status = $1::submission_status)
         order by created_at desc`,
        [status ?? null],
      );
      await client.query('commit');
      return result.rows.map(mapSubmission);
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async decideSubmission(input: SubmissionDecision): Promise<StoredSubmission> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await client.query(`set local app.role = 'admin'`);

      const found = await client.query<SubmissionRow>(
        `select id, proposed_edge, note, submitter_hash, status, version,
                created_at, decided_at, decided_by
         from route_submissions where id = $1 for update`,
        [input.id],
      );
      const row = found.rows[0];
      if (!row) throw new HttpError(404, 'Submission not found');
      if (row.status !== 'pending') {
        throw new HttpError(409, 'Submission has already been decided');
      }
      if (
        input.expectedVersion !== undefined &&
        input.expectedVersion !== Number(row.version)
      ) {
        throw new HttpError(409, 'Submission was changed by another moderator');
      }

      if (input.decision === 'approved') {
        const edge = transitEdgeSchema.parse(row.proposed_edge);
        const duplicate = await client.query(
          `select 1 from transit_edges where id = $1`,
          [edge.id],
        );
        if ((duplicate.rowCount ?? 0) > 0) {
          throw new HttpError(409, `Edge id already exists: ${edge.id}`);
        }

        await client.query(
          `insert into transit_edges (
             id, mode, line_label, origin_node, destination_node,
             intermediate_landmarks, fare_etb, duration_mins,
             boarding_notes_en, boarding_notes_am, conductor_call_am,
             directional, active, source, verified_at, version
           ) values (
             $1, $2::transit_mode, $3, $4, $5, $6::text[], $7, $8, $9, $10,
             $11, $12, $13, 'community'::edge_source, now(), $14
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
            edge.version,
          ],
        );
      }

      const updated = await client.query<SubmissionRow>(
        `update route_submissions
         set status = $2::submission_status, decided_by = $3, decided_at = now(),
             version = version + 1
         where id = $1
         returning id, proposed_edge, note, submitter_hash, status, version,
                   created_at, decided_at, decided_by`,
        [input.id, input.decision, input.actor],
      );

      await client.query(
        `insert into audit_log (entity_type, entity_id, action, actor, before, after)
         values ('route_submission', $1, $2, $3, $4::jsonb, $5::jsonb)`,
        [
          input.id,
          input.decision,
          input.actor,
          JSON.stringify(row),
          JSON.stringify(updated.rows[0]),
        ],
      );

      await client.query('commit');
      return mapSubmission(updated.rows[0]);
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async health() {
    const client = await this.pool.connect();
    let counts = { nodes: 0, edges: 0, reports: 0, submissions: 0 };
    try {
      await client.query('begin');
      await client.query(`set local app.role = 'admin'`);
      const [nodeCount, edgeCount, reportCount, submissionCount] = await Promise.all([
        client.query<{ count: string }>(`select count(*)::text as count from transit_nodes`),
        client.query<{ count: string }>(`select count(*)::text as count from transit_edges`),
        client.query<{ count: string }>(`select count(*)::text as count from transit_reports`),
        client.query<{ count: string }>(`select count(*)::text as count from route_submissions`),
      ]);
      counts = {
        nodes: Number(nodeCount.rows[0]?.count ?? 0),
        edges: Number(edgeCount.rows[0]?.count ?? 0),
        reports: Number(reportCount.rows[0]?.count ?? 0),
        submissions: Number(submissionCount.rows[0]?.count ?? 0),
      };
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }

    const snapshot = await this.getSnapshot();
    const issues = assertGraphIntegrity(snapshot);

    return {
      ok: issues.every((issue) => issue.severity !== 'error'),
      counts,
      integrityErrors: issues.filter((issue) => issue.severity === 'error').length,
      integrityWarnings: issues.filter((issue) => issue.severity === 'warning').length,
    };
  }
}

// Re-exported for scripts that want to validate raw seed data before insert.
export { seedSchema };
