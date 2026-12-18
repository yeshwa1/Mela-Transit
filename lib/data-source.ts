import { getDatabaseUrl } from './env';
import { FileDataSource } from './sources/file';
import { PostgresDataSource } from './sources/postgres';
import type {
  GraphSnapshot,
  ReportType,
  RouteSubmission,
  StoredSubmission,
  SubmissionStatus,
  TransitReport,
} from './types';

export interface NewReport {
  targetType: 'node' | 'edge';
  targetId: string;
  reportType: ReportType;
  valueMinutes?: number;
  observedFareEtb?: number;
  observedAt?: string;
  userHash: string;
  trustWeight: number;
  idempotencyKey: string;
}

export interface SubmissionDecision {
  id: string;
  decision: Exclude<SubmissionStatus, 'pending'>;
  note?: string;
  expectedVersion?: number;
  actor: string;
}

export interface DataSource {
  kind: 'postgres' | 'file';
  getSnapshot(): Promise<GraphSnapshot>;
  createReport(input: NewReport): Promise<TransitReport>;
  createSubmission(
    input: RouteSubmission,
    submitterHash: string,
  ): Promise<StoredSubmission>;
  listSubmissions(status?: SubmissionStatus): Promise<StoredSubmission[]>;
  decideSubmission(input: SubmissionDecision): Promise<StoredSubmission>;
  health(): Promise<{
    ok: boolean;
    counts: { nodes: number; edges: number; reports: number; submissions: number };
    integrityErrors: number;
    integrityWarnings: number;
  }>;
}

let cachedDataSource: DataSource | undefined;

export async function getDataSource(): Promise<DataSource> {
  if (cachedDataSource) return cachedDataSource;

  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    cachedDataSource = new PostgresDataSource(databaseUrl);
  } else {
    cachedDataSource = await FileDataSource.create();
  }

  return cachedDataSource;
}
