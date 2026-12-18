'use client';

import { localized, t } from '@/lib/i18n';
import { formatClock } from '@/lib/time';
import type { Lang, RouteLabel, RouteOption } from '@/lib/types';

const LABEL_STYLE: Record<RouteLabel, string> = {
  fastest: 'bg-emerald-50 text-emerald-700',
  cheapest: 'bg-amber-50 text-amber-800',
  fewest_transfers: 'bg-violet-50 text-violet-700',
};

export default function RouteCard({
  option,
  lang,
  onView,
  active,
}: {
  option: RouteOption;
  lang: Lang;
  onView: () => void;
  active: boolean;
}) {
  const firstTransit = option.legs.find((leg) => leg.type === 'transit');
  const boardingNote =
    firstTransit?.type === 'transit'
      ? localized(
          lang,
          firstTransit.boardingNotesEn,
          firstTransit.boardingNotesAm,
        )
      : '';

  return (
    <article
      className={`card transition ${active ? 'ring-2 ring-brand-500' : ''}`}
    >
      <div className="mb-3 flex flex-wrap gap-1.5">
        {option.labels.map((label) => (
          <span key={label} className={`badge ${LABEL_STYLE[label]}`}>
            {t(lang, label === 'fewest_transfers' ? 'fewestTransfers' : label)}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        <div>
          <p className="text-lg font-bold text-slate-900">{option.totalMinutes}</p>
          <p className="text-[11px] text-slate-500">{t(lang, 'minutes')}</p>
        </div>
        <div>
          <p className="text-lg font-bold text-slate-900">{option.totalFareEtb}</p>
          <p className="text-[11px] text-slate-500">{t(lang, 'etb')}</p>
        </div>
        <div>
          <p className="text-lg font-bold text-slate-900">{option.transfers}</p>
          <p className="text-[11px] text-slate-500">{t(lang, 'transfers')}</p>
        </div>
      </div>

      {boardingNote && (
        <p className="mt-3 line-clamp-2 text-xs text-slate-600">{boardingNote}</p>
      )}

      {firstTransit?.type === 'transit' && firstTransit.observedBoardingAt && (
        <p className="mt-2 text-xs font-semibold text-emerald-700">
          🕒 {t(lang, 'lastBoardedAt')}:{' '}
          {formatClock(firstTransit.observedBoardingAt)}
        </p>
      )}

      {option.warningsEn.length > 0 && (
        <p className="mt-2 text-[11px] text-amber-700">
          {lang === 'am' ? option.warningsAm[0] : option.warningsEn[0]}
        </p>
      )}

      <button
        type="button"
        className="btn-primary mt-4 w-full"
        onClick={onView}
      >
        {t(lang, 'viewSteps')}
      </button>
    </article>
  );
}
