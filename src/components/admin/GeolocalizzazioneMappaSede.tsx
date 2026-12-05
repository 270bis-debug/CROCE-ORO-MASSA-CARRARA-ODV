import React, { useEffect, useState, useCallback } from 'react';
import { APIProvider, Map as GoogleMap, AdvancedMarker, InfoWindow } from '@vis.gl/react-google-maps';
import {
  MapPin,
  Compass,
  Search,
  Navigation,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ExternalLink,
  SlidersHorizontal,
  Building2,
  Copy,
  ClipboardPaste,
  Layers,
  Target
} from 'lucide-react';
import { realtime } from '../../services/realtime';
import {
  GMP_ATTRIBUTION_IDS,
  GMP_MAP_ID,
  GoogleMapCameraSync,
  GoogleMapCircle,
  GoogleMapUnavailablePanel,
  useGoogleMapsConfig
} from '../maps/GoogleMapsShared';

interface GeolocalizzazioneMappaSedeProps {
  lat: number;
  lng: number;
  raggioMetri?: number;
  onChangeRaggioMetri?: (raggioMetri: number) => void;
  indirizzo?: string;
  comune?: string;
  cap?: string;
  nomeSede?: string;
  onChange: (coordinate: { lat: number; lng: number }) => void;
}

const PRESET_RAGGI_METRI = [10, 20, 30, 50, 100, 150, 250, 500];
const MIN_RAGGIO_METRI = 5;
const MAX_RAGGIO_METRI = 5000;

const DEFAULT_LAT = 44.01700;
const DEFAULT_LNG = 10.15121;

const PRESET_SEDI_NOTE = [
  { nome: 'Massa Le Jare', lat: 44.01700, lng: 10.15121, desc: 'Sede Operativa H24 & Centrale' },
  { nome: 'Massa Ronchi', lat: 43.99419, lng: 10.12367, desc: 'Sede Legale & Territoriale' },
  { nome: 'Carrara (Fossone / Monteverde)', lat: 44.06672, lng: 10.04921, desc: 'Sezione Territoriale Carrara (Fossone / Monteverde)' },
  { nome: 'Avenza Stazione FS', lat: 44.04120, lng: 10.06740, desc: 'Presidio Territoriale Avenza' }
];

