import { HttpError } from './http-error';
import { assertGraphIntegrity, assertNoErrors } from './integrity';
import { buildAdjacency, type DirectionalEdge } from './graph';
import { aggregateQueue } from './queue';
import type {
  Lang,
  QueueLevel,
  QueueSummary,
  RouteLabel,
  RouteOption,
  RouteRequest,
  RouteResult,
  TransitNode,
  TransitReport,
} from './types';

interface Weights {
  time: number;
  fare: number;
  transfer: number;
  queue: number;
  hub: number;
}

const FASTEST_WEIGHTS: Weights = {
  time: 1,
  fare: 0.6,
  transfer: 5,
  queue: 1,
  hub: 0.5,
};

const PROFILES: Record<RouteLabel, Weights> = {
  fastest: FASTEST_WEIGHTS,
  cheapest: { ...FASTEST_WEIGHTS, time: 0.4, fare: 14, transfer: 10 },
  fewest_transfers: { ...FASTEST_WEIGHTS, transfer: 60, fare: 4 },
};

const LABEL_ORDER: RouteLabel[] = ['fastest', 'cheapest', 'fewest_transfers'];

interface RouteState {
  node: string;
  lineKey: string | null;
  transfers: number;
}

interface HeapItem {
  key: string;
  cost: number;
}

class MinHeap {
  private items: HeapItem[] = [];

  get size(): number {
    return this.items.length;
  }

  push(item: HeapItem): void {
    this.items.push(item);
    let index = this.items.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (this.items[parent].cost <= this.items[index].cost) break;
      [this.items[parent], this.items[index]] = [
        this.items[index],
        this.items[parent],
      ];
      index = parent;
    }
  }

  pop(): HeapItem | undefined {
    if (this.items.length === 0) return undefined;
    const root = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      let index = 0;
      while (true) {
        const left = index * 2 + 1;
        const right = index * 2 + 2;
        let smallest = index;
        if (left < this.items.length && this.items[left].cost < this.items[smallest].cost) {
          smallest = left;
        }
        if (right < this.items.length && this.items[right].cost < this.items[smallest].cost) {
          smallest = right;
        }
        if (smallest === index) break;
        [this.items[index], this.items[smallest]] = [
          this.items[smallest],
          this.items[index],
        ];
        index = smallest;
      }
    }
    return root;
  }
}

function stateKey(state: RouteState): string {
  return `${state.node}|${state.lineKey ?? 'start'}|${state.transfers}`;
}

function reconstruct(
  endKey: string,
  previous: Map<string, { key: string; edge: DirectionalEdge }>,
): DirectionalEdge[] {
  const path: DirectionalEdge[] = [];
  let key = endKey;
  while (previous.has(key)) {
    const step = previous.get(key)!;
    path.push(step.edge);
    key = step.key;
  }
  return path.reverse();
}

