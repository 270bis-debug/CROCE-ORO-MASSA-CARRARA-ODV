/// <reference types="google.maps" />
import React, { useEffect, useRef, useState } from 'react';
import { useMap } from '@vis.gl/react-google-maps';
import { MapPin, RefreshCw } from 'lucide-react';
import { realtime } from '../../services/realtime';

export const GMP_MAP_ID = 'DEMO_MAP_ID';
export const GMP_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

interface CachedMapsConfig {
  apiKey: string;
  fetched: boolean;
}

const initialEnvKey = (
  (import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY || ''
).trim();

let cachedConfig: CachedMapsConfig = {
  apiKey: initialEnvKey,
  fetched: Boolean(initialEnvKey),
};
let pendingConfigPromise: Promise<string> | null = null;

async function fetchGoogleMapsKeyOnce(): Promise<string> {
  if (cachedConfig.fetched) return cachedConfig.apiKey;
  if (pendingConfigPromise) return pendingConfigPromise;

  pendingConfigPromise = (async () => {
    try {
      const baseUrl = realtime.getApiBaseUrl();
      const res = await fetch(`${baseUrl}/api/maps/config`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const key = String(data?.apiKey || '').trim();
        cachedConfig = { apiKey: key || initialEnvKey, fetched: true };
        return cachedConfig.apiKey;
      }
    } catch {
      // ignore network failure
    }
    cachedConfig = { apiKey: initialEnvKey, fetched: true };
    return cachedConfig.apiKey;
  })().finally(() => {
    pendingConfigPromise = null;
  });

  return pendingConfigPromise;
}

export function useGoogleMapsConfig(explicitApiKey?: string) {
  const cleanExplicit = (explicitApiKey || '').trim();
  const [apiKey, setApiKey] = useState<string>(cleanExplicit || cachedConfig.apiKey);
  const [loading, setLoading] = useState<boolean>(!cleanExplicit && !cachedConfig.fetched);
  const [quotaExceeded, setQuotaExceeded] = useState<boolean>(false);

  useEffect(() => {
    if (cleanExplicit) {
      setApiKey(cleanExplicit);
      setLoading(false);
      return;
    }
    if (cachedConfig.fetched) {
      setApiKey(cachedConfig.apiKey);
      setLoading(false);
      return;
    }
    let mounted = true;
    setLoading(true);
    fetchGoogleMapsKeyOnce().then((k) => {
      if (!mounted) return;
      setApiKey(k);
      setLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, [cleanExplicit]);

  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  return {
    apiKey,
    loading,
    quotaExceeded,
    canRenderMap: Boolean(apiKey && !quotaExceeded),
  };
}

export const GoogleMapCameraSync: React.FC<{
  lat: number;
  lng: number;
  zoom?: number;
  enabled?: boolean;
}> = ({ lat, lng, zoom, enabled = true }) => {
  const map = useMap();
  const prevRef = useRef<{ lat: number; lng: number; zoom?: number } | null>(null);

  useEffect(() => {
    if (!map || !enabled) return;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const changedPos =
      !prevRef.current ||
      Math.abs(prevRef.current.lat - lat) > 0.00001 ||
      Math.abs(prevRef.current.lng - lng) > 0.00001;
    const changedZoom = typeof zoom === 'number' && prevRef.current?.zoom !== zoom;

    if (changedPos) {
      map.panTo({ lat, lng });
    }
    if (changedZoom && typeof zoom === 'number') {
      map.setZoom(zoom);
    }
    prevRef.current = { lat, lng, zoom };
  }, [map, lat, lng, zoom, enabled]);

  return null;
};

export interface GoogleMapCircleProps {
  center: { lat: number; lng: number };
  radius: number;
  strokeColor?: string;
  strokeOpacity?: number;
  strokeWeight?: number;
  fillColor?: string;
  fillOpacity?: number;
  clickable?: boolean;
  fitBoundsTrigger?: number;
}

export const GoogleMapCircle: React.FC<GoogleMapCircleProps> = ({
  center,
  radius,
  strokeColor = '#e11d48',
  strokeOpacity = 0.9,
  strokeWeight = 2,
  fillColor = '#f43f5e',
  fillOpacity = 0.2,
  clickable = false,
  fitBoundsTrigger,
}) => {
  const map = useMap();
  const circleRef = useRef<google.maps.Circle | null>(null);
  const lastFitRef = useRef<number>(0);

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;
    const circle = new google.maps.Circle({
      map,
      center,
      radius,
      strokeColor,
      strokeOpacity,
      strokeWeight,
      fillColor,
      fillOpacity,
      clickable,
    });
    circleRef.current = circle;
    return () => {
      circle.setMap(null);
      circleRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  useEffect(() => {
    if (!circleRef.current) return;
    circleRef.current.setOptions({
      center,
      radius,
      strokeColor,
      strokeOpacity,
      strokeWeight,
      fillColor,
      fillOpacity,
      clickable,
    });
  }, [center.lat, center.lng, radius, strokeColor, strokeOpacity, strokeWeight, fillColor, fillOpacity, clickable]);

  useEffect(() => {
    if (!map || !circleRef.current || !fitBoundsTrigger || fitBoundsTrigger === lastFitRef.current) {
      return;
    }
    lastFitRef.current = fitBoundsTrigger;
    try {
      const bounds = circleRef.current.getBounds();
      if (bounds) {
        map.fitBounds(bounds, 36);
      }
    } catch {
      // ignore
    }
  }, [map, fitBoundsTrigger]);

  return null;
};

export interface GoogleMapPolylineProps {
  path: Array<{ lat: number; lng: number }>;
  strokeColor?: string;
  strokeOpacity?: number;
  strokeWeight?: number;
  dashed?: boolean;
}

export const GoogleMapPolyline: React.FC<GoogleMapPolylineProps> = ({
  path,
  strokeColor = '#10b981',
  strokeOpacity = 0.85,
  strokeWeight = 3.5,
  dashed = false,
}) => {
  const map = useMap();
  const polylineRef = useRef<google.maps.Polyline | null>(null);

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;
    const lineSymbol = dashed
      ? {
          path: 'M 0,-1 0,1',
          strokeOpacity,
          scale: Math.max(2, strokeWeight),
        }
      : undefined;

    const poly = new google.maps.Polyline({
      map,
      path,
      strokeColor,
      strokeOpacity: dashed ? 0 : strokeOpacity,
      strokeWeight,
      icons: lineSymbol ? [{ icon: lineSymbol, offset: '0', repeat: '14px' }] : undefined,
      geodesic: true,
    });
    polylineRef.current = poly;
    return () => {
      poly.setMap(null);
      polylineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  useEffect(() => {
    if (!polylineRef.current) return;
    const lineSymbol = dashed
      ? {
          path: 'M 0,-1 0,1',
          strokeOpacity,
          scale: Math.max(2, strokeWeight),
        }
      : undefined;

    polylineRef.current.setOptions({
      path,
      strokeColor,
      strokeOpacity: dashed ? 0 : strokeOpacity,
      strokeWeight,
      icons: lineSymbol ? [{ icon: lineSymbol, offset: '0', repeat: '14px' }] : [],
    });
  }, [path, strokeColor, strokeOpacity, strokeWeight, dashed]);

  return null;
};

export const GoogleMapUnavailablePanel: React.FC<{
  loading?: boolean;
  height?: string;
  lat?: number;
  lng?: number;
  label?: string;
}> = ({ loading = false, height = '300px', lat, lng, label }) => {
  return (
    <div
      style={{ height }}
      className="w-full flex flex-col items-center justify-center gap-2.5 bg-slate-950/95 text-slate-300 px-4 text-center border border-slate-800 rounded-xl"
    >
      {loading ? (
        <>
          <RefreshCw className="w-6 h-6 text-amber-400 animate-spin" />
          <p className="text-xs font-semibold text-slate-300">Caricamento Google Maps in corso...</p>
        </>
      ) : (
        <>
          <div className="w-10 h-10 rounded-full bg-amber-500/15 border border-amber-500/40 flex items-center justify-center">
            <MapPin className="w-5 h-5 text-amber-400" />
          </div>
          <p className="text-xs font-bold text-white">
            Google Maps non ancora configurato su questo ambiente
          </p>
          <p className="text-[11px] text-slate-400 max-w-md leading-relaxed">
            Configura la variabile <code className="text-amber-300">GOOGLE_MAPS_API_KEY</code> (e{' '}
            <code className="text-amber-300">VITE_GOOGLE_MAPS_API_KEY</code>) nelle impostazioni del server per attivare la mappa interattiva Google Maps.
          </p>
          {typeof lat === 'number' && typeof lng === 'number' && (
            <div className="mt-1 flex items-center gap-2 text-[11px] font-mono text-slate-300 bg-slate-900 px-3 py-1 rounded-lg border border-slate-800">
              <span>{label ? `${label}: ` : ''}{lat.toFixed(5)}, {lng.toFixed(5)}</span>
              <a
                href={`https://www.google.com/maps?q=${lat},${lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sky-400 hover:text-sky-300 underline font-sans font-semibold"
              >
                Apri su Google Maps
              </a>
            </div>
          )}
        </>
      )}
    </div>
  );
};
