import { z } from 'zod';

export const langSchema = z.enum(['en', 'am']);

export const transitNodeSchema = z
  .object({
    id: z
      .string()
      .min(1)
      .max(80)
      .regex(/^[a-z0-9_]+$/, 'node ids must be lowercase snake_case'),
    nameEn: z.string().trim().min(1).max(120),
    nameAm: z.string().trim().min(1).max(120),
    aliases: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    isMajorTransferHub: z.boolean().default(false),
    kind: z.enum(['tera', 'roundabout', 'bus_stop', 'lrt_station', 'landmark']),
    notesEn: z.string().trim().max(500).optional(),
    notesAm: z.string().trim().max(500).optional(),
    verifiedAt: z.string().datetime().optional(),
  })
  .strict();

export const transitEdgeSchema = z
  .object({
    id: z
      .string()
      .min(1)
      .max(120)
      .regex(/^[a-z0-9_-]+$/, 'edge ids must be lowercase, digits, _ or -'),
    mode: z.enum(['minibus', 'higer', 'sheger', 'anbessa', 'lrt']),
    lineLabel: z.string().trim().min(1).max(40).optional(),
    origin: z.string().min(1),
    destination: z.string().min(1),
    intermediate: z.array(z.string().min(1)).max(20).default([]),
    fareEtb: z.number().positive().max(1000),
    durationMins: z.number().int().min(1).max(240),
    boardingNotesEn: z.string().trim().min(1).max(500),
    boardingNotesAm: z.string().trim().min(1).max(500),
    conductorCallAm: z.string().trim().max(120).optional(),
    directional: z.boolean().default(true),
    active: z.boolean().default(true),
    source: z.enum(['seed', 'ambassador', 'community']).default('seed'),
    verifiedAt: z.string().datetime().optional(),
    version: z.number().int().min(1).default(1),
  })
  .strict();

export const transitReportSchema = z
  .object({
    id: z.string().uuid().optional(),
    targetType: z.enum(['node', 'edge']),
    targetId: z.string().min(1),
    reportType: z.enum([
      'queue_none',
      'queue_15',
      'queue_30',
      'no_taxis',
      'fare_mismatch',
      'road_closed',
      'tera_moved',
      'boarding_time',
    ]),
    valueMinutes: z.number().int().min(0).max(180).optional(),
    observedFareEtb: z.number().positive().max(1000).optional(),
    observedAt: z.string().datetime().optional(),
    userHash: z.string().min(16).max(128),
    trustWeight: z.number().min(0).max(5).default(1),
    createdAt: z.string().datetime().optional(),
  })
  .strict();

export const seedSchema = z
  .object({
    nodes: z.array(transitNodeSchema).min(1),
    edges: z.array(transitEdgeSchema).min(1),
  })
  .strict()
  .superRefine((data, ctx) => {
    const nodeIds = new Set<string>();
    for (const [index, node] of data.nodes.entries()) {
      if (nodeIds.has(node.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['nodes', index, 'id'],
          message: `Duplicate node id: ${node.id}`,
        });
      }
      nodeIds.add(node.id);
    }

    const edgeIds = new Set<string>();
    for (const [index, edge] of data.edges.entries()) {
      if (edgeIds.has(edge.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['edges', index, 'id'],
          message: `Duplicate edge id: ${edge.id}`,
        });
      }
      edgeIds.add(edge.id);

      if (edge.origin === edge.destination) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['edges', index, 'origin'],
          message: `Self loop is not allowed: ${edge.id}`,
        });
      }
      if (!nodeIds.has(edge.origin)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['edges', index, 'origin'],
          message: `Unknown origin node: ${edge.origin}`,
        });
      }
      if (!nodeIds.has(edge.destination)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['edges', index, 'destination'],
          message: `Unknown destination node: ${edge.destination}`,
        });
      }
      for (const [i, landmark] of edge.intermediate.entries()) {
        if (!nodeIds.has(landmark)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['edges', index, 'intermediate', i],
            message: `Unknown intermediate landmark: ${landmark}`,
          });
        }
      }
    }
  });

export const routeRequestSchema = z
  .object({
    start: z.string().trim().min(1).max(80),
    end: z.string().trim().min(1).max(80),
    lang: langSchema.default('en'),
    origin: z
      .object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
      })
      .strict()
      .optional(),
    destination: z
      .object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
      })
      .strict()
      .optional(),
  })
  .strict();

export const reportRequestSchema = z
  .object({
    targetType: z.enum(['node', 'edge']),
    targetId: z.string().trim().min(1).max(120),
    reportType: z.enum([
      'queue_none',
      'queue_15',
      'queue_30',
      'no_taxis',
      'fare_mismatch',
      'road_closed',
      'tera_moved',
      'boarding_time',
    ]),
    valueMinutes: z.number().int().min(0).max(180).optional(),
    observedFareEtb: z.number().positive().max(1000).optional(),
    observedAt: z.string().datetime().optional(),
    idempotencyKey: z.string().trim().min(8).max(120),
  })
  .strict()
  .superRefine((data, ctx) => {
    const queueTypes = ['queue_none', 'queue_15', 'queue_30', 'no_taxis'];
    if (
      queueTypes.includes(data.reportType) &&
      data.targetType !== 'node'
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['targetType'],
        message: 'Queue reports must target a node (tera/hub)',
      });
    }
    if (
      data.reportType === 'fare_mismatch' &&
      data.observedFareEtb === undefined
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['observedFareEtb'],
        message: 'fare_mismatch requires observedFareEtb',
      });
    }
    if (data.reportType === 'boarding_time') {
      if (data.targetType !== 'edge') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['targetType'],
          message: 'Boarding-time reports must target a transit edge',
        });
      }
      if (data.observedAt === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['observedAt'],
          message: 'boarding_time requires observedAt',
        });
      }
    }
  });

export const submissionRequestSchema = z
  .object({
    proposedEdge: transitEdgeSchema,
    note: z.string().trim().max(1000).optional(),
  })
  .strict();

export const adminDecisionSchema = z
  .object({
    id: z.string().uuid(),
    decision: z.enum(['approved', 'rejected']),
    note: z.string().trim().max(1000).optional(),
    expectedVersion: z.number().int().min(1).optional(),
  })
  .strict();

export function parseOrThrow<T>(schema: z.ZodType<T>, value: unknown): T {
  return schema.parse(value);
}
