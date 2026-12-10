import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Wifi,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { SedeAssociativaCompleta, TimbraturaVolontario } from '../types/adminTypes';
import {
  readPublicVolunteerRosterFromServer,
  submitRaspberryNfcCheckinFirestore,
} from '../services/firebase';
import { realtime } from '../services/realtime';
import {
  EsitoTimbraturaNfc,
  VolontarioNfcMatchCandidate,
  costruisciTimbraturaNfcDaSede,
  getRaspberryCodeFromUrlOrStorage,
  maskCodiceRaspberry,
  maskNfcScanTag,
  matchVolontarioDaScanNfc,
  normalizzaTokenNfc,
  riconosciSedeDaCodiceRaspberry,
} from '../utils/raspberryNfc';
import { formatISODateItaly, formatTimeItaly } from '../utils/italianTime';

interface RaspberryNfcKioskBarProps {
  sedi: SedeAssociativaCompleta[];
  sezioneCorrenteId?: string;
  timbrature: TimbraturaVolontario[];
  onSedeRiconosciutaAuto?: (sede: SedeAssociativaCompleta) => void;
  onTimbraturaNfcLocale?: (esito: EsitoTimbraturaNfc) => void;
}

interface FeedbackNfcState {
  stato: 'success' | 'error';
  tipo?: 'entrata' | 'uscita';
  titolo: string;
  dettaglio: string;
  sedeNome?: string;
  orario?: string;
  timestamp: number;
}

function playBeepNfc(success: boolean): void {
  try {
    const AudioCtx =
      (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = success ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(success ? 880 : 280, ctx.currentTime);
    if (success) {
      osc.frequency.setValueAtTime(1175, ctx.currentTime + 0.09);
    }
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (success ? 0.24 : 0.35));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (success ? 0.25 : 0.36));
    setTimeout(() => {
      try {
        ctx.close();
      } catch {}
    }, 500);
  } catch {}
}

/**
 * Barra e motore NFC live per il Raspberry Pi installato nella sede associativa.
 * - Riconosce automaticamente la sede dal codice crittografico ?rpi=... (o salvato sul Raspberry).
 * - Ascolta lettori NFC USB HID (emulazione tastiera plug-and-play) e Web NFC se disponibile.
 * - Accetta timbrature in entrata/uscita passando smartphone NFC o badge NFC, garantendo
 *   geolocalizzazione certificata della sede (0 m) e sincronizzazione cloud/locale immediata.
 */
