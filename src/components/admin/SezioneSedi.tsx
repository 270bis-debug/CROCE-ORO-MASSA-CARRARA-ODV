import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2,
  Search,
  PlusCircle,
  MapPin,
  Phone,
  Mail,
  Calendar,
  Clock,
  Car,
  ShieldCheck,
  Edit2,
  Trash2,
  Save,
  X,
  Check,
  ExternalLink,
  Navigation,
  Sparkles,
  Layers,
  CheckCircle2,
  FileText,
  Globe,
  Building,
  RotateCcw,
  Printer,
  Info,
  Shield,
  CreditCard,
  Copy,
  Landmark,
  CheckCheck,
  Share2,
  Wifi,
  Download,
  Eye,
  EyeOff,
  Terminal,
  Megaphone,
  Monitor,
  Target,
  Tags,
  AlertTriangle,
  Nfc,
  KeyRound,
  RefreshCw,
  Upload,
  Image as ImageIcon
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import { SedeAssociativaCompleta, MezzoFlotta, ContoCorrenteSede, LuogoTimbratura, TipologiaSedeItem } from '../../types/adminTypes';
import {
  useTipologieSede,
  salvaTipologieSedeCatalogo,
  TIPOLOGIE_SEDE_DEFAULT,
  getIconaTipologiaSede
} from '../../utils/tipologieSede';
import { formatDateItaly } from '../../utils/italianTime';
import { CONTI_CORRENTI_CROCE_ORO_DEFAULT } from '../../data/adminMockData';
import { GeolocalizzazioneMappaSede } from './GeolocalizzazioneMappaSede';
import { getRaggioMetriSede } from '../../utils/sediNormalize';
import { inviaNotificaModificaAdmin } from '../../utils/notificaModificaAdmin';
import { realtime } from '../../services/realtime';
import { useTitoloDatabase, useNomiSottosezioniCustom } from '../../hooks/useNomiDatabase';
import { getTitoloSottosezione } from '../../constants/macroCategorie';
import { GestioneMetodiPagamentoCustomPanel } from './GestioneMetodiPagamentoCustomPanel';
import { PdfAnteprimaWorkflowModal } from './PdfAnteprimaWorkflowModal';
import { generaBytesDaJsPDF } from '../../utils/pdfWorkflowUtils';
import {
  DatiCartaIntestata,
  getDatiCartaIntestata,
  aggiornaCacheLocaleCartaIntestata,
  formattaSocialCartaIntestata,
  salvaDatiCartaIntestata,
  ripristinaDatiCartaIntestataDefault,
  sincronizzaDatiCartaIntestataDaServer,
  ascoltaModificheCartaIntestata
} from '../../utils/cartaIntestataStore';
import {
  disegnaHeaderIstituzionale,
  disegnaFooterIstituzionale
} from '../../utils/pdfInstitutionalLayout';
import {
  RaspberryKioskTargetMode,
  buildRaspberryKioskUrl,
  generaContenutoNmConnection,
  generaContenutoRaspberryConf,
  generaContenutoWpaSupplicant,
  generaScriptSetupWifiRaspberry,
  scaricaFileTestoLinux,
  slugifyNomeSedeFile
} from '../../utils/raspberryDisplayConfig';
import {
  calcolaHashCodiceRaspberry,
  ensureSedeRaspberryConfig,
  generaCodiceRaspberrySede,
  maskCodiceRaspberry
} from '../../utils/raspberryNfc';
import { getConfiguredPublicUrl } from '../../utils/publicUrl';
import { ModalAutoconfigRaspberrySezione } from '../ModalAutoconfigRaspberrySezione';

interface SezioneSediProps {
  sedi: SedeAssociativaCompleta[];
  onAggiornaSedi: (sedi: SedeAssociativaCompleta[]) => void;
  luoghiTimbratura?: LuogoTimbratura[];
  mezzi?: MezzoFlotta[];
  onAggiornaMezzi?: (mezzi: MezzoFlotta[]) => void;
  operatoreCorrente?: string;
  isAdmin?: boolean;
  puoGestireWifiRaspberry?: boolean;
  onNotificaRadio?: (testo: string, tipo?: 'centrale' | 'mezzo' | 'sistema' | 'allarme') => void;
  allowedSubtabs?: string[] | null;
}

