import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Megaphone,
  Building2,
  Globe2,
  Pin,
  Clock,
  Calendar,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  X,
  AlertTriangle,
  User
} from 'lucide-react';
import { ComunicazioneBacheca, SedeAssociativaCompleta, TimbraturaVolontario } from '../types/adminTypes';
import { CroceOroLogo } from './CroceOroLogo';
import { realtime } from '../services/realtime';
import {
  normalizzaComunicazioniBacheca,
  normalizzaListaSediAssociative
} from '../utils/sediNormalize';
import {
  isComunicazioneAssociativaCentrale,
  matchesComunicazioneSezione
} from '../utils/raspberryDisplayConfig';
import { sortComunicazioniBacheca } from '../utils/bachecaSort';
import { formatTimeItaly } from '../utils/italianTime';
import {
  EsitoTimbraturaNfc,
  getRaspberryCodeFromUrlOrStorage,
  riconosciSedeDaCodiceRaspberry
} from '../utils/raspberryNfc';
import { RaspberryNfcKioskBar } from './RaspberryNfcKioskBar';

const ROTATION_INTERVAL_MS = 20_000;
const MAX_NEWS_PER_BAND = 5;

export function buildBachecaSezioneUrl(baseUrl: string, sedeId: string): string {
  const cleanBase = (baseUrl || '').replace(/\/+$/, '');
  const params = new URLSearchParams();
  params.set('view', 'bacheca-sezione');
  params.set('sede', sedeId.trim());
  return `${cleanBase}/?${params.toString()}`;
}

export function isDedicatedBachecaSezioneUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  const search = window.location.search.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return (
    path.includes('/bacheca-sezione') ||
    search.includes('view=bacheca-sezione') ||
    search.includes('bacheca_sezione=') ||
    hash.includes('bacheca-sezione')
  );
}

export function getBachecaSezioneSedeIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const s =
      params.get('sede') ||
      params.get('bacheca_sezione') ||
      params.get('sezione') ||
      params.get('sedeId');
    return s && s.trim() ? s.trim() : null;
  } catch {
    return null;
  }
}

const formatDataPubblicazione = (iso?: string): string => {
  if (!iso) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(iso)) {
    const [y, m, d] = iso.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }
  return iso;
};

interface FasciaRotazioneNotizieProps {
  titoloFascia: string;
  sottotitoloFascia: string;
  accent: 'indigo' | 'emerald';
  icona: React.ReactNode;
  notizie: ComunicazioneBacheca[];
  emptyMessage: string;
}

/**
 * Mostra una notizia alla volta tra le ultime 5 notizie non archiviate,
 * aggiornandosi automaticamente ogni 20 secondi.
 * Esegue uno scorrimento verticale fluido SOLO se il testo della notizia
 * supera l'altezza visibile del contenitore.
 */