export const RaspberryNfcKioskBar: React.FC<RaspberryNfcKioskBarProps> = ({
  sedi,
  sezioneCorrenteId,
  timbrature,
  onSedeRiconosciutaAuto,
  onTimbraturaNfcLocale,
}) => {
  const [rpiCode] = useState<string | null>(() => getRaspberryCodeFromUrlOrStorage());
  const [roster, setRoster] = useState<VolontarioNfcMatchCandidate[]>([]);
  const [feedback, setFeedback] = useState<FeedbackNfcState | null>(null);

  const timbratureRef = useRef<TimbraturaVolontario[]>(timbrature);
  timbratureRef.current = timbrature;
  const rosterRef = useRef<VolontarioNfcMatchCandidate[]>(roster);
  rosterRef.current = roster;
  const lastTapByVolRef = useRef<Map<string, number>>(new Map());
  const keyBufferRef = useRef<string>('');
  const lastKeyTimeRef = useRef<number>(0);

  const sedeRiconosciuta = useMemo(() => {
    if (!rpiCode || !Array.isArray(sedi) || sedi.length === 0) return null;
    return riconosciSedeDaCodiceRaspberry(rpiCode, sedi);
  }, [rpiCode, sedi]);

  const sedeAttiva = useMemo(() => {
    if (sedeRiconosciuta) return sedeRiconosciuta;
    if (sezioneCorrenteId) {
      return sedi.find((s) => s.id === sezioneCorrenteId) || null;
    }
    return null;
  }, [sedeRiconosciuta, sedi, sezioneCorrenteId]);

  const nfcPronto = Boolean(
    rpiCode && sedeRiconosciuta && sedeRiconosciuta.raspberryNfcAttivo !== false
  );

  // Notifica al componente padre la sede riconosciuta automaticamente dal codice Raspberry
  useEffect(() => {
    if (sedeRiconosciuta && onSedeRiconosciutaAuto) {
      onSedeRiconosciutaAuto(sedeRiconosciuta);
    }
  }, [sedeRiconosciuta, onSedeRiconosciutaAuto]);

  // Carica elenco volontari/dipendenti zero-PII (con hash NFC) per il riconoscimento immediato
  const caricaRoster = useCallback(async () => {
    try {
      const pubRes = await readPublicVolunteerRosterFromServer();
      const entries = pubRes?.data?.entries;
      if (Array.isArray(entries) && entries.length > 0) {
        setRoster(
          entries.map((e) => ({
            id: e.id,
            nome: e.nome,
            cognome: e.cognome,
            qualifica: e.qualifica,
            matricola: e.matricola,
            nfcBadgeHash: e.nfcBadgeHash,
            nfcPersonalCodeHash: e.nfcPersonalCodeHash,
            approvato: e.approvato,
            bloccatoPerTentativi: e.bloccatoPerTentativi,
          }))
        );
        return;
      }
    } catch {}

    // Fallback locale se il browser ha già i volontari in localStorage
    try {
      const saved = localStorage.getItem('CROCE_ORO_VOLONTARI');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRoster(parsed);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!rpiCode) return;
    void caricaRoster();
    const id = window.setInterval(() => {
      void caricaRoster();
    }, 120_000);
    return () => window.clearInterval(id);
  }, [rpiCode, caricaRoster]);

  // Auto-chiusura banner di conferma dopo 6 secondi
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => {
      setFeedback((prev) =>
        prev && prev.timestamp === feedback.timestamp ? null : prev
      );
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const gestisciScanNfc = useCallback(
    async (rawScan: string) => {
      const token = normalizzaTokenNfc(rawScan);
      if (!token || token.length < 3) return;
      if (!rpiCode || !sedeRiconosciuta) {
        playBeepNfc(false);
        setFeedback({
          stato: 'error',
          titolo: 'Raspberry di Sede non associato',
          dettaglio:
            'Codice univoco Raspberry non riconosciuto. Verifica il file /etc/croceoro-raspberry.conf nella configurazione della sede.',
          timestamp: Date.now(),
        });
        return;
      }
      if (sedeRiconosciuta.raspberryNfcAttivo === false) {
        playBeepNfc(false);
        setFeedback({
          stato: 'error',
          titolo: 'Lettore NFC disattivato per questa sede',
          dettaglio: `Abilita il lettore NFC nella sezione Wi-Fi Raspberry di ${sedeRiconosciuta.nome}.`,
          timestamp: Date.now(),
        });
        return;
      }

      const matched = matchVolontarioDaScanNfc(token, rosterRef.current);
      if (!matched) {
        playBeepNfc(false);
        setFeedback({
          stato: 'error',
          titolo: 'Dispositivo NFC non riconosciuto',
          dettaglio: `Codice letto (${maskNfcScanTag(token)}) non abbinato a nessun volontario o dipendente. Verifica il codice NFC nella scheda anagrafica.`,
          timestamp: Date.now(),
        });
        return;
      }

      if (matched.bloccatoPerTentativi || matched.approvato === false) {
        playBeepNfc(false);
        setFeedback({
          stato: 'error',
          titolo: 'Account non abilitato alla timbratura',
          dettaglio: `${matched.nome} ${matched.cognome} non risulta attivo/approvato.`,
          timestamp: Date.now(),
        });
        return;
      }

      // Anti doppio-passaggio accidentale entro 4 secondi per la stessa persona
      const nowMs = Date.now();
      const prevTap = lastTapByVolRef.current.get(matched.id) || 0;
      if (nowMs - prevTap < 4000) {
        return;
      }
      lastTapByVolRef.current.set(matched.id, nowMs);

      try {
        const now = new Date();
        const dataCorrente = formatISODateItaly(now);
        const orarioCorrente = formatTimeItaly(now, true);
        const checkinId = `rnfc-${sedeRiconosciuta.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 18)}-${nowMs}-${Math.floor(Math.random() * 10000)}`;
        const rpiMask = maskCodiceRaspberry(rpiCode);

        const esito = costruisciTimbraturaNfcDaSede({
          volontario: {
            id: matched.id,
            nome: matched.nome,
            cognome: matched.cognome,
            qualifica: matched.qualifica || 'Volontario',
          },
          sede: sedeRiconosciuta,
          timbratureEsistenti: timbratureRef.current,
          nowDate: now,
          raspberryCodiceMascherato: rpiMask,
          forcedData: dataCorrente,
          forcedOrario: orarioCorrente,
          checkinId,
        });

        // 1. Aggiornamento ottimistico immediato sul display Raspberry
        if (onTimbraturaNfcLocale) {
          onTimbraturaNfcLocale(esito);
        }

        // 2. Invio sicuro su Firestore (verificato dalle Security Rules contro raspberry_devices/{sedeId})
        const cloudPromise = submitRaspberryNfcCheckinFirestore({
          checkinId,
          sedeId: sedeRiconosciuta.id,
          sedeNome: sedeRiconosciuta.nome,
          raspberryCodiceSede: rpiCode,
          volontarioId: matched.id,
          volontarioNome: `${matched.nome} ${matched.cognome}`.trim(),
          qualifica: matched.qualifica || 'Volontario',
          tipo: esito.tipo,
          data: dataCorrente,
          orario: orarioCorrente,
          nfcTagMasked: maskNfcScanTag(token),
        });

        // 3. Invio in parallelo anche al server locale Express se non siamo in static serverless
        const serverPromise = !realtime.isServerlessStatic()
          ? fetch('/api/raspberry-nfc-timbratura', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Raspberry-Sede-Code': rpiCode,
              },
              body: JSON.stringify({
                raspberryCodiceSede: rpiCode,
                sedeId: sedeRiconosciuta.id,
                nfcToken: token,
                tipo: esito.tipo,
                checkinId,
              }),
              cache: 'no-store',
            })
              .then((r) => r.ok)
              .catch(() => false)
          : Promise.resolve(false);

        const [cloudRes, serverOk] = await Promise.all([cloudPromise, serverPromise]);

        playBeepNfc(true);
        const nomeFull = `${matched.nome} ${matched.cognome}`.trim();
        setFeedback({
          stato: 'success',
          tipo: esito.tipo,
          titolo:
            esito.tipo === 'entrata'
              ? `ENTRATA NFC REGISTRATA • ${nomeFull}`
              : `USCITA NFC REGISTRATA • ${nomeFull}`,
          dettaglio:
            esito.tipo === 'uscita' && esito.record.oreEMinuti
              ? `Durata turno: ${esito.record.oreEMinuti} • Geolocalizzazione sede certificata (0 m)${cloudRes.ok || serverOk ? '' : ' • In sincronizzazione'}`
              : `Timbratura valida con geolocalizzazione sede certificata (0 m)${cloudRes.ok || serverOk ? '' : ' • In sincronizzazione'}`,
          sedeNome: sedeRiconosciuta.nome,
          orario: orarioCorrente,
          timestamp: Date.now(),
        });
      } catch (err: any) {
        playBeepNfc(false);
        setFeedback({
          stato: 'error',
          titolo: 'Errore registrazione timbratura NFC',
          dettaglio: err?.message || 'Riprova ad avvicinare lo smartphone al lettore NFC.',
          timestamp: Date.now(),
        });
      }
    },
    [rpiCode, sedeRiconosciuta, onTimbraturaNfcLocale]
  );

  // Listener globale per lettori NFC USB HID (emulazione tastiera plug-and-play su Raspberry Chromium Kiosk)
  useEffect(() => {
    if (!nfcPronto) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const now = Date.now();
      // Reset buffer se passano più di 350ms tra un carattere e l'altro (un lettore NFC scrive in <30ms/char)
      if (now - lastKeyTimeRef.current > 350) {
        keyBufferRef.current = '';
      }
      lastKeyTimeRef.current = now;

      if (e.key === 'Enter' || e.key === 'Tab') {
        const scanned = keyBufferRef.current.trim();
        keyBufferRef.current = '';
        if (scanned.length >= 4) {
          e.preventDefault();
          void gestisciScanNfc(scanned);
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        keyBufferRef.current += e.key;
        if (keyBufferRef.current.length > 96) {
          keyBufferRef.current = keyBufferRef.current.slice(-96);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [nfcPronto, gestisciScanNfc]);

  // Se la pagina non è aperta con un codice Raspberry (?rpi=...) non disturba le anteprime normali
  if (!rpiCode) return null;

  return (
    <>
      {/* Overlay di conferma timbratura NFC (ben visibile sul monitor Raspberry di sede) */}
      {feedback && (
        <div className="fixed inset-x-4 top-16 z-[110] flex justify-center pointer-events-none">
          <div
            className={`pointer-events-auto max-w-2xl w-full rounded-2xl border-2 px-5 py-4 shadow-2xl backdrop-blur-md flex items-start gap-3.5 animate-in fade-in slide-in-from-top-3 ${
              feedback.stato === 'success'
                ? feedback.tipo === 'uscita'
                  ? 'bg-sky-950/95 border-sky-400 text-sky-50'
                  : 'bg-emerald-950/95 border-emerald-400 text-emerald-50'
                : 'bg-red-950/95 border-red-400 text-red-50'
            }`}
          >
            {feedback.stato === 'success' ? (
              <CheckCircle2
                className={`w-8 h-8 shrink-0 mt-0.5 ${
                  feedback.tipo === 'uscita' ? 'text-sky-300' : 'text-emerald-300'
                }`}
              />
            ) : (
              <AlertTriangle className="w-8 h-8 shrink-0 mt-0.5 text-red-300" />
            )}
            <div className="min-w-0 flex-1">
              <div className="text-base sm:text-lg font-black uppercase tracking-wide leading-tight">
                {feedback.titolo}
              </div>
              <div className="text-xs sm:text-sm opacity-90 mt-1 leading-snug">
                {feedback.dettaglio}
              </div>
              {feedback.sedeNome && (
                <div className="mt-1.5 flex items-center gap-2 text-[11px] font-bold opacity-80 flex-wrap">
                  <span>📍 {feedback.sedeNome}</span>
                  {feedback.orario && <span>• 🕒 {feedback.orario}</span>}
                  <span>• 🛡️ NFC Raspberry Certificato</span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              aria-label="Chiudi avviso NFC"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Barra discreta fissa in basso a destra: stato riconoscimento automatico sede & lettore NFC */}
      <div className="fixed bottom-3 right-3 z-[95] flex flex-col items-end gap-2">
        <div
          className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border shadow-xl backdrop-blur-md text-[11px] font-bold ${
            nfcPronto
              ? 'bg-slate-950/90 border-cyan-500/50 text-cyan-200'
              : 'bg-amber-950/90 border-amber-500/60 text-amber-200'
          }`}
        >
          {nfcPronto ? (
            <>
              <Smartphone className="w-4 h-4 text-cyan-400 animate-pulse shrink-0" />
              <span className="truncate max-w-[260px]">
                NFC Attivo • {sedeAttiva?.nome || 'Sede'}
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-700/60 font-mono text-[10px]">
                <ShieldCheck className="w-3 h-3" />
                {maskCodiceRaspberry(rpiCode)}
              </span>
            </>
          ) : (
            <>
              <Wifi className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                {sedeRiconosciuta
                  ? `NFC disattivato (${sedeRiconosciuta.nome})`
                  : `Codice Raspberry (${maskCodiceRaspberry(rpiCode)}) in verifica...`}
              </span>
            </>
          )}
        </div>
      </div>
    </>
  );
};
