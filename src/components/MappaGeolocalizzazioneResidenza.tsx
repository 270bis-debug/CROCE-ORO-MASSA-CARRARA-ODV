import React, { useState, useCallback } from 'react';
import { APIProvider, Map as GoogleMap, AdvancedMarker, Pin } from '@vis.gl/react-google-maps';
import { MapPin, Navigation, Search, Check, RefreshCw, AlertCircle, Compass } from 'lucide-react';
import { realtime } from '../services/realtime';
import {
  IndirizzoAutocompleteInput,
  RisultatoSelezioneIndirizzo,
  AddressParts
} from './IndirizzoAutocompleteInput';
import {
  GMP_ATTRIBUTION_IDS,
  GMP_MAP_ID,
  GoogleMapCameraSync,
  GoogleMapUnavailablePanel,
  useGoogleMapsConfig
} from './maps/GoogleMapsShared';

export interface DatiResidenzaMultiCampo {
  indirizzo: string;
  comune: string;
  cap: string;
  provincia: string;
  lat?: number;
  lng?: number;
}

interface MappaGeolocalizzazioneResidenzaProps {
  dati: DatiResidenzaMultiCampo;
  onChange: (nuoviDati: DatiResidenzaMultiCampo) => void;
}

const DEFAULT_LAT = 44.0365;
const DEFAULT_LNG = 10.1423;

function extractTypedCivico(rawInput: string): string {
  const clean = String(rawInput || '').trim();
  const match = clean.match(/(?:,|\s+n\.?|\s+nr\.?|\s+)(\d{1,4}(?:\/[a-zA-Z0-9]+|[a-zA-Z])?)\s*$/i);
  if (!match) return '';
  const candidate = match[1].trim();
  if (/^\d{5}$/.test(candidate)) return '';
  return candidate;
}

