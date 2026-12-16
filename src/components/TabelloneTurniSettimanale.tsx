import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Car,
  Users,
  ShieldCheck,
  AlertTriangle,
  Building2,
  Printer,
  Search,
  Filter,
  CheckCircle2,
  UserCheck,
  UserPlus,
  X,
  PlusCircle,
  Eye,
  Sparkles,
  ArrowLeft,
  Copy,
  Repeat,
  RefreshCw,
  Headphones,
  PhoneCall,
  Check,
  Send,
  AlertCircle,
  Monitor,
  UserMinus,
  ArrowLeftRight,
  Maximize2,
  Minimize2
} from 'lucide-react';
import { TurnoSedeOperativa, SedeAssociativaCompleta, MezzoFlotta, RuoloTurno, CandidaturaTurno, PropostaScambioTurno } from '../types/adminTypes';
import { Volontario } from './DatabaseVolontariModal';
import { CroceOroLogo } from './CroceOroLogo';
import { realtime } from '../services/realtime';
import {
  puoCoprireRuoloTurno,
  getMansioniVolontario,
  getMansioniCatalogo,
  getLabelRuoloEquipaggioLive
} from '../utils/mansioniVolontari';
import {
  calcolaCoperturaTurno,
  getCapoServizioTurno,
  useTipiTurno,
  getRegoleStrumentiPerTurno,
  isVolontarioDipendente,
  verificaAutoCancellazioneTurno,
  inviaNotificaStrumentiTurniEmail
} from '../utils/tipiTurno';
import { IconaEmoji } from './IconaEmoji';
import { formatIconaPerTesto } from '../utils/emojiIconsArchive';
import { addDaysISODate, formatDateItaly, formatISODateItaly, formatTimeItaly, getItalianDateParts } from '../utils/italianTime';
import {
  getSezioniBachecaTurno,
  getSezioniVolontariDestinatarieTurno,
  isTurnoVisibileSuBachecaSezione,
  isVolontarioDestinatarioTurno,
  getLabelLuoghiTimbraturaTurno
} from '../utils/turniSezioniHelper';

interface TabelloneTurniSettimanaleProps {
  turni: TurnoSedeOperativa[];
  sedi: SedeAssociativaCompleta[];
  volontari?: Volontario[];
  mezzi?: MezzoFlotta[];
  volontarioLoggatoNome?: string;
  volontarioLoggatoId?: string;
  isAdmin?: boolean;
  isStandalone?: boolean;
  isMonitorMode?: boolean;
  lockedSedeId?: string;
  onChiudi?: () => void;
  onModificaTurno?: (turno: TurnoSedeOperativa) => void;
  onNuovoTurno?: (sedeId?: string, data?: string) => void;
  onDuplicaTurno?: (turno: TurnoSedeOperativa) => void;
  onApriTurniRipetuti?: () => void;
  onAggiornaTurni?: (turni: TurnoSedeOperativa[]) => void;
  onRefreshAutomatico?: () => void;
  onNotificaRadio?: (testo: string, tipo?: 'centrale' | 'mezzo' | 'sistema' | 'allarme') => void;
  isAdminPreviewVolontario?: boolean;
}

// Funzione helper per ottenere il lunedì della settimana contenente una data ISO YYYY-MM-DD
function getLunediSettimanaStr(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const day = utc.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  return addDaysISODate(isoDate, diff);
}

// Formatta data YYYY-MM-DD in ora ufficiale italiana (Europe/Rome)
function formatYYYYMMDD(d: Date): string {
  return formatISODateItaly(d);
}

const NOMI_GIORNI = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];

