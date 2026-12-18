'use client';

import { useEffect, useRef, useState } from 'react';
import { t } from '@/lib/i18n';
import type { Lang } from '@/lib/types';

interface Suggestion {
  id: string;
  nameEn: string;
  nameAm: string;
  label: string;
  isMajorTransferHub: boolean;
}

export interface SearchPayload {
  startId: string;
  endId: string;
  startLabel: string;
  endLabel: string;
  origin?: { lat: number; lng: number };
  destination?: { lat: number; lng: number };
}

function AutocompleteInput({
  label,
  placeholder,
  value,
  onChange,
  onSelect,
  lang,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  onSelect: (suggestion: Suggestion) => void;
  lang: Lang;
}) {
  const [results, setResults] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const term = value.trim();
    if (!term) {
      setResults([]);
      setOpen(false);
      return;
    }

    const timer = window.setTimeout(async () => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      setLoading(true);

      try {
        const response = await fetch(
          `/api/autocomplete?q=${encodeURIComponent(term)}&lang=${lang}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error('Autocomplete failed');
        const data = (await response.json()) as Suggestion[];
        setResults(data);
        setOpen(true);
      } catch (error) {
        if ((error as Error).name !== 'AbortError') setResults([]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controllerRef.current?.abort();
    };
  }, [value, lang]);

  return (
    <div className="relative">
      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </label>
      <input
        className="input"
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
        }}
        onFocus={() => value && setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
      />
      {loading && (
        <span className="absolute right-3 top-9 text-[10px] text-slate-400">…</span>
      )}
      {open && results.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-slate-200 bg-white shadow-lg">
          {results.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-brand-50"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onSelect(item);
                  setOpen(false);
                  setResults([]);
                }}
              >
                <span>
                  <span className="font-medium">{item.label}</span>
                  {item.label !== item.nameEn && item.label !== item.nameAm && (
                    <span className="ml-1 text-xs text-slate-400">
                      {item.nameEn}
                    </span>
                  )}
                </span>
                {item.isMajorTransferHub && (
                  <span className="badge bg-blue-50 text-blue-700">hub</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function SearchPanel({
  lang,
  onSearch,
  loading,
}: {
  lang: Lang;
  onSearch: (payload: SearchPayload) => Promise<void>;
  loading: boolean;
}) {
  const [start, setStart] = useState<Suggestion | null>(null);
  const [end, setEnd] = useState<Suggestion | null>(null);
  const [startLabel, setStartLabel] = useState('');
  const [endLabel, setEndLabel] = useState('');
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsMessage, setGpsMessage] = useState('');

  function swap(): void {
    setStart(end);
    setEnd(start);
    setStartLabel(endLabel);
    setEndLabel(startLabel);
  }

  function useMyLocation(): void {
    if (!navigator.geolocation) {
      setGpsMessage('Geolocation is not available on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGps({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
        setGpsMessage(lang === 'am' ? 'አካባቢዎ ተገኝቷል' : 'Location ready');
      },
      () => setGpsMessage(lang === 'am' ? 'አካባቢ አልተገኘም' : 'Location unavailable'),
      { timeout: 8000 },
    );
  }

  return (
    <section className="card space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-slate-900">{t(lang, 'search')}</h2>
        <button type="button" className="btn-secondary" onClick={useMyLocation}>
          {lang === 'am' ? '📍 አካባቢዬ' : '📍 Use my location'}
        </button>
      </div>

      <AutocompleteInput
        label={t(lang, 'start')}
        placeholder={t(lang, 'startPlaceholder')}
        value={startLabel}
        lang={lang}
        onChange={(value) => {
          setStartLabel(value);
          setStart(null);
        }}
        onSelect={(suggestion) => {
          setStart(suggestion);
          setStartLabel(suggestion.label);
        }}
      />

      <div className="flex justify-center">
        <button
          type="button"
          className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-500 hover:bg-slate-50"
          onClick={swap}
        >
          ⇅ {t(lang, 'swap')}
        </button>
      </div>

      <AutocompleteInput
        label={t(lang, 'destination')}
        placeholder={t(lang, 'destinationPlaceholder')}
        value={endLabel}
        lang={lang}
        onChange={(value) => {
          setEndLabel(value);
          setEnd(null);
        }}
        onSelect={(suggestion) => {
          setEnd(suggestion);
          setEndLabel(suggestion.label);
        }}
      />

      {(gpsMessage || gps) && (
        <p className="text-xs text-slate-500">
          {gpsMessage}
          {gps && ` · ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}`}
        </p>
      )}

      <button
        type="button"
        className="btn-primary w-full"
        disabled={!start || !end || loading}
        onClick={() =>
          start &&
          end &&
          onSearch({
            startId: start.id,
            endId: end.id,
            startLabel: start.label,
            endLabel: end.label,
            origin: gps ?? undefined,
          })
        }
      >
        {loading ? t(lang, 'searching') : t(lang, 'findRoutes')}
      </button>

      <p className="text-center text-[11px] text-slate-400">
        {t(lang, 'autocompleteHint')}
      </p>
    </section>
  );
}
