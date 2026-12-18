'use client';

import { useEffect, useState } from 'react';
import { t } from '@/lib/i18n';
import { nowTimeInputValue, timeInputToIso } from '@/lib/time';
import type { Lang } from '@/lib/types';

export default function FeedbackPrompt({
  edgeId,
  lang,
}: {
  edgeId: string;
  lang: Lang;
}) {
  const [fareMatched, setFareMatched] = useState<boolean | null>(null);
  const [observedFare, setObservedFare] = useState('');
  const [wait, setWait] = useState('10');
  const [boardedAt, setBoardedAt] = useState('');
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setBoardedAt(nowTimeInputValue());
  }, []);

  async function submit(): Promise<void> {
    if (fareMatched === null) return;
    setSubmitting(true);
    try {
      const key = `feedback-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const response = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          edgeId,
          fareMatched,
          observedFareEtb:
            !fareMatched && observedFare ? Number(observedFare) : undefined,
          observedAt: timeInputToIso(boardedAt),
          waitMinutes: Number(wait),
          idempotencyKey: key,
        }),
      });
      if (response.ok) setDone(true);
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <div className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
        {t(lang, 'submitted')}
      </div>
    );
  }

  return (
    <div className="card space-y-3">
      <h3 className="text-sm font-bold">{t(lang, 'didFareMatch')}</h3>
      <div className="flex gap-2">
        <button
          type="button"
          className={`btn-secondary flex-1 ${fareMatched === true ? 'ring-2 ring-brand-500' : ''}`}
          onClick={() => setFareMatched(true)}
        >
          {t(lang, 'fareYes')}
        </button>
        <button
          type="button"
          className={`btn-secondary flex-1 ${fareMatched === false ? 'ring-2 ring-red-400' : ''}`}
          onClick={() => setFareMatched(false)}
        >
          {t(lang, 'fareNo')}
        </button>
      </div>

      {fareMatched === false && (
        <input
          className="input"
          type="number"
          min="1"
          max="1000"
          placeholder={`${t(lang, 'etb')}`}
          value={observedFare}
          onChange={(event) => setObservedFare(event.target.value)}
        />
      )}

      <div>
        <label className="mb-1 block text-xs font-semibold text-slate-500">
          {t(lang, 'waitPrompt')}
        </label>
        <select
          className="input"
          value={wait}
          onChange={(event) => setWait(event.target.value)}
        >
          <option value="3">{t(lang, 'waitShort')}</option>
          <option value="12">{t(lang, 'waitMedium')}</option>
          <option value="25">{t(lang, 'waitLong')}</option>
        </select>
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold text-slate-500">
          {t(lang, 'boardingTimeTitle')}
        </label>
        <input
          className="input"
          type="time"
          step="60"
          value={boardedAt}
          onChange={(event) => setBoardedAt(event.target.value)}
        />
        <p className="mt-1 text-[11px] text-slate-400">
          {t(lang, 'boardingTimeHint')}
        </p>
      </div>

      <button
        type="button"
        className="btn-primary w-full"
        disabled={fareMatched === null || submitting}
        onClick={submit}
      >
        {t(lang, 'submit')}
      </button>
      <p className="text-[11px] text-slate-400">{t(lang, 'privacyNote')}</p>
    </div>
  );
}
