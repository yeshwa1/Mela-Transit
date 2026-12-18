'use client';

import dynamic from 'next/dynamic';
import { localized, t } from '@/lib/i18n';
import { formatClock } from '@/lib/time';
import type { Lang, RouteOption } from '@/lib/types';
import FeedbackPrompt from './FeedbackPrompt';
import QueueMeter from './QueueMeter';
import ReportBar from './ReportBar';
import WeeyalaCard from './WeeyalaCard';

const MapPanel = dynamic(() => import('./MapPanel'), {
  ssr: false,
  loading: () => <div className="h-56 animate-pulse rounded-xl bg-slate-100" />,
});

export default function NavigationView({
  option,
  lang,
  onBack,
}: {
  option: RouteOption;
  lang: Lang;
  onBack: () => void;
}) {
  const firstTransitIndex = option.legs.findIndex((leg) => leg.type === 'transit');
  const firstTransit = option.legs[firstTransitIndex];
  const firstEdgeId =
    firstTransit?.type === 'transit' ? firstTransit.edgeId : undefined;

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-slate-900">{t(lang, 'steps')}</h2>
        <button type="button" className="btn-secondary" onClick={onBack}>
          ← {t(lang, 'backToResults')}
        </button>
      </div>

      {(option.queueNoteEn || option.queueNoteAm) && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          {lang === 'am' ? option.queueNoteAm : option.queueNoteEn}
        </div>
      )}

      <ol className="ml-3 border-l border-slate-200">
        {option.legs.map((leg, index) => (
          <li key={`${leg.type}-${index}`} className="relative pb-5 pl-6">
            <span className="absolute -left-3 flex h-6 w-6 items-center justify-center rounded-full bg-brand-600 text-[11px] font-bold text-white">
              {index + 1}
            </span>

            {leg.type === 'walk' ? (
              <div className="card !p-3">
                <p className="text-xs font-semibold text-slate-500">
                  🚶 {t(lang, 'walk')} · {leg.minutes} {t(lang, 'minutes')}
                </p>
                <p className="mt-1 text-sm text-slate-800">
                  {t(lang, 'walkTo')}{' '}
                  <strong>
                    {lang === 'am' ? leg.toLabelAm : leg.toLabelEn}
                  </strong>
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  ~{leg.distanceMeters} m
                </p>
              </div>
            ) : (
              <div className="card space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="badge bg-brand-50 text-brand-700">
                    {leg.lineLabel ? `${leg.mode} · ${leg.lineLabel}` : leg.mode}
                  </span>
                  <QueueMeter queue={leg.queue} lang={lang} />
                </div>

                <div>
                  <p className="text-xs text-slate-500">{t(lang, 'board')}</p>
                  <p className="text-base font-bold text-slate-900">
                    {lang === 'am' ? leg.fromLabelAm : leg.fromLabelEn}
                  </p>
                  {leg.observedBoardingAt && (
                    <p className="mt-1 text-xs font-semibold text-emerald-700">
                      🕒 {t(lang, 'lastBoardedAt')}:{' '}
                      {formatClock(leg.observedBoardingAt)}
                    </p>
                  )}
                </div>

                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">
                    {t(lang, 'boardingNote')}
                  </p>
                  <p className="mt-1 text-sm text-slate-800">
                    {localized(
                      lang,
                      leg.boardingNotesEn,
                      leg.boardingNotesAm,
                    )}
                  </p>
                  {leg.conductorCallAm && (
                    <p className="mt-1 text-xs text-brand-700" dir="rtl">
                      {t(lang, 'confirmDriver')} {leg.conductorCallAm}
                    </p>
                  )}
                </div>

                {index === firstTransitIndex && (
                  <WeeyalaCard
                    destinationAm={leg.toLabelAm}
                    conductorCallAm={leg.conductorCallAm}
                    lang={lang}
                  />
                )}

                <div className="flex items-center justify-between text-sm">
                  <div>
                    <p className="text-xs text-slate-500">
                      {t(lang, 'alightAt')}
                    </p>
                    <p className="font-semibold">
                      {lang === 'am' ? leg.toLabelAm : leg.toLabelEn}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold">
                      {leg.fareEtb} {t(lang, 'etb')}
                    </p>
                    <p className="text-xs text-slate-500">
                      ~{leg.effectiveMinutes} {t(lang, 'minutes')}
                    </p>
                  </div>
                </div>

                <ReportBar
                  targetType="edge"
                  targetId={leg.edgeId}
                  lang={lang}
                />
              </div>
            )}
          </li>
        ))}
      </ol>

      <section className="card">
        <h3 className="mb-2 text-sm font-bold">{t(lang, 'mapTitle')}</h3>
        <MapPanel option={option} lang={lang} />
        <p className="mt-2 text-[11px] text-slate-400">
          {t(lang, 'dataFreshness')}
        </p>
      </section>

      {firstEdgeId && <FeedbackPrompt edgeId={firstEdgeId} lang={lang} />}

      <button
        type="button"
        className="btn-secondary w-full"
        onClick={() => {
          const firstTransitLeg = option.legs.find((leg) => leg.type === 'transit');
          if (firstTransitLeg?.type === 'transit') {
            window.alert(
              lang === 'am'
                ? 'ሪፖርትዎ እዚህ ደረጃ ላይ ሊቀመጥ ይችላል።'
                : 'Use the report control on each step to flag an outdated tera or road closure.',
            );
          }
        }}
      >
        {t(lang, 'reportOutdated')}
      </button>
    </section>
  );
}
