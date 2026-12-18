import { fail, ok, readJson } from '@/lib/api-response';
import { assertAdmin, userHashFromRequest } from '@/lib/auth';
import { getDataSource } from '@/lib/data-source';
import { adminDecisionSchema } from '@/lib/validation';
import type { SubmissionStatus } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    assertAdmin(request);
    const url = new URL(request.url);
    const raw = url.searchParams.get('status');
    const status =
      raw === 'pending' || raw === 'approved' || raw === 'rejected'
        ? (raw as SubmissionStatus)
        : undefined;
    const dataSource = await getDataSource();
    return ok(await dataSource.listSubmissions(status));
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  try {
    assertAdmin(request);
    const input = adminDecisionSchema.parse(await readJson(request));
    const dataSource = await getDataSource();
    const submission = await dataSource.decideSubmission({
      id: input.id,
      decision: input.decision,
      note: input.note,
      expectedVersion: input.expectedVersion,
      actor: userHashFromRequest(request),
    });
    return ok(submission);
  } catch (error) {
    return fail(error);
  }
}
