import React from 'react';
import {
  Smartphone,
  MapPin,
  Navigation,
  RefreshCw,
  LogOut,
  Lock,
  Radio,
  AlertTriangle,
  Clock,
  Phone,
  Truck,
  Building2,
  ShieldAlert,
  CheckCircle2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CopiaMissioneTelefonoServizio,
  PIN_TELEFONO_SERVIZIO,
  SessioneTelefonoServizio,
} from '../utils/telefoniServizioStore';
import {
  RadioEmergencyState,
  RadioGroup,
  RadioPttState,
  RadioPttPanel,
} from './RadioPttPanel';
import { Volontario } from './DatabaseVolontariModal';

interface NotificaRadioItem {
  id: string;
  orario: string;
  testo: string;
  tipo: 'centrale' | 'mezzo' | 'sistema' | 'allarme';
  audioDataUrl?: string;
  audioDurationSec?: number;
}

interface TerminaleTelefonoServizioProps {
  sessione: SessioneTelefonoServizio;
  missioneCopia: CopiaMissioneTelefonoServizio | null;
  gps: {
    lat: number;
    lng: number;
    accuratezza?: number;
    orario?: string;
    attivo: boolean;
    errore?: string | null;
  };
  onAggiornaGps: () => void;
  onScollega: () => void;
  isPhoneRinging?: boolean;
  ringingSource?: string;
  onArrestaSuoneria?: () => void;
  // Radio completa
  notificheRadio: NotificaRadioItem[];
  speakerName: string;
  localSpeakerId: string;
  radioPttState: RadioPttState;
  radioGroups: RadioGroup[];
  radioEmergency: RadioEmergencyState;
  selectedRadioChannelId: string;
  onSelectRadioChannel: (id: string) => void;
  volontariList: Volontario[];
  isLocalTransmitting: boolean;
  txModulationLevel: number;
  pttStatusMsg: string | null;
  onToggleLiveEnabled: (enabled: boolean) => void;
  onToggleGroupLive: (groupId: string, enabled: boolean) => void;
  onCreateGroup: (name: string, memberIds: string[]) => void;
  onUpdateGroupMembers: (groupId: string, memberIds: string[], name?: string) => void;
  onDeleteGroup: (groupId: string) => void;
  onPttStart: () => void;
  onPttStop: () => void;
  messaggioRadioInput: string;
  onChangeMessaggioRadioInput: (v: string) => void;
  onSendRadioText: () => void;
  onSendRadioAudio: (clip: { dataUrl: string; durationSec: number; mimeType: string }) => void;
  bgRadioArmed: boolean;
  bgPushSubscribed: boolean;
  bgPermission: NotificationPermission | 'unsupported';
  bgInIframe: boolean;
  bgBusy?: boolean;
  bgTestBusy?: boolean;
  bgStatusNote?: string | null;
  bgIosRequiresHomeScreen?: boolean;
  onToggleBgRadio: () => void;
  onTestPushRadio?: () => Promise<void> | void;
}