export const GeolocalizzazioneMappaSede: React.FC<GeolocalizzazioneMappaSedeProps> = ({
  lat,
  lng,
  raggioMetri,
  onChangeRaggioMetri,
  indirizzo = '',
  comune = 'Massa',
  cap = '54100',
  nomeSede = 'Sede Associativa',
  onChange
}) => {
  const [metodoScelto, setMetodoScelto] = useState<'mappa' | 'manuale'>('mappa');
  const [tipoMappa, setTipoMappa] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [mostraInfoSede, setMostraInfoSede] = useState(false);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [cameraZoom, setCameraZoom] = useState<number>(16);

  const safeLat = lat && !Number.isNaN(lat) && lat !== 0 ? lat : DEFAULT_LAT;
  const safeLng = lng && !Number.isNaN(lng) && lng !== 0 ? lng : DEFAULT_LNG;

  const raggioEffettivo =
    typeof raggioMetri === 'number' && Number.isFinite(raggioMetri) && raggioMetri >= MIN_RAGGIO_METRI
      ? Math.min(MAX_RAGGIO_METRI, Math.round(raggioMetri))
      : 30;
  const [raggioInputTesto, setRaggioInputTesto] = useState<string>(String(raggioEffettivo));

  useEffect(() => {
    setRaggioInputTesto(String(raggioEffettivo));
  }, [raggioEffettivo]);

  const { apiKey, loading: loadingMapsKey, canRenderMap } = useGoogleMapsConfig();

  const [inRicercaIndirizzo, setInRicercaIndirizzo] = useState(false);
  const [inRilevamentoGps, setInRilevamentoGps] = useState(false);
  const [messaggioStato, setMessaggioStato] = useState<string | null>(null);
  const [tipoMessaggio, setTipoMessaggio] = useState<'info' | 'success' | 'warning'>('info');

  const [incollaInput, setIncollaInput] = useState('');
  const [mostraIncolla, setMostraIncolla] = useState(false);

  const aggiornaPosizioneMarker = useCallback(
    (nuovaLat: number, nuovaLng: number, zoom?: number) => {
      const latArrotondata = Number(nuovaLat.toFixed(6));
      const lngArrotondata = Number(nuovaLng.toFixed(6));
      onChange({ lat: latArrotondata, lng: lngArrotondata });
      if (typeof zoom === 'number') {
        setCameraZoom(zoom);
      }
    },
    [onChange]
  );

  const adattaZoomAlRaggio = useCallback(() => {
    setFitTrigger((n) => n + 1);
  }, []);

  // Forward Geocoding via Google Maps Platform (/api/maps/geocode)
  const geolocalizzaIndirizzo = async () => {
    const queryParts = [indirizzo, comune, cap, 'Toscana', 'Italia'].filter(Boolean);
    const query = queryParts.join(', ');

    if (!indirizzo.trim() && !comune.trim()) {
      setMessaggioStato("⚠️ Inserisci prima l'Indirizzo o il Comune per calcolare le coordinate.");
      setTipoMessaggio('warning');
      return;
    }

    try {
      setInRicercaIndirizzo(true);
      setMessaggioStato("Geocoding Google Maps in corso dall'indirizzo inserito...");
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
        aggiornaPosizioneMarker(data.result.lat, data.result.lng, 17);
        setMessaggioStato(
          `✓ Sede geolocalizzata su Google Maps: [${data.result.lat.toFixed(5)}, ${data.result.lng.toFixed(5)}]`
        );
        setTipoMessaggio('success');
      } else {
        setMessaggioStato(
          '⚠️ Indirizzo civico esatto non trovato. Clicca sulla mappa nel punto esatto o inserisci le coordinate.'
        );
        setTipoMessaggio('warning');
      }
    } catch {
      setMessaggioStato(
        '⚠️ Servizio Google Maps non raggiungibile. Puoi posizionare il pin manualmente cliccando sulla mappa.'
      );
      setTipoMessaggio('warning');
    } finally {
      setInRicercaIndirizzo(false);
    }
  };

  // Rileva posizione GPS reale dal dispositivo dell'amministratore
  const rilevaPosizioneGPSDispositivo = () => {
    if (!navigator.geolocation) {
      setMessaggioStato('⚠️ Geolocalizzazione GPS non supportata da questo browser.');
      setTipoMessaggio('warning');
      return;
    }

    setInRilevamentoGps(true);
    setMessaggioStato('Rilevamento coordinate GPS attuali del dispositivo in corso...');
    setTipoMessaggio('info');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setInRilevamentoGps(false);
        const newLat = pos.coords.latitude;
        const newLng = pos.coords.longitude;
        aggiornaPosizioneMarker(newLat, newLng, 17);
        setMessaggioStato(
          `✓ Posizione GPS del dispositivo rilevata: [${newLat.toFixed(5)}, ${newLng.toFixed(5)}] (Accuratezza: ±${Math.round(pos.coords.accuracy)}m)`
        );
        setTipoMessaggio('success');
      },
      (err) => {
        setInRilevamentoGps(false);
        setMessaggioStato(`⚠️ Errore GPS: ${err.message || 'Permesso di posizione negato'}.`);
        setTipoMessaggio('warning');
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 0 }
    );
  };

  const handleApplicaCoordinateIncollate = () => {
    const pulite = incollaInput.trim();
    if (!pulite) return;

    const parti = pulite.split(/[,;\s]+/).filter(Boolean);
    if (parti.length >= 2) {
      const pLat = parseFloat(parti[0]);
      const pLng = parseFloat(parti[1]);
      if (!Number.isNaN(pLat) && !Number.isNaN(pLng) && pLat >= -90 && pLat <= 90 && pLng >= -180 && pLng <= 180) {
        aggiornaPosizioneMarker(pLat, pLng, 16);
        setMessaggioStato(`✓ Coordinate applicate: [${pLat.toFixed(5)}, ${pLng.toFixed(5)}]`);
        setTipoMessaggio('success');
        setIncollaInput('');
        setMostraIncolla(false);
        return;
      }
    }
    setMessaggioStato('⚠️ Formato coordinate non riconosciuto. Esempio valido: "44.01700, 10.15121"');
    setTipoMessaggio('warning');
  };

  return (
    <div className="space-y-3 bg-slate-950/80 p-3.5 sm:p-4 rounded-2xl border border-slate-800">
      {/* Intestazione e Scelta del Metodo Preferito */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 pb-2 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-rose-400" />
            <span className="font-bold text-white text-xs uppercase tracking-wider">
              Posizione Geografica Sede Territoriale (Google Maps)
            </span>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Scegli il metodo che preferisci per localizzare la sede:
          </p>
        </div>

        <div className="flex items-center p-1 bg-slate-900 border border-slate-700 rounded-xl text-xs shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setMetodoScelto('mappa')}
            className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              metodoScelto === 'mappa'
                ? 'bg-rose-600 text-white shadow-md shadow-rose-900/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Geolocalizza su Mappa</span>
          </button>

          <button
            type="button"
            onClick={() => setMetodoScelto('manuale')}
            className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              metodoScelto === 'manuale'
                ? 'bg-rose-600 text-white shadow-md shadow-rose-900/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Coordinate Manuali</span>
          </button>
        </div>
      </div>

      {/* Messaggi di stato */}
      {messaggioStato && (
        <div
          className={`p-2.5 rounded-xl text-xs flex items-center gap-2 animate-in fade-in ${
            tipoMessaggio === 'success'
              ? 'bg-emerald-950/70 border border-emerald-500/60 text-emerald-200'
              : tipoMessaggio === 'warning'
              ? 'bg-amber-950/70 border border-amber-500/60 text-amber-200'
              : 'bg-blue-950/70 border border-blue-500/60 text-blue-200'
          }`}
        >
          {tipoMessaggio === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : tipoMessaggio === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          ) : (
            <RefreshCw className="w-4 h-4 text-blue-400 animate-spin shrink-0" />
          )}
          <span className="leading-snug">{messaggioStato}</span>
        </div>
      )}

      {/* METODO 1: GEOLOCALIZZAZIONE SU GOOGLE MAPS */}
      <div className={metodoScelto === 'mappa' ? 'space-y-2.5 block animate-in fade-in duration-200' : 'hidden'}>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={geolocalizzaIndirizzo}
              disabled={inRicercaIndirizzo}
              className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-rose-300 font-bold flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95 disabled:opacity-50"
              title="Trova le coordinate dell'indirizzo tramite Google Maps e posiziona il pin"
            >
              <Search className={`w-3.5 h-3.5 text-rose-400 ${inRicercaIndirizzo ? 'animate-spin' : ''}`} />
              <span>{inRicercaIndirizzo ? 'Ricerca...' : 'Calcola da Indirizzo'}</span>
            </button>

            <button
              type="button"
              onClick={rilevaPosizioneGPSDispositivo}
              disabled={inRilevamentoGps}
              className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95 disabled:opacity-50"
              title="Rileva e applica le coordinate GPS attuali del dispositivo"
            >
              <Navigation className={`w-3.5 h-3.5 text-amber-400 ${inRilevamentoGps ? 'animate-spin' : ''}`} />
              <span>{inRilevamentoGps ? 'GPS...' : 'Usa Posizione Dispositivo'}</span>
            </button>

            <button
              type="button"
              onClick={() => setTipoMappa(tipoMappa === 'roadmap' ? 'hybrid' : 'roadmap')}
              className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Alterna tra vista stradale e satellitare Google Maps"
            >
              <Layers className="w-3.5 h-3.5 text-cyan-400" />
              <span>{tipoMappa === 'roadmap' ? 'Vista Satellitare' : 'Vista Stradale'}</span>
            </button>
          </div>

          <div className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-slate-300 flex items-center gap-1.5 flex-wrap">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
            <span>Lat: <strong>{Number(safeLat).toFixed(5)}</strong></span>
            <span>•</span>
            <span>Lng: <strong>{Number(safeLng).toFixed(5)}</strong></span>
            {onChangeRaggioMetri && (
              <>
                <span>•</span>
                <span className="text-rose-300">Raggio: <strong>{raggioEffettivo} m</strong></span>
              </>
            )}
          </div>
        </div>

        {/* Container Google Maps (altezza esplicita) */}
        <div className="relative rounded-2xl overflow-hidden border-2 border-slate-700 shadow-2xl bg-slate-900" style={{ height: '288px' }}>
          {canRenderMap ? (
            <APIProvider apiKey={apiKey} libraries={['marker']} language="it" region="IT">
              <GoogleMap
                mapId={GMP_MAP_ID}
                defaultCenter={{ lat: safeLat, lng: safeLng }}
                defaultZoom={16}
                mapTypeId={tipoMappa}
                gestureHandling="greedy"
                style={{ width: '100%', height: '288px' }}
                internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
                onClick={(e) => {
                  const ll = e.detail?.latLng;
                  if (ll) {
                    aggiornaPosizioneMarker(ll.lat, ll.lng);
                    setMessaggioStato(`✓ Pin spostato sulla posizione cliccata: [${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}]`);
                    setTipoMessaggio('success');
                  }
                }}
              >
                <GoogleMapCameraSync lat={safeLat} lng={safeLng} zoom={cameraZoom} />
                <GoogleMapCircle
                  center={{ lat: safeLat, lng: safeLng }}
                  radius={raggioEffettivo}
                  strokeColor="#e11d48"
                  fillColor="#f43f5e"
                  fillOpacity={0.22}
                  strokeWeight={2}
                  fitBoundsTrigger={fitTrigger}
                />
                <AdvancedMarker
                  position={{ lat: safeLat, lng: safeLng }}
                  draggable={true}
                  title={nomeSede || 'Sede Territoriale'}
                  onClick={() => setMostraInfoSede((prev) => !prev)}
                  onDragEnd={(e) => {
                    const ll = e.latLng;
                    if (ll) {
                      const nLat = ll.lat();
                      const nLng = ll.lng();
                      aggiornaPosizioneMarker(nLat, nLng);
                      setMessaggioStato(`✓ Nuova posizione impostata: [${nLat.toFixed(5)}, ${nLng.toFixed(5)}]`);
                      setTipoMessaggio('success');
                    }
                  }}
                >
                  <div className="relative flex items-center justify-center cursor-grab">
                    <div className="w-9 h-9 rounded-full bg-rose-600 border-2 border-white shadow-xl flex items-center justify-center text-white">
                      <Building2 className="w-4 h-4" />
                    </div>
                  </div>
                </AdvancedMarker>

                {mostraInfoSede && (
                  <InfoWindow
                    position={{ lat: safeLat, lng: safeLng }}
                    onCloseClick={() => setMostraInfoSede(false)}
                  >
                    <div className="text-slate-900 text-xs p-0.5 text-center">
                      <div className="font-bold text-rose-700">{nomeSede || 'Sede Territoriale'}</div>
                      <div className="font-mono text-[10px] text-slate-600">
                        {safeLat.toFixed(5)}, {safeLng.toFixed(5)}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-800">Raggio Pin: {raggioEffettivo} m</div>
                    </div>
                  </InfoWindow>
                )}
              </GoogleMap>
            </APIProvider>
          ) : (
            <GoogleMapUnavailablePanel
              loading={loadingMapsKey}
              height="288px"
              lat={safeLat}
              lng={safeLng}
              label={nomeSede}
            />
          )}

          <div className="absolute bottom-2 left-2 right-2 z-20 pointer-events-none flex justify-center">
            <span className="px-3 py-1 rounded-full bg-slate-950/90 backdrop-blur-md border border-slate-700 text-slate-300 text-[10px] font-semibold shadow-lg text-center">
              Clicca su qualsiasi punto della mappa o trascina il puntatore rosso per posizionare la sede
            </span>
          </div>
        </div>

        {/* Preset Rapidi Sedi Territoriali Croce Oro */}
        <div className="pt-1">
          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wide mb-1 flex items-center gap-1">
            <Building2 className="w-3 h-3 text-slate-500" />
            <span>Oppure seleziona un presidio territoriale noto:</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {PRESET_SEDI_NOTE.map((preset) => (
              <button
                key={preset.nome}
                type="button"
                onClick={() => {
                  aggiornaPosizioneMarker(preset.lat, preset.lng, 17);
                  setMessaggioStato(`✓ Mappa posizionata su: ${preset.nome}`);
                  setTipoMessaggio('success');
                }}
                className="p-1.5 px-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-rose-500/50 text-left transition-all cursor-pointer group"
              >
                <span className="block text-[11px] font-bold text-white group-hover:text-rose-400 truncate">
                  {preset.nome}
                </span>
                <span className="block text-[9px] text-slate-500 font-mono">
                  {preset.lat.toFixed(4)}, {preset.lng.toFixed(4)}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* METODO 2: INSERIMENTO MANUALE DELLE COORDINATE GPS */}
      {metodoScelto === 'manuale' && (
        <div className="space-y-3 animate-in fade-in duration-200">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-400 font-bold mb-1 flex items-center justify-between text-xs">
                <span>Latitudine GPS *</span>
                <span className="text-[10px] text-slate-500 font-mono">Range: -90.0 .. +90.0</span>
              </label>
              <input
                type="number"
                step="0.000001"
                required
                value={lat}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!Number.isNaN(val)) onChange({ lat: val, lng });
                }}
                placeholder="es. 44.01700"
                className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono font-bold text-xs focus:ring-2 focus:ring-rose-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-slate-400 font-bold mb-1 flex items-center justify-between text-xs">
                <span>Longitudine GPS *</span>
                <span className="text-[10px] text-slate-500 font-mono">Range: -180.0 .. +180.0</span>
              </label>
              <input
                type="number"
                step="0.000001"
                required
                value={lng}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!Number.isNaN(val)) onChange({ lat, lng: val });
                }}
                placeholder="es. 10.15121"
                className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono font-bold text-xs focus:ring-2 focus:ring-rose-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/80 text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMostraIncolla(!mostraIncolla)}
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-bold flex items-center gap-1.5 cursor-pointer text-[11px]"
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-rose-400" />
                <span>Incolla Stringa Coordinate (Lat, Lng)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (typeof navigator !== 'undefined' && navigator.clipboard) {
                    navigator.clipboard.writeText(`${lat.toFixed(6)}, ${lng.toFixed(6)}`);
                    setMessaggioStato(`✓ Coordinate ${lat.toFixed(6)}, ${lng.toFixed(6)} copiate negli appunti!`);
                    setTipoMessaggio('success');
                    setTimeout(() => setMessaggioStato(null), 3000);
                  }
                }}
                className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer text-[11px]"
                title="Copia coordinate negli appunti"
              >
                <Copy className="w-3 h-3" />
                <span>Copia</span>
              </button>
            </div>

            {lat && lng && (
              <a
                href={`https://www.google.com/maps?q=${lat},${lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-rose-400 hover:text-rose-300 flex items-center gap-1 text-[11px] underline"
                title="Verifica posizione inserita su Google Maps"
              >
                <span>Verifica punto su Google Maps</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

          {mostraIncolla && (
            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-700 flex items-center gap-2 animate-in fade-in">
              <input
                type="text"
                value={incollaInput}
                onChange={(e) => setIncollaInput(e.target.value)}
                placeholder="Incolla qui es: 44.01700, 10.15121"
                className="flex-1 p-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono text-xs focus:ring-1 focus:ring-rose-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleApplicaCoordinateIncollate}
                className="px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs uppercase cursor-pointer"
              >
                Applica
              </button>
            </div>
          )}
        </div>
      )}

      {/* GRANDEZZA PIN GEOGRAFICO (RAGGIO IN METRI) PER SINGOLA SEDE */}
      {onChangeRaggioMetri && (
        <div className="p-3 rounded-xl bg-slate-900/90 border border-rose-500/35 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Target className="w-4 h-4 text-rose-400 shrink-0" />
              <div>
                <span className="text-[11px] font-black uppercase text-rose-300 block leading-tight">
                  Grandezza Pin Geografico (Raggio in Metri)
                </span>
                <span className="text-[10px] text-slate-400">
                  Imposta singolarmente l&apos;ampiezza dell&apos;area geografica GPS di questa sede/sezione (min {MIN_RAGGIO_METRI} m • max {MAX_RAGGIO_METRI} m).
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-lg bg-rose-950/80 border border-rose-500/40 text-rose-200 font-mono font-black text-xs">
                {raggioEffettivo} m <span className="text-[10px] font-normal text-rose-300/80">(Ø {raggioEffettivo * 2} m)</span>
              </span>
              {metodoScelto === 'mappa' && canRenderMap && (
                <button
                  type="button"
                  onClick={adattaZoomAlRaggio}
                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-bold text-slate-200 cursor-pointer"
                  title="Centra e adatta lo zoom della mappa al raggio impostato"
                >
                  Adatta zoom
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
            <div className="sm:col-span-4 flex items-center gap-1.5">
              <input
                type="number"
                min={MIN_RAGGIO_METRI}
                max={MAX_RAGGIO_METRI}
                step={5}
                value={raggioInputTesto}
                onChange={(e) => {
                  const raw = e.target.value;
                  setRaggioInputTesto(raw);
                  const parsed = parseInt(raw, 10);
                  if (!Number.isNaN(parsed) && parsed >= MIN_RAGGIO_METRI && parsed <= MAX_RAGGIO_METRI) {
                    onChangeRaggioMetri(parsed);
                  }
                }}
                onBlur={() => {
                  const parsed = parseInt(raggioInputTesto, 10);
                  const clamped = Number.isNaN(parsed)
                    ? 30
                    : Math.max(MIN_RAGGIO_METRI, Math.min(MAX_RAGGIO_METRI, parsed));
                  setRaggioInputTesto(String(clamped));
                  onChangeRaggioMetri(clamped);
                }}
                className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-black text-xs focus:ring-2 focus:ring-rose-500 focus:outline-none"
                aria-label="Grandezza pin geografico in metri"
              />
              <span className="text-xs font-black text-rose-300 shrink-0">metri</span>
            </div>

            <div className="sm:col-span-8 flex flex-col gap-1">
              <input
                type="range"
                min={MIN_RAGGIO_METRI}
                max={500}
                step={5}
                value={Math.min(500, raggioEffettivo)}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  if (!Number.isNaN(v)) {
                    setRaggioInputTesto(String(v));
                    onChangeRaggioMetri(v);
                  }
                }}
                className="w-full accent-rose-500 cursor-pointer"
                aria-label="Regola raggio pin geografico in metri"
              />
              <div className="flex justify-between text-[9.5px] font-mono text-slate-500">
                <span>5 m</span>
                <span>100 m</span>
                <span>250 m</span>
                <span>500 m (o digita fino a 5000 m)</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[10px] font-bold text-slate-400 uppercase mr-1">Preset rapidi:</span>
            {PRESET_RAGGI_METRI.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setRaggioInputTesto(String(m));
                  onChangeRaggioMetri(m);
                }}
                className={`px-2 py-0.5 rounded-lg text-[10.5px] font-mono font-bold transition-all cursor-pointer border ${
                  raggioEffettivo === m
                    ? 'bg-rose-600 text-white border-rose-400 shadow'
                    : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-rose-500/60 hover:text-white'
                }`}
              >
                {m} m
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
