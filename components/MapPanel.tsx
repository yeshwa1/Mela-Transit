'use client';

import { useEffect, useRef } from 'react';
import type { Map as LeafletMap } from 'leaflet';
import type { Lang, RouteOption } from '@/lib/types';

export default function MapPanel({
  option,
  lang,
}: {
  option: RouteOption;
  lang: Lang;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let map: LeafletMap | undefined;
    let cancelled = false;

    async function mount(): Promise<void> {
      const L = await import('leaflet');
      if (cancelled || !containerRef.current) return;

      map = L.map(containerRef.current, {
        scrollWheelZoom: false,
        attributionControl: true,
      }).setView([9.01, 38.76], 12);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(map);

      const points: Array<[number, number]> = [];
      for (const leg of option.legs) {
        if (leg.type !== 'transit') continue;
        if (points.length === 0) points.push([leg.fromLat, leg.fromLng]);
        points.push([leg.toLat, leg.toLng]);
        L.circleMarker([leg.toLat, leg.toLng], {
          radius: 5,
          color: '#1d4ed8',
          fillColor: '#ffffff',
          fillOpacity: 1,
        })
          .bindTooltip(lang === 'am' ? leg.toLabelAm : leg.toLabelEn)
          .addTo(map);
      }

      if (points.length > 1) {
        L.polyline(points, { color: '#2563eb', weight: 4, opacity: 0.75 }).addTo(
          map,
        );
        map.fitBounds(L.latLngBounds(points), { padding: [24, 24] });
      }
    }

    mount().catch(() => {
      // Map is optional; landmark steps remain usable if tiles fail.
    });

    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [option, lang]);

  return <div ref={containerRef} className="h-56 w-full rounded-xl" />;
}
