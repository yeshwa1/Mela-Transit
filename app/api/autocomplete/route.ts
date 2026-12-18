import { ok, fail } from '@/lib/api-response';
import { getDataSource } from '@/lib/data-source';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const query = (url.searchParams.get('q') ?? '').trim().toLocaleLowerCase();
    const lang = url.searchParams.get('lang') === 'am' ? 'am' : 'en';

    if (!query) return ok([]);

    const dataSource = await getDataSource();
    const { nodes } = await dataSource.getSnapshot();

    const scored = nodes
      .map((node) => {
        const candidates = [node.nameEn, node.nameAm, ...node.aliases];
        let score = 0;

        for (const candidate of candidates) {
          const value = candidate.toLocaleLowerCase();
          if (value === query) score = Math.max(score, 100);
          else if (value.startsWith(query)) score = Math.max(score, 60);
          else if (value.includes(query)) score = Math.max(score, 30);
        }

        if (node.isMajorTransferHub) score += 10;
        return { node, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);

    return ok(
      scored.map(({ node }) => ({
        id: node.id,
        nameEn: node.nameEn,
        nameAm: node.nameAm,
        isMajorTransferHub: node.isMajorTransferHub,
        label: lang === 'am' ? node.nameAm : node.nameEn,
      })),
    );
  } catch (error) {
    return fail(error);
  }
}
