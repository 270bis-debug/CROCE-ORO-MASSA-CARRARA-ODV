/// <reference types="google.maps" />
import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { APIProvider, Map as GoogleMap, AdvancedMarker, InfoWindow, useMap } from '@vis.gl/react-google-maps';
import {
  Navigation,
  Locate,
  ZoomIn,
  ZoomOut,
  Compass,
  MapPin,
  Radio,
  Play,
  Pause,
  Gauge,
  Crosshair,
  Share2,
  History,
  Rewind,
  FastForward,
  RotateCcw,
  Download,
  Route,
  X
} from 'lucide-react';
import { SEDI_CROCE_ORO, SedeCroceOro } from '../data/sediCroceOro';
import { formatISODateItaly, formatTimeItaly } from '../utils/italianTime';
import {
  GMP_ATTRIBUTION_IDS,
  GMP_MAP_ID,
  GoogleMapCircle,
  GoogleMapPolyline,
  GoogleMapUnavailablePanel,
  useGoogleMapsConfig
} from './maps/GoogleMapsShared';

export interface PosizioneGPS {
  lat: number;
  lng: number;
  accuratezza?: number;
  velocita?: number | null;
  orario: string;
  indirizzoRilevato?: string;
  heading?: number;
}

export interface PuntoCronologiaGPS {
  id: string;
  lat: number;
  lng: number;
  orario: string;
  velocita: number;
  heading: number;
  accuratezza?: number;
  timestamp: number;
}

export interface VolontarioLoggatoMappa {
  id: string;
  nome: string;
  qualifica?: string;
  lat: number;
  lng: number;
  orario?: string;
  isDiTurno?: boolean;
  inServizio?: boolean;
  mezzo?: string;
  coordArrivo?: { lat: number; lng: number; tipo: 'obiettivo' | 'destinazione'; orario?: string } | null;
}

interface MappaOperativaProps {
  posizioneMezzo: PosizioneGPS;
  indirizzoObiettivo?: string;
  coordinateObiettivo?: { lat: number; lng: number };
  indirizzoDestinazione?: string;
  coordinateDestinazione?: { lat: number; lng: number };
  nomeMezzo?: string;
  codiceMissione?: string;
  statoMissione?: string;
  onAggiornaPosizione?: () => void;
  onAggiornaCoordinate?: (nuovaPos: PosizioneGPS) => void;
  onCondividiPosizione?: () => void;
  haDichiaratoPartenza?: boolean;
  autoMovimento?: boolean;
  volontariLoggatiMappa?: VolontarioLoggatoMappa[];
  coordAncoraggioAmbulanza?: { lat: number; lng: number; tipo: 'obiettivo' | 'destinazione'; orario?: string } | null;
  inServizioAttivo?: boolean;
  nomeVolontarioAttivo?: string;
}

