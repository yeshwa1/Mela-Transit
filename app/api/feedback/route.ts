import { z } from 'zod';
import { fail, ok, readJson } from '@/lib/api-response';
import { userHashFromRequest } from '@/lib/auth';
import { getDataSource } from '@/lib/data-source';
import { HttpError } from '@/lib/http-error';
import type { TransitReport } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const feedbackSchema = z
  .object({
    edgeId: z.string().min(1),
    fareMatched: z.boolean(),
    observedFareEtb: z.number().positive().max(1000).optional(),
    observedAt: z.string().datetime().optional(),
    waitMinutes: z.number().int().min(0).max(180),
    idempotencyKey: z.string().trim().min(8).max(120),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!data.fareMatched && data.observedFareEtb === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['observedFareEtb'],
        message: 'observedFareEtb is required when fareMatched is false',
      });
    }
  });

export async function POST(request: Request) {
  try {
    const input = feedbackSchema.parse(await readJson(request));
    const dataSource = await getDataSource();
    const { edges } = await dataSource.getSnapshot();
    const edge = edges.find((item) => item.id === input.edgeId);
    if (!edge) throw new HttpError(404, `Unknown edge: ${input.edgeId}`);

    const userHash = userHashFromRequest(request);
    const reports: TransitReport[] = [];

    if (!input.fareMatched) {
      reports.push(
        await dataSource.createReport({
          targetType: 'edge',
          targetId: edge.id,
          reportType: 'fare_mismatch',
          observedFareEtb: input.observedFareEtb,
          observedAt: input.observedAt,
          userHash,
          trustWeight: 1,
          idempotencyKey: `${input.idempotencyKey}-fare`,
        }),
      );
    }

    const queueType =
      input.waitMinutes < 5
        ? 'queue_none'
        : input.waitMinutes <= 15
          ? 'queue_15'
          : 'queue_30';
    reports.push(
      await dataSource.createReport({
        targetType: 'node',
        targetId: edge.origin,
        reportType: queueType,
        valueMinutes: input.waitMinutes,
        observedAt: input.observedAt,
        userHash,
        trustWeight: 1,
        idempotencyKey: `${input.idempotencyKey}-wait`,
      }),
    );

    if (input.observedAt) {
      reports.push(
        await dataSource.createReport({
          targetType: 'edge',
          targetId: edge.id,
          reportType: 'boarding_time',
          observedAt: input.observedAt,
          userHash,
          trustWeight: 1,
          idempotencyKey: `${input.idempotencyKey}-boarded`,
        }),
      );
    }

    return ok({ reports }, 201);
  } catch (error) {
    return fail(error);
  }
}
