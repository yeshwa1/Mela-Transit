import { fail, ok } from '@/lib/api-response';
import { getDataSource } from '@/lib/data-source';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const dataSource = await getDataSource();
    return ok({ dataSource: dataSource.kind, ...(await dataSource.health()) });
  } catch (error) {
    return fail(error);
  }
}
