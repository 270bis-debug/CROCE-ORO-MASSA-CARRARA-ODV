import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Shield,
  AlertTriangle,
  Send,
  TreePine,
  Landmark,
  RotateCcw,
  CheckCircle2
} from 'lucide-react';
import { TIPOLOGIE_SERVIZIO_ISTITUTO, TIPOLOGIE_PROTEZIONE_CIVILE } from '../data/tipologieServizio';
import { IndirizzoAutocompleteInput, KnownAddressWithOrigin } from './IndirizzoAutocompleteInput';

export interface DatiNuovoServizioAutonomo {
  ambito: 'SERVIZIO D\'ISTITUTO' | 'PROTEZIONE CIVILE';
  tipologiaServizio: string;
  luogo: string;
  destinazione?: string;
  codiceRientro?: string;
  mezzo: string;
  urgenza: 'ROSSO' | 'GIALLO' | 'VERDE' | 'BIANCO';
  note: string;
  kmInizio?: string;
  numeroSegreteriaSoupRt?: string;
  allertaMeteo?: 'Rossa' | 'Arancione' | 'Giallo' | 'Verde' | 'Nessuna';
}

interface ModalNuovoServizioAutonomoProps {
  isOpen: boolean;
  onClose: () => void;
  volontarioNome?: string;
  volontarioId?: string;
  mezzoPredefinito?: string;
  flottaMezzi: string[];
  getKmInizialiSuggeriti?: (mezzo: string) => number | null;
  knownAddresses?: KnownAddressWithOrigin[];
  vetStructures?: Array<{
    id: string;
    nome: string;
    indirizzoCompleto: string;
    comune?: string;
    h24?: boolean;
  }>;
  sediCroceOro?: Array<{
    id: string;
    nome: string;
    sezione?: string;
    indirizzoCompleto: string;
    coordinate?: { lat: number; lng: number };
  }>;
  onSaveAddress?: (
    indirizzo: string,
    tipo: 'partenza' | 'destinazione',
    meta?: { nome?: string; lat?: number; lng?: number; placeId?: string; googleMapsUri?: string }
  ) => void;
  onConferma: (dati: DatiNuovoServizioAutonomo) => boolean | void;
}

const PRESET_LUOGHI = [
  'Sede Operativa Le Jare, Massa (MS)',
  'Sede Legale Ronchi, Massa (MS)',
  'Territorio Comunale Massa-Carrara',
  'Presidio Ospedaliero NOA, Massa',
  'Distributore Carburante / Rifornimento',
  'Magazzino Protezione Civile / Logistica'
];

export const BOZZA_SERVIZIO_AUTONOMO_STORAGE_KEY = 'CROCE_ORO_BOZZA_SERVIZIO_AUTONOMO';
export const MODALE_SERVIZIO_AUTONOMO_APERTA_KEY = 'CROCE_ORO_MODALE_AUTONOMO_APERTA';
const BOZZA_TTL_MS = 12 * 60 * 60 * 1000; // 12 ore

const CODICI_RIENTRO_AUTONOMO = [
  { codice: 'B', label: 'B = Codice Bianco' },
  { codice: '0', label: '0 = Rientro in sede' },
  { codice: '1', label: '1 = Codice Verde' },
  { codice: '2', label: '2 = Codice Giallo' },
  { codice: '3', label: '3 = Codice Rosso' },
];

interface BozzaServizioAutonomo {
  volontarioId?: string;
  ambito: 'SERVIZIO D\'ISTITUTO' | 'PROTEZIONE CIVILE';
  tipologia: string;
  tipologiaCustom: string;
  luogo: string;
  destinazione: string;
  codiceRientro: string;
  mezzo: string;
  kmInizio: string;
  kmInizioModificato: boolean;
  urgenza: 'VERDE' | 'BIANCO' | 'GIALLO';
  note: string;
  numeroSegreteriaSoupRt: string;
  allertaMeteo: 'Rossa' | 'Arancione' | 'Giallo' | 'Verde' | 'Nessuna';
  savedAt: number;
}