function calcolaDistanzaMetriMappa(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function calcolaBearing(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

const WAYPOINTS_MASSA_CARRARA = [
  { lat: 44.0357, lng: 10.1415 },
  { lat: 44.0372, lng: 10.1340 },
  { lat: 44.0321, lng: 10.1190 },
  { lat: 44.0245, lng: 10.1080 },
  { lat: 44.0150, lng: 10.0910 },
  { lat: 44.0085, lng: 10.0750 },
  { lat: 44.0130, lng: 10.0620 },
  { lat: 44.0280, lng: 10.0540 },
  { lat: 44.0430, lng: 10.0520 },
  { lat: 44.0480, lng: 10.0720 },
  { lat: 44.0440, lng: 10.1050 },
  { lat: 44.0380, lng: 10.1320 }
];

type PopupSelection =
  | { kind: 'sede'; sede: SedeCroceOro }
  | { kind: 'mezzo' }
  | { kind: 'omino_spostato'; distanza: number }
  | { kind: 'volontario'; vol: VolontarioLoggatoMappa; asVehicle: boolean; distanza?: number }
  | { kind: 'obiettivo' }
  | { kind: 'destinazione' }
  | { kind: 'waypoint'; idx: number; pt: PuntoCronologiaGPS };

const VehiclePinVisual: React.FC<{ siglaMezzo: string; headingDeg: number }> = ({ siglaMezzo, headingDeg }) => {
  const deg = Math.round(headingDeg);
  const upper = (siglaMezzo || '').toUpperCase();
  const isFuoristradaPC = upper.includes('T4607') || upper.includes('T4613');
  const isDobloGiallo = upper.includes('T4608');
  const isFurgoneBianco = upper.includes('T4615');
  const isPullmanPiccolo = upper.includes('T4611');
  const siglaBreve = siglaMezzo.split(' ')[0] || 'MEZZO';

  const badgeText = isFuoristradaPC
    ? `🚙 ${siglaBreve} PC 4x4`
    : isDobloGiallo
    ? `🚐 ${siglaBreve} Doblò`
    : isFurgoneBianco
    ? `🚐 ${siglaBreve} Furgone`
    : isPullmanPiccolo
    ? `🚌 ${siglaBreve} Pullman`
    : `🚑 ${siglaBreve}`;

  const bodyFill = isFuoristradaPC
    ? '#0a327d'
    : isDobloGiallo
    ? '#facc15'
    : '#ffffff';
  const strokeColor = isFuoristradaPC
    ? '#f59e0b'
    : isDobloGiallo
    ? '#ca8a04'
    : isPullmanPiccolo
    ? '#0284c7'
    : '#bfa353';

  return (
    <div className="relative w-16 h-16 flex items-center justify-center cursor-pointer select-none">
      <div
        className="absolute w-14 h-14 rounded-full animate-ping"
        style={{ background: 'radial-gradient(circle, rgba(16,185,129,0.3) 0%, rgba(16,185,129,0) 70%)' }}
      />
      <div
        style={{
          transform: `rotate(${deg}deg)`,
          transition: 'transform 0.5s ease-out',
          filter: 'drop-shadow(0 4px 6px rgba(0,0,0,0.6))'
        }}
      >
        <svg width="46" height="24" viewBox="0 0 52 28" fill="none">
          <rect x="2" y="3" width="48" height="22" rx="5" fill="#090d16" opacity="0.35" />
          <rect x="8" y="1" width="8" height="3.5" rx="1.5" fill="#1e293b" />
          <rect x="36" y="1" width="8" height="3.5" rx="1.5" fill="#1e293b" />
          <rect x="8" y="23.5" width="8" height="3.5" rx="1.5" fill="#1e293b" />
          <rect x="36" y="23.5" width="8" height="3.5" rx="1.5" fill="#1e293b" />
          <rect x="4" y="3" width="44" height="22" rx="5" fill={bodyFill} stroke={strokeColor} strokeWidth="1.4" />
          <path d="M36 7 C39 7, 42 9, 43 14 C42 19, 39 21, 36 21 Z" fill="#0f172a" />
          <rect x="10" y="3.5" width="24" height="3" fill={isFuoristradaPC ? '#f97316' : '#facc15'} />
          <rect x="10" y="21.5" width="24" height="3" fill={isFuoristradaPC ? '#f97316' : '#facc15'} />
          <rect x="20" y="9.5" width="10" height="9" rx="2" fill="#1d1a60" stroke="#bfa353" strokeWidth="0.8" />
          <path d="M25 11 V17 M22 14 H28" stroke="#ef4444" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="32" cy="7.5" r="2.2" fill="#38bdf8" />
          <circle cx="32" cy="20.5" r="2.2" fill="#2563eb" />
        </svg>
      </div>
      <div className="absolute -bottom-2 bg-slate-900/95 border border-[#bfa353] rounded-md px-1.5 py-0.5 font-mono text-[9px] font-black text-yellow-400 whitespace-nowrap shadow">
        {badgeText}
      </div>
    </div>
  );
};

const PersonPinVisual: React.FC<{ nomeLabel: string; isDiTurno?: boolean; extraTag?: string }> = ({
  nomeLabel,
  isDiTurno,
  extraTag
}) => {
  const shortName = nomeLabel.length > 20 ? `${nomeLabel.slice(0, 19)}…` : nomeLabel;
  const accent = isDiTurno ? '#10b981' : '#38bdf8';
  const bgCircle = isDiTurno ? '#064e3b' : '#0c4a6e';

  return (
    <div className="relative w-14 h-14 flex items-center justify-center cursor-pointer select-none">
      <div
        className="w-9 h-9 rounded-full flex items-center justify-center shadow-lg"
        style={{ background: bgCircle, border: `2.5px solid ${accent}` }}
      >
        <svg width="20" height="22" viewBox="0 0 24 26" fill="none">
          <circle cx="12" cy="6.2" r="4" fill="#ffffff" />
          <path d="M5 22.5C5 17.4 8.1 13.8 12 13.8C15.9 13.8 19 17.4 19 22.5" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M8.5 14.8L12 19L15.5 14.8" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <div
        className="absolute -bottom-2.5 bg-slate-900/95 rounded-md px-1.5 py-0.5 text-[9px] font-black text-slate-50 whitespace-nowrap shadow"
        style={{ border: `1.5px solid ${accent}` }}
      >
        {shortName}{extraTag ? ` • ${extraTag}` : ''}
      </div>
    </div>
  );
};

interface MapImperativeHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  setView: (lat: number, lng: number, zoom?: number) => void;
  fitPoints: (points: Array<{ lat: number; lng: number }>) => void;
}

const OperationalMapController: React.FC<{
  handleRef: React.MutableRefObject<MapImperativeHandle | null>;
  seguiMezzoContinuo: boolean;
  centerTarget: { lat: number; lng: number };
  onZoomChange: (z: number) => void;
  onUserInteract: () => void;
}> = ({ handleRef, seguiMezzoContinuo, centerTarget, onZoomChange, onUserInteract }) => {
  const map = useMap();

  useEffect(() => {
    if (!map) return;

    handleRef.current = {
      zoomIn: () => {
        const z = map.getZoom() ?? 15;
        map.setZoom(Math.min(20, z + 1));
      },
      zoomOut: () => {
        const z = map.getZoom() ?? 15;
        map.setZoom(Math.max(4, z - 1));
      },
      setView: (lat: number, lng: number, zoom?: number) => {
        map.panTo({ lat, lng });
        if (typeof zoom === 'number') map.setZoom(zoom);
      },
      fitPoints: (points) => {
        if (typeof google === 'undefined' || !google.maps || points.length === 0) return;
        const bounds = new google.maps.LatLngBounds();
        points.forEach((p) => bounds.extend(p));
        map.fitBounds(bounds, 48);
      }
    };

    const zoomListener = map.addListener('zoom_changed', () => {
      const z = map.getZoom();
      if (typeof z === 'number') onZoomChange(z);
    });
    const dragListener = map.addListener('dragstart', () => {
      onUserInteract();
    });

    return () => {
      handleRef.current = null;
      zoomListener.remove();
      dragListener.remove();
    };
  }, [map, handleRef, onZoomChange, onUserInteract]);

  useEffect(() => {
    if (!map || !seguiMezzoContinuo) return;
    if (Number.isFinite(centerTarget.lat) && Number.isFinite(centerTarget.lng)) {
      map.panTo(centerTarget);
    }
  }, [map, seguiMezzoContinuo, centerTarget.lat, centerTarget.lng]);

  return null;
};

export const MappaOperativa: React.FC<MappaOperativaProps> = ({
  posizioneMezzo,
  coordinateObiettivo = { lat: 44.0430, lng: 10.0520 },
  indirizzoObiettivo = 'Marina di Massa / Carrara',
  indirizzoDestinazione,
  coordinateDestinazione,
  nomeMezzo = 'T4606 AMBULANZA',
  codiceMissione,
  statoMissione = 'IN SERVIZIO',
  onAggiornaCoordinate,
  onCondividiPosizione,
  haDichiaratoPartenza = false,
  autoMovimento = false,
  volontariLoggatiMappa = [],
  coordAncoraggioAmbulanza = null,
  inServizioAttivo = false,
  nomeVolontarioAttivo = ''
}) => {
  const { apiKey, loading: loadingMapsKey, canRenderMap } = useGoogleMapsConfig();
  const mapHandleRef = useRef<MapImperativeHandle | null>(null);
  const waypointIndexRef = useRef<number>(0);
  const lastPosRef = useRef<{ lat: number; lng: number }>({
    lat: posizioneMezzo.lat,
    lng: posizioneMezzo.lng
  });

  const [confermaAzzeraCronologia, setConfermaAzzeraCronologia] = useState(false);
  const [currentZoom, setCurrentZoom] = useState<number>(15);
  const [tipoMappa, setTipoMappa] = useState<'streets' | 'satellite'>('streets');
  const [seguiMezzoContinuo, setSeguiMezzoContinuo] = useState<boolean>(true);
  const [movimentoLiveAttivo, setMovimentoLiveAttivo] = useState<boolean>(Boolean(autoMovimento));
  const [velocitaIstantanea, setVelocitaIstantanea] = useState<number>(45);
  const [angoloPrua, setAngoloPrua] = useState<number>(285);
  const [tracciaPosizioni, setTracciaPosizioni] = useState<Array<{ lat: number; lng: number }>>([]);
  const [popupAttivo, setPopupAttivo] = useState<PopupSelection | null>(null);

  const [cronologiaGPS, setCronologiaGPS] = useState<PuntoCronologiaGPS[]>(() => {
    try {
      const key = `croceoro_gps_history_${codiceMissione || 'corrente'}`;
      const saved = localStorage.getItem(key);
      if (saved) return JSON.parse(saved);
    } catch {}
    const baseTime = Date.now() - 12 * 60 * 1000;
    return WAYPOINTS_MASSA_CARRARA.slice(0, 5).map((wp, idx) => ({
      id: `pt-init-${idx}`,
      lat: wp.lat,
      lng: wp.lng,
      orario: formatTimeItaly(baseTime + idx * 2.2 * 60 * 1000, true),
      velocita: 40 + (idx % 3) * 9,
      heading: 265 + idx * 12,
      accuratezza: 8,
      timestamp: baseTime + idx * 2.2 * 60 * 1000
    }));
  });

  const [modalitaRivediPercorso, setModalitaRivediPercorso] = useState<boolean>(false);
  const [indiceReplay, setIndiceReplay] = useState<number>(0);
  const [inRiproduzioneReplay, setInRiproduzioneReplay] = useState<boolean>(false);
  const [velocitaReplay, setVelocitaReplay] = useState<number>(1);
  const [mostraTuttiPuntiWaypoint, setMostraTuttiPuntiWaypoint] = useState<boolean>(false);

  // Calcola bearing, traccia e cronologia GPS al variare della posizione mezzo
  useEffect(() => {
    let bearing = angoloPrua;
    if (lastPosRef.current.lat !== posizioneMezzo.lat || lastPosRef.current.lng !== posizioneMezzo.lng) {
      bearing = calcolaBearing(
        lastPosRef.current.lat,
        lastPosRef.current.lng,
        posizioneMezzo.lat,
        posizioneMezzo.lng
      );
      setAngoloPrua(bearing);
      lastPosRef.current = { lat: posizioneMezzo.lat, lng: posizioneMezzo.lng };
    }

    setTracciaPosizioni((prev) => {
      const nuovo = { lat: posizioneMezzo.lat, lng: posizioneMezzo.lng };
      if (prev.length === 0) return [nuovo];
      const ultimo = prev[prev.length - 1];
      if (Math.abs(ultimo.lat - nuovo.lat) > 0.00008 || Math.abs(ultimo.lng - nuovo.lng) > 0.00008) {
        return [...prev.slice(-60), nuovo];
      }
      return prev;
    });

    setCronologiaGPS((prev) => {
      const ultimo = prev[prev.length - 1];
      if (
        ultimo &&
        Math.abs(ultimo.lat - posizioneMezzo.lat) < 0.00008 &&
        Math.abs(ultimo.lng - posizioneMezzo.lng) < 0.00008
      ) {
        return prev;
      }
      const pt: PuntoCronologiaGPS = {
        id: `pt-${Date.now()}-${prev.length}`,
        lat: posizioneMezzo.lat,
        lng: posizioneMezzo.lng,
        orario: posizioneMezzo.orario || formatTimeItaly(undefined, true),
        velocita: Math.round(posizioneMezzo.velocita ?? velocitaIstantanea ?? 45),
        heading: Math.round(bearing),
        accuratezza: Math.round(posizioneMezzo.accuratezza || 10),
        timestamp: Date.now()
      };
      const aggiornata = [...prev, pt];
      try {
        localStorage.setItem(`croceoro_gps_history_${codiceMissione || 'corrente'}`, JSON.stringify(aggiornata));
      } catch {}
      return aggiornata;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posizioneMezzo.lat, posizioneMezzo.lng, posizioneMezzo.orario, codiceMissione]);

  useEffect(() => {
    if (autoMovimento) setMovimentoLiveAttivo(true);
  }, [autoMovimento]);

  // Simulatore movimento continuo mezzo
  useEffect(() => {
    if (!movimentoLiveAttivo) return;
    const interval = setInterval(() => {
      waypointIndexRef.current = (waypointIndexRef.current + 1) % WAYPOINTS_MASSA_CARRARA.length;
      const targetWaypoint = WAYPOINTS_MASSA_CARRARA[waypointIndexRef.current];
      const newLat = targetWaypoint.lat + (Math.random() - 0.5) * 0.0006;
      const newLng = targetWaypoint.lng + (Math.random() - 0.5) * 0.0006;
      const nuovaVel = 40 + Math.floor(Math.random() * 28);
      setVelocitaIstantanea(nuovaVel);

      if (onAggiornaCoordinate) {
        onAggiornaCoordinate({
          lat: newLat,
          lng: newLng,
          accuratezza: 6 + Math.floor(Math.random() * 6),
          velocita: nuovaVel,
          orario: formatTimeItaly(undefined, true)
        });
      }
    }, 1400);
    return () => clearInterval(interval);
  }, [movimentoLiveAttivo, onAggiornaCoordinate]);

  // Timer riproduzione replay
  useEffect(() => {
    if (!modalitaRivediPercorso || !inRiproduzioneReplay || cronologiaGPS.length === 0) return;
    const intervalTime = Math.max(200, Math.floor(1000 / velocitaReplay));
    const timer = setInterval(() => {
      setIndiceReplay((prev) => {
        if (prev >= cronologiaGPS.length - 1) {
          setInRiproduzioneReplay(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalTime);
    return () => clearInterval(timer);
  }, [modalitaRivediPercorso, inRiproduzioneReplay, velocitaReplay, cronologiaGPS.length]);

  const puntoSelezionatoReplay = cronologiaGPS[Math.min(indiceReplay, Math.max(0, cronologiaGPS.length - 1))];

  useEffect(() => {
    if (modalitaRivediPercorso && puntoSelezionatoReplay && mapHandleRef.current) {
      mapHandleRef.current.setView(puntoSelezionatoReplay.lat, puntoSelezionatoReplay.lng);
    }
  }, [modalitaRivediPercorso, puntoSelezionatoReplay]);

  const effCoordinateObiettivo = useMemo(
    () => coordinateObiettivo || { lat: 44.0430, lng: 10.0520 },
    [coordinateObiettivo]
  );
  const effIndirizzoObiettivo =
    (indirizzoObiettivo && indirizzoObiettivo.trim()) || 'Marina di Massa (Piazza Betti / Litorale)';

  const { posDestinazione, nomeDestinazioneEffettivo } = useMemo(() => {
    let dest = { lat: 44.0205, lng: 10.1250 };
    const nome = (indirizzoDestinazione && indirizzoDestinazione.trim()) || 'Ospedale delle Apuane (NOA Massa)';

    if (coordinateDestinazione) {
      dest = { lat: coordinateDestinazione.lat, lng: coordinateDestinazione.lng };
    } else if (indirizzoDestinazione && indirizzoDestinazione.trim()) {
      const dLower = indirizzoDestinazione.toLowerCase();
      if (dLower.includes('monteverde') || dLower.includes('fossone') || dLower.includes('carrara')) {
        dest = { lat: 44.066716, lng: 10.049207 };
      } else if (dLower.includes('como') || dLower.includes('ronchi')) {
        dest = { lat: 43.99419, lng: 10.12367 };
      } else if (dLower.includes('jare') || dLower.includes('massa')) {
        dest = { lat: 44.01700, lng: 10.15121 };
      } else if (dLower.includes('pietrasanta') || dLower.includes('villeparisis')) {
        dest = { lat: 43.92771, lng: 10.20194 };
      } else if (dLower.includes('aulla') || dLower.includes('lunigiana')) {
        dest = { lat: 44.21455, lng: 9.96779 };
      } else if (dLower.includes('haziel') || dLower.includes('santo stefano')) {
        dest = { lat: 44.1500, lng: 9.9200 };
      }
    }
    return { posDestinazione: dest, nomeDestinazioneEffettivo: nome };
  }, [coordinateDestinazione, indirizzoDestinazione]);

  const mostraAmbulanzaPrincipale = Boolean(inServizioAttivo || haDichiaratoPartenza);
  const posAmbulanzaEffettiva =
    mostraAmbulanzaPrincipale && coordAncoraggioAmbulanza
      ? { lat: coordAncoraggioAmbulanza.lat, lng: coordAncoraggioAmbulanza.lng }
      : { lat: posizioneMezzo.lat, lng: posizioneMezzo.lng };

  const hidePrimaryBecauseVolunteersList = !mostraAmbulanzaPrincipale && volontariLoggatiMappa.length > 0;
  const distanzaDaAncoraggio =
    mostraAmbulanzaPrincipale && coordAncoraggioAmbulanza
      ? calcolaDistanzaMetriMappa(
          coordAncoraggioAmbulanza.lat,
          coordAncoraggioAmbulanza.lng,
          posizioneMezzo.lat,
          posizioneMezzo.lng
        )
      : 0;

  const replayPath = useMemo(
    () => cronologiaGPS.map((p) => ({ lat: p.lat, lng: p.lng })),
    [cronologiaGPS]
  );

  const handleUserInteract = useCallback(() => {
    setSeguiMezzoContinuo(false);
  }, []);

  const centraSuMezzo = () => {
    mapHandleRef.current?.setView(posizioneMezzo.lat, posizioneMezzo.lng, 16);
    if (!hidePrimaryBecauseVolunteersList) setPopupAttivo({ kind: 'mezzo' });
  };

  const centraSuObiettivo = () => {
    mapHandleRef.current?.setView(effCoordinateObiettivo.lat, effCoordinateObiettivo.lng, 16);
    setPopupAttivo({ kind: 'obiettivo' });
  };

  const adattaVistaGlobale = () => {
    setSeguiMezzoContinuo(false);
    mapHandleRef.current?.fitPoints([
      { lat: posizioneMezzo.lat, lng: posizioneMezzo.lng },
      effCoordinateObiettivo
    ]);
  };

  const esportaTracciaGPSCsv = () => {
    if (cronologiaGPS.length === 0) return;
    const headers = ['Punto', 'Orario', 'Latitudine', 'Longitudine', 'Velocita (km/h)', 'Prua (deg)', 'Accuratezza (m)'];
    const rows = cronologiaGPS.map(
      (pt, idx) =>
        `${idx + 1};"${pt.orario}";${pt.lat.toFixed(6)};${pt.lng.toFixed(6)};${pt.velocita};${pt.heading};${pt.accuratezza ?? 10}`
    );
    const content = '\uFEFF' + [headers.join(';'), ...rows].join('\r\n');
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `traccia_gps_${(nomeMezzo || 'mezzo').replace(/\s+/g, '_')}_${(codiceMissione || 'missione').replace(/\s+/g, '_')}_${formatISODateItaly()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const svuotaCronologiaGPS = () => {
    if (!confermaAzzeraCronologia) {
      setConfermaAzzeraCronologia(true);
      setTimeout(() => setConfermaAzzeraCronologia(false), 5000);
      return;
    }
    setConfermaAzzeraCronologia(false);
    setCronologiaGPS([]);
    setIndiceReplay(0);
    setInRiproduzioneReplay(false);
    try {
      localStorage.removeItem(`croceoro_gps_history_${codiceMissione || 'corrente'}`);
    } catch {}
  };

  return (
    <div className="relative rounded-2xl overflow-hidden border border-slate-700 bg-slate-900 shadow-2xl flex flex-col">
      {/* Intestazione Mappa con Indicatori Live & Tasto Rivedi Percorso GPS */}
      <div className="bg-slate-900/95 backdrop-blur-md px-3.5 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 z-10">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
          <span className="text-xs font-black uppercase text-amber-400 flex items-center gap-1.5 tracking-wide">
            <Radio className="w-3.5 h-3.5 text-emerald-400" />
            Mappa Operativa Google Maps Real-Time &amp; Tracciamento
          </span>

          <button
            type="button"
            onClick={() => {
              const nuovoStato = !modalitaRivediPercorso;
              setModalitaRivediPercorso(nuovoStato);
              if (nuovoStato) {
                setIndiceReplay(0);
                setInRiproduzioneReplay(false);
                setSeguiMezzoContinuo(false);
                if (cronologiaGPS.length > 0) {
                  mapHandleRef.current?.setView(cronologiaGPS[0].lat, cronologiaGPS[0].lng, 15);
                }
              } else {
                setSeguiMezzoContinuo(true);
              }
            }}
            className={`px-2.5 py-1 rounded-xl text-[11px] font-black uppercase flex items-center gap-1.5 transition-all shadow-md active:scale-95 cursor-pointer ${
              modalitaRivediPercorso
                ? 'bg-cyan-500 text-slate-950 ring-2 ring-cyan-300 font-extrabold'
                : 'bg-slate-800 text-cyan-300 hover:text-white border border-cyan-500/40 hover:bg-cyan-950/60'
            }`}
            title="Traccia e visualizza la cronologia delle posizioni GPS per rivedere il percorso della missione"
          >
            <History className="w-3.5 h-3.5" />
            <span>Cronologia Percorso ({cronologiaGPS.length} pt)</span>
          </button>
        </div>

        <div className="flex items-center flex-wrap gap-2 text-[10px] text-slate-300 font-mono">
          <span className="bg-slate-950 px-2 py-0.5 rounded border border-slate-800 text-emerald-400 font-bold flex items-center gap-1">
            <Gauge className="w-3 h-3 text-emerald-400" />
            {velocitaIstantanea} KM/H
          </span>
          <span className="bg-slate-950 px-2 py-0.5 rounded border border-slate-800 text-amber-300 font-bold">
            LAT: {posizioneMezzo.lat.toFixed(4)} | LNG: {posizioneMezzo.lng.toFixed(4)}
          </span>
          <span className="bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800 text-slate-400">
            {posizioneMezzo.orario}
          </span>
        </div>
      </div>

      {/* PANNELLO REVISIONE PERCORSO GPS (REPLAY & CRONOLOGIA) */}
      {modalitaRivediPercorso && (
        <div className="bg-slate-950/95 border-b border-cyan-500/40 p-3 text-slate-200 space-y-2.5 animate-in slide-in-from-top duration-200 z-20">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse" />
              <span className="text-xs font-black uppercase text-cyan-300 tracking-wide flex items-center gap-1.5">
                <Route className="w-4 h-4 text-cyan-400" />
                Revisione Percorso GPS Effettuato
              </span>
              {codiceMissione && (
                <span className="text-[10px] bg-slate-900 px-2 py-0.5 rounded text-amber-300 font-mono border border-slate-700">
                  Missione: {codiceMissione}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={esportaTracciaGPSCsv}
                className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-[10px] uppercase flex items-center gap-1 cursor-pointer transition-all active:scale-95"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Esporta CSV</span>
              </button>

              <button
                type="button"
                onClick={() => setMostraTuttiPuntiWaypoint(!mostraTuttiPuntiWaypoint)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase transition-all cursor-pointer ${
                  mostraTuttiPuntiWaypoint
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:text-white border border-slate-700'
                }`}
              >
                {mostraTuttiPuntiWaypoint ? 'Nascondi Pin Waypoint' : 'Mostra Pin Waypoint'}
              </button>

              <button
                type="button"
                onClick={svuotaCronologiaGPS}
                className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                  confermaAzzeraCronologia
                    ? 'bg-red-700 text-white border-red-400 animate-pulse'
                    : 'bg-slate-800 hover:bg-red-950 text-slate-400 hover:text-red-300 border-slate-700'
                }`}
              >
                {confermaAzzeraCronologia ? 'Conferma Azzera?' : 'Azzera'}
              </button>

              <button
                type="button"
                onClick={() => setModalitaRivediPercorso(false)}
                className="w-6 h-6 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                title="Chiudi revisione percorso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="text-cyan-400 font-bold">
                  Punto {cronologiaGPS.length > 0 ? indiceReplay + 1 : 0} di {cronologiaGPS.length}
                </span>
                {puntoSelezionatoReplay && (
                  <span className="text-white font-bold bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800">
                    🕒 {puntoSelezionatoReplay.orario}
                  </span>
                )}
              </span>

              {puntoSelezionatoReplay && (
                <div className="flex items-center gap-2">
                  <span className="text-emerald-400 font-bold">🚀 {puntoSelezionatoReplay.velocita} km/h</span>
                  <span className="text-amber-300 font-bold">🧭 {puntoSelezionatoReplay.heading}°</span>
                  <span className="text-slate-400 text-[10px]">
                    Lat: {puntoSelezionatoReplay.lat.toFixed(4)} | Lng: {puntoSelezionatoReplay.lng.toFixed(4)}
                  </span>
                </div>
              )}
            </div>

            <input
              type="range"
              min="0"
              max={Math.max(0, cronologiaGPS.length - 1)}
              value={indiceReplay}
              onChange={(e) => {
                setIndiceReplay(parseInt(e.target.value, 10));
                setInRiproduzioneReplay(false);
              }}
              disabled={cronologiaGPS.length <= 1}
              className="w-full accent-cyan-400 h-2 bg-slate-800 rounded-lg cursor-pointer"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setIndiceReplay(0);
                  setInRiproduzioneReplay(false);
                }}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold cursor-pointer"
                title="Torna alla partenza del viaggio"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setIndiceReplay((p) => Math.max(0, p - 1));
                  setInRiproduzioneReplay(false);
                }}
                disabled={indiceReplay <= 0}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-40 cursor-pointer"
              >
                <Rewind className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  if (indiceReplay >= cronologiaGPS.length - 1) setIndiceReplay(0);
                  setInRiproduzioneReplay(!inRiproduzioneReplay);
                }}
                className={`px-3 py-1 rounded-lg font-black text-xs uppercase flex items-center gap-1.5 shadow-md active:scale-95 transition-all cursor-pointer ${
                  inRiproduzioneReplay
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold'
                    : 'bg-cyan-600 hover:bg-cyan-500 text-white'
                }`}
              >
                {inRiproduzioneReplay ? (
                  <>
                    <Pause className="w-3.5 h-3.5 text-slate-950" />
                    <span>Pausa Replay</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 text-white" />
                    <span>Riproduci Percorso</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setIndiceReplay((p) => Math.min(cronologiaGPS.length - 1, p + 1));
                  setInRiproduzioneReplay(false);
                }}
                disabled={indiceReplay >= cronologiaGPS.length - 1}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-40 cursor-pointer"
              >
                <FastForward className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800 text-[10px] font-bold">
              {[1, 2, 4].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setVelocitaReplay(v)}
                  className={`px-2 py-0.5 rounded cursor-pointer ${
                    velocitaReplay === v
                      ? 'bg-cyan-500 text-slate-950 font-black'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {v}x
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Area Google Maps Interattiva */}
      <div className="relative w-full" style={{ height: '400px' }}>
        {canRenderMap ? (
          <APIProvider apiKey={apiKey} libraries={['marker']} language="it" region="IT">
            <GoogleMap
              mapId={GMP_MAP_ID}
              defaultCenter={{ lat: posizioneMezzo.lat, lng: posizioneMezzo.lng }}
              defaultZoom={15}
              mapTypeId={tipoMappa === 'satellite' ? 'hybrid' : 'roadmap'}
              disableDefaultUI={true}
              gestureHandling="greedy"
              style={{ width: '100%', height: '400px' }}
              internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
              onClick={() => setPopupAttivo(null)}
            >
              <OperationalMapController
                handleRef={mapHandleRef}
                seguiMezzoContinuo={seguiMezzoContinuo && !modalitaRivediPercorso}
                centerTarget={{ lat: posizioneMezzo.lat, lng: posizioneMezzo.lng }}
                onZoomChange={setCurrentZoom}
                onUserInteract={handleUserInteract}
              />

              {/* Cerchio accuratezza GPS */}
              <GoogleMapCircle
                center={{ lat: posizioneMezzo.lat, lng: posizioneMezzo.lng }}
                radius={posizioneMezzo.accuratezza || 18}
                strokeColor="#10b981"
                fillColor="#10b981"
                fillOpacity={0.14}
                strokeWeight={1.5}
              />

              {/* Scia percorso mezzo */}
              {tracciaPosizioni.length > 1 && (
                <GoogleMapPolyline
                  path={tracciaPosizioni}
                  strokeColor="#10b981"
                  strokeWeight={4}
                  strokeOpacity={0.85}
                />
              )}

              {/* Rotta Mezzo -> Obiettivo */}
              <GoogleMapPolyline
                path={[
                  { lat: posizioneMezzo.lat, lng: posizioneMezzo.lng },
                  effCoordinateObiettivo
                ]}
                strokeColor="#ef4444"
                strokeWeight={3}
                strokeOpacity={0.75}
                dashed={true}
              />

              {/* Rotta Obiettivo -> Destinazione */}
              <GoogleMapPolyline
                path={[effCoordinateObiettivo, posDestinazione]}
                strokeColor="#10b981"
                strokeWeight={3}
                strokeOpacity={0.75}
                dashed={true}
              />

              {/* Tether volontario >10m dal mezzo ancorato */}
              {mostraAmbulanzaPrincipale && coordAncoraggioAmbulanza && distanzaDaAncoraggio > 10 && (
                <GoogleMapPolyline
                  path={[
                    { lat: coordAncoraggioAmbulanza.lat, lng: coordAncoraggioAmbulanza.lng },
                    { lat: posizioneMezzo.lat, lng: posizioneMezzo.lng }
                  ]}
                  strokeColor="#f59e0b"
                  strokeWeight={2.5}
                  strokeOpacity={0.9}
                  dashed={true}
                />
              )}

              {/* Tracciato Replay */}
              {modalitaRivediPercorso && replayPath.length > 1 && (
                <GoogleMapPolyline
                  path={replayPath}
                  strokeColor="#06b6d4"
                  strokeWeight={4.5}
                  strokeOpacity={0.9}
                  dashed={true}
                />
              )}

              {/* Sedi Ufficiali Croce Oro */}
              {SEDI_CROCE_ORO.map((sede) => (
                <AdvancedMarker
                  key={sede.id}
                  position={{ lat: sede.coordinate.lat, lng: sede.coordinate.lng }}
                  zIndex={600}
                  title={sede.nome}
                  onClick={() => setPopupAttivo({ kind: 'sede', sede })}
                >
                  <div className="relative w-12 h-12 flex items-center justify-center cursor-pointer">
                    <div className="w-9 h-9 bg-[#1d1a60] border-2 border-yellow-400 rounded-full flex items-center justify-center shadow-lg text-base">
                      🏛️
                    </div>
                    <div className="absolute -bottom-3 bg-[#1d1a60] border border-yellow-400 rounded px-1.5 py-0.2 text-[8.5px] font-black text-yellow-300 uppercase whitespace-nowrap shadow">
                      Sede {sede.sezione}
                    </div>
                  </div>
                </AdvancedMarker>
              ))}

              {/* Marker Obiettivo */}
              <AdvancedMarker
                position={effCoordinateObiettivo}
                zIndex={800}
                title={`Obiettivo: ${effIndirizzoObiettivo}`}
                onClick={() => setPopupAttivo({ kind: 'obiettivo' })}
              >
                <div className="relative w-12 h-12 flex items-center justify-center cursor-pointer">
                  <div className="w-9 h-9 bg-red-600 border-2 border-white rounded-full flex items-center justify-center shadow-lg text-base">
                    🎯
                  </div>
                  <div className="absolute -bottom-3 bg-red-900 border border-red-400 rounded px-1.5 text-[8.5px] font-black text-white uppercase whitespace-nowrap shadow">
                    OBIETTIVO
                  </div>
                </div>
              </AdvancedMarker>

              {/* Marker Destinazione */}
              <AdvancedMarker
                position={posDestinazione}
                zIndex={750}
                title={`Destinazione: ${nomeDestinazioneEffettivo}`}
                onClick={() => setPopupAttivo({ kind: 'destinazione' })}
              >
                <div className="relative w-12 h-12 flex items-center justify-center cursor-pointer">
                  <div className="w-9 h-9 bg-emerald-600 border-2 border-white rounded-full flex items-center justify-center shadow-lg text-base">
                    🏥
                  </div>
                  <div className="absolute -bottom-3 bg-emerald-950 border border-emerald-400 rounded px-1.5 text-[8.5px] font-black text-emerald-200 uppercase whitespace-nowrap shadow">
                    DESTINAZIONE
                  </div>
                </div>
              </AdvancedMarker>

              {/* Marker Principale (Mezzo o Volontario) */}
              {!hidePrimaryBecauseVolunteersList && (
                <AdvancedMarker
                  position={posAmbulanzaEffettiva}
                  zIndex={1000}
                  title={mostraAmbulanzaPrincipale ? nomeMezzo : nomeVolontarioAttivo || 'Volontario'}
                  onClick={() => setPopupAttivo({ kind: 'mezzo' })}
                >
                  {mostraAmbulanzaPrincipale ? (
                    <VehiclePinVisual siglaMezzo={nomeMezzo} headingDeg={angoloPrua} />
                  ) : (
                    <PersonPinVisual nomeLabel={nomeVolontarioAttivo || 'Volontario Live'} isDiTurno={false} />
                  )}
                </AdvancedMarker>
              )}

              {/* Omino separato se volontario >10m dal mezzo ancorato */}
              {mostraAmbulanzaPrincipale && coordAncoraggioAmbulanza && distanzaDaAncoraggio > 10 && (
                <AdvancedMarker
                  position={{ lat: posizioneMezzo.lat, lng: posizioneMezzo.lng }}
                  zIndex={1050}
                  title={nomeVolontarioAttivo || 'Volontario a piedi'}
                  onClick={() => setPopupAttivo({ kind: 'omino_spostato', distanza: distanzaDaAncoraggio })}
                >
                  <PersonPinVisual
                    nomeLabel={nomeVolontarioAttivo || 'Volontario'}
                    isDiTurno={true}
                    extraTag={`${distanzaDaAncoraggio}m`}
                  />
                </AdvancedMarker>
              )}

              {/* Volontari loggati live */}
              {volontariLoggatiMappa.map((vol) => {
                if (typeof vol.lat !== 'number' || typeof vol.lng !== 'number') return null;
                if (vol.inServizio) {
                  if (
                    mostraAmbulanzaPrincipale &&
                    Math.abs(vol.lat - posizioneMezzo.lat) < 0.00005 &&
                    Math.abs(vol.lng - posizioneMezzo.lng) < 0.00005
                  ) {
                    return null;
                  }
                  const anchor = vol.coordArrivo
                    ? { lat: vol.coordArrivo.lat, lng: vol.coordArrivo.lng }
                    : { lat: vol.lat, lng: vol.lng };
                  const dist = vol.coordArrivo
                    ? calcolaDistanzaMetriMappa(vol.coordArrivo.lat, vol.coordArrivo.lng, vol.lat, vol.lng)
                    : 0;

                  return (
                    <React.Fragment key={`vol-srv-${vol.id}`}>
                      <AdvancedMarker
                        position={anchor}
                        zIndex={980}
                        title={vol.mezzo || vol.nome}
                        onClick={() => setPopupAttivo({ kind: 'volontario', vol, asVehicle: true })}
                      >
                        <VehiclePinVisual siglaMezzo={vol.mezzo || nomeMezzo} headingDeg={0} />
                      </AdvancedMarker>
                      {vol.coordArrivo && dist > 10 && (
                        <>
                          <GoogleMapPolyline
                            path={[anchor, { lat: vol.lat, lng: vol.lng }]}
                            strokeColor="#f59e0b"
                            strokeWeight={2}
                            dashed={true}
                          />
                          <AdvancedMarker
                            position={{ lat: vol.lat, lng: vol.lng }}
                            zIndex={1040}
                            title={vol.nome}
                            onClick={() =>
                              setPopupAttivo({ kind: 'volontario', vol, asVehicle: false, distanza: dist })
                            }
                          >
                            <PersonPinVisual nomeLabel={vol.nome} isDiTurno={true} extraTag={`${dist}m`} />
                          </AdvancedMarker>
                        </>
                      )}
                    </React.Fragment>
                  );
                }

                return (
                  <AdvancedMarker
                    key={`vol-${vol.id}`}
                    position={{ lat: vol.lat, lng: vol.lng }}
                    zIndex={920}
                    title={vol.nome}
                    onClick={() => setPopupAttivo({ kind: 'volontario', vol, asVehicle: false })}
                  >
                    <PersonPinVisual nomeLabel={vol.nome} isDiTurno={vol.isDiTurno} />
                  </AdvancedMarker>
                );
              })}

              {/* Waypoint numerati Replay */}
              {modalitaRivediPercorso &&
                mostraTuttiPuntiWaypoint &&
                cronologiaGPS.map((pt, idx) => {
                  const isFirst = idx === 0;
                  const isLast = idx === cronologiaGPS.length - 1;
                  const bg = isFirst ? '#10b981' : isLast ? '#ef4444' : '#0284c7';
                  return (
                    <AdvancedMarker
                      key={pt.id}
                      position={{ lat: pt.lat, lng: pt.lng }}
                      zIndex={1100}
                      onClick={() => setPopupAttivo({ kind: 'waypoint', idx, pt })}
                    >
                      <div
                        className="w-5 h-5 rounded-full text-white text-[9px] font-black flex items-center justify-center border-2 border-white shadow cursor-pointer"
                        style={{ background: bg }}
                      >
                        {idx + 1}
                      </div>
                    </AdvancedMarker>
                  );
                })}

              {/* Marker Replay Corrente */}
              {modalitaRivediPercorso && puntoSelezionatoReplay && (
                <AdvancedMarker
                  position={{ lat: puntoSelezionatoReplay.lat, lng: puntoSelezionatoReplay.lng }}
                  zIndex={1200}
                >
                  <div className="relative w-12 h-12 flex items-center justify-center">
                    <div className="w-9 h-9 rounded-full bg-cyan-600 border-2 border-white flex items-center justify-center shadow-lg text-base">
                      🚑
                    </div>
                    <div className="absolute -bottom-3.5 bg-cyan-800 border border-cyan-300 rounded px-1.5 text-[8.5px] font-black text-white whitespace-nowrap shadow">
                      {puntoSelezionatoReplay.orario} • {puntoSelezionatoReplay.velocita} km/h
                    </div>
                  </div>
                </AdvancedMarker>
              )}

              {/* InfoWindow unificata */}
              {popupAttivo && (
                <InfoWindow
                  position={
                    popupAttivo.kind === 'sede'
                      ? { lat: popupAttivo.sede.coordinate.lat, lng: popupAttivo.sede.coordinate.lng }
                      : popupAttivo.kind === 'obiettivo'
                      ? effCoordinateObiettivo
                      : popupAttivo.kind === 'destinazione'
                      ? posDestinazione
                      : popupAttivo.kind === 'omino_spostato'
                      ? { lat: posizioneMezzo.lat, lng: posizioneMezzo.lng }
                      : popupAttivo.kind === 'volontario'
                      ? popupAttivo.asVehicle && popupAttivo.vol.coordArrivo
                        ? { lat: popupAttivo.vol.coordArrivo.lat, lng: popupAttivo.vol.coordArrivo.lng }
                        : { lat: popupAttivo.vol.lat, lng: popupAttivo.vol.lng }
                      : popupAttivo.kind === 'waypoint'
                      ? { lat: popupAttivo.pt.lat, lng: popupAttivo.pt.lng }
                      : posAmbulanzaEffettiva
                  }
                  onCloseClick={() => setPopupAttivo(null)}
                >
                  <div className="text-slate-900 text-xs max-w-[240px] leading-snug">
                    {popupAttivo.kind === 'sede' && (
                      <div>
                        <div className="font-black text-[#1d1a60] uppercase">🏛️ {popupAttivo.sede.nome}</div>
                        <div className="text-amber-700 font-bold text-[11px]">
                          Sezione Territoriale di {popupAttivo.sede.sezione}
                        </div>
                        <div className="mt-1 text-[11px]">{popupAttivo.sede.indirizzoCompleto}</div>
                        {popupAttivo.sede.telefono && (
                          <div className="mt-0.5 text-[11px] font-bold text-emerald-700">
                            📞 {popupAttivo.sede.telefono}
                          </div>
                        )}
                        <a
                          href={
                            popupAttivo.sede.googleMapsUrl ||
                            `https://www.google.com/maps?q=${popupAttivo.sede.coordinate.lat},${popupAttivo.sede.coordinate.lng}`
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block mt-1.5 px-2 py-0.5 rounded bg-blue-700 text-white text-[10px] font-bold"
                        >
                          Apri su Google Maps
                        </a>
                      </div>
                    )}
                    {popupAttivo.kind === 'mezzo' && (
                      <div>
                        <div className="font-black text-[#1d1a60] uppercase">
                          {mostraAmbulanzaPrincipale ? `🚑 ${nomeMezzo}` : `🧍 ${nomeVolontarioAttivo || 'Volontario'}`}
                        </div>
                        <div className="text-emerald-700 font-bold text-[11px]">
                          {coordAncoraggioAmbulanza
                            ? `Mezzo fermo su ${coordAncoraggioAmbulanza.tipo === 'destinazione' ? 'Destinazione' : 'Obiettivo'}`
                            : `Stato: ${statoMissione}`}
                        </div>
                        <div className="text-[10px] text-slate-600 mt-1 font-mono">
                          {posizioneMezzo.lat.toFixed(5)}, {posizioneMezzo.lng.toFixed(5)} • {posizioneMezzo.orario}
                        </div>
                      </div>
                    )}
                    {popupAttivo.kind === 'omino_spostato' && (
                      <div>
                        <div className="font-black text-emerald-800">
                          🧍 {nomeVolontarioAttivo || 'Volontario Operativo'}
                        </div>
                        <div className="text-[11px] font-bold text-amber-700">
                          A {popupAttivo.distanza} metri dal mezzo
                        </div>
                      </div>
                    )}
                    {popupAttivo.kind === 'volontario' && (
                      <div>
                        <div className="font-black text-[#1d1a60]">
                          {popupAttivo.asVehicle ? `🚑 ${popupAttivo.vol.mezzo || 'Mezzo'}` : `🧍 ${popupAttivo.vol.nome}`}
                        </div>
                        <div className="text-[11px] text-slate-700">
                          {popupAttivo.asVehicle
                            ? `Equipaggio: ${popupAttivo.vol.nome}`
                            : popupAttivo.distanza
                            ? `A ${popupAttivo.distanza}m dal mezzo`
                            : popupAttivo.vol.isDiTurno
                            ? 'Di Turno — Non in servizio'
                            : 'Loggato (Non di turno)'}
                        </div>
                      </div>
                    )}
                    {popupAttivo.kind === 'obiettivo' && (
                      <div>
                        <div className="font-black text-red-700 uppercase">🎯 LUOGO DI OBIETTIVO</div>
                        <div className="font-bold text-[11px] mt-0.5">{effIndirizzoObiettivo}</div>
                        {codiceMissione && (
                          <div className="text-[10px] text-blue-700 font-bold">Missione: {codiceMissione}</div>
                        )}
                      </div>
                    )}
                    {popupAttivo.kind === 'destinazione' && (
                      <div>
                        <div className="font-black text-emerald-700 uppercase">🏥 LUOGO DI DESTINAZIONE</div>
                        <div className="font-bold text-[11px] mt-0.5">{nomeDestinazioneEffettivo}</div>
                      </div>
                    )}
                    {popupAttivo.kind === 'waypoint' && (
                      <div>
                        <div className="font-black">Waypoint #{popupAttivo.idx + 1}</div>
                        <div>Orario: <strong>{popupAttivo.pt.orario}</strong></div>
                        <div>Velocità: <strong>{popupAttivo.pt.velocita} km/h</strong></div>
                        <div>Prua: <strong>{popupAttivo.pt.heading}°</strong></div>
                      </div>
                    )}
                  </div>
                </InfoWindow>
              )}
            </GoogleMap>
          </APIProvider>
        ) : (
          <GoogleMapUnavailablePanel
            loading={loadingMapsKey}
            height="400px"
            lat={posizioneMezzo.lat}
            lng={posizioneMezzo.lng}
            label={nomeMezzo}
          />
        )}

        {/* Pulsante Fluttuante Ricentra su Mezzo Live */}
        {!seguiMezzoContinuo && canRenderMap && (
          <button
            type="button"
            onClick={() => {
              setSeguiMezzoContinuo(true);
              mapHandleRef.current?.setView(posizioneMezzo.lat, posizioneMezzo.lng);
            }}
            className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase flex items-center gap-2 shadow-2xl border-2 border-white animate-bounce active:scale-95 transition-all cursor-pointer ring-4 ring-emerald-500/30"
          >
            <Crosshair className="w-4 h-4 text-white" />
            <span>Ricentra su Mezzo Live</span>
          </button>
        )}

        {/* HUD Telemetria Fluttuante in Alto a Sinistra */}
        <div className="absolute top-3 left-3 z-20 bg-slate-900/90 backdrop-blur-md px-3 py-2 rounded-xl border border-slate-700/80 shadow-2xl flex flex-col gap-1 text-[11px]">
          <div className="flex items-center gap-2 font-bold text-white">
            <span className="text-sm">🚑</span>
            <span className="text-amber-400 uppercase tracking-wide">{nomeMezzo}</span>
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          </div>
          <div className="flex items-center gap-3 text-[10px] text-slate-300">
            <span>Stato: <strong className="text-emerald-400">{statoMissione}</strong></span>
            <span>Velocità: <strong className="text-white font-mono">{velocitaIstantanea} km/h</strong></span>
          </div>
          <div className="text-[9px] text-slate-400 font-mono">
            Prua: {Math.round(angoloPrua)}° | Fix GPS Continuo
          </div>
        </div>

        {/* Controlli Overlay in Alto a Destra */}
        {canRenderMap && (
          <div className="absolute top-3 right-3 flex flex-col gap-1.5 z-20">
            <button
              type="button"
              onClick={() => mapHandleRef.current?.zoomIn()}
              className="w-8 h-8 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-white border border-slate-700 flex items-center justify-center shadow-lg active:scale-95 transition-transform cursor-pointer"
              title="Zoom Avanti (+)"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => mapHandleRef.current?.zoomOut()}
              className="w-8 h-8 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-white border border-slate-700 flex items-center justify-center shadow-lg active:scale-95 transition-transform cursor-pointer"
              title="Zoom Indietro (-)"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={centraSuMezzo}
              className="w-8 h-8 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center shadow-lg active:scale-95 transition-transform mt-1 cursor-pointer"
              title="Centra sull'Ambulanza"
            >
              <Locate className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSeguiMezzoContinuo(!seguiMezzoContinuo)}
              className={`w-8 h-8 rounded-xl flex items-center justify-center shadow-lg active:scale-95 transition-all cursor-pointer ${
                seguiMezzoContinuo
                  ? 'bg-amber-500 text-slate-950 ring-2 ring-amber-300 font-black'
                  : 'bg-slate-800/90 text-slate-400 hover:text-white border border-slate-700'
              }`}
              title={seguiMezzoContinuo ? 'Auto-Centramento Mezzo ATTIVO' : 'Attiva Segui Mezzo Continuo'}
            >
              <Crosshair className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={centraSuObiettivo}
              className="w-8 h-8 rounded-xl bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center shadow-lg active:scale-95 transition-transform cursor-pointer"
              title="Centra sull'Obiettivo d'Intervento"
            >
              <MapPin className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={adattaVistaGlobale}
              className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700 flex items-center justify-center shadow-lg active:scale-95 transition-transform cursor-pointer"
              title="Mostra sia Mezzo che Obiettivo"
            >
              <Compass className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Selettore Layer Mappa (In basso a sinistra) */}
        <div className="absolute bottom-3 left-3 flex items-center gap-1.5 z-20 bg-slate-900/90 backdrop-blur-md p-1 rounded-xl border border-slate-700 shadow-lg text-[10px] font-bold">
          <button
            type="button"
            onClick={() => setTipoMappa('streets')}
            className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${
              tipoMappa === 'streets' ? 'bg-amber-500 text-slate-950 font-black' : 'text-slate-300 hover:text-white'
            }`}
          >
            Stradale
          </button>
          <button
            type="button"
            onClick={() => setTipoMappa('satellite')}
            className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${
              tipoMappa === 'satellite' ? 'bg-amber-500 text-slate-950 font-black' : 'text-slate-300 hover:text-white'
            }`}
          >
            Satellite
          </button>
        </div>

        {/* Controlli Movimento Continuo & Navigatore (In basso a destra) */}
        <div className="absolute bottom-3 right-3 z-20 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMovimentoLiveAttivo(!movimentoLiveAttivo)}
            className={`px-3 py-1.5 rounded-xl font-black text-[11px] uppercase flex items-center gap-1.5 shadow-xl transition-all active:scale-95 cursor-pointer ${
              movimentoLiveAttivo
                ? 'bg-red-600 hover:bg-red-500 text-white animate-pulse'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            {movimentoLiveAttivo ? (
              <>
                <Pause className="w-3.5 h-3.5 text-white" />
                <span>Pausa Movimento</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 text-white" />
                <span>Movimento Mezzo Live</span>
              </>
            )}
          </button>

          {onCondividiPosizione && (
            <button
              type="button"
              onClick={onCondividiPosizione}
              className="px-3 py-1.5 rounded-xl text-[11px] font-black uppercase flex items-center gap-1.5 shadow-xl active:scale-95 transition-all border bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white border-emerald-400/40 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-emerald-200 animate-pulse" />
              <span>Condividi Posizione (1 Ora)</span>
            </button>
          )}

          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(effIndirizzoObiettivo)}&travelmode=driving&dir_action=navigate`}
            target="_blank"
            rel="noreferrer"
            className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-black uppercase flex items-center gap-1.5 shadow-lg active:scale-95 transition-transform"
          >
            <Navigation className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Navigatore GPS</span>
          </a>
        </div>
      </div>

      {/* Footer Barra Stato Mappa Operativa */}
      <div className="bg-slate-950 px-3.5 py-2 border-t border-slate-800 flex flex-wrap items-center justify-between text-[11px] text-slate-400 gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>
            Tracciamento continuo mezzo: <strong className="text-white">{nomeMezzo}</strong>
          </span>
          {movimentoLiveAttivo && (
            <span className="text-[10px] bg-red-500/20 text-red-300 border border-red-500/30 px-1.5 py-0.2 rounded font-bold uppercase animate-pulse">
              In Marcia Live
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5 text-[10px] flex-wrap">
          <span className="flex items-center gap-1 text-amber-300 font-semibold">
            <span>🏛️</span> Sedi Associazione
          </span>
          <span className="flex items-center gap-1 text-sky-300 font-semibold">
            <span>🧍</span> Volontario Loggato
          </span>
          <span className="flex items-center gap-1 text-emerald-300 font-semibold">
            <span>🚑</span> Mezzo in Servizio
          </span>
          <span className="flex items-center gap-1 text-red-400 font-semibold">
            <span>🎯</span> Obiettivo
          </span>
          {indirizzoDestinazione && (
            <span className="flex items-center gap-1 text-cyan-300 font-semibold">
              <span>🏥</span> Destinazione
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          <span>Precisione: ±{Math.round(posizioneMezzo.accuratezza || 15)}m</span>
          <span className="text-amber-400 font-bold">Zoom: {currentZoom}x</span>
        </div>
      </div>
    </div>
  );
};
