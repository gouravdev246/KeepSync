'use client';

import { useEffect, useRef } from 'react';
import type { Map as LeafletMap } from 'leaflet';
import type { LocationPointRecord } from '@togethertrack/shared-types';
import { getPublicMapTileUrl } from '@/lib/env';
import { formatTimestampWithZone } from '@/lib/freshness';

export interface LocationHistoryMapProps {
  points: readonly LocationPointRecord[];
  tileUrl?: string;
}

export function LocationHistoryMap({ points, tileUrl }: LocationHistoryMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const resolvedTileUrl = tileUrl ?? getPublicMapTileUrl();
  const latestPoint = points[points.length - 1] ?? null;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || points.length === 0) {
      return;
    }

    let disposed = false;
    let mapInstance: LeafletMap | null = null;

    async function mountMap() {
      try {
        const leafletModule = await import('leaflet');
        await import('leaflet/dist/leaflet.css');
        if (disposed || !container) {
          return;
        }

        const L = leafletModule.default ?? leafletModule;
        const latest = points[points.length - 1];
        if (!latest) {
          return;
        }

        const map = L.map(container, {
          zoomControl: true,
          attributionControl: true,
        }).setView([latest.latitude, latest.longitude], 13);
        mapInstance = map;

        L.tileLayer(resolvedTileUrl, {
          maxZoom: 18,
          attribution: '&copy; OpenStreetMap contributors',
        }).addTo(map);

        const latLngs = points.map((p) => [p.latitude, p.longitude] as [number, number]);
        if (latLngs.length > 1) {
          L.polyline(latLngs, {
            color: '#0f766e',
            weight: 3,
            opacity: 0.75,
          }).addTo(map);
        }

        for (let i = 0; i < points.length; i += 1) {
          const point = points[i];
          if (!point) continue;
          const isLatest = i === points.length - 1;
          const marker = L.circleMarker([point.latitude, point.longitude], {
            radius: isLatest ? 8 : 5,
            color: isLatest ? '#115e59' : '#0f766e',
            fillColor: isLatest ? '#14b8a6' : '#5eead4',
            fillOpacity: isLatest ? 0.95 : 0.7,
            weight: 2,
          }).addTo(map);

          const label = formatTimestampWithZone(point.recordedAt) ?? point.recordedAt;
          marker.bindPopup(
            `${isLatest ? 'Latest recorded' : 'Recorded'}: ${label} (±${point.accuracyMeters}m)`,
          );
        }

        L.circle([latest.latitude, latest.longitude], {
          radius: latest.accuracyMeters,
          color: '#0f766e',
          fillColor: '#14b8a6',
          fillOpacity: 0.12,
          weight: 1,
        }).addTo(map);

        if (latLngs.length > 1) {
          map.fitBounds(L.latLngBounds(latLngs), { padding: [24, 24], maxZoom: 15 });
        }
      } catch {
        // Non-browser test environments (e.g. jsdom) or missing canvas layout fall back safely.
      }
    }

    void mountMap();

    return () => {
      disposed = true;
      if (mapInstance) {
        mapInstance.remove();
        mapInstance = null;
      }
    };
  }, [points, resolvedTileUrl]);

  const ariaLabel = latestPoint
    ? `Location history map showing ${points.length} recorded points; latest at ${latestPoint.latitude.toFixed(4)}, ${latestPoint.longitude.toFixed(4)}`
    : 'Location history map with no points';

  return (
    <div className="space-y-2">
      <div
        aria-label={ariaLabel}
        className="h-72 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
        ref={containerRef}
        role="region"
        data-testid="location-history-map"
      />
      <p className="text-xs text-slate-500">
        Map renders stored checkpoints only (accuracy circles show uncertainty). Last-known
        positions are never labeled live if stale.
      </p>
    </div>
  );
}
