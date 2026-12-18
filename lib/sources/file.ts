import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  DataSource,
  NewReport,
  SubmissionDecision,
} from '../data-source';
import { HttpError } from '../http-error';
import { assertGraphIntegrity, assertNoErrors } from '../integrity';
import { seedSchema, transitEdgeSchema } from '../validation';
import type {
  GraphSnapshot,
  RouteSubmission,
  StoredSubmission,
  SubmissionStatus,
  TransitReport,
} from '../types';

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_REPORTS_PER_MINUTE = 1;

type ReportWithKey = TransitReport & { idempotencyKey?: string };

export class FileDataSource implements DataSource {
  readonly kind = 'file' as const;

  private readonly submissions: StoredSubmission[] = [];

  private constructor(private readonly snapshot: GraphSnapshot) {}

  static async create(): Promise<FileDataSource> {
    const raw = await readFile(
      path.join(process.cwd(), 'data', 'seed.json'),
      'utf8',
    );
    const parsed = seedSchema.parse(JSON.parse(raw));
    const snapshot: GraphSnapshot = { ...parsed, reports: [] };
    assertNoErrors(assertGraphIntegrity(snapshot), 'seed.json');
    return new FileDataSource(snapshot);
  }

  async getSnapshot(): Promise<GraphSnapshot> {
    return {
      nodes: [...this.snapshot.nodes],
      edges: [...this.snapshot.edges],
      reports: [...this.snapshot.reports],
    };
  }

  private targetExists(targetType: 'node' | 'edge', targetId: string): boolean {
    return targetType === 'node'
      ? this.snapshot.nodes.some((node) => node.id === targetId)
      : this.snapshot.edges.some((edge) => edge.id === targetId);
  }

  async createReport(input: NewReport): Promise<TransitReport> {
    if (!this.targetExists(input.targetType, input.targetId)) {
      throw new HttpError(404, `Unknown ${input.targetType}: ${input.targetId}`);
    }

    const duplicate = this.snapshot.reports.find(
      (report) => (report as ReportWithKey).idempotencyKey === input.idempotencyKey,
    );
    if (duplicate) return duplicate;

    const now = Date.now();
    const recentCount = this.snapshot.reports.filter(
      (report) =>
        report.userHash === input.userHash &&
        report.targetId === input.targetId &&
        report.reportType === input.reportType &&
        now - Date.parse(report.createdAt) < RATE_LIMIT_WINDOW_MS,
    ).length;
    if (recentCount >= MAX_REPORTS_PER_MINUTE) {
      throw new HttpError(429, 'Too many similar reports. Try again shortly.');
    }

    const report: ReportWithKey = {
      id: randomUUID(),
      targetType: input.targetType,
      targetId: input.targetId,
      reportType: input.reportType,
      valueMinutes: input.valueMinutes,
      observedFareEtb: input.observedFareEtb,
      observedAt: input.observedAt,
      userHash: input.userHash,
      trustWeight: input.trustWeight,
      createdAt: new Date(now).toISOString(),
      idempotencyKey: input.idempotencyKey,
    };
    this.snapshot.reports.push(report);
    return report;
  }

  async createSubmission(
    input: RouteSubmission,
    submitterHash: string,
  ): Promise<StoredSubmission> {
    const edge = transitEdgeSchema.parse(input.proposedEdge);
    if (this.snapshot.edges.some((existing) => existing.id === edge.id)) {
      throw new HttpError(409, `Edge id already exists: ${edge.id}`);
    }

    const candidate = await this.getSnapshot();
    candidate.edges.push(edge);
    assertNoErrors(assertGraphIntegrity(candidate), 'submitted edge');

    const submission: StoredSubmission = {
      id: randomUUID(),
      proposedEdge: edge,
      note: input.note,
      submitterHash,
      status: 'pending',
      version: 1,
      createdAt: new Date().toISOString(),
    };
    this.submissions.push(submission);
    return submission;
  }

  async listSubmissions(status?: SubmissionStatus): Promise<StoredSubmission[]> {
    return this.submissions
      .filter((submission) => !status || submission.status === status)
      .map((submission) => ({ ...submission }));
  }

  async decideSubmission(input: SubmissionDecision): Promise<StoredSubmission> {
    const submission = this.submissions.find((item) => item.id === input.id);
    if (!submission) throw new HttpError(404, 'Submission not found');
    if (submission.status !== 'pending') {
      throw new HttpError(409, 'Submission has already been decided');
    }
    if (
      input.expectedVersion !== undefined &&
      input.expectedVersion !== submission.version
    ) {
      throw new HttpError(409, 'Submission was changed by another moderator');
    }

    if (input.decision === 'approved') {
      const edge = transitEdgeSchema.parse(submission.proposedEdge);
      if (this.snapshot.edges.some((existing) => existing.id === edge.id)) {
        throw new HttpError(409, `Edge id already exists: ${edge.id}`);
      }
      const candidate = await this.getSnapshot();
      candidate.edges.push(edge);
      assertNoErrors(assertGraphIntegrity(candidate), 'approved edge');
      this.snapshot.edges.push({
        ...edge,
        source: 'community',
        verifiedAt: new Date().toISOString(),
      });
    }

    submission.status = input.decision;
    submission.version += 1;
    submission.decidedAt = new Date().toISOString();
    submission.decidedBy = input.actor;
    return { ...submission };
  }

  async health() {
    const issues = assertGraphIntegrity(this.snapshot);
    return {
      ok: issues.every((issue) => issue.severity !== 'error'),
      counts: {
        nodes: this.snapshot.nodes.length,
        edges: this.snapshot.edges.length,
        reports: this.snapshot.reports.length,
        submissions: this.submissions.length,
      },
      integrityErrors: issues.filter((issue) => issue.severity === 'error').length,
      integrityWarnings: issues.filter((issue) => issue.severity === 'warning').length,
    };
  }
}
