'use client';

import { t } from '@/lib/i18n';
import type { Lang, RouteOption } from '@/lib/types';
import RouteCard from './RouteCard';

export default function RouteList({
  options,
  lang,
  onView,
  selectedId,
  error,
}: {
  options: RouteOption[];
  lang: Lang;
  onView: (option: RouteOption) => void;
  selectedId?: string;
  error?: string;
}) {
  if (error) {
    return (
      <div className="card border-red-200 bg-red-50">
        <p className="text-sm font-semibold text-red-800">{error}</p>
        <p className="mt-1 text-xs text-red-700">{t(lang, 'noRouteHint')}</p>
      </div>
    );
  }

  if (options.length === 0) return null;

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-bold text-slate-900">{t(lang, 'routeOptions')}</h2>
      {options.map((option) => (
        <RouteCard
          key={option.id}
          option={option}
          lang={lang}
          active={selectedId === option.id}
          onView={() => onView(option)}
        />
      ))}
    </section>
  );
}