function dijkstra(
  adjacency: Map<string, DirectionalEdge[]>,
  nodeById: Map<string, TransitNode>,
  startId: string,
  endId: string,
  weights: Weights,
  queueByNode: Map<string, QueueSummary>,
): DirectionalEdge[] | null {
  const distances = new Map<string, number>();
  const states = new Map<string, RouteState>();
  const previous = new Map<string, { key: string; edge: DirectionalEdge }>();
  const heap = new MinHeap();

  const start: RouteState = { node: startId, lineKey: null, transfers: 0 };
  const startKeyValue = stateKey(start);
  distances.set(startKeyValue, 0);
  states.set(startKeyValue, start);
  heap.push({ key: startKeyValue, cost: 0 });

  while (heap.size > 0) {
    const current = heap.pop()!;
    const knownCost = distances.get(current.key) ?? Number.POSITIVE_INFINITY;
    if (current.cost > knownCost + 1e-9) continue;

    const state = states.get(current.key)!;
    if (state.node === endId) return reconstruct(current.key, previous);

    for (const edge of adjacency.get(state.node) ?? []) {
      const changingLine = state.lineKey !== null && state.lineKey !== edge.lineKey;
      const nextTransfers = state.transfers + (changingLine ? 1 : 0);
      if (nextTransfers > 2) continue;

      const queue = queueByNode.get(edge.from);
      const queueMinutes = queue?.estimatedMinutes ?? 0;
      const effectiveMinutes = edge.durationMins + queueMinutes * weights.queue;
      const destinationHub = nodeById.get(edge.to)?.isMajorTransferHub ? 1 : 0;

      const costDelta =
        weights.time * effectiveMinutes +
        weights.fare * edge.fareEtb +
        (changingLine ? weights.transfer : 0) -
        weights.hub * destinationHub;

      const nextState: RouteState = {
        node: edge.to,
        lineKey: edge.lineKey,
        transfers: nextTransfers,
      };
      const nextKey = stateKey(nextState);
      const nextCost = knownCost + costDelta;

      if (nextCost + 1e-9 < (distances.get(nextKey) ?? Number.POSITIVE_INFINITY)) {
        distances.set(nextKey, nextCost);
        states.set(nextKey, nextState);
        previous.set(nextKey, { key: current.key, edge });
        heap.push({ key: nextKey, cost: nextCost });
      }
    }
  }

  return null;
}

function distanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const R = 6_371_000;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function queueText(lang: Lang, level: QueueLevel): string {
  const en: Record<QueueLevel, string> = {
    unknown: 'No queue data yet',
    none: 'No queue reported',
    light: 'Short queue',
    moderate: 'Moderate queue',
    heavy: 'Long queue / no taxis',
  };
  const am: Record<QueueLevel, string> = {
    unknown: 'የሰፈራ መረጃ የለም',
    none: 'ሰፈራ የለም ተብሏል',
    light: 'አጭር ሰፈራ',
    moderate: 'መካከለኛ ሰፈራ',
    heavy: 'ረጅም ሰፈራ / መኪና የለም',
  };
  return lang === 'am' ? am[level] : en[level];
}

function latestObservedBoardingAt(
  reports: TransitReport[],
  edgeId: string,
  nodeId: string,
  now: number,
): string | undefined {
  const windowMs = 24 * 60 * 60 * 1000;
  const latest = reports
    .filter(
      (report) =>
        report.reportType === 'boarding_time' &&
        report.observedAt &&
        ((report.targetType === 'edge' && report.targetId === edgeId) ||
          (report.targetType === 'node' && report.targetId === nodeId)),
    )
    .map((report) => Date.parse(report.observedAt!))
    .filter(
      (timestamp) =>
        Number.isFinite(timestamp) &&
        now - timestamp <= windowMs &&
        timestamp <= now + 10 * 60 * 1000,
    )
    .sort((a, b) => b - a)[0];

  return latest === undefined ? undefined : new Date(latest).toISOString();
}

