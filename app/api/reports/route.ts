import { fail, ok, readJson } from '@/lib/api-response';
import { userHashFromRequest } from '@/lib/auth';
import { getDataSource } from '@/lib/data-source';
import { reportRequestSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const input = reportRequestSchema.parse(await readJson(request));
    const dataSource = await getDataSource();
    const report = await dataSource.createReport({
      ...input,
      userHash: userHashFromRequest(request),
      trustWeight: 1,
    });
    return ok(report, 201);
  } catch (error) {
    return fail(error);
  }
}
