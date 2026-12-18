'use client';

import { useState } from 'react';
import { t } from '@/lib/i18n';
import type { Lang, ReportType } from '@/lib/types';

const NODE_REPORT_TYPES: ReportType[] = [
  'queue_none',
  'queue_15',
  'queue_30',
  'no_taxis',
  'road_closed',
  'tera_moved',
];

const EDGE_REPORT_TYPES: ReportType[] = ['road_closed', 'tera_moved'];

const TYPE_LABELS: Record<ReportType, string> = {
  queue_none: 'No queue',
  queue_15: '~15 min queue',
  queue_30: '~30 min queue',
  no_taxis: 'No taxis',
  fare_mismatch: 'Fare was different',
  road_closed: 'Road closed',
  tera_moved: 'Tera moved',
  boarding_time: 'Boarding time',
};

function makeIdempotencyKey(): string {
  const random =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`;
  return `report-${random}`;
}

export default function ReportBar({
  targetType,
  targetId,
  lang,
}: {
  targetType: 'node' | 'edge';
  targetId: string;
  lang: Lang;
}) {
  const types = targetType === 'node' ? NODE_REPORT_TYPES : EDGE_REPORT_TYPES;
  const [selected, setSelected] = useState<ReportType>(types[0]);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(): Promise<void> {
    setSubmitting(true);
    try {
      const response = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          targetType,
          targetId,
          reportType: selected,
          valueMinutes:
            selected === 'queue_15' ? 15 : selected === 'queue_30' ? 30 : undefined,
          idempotencyKey: makeIdempotencyKey(),
        }),
      });
      if (response.ok) setDone(true);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <select
        className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
        value={selected}
        onChange={(event) => setSelected(event.target.value as ReportType)}
      >
        {types.map((type) => (
          <option key={type} value={type}>
            {TYPE_LABELS[type]}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="btn-secondary !px-2 !py-1 !text-xs"
        disabled={submitting || done}
        onClick={submit}
      >
        {done ? t(lang, 'submitted') : t(lang, 'submit')}
      </button>
    </div>
  );
}