export const SezioneSedi: React.FC<SezioneSediProps> = ({
  sedi,
  onAggiornaSedi,
  luoghiTimbratura = [],
  mezzi = [],
  onAggiornaMezzi,
  operatoreCorrente = 'Amministratore',
  isAdmin = true,
  puoGestireWifiRaspberry,
  onNotificaRadio,
  allowedSubtabs = null
}) => {
  const canManageWifiRaspberry = puoGestireWifiRaspberry !== undefined ? puoGestireWifiRaspberry : isAdmin;
  const nomiSubCustom = useNomiSottosezioniCustom();
  const [sottoTab, setSottoTab] = useState<'elenco' | 'mappa' | 'autoparco' | 'cartaIntestata' | 'contiCorrenti' | 'tipologieSede'>('elenco');
  const canShowSubtab = (id: string) => !allowedSubtabs || allowedSubtabs.includes(id);

  // Catalogo dinamico Tipologie Sede (sincronizzato localStorage + cloud)
  const tipologieSedeCatalogo = useTipologieSede();
  const ICONE_TIPOLOGIA_SEDE = ['🏛️', '🚑', '🏥', '📦', '🚨', '🏢', '🏖️', '⛰️', '🏠', '🛰️', '🚒', '⚓'];
  const [ricercaTipologiaSede, setRicercaTipologiaSede] = useState('');
  const [modaleTipologiaSedeAperta, setModaleTipologiaSedeAperta] = useState(false);
  const [tipologiaSedeInModifica, setTipologiaSedeInModifica] = useState<TipologiaSedeItem | null>(null);
  const [formTipoSedeNome, setFormTipoSedeNome] = useState('');
  const [formTipoSedeDescrizione, setFormTipoSedeDescrizione] = useState('');
  const [formTipoSedeIcona, setFormTipoSedeIcona] = useState('🏢');
  const [erroreFormTipoSede, setErroreFormTipoSede] = useState<string | null>(null);
  const [tipologiaSedeDaEliminare, setTipologiaSedeDaEliminare] = useState<TipologiaSedeItem | null>(null);
  const [tipologiaSedeSostitutiva, setTipologiaSedeSostitutiva] = useState('');

  // Unifica catalogo Tipologie Sede con eventuali tipologie già presenti sulle sedi in archivio
  const tipologieSedeUnificate = React.useMemo<TipologiaSedeItem[]>(() => {
    const map = new Map<string, TipologiaSedeItem>();
    tipologieSedeCatalogo.forEach((t) => {
      map.set(t.nome.trim().toLowerCase(), t);
    });
    sedi.forEach((s) => {
      const k = String(s.tipologia || '').trim().toLowerCase();
      if (k && !map.has(k)) {
        map.set(k, {
          id: `tipo-sede-auto-${k.replace(/[^a-z0-9]/g, '-')}`,
          nome: String(s.tipologia).trim(),
          descrizione: 'Tipologia rilevata in archivio sedi associative',
          icona: getIconaTipologiaSede(s.tipologia, tipologieSedeCatalogo),
          predefinita: false,
        });
      }
    });
    return Array.from(map.values());
  }, [tipologieSedeCatalogo, sedi]);

  const persistiTipologieSede = (nuovaLista: TipologiaSedeItem[]) => {
    const salvate = salvaTipologieSedeCatalogo(nuovaLista);
    realtime.syncTipologieSede(salvate);
    return salvate;
  };

  const apriNuovaTipologiaSede = () => {
    setTipologiaSedeInModifica(null);
    setFormTipoSedeNome('');
    setFormTipoSedeDescrizione('');
    setFormTipoSedeIcona('🏢');
    setErroreFormTipoSede(null);
    setModaleTipologiaSedeAperta(true);
  };

  const apriModificaTipologiaSede = (item: TipologiaSedeItem) => {
    setTipologiaSedeInModifica(item);
    setFormTipoSedeNome(item.nome);
    setFormTipoSedeDescrizione(item.descrizione || '');
    setFormTipoSedeIcona(item.icona || '🏢');
    setErroreFormTipoSede(null);
    setModaleTipologiaSedeAperta(true);
  };

  const handleSalvaTipologiaSede = (e: React.FormEvent) => {
    e.preventDefault();
    const nomePulito = formTipoSedeNome.trim();
    if (!nomePulito) {
      setErroreFormTipoSede('Inserisci la denominazione della tipologia sede.');
      return;
    }
    const duplicato = tipologieSedeUnificate.some(
      (t) =>
        t.nome.trim().toLowerCase() === nomePulito.toLowerCase() &&
        (!tipologiaSedeInModifica || t.id !== tipologiaSedeInModifica.id)
    );
    if (duplicato) {
      setErroreFormTipoSede(`Esiste già una tipologia sede denominata "${nomePulito}".`);
      return;
    }

    if (tipologiaSedeInModifica) {
      const vecchioNome = tipologiaSedeInModifica.nome;
      const esisteInCatalogo = tipologieSedeCatalogo.some((t) => t.id === tipologiaSedeInModifica.id);
      const aggiornata: TipologiaSedeItem = {
        ...tipologiaSedeInModifica,
        nome: nomePulito,
        descrizione: formTipoSedeDescrizione.trim(),
        icona: formTipoSedeIcona || '🏢',
      };
      const nuovaLista = esisteInCatalogo
        ? tipologieSedeCatalogo.map((t) => (t.id === tipologiaSedeInModifica.id ? aggiornata : t))
        : [...tipologieSedeCatalogo, aggiornata];
      persistiTipologieSede(nuovaLista);

      // Se rinominata, aggiorna automaticamente tutte le sedi collegate
      if (vecchioNome.trim().toLowerCase() !== nomePulito.toLowerCase()) {
        const sediAggiornate = sedi.map((s) =>
          String(s.tipologia || '').trim().toLowerCase() === vecchioNome.trim().toLowerCase()
            ? { ...s, tipologia: nomePulito }
            : s
        );
        onAggiornaSedi(sediAggiornate);
      }
      if (!isAdmin) {
        inviaNotificaModificaAdmin(
          'sedi',
          'Modifica tipologia sede',
          `Aggiornata tipologia sede "${vecchioNome}" → "${nomePulito}"`,
          operatoreCorrente
        );
      }
      mostraAvviso(`✓ Tipologia sede "${nomePulito}" aggiornata con successo.`);
    } else {
      const nuova: TipologiaSedeItem = {
        id: `tipo-sede-${Date.now()}`,
        nome: nomePulito,
        descrizione: formTipoSedeDescrizione.trim(),
        icona: formTipoSedeIcona || '🏢',
        predefinita: false,
        dataCreazione: formatDateItaly(),
      };
      persistiTipologieSede([...tipologieSedeCatalogo, nuova]);
      if (!isAdmin) {
        inviaNotificaModificaAdmin(
          'sedi',
          'Nuova tipologia sede',
          `Creata tipologia sede "${nomePulito}"`,
          operatoreCorrente
        );
      }
      mostraAvviso(`✓ Nuova tipologia sede "${nomePulito}" aggiunta al catalogo.`);
    }
    setModaleTipologiaSedeAperta(false);
    setTipologiaSedeInModifica(null);
  };

  const richiediEliminazioneTipologiaSede = (item: TipologiaSedeItem) => {
    const altre = tipologieSedeUnificate.filter((t) => t.id !== item.id);
    if (altre.length === 0) {
      mostraAvviso('⚠️ Deve rimanere almeno una tipologia sede attiva nel catalogo.');
      return;
    }
    setTipologiaSedeDaEliminare(item);
    setTipologiaSedeSostitutiva(altre[0].nome);
  };

  const confermaEliminazioneTipologiaSede = () => {
    if (!tipologiaSedeDaEliminare) return;
    const targetNome = tipologiaSedeDaEliminare.nome;
    const sediCollegate = sedi.filter(
      (s) => String(s.tipologia || '').trim().toLowerCase() === targetNome.trim().toLowerCase()
    );
    const nuovaLista = tipologieSedeUnificate.filter((t) => t.id !== tipologiaSedeDaEliminare.id);
    if (nuovaLista.length === 0) {
      mostraAvviso('⚠️ Deve rimanere almeno una tipologia sede nel catalogo.');
      setTipologiaSedeDaEliminare(null);
      return;
    }
    if (sediCollegate.length > 0 && tipologiaSedeSostitutiva) {
      const sediAggiornate = sedi.map((s) =>
        String(s.tipologia || '').trim().toLowerCase() === targetNome.trim().toLowerCase()
          ? { ...s, tipologia: tipologiaSedeSostitutiva }
          : s
      );
      onAggiornaSedi(sediAggiornate);
    }
    persistiTipologieSede(nuovaLista);
    if (filtroTipo === targetNome) {
      setFiltroTipo('tutti');
    }
    if (!isAdmin) {
      inviaNotificaModificaAdmin(
        'sedi',
        'Eliminazione tipologia sede',
        `Eliminata tipologia sede "${targetNome}"${sediCollegate.length > 0 ? ` (${sediCollegate.length} sedi riassegnate a "${tipologiaSedeSostitutiva}")` : ''}`,
        operatoreCorrente
      );
    }
    mostraAvviso(
      sediCollegate.length > 0
        ? `Tipologia "${targetNome}" eliminata (${sediCollegate.length} sedi riassegnate a "${tipologiaSedeSostitutiva}").`
        : `Tipologia "${targetNome}" eliminata dal catalogo.`
    );
    setTipologiaSedeDaEliminare(null);
  };

  const handleRipristinaTipologieSedeDefault = () => {
    const nomiEsistenti = new Set(tipologieSedeCatalogo.map((t) => t.nome.trim().toLowerCase()));
    const mancanti = TIPOLOGIE_SEDE_DEFAULT.filter((d) => !nomiEsistenti.has(d.nome.trim().toLowerCase()));
    if (mancanti.length === 0) {
      mostraAvviso('Tutte le tipologie sede predefinite sono già presenti nel catalogo.');
      return;
    }
    persistiTipologieSede([...mancanti, ...tipologieSedeCatalogo]);
    mostraAvviso(`✓ Ripristinate ${mancanti.length} tipologie sede predefinite.`);
  };

  useEffect(() => {
    if (!canShowSubtab(sottoTab)) {
      const ordine = ['elenco', 'mappa', 'autoparco', 'cartaIntestata', 'contiCorrenti', 'tipologieSede'] as const;
      const prima = ordine.find((t) => canShowSubtab(t));
      if (prima) setSottoTab(prima);
    }
  }, [sottoTab, allowedSubtabs]);

  // Dati Carta Intestata (Macro Categoria Sedi Associative - Sezione 4)
  const [datiCarta, setDatiCarta] = useState<DatiCartaIntestata>(() => getDatiCartaIntestata());
  const [salvataggioCartaInCorso, setSalvataggioCartaInCorso] = useState(false);
  const [anteprimaPDFInCorso, setAnteprimaPDFInCorso] = useState(false);
  const syncCartaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    sincronizzaDatiCartaIntestataDaServer().then((d) => setDatiCarta(d));
    const unsubscribe = ascoltaModificheCartaIntestata((aggiornati) => {
      setDatiCarta(aggiornati);
    });
    return () => {
      unsubscribe();
      if (syncCartaTimerRef.current) clearTimeout(syncCartaTimerRef.current);
    };
  }, []);

  const aggiornaCampoCarta = (patch: Partial<DatiCartaIntestata>, salvaSubito = false) => {
    const aggiornati = aggiornaCacheLocaleCartaIntestata({ ...datiCarta, ...patch });
    setDatiCarta(aggiornati);
    if (syncCartaTimerRef.current) clearTimeout(syncCartaTimerRef.current);
    if (salvaSubito) {
      const salvati = salvaDatiCartaIntestata(aggiornati);
      realtime.syncCartaIntestata(salvati);
    } else {
      syncCartaTimerRef.current = setTimeout(() => {
        const salvati = salvaDatiCartaIntestata(aggiornati);
        realtime.syncCartaIntestata(salvati);
      }, 450);
    }
  };

  // Copia negli appunti con feedback visivo
  const [copiatoKey, setCopiatoKey] = useState<string | null>(null);
  const copiaTesto = (testo: string, key: string) => {
    try {
      navigator.clipboard.writeText(testo);
      setCopiatoKey(key);
      mostraAvviso(`✓ Copiato negli appunti: ${testo}`);
      setTimeout(() => setCopiatoKey(null), 2500);
    } catch {
      mostraAvviso(`Seleziona e copia: ${testo}`);
    }
  };

  // Ricerca e filtri
  const [ricerca, setRicerca] = useState('');
  const [filtroTipo, setFiltroTipo] = useState('tutti');
  const [filtroComune, setFiltroComune] = useState('tutti');

  // Modale Nuova / Modifica Sede
  const [modaleSedeAperta, setModaleSedeAperta] = useState(false);
  const [sedeInModifica, setSedeInModifica] = useState<SedeAssociativaCompleta | null>(null);
  const [formCodice, setFormCodice] = useState('');
  const [formNome, setFormNome] = useState('');
  const [formTipo, setFormTipo] = useState<SedeAssociativaCompleta['tipologia']>('Sezione Territoriale');
  const [formIndirizzo, setFormIndirizzo] = useState('');
  const [formComune, setFormComune] = useState('Massa');
  const [formCap, setFormCap] = useState('54100');
  const [formProvincia, setFormProvincia] = useState('MS');
  const [formTel, setFormTel] = useState('0585 625410');
  const [formCell, setFormCell] = useState('333 4455667');
  const [formEmail, setFormEmail] = useState('');
  const [formPec, setFormPec] = useState('');
  const [formResponsabile, setFormResponsabile] = useState('');
  const [formTelResp, setFormTelResp] = useState('');
  const [formMezzi, setFormMezzi] = useState('T4606, T4609');
  const [formMezziList, setFormMezziList] = useState<string[]>(['T4606', 'T4609']);
  const [formDotazioni, setFormDotazioni] = useState('Centrale Radio, DAE, Locale Riposo Equipaggi');
  const [formOrari, setFormOrari] = useState('Operativo H24 365 Giorni all\'Anno');
  const [formLat, setFormLat] = useState(44.01700);
  const [formLng, setFormLng] = useState(10.15121);
  const [formRaggioMetri, setFormRaggioMetri] = useState(30);
  const [formNote, setFormNote] = useState('');
  const [formLogoBase64, setFormLogoBase64] = useState('');
  const [formLogoNome, setFormLogoNome] = useState('');
  const [formLogoErrore, setFormLogoErrore] = useState<string | null>(null);
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);

  // Coordinate Bancarie e Postali per il form della Sede
  const [formIntestatarioConti, setFormIntestatarioConti] = useState('CROCE ORO MASSA CARRARA ODV');
  const [formBancaPoste, setFormBancaPoste] = useState('POSTE ITALIANE');
  const [formIbanPoste, setFormIbanPoste] = useState('IT40P0760113600001007035676');
  const [formCcPostale, setFormCcPostale] = useState('00001007035676');
  const [formBancaAppoggio, setFormBancaAppoggio] = useState('Credit Agricole');
  const [formIbanBanca, setFormIbanBanca] = useState('IT79M0623024500000046980317');

  // Credenziali Wi-Fi Associativo & Lettore NFC Raspberry Pi per singola sezione (riservato Admin / Presidente / Segretario)
  const [formWifiSsid, setFormWifiSsid] = useState('');
  const [formWifiPassword, setFormWifiPassword] = useState('');
  const [formWifiSicurezza, setFormWifiSicurezza] = useState<'WPA-PSK' | 'SAE' | 'NONE'>('WPA-PSK');
  const [formWifiCountry, setFormWifiCountry] = useState('IT');
  const [mostraFormWifiPass, setMostraFormWifiPass] = useState(false);
  const [formRaspberryCodiceSede, setFormRaspberryCodiceSede] = useState('');
  const [formRaspberryNfcAttivo, setFormRaspberryNfcAttivo] = useState(true);
  const [formRaspberryNfcModalita, setFormRaspberryNfcModalita] = useState<'entrambi' | 'hid_usb' | 'pcsc_usb'>('entrambi');
  const [mostraFormRpiCode, setMostraFormRpiCode] = useState(false);
  const [codiciRpiVisibili, setCodiciRpiVisibili] = useState<Record<string, boolean>>({});
  const autoEnsuredRpiCodesRef = useRef(false);

  // Garantisce automaticamente che ogni sede abbia il proprio codice univoco Raspberry + hash SHA-256
  useEffect(() => {
    if (!canManageWifiRaspberry || !Array.isArray(sedi) || sedi.length === 0) return;
    if (autoEnsuredRpiCodesRef.current) return;
    let changed = false;
    const updated = sedi.map((s) => {
      const next = ensureSedeRaspberryConfig(s);
      if (next !== s) changed = true;
      return next;
    });
    if (changed) {
      autoEnsuredRpiCodesRef.current = true;
      onAggiornaSedi(updated);
    }
  }, [canManageWifiRaspberry, sedi, onAggiornaSedi]);

  const aggiornaConfigNfcSedeDiretto = (
    sedeTarget: SedeAssociativaCompleta,
    patch: {
      raspberryNfcAttivo?: boolean;
      raspberryNfcModalitaLettore?: 'entrambi' | 'hid_usb' | 'pcsc_usb';
      rigeneraCodice?: boolean;
    }
  ) => {
    const base = ensureSedeRaspberryConfig(sedeTarget);
    const nuovoCodice = patch.rigeneraCodice
      ? generaCodiceRaspberrySede(base.codice || base.id)
      : base.raspberryCodiceSede!;
    const nuovoHash = calcolaHashCodiceRaspberry(nuovoCodice);
    const nextNfcAttivo =
      typeof patch.raspberryNfcAttivo === 'boolean'
        ? patch.raspberryNfcAttivo
        : base.raspberryNfcAttivo !== false;
    const nextModalita =
      patch.raspberryNfcModalitaLettore || base.raspberryNfcModalitaLettore || 'entrambi';

    const aggiornate = sedi.map((s) =>
      s.id === sedeTarget.id
        ? {
            ...s,
            raspberryCodiceSede: nuovoCodice,
            raspberryCodiceHash: nuovoHash,
            raspberryNfcAttivo: nextNfcAttivo,
            raspberryNfcModalitaLettore: nextModalita,
          }
        : s
    );
    onAggiornaSedi(aggiornate);
    if (patch.rigeneraCodice) {
      mostraAvviso(
        `🔑 Nuovo codice univoco Raspberry generato per "${sedeTarget.nome}". Riscarica lo script .sh o .conf per applicarlo sul Raspberry della sede.`
      );
    } else if (typeof patch.raspberryNfcAttivo === 'boolean') {
      mostraAvviso(
        nextNfcAttivo
          ? `📡 Lettore NFC Raspberry ATTIVATO per "${sedeTarget.nome}" (timbrature valide con geolocalizzazione sede automatica).`
          : `Lettore NFC Raspberry disattivato per "${sedeTarget.nome}".`
      );
    } else if (patch.raspberryNfcModalitaLettore) {
      mostraAvviso(`Modalità lettore NFC aggiornata per "${sedeTarget.nome}".`);
    }
  };

  const scaricaFileConfRaspberrySede = (sedeObj: {
    id?: string;
    codice?: string;
    nome: string;
    raspberryCodiceSede?: string;
    raspberryNfcAttivo?: boolean;
    raspberryNfcModalitaLettore?: 'entrambi' | 'hid_usb' | 'pcsc_usb';
  }) => {
    const code =
      (sedeObj.raspberryCodiceSede || '').trim().toUpperCase() ||
      generaCodiceRaspberrySede(sedeObj.codice || sedeObj.id);
    const slug = slugifyNomeSedeFile(sedeObj.nome);
    const baseUrl = getConfiguredPublicUrl();
    const kioskUrl = buildRaspberryKioskUrl(baseUrl, sedeObj.id, code);
    const content = generaContenutoRaspberryConf({
      sedeId: sedeObj.id,
      sedeNome: sedeObj.nome,
      raspberryCodiceSede: code,
      raspberryNfcAttivo: sedeObj.raspberryNfcAttivo !== false,
      raspberryNfcModalitaLettore: sedeObj.raspberryNfcModalitaLettore || 'entrambi',
      baseUrl,
      kioskUrl,
    });
    const fn = `croceoro-raspberry-${slug}.conf`;
    scaricaFileTestoLinux(fn, content);
    mostraAvviso(`✓ File identità sede "${fn}" scaricato per ${sedeObj.nome}!`);
  };

  const scaricaFileWifiPerSede = (
    opts: {
      sedeId?: string;
      sedeNome: string;
      ssid: string;
      password: string;
      sicurezza?: 'WPA-PSK' | 'SAE' | 'NONE';
      country?: string;
      raspberryCodiceSede?: string;
      raspberryNfcAttivo?: boolean;
      raspberryNfcModalitaLettore?: 'entrambi' | 'hid_usb' | 'pcsc_usb';
    },
    formato: 'wpa' | 'nmconnection' | 'script'
  ) => {
    const ssidClean = opts.ssid.trim();
    if (!ssidClean) {
      mostraAvviso('⚠️ Inserisci prima il Nome Rete Wi-Fi (SSID) della sezione.');
      return;
    }
    const slug = slugifyNomeSedeFile(opts.sedeNome);
    const baseUrl = getConfiguredPublicUrl();
    const code = (opts.raspberryCodiceSede || '').trim().toUpperCase() || undefined;
    const kioskUrl = buildRaspberryKioskUrl(baseUrl, opts.sedeId, code);
    const params = {
      ssid: ssidClean,
      password: opts.sicurezza === 'NONE' ? '' : opts.password,
      sicurezza: opts.sicurezza || 'WPA-PSK',
      country: (opts.country || 'IT').trim().toUpperCase().slice(0, 2) || 'IT',
      sedeId: opts.sedeId,
      sedeNome: opts.sedeNome,
      baseUrl,
      kioskUrl,
      raspberryCodiceSede: code,
      raspberryNfcAttivo: opts.raspberryNfcAttivo !== false,
      raspberryNfcModalitaLettore: opts.raspberryNfcModalitaLettore || 'entrambi',
    };
    if (formato === 'wpa') {
      scaricaFileTestoLinux('wpa_supplicant.conf', generaContenutoWpaSupplicant(params));
      mostraAvviso(`✓ File "wpa_supplicant.conf" generato per ${opts.sedeNome}!`);
    } else if (formato === 'nmconnection') {
      const fn = `CroceOro-WiFi-${slug}.nmconnection`;
      scaricaFileTestoLinux(fn, generaContenutoNmConnection(params));
      mostraAvviso(`✓ File NetworkManager "${fn}" generato per ${opts.sedeNome}!`);
    } else {
      const fn = `setup-wifi-raspberry-${slug}.sh`;
      scaricaFileTestoLinux(fn, generaScriptSetupWifiRaspberry(params));
      mostraAvviso(`✓ Script automatico "${fn}" (con codice sede Raspberry) generato per ${opts.sedeNome}!`);
    }
  };

  // Notifiche
  const [avviso, setAvviso] = useState<string | null>(null);
  const mostraAvviso = (msg: string) => {
    setAvviso(msg);
    setTimeout(() => setAvviso(null), 4000);
  };

  // Modale File Autoconfigurante Raspberry Pi (.sh) per Bacheca / Tabellone Turni / Display
  const [autoconfigRaspberryTarget, setAutoconfigRaspberryTarget] = useState<{
    sede: SedeAssociativaCompleta;
    mode: RaspberryKioskTargetMode;
    wifiOverride?: {
      ssid?: string;
      password?: string;
      sicurezza?: 'WPA-PSK' | 'SAE' | 'NONE';
      country?: string;
    };
  } | null>(null);

  // Modale Gestione Assegnazione Mezzi di Sede
  const [modaleGestioneMezziSedeAperta, setModaleGestioneMezziSedeAperta] = useState(false);
  const [sedePerGestioneMezzi, setSedePerGestioneMezzi] = useState<SedeAssociativaCompleta | null>(null);
  const [mezziSelezionatiSede, setMezziSelezionatiSede] = useState<string[]>([]);

  const handleConfermaGestioneMezziSede = () => {
    if (!sedePerGestioneMezzi) return;
    const nomeSede = sedePerGestioneMezzi.nome;
    const nuoveSigle = mezziSelezionatiSede;

    // 1. Aggiorna sedi
    const nuoveSedi = sedi.map((s) => {
      if (s.id === sedePerGestioneMezzi.id) {
        return { ...s, mezziAssegnati: nuoveSigle };
      }
      return s;
    });
    onAggiornaSedi(nuoveSedi);

    // 2. Aggiorna flotta mezzi
    if (mezzi.length > 0 && onAggiornaMezzi) {
      const nuoviMezzi = mezzi.map((m) => {
        if (nuoveSigle.includes(m.sigla)) {
          return { ...m, sedeStazionamento: nomeSede };
        } else if (m.sedeStazionamento === nomeSede) {
          return { ...m, sedeStazionamento: 'Non Assegnata' };
        }
        return m;
      });
      onAggiornaMezzi(nuoviMezzi);
    }

    onNotificaRadio?.(
      `🏢 ASSEGNAZIONE MEZZI: Aggiornato autoparco assegnato alla sede "${nomeSede}" (${nuoveSigle.join(', ') || 'Nessun mezzo'})`,
      'sistema'
    );
    mostraAvviso(`✓ Mezzi assegnati alla sede "${nomeSede}" aggiornati con successo.`);
    setModaleGestioneMezziSedeAperta(false);
    setSedePerGestioneMezzi(null);
  };

  // Apre la scheda di una sede/sezione (accessibile a chiunque abbia accesso alla macrocategoria Sedi)
  const apriSchedaSede = (s: SedeAssociativaCompleta) => {
    const mezziArr = Array.isArray(s.mezziAssegnati) ? s.mezziAssegnati : [];
    const dotazioniArr = Array.isArray(s.dotazioniLocali) ? s.dotazioniLocali : [];
    const latSafe = typeof s.coordinate?.lat === 'number' && Number.isFinite(s.coordinate.lat) ? s.coordinate.lat : 44.01700;
    const lngSafe = typeof s.coordinate?.lng === 'number' && Number.isFinite(s.coordinate.lng) ? s.coordinate.lng : 10.15121;
    setSedeInModifica(s);
    setFormCodice(s.codice || '');
    setFormNome(s.nome || '');
    setFormTipo(s.tipologia || 'Sezione Territoriale');
    setFormIndirizzo(s.indirizzoCompleto || '');
    setFormComune(s.comune || 'Massa');
    setFormCap(s.cap || '');
    setFormProvincia(s.provincia || 'MS');
    setFormTel(s.telefonoFisso || '');
    setFormCell(s.cellulareEmergenza || '');
    setFormEmail(s.email || '');
    setFormPec(s.pec || '');
    setFormResponsabile(s.responsabileSede || '');
    setFormTelResp(s.telefonoResponsabile || '');
    setFormMezzi(mezziArr.join(', '));
    setFormMezziList(mezziArr);
    setFormDotazioni(dotazioniArr.join(', '));
    setFormOrari(s.orariOperativita || '');
    setFormLat(latSafe);
    setFormLng(lngSafe);
    setFormRaggioMetri(getRaggioMetriSede(s, luoghiTimbratura));
    setFormNote(s.note || '');
    setFormLogoBase64(s.logoSezioneBase64 || '');
    setFormLogoNome(s.logoSezioneNome || '');
    setFormLogoErrore(null);
    setFormIntestatarioConti(s.intestatarioConti || 'CROCE ORO MASSA CARRARA ODV');
    setFormBancaPoste(s.bancaPoste || 'POSTE ITALIANE');
    setFormIbanPoste(s.ibanPoste || 'IT40P0760113600001007035676');
    setFormCcPostale(s.ccPostale || '00001007035676');
    setFormBancaAppoggio(s.bancaAppoggio || 'Credit Agricole');
    setFormIbanBanca(s.ibanBanca || 'IT79M0623024500000046980317');
    setFormWifiSsid(s.wifiSsid || '');
    setFormWifiPassword(s.wifiPassword || '');
    setFormWifiSicurezza(s.wifiSicurezza || 'WPA-PSK');
    setFormWifiCountry(s.wifiCountry || 'IT');
    setMostraFormWifiPass(false);
    const ensuredRpi = ensureSedeRaspberryConfig(s);
    setFormRaspberryCodiceSede(ensuredRpi.raspberryCodiceSede || '');
    setFormRaspberryNfcAttivo(ensuredRpi.raspberryNfcAttivo !== false);
    setFormRaspberryNfcModalita(ensuredRpi.raspberryNfcModalitaLettore || 'entrambi');
    setMostraFormRpiCode(false);
    setModaleSedeAperta(true);
  };

  const handleUploadLogoSezione = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormLogoErrore(null);
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setFormLogoErrore('Formato non supportato: carica un file PNG, JPG o WEBP.');
      e.target.value = '';
      return;
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Impossibile leggere il file immagine.'));
        reader.readAsDataURL(file);
      });
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Immagine non valida o danneggiata.'));
        el.src = dataUrl;
      });
      const compressToDataUrl = (maxDim: number, forceJpegQuality?: number): string => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const targetW = Math.max(1, Math.round((img.width || 1) * scale));
        const targetH = Math.max(1, Math.round((img.height || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas non disponibile.');
        if (typeof forceJpegQuality === 'number') {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          return canvas.toDataURL('image/jpeg', forceJpegQuality);
        }
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        return canvas.toDataURL('image/png');
      };

      const TARGET_MAX_CHARS = 42_000;
      const isJpeg = /image\/jpe?g/i.test(file.type);
      let compressed = isJpeg ? compressToDataUrl(260, 0.82) : compressToDataUrl(260);
      if (compressed.length > TARGET_MAX_CHARS) {
        const attempts: Array<[number, number]> = [
          [260, 0.82],
          [260, 0.72],
          [220, 0.75],
          [200, 0.68],
          [160, 0.65],
        ];
        for (const [dim, q] of attempts) {
          compressed = compressToDataUrl(dim, q);
          if (compressed.length <= TARGET_MAX_CHARS) break;
        }
      }
      if (compressed.length > 52_000) {
        setFormLogoErrore('Immagine troppo pesante anche dopo compressione: prova con un logo più semplice o ritagliato.');
        return;
      }
      setFormLogoBase64(compressed);
      setFormLogoNome(file.name);
    } catch (err: any) {
      setFormLogoErrore(err?.message || 'Errore durante il caricamento del logo.');
    } finally {
      e.target.value = '';
    }
  };

  // Salva Sede
  const handleSalvaSede = (e: React.FormEvent) => {
    e.preventDefault();
    const mezziArray = formMezziList;
    const dotazioniArray = formDotazioni.split(',').map((s) => s.trim()).filter(Boolean);
    const raggioSafe = Math.max(5, Math.min(5000, Math.round(Number(formRaggioMetri) || 30)));

    const contiAssociativi: ContoCorrenteSede[] = [
      {
        id: 'cc-poste',
        banca: formBancaPoste.trim() || 'POSTE ITALIANE',
        iban: formIbanPoste.trim().toUpperCase() || 'IT40P0760113600001007035676',
        intestatario: formIntestatarioConti.trim() || 'CROCE ORO MASSA CARRARA ODV',
        numeroConto: formCcPostale.trim() || '00001007035676',
        tipo: 'postale',
        note: `Conto Corrente Postale OdV (C/C n. ${formCcPostale.trim() || '00001007035676'})`
      },
      {
        id: 'cc-credit-agricole',
        banca: formBancaAppoggio.trim() || 'Credit Agricole',
        iban: formIbanBanca.trim().toUpperCase() || 'IT79M0623024500000046980317',
        intestatario: formIntestatarioConti.trim() || 'CROCE ORO MASSA CARRARA ODV',
        tipo: 'bancario',
        note: 'Conto Corrente Bancario Istituzionale OdV'
      }
    ];

    if (sedeInModifica) {
      const aggiornate = sedi.map((s) => {
        if (s.id === sedeInModifica.id) {
          return {
            ...s,
            codice: formCodice.trim().toUpperCase(),
            nome: formNome.trim(),
            tipologia: formTipo,
            indirizzoCompleto: formIndirizzo.trim(),
            comune: formComune.trim(),
            cap: formCap.trim(),
            provincia: formProvincia.trim(),
            telefonoFisso: formTel.trim(),
            cellulareEmergenza: formCell.trim(),
            email: formEmail.trim(),
            pec: formPec.trim() || undefined,
            responsabileSede: formResponsabile.trim(),
            telefonoResponsabile: formTelResp.trim(),
            mezziAssegnati: mezziArray,
            dotazioniLocali: dotazioniArray,
            orariOperativita: formOrari.trim(),
            coordinate: { lat: Number(formLat), lng: Number(formLng) },
            raggioMetri: raggioSafe,
            note: formNote.trim(),
            ...((formLogoBase64 || '') !== (s.logoSezioneBase64 || '')
              ? {
                  logoSezioneBase64: formLogoBase64 ? formLogoBase64 : '',
                  logoSezioneNome: formLogoBase64 ? formLogoNome || 'logo-sezione.png' : '',
                  logoSezioneUpdatedAt: Date.now(),
                }
              : {
                  logoSezioneBase64: s.logoSezioneBase64,
                  logoSezioneNome: s.logoSezioneNome,
                  logoSezioneUpdatedAt: s.logoSezioneUpdatedAt,
                }),
            intestatarioConti: formIntestatarioConti.trim() || 'CROCE ORO MASSA CARRARA ODV',
            bancaPoste: formBancaPoste.trim() || 'POSTE ITALIANE',
            ibanPoste: formIbanPoste.trim().toUpperCase() || 'IT40P0760113600001007035676',
            ccPostale: formCcPostale.trim() || '00001007035676',
            bancaAppoggio: formBancaAppoggio.trim() || 'Credit Agricole',
            ibanBanca: formIbanBanca.trim().toUpperCase() || 'IT79M0623024500000046980317',
            contiCorrenti: contiAssociativi,
            ...(canManageWifiRaspberry
              ? (() => {
                  const rpiCode =
                    formRaspberryCodiceSede.trim().toUpperCase() ||
                    s.raspberryCodiceSede ||
                    generaCodiceRaspberrySede(formCodice || s.id);
                  return {
                    wifiSsid: formWifiSsid.trim() || undefined,
                    wifiPassword: formWifiSicurezza === 'NONE' ? '' : formWifiPassword || undefined,
                    wifiSicurezza: formWifiSicurezza,
                    wifiCountry: (formWifiCountry || 'IT').trim().toUpperCase().slice(0, 2) || 'IT',
                    raspberryCodiceSede: rpiCode,
                    raspberryCodiceHash: calcolaHashCodiceRaspberry(rpiCode),
                    raspberryNfcAttivo: formRaspberryNfcAttivo,
                    raspberryNfcModalitaLettore: formRaspberryNfcModalita,
                  };
                })()
              : {}),
          };
        }
        return s;
      });
      onAggiornaSedi(aggiornate);
      mostraAvviso(`Dati della sede "${formNome}" aggiornati (raggio pin GPS: ${raggioSafe} m).`);
    } else {
      const nuova: SedeAssociativaCompleta = {
        id: `sede-${Date.now()}`,
        codice: formCodice.trim().toUpperCase() || `SEDE-${Date.now().toString().slice(-4)}`,
        nome: formNome.trim(),
        tipologia: formTipo,
        indirizzoCompleto: formIndirizzo.trim(),
        comune: formComune.trim(),
        cap: formCap.trim(),
        provincia: formProvincia.trim(),
        telefonoFisso: formTel.trim(),
        cellulareEmergenza: formCell.trim(),
        email: formEmail.trim(),
        pec: formPec.trim() || undefined,
        responsabileSede: formResponsabile.trim(),
        telefonoResponsabile: formTelResp.trim(),
        mezziAssegnati: mezziArray,
        dotazioniLocali: dotazioniArray,
        orariOperativita: formOrari.trim(),
        coordinate: { lat: Number(formLat), lng: Number(formLng) },
        raggioMetri: raggioSafe,
        note: formNote.trim(),
        logoSezioneBase64: formLogoBase64 || undefined,
        logoSezioneNome: formLogoBase64 ? formLogoNome || 'logo-sezione.png' : undefined,
        logoSezioneUpdatedAt: formLogoBase64 ? Date.now() : undefined,
        intestatarioConti: formIntestatarioConti.trim() || 'CROCE ORO MASSA CARRARA ODV',
        bancaPoste: formBancaPoste.trim() || 'POSTE ITALIANE',
        ibanPoste: formIbanPoste.trim().toUpperCase() || 'IT40P0760113600001007035676',
        ccPostale: formCcPostale.trim() || '00001007035676',
        bancaAppoggio: formBancaAppoggio.trim() || 'Credit Agricole',
        ibanBanca: formIbanBanca.trim().toUpperCase() || 'IT79M0623024500000046980317',
        contiCorrenti: contiAssociativi,
        ...(canManageWifiRaspberry
          ? (() => {
              const rpiCode =
                formRaspberryCodiceSede.trim().toUpperCase() ||
                generaCodiceRaspberrySede(formCodice || 'SEDE');
              return {
                wifiSsid: formWifiSsid.trim() || undefined,
                wifiPassword: formWifiSicurezza === 'NONE' ? '' : formWifiPassword || undefined,
                wifiSicurezza: formWifiSicurezza,
                wifiCountry: (formWifiCountry || 'IT').trim().toUpperCase().slice(0, 2) || 'IT',
                raspberryCodiceSede: rpiCode,
                raspberryCodiceHash: calcolaHashCodiceRaspberry(rpiCode),
                raspberryNfcAttivo: formRaspberryNfcAttivo,
                raspberryNfcModalitaLettore: formRaspberryNfcModalita,
              };
            })()
          : {}),
      };
      onAggiornaSedi([...sedi, nuova]);
      onNotificaRadio?.(`🏢 NUOVA SEDE: Inserita nel database la sede "${nuova.nome}" (${nuova.comune})`, 'sistema');
      if (!isAdmin) {
        inviaNotificaModificaAdmin(
          'sedi',
          'Nuova sede territoriale inserita',
          `Creata sede "${nuova.nome}" (${nuova.comune}, raggio pin: ${raggioSafe} m, resp: ${nuova.responsabileSede}, mezzi assegnati: ${nuova.mezziAssegnati.join(', ') || 'Nessuno'})`,
          operatoreCorrente
        );
      }
      mostraAvviso(`Nuova sede "${nuova.nome}" inserita con successo (raggio pin GPS: ${raggioSafe} m).`);
    }

    if (sedeInModifica && !isAdmin) {
      inviaNotificaModificaAdmin(
        'sedi',
        'Modifica dati sede territoriale',
        `Modificati dati sede "${formNome}" (${formComune}, raggio pin: ${raggioSafe} m, resp: ${formResponsabile})`,
        operatoreCorrente
      );
    }

    // Sincronizzazione automatica con i Mezzi della Flotta
    if (mezzi.length > 0 && onAggiornaMezzi) {
      const nomeSede = formNome.trim();
      const nuoviMezzi = mezzi.map((m) => {
        if (mezziArray.includes(m.sigla)) {
          return { ...m, sedeStazionamento: nomeSede };
        } else if (m.sedeStazionamento === nomeSede) {
          return { ...m, sedeStazionamento: 'Non Assegnata' };
        }
        return m;
      });
      onAggiornaMezzi(nuoviMezzi);
    }
    setModaleSedeAperta(false);
    setSedeInModifica(null);
  };

  // Elimina Sede
  const handleEliminaSede = (id: string, nome: string) => {
    if (!isAdmin) {
      alert("⛔ Operazione non autorizzata: solo l'Amministratore può eliminare sedi dal database.");
      return;
    }
    if (!confirm(`Sei sicuro di voler eliminare dal database la sede "${nome}"?`)) return;
    const filtrate = sedi.filter((s) => s.id !== id);
    onAggiornaSedi(filtrate);
    onNotificaRadio?.(`🏢 SEDI: Rimossa la sede "${nome}"`, 'sistema');
    mostraAvviso(`Sede rimossa dal database.`);
  };

  // Sedi filtrate
  const sediFiltrate = sedi.filter((s) => {
    const matchTesto =
      !ricerca.trim() ||
      s.nome.toLowerCase().includes(ricerca.toLowerCase()) ||
      s.indirizzoCompleto.toLowerCase().includes(ricerca.toLowerCase()) ||
      s.comune.toLowerCase().includes(ricerca.toLowerCase()) ||
      s.responsabileSede.toLowerCase().includes(ricerca.toLowerCase());

    const matchTipo = filtroTipo === 'tutti' || s.tipologia === filtroTipo;
    const matchComune = filtroComune === 'tutti' || s.comune === filtroComune;

    return matchTesto && matchTipo && matchComune;
  });

  // Handlers Sezione 4: Dati per Carta Intestata
  const handleSalvaDatiCarta = (e: React.FormEvent) => {
    e.preventDefault();
    setSalvataggioCartaInCorso(true);
    try {
      if (syncCartaTimerRef.current) clearTimeout(syncCartaTimerRef.current);
      const salvati = salvaDatiCartaIntestata(datiCarta);
      realtime.syncCartaIntestata(salvati);
      setDatiCarta(salvati);
      mostraAvviso('Dati carta intestata salvati con successo! Tutti i documenti PDF generati da questo momento utilizzeranno questi riferimenti.');
      onNotificaRadio?.(`🏢 CARTA INTESTATA: Dati ufficiali aggiornati nel database da ${operatoreCorrente}`, 'sistema');
    } catch (err) {
      console.error(err);
      mostraAvviso('Errore durante il salvataggio dei dati');
    } finally {
      setSalvataggioCartaInCorso(false);
    }
  };

  const handleRipristinaDefaultCarta = () => {
    if (confirm('Ripristinare i dati ufficiali predefiniti della carta intestata (verranno svuotati eventuali riferimenti social personalizzati)?')) {
      if (syncCartaTimerRef.current) clearTimeout(syncCartaTimerRef.current);
      const rip = ripristinaDatiCartaIntestataDefault();
      realtime.syncCartaIntestata(rip);
      setDatiCarta(rip);
      mostraAvviso('Dati ufficiali predefiniti ripristinati con successo!');
      onNotificaRadio?.(`🏢 CARTA INTESTATA: Ripristinati i dati ufficiali di default da ${operatoreCorrente}`, 'sistema');
    }
  };

  const [pdfWorkflowSedi, setPdfWorkflowSedi] = useState<'carta' | 'bancaria' | null>(null);
  const [pdfWorkflowSediSalvato, setPdfWorkflowSediSalvato] = useState(false);

  const costruisciDocCartaIntestata = (salvati: DatiCartaIntestata) => {
    const socialAttivi = formattaSocialCartaIntestata(salvati);
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    disegnaHeaderIstituzionale(doc, {
      titoloDocumento: 'VERIFICA CONFORMITÀ CARTA INTESTATA UFFICIALE',
      badge: {
        riga1Tag: 'CARTA INTESTATA',
        riga2Valore: 'MODELLO A4 ETS',
        riga3Sotto: 'RUNTS • 1 Pagina'
      },
      pageWidth: 210,
      margin: 12
    });

    let y = 44;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(12, y, 186, 24, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(29, 26, 96);
    doc.text('ATTESTAZIONE DI CONFORMITÀ DELLA CARTA INTESTATA ISTITUZIONALE', 16, y + 8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('Tutti i documenti PDF generati nell\'applicazione attingono in tempo reale ai parametri impostati nella Sezione 4.', 16, y + 16);

    y += 32;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(191, 163, 83);
    doc.setLineWidth(0.6);
    doc.roundedRect(12, y, 186, socialAttivi ? 102 : 92, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(191, 163, 83);
    doc.text('RIEPILOGO PARAMETRI ISTITUZIONALI ATTUALMENTE ATTIVI:', 16, y + 8);

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`Ente: ${salvati.denominazione}`, 16, y + 17);

    doc.setFont('helvetica', 'normal');
    doc.text(`• Sede Legale: ${salvati.sedeLegale}`, 16, y + 24);
    doc.text(`• Sede Operativa Massa: ${salvati.sedeMassa}`, 16, y + 31);
    doc.text(`• Sede Operativa Carrara: ${salvati.sedeCarrara}`, 16, y + 38);
    doc.text(`• Sede Operativa Pietrasanta: ${salvati.sedePietrasanta}`, 16, y + 45);
    doc.text(`• Centrale Tel: ${salvati.centraleTel}`, 16, y + 52);
    doc.text(`• Codice Fiscale: ${salvati.codiceFiscale} • Portale Web: ${salvati.sitoWeb}`, 16, y + 59);
    doc.text(`• Canali Ufficiali: Email: ${salvati.email} • Pec: ${salvati.pec}`, 16, y + 66);

    let yBank = y + 74;
    if (socialAttivi) {
      doc.setTextColor(30, 64, 175);
      doc.text(`• Social Ufficiali: ${socialAttivi}`, 16, y + 73, { maxWidth: 178 });
      yBank = y + 81;
    }

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(21, 128, 61);
    doc.text(`• Conto Bancario: ${salvati.bancaAppoggio || 'Credit Agricole'} - IBAN: ${salvati.ibanBanca || 'IT79M0623024500000046980317'}`, 16, yBank);
    doc.setTextColor(180, 83, 9);
    doc.text(`• Conto Postale: ${salvati.bancaPoste || 'POSTE ITALIANE'} - IBAN: ${salvati.ibanPoste || 'IT40P0760113600001007035676'} (C/c: ${salvati.ccPostale || '00001007035676'})`, 16, yBank + 7);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'normal');
    doc.text(`• Intestatario Ufficiale: ${(salvati.intestatarioConti || salvati.denominazione || 'CROCE ORO MASSA CARRARA ODV').toUpperCase()}`, 16, yBank + 14);

    disegnaFooterIstituzionale(doc, {
      dicituraArchiviazione: `Documento di Prova Carta Intestata • Generato il ${new Date().toLocaleString('it-IT', { timeZone: 'Europe/Rome' })} • ${salvati.denominazione}`,
      pageWidth: 210,
      pageHeight: 297,
      margin: 12
    });
    return doc;
  };

  const handleScaricaPDFProvaCarta = () => {
    setPdfWorkflowSediSalvato(false);
    setPdfWorkflowSedi('carta');
  };

  const costruisciDocSchedaBancaria = () => {
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      disegnaHeaderIstituzionale(doc, {
        titoloDocumento: 'COORDINATE BANCARIE E POSTALI UFFICIALI',
        badge: {
          riga1Tag: 'TESORERIA ODV',
          riga2Valore: '2 CONTI ATTIVI',
          riga3Sotto: 'POSTE & CRÉDIT AGRICOLE'
        },
        pageWidth: 210,
        margin: 12
      });

      let y = 46;

      // Titolo e presentazione
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(12, y, 186, 20, 2, 2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(29, 26, 96);
      doc.text('SCHEDA UFFICIALE DEI CONTI CORRENTI E COORDINATE IBAN', 16, y + 7.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text('Documento istituzionale per donazioni, contributi pubblici, pagamenti fornitori, rimborsi e convenzioni ASL/118.', 16, y + 14.5);

      y += 26;

      // BOX 1: POSTE ITALIANE
      doc.setFillColor(254, 252, 232); // yellow-50
      doc.setDrawColor(234, 179, 8); // yellow-500
      doc.setLineWidth(0.6);
      doc.roundedRect(12, y, 186, 46, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(161, 98, 7); // amber-700
      doc.text('1. CONTO CORRENTE POSTALE • POSTE ITALIANE', 16, y + 8);

      const infoBancaria = getDatiCartaIntestata();
      const intestatarioUff = (infoBancaria.intestatarioConti || infoBancaria.denominazione || 'CROCE ORO MASSA CARRARA ODV').toUpperCase();

      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.text('Intestatario:', 16, y + 16);
      doc.setFont('helvetica', 'normal');
      doc.text(intestatarioUff, 52, y + 16);

      doc.setFont('helvetica', 'bold');
      doc.text('Banca d\'Appoggio:', 16, y + 23);
      doc.setFont('helvetica', 'normal');
      doc.text(infoBancaria.bancaPoste || 'POSTE ITALIANE S.p.A. - BancoPosta', 52, y + 23);

      doc.setFont('helvetica', 'bold');
      doc.text('Numero C/C Postale:', 16, y + 30);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(180, 83, 9);
      doc.text(infoBancaria.ccPostale || '00001007035676', 52, y + 30);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text('Codice IBAN Ufficiale:', 16, y + 38);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(29, 26, 96);
      doc.text(infoBancaria.ibanPoste || 'IT40P0760113600001007035676', 52, y + 38);

      y += 52;

      // BOX 2: CREDIT AGRICOLE
      doc.setFillColor(240, 253, 244); // green-50
      doc.setDrawColor(34, 197, 94); // emerald-500
      doc.setLineWidth(0.6);
      doc.roundedRect(12, y, 186, 42, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(21, 128, 61); // emerald-700
      doc.text(`2. CONTO CORRENTE BANCARIO • ${(infoBancaria.bancaAppoggio || 'CRÉDIT AGRICOLE').toUpperCase()}`, 16, y + 8);

      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.text('Intestatario:', 16, y + 16);
      doc.setFont('helvetica', 'normal');
      doc.text(intestatarioUff, 52, y + 16);

      doc.setFont('helvetica', 'bold');
      doc.text('Banca d\'Appoggio:', 16, y + 23);
      doc.setFont('helvetica', 'normal');
      doc.text(infoBancaria.bancaAppoggio || 'Credit Agricole Italia', 52, y + 23);

      doc.setFont('helvetica', 'bold');
      doc.text('Codice IBAN Ufficiale:', 16, y + 32);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(29, 26, 96);
      doc.text(infoBancaria.ibanBanca || 'IT79M0623024500000046980317', 52, y + 32);

      y += 48;

      // Box note fiscali e donazioni
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.4);
      doc.roundedRect(12, y, 186, 32, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(29, 26, 96);
      doc.text('INFORMAZIONI FISCALI E BENEFICI PER EROGAZIONI LIBERALI (DONAZIONI):', 16, y + 7);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`• Codice Fiscale dell'Associazione: ${infoBancaria.codiceFiscale || '92035360459'} (RUNTS Repertorio OdV)`, 16, y + 14);
      doc.text('• Le donazioni a mezzo bonifico bancario o bollettino postale sono detraibili/deducibili ai sensi dell\'art. 83 D.Lgs. 117/2017.', 16, y + 20);
      doc.text('• Specificare sempre nella causale il motivo del versamento (es. "Erogazione liberale", "Contributo associativo", "Saldo fattura").', 16, y + 26);

      disegnaFooterIstituzionale(doc, {
        dicituraArchiviazione: `Scheda Ufficiale Coordinate Bancarie • Generata il ${new Date().toLocaleString('it-IT', { timeZone: 'Europe/Rome' })} • ${infoBancaria.denominazione}`,
        pageWidth: 210,
        pageHeight: 297,
        margin: 12
      });

      return doc;
  };

  const handleScaricaSchedaBancariaPDF = () => {
    setPdfWorkflowSediSalvato(false);
    setPdfWorkflowSedi('bancaria');
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5 animate-in fade-in duration-200">
      
      {/* Header Sezione 7 */}
      <div className="bg-slate-950 p-5 rounded-3xl border border-slate-800 shadow-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/40 text-rose-400 flex items-center justify-center shrink-0 shadow-lg shadow-rose-500/10">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-rose-950 text-rose-300 border border-rose-700/50">
                Macro Categoria 7
              </span>
              <h2 className="text-xl font-black text-white uppercase tracking-wide">
                {useTitoloDatabase('sedi', 'Database Anagrafiche Sedi Associative')}
              </h2>
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              Registro sedi legali e operative, distaccamenti territoriali, recapiti H24, coordinatori, flotta stazionata e coordinate GPS.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {canShowSubtab('contiCorrenti') && (
          <button
            type="button"
            onClick={() => setSottoTab('contiCorrenti')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold uppercase flex items-center gap-1.5 transition-all cursor-pointer ${
              sottoTab === 'contiCorrenti'
                ? 'bg-emerald-500 text-slate-950 font-black shadow-lg shadow-emerald-500/30'
                : 'bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border border-emerald-600/60'
            }`}
          >
            <Landmark className="w-4 h-4 text-emerald-400" />
            <span>Coordinate Bancarie OdV</span>
          </button>
          )}

          <button
            type="button"
            onClick={() => {
              setSedeInModifica(null);
              setFormCodice(`SEDE-${Date.now().toString().slice(-4)}`);
              setFormNome('');
              setFormTipo('Sezione Territoriale');
              setFormIndirizzo('');
              setFormComune('Massa');
              setFormCap('54100');
              setFormProvincia('MS');
              setFormTel('0585 625410');
              setFormCell('333 4455667');
              setFormEmail('info@croceoromassacarrara.it');
              setFormPec('');
              setFormResponsabile('');
              setFormTelResp('');
              setFormMezzi('');
              setFormMezziList([]);
              setFormDotazioni('Postazione Radio VHF, DAE');
              setFormOrari('Presidio Operativo H24');
              setFormLat(44.01700);
              setFormLng(10.15121);
              setFormRaggioMetri(30);
              setFormNote('');
              setFormLogoBase64('');
              setFormLogoNome('');
              setFormLogoErrore(null);
              setFormIntestatarioConti('CROCE ORO MASSA CARRARA ODV');
              setFormBancaPoste('POSTE ITALIANE');
              setFormIbanPoste('IT40P0760113600001007035676');
              setFormCcPostale('00001007035676');
              setFormBancaAppoggio('Credit Agricole');
              setFormIbanBanca('IT79M0623024500000046980317');
              setFormWifiSsid('');
              setFormWifiPassword('');
              setFormWifiSicurezza('WPA-PSK');
              setFormWifiCountry('IT');
              setMostraFormWifiPass(false);
              setModaleSedeAperta(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs uppercase flex items-center gap-2 shadow-lg transition-transform active:scale-95 cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Nuova Sede Associativa</span>
          </button>
        </div>
      </div>

      {/* Alert Notifica */}
      {avviso && (
        <div className="bg-emerald-950/80 border border-emerald-500 text-emerald-200 px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{avviso}</span>
        </div>
      )}

      {/* Barra Navigazione Sotto-Categorie: tutte visibili senza scorrimento orizzontale */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 sm:gap-2 pb-2 border-b border-slate-800">
        {canShowSubtab('elenco') && (
        <button
          type="button"
          onClick={() => setSottoTab('elenco')}
          className={`w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-left leading-tight transition-all cursor-pointer ${
            sottoTab === 'elenco'
              ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 border border-rose-400'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <Building2 className="w-4 h-4 shrink-0" />
          <span className="break-words">1. {getTitoloSottosezione('sedi', 'elenco', 'Elenco Sedi Ufficiali', nomiSubCustom)} ({sedi.length})</span>
        </button>
        )}

        {canShowSubtab('mappa') && (
        <button
          type="button"
          onClick={() => setSottoTab('mappa')}
          className={`w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-left leading-tight transition-all cursor-pointer ${
            sottoTab === 'mappa'
              ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 border border-rose-400'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <Navigation className="w-4 h-4 shrink-0" />
          <span className="break-words">2. {getTitoloSottosezione('sedi', 'mappa', 'Mappa Territoriale Sedi', nomiSubCustom)}</span>
        </button>
        )}

        {canShowSubtab('autoparco') && (
        <button
          type="button"
          onClick={() => setSottoTab('autoparco')}
          className={`w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-left leading-tight transition-all cursor-pointer ${
            sottoTab === 'autoparco'
              ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 border border-rose-400'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <Car className="w-4 h-4 shrink-0" />
          <span className="break-words">3. {getTitoloSottosezione('sedi', 'autoparco', 'Mezzi Assegnati per Sede', nomiSubCustom)}</span>
        </button>
        )}

        {canShowSubtab('cartaIntestata') && (
        <button
          type="button"
          onClick={() => setSottoTab('cartaIntestata')}
          className={`w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-left leading-tight transition-all cursor-pointer ${
            sottoTab === 'cartaIntestata'
              ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 border border-rose-400'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <FileText className="w-4 h-4 shrink-0" />
          <span className="break-words">4. {getTitoloSottosezione('sedi', 'cartaIntestata', 'DATI PER CARTA INTESTATA', nomiSubCustom)}</span>
        </button>
        )}

        {canShowSubtab('contiCorrenti') && (
        <button
          type="button"
          onClick={() => setSottoTab('contiCorrenti')}
          className={`w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-left leading-tight transition-all cursor-pointer ${
            sottoTab === 'contiCorrenti'
              ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 border border-emerald-400'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <Landmark className={`w-4 h-4 shrink-0 ${sottoTab === 'contiCorrenti' ? 'text-white' : 'text-emerald-400'}`} />
          <span className="break-words">5. {getTitoloSottosezione('sedi', 'contiCorrenti', 'COORDINATE BANCARIE & POSTALI', nomiSubCustom)} (2 CONTI)</span>
        </button>
        )}

        {canShowSubtab('tipologieSede') && (
        <button
          type="button"
          onClick={() => setSottoTab('tipologieSede')}
          className={`w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-left leading-tight transition-all cursor-pointer ${
            sottoTab === 'tipologieSede'
              ? 'bg-amber-600 text-white shadow-lg shadow-amber-600/30 border border-amber-400'
              : 'bg-slate-900 text-amber-200 hover:text-white border border-amber-500/40'
          }`}
        >
          <Tags className={`w-4 h-4 shrink-0 ${sottoTab === 'tipologieSede' ? 'text-white' : 'text-amber-400'}`} />
          <span className="break-words">6. {getTitoloSottosezione('sedi', 'tipologieSede', 'Tipologie Sede', nomiSubCustom)} ({tipologieSedeUnificate.length})</span>
        </button>
        )}
      </div>

      {/* ===================================================================== */}
      {/* 1. SOTTO-TAB: ELENCO SEDI ASSOCIATIVE                                 */}
      {/* ===================================================================== */}
      {sottoTab === 'elenco' && (
        <div className="space-y-4">
          <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 flex flex-col md:flex-row items-center justify-between gap-3">
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
              <input
                type="text"
                placeholder="Cerca sede, indirizzo, responsabile..."
                value={ricerca}
                onChange={(e) => setRicerca(e.target.value)}
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex items-center gap-2 w-full md:w-auto flex-wrap justify-end">
              <select
                value={filtroComune}
                onChange={(e) => setFiltroComune(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none"
              >
                <option value="tutti">Tutti i Comuni</option>
                <option value="Massa">Massa</option>
                <option value="Carrara">Carrara</option>
                <option value="Pietrasanta">Pietrasanta</option>
                <option value="Aulla">Aulla (Lunigiana)</option>
              </select>

              <select
                value={filtroTipo}
                onChange={(e) => setFiltroTipo(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none"
              >
                <option value="tutti">Tutte le Tipologie</option>
                {tipologieSedeUnificate.map((t) => (
                  <option key={t.id} value={t.nome}>
                    {t.icona ? `${t.icona} ` : ''}{t.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {sediFiltrate.map((s) => (
              <div
                key={s.id}
                className="bg-slate-950 rounded-2xl border border-slate-800 hover:border-rose-500/50 p-5 shadow-xl flex flex-col justify-between gap-3 transition-all"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-xs text-rose-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-700">
                        {s.codice}
                      </span>
                      <h4 className="font-black text-white text-base mt-1">{s.nome}</h4>
                      <span className="text-[10px] text-slate-400 uppercase font-bold">{s.tipologia}</span>
                    </div>
                    {s.logoSezioneBase64 && (
                      <div
                        className="w-12 h-12 rounded-xl bg-white border border-slate-700 p-1 flex items-center justify-center shrink-0 shadow-sm"
                        title={`Logo sezione: ${s.logoSezioneNome || s.nome}`}
                      >
                        <img
                          src={s.logoSezioneBase64}
                          alt={`Logo ${s.nome}`}
                          className="max-w-full max-h-full object-contain"
                        />
                      </div>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-1.5 text-xs text-slate-300">
                    <div className="flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                      <span>{s.indirizzoCompleto}, {s.cap} {s.comune} ({s.provincia})</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] bg-slate-950/70 px-2 py-1 rounded-lg border border-slate-800">
                      <span className="flex items-center gap-1.5 text-slate-400">
                        <Target className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        <span>Grandezza Pin GPS:</span>
                      </span>
                      <span className="font-mono font-black text-rose-300">
                        {getRaggioMetriSede(s, luoghiTimbratura)} m
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>Tel: <strong className="text-white">{s.telefonoFisso}</strong> • Cell: {s.cellulareEmergenza}</span>
                    </div>
                    {s.email && (
                      <div className="flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                        <span className="truncate">{s.email}</span>
                      </div>
                    )}
                    {s.responsabileSede && (
                      <div className="text-[11px] text-slate-400 pt-1 border-t border-slate-800">
                        Responsabile: <strong className="text-white">{s.responsabileSede}</strong>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5 pt-1 border-t border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase font-bold text-slate-400">
                        Mezzi Assegnati ({s.mezziAssegnati?.length || 0}):
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSedePerGestioneMezzi(s);
                          setMezziSelezionatiSede([...(s.mezziAssegnati || [])]);
                          setModaleGestioneMezziSedeAperta(true);
                        }}
                        className="text-[10.5px] text-amber-400 hover:text-amber-300 font-bold underline cursor-pointer"
                        title="Modifica l'assegnazione dei mezzi per questa sede"
                      >
                        ⚡ Gestisci Mezzi
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {s.mezziAssegnati && s.mezziAssegnati.length > 0 ? (
                        [...s.mezziAssegnati].sort((a, b) => a.localeCompare(b, 'it', { numeric: true, sensitivity: 'base' })).map((m) => (
                          <span key={m} className="px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-700/50 font-mono font-bold text-[11px]">
                            🚑 {m}
                          </span>
                        ))
                      ) : (
                        <span className="text-[11px] text-slate-500 italic">Nessun mezzo assegnato</span>
                      )}
                    </div>
                  </div>

                  {/* BOX COORDINATE BANCARIE & POSTALI UFFICIALI */}
                  <div className="p-3 rounded-xl bg-slate-900/90 border border-emerald-500/30 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase text-emerald-400 flex items-center gap-1.5">
                        <Landmark className="w-3.5 h-3.5" />
                        <span>Coordinate Bancarie Ufficiali</span>
                      </span>
                      <span className="text-[9px] font-mono text-emerald-300 bg-emerald-950/80 px-1.5 py-0.5 rounded border border-emerald-800/60 font-bold">
                        2 Conti OdV
                      </span>
                    </div>

                    {/* Conto 1: Poste Italiane */}
                    <div className="bg-slate-950 p-2 rounded-lg border border-slate-800 space-y-1">
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className="font-bold text-yellow-400 flex items-center gap-1">
                          🟡 POSTE ITALIANE <span className="text-[9.5px] text-slate-400 font-mono font-normal">(C/c: {s.ccPostale || '00001007035676'})</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => copiaTesto(s.ibanPoste || 'IT40P0760113600001007035676', `poste-${s.id}`)}
                          className="text-[9.5px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 cursor-pointer transition-all active:scale-95"
                          title="Copia codice IBAN Poste Italiane"
                        >
                          {copiatoKey === `poste-${s.id}` ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-slate-400" />}
                          <span>{copiatoKey === `poste-${s.id}` ? 'Copiato' : 'Copia IBAN'}</span>
                        </button>
                      </div>
                      <div className="font-mono text-[10px] text-slate-200 font-bold select-all tracking-tight break-all">
                        {s.ibanPoste || 'IT40P0760113600001007035676'}
                      </div>
                    </div>

                    {/* Conto 2: Credit Agricole */}
                    <div className="bg-slate-950 p-2 rounded-lg border border-slate-800 space-y-1">
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className="font-bold text-emerald-400 flex items-center gap-1">
                          🟢 Credit Agricole <span className="text-[9.5px] text-slate-400 font-normal">(Conto Bancario)</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => copiaTesto(s.ibanBanca || 'IT79M0623024500000046980317', `ca-${s.id}`)}
                          className="text-[9.5px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 cursor-pointer transition-all active:scale-95"
                          title="Copia codice IBAN Credit Agricole"
                        >
                          {copiatoKey === `ca-${s.id}` ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-slate-400" />}
                          <span>{copiatoKey === `ca-${s.id}` ? 'Copiato' : 'Copia IBAN'}</span>
                        </button>
                      </div>
                      <div className="font-mono text-[10px] text-slate-200 font-bold select-all tracking-tight break-all">
                        {s.ibanBanca || 'IT79M0623024500000046980317'}
                      </div>
                    </div>

                    <div className="text-[9.5px] text-slate-400 pt-0.5 border-t border-slate-800/80 flex items-center justify-between">
                      <span>Intestato a: <strong className="text-white">{s.intestatarioConti || 'CROCE ORO MASSA CARRARA ODV'}</strong></span>
                    </div>
                  </div>

                  {/* WI-FI & LETTORE NFC RASPBERRY PI DELLA SINGOLA SEZIONE (riservato Admin / Presidente / Segretario) */}
                  {canManageWifiRaspberry && (() => {
                    const sedeRpi = ensureSedeRaspberryConfig(s);
                    const nfcAttivo = sedeRpi.raspberryNfcAttivo !== false;
                    const codiceVisibile = Boolean(codiciRpiVisibili[s.id]);
                    return (
                      <div className="mt-2 p-2.5 rounded-xl bg-sky-950/30 border border-sky-500/35 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-black uppercase text-sky-300 flex items-center gap-1.5">
                            <Wifi className="w-3.5 h-3.5 shrink-0" />
                            <span>Wi-Fi Raspberry Sezione</span>
                          </span>
                          <span className="text-[9.5px] font-mono text-slate-300 truncate max-w-[160px]">
                            {s.wifiSsid ? s.wifiSsid : 'Non configurato'}
                          </span>
                        </div>
                        {s.wifiSsid ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                scaricaFileWifiPerSede(
                                  {
                                    sedeId: s.id,
                                    sedeNome: s.nome,
                                    ssid: s.wifiSsid || '',
                                    password: s.wifiPassword || '',
                                    sicurezza: s.wifiSicurezza,
                                    country: s.wifiCountry,
                                    raspberryCodiceSede: sedeRpi.raspberryCodiceSede,
                                    raspberryNfcAttivo: nfcAttivo,
                                    raspberryNfcModalitaLettore: sedeRpi.raspberryNfcModalitaLettore,
                                  },
                                  'wpa'
                                )
                              }
                              className="px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-black flex items-center gap-1 cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              <span>wpa_supplicant.conf</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                scaricaFileWifiPerSede(
                                  {
                                    sedeId: s.id,
                                    sedeNome: s.nome,
                                    ssid: s.wifiSsid || '',
                                    password: s.wifiPassword || '',
                                    sicurezza: s.wifiSicurezza,
                                    country: s.wifiCountry,
                                    raspberryCodiceSede: sedeRpi.raspberryCodiceSede,
                                    raspberryNfcAttivo: nfcAttivo,
                                    raspberryNfcModalitaLettore: sedeRpi.raspberryNfcModalitaLettore,
                                  },
                                  'script'
                                )
                              }
                              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-200 border border-sky-500/40 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Terminal className="w-3 h-3" />
                              <span>Solo Wi-Fi .sh</span>
                            </button>
                          </div>
                        ) : (
                          <p className="text-[10px] text-slate-400">
                            Apri &quot;Modifica Dati Sede&quot; (icona matita) per salvare il Wi-Fi, oppure genera subito gli script autoconfiguranti Kiosk qui sotto.
                          </p>
                        )}

                        {/* LETTORE NFC RASPBERRY & RICONOSCIMENTO AUTOMATICO SEDE */}
                        <div className="p-2 rounded-lg bg-slate-950/85 border border-emerald-500/35 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-black uppercase text-emerald-300 flex items-center gap-1.5">
                              <Nfc className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span>Lettore NFC Timbrature Raspberry</span>
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                aggiornaConfigNfcSedeDiretto(s, { raspberryNfcAttivo: !nfcAttivo })
                              }
                              className={`px-2 py-0.5 rounded text-[9.5px] font-black uppercase border cursor-pointer transition-all ${
                                nfcAttivo
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50 hover:bg-emerald-500/30'
                                  : 'bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-700'
                              }`}
                              title="Attiva o disattiva l'accettazione timbrature NFC dal Raspberry Pi di questa sede"
                            >
                              {nfcAttivo ? '● Attivo' : '○ Disattivo'}
                            </button>
                          </div>

                          <p className="text-[9.5px] text-slate-300 leading-snug">
                            Se collegato a lettore NFC, il Raspberry di questa sede accetta timbrature da smartphone NFC/badge come <strong className="text-emerald-300">valide e geolocalizzate in sede (0 m)</strong>, riconosciuto automaticamente tramite codice sede nei file di configurazione.
                          </p>

                          <div className="flex flex-wrap items-center gap-1.5 bg-slate-900/90 px-2 py-1.5 rounded-lg border border-slate-800">
                            <KeyRound className="w-3 h-3 text-emerald-400 shrink-0" />
                            <span className="text-[9.5px] text-slate-400 font-bold">Codice Raspberry:</span>
                            <code className="text-[10px] font-mono font-black text-emerald-300 tracking-tight flex-1 min-w-0 truncate">
                              {codiceVisibile
                                ? sedeRpi.raspberryCodiceSede
                                : maskCodiceRaspberry(sedeRpi.raspberryCodiceSede)}
                            </code>
                            <button
                              type="button"
                              onClick={() =>
                                setCodiciRpiVisibili((prev) => ({
                                  ...prev,
                                  [s.id]: !prev[s.id],
                                }))
                              }
                              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                              title={codiceVisibile ? 'Nascondi codice' : 'Mostra codice'}
                            >
                              {codiceVisibile ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                copiaTesto(sedeRpi.raspberryCodiceSede || '', `rpi-${s.id}`)
                              }
                              className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[9.5px] font-bold flex items-center gap-1 cursor-pointer"
                              title="Copia codice univoco Raspberry sede"
                            >
                              {copiatoKey === `rpi-${s.id}` ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiatoKey === `rpi-${s.id}` ? 'OK' : 'Copia'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                aggiornaConfigNfcSedeDiretto(s, { rigeneraCodice: true })
                              }
                              className="p-1 rounded bg-slate-800 hover:bg-amber-600/30 text-amber-300 cursor-pointer"
                              title="Rigenera codice univoco Raspberry di questa sede"
                            >
                              <RefreshCw className="w-3 h-3" />
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <select
                              value={sedeRpi.raspberryNfcModalitaLettore || 'entrambi'}
                              onChange={(e) =>
                                aggiornaConfigNfcSedeDiretto(s, {
                                  raspberryNfcModalitaLettore: e.target.value as
                                    | 'entrambi'
                                    | 'hid_usb'
                                    | 'pcsc_usb',
                                })
                              }
                              disabled={!nfcAttivo}
                              className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[9.5px] font-bold text-slate-200 disabled:opacity-50 cursor-pointer"
                              title="Tipo lettore NFC USB collegato al Raspberry"
                            >
                              <option value="entrambi">Lettore: HID USB + PC/SC</option>
                              <option value="hid_usb">Lettore: Solo HID USB</option>
                              <option value="pcsc_usb">Lettore: Solo PC/SC (ACR122U)</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => scaricaFileConfRaspberrySede(sedeRpi)}
                              className="px-2 py-1 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-200 border border-emerald-400/50 text-[9.5px] font-black flex items-center gap-1 cursor-pointer"
                              title="Scarica file /etc/croceoro-raspberry.conf con codice sede e NFC"
                            >
                              <Download className="w-3 h-3" />
                              <span>Config Sede .conf</span>
                            </button>
                          </div>
                        </div>

                        {/* Script Autoconfiguranti Raspberry Pi (.sh) per Bacheca Sezione, Tabellone Turni e Display */}
                        <div className="pt-1.5 border-t border-sky-500/20 space-y-1">
                          <div className="text-[9.5px] font-black uppercase text-cyan-300">
                            File Autoconfiguranti Raspberry (.sh) — Includono Codice Sede &amp; NFC:
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setAutoconfigRaspberryTarget({ sede: sedeRpi, mode: 'bacheca_sezione' })
                              }
                              className="px-2 py-1 rounded-lg bg-cyan-600/25 hover:bg-cyan-600/40 text-cyan-200 border border-cyan-400/50 text-[10px] font-black flex items-center gap-1 cursor-pointer"
                              title={`Configura e scarica script Raspberry Bacheca di Sezione per ${s.nome}`}
                            >
                              <Megaphone className="w-3 h-3" />
                              <span>Bacheca .sh</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setAutoconfigRaspberryTarget({ sede: sedeRpi, mode: 'tabellone_turni' })
                              }
                              className="px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-400/50 text-[10px] font-black flex items-center gap-1 cursor-pointer"
                              title={`Configura e scarica script Raspberry Tabellone Turni per ${s.nome}`}
                            >
                              <Calendar className="w-3 h-3" />
                              <span>Tabellone Turni .sh</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setAutoconfigRaspberryTarget({ sede: sedeRpi, mode: 'display_completo' })
                              }
                              className="px-2 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-200 border border-emerald-400/50 text-[10px] font-black flex items-center gap-1 cursor-pointer"
                              title={`Configura e scarica script Raspberry Display Completo per ${s.nome}`}
                            >
                              <Monitor className="w-3 h-3" />
                              <span>Display .sh</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-800 text-xs">
                  <a
                    href={`https://www.google.com/maps?q=${s.coordinate?.lat ?? 44.017},${s.coordinate?.lng ?? 10.15121}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-rose-400 hover:text-rose-300 font-bold flex items-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Apri Navigatore</span>
                  </a>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => apriSchedaSede(s)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[11px] flex items-center gap-1.5 cursor-pointer"
                      title="Apri scheda sede e imposta grandezza pin geografico in metri"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-rose-400" />
                      <span>Scheda / Pin</span>
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleEliminaSede(s.id, s.nome)}
                        className="p-1.5 rounded-lg bg-red-950 hover:bg-red-900 text-red-300 border border-red-800 cursor-pointer"
                        title="Elimina Sede"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 2. SOTTO-TAB: MAPPA TERRITORIALE                                      */}
      {/* ===================================================================== */}
      {sottoTab === 'mappa' && (
        <div className="space-y-4">
          <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-white uppercase flex items-center gap-2">
                <Navigation className="w-4 h-4 text-rose-400" />
                <span>Mappa Geografica delle Sedi & Presidi Territoriali</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Visualizza le coordinate GPS esatte, il raggio del pin geografico in metri e le indicazioni stradali per raggiungere i presidi della Croce Oro.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {sedi.map((s) => (
              <div
                key={s.id}
                className="bg-slate-950 p-4 rounded-2xl border border-slate-800 shadow-xl space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-white text-sm">{s.nome}</div>
                  <span className="font-mono text-xs text-rose-400">{s.comune}</span>
                </div>
                <div className="text-xs text-slate-300">{s.indirizzoCompleto}</div>
                <div className="font-mono text-[11px] text-slate-400 bg-slate-900 p-2 rounded-xl border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <span>Lat: {(s.coordinate?.lat ?? 44.017).toFixed(5)}</span>
                  <span>Lng: {(s.coordinate?.lng ?? 10.15121).toFixed(5)}</span>
                  <span className="text-rose-300 font-bold">
                    Pin: {getRaggioMetriSede(s, luoghiTimbratura)} m
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => apriSchedaSede(s)}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-rose-500/40 text-rose-200 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer"
                  >
                    <Target className="w-4 h-4 text-rose-400" />
                    <span>Imposta Pin (m) / Scheda</span>
                  </button>
                  <a
                    href={`https://www.google.com/maps?q=${s.coordinate?.lat ?? 44.017},${s.coordinate?.lng ?? 10.15121}`}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md active:scale-95 transition-all"
                  >
                    <Navigation className="w-4 h-4" />
                    <span>Avvia Navigazione GPS</span>
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 3. SOTTO-TAB: MEZZI ASSEGNATI PER SEDE                                */}
      {/* ===================================================================== */}
      {sottoTab === 'autoparco' && (
        <div className="space-y-4">
          <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-white uppercase flex items-center gap-2">
                <Car className="w-4 h-4 text-rose-400" />
                <span>Riepilogo Autoparco & Dotazioni Fisse per Sede</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Monitoraggio della dislocazione territoriale dei mezzi della flotta nelle singole basi operative.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {sedi.map((s) => (
              <div
                key={s.id}
                className="bg-slate-950 p-4 rounded-2xl border border-slate-800 shadow-xl space-y-3"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
                  <div>
                    <h4 className="font-black text-white text-sm">{s.nome}</h4>
                    <span className="text-[11px] text-slate-400">{s.indirizzoCompleto}</span>
                  </div>
                  <span className="px-2.5 py-1 rounded-xl bg-slate-900 text-rose-300 border border-slate-700 font-bold text-xs">
                    {(s.mezziAssegnati || []).length} Mezzi Stazionati
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1">Mezzi della Flotta:</span>
                    <div className="flex items-center gap-2 flex-wrap">
                      {(s.mezziAssegnati || []).length > 0 ? (
                        [...(s.mezziAssegnati || [])].sort((a, b) => a.localeCompare(b, 'it', { numeric: true, sensitivity: 'base' })).map((m) => (
                          <span key={m} className="px-3 py-1.5 rounded-xl bg-amber-950 text-amber-300 border border-amber-700/50 font-mono font-black text-xs">
                            🚑 {m}
                          </span>
                        ))
                      ) : (
                        <span className="text-slate-500 text-xs italic">Nessun mezzo assegnato a questa sede</span>
                      )}
                    </div>
                  </div>

                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1">Dotazioni di Sede:</span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {(s.dotazioniLocali || []).length > 0 ? (
                        (s.dotazioniLocali || []).map((d) => (
                          <span key={d} className="px-2.5 py-1 rounded-lg bg-slate-900 text-slate-300 border border-slate-800 text-[11px]">
                            ✓ {d}
                          </span>
                        ))
                      ) : (
                        <span className="text-slate-500 text-xs italic">Nessuna dotazione specificata</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 4. SOTTO-TAB: DATI PER CARTA INTESTATA                                */}
      {/* ===================================================================== */}
      {sottoTab === 'cartaIntestata' && (
        <div className="space-y-5 animate-in fade-in duration-200">
          {/* Header Barra Sotto-Sezione */}
          <div className="bg-slate-900 p-5 rounded-3xl border border-slate-800 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-rose-950 text-rose-300 border border-rose-700/50">
                  Macro Categoria 7 • Sezione 4
                </span>
                <h3 className="text-base font-black text-white uppercase flex items-center gap-2">
                  <FileText className="w-5 h-5 text-rose-400" />
                  <span>Dati per Carta Intestata dell'Associazione</span>
                </h3>
              </div>
              <p className="text-xs text-slate-300 mt-1 max-w-3xl leading-relaxed">
                Configurazione anagrafica centrale, sedi territoriali e recapiti ufficiali. 
                <strong> Tutti i documenti PDF generati nel gestionale</strong> (Fogli di Viaggio, Domande di Iscrizione, Ricevute Tesseramento, Schede Vestiario, Note di Debito, ecc.) ripescano automaticamente e in tempo reale questi dati.
              </p>
            </div>

            <div className="flex items-center gap-2 w-full md:w-auto shrink-0 flex-wrap">
              <button
                type="button"
                onClick={handleRipristinaDefaultCarta}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center gap-1.5 border border-slate-700 cursor-pointer active:scale-95 transition-all"
                title="Ripristina i dati ufficiali predefiniti"
              >
                <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                <span>Ripristina Default</span>
              </button>

              <button
                type="button"
                disabled={anteprimaPDFInCorso}
                onClick={handleScaricaPDFProvaCarta}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs uppercase flex items-center gap-2 shadow-lg shadow-amber-500/20 cursor-pointer active:scale-95 transition-all disabled:opacity-50"
              >
                <Printer className="w-4 h-4" />
                <span>{anteprimaPDFInCorso ? 'Generazione PDF...' : 'Scarica PDF di Prova A4'}</span>
              </button>
            </div>
          </div>

          {/* ANTEPRIMA GRAFICA LIVE DELLA CARTA INTESTATA */}
          <div className="bg-slate-950 p-5 rounded-3xl border border-slate-800 shadow-2xl space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span className="text-xs uppercase font-black text-white tracking-wide">
                  Anteprima Istituzionale Carta Intestata (Header PDF)
                </span>
              </div>
              <span className="text-[10px] uppercase font-bold text-slate-400 bg-slate-900 px-2.5 py-0.5 rounded-lg border border-slate-800">
                Rendering Automatico in Tempo Reale
              </span>
            </div>

            {/* Foglio Simulato Intestazione */}
            <div className="bg-white rounded-2xl overflow-hidden shadow-2xl border-2 border-slate-700/60 text-slate-900">
              {/* Barra Blu Navy con Filetto Oro */}
              <div className="bg-[#1d1a60] text-white p-4 relative border-b-[3px] border-[#bfa353]">
                <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 flex items-center justify-center font-black text-sm shrink-0 shadow-lg border border-white/20">
                      🚑 CO
                    </div>
                    <div>
                      <h4 className="font-black text-base md:text-lg text-white uppercase tracking-wide leading-tight">
                        {datiCarta.denominazione || 'CROCE ORO MASSA CARRARA OdV'}
                      </h4>
                      <p className="text-[11px] font-bold text-amber-300">
                        Organizzazione di Volontariato • Ente del Terzo Settore • RUNTS
                      </p>
                    </div>
                  </div>

                  {/* Badge Destro Modello */}
                  <div className="bg-slate-900/90 border border-amber-500/80 rounded-xl px-3 py-1.5 text-right shrink-0">
                    <span className="block text-[9px] font-black uppercase text-amber-400">Carta Intestata Ufficiale</span>
                    <span className="block text-xs font-mono font-black text-white">Modello A4 • RUNTS</span>
                    <span className="block text-[8px] text-slate-300">Approvato Direttivo</span>
                  </div>
                </div>

                {/* Righe Informative di Sede e Contatti */}
                <div className="mt-3 pt-2.5 border-t border-white/15 space-y-1 text-[11px] text-slate-200">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>
                      <strong>Sede Legale:</strong> {datiCarta.sedeLegale} • <strong>Sede Massa:</strong> {datiCarta.sedeMassa} • <strong>Sede Carrara:</strong> {datiCarta.sedeCarrara} • <strong>Sede Pietrasanta:</strong> {datiCarta.sedePietrasanta}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 flex-wrap text-slate-300 text-[10.5px]">
                    <span className="flex items-center gap-1">
                      <Phone className="w-3 h-3 text-amber-400 shrink-0" />
                      <strong>Centrale Tel:</strong> <span className="font-mono text-white">{datiCarta.centraleTel}</span>
                    </span>
                    <span className="flex items-center gap-1">
                      <Shield className="w-3 h-3 text-amber-400 shrink-0" />
                      <strong>Codice Fiscale:</strong> <span className="font-mono text-amber-300">{datiCarta.codiceFiscale}</span>
                    </span>
                    <span className="flex items-center gap-1">
                      <Globe className="w-3 h-3 text-amber-400 shrink-0" />
                      <strong>Sito Web:</strong> <span className="text-white underline">{datiCarta.sitoWeb}</span>
                    </span>
                    <span className="flex items-center gap-1">
                      <Mail className="w-3 h-3 text-amber-400 shrink-0" />
                      <strong>Email:</strong> {datiCarta.email} • <strong>Pec:</strong> {datiCarta.pec}
                    </span>
                  </div>

                  {formattaSocialCartaIntestata(datiCarta) && (
                    <div className="flex items-center gap-1.5 flex-wrap text-amber-300 text-[10.5px] font-semibold">
                      <Share2 className="w-3 h-3 text-amber-400 shrink-0" />
                      <span>{formattaSocialCartaIntestata(datiCarta)}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Corpo del Foglio Dimostrativo */}
              <div className="p-4 bg-slate-50 text-xs text-slate-600 space-y-1.5 border-b border-slate-200">
                <div className="font-mono text-[10px] text-slate-400">
                  [Area di testo riservata ai contenuti specifici del documento: Ricevuta, Foglio di Viaggio, Domanda di Iscrizione, Scheda Vestiario...]
                </div>
              </div>

              {/* Anteprima Footer */}
              <div className="bg-slate-100 p-2.5 text-center text-[10px] text-slate-500 border-t border-[#bfa353]/50 space-y-0.5">
                <div className="font-bold text-slate-700">
                  {datiCarta.denominazione} • Sede Legale: {datiCarta.sedeLegale} • Sede Massa: {datiCarta.sedeMassa} • Sede Carrara: {datiCarta.sedeCarrara} • Sede Pietrasanta: {datiCarta.sedePietrasanta}
                </div>
                <div>
                  Centrale Tel: {datiCarta.centraleTel} • Codice Fiscale: {datiCarta.codiceFiscale} • {datiCarta.sitoWeb} • Email: {datiCarta.email} • Pec: {datiCarta.pec}
                  {formattaSocialCartaIntestata(datiCarta) ? ` • ${formattaSocialCartaIntestata(datiCarta)}` : ''}
                </div>
                <div className="text-[9px] text-emerald-700 font-mono font-bold pt-0.5">
                  Conto Bancario: {datiCarta.bancaAppoggio || 'Credit Agricole'} IBAN {datiCarta.ibanBanca || 'IT79M0623024500000046980317'} • Conto Postale: {datiCarta.bancaPoste || 'POSTE ITALIANE'} IBAN {datiCarta.ibanPoste || 'IT40P0760113600001007035676'} (C/c: {datiCarta.ccPostale || '00001007035676'})
                </div>
              </div>
            </div>
          </div>

          {/* FORM DI CONFIGURAZIONE DEI DATI */}
          <form onSubmit={handleSalvaDatiCarta} className="space-y-4">
            <div className="bg-slate-950 p-5 rounded-3xl border border-slate-800 shadow-xl space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
                <Building className="w-4 h-4 text-rose-400" />
                <h4 className="text-sm font-black text-white uppercase">
                  1. Denominazione Istituzionale & Codice Fiscale / Partita IVA
                </h4>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Denominazione Ufficiale dell'Associazione (Intestazione Principale)
                  </label>
                  <input
                    type="text"
                    required
                    value={datiCarta.denominazione}
                    onChange={(e) => aggiornaCampoCarta({ denominazione: e.target.value })}
                    placeholder="CROCE ORO MASSA CARRARA OdV"
                    className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-bold text-xs focus:ring-2 focus:ring-rose-500"
                  />
                  <span className="text-[10px] text-slate-500 mt-0.5 block">
                    Viene visualizzata in grassetto maiuscolo in cima a tutti i documenti ufficiali.
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Codice Fiscale / Partita IVA Ufficiale dell'Ente
                  </label>
                  <input
                    type="text"
                    required
                    value={datiCarta.codiceFiscale}
                    onChange={(e) => aggiornaCampoCarta({ codiceFiscale: e.target.value })}
                    placeholder="92035360459"
                    className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-amber-300 font-mono font-bold text-xs focus:ring-2 focus:ring-rose-500"
                  />
                  <span className="text-[10px] text-slate-500 mt-0.5 block">
                    Codice Fiscale / Partita IVA registrato all'Agenzia delle Entrate e RUNTS.
                  </span>
                </div>
              </div>
            </div>

            {/* Box Sedi Ufficiali */}
            <div className="bg-slate-950 p-5 rounded-3xl border border-slate-800 shadow-xl space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
                <MapPin className="w-4 h-4 text-rose-400" />
                <h4 className="text-sm font-black text-white uppercase">
                  2. Sedi Associative Ufficiali (Legale & Operative)
                </h4>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Sede Legale
                  </label>
                  <input
                    type="text"
                    required
                    value={datiCarta.sedeLegale}
                    onChange={(e) => aggiornaCampoCarta({ sedeLegale: e.target.value })}
                    placeholder="Via Como, 12 Massa (MS)"
                    className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:ring-2 focus:ring-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Sede Operativa Massa
                  </label>
                  <input
                    type="text"
                    required
                    value={datiCarta.sedeMassa}
                    onChange={(e) => aggiornaCampoCarta({ sedeMassa: e.target.value })}
                    placeholder="Via Delle Jare 9"
                    className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:ring-2 focus:ring-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Sede Operativa Carrara
                  </label>
                  <input
                    type="text"
                    required
                    value={datiCarta.sedeCarrara}
                    onChange={(e) => aggiornaCampoCarta({ sedeCarrara: e.target.value })}
                    placeholder="Strada Comunale Monteverde 49"
                    className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:ring-2 focus:ring-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Sede Operativa Pietrasanta
                  </label>
                  <input
                    type="text"
                    required
                    value={datiCarta.sedePietrasanta}
                    onChange={(e) => aggiornaCampoCarta({ sedePietrasanta: e.target.value })}
                    placeholder="Piazza Villeparisis, 14"
                    className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:ring-2 focus:ring-rose-500"
                  />
                </div>
              </div>
            </div>

            {/* Box Contatti & Canali */}
            <div className="bg-slate-950 p-5 rounded-3xl border border-slate-800 shadow-xl space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
                <Phone className="w-4 h-4 text-rose-400" />
                <h4 className="text-sm font-black text-white uppercase">
                  3. Centrale Operativa & Canali di Comunicazione
                </h4>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Centrale Telefonica H24
                  </label>
                  <input
                    type="text"
                    required
                    value={datiCarta.centraleTel}
                    onChange={(e) => aggiornaCampoCarta({ centraleTel: e.target.value })}
                    placeholder="0585 625410"
                    className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono text-xs focus:ring-2 focus:ring-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Sito Web Istituzionale
                  </label>
                  <input
                    type="text"
                    required
                    value={datiCarta.sitoWeb}
                    onChange={(e) => aggiornaCampoCarta({ sitoWeb: e.target.value })}
                    placeholder="www.croceoro.org"
                    className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:ring-2 focus:ring-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Email Ufficiale
                  </label>
                  <input
                    type="email"
                    required
                    value={datiCarta.email}
                    onChange={(e) => aggiornaCampoCarta({ email: e.target.value })}
                    placeholder="volontari@croceoro.org"
                    className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:ring-2 focus:ring-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Posta Certificata (PEC)
                  </label>
                  <input
                    type="email"
                    required
                    value={datiCarta.pec}
                    onChange={(e) => aggiornaCampoCarta({ pec: e.target.value })}
                    placeholder="croceoromassacarrara@pec.it"
                    className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:ring-2 focus:ring-rose-500"
                  />
                </div>
              </div>
            </div>

            {/* Box 4: Riferimenti Social Ufficiali dell'Associazione */}
            <div className="bg-slate-950 p-5 rounded-3xl border border-slate-800 shadow-xl space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-2">
                <div className="flex items-center gap-2">
                  <Share2 className="w-4 h-4 text-sky-400" />
                  <h4 className="text-sm font-black text-white uppercase">
                    4. Riferimenti Social Ufficiali dell'Associazione
                  </h4>
                </div>
                <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300">
                  {formattaSocialCartaIntestata(datiCarta)
                    ? '✓ Canali compilati visibili nei PDF'
                    : 'Nessun social compilato (non mostrati sui PDF)'}
                </span>
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                Inserisci, modifica o cancella i riferimenti social ufficiali. <strong>Se un campo viene lasciato vuoto, non verrà mostrato sulla carta intestata né sui PDF generati.</strong> Ogni modifica ha effetto immediato su tutti i nuovi PDF.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {(
                  [
                    { key: 'socialFacebook', label: 'Facebook (Pagina / Handle)', placeholder: 'es. @CroceOroMassaCarrara' },
                    { key: 'socialInstagram', label: 'Instagram (Profilo)', placeholder: 'es. @croceoromassacarrara' },
                    { key: 'socialYouTube', label: 'YouTube (Canale)', placeholder: 'es. @CroceOroMassaCarrara' },
                    { key: 'socialTikTok', label: 'TikTok (Profilo)', placeholder: 'es. @croceoromassacarrara' },
                    { key: 'socialLinkedIn', label: 'LinkedIn (Pagina Ente)', placeholder: 'es. Croce Oro Massa Carrara OdV' },
                    { key: 'socialAltro', label: 'Altro Social / Canale', placeholder: 'es. Telegram: @CroceOroMC' }
                  ] as const
                ).map(({ key, label, placeholder }) => {
                  const val = String((datiCarta as any)[key] || '');
                  return (
                    <div key={key}>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-bold text-slate-300">{label}</label>
                        {val.trim().length > 0 && (
                          <button
                            type="button"
                            onClick={() => aggiornaCampoCarta({ [key]: '' }, true)}
                            className="text-[10px] font-bold text-red-400 hover:text-red-300 flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-950/60 border border-red-800/50 cursor-pointer"
                            title={`Cancella ${label}`}
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Cancella</span>
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={val}
                        onChange={(e) => aggiornaCampoCarta({ [key]: e.target.value })}
                        placeholder={placeholder}
                        className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:ring-2 focus:ring-sky-500 placeholder-slate-600"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Box 5: Coordinate Bancarie e Postali per Carta Intestata e Note di Debito */}
            <div className="bg-slate-950 p-5 rounded-3xl border border-slate-800 shadow-xl space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
                <Landmark className="w-4 h-4 text-emerald-400" />
                <h4 className="text-sm font-black text-white uppercase">
                  5. Coordinate Bancarie & Postali Ufficiali (Tesoreria & Donazioni)
                </h4>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Intestatario Ufficiale dei Conti Correnti
                  </label>
                  <input
                    type="text"
                    required
                    value={datiCarta.intestatarioConti || 'CROCE ORO MASSA CARRARA ODV'}
                    onChange={(e) => aggiornaCampoCarta({ intestatarioConti: e.target.value.toUpperCase() })}
                    placeholder="CROCE ORO MASSA CARRARA ODV"
                    className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-bold text-xs focus:ring-2 focus:ring-emerald-500 uppercase"
                  />
                  <span className="text-[10px] text-slate-500 mt-0.5 block">
                    Inserito in automatico su note di debito, ricevute fiscali e mandati di pagamento.
                  </span>
                </div>

                {/* Conto Postale: Poste Italiane */}
                <div className="p-4 rounded-2xl bg-slate-900/90 border border-yellow-500/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-yellow-400 uppercase flex items-center gap-1.5">
                      🟡 Conto Corrente Postale
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">BancoPosta</span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">
                      Banca d'Appoggio / Istituto
                    </label>
                    <input
                      type="text"
                      required
                      value={datiCarta.bancaPoste || 'POSTE ITALIANE'}
                      onChange={(e) => aggiornaCampoCarta({ bancaPoste: e.target.value })}
                      placeholder="POSTE ITALIANE"
                      className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">
                      Codice IBAN Postale
                    </label>
                    <input
                      type="text"
                      required
                      value={datiCarta.ibanPoste || 'IT40P0760113600001007035676'}
                      onChange={(e) => aggiornaCampoCarta({ ibanPoste: e.target.value.toUpperCase().replace(/\s/g, '') })}
                      placeholder="IT40P0760113600001007035676"
                      className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-yellow-300 font-mono text-xs font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">
                      Numero C/C Postale
                    </label>
                    <input
                      type="text"
                      required
                      value={datiCarta.ccPostale || '00001007035676'}
                      onChange={(e) => aggiornaCampoCarta({ ccPostale: e.target.value.replace(/\s/g, '') })}
                      placeholder="00001007035676"
                      className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-yellow-300 font-mono text-xs font-bold"
                    />
                  </div>
                </div>

                {/* Conto Bancario: Credit Agricole */}
                <div className="p-4 rounded-2xl bg-slate-900/90 border border-emerald-500/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-emerald-400 uppercase flex items-center gap-1.5">
                      🟢 Conto Corrente Bancario
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">Istituto Bancario</span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">
                      Banca d'Appoggio / Istituto
                    </label>
                    <input
                      type="text"
                      required
                      value={datiCarta.bancaAppoggio || 'Credit Agricole'}
                      onChange={(e) => aggiornaCampoCarta({ bancaAppoggio: e.target.value })}
                      placeholder="Credit Agricole"
                      className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">
                      Codice IBAN Bancario
                    </label>
                    <input
                      type="text"
                      required
                      value={datiCarta.ibanBanca || 'IT79M0623024500000046980317'}
                      onChange={(e) => aggiornaCampoCarta({ ibanBanca: e.target.value.toUpperCase().replace(/\s/g, '') })}
                      placeholder="IT79M0623024500000046980317"
                      className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-emerald-300 font-mono text-xs font-bold"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Barra Azione Finale */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 bg-slate-900 rounded-2xl border border-slate-800">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Ogni modifica viene applicata immediatamente a tutti i nuovi PDF e sincronizzata nel database centrale.</span>
              </div>

              <button
                type="submit"
                disabled={salvataggioCartaInCorso}
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 text-white font-black text-xs uppercase flex items-center justify-center gap-2 shadow-lg shadow-rose-600/30 cursor-pointer active:scale-95 transition-all disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{salvataggioCartaInCorso ? 'Salvataggio in corso...' : 'Salva Dati Carta Intestata'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 5. SOTTO-TAB: COORDINATE BANCARIE & POSTALI (2 CONTI CORRENTI)         */}
      {/* ===================================================================== */}
      {sottoTab === 'contiCorrenti' && (
        <div className="space-y-5 animate-in fade-in duration-200">
          {/* Header Barra Sotto-Sezione */}
          <div className="bg-slate-900 p-5 rounded-3xl border border-slate-800 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-700/50">
                  Macro Categoria 7 • Sezione 5
                </span>
                <h3 className="text-base font-black text-white uppercase flex items-center gap-2">
                  <Landmark className="w-5 h-5 text-emerald-400" />
                  <span>Coordinate Bancarie & Postali Ufficiali dell'Associazione</span>
                </h3>
              </div>
              <p className="text-xs text-slate-300 mt-1 max-w-3xl leading-relaxed">
                Riferimenti contabili ufficiali per bonifici, donazioni 5x1000, rimborsi, contributi pubblici e pagamenti fornitori.
                Intestati tassativamente a <strong>CROCE ORO MASSA CARRARA ODV</strong>.
              </p>
            </div>

            <div className="flex items-center gap-2 w-full md:w-auto shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  const testoCompleto = `CROCE ORO MASSA CARRARA ODV - COORDINATE BANCARIE E POSTALI UFFICIALI\n` +
                    `Codice Fiscale / Partita IVA: 92035360459 (RUNTS OdV)\n\n` +
                    `1) CONTO CORRENTE POSTALE (BancoPosta):\n` +
                    `• Banca: POSTE ITALIANE\n` +
                    `• C/C Postale: 00001007035676\n` +
                    `• IBAN: IT40P0760113600001007035676\n` +
                    `• Intestatario: CROCE ORO MASSA CARRARA ODV\n\n` +
                    `2) CONTO CORRENTE BANCARIO:\n` +
                    `• Banca d'appoggio: Credit Agricole\n` +
                    `• IBAN: IT79M0623024500000046980317\n` +
                    `• Intestatario: CROCE ORO MASSA CARRARA ODV\n\n` +
                    `Sede Legale: Via Como, 12 Marina di Massa (MS) • Tel: 0585 625410 • Email: volontari@croceoro.org`;
                  copiaTesto(testoCompleto, 'blocco-completo');
                }}
                className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center gap-1.5 border border-slate-700 cursor-pointer active:scale-95 transition-all"
                title="Copia tutte le coordinate formattate per WhatsApp o Email"
              >
                {copiatoKey === 'blocco-completo' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-amber-400" />}
                <span>{copiatoKey === 'blocco-completo' ? 'Copiato!' : 'Copia Testo per WhatsApp / Email'}</span>
              </button>

              <button
                type="button"
                onClick={handleScaricaSchedaBancariaPDF}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-slate-950 font-black text-xs uppercase flex items-center gap-2 shadow-lg shadow-emerald-500/20 cursor-pointer active:scale-95 transition-all"
              >
                <Printer className="w-4 h-4" />
                <span>Scarica Scheda Bancaria PDF A4</span>
              </button>
            </div>
          </div>

          {/* GRIGLIA 2 GRANDI SCHEDE CONTI */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* SCHEDA 1: POSTE ITALIANE */}
            <div className="bg-slate-950 rounded-3xl border-2 border-yellow-500/50 p-6 shadow-2xl space-y-5 relative overflow-hidden flex flex-col justify-between">
              <div className="absolute top-0 right-0 w-32 h-32 bg-yellow-500/5 rounded-full blur-2xl pointer-events-none" />

              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-yellow-400 to-amber-500 text-slate-950 flex items-center justify-center font-black text-lg shadow-lg">
                      📮
                    </div>
                    <div>
                      <span className="text-[10px] font-black uppercase text-yellow-400 tracking-wider">
                        Conto Corrente Postale Ufficiale
                      </span>
                      <h4 className="text-xl font-black text-white">POSTE ITALIANE</h4>
                      <span className="text-xs text-slate-400">BancoPosta • Circuito Nazionale Postale</span>
                    </div>
                  </div>

                  <span className="text-[10px] uppercase font-bold text-yellow-300 bg-yellow-950/80 px-2.5 py-1 rounded-xl border border-yellow-700/50 font-mono shrink-0">
                    Attivo & Certificato
                  </span>
                </div>

                {/* Dettagli Conto Poste */}
                <div className="space-y-3">
                  <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-bold">Intestatario Ufficiale:</span>
                      <button
                        type="button"
                        onClick={() => copiaTesto('CROCE ORO MASSA CARRARA ODV', 'intestatario-poste')}
                        className="text-[10px] text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{copiatoKey === 'intestatario-poste' ? 'Copiato' : 'Copia'}</span>
                      </button>
                    </div>
                    <div className="text-sm font-black text-white tracking-wide">
                      CROCE ORO MASSA CARRARA ODV
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-bold">Banca d'Appoggio:</span>
                    </div>
                    <div className="text-sm font-black text-white">
                      POSTE ITALIANE
                    </div>
                  </div>

                  {/* Numero C/C Postale */}
                  <div className="p-3.5 rounded-2xl bg-yellow-950/40 border border-yellow-500/40 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-yellow-300 font-bold uppercase tracking-wider flex items-center gap-1">
                        Numero C/C Postale:
                      </span>
                      <button
                        type="button"
                        onClick={() => copiaTesto('00001007035676', 'cc-num')}
                        className="text-[10.5px] px-2.5 py-1 rounded-lg bg-yellow-500 text-slate-950 font-black flex items-center gap-1 cursor-pointer active:scale-95 transition-all shadow"
                      >
                        {copiatoKey === 'cc-num' ? <Check className="w-3 h-3 text-slate-950" /> : <Copy className="w-3 h-3 text-slate-950" />}
                        <span>{copiatoKey === 'cc-num' ? 'Copiato!' : 'Copia C/C'}</span>
                      </button>
                    </div>
                    <div className="font-mono text-xl font-black text-yellow-400 tracking-wider">
                      00001007035676
                    </div>
                    <p className="text-[10px] text-yellow-200/80">
                      Utilizzabile direttamente per versamenti su bollettino di conto corrente postale o bonifici da BancoPosta.
                    </p>
                  </div>

                  {/* Codice IBAN Poste */}
                  <div className="p-4 rounded-2xl bg-slate-900 border-2 border-yellow-500/60 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300 font-bold uppercase tracking-wider flex items-center gap-1.5">
                        <CreditCard className="w-3.5 h-3.5 text-yellow-400" />
                        <span>Codice IBAN Ufficiale:</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => copiaTesto('IT40P0760113600001007035676', 'iban-poste-main')}
                        className="text-xs px-3 py-1 rounded-lg bg-gradient-to-r from-yellow-400 to-amber-500 text-slate-950 font-black flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all shadow-md"
                      >
                        {copiatoKey === 'iban-poste-main' ? <Check className="w-3.5 h-3.5 text-slate-950" /> : <Copy className="w-3.5 h-3.5 text-slate-950" />}
                        <span>{copiatoKey === 'iban-poste-main' ? 'Copiato!' : 'Copia IBAN'}</span>
                      </button>
                    </div>
                    <div className="font-mono text-sm sm:text-base font-black text-white bg-slate-950 p-3 rounded-xl border border-slate-800 tracking-widest break-all select-all text-center">
                      IT40 P076 0113 6000 0100 7035 676
                    </div>
                    <div className="text-[10px] text-slate-400 text-center font-mono">
                      Formato compatto: <strong className="text-yellow-300 select-all">IT40P0760113600001007035676</strong>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 text-[11px] text-slate-400 flex items-center justify-between">
                <span>Codice Fiscale / Partita IVA Ente: <strong className="text-white font-mono">92035360459</strong></span>
                <span className="text-yellow-400 font-bold">BancoPosta Impresa</span>
              </div>
            </div>

            {/* SCHEDA 2: CREDIT AGRICOLE */}
            <div className="bg-slate-950 rounded-3xl border-2 border-emerald-500/50 p-6 shadow-2xl space-y-5 relative overflow-hidden flex flex-col justify-between">
              <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/5 rounded-full blur-2xl pointer-events-none" />

              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950 flex items-center justify-center font-black text-lg shadow-lg">
                      🏛️
                    </div>
                    <div>
                      <span className="text-[10px] font-black uppercase text-emerald-400 tracking-wider">
                        Conto Corrente Bancario Istituzionale
                      </span>
                      <h4 className="text-xl font-black text-white">Credit Agricole</h4>
                      <span className="text-xs text-slate-400">Crédit Agricole Italia S.p.A. • Circuito Bancario SEPA</span>
                    </div>
                  </div>

                  <span className="text-[10px] uppercase font-bold text-emerald-300 bg-emerald-950/80 px-2.5 py-1 rounded-xl border border-emerald-700/50 font-mono shrink-0">
                    Attivo & Certificato
                  </span>
                </div>

                {/* Dettagli Conto Credit Agricole */}
                <div className="space-y-3">
                  <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-bold">Intestatario Ufficiale:</span>
                      <button
                        type="button"
                        onClick={() => copiaTesto('CROCE ORO MASSA CARRARA ODV', 'intestatario-ca')}
                        className="text-[10px] text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{copiatoKey === 'intestatario-ca' ? 'Copiato' : 'Copia'}</span>
                      </button>
                    </div>
                    <div className="text-sm font-black text-white tracking-wide">
                      CROCE ORO MASSA CARRARA ODV
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-bold">Banca d'Appoggio:</span>
                    </div>
                    <div className="text-sm font-black text-white">
                      Credit Agricole
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-emerald-950/40 border border-emerald-500/40 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-emerald-300 font-bold uppercase tracking-wider">
                        Destinazione Operativa:
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">Tesoreria Centrale OdV</span>
                    </div>
                    <div className="text-xs text-slate-300 leading-relaxed">
                      Conto principale per bonifici SEPA, stipendi/rimborsi, incasso convenzioni ASL e contributi enti locali e privati.
                    </div>
                  </div>

                  {/* Codice IBAN Credit Agricole */}
                  <div className="p-4 rounded-2xl bg-slate-900 border-2 border-emerald-500/60 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300 font-bold uppercase tracking-wider flex items-center gap-1.5">
                        <CreditCard className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Codice IBAN Ufficiale:</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => copiaTesto('IT79M0623024500000046980317', 'iban-ca-main')}
                        className="text-xs px-3 py-1 rounded-lg bg-gradient-to-r from-emerald-400 to-teal-500 text-slate-950 font-black flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all shadow-md"
                      >
                        {copiatoKey === 'iban-ca-main' ? <Check className="w-3.5 h-3.5 text-slate-950" /> : <Copy className="w-3.5 h-3.5 text-slate-950" />}
                        <span>{copiatoKey === 'iban-ca-main' ? 'Copiato!' : 'Copia IBAN'}</span>
                      </button>
                    </div>
                    <div className="font-mono text-sm sm:text-base font-black text-white bg-slate-950 p-3 rounded-xl border border-slate-800 tracking-widest break-all select-all text-center">
                      IT79 M062 3024 5000 0004 6980 317
                    </div>
                    <div className="text-[10px] text-slate-400 text-center font-mono">
                      Formato compatto: <strong className="text-emerald-300 select-all">IT79M0623024500000046980317</strong>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 text-[11px] text-slate-400 flex items-center justify-between">
                <span>Codice Fiscale / Partita IVA Ente: <strong className="text-white font-mono">92035360459</strong></span>
                <span className="text-emerald-400 font-bold">Conto Corrente Enti Terzo Settore</span>
              </div>
            </div>
          </div>

          {/* BOX CONDIVISIONE RAPIDA CONTI PER OPERATORI */}
          <div className="bg-slate-900 p-5 rounded-3xl border border-slate-800 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <CheckCheck className="w-5 h-5 text-emerald-400" />
                <h4 className="text-sm font-black text-white uppercase">
                  Modello Pronto per Invio Rapido a Cittadini, Donatori e Fornitori
                </h4>
              </div>
              <button
                type="button"
                onClick={() => {
                  const msg = `Coordinate Bancarie CROCE ORO MASSA CARRARA ODV (CF: 92035360459)\n` +
                    `• POSTE ITALIANE: IBAN IT40P0760113600001007035676 (C/C n. 00001007035676)\n` +
                    `• CREDIT AGRICOLE: IBAN IT79M0623024500000046980317\n` +
                    `Intestatario: CROCE ORO MASSA CARRARA ODV\n` +
                    `Causale da indicare: Erogazione liberale / Quota associativa / Saldo servizio`;
                  copiaTesto(msg, 'msg-rapido');
                }}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all shadow"
              >
                {copiatoKey === 'msg-rapido' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiatoKey === 'msg-rapido' ? 'Copiato!' : 'Copia Messaggio Rapido'}</span>
              </button>
            </div>

            <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 font-mono text-xs text-slate-300 space-y-1.5 select-all leading-relaxed">
              <div className="text-amber-400 font-bold">🏢 CROCE ORO MASSA CARRARA ODV — Coordinate Bancarie e Postali</div>
              <div><strong>Codice Fiscale / Partita IVA:</strong> 92035360459 (RUNTS)</div>
              <div className="pt-1 text-slate-200"><strong>1) Conto BancoPosta:</strong> Banca POSTE ITALIANE • C/C 00001007035676 • IBAN: <span className="text-yellow-400 font-bold">IT40P0760113600001007035676</span></div>
              <div className="text-slate-200"><strong>2) Conto Bancario:</strong> Credit Agricole • IBAN: <span className="text-emerald-400 font-bold">IT79M0623024500000046980317</span></div>
              <div className="text-slate-400 pt-1 text-[11px]">Intestatario di entrambi i conti: CROCE ORO MASSA CARRARA ODV</div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 text-xs text-slate-400">
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Donazioni deducibili e detraibili (Art. 83 Codice Terzo Settore).</span>
              </div>
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <FileText className="w-4 h-4 text-blue-400 shrink-0" />
                <span>Stampate in automatico sulle Note di Debito e Ricevute Ufficiali.</span>
              </div>
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <Building2 className="w-4 h-4 text-purple-400 shrink-0" />
                <span>Condivise con tutte le 5 sezioni territoriali della Croce Oro.</span>
              </div>
            </div>
          </div>

          <GestioneMetodiPagamentoCustomPanel
            operatoreCorrente={operatoreCorrente}
            isAdmin={isAdmin}
            onNotificaRadio={onNotificaRadio}
            onAvviso={mostraAvviso}
            intestatarioDefault="CROCE ORO MASSA CARRARA ODV"
            fonteSezione="Sedi Associative — Coordinate Bancarie & Postali"
          />
        </div>
      )}

      {/* ===================================================================== */}
      {/* 6. SOTTO-TAB: GESTIONE TIPOLOGIE SEDE                                 */}
      {/* ===================================================================== */}
      {sottoTab === 'tipologieSede' && (
        <div className="space-y-4">
          <div className="bg-gradient-to-r from-slate-900 via-amber-950/35 to-slate-900 border border-amber-500/40 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-300 flex items-center justify-center shrink-0">
                <Tags className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wide">
                  Catalogo Tipologie Sede ({tipologieSedeUnificate.length})
                </h3>
                <p className="text-xs text-slate-300 leading-snug mt-0.5">
                  Crea, modifica o elimina le tipologie selezionabili nel menu <strong>Tipologia Sede</strong> durante la creazione o modifica delle sedi associative. Le rinomine si propagano automaticamente alle sedi già associate.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap w-full md:w-auto justify-end">
              <button
                type="button"
                onClick={handleRipristinaTipologieSedeDefault}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                title="Ripristina eventuali tipologie sede predefinite rimosse"
              >
                <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                <span>Ripristina Predefinite</span>
              </button>
              <button
                type="button"
                onClick={apriNuovaTipologiaSede}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black text-xs uppercase flex items-center gap-1.5 shadow-lg active:scale-95 transition-all cursor-pointer border border-amber-400/50"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Nuova Tipologia Sede</span>
              </button>
            </div>
          </div>

          {/* Barra Ricerca Tipologie */}
          <div className="bg-slate-900 p-3.5 rounded-2xl border border-slate-800">
            <div className="relative max-w-md">
              <Search className="w-4 h-4 absolute left-3.5 top-2.5 text-slate-400" />
              <input
                type="text"
                value={ricercaTipologiaSede}
                onChange={(e) => setRicercaTipologiaSede(e.target.value)}
                placeholder="Cerca tipologia sede per nome o descrizione..."
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* Griglia Tipologie Sede */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {tipologieSedeUnificate
              .filter((t) => {
                const q = ricercaTipologiaSede.trim().toLowerCase();
                if (!q) return true;
                return (
                  t.nome.toLowerCase().includes(q) ||
                  (t.descrizione && t.descrizione.toLowerCase().includes(q))
                );
              })
              .map((t) => {
                const sediCollegate = sedi.filter(
                  (s) => String(s.tipologia || '').trim().toLowerCase() === t.nome.trim().toLowerCase()
                );
                return (
                  <div
                    key={t.id}
                    className="bg-slate-950 border border-slate-800 hover:border-amber-500/50 rounded-2xl p-4 shadow-xl flex flex-col justify-between gap-3 transition-all"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-xl shrink-0">
                            {t.icona || '🏢'}
                          </div>
                          <div className="min-w-0">
                            <h4 className="font-black text-white text-sm leading-tight break-words">
                              {t.nome}
                            </h4>
                            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                              {t.predefinita && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[9.5px] font-bold uppercase border border-slate-700">
                                  Predefinita
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setFiltroTipo(t.nome);
                                  setSottoTab('elenco');
                                }}
                                className="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[10px] font-bold cursor-pointer transition-colors"
                                title="Visualizza le sedi di questa tipologia nell'Elenco Sedi"
                              >
                                {sediCollegate.length} {sediCollegate.length === 1 ? 'sede associata' : 'sedi associate'}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>

                      {t.descrizione ? (
                        <p className="text-xs text-slate-400 leading-relaxed">
                          {t.descrizione}
                        </p>
                      ) : (
                        <p className="text-[11px] text-slate-500 italic">
                          Nessuna descrizione aggiuntiva.
                        </p>
                      )}

                      {sediCollegate.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {sediCollegate.slice(0, 4).map((sc) => (
                            <span
                              key={sc.id}
                              className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-[10px] text-slate-300 font-semibold truncate max-w-[200px]"
                            >
                              {sc.nome}
                            </span>
                          ))}
                          {sediCollegate.length > 4 && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-900 text-[10px] text-slate-400 font-mono">
                              +{sediCollegate.length - 4}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800/80">
                      <button
                        type="button"
                        onClick={() => apriModificaTipologiaSede(t)}
                        className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 hover:text-amber-200 border border-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>Modifica</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => richiediEliminazioneTipologiaSede(t)}
                        className="px-3 py-1.5 rounded-xl bg-red-950/60 hover:bg-red-900/70 text-red-300 hover:text-white border border-red-500/40 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Elimina</span>
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* MODALE NUOVA / MODIFICA TIPOLOGIA SEDE */}
      {modaleTipologiaSedeAperta &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[140] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget) setModaleTipologiaSedeAperta(false);
            }}
          >
            <div className="bg-slate-900 border-2 border-amber-500/50 rounded-3xl max-w-lg w-full p-5 shadow-2xl text-slate-200 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Tags className="w-5 h-5 text-amber-400" />
                  <h3 className="text-base font-black text-white uppercase">
                    {tipologiaSedeInModifica ? 'Modifica Tipologia Sede' : 'Nuova Tipologia Sede'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setModaleTipologiaSedeAperta(false)}
                  className="p-1.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSalvaTipologiaSede} className="space-y-3.5 text-xs">
                {erroreFormTipoSede && (
                  <div className="p-2.5 rounded-xl bg-red-950/70 border border-red-500/50 text-red-200 text-xs font-bold">
                    {erroreFormTipoSede}
                  </div>
                )}

                <div>
                  <label className="block text-slate-400 font-bold mb-1">Denominazione Tipologia Sede *</label>
                  <input
                    type="text"
                    required
                    value={formTipoSedeNome}
                    onChange={(e) => {
                      setFormTipoSedeNome(e.target.value);
                      setErroreFormTipoSede(null);
                    }}
                    placeholder="Es. Presidio Stagionale Estivo / Sede Distaccata"
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 font-bold mb-1">Descrizione (Opzionale)</label>
                  <textarea
                    rows={2}
                    value={formTipoSedeDescrizione}
                    onChange={(e) => setFormTipoSedeDescrizione(e.target.value)}
                    placeholder="Breve descrizione dell'utilizzo di questa tipologia di sede..."
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 font-bold mb-1.5">Icona Identificativa</label>
                  <div className="grid grid-cols-6 gap-1.5">
                    {ICONE_TIPOLOGIA_SEDE.map((ic) => (
                      <button
                        key={ic}
                        type="button"
                        onClick={() => setFormTipoSedeIcona(ic)}
                        className={`p-2 rounded-xl text-lg flex items-center justify-center border transition-all cursor-pointer ${
                          formTipoSedeIcona === ic
                            ? 'bg-amber-500/25 border-amber-400 scale-105 shadow'
                            : 'bg-slate-950 border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        {ic}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setModaleTipologiaSedeAperta(false)}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black text-xs uppercase flex items-center gap-1.5 shadow-lg cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>{tipologiaSedeInModifica ? 'Salva Modifiche' : 'Crea Tipologia'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* MODALE CONFERMA ELIMINAZIONE TIPOLOGIA SEDE */}
      {tipologiaSedeDaEliminare &&
        typeof document !== 'undefined' &&
        createPortal(
          (() => {
            const sediCollegate = sedi.filter(
              (s) =>
                String(s.tipologia || '').trim().toLowerCase() ===
                tipologiaSedeDaEliminare.nome.trim().toLowerCase()
            );
            const alternative = tipologieSedeUnificate.filter((t) => t.id !== tipologiaSedeDaEliminare.id);
            return (
              <div
                className="fixed inset-0 z-[140] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm"
                onClick={(e) => {
                  if (e.target === e.currentTarget) setTipologiaSedeDaEliminare(null);
                }}
              >
                <div className="bg-slate-900 border-2 border-red-500/50 rounded-3xl max-w-md w-full p-5 shadow-2xl text-slate-200 space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-red-500/20 border border-red-500/40 text-red-400 flex items-center justify-center shrink-0">
                      <AlertTriangle className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-sm font-black text-white uppercase">
                        Elimina Tipologia Sede
                      </h3>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        Vuoi eliminare la tipologia{' '}
                        <strong className="text-white">&quot;{tipologiaSedeDaEliminare.nome}&quot;</strong>?
                      </p>
                    </div>
                  </div>

                  {sediCollegate.length > 0 && (
                    <div className="p-3 rounded-2xl bg-amber-950/40 border border-amber-500/40 space-y-2 text-xs">
                      <p className="text-amber-200 font-bold">
                        Attenzione: {sediCollegate.length} {sediCollegate.length === 1 ? 'sede utilizza' : 'sedi utilizzano'} attualmente questa tipologia. Seleziona la tipologia sostitutiva da assegnare:
                      </p>
                      <select
                        value={tipologiaSedeSostitutiva}
                        onChange={(e) => setTipologiaSedeSostitutiva(e.target.value)}
                        className="w-full p-2 rounded-xl bg-slate-950 border border-amber-500/50 text-white font-semibold"
                      >
                        {alternative.map((alt) => (
                          <option key={alt.id} value={alt.nome}>
                            {alt.icona ? `${alt.icona} ` : ''}{alt.nome}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => setTipologiaSedeDaEliminare(null)}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs cursor-pointer"
                    >
                      Annulla
                    </button>
                    <button
                      type="button"
                      onClick={confermaEliminazioneTipologiaSede}
                      className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black text-xs uppercase cursor-pointer"
                    >
                      Elimina Tipologia
                    </button>
                  </div>
                </div>
              </div>
            );
          })(),
          document.body
        )}

      {modaleSedeAperta &&
        typeof document !== 'undefined' &&
        createPortal(
        <div
          className="fixed inset-0 z-[130] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModaleSedeAperta(false);
          }}
        >
          <div className="bg-slate-900 border-2 border-rose-500/50 rounded-3xl max-w-3xl w-full p-5 shadow-2xl text-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-rose-400" />
                <h3 className="text-base font-black text-white uppercase">
                  {sedeInModifica ? `Modifica Scheda Sede: ${sedeInModifica.nome}` : 'Nuova Sede Associativa'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModaleSedeAperta(false)}
                className="p-1.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSalvaSede} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Codice Identificativo Sede</label>
                  <input
                    type="text"
                    required
                    value={formCodice}
                    onChange={(e) => setFormCodice(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-rose-400 font-mono font-bold"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-slate-400 font-bold">Tipologia Sede</label>
                    {canShowSubtab('tipologieSede') && (
                      <button
                        type="button"
                        onClick={() => {
                          setModaleSedeAperta(false);
                          setSottoTab('tipologieSede');
                        }}
                        className="text-[10px] font-bold text-amber-400 hover:text-amber-300 underline cursor-pointer"
                      >
                        Gestisci Tipologie
                      </button>
                    )}
                  </div>
                  <select
                    value={formTipo}
                    onChange={(e) => setFormTipo(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  >
                    {tipologieSedeUnificate.map((t) => (
                      <option key={t.id} value={t.nome}>
                        {t.nome}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-bold mb-1">Denominazione Ufficiale</label>
                <input
                  type="text"
                  required
                  value={formNome}
                  onChange={(e) => setFormNome(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                  placeholder="es. Sede Operativa Massa (Le Jare)"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-slate-400 font-bold mb-1">Indirizzo Completo</label>
                  <input
                    type="text"
                    required
                    value={formIndirizzo}
                    onChange={(e) => setFormIndirizzo(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Comune</label>
                  <input
                    type="text"
                    required
                    value={formComune}
                    onChange={(e) => setFormComune(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Telefono Fisso</label>
                  <input
                    type="text"
                    value={formTel}
                    onChange={(e) => setFormTel(e.target.value)}
                    placeholder="es. 0585 625410"
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Cellulare Emergenze H24</label>
                  <input
                    type="text"
                    value={formCell}
                    onChange={(e) => setFormCell(e.target.value)}
                    placeholder="es. 333 4455667"
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Responsabile di Sede</label>
                  <input
                    type="text"
                    value={formResponsabile}
                    onChange={(e) => setFormResponsabile(e.target.value)}
                    placeholder="es. Coordinatore Operativo / Referente Sezione"
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1 flex items-center justify-between">
                    <span>Assegna Mezzi alla Sede (Menù a Tendina)</span>
                    <span className="text-[10px] text-teal-400 font-mono">
                      {formMezziList.length} {formMezziList.length === 1 ? 'mezzo assegnato' : 'mezzi assegnati'}
                    </span>
                  </label>

                  {/* Menù a tendina: solo mezzi caricati in MEZZI non assegnati ad altre sezioni */}
                  {(() => {
                    const mezziDisponibili = mezzi.filter((m) => {
                      if (formMezziList.includes(m.sigla)) return false;
                      const sedeTargetNome = formNome.trim();
                      const sedeAttualeDelMezzo = (m.sedeStazionamento || '').trim();
                      const nonAssegnato = !sedeAttualeDelMezzo || sedeAttualeDelMezzo === 'Non Assegnata';
                      const appartieneGiaAQuestaSede = (sedeInModifica && sedeAttualeDelMezzo.toLowerCase() === sedeInModifica.nome.toLowerCase()) ||
                        (sedeTargetNome && sedeAttualeDelMezzo.toLowerCase() === sedeTargetNome.toLowerCase());
                      return nonAssegnato || appartieneGiaAQuestaSede;
                    });

                    return (
                      <div className="space-y-2">
                        <select
                          value=""
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val && !formMezziList.includes(val)) {
                              setFormMezziList([...formMezziList, val]);
                            }
                          }}
                          className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-rose-300 font-bold text-xs focus:border-rose-500 focus:outline-none cursor-pointer"
                        >
                          <option value="">
                            {mezziDisponibili.length > 0
                              ? `➕ Seleziona un mezzo non assegnato (${mezziDisponibili.length} disponibili)...`
                              : '⚠️ Nessun altro mezzo disponibile (tutti assegnati ad altre sezioni)'}
                          </option>
                          {mezziDisponibili.map((m) => (
                            <option key={m.id} value={m.sigla}>
                              🚑 {m.sigla} — {m.modello} ({m.tipo} • {m.flotta === 'vet' ? 'Emergenza/Vet' : 'Prot. Civile'})
                            </option>
                          ))}
                        </select>

                        {/* Elenco Mezzi Assegnati alla Sezione */}
                        {formMezziList.length === 0 ? (
                          <div className="text-[11px] text-slate-500 italic p-2 rounded-xl bg-slate-950/60 border border-slate-800">
                            Nessun mezzo associativo assegnato a questa sezione territoriale. Scegline uno dal menù a tendina.
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {formMezziList.map((sigla) => {
                              const mezzoDati = mezzi.find((m) => m.sigla === sigla);
                              return (
                                <span
                                  key={sigla}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-200 text-xs font-mono font-bold shadow-sm"
                                >
                                  <span>{sigla}</span>
                                  {mezzoDati && (
                                    <span className="text-[10px] text-rose-300/80 font-sans font-normal truncate max-w-[130px]">
                                      {mezzoDati.modello}
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setFormMezziList(formMezziList.filter((s) => s !== sigla))}
                                    className="w-4 h-4 rounded-full bg-rose-900/80 hover:bg-red-600 text-white flex items-center justify-center text-[10px] cursor-pointer ml-0.5"
                                    title="Rimuovi questo mezzo da questa sezione"
                                  >
                                    ×
                                  </button>
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Dotazioni Locali (separate da virgola)</label>
                  <input
                    type="text"
                    value={formDotazioni}
                    onChange={(e) => setFormDotazioni(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-slate-200"
                    placeholder="Centrale Radio, DAE, Locale Riposo Equipaggi"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Orari di Operatività</label>
                  <input
                    type="text"
                    value={formOrari}
                    onChange={(e) => setFormOrari(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-slate-200"
                    placeholder="Operativo H24 365 Giorni all'Anno"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-bold mb-1">Note Aggiuntive / Presidio</label>
                <input
                  type="text"
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-slate-300"
                  placeholder="Eventuali note logistiche o istruzioni operative"
                />
              </div>

              {/* LOGO DELLA SEZIONE PER ATTESTATI PDF */}
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-indigo-500/40 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                  <span className="font-bold text-xs text-indigo-300 uppercase flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4" />
                    <span>Logo della Sezione (per Attestati PDF)</span>
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Opzionale • PNG / JPG / WEBP
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-16 h-16 rounded-xl border border-slate-700 bg-white/95 flex items-center justify-center shrink-0 overflow-hidden p-1">
                      {formLogoBase64 ? (
                        <img
                          src={formLogoBase64}
                          alt="Anteprima logo sezione"
                          className="max-w-full max-h-full object-contain"
                        />
                      ) : (
                        <ImageIcon className="w-6 h-6 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      {formLogoBase64 ? (
                        <>
                          <div className="text-xs font-bold text-emerald-300 truncate max-w-[240px]">
                            {formLogoNome || 'Logo caricato'}{' '}
                            <span className="font-normal text-slate-400">
                              ({Math.max(1, Math.round((formLogoBase64.length * 0.75) / 1024))} KB)
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Verrà mostrato automaticamente sugli attestati dei corsi con maggioranza di lezioni in questa sezione.
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="text-xs font-bold text-slate-200">
                            Nessun logo caricato per questa sezione
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Carica il logo (ottimizzato automaticamente per i PDF) per farlo comparire sugli attestati quando questa sede ospita la maggior parte delle lezioni.
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      ref={logoFileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                      onChange={handleUploadLogoSezione}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => logoFileInputRef.current?.click()}
                      className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{formLogoBase64 ? 'Sostituisci' : 'Carica Logo'}</span>
                    </button>
                    {formLogoBase64 && (
                      <button
                        type="button"
                        onClick={() => {
                          setFormLogoBase64('');
                          setFormLogoNome('');
                          setFormLogoErrore(null);
                        }}
                        className="px-2.5 py-2 rounded-xl bg-red-950/70 hover:bg-red-900 text-red-300 border border-red-800/60 font-bold text-xs flex items-center gap-1 cursor-pointer"
                        title="Rimuovi logo sezione"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Rimuovi</span>
                      </button>
                    )}
                  </div>
                </div>

                {formLogoErrore && (
                  <div className="text-[11px] font-bold text-red-300 bg-red-950/60 border border-red-700/60 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{formLogoErrore}</span>
                  </div>
                )}
              </div>

              {/* COORDINATE BANCARIE E POSTALI DELLA SEDE / ASSOCIAZIONE */}
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-emerald-500/40 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="font-bold text-xs text-emerald-400 uppercase flex items-center gap-1.5">
                    <Landmark className="w-4 h-4" />
                    <span>Coordinate Bancarie & Postali dell'Associazione (2 Conti)</span>
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono">Tesoreria Ufficiale</span>
                </div>

                <div>
                  <label className="block text-slate-400 font-bold mb-1 text-[11px]">Intestatario Ufficiale Conti Correnti</label>
                  <input
                    type="text"
                    required
                    value={formIntestatarioConti}
                    onChange={(e) => setFormIntestatarioConti(e.target.value.toUpperCase())}
                    className="w-full p-2 rounded-xl bg-slate-900 border border-slate-700 text-white font-bold text-xs uppercase"
                    placeholder="CROCE ORO MASSA CARRARA ODV"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {/* Poste Italiane */}
                  <div className="p-3 rounded-xl bg-slate-900/90 border border-yellow-500/30 space-y-2">
                    <span className="block font-bold text-[11px] text-yellow-400">🟡 Conto Postale (Poste Italiane)</span>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-0.5">Banca d'Appoggio</label>
                      <input
                        type="text"
                        value={formBancaPoste}
                        onChange={(e) => setFormBancaPoste(e.target.value)}
                        className="w-full p-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-[11px] font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-0.5">Codice IBAN Postale</label>
                      <input
                        type="text"
                        value={formIbanPoste}
                        onChange={(e) => setFormIbanPoste(e.target.value.toUpperCase().replace(/\s/g, ''))}
                        className="w-full p-1.5 rounded-lg bg-slate-950 border border-slate-700 text-yellow-300 font-mono text-[11px] font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-0.5">Numero C/C Postale</label>
                      <input
                        type="text"
                        value={formCcPostale}
                        onChange={(e) => setFormCcPostale(e.target.value.replace(/\s/g, ''))}
                        className="w-full p-1.5 rounded-lg bg-slate-950 border border-slate-700 text-yellow-300 font-mono text-[11px] font-bold"
                      />
                    </div>
                  </div>

                  {/* Credit Agricole */}
                  <div className="p-3 rounded-xl bg-slate-900/90 border border-emerald-500/30 space-y-2">
                    <span className="block font-bold text-[11px] text-emerald-400">🟢 Conto Bancario (Credit Agricole)</span>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-0.5">Banca d'Appoggio</label>
                      <input
                        type="text"
                        value={formBancaAppoggio}
                        onChange={(e) => setFormBancaAppoggio(e.target.value)}
                        className="w-full p-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-[11px] font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-0.5">Codice IBAN Bancario</label>
                      <input
                        type="text"
                        value={formIbanBanca}
                        onChange={(e) => setFormIbanBanca(e.target.value.toUpperCase().replace(/\s/g, ''))}
                        className="w-full p-1.5 rounded-lg bg-slate-950 border border-slate-700 text-emerald-300 font-mono text-[11px] font-bold"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* WI-FI ASSOCIATIVO & GENERATORE FILE RASPBERRY PI PER QUESTA SEZIONE (Admin / Presidente / Segretario) */}
              {canManageWifiRaspberry && (
                <div className="p-3.5 rounded-2xl bg-slate-950 border border-sky-500/45 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                    <span className="font-bold text-xs text-sky-400 uppercase flex items-center gap-1.5">
                      <Wifi className="w-4 h-4 shrink-0" />
                      <span>Wi-Fi Associativo &amp; File Connessione Raspberry Pi</span>
                    </span>
                    <span className="text-[10px] text-amber-300 font-bold uppercase">
                      Admin • Presidente • Segretario
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-400 leading-snug">
                    Inserisci nome della rete Wi-Fi associativa (SSID) e password di questa sezione per generare il file di configurazione automatica del Raspberry Pi. Le credenziali restano riservate e non compaiono sui link pubblici.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-300 font-bold mb-1 text-[11px]">
                        Nome Rete Wi-Fi (SSID)
                      </label>
                      <input
                        type="text"
                        value={formWifiSsid}
                        onChange={(e) => setFormWifiSsid(e.target.value)}
                        className="w-full p-2 rounded-xl bg-slate-900 border border-slate-700 text-white font-bold text-xs focus:outline-none focus:border-sky-400"
                        placeholder="Es. CroceOro_Sezione_WiFi"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 font-bold mb-1 text-[11px]">
                        Password Rete Wi-Fi
                      </label>
                      <div className="relative">
                        <input
                          type={mostraFormWifiPass ? 'text' : 'password'}
                          disabled={formWifiSicurezza === 'NONE'}
                          value={formWifiSicurezza === 'NONE' ? '' : formWifiPassword}
                          onChange={(e) => setFormWifiPassword(e.target.value)}
                          className="w-full pl-2.5 pr-9 p-2 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono font-bold text-xs focus:outline-none focus:border-sky-400 disabled:opacity-50"
                          placeholder={formWifiSicurezza === 'NONE' ? 'Rete aperta' : 'Password Wi-Fi della sezione'}
                        />
                        {formWifiSicurezza !== 'NONE' && (
                          <button
                            type="button"
                            onClick={() => setMostraFormWifiPass((v) => !v)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
                            title={mostraFormWifiPass ? 'Nascondi password' : 'Mostra password'}
                          >
                            {mostraFormWifiPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-400 font-bold mb-1 text-[10.5px]">Sicurezza Wi-Fi</label>
                      <select
                        value={formWifiSicurezza}
                        onChange={(e) => setFormWifiSicurezza(e.target.value as 'WPA-PSK' | 'SAE' | 'NONE')}
                        className="w-full p-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <option value="WPA-PSK">WPA / WPA2-PSK (Consigliato)</option>
                        <option value="SAE">WPA3-Personal (SAE)</option>
                        <option value="NONE">Rete Aperta (Senza Password)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-400 font-bold mb-1 text-[10.5px]">Paese Wi-Fi (es. IT)</label>
                      <input
                        type="text"
                        maxLength={2}
                        value={formWifiCountry}
                        onChange={(e) => setFormWifiCountry(e.target.value.toUpperCase())}
                        className="w-full p-2 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono text-xs font-bold uppercase"
                        placeholder="IT"
                      />
                    </div>
                  </div>

                  {/* LETTORE NFC & CODICE RICONOSCIMENTO RASPBERRY SEDE */}
                  <div className="p-3 rounded-xl bg-emerald-950/25 border border-emerald-500/40 space-y-2.5">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-[11px] font-black uppercase text-emerald-300 flex items-center gap-1.5">
                        <Nfc className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>Lettore NFC Collegato al Raspberry di questa Sede</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={formRaspberryNfcAttivo}
                        onChange={(e) => setFormRaspberryNfcAttivo(e.target.checked)}
                        className="accent-emerald-400 w-4 h-4 shrink-0"
                      />
                    </label>
                    <p className="text-[10.5px] text-slate-300 leading-snug">
                      Il codice univoco qui sotto viene inserito automaticamente nei file di configurazione del Raspberry della sede: il sistema riconosce in automatico questo computer e accetta le timbrature NFC come valide e geolocalizzate nella sede.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-slate-300 font-bold mb-1 text-[10.5px]">
                          Codice Univoco Raspberry Sede
                        </label>
                        <div className="flex items-center gap-1.5">
                          <div className="flex-1 min-w-0 px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-emerald-300 font-mono font-bold text-xs truncate">
                            {mostraFormRpiCode
                              ? formRaspberryCodiceSede || 'Auto-generato al salvataggio'
                              : maskCodiceRaspberry(formRaspberryCodiceSede)}
                          </div>
                          <button
                            type="button"
                            onClick={() => setMostraFormRpiCode((v) => !v)}
                            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                            title={mostraFormRpiCode ? 'Nascondi codice' : 'Mostra codice'}
                          >
                            {mostraFormRpiCode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setFormRaspberryCodiceSede(
                                generaCodiceRaspberrySede(formCodice || sedeInModifica?.id || 'SEDE')
                              )
                            }
                            className="p-2 rounded-xl bg-slate-800 hover:bg-amber-600/30 text-amber-300 cursor-pointer"
                            title="Genera nuovo codice univoco Raspberry"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block text-slate-300 font-bold mb-1 text-[10.5px]">
                          Modalità Lettore NFC USB
                        </label>
                        <select
                          disabled={!formRaspberryNfcAttivo}
                          value={formRaspberryNfcModalita}
                          onChange={(e) =>
                            setFormRaspberryNfcModalita(
                              e.target.value as 'entrambi' | 'hid_usb' | 'pcsc_usb'
                            )
                          }
                          className="w-full p-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-bold disabled:opacity-50"
                        >
                          <option value="entrambi">Entrambi (USB HID + PC/SC ACR122U)</option>
                          <option value="hid_usb">Solo USB HID (Plug &amp; Play Chromium)</option>
                          <option value="pcsc_usb">Solo USB PC/SC (ACR122U / PN532)</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={!formWifiSsid.trim()}
                      onClick={() =>
                        scaricaFileWifiPerSede(
                          {
                            sedeId: sedeInModifica?.id,
                            sedeNome: formNome || sedeInModifica?.nome || 'Sezione',
                            ssid: formWifiSsid,
                            password: formWifiPassword,
                            sicurezza: formWifiSicurezza,
                            country: formWifiCountry,
                            raspberryCodiceSede: formRaspberryCodiceSede,
                            raspberryNfcAttivo: formRaspberryNfcAttivo,
                            raspberryNfcModalitaLettore: formRaspberryNfcModalita,
                          },
                          'wpa'
                        )
                      }
                      className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-[11px] font-black flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Genera wpa_supplicant.conf</span>
                    </button>
                    <button
                      type="button"
                      disabled={!formWifiSsid.trim()}
                      onClick={() =>
                        scaricaFileWifiPerSede(
                          {
                            sedeId: sedeInModifica?.id,
                            sedeNome: formNome || sedeInModifica?.nome || 'Sezione',
                            ssid: formWifiSsid,
                            password: formWifiPassword,
                            sicurezza: formWifiSicurezza,
                            country: formWifiCountry,
                            raspberryCodiceSede: formRaspberryCodiceSede,
                            raspberryNfcAttivo: formRaspberryNfcAttivo,
                            raspberryNfcModalitaLettore: formRaspberryNfcModalita,
                          },
                          'nmconnection'
                        )
                      }
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-[11px] font-black flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Genera .nmconnection</span>
                    </button>
                    <button
                      type="button"
                      disabled={!formWifiSsid.trim()}
                      onClick={() =>
                        scaricaFileWifiPerSede(
                          {
                            sedeId: sedeInModifica?.id,
                            sedeNome: formNome || sedeInModifica?.nome || 'Sezione',
                            ssid: formWifiSsid,
                            password: formWifiPassword,
                            sicurezza: formWifiSicurezza,
                            country: formWifiCountry,
                            raspberryCodiceSede: formRaspberryCodiceSede,
                            raspberryNfcAttivo: formRaspberryNfcAttivo,
                            raspberryNfcModalitaLettore: formRaspberryNfcModalita,
                          },
                          'script'
                        )
                      }
                      className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-[11px] font-black flex items-center gap-1.5 cursor-pointer"
                    >
                      <Terminal className="w-3.5 h-3.5" />
                      <span>Solo Wi-Fi + Codice Sede .sh</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        scaricaFileConfRaspberrySede({
                          id: sedeInModifica?.id,
                          codice: formCodice,
                          nome: formNome || sedeInModifica?.nome || 'Sezione',
                          raspberryCodiceSede: formRaspberryCodiceSede,
                          raspberryNfcAttivo: formRaspberryNfcAttivo,
                          raspberryNfcModalitaLettore: formRaspberryNfcModalita,
                        })
                      }
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black flex items-center gap-1.5 cursor-pointer"
                    >
                      <Nfc className="w-3.5 h-3.5" />
                      <span>Genera Config Sede .conf</span>
                    </button>
                  </div>

                  {sedeInModifica && (
                    <div className="pt-2 border-t border-sky-500/20 flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-black uppercase text-cyan-300">
                        Autoconfig Kiosk + NFC (.sh):
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setAutoconfigRaspberryTarget({
                            sede: {
                              ...sedeInModifica,
                              nome: formNome || sedeInModifica.nome,
                              raspberryCodiceSede: formRaspberryCodiceSede || sedeInModifica.raspberryCodiceSede,
                              raspberryNfcAttivo: formRaspberryNfcAttivo,
                              raspberryNfcModalitaLettore: formRaspberryNfcModalita,
                            },
                            mode: 'bacheca_sezione',
                            wifiOverride: {
                              ssid: formWifiSsid,
                              password: formWifiPassword,
                              sicurezza: formWifiSicurezza,
                              country: formWifiCountry,
                            },
                          })
                        }
                        className="px-2.5 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-black flex items-center gap-1.5 cursor-pointer"
                      >
                        <Megaphone className="w-3.5 h-3.5" />
                        <span>Script Bacheca Sezione .sh</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setAutoconfigRaspberryTarget({
                            sede: {
                              ...sedeInModifica,
                              nome: formNome || sedeInModifica.nome,
                              raspberryCodiceSede: formRaspberryCodiceSede || sedeInModifica.raspberryCodiceSede,
                              raspberryNfcAttivo: formRaspberryNfcAttivo,
                              raspberryNfcModalitaLettore: formRaspberryNfcModalita,
                            },
                            mode: 'tabellone_turni',
                            wifiOverride: {
                              ssid: formWifiSsid,
                              password: formWifiPassword,
                              sicurezza: formWifiSicurezza,
                              country: formWifiCountry,
                            },
                          })
                        }
                        className="px-2.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-black flex items-center gap-1.5 cursor-pointer"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>Script Tabellone Turni .sh</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setAutoconfigRaspberryTarget({
                            sede: {
                              ...sedeInModifica,
                              nome: formNome || sedeInModifica.nome,
                              raspberryCodiceSede: formRaspberryCodiceSede || sedeInModifica.raspberryCodiceSede,
                              raspberryNfcAttivo: formRaspberryNfcAttivo,
                              raspberryNfcModalitaLettore: formRaspberryNfcModalita,
                            },
                            mode: 'display_completo',
                            wifiOverride: {
                              ssid: formWifiSsid,
                              password: formWifiPassword,
                              sicurezza: formWifiSicurezza,
                              country: formWifiCountry,
                            },
                          })
                        }
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black flex items-center gap-1.5 cursor-pointer"
                      >
                        <Monitor className="w-3.5 h-3.5" />
                        <span>Script Display .sh</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* GEOLOCALIZZAZIONE SU MAPPA INTERATTIVA O COORDINATE MANUALI */}
              <GeolocalizzazioneMappaSede
                lat={formLat}
                lng={formLng}
                raggioMetri={formRaggioMetri}
                onChangeRaggioMetri={setFormRaggioMetri}
                indirizzo={formIndirizzo}
                comune={formComune}
                cap={formCap}
                nomeSede={formNome}
                onChange={({ lat, lng }) => {
                  setFormLat(lat);
                  setFormLng(lng);
                }}
              />

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModaleSedeAperta(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black uppercase flex items-center gap-1.5 shadow-lg active:scale-95"
                >
                  <Save className="w-4 h-4" />
                  <span>Salva Sede Associativa</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* MODALE GESTIONE MEZZI ASSEGNATI ALLA SEDE */}
      {modaleGestioneMezziSedeAperta &&
        sedePerGestioneMezzi &&
        typeof document !== 'undefined' &&
        createPortal(
        <div
          className="fixed inset-0 z-[130] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModaleGestioneMezziSedeAperta(false);
          }}
        >
          <div className="bg-slate-900 border-2 border-amber-500/60 rounded-3xl max-w-xl w-full p-5 shadow-2xl text-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Car className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-black text-white uppercase">
                  Gestione Mezzi: {sedePerGestioneMezzi.nome}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModaleGestioneMezziSedeAperta(false)}
                className="p-1.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800">
                <span className="text-slate-400 block mb-1 font-bold">Sezione Territoriale Selezionata:</span>
                <div className="text-sm font-black text-white">🏢 {sedePerGestioneMezzi.nome}</div>
                <div className="text-xs text-slate-400">{sedePerGestioneMezzi.indirizzoCompleto}, {sedePerGestioneMezzi.comune}</div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-slate-300 font-bold uppercase tracking-wide">
                    Seleziona i Mezzi da Assegnare a questa Sede:
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMezziSelezionatiSede(mezzi.map((m) => m.sigla))}
                      className="text-[11px] text-amber-400 hover:text-amber-300 font-bold underline cursor-pointer"
                    >
                      Seleziona Tutti
                    </button>
                    <span className="text-slate-600">•</span>
                    <button
                      type="button"
                      onClick={() => setMezziSelezionatiSede([])}
                      className="text-[11px] text-slate-400 hover:text-white underline cursor-pointer"
                    >
                      Deseleziona Tutti
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto p-1 bg-slate-950 rounded-2xl border border-slate-800">
                  {mezzi.map((m) => {
                    const isSelezionato = mezziSelezionatiSede.includes(m.sigla);
                    const isGiaInQuestaSede = m.sedeStazionamento === sedePerGestioneMezzi.nome;

                    return (
                      <div
                        key={m.id}
                        onClick={() => {
                          if (isSelezionato) {
                            setMezziSelezionatiSede(mezziSelezionatiSede.filter((s) => s !== m.sigla));
                          } else {
                            setMezziSelezionatiSede([...mezziSelezionatiSede, m.sigla]);
                          }
                        }}
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition-all ${
                          isSelezionato
                            ? 'bg-amber-950/50 border-amber-500 text-white shadow-md'
                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 overflow-hidden">
                          <input
                            type="checkbox"
                            checked={isSelezionato}
                            onChange={() => {}}
                            className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer pointer-events-none"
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
                            Attuale
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-300">
                  Mezzi assegnati alla sede:
                </span>
                <span className="font-mono font-black text-amber-400 text-sm">
                  {mezziSelezionatiSede.length} Mezzi
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModaleGestioneMezziSedeAperta(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
                >
                  Annulla
                </button>
                <button
                  type="button"
                  onClick={handleConfermaGestioneMezziSede}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black uppercase flex items-center gap-1.5 shadow-lg active:scale-95 transition-all cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Salva Assegnazione ({mezziSelezionatiSede.length} Mezzi)</span>
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {pdfWorkflowSedi && (
        <PdfAnteprimaWorkflowModal
          aperto={true}
          titoloDocumento={
            pdfWorkflowSedi === 'carta'
              ? 'Anteprima Carta Intestata Ufficiale'
              : 'Scheda Coordinate Bancarie & Postali'
          }
          sottotitolo={datiCarta.denominazione || 'Croce Oro Massa Carrara OdV'}
          nomeFile={
            pdfWorkflowSedi === 'carta'
              ? 'Anteprima_Carta_Intestata_Croce_Oro.pdf'
              : 'Coordinate_Bancarie_Croce_Oro_Massa_Carrara.pdf'
          }
          giaSalvatoInArchivio={pdfWorkflowSediSalvato}
          generaPdfBytes={() =>
            generaBytesDaJsPDF(
              pdfWorkflowSedi === 'carta'
                ? costruisciDocCartaIntestata(datiCarta)
                : costruisciDocSchedaBancaria()
            )
          }
          riepilogoContenuto={
            pdfWorkflowSedi === 'carta' ? (
              <div className="space-y-1.5 text-xs">
                <div>Ente: <strong>{datiCarta.denominazione}</strong></div>
                <div>Sede Legale: <strong>{datiCarta.sedeLegale}</strong></div>
                <div>Codice Fiscale: <strong className="font-mono">{datiCarta.codiceFiscale}</strong></div>
                <div>Email / PEC: <strong className="font-mono">{datiCarta.email} • {datiCarta.pec}</strong></div>
              </div>
            ) : (
              <div className="space-y-1.5 text-xs">
                <div>Intestatario: <strong>{datiCarta.intestatarioConti || datiCarta.denominazione}</strong></div>
                <div>IBAN Banca ({datiCarta.bancaAppoggio || 'Credit Agricole'}): <strong className="font-mono">{datiCarta.ibanBanca}</strong></div>
                <div>IBAN Poste ({datiCarta.bancaPoste || 'POSTE ITALIANE'}): <strong className="font-mono">{datiCarta.ibanPoste}</strong></div>
                <div>C/C Postale: <strong className="font-mono">{datiCarta.ccPostale}</strong></div>
              </div>
            )
          }
          testoSalvaInArchivio="Salva Impostazioni in Archivio"
          onSalvaInArchivio={() => {
            if (syncCartaTimerRef.current) clearTimeout(syncCartaTimerRef.current);
            const salvati = salvaDatiCartaIntestata(datiCarta);
            realtime.syncCartaIntestata(salvati);
            setPdfWorkflowSediSalvato(true);
            mostraAvviso('Impostazioni carta intestata e coordinate salvate e sincronizzate in archivio!');
          }}
          onTornaAllaModifica={() => setPdfWorkflowSedi(null)}
          onChiudi={() => setPdfWorkflowSedi(null)}
          onFeedback={(msg) => mostraAvviso(msg)}
        />
      )}

      <ModalAutoconfigRaspberrySezione
        isOpen={Boolean(autoconfigRaspberryTarget)}
        onClose={() => setAutoconfigRaspberryTarget(null)}
        sede={autoconfigRaspberryTarget?.sede || null}
        initialMode={autoconfigRaspberryTarget?.mode || 'bacheca_sezione'}
        initialWifiOverride={autoconfigRaspberryTarget?.wifiOverride}
        onNotifica={(msg) => mostraAvviso(msg)}
      />
    </div>
  );
};