function buildOption(
  path: DirectionalEdge[],
  label: RouteLabel,
  request: RouteRequest,
  nodeById: Map<string, TransitNode>,
  queueByNode: Map<string, QueueSummary>,
  reports: TransitReport[],
  now: number,
): RouteOption {
  const lang = request.lang ?? 'en';
  const legs: RouteOption['legs'] = [];
  const warningsEn: string[] = [];
  const warningsAm: string[] = [];
  const signature = path.map((edge) => edge.id).join('>');

  if (request.origin && path.length > 0) {
    const firstNode = nodeById.get(path[0].from)!;
    const meters = distanceMeters(request.origin, firstNode);
    if (meters > 40) {
      const minutes = Math.min(12, Math.max(1, Math.ceil(meters / 80)));
      legs.push({
        type: 'walk',
        fromLabelEn: 'You are here',
        fromLabelAm: 'እዚህ አለዎት',
        toNodeId: firstNode.id,
        toLabelEn: firstNode.nameEn,
        toLabelAm: firstNode.nameAm,
        distanceMeters: Math.round(meters),
        minutes,
        instructionEn: `Walk ${Math.round(meters)} m to ${firstNode.nameEn}.`,
        instructionAm: `${Math.round(meters)} ሜትር ወደ ${firstNode.nameAm} ይራመዱ።`,
      });
      if (meters > 1200) {
        warningsEn.push('Walk to the first boarding point is over 1.2 km.');
        warningsAm.push('ወደ መጀመሪያ መሳፈሪያ ከ1.2 ኪ.ሜ በላይ መራመድ አለብዎት።');
      }
    }
  }

  let transfers = 0;
  let previousLineKey: string | null = null;
  let strongestQueue: QueueLevel = 'unknown';
  let queueNodeName: string | undefined;

  for (const edge of path) {
    if (previousLineKey !== null && previousLineKey !== edge.lineKey) {
      transfers += 1;
    }
    previousLineKey = edge.lineKey;

    const from = nodeById.get(edge.from)!;
    const to = nodeById.get(edge.to)!;
    const queue = queueByNode.get(edge.from) ?? {
      level: 'unknown' as QueueLevel,
      estimatedMinutes: 0,
      reportCount: 0,
    };
    const queueRank: Record<QueueLevel, number> = {
      unknown: 0,
      none: 1,
      light: 2,
      moderate: 3,
      heavy: 4,
    };
    if (queueRank[queue.level] > queueRank[strongestQueue]) {
      strongestQueue = queue.level;
      queueNodeName = from.nameEn;
    }

    legs.push({
      type: 'transit',
      edgeId: edge.id,
      mode: edge.mode,
      lineLabel: edge.lineLabel,
      fromNodeId: from.id,
      toNodeId: to.id,
      fromLabelEn: from.nameEn,
      fromLabelAm: from.nameAm,
      toLabelEn: to.nameEn,
      toLabelAm: to.nameAm,
      fromLat: from.lat,
      fromLng: from.lng,
      toLat: to.lat,
      toLng: to.lng,
      fareEtb: edge.fareEtb,
      durationMins: edge.durationMins,
      effectiveMinutes: edge.durationMins + queue.estimatedMinutes,
      boardingNotesEn: edge.boardingNotesEn,
      boardingNotesAm: edge.boardingNotesAm,
      conductorCallAm: edge.conductorCallAm,
      queue,
      observedBoardingAt: latestObservedBoardingAt(
        reports,
        edge.id,
        from.id,
        now,
      ),
    });

    if (!edge.verifiedAt) {
      warningsEn.push(`${to.nameEn}: community-reported — verify locally.`);
      warningsAm.push(`${to.nameAm}: በማህበረሰብ የተገለጸ — በአካባቢው ያረጋግጡ።`);
    }
  }

  if (request.destination && path.length > 0) {
    const lastNode = nodeById.get(path[path.length - 1].to)!;
    const meters = distanceMeters(lastNode, request.destination);
    if (meters > 40) {
      const minutes = Math.min(12, Math.max(1, Math.ceil(meters / 80)));
      legs.push({
        type: 'walk',
        fromLabelEn: lastNode.nameEn,
        fromLabelAm: lastNode.nameAm,
        toNodeId: 'destination',
        toLabelEn: 'Destination',
        toLabelAm: 'መድረሻ',
        distanceMeters: Math.round(meters),
        minutes,
        instructionEn: `Walk ${Math.round(meters)} m to your destination.`,
        instructionAm: `${Math.round(meters)} ሜትር ወደ መድረሻዎ ይራመዱ።`,
      });
    }
  }

  const totalFareEtb = path.reduce((sum, edge) => sum + edge.fareEtb, 0);
  const totalMinutes = legs.reduce(
    (sum, leg) => sum + (leg.type === 'walk' ? leg.minutes : leg.effectiveMinutes),
    0,
  );
  const score =
    totalMinutes + totalFareEtb * FASTEST_WEIGHTS.fare + transfers * FASTEST_WEIGHTS.transfer;

  const hour = new Date(now).getHours();
  if (hour >= 22 || hour < 5) {
    warningsEn.push('Minibuses are rare late at night. Check before you go.');
    warningsAm.push('በምሽት ማይክሮባሶች ጥቂት ናቸው። ከመሄድዎ በፊት ያረጋግጡ።');
  }

  let queueNoteEn: string | undefined;
  let queueNoteAm: string | undefined;
  if (strongestQueue === 'moderate' || strongestQueue === 'heavy') {
    queueNoteEn = `${queueText('en', strongestQueue)} reported at ${queueNodeName ?? 'your boarding point'}.`;
    queueNoteAm = `በ${queueNodeName ?? 'መሳፈሪያዎ'} ${queueText('am', strongestQueue)} ተገልጿል።`;
  }

  return {
    id: `route-${signature}-${label}`,
    label,
    labels: [label],
    legs,
    totalFareEtb,
    totalMinutes,
    transfers,
    score,
    queueNoteEn,
    queueNoteAm,
    warningsEn: [...new Set(warningsEn)],
    warningsAm: [...new Set(warningsAm)],
  };
}