function leggiBozzaSalvata(volontarioId?: string): BozzaServizioAutonomo | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(BOZZA_SERVIZIO_AUTONOMO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BozzaServizioAutonomo>;
    if (!parsed || typeof parsed !== 'object') return null;
    const savedAt = Number(parsed.savedAt || 0);
    if (!savedAt || Date.now() - savedAt > BOZZA_TTL_MS) {
      localStorage.removeItem(BOZZA_SERVIZIO_AUTONOMO_STORAGE_KEY);
      return null;
    }
    if (volontarioId && parsed.volontarioId && parsed.volontarioId !== volontarioId) {
      return null;
    }
    const ambito: 'SERVIZIO D\'ISTITUTO' | 'PROTEZIONE CIVILE' =
      parsed.ambito === 'PROTEZIONE CIVILE' ? 'PROTEZIONE CIVILE' : 'SERVIZIO D\'ISTITUTO';
    const listaDefault = ambito === 'PROTEZIONE CIVILE' ? TIPOLOGIE_PROTEZIONE_CIVILE : TIPOLOGIE_SERVIZIO_ISTITUTO;
    const tipologia =
      typeof parsed.tipologia === 'string' && parsed.tipologia.trim()
        ? parsed.tipologia
        : listaDefault[0];
    const urgenza: 'VERDE' | 'BIANCO' | 'GIALLO' =
      parsed.urgenza === 'BIANCO' || parsed.urgenza === 'GIALLO' ? parsed.urgenza : 'VERDE';
    const allertaMeteo: 'Rossa' | 'Arancione' | 'Giallo' | 'Verde' | 'Nessuna' =
      parsed.allertaMeteo === 'Rossa' ||
      parsed.allertaMeteo === 'Arancione' ||
      parsed.allertaMeteo === 'Giallo' ||
      parsed.allertaMeteo === 'Verde'
        ? parsed.allertaMeteo
        : 'Nessuna';
    return {
      volontarioId: parsed.volontarioId,
      ambito,
      tipologia,
      tipologiaCustom: typeof parsed.tipologiaCustom === 'string' ? parsed.tipologiaCustom : '',
      luogo: typeof parsed.luogo === 'string' ? parsed.luogo : 'Territorio Comunale Massa-Carrara',
      destinazione: typeof parsed.destinazione === 'string' ? parsed.destinazione : '',
      codiceRientro: typeof parsed.codiceRientro === 'string' && parsed.codiceRientro.trim() ? parsed.codiceRientro : 'B',
      mezzo: typeof parsed.mezzo === 'string' ? parsed.mezzo : '',
      kmInizio: typeof parsed.kmInizio === 'string' ? parsed.kmInizio : '',
      kmInizioModificato: Boolean(parsed.kmInizioModificato),
      urgenza,
      note: typeof parsed.note === 'string' ? parsed.note : '',
      numeroSegreteriaSoupRt: typeof parsed.numeroSegreteriaSoupRt === 'string' ? parsed.numeroSegreteriaSoupRt : '',
      allertaMeteo,
      savedAt,
    };
  } catch {
    return null;
  }
}

export function pulisciBozzaServizioAutonomo(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(BOZZA_SERVIZIO_AUTONOMO_STORAGE_KEY);
    localStorage.removeItem(MODALE_SERVIZIO_AUTONOMO_APERTA_KEY);
  } catch {}
}

export function hasBozzaServizioAutonomo(volontarioId?: string): boolean {
  const b = leggiBozzaSalvata(volontarioId);
  if (!b) return false;
  return Boolean(
    b.mezzo ||
    b.note.trim() ||
    b.destinazione?.trim() ||
    b.tipologiaCustom.trim() ||
    b.numeroSegreteriaSoupRt.trim() ||
    b.ambito === 'PROTEZIONE CIVILE' ||
    b.luogo !== 'Territorio Comunale Massa-Carrara'
  );
}