const FasciaRotazioneNotizie: React.FC<FasciaRotazioneNotizieProps> = ({
  titoloFascia,
  sottotitoloFascia,
  accent,
  icona,
  notizie,
  emptyMessage
}) => {
  const [indiceAttivo, setIndiceAttivo] = useState(0);
  const [inPausa, setInPausa] = useState(false);
  const [secondiRimasti, setSecondiRimasti] = useState(20);
  const [haOverflow, setHaOverflow] = useState(false);
  const [scrollOffsetPx, setScrollOffsetPx] = useState(0);
  const [scrollDurationMs, setScrollDurationMs] = useState(0);
  const [imgLoadedTick, setImgLoadedTick] = useState(0);
  const scrollBoxRef = useRef<HTMLDivElement | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);

  // Mantieni l'indice valido quando cambia il numero di notizie
  useEffect(() => {
    if (notizie.length === 0) {
      setIndiceAttivo(0);
    } else if (indiceAttivo >= notizie.length) {
      setIndiceAttivo(0);
    }
  }, [notizie.length, indiceAttivo]);

  const notiziaCorrente = notizie[indiceAttivo] || null;
  const currentId = notiziaCorrente?.id || 'empty';

  // Reset istantaneo PRIMA del paint ad ogni cambio notizia (evita tagli in alto e salti all'indietro)
  useLayoutEffect(() => {
    setScrollDurationMs(0);
    setScrollOffsetPx(0);
    setHaOverflow(false);
    if (scrollBoxRef.current) {
      scrollBoxRef.current.scrollTop = 0;
    }
  }, [currentId]);

  // Rotazione automatica ogni 20 secondi + countdown leggibile
  useEffect(() => {
    setSecondiRimasti(20);
    if (inPausa || notizie.length <= 1) return;

    const startedAt = Date.now();
    const tickId = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const rem = Math.max(0, Math.ceil((ROTATION_INTERVAL_MS - elapsed) / 1000));
      setSecondiRimasti(rem);
    }, 250);

    const rotId = window.setTimeout(() => {
      setIndiceAttivo((prev) => (prev + 1) % notizie.length);
    }, ROTATION_INTERVAL_MS);

    return () => {
      window.clearInterval(tickId);
      window.clearTimeout(rotId);
    };
  }, [currentId, indiceAttivo, notizie.length, inPausa]);

  // Scorrimento verticale fluido 60fps (GPU translateY) SOLO sul corpo notizia se eccede lo spazio disponibile
  useEffect(() => {
    let startTimerId = 0;
    let measureTimer = 0;
    let cancelled = false;

    const avviaMisuraEScroll = () => {
      if (cancelled) return;
      const box = scrollBoxRef.current;
      const art = articleRef.current;
      if (!box || !art) return;

      const style = window.getComputedStyle(box);
      const padTop = parseFloat(style.paddingTop) || 0;
      const padBottom = parseFloat(style.paddingBottom) || 0;
      const availableHeight = box.clientHeight - padTop - padBottom;
      const contentHeight = art.scrollHeight;
      const maxScroll = Math.ceil(contentHeight - availableHeight);
      const needsScroll = maxScroll > 4;

      setHaOverflow(needsScroll);

      if (!needsScroll || inPausa) {
        setScrollDurationMs(0);
        setScrollOffsetPx(0);
        return;
      }

      // Resta fermo in cima 3.5s per iniziare la lettura, poi scorre in modo fluido fino in fondo
      // lasciando almeno 3.5s di pausa finale per leggere le ultime righe prima del cambio ai 20s
      const initialPauseMs = 3500;
      const durataMs = Math.min(12500, Math.max(3500, Math.round(maxScroll * 45)));

      setScrollDurationMs(0);
      setScrollOffsetPx(0);

      startTimerId = window.setTimeout(() => {
        if (cancelled) return;
        setScrollDurationMs(durataMs);
        setScrollOffsetPx(maxScroll);
      }, initialPauseMs);
    };

    measureTimer = window.setTimeout(avviaMisuraEScroll, 80);
    const onResize = () => {
      window.clearTimeout(startTimerId);
      avviaMisuraEScroll();
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelled = true;
      window.clearTimeout(measureTimer);
      window.clearTimeout(startTimerId);
      window.removeEventListener('resize', onResize);
    };
  }, [currentId, notiziaCorrente?.contenuto, notiziaCorrente?.titolo, notiziaCorrente?.immaginePostDataUrl, inPausa, imgLoadedTick]);

  const vaiPrecedente = () => {
    if (notizie.length <= 1) return;
    setIndiceAttivo((prev) => (prev - 1 + notizie.length) % notizie.length);
  };

  const vaiSuccessiva = () => {
    if (notizie.length <= 1) return;
    setIndiceAttivo((prev) => (prev + 1) % notizie.length);
  };

  const isIndigo = accent === 'indigo';
  const borderClass = isIndigo ? 'border-indigo-500/50' : 'border-emerald-500/50';
  const headerBg = isIndigo
    ? 'bg-gradient-to-r from-indigo-950/90 via-slate-900 to-slate-900 border-b border-indigo-500/35'
    : 'bg-gradient-to-r from-emerald-950/90 via-slate-900 to-slate-900 border-b border-emerald-500/35';
  const accentText = isIndigo ? 'text-indigo-300' : 'text-emerald-300';
  const dotActive = isIndigo ? 'bg-indigo-400 w-5' : 'bg-emerald-400 w-5';
  const progressFill = isIndigo ? 'bg-indigo-400' : 'bg-emerald-400';

  const progressPct =
    notizie.length <= 1 || inPausa
      ? 100
      : Math.max(0, Math.min(100, ((20 - secondiRimasti) / 20) * 100));

  const contentLen = (notiziaCorrente?.contenuto || '').trim().length;
  const hasImage = Boolean(notiziaCorrente?.immaginePostDataUrl);
  const titleSizeClass =
    contentLen > 600
      ? 'text-xs sm:text-sm md:text-[15px]'
      : contentLen > 280 || hasImage
      ? 'text-sm sm:text-[15px] md:text-base'
      : 'text-sm sm:text-base md:text-lg';
  const bodySizeClass =
    contentLen > 600
      ? 'text-[11px] sm:text-xs leading-snug'
      : contentLen > 280 || hasImage
      ? 'text-[11px] sm:text-xs md:text-[13px] leading-snug'
      : 'text-xs sm:text-[13px] md:text-sm leading-snug sm:leading-normal';

  return (
    <section
      className={`flex flex-col min-h-0 rounded-xl bg-slate-900/95 border-2 ${borderClass} shadow-2xl overflow-hidden`}
    >
      {/* Intestazione Fascia (compatta per massimizzare area lettura) */}
      <div className={`px-3 py-1.5 flex items-center justify-between gap-2 shrink-0 ${headerBg}`}>
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border ${
              isIndigo
                ? 'bg-indigo-500/20 border-indigo-400/40 text-indigo-300'
                : 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
            }`}
          >
            {icona}
          </div>
          <div className="min-w-0 leading-tight">
            <h2 className="text-xs sm:text-sm font-black uppercase tracking-wide text-white truncate">
              {titoloFascia}
            </h2>
            <p className={`text-[10px] font-semibold truncate ${accentText}`}>
              {sottotitoloFascia}
            </p>
          </div>
        </div>

        {/* Controlli Rotazione & Contatore */}
        <div className="flex items-center gap-1.5 shrink-0">
          {notizie.length > 0 && (
            <div className="hidden sm:flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-950/80 border border-slate-800 text-[10px] font-mono text-slate-300">
              <span className="font-black text-white">
                {indiceAttivo + 1}/{notizie.length}
              </span>
              {notizie.length > 1 && (
                <>
                  <span className="text-slate-600">•</span>
                  <span className={accentText}>
                    {inPausa ? 'PAUSA' : `${secondiRimasti}s`}
                  </span>
                </>
              )}
              {haOverflow && (
                <>
                  <span className="text-slate-600">•</span>
                  <span className="text-amber-300 text-[9px]">Scroll auto</span>
                </>
              )}
            </div>
          )}

          {notizie.length > 1 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={vaiPrecedente}
                className="p-1 rounded-md bg-slate-800/90 hover:bg-slate-700 text-slate-200 cursor-pointer"
                title="Notizia precedente"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setInPausa((p) => !p)}
                className="p-1 rounded-md bg-slate-800/90 hover:bg-slate-700 text-slate-200 cursor-pointer"
                title={inPausa ? 'Riprendi rotazione ogni 20s' : 'Metti in pausa rotazione'}
              >
                {inPausa ? <Play className="w-3.5 h-3.5 text-emerald-400" /> : <Pause className="w-3.5 h-3.5 text-amber-300" />}
              </button>
              <button
                type="button"
                onClick={vaiSuccessiva}
                className="p-1 rounded-md bg-slate-800/90 hover:bg-slate-700 text-slate-200 cursor-pointer"
                title="Notizia successiva"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Barra progresso 20 secondi */}
      {notizie.length > 1 && (
        <div className="h-0.5 w-full bg-slate-950 shrink-0 overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${progressFill}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}

      {/* Contenuto Singola Notizia: Meta + Titolo sempre visibili in alto; corpo scorre fluido SOLO se eccede */}
      {!notiziaCorrente ? (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center px-4 py-4 space-y-1.5 text-slate-400">
          <Megaphone className="w-7 h-7 text-slate-600" />
          <p className="text-xs sm:text-sm font-bold text-slate-300">{emptyMessage}</p>
          <p className="text-[11px] text-slate-500">
            Le nuove comunicazioni pubblicate in bacheca appariranno qui automaticamente.
          </p>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Testata fissa della singola notizia (Badge + Data + Titolo mai tagliati) */}
          <div className="px-3.5 sm:px-5 pt-2 pb-1.5 shrink-0 space-y-1 border-b border-slate-800/60">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1 flex-wrap">
                {notiziaCorrente.evidenziata && (
                  <span className="px-1.5 py-0.5 rounded-full bg-violet-500 text-slate-950 text-[9px] font-black uppercase flex items-center gap-1">
                    <Pin className="w-2.5 h-2.5" />
                    In Evidenza
                  </span>
                )}
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase border ${
                    notiziaCorrente.priorita === 'Urgente'
                      ? 'bg-red-950 text-red-300 border-red-500/70'
                      : notiziaCorrente.priorita === 'Importante'
                      ? 'bg-amber-950 text-amber-300 border-amber-500/70'
                      : 'bg-slate-800 text-slate-200 border-slate-700'
                  }`}
                >
                  {notiziaCorrente.priorita === 'Urgente' && <AlertTriangle className="w-2.5 h-2.5 inline mr-0.5 -mt-0.5" />}
                  {notiziaCorrente.priorita || 'Ordinaria'}
                </span>
                {notiziaCorrente.categoria && (
                  <span className="px-1.5 py-0.5 rounded-full bg-slate-800/90 text-slate-300 border border-slate-700 text-[9px] font-bold">
                    {notiziaCorrente.categoria}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5 text-[10px] sm:text-[11px] font-mono text-slate-400">
                {notiziaCorrente.dataPubblicazione && (
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-slate-500" />
                    {formatDataPubblicazione(notiziaCorrente.dataPubblicazione)}
                  </span>
                )}
                {notiziaCorrente.oraPubblicazione && (
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-500" />
                    {notiziaCorrente.oraPubblicazione}
                  </span>
                )}
                {notiziaCorrente.autore && (
                  <span className="hidden sm:flex items-center gap-1 text-slate-300 font-sans">
                    <User className="w-3 h-3 text-slate-500" />
                    {notiziaCorrente.autore}
                  </span>
                )}
              </div>
            </div>

            <h3 className={`${titleSizeClass} font-black text-white leading-snug tracking-tight`}>
              {notiziaCorrente.titolo}
            </h3>
          </div>

          {/* Corpo Notizia (scorre in modo fluido SOLO se il testo/immagine supera lo spazio rimanente) */}
          <div
            key={`box-${currentId}`}
            ref={scrollBoxRef}
            className={`flex-1 min-h-0 px-3.5 sm:px-5 py-2 ${
              inPausa ? 'overflow-y-auto' : 'overflow-hidden'
            }`}
          >
            <article
              ref={articleRef}
              className="space-y-2 will-change-transform"
              style={
                !inPausa
                  ? {
                      transform: `translate3d(0, -${scrollOffsetPx}px, 0)`,
                      transition: scrollDurationMs > 0 ? `transform ${scrollDurationMs}ms linear` : 'none'
                    }
                  : undefined
              }
            >
              {notiziaCorrente.immaginePostDataUrl && (
                <div className="rounded-lg overflow-hidden border border-slate-800 bg-slate-950/70 max-h-24 sm:max-h-32 flex items-center justify-center">
                  <img
                    src={notiziaCorrente.immaginePostDataUrl}
                    alt={notiziaCorrente.titolo}
                    onLoad={() => setImgLoadedTick((v) => v + 1)}
                    className="max-h-24 sm:max-h-32 w-auto object-contain"
                  />
                </div>
              )}

              <div className={`${bodySizeClass} text-slate-200 whitespace-pre-line`}>
                {notiziaCorrente.contenuto}
              </div>
            </article>
          </div>
        </div>
      )}

      {/* Footer Pallini Indicazione Ultime 5 Notizie */}
      {notizie.length > 1 && (
        <div className="px-3 py-1 bg-slate-950/90 border-t border-slate-800/80 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            {notizie.map((n, idx) => (
              <button
                key={n.id}
                type="button"
                onClick={() => setIndiceAttivo(idx)}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  idx === indiceAttivo ? dotActive : 'w-1.5 bg-slate-700 hover:bg-slate-500'
                }`}
                title={`Notizia ${idx + 1}: ${n.titolo}`}
              />
            ))}
          </div>
          <span className="text-[9px] sm:text-[10px] font-mono text-slate-400">
            Ultime {notizie.length} notizie non archiviate • Cambio automatico ogni 20s
          </span>
        </div>
      )}
    </section>
  );
};

const OrologioBachecaHeader: React.FC<{ ultimoAggiornamento?: Date }> = ({ ultimoAggiornamento }) => {
  const [oraCorrente, setOraCorrente] = useState<string>(() => formatTimeItaly(new Date(), true));

  useEffect(() => {
    const id = window.setInterval(() => {
      setOraCorrente(formatTimeItaly(new Date(), true));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="text-right hidden sm:block">
      <div className="text-base font-mono font-black text-[#f3d67d] leading-none">
        {oraCorrente}
      </div>
      {ultimoAggiornamento && (
        <div className="text-[10px] font-mono text-slate-400 mt-0.5">
          Sync {formatTimeItaly(ultimoAggiornamento, false)}
        </div>
      )}
    </div>
  );
};

interface VistaBachecaSezioneDisplayProps {
  sede: SedeAssociativaCompleta | null | undefined;
  comunicazioni: ComunicazioneBacheca[];
  onClose?: () => void;
  onRefreshManuale?: () => void;
  ultimoAggiornamento?: Date;
}

export const VistaBachecaSezioneDisplay: React.FC<VistaBachecaSezioneDisplayProps> = ({
  sede,
  comunicazioni,
  onClose,
  onRefreshManuale,
  ultimoAggiornamento
}) => {

  // Ultime 5 notizie non archiviate per TUTTE LE SEZIONI (Parte Superiore)
  const notizieTutteLeSezioni = useMemo(() => {
    const attive = (comunicazioni || []).filter(
      (c) => c && c.attiva !== false && !c.isAutoReleaseNote && isComunicazioneAssociativaCentrale(c)
    );
    return sortComunicazioniBacheca(attive).slice(0, MAX_NEWS_PER_BAND);
  }, [comunicazioni]);

  // Ultime 5 notizie non archiviate dedicate SOLO A QUESTA SEZIONE (Parte Inferiore)
  const notizieDellaSezione = useMemo(() => {
    if (!sede) return [];
    const attive = (comunicazioni || []).filter(
      (c) => c && c.attiva !== false && !c.isAutoReleaseNote && matchesComunicazioneSezione(c, sede)
    );
    return sortComunicazioniBacheca(attive).slice(0, MAX_NEWS_PER_BAND);
  }, [comunicazioni, sede]);

  return (
    <div className="h-[100dvh] w-full bg-slate-950 text-white flex flex-col overflow-hidden">
      {/* Barra Intestazione Compatta */}
      <header className="px-3 py-1.5 bg-gradient-to-r from-[#141145] via-slate-900 to-[#141145] border-b border-[#bfa353]/60 flex items-center justify-between gap-2 shrink-0 shadow-lg">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-white/10 border border-[#bfa353]/50 p-0.5 flex items-center justify-center shrink-0">
            <CroceOroLogo className="w-7 h-7" />
          </div>
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#bfa353]/20 text-[#f3d67d] border border-[#bfa353]/40">
                Bacheca di Sezione
              </span>
              <span className="text-[10px] font-semibold text-slate-400 hidden md:inline">
                Croce Oro Massa Carrara OdV
              </span>
            </div>
            <h1 className="text-xs sm:text-sm md:text-base font-black text-white uppercase tracking-wide truncate">
              {sede?.nome || 'Sezione Territoriale'}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <OrologioBachecaHeader ultimoAggiornamento={ultimoAggiornamento} />

          {onRefreshManuale && (
            <button
              type="button"
              onClick={onRefreshManuale}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
              title="Aggiorna notizie ora"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-red-900/70 text-white border border-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
              title="Chiudi vista bacheca"
            >
              <X className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Chiudi</span>
            </button>
          )}
        </div>
      </header>

      {/* SCHERMO DIVISO 50% SUPERIORE (TUTTE LE SEZIONI) / 50% INFERIORE (DEDICATE ALLA SEZIONE) */}
      <main className="flex-1 min-h-0 grid grid-rows-2 gap-2 p-2 sm:p-2.5 overflow-hidden">
        {/* PARTE SUPERIORE: Notizie che riguardano TUTTE le sezioni */}
        <FasciaRotazioneNotizie
          titoloFascia="Comunicazioni Generali • Tutte le Sezioni"
          sottotitoloFascia={`Ultime ${notizieTutteLeSezioni.length} notizie associative non archiviate (max 5 • 1 alla volta ogni 20s)`}
          accent="indigo"
          icona={<Globe2 className="w-4 h-4" />}
          notizie={notizieTutteLeSezioni}
          emptyMessage="Nessuna comunicazione attiva destinata a tutte le sezioni."
        />

        {/* PARTE INFERIORE: Notizie dedicate alla PROPRIA sezione */}
        <FasciaRotazioneNotizie
          titoloFascia={`Notizie Dedicate • ${sede?.nome || 'Sezione'}`}
          sottotitoloFascia={`Ultime ${notizieDellaSezione.length} notizie specifiche di sezione non archiviate (max 5 • 1 alla volta ogni 20s)`}
          accent="emerald"
          icona={<Building2 className="w-4 h-4" />}
          notizie={notizieDellaSezione}
          emptyMessage={`Nessuna notizia attiva dedicata esclusivamente a ${sede?.nome || 'questa sezione'}.`}
        />
      </main>
    </div>
  );
};

interface VistaDedicataBachecaSezioneSenzaLoginProps {
  initialSedi: SedeAssociativaCompleta[];
  initialComunicazioni: ComunicazioneBacheca[];
}

export const VistaDedicataBachecaSezioneSenzaLogin: React.FC<VistaDedicataBachecaSezioneSenzaLoginProps> = ({
  initialSedi,
  initialComunicazioni
}) => {
  const [sedi, setSedi] = useState<SedeAssociativaCompleta[]>(() => {
    try {
      const saved = localStorage.getItem('CROCE_ORO_SEDI_COMPLETE');
      if (saved) return normalizzaListaSediAssociative(JSON.parse(saved));
    } catch {}
    return normalizzaListaSediAssociative(initialSedi);
  });

  const [comunicazioni, setComunicazioni] = useState<ComunicazioneBacheca[]>(() => {
    try {
      const saved = localStorage.getItem('CROCE_ORO_BACHECA_COMUNICAZIONI');
      if (saved) return normalizzaComunicazioniBacheca(JSON.parse(saved));
    } catch {}
    return normalizzaComunicazioniBacheca(initialComunicazioni);
  });

  const [timbrature, setTimbrature] = useState<TimbraturaVolontario[]>(() => {
    try {
      const saved = localStorage.getItem('CROCE_ORO_TIMBRATURE_VOLONTARI');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [ultimoAggiornamento, setUltimoAggiornamento] = useState<Date>(() => new Date());

  const rpiCode = useMemo(() => getRaspberryCodeFromUrlOrStorage(), []);
  const urlSedeId = getBachecaSezioneSedeIdFromUrl();
  const sedeCorrente = useMemo(() => {
    if (!sedi.length) return null;
    if (rpiCode) {
      const byRpi = riconosciSedeDaCodiceRaspberry(rpiCode, sedi);
      if (byRpi) return byRpi;
    }
    if (urlSedeId) {
      const exact = sedi.find((s) => s.id === urlSedeId);
      if (exact) return exact;
      const lower = urlSedeId.toLowerCase();
      const byName = sedi.find(
        (s) =>
          s.id.toLowerCase() === lower ||
          s.nome.toLowerCase().includes(lower) ||
          (s.codice && s.codice.toLowerCase() === lower)
      );
      if (byName) return byName;
    }
    return sedi[0];
  }, [sedi, urlSedeId, rpiCode]);

  const handleTimbraturaNfcLocale = useCallback((esito: EsitoTimbraturaNfc) => {
    setTimbrature(esito.listaAggiornata);
    try {
      localStorage.setItem('CROCE_ORO_TIMBRATURE_VOLONTARI', JSON.stringify(esito.listaAggiornata));
    } catch {}
    setUltimoAggiornamento(new Date());
  }, []);

  const ricaricaDati = useCallback(() => {
    realtime.refreshPublicRaspberryBoard().catch(() => {});

    if (!realtime.isServerlessStatic()) {
      fetch('/api/sedi', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const list = Array.isArray(data) ? data : Array.isArray(data?.sedi) ? data.sedi : null;
          if (list && list.length > 0) {
            const norm = normalizzaListaSediAssociative(list);
            setSedi(norm);
            try {
              localStorage.setItem('CROCE_ORO_SEDI_COMPLETE', JSON.stringify(norm));
            } catch {}
          }
        })
        .catch(() => {});

      fetch('/api/bacheca', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const list = Array.isArray(data) ? data : Array.isArray(data?.bacheca) ? data.bacheca : null;
          if (list) {
            setComunicazioni(normalizzaComunicazioniBacheca(list));
          }
        })
        .catch(() => {});

      fetch('/api/timbrature', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const list = Array.isArray(data) ? data : Array.isArray(data?.timbrature) ? data.timbrature : null;
          if (list) {
            setTimbrature(list);
          }
        })
        .catch(() => {});
    }

    setUltimoAggiornamento(new Date());
  }, []);

  useEffect(() => {
    realtime.attachPublicRaspberryListener();
    ricaricaDati();

    const unsubBoard = realtime.on('RASPBERRY_BOARD_UPDATED', (payload: any) => {
      if (Array.isArray(payload?.sedi) && payload.sedi.length > 0) {
        setSedi(normalizzaListaSediAssociative(payload.sedi));
      }
      if (Array.isArray(payload?.bacheca)) {
        setComunicazioni(normalizzaComunicazioniBacheca(payload.bacheca));
      }
      if (Array.isArray(payload?.timbrature)) {
        setTimbrature(payload.timbrature);
      }
      setUltimoAggiornamento(new Date());
    });

    const unsubBacheca = realtime.on('BACHECA_UPDATED', (payload: any) => {
      if (Array.isArray(payload?.bacheca)) {
        setComunicazioni(normalizzaComunicazioniBacheca(payload.bacheca));
        setUltimoAggiornamento(new Date());
      }
    });

    const unsubTimb = realtime.on('TIMBRATURE_UPDATED', (payload: any) => {
      if (Array.isArray(payload?.timbrature)) {
        setTimbrature(payload.timbrature);
        setUltimoAggiornamento(new Date());
      }
    });

    const unsubSedi = realtime.on('SEDI_UPDATED', (payload: any) => {
      if (Array.isArray(payload?.sedi) && payload.sedi.length > 0) {
        setSedi(normalizzaListaSediAssociative(payload.sedi));
        setUltimoAggiornamento(new Date());
      }
    });

    const unsubInit = realtime.on('INIT_SYNC', (payload: any) => {
      const s = payload?.state;
      if (!s) return;
      if (Array.isArray(s.sedi) && s.sedi.length > 0) {
        setSedi(normalizzaListaSediAssociative(s.sedi));
      }
      if (Array.isArray(s.bacheca)) {
        setComunicazioni(normalizzaComunicazioniBacheca(s.bacheca));
      }
      if (Array.isArray(s.timbrature)) {
        setTimbrature(s.timbrature);
      }
      setUltimoAggiornamento(new Date());
    });

    return () => {
      realtime.detachPublicRaspberryListener();
      unsubBoard();
      unsubBacheca();
      unsubTimb();
      unsubSedi();
      unsubInit();
    };
  }, [ricaricaDati]);

  // Auto-refresh silenzioso ogni 30 secondi per mantenere sempre le ultime 5 notizie aggiornate
  useEffect(() => {
    const id = window.setInterval(() => {
      ricaricaDati();
    }, 30_000);
    return () => window.clearInterval(id);
  }, [ricaricaDati]);

  return (
    <>
      <VistaBachecaSezioneDisplay
        sede={sedeCorrente}
        comunicazioni={comunicazioni}
        onRefreshManuale={ricaricaDati}
        ultimoAggiornamento={ultimoAggiornamento}
      />
      <RaspberryNfcKioskBar
        sedi={sedi}
        sezioneCorrenteId={sedeCorrente?.id}
        timbrature={timbrature}
        onTimbraturaNfcLocale={handleTimbraturaNfcLocale}
      />
    </>
  );
};
