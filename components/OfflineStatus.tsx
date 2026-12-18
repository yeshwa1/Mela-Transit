'use client';

import { useEffect, useState } from 'react';
import { t } from '@/lib/i18n';
import type { Lang } from '@/lib/types';

export default function OfflineStatus({ lang }: { lang: Lang }) {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  return (
    <span
      className={`badge ${
        online
          ? 'bg-emerald-50 text-emerald-700'
          : 'bg-amber-50 text-amber-800'
      }`}
    >
      <span
        className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full ${
          online ? 'bg-emerald-500' : 'bg-amber-500'
        }`}
      />
      {online ? t(lang, 'online') : t(lang, 'offline')}
    </span>
  );
}
