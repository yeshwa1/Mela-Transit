'use client';

import { useEffect, type ReactNode } from 'react';

export default function Providers({ children }: { children: ReactNode }) {
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // PWA support is an enhancement; ignore registration failures.
      });
    }
  }, []);

  return <>{children}</>;
}
