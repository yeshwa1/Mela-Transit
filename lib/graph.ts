import type { GraphSnapshot, TransitEdge, TransitNode } from './types';

export interface DirectionalEdge extends TransitEdge {
  from: string;
  to: string;
  lineKey: string;
}

export function lineKeyFor(edge: TransitEdge): string {
  return `${edge.mode}:${edge.lineLabel ?? edge.id}`;
}

export function buildAdjacency(
  snapshot: GraphSnapshot,
): Map<string, DirectionalEdge[]> {
  const adjacency = new Map<string, DirectionalEdge[]>();
  const nodeById = new Map(snapshot.nodes.map((node) => [node.id, node]));

  function push(from: string, edge: DirectionalEdge): void {
    if (!nodeById.has(from)) return;
    const list = adjacency.get(from) ?? [];
    list.push(edge);
    adjacency.set(from, list);
  }

  for (const edge of snapshot.edges) {
    if (!edge.active) continue;
    const forward: DirectionalEdge = {
      ...edge,
      from: edge.origin,
      to: edge.destination,
      lineKey: lineKeyFor(edge),
    };
    push(edge.origin, forward);

    if (!edge.directional) {
      const reverse: DirectionalEdge = {
        ...edge,
        from: edge.destination,
        to: edge.origin,
        lineKey: lineKeyFor(edge),
        boardingNotesEn: `Board on the ${nodeById.get(edge.destination)?.nameEn ?? edge.destination} side.`,
        boardingNotesAm: `በ${nodeById.get(edge.destination)?.nameAm ?? edge.destination} በኩል ይሳፈሩ።`,
      };
      push(edge.destination, reverse);
    }
  }

  return adjacency;
}
