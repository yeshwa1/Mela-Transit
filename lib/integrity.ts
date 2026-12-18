import type { GraphSnapshot, TransitEdge, TransitNode } from './types';

export interface IntegrityIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
}

function haversineMeters(
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number,
): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const R = 6_371_000;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function assertGraphIntegrity(snapshot: GraphSnapshot): IntegrityIssue[] {
  const issues: IntegrityIssue[] = [];
  const nodeIds = new Set<string>();
  const nodeById = new Map<string, TransitNode>();

  for (const node of snapshot.nodes) {
    if (nodeIds.has(node.id)) {
      issues.push({
        severity: 'error',
        code: 'DUPLICATE_NODE',
        message: `Duplicate node id: ${node.id}`,
      });
    }
    nodeIds.add(node.id);
    nodeById.set(node.id, node);

    if (!Number.isFinite(node.lat) || !Number.isFinite(node.lng)) {
      issues.push({
        severity: 'error',
        code: 'INVALID_COORDINATES',
        message: `Invalid coordinates on node: ${node.id}`,
      });
    }
    if (!node.nameEn.trim() || !node.nameAm.trim()) {
      issues.push({
        severity: 'error',
        code: 'MISSING_BILINGUAL_NAME',
        message: `Node missing English or Amharic name: ${node.id}`,
      });
    }
  }

  const edgeIds = new Set<string>();
  for (const edge of snapshot.edges) {
    if (edgeIds.has(edge.id)) {
      issues.push({
        severity: 'error',
        code: 'DUPLICATE_EDGE',
        message: `Duplicate edge id: ${edge.id}`,
      });
    }
    edgeIds.add(edge.id);

    if (edge.origin === edge.destination) {
      issues.push({
        severity: 'error',
        code: 'SELF_LOOP',
        message: `Self-loop edge: ${edge.id}`,
      });
    }
    if (!nodeIds.has(edge.origin)) {
      issues.push({
        severity: 'error',
        code: 'DANGLING_ORIGIN',
        message: `Edge ${edge.id} has unknown origin ${edge.origin}`,
      });
    }
    if (!nodeIds.has(edge.destination)) {
      issues.push({
        severity: 'error',
        code: 'DANGLING_DESTINATION',
        message: `Edge ${edge.id} has unknown destination ${edge.destination}`,
      });
    }
    if (edge.fareEtb <= 0 || edge.durationMins <= 0) {
      issues.push({
        severity: 'error',
        code: 'NON_POSITIVE_EDGE_VALUE',
        message: `Edge ${edge.id} must have positive fare and duration`,
      });
    }
    if (!edge.boardingNotesEn.trim() || !edge.boardingNotesAm.trim()) {
      issues.push({
        severity: 'error',
        code: 'MISSING_BOARDING_NOTES',
        message: `Edge ${edge.id} missing bilingual boarding notes`,
      });
    }

    const origin = nodeById.get(edge.origin);
    const destination = nodeById.get(edge.destination);
    if (origin && destination) {
      const straightLineKm =
        haversineMeters(origin.lat, origin.lng, destination.lat, destination.lng) /
        1000;
      const impliedKmh = (straightLineKm / edge.durationMins) * 60;
      if (impliedKmh > 90) {
        issues.push({
          severity: 'warning',
          code: 'UNREALISTIC_DURATION',
          message: `Edge ${edge.id} implies ${impliedKmh.toFixed(0)} km/h straight-line speed`,
        });
      }
      if (edge.fareEtb > Math.max(20, straightLineKm * 8 + 10)) {
        issues.push({
          severity: 'warning',
          code: 'HIGH_FARE',
          message: `Edge ${edge.id} fare ${edge.fareEtb} ETB looks high for ${straightLineKm.toFixed(1)} km`,
        });
      }
    }
  }

  const reachable = new Set<string>();
  if (snapshot.nodes.length > 0) {
    const adjacency = new Map<string, string[]>();
    for (const edge of snapshot.edges) {
      if (!adjacency.has(edge.origin)) adjacency.set(edge.origin, []);
      adjacency.get(edge.origin)!.push(edge.destination);
      if (!edge.directional) {
        if (!adjacency.has(edge.destination)) adjacency.set(edge.destination, []);
        adjacency.get(edge.destination)!.push(edge.origin);
      }
    }
    const [first] = snapshot.nodes;
    const queue = [first.id];
    reachable.add(first.id);
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const next of adjacency.get(current) ?? []) {
        if (!reachable.has(next)) {
          reachable.add(next);
          queue.push(next);
        }
      }
    }
    // Only warn: the city graph may legitimately have isolated mapped landmarks.
    if (reachable.size < snapshot.nodes.length) {
      issues.push({
        severity: 'warning',
        code: 'DISCONNECTED_NODES',
        message: `${snapshot.nodes.length - reachable.size} node(s) not reachable from ${first.id}`,
      });
    }
  }

  return issues;
}

export function assertNoErrors(
  issues: IntegrityIssue[],
  context = 'graph',
): void {
  const errors = issues.filter((issue) => issue.severity === 'error');
  if (errors.length > 0) {
    throw new Error(
      `${context} integrity failed:\n${errors.map((e) => `- ${e.message}`).join('\n')}`,
    );
  }
}

export function edgeSignature(edge: TransitEdge): string {
  return `${edge.mode}:${edge.lineLabel ?? edge.id}:${edge.origin}->${edge.destination}`;
}