export const ModalNuovoServizioAutonomo: React.FC<ModalNuovoServizioAutonomoProps> = ({
  isOpen,
  onClose,
  volontarioId,
  mezzoPredefinito,
  flottaMezzi,
  getKmInizialiSuggeriti,
  knownAddresses = [],
  vetStructures = [],
  sediCroceOro = [],
  onSaveAddress,
  onConferma
}) => {
  const [ambito, setAmbito] = useState<'SERVIZIO D\'ISTITUTO' | 'PROTEZIONE CIVILE'>('SERVIZIO D\'ISTITUTO');
  const [tipologia, setTipologia] = useState<string>(TIPOLOGIE_SERVIZIO_ISTITUTO[0]);
  const [tipologiaCustom, setTipologiaCustom] = useState<string>('');
  const [luogo, setLuogo] = useState<string>('Territorio Comunale Massa-Carrara');
  const [destinazione, setDestinazione] = useState<string>('');
  const [codiceRientro, setCodiceRientro] = useState<string>('B');
  const [mezzo, setMezzo] = useState<string>(mezzoPredefinito || '');
  const [erroreMezzo, setErroreMezzo] = useState<string | null>(null);
  const [kmInizio, setKmInizio] = useState<string>('');
  const [kmInizioModificato, setKmInizioModificato] = useState<boolean>(false);
  const [urgenza, setUrgenza] = useState<'VERDE' | 'BIANCO' | 'GIALLO'>('VERDE');
  const [note, setNote] = useState<string>('');
  const [numeroSegreteriaSoupRt, setNumeroSegreteriaSoupRt] = useState<string>('');
  const [allertaMeteo, setAllertaMeteo] = useState<'Rossa' | 'Arancione' | 'Giallo' | 'Verde' | 'Nessuna'>('Nessuna');
  const [bozzaRecuperata, setBozzaRecuperata] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const wasOpenRef = useRef<boolean>(false);
  const hydratedRef = useRef<boolean>(false);
  const submitLockRef = useRef<boolean>(false);

  const salvaBozzaOra = useCallback(
    (snapshot: Omit<BozzaServizioAutonomo, 'savedAt'>) => {
      if (typeof window === 'undefined') return;
      try {
        const payload: BozzaServizioAutonomo = {
          ...snapshot,
          savedAt: Date.now(),
        };
        localStorage.setItem(BOZZA_SERVIZIO_AUTONOMO_STORAGE_KEY, JSON.stringify(payload));
      } catch {}
    },
    []
  );

  const resetCampiDefault = useCallback(
    (clearStorage: boolean) => {
      setAmbito('SERVIZIO D\'ISTITUTO');
      setTipologia(TIPOLOGIE_SERVIZIO_ISTITUTO[0]);
      setTipologiaCustom('');
      setLuogo('Territorio Comunale Massa-Carrara');
      setDestinazione('');
      setCodiceRientro('B');
      setMezzo(mezzoPredefinito || '');
      setErroreMezzo(null);
      setKmInizioModificato(false);
      setUrgenza('VERDE');
      setNote('');
      setNumeroSegreteriaSoupRt('');
      setAllertaMeteo('Nessuna');
      setBozzaRecuperata(false);
      if (mezzoPredefinito) {
        const suggeriti = getKmInizialiSuggeriti?.(mezzoPredefinito);
        setKmInizio(suggeriti !== null && suggeriti !== undefined ? String(suggeriti) : '');
      } else {
        setKmInizio('');
      }
      if (clearStorage) {
        try {
          localStorage.removeItem(BOZZA_SERVIZIO_AUTONOMO_STORAGE_KEY);
        } catch {}
      }
    },
    [mezzoPredefinito, getKmInizialiSuggeriti]
  );

  // Ripristina la bozza (o inizializza i valori predefiniti) SOLO alla transizione chiuso -> aperto.
  // Non resetta MAI i campi se `mezzoPredefinito` cambia durante una sincronizzazione dopo lo standby!
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      const bozza = leggiBozzaSalvata(volontarioId);
      if (bozza) {
        setAmbito(bozza.ambito);
        setTipologia(bozza.tipologia);
        setTipologiaCustom(bozza.tipologiaCustom);
        setLuogo(bozza.luogo);
        setDestinazione(bozza.destinazione || '');
        setCodiceRientro(bozza.codiceRientro || 'B');
        setMezzo(bozza.mezzo || mezzoPredefinito || '');
        setKmInizio(bozza.kmInizio);
        setKmInizioModificato(bozza.kmInizioModificato);
        setUrgenza(bozza.urgenza);
        setNote(bozza.note);
        setNumeroSegreteriaSoupRt(bozza.numeroSegreteriaSoupRt);
        setAllertaMeteo(bozza.allertaMeteo);
        setErroreMezzo(null);
        const haDatiCompilati = Boolean(
          bozza.mezzo ||
          bozza.note.trim() ||
          bozza.destinazione?.trim() ||
          bozza.tipologiaCustom.trim() ||
          bozza.numeroSegreteriaSoupRt.trim() ||
          bozza.ambito === 'PROTEZIONE CIVILE' ||
          bozza.luogo !== 'Territorio Comunale Massa-Carrara'
        );
        setBozzaRecuperata(haDatiCompilati);
      } else {
        resetCampiDefault(false);
      }
      hydratedRef.current = true;
      submitLockRef.current = false;
      setIsSubmitting(false);
    } else if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      hydratedRef.current = false;
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  }, [isOpen, volontarioId, mezzoPredefinito, resetCampiDefault]);

  // Precompila i KM iniziali dal mezzo scelto solo se l'utente non li ha già modificati manualmente
  useEffect(() => {
    if (!isOpen || !hydratedRef.current) return;
    if (!kmInizioModificato) {
      if (!mezzo) {
        setKmInizio('');
      } else {
        const suggeriti = getKmInizialiSuggeriti?.(mezzo);
        setKmInizio(suggeriti !== null && suggeriti !== undefined ? String(suggeriti) : '');
      }
    }
  }, [isOpen, mezzo, kmInizioModificato, getKmInizialiSuggeriti]);

  // Salvataggio continuo e immediato della bozza in localStorage (resiste a standby, cambio app e ricaricamento pagina)
  useEffect(() => {
    if (!isOpen || !hydratedRef.current) return;
    const snapshot: Omit<BozzaServizioAutonomo, 'savedAt'> = {
      volontarioId,
      ambito,
      tipologia,
      tipologiaCustom,
      luogo,
      destinazione,
      codiceRientro,
      mezzo,
      kmInizio,
      kmInizioModificato,
      urgenza,
      note,
      numeroSegreteriaSoupRt,
      allertaMeteo,
    };
    salvaBozzaOra(snapshot);

    const onHideOrUnload = () => {
      salvaBozzaOra(snapshot);
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') {
        salvaBozzaOra(snapshot);
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    window.addEventListener('pagehide', onHideOrUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('pagehide', onHideOrUnload);
    };
  }, [
    isOpen,
    volontarioId,
    ambito,
    tipologia,
    tipologiaCustom,
    luogo,
    destinazione,
    codiceRientro,
    mezzo,
    kmInizio,
    kmInizioModificato,
    urgenza,
    note,
    numeroSegreteriaSoupRt,
    allertaMeteo,
    salvaBozzaOra,
  ]);

  const handleSelezionaAmbito = (nuovoAmbito: 'SERVIZIO D\'ISTITUTO' | 'PROTEZIONE CIVILE') => {
    if (nuovoAmbito === ambito) return;
    setAmbito(nuovoAmbito);
    if (nuovoAmbito === 'SERVIZIO D\'ISTITUTO') {
      setTipologia(TIPOLOGIE_SERVIZIO_ISTITUTO[0]);
      setNumeroSegreteriaSoupRt('');
      setAllertaMeteo('Nessuna');
    } else {
      setTipologia(TIPOLOGIE_PROTEZIONE_CIVILE[0]);
    }
    setTipologiaCustom('');
  };

  if (!isOpen) return null;

  const handleAnnulla = () => {
    pulisciBozzaServizioAutonomo();
    resetCampiDefault(true);
    onClose();
  };

  const handleChiudiMantenendoBozza = () => {
    try {
      localStorage.removeItem(MODALE_SERVIZIO_AUTONOMO_APERTA_KEY);
    } catch {}
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    if (!mezzo || !mezzo.trim()) {
      setErroreMezzo('Seleziona il mezzo operativo prima di avviare il servizio.');
      return;
    }
    submitLockRef.current = true;
    setIsSubmitting(true);

    const tipologiaFinale = tipologiaCustom.trim() || tipologia;
    const luogoFinale = luogo.trim() || 'Territorio Massa-Carrara';
    const isPc = ambito === 'PROTEZIONE CIVILE';

    setBozzaRecuperata(false);

    const codiceRientroObj = CODICI_RIENTRO_AUTONOMO.find((c) => c.codice === codiceRientro);
    const codiceRientroLabel = codiceRientroObj ? codiceRientroObj.label : 'B = Codice Bianco';

    const ok = onConferma({
      ambito,
      tipologiaServizio: tipologiaFinale,
      luogo: luogoFinale,
      destinazione: destinazione.trim() || undefined,
      codiceRientro: codiceRientroLabel,
      mezzo: mezzo.trim(),
      urgenza,
      note: note.trim(),
      kmInizio: kmInizio.trim() || undefined,
      numeroSegreteriaSoupRt: isPc ? (numeroSegreteriaSoupRt.trim() || undefined) : undefined,
      allertaMeteo: isPc ? allertaMeteo : undefined,
    });
    if (ok === false) {
      submitLockRef.current = false;
      setIsSubmitting(false);
      return;
    }
    onClose();
  };

  const listaTipologie = ambito === 'SERVIZIO D\'ISTITUTO' ? TIPOLOGIE_SERVIZIO_ISTITUTO : TIPOLOGIE_PROTEZIONE_CIVILE;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Nuovo Servizio Autonomo"
      className="modal-active fixed inset-0 z-[130] bg-slate-950/85 backdrop-blur-md flex items-start sm:items-center justify-center p-2 sm:p-4 overflow-y-auto animate-in fade-in"
    >
      <div className="bg-slate-900 border-2 border-[#bfa353] rounded-3xl max-w-lg w-full max-h-[92vh] flex flex-col shadow-2xl text-slate-100 overflow-hidden my-auto ring-4 ring-[#bfa353]/20">

        {/* Header Modale Fisso in Alto */}
        <div className="flex items-center justify-between border-b border-slate-800 p-4 sm:p-5 shrink-0 bg-slate-950/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center justify-center text-lg font-black shrink-0">
              {ambito === 'SERVIZIO D\'ISTITUTO' ? <Landmark className="w-5 h-5 text-amber-400" /> : <TreePine className="w-5 h-5 text-emerald-400" />}
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black uppercase text-white tracking-wide">
                Nuovo Servizio Autonomo
              </h3>
              <p className="text-[11px] text-slate-400 leading-tight">
                Inserito in autonomia dall'equipaggio a bordo • Salvataggio automatico bozza attivo
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleChiudiMantenendoBozza}
            className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            title="Chiudi (mantiene la bozza)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form con Corpo Scrollabile e Footer Fisso */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden min-h-0">

          {/* Contenuto Scrollabile Interno */}
          <div className="overflow-y-auto flex-1 p-4 sm:p-5 space-y-4 text-xs">

            {/* Banner Bozza Recuperata dopo Standby / Rientro in App */}
            {bozzaRecuperata && (
              <div className="p-2.5 bg-emerald-950/55 border border-emerald-500/50 rounded-xl flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2 text-emerald-200 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Bozza recuperata automaticamente: i dati inseriti sono stati conservati.</span>
                </div>
                <button
                  type="button"
                  onClick={() => resetCampiDefault(true)}
                  className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white font-bold text-[10px] flex items-center gap-1 shrink-0 cursor-pointer"
                  title="Svuota la bozza e riparti da zero"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Svuota</span>
                </button>
              </div>
            )}

            {/* Banner Avviso Notifica Centrale */}
            <div className="p-3 bg-gradient-to-r from-amber-950/60 via-slate-950 to-amber-950/60 border-2 border-amber-500/70 rounded-2xl text-xs space-y-1 shadow-md">
              <div className="flex items-center gap-2 font-black text-amber-300 uppercase tracking-wide">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Notifica Immediata Centrale Operativa</span>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug">
                All'avvio, la Centrale Operativa riceverà istantaneamente una <strong>notifica di allerta con sirena e messaggio radio</strong> che la informa che {mezzo ? <>il mezzo <strong>{mezzo}</strong></> : 'il mezzo selezionato'} si sta spostando per questo servizio.
              </p>
            </div>

            {/* SCELTA AMBITO: ISTITUTO O PROTEZIONE CIVILE */}
            <div>
              <label className="block text-slate-300 font-bold uppercase text-[11px] mb-1.5">
                1. Seleziona Ambito del Servizio <span className="text-red-400">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSelezionaAmbito('SERVIZIO D\'ISTITUTO')}
                  className={`p-3 rounded-2xl border-2 flex flex-col items-center justify-center gap-1.5 text-center transition-all cursor-pointer ${
                    ambito === 'SERVIZIO D\'ISTITUTO'
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200 shadow-md ring-1 ring-amber-400'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-white'
                  }`}
                >
                  <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center">
                    <Landmark className="w-4 h-4 text-amber-400" />
                  </div>
                  <div>
                    <span className="font-black text-xs block text-white uppercase">Servizio d'Istituto</span>
                    <span className="text-[9.5px] text-slate-400 leading-tight">Logistica, Ufficio, Rifornimento, Spostamento Mezzo</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelezionaAmbito('PROTEZIONE CIVILE')}
                  className={`p-3 rounded-2xl border-2 flex flex-col items-center justify-center gap-1.5 text-center transition-all cursor-pointer ${
                    ambito === 'PROTEZIONE CIVILE'
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 shadow-md ring-1 ring-emerald-400'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-white'
                  }`}
                >
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center">
                    <TreePine className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div>
                    <span className="font-black text-xs block text-white uppercase">Protezione Civile</span>
                    <span className="text-[9.5px] text-slate-400 leading-tight">Monitoraggio, Allerte, Eventi, Esercitazioni</span>
                  </div>
                </button>
              </div>
            </div>

            {/* TIPOLOGIA DI SERVIZIO */}
            <div>
              <label className="block text-slate-300 font-bold uppercase text-[11px] mb-1">
                2. Tipologia del Servizio <span className="text-red-400">*</span>
              </label>
              <select
                value={tipologia}
                onChange={(e) => setTipologia(e.target.value)}
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-xs focus:ring-1 focus:ring-amber-500 cursor-pointer"
              >
                {listaTipologie.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
                <option value="__ALTRO__">-- Altra Tipologia (Specifica sotto) --</option>
              </select>

              {tipologia === '__ALTRO__' && (
                <input
                  type="text"
                  required
                  placeholder="Specifica la tipologia del servizio..."
                  value={tipologiaCustom}
                  onChange={(e) => setTipologiaCustom(e.target.value)}
                  className="w-full mt-2 p-2 rounded-xl bg-slate-950 border border-amber-500 text-white text-xs"
                />
              )}
            </div>

            {/* CAMPI SPECIFICI PROTEZIONE CIVILE (STESSO RIQUADRO E REGOLE PDF DELLA CENTRALE OPERATIVA) */}
            {ambito === 'PROTEZIONE CIVILE' && (
              <div className="bg-blue-950/35 border border-blue-500/45 p-3 rounded-2xl space-y-2.5 animate-in fade-in">
                <div className="flex items-center justify-between border-b border-blue-500/25 pb-1.5 flex-wrap gap-1.5">
                  <span className="font-bold text-blue-300 text-xs flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    <span>Dati Protezione Civile (Compilazione Servizio Autonomo)</span>
                  </span>
                  <span className="text-[10px] text-blue-200/80 font-semibold">
                    Stesse regole PDF Centrale Operativa
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-200 font-semibold mb-1 text-[11px]">
                      Numero di Segreteria Soup_RT
                    </label>
                    <input
                      type="text"
                      value={numeroSegreteriaSoupRt}
                      onChange={(e) => setNumeroSegreteriaSoupRt(e.target.value)}
                      placeholder="Inserisci Numero di Segreteria Soup_RT..."
                      className="w-full p-2 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono text-xs focus:ring-2 focus:ring-blue-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-200 font-semibold mb-1 text-[11px]">
                      Eventuale allerta meteo in corso:
                    </label>
                    <select
                      value={allertaMeteo}
                      onChange={(e) => setAllertaMeteo(e.target.value as any)}
                      className="w-full p-2 rounded-xl bg-slate-900 border border-slate-700 text-amber-300 font-bold text-xs focus:ring-2 focus:ring-blue-400 focus:outline-none cursor-pointer"
                    >
                      <option value="Rossa" className="bg-slate-900 text-red-400 font-bold">Rossa</option>
                      <option value="Arancione" className="bg-slate-900 text-orange-400 font-bold">Arancione</option>
                      <option value="Giallo" className="bg-slate-900 text-yellow-300 font-bold">Giallo</option>
                      <option value="Verde" className="bg-slate-900 text-emerald-400 font-bold">Verde</option>
                      <option value="Nessuna" className="bg-slate-900 text-slate-200 font-bold">Nessuna</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* LUOGO / DESTINAZIONE / OBIETTIVO */}
            <div className="relative z-30">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-slate-300 font-bold uppercase text-[11px]">
                  3. Luogo / Destinazione / Percorso <span className="text-red-400">*</span>
                </label>
                <span className="text-[10px] text-amber-300/90 font-semibold">
                  Archivio &amp; Google Maps
                </span>
              </div>
              <IndirizzoAutocompleteInput
                value={luogo}
                onChange={setLuogo}
                onSelectAddress={(info) => {
                  onSaveAddress?.(info.indirizzo, 'partenza', {
                    nome: info.nome,
                    lat: info.lat,
                    lng: info.lng,
                    placeId: info.placeId,
                    googleMapsUri: info.googleMapsUri,
                  });
                }}
                onBlurCommit={(val) => onSaveAddress?.(val, 'partenza')}
                knownAddresses={knownAddresses}
                vetStructures={vetStructures}
                sediCroceOro={sediCroceOro}
                accentTheme="amber"
                leftIcon="pin"
                hasClearButton={true}
                required={true}
                placeholder="Digita luogo, via o attività (suggerimenti archivio & Google Maps)..."
              />

              {/* Preset rapidi di luogo */}
              <div className="flex items-center gap-1.5 flex-wrap pt-1.5 text-[10px]">
                <span className="text-slate-500 font-bold">Preset:</span>
                {PRESET_LUOGHI.slice(0, 4).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setLuogo(p)}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors cursor-pointer"
                  >
                    {p.split(',')[0]}
                  </button>
                ))}
              </div>
            </div>

            {/* DESTINAZIONE & CODICE RIENTRO AUTONOMO (OPZIONALE — NON SERVE ATTENDERE LA CENTRALE) */}
            <div className="relative z-20 p-3 rounded-2xl bg-slate-950/90 border border-emerald-500/35 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="block text-emerald-300 font-black uppercase text-[11px]">
                  4. Destinazione & Codice Rientro (Opzionale)
                </label>
                <span className="text-[10px] text-slate-400">
                  Archivio &amp; Google Maps • Centrale non obbligatoria
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                <div className="relative z-20">
                  <label className="block text-slate-300 font-semibold text-[10.5px] mb-1">
                    Destinazione Finale (se già nota)
                  </label>
                  <IndirizzoAutocompleteInput
                    value={destinazione}
                    onChange={setDestinazione}
                    onSelectAddress={(info) => {
                      onSaveAddress?.(info.indirizzo, 'destinazione', {
                        nome: info.nome,
                        lat: info.lat,
                        lng: info.lng,
                        placeId: info.placeId,
                        googleMapsUri: info.googleMapsUri,
                      });
                    }}
                    onBlurCommit={(val) => onSaveAddress?.(val, 'destinazione')}
                    knownAddresses={knownAddresses}
                    vetStructures={vetStructures}
                    sediCroceOro={sediCroceOro}
                    accentTheme="emerald"
                    leftIcon="nav"
                    hasClearButton={true}
                    placeholder="Digita destinazione, sede o clinica (archivio & Google Maps)..."
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold text-[10.5px] mb-1">
                    Codice Rientro / Trasporto verso Destinazione
                  </label>
                  <select
                    value={codiceRientro}
                    onChange={(e) => setCodiceRientro(e.target.value)}
                    className="w-full p-2 rounded-xl bg-slate-900 border border-slate-700 text-white font-bold text-xs cursor-pointer focus:ring-1 focus:ring-emerald-400 focus:outline-none"
                  >
                    {CODICI_RIENTRO_AUTONOMO.map((c) => (
                      <option key={c.codice} value={c.codice}>
                        {c.codice === 'B' ? '⚪ ' : c.codice === '0' ? '🏠 ' : c.codice === '1' ? '🟢 ' : c.codice === '2' ? '🟡 ' : '🔴 '}
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                <span className="text-slate-500 font-bold">Destinazione rapida:</span>
                {PRESET_LUOGHI.slice(0, 3).map((p) => (
                  <button
                    key={`dest-${p}`}
                    type="button"
                    onClick={() => setDestinazione(p)}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-emerald-200 border border-slate-700 transition-colors cursor-pointer"
                  >
                    {p.split(',')[0]}
                  </button>
                ))}
              </div>
            </div>

            {/* MEZZO UTILIZZATO, KM INIZIALI & URGENZA */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-300 font-bold uppercase text-[11px] mb-1">
                  Mezzo Operativo <span className="text-red-400">*</span>
                </label>
                <select
                  required
                  value={mezzo}
                  onChange={(e) => {
                    setMezzo(e.target.value);
                    setErroreMezzo(null);
                    setKmInizioModificato(false);
                  }}
                  className={`w-full p-2.5 rounded-xl bg-slate-950 border ${
                    erroreMezzo ? 'border-red-500 ring-1 ring-red-500' : !mezzo ? 'border-amber-500/70' : 'border-slate-700'
                  } text-white font-mono font-bold text-xs cursor-pointer`}
                >
                  <option value="">-- Seleziona Mezzo --</option>
                  {[...flottaMezzi].sort((a, b) => a.localeCompare(b, 'it', { numeric: true, sensitivity: 'base' })).map((m) => (
                    <option key={m} value={m}>
                      🚑 {m}
                    </option>
                  ))}
                </select>
                {erroreMezzo && (
                  <p className="text-[10px] text-red-400 font-bold mt-1">{erroreMezzo}</p>
                )}
              </div>

              <div>
                <label className="block text-slate-300 font-bold uppercase text-[11px] mb-1">
                  KM Partenza (Auto / Modif.)
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={kmInizio}
                  onChange={(e) => {
                    setKmInizio(e.target.value);
                    setKmInizioModificato(true);
                  }}
                  placeholder="Auto da mezzo..."
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-emerald-500/40 text-emerald-300 font-mono font-bold text-xs focus:ring-1 focus:ring-emerald-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold uppercase text-[11px] mb-1">
                  Codice Priorità
                </label>
                <select
                  value={urgenza}
                  onChange={(e) => setUrgenza(e.target.value as any)}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-xs cursor-pointer"
                >
                  <option value="VERDE">🟢 VERDE (Ordinario)</option>
                  <option value="BIANCO">⚪ BIANCO (Servizio Amministrativo / Sede)</option>
                  <option value="GIALLO">🟡 GIALLO (Urgente / Operativo PC)</option>
                </select>
              </div>
            </div>

            {/* NOTE OPERATIVE */}
            <div>
              <label className="block text-slate-400 font-bold mb-1">
                Note Operative / Motivo Spostamento (Opzionale)
              </label>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Es. Rifornimento carburante e controllo livelli prima del turno serale..."
                className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs placeholder-slate-500 focus:outline-none"
              />
            </div>

            {/* Riepilogo Regole Operative */}
            <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[10.5px] text-slate-400 space-y-1">
              <span className="font-bold text-amber-300 block uppercase">
                📋 Modalità Operativa Bordo:
              </span>
              <p>
                1. All'uscita dalla sede dovrai cliccare il pulsante <strong>"1. PARTENZA DA SEDE"</strong>.
              </p>
              <p>
                2. Non è obbligatorio attendere la destinazione dalla Centrale: puoi procedere in autonomia verso la destinazione (anche con <strong>Codice Bianco</strong>) o aggiornarla dal terminale di bordo.
              </p>
            </div>

          </div>

          {/* Footer Fisso con Pulsanti Azione */}
          <div className="flex items-center justify-end gap-2.5 p-3.5 sm:p-4 border-t border-slate-800 bg-slate-950/90 shrink-0">
            <button
              type="button"
              onClick={handleAnnulla}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs transition-colors cursor-pointer"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`px-5 py-2.5 rounded-xl font-black uppercase text-xs flex items-center gap-2 shadow-lg transition-all border border-amber-600 ${
                isSubmitting
                  ? 'bg-amber-700/70 text-slate-950/70 cursor-not-allowed'
                  : 'bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 shadow-amber-500/20 active:scale-95 cursor-pointer'
              }`}
            >
              <Send className={`w-4 h-4 text-slate-950 ${isSubmitting ? 'animate-pulse' : ''}`} />
              <span>{isSubmitting ? 'Avvio in corso...' : 'Avvia Servizio & Notifica Centrale'}</span>
            </button>
          </div>
        </form>

      </div>
    </div>
  );
};
