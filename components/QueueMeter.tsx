'use client';

import { t } from '@/lib/i18n';
import type { Lang, QueueSummary } from '@/lib/types';

const KEY_BY_LEVEL: Record<QueueSummary['level'], 'queueUnknown' | 'queueNone' | 'queueLight' | 'queueModerate' | 'queueHeavy'> = {
  unknown: 'queueUnknown',
  none: 'queueNone',
  light: 'queueLight',
  moderate: 'queueModerate',
  heavy: 'queueHeavy',
};

const COLOR_BY_LEVEL: Record<QueueSummary['level'], string> = {
  unknown: 'bg-slate-100 text-slate-600',
  none: 'bg-emerald-50 text-emerald-700',
  light: 'bg-lime-50 text-lime-700',
  moderate: 'bg-amber-50 text-amber-800',
  heavy: 'bg-red-50 text-red-700',
};

export default function QueueMeter({
  queue,
  lang,
}: {
  queue: QueueSummary;
  lang: Lang;
}) {
  return (
    <div className={`badge ${COLOR_BY_LEVEL[queue.level]}`}>
      {t(lang, KEY_BY_LEVEL[queue.level])}
      {queue.estimatedMinutes > 0 && ` · ~${queue.estimatedMinutes} min`}
    </div>
  );
}
