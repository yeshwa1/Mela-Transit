export type Lang = 'en' | 'am';

export type TransitMode = 'minibus' | 'higer' | 'sheger' | 'anbessa' | 'lrt';

export type NodeKind =
  | 'tera'
  | 'roundabout'
  | 'bus_stop'
  | 'lrt_station'
  | 'landmark';

export type ReportType =
  | 'queue_none'
  | 'queue_15'
  | 'queue_30'
  | 'no_taxis'
  | 'fare_mismatch'
  | 'road_closed'
  | 'tera_moved'
  | 'boarding_time';

export type SubmissionStatus = 'pending' | 'approved' | 'rejected';

export interface TransitNode {
  id: string;
  nameEn: string;
  nameAm: string;
  aliases: string[];
  lat: number;
  lng: number;
  isMajorTransferHub: boolean;
  kind: NodeKind;
  notesEn?: string;
  notesAm?: string;
  verifiedAt?: string;
}

export interface TransitEdge {
  id: string;
  mode: TransitMode;
  lineLabel?: string;
  origin: string;
  destination: string;
  intermediate: string[];
  fareEtb: number;
  durationMins: number;
  boardingNotesEn: string;
  boardingNotesAm: string;
  conductorCallAm?: string;
  directional: boolean;
  active: boolean;
  source: 'seed' | 'ambassador' | 'community';
  verifiedAt?: string;
  version: number;
}

export interface TransitReport {
  id: string;
  targetType: 'node' | 'edge';
  targetId: string;
  reportType: ReportType;
  valueMinutes?: number;
  observedFareEtb?: number;
  observedAt?: string;
  userHash: string;
  trustWeight: number;
  createdAt: string;
}

export interface GraphSnapshot {
  nodes: TransitNode[];
  edges: TransitEdge[];
  reports: TransitReport[];
}

export interface RouteRequest {
  start: string;
  end: string;
  lang?: Lang;
  origin?: { lat: number; lng: number };
  destination?: { lat: number; lng: number };
}

export type QueueLevel = 'unknown' | 'none' | 'light' | 'moderate' | 'heavy';

export interface QueueSummary {
  level: QueueLevel;
  estimatedMinutes: number;
  reportCount: number;
  updatedAt?: string;
}

export interface WalkLeg {
  type: 'walk';
  fromLabelEn: string;
  fromLabelAm: string;
  toNodeId: string;
  toLabelEn: string;
  toLabelAm: string;
  distanceMeters: number;
  minutes: number;
  instructionEn: string;
  instructionAm: string;
}

export interface TransitLeg {
  type: 'transit';
  edgeId: string;
  mode: TransitMode;
  lineLabel?: string;
  fromNodeId: string;
  toNodeId: string;
  fromLabelEn: string;
  fromLabelAm: string;
  toLabelEn: string;
  toLabelAm: string;
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
  fareEtb: number;
  durationMins: number;
  effectiveMinutes: number;
  boardingNotesEn: string;
  boardingNotesAm: string;
  conductorCallAm?: string;
  queue: QueueSummary;
  observedBoardingAt?: string;
}

export type RouteLeg = WalkLeg | TransitLeg;

export type RouteLabel = 'fastest' | 'cheapest' | 'fewest_transfers';

export interface RouteOption {
  id: string;
  label: RouteLabel;
  labels: RouteLabel[];
  legs: RouteLeg[];
  totalFareEtb: number;
  totalMinutes: number;
  transfers: number;
  score: number;
  queueNoteEn?: string;
  queueNoteAm?: string;
  warningsEn: string[];
  warningsAm: string[];
}

export interface RouteResult {
  start: TransitNode;
  end: TransitNode;
  options: RouteOption[];
  generatedAt: string;
  dataSource: 'postgres' | 'file';
}

export interface RouteSubmission {
  proposedEdge: TransitEdge;
  note?: string;
}

export interface StoredSubmission {
  id: string;
  proposedEdge: TransitEdge;
  note?: string;
  submitterHash: string;
  status: SubmissionStatus;
  version: number;
  createdAt: string;
  decidedAt?: string;
  decidedBy?: string;
}