export const TabelloneTurniSettimanale: React.FC<TabelloneTurniSettimanaleProps> = ({
  turni,
  sedi,
  volontari = [],
  mezzi = [],
  volontarioLoggatoNome,
  volontarioLoggatoId,
  isAdmin = false,
  isStandalone = false,
  isMonitorMode = false,
  lockedSedeId,
  onChiudi,
  onModificaTurno,
  onNuovoTurno,
  onDuplicaTurno,
  onApriTurniRipetuti,
  onAggiornaTurni,
  onRefreshAutomatico,
  onNotificaRadio,
  isAdminPreviewVolontario = false
}) => {
  // Se è attivo un link dedicato a una singola sezione (?sede=...), risolviamo la sede bloccata
  const sedeBloccata = useMemo(() => {
    if (!lockedSedeId) return null;
    const raw = lockedSedeId.trim();
    if (!raw) return null;
    const rawLow = raw.toLowerCase();
    return (
      sedi.find((s) => s.id === raw || s.id.toLowerCase() === rawLow) ||
      sedi.find((s) => (s.codice || '').toLowerCase() === rawLow) ||
      sedi.find((s) => s.nome.toLowerCase() === rawLow) ||
      null
    );
  }, [sedi, lockedSedeId]);

  // Data di riferimento per i 7 giorni visualizzati (default oggi in Italia)
  const [dataRiferimentoStr, setDataRiferimentoStr] = useState<string>(() => formatISODateItaly());
  const [filtroSedeId, setFiltroSedeId] = useState<string>(() => lockedSedeId?.trim() || 'tutte');
  const [filtroSoloMieiTurni, setFiltroSoloMieiTurni] = useState<boolean>(false);
  const [filtroFascia, setFiltroFascia] = useState<string>('tutte');
  const [ricercaVolontario, setRicercaVolontario] = useState<string>('');
  const [catalogoMansioni, setCatalogoMansioni] = useState(() => getMansioniCatalogo());
  const tipiTurno = useTipiTurno();
  const [candUsaDurataParziale, setCandUsaDurataParziale] = useState(false);
  const [candInizioParziale, setCandInizioParziale] = useState('');
  const [candFineParziale, setCandFineParziale] = useState('');

  // Modale Cessione / Scambio turno con collega
  const [modalScambioTurno, setModalScambioTurno] = useState<{ turno: TurnoSedeOperativa; ruoloProponente: RuoloTurno } | null>(null);
  const [scambioModalita, setScambioModalita] = useState<'cessione' | 'scambio'>('cessione');
  const [scambioDestinatarioId, setScambioDestinatarioId] = useState('');
  const [scambioTurnoDestId, setScambioTurnoDestId] = useState('');
  const [scambioNote, setScambioNote] = useState('');

  useEffect(() => {
    const syncMansioni = () => setCatalogoMansioni(getMansioniCatalogo());
    window.addEventListener('croceoro_mansioni_updated', syncMansioni);
    return () => window.removeEventListener('croceoro_mansioni_updated', syncMansioni);
  }, []);

  // Identificazione volontario per autorizzazioni specifiche di centrale
  const [volontarioFiltroId, setVolontarioFiltroId] = useState<string>(volontarioLoggatoId || '');

  useEffect(() => {
    if (volontarioLoggatoId) {
      setVolontarioFiltroId(volontarioLoggatoId);
    }
  }, [volontarioLoggatoId]);

  const volontarioAttivo = useMemo(() => {
    if (volontarioFiltroId) {
      return volontari.find((v) => v.id === volontarioFiltroId) || null;
    }
    if (volontarioLoggatoId) {
      return volontari.find((v) => v.id === volontarioLoggatoId) || null;
    }
    if (volontarioLoggatoNome) {
      const vNorm = volontarioLoggatoNome.toLowerCase().trim();
      return volontari.find((v) => `${v.nome} ${v.cognome}`.toLowerCase().trim() === vNorm) || null;
    }
    return null;
  }, [volontari, volontarioFiltroId, volontarioLoggatoId, volontarioLoggatoNome]);

  const isOperatoreCentraleOAdmin = isAdmin || Boolean(
    volontarioAttivo?.profiloCentrale ||
    volontarioAttivo?.qualifica === 'Operatore Centrale' ||
    (volontarioAttivo?.qualifica && volontarioAttivo.qualifica.toLowerCase().includes('centrale'))
  );

  // Escludi l'account tecnico di amministrazione dalla lista candidati
  const volontariCandidabili = useMemo(() => {
    return (volontari || []).filter((v) => v.id !== 'vol-admin' && v.pin !== '4451');
  }, [volontari]);

  const isAdminVistaVolontarioActive = Boolean(
    isAdminPreviewVolontario ||
    volontarioLoggatoId === 'vol-admin' ||
    volontarioLoggatoId === 'admin-centrale-root'
  );

  // Sedi autorizzate per la visualizzazione dei tabelloni turni:
  // Se è attivo un link dedicato per sezione (lockedSedeId), blocca rigidamente su quella singola sezione.
  // Altrimenti in Modalità Monitor generale mostra SEMPRE tutte le sezioni e tutti i turni pubblicati.
  const sediAutorizzate = useMemo(() => {
    if (lockedSedeId) {
      return sedeBloccata ? [sedeBloccata] : [];
    }
    if (isMonitorMode || isOperatoreCentraleOAdmin) return sedi;
    if (!volontarioAttivo) return sedi;

    if (volontarioAttivo.sediTurniAbilitate && volontarioAttivo.sediTurniAbilitate.length > 0) {
      const permesse = sedi.filter((s) => volontarioAttivo.sediTurniAbilitate!.includes(s.id));
      if (permesse.length > 0) return permesse;
    }
    return sedi;
  }, [sedi, volontarioAttivo, isOperatoreCentraleOAdmin, isMonitorMode, lockedSedeId, sedeBloccata]);

  // Mantiene filtroSedeId sincronizzato con la sede bloccata dal link dedicato
  useEffect(() => {
    if (lockedSedeId) {
      const targetId = sedeBloccata?.id || lockedSedeId.trim();
      if (targetId && filtroSedeId !== targetId) {
        setFiltroSedeId(targetId);
      }
      return;
    }
    if (filtroSedeId !== 'tutte' && sediAutorizzate.length > 0) {
      const esiste = sediAutorizzate.some((s) => s.id === filtroSedeId);
      if (!esiste) {
        setFiltroSedeId(sediAutorizzate[0].id);
      }
    }
  }, [sediAutorizzate, filtroSedeId, lockedSedeId, sedeBloccata?.id]);

  // Aggiorna il titolo scheda browser per i link dedicati per sezione (utile su TV / monitor di sede)
  useEffect(() => {
    if (isStandalone && sedeBloccata && typeof document !== 'undefined') {
      document.title = `Tabellone Turni — ${sedeBloccata.nome} | Croce Oro`;
    }
  }, [isStandalone, sedeBloccata]);

  // ---------------------------------------------------------------------------
  // GESTIONE CANDIDATURA AUTONOMA VOLONTARIO & APPROVAZIONE CENTRALE
  // ---------------------------------------------------------------------------
  const [modaleCandidaturaAperta, setModaleCandidaturaAperta] = useState(false);
  const [turnoPerCandidatura, setTurnoPerCandidatura] = useState<TurnoSedeOperativa | null>(null);
  const [candVolontarioId, setCandVolontarioId] = useState<string>('');
  const [candVolontarioNome, setCandVolontarioNome] = useState<string>('');
  const [candQualifica, setCandQualifica] = useState<string>('');
  const [candRuolo, setCandRuolo] = useState<RuoloTurno>('soccorritore2');
  const [candNote, setCandNote] = useState<string>('');
  const [candErrore, setCandErrore] = useState<string | null>(null);
  const [avvisoFeedback, setAvvisoFeedback] = useState<string | null>(null);

  const mostraAvviso = (msg: string) => {
    setAvvisoFeedback(msg);
    setTimeout(() => setAvvisoFeedback(null), 5000);
  };

  const getEtichettaRuolo = (ruolo: RuoloTurno): string => {
    if (ruolo === 'caposervizio') return '⭐ Capo Servizio';
    const live = getLabelRuoloEquipaggioLive(ruolo, catalogoMansioni);
    const pref = formatIconaPerTesto(live.emoji, '🎖️');
    return `${pref ? `${pref} ` : ''}${live.nome}`;
  };

  const getMigliorRuoloIdoneo = (
    vol: Volontario | null | undefined,
    turno: TurnoSedeOperativa,
    preferred?: RuoloTurno
  ): RuoloTurno => {
    const ruoliOrdine: Array<{ id: RuoloTurno; occupato: boolean }> = [
      { id: 'autista', occupato: Boolean(turno.autista) },
      { id: 'soccorritore2', occupato: Boolean(turno.soccorritore2) },
      { id: 'terzoSoccorritore', occupato: Boolean(turno.terzoSoccorritore) },
      { id: 'operatoreCentrale', occupato: Boolean(turno.operatoreCentrale) },
      { id: 'centralinista', occupato: Boolean(turno.centralinista) },
      { id: 'osservatore', occupato: Boolean(turno.osservatore) }
    ];

    if (!vol) return preferred || 'soccorritore2';

    if (preferred && puoCoprireRuoloTurno(vol, preferred).idoneo) {
      return preferred;
    }

    const idonei = ruoliOrdine.filter((r) => puoCoprireRuoloTurno(vol, r.id).idoneo);
    const liberoIdoneo = idonei.find((r) => !r.occupato);
    if (liberoIdoneo) return liberoIdoneo.id;
    if (idonei.length > 0) return idonei[0].id;
    return preferred || 'soccorritore2';
  };

  const apriModaleCandidatura = (t: TurnoSedeOperativa, ruoloDefault?: RuoloTurno) => {
    if (isAdminVistaVolontarioActive) {
      mostraAvviso(
        "👁️ Modalità Visualizzazione Amministratore: puoi consultare il Tabellone Turni come un volontario, ma l'Amministratore non compare né può iscriversi nei turni."
      );
      return;
    }
    setTurnoPerCandidatura(t);
    setCandErrore(null);

    let volSelezionato: Volontario | null = null;
    if (volontarioLoggatoNome || volontarioLoggatoId) {
      volSelezionato =
        volontariCandidabili.find(
          (v) =>
            (volontarioLoggatoId && v.id === volontarioLoggatoId) ||
            (volontarioLoggatoNome && `${v.nome} ${v.cognome}`.toLowerCase().trim() === volontarioLoggatoNome.toLowerCase().trim())
        ) || null;
      setCandVolontarioId(volSelezionato?.id || volontarioLoggatoId || `vol-${Date.now()}`);
      setCandVolontarioNome(
        volSelezionato ? `${volSelezionato.nome} ${volSelezionato.cognome}` : (volontarioLoggatoNome || '')
      );
      setCandQualifica(volSelezionato?.qualifica || 'Volontario');
    } else if (volontarioAttivo && volontarioAttivo.id !== 'vol-admin' && volontarioAttivo.pin !== '4451') {
      volSelezionato = volontarioAttivo;
      setCandVolontarioId(volontarioAttivo.id);
      setCandVolontarioNome(`${volontarioAttivo.nome} ${volontarioAttivo.cognome}`);
      setCandQualifica(volontarioAttivo.qualifica || 'Volontario');
    } else {
      volSelezionato = volontariCandidabili[0] || null;
      setCandVolontarioId(volSelezionato?.id || '');
      setCandVolontarioNome(volSelezionato ? `${volSelezionato.nome} ${volSelezionato.cognome}` : '');
      setCandQualifica(volSelezionato?.qualifica || 'Volontario');
    }

    setCandRuolo(getMigliorRuoloIdoneo(volSelezionato, t, ruoloDefault));
    setCandNote('');
    setCandUsaDurataParziale(false);
    setCandInizioParziale(t.orarioInizio || '08:00');
    setCandFineParziale(t.orarioFine || '14:00');
    setModaleCandidaturaAperta(true);
  };

  const getRuoloAssegnatoAVolontario = (t: TurnoSedeOperativa, volId?: string, volNome?: string): RuoloTurno | null => {
    const nomeNorm = (volNome || '').trim().toLowerCase();
    const match = (slot?: { id?: string; nome?: string }) =>
      Boolean(
        slot &&
          ((volId && slot.id === volId) ||
            (nomeNorm && slot.nome && slot.nome.trim().toLowerCase().includes(nomeNorm)))
      );
    if (match(t.autista)) return 'autista';
    if (match(t.soccorritore2)) return 'soccorritore2';
    if (match(t.terzoSoccorritore)) return 'terzoSoccorritore';
    if (match(t.operatoreCentrale)) return 'operatoreCentrale';
    if (match(t.centralinista)) return 'centralinista';
    if (match(t.osservatore)) return 'osservatore';
    return null;
  };

  const handleAutoCancellazioneTurno = (turno: TurnoSedeOperativa) => {
    const volId = volontarioAttivo?.id || volontarioLoggatoId || '';
    const volNome = volontarioAttivo ? `${volontarioAttivo.nome} ${volontarioAttivo.cognome}` : (volontarioLoggatoNome || '');
    const regole = getRegoleStrumentiPerTurno(turno, tipiTurno);
    const check = verificaAutoCancellazioneTurno(turno, regole);
    if (!check.consentito) {
      mostraAvviso(`⛔ ${check.motivo || 'Auto-cancellazione non consentita per questo turno.'}`);
      return;
    }

    const nomeNorm = volNome.trim().toLowerCase();
    const isMe = (slot?: { id?: string; nome?: string }) =>
      Boolean(
        slot &&
          ((volId && slot.id === volId) ||
            (nomeNorm && slot.nome && slot.nome.trim().toLowerCase().includes(nomeNorm)))
      );

    const aggiornati = turni.map((t) => {
      if (t.id !== turno.id) return t;
      const next: TurnoSedeOperativa = {
        ...t,
        autista: isMe(t.autista) ? undefined : t.autista,
        soccorritore2: isMe(t.soccorritore2) ? undefined : t.soccorritore2,
        terzoSoccorritore: isMe(t.terzoSoccorritore) ? undefined : t.terzoSoccorritore,
        operatoreCentrale: isMe(t.operatoreCentrale) ? undefined : t.operatoreCentrale,
        centralinista: isMe(t.centralinista) ? undefined : t.centralinista,
        osservatore: isMe(t.osservatore) ? undefined : t.osservatore,
        capoServizioBadge: isMe(t.capoServizioBadge) ? undefined : t.capoServizioBadge,
      };
      next.statoCopertura = calcolaCoperturaTurno(next);
      return next;
    });

    if (onAggiornaTurni) onAggiornaTurni(aggiornati);
    else realtime.syncTurni(aggiornati);

    if (regole.notificheAbilitate) {
      const destinatariEmails = regole.notifichePerUtente
        .filter((n) => n.suCancellazioneTurno)
        .map((n) => volontari.find((v) => v.id === n.volontarioId)?.email)
        .filter(Boolean) as string[];
      inviaNotificaStrumentiTurniEmail({
        evento: 'cancellazione_turno',
        titolo: `${volNome} si è cancellato dal turno`,
        messaggio: `Il volontario ${volNome} ha rimosso autonomamente la propria presenza dal turno "${turno.nomeTurno || turno.fasciaOraria}" del ${turno.data} (${turno.orarioInizio}-${turno.orarioFine}) presso ${turno.sedeNome}.`,
        tipoTurnoNome: turno.tipoTurnoNome,
        turnoRiepilogo: `${turno.data} ${turno.orarioInizio}-${turno.orarioFine} • ${turno.sedeNome}`,
        destinatariEmails,
      });
    }
    onNotificaRadio?.(
      `⚠️ CANCELLAZIONE TURNO: ${volNome} si è tolto dal turno del ${turno.data} (${turno.orarioInizio}-${turno.orarioFine}, ${turno.sedeNome}).`,
      'centrale'
    );
    mostraAvviso('✓ Ti sei tolto dal turno con successo.');
  };

  const handleInviaPropostaScambio = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalScambioTurno || !volontarioAttivo || !scambioDestinatarioId) return;
    const dest = volontari.find((v) => v.id === scambioDestinatarioId);
    if (!dest) return;

    let turnoDest: TurnoSedeOperativa | undefined;
    let ruoloDest: RuoloTurno | undefined;
    if (scambioModalita === 'scambio') {
      turnoDest = turni.find((t) => t.id === scambioTurnoDestId);
      if (!turnoDest) {
        mostraAvviso('⚠️ Seleziona il turno del collega con cui proporre lo scambio.');
        return;
      }
      ruoloDest = getRuoloAssegnatoAVolontario(turnoDest, dest.id, `${dest.nome} ${dest.cognome}`) || undefined;
    }

    const proposta: PropostaScambioTurno = {
      id: `scb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      turnoId: modalScambioTurno.turno.id,
      modalita: scambioModalita,
      proponenteId: volontarioAttivo.id,
      proponenteNome: `${volontarioAttivo.nome} ${volontarioAttivo.cognome}`,
      ruoloProponente: modalScambioTurno.ruoloProponente,
      destinatarioId: dest.id,
      destinatarioNome: `${dest.nome} ${dest.cognome}`,
      turnoDestinatarioId: turnoDest?.id,
      turnoDestinatarioDescrizione: turnoDest
        ? `${turnoDest.data} (${turnoDest.orarioInizio}-${turnoDest.orarioFine}) • ${turnoDest.sedeNome}`
        : undefined,
      ruoloDestinatario: ruoloDest,
      stato: 'In Attesa Collega',
      dataRichiesta: formatTimeItaly(undefined, false) + ' del ' + formatDateItaly(),
      note: scambioNote.trim() || undefined,
    };

    const aggiornati = turni.map((t) =>
      t.id === modalScambioTurno.turno.id
        ? { ...t, proposteScambio: [...(t.proposteScambio || []), proposta] }
        : t
    );
    if (onAggiornaTurni) onAggiornaTurni(aggiornati);
    else realtime.syncTurni(aggiornati);

    inviaNotificaStrumentiTurniEmail({
      evento: 'proposta_scambio',
      titolo: `${proposta.proponenteNome} ti propone ${scambioModalita === 'scambio' ? 'uno scambio' : 'una cessione'} di turno`,
      messaggio: `${proposta.proponenteNome} ti ha proposto ${scambioModalita === 'scambio' ? 'di scambiare' : 'di rilevare'} il turno del ${modalScambioTurno.turno.data} (${modalScambioTurno.turno.orarioInizio}-${modalScambioTurno.turno.orarioFine}) presso ${modalScambioTurno.turno.sedeNome}. Accedi al Calendario Turni per accettare o rifiutare. Se accetterai, la modifica diventerà effettiva dopo l'approvazione del responsabile calendario.`,
      tipoTurnoNome: modalScambioTurno.turno.tipoTurnoNome,
      turnoRiepilogo: `${modalScambioTurno.turno.data} ${modalScambioTurno.turno.orarioInizio}-${modalScambioTurno.turno.orarioFine}`,
      destinatariEmails: dest.email ? [dest.email] : [],
    });
    onNotificaRadio?.(
      `🔄 PROPOSTA ${scambioModalita === 'scambio' ? 'SCAMBIO' : 'CESSIONE'} TURNO: ${proposta.proponenteNome} → ${proposta.destinatarioNome} per il ${modalScambioTurno.turno.data}.`,
      'sistema'
    );
    mostraAvviso(`✓ Proposta inviata a ${proposta.destinatarioNome}! Riceverà una notifica per decidere.`);
    setModalScambioTurno(null);
    setScambioDestinatarioId('');
    setScambioTurnoDestId('');
    setScambioNote('');
  };

  const handleRispondiPropostaScambio = (
    turno: TurnoSedeOperativa,
    proposta: PropostaScambioTurno,
    accetta: boolean
  ) => {
    const aggiornati = turni.map((t) => {
      if (t.id !== turno.id) return t;
      return {
        ...t,
        proposteScambio: (t.proposteScambio || []).map((p) =>
          p.id === proposta.id
            ? {
                ...p,
                stato: accetta
                  ? ('In Attesa Approvazione Responsabile' as const)
                  : ('Rifiutata Collega' as const),
                dataRispostaCollega: formatTimeItaly(undefined, false) + ' del ' + formatDateItaly(),
              }
            : p
        ),
      };
    });
    if (onAggiornaTurni) onAggiornaTurni(aggiornati);
    else realtime.syncTurni(aggiornati);

    if (accetta) {
      const regole = getRegoleStrumentiPerTurno(turno, tipiTurno);
      const responsabiliEmails = regole.notifichePerUtente
        .filter((n) => n.suRichiestaTurno || n.suCancellazioneTurno)
        .map((n) => volontari.find((v) => v.id === n.volontarioId)?.email)
        .filter(Boolean) as string[];
      inviaNotificaStrumentiTurniEmail({
        evento: 'scambio_accettato_collega',
        titolo: `Scambio turno accettato da ${proposta.destinatarioNome} — Richiede approvazione responsabile`,
        messaggio: `${proposta.destinatarioNome} ha accettato ${proposta.modalita === 'scambio' ? 'lo scambio' : 'la cessione'} proposto da ${proposta.proponenteNome} per il turno del ${turno.data} (${turno.sedeNome}). Accedi a Gestione Candidature Turni per l'approvazione finale.`,
        tipoTurnoNome: turno.tipoTurnoNome,
        destinatariEmails: responsabiliEmails,
      });
      onNotificaRadio?.(
        `✅ PROPOSTA ACCETTATA DAL COLLEGA: ${proposta.destinatarioNome} ha accettato il turno di ${proposta.proponenteNome} (${turno.data}). In attesa approvazione del responsabile calendario.`,
        'centrale'
      );
      mostraAvviso('✓ Proposta accettata! Ora è in attesa di approvazione finale da un responsabile del calendario.');
    } else {
      mostraAvviso('Proposta rifiutata.');
    }
  };

  // Proposte di cessione/scambio indirizzate al volontario attualmente loggato
  const proposteRicevuteInAttesa = useMemo(() => {
    if (isMonitorMode || !volontarioAttivo) return [];
    return turni.flatMap((t) =>
      (t.proposteScambio || [])
        .filter((p) => p.stato === 'In Attesa Collega' && p.destinatarioId === volontarioAttivo.id)
        .map((p) => ({ turno: t, proposta: p }))
    );
  }, [turni, volontarioAttivo, isMonitorMode]);

  const handleInviaCandidatura = (e: React.FormEvent) => {
    e.preventDefault();
    if (!turnoPerCandidatura) return;
    if (isAdminVistaVolontarioActive) {
      setCandErrore("L'Amministratore non può candidarsi nei turni.");
      return;
    }
    setCandErrore(null);

    const nomeFinale = candVolontarioNome.trim();
    if (!nomeFinale) {
      setCandErrore('Inserisci o seleziona il nominativo del volontario prima di inviare.');
      return;
    }

    const volTrovato = (volontari || []).find(
      (v) => (candVolontarioId && v.id === candVolontarioId) ||
             (nomeFinale && `${v.nome} ${v.cognome}`.toLowerCase().trim() === nomeFinale.toLowerCase().trim())
    );
    if (
      candVolontarioId === 'vol-admin' ||
      candVolontarioId === 'admin-centrale-root' ||
      volTrovato?.id === 'vol-admin' ||
      volTrovato?.pin === '4451'
    ) {
      setCandErrore("L'Amministratore non può candidarsi nei turni.");
      return;
    }

    // Controllo abilitazione mansione: ogni volontario può iscriversi solo nelle mansioni assegnate
    if (volTrovato) {
      const verifica = puoCoprireRuoloTurno(volTrovato, candRuolo);
      if (!verifica.idoneo) {
        setCandErrore(
          `Non puoi iscriverti per il ruolo "${getEtichettaRuolo(candRuolo)}". ${verifica.motivo}`
        );
        return;
      }
    }

    const nomeNorm = nomeFinale.toLowerCase().trim();
    const duplicatoInAttesa = (turnoPerCandidatura.richiesteIscrizione || []).some(
      (r) =>
        r.stato === 'In Attesa' &&
        r.ruoloRichiesto === candRuolo &&
        ((candVolontarioId && r.volontarioId === candVolontarioId) ||
          r.volontarioNome.toLowerCase().trim() === nomeNorm)
    );
    if (duplicatoInAttesa) {
      setCandErrore(`Esiste già una candidatura in attesa per "${nomeFinale}" come ${getEtichettaRuolo(candRuolo)} in questo turno.`);
      return;
    }

    const regoleTurno = getRegoleStrumentiPerTurno(turnoPerCandidatura, tipiTurno);
    const durataParzialeValida = Boolean(
      regoleTurno.consentiDisponibilitaDurataInferiore &&
        candUsaDurataParziale &&
        candInizioParziale &&
        candFineParziale
    );
    const notaConOrario = [
      durataParzialeValida ? `Disponibilità parziale: ${candInizioParziale}-${candFineParziale}` : '',
      candNote.trim(),
    ]
      .filter(Boolean)
      .join(' • ');

    const slotLibero =
      (candRuolo === 'autista' && !turnoPerCandidatura.autista) ||
      (candRuolo === 'soccorritore2' && !turnoPerCandidatura.soccorritore2) ||
      (candRuolo === 'terzoSoccorritore' && !turnoPerCandidatura.terzoSoccorritore) ||
      (candRuolo === 'operatoreCentrale' && !turnoPerCandidatura.operatoreCentrale) ||
      (candRuolo === 'centralinista' && !turnoPerCandidatura.centralinista) ||
      (candRuolo === 'osservatore' && !turnoPerCandidatura.osservatore);

    const approvazioneAutomatica = !regoleTurno.richiedeApprovazioneStaffODirettivo && slotLibero;

    const nuovaCandidatura: CandidaturaTurno = {
      id: `cand-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      volontarioId: candVolontarioId || (volTrovato ? volTrovato.id : `vol-est-${Date.now()}`),
      volontarioNome: nomeFinale,
      qualificaVolontario: candQualifica || volTrovato?.qualifica || 'Volontario',
      ruoloRichiesto: candRuolo,
      stato: approvazioneAutomatica ? 'Approvato' : 'In Attesa',
      dataRichiesta: formatTimeItaly(undefined, false) + ' del ' + formatDateItaly(),
      note: notaConOrario || undefined,
      orarioInizioParziale: durataParzialeValida ? candInizioParziale : undefined,
      orarioFineParziale: durataParzialeValida ? candFineParziale : undefined,
      ...(approvazioneAutomatica ? { approvatoDa: 'Assegnazione Diretta (Regola Turno)' } : {})
    };

    const aggiornati = turni.map((t) => {
      if (t.id === turnoPerCandidatura.id) {
        const esistenti = t.richiesteIscrizione || [];
        let updated: TurnoSedeOperativa = {
          ...t,
          richiesteIscrizione: [...esistenti, nuovaCandidatura]
        };
        if (approvazioneAutomatica) {
          const slotObj = { id: nuovaCandidatura.volontarioId, nome: nuovaCandidatura.volontarioNome };
          if (candRuolo === 'autista') updated.autista = slotObj;
          else if (candRuolo === 'soccorritore2') updated.soccorritore2 = slotObj;
          else if (candRuolo === 'terzoSoccorritore') updated.terzoSoccorritore = slotObj;
          else if (candRuolo === 'operatoreCentrale') updated.operatoreCentrale = slotObj;
          else if (candRuolo === 'centralinista') updated.centralinista = slotObj;
          else if (candRuolo === 'osservatore') updated.osservatore = slotObj;
          updated.statoCopertura = calcolaCoperturaTurno(updated);
        }
        return updated;
      }
      return t;
    });

    if (onAggiornaTurni) {
      onAggiornaTurni(aggiornati);
    } else {
      realtime.syncTurni(aggiornati);
    }

    // Invio diretto anche sul canale dedicato (server WebSocket + Cloud Firestore shift_signups) per persistenza senza auth
    if (!approvazioneAutomatica) {
      try {
        realtime.submitCandidaturaTurno(turnoPerCandidatura, nuovaCandidatura);
      } catch {}
    }

    // Notifiche configurate negli Strumenti Turni per questo tipo di turno
    if (regoleTurno.notificheAbilitate) {
      const destinatariEmails = regoleTurno.notifichePerUtente
        .filter((n) => n.suRichiestaTurno)
        .map((n) => volontari.find((v) => v.id === n.volontarioId)?.email)
        .filter(Boolean) as string[];
      inviaNotificaStrumentiTurniEmail({
        evento: 'richiesta_turno',
        titolo: approvazioneAutomatica
          ? `${nuovaCandidatura.volontarioNome} inserito in turno`
          : `Richiesta disponibilità turno da ${nuovaCandidatura.volontarioNome}`,
        messaggio: `${nuovaCandidatura.volontarioNome} (${nuovaCandidatura.qualificaVolontario || 'Volontario'}) ha richiesto il ruolo ${getEtichettaRuolo(nuovaCandidatura.ruoloRichiesto)} per il turno del ${turnoPerCandidatura.data} (${turnoPerCandidatura.orarioInizio}-${turnoPerCandidatura.orarioFine}, ${turnoPerCandidatura.sedeNome}).${notaConOrario ? `\nNote: ${notaConOrario}` : ''}`,
        tipoTurnoNome: turnoPerCandidatura.tipoTurnoNome,
        turnoRiepilogo: `${turnoPerCandidatura.data} • ${turnoPerCandidatura.orarioInizio}-${turnoPerCandidatura.orarioFine} • ${turnoPerCandidatura.sedeNome}`,
        destinatariEmails,
      });
    }

    // Notifica immediata a chi ha accesso al database turni
    onNotificaRadio?.(
      approvazioneAutomatica
        ? `✅ INSERIMENTO DIRETTO TURNO: ${nuovaCandidatura.volontarioNome} si è segnato come ${getEtichettaRuolo(nuovaCandidatura.ruoloRichiesto)} per il ${turnoPerCandidatura.data} (${turnoPerCandidatura.sedeNome}).`
        : `📅 DISPONIBILITÀ TURNO: Il volontario ${nuovaCandidatura.volontarioNome} (${nuovaCandidatura.qualificaVolontario || 'Volontario'}) si è reso disponibile per il ruolo di ${getEtichettaRuolo(nuovaCandidatura.ruoloRichiesto)} per il turno del ${turnoPerCandidatura.data} (${turnoPerCandidatura.sedeNome}). Richiesta in attesa di approvazione da chi ha accesso al database turni.`,
      'centrale'
    );

    try {
      realtime.send('NOTIFICA_DISPONIBILITA_TURNO', {
        tipo: 'disponibilita_turno',
        turnoId: turnoPerCandidatura.id,
        volontarioNome: nuovaCandidatura.volontarioNome,
        ruolo: nuovaCandidatura.ruoloRichiesto,
        data: turnoPerCandidatura.data,
        sede: turnoPerCandidatura.sedeNome,
        timestamp: Date.now()
      });
    } catch {}

    mostraAvviso(
      approvazioneAutomatica
        ? `✓ Sei stato inserito direttamente nel turno come ${getEtichettaRuolo(candRuolo)}!`
        : `✓ Disponibilità inviata con successo per ${getEtichettaRuolo(candRuolo)}! In attesa di approvazione.`
    );
    setModaleCandidaturaAperta(false);
    setTurnoPerCandidatura(null);
    setCandErrore(null);
  };

  const handleRitiraCandidatura = (turnoId: string, candId: string) => {
    const aggiornati = turni.map((t) => {
      if (t.id === turnoId) {
        return {
          ...t,
          richiesteIscrizione: (t.richiesteIscrizione || []).filter((c) => c.id !== candId)
        };
      }
      return t;
    });
    if (onAggiornaTurni) {
      onAggiornaTurni(aggiornati);
    } else {
      realtime.syncTurni(aggiornati);
    }
    mostraAvviso('Candidatura in attesa ritirata.');
  };

  const handleApprovaCandidatura = (turnoId: string, candId: string) => {
    const targetTurno = turni.find((t) => t.id === turnoId);
    if (!targetTurno) return;
    const cand = (targetTurno.richiesteIscrizione || []).find((c) => c.id === candId);
    if (!cand) return;

    const operatore = volontarioLoggatoNome || (isAdmin ? 'Amministratore' : 'Operatore Centrale');

    const aggiornati = turni.map((t) => {
      if (t.id === turnoId) {
        const nuoveRichieste = (t.richiesteIscrizione || []).map((c) =>
          c.id === candId
            ? {
                ...c,
                stato: 'Approvato' as const,
                approvatoDa: operatore,
                dataDecisione: formatTimeItaly() + ' del ' + formatDateItaly()
              }
            : c
        );

        const assegnato = { id: cand.volontarioId, nome: cand.volontarioNome };
        let { autista, soccorritore2, terzoSoccorritore, operatoreCentrale, centralinista, osservatore } = t;

        if (cand.ruoloRichiesto === 'autista') {
          autista = assegnato;
        } else if (cand.ruoloRichiesto === 'soccorritore2') soccorritore2 = assegnato;
        else if (cand.ruoloRichiesto === 'terzoSoccorritore') terzoSoccorritore = assegnato;
        else if (cand.ruoloRichiesto === 'operatoreCentrale') operatoreCentrale = assegnato;
        else if (cand.ruoloRichiesto === 'centralinista') centralinista = assegnato;
        else if (cand.ruoloRichiesto === 'osservatore') osservatore = assegnato;

        const nextTurno: TurnoSedeOperativa = {
          ...t,
          autista,
          soccorritore2,
          terzoSoccorritore,
          operatoreCentrale,
          centralinista,
          osservatore,
          richiesteIscrizione: nuoveRichieste
        };
        nextTurno.statoCopertura = calcolaCoperturaTurno(nextTurno);
        return nextTurno;
      }
      return t;
    });

    if (onAggiornaTurni) {
      onAggiornaTurni(aggiornati);
    } else {
      realtime.syncTurni(aggiornati);
    }

    onNotificaRadio?.(
      `✅ CANDIDATURA APPROVATA: ${cand.volontarioNome} confermato come ${getEtichettaRuolo(cand.ruoloRichiesto)} per ${targetTurno.sedeNome} in data ${targetTurno.data} da ${operatore}.`,
      'centrale'
    );
    mostraAvviso(`✓ Candidatura di ${cand.volontarioNome} approvata con successo! Assegnato al turno.`);
  };

  const handleRifiutaCandidatura = (turnoId: string, candId: string) => {
    const operatore = volontarioLoggatoNome || (isAdmin ? 'Amministratore' : 'Operatore Centrale');
    const aggiornati = turni.map((t) => {
      if (t.id === turnoId) {
        const nuoveRichieste = (t.richiesteIscrizione || []).map((c) =>
          c.id === candId
            ? {
                ...c,
                stato: 'Rifiutato' as const,
                approvatoDa: operatore,
                dataDecisione: formatTimeItaly() + ' del ' + formatDateItaly()
              }
            : c
        );
        return {
          ...t,
          richiesteIscrizione: nuoveRichieste
        };
      }
      return t;
    });

    if (onAggiornaTurni) {
      onAggiornaTurni(aggiornati);
    } else {
      realtime.syncTurni(aggiornati);
    }
    mostraAvviso(`Candidatura contrassegnata come rifiutata.`);
  };

  // ---------------------------------------------------------------------------
  // AGGIORNAMENTO AUTOMATICO OGNI 60 SECONDI + PULIZIA CACHE AUTOMATICA
  // Mantiene il PC/Monitor sempre leggero e sincronizzato in tempo reale.
  // ---------------------------------------------------------------------------
  const [secondiAlProssimoRefresh, setSecondiAlProssimoRefresh] = useState<number>(60);
  const [ultimoAggiornamento, setUltimoAggiornamento] = useState<string>(() => formatTimeItaly());
  const boardScrollRef = useRef<HTMLDivElement | null>(null);
  const userInteractUntilRef = useRef<number>(0);

  // Gestione visibilità barra controlli/filtri in Modalità Monitor:
  // - Su monitor dedicato a singola sezione (lockedSedeId): la barra non figura mai.
  // - Su monitor "Tutte le Sezioni • Generale" (isMonitorMode && !lockedSedeId):
  //   compare inizialmente, poi si riduce automaticamente lasciando il pulsante compatto "ESPANDI".
  const isMonitorSezioneDedicata = isMonitorMode && Boolean(lockedSedeId);
  const isMonitorGenerale = isMonitorMode && !lockedSedeId;
  const [controlliMonitorEspansi, setControlliMonitorEspansi] = useState<boolean>(true);
  const autoCollapseControlliRef = useRef<number | null>(null);

  const programmaRiduzioneControlliMonitor = (delayMs: number = 6000) => {
    if (autoCollapseControlliRef.current !== null) {
      window.clearTimeout(autoCollapseControlliRef.current);
      autoCollapseControlliRef.current = null;
    }
    if (!isMonitorGenerale) return;
    autoCollapseControlliRef.current = window.setTimeout(() => {
      setControlliMonitorEspansi(false);
      autoCollapseControlliRef.current = null;
    }, delayMs);
  };

  const handleEspandiControlliMonitor = () => {
    setControlliMonitorEspansi(true);
    programmaRiduzioneControlliMonitor(10000);
  };

  const handleRiduciControlliMonitor = () => {
    if (autoCollapseControlliRef.current !== null) {
      window.clearTimeout(autoCollapseControlliRef.current);
      autoCollapseControlliRef.current = null;
    }
    setControlliMonitorEspansi(false);
  };

  useEffect(() => {
    if (!isMonitorGenerale) {
      setControlliMonitorEspansi(true);
      if (autoCollapseControlliRef.current !== null) {
        window.clearTimeout(autoCollapseControlliRef.current);
        autoCollapseControlliRef.current = null;
      }
      return;
    }
    setControlliMonitorEspansi(true);
    programmaRiduzioneControlliMonitor(6000);
    return () => {
      if (autoCollapseControlliRef.current !== null) {
        window.clearTimeout(autoCollapseControlliRef.current);
        autoCollapseControlliRef.current = null;
      }
    };
  }, [isMonitorGenerale]);

  const pulisciCacheESincronizza = () => {
    setUltimoAggiornamento(formatTimeItaly());
    // Pulizia automatica cache browser/SW senza perdere la sincronizzazione né ricaricare la pagina
    if (typeof window !== 'undefined' && 'caches' in window) {
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((k) => k.startsWith('croce-oro-cache-'))
              .map((k) => caches.delete(k))
          )
        )
        .catch(() => {});
    }
    if (onRefreshAutomatico) {
      onRefreshAutomatico();
    } else {
      realtime.refreshPublicBoard(false).catch(() => {});
    }
  };

  useEffect(() => {
    // Sincronizzazione iniziale (sfrutta cache/onSnapshot senza letture ridondanti se già aggiornato)
    realtime.refreshPublicBoard(false).catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondiAlProssimoRefresh((prev) => {
        if (prev <= 1) {
          pulisciCacheESincronizza();
          return 60;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [onRefreshAutomatico]);

  // Se una sezione è selezionata oppure se la visualizzazione è standalone/monitor (tramite link diretto),
  // mostra la giornata in corso (oggi) più i 6 giorni successivi (totale 7 giorni continui).
  const isVistaOggiPiu6 = (filtroSedeId !== 'tutte') || isStandalone || isMonitorMode;

  // Calcola i 7 giorni visualizzati in ora ufficiale italiana (Europe/Rome)
  const giorniSettimana = useMemo(() => {
    const oggiStr = getItalianDateParts().isoDate;
    const startStr = isVistaOggiPiu6
      ? dataRiferimentoStr
      : getLunediSettimanaStr(dataRiferimentoStr);

    const arr: { giornoNome: string; dataStr: string; dataObj: Date; isOggi: boolean }[] = [];

    for (let i = 0; i < 7; i++) {
      const str = addDaysISODate(startStr, i);
      const [yy, mm, dd] = str.split('-').map(Number);
      const g = new Date(Date.UTC(yy, mm - 1, dd, 12, 0, 0));
      const nomeGiorno = g.toLocaleDateString('it-IT', { weekday: 'long', timeZone: 'Europe/Rome' });
      const giornoCapitalized = nomeGiorno.charAt(0).toUpperCase() + nomeGiorno.slice(1);

      arr.push({
        giornoNome: giornoCapitalized,
        dataStr: str,
        dataObj: g,
        isOggi: str === oggiStr
      });
    }
    return arr;
  }, [dataRiferimentoStr, isVistaOggiPiu6]);

  const primoGiornoStr = giorniSettimana[0].dataStr;
  const ultimoGiornoStr = giorniSettimana[6].dataStr;

  // Navigazione settimane o blocchi da 7 giorni
  const navigaSettimana = (deltaSettimane: number) => {
    setDataRiferimentoStr((prev) => addDaysISODate(prev, deltaSettimane * 7));
  };

  const vaiAOggi = () => {
    setDataRiferimentoStr(formatISODateItaly());
  };

  // Mappa dei turni per data
  const turniSettimana = useMemo(() => {
    return turni.filter((t) => {
      // Filtro data compresa nei 7 giorni visualizzati
      if (t.data < primoGiornoStr || t.data > ultimoGiornoStr) return false;

      // Regola Strumenti Turni: in Modalità Monitor nasconde i turni il cui Tipo Turno ha visibileInModalitaMonitor === false
      if (isMonitorMode) {
        const regoleMonitor = getRegoleStrumentiPerTurno(t, tipiTurno);
        if (t.visibileInModalitaMonitor === false || !regoleMonitor.visibileInModalitaMonitor) {
          return false;
        }
      }

      // Filtro autorizzazioni sede/destinatari: in Modalità Monitor mostra TUTTI i turni pubblicati senza alcuna esclusione
      if (!isMonitorMode && !isOperatoreCentraleOAdmin && volontarioAttivo) {
        const bachecheTurno = getSezioniBachecaTurno(t);
        const visibilePerSediAutorizzate =
          sediAutorizzate.length > 0 &&
          sediAutorizzate.some((s) => bachecheTurno.some((bid) => bid.toLowerCase() === s.id.toLowerCase()));
        const destinatarioTurno = isVolontarioDestinatarioTurno(t, volontarioAttivo, sedi);
        const giaAssegnatoAlTurno = Boolean(getRuoloAssegnatoAVolontario(t, volontarioAttivo.id, `${volontarioAttivo.nome} ${volontarioAttivo.cognome}`));
        if (!visibilePerSediAutorizzate && !destinatarioTurno && !giaAssegnatoAlTurno) return false;
      }

      // Filtro bacheca di sezione (supporta turni pubblicati su più bacheche di sezione contemporaneamente)
      if (lockedSedeId) {
        const targetId = sedeBloccata?.id || lockedSedeId.trim();
        if (!isTurnoVisibileSuBachecaSezione(t, targetId, sedeBloccata?.nome)) return false;
      } else if (filtroSedeId !== 'tutte') {
        const sedeFiltroObj = sedi.find((s) => s.id === filtroSedeId);
        if (!isTurnoVisibileSuBachecaSezione(t, filtroSedeId, sedeFiltroObj?.nome)) {
          return false;
        }
      }

      // Filtro fascia oraria
      if (filtroFascia !== 'tutte' && !t.fasciaOraria.toLowerCase().includes(filtroFascia.toLowerCase())) {
        return false;
      }

      // Filtro solo miei turni (non attivo in Modalità Monitor)
      if (!isMonitorMode && filtroSoloMieiTurni && volontarioLoggatoNome) {
        const nomeNorm = volontarioLoggatoNome.toLowerCase().trim();
        const autista = t.autista?.nome.toLowerCase() || '';
        const capo = t.caposervizio?.nome.toLowerCase() || '';
        const s2 = t.soccorritore2?.nome.toLowerCase() || '';
        const s3 = t.terzoSoccorritore?.nome.toLowerCase() || '';
        const cent = t.operatoreCentrale?.nome.toLowerCase() || '';
        const trovato = [autista, capo, s2, s3, cent].some((n) => n.includes(nomeNorm));
        if (!trovato) return false;
      }

      // Ricerca libera volontario
      if (ricercaVolontario.trim()) {
        const q = ricercaVolontario.toLowerCase().trim();
        const autista = t.autista?.nome.toLowerCase() || '';
        const capo = t.caposervizio?.nome.toLowerCase() || '';
        const s2 = t.soccorritore2?.nome.toLowerCase() || '';
        const s3 = t.terzoSoccorritore?.nome.toLowerCase() || '';
        const cent = t.operatoreCentrale?.nome.toLowerCase() || '';
        const mezzo = t.mezzoAssegnato?.toLowerCase() || '';
        const sedeN = t.sedeNome?.toLowerCase() || '';
        const match = [autista, capo, s2, s3, cent, mezzo, sedeN].some((n) => n.includes(q));
        if (!match) return false;
      }

      return true;
    });
  }, [turni, primoGiornoStr, ultimoGiornoStr, filtroSedeId, filtroFascia, filtroSoloMieiTurni, volontarioLoggatoNome, ricercaVolontario, isOperatoreCentraleOAdmin, isMonitorMode, volontarioAttivo, sediAutorizzate, tipiTurno, lockedSedeId, sedeBloccata]);

  // Raggruppa i turni per giorno
  const turniPerGiorno = useMemo(() => {
    const map: Record<string, TurnoSedeOperativa[]> = {};
    giorniSettimana.forEach((g) => {
      map[g.dataStr] = [];
    });
    turniSettimana.forEach((t) => {
      if (map[t.data]) {
        map[t.data].push(t);
      }
    });
    // Ordina i turni del giorno per orario di inizio
    Object.keys(map).forEach((k) => {
      map[k].sort((a, b) => a.orarioInizio.localeCompare(b.orarioInizio));
    });
    return map;
  }, [turniSettimana, giorniSettimana]);

  // Statistiche settimana
  const statsSettimana = useMemo(() => {
    const totali = turniSettimana.length;
    const coperti = turniSettimana.filter((t) => t.statoCopertura === 'Coperto').length;
    const parziali = turniSettimana.filter((t) => t.statoCopertura === 'Parziale').length;
    const scoperti = turniSettimana.filter((t) => t.statoCopertura === 'Scoperto').length;
    return { totali, coperti, parziali, scoperti };
  }, [turniSettimana]);

  // Verifica se un turno include il volontario loggato
  const includeVolontarioLoggato = (t: TurnoSedeOperativa): boolean => {
    if (!volontarioLoggatoNome) return false;
    const norm = volontarioLoggatoNome.toLowerCase().trim();
    const nomi = [
      t.autista?.nome,
      t.caposervizio?.nome,
      t.soccorritore2?.nome,
      t.terzoSoccorritore?.nome,
      t.operatoreCentrale?.nome,
      t.centralinista?.nome,
      t.osservatore?.nome
    ].filter(Boolean) as string[];
    const inCrew = nomi.some((n) => n.toLowerCase().includes(norm));
    if (inCrew) return true;
    return (t.richiesteIscrizione || []).some(
      (c) =>
        (volontarioLoggatoId && c.volontarioId === volontarioLoggatoId) ||
        c.volontarioNome.toLowerCase().includes(norm)
    );
  };

  // Funzione di stampa
  const stampaTabellone = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const sedeAttiva = sedi.find((s) => s.id === filtroSedeId);

  // ---------------------------------------------------------------------------
  // AUTO-SCROLL INFINITO VERTICALE CON PAUSE DI 10 SECONDI (IN ALTO E IN BASSO)
  // Se i turni non rientrano tutti nello schermo PC, scorre dolcemente verso il
  // basso fino al fondo -> ferma 10s -> torna in alto -> ferma 10s -> all'infinito.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const el = boardScrollRef.current;
    if (!el) return;

    el.scrollTop = 0;
    const PAUSE_MS = 10000;
    const DOWN_SPEED_PX_PER_SEC = 42;
    const UP_SPEED_PX_PER_SEC = 380;

    type ScrollPhase = 'pause_top' | 'scroll_down' | 'pause_bottom' | 'scroll_up';
    let phase: ScrollPhase = 'pause_top';
    let phaseStartedAt = performance.now();
    let lastTs = performance.now();
    let rafId = 0;

    const markManualInteraction = () => {
      userInteractUntilRef.current = performance.now() + 12000;
    };

    el.addEventListener('wheel', markManualInteraction, { passive: true });
    el.addEventListener('touchstart', markManualInteraction, { passive: true });
    el.addEventListener('pointerdown', markManualInteraction, { passive: true });

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const maxScroll = el.scrollHeight - el.clientHeight;
      if (maxScroll <= 12) {
        phase = 'pause_top';
        phaseStartedAt = now;
        rafId = requestAnimationFrame(tick);
        return;
      }

      // Se l'utente sta interagendo manualmente con rotellina/tocco, attende 12s prima di riprendere
      if (now < userInteractUntilRef.current) {
        phaseStartedAt = now;
        rafId = requestAnimationFrame(tick);
        return;
      }

      if (phase === 'pause_top') {
        if (now - phaseStartedAt >= PAUSE_MS) {
          phase = 'scroll_down';
          phaseStartedAt = now;
        }
      } else if (phase === 'scroll_down') {
        const nextTop = el.scrollTop + DOWN_SPEED_PX_PER_SEC * dtSec;
        if (nextTop >= maxScroll - 1) {
          el.scrollTop = maxScroll;
          phase = 'pause_bottom';
          phaseStartedAt = now;
        } else {
          el.scrollTop = nextTop;
        }
      } else if (phase === 'pause_bottom') {
        if (now - phaseStartedAt >= PAUSE_MS) {
          phase = 'scroll_up';
          phaseStartedAt = now;
        }
      } else if (phase === 'scroll_up') {
        const nextTop = el.scrollTop - UP_SPEED_PX_PER_SEC * dtSec;
        if (nextTop <= 1) {
          el.scrollTop = 0;
          phase = 'pause_top';
          phaseStartedAt = now;
        } else {
          el.scrollTop = nextTop;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      el.removeEventListener('wheel', markManualInteraction);
      el.removeEventListener('touchstart', markManualInteraction);
      el.removeEventListener('pointerdown', markManualInteraction);
    };
  }, [filtroSedeId, dataRiferimentoStr, filtroFascia, isMonitorMode, isStandalone]);

  return (
    <div className={`w-full ${isStandalone ? 'min-h-screen bg-slate-950 text-slate-100 p-1 sm:p-2.5 space-y-2.5' : 'bg-slate-950 text-slate-100 p-2 sm:p-4 rounded-3xl border-2 border-indigo-500/40 shadow-2xl space-y-3'}`}>
      
      {/* ------------------------------------------------------------- */}
      {/* HEADER TABELLONE TURNI: ALLARGATO E PORTATO SUBITO IN ALTO     */}
      {/* ------------------------------------------------------------- */}
      <div className="bg-slate-900/90 p-3 sm:p-4 rounded-2xl border border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="shrink-0 flex items-center justify-center">
            <CroceOroLogo size="md" className="w-12 h-12 sm:w-14 sm:h-14 drop-shadow-md" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-indigo-950 text-indigo-300 border border-indigo-700/50">
                Pianificazione Settimanale Sedi
              </span>
              {isStandalone && (
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-700/50 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                  <span>Accesso Diretto H24</span>
                </span>
              )}
              {lockedSedeId && (
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-rose-950 text-rose-300 border border-rose-700/60 flex items-center gap-1">
                  <Building2 className="w-3 h-3 text-rose-400" />
                  <span>Tabellone Sezione Dedicata</span>
                </span>
              )}
              {volontarioAttivo && !isOperatoreCentraleOAdmin && !lockedSedeId && (
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-950 text-amber-300 border border-amber-600/50 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-amber-400" />
                  <span>{sediAutorizzate.length} Sezion{sediAutorizzate.length === 1 ? 'e' : 'i'} autorizzat{sediAutorizzate.length === 1 ? 'a' : 'e'} da Centrale</span>
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-black text-white uppercase tracking-wide flex items-center gap-2 mt-0.5">
              <span>{sedeBloccata ? `Tabellone Turni — ${sedeBloccata.nome}` : 'Tabellone Turni per Sezione Territoriale'}</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {sedeBloccata
                ? `Visualizzazione equipaggi, autisti, soccorritori e mezzi operativi assegnati per ${sedeBloccata.nome}${sedeBloccata.comune ? ` (${sedeBloccata.comune})` : ''}.`
                : 'Visualizzazione equipaggi, autisti, soccorritori e mezzi operativi assegnati per ciascuna sede della Croce Oro.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap self-end md:self-auto">
          {isMonitorMode ? (
            <div className="flex items-center gap-2 bg-indigo-950/90 px-3.5 py-2 rounded-xl border-2 border-indigo-400/70 shadow-lg shadow-indigo-950/50">
              <Monitor className="w-4 h-4 text-indigo-300 shrink-0" />
              <span className="text-xs sm:text-sm font-black uppercase tracking-wider text-indigo-100">
                MODALITÀ MONITOR
              </span>
            </div>
          ) : (
            <>
              {/* Selettore profilo per visualizzare le sedi autorizzate dalla Centrale */}
              {volontari && volontari.length > 0 && (
                <div className="flex items-center gap-1.5 bg-slate-950 px-2.5 py-1.5 rounded-xl border border-slate-800">
                  <Users className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  <label htmlFor="select-volontario-tabellone" className="text-[10px] font-bold text-slate-400 uppercase hidden sm:inline">
                    Profilo:
                  </label>
                  <select
                    id="select-volontario-tabellone"
                    value={volontarioFiltroId}
                    onChange={(e) => setVolontarioFiltroId(e.target.value)}
                    className="bg-transparent text-xs text-amber-300 font-bold focus:outline-none cursor-pointer max-w-[170px] sm:max-w-[220px] truncate"
                    title="Seleziona il volontario per visualizzare solo ed esclusivamente i tabelloni autorizzati dalla centrale"
                  >
                    <option value="" className="bg-slate-900 text-slate-300">
                      Tutti / Centrale (Tutte le Sedi)
                    </option>
                    {volontari.map((v) => {
                      const haRestrizioni = v.sediTurniAbilitate && v.sediTurniAbilitate.length > 0;
                      return (
                        <option key={v.id} value={v.id} className="bg-slate-900 text-white">
                          {v.nome} {v.cognome} ({v.qualifica}){haRestrizioni ? ` • ${v.sediTurniAbilitate!.length} sedi` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={stampaTabellone}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                title="Stampa il tabellone turni settimanale"
              >
                <Printer className="w-3.5 h-3.5 text-indigo-400" />
                <span className="hidden sm:inline">Stampa Tabellone</span>
              </button>
            </>
          )}

          {isAdmin && onApriTurniRipetuti && (
            <button
              type="button"
              onClick={onApriTurniRipetuti}
              className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-black uppercase flex items-center gap-1.5 shadow-lg active:scale-95 transition-all cursor-pointer"
              title="Programma una serie di turni ripetuti sui giorni della settimana fino a una data"
            >
              <Repeat className="w-4 h-4 text-teal-200" />
              <span>Turni Ripetuti</span>
            </button>
          )}

          {isAdmin && onNuovoTurno && (
            <button
              type="button"
              onClick={() => onNuovoTurno(filtroSedeId !== 'tutte' ? filtroSedeId : undefined)}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black uppercase flex items-center gap-1.5 shadow-lg active:scale-95 transition-all cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Nuovo Turno</span>
            </button>
          )}

          {onChiudi && !isStandalone && (
            <button
              type="button"
              onClick={onChiudi}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
              title="Chiudi tabellone turni"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* BARRA CONTROLLI: SEZIONE (TUTTE VISIBILI), SETTIMANA, FILTRI  */}
      {/* Nascosta sui monitor dedicati di singola sezione; auto-ridotta */}
      {/* a pulsante compatto "ESPANDI" su Monitor Tutte le Sezioni.    */}
      {/* ------------------------------------------------------------- */}
      {!isMonitorSezioneDedicata && (
        isMonitorGenerale && !controlliMonitorEspansi ? (
          <div className="flex items-center justify-start">
            <button
              type="button"
              onClick={handleEspandiControlliMonitor}
              className="group inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/90 hover:bg-indigo-950/90 border border-indigo-500/50 hover:border-indigo-400 text-indigo-100 hover:text-white shadow-lg shadow-indigo-950/40 transition-all cursor-pointer active:scale-95"
              title="Espandi selezione sezioni, settimana e filtri"
            >
              <Maximize2
                className="w-4 h-4 text-cyan-300 group-hover:text-cyan-200 transition-colors shrink-0"
                strokeWidth={2.5}
              />
              <span className="text-xs font-black uppercase tracking-wider">ESPANDI</span>
            </button>
          </div>
        ) : (
      <div
        className="bg-slate-900/70 p-2.5 sm:p-3.5 rounded-2xl border border-slate-800 space-y-2.5"
        onMouseMove={isMonitorGenerale ? () => programmaRiduzioneControlliMonitor(8000) : undefined}
        onClick={isMonitorGenerale ? () => programmaRiduzioneControlliMonitor(8000) : undefined}
        onKeyDown={isMonitorGenerale ? () => programmaRiduzioneControlliMonitor(8000) : undefined}
      >
        
        {/* RIGA 1: SELETTORE SEZIONI TERRITORIALI (A CAPO AUTOMATICO, NESSUNA SEZIONE FUORI SCHERMO) */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-400 uppercase flex items-center gap-1.5 shrink-0">
              <Building2 className="w-4 h-4 text-rose-400" />
              <span>Sezione:</span>
            </label>

            <div className="flex items-center gap-2 flex-wrap justify-end">
              {/* Navigatore Settimana compatto */}
              <div className="flex items-center justify-between sm:justify-end gap-1.5 bg-slate-950 px-2.5 py-1 rounded-xl border border-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={() => navigaSettimana(-1)}
                  className="p-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 transition-colors cursor-pointer"
                  title="Settimana precedente"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <div className="text-center px-1.5">
                  <span className="text-[11px] font-black text-indigo-300 block leading-tight">
                    {giorniSettimana[0].dataObj.toLocaleDateString('it-IT', { day: '2-digit', month: 'short', timeZone: 'Europe/Rome' })} — {giorniSettimana[6].dataObj.toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Europe/Rome' })}
                  </span>
                  <span className="text-[9.5px] text-slate-400 font-mono">
                    {primoGiornoStr} al {ultimoGiornoStr}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => navigaSettimana(1)}
                  className="p-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 transition-colors cursor-pointer"
                  title="Settimana successiva"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={vaiAOggi}
                  className="px-2 py-0.5 rounded-lg bg-indigo-900/70 hover:bg-indigo-800 text-indigo-200 text-[10.5px] font-bold border border-indigo-700/50 cursor-pointer ml-0.5"
                >
                  Oggi
                </button>
              </div>

              {isMonitorGenerale && (
                <button
                  type="button"
                  onClick={handleRiduciControlliMonitor}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 text-[10.5px] font-bold uppercase tracking-wide transition-colors cursor-pointer shrink-0"
                  title="Riduci riquadro controlli"
                >
                  <Minimize2 className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                  <span>Riduci</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 w-full">
            {lockedSedeId ? (
              <div className="px-3 py-1 rounded-xl text-[11px] font-black bg-rose-600 text-white shadow-md shadow-rose-900/40 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span>{sedeBloccata ? sedeBloccata.nome : `Sezione (${lockedSedeId})`}</span>
                {sedeBloccata && sedeBloccata.mezziAssegnati.length > 0 && (
                  <span className="text-[9.5px] px-1.5 py-0.2 rounded-full bg-slate-950/60 font-mono text-amber-300 shrink-0">
                    🚑 {sedeBloccata.mezziAssegnati.length}
                  </span>
                )}
              </div>
            ) : (
              <>
                {sediAutorizzate.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setFiltroSedeId('tutte')}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                      filtroSedeId === 'tutte'
                        ? 'bg-rose-600 text-white shadow-md shadow-rose-900/40'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
                    }`}
                  >
                    {isMonitorMode ? `Tutte le Sezioni (${sediAutorizzate.length})` : `Tutte le Sedi Autorizzate (${sediAutorizzate.length})`}
                  </button>
                )}
                {sediAutorizzate.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setFiltroSedeId(s.id)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      filtroSedeId === s.id
                        ? 'bg-rose-600 text-white shadow-md shadow-rose-900/40'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
                    }`}
                  >
                    <span>{s.nome}</span>
                    {s.mezziAssegnati.length > 0 && (
                      <span className="text-[9.5px] px-1.5 py-0.2 rounded-full bg-slate-950/60 font-mono text-amber-300 shrink-0">
                        🚑 {s.mezziAssegnati.length}
                      </span>
                    )}
                  </button>
                ))}
              </>
            )}
          </div>
        </div>

        {/* RIGA 2: FILTRI RAPIDI & STATISTICHE COPERTURA */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2 border-t border-slate-800/80 text-xs">
          
          <div className="flex flex-wrap items-center gap-2">
            {/* Ricerca per nominativo o mezzo */}
            <div className="relative min-w-[180px]">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={ricercaVolontario}
                onChange={(e) => setRicercaVolontario(e.target.value)}
                placeholder="Cerca volontario o mezzo..."
                className="w-full pl-8 pr-2 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none"
              />
              {ricercaVolontario && (
                <button
                  type="button"
                  onClick={() => setRicercaVolontario('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Filtro per fascia oraria */}
            <select
              value={filtroFascia}
              onChange={(e) => setFiltroFascia(e.target.value)}
              className="p-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 text-xs font-semibold"
            >
              <option value="tutte">Tutte le Fasce Orarie</option>
              <option value="mattina">Solo Mattina (08:00 - 14:00)</option>
              <option value="pomeriggio">Solo Pomeriggio (14:00 - 20:00)</option>
              <option value="notte">Solo Notte (20:00 - 08:00)</option>
              <option value="reperibilit">Reperibilità H24</option>
            </select>

            {/* Toggle "I Miei Turni" se volontario loggato (nascosto in Modalità Monitor) */}
            {!isMonitorMode && volontarioLoggatoNome && (
              <button
                type="button"
                onClick={() => setFiltroSoloMieiTurni(!filtroSoloMieiTurni)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                  filtroSoloMieiTurni
                    ? 'bg-amber-500 text-slate-950 font-black shadow-md shadow-amber-500/20'
                    : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
                }`}
              >
                <span>⭐ Solo i Miei Turni ({volontarioLoggatoNome.split(' ')[0]})</span>
              </button>
            )}
          </div>

          {/* Badge indicatori copertura settimana */}
          <div className="flex items-center gap-1.5 self-end sm:self-auto text-[11px] font-mono">
            <span className="px-2 py-0.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-300">
              Totale Turni: <strong>{statsSettimana.totali}</strong>
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-emerald-950 text-emerald-300 border border-emerald-800">
              🟢 {statsSettimana.coperti}
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-amber-950 text-amber-300 border border-amber-800">
              🟡 {statsSettimana.parziali}
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-red-950 text-red-300 border border-red-800">
              🔴 {statsSettimana.scoperti}
            </span>
          </div>
        </div>

      </div>
        )
      )}

      {/* ------------------------------------------------------------- */}
      {/* BANNER AGGIORNAMENTO AUTOMATICO OGNI MINUTO (SENZA INTERFERENZE) */}
      {/* ------------------------------------------------------------- */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-900/90 to-slate-900 px-4 py-2 rounded-2xl border border-slate-800 flex items-center justify-between gap-3 text-xs flex-wrap shadow-md">
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
          </span>
          <div className="flex items-center gap-2">
            <span className="text-white font-bold">
              Aggiornamento e pulizia cache automatici ogni 60s
            </span>
            <span className="hidden sm:inline px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-700/50 text-[10px] font-black uppercase">
              Attivo H24
            </span>
          </div>
          <span className="text-slate-500 hidden md:inline">•</span>
          <span className="text-emerald-400 font-mono text-[11px] bg-slate-950 px-2.5 py-0.5 rounded-lg border border-slate-800">
            Prossimo sync tra <strong>{secondiAlProssimoRefresh}s</strong>
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono">
          <span>Ultimo aggiornamento: <strong className="text-slate-200">{ultimoAggiornamento}</strong></span>
          <button
            type="button"
            onClick={() => {
              setSecondiAlProssimoRefresh(60);
              pulisciCacheESincronizza();
            }}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-indigo-300 hover:text-white border border-slate-700 font-bold flex items-center gap-1 transition-all active:scale-95 cursor-pointer"
            title="Forza aggiornamento immediato dati e pulizia cache"
          >
            <RefreshCw className="w-3 h-3 text-indigo-400" />
            <span>Sincronizza ora</span>
          </button>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* GRIGLIA DEI 7 GIORNI CON AUTO-SCROLL VERTICALE INFINITO (10s) */}
      {/* ------------------------------------------------------------- */}
      <div
        ref={boardScrollRef}
        className={`w-full overflow-x-auto overflow-y-auto pb-4 pr-0.5 scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-slate-900 ${
          isStandalone || isMonitorMode
            ? 'max-h-[calc(100vh-250px)] min-h-[360px]'
            : 'max-h-[68vh] min-h-[320px]'
        }`}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-7 gap-2 w-full items-start">
          {giorniSettimana.map((giorno) => {
            const turniDelGiorno = turniPerGiorno[giorno.dataStr] || [];

          return (
            <div
              key={giorno.dataStr}
              className={`rounded-2xl border flex flex-col transition-all overflow-hidden min-w-0 ${
                giorno.isOggi
                  ? 'bg-slate-900 border-indigo-400 shadow-lg shadow-indigo-950/40 ring-1 ring-indigo-500/50'
                  : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
              }`}
            >
              {/* Intestazione Colonna Giorno (sticky in cima durante lo scroll automatico) */}
              <div
                className={`p-2 text-center border-b sticky top-0 z-10 ${
                  giorno.isOggi
                    ? 'bg-gradient-to-r from-indigo-950 to-blue-950 border-indigo-500/40'
                    : 'bg-slate-950 border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-[10.5px] font-black uppercase tracking-wider ${giorno.isOggi ? 'text-amber-300' : 'text-slate-400'}`}>
                    {giorno.giornoNome}
                  </span>
                  {giorno.isOggi && (
                    <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black uppercase">
                      Oggi
                    </span>
                  )}
                </div>
                <div className="text-sm font-black text-white mt-0.5">
                  {giorno.dataObj.getUTCDate()} {giorno.dataObj.toLocaleDateString('it-IT', { month: 'short', timeZone: 'Europe/Rome' })}
                </div>
                <span className="text-[10px] text-slate-400 font-mono block">
                  {turniDelGiorno.length} {turniDelGiorno.length === 1 ? 'Turno' : 'Turni'}
                </span>
              </div>

              {/* Elenco Turni del Giorno (espansi per intero, scrollati fluidamente dal contenitore principale) */}
              <div className="p-1.5 flex-1 space-y-2">
                {turniDelGiorno.length === 0 ? (
                  <div className="p-4 text-center text-slate-600 text-xs italic space-y-1">
                    <span>Nessun turno programmato</span>
                    {isAdmin && onNuovoTurno && (
                      <button
                        type="button"
                        onClick={() => onNuovoTurno(filtroSedeId !== 'tutte' ? filtroSedeId : undefined, giorno.dataStr)}
                        className="block w-full text-[10px] text-indigo-400 hover:text-indigo-300 font-bold underline mt-1 cursor-pointer"
                      >
                        + Aggiungi turno
                      </button>
                    )}
                  </div>
                ) : (
                  turniDelGiorno.map((turno) => {
                    const isMioTurno = includeVolontarioLoggato(turno);
                    const isCoperto = turno.statoCopertura === 'Coperto';
                    const isParziale = turno.statoCopertura === 'Parziale';

                    return (
                      <div
                        key={turno.id}
                        onClick={() => {
                          if (isAdmin && onModificaTurno) {
                            onModificaTurno(turno);
                          }
                        }}
                        className={`p-2.5 rounded-xl border text-xs space-y-2 transition-all ${
                          isMioTurno
                            ? 'bg-amber-950/40 border-amber-500/80 shadow-md shadow-amber-950/50 ring-1 ring-amber-400'
                            : isCoperto
                            ? 'bg-slate-950/80 border-slate-700 hover:border-slate-600'
                            : isParziale
                            ? 'bg-amber-950/20 border-amber-700/60 hover:border-amber-600'
                            : 'bg-red-950/20 border-red-700/60 hover:border-red-600'
                        } ${isAdmin ? 'cursor-pointer hover:scale-[1.01]' : ''}`}
                      >
                        {/* Sezione e Orario */}
                        <div className="flex items-start justify-between gap-1 border-b border-slate-800 pb-1.5 min-w-0">
                          <div className="min-w-0 flex-1">
                            <span className="font-black text-white text-[10.5px] block truncate" title={turno.sedeNome}>
                              🏢 {turno.sedeNome.replace('Sede Operativa ', '').replace('Sezione Territoriale ', '')}
                            </span>
                            {turno.nomeTurno && (
                              <div className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-indigo-900/60 border border-indigo-500/40 text-[9px] font-bold text-indigo-200 truncate max-w-full" title={turno.nomeTurno}>
                                🏷️ {turno.nomeTurno}
                              </div>
                            )}
                            {turno.tipoTurnoNome && (
                              <div className="text-[9px] text-sky-300/90 font-semibold truncate mt-0.5" title={turno.tipoTurnoNome}>
                                {turno.tipoTurnoNome}
                              </div>
                            )}
                            <div className="flex items-center gap-1 text-[10px] text-indigo-300 font-mono mt-0.5">
                              <Clock className="w-3 h-3 text-indigo-400 shrink-0" />
                              <span className="truncate">{turno.orarioInizio} - {turno.orarioFine}</span>
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <span
                              className={`px-1.5 py-0.5 rounded-md text-[8.5px] font-black uppercase border shrink-0 ${
                                isCoperto
                                  ? 'bg-emerald-950 text-emerald-300 border-emerald-700/50'
                                  : isParziale
                                  ? 'bg-amber-950 text-amber-300 border-amber-700/50'
                                  : 'bg-red-950 text-red-300 border-red-700/50'
                              }`}
                            >
                              {turno.statoCopertura}
                            </span>
                            {!isMonitorMode && isMioTurno && (
                              <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[8.5px] font-black uppercase shrink-0">
                                Tuo Turno
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Mezzo Assegnato */}
                        {turno.mezzoAssegnato && (
                          <div className="flex items-center justify-between text-[10px] bg-slate-900/90 px-2 py-1 rounded-lg border border-slate-800 font-mono">
                            <span className="text-slate-400 flex items-center gap-1">
                              <Car className="w-3 h-3 text-amber-400" /> Mezzo:
                            </span>
                            <strong className="text-amber-300">{turno.mezzoAssegnato}</strong>
                          </div>
                        )}
                        {turno.checklistObbligatoria === false && (
                          <div className="text-[9.5px] font-bold text-amber-200 bg-amber-950/60 border border-amber-500/40 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                            <span>✓ Checklist non obbligatoria</span>
                          </div>
                        )}
                        {(() => {
                          const labelGps = getLabelLuoghiTimbraturaTurno(turno);
                          const destCount = getSezioniVolontariDestinatarieTurno(turno).length;
                          const bachCount = getSezioniBachecaTurno(turno).length;
                          if (!labelGps && destCount <= 1 && bachCount <= 1) return null;
                          return (
                            <div className="flex flex-wrap gap-1">
                              {labelGps && (
                                <span
                                  className="text-[9.5px] font-bold text-teal-200 bg-teal-950/70 border border-teal-500/40 px-1.5 py-0.5 rounded-md inline-flex items-center gap-1"
                                  title={`Timbratura GPS del turno: ${labelGps}`}
                                >
                                  <span>📍 {labelGps}</span>
                                </span>
                              )}
                              {destCount > 1 && (
                                <span className="text-[9px] font-bold text-cyan-200 bg-cyan-950/70 border border-cyan-500/40 px-1.5 py-0.5 rounded-md">
                                  👥 {destCount} sezioni
                                </span>
                              )}
                              {bachCount > 1 && (
                                <span className="text-[9px] font-bold text-indigo-200 bg-indigo-950/70 border border-indigo-500/40 px-1.5 py-0.5 rounded-md">
                                  📋 {bachCount} bacheche
                                </span>
                              )}
                            </div>
                          );
                        })()}

                        {/* Equipaggio del Turno */}
                        {(() => {
                          const regoleTurnoCard = getRegoleStrumentiPerTurno(turno, tipiTurno);
                          const nascondiDipendenti = Boolean(
                            !isMonitorMode && !isOperatoreCentraleOAdmin && regoleTurnoCard.nascondiDipendentiAiVolontari
                          );
                          const isSlotDipendenteNascosto = (slot?: { id?: string; nome?: string }) => {
                            if (!nascondiDipendenti || !slot) return false;
                            const vol = volontari.find(
                              (v) =>
                                (slot.id && v.id === slot.id) ||
                                (slot.nome && `${v.nome} ${v.cognome}`.trim().toLowerCase() === slot.nome.trim().toLowerCase())
                            );
                            return Boolean(vol && isVolontarioDipendente(vol));
                          };
                          const visibleSlot = (slot?: { id?: string; nome?: string }) =>
                            slot && !isSlotDipendenteNascosto(slot) ? slot : undefined;

                          const autistaVis = visibleSlot(turno.autista);
                          const socc2Vis = visibleSlot(turno.soccorritore2);
                          const terzoVis = visibleSlot(turno.terzoSoccorritore);
                          const operatoreVis = visibleSlot(turno.operatoreCentrale);
                          const centralinistaVis = visibleSlot(turno.centralinista);
                          const osservatoreVis = visibleSlot(turno.osservatore);

                          const capoTurnoRaw = getCapoServizioTurno(turno);
                          const capoTurno = visibleSlot(capoTurnoRaw);
                          const isCs = (slot?: { id?: string; nome?: string }) =>
                            Boolean(
                              slot &&
                                capoTurno &&
                                ((slot.id && capoTurno.id && slot.id === capoTurno.id) ||
                                  (slot.nome && capoTurno.nome && slot.nome.trim().toLowerCase() === capoTurno.nome.trim().toLowerCase()))
                            );
                          const renderCsTag = (slot?: { id?: string; nome?: string }) =>
                            isCs(slot) ? (
                              <span
                                className="ml-1 inline-flex items-center px-1 py-0.2 rounded bg-amber-400/20 border border-amber-400/60 text-amber-300 text-[8.5px] font-black uppercase tracking-tight"
                                title="Capo Servizio (firma sui fogli di servizio)"
                              >
                                ⭐ CS
                              </span>
                            ) : null;

                          return (
                            <div className="space-y-1 text-[10.5px]">
                              {turno.orarioModificatoAvviso && (
                                <div className="px-1.5 py-1 rounded bg-amber-950/70 border border-amber-500/40 text-[9px] text-amber-200 leading-snug">
                                  {typeof turno.orarioModificatoAvviso === 'string'
                                    ? `⏰ ${turno.orarioModificatoAvviso}`
                                    : `⏰ Orario modificato (${turno.orarioModificatoAvviso.vecchioOrario} → ${turno.orarioModificatoAvviso.nuovoOrario}): riconferma disponibilità.`}
                                </div>
                              )}
                              {/* Badge Capo Servizio del Turno */}
                              {capoTurno && (
                                <div className="flex items-center justify-between gap-1 px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-[9.5px]">
                                  <span className="text-amber-300 font-black uppercase shrink-0">⭐ Capo Servizio:</span>
                                  <span className="text-amber-200 font-bold truncate max-w-[140px] text-right" title={capoTurno.nome}>
                                    {capoTurno.nome}
                                  </span>
                                </div>
                              )}

                              {/* Autista */}
                              <div className="flex items-center justify-between gap-1 min-w-0">
                                <span className="text-slate-400 text-[9.5px] truncate min-w-0" title={getLabelRuoloEquipaggioLive('autista', catalogoMansioni).nome}>
                                  {getLabelRuoloEquipaggioLive('autista', catalogoMansioni).nome}:
                                </span>
                                {autistaVis ? (
                                  <span className={`font-bold truncate text-right inline-flex items-center justify-end gap-1 shrink-0 max-w-[58%] ${(autistaVis.nome || '').toLowerCase().includes(volontarioLoggatoNome?.toLowerCase() || '---') ? 'text-amber-400 font-black' : 'text-slate-100'}`} title={autistaVis.nome}>
                                    <IconaEmoji icona={getLabelRuoloEquipaggioLive('autista', catalogoMansioni).emoji} fallback="🚑" size="xs" />
                                    <span className="truncate">{autistaVis.nome}</span>
                                    {renderCsTag(autistaVis)}
                                  </span>
                                ) : turno.autista && isSlotDipendenteNascosto(turno.autista) ? (
                                  <span className="text-slate-500 italic text-[9px] shrink-0">Coperto</span>
                                ) : (
                                  <span className="text-red-400 font-bold italic text-[9.5px] shrink-0 whitespace-nowrap">Da Assegnare</span>
                                )}
                              </div>

                              {/* 2° Soccorritore */}
                              {socc2Vis && (
                                <div className="flex items-center justify-between gap-1 min-w-0">
                                  <span className="text-slate-400 text-[9.5px] truncate min-w-0" title={getLabelRuoloEquipaggioLive('soccorritore2', catalogoMansioni).nome}>
                                    {getLabelRuoloEquipaggioLive('soccorritore2', catalogoMansioni).nome}:
                                  </span>
                                  <span className={`truncate text-right inline-flex items-center justify-end gap-1 shrink-0 max-w-[58%] ${(socc2Vis.nome || '').toLowerCase().includes(volontarioLoggatoNome?.toLowerCase() || '---') ? 'text-amber-400 font-black' : 'text-slate-200'}`} title={socc2Vis.nome}>
                                    <IconaEmoji icona={getLabelRuoloEquipaggioLive('soccorritore2', catalogoMansioni).emoji} fallback="🧑‍⚕️" size="xs" />
                                    <span className="truncate">{socc2Vis.nome}</span>
                                    {renderCsTag(socc2Vis)}
                                  </span>
                                </div>
                              )}

                              {/* 3° Soccorritore */}
                              {terzoVis && (
                                <div className="flex items-center justify-between gap-1 min-w-0">
                                  <span className="text-slate-400 text-[9.5px] truncate min-w-0" title={getLabelRuoloEquipaggioLive('terzoSoccorritore', catalogoMansioni).nome}>
                                    {getLabelRuoloEquipaggioLive('terzoSoccorritore', catalogoMansioni).nome}:
                                  </span>
                                  <span className={`truncate text-right inline-flex items-center justify-end gap-1 shrink-0 max-w-[58%] ${(terzoVis.nome || '').toLowerCase().includes(volontarioLoggatoNome?.toLowerCase() || '---') ? 'text-amber-400 font-black' : 'text-slate-200'}`} title={terzoVis.nome}>
                                    <IconaEmoji icona={getLabelRuoloEquipaggioLive('terzoSoccorritore', catalogoMansioni).emoji} fallback="🧑‍⚕️" size="xs" />
                                    <span className="truncate">{terzoVis.nome}</span>
                                    {renderCsTag(terzoVis)}
                                  </span>
                                </div>
                              )}

                              {/* Operatore Centrale */}
                              {operatoreVis && (
                                <div className="flex items-center justify-between gap-1 pt-0.5 border-t border-slate-800/80 min-w-0">
                                  <span className="text-slate-400 text-[9.5px] truncate min-w-0" title={getLabelRuoloEquipaggioLive('operatoreCentrale', catalogoMansioni).nome}>
                                    {getLabelRuoloEquipaggioLive('operatoreCentrale', catalogoMansioni).nome}:
                                  </span>
                                  <span className="text-slate-300 text-[9.5px] truncate text-right inline-flex items-center justify-end gap-1 shrink-0 max-w-[58%]" title={operatoreVis.nome}>
                                    <IconaEmoji icona={getLabelRuoloEquipaggioLive('operatoreCentrale', catalogoMansioni).emoji} fallback="🎧" size="xs" />
                                    <span className="truncate">{operatoreVis.nome}</span>
                                    {renderCsTag(operatoreVis)}
                                  </span>
                                </div>
                              )}

                              {/* Centralinista */}
                              {centralinistaVis ? (
                                <div className="flex items-center justify-between gap-1 pt-0.5 border-t border-slate-800/80 min-w-0">
                                  <span className="text-slate-400 text-[9.5px] truncate min-w-0" title={getLabelRuoloEquipaggioLive('centralinista', catalogoMansioni).nome}>
                                    {getLabelRuoloEquipaggioLive('centralinista', catalogoMansioni).nome}:
                                  </span>
                                  <span className={`font-bold truncate text-right inline-flex items-center justify-end gap-1 shrink-0 max-w-[58%] ${(centralinistaVis.nome || '').toLowerCase().includes(volontarioLoggatoNome?.toLowerCase() || '---') ? 'text-amber-400 font-black' : 'text-slate-200'}`} title={centralinistaVis.nome}>
                                    <IconaEmoji icona={getLabelRuoloEquipaggioLive('centralinista', catalogoMansioni).emoji} fallback="📞" size="xs" />
                                    <span className="truncate">{centralinistaVis.nome}</span>
                                    {renderCsTag(centralinistaVis)}
                                  </span>
                                </div>
                              ) : !(turno.centralinista && isSlotDipendenteNascosto(turno.centralinista)) ? (
                                <div className="flex items-center justify-between gap-1 text-[9.5px] text-slate-500 pt-0.5 border-t border-slate-800/40 min-w-0">
                                  <span className="text-slate-400 truncate min-w-0" title={getLabelRuoloEquipaggioLive('centralinista', catalogoMansioni).nome}>
                                    {getLabelRuoloEquipaggioLive('centralinista', catalogoMansioni).nome}:
                                  </span>
                                  <span className="italic text-slate-500 text-[9px] shrink-0 whitespace-nowrap">Disponibile</span>
                                </div>
                              ) : null}

                              {/* Osservatore */}
                              {osservatoreVis ? (
                                <div className="flex items-center justify-between gap-1 min-w-0">
                                  <span className="text-slate-400 text-[9.5px] truncate min-w-0" title={getLabelRuoloEquipaggioLive('osservatore', catalogoMansioni).nome}>
                                    {getLabelRuoloEquipaggioLive('osservatore', catalogoMansioni).nome}:
                                  </span>
                                  <span className={`font-bold truncate text-right inline-flex items-center justify-end gap-1 shrink-0 max-w-[58%] ${(osservatoreVis.nome || '').toLowerCase().includes(volontarioLoggatoNome?.toLowerCase() || '---') ? 'text-amber-400 font-black' : 'text-slate-200'}`} title={osservatoreVis.nome}>
                                    <IconaEmoji icona={getLabelRuoloEquipaggioLive('osservatore', catalogoMansioni).emoji} fallback="👁️" size="xs" />
                                    <span className="truncate">{osservatoreVis.nome}</span>
                                    {renderCsTag(osservatoreVis)}
                                  </span>
                                </div>
                              ) : !(turno.osservatore && isSlotDipendenteNascosto(turno.osservatore)) ? (
                                <div className="flex items-center justify-between gap-1 text-[9.5px] text-slate-500 min-w-0">
                                  <span className="text-slate-400 truncate min-w-0" title={getLabelRuoloEquipaggioLive('osservatore', catalogoMansioni).nome}>
                                    {getLabelRuoloEquipaggioLive('osservatore', catalogoMansioni).nome}:
                                  </span>
                                  <span className="italic text-slate-500 text-[9px] shrink-0 whitespace-nowrap">Disponibile</span>
                                </div>
                              ) : null}
                            </div>
                          );
                        })()}

                        {turno.note && (
                          <div className="text-[9.5px] text-slate-400 italic bg-slate-900/50 p-1 rounded border border-slate-800/60 truncate" title={turno.note}>
                            💬 {turno.note}
                          </div>
                        )}

                        {/* SEZIONE CANDIDATURE & PULSANTE COMPATTATO (COMPLETAMENTE RIMOSSA IN MODALITÀ MONITOR) */}
                        {!isMonitorMode && (() => {
                          const richiesteInAttesa = (turno.richiesteIscrizione || []).filter((r) => r.stato === 'In Attesa');
                          const miaCandidatura = (turno.richiesteIscrizione || []).find(
                            (r) =>
                              (volontarioLoggatoId && r.volontarioId === volontarioLoggatoId) ||
                              (volontarioLoggatoNome && r.volontarioNome.toLowerCase().includes(volontarioLoggatoNome.toLowerCase().trim()))
                          );

                          return (
                            <div className="space-y-1.5 pt-1.5 border-t border-slate-800/80">
                              {/* Candidatura personale del volontario */}
                              {miaCandidatura && (
                                <div className={`p-1.5 rounded-lg border text-[10px] flex items-center justify-between gap-1 ${
                                  miaCandidatura.stato === 'Approvato'
                                    ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-300'
                                    : miaCandidatura.stato === 'In Attesa'
                                    ? 'bg-amber-950/80 border-amber-500/70 text-amber-200'
                                    : 'bg-red-950/70 border-red-500/60 text-red-300'
                                }`}>
                                  <div className="flex items-center gap-1 min-w-0">
                                    {miaCandidatura.stato === 'Approvato' ? (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                    ) : miaCandidatura.stato === 'In Attesa' ? (
                                      <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0 animate-spin" />
                                    ) : (
                                      <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                                    )}
                                    <span className="truncate">
                                      Tua cand.: <strong>{getEtichettaRuolo(miaCandidatura.ruoloRichiesto)}</strong>
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <span className="px-1.5 py-0.2 rounded font-black text-[9px] uppercase bg-slate-950/70">
                                      {miaCandidatura.stato === 'In Attesa' ? '⏳ In Attesa' : miaCandidatura.stato}
                                    </span>
                                    {miaCandidatura.stato === 'In Attesa' && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleRitiraCandidatura(turno.id, miaCandidatura.id);
                                        }}
                                        className="px-1.5 py-0.2 rounded bg-slate-900 hover:bg-red-950 text-slate-300 hover:text-red-300 border border-slate-700 hover:border-red-700 font-bold text-[8.5px] uppercase cursor-pointer"
                                        title="Ritira questa candidatura in attesa"
                                      >
                                        Ritira
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}

                              {/* Box Candidature in Attesa con approvazione da operatore di centrale o admin */}
                              {richiesteInAttesa.length > 0 && (
                                <div className="p-2 rounded-xl bg-amber-950/40 border border-amber-500/40 space-y-1.5">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[9.5px] font-black uppercase text-amber-300 flex items-center gap-1">
                                      <Clock className="w-3 h-3 text-amber-400" />
                                      <span>Richieste in Attesa ({richiesteInAttesa.length}):</span>
                                    </span>
                                  </div>

                                  {richiesteInAttesa.map((req) => (
                                    <div key={req.id} className="p-1.5 rounded-lg bg-slate-900/95 border border-slate-700/80 text-[10px] space-y-1">
                                      <div className="flex items-start justify-between gap-1">
                                        <div className="min-w-0">
                                          <strong className="text-white block truncate">{req.volontarioNome}</strong>
                                          <span className="text-amber-400 font-bold block text-[9.5px]">
                                            {getEtichettaRuolo(req.ruoloRichiesto)}
                                          </span>
                                          <span className="text-slate-400 text-[8.5px] font-mono">{req.dataRichiesta}</span>
                                        </div>
                                      </div>

                                      {/* Azioni di Approvazione riservate a Operatore di Centrale / Admin */}
                                      {isOperatoreCentraleOAdmin && (
                                        <div className="flex items-center justify-end gap-1 pt-1 border-t border-slate-800">
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleApprovaCandidatura(turno.id, req.id);
                                            }}
                                            className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[9px] uppercase flex items-center gap-1 shadow-sm active:scale-95 cursor-pointer"
                                            title="Approva la candidatura e inserisci il volontario nel turno"
                                          >
                                            <Check className="w-3 h-3 text-emerald-200" />
                                            <span>Approva</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleRifiutaCandidatura(turno.id, req.id);
                                            }}
                                            className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-red-950 text-slate-300 hover:text-red-300 border border-slate-700 hover:border-red-700 font-bold text-[9px] uppercase active:scale-95 cursor-pointer"
                                            title="Rifiuta candidatura"
                                          >
                                            <X className="w-3 h-3" />
                                            <span>Rifiuta</span>
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Pulsanti Self-Service Volontario (Togliti dal turno & Cedi/Scambia con Collega) */}
                              {(() => {
                                const regoleCard = getRegoleStrumentiPerTurno(turno, tipiTurno);
                                const mioRuolo = getRuoloAssegnatoAVolontario(
                                  turno,
                                  volontarioAttivo?.id || volontarioLoggatoId,
                                  volontarioAttivo ? `${volontarioAttivo.nome} ${volontarioAttivo.cognome}` : volontarioLoggatoNome
                                );
                                if (!mioRuolo) return null;
                                const mostraAutoCanc = regoleCard.consentiAutoCancellazioneVolontario;
                                const mostraScambio = regoleCard.consentiPropostaCessioneOScambio;
                                if (!mostraAutoCanc && !mostraScambio) return null;
                                return (
                                  <div className="flex flex-wrap gap-1 pt-0.5">
                                    {mostraAutoCanc && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleAutoCancellazioneTurno(turno);
                                        }}
                                        className="flex-1 py-1 px-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 text-rose-200 border border-rose-500/40 font-bold text-[9px] flex items-center justify-center gap-1 cursor-pointer"
                                        title={`Togliti autonomamente (preavviso minimo: ${regoleCard.orePreavvisoCancellazione} ore)`}
                                      >
                                        <UserMinus className="w-3 h-3 shrink-0" />
                                        <span className="truncate">Togliti</span>
                                      </button>
                                    )}
                                    {mostraScambio && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setModalScambioTurno({ turno, ruoloProponente: mioRuolo });
                                          setScambioModalita('cessione');
                                          setScambioDestinatarioId('');
                                          setScambioTurnoDestId('');
                                          setScambioNote('');
                                        }}
                                        className="flex-1 py-1 px-1.5 rounded-lg bg-violet-950/70 hover:bg-violet-900 text-violet-200 border border-violet-500/40 font-bold text-[9px] flex items-center justify-center gap-1 cursor-pointer"
                                        title="Proponi questo turno a un collega (cessione o scambio)"
                                      >
                                        <ArrowLeftRight className="w-3 h-3 shrink-0" />
                                        <span className="truncate">Cedi/Scambia</span>
                                      </button>
                                    )}
                                  </div>
                                );
                              })()}

                              {/* Pulsante compatto e proporzionato per candidarsi al turno */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  apriModaleCandidatura(turno);
                                }}
                                className="w-full py-1 px-2 rounded-lg bg-gradient-to-r from-teal-700 to-indigo-700 hover:from-teal-600 hover:to-indigo-600 text-white font-bold text-[9.5px] leading-tight flex items-center justify-center gap-1 shadow-sm active:scale-95 transition-all cursor-pointer border border-teal-400/35 whitespace-nowrap truncate"
                                title="Segnati a questo turno"
                              >
                                <UserPlus className="w-3 h-3 text-teal-200 shrink-0" />
                                <span className="truncate">Segnati al turno</span>
                              </button>
                            </div>
                          );
                        })()}

                        {isAdmin && (
                          <div className="flex items-center justify-end gap-1 pt-1.5 border-t border-slate-800/80">
                            {onDuplicaTurno && (
                              <button
                                type="button"
                                onClick={() => onDuplicaTurno(turno)}
                                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 hover:text-amber-200 font-bold text-[9.5px] flex items-center gap-1 transition-all cursor-pointer border border-amber-500/30"
                                title="Duplica questo turno (con o senza disponibilità volontari)"
                              >
                                <Copy className="w-3 h-3 text-amber-400" />
                                <span>Duplica</span>
                              </button>
                            )}
                            {onModificaTurno && (
                              <button
                                type="button"
                                onClick={() => onModificaTurno(turno)}
                                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-teal-300 hover:text-teal-200 font-bold text-[9.5px] flex items-center gap-1 transition-all cursor-pointer border border-teal-500/30"
                                title="Modifica orari o volontari"
                              >
                                <Clock className="w-3 h-3 text-teal-400" />
                                <span>Modifica</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
        </div>
      </div>

      {/* Avviso Notifica Feedback (Portal su document.body) */}
      {typeof document !== 'undefined' && avvisoFeedback && createPortal(
        <div className="fixed bottom-4 right-4 z-[9996] px-4 py-3 rounded-2xl bg-teal-950 border-2 border-teal-400 text-teal-100 font-bold text-xs shadow-2xl flex items-center gap-2 animate-in slide-in-from-bottom">
          <CheckCircle2 className="w-5 h-5 text-teal-400 shrink-0" />
          <span>{avvisoFeedback}</span>
        </div>,
        document.body
      )}

      {/* Footer Riepilogo e Informazioni Operative */}
      <div className="bg-slate-900/60 p-3 rounded-2xl border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <CroceOroLogo size="sm" className="w-5 h-5 shrink-0" />
          <span>
            Croce Oro Massa Carrara OdV • Tabellone Ufficiale Turni Operativi H24
          </span>
        </div>

        <div className="flex items-center gap-3 text-[11px]">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500" /> Equipaggio Completo
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-amber-500" /> Parziale
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-red-500" /> Scoperto
          </span>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* MODALE CANDIDATURA / ISCRIZIONE VOLONTARIO AL TURNO (PORTAL) */}
      {/* ------------------------------------------------------------- */}
      {typeof document !== 'undefined' && modaleCandidaturaAperta && turnoPerCandidatura && createPortal(
        <div
          className="fixed inset-0 z-[9995] bg-slate-950/85 backdrop-blur-md flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setModaleCandidaturaAperta(false);
              setCandErrore(null);
            }
          }}
        >
          <div className="bg-slate-900 border-2 border-teal-500/60 rounded-3xl max-w-lg w-full p-5 shadow-2xl text-slate-200 space-y-4 my-auto">
            {/* Header Modale */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-teal-500/20 text-teal-300 flex items-center justify-center border border-teal-500/40">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white uppercase tracking-wide">
                    Candidati per questo Turno
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Scegli il tuo ruolo • Richiede approvazione da Operatore di Centrale
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModaleCandidaturaAperta(false);
                  setCandErrore(null);
                }}
                className="p-1.5 rounded-xl hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Riepilogo Turno Selezionato */}
            <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 text-xs space-y-1 font-mono">
              <div className="flex items-center justify-between text-slate-300">
                <span className="text-slate-400">Sede:</span>
                <strong className="text-white">{turnoPerCandidatura.sedeNome}</strong>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span className="text-slate-400">Data e Orario:</span>
                <strong className="text-indigo-300">{turnoPerCandidatura.data} ({turnoPerCandidatura.orarioInizio} - {turnoPerCandidatura.orarioFine})</strong>
              </div>
              {turnoPerCandidatura.mezzoAssegnato && (
                <div className="flex items-center justify-between text-slate-300">
                  <span className="text-slate-400">Mezzo Assegnato:</span>
                  <strong className="text-amber-300">🚑 {turnoPerCandidatura.mezzoAssegnato}</strong>
                </div>
              )}
            </div>

            <form onSubmit={handleInviaCandidatura} className="space-y-3.5 text-xs">
              {/* Selezione Volontario */}
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  Nominativo Volontario:
                </label>
                {volontariCandidabili.length > 0 ? (
                  <select
                    value={candVolontarioId}
                    onChange={(e) => {
                      const selId = e.target.value;
                      setCandVolontarioId(selId);
                      setCandErrore(null);
                      const trovato = volontariCandidabili.find((v) => v.id === selId) || null;
                      if (trovato) {
                        setCandVolontarioNome(`${trovato.nome} ${trovato.cognome}`);
                        setCandQualifica(trovato.qualifica || 'Volontario');
                        setCandRuolo(getMigliorRuoloIdoneo(trovato, turnoPerCandidatura, candRuolo));
                      } else {
                        setCandVolontarioNome('');
                        setCandQualifica('Volontario');
                      }
                    }}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                  >
                    <option value="">-- Seleziona Volontario --</option>
                    {volontariCandidabili.map((v) => {
                      const isAutista = v.qualifica?.toLowerCase().includes('autista');
                      return (
                        <option key={v.id} value={v.id}>
                          {v.nome} {v.cognome} ({isAutista ? 'Autista • Idoneo Soccorritore' : (v.qualifica || 'Volontario')})
                        </option>
                      );
                    })}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={candVolontarioNome}
                    onChange={(e) => {
                      setCandVolontarioNome(e.target.value);
                      if (candErrore) setCandErrore(null);
                    }}
                    placeholder="Nome e Cognome..."
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                    required
                  />
                )}
              </div>

              {/* Informazione Idoneità Flessibile per Autista */}
              {candQualifica.toLowerCase().includes('autista') && (
                <div className="p-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/50 text-[11px] text-emerald-200 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block text-emerald-300 font-bold">Qualifica Autista Riconosciuta</strong>
                    <span>Puoi candidarti per il ruolo di <strong>Autista</strong> oppure anche come <strong>Soccorritore</strong>, <strong>Centralinista</strong> o <strong>Osservatore</strong>.</span>
                  </div>
                </div>
              )}

              {/* Scelta Ruolo Richiesto con controllo rigoroso delle mansioni assegnate */}
              <div>
                <div className="flex items-center justify-between mb-1.5 flex-wrap gap-1">
                  <label className="block text-slate-300 font-bold">
                    Ruolo che desideri ricoprire in questo turno:
                  </label>
                  {(() => {
                    const volAttivo = (volontari || []).find(
                      (v) => (candVolontarioId && v.id === candVolontarioId) ||
                             (candVolontarioNome && `${v.nome} ${v.cognome}`.toLowerCase() === candVolontarioNome.trim().toLowerCase())
                    );
                    const mansioni = volAttivo ? getMansioniVolontario(volAttivo) : [];
                    return (
                      <span className="text-[10px] text-indigo-300 font-mono">
                        Mansioni: <strong>{mansioni.join(', ') || 'Volontario'}</strong>
                      </span>
                    );
                  })()}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {([
                    { id: 'autista', occupato: Boolean(turnoPerCandidatura.autista) },
                    { id: 'soccorritore2', occupato: Boolean(turnoPerCandidatura.soccorritore2) },
                    { id: 'terzoSoccorritore', occupato: Boolean(turnoPerCandidatura.terzoSoccorritore) },
                    { id: 'operatoreCentrale', occupato: Boolean(turnoPerCandidatura.operatoreCentrale) },
                    { id: 'centralinista', occupato: Boolean(turnoPerCandidatura.centralinista) },
                    { id: 'osservatore', occupato: Boolean(turnoPerCandidatura.osservatore) }
                  ] as { id: RuoloTurno; occupato: boolean }[]).map((r) => {
                    const liveRole = getLabelRuoloEquipaggioLive(r.id, catalogoMansioni);
                    const volAttivo = (volontari || []).find(
                      (v) => (candVolontarioId && v.id === candVolontarioId) ||
                             (candVolontarioNome && `${v.nome} ${v.cognome}`.toLowerCase() === candVolontarioNome.trim().toLowerCase())
                    );
                    const idoneita = volAttivo ? puoCoprireRuoloTurno(volAttivo, r.id) : { idoneo: true, mansioniRichieste: [] };
                    const nonIdoneo = !idoneita.idoneo;

                    return (
                      <label
                        key={r.id}
                        title={nonIdoneo ? `Non abilitato: richiede mansione ${idoneita.mansioniRichieste.join(' o ')}` : undefined}
                        className={`p-2.5 rounded-xl border flex items-center justify-between transition-all ${
                          nonIdoneo
                            ? 'bg-slate-950/40 border-slate-800 text-slate-500 opacity-50 cursor-not-allowed'
                            : candRuolo === r.id
                            ? 'bg-teal-950/70 border-teal-400 text-white shadow-md shadow-teal-950/40 ring-1 ring-teal-400 cursor-pointer'
                            : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="ruoloCandidatura"
                            value={r.id}
                            disabled={nonIdoneo}
                            checked={candRuolo === r.id}
                            onChange={() => !nonIdoneo && setCandRuolo(r.id)}
                            className="accent-teal-500"
                          />
                          <div>
                            <span className={`font-bold text-[11px] inline-flex items-center gap-1 ${nonIdoneo ? 'line-through text-slate-500' : ''}`}>
                              <IconaEmoji icona={liveRole.emoji} fallback="🎖️" size="xs" />
                              <span>{liveRole.nome}</span>
                            </span>
                            {nonIdoneo && (
                              <span className="text-[9px] text-rose-400 font-normal">
                                Richiede: {idoneita.mansioniRichieste[0] || 'Mansione specifica'}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className={`text-[9px] px-1.5 py-0.2 rounded font-black uppercase shrink-0 ${
                          nonIdoneo
                            ? 'bg-rose-950/60 text-rose-400 border border-rose-800/40'
                            : r.occupato
                            ? 'bg-amber-950/70 text-amber-400'
                            : 'bg-emerald-950/70 text-emerald-400'
                        }`}>
                          {nonIdoneo ? 'Non Idoneo' : r.occupato ? 'Occupato' : 'Libero'}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Disponibilità con durata inferiore al turno (se abilitata in Strumenti Turni) */}
              {turnoPerCandidatura && getRegoleStrumentiPerTurno(turnoPerCandidatura, tipiTurno).consentiDisponibilitaDurataInferiore && (
                <div className="p-3 rounded-2xl bg-cyan-950/35 border border-cyan-500/40 space-y-2">
                  <label className="flex items-center gap-2 text-xs font-bold text-cyan-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={candUsaDurataParziale}
                      onChange={(e) => setCandUsaDurataParziale(e.target.checked)}
                      className="w-4 h-4 accent-cyan-400"
                    />
                    <span>Indica disponibilità con durata inferiore al turno ({turnoPerCandidatura.orarioInizio}–{turnoPerCandidatura.orarioFine})</span>
                  </label>
                  {candUsaDurataParziale && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-300 mb-0.5">Dalle ore</label>
                        <input
                          type="time"
                          value={candInizioParziale}
                          onChange={(e) => setCandInizioParziale(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-300 mb-0.5">Alle ore</label>
                        <input
                          type="time"
                          value={candFineParziale}
                          onChange={(e) => setCandFineParziale(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs font-bold"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Note / Disponibilità */}
              <div>
                <label className="block text-slate-400 font-bold mb-1">
                  Note aggiuntive per la Centrale (opzionale):
                </label>
                <textarea
                  rows={2}
                  value={candNote}
                  onChange={(e) => setCandNote(e.target.value)}
                  placeholder="Es. arrivo 10 minuti prima, disponibilità parziale, ecc..."
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white placeholder-slate-500 text-xs"
                />
              </div>

              {/* Avviso Regolamento Centrale */}
              {(() => {
                const reqApproval = turnoPerCandidatura
                  ? getRegoleStrumentiPerTurno(turnoPerCandidatura, tipiTurno).richiedeApprovazioneStaffODirettivo
                  : true;
                return (
                  <div className={`p-3 rounded-2xl border text-[11px] space-y-1 ${
                    reqApproval
                      ? 'bg-amber-950/30 border-amber-500/40 text-amber-200/90'
                      : 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200/90'
                  }`}>
                    <div className={`font-black flex items-center gap-1.5 uppercase text-[10px] ${
                      reqApproval ? 'text-amber-300' : 'text-emerald-300'
                    }`}>
                      <AlertCircle className={`w-3.5 h-3.5 ${reqApproval ? 'text-amber-400' : 'text-emerald-400'}`} />
                      <span>
                        {reqApproval
                          ? 'Approvazione Staff / Direttivo Obbligatoria'
                          : 'Assegnazione Immediata Attiva (se posto libero)'}
                      </span>
                    </div>
                    <p className="text-[10.5px] leading-relaxed">
                      {reqApproval
                        ? "L'inserimento ufficiale nel turno avverrà solo dopo la verifica e l'approvazione da parte di un membro dello staff o del direttivo."
                        : 'Per questo tipo di turno la disponibilità su un posto libero viene confermata immediatamente.'}
                    </p>
                  </div>
                );
              })()}

              {/* Messaggio di Errore Inline */}
              {candErrore && (
                <div className="p-3 rounded-2xl bg-red-950/70 border border-red-500/70 text-red-200 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span className="font-semibold leading-snug">{candErrore}</span>
                </div>
              )}

              {/* Bottoni Azione */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setModaleCandidaturaAperta(false);
                    setCandErrore(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-black text-xs uppercase flex items-center gap-1.5 shadow-lg shadow-teal-600/30 active:scale-95 transition-all cursor-pointer border border-teal-400/50"
                >
                  <Send className="w-4 h-4 text-teal-200" />
                  <span>Conferma Disponibilità</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* BANNER PROPOSTE DI CESSIONE / SCAMBIO RICEVUTE DAL COLLEGA */}
      {typeof document !== 'undefined' && proposteRicevuteInAttesa.length > 0 && createPortal(
        <div className="fixed bottom-16 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md z-[9995] space-y-2">
          {proposteRicevuteInAttesa.map(({ turno: tr, proposta: pr }) => (
            <div
              key={pr.id}
              className="p-3.5 rounded-2xl bg-violet-950/95 border-2 border-violet-400 text-white shadow-2xl space-y-2 text-xs backdrop-blur-md"
            >
              <div className="flex items-center gap-2 font-black text-violet-200 uppercase text-[11px]">
                <ArrowLeftRight className="w-4 h-4 text-violet-300 shrink-0" />
                <span>
                  {pr.modalita === 'scambio' ? 'Proposta di Scambio Turno' : 'Proposta di Cessione Turno'}
                </span>
              </div>
              <p className="text-[11px] text-slate-200 leading-snug">
                <strong>{pr.proponenteNome}</strong> ti propone il turno del{' '}
                <strong>{tr.data}</strong> ({tr.orarioInizio}-{tr.orarioFine}) presso{' '}
                <strong>{tr.sedeNome}</strong> ({getEtichettaRuolo(pr.ruoloProponente || pr.ruolo || 'soccorritore2')}).
                {pr.turnoDestinatarioDescrizione && (
                  <span className="block text-emerald-300 mt-0.5">
                    In cambio del tuo turno: {pr.turnoDestinatarioDescrizione}
                  </span>
                )}
              </p>
              <p className="text-[10px] text-violet-300/90">
                Se accetti, lo scambio diventerà effettivo dopo l&apos;approvazione del responsabile del calendario.
              </p>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleRispondiPropostaScambio(tr, pr, false)}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-900 text-slate-200 font-bold text-[11px] cursor-pointer"
                >
                  Rifiuta
                </button>
                <button
                  type="button"
                  onClick={() => handleRispondiPropostaScambio(tr, pr, true)}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[11px] uppercase cursor-pointer"
                >
                  Accetta Proposta
                </button>
              </div>
            </div>
          ))}
        </div>,
        document.body
      )}

      {/* MODALE CESSIONE / SCAMBIO TURNO CON COLLEGA */}
      {typeof document !== 'undefined' && modalScambioTurno && createPortal(
        <div className="fixed inset-0 z-[9997] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3">
          <form
            onSubmit={handleInviaPropostaScambio}
            className="w-full max-w-md bg-slate-900 border-2 border-violet-500/60 rounded-2xl p-5 shadow-2xl space-y-3.5 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="w-5 h-5 text-violet-400" />
                <h4 className="text-sm font-black text-white uppercase">Proponi Turno a un Collega</h4>
              </div>
              <button
                type="button"
                onClick={() => setModalScambioTurno(null)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-300">
              <div><strong>Tuo turno:</strong> {modalScambioTurno.turno.data} ({modalScambioTurno.turno.orarioInizio}-{modalScambioTurno.turno.orarioFine})</div>
              <div><strong>Sede:</strong> {modalScambioTurno.turno.sedeNome} • <strong>Ruolo:</strong> {getEtichettaRuolo(modalScambioTurno.ruoloProponente)}</div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setScambioModalita('cessione')}
                className={`py-2 px-3 rounded-xl border font-black uppercase text-[11px] ${
                  scambioModalita === 'cessione'
                    ? 'bg-violet-600 border-violet-400 text-white'
                    : 'bg-slate-950 border-slate-700 text-slate-300'
                }`}
              >
                ➡️ Cedi Turno
              </button>
              <button
                type="button"
                onClick={() => setScambioModalita('scambio')}
                className={`py-2 px-3 rounded-xl border font-black uppercase text-[11px] ${
                  scambioModalita === 'scambio'
                    ? 'bg-violet-600 border-violet-400 text-white'
                    : 'bg-slate-950 border-slate-700 text-slate-300'
                }`}
              >
                🔄 Scambia Turno
              </button>
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1">Seleziona Collega Destinatario *</label>
              <select
                required
                value={scambioDestinatarioId}
                onChange={(e) => {
                  setScambioDestinatarioId(e.target.value);
                  setScambioTurnoDestId('');
                }}
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
              >
                <option value="">-- Scegli un collega --</option>
                {volontari
                  .filter((v) => v.id !== volontarioAttivo?.id)
                  .sort((a, b) => `${a.cognome} ${a.nome}`.localeCompare(`${b.cognome} ${b.nome}`, 'it'))
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.cognome} {v.nome} ({v.qualifica})
                    </option>
                  ))}
              </select>
            </div>

            {scambioModalita === 'scambio' && scambioDestinatarioId && (() => {
              const destObj = volontari.find((v) => v.id === scambioDestinatarioId);
              const oggi = formatISODateItaly();
              const turniCollega = turni.filter(
                (t) =>
                  t.id !== modalScambioTurno.turno.id &&
                  t.data >= oggi &&
                  Boolean(
                    getRuoloAssegnatoAVolontario(
                      t,
                      scambioDestinatarioId,
                      destObj ? `${destObj.nome} ${destObj.cognome}` : ''
                    )
                  )
              );
              return (
                <div>
                  <label className="block text-slate-300 font-bold mb-1">Turno del collega da scambiare *</label>
                  <select
                    required
                    value={scambioTurnoDestId}
                    onChange={(e) => setScambioTurnoDestId(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                  >
                    <option value="">-- Seleziona un turno del collega --</option>
                    {turniCollega.map((tc) => (
                      <option key={tc.id} value={tc.id}>
                        {tc.data} ({tc.orarioInizio}-{tc.orarioFine}) — {tc.sedeNome}
                      </option>
                    ))}
                  </select>
                  {turniCollega.length === 0 && (
                    <p className="text-[10px] text-amber-400 mt-1">
                      Questo collega non ha turni futuri assegnati da scambiare: puoi comunque usare &quot;Cedi Turno&quot;.
                    </p>
                  )}
                </div>
              );
            })()}

            <div>
              <label className="block text-slate-400 font-bold mb-1">Messaggio per il collega (opzionale)</label>
              <input
                type="text"
                value={scambioNote}
                onChange={(e) => setScambioNote(e.target.value)}
                placeholder="Es. ho un impegno familiare, riesci a coprirmi?"
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
              />
            </div>

            <div className="p-2.5 rounded-xl bg-violet-950/40 border border-violet-500/35 text-[10.5px] text-violet-200">
              Il collega riceverà la notifica per accettare o rifiutare. Dopo la sua accettazione, lo scambio sarà effettivo solo con l&apos;approvazione del responsabile calendario.
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setModalScambioTurno(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-bold"
              >
                Annulla
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-black uppercase"
              >
                Invia Proposta
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

    </div>
  );
};
