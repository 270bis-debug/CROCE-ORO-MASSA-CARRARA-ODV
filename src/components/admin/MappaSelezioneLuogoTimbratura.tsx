import React, { useState, useCallback } from 'react';
import { APIProvider, Map as GoogleMap, AdvancedMarker, InfoWindow } from '@vis.gl/react-google-maps';
import { MapPin, Navigation, Search, Crosshair, Layers, Compass } from 'lucide-react';
import { realtime } from '../../services/realtime';
import {
  GMP_ATTRIBUTION_IDS,
  GMP_MAP_ID,
  GoogleMapCameraSync,
  GoogleMapCircle,
  GoogleMapUnavailablePanel,
  useGoogleMapsConfig
} from '../maps/GoogleMapsShared';

interface MappaSelezioneLuogoTimbraturaProps {
  lat: number;
  lng: number;
  raggioMetri: number;
  nomeLuogo?: string;
  indirizzoAttuale?: string;
  onPosizioneChange: (nuoveCoordinate: { lat: number; lng: number; indirizzo?: string }) => void;
}

export const MappaSelezioneLuogoTimbratura: React.FC<MappaSelezioneLuogoTimbraturaProps> = ({
  lat,
  lng,
  raggioMetri,
  nomeLuogo,
  indirizzoAttuale,
  onPosizioneChange
}) => {
  const safeLat = Number(lat) || 44.0365;
  const safeLng = Number(lng) || 10.1415;
  const raggioSicuro = Math.max(5, Number(raggioMetri) || 20);

  const [queryRicerca, setQueryRicerca] = useState('');
  const [inRicerca, setInRicerca] = useState(false);
  const [inGPS, setInGPS] = useState(false);
  const [indirizzoRilevato, setIndirizzoRilevato] = useState<string | null>(null);
  const [messaggioStato, setMessaggioStato] = useState<string | null>(null);
  const [tipoMessaggio, setTipoMessaggio] = useState<'info' | 'success' | 'warning'>('info');
  const [layerMappa, setLayerMappa] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [cameraZoom, setCameraZoom] = useState<number>(17);
  const [mostraPopup, setMostraPopup] = useState(false);

  const { apiKey, loading: loadingMapsKey, canRenderMap } = useGoogleMapsConfig();

  // Reverse Geocoding via Google Maps Platform (/api/maps/reverse-geocode)
  const eseguiReverseGeocoding = useCallback(
    async (newLat: number, newLng: number) => {
      try {
        setInRicerca(true);
        setMessaggioStato('Rilevamento indirizzo Google Maps della nuova posizione...');
        setTipoMessaggio('info');

        const baseUrl = realtime.getApiBaseUrl();
        const res = await fetch(`${baseUrl}/api/maps/reverse-geocode`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lat: newLat, lng: newLng })
        });
        const data = await res.json().catch(() => ({}));
        if (data?.quotaExceeded) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }

        const indFinale = String(data?.result?.formattedAddress || '').trim();
        setIndirizzoRilevato(indFinale || null);
        setMessaggioStato(
          indFinale
            ? `📍 Posizione: ${indFinale}`
            : `📍 Coordinate impostate: ${newLat.toFixed(5)}, ${newLng.toFixed(5)}`
        );
        setTipoMessaggio('success');

        onPosizioneChange({
          lat: Number(newLat.toFixed(6)),
          lng: Number(newLng.toFixed(6)),
          indirizzo: indFinale || undefined
        });
      } catch {
        setMessaggioStato(`📍 Coordinate salvate: ${newLat.toFixed(5)}, ${newLng.toFixed(5)}`);
        setTipoMessaggio('info');
        onPosizioneChange({
          lat: Number(newLat.toFixed(6)),
          lng: Number(newLng.toFixed(6))
        });
      } finally {
        setInRicerca(false);
      }
    },
    [onPosizioneChange]
  );

  // Forward Geocoding via Google Maps Platform (/api/maps/geocode)
  const handleCercaIndirizzo = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!queryRicerca.trim()) return;

    try {
      setInRicerca(true);
      setMessaggioStato(`Ricerca "${queryRicerca}" su Google Maps in corso...`);
      setTipoMessaggio('info');

      let queryCompleta = queryRicerca.trim();
      if (
        !queryCompleta.toLowerCase().includes('massa') &&
        !queryCompleta.toLowerCase().includes('carrara') &&
        !queryCompleta.toLowerCase().includes('toscana')
      ) {
        queryCompleta += ', Massa Carrara';
      }

      const baseUrl = realtime.getApiBaseUrl();
      const res = await fetch(`${baseUrl}/api/maps/geocode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: queryCompleta })
      });
      const data = await res.json().catch(() => ({}));
      if (data?.quotaExceeded) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }

      if (data?.result && typeof data.result.lat === 'number' && typeof data.result.lng === 'number') {
        const newLat = data.result.lat;
        const newLng = data.result.lng;
        const displayInd = data.result.formattedAddress || queryRicerca.trim();

        setCameraZoom(17);
        setIndirizzoRilevato(displayInd);
        setMessaggioStato(`✓ Luogo trovato: ${displayInd}`);
        setTipoMessaggio('success');

        onPosizioneChange({
          lat: Number(newLat.toFixed(6)),
          lng: Number(newLng.toFixed(6)),
          indirizzo: displayInd
        });
      } else {
        setMessaggioStato('⚠️ Nessun risultato trovato. Trascina direttamente il PIN sulla mappa.');
        setTipoMessaggio('warning');
      }
    } catch {
      setMessaggioStato('⚠️ Errore di connessione Google Maps. Puoi spostare il PIN manualmente.');
      setTipoMessaggio('warning');
    } finally {
      setInRicerca(false);
    }
  };

  // Geolocalizzazione con GPS reale del dispositivo
  const handleGPSDispositivo = () => {
    if (!navigator.geolocation) {
      setMessaggioStato('⚠️ GPS non supportato dal browser.');
      setTipoMessaggio('warning');
      return;
    }

    setInGPS(true);
    setMessaggioStato('Rilevamento GPS del tuo dispositivo...');
    setTipoMessaggio('info');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setInGPS(false);
        setCameraZoom(18);
        void eseguiReverseGeocoding(pos.coords.latitude, pos.coords.longitude);
      },
      (err) => {
        setInGPS(false);
        setMessaggioStato(`⚠️ Errore GPS: ${err.message}. Puoi trascinare il PIN sulla mappa.`);
        setTipoMessaggio('warning');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const spostaPinSuCoordinate = (targetLat: number, targetLng: number, zoom = 17) => {
    setCameraZoom(zoom);
    void eseguiReverseGeocoding(targetLat, targetLng);
  };

  return (
    <div className="space-y-2 bg-slate-950 p-3 sm:p-3.5 rounded-2xl border-2 border-teal-500/40 shadow-inner">
      {/* Header Mappa con Toolbar Ricerca e Strumenti */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-teal-500/20 text-teal-300 flex items-center justify-center font-bold border border-teal-500/40">
            <Compass className="w-4 h-4 text-teal-400" />
          </div>
          <div>
            <span className="text-xs font-black uppercase text-white flex items-center gap-1.5">
              <span>Geolocalizzazione PIN su Google Maps</span>
              <span className="px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-300 border border-teal-500/40 font-mono text-[10px]">
                Raggio: {raggioSicuro}m
              </span>
            </span>
            <span className="text-[10px] text-slate-400 block">
              Trascina il PIN o clicca ovunque sulla mappa per posizionare il punto di timbratura
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 self-end sm:self-center">
          <button
            type="button"
            onClick={handleGPSDispositivo}
            disabled={inGPS}
            className="px-2.5 py-1.5 rounded-xl bg-blue-900/60 hover:bg-blue-800 text-blue-200 border border-blue-600/50 text-[10.5px] font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 active:scale-95 shadow-sm"
            title="Sposta il PIN sulle coordinate GPS del tuo smartphone o computer"
          >
            <Navigation className={`w-3.5 h-3.5 text-blue-400 ${inGPS ? 'animate-spin' : ''}`} />
            <span>{inGPS ? 'Rilevamento...' : 'Mio GPS'}</span>
          </button>

          <button
            type="button"
            onClick={() => setLayerMappa(layerMappa === 'roadmap' ? 'hybrid' : 'roadmap')}
            className="px-2 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[10.5px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
            title="Alterna vista Stradale / Satellite"
          >
            <Layers className="w-3.5 h-3.5 text-cyan-400" />
            <span>{layerMappa === 'roadmap' ? 'Satellite' : 'Stradale'}</span>
          </button>

          <button
            type="button"
            onClick={() => setCameraZoom((z) => (z === 18 ? 17 : 18))}
            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors cursor-pointer"
            title="Centra vista sul PIN"
          >
            <Crosshair className="w-3.5 h-3.5 text-teal-400" />
          </button>
        </div>
      </div>

      {/* Barra di Ricerca Indirizzo / Luogo */}
      <div className="flex items-center gap-1.5">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={queryRicerca}
            onChange={(e) => setQueryRicerca(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleCercaIndirizzo();
              }
            }}
            placeholder="Cerca via, civico, piazza o edificio su Google Maps (es. Ospedale NOA, Piazza Betti...)"
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-teal-400 font-medium"
          />
        </div>
        <button
          type="button"
          onClick={() => handleCercaIndirizzo()}
          disabled={inRicerca || !queryRicerca.trim()}
          className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-40 text-white font-bold text-xs uppercase flex items-center gap-1 transition-all cursor-pointer shrink-0"
        >
          <Search className="w-3 h-3" />
          <span>Trova</span>
        </button>
      </div>

      {/* Contenitore Google Maps */}
      <div className="relative rounded-2xl overflow-hidden border border-teal-500/30 shadow-lg bg-slate-900" style={{ height: '310px' }}>
        {canRenderMap ? (
          <APIProvider apiKey={apiKey} libraries={['marker']} language="it" region="IT">
            <GoogleMap
              mapId={GMP_MAP_ID}
              defaultCenter={{ lat: safeLat, lng: safeLng }}
              defaultZoom={17}
              mapTypeId={layerMappa}
              gestureHandling="greedy"
              style={{ width: '100%', height: '310px' }}
              internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
              onClick={(e) => {
                const ll = e.detail?.latLng;
                if (ll) {
                  void eseguiReverseGeocoding(ll.lat, ll.lng);
                }
              }}
            >
              <GoogleMapCameraSync lat={safeLat} lng={safeLng} zoom={cameraZoom} />
              <GoogleMapCircle
                center={{ lat: safeLat, lng: safeLng }}
                radius={raggioSicuro}
                strokeColor="#0d9488"
                fillColor="#14b8a6"
                fillOpacity={0.22}
                strokeWeight={2}
              />
              <AdvancedMarker
                position={{ lat: safeLat, lng: safeLng }}
                draggable={true}
                title={nomeLuogo || 'Luogo Timbratura'}
                onClick={() => setMostraPopup((prev) => !prev)}
                onDragEnd={(e) => {
                  const ll = e.latLng;
                  if (ll) {
                    void eseguiReverseGeocoding(ll.lat(), ll.lng());
                  }
                }}
              >
                <div className="w-9 h-9 rounded-full bg-teal-600 border-2 border-white shadow-xl flex items-center justify-center text-white cursor-grab">
                  <MapPin className="w-4 h-4" />
                </div>
              </AdvancedMarker>
              {mostraPopup && (
                <InfoWindow
                  position={{ lat: safeLat, lng: safeLng }}
                  onCloseClick={() => setMostraPopup(false)}
                >
                  <div className="text-slate-900 text-xs text-center">
                    <div className="font-bold text-teal-700">{nomeLuogo || 'Nuovo Luogo Timbratura'}</div>
                    <div className="text-[11px] font-semibold">Raggio di Validità: {raggioSicuro}m</div>
                  </div>
                </InfoWindow>
              )}
            </GoogleMap>
          </APIProvider>
        ) : (
          <GoogleMapUnavailablePanel
            loading={loadingMapsKey}
            height="310px"
            lat={safeLat}
            lng={safeLng}
            label={nomeLuogo}
          />
        )}

        <div className="absolute top-2 left-2 z-20 pointer-events-none">
          <div className="bg-slate-950/85 backdrop-blur-md px-2.5 py-1.5 rounded-xl border border-teal-500/40 text-[10.5px] font-bold text-teal-300 shadow-md flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-teal-400 animate-ping inline-block" />
            <span>Clicca o trascina il PIN per posizionare</span>
          </div>
        </div>

        <div className="absolute bottom-2 right-2 z-20 pointer-events-none">
          <div className="bg-slate-950/90 backdrop-blur-md px-2.5 py-1 rounded-xl border border-slate-800 text-[10px] font-mono text-slate-300 shadow-md flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full border-2 border-teal-400 bg-teal-500/30 inline-block" />
            <span>Raggio Timbratura: <strong>{raggioSicuro}m</strong></span>
          </div>
        </div>
      </div>

      {/* Info Posizione Rilevata e Coordinate Live */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pt-1 text-[11px]">
        <div className="flex items-center gap-1.5 text-slate-300 min-w-0">
          <MapPin className="w-3.5 h-3.5 text-teal-400 shrink-0" />
          <span className="truncate">
            {indirizzoRilevato || indirizzoAttuale || 'Indirizzo rilevato dalle coordinate del PIN'}
          </span>
          {indirizzoRilevato && indirizzoRilevato !== indirizzoAttuale && (
            <button
              type="button"
              onClick={() => {
                onPosizioneChange({
                  lat: Number(safeLat.toFixed(6)),
                  lng: Number(safeLng.toFixed(6)),
                  indirizzo: indirizzoRilevato
                });
                setMessaggioStato('✓ Indirizzo applicato al modulo!');
                setTipoMessaggio('success');
              }}
              className="ml-1 px-2 py-0.5 rounded-lg bg-teal-900/60 hover:bg-teal-800 text-teal-200 border border-teal-600/40 font-bold text-[10px] cursor-pointer shrink-0"
              title="Copia questo indirizzo nel campo 'Indirizzo Completo'"
            >
              Applica Indirizzo
            </button>
          )}
        </div>

        <div className="text-[10px] font-mono text-slate-400 shrink-0 self-end sm:self-center">
          Lat: <strong className="text-white">{safeLat.toFixed(6)}</strong> • Lng:{' '}
          <strong className="text-white">{safeLng.toFixed(6)}</strong>
        </div>
      </div>

      {/* Stato o Feedback */}
      {messaggioStato && (
        <div
          className={`p-2 rounded-xl text-[10.5px] font-semibold flex items-center justify-between gap-2 ${
            tipoMessaggio === 'success'
              ? 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-200'
              : tipoMessaggio === 'warning'
              ? 'bg-amber-950/60 border border-amber-500/40 text-amber-200'
              : 'bg-slate-900 border border-slate-700 text-slate-300'
          }`}
        >
          <span>{messaggioStato}</span>
          <button
            type="button"
            onClick={() => setMessaggioStato(null)}
            className="text-slate-400 hover:text-white text-xs cursor-pointer px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Bottoni Rapidi Centra su Luoghi Noti del Territorio */}
      <div className="flex items-center gap-1.5 flex-wrap pt-1 text-[10px] text-slate-400">
        <span className="font-bold text-slate-500">Centra PIN su:</span>
        {[
          { nome: 'Massa Sede', lat: 44.0365, lng: 10.1415 },
          { nome: 'Ospedale NOA', lat: 44.0289, lng: 10.1264 },
          { nome: 'Marina di Massa', lat: 44.0042, lng: 10.1118 },
          { nome: 'Carrara Centro', lat: 44.0789, lng: 10.1015 },
          { nome: 'CarraraFiere', lat: 44.0456, lng: 10.0412 },
          { nome: 'Forte dei Marmi', lat: 43.9575, lng: 10.1742 },
          { nome: 'Aulla', lat: 44.2128, lng: 9.9678 }
        ].map((p) => (
          <button
            key={p.nome}
            type="button"
            onClick={() => spostaPinSuCoordinate(p.lat, p.lng)}
            className="px-2 py-0.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 hover:border-slate-700 transition-colors cursor-pointer"
          >
            {p.nome}
          </button>
        ))}
      </div>
    </div>
  );
};
