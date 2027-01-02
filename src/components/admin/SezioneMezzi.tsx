import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Ambulance,
  Search,
  PlusCircle,
  Wrench,
  Package,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Gauge,
  ShieldAlert,
  Car,
  FileText,
  DollarSign,
  Edit2,
  Trash2,
  RotateCcw,
  Sparkles,
  MapPin,
  Clock,
  Save,
  X,
  Check,
  Flame,
  Activity,
  Building2,
  BarChart3,
  Fuel,
  Mail,
  Send,
  Coins,
  Download,
  ClipboardCheck,
  Tags,
  Lock,
  CreditCard,
  Image as ImageIcon,
  Upload,
  Eye,
  Loader2
} from 'lucide-react';
import { MezzoFlotta, InterventoManutenzione, RicambioUtilizzatoManutenzione, DotazioneMagazzinoMezzo, SedeAssociativaCompleta, ArticoloMagazzinoMezzi, ContattoEsterno, TipologiaMezzoItem } from '../../types/adminTypes';
import { SEDI_ASSOCIATIVE_INIZIALI } from '../../data/adminMockData';
import { inviaNotificaModificaAdmin } from '../../utils/notificaModificaAdmin';
import { useTitoloDatabase, useNomiSottosezioniCustom } from '../../hooks/useNomiDatabase';
import { getTitoloSottosezione } from '../../constants/macroCategorie';
import { isResponsabileParcoMezzi } from '../../utils/mansioniVolontari';
import {
  calcolaManutenzioniInScadenza,
  getEmailResponsabileMezzi,
  salvaEmailResponsabileMezzi,
  inviaEmailAvvisoManutenzione,
  generaReportCumulativoEmail,
  AlertManutenzioneProgrammata,
  EMAIL_RESPONSABILE_PARCO_MEZZI_DEFAULT,
  EMAIL_RESPONSABILE_PARCO_MEZZI,
  EMAIL_PRESIDENZA_CROCE_ORO,
  RegolaNotificaScadenzeMezzi,
  REGOLA_NOTIFICA_SCADENZE_DEFAULT,
  useRegolaNotificaScadenzeMezzi,
  salvaRegolaNotificaScadenzeMezzi
} from '../../utils/avvisiManutenzioneMezzi';
import { MonitoraggioFlotta } from './MonitoraggioFlotta';
import { SezioneConsumiMezzi } from './SezioneConsumiMezzi';
import { RifornimentoCarburante } from '../../types/consumiTypes';
import { GestioneChecklistMezzi } from './GestioneChecklistMezzi';
import { SezioneTipologieMezzo } from './SezioneTipologieMezzo';
import { SezionePagamentiCarburante } from './SezionePagamentiCarburante';
import { useMetodiPagamentoCarburante } from '../../utils/metodiPagamentoCarburanteStore';
import { galleriaMezziStore } from '../../utils/galleriaMediaStore';
import {
  PannelloGalleriaMedia,
  ModalSelettoreGalleriaMedia,
  useGalleriaMedia
} from './PannelloGalleriaMedia';
import { useDocumentiMezzi } from '../../utils/documentiMezziStore';
import {
  PannelloDocumentiMezzi,
  SezioneDocumentiSingoloMezzo,
  ModalDocumentiSingoloMezzo
} from './PannelloDocumentiMezzi';
import { ChecklistTemplate, ChecklistCompilataTurno } from '../../types/checklistTypes';
import { CHECKLIST_TEMPLATES_INIZIALI, CHECKLIST_COMPILATE_INIZIALI } from '../../data/checklistMockData';
import { formatDateTimeItaly, formatISODateItaly, formatTimeItaly, getCurrentYearItaly } from '../../utils/italianTime';
import {
  useTipologieMezzo,
  salvaTipologieMezzoCatalogo,
  getIconaTipologiaMezzo,
  TIPOLOGIE_MEZZO_DEFAULT
} from '../../utils/tipologieMezzo';
import {
  RIFORNIMENTI_UPDATED_EVENT,
  analizzaAnomaliaRifornimento,
  dichiaraPienoCompletoRifornimento,
  getRifornimentiMezzi,
  salvaRifornimentiMezzi
} from '../../utils/rifornimentiStore';
import {
  GUASTI_MEZZI_UPDATED_EVENT,
  GravitaGuastoMezzo,
  SegnalazioneGuastoMezzo,
  StatoSegnalazioneGuasto,
  TipoSegnalazioneGuasto,
  generaPdfSchedaGuastoSinistro,
  getSegnalazioniGuastiMezzi,
  salvaSegnalazioniGuastiMezzi
} from '../../utils/guastiMezziStore';
import {
  useCategorieDotazioneMezzi,
  salvaCategorieDotazioneMezzi,
  resetCategorieDotazioneMezzi
} from '../../utils/categorieDotazioneMezziStore';
import { realtime } from '../../services/realtime';
import {
  isUtenteAdminOTesoriere,
  loadRichiesteModificaDocumenti,
  saveRichiesteModificaDocumenti,
  RICHIESTE_MODIFICA_DOC_EVENT,
  RichiestaModificaDocumento,
  AzioneRichiestaDocumento
} from '../../utils/richiesteModificaDocumentiStore';

export const ARTICOLI_MAGAZZINO_MEZZI_DEFAULT: ArticoloMagazzinoMezzi[] = [];

interface SezioneMezziProps {
  mezzi: MezzoFlotta[];
  onAggiornaMezzi: (nuoviMezzi: MezzoFlotta[]) => void;
  manutenzioni: InterventoManutenzione[];
  onAggiornaManutenzioni: (manutenzioni: InterventoManutenzione[]) => void;
  magazzinoMezzi: DotazioneMagazzinoMezzo[];
  onAggiornaMagazzinoMezzi: (magazzino: DotazioneMagazzinoMezzo[]) => void;
  magazzinoParti?: ArticoloMagazzinoMezzi[];
  onAggiornaMagazzinoParti?: (parti: ArticoloMagazzinoMezzi[]) => void;
  sedi?: SedeAssociativaCompleta[];
  onAggiornaSedi?: (sedi: SedeAssociativaCompleta[]) => void;
  operatoreCorrente?: string;
  isAdmin?: boolean;
  isOperatoreCentrale?: boolean;
  isTesoriere?: boolean;
  puoModificareRegolaScadenze?: boolean;
  caricaConsiglioDirettivo?: string;
  volontari?: Array<{
    id: string;
    nome: string;
    cognome: string;
    email?: string;
    qualifica?: string;
    mansione?: string;
    mansioni?: string[];
    caricaConsiglioDirettivo?: string;
  }>;
  onNotificaRadio?: (testo: string, tipo?: 'centrale' | 'mezzo' | 'sistema' | 'allarme') => void;
  contatti?: ContattoEsterno[];
  serviziArchivio?: any[];
  checklistsTemplates?: ChecklistTemplate[];
  onAggiornaChecklistsTemplates?: (templates: ChecklistTemplate[]) => void;
  checklistsCompilate?: ChecklistCompilataTurno[];
  onAggiornaChecklistsCompilate?: (compilate: ChecklistCompilataTurno[]) => void;
  onRegistraRifornimentoInContabilita?: (rifornimento: RifornimentoCarburante) => void;
  onRimuoviRifornimentoDaContabilita?: (rifornimentoId: string) => void;
  allowedSubtabs?: string[] | null;
}