export function findRoutes(
  snapshot: Parameters<typeof assertGraphIntegrity>[0],
  request: RouteRequest,
  now = Date.now(),
  dataSource: 'postgres' | 'file' = 'file',
): RouteResult {
  assertNoErrors(assertGraphIntegrity(snapshot));

  const nodeById = new Map(snapshot.nodes.map((node) => [node.id, node]));
  const start = nodeById.get(request.start);
  const end = nodeById.get(request.end);

  if (!start || !end) {
    throw new HttpError(
      404,
      `Unknown landmark: ${!start ? request.start : request.end}`,
    );
  }
  if (start.id === end.id) {
    throw new HttpError(400, 'Start and destination must be different');
  }

  const queueByNode = new Map<string, QueueSummary>();
  for (const node of snapshot.nodes) {
    const queue = aggregateQueue(snapshot.reports, node.id, now);
    if (queue.reportCount > 0) queueByNode.set(node.id, queue);
  }

  const adjacency = buildAdjacency(snapshot);
  const candidates: Array<{ label: RouteLabel; path: DirectionalEdge[] }> = [];

  for (const label of LABEL_ORDER) {
    const path = dijkstra(
      adjacency,
      nodeById,
      start.id,
      end.id,
      PROFILES[label],
      queueByNode,
    );
    if (path) candidates.push({ label, path });
  }

  if (candidates.length === 0) {
    throw new HttpError(
      404,
      'No route found within 2 transfers',
      { hint: 'Try a nearby major hub such as Mexico, Megenagna or Tor Hailoch.' },
    );
  }

  const merged = new Map<string, RouteOption>();
  for (const { label, path } of candidates) {
    const option = buildOption(
      path,
      label,
      request,
      nodeById,
      queueByNode,
      snapshot.reports,
      now,
    );
    const signature = path.map((edge) => edge.id).join('>');
    const existing = merged.get(signature);
    if (existing) {
      for (const existingLabel of existing.labels) option.labels.push(existingLabel);
      option.labels = [...new Set(option.labels)];
      option.warningsEn = [...new Set([...option.warningsEn, ...existing.warningsEn])];
      option.warningsAm = [...new Set([...option.warningsAm, ...existing.warningsAm])];
      option.id = `route-${signature}`;
    }
    merged.set(signature, option);
  }

  const options = [...merged.values()].map((option) => ({
    ...option,
    label: LABEL_ORDER.find((label) => option.labels.includes(label)) ?? option.label,
    labels: LABEL_ORDER.filter((label) => option.labels.includes(label)),
  }));

  options.sort((a, b) => LABEL_ORDER.indexOf(a.label) - LABEL_ORDER.indexOf(b.label));

  return {
    start,
    end,
    options,
    generatedAt: new Date(now).toISOString(),
    dataSource,
  };
}
