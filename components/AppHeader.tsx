'use client';

import { t } from '@/lib/i18n';
import type { Lang } from '@/lib/types';
import LanguageToggle from './LanguageToggle';
import OfflineStatus from './OfflineStatus';

export default function AppHeader({
  lang,
  onLangChange,
}: {
  lang: Lang;
  onLangChange: (lang: Lang) => void;
}) {
  return (
    <header className="border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
        <div>
          <h1 className="text-base font-bold tracking-tight text-brand-700">
            {t(lang, 'appName')}
          </h1>
          <p className="text-[11px] text-slate-500">{t(lang, 'tagline')}</p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <LanguageToggle lang={lang} onChange={onLangChange} />
          <OfflineStatus lang={lang} />
        </div>
      </div>
    </header>
  );
}