export const SezioneMezzi: React.FC<SezioneMezziProps> = ({
  mezzi,
  onAggiornaMezzi,
  manutenzioni,
  onAggiornaManutenzioni,
  magazzinoMezzi,
  onAggiornaMagazzinoMezzi,
  magazzinoParti: magazzinoPartiProp,
  onAggiornaMagazzinoParti,
  sedi = [],
  onAggiornaSedi,
  operatoreCorrente = 'Amministratore',
  isAdmin = true,
  isOperatoreCentrale,
  isTesoriere = false,
  puoModificareRegolaScadenze,
  caricaConsiglioDirettivo,
  volontari = [],
  onNotificaRadio,
  contatti = [],
  serviziArchivio = [],
  checklistsTemplates,
  onAggiornaChecklistsTemplates,
  checklistsCompilate,
  onAggiornaChecklistsCompilate,
  onRegistraRifornimentoInContabilita,
  onRimuoviRifornimentoDaContabilita,
  allowedSubtabs = null
}) => {
  const haCaricaDirettivo = Boolean(
    caricaConsiglioDirettivo &&
      !['nessuna', 'nessuna carica direttivo', 'nessun incarico', '-'].includes(caricaConsiglioDirettivo.trim().toLowerCase())
  );
  const canEditRegolaNotificaScadenze =
    puoModificareRegolaScadenze !== undefined ? puoModificareRegolaScadenze : (isAdmin || haCaricaDirettivo);
  const puoGestireFattureAutonomamente =
    isUtenteAdminOTesoriere(Boolean(isAdmin), undefined, caricaConsiglioDirettivo) || Boolean(isTesoriere);

  // Lista sicura di tutte le sezioni associative territoriali (fallback completo se sedi non ancora caricate)
  const listaSedi = (sedi && sedi.length > 0) ? sedi : SEDI_ASSOCIATIVE_INIZIALI;

  const nomiSubCustom = useNomiSottosezioniCustom();
  const [sottoTab, setSottoTab] = useState<'flotta' | 'manutenzione' | 'consumi' | 'dotazione' | 'magazzinoMezzi' | 'monitoraggio' | 'checklist' | 'tipologie' | 'guasti' | 'pagamentiCarburante' | 'galleriaMezzi' | 'documentiMezzi'>('flotta');

  const canShowSubtab = (id: string) => !allowedSubtabs || allowedSubtabs.includes(id);

  useEffect(() => {
    if (!canShowSubtab(sottoTab)) {
      const ordine = ['flotta', 'manutenzione', 'dotazione', 'magazzinoMezzi', 'consumi', 'checklist', 'tipologie', 'guasti', 'pagamentiCarburante', 'monitoraggio', 'galleriaMezzi', 'documentiMezzi'] as const;
      const prima = ordine.find((t) => canShowSubtab(t));
      if (prima) setSottoTab(prima);
    }
  }, [sottoTab, allowedSubtabs]);

  // Catalogo sincronizzato Sistemi di Pagamento Carburante
  const metodiPagamentoCarburante = useMetodiPagamentoCarburante();

  // Catalogo sincronizzato Tipologie Mezzo
  const tipologieMezzo = useTipologieMezzo();
  const tipologieSelectOptions = useMemo<TipologiaMezzoItem[]>(() => {
    const map = new Map<string, TipologiaMezzoItem>();
    tipologieMezzo.forEach((t) => {
      if (t?.nome?.trim()) map.set(t.nome.trim().toLowerCase(), t);
    });
    mezzi.forEach((m) => {
      const k = String(m.tipo || '').trim().toLowerCase();
      if (k && !map.has(k)) {
        map.set(k, {
          id: `tipo-arch-${k.replace(/[^a-z0-9]/g, '-')}`,
          nome: m.tipo.trim(),
          descrizione: 'Tipologia presente in archivio flotta',
          flottaDefault: m.flotta,
          icona: getIconaTipologiaMezzo(m.tipo, tipologieMezzo),
          predefinita: false
        });
      }
    });
    return Array.from(map.values());
  }, [tipologieMezzo, mezzi]);

  // Stato Checklist Inizio Turno Guidata (Templates e Storico Verifiche)
  const [templatesChecklist, setTemplatesChecklist] = useState<ChecklistTemplate[]>(() => {
    if (checklistsTemplates && checklistsTemplates.length > 0) return checklistsTemplates;
    try {
      const s = localStorage.getItem('CROCE_ORO_CHECKLISTS_TEMPLATES') || localStorage.getItem('CROCE_ORO_CHECKLIST_TEMPLATES');
      if (s) return JSON.parse(s);
    } catch {}
    return CHECKLIST_TEMPLATES_INIZIALI;
  });

  const [compilateChecklist, setCompilateChecklist] = useState<ChecklistCompilataTurno[]>(() => {
    if (checklistsCompilate && checklistsCompilate.length > 0) return checklistsCompilate;
    try {
      const s = localStorage.getItem('CROCE_ORO_CHECKLISTS_COMPILATE') || localStorage.getItem('CROCE_ORO_CHECKLIST_COMPILATE');
      if (s) return JSON.parse(s);
    } catch {}
    return CHECKLIST_COMPILATE_INIZIALI;
  });

  // Sincronizza con props se fornite
  React.useEffect(() => {
    if (checklistsTemplates && checklistsTemplates.length > 0) {
      setTemplatesChecklist(checklistsTemplates);
    }
  }, [checklistsTemplates]);

  React.useEffect(() => {
    if (checklistsCompilate && checklistsCompilate.length > 0) {
      setCompilateChecklist(checklistsCompilate);
    }
  }, [checklistsCompilate]);

  // Configurazione Email Responsabile Parco Mezzi per Notifiche Automatiche
  const [emailResponsabileMezzi, setEmailResponsabileMezzi] = useState<string>(() => getEmailResponsabileMezzi());
  const [filtroUrgenza15Gg, setFiltroUrgenza15Gg] = useState<boolean>(false);
  const [salvataggioEmailConfermato, setSalvataggioEmailConfermato] = useState(false);

  // Regola editabile notifica scadenza mezzi (solo Amministratore e Consiglio Direttivo, escluso Operatore Centrale)
  const regolaNotifica = useRegolaNotificaScadenzeMezzi();
  const [editRegolaTestuale, setEditRegolaTestuale] = useState<string>(() => regolaNotifica.regolaTestuale);
  const [editRegolaGiorniSoglia, setEditRegolaGiorniSoglia] = useState<number>(() => regolaNotifica.giorniSogliaNotificaEmail);
  const [editRegolaGiorniScadenzario, setEditRegolaGiorniScadenzario] = useState<number>(() => regolaNotifica.giorniPreavvisoScadenzario);
  const [editRegolaAutoAttiva, setEditRegolaAutoAttiva] = useState<boolean>(() => regolaNotifica.invioAutomaticoAttivo);
  const [salvataggioRegolaConfermato, setSalvataggioRegolaConfermato] = useState(false);

  useEffect(() => {
    setEditRegolaTestuale(regolaNotifica.regolaTestuale);
    setEditRegolaGiorniSoglia(regolaNotifica.giorniSogliaNotificaEmail);
    setEditRegolaGiorniScadenzario(regolaNotifica.giorniPreavvisoScadenzario);
    setEditRegolaAutoAttiva(regolaNotifica.invioAutomaticoAttivo);
  }, [regolaNotifica]);

  // Registro Rifornimenti Carburante (sincronizzato con rifornimentiStore + Cloud)
  const [rifornimenti, setRifornimenti] = useState<RifornimentoCarburante[]>(() => getRifornimentiMezzi());

  // Categorie Dotazione Mezzi personalizzabili (con le 5 predefinite incluse)
  const categorieDotazione = useCategorieDotazioneMezzi();
  const [mostraGestioneCategorieDotazione, setMostraGestioneCategorieDotazione] = useState(false);
  const [nuovaCategoriaDotazioneInput, setNuovaCategoriaDotazioneInput] = useState('');
  const [categoriaDotEditIdx, setCategoriaDotEditIdx] = useState<number | null>(null);
  const [categoriaDotEditVal, setCategoriaDotEditVal] = useState('');
  const [dotazioneInModifica, setDotazioneInModifica] = useState<DotazioneMagazzinoMezzo | null>(null);
  const [dotazioneDaEliminareId, setDotazioneDaEliminareId] = useState<string | null>(null);
  const [confermaSvuotaDotazioni, setConfermaSvuotaDotazioni] = useState(false);

  // Registro Segnalazioni Guasti, Danni & Sinistri Mezzi (con foto e PDF)
  const [guastiMezzi, setGuastiMezzi] = useState<SegnalazioneGuastoMezzo[]>(() => getSegnalazioniGuastiMezzi());
  const [filtroStatoGuasti, setFiltroStatoGuasti] = useState<'tutti' | StatoSegnalazioneGuasto>('tutti');
  const [fotoGuastoPreview, setFotoGuastoPreview] = useState<{ src: string; titolo: string } | null>(null);
  const [guastoEditNoteId, setGuastoEditNoteId] = useState<string | null>(null);
  const [guastoNoteInput, setGuastoNoteInput] = useState('');
  const [guastoCostoInput, setGuastoCostoInput] = useState('');
  const [guastoDaEliminareId, setGuastoDaEliminareId] = useState<string | null>(null);
  const [modaleGuastoAperta, setModaleGuastoAperta] = useState(false);
  const [guastoInModifica, setGuastoInModifica] = useState<SegnalazioneGuastoMezzo | null>(null);
  const [formGuastoMezzoSigla, setFormGuastoMezzoSigla] = useState('');
  const [formGuastoTipo, setFormGuastoTipo] = useState<TipoSegnalazioneGuasto>('Guasto Meccanico');
  const [formGuastoGravita, setFormGuastoGravita] = useState<GravitaGuastoMezzo>('Attenzione / Con Riserva');
  const [formGuastoStato, setFormGuastoStato] = useState<StatoSegnalazioneGuasto>('Aperta');
  const [formGuastoDataOra, setFormGuastoDataOra] = useState('');
  const [formGuastoLuogo, setFormGuastoLuogo] = useState('');
  const [formGuastoKm, setFormGuastoKm] = useState('');
  const [formGuastoSegnalatoDa, setFormGuastoSegnalatoDa] = useState('');
  const [formGuastoDescrizione, setFormGuastoDescrizione] = useState('');
  const [formGuastoFermo, setFormGuastoFermo] = useState(false);
  const [formGuastoTerzi, setFormGuastoTerzi] = useState(false);
  const [formGuastoControparte, setFormGuastoControparte] = useState('');
  const [formGuastoNoteOfficina, setFormGuastoNoteOfficina] = useState('');
  const [formGuastoCosto, setFormGuastoCosto] = useState('');
  const [formGuastoFoto, setFormGuastoFoto] = useState<string[]>([]);

  useEffect(() => {
    const onRifUpdate = () => {
      setRifornimenti(getRifornimentiMezzi());
    };
    const onGuastiUpdate = () => setGuastiMezzi(getSegnalazioniGuastiMezzi());
    window.addEventListener(RIFORNIMENTI_UPDATED_EVENT, onRifUpdate);
    window.addEventListener(GUASTI_MEZZI_UPDATED_EVENT, onGuastiUpdate);
    return () => {
      window.removeEventListener(RIFORNIMENTI_UPDATED_EVENT, onRifUpdate);
      window.removeEventListener(GUASTI_MEZZI_UPDATED_EVENT, onGuastiUpdate);
    };
  }, []);

  const guastiApertiCount = useMemo(
    () => guastiMezzi.filter((g) => g.stato !== 'Risolta').length,
    [guastiMezzi]
  );

  const handleAggiornaStatoGuasto = (
    id: string,
    nuovoStato: StatoSegnalazioneGuasto,
    noteOfficina?: string,
    costoRiparazione?: number
  ) => {
    const nowTs = Date.now();
    const next = guastiMezzi.map((g) => {
      if (g.id !== id) return g;
      return {
        ...g,
        stato: nuovoStato,
        noteOfficina: noteOfficina !== undefined ? noteOfficina : g.noteOfficina,
        costoRiparazione: costoRiparazione !== undefined ? costoRiparazione : g.costoRiparazione,
        gestitaDa: operatoreCorrente || g.gestitaDa,
        dataChiusura: nuovoStato === 'Risolta' ? formatDateTimeItaly() : g.dataChiusura,
        updatedAt: nowTs,
      };
    });
    const saved = salvaSegnalazioniGuastiMezzi(next);
    setGuastiMezzi(saved.lista);
    realtime.syncSegnalazioniGuastiMezzi(saved.lista, saved.updatedAt);

    // Se risolta, eventualmente segnala operatore
    const target = next.find((g) => g.id === id);
    if (target) {
      avvisa(`✓ Segnalazione ${target.mezzoSigla} aggiornata a "${nuovoStato}".`);
      if (nuovoStato === 'Risolta') {
        const mezzoTarget = mezzi.find((m) => m.sigla === target.mezzoSigla);
        const altriAperti = next.some((g) => g.mezzoSigla === target.mezzoSigla && g.stato !== 'Risolta' && g.richiestoFermoImmediato);
        if (mezzoTarget && mezzoTarget.stato === 'Fuori Servizio' && !altriAperti) {
          onAggiornaMezzi(
            mezzi.map((m) =>
              m.sigla === target.mezzoSigla ? { ...m, stato: 'Operativo', motivoFuoriServizio: undefined } : m
            )
          );
          onNotificaRadio?.(`✅ MEZZO ${target.mezzoSigla} RIPRISTINATO OPERATIVO dopo risoluzione guasto.`, 'mezzo');
        }
      }
    }
  };

  const handleEliminaGuasto = (id: string) => {
    const rimosso = guastiMezzi.find((g) => g.id === id);
    const next = guastiMezzi.filter((g) => g.id !== id);
    const saved = salvaSegnalazioniGuastiMezzi(next);
    setGuastiMezzi(saved.lista);
    setGuastoDaEliminareId(null);
    realtime.syncSegnalazioniGuastiMezzi(saved.lista, saved.updatedAt);
    if (!isAdmin && rimosso) {
      inviaNotificaModificaAdmin(
        'mezzi',
        'Segnalazione guasto/sinistro rimossa',
        `${operatoreCorrente} ha eliminato la segnalazione ${rimosso.tipo} sul mezzo ${rimosso.mezzoSigla} (${rimosso.dataOra}).`,
        operatoreCorrente
      );
    }
    avvisa('✓ Segnalazione guasto eliminata.');
  };

  const apriNuovoGuasto = () => {
    const primoMezzo = mezziOrdinati[0];
    setGuastoInModifica(null);
    setFormGuastoMezzoSigla(primoMezzo?.sigla || '');
    setFormGuastoTipo('Guasto Meccanico');
    setFormGuastoGravita('Attenzione / Con Riserva');
    setFormGuastoStato('Aperta');
    setFormGuastoDataOra(formatDateTimeItaly());
    setFormGuastoLuogo('');
    setFormGuastoKm(primoMezzo?.chilometraggioAttuale ? String(primoMezzo.chilometraggioAttuale) : '');
    setFormGuastoSegnalatoDa(operatoreCorrente || 'Operatore Mezzi');
    setFormGuastoDescrizione('');
    setFormGuastoFermo(false);
    setFormGuastoTerzi(false);
    setFormGuastoControparte('');
    setFormGuastoNoteOfficina('');
    setFormGuastoCosto('');
    setFormGuastoFoto([]);
    setModaleGuastoAperta(true);
  };

  const apriModificaGuasto = (g: SegnalazioneGuastoMezzo) => {
    setGuastoInModifica(g);
    setFormGuastoMezzoSigla(g.mezzoSigla);
    setFormGuastoTipo(g.tipo);
    setFormGuastoGravita(g.gravita);
    setFormGuastoStato(g.stato);
    setFormGuastoDataOra(g.dataOra || formatDateTimeItaly());
    setFormGuastoLuogo(g.luogo || '');
    setFormGuastoKm(g.kmMezzo ? String(g.kmMezzo) : '');
    setFormGuastoSegnalatoDa(g.segnalatoDaNome || operatoreCorrente || 'Operatore Mezzi');
    setFormGuastoDescrizione(g.descrizione || '');
    setFormGuastoFermo(Boolean(g.richiestoFermoImmediato));
    setFormGuastoTerzi(Boolean(g.coinvoltiTerzi));
    setFormGuastoControparte(g.datiControparte || '');
    setFormGuastoNoteOfficina(g.noteOfficina || '');
    setFormGuastoCosto(g.costoRiparazione ? String(g.costoRiparazione) : '');
    setFormGuastoFoto(Array.isArray(g.fotoBase64) ? [...g.fotoBase64] : []);
    setModaleGuastoAperta(true);
  };

  const handleAllegaFotoGuasto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const slots = Math.max(0, 3 - formGuastoFoto.length);
    Array.from(files).slice(0, slots).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 900;
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.round(w * ratio);
            h = Math.round(h * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, w, h);
            const compressed = canvas.toDataURL('image/jpeg', 0.72);
            setFormGuastoFoto((prev) => (prev.length < 3 ? [...prev, compressed] : prev));
          }
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const handleSalvaGuastoForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formGuastoMezzoSigla || !formGuastoDescrizione.trim()) return;
    const mezzoSel = mezzi.find((m) => m.sigla === formGuastoMezzoSigla);
    const kmNum = parseInt(formGuastoKm, 10);
    const costoNum = parseFloat(formGuastoCosto);
    const nowTs = Date.now();

    const record: SegnalazioneGuastoMezzo = {
      id: guastoInModifica?.id || `guasto-${nowTs}-${Math.random().toString(36).slice(2, 6)}`,
      mezzoSigla: formGuastoMezzoSigla,
      mezzoTarga: mezzoSel?.targa || guastoInModifica?.mezzoTarga,
      mezzoModello: mezzoSel?.modello || guastoInModifica?.mezzoModello,
      tipo: formGuastoTipo,
      gravita: formGuastoGravita,
      descrizione: formGuastoDescrizione.trim(),
      luogo: formGuastoLuogo.trim() || undefined,
      kmMezzo: !isNaN(kmNum) && kmNum > 0 ? kmNum : undefined,
      dataOra: formGuastoDataOra.trim() || formatDateTimeItaly(),
      segnalatoDaId: guastoInModifica?.segnalatoDaId,
      segnalatoDaNome: formGuastoSegnalatoDa.trim() || operatoreCorrente || 'Operatore Mezzi',
      sezione: mezzoSel?.sedeStazionamento || guastoInModifica?.sezione,
      fotoBase64: formGuastoFoto.length > 0 ? formGuastoFoto : undefined,
      richiestoFermoImmediato: formGuastoFermo || formGuastoGravita === 'Critico / Fuori Servizio',
      coinvoltiTerzi: formGuastoTerzi,
      datiControparte: formGuastoTerzi ? (formGuastoControparte.trim() || undefined) : undefined,
      stato: formGuastoStato,
      noteOfficina: formGuastoNoteOfficina.trim() || undefined,
      costoRiparazione: !isNaN(costoNum) && costoNum > 0 ? costoNum : undefined,
      gestitaDa: operatoreCorrente || guastoInModifica?.gestitaDa,
      dataChiusura: formGuastoStato === 'Risolta' ? (guastoInModifica?.dataChiusura || formatDateTimeItaly()) : undefined,
      updatedAt: nowTs,
    };

    const next = guastoInModifica
      ? guastiMezzi.map((g) => (g.id === guastoInModifica.id ? record : g))
      : [record, ...guastiMezzi];

    const saved = salvaSegnalazioniGuastiMezzi(next);
    setGuastiMezzi(saved.lista);
    realtime.syncSegnalazioniGuastiMezzi(saved.lista, saved.updatedAt);

    if (record.richiestoFermoImmediato && record.stato !== 'Risolta' && mezzoSel && mezzoSel.stato !== 'Fuori Servizio') {
      onAggiornaMezzi(
        mezzi.map((m) =>
          m.sigla === record.mezzoSigla
            ? { ...m, stato: 'Fuori Servizio', motivoFuoriServizio: `${record.tipo}: ${record.descrizione.slice(0, 80)}` }
            : m
        )
      );
    }

    onNotificaRadio?.(
      `${guastoInModifica ? '✏️ GUASTO/SINISTRO MODIFICATO' : '🚨 NUOVO GUASTO/SINISTRO'}: ${record.mezzoSigla} • ${record.tipo} (${record.gravita}) — ${operatoreCorrente}.`,
      'mezzo'
    );
    if (!isAdmin) {
      inviaNotificaModificaAdmin(
        'mezzi',
        guastoInModifica ? 'Modifica guasto/sinistro mezzo' : 'Nuova segnalazione guasto/sinistro',
        `${operatoreCorrente} ha ${guastoInModifica ? 'modificato' : 'inserito'} la segnalazione ${record.tipo} su ${record.mezzoSigla} (${record.gravita}, stato: ${record.stato}).`,
        operatoreCorrente
      );
    }

    setModaleGuastoAperta(false);
    setGuastoInModifica(null);
    avvisa(guastoInModifica ? `✓ Segnalazione ${record.mezzoSigla} aggiornata.` : `✓ Segnalazione ${record.mezzoSigla} registrata.`);
  };

  // Gestione Liste Categorie Dotazione (aggiungi / modifica / rimuovi / ripristina)
  const handleAggiungiCategoriaDotazione = () => {
    const clean = nuovaCategoriaDotazioneInput.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    if (categorieDotazione.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      avvisa(`La categoria "${clean}" è già presente nella lista.`);
      return;
    }
    const res = salvaCategorieDotazioneMezzi([...categorieDotazione, clean]);
    realtime.syncCategorieDotazioneMezzi(res.lista, res.updatedAt);
    setNuovaCategoriaDotazioneInput('');
    avvisa(`✓ Categoria dotazione "${clean}" aggiunta al menu.`);
  };

  const handleSalvaModificaCategoriaDotazione = (idx: number) => {
    const oldName = categorieDotazione[idx];
    const clean = categoriaDotEditVal.trim().replace(/\s+/g, ' ');
    if (!clean || !oldName) {
      setCategoriaDotEditIdx(null);
      return;
    }
    if (categorieDotazione.some((c, i) => i !== idx && c.toLowerCase() === clean.toLowerCase())) {
      avvisa(`Esiste già una categoria chiamata "${clean}".`);
      return;
    }
    const nextList = categorieDotazione.map((c, i) => (i === idx ? clean : c));
    const res = salvaCategorieDotazioneMezzi(nextList);
    realtime.syncCategorieDotazioneMezzi(res.lista, res.updatedAt);
    // Aggiorna automaticamente le dotazioni che usavano il vecchio nome categoria
    if (oldName !== clean && magazzinoMezzi.some((d) => d.categoria === oldName)) {
      onAggiornaMagazzinoMezzi(
        magazzinoMezzi.map((d) => (d.categoria === oldName ? { ...d, categoria: clean } : d))
      );
    }
    if (formDotCategoria === oldName) {
      setFormDotCategoria(clean);
    }
    setCategoriaDotEditIdx(null);
    setCategoriaDotEditVal('');
    avvisa(`✓ Categoria "${oldName}" rinominata in "${clean}".`);
  };

  const handleEliminaCategoriaDotazione = (idx: number) => {
    if (categorieDotazione.length <= 1) {
      avvisa('Deve rimanere almeno una categoria dotazione attiva.');
      return;
    }
    const target = categorieDotazione[idx];
    const nextList = categorieDotazione.filter((_, i) => i !== idx);
    const res = salvaCategorieDotazioneMezzi(nextList);
    realtime.syncCategorieDotazioneMezzi(res.lista, res.updatedAt);
    if (formDotCategoria === target) {
      setFormDotCategoria(res.lista[0] || 'Ossigeno & Respirazione');
    }
    avvisa(`✓ Categoria dotazione "${target}" rimossa.`);
  };

  const handleRipristinaCategorieDotazioneDefault = () => {
    const res = resetCategorieDotazioneMezzi();
    realtime.syncCategorieDotazioneMezzi(res.lista, res.updatedAt);
    avvisa('✓ Categorie dotazione predefinite ripristinate.');
  };

  const handleAggiungiRifornimento = (nuovo: RifornimentoCarburante) => {
    const mezzoTarget = mezzi.find(m => m.sigla === nuovo.mezzoSigla);
    const anomalia = analizzaAnomaliaRifornimento(nuovo, rifornimenti, mezzoTarget?.capacitaSerbatoio);
    const arricchito: RifornimentoCarburante = {
      ...nuovo,
      consumoAnomalo: anomalia.anomalo || nuovo.consumoAnomalo,
      consumoAnomaloNota: anomalia.nota || nuovo.consumoAnomaloNota,
      updatedAt: Date.now(),
    };
    const agg = [arricchito, ...rifornimenti];
    const saved = salvaRifornimentiMezzi(agg);
    setRifornimenti(saved.lista);
    realtime.syncRifornimentiMezzi(saved.lista, saved.updatedAt);
    onRegistraRifornimentoInContabilita?.(arricchito);
    // Aggiorna anche il chilometraggio del mezzo se superiore
    if (mezzoTarget && nuovo.chilometraggio > mezzoTarget.chilometraggioAttuale) {
      const mezziAggiornati = mezzi.map(m =>
        m.sigla === nuovo.mezzoSigla ? { ...m, chilometraggioAttuale: nuovo.chilometraggio } : m
      );
      onAggiornaMezzi(mezziAggiornati);
    }
  };

  const handleEliminaRifornimento = (id: string) => {
    const agg = rifornimenti.filter(r => r.id !== id);
    const saved = salvaRifornimentiMezzi(agg);
    setRifornimenti(saved.lista);
    realtime.syncRifornimentiMezzi(saved.lista, saved.updatedAt);
    onRimuoviRifornimentoDaContabilita?.(id);
  };

  const handleAggiornaCapacitaSerbatoio = (mezzoSigla: string, capacitaLitri: number | undefined) => {
    const target = String(mezzoSigla || '').trim().toUpperCase();
    const aggiornati = mezzi.map((m) =>
      String(m.sigla || '').trim().toUpperCase() === target
        ? { ...m, capacitaSerbatoio: capacitaLitri }
        : m
    );
    onAggiornaMezzi(aggiornati);
  };

  const handleDichiaraPienoCompleto = (rifornimentoId: string, pienoCompleto: boolean) => {
    const res = dichiaraPienoCompletoRifornimento(rifornimentoId, pienoCompleto, operatoreCorrente);
    setRifornimenti(res.lista);
    realtime.syncRifornimentiMezzi(res.lista, res.updatedAt);
    if (res.aggiornato) {
      const esito = pienoCompleto
        ? 'PIENO COMPLETO (analisi consumi avviata)'
        : 'RIFORNIMENTO PARZIALE (in attesa del primo pieno completo)';
      onNotificaRadio?.(
        `⛽ DICHIARAZIONE CENTRALE (${operatoreCorrente}): 1° rifornimento ${res.aggiornato.mezzoSigla} (${res.aggiornato.litri} L) confermato come ${esito}.`,
        'centrale'
      );
    }
  };

  const handleSalvaEmailResponsabile = () => {
    salvaEmailResponsabileMezzi(emailResponsabileMezzi);
    setSalvataggioEmailConfermato(true);
    setTimeout(() => setSalvataggioEmailConfermato(false), 3000);
    onNotificaRadio?.(`📧 EMAIL PARCO MEZZI AGGIORNATA: ${emailResponsabileMezzi}`, 'sistema');
  };

  const handleRipristinaEmailPredefinite = () => {
    setEmailResponsabileMezzi(EMAIL_RESPONSABILE_PARCO_MEZZI_DEFAULT);
    salvaEmailResponsabileMezzi(EMAIL_RESPONSABILE_PARCO_MEZZI_DEFAULT);
    setSalvataggioEmailConfermato(true);
    setTimeout(() => setSalvataggioEmailConfermato(false), 3000);
    onNotificaRadio?.(`📧 EMAIL PARCO MEZZI RIPRISTINATE: ${EMAIL_RESPONSABILE_PARCO_MEZZI_DEFAULT}`, 'sistema');
    avvisa(`Indirizzi ripristinati: ${EMAIL_RESPONSABILE_PARCO_MEZZI} e ${EMAIL_PRESIDENZA_CROCE_ORO}`);
  };

  const handleSalvaRegolaNotificaScadenze = async (ripristinaDefault: boolean = false) => {
    if (!canEditRegolaNotificaScadenze) {
      avvisa('⛔ Solo l\'Amministratore o i membri del Consiglio Direttivo possono modificare questa regola.');
      return;
    }

    const vecchiaRegola: RegolaNotificaScadenzeMezzi = { ...regolaNotifica };
    const nextSoglia = ripristinaDefault
      ? REGOLA_NOTIFICA_SCADENZE_DEFAULT.giorniSogliaNotificaEmail
      : Math.max(1, Math.min(365, Math.round(Number(editRegolaGiorniSoglia) || 15)));
    const nextScad = ripristinaDefault
      ? REGOLA_NOTIFICA_SCADENZE_DEFAULT.giorniPreavvisoScadenzario
      : Math.max(nextSoglia, Math.min(365, Math.round(Number(editRegolaGiorniScadenzario) || 30)));
    const nextAuto = ripristinaDefault ? REGOLA_NOTIFICA_SCADENZE_DEFAULT.invioAutomaticoAttivo : editRegolaAutoAttiva;
    const nextTesto = ripristinaDefault
      ? REGOLA_NOTIFICA_SCADENZE_DEFAULT.regolaTestuale
      : (editRegolaTestuale.trim() ||
        `Invia avviso automatico email a Responsabile Mezzi e Presidenza entro ${nextSoglia} giorni dalla scadenza (rilevazione scadenzario a ${nextScad} giorni).`);

    const modificata =
      vecchiaRegola.giorniSogliaNotificaEmail !== nextSoglia ||
      vecchiaRegola.giorniPreavvisoScadenzario !== nextScad ||
      vecchiaRegola.invioAutomaticoAttivo !== nextAuto ||
      vecchiaRegola.regolaTestuale.trim() !== nextTesto.trim();

    const nuovaRegola = salvaRegolaNotificaScadenzeMezzi({
      giorniSogliaNotificaEmail: nextSoglia,
      giorniPreavvisoScadenzario: nextScad,
      invioAutomaticoAttivo: nextAuto,
      regolaTestuale: nextTesto,
      ultimoAggiornamentoDa: operatoreCorrente,
      ultimoAggiornamentoCarica: caricaConsiglioDirettivo || (isAdmin ? 'Amministratore' : undefined),
      ultimoAggiornamentoDataOra: formatDateTimeItaly(),
      updatedAt: Date.now()
    });

    setSalvataggioRegolaConfermato(true);
    setTimeout(() => setSalvataggioRegolaConfermato(false), 3000);

    if (modificata) {
      const emailsExtra: string[] = [];
      (volontari || []).forEach((v) => {
        if (!v?.email || !v.email.includes('@')) return;
        const caricaLow = String(v.caricaConsiglioDirettivo || '').toLowerCase();
        if (caricaLow.includes('presidente') || isResponsabileParcoMezzi(v)) {
          emailsExtra.push(v.email.trim());
        }
      });

      onNotificaRadio?.(
        `⚙️ REGOLA SCADENZE MEZZI AGGIORNATA da ${operatoreCorrente}: notificati Responsabile Mezzi e Presidente ("${nuovaRegola.regolaTestuale}" • Soglia: ${nuovaRegola.giorniSogliaNotificaEmail} gg / Scadenzario: ${nuovaRegola.giorniPreavvisoScadenzario} gg).`,
        'sistema'
      );

      try {
        await fetch('/api/notifica-cambio-regola-scadenze-mezzi', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            operatoreNome: operatoreCorrente,
            operatoreCarica: caricaConsiglioDirettivo || (isAdmin ? 'Amministratore' : 'Consiglio Direttivo'),
            vecchiaRegola,
            nuovaRegola,
            destinatariExtra: emailsExtra,
            dataOra: formatDateTimeItaly()
          })
        });
      } catch {}

      avvisa(`✓ Regola salvata (${nuovaRegola.giorniSogliaNotificaEmail} gg). Notifica inviata al Responsabile Mezzi e al Presidente!`);
    } else {
      avvisa('✓ Regola notifica scadenze mezzi confermata.');
    }
  };

  // Calcolo automatico avvisi interventi manutenzione e scadenze in base alla regola configurata
  const avvisiManutenzione = React.useMemo(() => {
    return calcolaManutenzioniInScadenza(
      mezzi,
      manutenzioni,
      regolaNotifica.giorniPreavvisoScadenzario,
      new Date(),
      magazzinoMezzi
    );
  }, [mezzi, manutenzioni, magazzinoMezzi, regolaNotifica.giorniPreavvisoScadenzario]);

  // Avvisi urgenti entro la soglia configurata (default 15 giorni)
  const avvisiUrgenti15Gg = React.useMemo(() => {
    return avvisiManutenzione.filter(a => a.giorniRimanenti <= regolaNotifica.giorniSogliaNotificaEmail);
  }, [avvisiManutenzione, regolaNotifica.giorniSogliaNotificaEmail]);

  // Registro in memoria + storico cloud Firestore delle scadenze dei mezzi già notificate oggi
  const ultimoStatoScadenzeNotificateRef = useRef<Record<string, string>>({});
  const [invioEmailScadenzeInCorso, setInvioEmailScadenzeInCorso] = useState(false);

  // Invia notifica email automatica a mezzi@croceoro.org e presidenza@croceoro.org per qualsiasi scadenza inerente a ogni tipo di mezzo
  const inviaEmailScadenzeAutomatico = async (
    scadenze: AlertManutenzioneProgrammata[],
    causale: string = 'Rilevazione scadenze flotta veicolare (Assicurazione / Tagliando / Bollo / Revisione)',
    force: boolean = false
  ) => {
    if (!scadenze || scadenze.length === 0) return;
    if (!force && !realtime.isCloudConfigReady()) return;

    const cloudLog = realtime.getPromemoriaScadenzeMezziInviate();
    const oggiKey = formatISODateItaly();

    // Filtra quelle scadute o entro la soglia configurata, escludendo quelle già notificate oggi su cloud
    const daNotificare = force
      ? scadenze
      : scadenze.filter((s) => {
          const memKey = `${s.id}_${s.dataScadenza}`;
          const cloudKey = `${s.id}_${s.dataScadenza}_${oggiKey}`;
          return !ultimoStatoScadenzeNotificateRef.current[memKey] && !cloudLog[cloudKey];
        });

    if (daNotificare.length === 0) return;

    // Lock immediato in memoria e cloud PRIMA della chiamata HTTP
    const nowIso = new Date().toISOString();
    const nextCloudLog: Record<string, string> = { ...cloudLog };
    daNotificare.forEach((s) => {
      ultimoStatoScadenzeNotificateRef.current[`${s.id}_${s.dataScadenza}`] = nowIso;
      nextCloudLog[`${s.id}_${s.dataScadenza}_${oggiKey}`] = nowIso;
    });
    if (!force) {
      realtime.syncPromemoriaScadenzeMezziInviate(nextCloudLog);
    }

    try {
      setInvioEmailScadenzeInCorso(true);
      const res = await fetch(`${realtime.getApiBaseUrl()}/api/notifica-scadenze-mezzi`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alerts: daNotificare,
          causale,
          sogliaGiorni: regolaNotifica.giorniPreavvisoScadenzario,
          sogliaUrgenza: regolaNotifica.giorniSogliaNotificaEmail,
          operatore: operatoreCorrente || 'Ufficio Mezzi & Autoparco',
          dataOra: formatDateTimeItaly(),
          cloudLog: nextCloudLog,
          force
        })
      });

      if (res.ok) {
        const data = await res.json();
        if (data?.promemoriaScadenzeMezziInviate && typeof data.promemoriaScadenzeMezziInviate === 'object') {
          realtime.syncPromemoriaScadenzeMezziInviate(data.promemoriaScadenzeMezziInviate);
        }
        if (data?.success && data?.count > 0) {
          const elenco = daNotificare.map((s) => `${s.mezzoSigla} (${s.tipo}: ${s.dataScadenza})`).join(', ');
          onNotificaRadio?.(
            `📧 NOTIFICA SCADENZE MEZZI INVIATA: Email trasmessa a mezzi@croceoro.org e presidenza@croceoro.org per: ${elenco}.`,
            'allarme'
          );
        }
      }
    } catch (err) {
      console.warn('[SezioneMezzi] Errore invio notifica scadenze email:', err);
    } finally {
      setInvioEmailScadenzeInCorso(false);
    }
  };

  // Controllo automatico delle scadenze flotta urgenti secondo la regola configurata (solo dopo sync cloud pronto)
  useEffect(() => {
    if (regolaNotifica.invioAutomaticoAttivo && avvisiUrgenti15Gg.length > 0 && realtime.isCloudConfigReady()) {
      inviaEmailScadenzeAutomatico(
        avvisiUrgenti15Gg,
        `Verifica automatica scadenze flotta veicoli urgenti (≤ ${regolaNotifica.giorniSogliaNotificaEmail} giorni o scadute)`
      );
    }
  }, [avvisiUrgenti15Gg, regolaNotifica.invioAutomaticoAttivo, regolaNotifica.giorniSogliaNotificaEmail]);

  // Magazzino Parti Mezzi (Ricambi, tagliandi, lubrificanti, lampadine, pastiglie freni, ecc.)
  const isDemoParteId = (id?: string) => /^part-0(0[1-9]|1[0-2])$/.test(String(id || ''));

  const [magazzinoParti, setMagazzinoParti] = useState<ArticoloMagazzinoMezzi[]>(() => {
    if (Array.isArray(magazzinoPartiProp) && magazzinoPartiProp.length > 0) {
      return magazzinoPartiProp.filter((p: any) => p && !isDemoParteId(p.id));
    }
    try {
      const recuperati = new Map<string, ArticoloMagazzinoMezzi>();
      const s = localStorage.getItem('CROCE_ORO_MAGAZZINO_PARTI_MEZZI');
      if (s) {
        const parsed = JSON.parse(s);
        if (Array.isArray(parsed)) {
          parsed.forEach((p: any) => {
            if (p && p.id && !isDemoParteId(p.id)) {
              recuperati.set(p.id, p);
            }
          });
        }
      }
      // Recupera eventuali articoli finiti erroneamente nella chiave dotazioni nelle versioni precedenti
      const rawDotazioni = localStorage.getItem('CROCE_ORO_MAGAZZINO_MEZZI');
      if (rawDotazioni) {
        const parsedDot = JSON.parse(rawDotazioni);
        if (Array.isArray(parsedDot)) {
          parsedDot.forEach((p: any) => {
            if (p && p.id && !isDemoParteId(p.id) && p.giacenza !== undefined && p.scortaMinima !== undefined && !recuperati.has(p.id)) {
              recuperati.set(p.id, p);
            }
          });
        }
      }
      if (recuperati.size > 0) {
        return Array.from(recuperati.values());
      }
    } catch {}
    return ARTICOLI_MAGAZZINO_MEZZI_DEFAULT;
  });

  // Sincronizza con lo stato centralizzato (server + WebSocket) passato da App.tsx
  useEffect(() => {
    if (Array.isArray(magazzinoPartiProp)) {
      setMagazzinoParti(magazzinoPartiProp.filter((p: any) => p && !isDemoParteId(p.id)));
    }
  }, [magazzinoPartiProp]);

  // Registro in memoria degli articoli già notificati con la medesima giacenza per evitare invii duplicati ravvicinati
  const ultimoStatoNotificatoRef = useRef<Record<string, number>>({});
  const [invioEmailSottoscortaInCorso, setInvioEmailSottoscortaInCorso] = useState(false);

  // Invia notifica email automatica a mezzi@croceoro.org e presidenza@croceoro.org quando un articolo è <= scortaMinima
  const inviaEmailSottoscortaAutomatico = async (
    articoli: ArticoloMagazzinoMezzi[],
    causale: string = 'Rilevata scorta minima o sottoscorta magazzino ricambi mezzi',
    force: boolean = false
  ) => {
    // Filtra solo gli articoli la cui giacenza è uguale o inferiore alla scorta minima (se scortaMinima > 0)
    const sottoScorta = articoli.filter(a => Number(a.scortaMinima) > 0 && Number(a.giacenza) <= Number(a.scortaMinima));
    if (sottoScorta.length === 0) return;

    // Se non forzato, notifica solo se non è mai stato notificato o se la giacenza è ulteriormente diminuita
    const daNotificare = force
      ? sottoScorta
      : sottoScorta.filter(a => ultimoStatoNotificatoRef.current[a.id] === undefined || a.giacenza < ultimoStatoNotificatoRef.current[a.id]);

    if (daNotificare.length === 0) return;

    // Aggiorna registro in memoria
    daNotificare.forEach(a => {
      ultimoStatoNotificatoRef.current[a.id] = a.giacenza;
    });

    try {
      setInvioEmailSottoscortaInCorso(true);
      const res = await fetch('/api/notifica-sottoscorta-mezzi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          articoli: daNotificare,
          causale,
          operatore: operatoreCorrente || 'Personale Officina Mezzi',
          dataOra: formatDateTimeItaly(),
          force
        })
      });

      if (res.ok) {
        const data = await res.json();
        if (data?.success && data?.count > 0) {
          const nomi = daNotificare.map(a => `${a.nome} (${a.giacenza}/${a.scortaMinima} ${a.unitaMisura})`).join(', ');
          onNotificaRadio?.(
            `📧 ALLERTA SOTTOSCORTA MAGAZZINO MEZZI: Inviata email a mezzi@croceoro.org e presidenza@croceoro.org per: ${nomi}.`,
            'allarme'
          );
        }
      }
    } catch (err) {
      console.warn('[SezioneMezzi] Errore invio notifica sottoscorta email:', err);
    } finally {
      setInvioEmailSottoscortaInCorso(false);
    }
  };

  const salvaMagazzinoParti = (nuovi: ArticoloMagazzinoMezzi[], causale?: string, forceNotifica: boolean = false) => {
    const filtrati = nuovi.filter((p: any) => p && !isDemoParteId(p.id));
    setMagazzinoParti(filtrati);
    try {
      localStorage.setItem('CROCE_ORO_MAGAZZINO_PARTI_MEZZI', JSON.stringify(filtrati));
    } catch {}
    onAggiornaMagazzinoParti?.(filtrati);

    // Verifica immediata: invia email automatica a mezzi@croceoro.org e presidenza@croceoro.org per tutti gli articoli <= scortaMinima
    inviaEmailSottoscortaAutomatico(filtrati, causale || 'Aggiornamento giacenza magazzino mezzi', forceNotifica);
  };

  // Filtri Magazzino Mezzi
  const [ricercaParti, setRicercaParti] = useState('');
  const [filtroCategoriaParti, setFiltroCategoriaParti] = useState<string>('tutte');

  // Modale Nuovo / Modifica Articolo Magazzino Mezzi
  const [modaleParteAperta, setModaleParteAperta] = useState(false);
  const [parteInModifica, setParteInModifica] = useState<ArticoloMagazzinoMezzi | null>(null);
  const [formParteCodice, setFormParteCodice] = useState('');
  const [formParteNome, setFormParteNome] = useState('');
  const [formParteCategoria, setFormParteCategoria] = useState<ArticoloMagazzinoMezzi['categoria']>('Lubrificanti & Olio');
  const [formParteCompatibilita, setFormParteCompatibilita] = useState('');
  const [formParteGiacenza, setFormParteGiacenza] = useState<number>(0);
  const [formParteUnita, setFormParteUnita] = useState<ArticoloMagazzinoMezzi['unitaMisura']>('Pezzi');
  const [formParteScortaMin, setFormParteScortaMin] = useState<number>(0);
  const [formParteCosto, setFormParteCosto] = useState<number>(0);
  const [formParteFornitore, setFormParteFornitore] = useState('');
  const [formParteUbicazione, setFormParteUbicazione] = useState('');
  const [formParteNote, setFormParteNote] = useState('');

  // Filtri Flotta
  const [ricerca, setRicerca] = useState('');
  const [filtroTipo, setFiltroTipo] = useState('tutti');
  const [filtroStato, setFiltroStato] = useState('tutti');
  const [filtroFlotta, setFiltroFlotta] = useState('tutti');

  // Modale Metti Fuori Servizio
  const [mezzoDaMettereFuoriServizio, setMezzoDaMettereFuoriServizio] = useState<MezzoFlotta | null>(null);
  const [motivoFuoriServizio, setMotivoFuoriServizio] = useState('Guasto Meccanico');
  const [dettaglioFuoriServizio, setDettaglioFuoriServizio] = useState('');

  // Modale Nuovo / Modifica Mezzo
  const [modaleMezzoAperta, setModaleMezzoAperta] = useState(false);
  const [mezzoInModifica, setMezzoInModifica] = useState<MezzoFlotta | null>(null);
  const [formSigla, setFormSigla] = useState('T4616');
  const [formTarga, setFormTarga] = useState('');
  const [formModello, setFormModello] = useState('');
  const [formAnno, setFormAnno] = useState(2023);
  const [formTipo, setFormTipo] = useState<MezzoFlotta['tipo']>('Ambulanza Emergenza');
  const [formFlotta, setFormFlotta] = useState<'vet' | 'pc'>('vet');
  const [formKm, setFormKm] = useState(50000);
  const [formSede, setFormSede] = useState('Massa (Le Jare)');
  const [formScadRevisione, setFormScadRevisione] = useState('2027-06-30');
  const [formScadAssicurazione, setFormScadAssicurazione] = useState('2027-01-31');
  const [formScadBollo, setFormScadBollo] = useState('2027-04-30');
  const [formNoteMezzo, setFormNoteMezzo] = useState('');
  const [formFotoDataUrl, setFormFotoDataUrl] = useState<string | undefined>(undefined);
  const [formFotoNome, setFormFotoNome] = useState<string | undefined>(undefined);
  const [formFotoGalleriaAssetId, setFormFotoGalleriaAssetId] = useState<string | undefined>(undefined);
  const [caricamentoFotoMezzo, setCaricamentoFotoMezzo] = useState(false);
  const [erroreFotoMezzo, setErroreFotoMezzo] = useState<string | null>(null);
  const [selettoreGalleriaMezziAperto, setSelettoreGalleriaMezziAperto] = useState(false);
  const [anteprimaFotoMezzo, setAnteprimaFotoMezzo] = useState<{ src: string; titolo: string; sottotitolo?: string } | null>(null);
  const { items: galleriaMezziItems } = useGalleriaMedia(galleriaMezziStore);
  const { items: documentiMezziItems } = useDocumentiMezzi();
  const [mezzoPerDocumenti, setMezzoPerDocumenti] = useState<MezzoFlotta | null>(null);
  const [filtroDocMezzoId, setFiltroDocMezzoId] = useState<string>('tutti');

  useEffect(() => {
    if (!anteprimaFotoMezzo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAnteprimaFotoMezzo(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [anteprimaFotoMezzo]);

  const handleCaricaFotoMezzo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErroreFotoMezzo(null);
    setCaricamentoFotoMezzo(true);
    try {
      // Comprime e salva automaticamente nella Galleria Foto Mezzi & Flotta (isolata)
      const res = await galleriaMezziStore.addFromFile(file, {
        updatedBy: operatoreCorrente,
        nomeOverride: formSigla.trim() ? `${formSigla.trim().toUpperCase()} - ${file.name.replace(/\.[^.]+$/, '')}` : undefined
      });
      setFormFotoDataUrl(res.asset.dataUrl);
      setFormFotoNome(res.asset.nome);
      setFormFotoGalleriaAssetId(res.asset.id);
    } catch (err: any) {
      setErroreFotoMezzo(err?.message || 'Errore nel caricamento della foto del mezzo.');
    } finally {
      setCaricamentoFotoMezzo(false);
    }
  };

  // Modale Assegnazione Singolo Mezzo a Sezione Territoriale
  const [modaleAssegnaSedeAperta, setModaleAssegnaSedeAperta] = useState(false);
  const [mezzoPerAssegnazioneSede, setMezzoPerAssegnazioneSede] = useState<MezzoFlotta | null>(null);
  const [sedeSceltaSingola, setSedeSceltaSingola] = useState<string>('');

  // Modale Assegnazione Multipla di Mezzi a Sezione Territoriale
  const [modaleAssegnazioneMultiplaAperta, setModaleAssegnazioneMultiplaAperta] = useState(false);
  const [sedeTargetMultipla, setSedeTargetMultipla] = useState<string>(sedi[0]?.nome || 'Massa (Le Jare)');
  const [mezziSelezionatiMultipli, setMezziSelezionatiMultipli] = useState<string[]>([]);

  // Modale Nuovo / Modifica Intervento Manutenzione & Gestione Fatture Tagliandi
  const [modaleNuovaManutenzioneAperta, setModaleNuovaManutenzioneAperta] = useState(false);
  const [manutenzioneInModifica, setManutenzioneInModifica] = useState<InterventoManutenzione | null>(null);
  const [manutenzioneDaEliminare, setManutenzioneDaEliminare] = useState<InterventoManutenzione | null>(null);
  const [selectedManutIds, setSelectedManutIds] = useState<string[]>([]);
  const [richiesteFatture, setRichiesteFatture] = useState<RichiestaModificaDocumento[]>(() =>
    loadRichiesteModificaDocumenti().filter((r) => r.ambito === 'mezzi')
  );
  const [modaleRichiestaFatturaAperta, setModaleRichiestaFatturaAperta] = useState(false);
  const [richiestaFatturaAzione, setRichiestaFatturaAzione] = useState<AzioneRichiestaDocumento>('modifica');
  const [richiestaFatturaTargetIds, setRichiestaFatturaTargetIds] = useState<string[]>([]);
  const [richiestaFatturaMotivazione, setRichiestaFatturaMotivazione] = useState('');
  const [richiestaFatturaDettagli, setRichiestaFatturaDettagli] = useState('');
  const [noteDecisioneMap, setNoteDecisioneMap] = useState<Record<string, string>>({});

  useEffect(() => {
    const syncRichieste = () => {
      setRichiesteFatture(loadRichiesteModificaDocumenti().filter((r) => r.ambito === 'mezzi'));
    };
    window.addEventListener(RICHIESTE_MODIFICA_DOC_EVENT, syncRichieste);
    return () => window.removeEventListener(RICHIESTE_MODIFICA_DOC_EVENT, syncRichieste);
  }, []);

  const [formManutMezzoSigla, setFormManutMezzoSigla] = useState('T4606');
  const [formManutTipo, setFormManutTipo] = useState<InterventoManutenzione['tipoIntervento']>('Tagliando Ordinario');
  const [formManutData, setFormManutData] = useState(() => formatISODateItaly());
  const [formManutKm, setFormManutKm] = useState(115000);
  const [formManutInSede, setFormManutInSede] = useState(false);
  const [formManutSede, setFormManutSede] = useState<string>('Sede Operativa H24 & Autoparco Massa (Le Jare)');
  const [formManutOfficina, setFormManutOfficina] = useState('Officina AutoMassa Srl');
  const [formManutCosto, setFormManutCosto] = useState(350);
  const [formManutDescrizione, setFormManutDescrizione] = useState('');
  const [formManutFattura, setFormManutFattura] = useState('');
  const [formManutRicambi, setFormManutRicambi] = useState<RicambioUtilizzatoManutenzione[]>([]);
  const [parteSelezionataId, setParteSelezionataId] = useState<string>('');
  const [quantitaParteDaUsare, setQuantitaParteDaUsare] = useState<number>(1);

  // Modale Nuova Dotazione Magazzino Mezzi
  const [modaleNuovaDotazioneAperta, setModaleNuovaDotazioneAperta] = useState(false);
  const [formDotMezzoSigla, setFormDotMezzoSigla] = useState('T4609');
  const [formDotNome, setFormDotNome] = useState('');
  const [formDotCategoria, setFormDotCategoria] = useState<DotazioneMagazzinoMezzo['categoria']>('Ossigeno & Respirazione');
  const [formDotMatricola, setFormDotMatricola] = useState('');
  const [formDotQuantita, setFormDotQuantita] = useState(1);
  const [formDotBar, setFormDotBar] = useState<number | undefined>(200);
  const [formDotScadenza, setFormDotScadenza] = useState('2028-12-31');
  const [formDotStato, setFormDotStato] = useState<DotazioneMagazzinoMezzo['stato']>('Pronto all\'Uso');
  const [formDotNote, setFormDotNote] = useState('');

  // Notifica temporanea
  const [notifica, setNotifica] = useState<string | null>(null);
  const avvisa = (msg: string) => {
    setNotifica(msg);
    setTimeout(() => setNotifica(null), 4000);
  };

  // Helper per riconoscere le unità di misura in litri (le uniche che ammettono decimali)
  const isUnitaLitri = (unita?: string) => {
    if (!unita) return false;
    const u = unita.trim().toLowerCase();
    return u === 'l' || u === 'lt' || u === 'litri' || u === 'litro' || u.includes('litr');
  };

  // Aggiornamento automatico in tempo reale di "Costo Totale Complessivo (€)" per interventi in sede:
  // Man mano che si selezionano gli articoli dal magazzino ricambi e le unità usate,
  // oppure vengono aggiunti/rimossi articoli, aggiorna in tempo reale il costo totale.
  useEffect(() => {
    if (formManutInSede && modaleNuovaManutenzioneAperta) {
      const totGiaInseriti = formManutRicambi.reduce((acc, r) => acc + (r.subtotale || 0), 0);
      const artCorrente = magazzinoParti.find((a) => a.id === parteSelezionataId);
      const costoCorrenteInCorso = artCorrente ? (artCorrente.costoUnitario || 0) * (quantitaParteDaUsare || 0) : 0;
      const totaleCalcolato = Number((totGiaInseriti + costoCorrenteInCorso).toFixed(2));
      setFormManutCosto(totaleCalcolato);
    }
  }, [formManutInSede, formManutRicambi, parteSelezionataId, quantitaParteDaUsare, modaleNuovaManutenzioneAperta]);

  // Assegna uno o più mezzi ad una sede territoriale con sincronizzazione bidirezionale
  const eseguiAssegnazioneMezziASede = (sigleDaAssegnare: string[], nomeSedeDestinazione: string) => {
    if (sigleDaAssegnare.length === 0 || !nomeSedeDestinazione) return;

    // 1. Aggiorna flotta mezzi
    const nuoviMezzi = mezzi.map((m) => {
      if (sigleDaAssegnare.includes(m.sigla)) {
        return { ...m, sedeStazionamento: nomeSedeDestinazione };
      }
      return m;
    });
    onAggiornaMezzi(nuoviMezzi);

    // 2. Se presenti le sedi associative, sincronizza mezziAssegnati
    if (sedi.length > 0 && onAggiornaSedi) {
      const nuoveSedi = sedi.map((s) => {
        const isTarget = s.nome.toLowerCase().trim() === nomeSedeDestinazione.toLowerCase().trim();
        if (isTarget) {
          const setNuovo = new Set([...s.mezziAssegnati, ...sigleDaAssegnare]);
          return { ...s, mezziAssegnati: Array.from(setNuovo) };
        } else {
          // Rimuovi i mezzi da altre sedi dove erano precedentemente stazionati
          return {
            ...s,
            mezziAssegnati: s.mezziAssegnati.filter((sigla) => !sigleDaAssegnare.includes(sigla))
          };
        }
      });
      onAggiornaSedi(nuoveSedi);
    }

    onNotificaRadio?.(
      `🏢 ASSEGNAZIONE MEZZI: Assegnati ${sigleDaAssegnare.join(', ')} alla sede territoriale "${nomeSedeDestinazione}"`,
      'sistema'
    );
    if (!isAdmin) {
      inviaNotificaModificaAdmin(
        'mezzi',
        'Assegnazione sede mezzi',
        `Assegnati ${sigleDaAssegnare.length} mezzi (${sigleDaAssegnare.join(', ')}) alla sede ${nomeSedeDestinazione}`,
        operatoreCorrente
      );
    }
    avvisa(`✓ Mezzi [${sigleDaAssegnare.join(', ')}] assegnati con successo alla sede "${nomeSedeDestinazione}".`);
  };

  // Metti Fuori Servizio
  const confermaFuoriServizio = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mezzoDaMettereFuoriServizio) return;

    const motivoCompleto = dettaglioFuoriServizio
      ? `${motivoFuoriServizio}: ${dettaglioFuoriServizio}`
      : motivoFuoriServizio;

    const aggiornati = mezzi.map((m) => {
      if (m.id === mezzoDaMettereFuoriServizio.id) {
        return {
          ...m,
          stato: 'Fuori Servizio' as const,
          motivoFuoriServizio: motivoCompleto,
          operatoreSegnalazione: operatoreCorrente,
          dataSegnalazione: `${formatISODateItaly()} ${formatTimeItaly(undefined, false)}`
        };
      }
      return m;
    });

    onAggiornaMezzi(aggiornati);
    onNotificaRadio?.(`🚨 FLOTTA MEZZI: Il mezzo ${mezzoDaMettereFuoriServizio.sigla} è stato messo FUORI SERVIZIO da ${operatoreCorrente} (${motivoCompleto})`, 'allarme');
    if (!isAdmin) {
      inviaNotificaModificaAdmin(
        'mezzi',
        'Messa fuori servizio veicolo',
        `Il mezzo ${mezzoDaMettereFuoriServizio.sigla} è stato posto FUORI SERVIZIO. Motivo: ${motivoCompleto}`,
        operatoreCorrente
      );
    }
    avvisa(`Mezzo ${mezzoDaMettereFuoriServizio.sigla} messo fuori servizio.`);
    setMezzoDaMettereFuoriServizio(null);
  };

  // Reintegra Mezzo
  const reintegraMezzo = (mezzo: MezzoFlotta) => {
    const aggiornati = mezzi.map((m) => {
      if (m.id === mezzo.id) {
        return {
          ...m,
          stato: 'Operativo' as const,
          motivoFuoriServizio: undefined,
          operatoreSegnalazione: undefined,
          dataSegnalazione: undefined
        };
      }
      return m;
    });

    onAggiornaMezzi(aggiornati);
    onNotificaRadio?.(`✅ FLOTTA MEZZI: Il mezzo ${mezzo.sigla} è tornato REGOLARMENTE OPERATIVO in servizio!`, 'sistema');
    if (!isAdmin) {
      inviaNotificaModificaAdmin(
        'mezzi',
        'Reintegro mezzo in flotta',
        `Il mezzo ${mezzo.sigla} è stato reintegrato come REGOLARMENTE OPERATIVO in servizio.`,
        operatoreCorrente
      );
    }
    avvisa(`Mezzo ${mezzo.sigla} reintegrato con successo in flotta.`);
  };

  // Salva Mezzo (Nuovo o Modifica)
  const handleSalvaMezzo = (e: React.FormEvent) => {
    e.preventDefault();
    const tipologiaMatch = tipologieSelectOptions.find(
      (t) => t.nome.trim().toLowerCase() === String(formTipo || '').trim().toLowerCase()
    );
    const sedeMatch = listaSedi.find(
      (s) => s.nome.trim().toLowerCase() === String(formSede || '').trim().toLowerCase()
    );

    if (mezzoInModifica) {
      // Modifica
      const aggiornati = mezzi.map((m) => {
        if (m.id === mezzoInModifica.id) {
          return {
            ...m,
            sigla: formSigla.trim().toUpperCase(),
            targa: formTarga.trim().toUpperCase(),
            modello: formModello.trim(),
            annoImmatricolazione: Number(formAnno),
            tipo: formTipo,
            tipologiaMezzoId: tipologiaMatch?.id || m.tipologiaMezzoId,
            flotta: formFlotta,
            chilometraggioAttuale: Number(formKm),
            sedeStazionamento: formSede,
            sedeId: sedeMatch?.id || m.sedeId,
            scadenzaRevisione: formScadRevisione,
            scadenzaAssicurazione: formScadAssicurazione,
            scadenzaBollo: formScadBollo,
            note: formNoteMezzo,
            fotoDataUrl: formFotoDataUrl,
            fotoNome: formFotoNome,
            fotoGalleriaAssetId: formFotoGalleriaAssetId
          };
        }
        return m;
      });
      onAggiornaMezzi(aggiornati);
      if (!isAdmin) {
        inviaNotificaModificaAdmin(
          'mezzi',
          'Modifica scheda veicolo',
          `Modificati dati mezzo ${formSigla} (targa: ${formTarga}, modello: ${formModello}, km: ${formKm}, sede: ${formSede})`,
          operatoreCorrente
        );
      }
      avvisa(`Dati del mezzo ${formSigla} aggiornati con successo.`);
    } else {
      // Nuovo
      const nuovo: MezzoFlotta = {
        id: `mezzo-${Date.now()}`,
        sigla: formSigla.trim().toUpperCase(),
        targa: formTarga.trim().toUpperCase(),
        modello: formModello.trim(),
        annoImmatricolazione: Number(formAnno),
        tipo: formTipo,
        tipologiaMezzoId: tipologiaMatch?.id,
        flotta: formFlotta,
        stato: 'Operativo',
        chilometraggioAttuale: Number(formKm),
        sedeStazionamento: formSede,
        sedeId: sedeMatch?.id,
        scadenzaRevisione: formScadRevisione,
        scadenzaAssicurazione: formScadAssicurazione,
        scadenzaBollo: formScadBollo,
        note: formNoteMezzo,
        fotoDataUrl: formFotoDataUrl,
        fotoNome: formFotoNome,
        fotoGalleriaAssetId: formFotoGalleriaAssetId
      };
      onAggiornaMezzi([...mezzi, nuovo]);
      onNotificaRadio?.(`🚑 NUOVO MEZZO: Inserito nuovo veicolo ${nuovo.sigla} (${nuovo.targa}) nel database flotta`, 'sistema');
      if (!isAdmin) {
        inviaNotificaModificaAdmin(
          'mezzi',
          'Nuovo mezzo inserito in flotta',
          `Inserito nuovo mezzo ${nuovo.sigla} (targa: ${nuovo.targa}, modello: ${nuovo.modello}, flotta: ${nuovo.flotta}, sede: ${nuovo.sedeStazionamento})`,
          operatoreCorrente
        );
      }
      avvisa(`Nuovo mezzo ${nuovo.sigla} aggiunto al database.`);
    }

    // Sincronizzazione automatica con le Sedi Territoriali
    if (sedi.length > 0 && onAggiornaSedi) {
      const siglaMezzo = formSigla.trim().toUpperCase();
      const nuovaSedeNome = formSede;
      const nuoveSedi = sedi.map((s) => {
        const isTarget = s.nome.toLowerCase().trim() === nuovaSedeNome.toLowerCase().trim();
        if (isTarget) {
          return {
            ...s,
            mezziAssegnati: Array.from(new Set([...s.mezziAssegnati, siglaMezzo]))
          };
        } else {
          return {
            ...s,
            mezziAssegnati: s.mezziAssegnati.filter((mSig) => mSig !== siglaMezzo)
          };
        }
      });
      onAggiornaSedi(nuoveSedi);
    }

    // Controllo immediato scadenze mezzo appena salvato (Assicurazione, Tagliando, Bollo, Revisione)
    const mezzoDaVerificare: MezzoFlotta = {
      id: mezzoInModifica ? mezzoInModifica.id : `mezzo-${Date.now()}`,
      sigla: formSigla.trim().toUpperCase(),
      targa: formTarga.trim().toUpperCase(),
      modello: formModello.trim(),
      annoImmatricolazione: Number(formAnno),
      tipo: formTipo,
      flotta: formFlotta,
      stato: mezzoInModifica ? mezzoInModifica.stato : 'Operativo',
      chilometraggioAttuale: Number(formKm),
      sedeStazionamento: formSede,
      scadenzaRevisione: formScadRevisione,
      scadenzaAssicurazione: formScadAssicurazione,
      scadenzaBollo: formScadBollo,
      note: formNoteMezzo
    };
    const scadenzeRilevate = calcolaManutenzioniInScadenza([mezzoDaVerificare], [], 30, new Date(), []);
    if (scadenzeRilevate.length > 0) {
      inviaEmailScadenzeAutomatico(
        scadenzeRilevate,
        `Salvataggio anagrafica mezzo ${mezzoDaVerificare.sigla} (${mezzoDaVerificare.targa}) con scadenze attive (≤ 30 gg o scadute)`,
        true
      );
    }

    setModaleMezzoAperta(false);
    setMezzoInModifica(null);
  };

  const apriModificaManutenzione = (man: InterventoManutenzione) => {
    setManutenzioneInModifica(man);
    setFormManutMezzoSigla(man.mezzoSigla);
    setFormManutTipo(man.tipoIntervento);
    setFormManutData(man.dataIntervento);
    setFormManutKm(man.chilometraggioAlTagliando);
    setFormManutInSede(Boolean(man.eseguitaInSede));
    setFormManutSede(man.sedeEsecuzione || sedi[0]?.nome || 'Sede Operativa H24 & Autoparco Massa (Le Jare)');
    setFormManutOfficina(man.officinaEsecutrice || '');
    setFormManutCosto(man.costoTotale || 0);
    setFormManutDescrizione(man.descrizione || '');
    setFormManutFattura(man.fatturaNumero || '');
    setFormManutRicambi(man.ricambiUtilizzati ? [...man.ricambiUtilizzati] : []);
    setParteSelezionataId('');
    setQuantitaParteDaUsare(1);
    setModaleNuovaManutenzioneAperta(true);
  };

  const eliminaManutenzioniAutonomamente = (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const rimosse = manutenzioni.filter((m) => idSet.has(m.id));
    onAggiornaManutenzioni(manutenzioni.filter((m) => !idSet.has(m.id)));
    setSelectedManutIds((prev) => prev.filter((id) => !idSet.has(id)));
    setManutenzioneDaEliminare(null);
    onNotificaRadio?.(
      `🗑️ MANUTENZIONI/TAGLIANDI: ${operatoreCorrente} ha rimosso ${rimosse.length} intervento/fattura (${rimosse.map((r) => `${r.mezzoSigla} ${r.fatturaNumero || r.dataIntervento}`).join(', ')}).`,
      'sistema'
    );
    if (!isAdmin) {
      inviaNotificaModificaAdmin(
        'mezzi',
        'Rimozione manutenzione/tagliando mezzo',
        `${operatoreCorrente} ha rimosso ${rimosse.length} intervento/i (${rimosse.map((r) => `${r.mezzoSigla} ${r.fatturaNumero || r.dataIntervento}`).join(', ')}).`,
        operatoreCorrente
      );
    }
    avvisa(`✓ ${rimosse.length} intervento/fattura tagliando rimosso con successo.`);
  };

  const apriModaleRichiestaFatture = (azione: AzioneRichiestaDocumento, targetIds: string[]) => {
    if (targetIds.length === 0) return;
    setRichiestaFatturaAzione(azione);
    setRichiestaFatturaTargetIds(targetIds);
    setRichiestaFatturaMotivazione('');
    setRichiestaFatturaDettagli('');
    setModaleRichiestaFatturaAperta(true);
  };

  const inviaRichiestaModificaFatture = (e: React.FormEvent) => {
    e.preventDefault();
    if (!richiestaFatturaMotivazione.trim() || richiestaFatturaTargetIds.length === 0) return;
    const targets = manutenzioni.filter((m) => richiestaFatturaTargetIds.includes(m.id));
    if (targets.length === 0) return;

    const nuovaRichiesta: RichiestaModificaDocumento = {
      id: `req-mezzi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ambito: 'mezzi',
      tipoDocumento: 'fattura_tagliando',
      azione: richiestaFatturaAzione,
      elementi: targets.map((m) => ({
        id: m.id,
        codice: m.fatturaNumero || `${m.mezzoSigla} (${m.dataIntervento})`,
        descrizione: `${m.mezzoSigla} • ${m.tipoIntervento} • ${m.officinaEsecutrice}`,
        importo: m.costoTotale,
        dettagli: `Data: ${m.dataIntervento} • Km: ${m.chilometraggioAlTagliando} • Fattura: ${m.fatturaNumero || 'N.D.'}`,
      })),
      motivazione: richiestaFatturaMotivazione.trim(),
      dettagliModificaRichiesta: richiestaFatturaDettagli.trim() || undefined,
      richiedenteNome: operatoreCorrente || 'Operatore Mezzi',
      dataRichiesta: formatDateTimeItaly(),
      createdAt: Date.now(),
      stato: 'in_attesa',
    };

    const tutte = [nuovaRichiesta, ...loadRichiesteModificaDocumenti()];
    const salvate = saveRichiesteModificaDocumenti(tutte);
    realtime.syncRichiesteModificaDocumenti(salvate, Date.now());
    setRichiesteFatture(salvate.filter((r) => r.ambito === 'mezzi'));
    setModaleRichiestaFatturaAperta(false);
    setSelectedManutIds([]);

    const azioneLabel = richiestaFatturaAzione === 'rimozione' ? 'RIMOZIONE' : 'MODIFICA';
    onNotificaRadio?.(
      `📩 RICHIESTA ${azioneLabel} FATTURA TAGLIANDO da ${operatoreCorrente} per Amministratore / Tesoriere (${targets.length} voce/i).`,
      'sistema'
    );
    inviaNotificaModificaAdmin(
      'mezzi',
      `Richiesta ${azioneLabel} fattura tagliando (da approvare da Admin/Tesoriere)`,
      `${operatoreCorrente} richiede la ${azioneLabel.toLowerCase()} di ${targets.length} fattura/e tagliando (${targets.map((t) => `${t.mezzoSigla} ${t.fatturaNumero || t.dataIntervento}`).join(', ')}). Motivazione: ${richiestaFatturaMotivazione.trim()}${richiestaFatturaDettagli.trim() ? ` — Dettagli: ${richiestaFatturaDettagli.trim()}` : ''}`,
      operatoreCorrente
    );
    avvisa('✓ Richiesta inviata ad Amministratore e Tesoriere per approvazione.');
  };

  const gestisciDecisioneRichiestaFattura = (req: RichiestaModificaDocumento, decisione: 'approvata' | 'rifiutata') => {
    if (!puoGestireFattureAutonomamente) return;
    const nota = (noteDecisioneMap[req.id] || '').trim();
    const tutte = loadRichiesteModificaDocumenti().map((r) =>
      r.id === req.id
        ? {
            ...r,
            stato: decisione,
            gestitaDa: operatoreCorrente || 'Amministratore / Tesoriere',
            dataGestione: formatDateTimeItaly(),
            noteDecisione: nota || undefined,
          }
        : r
    );
    const salvate = saveRichiesteModificaDocumenti(tutte);
    realtime.syncRichiesteModificaDocumenti(salvate, Date.now());
    setRichiesteFatture(salvate.filter((r) => r.ambito === 'mezzi'));

    if (decisione === 'approvata' && req.azione === 'rimozione') {
      const idSet = new Set(req.elementi.map((e) => e.id));
      onAggiornaManutenzioni(manutenzioni.filter((m) => !idSet.has(m.id)));
      avvisa(`✓ Richiesta approvata: rimosse ${req.elementi.length} fatture tagliando.`);
    } else if (decisione === 'approvata' && req.azione === 'modifica') {
      const prima = manutenzioni.find((m) => m.id === req.elementi[0]?.id);
      if (prima) {
        apriModificaManutenzione(prima);
      }
      avvisa('✓ Richiesta approvata: applica le modifiche alla fattura selezionata.');
    } else {
      avvisa('Richiesta rifiutata e registrata nello storico.');
    }
  };

  // Salva Manutenzione (Nuova o Modifica autonoma Admin/Tesoriere)
  const handleSalvaManutenzione = (e: React.FormEvent) => {
    e.preventDefault();

    const esecutoreEffettivo = formManutInSede
      ? `In Sede (${formManutSede})`
      : formManutOfficina.trim();

    // Se sono stati usati ricambi di magazzino, genera il riepilogo nella descrizione
    let descCompleta = formManutDescrizione.trim();
    if (formManutRicambi.length > 0) {
      const summaryRicambi = formManutRicambi
        .map((r) => `${r.quantita} ${r.unitaMisura} ${r.articoloNome} (${r.articoloCodice})`)
        .join(', ');
      if (!descCompleta.includes('[Ricambi usati:') && !descCompleta.includes('[Ricambi magazzino usati:')) {
        descCompleta = descCompleta
          ? `${descCompleta}\n[Ricambi magazzino usati: ${summaryRicambi}]`
          : `Ricambi magazzino usati: ${summaryRicambi}`;
      }
    }

    if (manutenzioneInModifica) {
      const aggiornata: InterventoManutenzione = {
        ...manutenzioneInModifica,
        mezzoSigla: formManutMezzoSigla,
        dataIntervento: formManutData,
        tipoIntervento: formManutTipo,
        chilometraggioAlTagliando: Number(formManutKm),
        officinaEsecutrice: esecutoreEffettivo,
        costoTotale: Number(formManutCosto),
        descrizione: descCompleta,
        fatturaNumero: formManutInSede ? (formManutFattura || 'INTERNO-ODV') : formManutFattura,
        eseguitaInSede: formManutInSede,
        sedeEsecuzione: formManutInSede ? formManutSede : undefined,
        ricambiUtilizzati: formManutRicambi.length > 0 ? formManutRicambi : undefined,
      };
      onAggiornaManutenzioni(manutenzioni.map((m) => (m.id === manutenzioneInModifica.id ? aggiornata : m)));
      setModaleNuovaManutenzioneAperta(false);
      setManutenzioneInModifica(null);
      onNotificaRadio?.(
        `✏️ MANUTENZIONE/TAGLIANDO MODIFICATA: ${operatoreCorrente} ha aggiornato ${aggiornata.mezzoSigla} (${aggiornata.fatturaNumero || aggiornata.dataIntervento} • € ${aggiornata.costoTotale.toFixed(2)}).`,
        'sistema'
      );
      if (!isAdmin) {
        inviaNotificaModificaAdmin(
          'mezzi',
          'Modifica manutenzione/tagliando mezzo',
          `${operatoreCorrente} ha modificato l'intervento su ${aggiornata.mezzoSigla} (${aggiornata.tipoIntervento} • ${aggiornata.dataIntervento} • € ${aggiornata.costoTotale.toFixed(2)}).`,
          operatoreCorrente
        );
      }
      avvisa(`✓ Intervento/fattura tagliando per ${aggiornata.mezzoSigla} modificato con successo.`);
      return;
    }

    const nuova: InterventoManutenzione = {
      id: `manut-${Date.now()}`,
      mezzoSigla: formManutMezzoSigla,
      dataIntervento: formManutData,
      tipoIntervento: formManutTipo,
      chilometraggioAlTagliando: Number(formManutKm),
      officinaEsecutrice: esecutoreEffettivo,
      costoTotale: Number(formManutCosto),
      descrizione: descCompleta,
      fatturaNumero: formManutInSede ? (formManutFattura || 'INTERNO-ODV') : formManutFattura,
      eseguitoDa: operatoreCorrente,
      eseguitaInSede: formManutInSede,
      sedeEsecuzione: formManutInSede ? formManutSede : undefined,
      ricambiUtilizzati: formManutRicambi.length > 0 ? formManutRicambi : undefined
    };

    onAggiornaManutenzioni([nuova, ...manutenzioni]);

    // 1. SCALATURA AUTOMATICA MAGAZZINO RICAMBI MEZZI
    if (formManutRicambi.length > 0) {
      const nuovoMagazzino = magazzinoParti.map((art) => {
        const usato = formManutRicambi.find((r) => r.articoloId === art.id);
        if (usato) {
          const nuovaGiacenza = Math.max(0, Number((art.giacenza - usato.quantita).toFixed(2)));
          return { ...art, giacenza: nuovaGiacenza };
        }
        return art;
      });
      salvaMagazzinoParti(nuovoMagazzino, `Scarico ricambi per intervento ${nuova.tipoIntervento} su mezzo ${nuova.mezzoSigla}`);
    }

    // 2. Aggiorna anche il km attuale del mezzo se maggiore
    const mezziAgg = mezzi.map((m) => {
      if (m.sigla === formManutMezzoSigla && nuova.chilometraggioAlTagliando > m.chilometraggioAttuale) {
        return { ...m, chilometraggioAttuale: nuova.chilometraggioAlTagliando };
      }
      return m;
    });
    onAggiornaMezzi(mezziAgg);

    setModaleNuovaManutenzioneAperta(false);

    const msgNotifica = formManutInSede
      ? `🔧 MANUTENZIONE IN SEDE: Registrato ${nuova.tipoIntervento} su ${nuova.mezzoSigla} presso ${formManutSede}${formManutRicambi.length > 0 ? ` (${formManutRicambi.length} ricambi scalati da magazzino)` : ''}`
      : `🔧 MANUTENZIONE ESTERNA: Registrato ${nuova.tipoIntervento} per ${nuova.mezzoSigla} c/o ${nuova.officinaEsecutrice} (€ ${nuova.costoTotale})`;

    onNotificaRadio?.(msgNotifica, 'sistema');
    if (!isAdmin) {
      inviaNotificaModificaAdmin(
        'mezzi',
        'Nuova manutenzione registrata',
        msgNotifica,
        operatoreCorrente
      );
    }

    if (formManutRicambi.length > 0) {
      avvisa(`✓ Manutenzione salvata! Scalati dal magazzino ${formManutRicambi.length} articoli per il mezzo ${nuova.mezzoSigla}.`);
    } else {
      avvisa(`Intervento di manutenzione registrato per ${nuova.mezzoSigla}.`);
    }
  };

  // Salva Dotazione Magazzino Mezzi (Nuova o Modifica)
  const handleSalvaDotazione = (e: React.FormEvent) => {
    e.preventDefault();
    const isEdit = Boolean(dotazioneInModifica);
    const nuovaDotazione: DotazioneMagazzinoMezzo = {
      id: dotazioneInModifica?.id || `dot-${Date.now()}`,
      mezzoSigla: formDotMezzoSigla,
      nomeOggetto: formDotNome.trim(),
      categoria: formDotCategoria || categorieDotazione[0] || 'Ossigeno & Respirazione',
      matricola: formDotMatricola.trim(),
      quantita: Math.max(1, Number(formDotQuantita) || 1),
      pressioneBar: formDotBar ? Number(formDotBar) : undefined,
      dataScadenzaRevisione: formDotScadenza,
      stato: formDotStato,
      note: formDotNote.trim()
    };

    if (isEdit && dotazioneInModifica) {
      onAggiornaMagazzinoMezzi(
        magazzinoMezzi.map((d) => (d.id === dotazioneInModifica.id ? nuovaDotazione : d))
      );
    } else {
      onAggiornaMagazzinoMezzi([nuovaDotazione, ...magazzinoMezzi]);
    }

    // Verifica immediata scadenza dotazione mezzo (bombole O2, estintori, collaudi)
    if (nuovaDotazione.dataScadenzaRevisione) {
      const dMs = new Date(nuovaDotazione.dataScadenzaRevisione).getTime();
      const diffGg = Math.ceil((dMs - Date.now()) / (1000 * 60 * 60 * 24));
      if (diffGg <= 30) {
        const mezzoMatch = mezzi.find((m) => m.sigla === nuovaDotazione.mezzoSigla);
        const isBombola = nuovaDotazione.categoria === 'Ossigeno & Respirazione' || nuovaDotazione.nomeOggetto.toLowerCase().includes('bombola');
        const isEstintore = nuovaDotazione.categoria === 'Antincendio' || nuovaDotazione.nomeOggetto.toLowerCase().includes('estintore');
        const alertDot: AlertManutenzioneProgrammata = {
          id: `dot-alert-${nuovaDotazione.id}`,
          mezzoSigla: nuovaDotazione.mezzoSigla,
          modello: mezzoMatch?.modello,
          targa: mezzoMatch?.targa,
          tipo: isBombola ? 'Revisione Bombola Ossigeno' : (isEstintore ? 'Controllo Estintore / Dotazione' : 'Altra Scadenza Mezzo'),
          dataScadenza: nuovaDotazione.dataScadenzaRevisione,
          giorniRimanenti: diffGg,
          scaduta: diffGg < 0,
          dettagli: `${nuovaDotazione.nomeOggetto}${nuovaDotazione.matricola ? ` (Matr: ${nuovaDotazione.matricola})` : ''} - Scadenza collaudo/revisione dotazione mezzo`,
          sedeStazionamento: mezzoMatch?.sedeStazionamento
        };
        inviaEmailScadenzeAutomatico([alertDot], `${isEdit ? 'Aggiornamento' : 'Inserimento'} dotazione con scadenza su ${nuovaDotazione.mezzoSigla}`, true);
      }
    }

    setModaleNuovaDotazioneAperta(false);
    setDotazioneInModifica(null);
    if (!isAdmin) {
      inviaNotificaModificaAdmin(
        'mezzi',
        isEdit ? 'Modifica dotazione mezzo' : 'Aggiornamento dotazioni mezzo',
        `${isEdit ? 'Modificata' : 'Aggiunta'} dotazione ${nuovaDotazione.nomeOggetto} (${nuovaDotazione.quantita} pz, cat. ${nuovaDotazione.categoria}) su mezzo ${nuovaDotazione.mezzoSigla}`,
        operatoreCorrente
      );
    }
    avvisa(
      isEdit
        ? `Dotazione "${nuovaDotazione.nomeOggetto}" aggiornata su ${nuovaDotazione.mezzoSigla}.`
        : `Dotazione "${nuovaDotazione.nomeOggetto}" aggiunta a ${nuovaDotazione.mezzoSigla}.`
    );
  };

  // Mezzi sempre ordinati in ordine alfanumerico A-Z e numerico crescente
  const mezziOrdinati: MezzoFlotta[] = useMemo(() => {
    return [...mezzi].sort((a: MezzoFlotta, b: MezzoFlotta) => a.sigla.localeCompare(b.sigla, 'it', { numeric: true, sensitivity: 'base' }));
  }, [mezzi]);

  // Mezzi filtrati (in ordine alfanumerico A-Z e numerico crescente)
  const mezziFiltrati: MezzoFlotta[] = mezziOrdinati.filter((m: MezzoFlotta) => {
    const matchTesto =
      !ricerca.trim() ||
      m.sigla.toLowerCase().includes(ricerca.toLowerCase()) ||
      m.targa.toLowerCase().includes(ricerca.toLowerCase()) ||
      m.modello.toLowerCase().includes(ricerca.toLowerCase()) ||
      m.sedeStazionamento.toLowerCase().includes(ricerca.toLowerCase());

    const matchTipo = filtroTipo === 'tutti' || String(m.tipo || '').trim().toLowerCase() === filtroTipo.trim().toLowerCase();
    const matchStato = filtroStato === 'tutti' || m.stato === filtroStato;
    const matchFlotta = filtroFlotta === 'tutti' || m.flotta === filtroFlotta;

    return matchTesto && matchTipo && matchStato && matchFlotta;
  });

  // Calcolo KPI Manutenzioni
  const totaleSpeseManutenzione = manutenzioni.reduce((acc, curr) => acc + (curr.costoTotale || 0), 0);

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5 animate-in fade-in duration-200">
      
      {/* Header Sezione 3 */}
      <div className="bg-slate-950 p-5 rounded-3xl border border-slate-800 shadow-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center shrink-0 shadow-lg shadow-amber-500/10">
            <Ambulance className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-amber-950 text-amber-300 border border-amber-700/50">
                Macro Categoria 3
              </span>
              <h2 className="text-xl font-black text-white uppercase tracking-wide">
                {useTitoloDatabase('mezzi', 'Database Mezzi, Flotta & Manutenzione')}
              </h2>
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              Gestione completa parco veicoli, inserimento, modifiche, messa fuori servizio con storico causali, manutenzioni periodiche e magazzino dotazioni di bordo.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              const defaultSede = sedi[0]?.nome || 'Massa (Le Jare)';
              setSedeTargetMultipla(defaultSede);
              const giaAssegnati = mezzi.filter((m) => m.sedeStazionamento === defaultSede).map((m) => m.sigla);
              setMezziSelezionatiMultipli(giaAssegnati);
              setModaleAssegnazioneMultiplaAperta(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-rose-300 border border-rose-500/50 font-black text-xs uppercase flex items-center gap-2 shadow-lg transition-transform active:scale-95 cursor-pointer"
            title="Assegna uno o più mezzi della flotta a una sezione territoriale"
          >
            <Building2 className="w-4 h-4 text-rose-400" />
            <span>Assegna Mezzi a Sezione Territoriale</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMezzoInModifica(null);
              setFormSigla(`T46${Math.floor(16 + Math.random() * 20)}`);
              setFormTarga('');
              setFormModello('');
              setFormAnno(getCurrentYearItaly());
              setFormTipo(tipologieSelectOptions[0]?.nome || TIPOLOGIE_MEZZO_DEFAULT[0].nome);
              setFormFlotta('vet');
              setFormKm(40000);
              setFormSede(sedi[0]?.nome || 'Massa (Le Jare)');
              setFormScadRevisione('2027-06-30');
              setFormScadAssicurazione('2027-01-31');
              setFormScadBollo('2027-04-30');
              setFormNoteMezzo('');
              setFormFotoDataUrl(undefined);
              setFormFotoNome(undefined);
              setFormFotoGalleriaAssetId(undefined);
              setErroreFotoMezzo(null);
              setModaleMezzoAperta(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase flex items-center gap-2 shadow-lg transition-transform active:scale-95 cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Nuovo Mezzo Associativo</span>
          </button>
        </div>
      </div>

      {/* Alert Notifica */}
      {notifica && (
        <div className="bg-emerald-950/80 border border-emerald-500 text-emerald-200 px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{notifica}</span>
        </div>
      )}

      {/* Sotto-Schede Sezione 3: tutte visibili sullo schermo senza scorrimento orizzontale */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1.5 sm:gap-2 pb-2 border-b border-slate-800">
        {canShowSubtab('flotta') && (
        <button
          type="button"
          onClick={() => setSottoTab('flotta')}
          className={`w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-left leading-tight transition-all cursor-pointer ${
            sottoTab === 'flotta'
              ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/30 border border-amber-400'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <Ambulance className="w-4 h-4 shrink-0" />
          <span className="break-words">1. {getTitoloSottosezione('mezzi', 'flotta', 'Flotta Mezzi', nomiSubCustom)} ({mezzi.length})</span>
        </button>
        )}

        {canShowSubtab('manutenzione') && (
        <button
          type="button"
          onClick={() => setSottoTab('manutenzione')}
          className={`w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-left leading-tight transition-all cursor-pointer ${
            sottoTab === 'manutenzione'
              ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/30 border border-amber-400'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <Wrench className="w-4 h-4 shrink-0" />
          <span className="break-words">2. {getTitoloSottosezione('mezzi', 'manutenzione', 'Manutenzione Mezzi & Tagliandi', nomiSubCustom)} ({manutenzioni.length})</span>
        </button>
        )}

        {canShowSubtab('dotazione') && (
        <button
          type="button"
          onClick={() => setSottoTab('dotazione')}
          className={`w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-left leading-tight transition-all cursor-pointer ${
            sottoTab === 'dotazione'
              ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/30 border border-amber-400'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <Package className="w-4 h-4 shrink-0" />
          <span className="break-words">3. {getTitoloSottosezione('mezzi', 'dotazione', 'Dotazione Mezzi', nomiSubCustom)} ({magazzinoMezzi.length})</span>
        </button>
        )}

        {canShowSubtab('magazzinoMezzi') && (
        <button
          type="button"
          onClick={() => setSottoTab('magazzinoMezzi')}
          className={`w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-left leading-tight transition-all cursor-pointer ${
            sottoTab === 'magazzinoMezzi'
              ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/30 border border-amber-400'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <Package className="w-4 h-4 shrink-0" />
          <span className="break-words">4. {getTitoloSottosezione('mezzi', 'magazzinoMezzi', 'Magazzino Mezzi', nomiSubCustom)} ({magazzinoParti.length})</span>
        </button>
        )}

        {canShowSubtab('consumi') && (
        <button
          type="button"
          onClick={() => setSottoTab('consumi')}
          className={`w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-left leading-tight transition-all cursor-pointer ${
            sottoTab === 'consumi'
              ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/30 border border-amber-400 font-black'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <Fuel className={`w-4 h-4 shrink-0 ${sottoTab === 'consumi' ? 'text-slate-950' : 'text-amber-400'}`} />
          <span className="break-words">5. {getTitoloSottosezione('mezzi', 'consumi', 'Consumi & Costo KM', nomiSubCustom)} ({rifornimenti.length})</span>
        </button>
        )}

        {canShowSubtab('checklist') && (
        <button
          type="button"
          onClick={() => setSottoTab('checklist')}
          className={`w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-left leading-tight transition-all cursor-pointer ${
            sottoTab === 'checklist'
              ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/30 border border-amber-400 font-black'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <ClipboardCheck className={`w-4 h-4 shrink-0 ${sottoTab === 'checklist' ? 'text-slate-950' : 'text-amber-400'}`} />
          <span className="break-words">6. {getTitoloSottosezione('mezzi', 'checklist', 'Checklist Inizio Turno', nomiSubCustom)} ({templatesChecklist.length})</span>
        </button>
        )}

        {canShowSubtab('tipologie') && (
        <button
          type="button"
          onClick={() => setSottoTab('tipologie')}
          className={`w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-left leading-tight transition-all cursor-pointer ${
            sottoTab === 'tipologie'
              ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/30 border border-amber-400 font-black'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <Tags className={`w-4 h-4 shrink-0 ${sottoTab === 'tipologie' ? 'text-slate-950' : 'text-amber-400'}`} />
          <span className="break-words">7. {getTitoloSottosezione('mezzi', 'tipologie', 'Tipologia Mezzo', nomiSubCustom)} ({tipologieMezzo.length})</span>
        </button>
        )}

        {canShowSubtab('guasti') && (
        <button
          type="button"
          onClick={() => setSottoTab('guasti')}
          className={`w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-left leading-tight transition-all cursor-pointer ${
            sottoTab === 'guasti'
              ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 border border-rose-400 font-black'
              : guastiApertiCount > 0
              ? 'bg-rose-950/50 text-rose-200 hover:text-white border border-rose-600/60'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <ShieldAlert className={`w-4 h-4 shrink-0 ${sottoTab === 'guasti' ? 'text-white' : 'text-rose-400'}`} />
          <span className="break-words">
            8. {getTitoloSottosezione('mezzi', 'guasti', 'Guasti & Sinistri', nomiSubCustom)} ({guastiApertiCount > 0 ? `${guastiApertiCount} aperti` : guastiMezzi.length})
          </span>
        </button>
        )}

        {canShowSubtab('pagamentiCarburante') && (
        <button
          type="button"
          onClick={() => setSottoTab('pagamentiCarburante')}
          className={`w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-left leading-tight transition-all cursor-pointer ${
            sottoTab === 'pagamentiCarburante'
              ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30 border border-emerald-400 font-black'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <CreditCard className={`w-4 h-4 shrink-0 ${sottoTab === 'pagamentiCarburante' ? 'text-slate-950' : 'text-emerald-400'}`} />
          <span className="break-words">
            9. {getTitoloSottosezione('mezzi', 'pagamentiCarburante', 'Pagamenti Carburante', nomiSubCustom)} ({metodiPagamentoCarburante.filter((m) => m.attivo).length})
          </span>
        </button>
        )}

        {canShowSubtab('galleriaMezzi') && (
        <button
          type="button"
          onClick={() => setSottoTab('galleriaMezzi')}
          className={`w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-left leading-tight transition-all cursor-pointer ${
            sottoTab === 'galleriaMezzi'
              ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/30 border border-amber-400 font-black'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <ImageIcon className={`w-4 h-4 shrink-0 ${sottoTab === 'galleriaMezzi' ? 'text-slate-950' : 'text-amber-400'}`} />
          <span className="break-words">
            11. {getTitoloSottosezione('mezzi', 'galleriaMezzi', 'Galleria Foto Mezzi', nomiSubCustom)} ({galleriaMezziItems.length})
          </span>
        </button>
        )}

        {canShowSubtab('documentiMezzi') && (
        <button
          type="button"
          onClick={() => {
            setFiltroDocMezzoId('tutti');
            setSottoTab('documentiMezzi');
          }}
          className={`w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-left leading-tight transition-all cursor-pointer ${
            sottoTab === 'documentiMezzi'
              ? 'bg-sky-500 text-slate-950 shadow-lg shadow-sky-500/30 border border-sky-400 font-black'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <FileText className={`w-4 h-4 shrink-0 ${sottoTab === 'documentiMezzi' ? 'text-slate-950' : 'text-sky-400'}`} />
          <span className="break-words">
            12. {getTitoloSottosezione('mezzi', 'documentiMezzi', 'Documenti Mezzi', nomiSubCustom)} ({documentiMezziItems.length})
          </span>
        </button>
        )}
      </div>

      {/* ===================================================================== */}
      {/* 1. SOTTO-TAB: FLOTTA MEZZI & STATO OPERATIVO                           */}
      {/* ===================================================================== */}
      {sottoTab === 'flotta' && (
        <div className="space-y-4">
          {/* Filtri */}
          <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 flex flex-col md:flex-row items-center justify-between gap-3">
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
              <input
                type="text"
                placeholder="Cerca sigla (es. T4606), targa, modello..."
                value={ricerca}
                onChange={(e) => setRicerca(e.target.value)}
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex items-center gap-2 w-full md:w-auto flex-wrap justify-end">
              <select
                value={filtroFlotta}
                onChange={(e) => setFiltroFlotta(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none"
              >
                <option value="tutti">Tutte le Flotte</option>
                <option value="vet">🐾 Emergenza & Veterinario</option>
                <option value="pc">🌲 Protezione Civile</option>
              </select>

              <select
                value={filtroTipo}
                onChange={(e) => setFiltroTipo(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none"
                title="Filtra per Tipologia Mezzo"
              >
                <option value="tutti">Tutte le Tipologie Mezzo</option>
                {tipologieSelectOptions.map((t) => (
                  <option key={t.id} value={t.nome}>
                    {t.icona || '🚑'} {t.nome}
                  </option>
                ))}
              </select>

              <select
                value={filtroStato}
                onChange={(e) => setFiltroStato(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none"
              >
                <option value="tutti">Tutti gli Stati</option>
                <option value="Operativo">Solo Operativi</option>
                <option value="Fuori Servizio">Fuori Servizio</option>
                <option value="In Manutenzione">In Manutenzione</option>
              </select>
            </div>
          </div>

          {/* Elenco Card Mezzi */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {mezziFiltrati.map((m) => {
              const isOperativo = m.stato === 'Operativo';
              const isFuori = m.stato === 'Fuori Servizio' || m.stato === 'In Manutenzione';
              const fotoMezzoSrc =
                m.fotoDataUrl ||
                (m.fotoGalleriaAssetId
                  ? galleriaMezziStore.getById(m.fotoGalleriaAssetId, galleriaMezziItems)?.dataUrl
                  : undefined);
              const docsMezzo = documentiMezziItems.filter((d) => d.mezzoId === m.id);
              const docsCount = docsMezzo.length;
              const hasLibretto = docsMezzo.some((d) => d.categoria === 'Libretto di Circolazione');

              return (
                <div
                  key={m.id}
                  className={`bg-slate-950 rounded-2xl border p-4 shadow-xl flex flex-col justify-between gap-3 transition-all ${
                    isFuori
                      ? 'border-red-500/50 bg-red-950/10'
                      : 'border-slate-800 hover:border-amber-500/50'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-black text-lg text-amber-400 bg-slate-900 px-2.5 py-1 rounded-xl border border-slate-700">
                        {m.sigla}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                        isOperativo
                          ? 'bg-emerald-950 text-emerald-300 border-emerald-700/50'
                          : 'bg-red-950 text-red-300 border-red-700/50 animate-pulse'
                      }`}>
                        {m.stato}
                      </span>
                    </div>

                    {fotoMezzoSrc && (
                      <button
                        type="button"
                        onClick={() =>
                          setAnteprimaFotoMezzo({
                            src: fotoMezzoSrc,
                            titolo: `${m.sigla} — ${m.modello}`,
                            sottotitolo: `Targa: ${m.targa}${m.fotoNome ? ` • ${m.fotoNome}` : ''}`
                          })
                        }
                        className="group relative w-full h-32 rounded-xl overflow-hidden bg-slate-900 border border-slate-800 hover:border-amber-500/60 transition-colors cursor-pointer"
                        title="Clicca per ingrandire la foto del mezzo"
                      >
                        <img
                          src={fotoMezzoSrc}
                          alt={`Foto mezzo ${m.sigla}`}
                          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/35 transition-colors flex items-center justify-center">
                          <Eye className="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow" />
                        </div>
                      </button>
                    )}

                    <div>
                      <div className="text-xs font-black text-white">{m.modello}</div>
                      <div className="text-[11px] text-slate-400 font-mono">Targa: {m.targa} • Anno {m.annoImmatricolazione}</div>
                      <div className="text-[10px] text-amber-300/90 mt-1 font-bold flex items-center gap-1">
                        <span>{getIconaTipologiaMezzo(m.tipo, tipologieMezzo)}</span>
                        <span>{m.tipo}</span>
                      </div>
                    </div>

                    {isFuori && m.motivoFuoriServizio && (
                      <div className="p-2.5 rounded-xl bg-red-950/60 border border-red-800 text-[11px] text-red-200">
                        <div className="font-black text-red-400 flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Motivo Fuori Servizio:
                        </div>
                        <div className="mt-0.5">{m.motivoFuoriServizio}</div>
                        {m.dataSegnalazione && (
                          <div className="text-[9px] text-red-300/70 mt-1">
                            Segnalato da {m.operatoreSegnalazione || 'Centrale'} il {m.dataSegnalazione}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="space-y-1 pt-2 border-t border-slate-800 text-[11px] text-slate-400">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1"><Gauge className="w-3 h-3 text-amber-400" /> Km Attuali:</span>
                        <strong className="text-white font-mono">{m.chilometraggioAttuale.toLocaleString('it-IT')} km</strong>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1"><Building2 className="w-3 h-3 text-rose-400" /> Sede:</span>
                        <button
                          type="button"
                          onClick={() => {
                            setMezzoPerAssegnazioneSede(m);
                            setSedeSceltaSingola(m.sedeStazionamento || (sedi[0]?.nome ?? 'Massa (Le Jare)'));
                            setModaleAssegnaSedeAperta(true);
                          }}
                          className="text-rose-300 hover:text-white font-bold underline decoration-rose-500/50 truncate max-w-[130px] cursor-pointer text-right"
                          title="Clicca per assegnare questo mezzo a una sezione territoriale diversa"
                        >
                          {m.sedeStazionamento || 'Non Assegnata'} ✏️
                        </button>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1"><Calendar className="w-3 h-3 text-emerald-400" /> Revisione:</span>
                        <span className="text-slate-300 font-mono">{m.scadenzaRevisione}</span>
                      </div>
                      <div className="flex items-center justify-between pt-0.5">
                        <span className="flex items-center gap-1"><FileText className="w-3 h-3 text-sky-400" /> Documenti PDF:</span>
                        <button
                          type="button"
                          onClick={() => setMezzoPerDocumenti(m)}
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border transition-colors cursor-pointer ${
                            docsCount > 0
                              ? 'bg-sky-950/80 border-sky-500/40 text-sky-300 hover:bg-sky-900'
                              : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-sky-300 hover:border-sky-500/40'
                          }`}
                          title="Gestisci libretto e documenti PDF del mezzo"
                        >
                          {docsCount > 0
                            ? `${docsCount} PDF${hasLibretto ? ' · Libretto' : ''}`
                            : '+ Carica PDF'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Pulsanti Azioni */}
                  <div className="flex items-center gap-1.5 pt-2 border-t border-slate-800">
                    {isOperativo ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMezzoDaMettereFuoriServizio(m);
                          setMotivoFuoriServizio('Guasto Meccanico');
                          setDettaglioFuoriServizio('');
                        }}
                        className="flex-1 py-1.5 px-2 rounded-xl bg-red-950 hover:bg-red-900 text-red-300 border border-red-800 font-bold text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer"
                        title="Segnala Mezzo Fuori Servizio"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>Fuori Servizio</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => reintegraMezzo(m)}
                        className="flex-1 py-1.5 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1 shadow-md transition-colors cursor-pointer"
                        title="Reintegra Mezzo Operativo"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reintegra</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setMezzoPerDocumenti(m)}
                      className={`px-2 py-1.5 rounded-xl border text-[10px] font-black flex items-center gap-1 transition-colors cursor-pointer ${
                        docsCount > 0
                          ? 'bg-sky-950 hover:bg-sky-900 text-sky-300 border-sky-500/50'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                      }`}
                      title="Libretto e Documenti PDF del Mezzo"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span className="font-mono">{docsCount}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMezzoPerAssegnazioneSede(m);
                        setSedeSceltaSingola(m.sedeStazionamento || (sedi[0]?.nome ?? 'Massa (Le Jare)'));
                        setModaleAssegnaSedeAperta(true);
                      }}
                      className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-rose-300 border border-slate-700 transition-colors cursor-pointer"
                      title="Assegna a Sezione Territoriale"
                    >
                      <Building2 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMezzoInModifica(m);
                        setFormSigla(m.sigla);
                        setFormTarga(m.targa);
                        setFormModello(m.modello);
                        setFormAnno(m.annoImmatricolazione);
                        setFormTipo(m.tipo);
                        setFormFlotta(m.flotta);
                        setFormKm(m.chilometraggioAttuale);
                        setFormSede(m.sedeStazionamento);
                        setFormScadRevisione(m.scadenzaRevisione);
                        setFormScadAssicurazione(m.scadenzaAssicurazione);
                        setFormScadBollo(m.scadenzaBollo);
                        setFormNoteMezzo(m.note || '');
                        const resolvedAsset = m.fotoGalleriaAssetId
                          ? galleriaMezziStore.getById(m.fotoGalleriaAssetId, galleriaMezziItems)
                          : undefined;
                        setFormFotoDataUrl(m.fotoDataUrl || resolvedAsset?.dataUrl);
                        setFormFotoNome(m.fotoNome || resolvedAsset?.nome);
                        setFormFotoGalleriaAssetId(m.fotoGalleriaAssetId || resolvedAsset?.id);
                        setErroreFotoMezzo(null);
                        setModaleMezzoAperta(true);
                      }}
                      className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors cursor-pointer"
                      title="Modifica Dati Mezzo"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 2. SOTTO-TAB: MANUTENZIONE MEZZI & TAGLIANDI                           */}
      {/* ===================================================================== */}
      {sottoTab === 'manutenzione' && (
        <div className="space-y-4">
          <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-white uppercase flex items-center gap-2">
                <Wrench className="w-4 h-4 text-amber-400" />
                <span>Registro Storico Manutenzioni & Tagliandi</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Archivio degli interventi di officina, tagliandi ordinari, revisioni ministeriali, sostituzione pneumatici e spese sostenute.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <div className="text-right">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Totale Spese Manutenzione</span>
                <span className="text-sm font-black text-amber-400 font-mono">€ {totaleSpeseManutenzione.toLocaleString('it-IT', { minimumFractionDigits: 2 })}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setManutenzioneInModifica(null);
                  setFormManutMezzoSigla(mezzi[0]?.sigla || 'T4606');
                  setFormManutTipo('Tagliando Ordinario');
                  setFormManutData(formatISODateItaly());
                  setFormManutKm(110000);
                  setFormManutInSede(false);
                  setFormManutSede(sedi[0]?.nome || 'Sede Operativa H24 & Autoparco Massa (Le Jare)');
                  setFormManutOfficina('Officina AutoMassa Srl');
                  setFormManutCosto(380);
                  setFormManutDescrizione('');
                  setFormManutFattura('');
                  setFormManutRicambi([]);
                  setParteSelezionataId('');
                  setQuantitaParteDaUsare(1);
                  setModaleNuovaManutenzioneAperta(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase flex items-center gap-1.5 shadow-md active:scale-95 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Registra Intervento</span>
              </button>
            </div>
          </div>

          {/* ========================================================================= */}
          {/* SCADENZARIO REVISIONI, TAGLIANDI & ASSICURAZIONI (CON AVVISO EMAIL 15 GG) */}
          {/* ========================================================================= */}
          <div className="bg-slate-900/90 p-4 sm:p-5 rounded-2xl border-2 border-amber-500/40 shadow-xl space-y-4">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 pb-3 border-b border-slate-800">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950">
                    Scadenzario Programmato Flotta
                  </span>
                  <span className={`text-xs font-mono font-black px-2 py-0.5 rounded-full ${
                    avvisiUrgenti15Gg.length > 0
                      ? 'bg-rose-950 text-rose-300 border border-rose-700 animate-pulse'
                      : 'bg-emerald-950 text-emerald-300 border border-emerald-700/60'
                  }`}>
                    {avvisiUrgenti15Gg.length} {avvisiUrgenti15Gg.length === 1 ? 'scadenza urgente' : 'scadenze urgenti'} (≤ {regolaNotifica.giorniSogliaNotificaEmail} giorni)
                  </span>
                  <span className="text-xs text-slate-400 font-mono">
                    Totale scadenze a {regolaNotifica.giorniPreavvisoScadenzario} gg: <strong className="text-white">{avvisiManutenzione.length}</strong>
                  </span>
                </div>
                <h4 className="text-sm font-black text-white uppercase tracking-wide">
                  Revisioni Ministeriali, Tagliandi & Polizze in Scadenza con Notifica Email Automatica
                </h4>
              </div>

              {/* Azioni Rapide Email & Filtro Urgenza */}
              <div className="flex items-center gap-2 flex-wrap w-full lg:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => setFiltroUrgenza15Gg(!filtroUrgenza15Gg)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                    filtroUrgenza15Gg
                      ? 'bg-rose-500 text-slate-950 border-rose-400 font-black'
                      : 'bg-slate-950 text-slate-300 border-slate-700 hover:text-white'
                  }`}
                >
                  {filtroUrgenza15Gg
                    ? `Mostra Tutte (≤ ${regolaNotifica.giorniPreavvisoScadenzario} gg)`
                    : `Filtra Solo Urgenti (≤ ${regolaNotifica.giorniSogliaNotificaEmail} gg)`}
                </button>

                <button
                  type="button"
                  disabled={invioEmailScadenzeInCorso || avvisiManutenzione.length === 0}
                  onClick={async () => {
                    const elenco = filtroUrgenza15Gg ? avvisiUrgenti15Gg : avvisiManutenzione;
                    if (elenco.length === 0) {
                      avvisa('Nessuna scadenza presente da inviare.');
                      return;
                    }
                    await inviaEmailScadenzeAutomatico(
                      elenco,
                      `Invio manuale riepilogo scadenze flotta veicoli (${elenco.length} veicoli)`,
                      true
                    );
                    avvisa(`✓ Report scadenze flotta inviato a mezzi@croceoro.org e presidenza@croceoro.org (${elenco.length} scadenze).`);
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white font-black text-xs uppercase flex items-center gap-1.5 shadow transition-transform active:scale-95 cursor-pointer"
                  title="Invia automaticamente per email a mezzi@croceoro.org e presidenza@croceoro.org il riepilogo di tutti i veicoli in scadenza o scaduti"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{invioEmailScadenzeInCorso ? 'Invio in corso...' : 'Invia Email Scadenze a mezzi@ & presidenza@'}</span>
                </button>
              </div>
            </div>

            {/* RIGA EDITABILE REGOLA NOTIFICA SCADENZA MEZZI (Solo Amministratore e Consiglio Direttivo, escluso Operatore Centrale) */}
            <div className={`p-3.5 rounded-xl border space-y-2.5 text-xs ${
              canEditRegolaNotificaScadenze
                ? 'bg-slate-950 border-amber-500/40'
                : 'bg-slate-950/70 border-slate-800'
            }`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-amber-300 uppercase tracking-wide text-[11px]">
                  {canEditRegolaNotificaScadenze ? (
                    <Edit2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                  <span>Regola di Notifica Scadenza Mezzi (Riga Editabile)</span>
                </div>

                {canEditRegolaNotificaScadenze ? (
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-950/80 text-emerald-300 border border-emerald-700/50">
                    Modifica abilitata (ogni cambio notifica Responsabile Mezzi e Presidente)
                  </span>
                ) : (
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-slate-900 text-slate-400 border border-slate-700 flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    <span>Sola lettura • Modificabile solo da Amministratore e Consiglio Direttivo</span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-end">
                <div className="lg:col-span-5">
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    Comando / Testo Regola Notifica Scadenza Mezzi
                  </label>
                  <input
                    type="text"
                    disabled={!canEditRegolaNotificaScadenze}
                    value={editRegolaTestuale}
                    onChange={(e) => setEditRegolaTestuale(e.target.value)}
                    placeholder="Descrivi la regola attiva di notifica scadenze..."
                    className={`w-full px-3 py-1.5 rounded-lg border text-xs focus:outline-none ${
                      canEditRegolaNotificaScadenze
                        ? 'bg-slate-900 border-slate-700 text-white focus:border-amber-400'
                        : 'bg-slate-900/50 border-slate-800 text-slate-400 cursor-not-allowed'
                    }`}
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    Soglia Email (gg)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    disabled={!canEditRegolaNotificaScadenze}
                    value={editRegolaGiorniSoglia}
                    onChange={(e) => {
                      const v = Math.max(1, Math.min(365, Number(e.target.value) || 1));
                      setEditRegolaGiorniSoglia(v);
                      if (editRegolaGiorniScadenzario < v) setEditRegolaGiorniScadenzario(v);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-mono font-bold focus:outline-none ${
                      canEditRegolaNotificaScadenze
                        ? 'bg-slate-900 border-slate-700 text-amber-300 focus:border-amber-400'
                        : 'bg-slate-900/50 border-slate-800 text-slate-400 cursor-not-allowed'
                    }`}
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    Scadenzario (gg)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    disabled={!canEditRegolaNotificaScadenze}
                    value={editRegolaGiorniScadenzario}
                    onChange={(e) => setEditRegolaGiorniScadenzario(Math.max(editRegolaGiorniSoglia, Math.min(365, Number(e.target.value) || 30)))}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-mono font-bold focus:outline-none ${
                      canEditRegolaNotificaScadenze
                        ? 'bg-slate-900 border-slate-700 text-cyan-300 focus:border-amber-400'
                        : 'bg-slate-900/50 border-slate-800 text-slate-400 cursor-not-allowed'
                    }`}
                  />
                </div>

                <div className="lg:col-span-3 flex items-center gap-2">
                  <div className="flex-1">
                    <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                      Modalità Invio
                    </label>
                    <select
                      disabled={!canEditRegolaNotificaScadenze}
                      value={editRegolaAutoAttiva ? 'auto' : 'manuale'}
                      onChange={(e) => setEditRegolaAutoAttiva(e.target.value === 'auto')}
                      className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-bold focus:outline-none ${
                        canEditRegolaNotificaScadenze
                          ? 'bg-slate-900 border-slate-700 text-white focus:border-amber-400 cursor-pointer'
                          : 'bg-slate-900/50 border-slate-800 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      <option value="auto">Automatica + Email</option>
                      <option value="manuale">Solo Invio Manuale</option>
                    </select>
                  </div>

                  {canEditRegolaNotificaScadenze && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSalvaRegolaNotificaScadenze(false)}
                        className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase transition-colors cursor-pointer shadow"
                        title="Salva la nuova regola e notifica Responsabile Mezzi e Presidente"
                      >
                        {salvataggioRegolaConfermato ? 'Salvata!' : 'Salva Regola'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSalvaRegolaNotificaScadenze(true)}
                        className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold transition-colors cursor-pointer"
                        title="Ripristina regola predefinita (15 gg / 30 gg)"
                      >
                        Default
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {regolaNotifica.ultimoAggiornamentoDa && (
                <div className="text-[10px] text-slate-400 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
                  <span>
                    Ultima modifica: <strong className="text-slate-200">{regolaNotifica.ultimoAggiornamentoDa}</strong>
                    {regolaNotifica.ultimoAggiornamentoCarica ? ` (${regolaNotifica.ultimoAggiornamentoCarica})` : ''}
                    {regolaNotifica.ultimoAggiornamentoDataOra ? ` • ${regolaNotifica.ultimoAggiornamentoDataOra}` : ''}
                  </span>
                  <span className="text-emerald-400 font-semibold">✓ Responsabile Mezzi e Presidente notificati</span>
                </div>
              )}
            </div>

            {/* Box Configurazione Email Responsabile Parco Mezzi & Presidenza */}
            <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-2.5 text-xs">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-slate-200 font-bold">
                  <Mail className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Destinatari Avviso Automatico Parco Mezzi & Scadenze:</span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-full bg-blue-950/80 border border-blue-600/50 text-blue-300 font-mono text-[11px] font-bold">
                    Responsabile Mezzi: mezzi@croceoro.org
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-purple-950/80 border border-purple-600/50 text-purple-300 font-mono text-[11px] font-bold">
                    Presidenza: presidenza@croceoro.org
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                <p className="text-[11px] text-slate-400">
                  Gli avvisi singoli e cumulativi per scadenze entro {regolaNotifica.giorniSogliaNotificaEmail} giorni vengono inviati contemporaneamente a entrambi i referenti associativi ({regolaNotifica.invioAutomaticoAttivo ? 'invio automatico attivo' : 'invio solo manuale'}).
                </p>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <input
                    type="text"
                    value={emailResponsabileMezzi}
                    onChange={(e) => setEmailResponsabileMezzi(e.target.value)}
                    placeholder="mezzi@croceoro.org, presidenza@croceoro.org"
                    className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white focus:outline-none focus:border-amber-400 w-full sm:w-80"
                    title="Indirizzi email destinatari (separati da virgola)"
                  />
                  <button
                    type="button"
                    onClick={handleSalvaEmailResponsabile}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase transition-colors shrink-0 cursor-pointer"
                  >
                    {salvataggioEmailConfermato ? 'Salvato!' : 'Salva'}
                  </button>
                  <button
                    type="button"
                    onClick={handleRipristinaEmailPredefinite}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold transition-colors shrink-0 cursor-pointer"
                    title="Ripristina a mezzi@croceoro.org e presidenza@croceoro.org"
                  >
                    Ripristina
                  </button>
                </div>
              </div>
            </div>

            {/* Griglia Card Scadenze */}
            {(() => {
              const elencoVisualizzato = filtroUrgenza15Gg ? avvisiUrgenti15Gg : avvisiManutenzione;
              if (elencoVisualizzato.length === 0) {
                return (
                  <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-center text-xs text-slate-400">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 mx-auto mb-1" />
                    Nessun intervento di manutenzione, tagliando o revisione in scadenza {filtroUrgenza15Gg ? `entro i prossimi ${regolaNotifica.giorniSogliaNotificaEmail} giorni` : `entro i prossimi ${regolaNotifica.giorniPreavvisoScadenzario} giorni`}. Tutti i mezzi risultano in regola.
                  </div>
                );
              }
              return (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {elencoVisualizzato.map((a) => {
                    const isUrgentissima = a.giorniRimanenti <= regolaNotifica.giorniSogliaNotificaEmail;
                    return (
                      <div
                        key={a.id}
                        className={`p-3.5 rounded-2xl border-2 flex flex-col justify-between gap-2.5 transition-all shadow-md ${
                          a.scaduta
                            ? 'bg-rose-950/60 border-rose-600'
                            : isUrgentissima
                            ? 'bg-amber-950/50 border-amber-500'
                            : 'bg-slate-950 border-slate-800'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-black text-sm text-amber-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-700">
                              🚑 {a.mezzoSigla}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase font-mono ${
                              a.scaduta
                                ? 'bg-rose-600 text-white animate-pulse'
                                : a.giorniRimanenti <= 7
                                ? 'bg-amber-500 text-slate-950 font-black animate-pulse'
                                : isUrgentissima
                                ? 'bg-amber-950 text-amber-300 border border-amber-700'
                                : 'bg-slate-800 text-slate-300'
                            }`}>
                              {a.scaduta ? 'SCADUTA' : `${a.giorniRimanenti} gg rimasti`}
                            </span>
                          </div>

                          <div className="text-xs font-black text-white">{a.tipo}</div>
                          <div className="text-[11px] text-slate-400">
                            Scadenza: <strong className="text-slate-200 font-mono">{a.dataScadenza}</strong>
                            {a.targa && <span className="ml-1 text-slate-500 font-mono">({a.targa})</span>}
                          </div>
                          <div className="text-[11px] text-slate-300 line-clamp-2">{a.dettagli}</div>
                          {a.sedeStazionamento && (
                            <div className="text-[10px] text-slate-400 flex items-center gap-1">
                              <Building2 className="w-3 h-3 text-slate-500" />
                              <span>{a.sedeStazionamento}</span>
                            </div>
                          )}
                        </div>

                        <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                          <span className="text-[10px] text-slate-400 font-mono truncate max-w-[150px]">
                            {a.officina || 'Da prenotare'}
                          </span>

                          <button
                            type="button"
                            disabled={invioEmailScadenzeInCorso}
                            onClick={async () => {
                              await inviaEmailScadenzeAutomatico(
                                [a],
                                `Avviso scadenza ${a.tipo} per il veicolo ${a.mezzoSigla} (${a.targa || 'N.D.'})`,
                                true
                              );
                              avvisa(`✓ Email per ${a.mezzoSigla} (${a.tipo}) inviata a mezzi@croceoro.org e presidenza@croceoro.org`);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-blue-900/60 hover:bg-blue-800 disabled:opacity-50 text-blue-200 border border-blue-700 text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                            title="Invia avviso immediato a mezzi@croceoro.org e presidenza@croceoro.org"
                          >
                            <Mail className="w-3 h-3 text-blue-400" />
                            <span>Invia Email</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          {/* Richieste di Modifica / Rimozione Fatture Tagliandi (Admin / Tesoriere vs Operatori Mezzi) */}
          {(() => {
            const pendenti = richiesteFatture.filter((r) => r.stato === 'in_attesa');
            const recenti = richiesteFatture.filter((r) => r.stato !== 'in_attesa').slice(0, 4);
            if (pendenti.length === 0 && recenti.length === 0) return null;
            return (
              <div className="bg-slate-900/90 p-4 rounded-2xl border border-amber-500/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-400" />
                    <h4 className="text-xs font-black text-white uppercase tracking-wide">
                      Richieste Modifica / Rimozione Fatture Tagliandi ({pendenti.length} in attesa)
                    </h4>
                  </div>
                  <span className="text-[10px] font-bold text-slate-400">
                    {puoGestireFattureAutonomamente
                      ? 'Amministratore / Tesoriere: puoi approvare, attuare o rifiutare le richieste'
                      : 'Esito valutato da Amministratore o Tesoriere'}
                  </span>
                </div>

                {pendenti.length > 0 && (
                  <div className="space-y-2">
                    {pendenti.map((req) => (
                      <div key={req.id} className="p-3 rounded-xl bg-slate-950 border border-amber-500/30 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                              req.azione === 'rimozione'
                                ? 'bg-rose-950/70 text-rose-300 border-rose-700'
                                : 'bg-blue-950/70 text-blue-300 border-blue-700'
                            }`}>
                              Richiesta {req.azione === 'rimozione' ? 'Rimozione' : 'Modifica'}
                            </span>
                            <span className="font-bold text-white">{req.richiedenteNome}</span>
                            <span className="text-[10px] text-slate-400">{req.dataRichiesta}</span>
                          </div>
                          <span className="text-[10px] font-mono text-amber-300 font-bold">
                            {req.elementi.length} fattura/e coinvolte
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {req.elementi.map((el) => (
                            <span key={el.id} className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-200 font-mono">
                              {el.codice || el.id} — {el.descrizione}{typeof el.importo === 'number' ? ` (€ ${el.importo.toFixed(2)})` : ''}
                            </span>
                          ))}
                        </div>
                        <p className="text-[11px] text-slate-300">
                          <strong className="text-slate-400">Motivazione:</strong> {req.motivazione}
                          {req.dettagliModificaRichiesta && (
                            <>
                              {' • '}
                              <strong className="text-slate-400">Dettagli modifica:</strong> {req.dettagliModificaRichiesta}
                            </>
                          )}
                        </p>
                        {puoGestireFattureAutonomamente && (
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                            <input
                              type="text"
                              value={noteDecisioneMap[req.id] || ''}
                              onChange={(e) => setNoteDecisioneMap((prev) => ({ ...prev, [req.id]: e.target.value }))}
                              placeholder="Note decisione (opzionale)..."
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                            />
                            <button
                              type="button"
                              onClick={() => gestisciDecisioneRichiestaFattura(req, 'approvata')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] uppercase cursor-pointer"
                            >
                              ✓ Approva e Attua
                            </button>
                            <button
                              type="button"
                              onClick={() => gestisciDecisioneRichiestaFattura(req, 'rifiutata')}
                              className="px-3 py-1.5 rounded-lg bg-rose-700/80 hover:bg-rose-600 text-white font-bold text-[11px] uppercase cursor-pointer"
                            >
                              ✕ Rifiuta
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {recenti.length > 0 && (
                  <div className="pt-2 border-t border-slate-800 space-y-1">
                    <div className="text-[10px] font-bold uppercase text-slate-500">Ultime richieste gestite</div>
                    {recenti.map((req) => (
                      <div key={req.id} className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 bg-slate-950/60 px-2.5 py-1.5 rounded-lg">
                        <span>
                          <strong className={req.stato === 'approvata' ? 'text-emerald-400' : 'text-rose-400'}>
                            {req.stato === 'approvata' ? 'APPROVATA' : 'RIFIUTATA'}
                          </strong>
                          {' • '}{req.azione.toUpperCase()} ({req.elementi.length} fatt.) • {req.richiedenteNome}
                        </span>
                        <span className="text-[10px]">
                          Gestita da {req.gestitaDa || 'Admin/Tesoriere'} ({req.dataGestione || req.dataRichiesta})
                          {req.noteDecisione ? ` — ${req.noteDecisione}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Barra selezione multipla fatture tagliandi */}
          {selectedManutIds.length > 0 && (
            <div className="bg-slate-900 border border-amber-500/40 rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-amber-300">
                {selectedManutIds.length} fattura/e tagliandi selezionata/e
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => eliminaManutenzioniAutonomamente(selectedManutIds)}
                  className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px] uppercase flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Rimuovi Selezionate ({selectedManutIds.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedManutIds([])}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-[11px] cursor-pointer"
                >
                  Deseleziona
                </button>
              </div>
            </div>
          )}

          {/* Tabella Manutenzioni */}
          <div className="bg-slate-950 rounded-2xl border border-slate-800 overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900/90 text-slate-400 uppercase text-[10px] font-black border-b border-slate-800">
                    <th className="py-3 px-3 w-8 text-center">
                      <input
                        type="checkbox"
                        checked={manutenzioni.length > 0 && selectedManutIds.length === manutenzioni.length}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedManutIds(manutenzioni.map((m) => m.id));
                          else setSelectedManutIds([]);
                        }}
                        className="rounded border-slate-600 bg-slate-950 text-amber-500 cursor-pointer"
                        title="Seleziona tutte le fatture tagliandi"
                      />
                    </th>
                    <th className="py-3 px-4">Mezzo</th>
                    <th className="py-3 px-4">Data & Km</th>
                    <th className="py-3 px-4">Tipologia Intervento</th>
                    <th className="py-3 px-4">Officina Esecutrice</th>
                    <th className="py-3 px-4">Descrizione Lavori</th>
                    <th className="py-3 px-4 font-mono">Costo (€)</th>
                    <th className="py-3 px-4">Fattura</th>
                    <th className="py-3 px-4 text-right">Azioni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {manutenzioni.map((man) => {
                    const checked = selectedManutIds.includes(man.id);
                    return (
                    <tr key={man.id} className={`hover:bg-slate-900/50 transition-colors ${checked ? 'bg-amber-950/20' : ''}`}>
                      <td className="py-3 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedManutIds((prev) => Array.from(new Set([...prev, man.id])));
                            else setSelectedManutIds((prev) => prev.filter((id) => id !== man.id));
                          }}
                          className="rounded border-slate-600 bg-slate-950 text-amber-500 cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-mono font-black text-amber-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-700">
                          {man.mezzoSigla}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-white">{man.dataIntervento}</div>
                        <div className="text-[11px] text-slate-400 font-mono">{man.chilometraggioAlTagliando.toLocaleString('it-IT')} km</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2.5 py-1 rounded-lg bg-blue-950 text-blue-300 border border-blue-800 font-bold">
                          {man.tipoIntervento}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-300 font-semibold">
                        {man.eseguitaInSede ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/70 text-emerald-300 border border-emerald-800 text-[10px] font-bold">
                              <Building2 className="w-3 h-3 text-emerald-400" />
                              <span>In Sede OdV</span>
                            </span>
                            <div className="text-[11px] text-slate-400">{man.sedeEsecuzione || man.officinaEsecutrice}</div>
                            {man.ricambiUtilizzati && man.ricambiUtilizzati.length > 0 && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-amber-950/50 text-amber-300 border border-amber-800/50 text-[9px] font-mono font-bold">
                                <Package className="w-2.5 h-2.5 text-amber-400" />
                                <span>{man.ricambiUtilizzati.length} ricambi magazzino</span>
                              </span>
                            )}
                          </div>
                        ) : (
                          <div>
                            <div className="text-slate-200">{man.officinaEsecutrice}</div>
                            <div className="text-[10px] text-slate-400 font-mono">Officina Esterna</div>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-300 max-w-xs">
                        {man.descrizione}
                      </td>
                      <td className="py-3 px-4 font-mono font-black text-amber-400 text-sm">
                        € {man.costoTotale.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-400">
                        {man.fatturaNumero || 'Ricevuta'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => apriModificaManutenzione(man)}
                            className="p-1.5 rounded-lg bg-blue-950/70 hover:bg-blue-900 text-blue-300 border border-blue-800/60 cursor-pointer"
                            title="Modifica manutenzione / tagliando"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setManutenzioneDaEliminare(man)}
                            className="p-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 text-rose-300 border border-rose-800/60 cursor-pointer"
                            title="Elimina manutenzione / tagliando"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 3. SOTTO-TAB: DOTAZIONE MEZZI                                          */}
      {/* ===================================================================== */}
      {sottoTab === 'dotazione' && (
        <div className="space-y-4">
          <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-white uppercase flex items-center gap-2">
                <Package className="w-4 h-4 text-amber-400" />
                <span>Dotazione Mezzi & Presidi di Bordo</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Monitoraggio bombole ossigeno terapeutico di bordo, estintori omologati, catene da neve, kit attrezzi e presidi di emergenza dei singoli mezzi.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setMostraGestioneCategorieDotazione((prev) => !prev)}
                className={`px-3 py-2 rounded-xl border font-bold text-xs uppercase flex items-center gap-1.5 active:scale-95 cursor-pointer transition-colors ${
                  mostraGestioneCategorieDotazione
                    ? 'bg-indigo-600 text-white border-indigo-400'
                    : 'bg-slate-950 hover:bg-slate-800 text-indigo-300 border-indigo-500/40'
                }`}
              >
                <Tags className="w-4 h-4" />
                <span>Liste Categorie Dotazione ({categorieDotazione.length})</span>
              </button>
              {magazzinoMezzi.length > 0 && !confermaSvuotaDotazioni && (
                <button
                  type="button"
                  onClick={() => setConfermaSvuotaDotazioni(true)}
                  className="px-3 py-2 rounded-xl bg-red-600/20 hover:bg-red-600/30 text-red-300 border border-red-500/40 font-bold text-xs uppercase flex items-center gap-1.5 active:scale-95 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 text-red-400" />
                  <span>Svuota Dotazioni</span>
                </button>
              )}
              {confermaSvuotaDotazioni && (
                <div className="flex items-center gap-1.5 bg-rose-950/90 border border-rose-500/60 px-2.5 py-1.5 rounded-xl">
                  <span className="text-[11px] font-bold text-rose-200">Eliminare tutte?</span>
                  <button
                    type="button"
                    onClick={() => {
                      onAggiornaMagazzinoMezzi([]);
                      setConfermaSvuotaDotazioni(false);
                      avvisa('✓ Tutte le dotazioni mezzi sono state rimosse definitivamente.');
                    }}
                    className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-black uppercase cursor-pointer"
                  >
                    Conferma
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfermaSvuotaDotazioni(false)}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-bold cursor-pointer"
                  >
                    Annulla
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setDotazioneInModifica(null);
                  setFormDotMezzoSigla(mezziOrdinati[0]?.sigla || 'T4609');
                  setFormDotNome('');
                  setFormDotCategoria(categorieDotazione[0] || 'Ossigeno & Respirazione');
                  setFormDotMatricola('');
                  setFormDotQuantita(1);
                  setFormDotBar(200);
                  setFormDotScadenza('2028-12-31');
                  setFormDotStato("Pronto all'Uso");
                  setFormDotNote('');
                  setModaleNuovaDotazioneAperta(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase flex items-center gap-1.5 shadow-md active:scale-95 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Nuova Dotazione Bordo</span>
              </button>
            </div>
          </div>

          {/* Pannello Gestione Liste Categorie Dotazione (modificabile da chi ha accesso alla sottosezione) */}
          {mostraGestioneCategorieDotazione && (
            <div className="bg-slate-950 p-4 rounded-2xl border border-indigo-500/40 space-y-3 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                <div>
                  <h4 className="text-xs sm:text-sm font-black text-indigo-300 uppercase flex items-center gap-1.5">
                    <Tags className="w-4 h-4" />
                    <span>Liste Categorie Dotazione Bordo ({categorieDotazione.length})</span>
                  </h4>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Tutte le categorie presenti qui compaiono automaticamente nel menu &quot;Categoria Dotazione&quot; quando clicchi su Nuova Dotazione Bordo. Puoi creare nuove categorie, rinominare o rimuovere quelle esistenti.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRipristinaCategorieDotazioneDefault}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer self-start"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Ripristina 5 Predefinite</span>
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={nuovaCategoriaDotazioneInput}
                  onChange={(e) => setNuovaCategoriaDotazioneInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAggiungiCategoriaDotazione();
                    }
                  }}
                  placeholder="Nuova categoria dotazione (es. Soccorso Veterinario, Protezione Civile, Radio & Telecomunicazioni...)"
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:border-indigo-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAggiungiCategoriaDotazione}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs uppercase flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Aggiungi Categoria</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {categorieDotazione.map((cat, idx) => {
                  const isEditingCat = categoriaDotEditIdx === idx;
                  const countUso = magazzinoMezzi.filter((d) => d.categoria === cat).length;
                  return (
                    <div
                      key={`${cat}-${idx}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800"
                    >
                      {isEditingCat ? (
                        <div className="flex items-center gap-1.5 flex-1">
                          <input
                            type="text"
                            value={categoriaDotEditVal}
                            onChange={(e) => setCategoriaDotEditVal(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSalvaModificaCategoriaDotazione(idx);
                              } else if (e.key === 'Escape') {
                                setCategoriaDotEditIdx(null);
                              }
                            }}
                            autoFocus
                            className="flex-1 px-2 py-1 rounded-lg bg-slate-950 border border-indigo-400 text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleSalvaModificaCategoriaDotazione(idx)}
                            className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                            title="Salva nome categoria"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setCategoriaDotEditIdx(null)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                            title="Annulla"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">{cat}</div>
                            <div className="text-[10px] text-slate-400">
                              {countUso} {countUso === 1 ? 'dotazione associata' : 'dotazioni associate'}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setCategoriaDotEditIdx(idx);
                                setCategoriaDotEditVal(cat);
                              }}
                              className="p-1.5 rounded-lg bg-blue-950/60 hover:bg-blue-900 text-blue-300 cursor-pointer"
                              title="Modifica nome categoria"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEliminaCategoriaDotazione(idx)}
                              disabled={categorieDotazione.length <= 1}
                              className="p-1.5 rounded-lg bg-rose-950/50 hover:bg-rose-900 text-rose-300 disabled:opacity-40 cursor-pointer"
                              title="Elimina categoria"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {magazzinoMezzi.length === 0 ? (
            <div className="bg-slate-950 p-10 rounded-3xl border border-slate-800 text-center text-slate-400">
              <Package className="w-10 h-10 text-slate-600 mx-auto mb-2" />
              <p className="text-sm font-bold text-white">Nessuna dotazione presente nei mezzi</p>
              <p className="text-xs text-slate-500 mt-1">Clicca su &quot;Nuova Dotazione Bordo&quot; per registrare bombole ossigeno, estintori o attrezzature di bordo.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {magazzinoMezzi.map((dot) => {
                const isConfirmDelete = dotazioneDaEliminareId === dot.id;
                return (
                  <div
                    key={dot.id}
                    className="bg-slate-950 p-4 rounded-2xl border border-slate-800 shadow-md space-y-3 flex flex-col justify-between"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono font-black text-xs text-amber-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-700">
                            Mezzo {dot.mezzoSigla}
                          </span>
                          <h4 className="font-black text-white text-sm mt-1.5">{dot.nomeOggetto}</h4>
                          <span className="text-[10px] text-indigo-300 uppercase font-bold">{dot.categoria}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-700/50 text-[10px] font-bold">
                            {dot.stato}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setDotazioneInModifica(dot);
                              setFormDotMezzoSigla(dot.mezzoSigla);
                              setFormDotNome(dot.nomeOggetto);
                              setFormDotCategoria(dot.categoria);
                              setFormDotMatricola(dot.matricola || '');
                              setFormDotQuantita(dot.quantita || 1);
                              setFormDotBar(dot.pressioneBar);
                              setFormDotScadenza(dot.dataScadenzaRevisione || '');
                              setFormDotStato(dot.stato);
                              setFormDotNote(dot.note || '');
                              setModaleNuovaDotazioneAperta(true);
                            }}
                            className="p-1.5 rounded-lg bg-blue-950/50 hover:bg-blue-900 text-blue-300 hover:text-white transition-colors cursor-pointer"
                            title="Modifica dotazione"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDotazioneDaEliminareId(isConfirmDelete ? null : dot.id)}
                            className="p-1.5 rounded-lg bg-red-950/40 hover:bg-red-900 text-red-400 hover:text-white transition-colors cursor-pointer"
                            title="Elimina dotazione"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isConfirmDelete && (
                        <div className="p-2.5 rounded-xl bg-rose-950/80 border border-rose-500/60 flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-rose-200 font-bold">Eliminare questa dotazione?</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onAggiornaMagazzinoMezzi(magazzinoMezzi.filter((d) => d.id !== dot.id));
                                setDotazioneDaEliminareId(null);
                                avvisa('✓ Dotazione rimossa definitivamente.');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black uppercase text-[10px] cursor-pointer"
                            >
                              Elimina
                            </button>
                            <button
                              type="button"
                              onClick={() => setDotazioneDaEliminareId(null)}
                              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-[10px] cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="space-y-1 text-xs text-slate-300 bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                        <div>Quantità: <span className="font-mono text-white font-bold">{dot.quantita || 1} pz</span></div>
                        {dot.matricola && <div>Matricola: <span className="font-mono text-white">{dot.matricola}</span></div>}
                        {dot.pressioneBar !== undefined && (
                          <div className="flex items-center gap-1 font-mono text-emerald-400 font-bold">
                            <Gauge className="w-3.5 h-3.5" /> Pressione: {dot.pressioneBar} BAR
                          </div>
                        )}
                        {dot.dataScadenzaRevisione && (
                          <div className="flex items-center gap-1 text-slate-400">
                            <Calendar className="w-3 h-3 text-amber-400" /> Scadenza Revisione: {dot.dataScadenzaRevisione}
                          </div>
                        )}
                        {dot.note && <div className="text-[11px] text-slate-400 italic mt-1">{dot.note}</div>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 4. SOTTO-TAB: MAGAZZINO MEZZI (TAGLIANDI, RIPARAZIONI, RICAMBI)         */}
      {/* ===================================================================== */}
      {sottoTab === 'magazzinoMezzi' && (() => {
        const partiFiltrate = magazzinoParti.filter((p) => {
          const matchTesto = !ricercaParti.trim() ||
            p.nome.toLowerCase().includes(ricercaParti.toLowerCase()) ||
            p.codice.toLowerCase().includes(ricercaParti.toLowerCase()) ||
            (p.compatibilitaMezzi && p.compatibilitaMezzi.toLowerCase().includes(ricercaParti.toLowerCase())) ||
            (p.fornitore && p.fornitore.toLowerCase().includes(ricercaParti.toLowerCase()));
          const matchCat = filtroCategoriaParti === 'tutte' || p.categoria === filtroCategoriaParti;
          return matchTesto && matchCat;
        });

        const sottoScorta = magazzinoParti.filter((p) => Number(p.scortaMinima) > 0 && Number(p.giacenza) <= Number(p.scortaMinima));
        const valoreTotale = magazzinoParti.reduce((acc, p) => acc + (p.giacenza * (p.costoUnitario || 0)), 0);

        const modificaGiacenzaRapida = (id: string, delta: number) => {
          let artNome = '';
          const aggiornati = magazzinoParti.map((p) => {
            if (p.id === id) {
              artNome = p.nome;
              const nuovaGiacenza = Math.max(0, Number((p.giacenza + delta).toFixed(2)));
              return { ...p, giacenza: nuovaGiacenza };
            }
            return p;
          });
          salvaMagazzinoParti(aggiornati, `Rettifica rapida giacenza (${delta > 0 ? `+${delta}` : delta}) per ${artNome}`);
        };

        const eliminaParte = (id: string) => {
          if (confirm('Sei sicuro di voler eliminare questo articolo dal magazzino mezzi?')) {
            const filtrati = magazzinoParti.filter((p) => p.id !== id);
            salvaMagazzinoParti(filtrati, 'Eliminazione articolo magazzino mezzi');
            avvisa('Articolo rimosso dal magazzino.');
          }
        };

        return (
          <div className="space-y-4">
            {/* Header Magazzino Mezzi */}
            <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black text-white uppercase flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-amber-400" />
                  <span>Magazzino Mezzi (Ricambi, Tagliandi, Lampadine, Oli & Liquidi)</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Magazzino dedicato per materiale di tagliando, riparazioni e sostituzioni: olio motore, liquido refrigerante, liquido freni, filtri, pastiglie, lampadine fari, fusibili e tergicristalli.
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap shrink-0">
                {magazzinoParti.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm('Sei sicuro di voler eliminare TUTTI gli articoli presenti nel magazzino mezzi? Questa operazione cancellerà tutte le giacenze memorizzate.')) {
                        salvaMagazzinoParti([], 'Svuotamento totale magazzino mezzi');
                        avvisa('Tutti gli articoli del magazzino mezzi sono stati eliminati.');
                      }
                    }}
                    className="px-3 py-2 rounded-xl bg-red-600/20 hover:bg-red-600/30 text-red-300 border border-red-500/40 font-bold text-xs uppercase flex items-center gap-1.5 active:scale-95 cursor-pointer"
                    title="Elimina tutti gli articoli presenti a magazzino"
                  >
                    <Trash2 className="w-4 h-4 text-red-400" />
                    <span>Svuota Magazzino</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setParteInModifica(null);
                    setFormParteCodice(`RIC-${Math.floor(100 + Math.random() * 900)}`);
                    setFormParteNome('');
                    setFormParteCategoria('Lubrificanti & Olio');
                    setFormParteCompatibilita('Flotta Mezzi');
                    setFormParteGiacenza(0);
                    setFormParteUnita('Pezzi');
                    setFormParteScortaMin(0);
                    setFormParteCosto(0);
                    setFormParteFornitore('');
                    setFormParteUbicazione('');
                    setFormParteNote('');
                    setModaleParteAperta(true);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase flex items-center gap-1.5 shadow-md active:scale-95 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Nuovo Articolo Magazzino Mezzi</span>
                </button>
              </div>
            </div>

            {/* KPI Magazzino Mezzi */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-slate-950 p-3.5 rounded-2xl border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Articoli a Magazzino</span>
                  <div className="text-lg font-black text-white font-mono">{magazzinoParti.length} Tipologie</div>
                </div>
                <div className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-700 text-amber-400 flex items-center justify-center font-bold">
                  <Package className="w-4 h-4" />
                </div>
              </div>

              <div className={`p-3.5 rounded-2xl border flex flex-col justify-between ${
                sottoScorta.length > 0
                  ? 'bg-red-950/30 border-red-500/50 text-red-200'
                  : 'bg-slate-950 border-slate-800 text-slate-400'
              }`}>
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[10px] uppercase font-bold block">Articoli Sotto Scorta Minima</span>
                    <div className={`text-lg font-black font-mono ${sottoScorta.length > 0 ? 'text-red-400 animate-pulse' : 'text-emerald-400'}`}>
                      {sottoScorta.length} Da Riordinare
                    </div>
                  </div>
                  <div className={`w-9 h-9 rounded-xl border flex items-center justify-center font-bold ${
                    sottoScorta.length > 0 ? 'bg-red-900/40 border-red-700 text-red-400' : 'bg-slate-900 border-slate-700 text-emerald-400'
                  }`}>
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                </div>

                {sottoScorta.length > 0 && (
                  <button
                    type="button"
                    disabled={invioEmailSottoscortaInCorso}
                    onClick={() => {
                      inviaEmailSottoscortaAutomatico(sottoScorta, 'Richiesta manuale sollecito riordino magazzino mezzi', true);
                    }}
                    className="mt-2 text-[10px] font-black uppercase px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white flex items-center justify-center gap-1.5 shadow active:scale-95 transition-all cursor-pointer"
                    title="Invia subito la notifica email a mezzi@croceoro.org e presidenza@croceoro.org per tutti gli articoli sotto scorta minima"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>{invioEmailSottoscortaInCorso ? 'Invio in corso...' : 'Invia Email Riordino (mezzi@ & presidenza@)'}</span>
                  </button>
                )}
              </div>

              <div className="bg-slate-950 p-3.5 rounded-2xl border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Valore Stimato Giacenze</span>
                  <div className="text-lg font-black text-amber-400 font-mono">
                    € {valoreTotale.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-700 text-emerald-400 flex items-center justify-center font-bold">
                  <DollarSign className="w-4 h-4" />
                </div>
              </div>
            </div>

            {/* Barra Filtri e Ricerca */}
            <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 flex flex-col md:flex-row items-center justify-between gap-3">
              <div className="relative w-full md:w-80">
                <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                <input
                  type="text"
                  placeholder="Cerca ricambio, codice (es. LUB-5W30), mezzo..."
                  value={ricercaParti}
                  onChange={(e) => setRicercaParti(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex items-center gap-2 w-full md:w-auto justify-end">
                <select
                  value={filtroCategoriaParti}
                  onChange={(e) => setFiltroCategoriaParti(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none"
                >
                  <option value="tutte">Tutte le Categorie Ricambi</option>
                  <option value="Lubrificanti & Olio">🛢️ Lubrificanti & Olio</option>
                  <option value="Liquidi & Refrigeranti">❄️ Liquidi & Refrigeranti</option>
                  <option value="Lampadine & Fusibili">💡 Lampadine & Fusibili</option>
                  <option value="Filtri & Candele">⚙️ Filtri & Candele</option>
                  <option value="Freni & Pastiglie">🛑 Freni & Pastiglie</option>
                  <option value="Tergicristalli & Spazzole">🌧️ Tergicristalli & Spazzole</option>
                  <option value="Batterie & Elettrico">🔋 Batterie & Elettrico</option>
                  <option value="Varie Riparazioni">🔧 Varie Riparazioni</option>
                </select>
              </div>
            </div>

            {/* Griglia Articoli Magazzino Mezzi */}
            {magazzinoParti.length === 0 ? (
              <div className="bg-slate-950 p-10 rounded-3xl border border-slate-800 text-center text-slate-400">
                <Package className="w-10 h-10 text-slate-600 mx-auto mb-2" />
                <p className="text-sm font-bold text-white">Nessun articolo presente nel Magazzino Mezzi</p>
                <p className="text-xs text-slate-500 mt-1">Il magazzino è attualmente vuoto. Clicca su &quot;Nuovo Articolo Magazzino Mezzi&quot; in alto per registrare i ricambi e materiali di tagliando.</p>
              </div>
            ) : partiFiltrate.length === 0 ? (
              <div className="bg-slate-950 p-10 rounded-3xl border border-slate-800 text-center text-slate-400">
                <Package className="w-10 h-10 text-slate-600 mx-auto mb-2" />
                <p className="text-sm font-bold text-white">Nessun articolo trovato con i filtri selezionati</p>
                <p className="text-xs text-slate-500 mt-1">Modifica i termini di ricerca o la categoria selezionata.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {partiFiltrate.map((p) => {
                  const isSottoScorta = Number(p.scortaMinima) > 0 && Number(p.giacenza) <= Number(p.scortaMinima);
                  return (
                    <div
                      key={p.id}
                      className={`bg-slate-950 p-4 rounded-2xl border shadow-md space-y-3 flex flex-col justify-between transition-all ${
                        isSottoScorta
                          ? 'border-red-500/50 bg-red-950/10'
                          : 'border-slate-800 hover:border-amber-500/40'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-black text-xs text-amber-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-700">
                            {p.codice}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            isSottoScorta
                              ? 'bg-red-950 text-red-300 border-red-700/60 animate-pulse'
                              : p.giacenza === 0
                              ? 'bg-slate-800 text-slate-300 border-slate-700'
                              : 'bg-emerald-950 text-emerald-300 border-emerald-700/50'
                          }`}>
                            {isSottoScorta ? '⚠️ Sotto Scorta' : p.giacenza === 0 ? '0 In Giacenza' : '✓ Disponibile'}
                          </span>
                        </div>

                        <div>
                          <h4 className="font-black text-white text-sm leading-snug">{p.nome}</h4>
                          <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wide">
                            {p.categoria}
                          </span>
                        </div>

                        {p.compatibilitaMezzi && (
                          <div className="text-[11px] text-teal-300 bg-teal-950/40 border border-teal-800/60 p-2 rounded-xl">
                            <strong>Compatibilità:</strong> {p.compatibilitaMezzi}
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2 text-xs bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                          <div>
                            <span className="text-[10px] text-slate-400 block">Giacenza Attuale:</span>
                            <span className={`font-mono font-black text-base ${isSottoScorta ? 'text-red-400' : 'text-emerald-400'}`}>
                              {p.giacenza} <span className="text-xs font-normal text-slate-400">{p.unitaMisura}</span>
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 block">Scorta Minima:</span>
                            <span className="font-mono text-slate-300 font-bold">
                              {Number(p.scortaMinima) === 0 ? '0 (Nessuna)' : `${p.scortaMinima} ${p.unitaMisura}`}
                            </span>
                          </div>
                          {p.costoUnitario !== undefined && (
                            <div className="col-span-2 pt-1 border-t border-slate-800 flex items-center justify-between text-[11px]">
                              <span className="text-slate-400">Costo Unit.: € {p.costoUnitario.toFixed(2)}</span>
                              <span className="text-slate-400">Tot: € {(p.giacenza * p.costoUnitario).toFixed(2)}</span>
                            </div>
                          )}
                          {p.ubicazioneScaffale && (
                            <div className="col-span-2 text-[10px] text-slate-400">
                              📍 <strong>Ubicazione:</strong> {p.ubicazioneScaffale}
                            </div>
                          )}
                          {p.fornitore && (
                            <div className="col-span-2 text-[10px] text-slate-400 truncate">
                              🏢 <strong>Fornitore:</strong> {p.fornitore}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Azioni rapide di magazzino */}
                      <div className="flex items-center justify-between pt-2 border-t border-slate-800 gap-1.5">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => modificaGiacenzaRapida(p.id, -1)}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono font-bold text-xs"
                            title="Scarica 1 unità per utilizzo / riparazione mezzo"
                          >
                            -1
                          </button>
                          <button
                            type="button"
                            onClick={() => modificaGiacenzaRapida(p.id, 1)}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-emerald-400 font-mono font-bold text-xs"
                            title="Carica 1 unità a magazzino"
                          >
                            +1
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setParteInModifica(p);
                              setFormParteCodice(p.codice);
                              setFormParteNome(p.nome);
                              setFormParteCategoria(p.categoria);
                              setFormParteCompatibilita(p.compatibilitaMezzi || '');
                              setFormParteGiacenza(p.giacenza);
                              setFormParteUnita(p.unitaMisura);
                              setFormParteScortaMin(p.scortaMinima);
                              setFormParteCosto(p.costoUnitario || 0);
                              setFormParteFornitore(p.fornitore || '');
                              setFormParteUbicazione(p.ubicazioneScaffale || '');
                              setFormParteNote(p.note || '');
                              setModaleParteAperta(true);
                            }}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                            title="Modifica Scheda Articolo"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => eliminaParte(p.id)}
                              className="p-1.5 rounded-lg bg-red-950/60 hover:bg-red-900 text-red-300 border border-red-800/80"
                              title="Elimina Articolo"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* 5. SOTTO-TAB: CONSUMI CARBURANTE & COSTO AL CHILOMETRO (€/KM)          */}
      {/* ===================================================================== */}
      {sottoTab === 'consumi' && (
        <SezioneConsumiMezzi
          mezzi={mezzi}
          manutenzioni={manutenzioni}
          serviziArchivio={serviziArchivio}
          rifornimenti={rifornimenti}
          onAggiungiRifornimento={handleAggiungiRifornimento}
          onEliminaRifornimento={handleEliminaRifornimento}
          onAggiornaCapacitaSerbatoio={handleAggiornaCapacitaSerbatoio}
          onDichiaraPienoCompleto={handleDichiaraPienoCompleto}
          isOperatoreCentrale={isOperatoreCentrale !== undefined ? isOperatoreCentrale : isAdmin}
          operatoreCorrente={operatoreCorrente}
          onNotificaRadio={onNotificaRadio}
          onApriGestionePagamentiCarburante={
            canShowSubtab('pagamentiCarburante') ? () => setSottoTab('pagamentiCarburante') : undefined
          }
        />
      )}

      {/* ===================================================================== */}
      {/* 8. SOTTO-TAB: SEGNALAZIONI GUASTI, DANNI & SINISTRI MEZZI (CON FOTO)  */}
      {/* ===================================================================== */}
      {sottoTab === 'guasti' && (() => {
        const filtrati = guastiMezzi.filter(
          (g) => filtroStatoGuasti === 'tutti' || g.stato === filtroStatoGuasti
        );
        return (
          <div className="space-y-4">
            <div className="bg-slate-900 p-4 rounded-2xl border border-rose-500/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-black text-white uppercase flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-rose-400" />
                  <span>Segnalazioni Guasti, Danni &amp; Sinistri Mezzi ({guastiMezzi.length})</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Inserisci, modifica o rimuovi segnalazioni di guasti, danni e sinistri con foto allegate, stato officina e scheda PDF.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(['tutti', 'Aperta', 'In Officina / Presa in Carico', 'Risolta'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setFiltroStatoGuasti(st)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black uppercase cursor-pointer border ${
                      filtroStatoGuasti === st
                        ? 'bg-rose-600 text-white border-rose-400'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    {st === 'tutti' ? `Tutte (${guastiMezzi.length})` : st}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={apriNuovoGuasto}
                  className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-[11px] uppercase inline-flex items-center gap-1.5 shadow-md active:scale-95 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Nuova Segnalazione</span>
                </button>
              </div>
            </div>

            {filtrati.length === 0 ? (
              <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
                Nessuna segnalazione guasto o sinistro presente per il filtro selezionato.
              </div>
            ) : (
              <div className="space-y-3">
                {filtrati.map((g) => {
                  const isCritico = g.gravita === 'Critico / Fuori Servizio';
                  const isEditing = guastoEditNoteId === g.id;
                  return (
                    <div
                      key={g.id}
                      className={`p-4 rounded-2xl border-2 space-y-3 ${
                        g.stato === 'Risolta'
                          ? 'bg-slate-900/60 border-emerald-500/40'
                          : isCritico
                          ? 'bg-rose-950/25 border-rose-500/70'
                          : 'bg-slate-900 border-amber-500/50'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-800">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-black text-sm text-amber-300 bg-slate-950 px-2.5 py-0.5 rounded-lg border border-slate-700">
                            {g.mezzoSigla}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-800 text-white text-[10.5px] font-black uppercase">
                            {g.tipo}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                              isCritico
                                ? 'bg-red-600 text-white'
                                : g.gravita === 'Attenzione / Con Riserva'
                                ? 'bg-amber-500 text-slate-950'
                                : 'bg-emerald-950 text-emerald-300 border border-emerald-600/50'
                            }`}
                          >
                            {g.gravita}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                              g.stato === 'Risolta'
                                ? 'bg-emerald-600 text-white'
                                : g.stato === 'In Officina / Presa in Carico'
                                ? 'bg-cyan-600 text-white'
                                : 'bg-rose-600 text-white'
                            }`}
                          >
                            {g.stato}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {g.dataOra} • Segnalato da <strong className="text-white">{g.segnalatoDaNome}</strong>
                        </div>
                      </div>

                      <div className="text-xs text-slate-200 whitespace-pre-line leading-relaxed">
                        {g.descrizione}
                      </div>

                      <div className="flex flex-wrap gap-3 text-[11px] text-slate-400">
                        {g.mezzoTarga && <span>Targa: <strong className="text-slate-200">{g.mezzoTarga}</strong></span>}
                        {g.luogo && <span>Luogo: <strong className="text-slate-200">{g.luogo}</strong></span>}
                        {g.kmMezzo ? <span>Km: <strong className="text-slate-200 font-mono">{g.kmMezzo.toLocaleString('it-IT')}</strong></span> : null}
                        {g.coinvoltiTerzi && (
                          <span className="text-rose-300 font-bold">
                            ⚠️ Coinvolti terzi / CID: {g.datiControparte || 'Vedi scheda'}
                          </span>
                        )}
                        {g.costoRiparazione ? (
                          <span className="text-amber-300 font-bold font-mono">
                            Costo Riparazione: € {g.costoRiparazione.toFixed(2)}
                          </span>
                        ) : null}
                      </div>

                      {g.noteOfficina && (
                        <div className="p-2.5 rounded-xl bg-slate-950 border border-cyan-500/30 text-[11px] text-cyan-200">
                          <strong>Note Officina / Gestione ({g.gestitaDa || 'Responsabile Mezzi'}):</strong> {g.noteOfficina}
                        </div>
                      )}

                      {g.fotoBase64 && g.fotoBase64.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {g.fotoBase64.map((src, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() =>
                                setFotoGuastoPreview({
                                  src,
                                  titolo: `${g.mezzoSigla} • ${g.tipo} (Foto ${idx + 1}/${g.fotoBase64!.length})`,
                                })
                              }
                              className="w-20 h-20 rounded-xl overflow-hidden border border-slate-700 hover:border-amber-400 transition-colors cursor-pointer"
                            >
                              <img src={src} alt={`Foto danno ${idx + 1}`} className="w-full h-full object-cover" />
                            </button>
                          ))}
                        </div>
                      )}

                      {isEditing && (
                        <div className="p-3 rounded-xl bg-slate-950 border border-slate-700 grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={guastoNoteInput}
                            onChange={(e) => setGuastoNoteInput(e.target.value)}
                            placeholder="Note officina / ricambi / esito riparazione..."
                            className="sm:col-span-2 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                          />
                          <input
                            type="number"
                            step="0.01"
                            value={guastoCostoInput}
                            onChange={(e) => setGuastoCostoInput(e.target.value)}
                            placeholder="Costo € (opz.)"
                            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white font-mono"
                          />
                          <div className="sm:col-span-3 flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setGuastoEditNoteId(null)}
                              className="px-3 py-1 rounded-lg bg-slate-800 text-slate-300 text-[11px] font-bold cursor-pointer"
                            >
                              Annulla
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const costoNum = parseFloat(guastoCostoInput);
                                handleAggiornaStatoGuasto(
                                  g.id,
                                  g.stato,
                                  guastoNoteInput.trim(),
                                  !isNaN(costoNum) && costoNum > 0 ? costoNum : undefined
                                );
                                setGuastoEditNoteId(null);
                              }}
                              className="px-3 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-black uppercase cursor-pointer"
                            >
                              Salva Note Officina
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {g.stato !== 'In Officina / Presa in Carico' && g.stato !== 'Risolta' && (
                            <button
                              type="button"
                              onClick={() => handleAggiornaStatoGuasto(g.id, 'In Officina / Presa in Carico')}
                              className="px-2.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-black uppercase cursor-pointer"
                            >
                              Presa in Carico / Officina
                            </button>
                          )}
                          {g.stato !== 'Risolta' && (
                            <button
                              type="button"
                              onClick={() => handleAggiornaStatoGuasto(g.id, 'Risolta')}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black uppercase cursor-pointer"
                            >
                              ✓ Segna Risolta
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setGuastoEditNoteId(isEditing ? null : g.id);
                              setGuastoNoteInput(g.noteOfficina || '');
                              setGuastoCostoInput(g.costoRiparazione ? String(g.costoRiparazione) : '');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold cursor-pointer"
                          >
                            Note &amp; Costo Officina
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => apriModificaGuasto(g)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-950/70 hover:bg-blue-900 text-blue-300 border border-blue-800/60 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            title="Modifica completa segnalazione guasto / sinistro"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>Modifica</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => generaPdfSchedaGuastoSinistro(g)}
                            className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-black uppercase inline-flex items-center gap-1 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Scheda PDF</span>
                          </button>
                          {guastoDaEliminareId === g.id ? (
                            <div className="inline-flex items-center gap-1 bg-rose-950/90 border border-rose-500/60 px-2 py-1 rounded-lg">
                              <span className="text-[10px] font-bold text-rose-200">Eliminare?</span>
                              <button
                                type="button"
                                onClick={() => handleEliminaGuasto(g.id)}
                                className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-black uppercase cursor-pointer"
                              >
                                Sì
                              </button>
                              <button
                                type="button"
                                onClick={() => setGuastoDaEliminareId(null)}
                                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-bold cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setGuastoDaEliminareId(g.id)}
                              className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-300 hover:text-white border border-rose-800/60 cursor-pointer"
                              title="Elimina segnalazione"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {fotoGuastoPreview && (
              <div
                className="fixed inset-0 z-[80] bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4"
                onClick={() => setFotoGuastoPreview(null)}
              >
                <div
                  className="bg-slate-900 border border-rose-500/50 rounded-2xl max-w-xl w-full p-4 space-y-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-white uppercase">{fotoGuastoPreview.titolo}</span>
                    <button
                      type="button"
                      onClick={() => setFotoGuastoPreview(null)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <img
                    src={fotoGuastoPreview.src}
                    alt="Foto guasto mezzo"
                    className="w-full max-h-[75vh] object-contain rounded-xl bg-slate-950"
                  />
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* 6. SOTTO-TAB: MONITORAGGIO FLOTTA & GRAFICI KM                          */}
      {/* ===================================================================== */}
      {sottoTab === 'monitoraggio' && (
        <MonitoraggioFlotta
          mezzi={mezzi}
          manutenzioni={manutenzioni}
          onSelezionaMezzo={(sigla) => {
            setRicerca(sigla || '');
            setSottoTab('flotta');
          }}
        />
      )}

      {/* ===================================================================== */}
      {/* 11. SOTTO-TAB: GALLERIA FOTO MEZZI & FLOTTA (ARCHIVIO ISOLATO)         */}
      {/* ===================================================================== */}
      {sottoTab === 'galleriaMezzi' && (
        <PannelloGalleriaMedia
          store={galleriaMezziStore}
          titolo="Galleria Foto Mezzi & Flotta"
          descrizione="Archivio fotografico dedicato esclusivamente ai mezzi associativi (completamente separato dalla Bacheca e dalla Formazione). Ogni nuova foto caricata nella scheda di un mezzo viene salvata qui automaticamente per essere riutilizzata su qualsiasi scheda."
          etichettaCarica="Carica Foto Mezzo"
          testoVuoto="Carica qui le foto dei mezzi (PNG, JPG, WEBP o BMP), oppure carica direttamente una foto aprendo la scheda di modifica di un veicolo."
          tema="amber"
          operatoreCorrente={operatoreCorrente}
          onNotifica={avvisa}
        />
      )}

      {/* ===================================================================== */}
      {/* 12. SOTTO-TAB: DOCUMENTI MEZZI (LIBRETTI & ALLEGATI PDF)              */}
      {/* ===================================================================== */}
      {sottoTab === 'documentiMezzi' && (
        <PannelloDocumentiMezzi
          mezzi={mezzi}
          operatoreCorrente={operatoreCorrente}
          onNotifica={avvisa}
          filtroMezzoIniziale={filtroDocMezzoId}
        />
      )}

      {/* ===================================================================== */}
      {/* 6. SOTTO-TAB: CHECKLIST INIZIO TURNO GUIDATA MEZZI                  */}
      {/* ===================================================================== */}
      {sottoTab === 'checklist' && (
        <GestioneChecklistMezzi
          templates={templatesChecklist}
          onAggiornaTemplates={(newTemplates: ChecklistTemplate[]) => {
            setTemplatesChecklist(newTemplates);
            try {
              localStorage.setItem('CROCE_ORO_CHECKLISTS_TEMPLATES', JSON.stringify(newTemplates));
              localStorage.setItem('CROCE_ORO_CHECKLIST_TEMPLATES', JSON.stringify(newTemplates));
            } catch {}
            onAggiornaChecklistsTemplates?.(newTemplates);
          }}
          compilate={compilateChecklist}
          onAggiornaCompilate={(newList: ChecklistCompilataTurno[]) => {
            setCompilateChecklist(newList);
            try {
              localStorage.setItem('CROCE_ORO_CHECKLISTS_COMPILATE', JSON.stringify(newList));
              localStorage.setItem('CROCE_ORO_CHECKLIST_COMPILATE', JSON.stringify(newList));
            } catch {}
            onAggiornaChecklistsCompilate?.(newList);
          }}
          mezzi={mezzi}
          operatoreCorrente={operatoreCorrente}
          isAdmin={isAdmin}
          onNotificaRadio={onNotificaRadio}
          onApriGestioneTipologie={() => setSottoTab('tipologie')}
        />
      )}

      {/* ===================================================================== */}
      {/* 7. SOTTO-TAB: GESTIONE TIPOLOGIE MEZZO & ASSOCIAZIONE CHECKLIST       */}
      {/* ===================================================================== */}
      {sottoTab === 'tipologie' && (
        <SezioneTipologieMezzo
          tipologie={tipologieMezzo}
          onAggiornaTipologie={(nuoveTipologie: TipologiaMezzoItem[]) => {
            const salvate = salvaTipologieMezzoCatalogo(nuoveTipologie);
            realtime.syncTipologieMezzo(salvate);
          }}
          mezzi={mezzi}
          onAggiornaMezzi={onAggiornaMezzi}
          templates={templatesChecklist}
          onAggiornaTemplates={(newTemplates: ChecklistTemplate[]) => {
            setTemplatesChecklist(newTemplates);
            try {
              localStorage.setItem('CROCE_ORO_CHECKLISTS_TEMPLATES', JSON.stringify(newTemplates));
              localStorage.setItem('CROCE_ORO_CHECKLIST_TEMPLATES', JSON.stringify(newTemplates));
            } catch {}
            onAggiornaChecklistsTemplates?.(newTemplates);
          }}
          compilate={compilateChecklist}
          onAggiornaCompilate={(newList: ChecklistCompilataTurno[]) => {
            setCompilateChecklist(newList);
            try {
              localStorage.setItem('CROCE_ORO_CHECKLISTS_COMPILATE', JSON.stringify(newList));
              localStorage.setItem('CROCE_ORO_CHECKLIST_COMPILATE', JSON.stringify(newList));
            } catch {}
            onAggiornaChecklistsCompilate?.(newList);
          }}
          onFiltraFlottaPerTipologia={(tipologiaNome: string) => {
            setFiltroTipo(tipologiaNome);
            setSottoTab('flotta');
          }}
          onApriTabChecklist={() => setSottoTab('checklist')}
          operatoreCorrente={operatoreCorrente}
          isAdmin={isAdmin}
          onNotificaRadio={onNotificaRadio}
          onAvvisa={avvisa}
        />
      )}

      {/* ===================================================================== */}
      {/* 9. SOTTO-TAB: SISTEMI DI PAGAMENTO CARBURANTE                         */}
      {/* ===================================================================== */}
      {sottoTab === 'pagamentiCarburante' && (
        <SezionePagamentiCarburante
          metodi={metodiPagamentoCarburante}
          mezzi={mezzi}
          rifornimenti={rifornimenti}
          operatoreCorrente={operatoreCorrente}
          onAvvisa={avvisa}
          onNotificaRadio={onNotificaRadio}
          onVaiAConsumi={canShowSubtab('consumi') ? () => setSottoTab('consumi') : undefined}
        />
      )}

      {/* MODALE METTI FUORI SERVIZIO */}
      {mezzoDaMettereFuoriServizio && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border-2 border-red-500/50 rounded-3xl max-w-lg w-full p-5 shadow-2xl text-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-red-500" />
                <h3 className="text-base font-black text-white uppercase">
                  Metti Fuori Servizio: {mezzoDaMettereFuoriServizio.sigla}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMezzoDaMettereFuoriServizio(null)}
                className="p-1.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={confermaFuoriServizio} className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-red-950/40 border border-red-800/60 text-red-200">
                Attenzione: mettendo il mezzo <strong className="text-white">{mezzoDaMettereFuoriServizio.sigla} ({mezzoDaMettereFuoriServizio.modello})</strong> fuori servizio, non sarà più assegnabile a nuovi servizi d'emergenza finché non verrà reintegrato.
              </div>

              <div>
                <label className="block text-slate-400 font-bold mb-1">Causale Fuori Servizio</label>
                <select
                  value={motivoFuoriServizio}
                  onChange={(e) => setMotivoFuoriServizio(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                >
                  <option value="Guasto Meccanico">Guasto Meccanico (Motore, Frizione, Freni)</option>
                  <option value="Sinistro / Incidente Stradale">Sinistro / Incidente Stradale</option>
                  <option value="Sanificazione Straordinaria">Sanificazione Straordinaria Bordo Mezzo</option>
                  <option value="Revisione Ministeriale / Tagliando">Revisione Ministeriale / Tagliando in Officina</option>
                  <option value="Allestimento Sanitario / Impianto O2">Allestimento Sanitario / Impianto Ossigeno</option>
                  <option value="Pneumatici Forati / Da Sostituire">Pneumatici Forati / Da Sostituire</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 font-bold mb-1">Dettagli Guasto / Note Operative</label>
                <textarea
                  rows={3}
                  required
                  value={dettaglioFuoriServizio}
                  onChange={(e) => setDettaglioFuoriServizio(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  placeholder="Descrivi l'anomalia riscontrata, officina di destinazione o data prevista di rientro..."
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setMezzoDaMettereFuoriServizio(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black uppercase flex items-center gap-1.5 shadow-lg active:scale-95 cursor-pointer"
                >
                  <ShieldAlert className="w-4 h-4" />
                  <span>Conferma Messa Fuori Servizio</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE NUOVO / MODIFICA MEZZO */}
      {modaleMezzoAperta && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border-2 border-amber-500/50 rounded-3xl max-w-2xl w-full p-5 shadow-2xl text-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Ambulance className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-black text-white uppercase">
                  {mezzoInModifica ? `Modifica Mezzo: ${mezzoInModifica.sigla}` : 'Inserisci Nuovo Mezzo Associativo'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModaleMezzoAperta(false)}
                className="p-1.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSalvaMezzo} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Sigla Radio Mezzo</label>
                  <input
                    type="text"
                    required
                    value={formSigla}
                    onChange={(e) => setFormSigla(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-amber-400 font-mono font-black"
                    placeholder="es. T4606"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Targa Automezzo</label>
                  <input
                    type="text"
                    required
                    value={formTarga}
                    onChange={(e) => setFormTarga(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold"
                    placeholder="es. FX829AB"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Anno Immatricolazione</label>
                  <input
                    type="number"
                    required
                    value={formAnno}
                    onChange={(e) => setFormAnno(Number(e.target.value))}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Marca & Modello Mezzo</label>
                  <input
                    type="text"
                    required
                    value={formModello}
                    onChange={(e) => setFormModello(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    placeholder="es. Fiat Ducato Maxi 2.3 Multijet"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-slate-400 font-bold">Tipologia Mezzo</label>
                    <button
                      type="button"
                      onClick={() => {
                        setModaleMezzoAperta(false);
                        setSottoTab('tipologie');
                      }}
                      className="text-[10px] font-black text-amber-400 hover:text-amber-300 underline cursor-pointer"
                    >
                      Gestisci Tipologie
                    </button>
                  </div>
                  <select
                    value={formTipo}
                    onChange={(e) => setFormTipo(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  >
                    {tipologieSelectOptions.map((t) => (
                      <option key={t.id} value={t.nome}>
                        {t.icona || '🚑'} {t.nome}
                      </option>
                    ))}
                    {formTipo && !tipologieSelectOptions.some((t) => t.nome.toLowerCase() === formTipo.trim().toLowerCase()) && (
                      <option value={formTipo}>🚐 {formTipo}</option>
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Flotta Operativa</label>
                  <select
                    value={formFlotta}
                    onChange={(e) => setFormFlotta(e.target.value as any)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  >
                    <option value="vet">🐾 Emergenza & Veterinario</option>
                    <option value="pc">🌲 Protezione Civile</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Chilometri Attuali (Km)</label>
                  <input
                    type="number"
                    required
                    value={formKm}
                    onChange={(e) => setFormKm(Number(e.target.value))}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Sede di Stazionamento</label>
                  <select
                    value={formSede}
                    onChange={(e) => setFormSede(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-rose-300 font-bold"
                  >
                    {listaSedi.map((s) => (
                      <option key={s.id} value={s.nome}>
                        🏢 {s.nome} ({s.comune})
                      </option>
                    ))}
                    {!listaSedi.some((s) => s.nome === formSede) && (
                      <option value={formSede}>{formSede}</option>
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Scadenza Revisione</label>
                  <input
                    type="date"
                    required
                    value={formScadRevisione}
                    onChange={(e) => setFormScadRevisione(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Scadenza Assicurazione</label>
                  <input
                    type="date"
                    required
                    value={formScadAssicurazione}
                    onChange={(e) => setFormScadAssicurazione(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Scadenza Bollo</label>
                  <input
                    type="date"
                    required
                    value={formScadBollo}
                    onChange={(e) => setFormScadBollo(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                  />
                </div>
              </div>

              {/* Foto del Mezzo (carica da dispositivo o pesca dalla Galleria Foto Mezzi) */}
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-amber-500/35 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-slate-200 font-bold flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-amber-400" />
                    <span>Foto del Mezzo</span>
                  </label>
                  <div className="flex items-center gap-2 flex-wrap">
                    <label
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200 font-bold text-[11px] cursor-pointer ${
                        caricamentoFotoMezzo ? 'opacity-60 pointer-events-none' : ''
                      }`}
                    >
                      {caricamentoFotoMezzo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>{formFotoDataUrl ? 'Sostituisci da Dispositivo' : 'Carica Foto'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/jpg,image/webp,image/bmp"
                        onChange={handleCaricaFotoMezzo}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setSelettoreGalleriaMezziAperto(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-amber-400/40 text-amber-100 font-bold text-[11px] cursor-pointer transition-colors"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                      <span>Scegli dalla Galleria ({galleriaMezziItems.length})</span>
                    </button>
                  </div>
                </div>
                <p className="text-[10px] text-slate-400">
                  Ogni nuova foto caricata dal dispositivo viene salvata automaticamente nella Galleria Foto Mezzi &amp; Flotta.
                </p>
                {erroreFotoMezzo && (
                  <div className="text-[11px] text-red-300 bg-red-950/60 border border-red-700/60 px-2.5 py-1.5 rounded-lg font-semibold">
                    {erroreFotoMezzo}
                  </div>
                )}
                {formFotoDataUrl && (
                  <div className="p-2 rounded-xl bg-slate-900 border border-slate-800 flex items-center gap-3">
                    <img
                      src={formFotoDataUrl}
                      alt="Anteprima mezzo"
                      className="w-24 h-16 rounded-lg object-cover border border-slate-700 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-white truncate">
                        {formFotoNome || 'Foto mezzo allegata'}
                      </div>
                      <div className="text-[10px] text-emerald-400 font-semibold mt-0.5">
                        Collegata alla Galleria Foto Mezzi &amp; Flotta
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFormFotoDataUrl(undefined);
                        setFormFotoNome(undefined);
                        setFormFotoGalleriaAssetId(undefined);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-red-950/70 hover:bg-red-900 border border-red-800 text-red-300 text-[10px] font-bold cursor-pointer shrink-0"
                    >
                      Rimuovi
                    </button>
                  </div>
                )}
              </div>

              {mezzoInModifica && (
                <SezioneDocumentiSingoloMezzo
                  mezzo={mezzoInModifica}
                  operatoreCorrente={operatoreCorrente}
                  onNotifica={avvisa}
                  compact
                />
              )}

              <div>
                <label className="block text-slate-400 font-bold mb-1">Note & Dotazioni Speciali Mezzo</label>
                <textarea
                  rows={2}
                  value={formNoteMezzo}
                  onChange={(e) => setFormNoteMezzo(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  placeholder="Note aggiuntive sull'allestimento..."
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModaleMezzoAperta(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black uppercase flex items-center gap-1.5 shadow-lg active:scale-95"
                >
                  <Save className="w-4 h-4" />
                  <span>Salva Scheda Mezzo</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE NUOVA MANUTENZIONE */}
      {modaleNuovaManutenzioneAperta && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border-2 border-amber-500/50 rounded-3xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl text-slate-200 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Wrench className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-black text-white uppercase tracking-wide">
                  {manutenzioneInModifica ? 'Modifica Fattura / Intervento Manutenzione' : 'Registra Intervento Manutenzione'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModaleNuovaManutenzioneAperta(false);
                  setManutenzioneInModifica(null);
                }}
                className="p-1.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSalvaManutenzione} className="space-y-4 text-xs">
              {/* 1. SELEZIONE MEZZO E TIPOLOGIA */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Mezzo Interessato</label>
                  <select
                    value={formManutMezzoSigla}
                    onChange={(e) => setFormManutMezzoSigla(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-amber-400 font-mono font-bold"
                  >
                    {mezziOrdinati.map((m) => (
                      <option key={m.id} value={m.sigla}>
                        {m.sigla} — {m.modello} ({m.sedeStazionamento || 'Sede'})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Tipologia Intervento</label>
                  <select
                    value={formManutTipo}
                    onChange={(e) => setFormManutTipo(e.target.value as any)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-semibold"
                  >
                    <option value="Tagliando Ordinario">Tagliando Ordinario</option>
                    <option value="Revisione Ministeriale">Revisione Ministeriale</option>
                    <option value="Freni / Dischi">Freni / Dischi</option>
                    <option value="Pneumatici">Pneumatici (Sostituzione/Inversione)</option>
                    <option value="Riparazione Meccanica">Riparazione Meccanica</option>
                    <option value="Allestimento Sanitario">Allestimento Sanitario / Luci</option>
                    <option value="Sanificazione Straordinaria">Sanificazione Straordinaria</option>
                    <option value="Altro">Altro Intervento Straordinario</option>
                  </select>
                </div>
              </div>

              {/* 2. DATA E CHILOMETRAGGIO */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Data Intervento</label>
                  <input
                    type="date"
                    required
                    value={formManutData}
                    onChange={(e) => setFormManutData(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Km al Tagliando / Intervento</label>
                  <input
                    type="number"
                    required
                    value={formManutKm}
                    onChange={(e) => setFormManutKm(Number(e.target.value))}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-amber-300 font-mono font-bold"
                  />
                </div>
              </div>

              {/* 3. MODALITÀ ESECUZIONE: IN SEDE vs OFFICINA ESTERNA */}
              <div className="bg-slate-950/80 p-3.5 rounded-2xl border border-slate-800 space-y-2.5">
                <div>
                  <label className="block text-slate-300 font-bold text-xs uppercase tracking-wider">
                    Luogo & Modalità di Esecuzione
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFormManutInSede(true);
                      setFormManutOfficina(`In Sede (${formManutSede})`);
                      const totGiaInseriti = formManutRicambi.reduce((acc, r) => acc + (r.subtotale || 0), 0);
                      setFormManutCosto(Number(totGiaInseriti.toFixed(2)));
                    }}
                    className={`p-3 rounded-xl border flex items-center gap-2.5 transition-all cursor-pointer text-left ${
                      formManutInSede
                        ? 'bg-amber-500/15 border-amber-500 text-amber-300 font-bold shadow-md ring-1 ring-amber-500/30'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <Building2 className={`w-5 h-5 shrink-0 ${formManutInSede ? 'text-amber-400' : 'text-slate-500'}`} />
                    <div>
                      <div className="text-xs font-bold leading-tight">🏠 Eseguita in Sede OdV</div>
                      <div className="text-[10px] text-slate-400 font-normal mt-0.5">Officina interna / Personale dell'Associazione</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setFormManutInSede(false);
                      const primaOfficina = contatti.find(c => c.tipo === 'officina')?.ragioneSociale || 'Officina AutoMassa Srl';
                      setFormManutOfficina(primaOfficina);
                    }}
                    className={`p-3 rounded-xl border flex items-center gap-2.5 transition-all cursor-pointer text-left ${
                      !formManutInSede
                        ? 'bg-blue-500/15 border-blue-500 text-blue-300 font-bold shadow-md ring-1 ring-blue-500/30'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <Wrench className={`w-5 h-5 shrink-0 ${!formManutInSede ? 'text-blue-400' : 'text-slate-500'}`} />
                    <div>
                      <div className="text-xs font-bold leading-tight">🏭 Officina Esterna</div>
                      <div className="text-[10px] text-slate-400 font-normal mt-0.5">Concessionaria, carrozzeria o gommista</div>
                    </div>
                  </button>
                </div>
              </div>

              {/* 4. CAMPI SPECIFICI IN BASE AL LUOGO DI ESECUZIONE */}
              {formManutInSede ? (
                /* CASO A: ESEGUITA IN SEDE */
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-400 font-bold mb-1">Sede Associativa di Esecuzione</label>
                      <select
                        value={formManutSede}
                        onChange={(e) => {
                          setFormManutSede(e.target.value);
                          setFormManutOfficina(`In Sede (${e.target.value})`);
                        }}
                        className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-amber-300 font-semibold"
                      >
                        {sedi.length > 0 ? (
                          sedi.map((s) => (
                            <option key={s.id} value={s.nome}>
                              {s.nome}
                            </option>
                          ))
                        ) : (
                          <>
                            <option value="Sede Operativa H24 & Autoparco Emergenze Massa (Le Jare)">Sede Operativa H24 & Autoparco Emergenze Massa (Le Jare)</option>
                            <option value="Sezione Territoriale Carrara (Fossone / Monteverde)">Sezione Territoriale Carrara (Fossone / Monteverde)</option>
                            <option value="Sede Legale & Direzione Generale Massa (Ronchi)">Sede Legale & Direzione Generale Massa (Ronchi)</option>
                          </>
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="block text-slate-400 font-bold mb-1">Esecutore Manutenzione / Operatore OdV</label>
                      <input
                        type="text"
                        value={`${operatoreCorrente} (Personale Tecnico OdV)`}
                        disabled
                        className="w-full p-2.5 rounded-xl bg-slate-950/60 border border-slate-800 text-slate-300 font-semibold cursor-not-allowed"
                      />
                    </div>
                  </div>

                  {/* 5. GESTIONE ARTICOLI E RICAMBI MAGAZZINO UTILIZZATI CON SCARICO AUTOMATICO */}
                  <div className="bg-slate-950 p-3.5 rounded-2xl border-2 border-amber-500/40 space-y-3">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1 pb-1 border-b border-slate-800">
                      <div className="flex items-center gap-2">
                        <Package className="w-4 h-4 text-amber-400" />
                        <span className="font-black text-white text-xs uppercase">
                          Articoli & Ricambi Magazzino Mezzi Utilizzati
                        </span>
                      </div>
                      <span className="text-[10px] text-amber-300 bg-amber-950/60 px-2 py-0.5 rounded-full border border-amber-700/60 font-semibold">
                        ⚡ Scarico automatico scorte al salvataggio
                      </span>
                    </div>

                    {/* Elenco articoli già aggiunti all'intervento */}
                    {formManutRicambi.length > 0 ? (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                        {formManutRicambi.map((r, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between p-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 transition-colors"
                          >
                            <div className="space-y-0.5">
                              <div className="font-bold text-white flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono text-amber-400 text-[10px] bg-slate-950 px-1.5 py-0.5 rounded border border-slate-700">
                                  {r.articoloCodice}
                                </span>
                                <span>{r.articoloNome}</span>
                              </div>
                              <div className="text-[11px] text-slate-400 flex items-center gap-2">
                                <span>
                                  Quantità: <strong className="text-amber-300 font-mono text-xs">{r.quantita} {r.unitaMisura}</strong>
                                </span>
                                {r.costoUnitario !== undefined && (
                                  <span className="text-slate-500 font-mono">
                                    (€ {r.costoUnitario.toFixed(2)}/u.m. • Subtot: € {(r.subtotale || 0).toFixed(2)})
                                  </span>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setFormManutRicambi(prev => prev.filter((_, i) => i !== idx));
                              }}
                              className="p-1.5 rounded-lg hover:bg-rose-950 text-rose-400 hover:text-rose-300 transition-colors cursor-pointer"
                              title="Rimuovi ricambio"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-3 rounded-xl bg-slate-900/50 border border-dashed border-slate-800 text-center text-slate-400 text-[11px]">
                        Nessun articolo di magazzino aggiunto finora. Seleziona qui sotto i ricambi usati (es. Olio 5W30, filtri, pastiglie, lampadine...) per scalare le scorte.
                      </div>
                    )}

                    {/* Riga di inserimento nuovo ricambio */}
                    <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
                      <div className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                        <PlusCircle className="w-3 h-3 text-amber-400" />
                        <span>Seleziona articolo dal magazzino ricambi:</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <div className="sm:col-span-7">
                          <select
                            value={parteSelezionataId}
                            onChange={(e) => {
                              const newId = e.target.value;
                              setParteSelezionataId(newId);
                              const art = magazzinoParti.find(a => a.id === newId);
                              const litri = isUnitaLitri(art?.unitaMisura);
                              if (!litri) {
                                setQuantitaParteDaUsare(prev => Math.max(1, Math.round(prev || 1)));
                              } else {
                                setQuantitaParteDaUsare(prev => (prev > 0 ? prev : 1));
                              }
                            }}
                            className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs"
                          >
                            <option value="">-- Scegli Articolo da Magazzino Mezzi --</option>
                            {magazzinoParti.map((art) => (
                              <option key={art.id} value={art.id}>
                                [{art.codice}] {art.nome} — Giacenza: {art.giacenza} {art.unitaMisura} {art.costoUnitario ? `(€ ${art.costoUnitario.toFixed(2)}/u.m.)` : ''}
                              </option>
                            ))}
                          </select>
                        </div>

                        {(() => {
                          const artCorrente = magazzinoParti.find(a => a.id === parteSelezionataId);
                          const eLitri = isUnitaLitri(artCorrente?.unitaMisura);
                          return (
                            <>
                              <div className="sm:col-span-3 flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={eLitri ? "0.1" : "1"}
                                  step={eLitri ? "0.1" : "1"}
                                  value={quantitaParteDaUsare === 0 ? '' : quantitaParteDaUsare}
                                  onKeyDown={(e) => {
                                    // I numeri con decimali sono ammessi ESCLUSIVAMENTE per le unità in Litri
                                    if (!eLitri && (e.key === '.' || e.key === ',' || e.key === 'e' || e.key === 'E')) {
                                      e.preventDefault();
                                    }
                                  }}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    if (raw === '') {
                                      setQuantitaParteDaUsare(0);
                                      return;
                                    }
                                    const val = parseFloat(raw);
                                    if (isNaN(val)) {
                                      setQuantitaParteDaUsare(0);
                                      return;
                                    }
                                    if (eLitri) {
                                      setQuantitaParteDaUsare(Math.max(0.1, Number(val.toFixed(2))));
                                    } else {
                                      // Solo numeri interi (senza decimali)
                                      setQuantitaParteDaUsare(Math.max(1, Math.round(val)));
                                    }
                                  }}
                                  className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-amber-300 font-mono text-xs font-bold text-center"
                                  placeholder={eLitri ? "Litri" : "Intero"}
                                />
                                <span
                                  className={`text-[11px] font-bold whitespace-nowrap min-w-[45px] text-center px-1 py-0.5 rounded ${
                                    eLitri ? 'text-cyan-300 bg-cyan-950/60 border border-cyan-800/40' : 'text-slate-300 bg-slate-900 border border-slate-800'
                                  }`}
                                  title={eLitri ? "Unità in Litri: ammessi decimali" : "Unità intera: solo numeri interi senza decimali"}
                                >
                                  {artCorrente?.unitaMisura || 'Unità'}
                                </span>
                              </div>

                              <div className="sm:col-span-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!artCorrente) return;
                                    const rawQ = quantitaParteDaUsare;
                                    if (rawQ <= 0) return;
                                    const q = eLitri ? Number(rawQ.toFixed(2)) : Math.round(rawQ);

                                    const existingIdx = formManutRicambi.findIndex(r => r.articoloId === artCorrente.id);
                                    if (existingIdx !== -1) {
                                      const updated = [...formManutRicambi];
                                      const nuovaQ = eLitri
                                        ? Number((updated[existingIdx].quantita + q).toFixed(2))
                                        : Math.round(updated[existingIdx].quantita + q);
                                      updated[existingIdx].quantita = nuovaQ;
                                      updated[existingIdx].subtotale = nuovaQ * (artCorrente.costoUnitario || 0);
                                      setFormManutRicambi(updated);
                                    } else {
                                      setFormManutRicambi(prev => [
                                        ...prev,
                                        {
                                          articoloId: artCorrente.id,
                                          articoloCodice: artCorrente.codice,
                                          articoloNome: artCorrente.nome,
                                          quantita: q,
                                          unitaMisura: artCorrente.unitaMisura,
                                          costoUnitario: artCorrente.costoUnitario,
                                          subtotale: q * (artCorrente.costoUnitario || 0)
                                        }
                                      ]);
                                    }
                                    setParteSelezionataId('');
                                    setQuantitaParteDaUsare(1);
                                  }}
                                  disabled={!parteSelezionataId}
                                  className={`w-full p-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition-all ${
                                    parteSelezionataId
                                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer shadow'
                                      : 'bg-slate-800 text-slate-600 cursor-not-allowed'
                                  }`}
                                >
                                  <PlusCircle className="w-3.5 h-3.5" />
                                  <span>Aggiungi</span>
                                </button>
                              </div>
                            </>
                          );
                        })()}
                      </div>

                      {formManutRicambi.length > 0 && (
                        <div className="flex items-center justify-between pt-1 border-t border-slate-800 text-[11px]">
                          <span className="text-slate-400">
                            Totale valore ricambi impiegati: <strong className="text-amber-300 font-mono">€ {formManutRicambi.reduce((acc, r) => acc + (r.subtotale || 0), 0).toFixed(2)}</strong>
                          </span>
                          <span className="text-[10px] text-amber-400 font-bold bg-amber-950/50 px-2 py-0.5 rounded border border-amber-800/40">
                            ✓ Applicato automaticamente al Costo Totale
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                /* CASO B: OFFICINA ESTERNA (RISOLUZIONE MENÙ A TENDINA SPAGINATO) */
                <div className="space-y-2 bg-slate-950/50 p-3 rounded-2xl border border-slate-800">
                  <label className="block text-slate-300 font-bold mb-1">
                    Officina / Fornitore Esecutore Esterno
                  </label>
                  {contatti.filter(c => c.tipo === 'officina' || c.tipo === 'fornitore').length > 0 && (
                    <div className="space-y-1">
                      <select
                        onChange={(e) => {
                          if (e.target.value) setFormManutOfficina(e.target.value);
                        }}
                        value=""
                        className="w-full p-2 rounded-xl bg-slate-900 border border-slate-700 text-amber-300 text-xs cursor-pointer"
                      >
                        <option value="">-- Seleziona rapidamente da Rubrica Contatti / Officine --</option>
                        {contatti.filter(c => c.tipo === 'officina' || c.tipo === 'fornitore').map(c => (
                          <option key={c.id} value={c.ragioneSociale}>
                            {c.ragioneSociale} ({c.citta ? `${c.citta} - ` : ''}{c.tipo})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <input
                    type="text"
                    required
                    value={formManutOfficina}
                    onChange={(e) => setFormManutOfficina(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    placeholder="es. Officina AutoMassa Srl, Concessionaria Ford, Carrozzeria..."
                  />
                </div>
              )}

              {/* 6. COSTO E FATTURA */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-slate-400 font-bold">Costo Totale Complessivo (€)</label>
                    {formManutInSede && (
                      <span className="text-[10px] text-amber-300 bg-amber-950/70 px-2 py-0.5 rounded-full border border-amber-700/60 font-mono font-bold">
                        ⚡ Calcolato da ricambi
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={formManutCosto}
                    onChange={(e) => setFormManutCosto(Number(e.target.value))}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-amber-400 font-mono font-bold text-sm"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">
                    {formManutInSede ? 'Rif. Scheda / Rapporto Interno (Opzionale)' : 'Numero Fattura / Ricevuta Fiscale (Opzionale)'}
                  </label>
                  <input
                    type="text"
                    value={formManutFattura}
                    onChange={(e) => setFormManutFattura(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    placeholder={formManutInSede ? 'es. RAP-INT-2026/04' : 'es. FT-2026/102'}
                  />
                </div>
              </div>

              {/* 7. DESCRIZIONE LAVORI ESEGUITI */}
              <div>
                <label className="block text-slate-400 font-bold mb-1">Descrizione Lavori Eseguiti</label>
                <textarea
                  rows={2}
                  required
                  value={formManutDescrizione}
                  onChange={(e) => setFormManutDescrizione(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  placeholder="Es. Sostituzione olio motore e filtro, controllo livello liquidi e pressione gomme..."
                />
              </div>

              {/* PULSANTI ANNULLA E SALVA */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setModaleNuovaManutenzioneAperta(false);
                    setManutenzioneInModifica(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black uppercase flex items-center gap-1.5 shadow-lg active:scale-95 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{manutenzioneInModifica ? 'Salva Modifiche' : 'Salva Manutenzione'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE CONFERMA ELIMINAZIONE FATTURA TAGLIANDO (ADMIN / TESORIERE) */}
      {manutenzioneDaEliminare && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-slate-900 border-2 border-rose-500/60 rounded-3xl max-w-md w-full p-5 shadow-2xl space-y-4 text-xs text-slate-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-black text-white uppercase">Conferma Rimozione Fattura Tagliando</h3>
              <button type="button" onClick={() => setManutenzioneDaEliminare(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-300">
              Vuoi rimuovere definitivamente l&apos;intervento/fattura <strong className="text-amber-300">{manutenzioneDaEliminare.mezzoSigla}</strong> ({manutenzioneDaEliminare.fatturaNumero || manutenzioneDaEliminare.dataIntervento} • € {manutenzioneDaEliminare.costoTotale.toFixed(2)})?
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setManutenzioneDaEliminare(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
              >
                Annulla
              </button>
              <button
                type="button"
                onClick={() => eliminaManutenzioniAutonomamente([manutenzioneDaEliminare.id])}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black uppercase cursor-pointer"
              >
                Rimuovi Fattura
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE RICHIESTA MODIFICA / RIMOZIONE FATTURA TAGLIANDO (OPERATORI MEZZI -> ADMIN / TESORIERE) */}
      {modaleRichiestaFatturaAperta && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-slate-900 border-2 border-amber-500/60 rounded-3xl max-w-lg w-full p-5 shadow-2xl space-y-4 text-xs text-slate-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-black text-white uppercase">
                Richiedi {richiestaFatturaAzione === 'rimozione' ? 'Rimozione' : 'Modifica'} Fattura Tagliando ({richiestaFatturaTargetIds.length})
              </h3>
              <button type="button" onClick={() => setModaleRichiestaFatturaAperta(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-slate-400">
              La richiesta verrà inoltrata all&apos;<strong className="text-white">Amministratore</strong> e al <strong className="text-white">Tesoriere</strong>, che decideranno se attuare o meno la {richiestaFatturaAzione === 'rimozione' ? 'rimozione' : 'modifica'}.
            </p>
            <form onSubmit={inviaRichiestaModificaFatture} className="space-y-3">
              <div>
                <label className="block text-slate-300 font-bold mb-1">Motivazione richiesta *</label>
                <textarea
                  rows={2}
                  required
                  value={richiestaFatturaMotivazione}
                  onChange={(e) => setRichiestaFatturaMotivazione(e.target.value)}
                  placeholder="Spiega il motivo della richiesta..."
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              {richiestaFatturaAzione === 'modifica' && (
                <div>
                  <label className="block text-slate-300 font-bold mb-1">Dettagli modifiche desiderate</label>
                  <textarea
                    rows={2}
                    value={richiestaFatturaDettagli}
                    onChange={(e) => setRichiestaFatturaDettagli(e.target.value)}
                    placeholder="Indica importo corretto, numero fattura, data o descrizione..."
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </div>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModaleRichiestaFatturaAperta(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black uppercase cursor-pointer"
                >
                  Invia Richiesta ad Admin / Tesoriere
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE NUOVA / MODIFICA DOTAZIONE MAGAZZINO MEZZI */}
      {modaleNuovaDotazioneAperta && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border-2 border-amber-500/50 rounded-3xl max-w-lg w-full max-h-[92dvh] overflow-y-auto p-5 shadow-2xl text-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Package className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-black text-white uppercase">
                  {dotazioneInModifica ? 'Modifica Dotazione Bordo Mezzo' : 'Nuova Dotazione Bordo Mezzo'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModaleNuovaDotazioneAperta(false);
                  setDotazioneInModifica(null);
                }}
                className="p-1.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSalvaDotazione} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Mezzo Assegnato</label>
                  <select
                    value={formDotMezzoSigla}
                    onChange={(e) => setFormDotMezzoSigla(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-amber-400 font-mono font-bold"
                  >
                    {mezziOrdinati.map((m) => (
                      <option key={m.id} value={m.sigla}>
                        {m.sigla} — {m.modello}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Categoria Dotazione</label>
                  <select
                    value={formDotCategoria}
                    onChange={(e) => setFormDotCategoria(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  >
                    {Array.from(new Set([...categorieDotazione, ...(formDotCategoria ? [formDotCategoria] : [])])).map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-bold mb-1">Nome Oggetto / Dispositivo</label>
                <input
                  type="text"
                  required
                  value={formDotNome}
                  onChange={(e) => setFormDotNome(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  placeholder="es. Bombola Ossigeno 10 Litri O2"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Quantità</label>
                  <input
                    type="number"
                    min={1}
                    value={formDotQuantita}
                    onChange={(e) => setFormDotQuantita(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Matricola</label>
                  <input
                    type="text"
                    value={formDotMatricola}
                    onChange={(e) => setFormDotMatricola(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                    placeholder="es. O2-491"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Pressione (BAR)</label>
                  <input
                    type="number"
                    value={formDotBar ?? ''}
                    onChange={(e) => setFormDotBar(e.target.value ? Number(e.target.value) : undefined)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                    placeholder="es. 200"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Scad. Revisione</label>
                  <input
                    type="date"
                    value={formDotScadenza}
                    onChange={(e) => setFormDotScadenza(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Stato Dotazione</label>
                  <select
                    value={formDotStato}
                    onChange={(e) => setFormDotStato(e.target.value as DotazioneMagazzinoMezzo['stato'])}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  >
                    <option value="Pronto all'Uso">Pronto all&apos;Uso</option>
                    <option value="Da Ricaricare">Da Ricaricare</option>
                    <option value="In Revisione">In Revisione</option>
                    <option value="Scaduto">Scaduto</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Note</label>
                  <input
                    type="text"
                    value={formDotNote}
                    onChange={(e) => setFormDotNote(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    placeholder="Eventuali note di bordo..."
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setModaleNuovaDotazioneAperta(false);
                    setDotazioneInModifica(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black uppercase flex items-center gap-1.5 shadow-lg active:scale-95 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{dotazioneInModifica ? 'Salva Modifiche' : 'Aggiungi Dotazione'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE NUOVA / MODIFICA SEGNALAZIONE GUASTO O SINISTRO */}
      {modaleGuastoAperta && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border-2 border-rose-500/60 rounded-3xl max-w-2xl w-full max-h-[92dvh] overflow-y-auto p-5 shadow-2xl text-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-rose-400" />
                <h3 className="text-base font-black text-white uppercase">
                  {guastoInModifica ? `Modifica Segnalazione — ${guastoInModifica.mezzoSigla}` : 'Nuova Segnalazione Guasto / Sinistro'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModaleGuastoAperta(false);
                  setGuastoInModifica(null);
                }}
                className="p-1.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSalvaGuastoForm} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Mezzo *</label>
                  <select
                    required
                    value={formGuastoMezzoSigla}
                    onChange={(e) => {
                      const sigla = e.target.value;
                      setFormGuastoMezzoSigla(sigla);
                      if (!guastoInModifica) {
                        const m = mezzi.find((x) => x.sigla === sigla);
                        if (m?.chilometraggioAttuale) setFormGuastoKm(String(m.chilometraggioAttuale));
                      }
                    }}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-amber-400 font-mono font-bold"
                  >
                    {mezziOrdinati.map((m) => (
                      <option key={m.id} value={m.sigla}>
                        {m.sigla} — {m.modello} ({m.targa})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Tipologia Evento *</label>
                  <select
                    value={formGuastoTipo}
                    onChange={(e) => setFormGuastoTipo(e.target.value as TipoSegnalazioneGuasto)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  >
                    <option value="Guasto Meccanico">Guasto Meccanico</option>
                    <option value="Danno Carrozzeria">Danno Carrozzeria</option>
                    <option value="Sinistro Stradale">Sinistro Stradale</option>
                    <option value="Guasto Apparecchiature / Sanitario">Guasto Apparecchiature / Sanitario</option>
                    <option value="Pneumatici / Freni / Luci">Pneumatici / Freni / Luci</option>
                    <option value="Altro">Altro</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Gravità *</label>
                  <select
                    value={formGuastoGravita}
                    onChange={(e) => setFormGuastoGravita(e.target.value as GravitaGuastoMezzo)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  >
                    <option value="Lieve / Utilizzabile">Lieve / Utilizzabile</option>
                    <option value="Attenzione / Con Riserva">Attenzione / Con Riserva</option>
                    <option value="Critico / Fuori Servizio">Critico / Fuori Servizio</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Stato Pratica</label>
                  <select
                    value={formGuastoStato}
                    onChange={(e) => setFormGuastoStato(e.target.value as StatoSegnalazioneGuasto)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  >
                    <option value="Aperta">Aperta</option>
                    <option value="In Officina / Presa in Carico">In Officina / Presa in Carico</option>
                    <option value="Risolta">Risolta</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Data e Ora</label>
                  <input
                    type="text"
                    value={formGuastoDataOra}
                    onChange={(e) => setFormGuastoDataOra(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                    placeholder="GG/MM/AAAA HH:MM"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Luogo Evento</label>
                  <input
                    type="text"
                    value={formGuastoLuogo}
                    onChange={(e) => setFormGuastoLuogo(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    placeholder="es. Via Aurelia / Autoparco"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Chilometraggio (km)</label>
                  <input
                    type="number"
                    value={formGuastoKm}
                    onChange={(e) => setFormGuastoKm(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                    placeholder="es. 142500"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Segnalato da</label>
                  <input
                    type="text"
                    value={formGuastoSegnalatoDa}
                    onChange={(e) => setFormGuastoSegnalatoDa(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    placeholder="Nome operatore / volontario"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-bold mb-1">Descrizione Dettagliata Guasto / Sinistro *</label>
                <textarea
                  required
                  rows={3}
                  value={formGuastoDescrizione}
                  onChange={(e) => setFormGuastoDescrizione(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  placeholder="Descrivi il guasto meccanico, danno carrozzeria o dinamica del sinistro..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-950 p-3 rounded-xl border border-slate-800">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-rose-300">
                  <input
                    type="checkbox"
                    checked={formGuastoFermo}
                    onChange={(e) => setFormGuastoFermo(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-900 text-rose-500"
                  />
                  <span>Richiedi fermo immediato (Fuori Servizio)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer font-bold text-amber-300">
                  <input
                    type="checkbox"
                    checked={formGuastoTerzi}
                    onChange={(e) => setFormGuastoTerzi(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-900 text-amber-500"
                  />
                  <span>Coinvolti terzi / CID assicurativo</span>
                </label>
                {formGuastoTerzi && (
                  <div className="sm:col-span-2">
                    <input
                      type="text"
                      value={formGuastoControparte}
                      onChange={(e) => setFormGuastoControparte(e.target.value)}
                      className="w-full p-2 rounded-lg bg-slate-900 border border-amber-500/40 text-white"
                      placeholder="Dati controparte, targa, compagnia assicurativa, testimoni..."
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-slate-400 font-bold mb-1">Note Officina / Riparazione</label>
                  <input
                    type="text"
                    value={formGuastoNoteOfficina}
                    onChange={(e) => setFormGuastoNoteOfficina(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    placeholder="Esito officina, ricambi ordinati..."
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Costo Riparazione (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={formGuastoCosto}
                    onChange={(e) => setFormGuastoCosto(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                    placeholder="0.00"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-slate-400 font-bold">Foto Allegati (max 3)</label>
                  {formGuastoFoto.length < 3 && (
                    <label className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold cursor-pointer border border-slate-700">
                      + Allega Foto
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={handleAllegaFotoGuasto}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
                {formGuastoFoto.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {formGuastoFoto.map((src, idx) => (
                      <div key={idx} className="relative w-20 h-20 rounded-xl overflow-hidden border border-slate-700">
                        <img src={src} alt={`Allegato ${idx + 1}`} className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => setFormGuastoFoto((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute top-1 right-1 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center text-[10px] font-black cursor-pointer"
                          title="Rimuovi foto"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setModaleGuastoAperta(false);
                    setGuastoInModifica(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black uppercase flex items-center gap-1.5 shadow-lg active:scale-95 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{guastoInModifica ? 'Salva Modifiche' : 'Registra Segnalazione'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODALE ASSEGNAZIONE SINGOLO MEZZO A SEZIONE TERRITORIALE */}
      {modaleAssegnaSedeAperta && mezzoPerAssegnazioneSede && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border-2 border-rose-500/60 rounded-3xl max-w-md w-full p-5 shadow-2xl text-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-rose-400" />
                <h3 className="text-base font-black text-white uppercase">
                  Assegna Mezzo {mezzoPerAssegnazioneSede.sigla}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModaleAssegnaSedeAperta(false)}
                className="p-1.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 font-bold">Veicolo:</span>
                  <span className="font-mono font-black text-amber-400 text-sm">{mezzoPerAssegnazioneSede.sigla}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Modello:</span>
                  <span className="text-white font-semibold">{mezzoPerAssegnazioneSede.modello}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Attuale Stazionamento:</span>
                  <span className="text-rose-300 font-bold">{mezzoPerAssegnazioneSede.sedeStazionamento || 'Nessuna'}</span>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1.5 uppercase tracking-wide">
                  Seleziona Nuova Sezione Territoriale di Destinazione:
                </label>
                <select
                  value={sedeSceltaSingola}
                  onChange={(e) => setSedeSceltaSingola(e.target.value)}
                  className="w-full p-3 rounded-xl bg-slate-950 border-2 border-rose-500/60 text-white font-bold text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                >
                  {listaSedi.map((s) => (
                    <option key={s.id} value={s.nome}>
                      🏢 {s.nome} ({s.comune})
                    </option>
                  ))}
                  {!listaSedi.some((s) => s.nome === sedeSceltaSingola) && sedeSceltaSingola && (
                    <option value={sedeSceltaSingola}>{sedeSceltaSingola}</option>
                  )}
                </select>
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed bg-slate-950/60 p-2.5 rounded-xl border border-slate-800">
                ℹ️ L'assegnazione aggiornerà in tempo reale sia la scheda del mezzo che l'anagrafica della sezione territoriale, sincronizzando l'autoparco stazionato.
              </p>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModaleAssegnaSedeAperta(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
                >
                  Annulla
                </button>
                <button
                  type="button"
                  onClick={() => {
                    eseguiAssegnazioneMezziASede([mezzoPerAssegnazioneSede.sigla], sedeSceltaSingola);
                    setModaleAssegnaSedeAperta(false);
                  }}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black uppercase flex items-center gap-1.5 shadow-lg active:scale-95 transition-all cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Conferma Assegnazione</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODALE ASSEGNAZIONE MULTIPLA DI MEZZI A SEZIONE TERRITORIALE */}
      {modaleAssegnazioneMultiplaAperta && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border-2 border-rose-500/60 rounded-3xl max-w-2xl w-full p-5 shadow-2xl text-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-rose-400" />
                <h3 className="text-base font-black text-white uppercase">
                  Assegna Mezzi a Sezione Territoriale
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModaleAssegnazioneMultiplaAperta(false)}
                className="p-1.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-bold mb-1.5 uppercase tracking-wide">
                  1. Seleziona la Sezione Territoriale di Destinazione:
                </label>
                <select
                  value={sedeTargetMultipla}
                  onChange={(e) => {
                    const nuovaSede = e.target.value;
                    setSedeTargetMultipla(nuovaSede);
                    // Pre-seleziona i mezzi che già appartengono a questa sede
                    const gia = mezzi.filter((m) => m.sedeStazionamento === nuovaSede).map((m) => m.sigla);
                    setMezziSelezionatiMultipli(gia);
                  }}
                  className="w-full p-3 rounded-xl bg-slate-950 border-2 border-rose-500/60 text-rose-300 font-bold text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                >
                  {listaSedi.map((s) => (
                    <option key={s.id} value={s.nome}>
                      🏢 {s.nome} ({s.comune})
                    </option>
                  ))}
                  {!listaSedi.some((s) => s.nome === sedeTargetMultipla) && sedeTargetMultipla && (
                    <option value={sedeTargetMultipla}>{sedeTargetMultipla}</option>
                  )}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-slate-300 font-bold uppercase tracking-wide">
                    2. Seleziona uno o più Mezzi da Assegnare a questa Sede:
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMezziSelezionatiMultipli(mezziOrdinati.map((m) => m.sigla))}
                      className="text-[11px] text-rose-400 hover:text-rose-300 font-bold underline cursor-pointer"
                    >
                      Seleziona Tutti
                    </button>
                    <span className="text-slate-600">•</span>
                    <button
                      type="button"
                      onClick={() => setMezziSelezionatiMultipli([])}
                      className="text-[11px] text-slate-400 hover:text-white underline cursor-pointer"
                    >
                      Deseleziona Tutti
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto p-1 bg-slate-950/70 rounded-2xl border border-slate-800">
                  {mezziOrdinati.map((m) => {
                    const isSelezionato = mezziSelezionatiMultipli.includes(m.sigla);
                    const isGiaInQuestaSede = m.sedeStazionamento === sedeTargetMultipla;

                    return (
                      <div
                        key={m.id}
                        onClick={() => {
                          if (isSelezionato) {
                            setMezziSelezionatiMultipli(mezziSelezionatiMultipli.filter((s) => s !== m.sigla));
                          } else {
                            setMezziSelezionatiMultipli([...mezziSelezionatiMultipli, m.sigla]);
                          }
                        }}
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition-all ${
                          isSelezionato
                            ? 'bg-rose-950/50 border-rose-500 text-white shadow-md'
                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 overflow-hidden">
                          <input
                            type="checkbox"
                            checked={isSelezionato}
                            onChange={() => {}}
                            className="w-4 h-4 rounded text-rose-600 focus:ring-rose-500 cursor-pointer pointer-events-none"
                          />
                          <div className="truncate">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-black text-amber-400 text-xs">{m.sigla}</span>
                              <span className="text-[10px] text-slate-400 truncate">{m.modello}</span>
                            </div>
                            <span className="text-[10px] text-slate-400 block truncate">
                              Attuale: <strong className={isGiaInQuestaSede ? 'text-emerald-400' : 'text-slate-300'}>{m.sedeStazionamento}</strong>
                            </span>
                          </div>
                        </div>

                        {isGiaInQuestaSede && (
                          <span className="px-1.5 py-0.2 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800 text-[9px] font-bold uppercase shrink-0">
                            Presente
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-300">
                  Mezzi selezionati per <strong>{sedeTargetMultipla}</strong>:
                </span>
                <span className="font-mono font-black text-rose-400 text-sm">
                  {mezziSelezionatiMultipli.length} Mezzi
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModaleAssegnazioneMultiplaAperta(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
                >
                  Annulla
                </button>
                <button
                  type="button"
                  onClick={() => {
                    eseguiAssegnazioneMezziASede(mezziSelezionatiMultipli, sedeTargetMultipla);
                    setModaleAssegnazioneMultiplaAperta(false);
                  }}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black uppercase flex items-center gap-1.5 shadow-lg active:scale-95 transition-all cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Conferma Assegnazione ({mezziSelezionatiMultipli.length} Mezzi)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODALE NUOVO / MODIFICA ARTICOLO MAGAZZINO MEZZI */}
      {modaleParteAperta && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border-2 border-amber-500/50 rounded-3xl max-w-lg w-full p-5 shadow-2xl text-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Wrench className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-black text-white uppercase">
                  {parteInModifica ? `Modifica Articolo: ${parteInModifica.codice}` : 'Nuovo Articolo Magazzino Mezzi'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModaleParteAperta(false)}
                className="p-1.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const nuovaParte: ArticoloMagazzinoMezzi = {
                  id: parteInModifica ? parteInModifica.id : `part-${Date.now()}`,
                  codice: formParteCodice.trim().toUpperCase(),
                  nome: formParteNome.trim(),
                  categoria: formParteCategoria,
                  compatibilitaMezzi: formParteCompatibilita.trim(),
                  giacenza: Number(formParteGiacenza),
                  unitaMisura: formParteUnita,
                  scortaMinima: Number(formParteScortaMin),
                  costoUnitario: Number(formParteCosto),
                  fornitore: formParteFornitore.trim(),
                  ubicazioneScaffale: formParteUbicazione.trim(),
                  note: formParteNote.trim()
                };

                let aggiornati: ArticoloMagazzinoMezzi[];
                if (parteInModifica) {
                  aggiornati = magazzinoParti.map((p) => (p.id === parteInModifica.id ? nuovaParte : p));
                } else {
                  aggiornati = [nuovaParte, ...magazzinoParti];
                }
                salvaMagazzinoParti(
                  aggiornati,
                  parteInModifica
                    ? `Modifica articolo e giacenza: ${nuovaParte.nome} (${nuovaParte.codice})`
                    : `Nuovo inserimento articolo: ${nuovaParte.nome} (${nuovaParte.codice})`
                );
                setModaleParteAperta(false);
                avvisa(`Articolo "${nuovaParte.nome}" salvato a magazzino.`);
              }}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Codice Articolo</label>
                  <input
                    type="text"
                    required
                    value={formParteCodice}
                    onChange={(e) => setFormParteCodice(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-amber-400 font-mono font-bold"
                    placeholder="es. LUB-5W30"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Categoria Ricambio</label>
                  <select
                    value={formParteCategoria}
                    onChange={(e) => setFormParteCategoria(e.target.value as any)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                  >
                    <option value="Lubrificanti & Olio">Lubrificanti & Olio</option>
                    <option value="Liquidi & Refrigeranti">Liquidi & Refrigeranti</option>
                    <option value="Lampadine & Fusibili">Lampadine & Fusibili</option>
                    <option value="Filtri & Candele">Filtri & Candele</option>
                    <option value="Freni & Pastiglie">Freni & Pastiglie</option>
                    <option value="Tergicristalli & Spazzole">Tergicristalli & Spazzole</option>
                    <option value="Batterie & Elettrico">Batterie & Elettrico</option>
                    <option value="Varie Riparazioni">Varie Riparazioni</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-bold mb-1">Nome Articolo / Ricambio</label>
                <input
                  type="text"
                  required
                  value={formParteNome}
                  onChange={(e) => setFormParteNome(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  placeholder="es. Olio Motore 5W-30 Sintetico LongLife"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-bold mb-1">Compatibilità Automezzi</label>
                <input
                  type="text"
                  value={formParteCompatibilita}
                  onChange={(e) => setFormParteCompatibilita(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-teal-300"
                  placeholder="es. Fiat Ducato T4606/T4609, Iveco Daily T4615..."
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Giacenza Iniziale</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={formParteGiacenza}
                    onChange={(e) => setFormParteGiacenza(Number(e.target.value))}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Unità di Misura</label>
                  <select
                    value={formParteUnita}
                    onChange={(e) => setFormParteUnita(e.target.value as any)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  >
                    <option value="Litri">Litri</option>
                    <option value="Pezzi">Pezzi</option>
                    <option value="Kit">Kit</option>
                    <option value="Flaconi">Flaconi</option>
                    <option value="Coppie">Coppie</option>
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-slate-400 font-bold">Scorta Minima</label>
                    <span className="text-[10px] text-amber-400 font-mono">Anche 0</span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={formParteScortaMin}
                    onChange={(e) => {
                      const val = e.target.value === '' ? 0 : Math.max(0, Number(e.target.value));
                      setFormParteScortaMin(val);
                    }}
                    placeholder="0"
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-amber-400 font-mono font-bold focus:border-amber-500 focus:outline-none"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">Imposta 0 se per questo articolo non è richiesta una scorta minima fissa.</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Costo Unitario (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={formParteCosto}
                    onChange={(e) => setFormParteCosto(Number(e.target.value))}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Ubicazione Scaffale</label>
                  <input
                    type="text"
                    value={formParteUbicazione}
                    onChange={(e) => setFormParteUbicazione(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    placeholder="es. Scaffale M1 - Ripiano 2"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-slate-400 font-bold">Fornitore di Riferimento</label>
                  {contatti.length > 0 && (
                    <select
                      onChange={(e) => {
                        if (e.target.value) setFormParteFornitore(e.target.value);
                      }}
                      value=""
                      className="text-[10px] bg-slate-900 text-amber-300 border border-slate-700 rounded px-1.5 py-0.5 cursor-pointer"
                      title="Seleziona un fornitore dalla macrocategoria Contatti"
                    >
                      <option value="">Scegli da Contatti...</option>
                      {contatti.filter(c => c.tipo === 'fornitore' || c.tipo === 'officina').map(c => (
                        <option key={c.id} value={c.ragioneSociale}>
                          {c.ragioneSociale} ({c.citta || c.tipo})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <input
                  type="text"
                  value={formParteFornitore}
                  onChange={(e) => setFormParteFornitore(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  placeholder="es. Ricambi Auto Massa Srl"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-bold mb-1">Note & Specifiche Tecniche</label>
                <textarea
                  rows={2}
                  value={formParteNote}
                  onChange={(e) => setFormParteNote(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  placeholder="Specifiche SAE, omologazioni, intervallo chilometrico..."
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModaleParteAperta(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black uppercase flex items-center gap-1.5 shadow-lg active:scale-95 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Salva Scheda Articolo</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Selettore Foto dalla Galleria Mezzi & Flotta */}
      <ModalSelettoreGalleriaMedia
        open={selettoreGalleriaMezziAperto}
        onClose={() => setSelettoreGalleriaMezziAperto(false)}
        store={galleriaMezziStore}
        titolo="Scegli dalla Galleria Foto Mezzi & Flotta"
        tema="amber"
        selectedId={formFotoGalleriaAssetId}
        operatoreCorrente={operatoreCorrente}
        onSelect={(asset) => {
          setFormFotoDataUrl(asset.dataUrl);
          setFormFotoNome(asset.nome);
          setFormFotoGalleriaAssetId(asset.id);
        }}
      />

      {/* Modale Documenti PDF Singolo Mezzo (Libretto & Allegati) */}
      {mezzoPerDocumenti && (
        <ModalDocumentiSingoloMezzo
          mezzo={mezzoPerDocumenti}
          operatoreCorrente={operatoreCorrente}
          onNotifica={avvisa}
          onChiudi={() => setMezzoPerDocumenti(null)}
        />
      )}

      {/* Anteprima Lightbox Foto Mezzo dalla Card */}
      {anteprimaFotoMezzo && (
        <div
          className="fixed inset-0 z-[75] bg-black/90 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setAnteprimaFotoMezzo(null)}
        >
          <div
            className="bg-slate-950 border border-amber-500/40 rounded-3xl max-w-4xl w-full p-4 sm:p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="min-w-0">
                <h4 className="text-sm font-black text-white truncate">{anteprimaFotoMezzo.titolo}</h4>
                {anteprimaFotoMezzo.sottotitolo && (
                  <p className="text-[11px] text-slate-400 font-mono">{anteprimaFotoMezzo.sottotitolo}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setAnteprimaFotoMezzo(null)}
                className="p-2 rounded-full bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                title="Chiudi anteprima (ESC)"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-slate-900 rounded-2xl p-3 flex items-center justify-center max-h-[72vh] overflow-auto">
              <img
                src={anteprimaFotoMezzo.src}
                alt={anteprimaFotoMezzo.titolo}
                className="max-h-[68vh] w-auto object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
