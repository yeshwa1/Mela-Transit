'use client';

import { useState } from 'react';
import AppHeader from '@/components/AppHeader';
import NavigationView from '@/components/NavigationView';
import RouteList from '@/components/RouteList';
import SearchPanel, { type SearchPayload } from '@/components/SearchPanel';
import { t } from '@/lib/i18n';
import { loadCachedRoute, routeCacheKey, saveCachedRoute } from '@/lib/offline-cache';
import type { Lang, RouteOption, RouteResult } from '@/lib/types';

export default function HomePage() {
  const [lang, setLang] = useState<Lang>('en');
  const [result, setResult] = useState<RouteResult | null>(null);
  const [selected, setSelected] = useState<RouteOption | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [fromCache, setFromCache] = useState(false);

  async function handleSearch(payload: SearchPayload): Promise<void> {
    setLoading(true);
    setError('');
    setSelected(null);
    setFromCache(false);

    const cacheKey = routeCacheKey(payload.startId, payload.endId, lang);

    try {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        const response = await fetch('/api/routes', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            start: payload.startId,
            end: payload.endId,
            lang,
            origin: payload.origin,
          }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data?.error ?? t(lang, 'errorGeneric'));
        }
        setResult(data as RouteResult);
        await saveCachedRoute(cacheKey, data as RouteResult);
      } else {
        const cached = await loadCachedRoute(cacheKey);
        if (!cached) {
          setResult(null);
          setError(t(lang, 'noCachedRoute'));
          return;
        }
        setResult(cached.result);
        setFromCache(true);
      }
    } catch (caught) {
      setResult(null);
      setError(caught instanceof Error ? caught.message : t(lang, 'errorGeneric'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen">
      <AppHeader lang={lang} onLangChange={setLang} />

      <main className="mx-auto max-w-2xl space-y-5 px-4 pb-12 pt-5">
        <SearchPanel lang={lang} onSearch={handleSearch} loading={loading} />

        {fromCache && (
          <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
            {t(lang, 'cachedRoute')}
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {error}
          </div>
        )}

        {result && !selected && (
          <>
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                {lang === 'am' ? result.start.nameAm : result.start.nameEn} →{' '}
                {lang === 'am' ? result.end.nameAm : result.end.nameEn}
              </span>
              <span>{result.options.length} {t(lang, 'routeOptions').toLowerCase()}</span>
            </div>
            <RouteList
              options={result.options}
              lang={lang}
              onView={setSelected}
            />
          </>
        )}

        {selected && (
          <NavigationView
            option={selected}
            lang={lang}
            onBack={() => setSelected(null)}
          />
        )}
      </main>
    </div>
  );
}