function extractCleanVia(
  parts: AddressParts | undefined,
  formattedFallback: string,
  typedQuery: string
): string {
  const rawVia = (parts?.via || parts?.route || '').trim();
  const typedCivico = extractTypedCivico(typedQuery) || extractTypedCivico(formattedFallback.split(',')[0] || '');

  if (rawVia) {
    if (parts?.civico) {
      return rawVia;
    }
    const alreadyHasNumber = /\b\d{1,4}(?:\/[a-zA-Z0-9]+|[a-zA-Z])?\b/.test(rawVia);
    if (!alreadyHasNumber && typedCivico) {
      return `${rawVia}, ${typedCivico}`;
    }
    return rawVia;
  }

  // Fallback da formattedAddress tipo "Via Roma, 15, 54100 Massa MS, Italia"
  const segments = String(formattedFallback || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (segments.length >= 2 && /^\d{1,4}(?:\/[a-zA-Z0-9]+|[a-zA-Z])?$/.test(segments[1])) {
    return `${segments[0]}, ${segments[1]}`;
  }
  if (segments.length >= 1) {
    const firstClean = segments[0].replace(/\s+\d{5}\b.*$/, '').trim();
    const alreadyHasNumber = /\b\d{1,4}(?:\/[a-zA-Z0-9]+|[a-zA-Z])?\b/.test(firstClean);
    if (!alreadyHasNumber && typedCivico && firstClean) {
      return `${firstClean}, ${typedCivico}`;
    }
    return firstClean;
  }
  return typedQuery.trim();
}

export const MappaGeolocalizzazioneResidenza: React.FC<MappaGeolocalizzazioneResidenzaProps> = ({
  dati,
  onChange
}) => {
  const [inRicerca, setInRicerca] = useState(false);
  const [inGPS, setInGPS] = useState(false);
  const [messaggioStato, setMessaggioStato] = useState<string | null>(null);
  const [tipoMessaggio, setTipoMessaggio] = useState<'info' | 'success' | 'warning'>('info');
  const [mostraMappa, setMostraMappa] = useState(false);

  const { apiKey, loading: loadingMapsKey, canRenderMap } = useGoogleMapsConfig();
  const safeLat = typeof dati.lat === 'number' && !Number.isNaN(dati.lat) ? dati.lat : DEFAULT_LAT;
  const safeLng = typeof dati.lng === 'number' && !Number.isNaN(dati.lng) ? dati.lng : DEFAULT_LNG;

  // Reverse Geocoding via Google Maps Platform (/api/maps/reverse-geocode)
  const eseguiReverseGeocoding = useCallback(
    async (lat: number, lng: number) => {
      try {
        setInRicerca(true);
        setMessaggioStato('Rilevamento indirizzo Google Maps dalle coordinate GPS...');
        setTipoMessaggio('info');

        const baseUrl = realtime.getApiBaseUrl();
        const res = await fetch(`${baseUrl}/api/maps/reverse-geocode`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lat, lng })
        });

        const data = await res.json().catch(() => ({}));
        if (data?.quotaExceeded) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }

        const parts = data?.result?.addressParts;
        if (parts) {
          const indirizzoNuovo = parts.via || dati.indirizzo;
          const comuneNuovo = parts.comune || dati.comune || 'Massa';
          const capNuovo = parts.cap || dati.cap || '54100';
          const provNuovo = (parts.provincia || dati.provincia || 'MS').toUpperCase().slice(0, 2);

          onChange({
            indirizzo: indirizzoNuovo,
            comune: comuneNuovo,
            cap: capNuovo,
            provincia: provNuovo,
            lat: Number(lat.toFixed(6)),
            lng: Number(lng.toFixed(6))
          });

          setMessaggioStato(`📍 Indirizzo aggiornato dalla posizione: ${indirizzoNuovo}, ${comuneNuovo}`);
          setTipoMessaggio('success');
        } else {
          onChange({
            ...dati,
            lat: Number(lat.toFixed(6)),
            lng: Number(lng.toFixed(6))
          });
          setMessaggioStato(`📍 Posizione impostata: Lat ${lat.toFixed(5)}, Lng ${lng.toFixed(5)}`);
          setTipoMessaggio('info');
        }
      } catch {
        onChange({
          ...dati,
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6))
        });
        setMessaggioStato(`📍 Coordinate salvate: ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
        setTipoMessaggio('info');
      } finally {
        setInRicerca(false);
      }
    },
    [dati, onChange]
  );

  // Forward Geocoding via Google Maps Platform (/api/maps/geocode)
  const geolocalizzaIndirizzoTesto = async () => {
    const queryParts = [dati.indirizzo, dati.comune, dati.cap, dati.provincia, 'Italia'].filter(Boolean);
    const query = queryParts.join(', ');

    if (!dati.indirizzo.trim() && !dati.comune.trim()) {
      setMessaggioStato('⚠️ Compila almeno Indirizzo o Comune prima di geolocalizzare.');
      setTipoMessaggio('warning');
      return;
    }

    try {
      setInRicerca(true);
      setMessaggioStato("Ricerca coordinate dell'indirizzo su Google Maps...");
      setTipoMessaggio('info');

      const baseUrl = realtime.getApiBaseUrl();
      const res = await fetch(`${baseUrl}/api/maps/geocode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: query })
      });

      const data = await res.json().catch(() => ({}));
      if (data?.quotaExceeded) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }

      if (data?.result && typeof data.result.lat === 'number' && typeof data.result.lng === 'number') {
        const parts = data.result.addressParts || {};
        onChange({
          ...dati,
          cap: parts.cap || dati.cap,
          comune: parts.comune || dati.comune,
          provincia: parts.provincia ? String(parts.provincia).toUpperCase().slice(0, 2) : dati.provincia,
          lat: Number(data.result.lat.toFixed(6)),
          lng: Number(data.result.lng.toFixed(6))
        });

        setMostraMappa(true);
        setMessaggioStato('✓ Indirizzo trovato e localizzato su Google Maps.');
        setTipoMessaggio('success');
      } else {
        setMessaggioStato(
          '⚠️ Indirizzo esatto non trovato. Prova a specificare civico o comune, oppure sposta manualmente il pin sulla mappa.'
        );
        setTipoMessaggio('warning');
        setMostraMappa(true);
      }
    } catch {
      setMessaggioStato(
        '⚠️ Impossibile contattare Google Maps. Puoi posizionare il pin manualmente sulla mappa.'
      );
      setTipoMessaggio('warning');
      setMostraMappa(true);
    } finally {
      setInRicerca(false);
    }
  };

  // Usa GPS reale del dispositivo
  const geolocalizzaGPSDispositivo = () => {
    if (!navigator.geolocation) {
      setMessaggioStato('⚠️ Geolocalizzazione GPS non supportata da questo browser.');
      setTipoMessaggio('warning');
      return;
    }

    setInGPS(true);
    setMessaggioStato('Rilevamento coordinate GPS in corso...');
    setTipoMessaggio('info');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setInGPS(false);
        setMostraMappa(true);
        void eseguiReverseGeocoding(pos.coords.latitude, pos.coords.longitude);
      },
      (err) => {
        setInGPS(false);
        setMessaggioStato(`⚠️ Errore GPS: ${err.message || 'Permesso negato'}.`);
        setTipoMessaggio('warning');
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0
      }
    );
  };

  // Selezione di un suggerimento da Google Maps: autocompila Via/Piazza, Comune, CAP, Provincia e coordinate
  // senza salvare l'indirizzo nell'archivio dei luoghi censiti dall'app.
  const handleSelectGoogleSuggestion = async (info: RisultatoSelezioneIndirizzo) => {
    const typedBeforeSelect = dati.indirizzo;
    let parts: AddressParts | undefined = info.addressParts;
    let lat = info.lat;
    let lng = info.lng;

    // Fallback a Geocoding API se mancano Comune, CAP, Provincia o coordinate
    if (
      !parts ||
      !parts.comune ||
      !parts.cap ||
      !parts.provincia ||
      typeof lat !== 'number' ||
      typeof lng !== 'number'
    ) {
      try {
        setInRicerca(true);
        setMessaggioStato('Recupero Comune, CAP, Provincia e coordinate da Google Maps...');
        setTipoMessaggio('info');

        const baseUrl = realtime.getApiBaseUrl();
        const res = await fetch(`${baseUrl}/api/maps/geocode`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ address: info.indirizzo })
        });
        const geoData = await res.json().catch(() => ({}));
        if (geoData?.quotaExceeded) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        const geoParts: AddressParts | undefined = geoData?.result?.addressParts;
        if (geoParts || parts) {
          parts = {
            route: parts?.route || geoParts?.route,
            civico: parts?.civico || geoParts?.civico,
            via: parts?.via || geoParts?.via,
            comune: parts?.comune || geoParts?.comune,
            cap: parts?.cap || geoParts?.cap,
            provincia: parts?.provincia || geoParts?.provincia
          };
        }
        if (typeof lat !== 'number' && typeof geoData?.result?.lat === 'number') {
          lat = geoData.result.lat;
        }
        if (typeof lng !== 'number' && typeof geoData?.result?.lng === 'number') {
          lng = geoData.result.lng;
        }
      } catch {
        // Continua con i dati già ricevuti da Place Details
      } finally {
        setInRicerca(false);
      }
    }

    const viaFinale = extractCleanVia(parts, info.indirizzo, typedBeforeSelect) || typedBeforeSelect;
    const comuneDetected = (parts?.comune || '').trim();
    const comuneChanged = Boolean(
      comuneDetected &&
        dati.comune &&
        comuneDetected.toLowerCase() !== dati.comune.trim().toLowerCase()
    );
    const comuneFinale = comuneDetected || dati.comune;
    const capFinale =
      (parts?.cap || '').replace(/\D/g, '').slice(0, 5) || (comuneChanged ? '' : dati.cap);
    const provFinale =
      (parts?.provincia || '').trim().toUpperCase().slice(0, 2) ||
      (comuneChanged ? '' : dati.provincia);

    onChange({
      indirizzo: viaFinale,
      comune: comuneFinale,
      cap: capFinale,
      provincia: provFinale,
      lat:
        typeof lat === 'number' && !Number.isNaN(lat) ? Number(lat.toFixed(6)) : dati.lat,
      lng:
        typeof lng === 'number' && !Number.isNaN(lng) ? Number(lng.toFixed(6)) : dati.lng
    });

    const riepilogo = [
      viaFinale,
      capFinale,
      comuneFinale,
      provFinale ? `(${provFinale})` : ''
    ]
      .filter(Boolean)
      .join(', ');
    setMessaggioStato(`✓ Indirizzo completato da Google Maps: ${riepilogo}`);
    setTipoMessaggio('success');
  };

  return (
    <div className="space-y-3">
      {/* 4 Campi Separati di Residenza */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <div className="sm:col-span-6">
          <label className="block text-[11px] font-semibold text-slate-300 mb-1 flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-amber-400" />
            <span>Indirizzo di Residenza (Via/Piazza e civico) *</span>
          </label>
          <IndirizzoAutocompleteInput
            value={dati.indirizzo}
            onChange={(val) => onChange({ ...dati, indirizzo: val })}
            onClear={() => onChange({ ...dati, indirizzo: '' })}
            onSelectAddress={(info) => {
              void handleSelectGoogleSuggestion(info);
            }}
            knownAddresses={[]}
            vetStructures={[]}
            sediCroceOro={[]}
            onlyGoogleMaps={true}
            skipOnChangeOnSelect={true}
            accentTheme="amber"
            leftIcon="pin"
            hasClearButton={true}
            required={true}
            placeholder="Es: Via Roma 15 / Piazza Garibaldi 8"
          />
        </div>

        <div className="sm:col-span-3">
          <label className="block text-[11px] font-semibold text-slate-300 mb-1">
            Comune *
          </label>
          <input
            type="text"
            required
            value={dati.comune}
            onChange={(e) => onChange({ ...dati, comune: e.target.value })}
            placeholder="Es: Massa"
            className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none"
          />
        </div>

        <div className="sm:col-span-1.5 col-span-6">
          <label className="block text-[11px] font-semibold text-slate-300 mb-1">
            CAP *
          </label>
          <input
            type="text"
            maxLength={5}
            value={dati.cap}
            onChange={(e) => onChange({ ...dati, cap: e.target.value.replace(/\D/g, '') })}
            placeholder="54100"
            className="w-full px-2.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-amber-300 text-xs font-mono text-center focus:ring-1 focus:ring-amber-500 focus:outline-none"
          />
        </div>

        <div className="sm:col-span-1.5 col-span-6">
          <label className="block text-[11px] font-semibold text-slate-300 mb-1">
            Prov. *
          </label>
          <input
            type="text"
            maxLength={2}
            value={dati.provincia}
            onChange={(e) => onChange({ ...dati, provincia: e.target.value.toUpperCase().slice(0, 2) })}
            placeholder="MS"
            className="w-full px-2.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-amber-300 text-xs font-mono uppercase text-center focus:ring-1 focus:ring-amber-500 focus:outline-none font-bold"
          />
        </div>
      </div>

      {/* Pulsanti Geolocalizzazione e Mappa */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={geolocalizzaIndirizzoTesto}
            disabled={inRicerca}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 hover:text-white border border-amber-500/40 text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer disabled:opacity-50"
            title="Localizza automaticamente l'indirizzo scritto su Google Maps"
          >
            {inRicerca ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400" />
            ) : (
              <Search className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>Geolocalizza Indirizzo</span>
          </button>

          <button
            type="button"
            onClick={geolocalizzaGPSDispositivo}
            disabled={inGPS}
            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-sky-300 hover:text-white border border-sky-500/40 text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer disabled:opacity-50"
            title="Usa le coordinate GPS rilevate dal telefono o dal computer"
          >
            {inGPS ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-400" />
            ) : (
              <Navigation className="w-3.5 h-3.5 text-sky-400" />
            )}
            <span>Usa GPS Dispositivo</span>
          </button>

          <button
            type="button"
            onClick={() => setMostraMappa(!mostraMappa)}
            className="px-3 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-900 text-slate-300 hover:text-white border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5 text-amber-400" />
            <span>{mostraMappa ? 'Chiudi Mappa' : 'Apri Mappa & Sposta Pin'}</span>
          </button>
        </div>

        {dati.lat && dati.lng && (
          <div className="text-[10px] text-slate-400 font-mono bg-slate-950 px-2 py-1 rounded-lg border border-slate-800 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>GPS: {dati.lat.toFixed(5)}, {dati.lng.toFixed(5)}</span>
          </div>
        )}
      </div>

      {/* Messaggio di stato / feedback geolocalizzazione */}
      {messaggioStato && (
        <div
          className={`p-2 rounded-xl text-xs flex items-center gap-2 ${
            tipoMessaggio === 'success'
              ? 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-300'
              : tipoMessaggio === 'warning'
              ? 'bg-amber-950/60 border border-amber-500/40 text-amber-300'
              : 'bg-slate-950 border border-slate-800 text-slate-300'
          }`}
        >
          {tipoMessaggio === 'success' ? (
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          <span className="flex-1 text-[11px] leading-tight">{messaggioStato}</span>
        </div>
      )}

      {/* Contenitore Google Maps Interattivo con Pin Spostabile */}
      {mostraMappa && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
            <span className="flex items-center gap-1 font-semibold text-amber-300">
              <MapPin className="w-3.5 h-3.5 text-amber-400" />
              Trascina il pin dorato o fai clic su Google Maps per perfezionare la posizione precisa
            </span>
            <span className="text-[10px] text-slate-500">Google Maps</span>
          </div>
          <div
            className="w-full rounded-2xl border-2 border-amber-500/50 overflow-hidden shadow-inner bg-slate-950 relative z-10"
            style={{ height: '256px' }}
          >
            {canRenderMap ? (
              <APIProvider apiKey={apiKey} libraries={['marker']} language="it" region="IT">
                <GoogleMap
                  mapId={GMP_MAP_ID}
                  defaultCenter={{ lat: safeLat, lng: safeLng }}
                  defaultZoom={dati.lat ? 16 : 13}
                  gestureHandling="greedy"
                  style={{ width: '100%', height: '256px' }}
                  internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
                  onClick={(e) => {
                    const ll = e.detail?.latLng;
                    if (ll) {
                      void eseguiReverseGeocoding(ll.lat, ll.lng);
                    }
                  }}
                >
                  <GoogleMapCameraSync lat={safeLat} lng={safeLng} />
                  <AdvancedMarker
                    position={{ lat: safeLat, lng: safeLng }}
                    draggable={true}
                    title="Abitazione Volontario"
                    onDragEnd={(e) => {
                      const ll = e.latLng;
                      if (ll) {
                        void eseguiReverseGeocoding(ll.lat(), ll.lng());
                      }
                    }}
                  >
                    <Pin
                      background="#f59e0b"
                      borderColor="#ffffff"
                      glyphColor="#0f172a"
                      scale={1.15}
                    />
                  </AdvancedMarker>
                </GoogleMap>
              </APIProvider>
            ) : (
              <GoogleMapUnavailablePanel
                loading={loadingMapsKey}
                height="256px"
                lat={safeLat}
                lng={safeLng}
                label="Residenza"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