export const TerminaleTelefonoServizio: React.FC<TerminaleTelefonoServizioProps> = ({
  sessione,
  missioneCopia,
  gps,
  onAggiornaGps,
  onScollega,
  isPhoneRinging,
  ringingSource,
  onArrestaSuoneria,
  notificheRadio,
  speakerName,
  localSpeakerId,
  radioPttState,
  radioGroups,
  radioEmergency,
  selectedRadioChannelId,
  onSelectRadioChannel,
  volontariList,
  isLocalTransmitting,
  txModulationLevel,
  pttStatusMsg,
  onToggleLiveEnabled,
  onToggleGroupLive,
  onCreateGroup,
  onUpdateGroupMembers,
  onDeleteGroup,
  onPttStart,
  onPttStop,
  messaggioRadioInput,
  onChangeMessaggioRadioInput,
  onSendRadioText,
  onSendRadioAudio,
  bgRadioArmed,
  bgPushSubscribed,
  bgPermission,
  bgInIframe,
  bgBusy,
  bgTestBusy,
  bgStatusNote,
  bgIosRequiresHomeScreen,
  onToggleBgRadio,
  onTestPushRadio,
}) => {
  const mapsUrl = missioneCopia
    ? missioneCopia.coordinate
      ? `https://www.google.com/maps/dir/?api=1&destination=${missioneCopia.coordinate.lat},${missioneCopia.coordinate.lng}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(missioneCopia.indirizzo || '')}`
    : '';
  const wazeUrl = missioneCopia
    ? missioneCopia.coordinate
      ? `https://waze.com/ul?ll=${missioneCopia.coordinate.lat},${missioneCopia.coordinate.lng}&navigate=yes`
      : `https://waze.com/ul?q=${encodeURIComponent(missioneCopia.indirizzo || '')}&navigate=yes`
    : '';

  const urgenzaStyle = (urg?: string) => {
    switch (urg) {
      case 'ROSSO':
        return 'bg-red-600 text-white border-red-400';
      case 'GIALLO':
        return 'bg-amber-400 text-slate-950 border-amber-300';
      case 'VERDE':
        return 'bg-emerald-600 text-white border-emerald-400';
      default:
        return 'bg-slate-200 text-slate-900 border-slate-300';
    }
  };

  return (
    <div className="w-full max-w-2xl mx-auto flex flex-col gap-3 pb-6">
      {/* Barra Identità Telefono di Servizio */}
      <div className="bg-[#1d1a60] border-2 border-[#bfa353] rounded-2xl p-3 sm:p-4 text-white shadow-xl">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-400/60 flex items-center justify-center text-amber-300 shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-sm sm:text-base font-black uppercase tracking-wide text-amber-300 truncate">
                  {sessione.nome}
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-slate-950/70 border border-amber-400/40 text-[10px] font-black uppercase text-amber-200 inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  Sola Lettura • PIN {PIN_TELEFONO_SERVIZIO}
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap mt-1 text-[11px] text-slate-200">
                {sessione.sedeNome && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10">
                    <Building2 className="w-3 h-3 text-cyan-300" />
                    {sessione.sedeNome}
                  </span>
                )}
                {sessione.mezzoSigla && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 font-bold">
                    <Truck className="w-3 h-3" />
                    Mezzo: {sessione.mezzoSigla}
                  </span>
                )}
                <span className="text-[10px] text-slate-300 font-mono">
                  Collegato: {sessione.collegatoAlle}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onScollega}
            className="px-3 py-1.5 rounded-xl bg-red-600/90 hover:bg-red-500 text-white font-black text-xs uppercase flex items-center gap-1.5 border border-red-400/50 cursor-pointer shrink-0 active:scale-95 transition-all"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Scollega</span>
          </button>
        </div>

        {/* Barra Telemetria GPS Continua */}
        <div className="mt-3 pt-2.5 border-t border-white/15 flex items-center justify-between gap-2 flex-wrap text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                gps.attivo ? 'bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]' : 'bg-amber-400 animate-pulse'
              }`}
            />
            <MapPin className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            <div className="min-w-0">
              <span className="font-bold text-emerald-200">GPS Sempre Attivo: </span>
              <span className="font-mono text-white tabular-nums">
                {gps.lat.toFixed(5)}, {gps.lng.toFixed(5)}
              </span>
              {typeof gps.accuratezza === 'number' && gps.accuratezza > 0 && (
                <span className="text-[10px] text-slate-300 ml-1.5">(±{Math.round(gps.accuratezza)}m)</span>
              )}
              {gps.orario && (
                <span className="text-[10px] text-amber-200/90 ml-1.5 font-mono">• {gps.orario}</span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onAggiornaGps}
            className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] uppercase inline-flex items-center gap-1 cursor-pointer active:scale-95 transition-all shrink-0"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Aggiorna GPS</span>
          </button>
        </div>
        {gps.errore && (
          <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/50 text-[11px] text-amber-100 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>{gps.errore}</span>
          </div>
        )}
      </div>

      {/* Banner Allerta Squillo Centrale */}
      {isPhoneRinging && onArrestaSuoneria && (
        <div className="bg-gradient-to-r from-red-600 via-amber-500 to-red-600 text-white p-3 rounded-2xl shadow-xl flex items-center justify-between gap-2 animate-pulse border-2 border-white">
          <div className="flex items-center gap-2 min-w-0">
            <Volume2 className="w-5 h-5 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-black uppercase">ALLERTA CENTRALE OPERATIVA</div>
              <div className="text-[11px] text-amber-100 truncate">{ringingSource || 'Nuova copia servizio ricevuta'}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onArrestaSuoneria}
            className="px-3 py-1.5 rounded-xl bg-white text-red-700 font-black text-xs uppercase flex items-center gap-1 cursor-pointer shrink-0"
          >
            <VolumeX className="w-3.5 h-3.5" />
            <span>Silenzia</span>
          </button>
        </div>
      )}

      {/* SEZIONE 1: COPIA SERVIZIO RICEVUTO (SOLA LETTURA) */}
      <div className="bg-slate-900 border border-slate-700 rounded-2xl p-3.5 sm:p-4 shadow-xl space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5 flex-wrap">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
            <h3 className="text-xs sm:text-sm font-black uppercase text-white tracking-wide">
              Copia Servizio dalla Centrale
            </h3>
          </div>
          <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-300 uppercase">
            Solo Consultazione
          </span>
        </div>

        {!missioneCopia ? (
          <div className="py-6 px-4 text-center rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
            <div className="w-11 h-11 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="text-sm font-black text-white">In attesa di copia servizio dalla Centrale Operativa</div>
            <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
              Il dispositivo è geolocalizzato in tempo reale e la Radio VHF/UHF qui sotto è attiva.
              {sessione.mezzoSigla
                ? ` Qualsiasi servizio assegnato al mezzo ${sessione.mezzoSigla} o inviato a questo telefono comparirà automaticamente qui in sola lettura.`
                : ' Qualsiasi servizio inviato dalla Centrale a questo telefono comparirà automaticamente qui in sola lettura.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Intestazione Servizio */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2.5 py-1 rounded-lg text-xs font-black uppercase border ${urgenzaStyle(missioneCopia.urgenza)}`}>
                  CODICE {missioneCopia.urgenza}
                </span>
                <span className="font-mono font-black text-sm text-amber-300">
                  {missioneCopia.codice}
                </span>
                {missioneCopia.annullata && (
                  <span className="px-2 py-0.5 rounded bg-red-600/20 border border-red-500 text-red-300 text-[10px] font-black uppercase">
                    ANNULLATO
                  </span>
                )}
                {missioneCopia.completata && (
                  <span className="px-2 py-0.5 rounded bg-emerald-600/20 border border-emerald-500 text-emerald-300 text-[10px] font-black uppercase">
                    COMPLETATO
                  </span>
                )}
              </div>
              <div className="text-[11px] font-mono text-slate-400">
                Chiamata: <strong className="text-slate-200">{missioneCopia.orarioChiamata || '--:--'}</strong>
              </div>
            </div>

            {/* Mezzo + Ambito */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-[10px] font-bold uppercase text-slate-400">Mezzo Assegnato</div>
                <div className="font-black text-emerald-300 mt-0.5">
                  {missioneCopia.mezzoAssegnato || 'Non indicato'}
                </div>
                {missioneCopia.volontarioAssegnatoEsclusivoNome && (
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Foglio gestito da: <span className="text-slate-200 font-bold">{missioneCopia.volontarioAssegnatoEsclusivoNome}</span>
                  </div>
                )}
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-[10px] font-bold uppercase text-slate-400">Ambito &amp; Tipologia</div>
                <div className="font-bold text-white mt-0.5">
                  {missioneCopia.ambito}
                  {missioneCopia.sottoAmbitoVet ? ` • ${missioneCopia.sottoAmbitoVet}` : ''}
                </div>
                {missioneCopia.tipologiaServizio && (
                  <div className="text-[10px] text-amber-300 mt-0.5">{missioneCopia.tipologiaServizio}</div>
                )}
              </div>
            </div>

            {/* Indirizzo Intervento + Navigazione */}
            <div className="p-3 rounded-xl bg-slate-950 border border-amber-500/40 space-y-2">
              <div className="text-[10px] font-black uppercase text-amber-400 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                <span>Indirizzo Intervento</span>
              </div>
              <div className="text-sm font-black text-white leading-snug">
                {missioneCopia.indirizzo || 'Indirizzo non specificato'}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs inline-flex items-center gap-1.5 shadow"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Apri in Google Maps</span>
                </a>
                <a
                  href={wazeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-black text-xs inline-flex items-center gap-1.5 shadow"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Apri in Waze</span>
                </a>
              </div>
            </div>

            {/* Destinazione (se presente) */}
            {missioneCopia.destinazione && (
              <div className="p-2.5 rounded-xl bg-slate-950 border border-emerald-500/30 text-xs">
                <div className="text-[10px] font-black uppercase text-emerald-400">Destinazione / Struttura</div>
                <div className="font-bold text-white mt-0.5">{missioneCopia.destinazione}</div>
                {missioneCopia.codiceRientro && (
                  <div className="text-[11px] text-emerald-300 mt-0.5">
                    Codice Rientro: <strong>{missioneCopia.codiceRientro}</strong>
                  </div>
                )}
              </div>
            )}

            {/* Chiamante & Recapito */}
            {(missioneCopia.chiamante || missioneCopia.telefono || missioneCopia.enteIstituzionale) && (
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">Chiamante / Ente</div>
                  <div className="font-bold text-white">
                    {missioneCopia.chiamante || 'Non indicato'}
                    {missioneCopia.enteIstituzionale ? ` (${missioneCopia.enteIstituzionale})` : ''}
                  </div>
                </div>
                {missioneCopia.telefono && (
                  <a
                    href={`tel:${missioneCopia.telefono.replace(/\s+/g, '')}`}
                    className="px-2.5 py-1.5 rounded-lg bg-cyan-600/25 hover:bg-cyan-600/40 text-cyan-200 border border-cyan-500/40 font-mono font-bold text-xs inline-flex items-center gap-1.5"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{missioneCopia.telefono}</span>
                  </a>
                )}
              </div>
            )}

            {/* Dettagli, Sintesi e Note Critiche */}
            {(missioneCopia.sintesi || missioneCopia.specifiche || missioneCopia.noteCritiche) && (
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs">
                {missioneCopia.sintesi && (
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">Sintesi Intervento</div>
                    <div className="text-slate-100 whitespace-pre-wrap mt-0.5">{missioneCopia.sintesi}</div>
                  </div>
                )}
                {missioneCopia.specifiche && (
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">Specifiche</div>
                    <div className="text-slate-200 whitespace-pre-wrap mt-0.5">{missioneCopia.specifiche}</div>
                  </div>
                )}
                {missioneCopia.noteCritiche && (
                  <div className="p-2 rounded-lg bg-red-950/50 border border-red-500/40">
                    <div className="text-[10px] font-black uppercase text-red-300">Note Critiche</div>
                    <div className="text-red-100 whitespace-pre-wrap mt-0.5 font-semibold">{missioneCopia.noteCritiche}</div>
                  </div>
                )}
              </div>
            )}

            {/* Orari Live in Sola Lettura (se compilati da equipaggio / Centrale) */}
            {missioneCopia.tempi && Object.values(missioneCopia.tempi).some(Boolean) && (
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="text-[10px] font-black uppercase text-slate-400 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  <span>Stato Avanzamento (Sola Lettura)</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px]">
                  {missioneCopia.tempi.partenza && (
                    <div className="px-2 py-1 rounded bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[9px] uppercase">Partenza</span>
                      <strong className="font-mono text-emerald-300">{missioneCopia.tempi.partenza}</strong>
                    </div>
                  )}
                  {missioneCopia.tempi.sulPosto && (
                    <div className="px-2 py-1 rounded bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[9px] uppercase">Sul Posto</span>
                      <strong className="font-mono text-amber-300">{missioneCopia.tempi.sulPosto}</strong>
                    </div>
                  )}
                  {missioneCopia.tempi.partenzaObiettivo && (
                    <div className="px-2 py-1 rounded bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[9px] uppercase">Part. Obiettivo</span>
                      <strong className="font-mono text-cyan-300">{missioneCopia.tempi.partenzaObiettivo}</strong>
                    </div>
                  )}
                  {missioneCopia.tempi.arrivoDestinazione && (
                    <div className="px-2 py-1 rounded bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[9px] uppercase">Arrivo Dest.</span>
                      <strong className="font-mono text-cyan-300">{missioneCopia.tempi.arrivoDestinazione}</strong>
                    </div>
                  )}
                  {missioneCopia.tempi.fineMissione && (
                    <div className="px-2 py-1 rounded bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[9px] uppercase">Fine Missione</span>
                      <strong className="font-mono text-purple-300">{missioneCopia.tempi.fineMissione}</strong>
                    </div>
                  )}
                  {missioneCopia.tempi.rientro && (
                    <div className="px-2 py-1 rounded bg-slate-900 border border-slate-800">
                      <span className="text-slate-400 block text-[9px] uppercase">Rientro Sede</span>
                      <strong className="font-mono text-emerald-300">{missioneCopia.tempi.rientro}</strong>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                Modalità <strong>Telefono di Servizio (Sola Lettura)</strong>: orari, chilometri, rifornimenti e servizi autonomi sono bloccati su questo dispositivo.
              </span>
            </div>
          </div>
        )}
      </div>

      {/* SEZIONE 2: RADIO VHF/UHF COMPLETA */}
      <div className="bg-slate-900 border border-slate-700 rounded-2xl p-3.5 sm:p-4 shadow-xl space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
          <span className="text-xs sm:text-sm font-black uppercase text-amber-400 flex items-center gap-1.5">
            <Radio className="w-4 h-4" />
            <span>Radio Operativa VHF / UHF (Completa)</span>
          </span>
          <span className="text-[10px] font-mono text-slate-400 px-2 py-0.5 rounded bg-slate-950 border border-slate-800">
            {notificheRadio.length} msg
          </span>
        </div>

        {/* Storico Comunicazioni Radio */}
        <div className="bg-black/80 rounded-xl p-2.5 font-mono text-[11px] max-h-40 overflow-y-auto space-y-1.5 border border-slate-800">
          {notificheRadio.length === 0 ? (
            <div className="text-slate-500 italic text-center py-2">Nessuna comunicazione radio recente</div>
          ) : (
            notificheRadio.slice(-25).map((item, idx) => (
              <div
                key={`${item.id}-${idx}`}
                className={`border-b border-slate-900/70 pb-1 leading-relaxed flex flex-col gap-1 ${
                  item.tipo === 'allarme'
                    ? 'text-red-400 font-bold'
                    : item.tipo === 'mezzo'
                    ? 'text-cyan-300'
                    : item.tipo === 'centrale'
                    ? 'text-amber-300'
                    : 'text-emerald-400'
                }`}
              >
                <div className="flex items-start gap-1.5">
                  <span className="text-slate-500 text-[10px] shrink-0">[{item.orario}]</span>
                  <span>{item.testo}</span>
                </div>
                {item.audioDataUrl && (
                  <audio controls preload="metadata" src={item.audioDataUrl} className="h-8 max-w-full rounded-lg" />
                )}
              </div>
            ))
          )}
        </div>

        <RadioPttPanel
          ruoloContext="volontario"
          speakerName={speakerName}
          localSpeakerId={localSpeakerId}
          currentVolontarioId={sessione.telefonoId}
          radioPttState={radioPttState}
          radioGroups={radioGroups}
          radioEmergency={radioEmergency}
          selectedChannelId={selectedRadioChannelId}
          onSelectChannel={onSelectRadioChannel}
          volontariList={volontariList}
          isLocalTransmitting={isLocalTransmitting}
          isLocalEmergencyTransmitting={false}
          emergencyPhase="idle"
          emergencyCountdownSec={0}
          isEmergencyLatched={false}
          txModulationLevel={txModulationLevel}
          pttStatusMsg={pttStatusMsg}
          onToggleLiveEnabled={onToggleLiveEnabled}
          onToggleGroupLive={onToggleGroupLive}
          onCreateGroup={onCreateGroup}
          onUpdateGroupMembers={onUpdateGroupMembers}
          onDeleteGroup={onDeleteGroup}
          onPttStart={onPttStart}
          onPttStop={onPttStop}
          messaggioInput={messaggioRadioInput}
          onChangeMessaggioInput={onChangeMessaggioRadioInput}
          onSendText={onSendRadioText}
          onSendAudioMessage={onSendRadioAudio}
          bgRadioArmed={bgRadioArmed}
          bgPushSubscribed={bgPushSubscribed}
          bgPermission={bgPermission === 'unsupported' ? undefined : bgPermission}
          bgInIframe={bgInIframe}
          bgBusy={bgBusy}
          bgTestBusy={bgTestBusy}
          bgStatusNote={bgStatusNote}
          bgIosRequiresHomeScreen={bgIosRequiresHomeScreen}
          onToggleBgRadio={onToggleBgRadio}
          onTestPushRadio={onTestPushRadio}
          compact={true}
        />
      </div>
    </div>
  );
};
