import { fail, ok, readJson } from '@/lib/api-response';
import { getDataSource } from '@/lib/data-source';
import { findRoutes } from '@/lib/routing';
import { routeRequestSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const input = routeRequestSchema.parse(await readJson(request));
    const dataSource = await getDataSource();
    const snapshot = await dataSource.getSnapshot();
    const result = findRoutes(snapshot, input, Date.now(), dataSource.kind);
    return ok(result);
  } catch (error) {
    return fail(error);
  }
}
