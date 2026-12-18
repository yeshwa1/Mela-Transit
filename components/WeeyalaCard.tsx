'use client';

import { t } from '@/lib/i18n';
import type { Lang } from '@/lib/types';

export default function WeeyalaCard({
  destinationAm,
  conductorCallAm,
  lang,
}: {
  destinationAm: string;
  conductorCallAm?: string;
  lang: Lang;
}) {
  function speak(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const utterance = new SpeechSynthesisUtterance(
      conductorCallAm || destinationAm,
    );
    utterance.lang = 'am-ET';
    utterance.rate = 0.9;
    window.speechSynthesis.speak(utterance);
  }

  return (
    <div className="weeyala-card rounded-2xl p-4 text-white shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-100">
          {t(lang, 'weeyalaTitle')}
        </p>
        <button
          type="button"
          onClick={speak}
          className="rounded-lg bg-white/15 px-2 py-1 text-xs font-medium hover:bg-white/25"
        >
          🔊
        </button>
      </div>
      <p className="mt-2 text-center text-3xl font-extrabold leading-tight" dir="rtl">
        {destinationAm}
      </p>
      {conductorCallAm && (
        <p className="mt-3 text-center text-sm text-blue-100" dir="rtl">
          {t(lang, 'confirmDriver')} {conductorCallAm}
        </p>
      )}
      <p className="mt-3 text-center text-[11px] text-blue-200">
        {t(lang, 'weeyalaHint')}
      </p>
    </div>
  );
}
