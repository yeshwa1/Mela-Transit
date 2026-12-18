'use client';

import { t } from '@/lib/i18n';
import type { Lang } from '@/lib/types';

export default function LanguageToggle({
  lang,
  onChange,
}: {
  lang: Lang;
  onChange: (lang: Lang) => void;
}) {
  return (
    <div
      className="inline-flex rounded-xl border border-slate-300 bg-white p-0.5"
      aria-label={t(lang, 'language')}
    >
      {(['en', 'am'] as Lang[]).map((value) => (
        <button
          key={value}
          type="button"
          onClick={() => onChange(value)}
          className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
            lang === value
              ? 'bg-brand-600 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          {value === 'en' ? 'EN' : 'አማ'}
        </button>
      ))}
    </div>
  );
}
