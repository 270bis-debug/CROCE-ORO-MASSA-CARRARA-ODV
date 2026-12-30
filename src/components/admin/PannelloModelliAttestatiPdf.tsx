import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Upload,
  Trash2,
  Save,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Download,
  Hash,
  Sliders,
  Eye,
  Loader2,
  Plus,
  Minus,
  MapPin,
  Sparkles,
  RefreshCw,
  FileCheck2,
  Image as ImageIcon,
  Pencil,
  Check,
  X
} from 'lucide-react';
import { PdfCanvasViewer } from '../common/PdfCanvasViewer';
import {
  AssetGalleriaAttestati,
  CampoPersonalizzatoAttestato,
  CorsoFormazione,
  ModelloAttestatoCategoria,
  PosizioneCampoPdfPrestampato,
  PosizioneLogoPdfPrestampato,
  SedeAssociativaCompleta,
  SorgenteCampoAttestato,
  TipologiaCorso
} from '../../types/adminTypes';
import {
  TIPOLOGIE_ATTESTATI_DEFAULT,
  EVENTO_MODELLI_ATTESTATI_UPDATED,
  OPZIONI_SORGENTE_CAMPO_ATTESTATO,
  PRESET_CAMPI_ATTESTATO,
  PresetCampoAttestatoKey,
  creaCampoPersonalizzatoDaPreset,
  getModelliAttestatiCategoria,
  creaModelloDefaultPerTipologia,
  getPosizioniDefaultPdf,
  getPosizioneLogoDefaultPdf,
  salvaModelliAttestatiCategoria,
  uploadPdfPrestampatoPerCategoria,
  rimuoviPdfPrestampatoPerCategoria,
  caricaPdfPrestampatoBytes,
  formattaMatricolaDaModello,
  trovaMassimoProgressivoNeiCorsi,
  getProssimoNumeroEffettivoCategoria
} from '../../utils/modelliAttestatiStore';
import {
  compilaPdfPrestampatoCategoria,
  eseguiDownloadSicuroPDF,
  formattaDataCampoAttestato
} from '../../utils/pdfAttestatoCorso';
import {
  EVENTO_GALLERIA_ATTESTATI_UPDATED,
  getGalleriaLoghiAttestati,
  idrataGalleriaLoghiAttestati,
  salvaGalleriaLoghiAttestati,
  salvaAssetGalleriaSuServer,
  eliminaAssetGalleriaSuServer,
  unisciListeGalleria,
  comprimiImmaginePerAttestato,
  formattaPesoKb,
  getAssetGalleriaById
} from '../../utils/galleriaAttestatiStore';
import { archiviaPrestampatoSeNuovo } from '../../utils/prestampatiAttestatiStore';
import { formatISODateItaly } from '../../utils/italianTime';
import { realtime } from '../../services/realtime';

interface PannelloModelliAttestatiPdfProps {
  corsi: CorsoFormazione[];
  sedi?: SedeAssociativaCompleta[];
  operatoreCorrente?: string;
  onNotificaRadio?: (testo: string, tipo?: 'centrale' | 'mezzo' | 'sistema' | 'allarme') => void;
  onAvviso?: (messaggio: string) => void;
}

type CampoStandard = 'campoNomeCognome' | 'campoDataLuogo' | 'campoMatricola';
type CampoSelezionato = CampoStandard | '__logo_sezione__' | string;

const isCampoStandard = (campo: CampoSelezionato): campo is CampoStandard =>
  campo === 'campoNomeCognome' || campo === 'campoDataLuogo' || campo === 'campoMatricola';

const COLORI_PRESET = [
  { label: 'Nero', hex: '#000000' },
  { label: 'Blu Istituzionale', hex: '#1d1a60' },
  { label: 'Oro Scuro', hex: '#78350f' },
  { label: 'Grigio Antracite', hex: '#334155' }
];

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const PannelloModelliAttestatiPdf: React.FC<PannelloModelliAttestatiPdfProps> = ({
  corsi,
  sedi = [],
  operatoreCorrente = 'Operatore Formazione',
  onNotificaRadio,
  onAvviso
}) => {
  const [mappaModelli, setMappaModelli] = useState<Record<string, ModelloAttestatoCategoria>>(() =>
    getModelliAttestatiCategoria()
  );

  const [testSedeId, setTestSedeId] = useState<string>(() => {
    const conLogo = (sedi || []).find((s) => Boolean(s.logoSezioneBase64));
    return conLogo?.id || sedi?.[0]?.id || '';
  });

  useEffect(() => {
    if (!testSedeId && sedi.length > 0) {
      const conLogo = sedi.find((s) => Boolean(s.logoSezioneBase64));
      setTestSedeId(conLogo?.id || sedi[0].id);
    }
  }, [sedi, testSedeId]);

  const sedeAnteprimaSelezionata = useMemo(
    () => (sedi || []).find((s) => s.id === testSedeId) || (sedi || []).find((s) => Boolean(s.logoSezioneBase64)) || null,
    [sedi, testSedeId]
  );

  const logoPlaceholderAnteprima = useMemo(() => {
    if (typeof document === 'undefined') return '';
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 260;
      canvas.height = 140;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';
      ctx.fillStyle = '#eef2ff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#6366f1';
      ctx.lineWidth = 5;
      ctx.setLineDash([12, 8]);
      ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
      ctx.setLineDash([]);
      ctx.fillStyle = '#312e81';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('LOGO', canvas.width / 2, 62);
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('SEZIONE', canvas.width / 2, 92);
      return canvas.toDataURL('image/png');
    } catch {
      return '';
    }
  }, []);

  // Tutte le tipologie standard + eventuali tipologie personalizzate presenti nei corsi
  const categorieDisponibili = useMemo<TipologiaCorso[]>(() => {
    const set = new Set<TipologiaCorso>(TIPOLOGIE_ATTESTATI_DEFAULT);
    (corsi || []).forEach((c) => {
      if (c.tipologia) set.add(c.tipologia);
    });
    return Array.from(set);
  }, [corsi]);

  const [categoriaSelezionata, setCategoriaSelezionata] = useState<TipologiaCorso>(
    categorieDisponibili[0] || 'Seminario PSV'
  );

  const [draft, setDraft] = useState<ModelloAttestatoCategoria>(() => {
    const initial = getModelliAttestatiCategoria();
    return initial[categorieDisponibili[0] || 'Seminario PSV'] || creaModelloDefaultPerTipologia('Seminario PSV');
  });

  const [dirty, setDirty] = useState(false);
  const [campoAttivo, setCampoAttivo] = useState<CampoSelezionato>('campoNomeCognome');
  const [caricamentoPdf, setCaricamentoPdf] = useState(false);
  const [erroreLocale, setErroreLocale] = useState<string | null>(null);
  const [confermaRimozione, setConfermaRimozione] = useState(false);

  // Dati fittizi per anteprima live PDF
  const [testNome, setTestNome] = useState('MARIO ROSSI');
  const [testLuogo, setTestLuogo] = useState('');
  const [testData, setTestData] = useState(() => formatISODateItaly());

  // Bytes del PDF originale caricato per la categoria corrente
  const [pdfBytesOriginali, setPdfBytesOriginali] = useState<Uint8Array | null>(null);
  const [loadingBytes, setLoadingBytes] = useState(false);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewBytes, setPreviewBytes] = useState<Uint8Array | null>(null);
  const [compilingPreview, setCompilingPreview] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const galleriaFileInputRef = useRef<HTMLInputElement | null>(null);
  const campoImgFileInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  // Galleria riutilizzabile Loghi & Foto per i modelli attestato PDF
  const [galleria, setGalleria] = useState<AssetGalleriaAttestati[]>(() => getGalleriaLoghiAttestati());
  const [uploadingGalleria, setUploadingGalleria] = useState(false);
  const [galleriaErrore, setGalleriaErrore] = useState<string | null>(null);
  const [renameAssetId, setRenameAssetId] = useState<string | null>(null);
  const [renameAssetVal, setRenameAssetVal] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [previewAsset, setPreviewAsset] = useState<AssetGalleriaAttestati | null>(null);

  const galleriaTotaleBytes = useMemo(
    () => galleria.reduce((acc, item) => acc + (Number(item.sizeBytes) || 0), 0),
    [galleria]
  );

  // Ascolta aggiornamenti remoti o emissioni attestati da altri tab/operatori
  useEffect(() => {
    const onUpdated = () => {
      const fresh = getModelliAttestatiCategoria();
      setMappaModelli(fresh);
      if (!dirty) {
        const mod = fresh[categoriaSelezionata] || creaModelloDefaultPerTipologia(categoriaSelezionata);
        setDraft(mod);
      }
    };
    window.addEventListener(EVENTO_MODELLI_ATTESTATI_UPDATED, onUpdated);
    return () => window.removeEventListener(EVENTO_MODELLI_ATTESTATI_UPDATED, onUpdated);
  }, [categoriaSelezionata, dirty]);

  // Idrata e sincronizza la Galleria Loghi & Foto (memoria + IndexedDB per-asset + server disco + eventi live/cloud)
  useEffect(() => {
    let active = true;
    void idrataGalleriaLoghiAttestati(realtime.getApiBaseUrl()).then((idratata) => {
      if (active && idratata.length > 0) {
        setGalleria((prev) => unisciListeGalleria(idratata, prev).filter((a) => Boolean(a.dataUrl)));
      }
    });
    const onGalleriaUpdated = (ev: Event) => {
      const detailLista = (ev as CustomEvent)?.detail?.lista;
      if (Array.isArray(detailLista)) {
        const valide = detailLista.filter((a: AssetGalleriaAttestati) => Boolean(a?.dataUrl));
        setGalleria(valide);
      } else {
        setGalleria(getGalleriaLoghiAttestati());
      }
    };
    window.addEventListener(EVENTO_GALLERIA_ATTESTATI_UPDATED, onGalleriaUpdated);
    return () => {
      active = false;
      window.removeEventListener(EVENTO_GALLERIA_ATTESTATI_UPDATED, onGalleriaUpdated);
    };
  }, []);

  // Chiudi anteprima immagine Galleria con tasto Esc
  useEffect(() => {
    if (!previewAsset) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewAsset(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewAsset]);

  // Quando cambia la categoria selezionata, carica il relativo modello e i byte PDF
  useEffect(() => {
    const mod = mappaModelli[categoriaSelezionata] || creaModelloDefaultPerTipologia(categoriaSelezionata);
    setDraft(mod);
    setDirty(false);
    setConfermaRimozione(false);
    setErroreLocale(null);
    setTestLuogo(mod.luogoRilascioDefault || 'Massa');
    setCampoAttivo((prev) => {
      if (isCampoStandard(prev)) return prev;
      return (mod.campiPersonalizzati || []).some((c) => c.id === prev) ? prev : 'campoNomeCognome';
    });
  }, [categoriaSelezionata]);

  // Carica i byte del PDF quando cambiano categoria, fileName o hasPdfFile
  useEffect(() => {
    let cancelled = false;
    const carica = async () => {
      if (!draft.hasPdfFile) {
        setPdfBytesOriginali(null);
        return;
      }
      setLoadingBytes(true);
      try {
        const bytes = await caricaPdfPrestampatoBytes(draft, realtime.getApiBaseUrl());
        if (!cancelled) {
          setPdfBytesOriginali(bytes);
        }
      } catch {
        if (!cancelled) setPdfBytesOriginali(null);
      } finally {
        if (!cancelled) setLoadingBytes(false);
      }
    };
    carica();
    return () => {
      cancelled = true;
    };
  }, [draft.tipologia, draft.hasPdfFile, draft.fileName, draft.pdfSlug]);

  const prossimoNumeroEffettivo = useMemo(
    () => getProssimoNumeroEffettivoCategoria(draft, corsi),
    [draft, corsi]
  );

  const prossimaMatricolaPreview = useMemo(
    () => formattaMatricolaDaModello(draft, prossimoNumeroEffettivo),
    [draft, prossimoNumeroEffettivo]
  );

  const maxNeiCorsi = useMemo(
    () => trovaMassimoProgressivoNeiCorsi(categoriaSelezionata, corsi),
    [categoriaSelezionata, corsi]
  );

  // Compilazione live (debounced) del PDF di anteprima
  useEffect(() => {
    if (!pdfBytesOriginali || pdfBytesOriginali.length < 100) {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
      setPreviewBlobUrl(null);
      setPreviewBytes(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setCompilingPreview(true);
      try {
        const valoriCampiPersonalizzati: Record<string, string> = {};
        (draft.campiPersonalizzati || []).forEach((campo) => {
          const rawVal = (campo.valoreAnteprima || campo.valorePredefinito || '').trim();
          if (!rawVal) return;
          const isData =
            campo.tipoInput === 'data' ||
            campo.sorgente === 'data_inizio_corso' ||
            campo.sorgente === 'data_fine_corso';
          valoriCampiPersonalizzati[campo.id] = isData
            ? formattaDataCampoAttestato(rawVal, campo.formatoData)
            : rawVal;
        });

        const logoAnteprima = draft.campoLogoSezione?.abilitato
          ? sedeAnteprimaSelezionata?.logoSezioneBase64 || logoPlaceholderAnteprima
          : undefined;

        const compiled = await compilaPdfPrestampatoCategoria(pdfBytesOriginali, draft, {
          nomeCognome: testNome || 'MARIO ROSSI',
          luogoRilascio: (testLuogo || draft.luogoRilascioDefault || 'Massa').trim(),
          dataRilascio: testData || formatISODateItaly(),
          matricola: prossimaMatricolaPreview,
          valoriCampiPersonalizzati,
          logoSezioneBase64: logoAnteprima,
          galleriaLoghiAttestati: galleria
        });
        if (cancelled) return;
        const blob = new Blob([compiled as any], { type: 'application/pdf' });
        const nextUrl = URL.createObjectURL(blob);
        if (previewUrlRef.current) {
          URL.revokeObjectURL(previewUrlRef.current);
        }
        previewUrlRef.current = nextUrl;
        setPreviewBlobUrl(nextUrl);
        setPreviewBytes(compiled);
      } catch (err: any) {
        if (!cancelled) {
          setErroreLocale(err?.message || 'Impossibile generare anteprima del PDF selezionato.');
        }
      } finally {
        if (!cancelled) setCompilingPreview(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pdfBytesOriginali, draft, testNome, testLuogo, testData, prossimaMatricolaPreview, sedeAnteprimaSelezionata, logoPlaceholderAnteprima, galleria]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  const aggiornaDraft = (patch: Partial<ModelloAttestatoCategoria>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  };

  const aggiornaCampo = (
    campo: CampoSelezionato,
    patch: Partial<PosizioneCampoPdfPrestampato>
  ) => {
    setDraft((prev) => {
      if (isCampoStandard(campo)) {
        return {
          ...prev,
          [campo]: {
            ...prev[campo],
            ...patch
          }
        };
      }
      return {
        ...prev,
        campiPersonalizzati: (prev.campiPersonalizzati || []).map((item) =>
          item.id === campo ? { ...item, ...patch } : item
        )
      };
    });
    setDirty(true);
  };

  const aggiornaMetaCampoCustom = (
    id: string,
    patch: Partial<CampoPersonalizzatoAttestato>
  ) => {
    setDraft((prev) => ({
      ...prev,
      campiPersonalizzati: (prev.campiPersonalizzati || []).map((item) =>
        item.id === id ? { ...item, ...patch } : item
      )
    }));
    setDirty(true);
  };

  const aggiungiCampoPreset = (presetKey: PresetCampoAttestatoKey) => {
    const esistenti = draft.campiPersonalizzati || [];
    const nuovo = creaCampoPersonalizzatoDaPreset(presetKey, esistenti.length);
    setDraft((prev) => ({
      ...prev,
      campiPersonalizzati: [...(prev.campiPersonalizzati || []), nuovo]
    }));
    setCampoAttivo(nuovo.id);
    setDirty(true);
  };

  const rimuoviCampoCustom = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      campiPersonalizzati: (prev.campiPersonalizzati || []).filter((item) => item.id !== id)
    }));
    if (campoAttivo === id) {
      setCampoAttivo('campoNomeCognome');
    }
    setDirty(true);
  };

  const handleCaricaImmaginiGalleria = async (
    files: FileList | null,
    assignToCampoId?: string
  ) => {
    if (!files || files.length === 0) return;
    setUploadingGalleria(true);
    setGalleriaErrore(null);
    const nuoviAssets: AssetGalleriaAttestati[] = [];
    const errori: string[] = [];
    try {
      for (const file of Array.from(files)) {
        try {
          const comp = await comprimiImmaginePerAttestato(file);
          const nomePulito = (file.name || 'logo').replace(/\.[^.]+$/, '').trim() || 'Logo / Foto';
          const now = Date.now();
          nuoviAssets.push({
            id: `img_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
            nome: nomePulito,
            dataUrl: comp.dataUrl,
            mimeType: comp.mimeType,
            sizeBytes: comp.sizeBytes,
            width: comp.width,
            height: comp.height,
            createdAt: now,
            updatedAt: now,
            updatedBy: operatoreCorrente
          });
        } catch (err: any) {
          errori.push(`${file.name}: ${err?.message || 'errore compressione'}`);
        }
      }
      if (nuoviAssets.length > 0) {
        // Unisce lo stato React corrente con la cache memoria/localStorage così anche caricamenti multipli o localStorage pieno non perdono file
        const corrente = unisciListeGalleria(galleria, getGalleriaLoghiAttestati());
        const aggiornata = unisciListeGalleria(nuoviAssets, corrente);
        const saved = salvaGalleriaLoghiAttestati(aggiornata);
        setGalleria(saved.lista);
        realtime.syncGalleriaLoghiAttestati(saved.lista, saved.updatedAt);

        // Salva ogni immagine singolarmente anche su disco server (fuori dal limite 620 KB di Firestore)
        const baseUrl = realtime.getApiBaseUrl();
        for (const asset of nuoviAssets) {
          void salvaAssetGalleriaSuServer(asset, baseUrl);
        }

        if (assignToCampoId) {
          const primo = nuoviAssets[0];
          aggiornaMetaCampoCustom(assignToCampoId, {
            tipoInput: 'immagine',
            galleriaAssetId: primo.id
          });
        }

        const kbTot = formattaPesoKb(nuoviAssets.reduce((a, b) => a + b.sizeBytes, 0));
        onAvviso?.(
          nuoviAssets.length === 1
            ? `"${nuoviAssets[0].nome}" compresso (${kbTot}) e salvato nella Galleria Loghi & Foto.`
            : `${nuoviAssets.length} immagini compresse (${kbTot} totali) e salvate nella Galleria Loghi & Foto.`
        );
      }
      if (errori.length > 0) {
        setGalleriaErrore(errori.join(' • '));
      }
    } finally {
      setUploadingGalleria(false);
    }
  };

  const handleRinominaAssetGalleria = (id: string) => {
    const trimmed = renameAssetVal.trim();
    if (!trimmed) {
      setRenameAssetId(null);
      return;
    }
    const now = Date.now();
    const next = galleria.map((item) =>
      item.id === id ? { ...item, nome: trimmed, updatedAt: now, updatedBy: operatoreCorrente } : item
    );
    const saved = salvaGalleriaLoghiAttestati(next, now);
    setGalleria(saved.lista);
    realtime.syncGalleriaLoghiAttestati(saved.lista, saved.updatedAt);
    const updatedItem = saved.lista.find((x) => x.id === id);
    if (updatedItem) {
      void salvaAssetGalleriaSuServer(updatedItem, realtime.getApiBaseUrl());
    }
    setRenameAssetId(null);
    setRenameAssetVal('');
  };

  const handleEliminaAssetGalleria = (id: string) => {
    const next = galleria.filter((item) => item.id !== id);
    const saved = salvaGalleriaLoghiAttestati(next);
    setGalleria(saved.lista);
    realtime.syncGalleriaLoghiAttestati(saved.lista, saved.updatedAt);
    void eliminaAssetGalleriaSuServer(id, realtime.getApiBaseUrl());
    setDeleteConfirmId(null);
    if ((draft.campiPersonalizzati || []).some((c) => c.galleriaAssetId === id)) {
      setDraft((prev) => ({
        ...prev,
        campiPersonalizzati: (prev.campiPersonalizzati || []).map((c) =>
          c.galleriaAssetId === id ? { ...c, galleriaAssetId: undefined } : c
        )
      }));
      setDirty(true);
    }
    onAvviso?.('Immagine rimossa dalla Galleria Loghi & Foto.');
  };

  const salvaModelloCorrente = (
    override?: Partial<ModelloAttestatoCategoria>,
    messaggioCustom?: string
  ) => {
    const updatedAt = Date.now();
    const modelloFinale: ModelloAttestatoCategoria = {
      ...draft,
      ...(override || {}),
      tipologia: categoriaSelezionata,
      updatedAt,
      updatedBy: operatoreCorrente
    };
    const mappaCorrente = getModelliAttestatiCategoria();
    const nuovaMappa = {
      ...mappaCorrente,
      [categoriaSelezionata]: modelloFinale
    };
    const saved = salvaModelliAttestatiCategoria(nuovaMappa, updatedAt);
    setMappaModelli(saved.mappa);
    setDraft(saved.mappa[categoriaSelezionata] || modelloFinale);
    setDirty(false);
    realtime.syncModelliAttestatiCategoria(saved.mappa, saved.updatedAt);

    const msg =
      messaggioCustom ||
      `Impostazioni prestampato e matricola salvate per "${categoriaSelezionata}" (prossima: ${formattaMatricolaDaModello(
        modelloFinale,
        getProssimoNumeroEffettivoCategoria(modelloFinale, corsi)
      )}).`;
    onAvviso?.(msg);
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErroreLocale(null);
    setCaricamentoPdf(true);
    try {
      const res = await uploadPdfPrestampatoPerCategoria(
        categoriaSelezionata,
        file,
        realtime.getApiBaseUrl(),
        operatoreCorrente
      );
      // Preserva eventuali modifiche di numerazione/posizioni ancora nel draft
      const modelloUnito: ModelloAttestatoCategoria = {
        ...draft,
        ...res.modello,
        prefissoMatricola: draft.prefissoMatricola,
        cifrePadding: draft.cifrePadding,
        prossimoProgressivo: draft.prossimoProgressivo,
        progressivoImpostatoManualmente: draft.progressivoImpostatoManualmente,
        luogoRilascioDefault: draft.luogoRilascioDefault,
        formatoDataLuogo: draft.formatoDataLuogo,
        campoNomeCognome: draft.campoNomeCognome,
        campoDataLuogo: draft.campoDataLuogo,
        campoMatricola: draft.campoMatricola,
        campoLogoSezione: draft.campoLogoSezione,
        campiPersonalizzati: draft.campiPersonalizzati || []
      };
      const mappaUnita = {
        ...res.mappa,
        [categoriaSelezionata]: modelloUnito
      };
      const saved = salvaModelliAttestatiCategoria(mappaUnita, res.updatedAt);
      setMappaModelli(saved.mappa);
      setDraft(saved.mappa[categoriaSelezionata] || modelloUnito);
      setPdfBytesOriginali(res.pdfBytes);
      setDirty(false);
      realtime.syncModelliAttestatiCategoria(saved.mappa, saved.updatedAt);

      // Archivia automaticamente il PDF prestampato PULITO (senza personalizzazioni) solo se il nome non è già in elenco
      try {
        const resArch = await archiviaPrestampatoSeNuovo({
          fileName: file.name,
          pdfBytes: res.pdfBytes,
          tipologiaOrigine: categoriaSelezionata,
          apiBaseUrl: realtime.getApiBaseUrl(),
          operatore: operatoreCorrente
        });
        if (resArch.aggiunto) {
          realtime.syncPrestampatiAttestati(resArch.lista, resArch.updatedAt);
        }
      } catch {}

      onAvviso?.(
        `PDF prestampato "${file.name}" caricato e attivato per la categoria "${categoriaSelezionata}".`
      );
      onNotificaRadio?.(
        `📄 PRESTAMPATO ATTESTATI AGGIORNATO: ${operatoreCorrente} ha caricato "${file.name}" per la categoria "${categoriaSelezionata}".`,
        'sistema'
      );
    } catch (err: any) {
      setErroreLocale(err?.message || 'Errore durante il caricamento del file PDF.');
    } finally {
      setCaricamentoPdf(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRimuoviPdf = async () => {
    setCaricamentoPdf(true);
    setErroreLocale(null);
    try {
      const res = await rimuoviPdfPrestampatoPerCategoria(
        categoriaSelezionata,
        realtime.getApiBaseUrl(),
        operatoreCorrente
      );
      setMappaModelli(res.mappa);
      setDraft(res.modello);
      setPdfBytesOriginali(null);
      setDirty(false);
      setConfermaRimozione(false);
      realtime.syncModelliAttestatiCategoria(res.mappa, res.updatedAt);
      onAvviso?.(
        `PDF prestampato rimosso per "${categoriaSelezionata}". La numerazione progressiva è stata conservata.`
      );
    } catch (err: any) {
      setErroreLocale(err?.message || 'Errore durante la rimozione del PDF.');
    } finally {
      setCaricamentoPdf(false);
    }
  };

  const handleRipristinaPosizioni = () => {
    const def = getPosizioniDefaultPdf();
    aggiornaDraft({
      campoNomeCognome: def.campoNomeCognome,
      campoDataLuogo: def.campoDataLuogo,
      campoMatricola: def.campoMatricola
    });
  };

  const handleScaricaProva = async () => {
    if (!previewBytes) return;
    const slug = (draft.pdfSlug || 'prova').replace(/[^a-zA-Z0-9_-]/g, '_');
    await eseguiDownloadSicuroPDF(previewBytes, `Prova_Prestampato_${slug}_${prossimaMatricolaPreview.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
    onAvviso?.('PDF di prova scaricato sul dispositivo.');
  };

  const contaAttestatiCategoria = (tip: TipologiaCorso): number => {
    let count = 0;
    (corsi || []).forEach((c) => {
      if (c.tipologia !== tip) return;
      (c.iscritti || []).forEach((i) => {
        if (i.numeroAttestato && i.esito === 'Idoneo / Superato') count++;
      });
    });
    return count;
  };

  const campiCustom = draft.campiPersonalizzati || [];
  const campoCustomAttivo = !isCampoStandard(campoAttivo)
    ? campiCustom.find((c) => c.id === campoAttivo) || null
    : null;
  const cfgCampoAttivo: PosizioneCampoPdfPrestampato = isCampoStandard(campoAttivo)
    ? draft[campoAttivo]
    : campoCustomAttivo || draft.campoNomeCognome;

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Banner Introduttivo */}
      <div className="bg-gradient-to-r from-indigo-950/90 via-slate-900 to-slate-950 p-4 rounded-2xl border border-indigo-500/30 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center shrink-0">
            <FileCheck2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-white uppercase tracking-wide">
              Modelli PDF Prestampati per Categoria & Registro Matricole Progressive
            </h3>
            <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
              Carica un PDF prestampato per ogni <strong className="text-white">tipologia di corso/formazione</strong>. Al rilascio dell&apos;attestato il sistema lascerà intatto il tuo file PDF e compilerà: <span className="text-white font-semibold">1) Nome e Cognome</span>, <span className="text-white font-semibold">2) Data e Luogo di rilascio</span>, <span className="text-white font-semibold">3) Numero di Matricola</span> (incrementato automaticamente di +1) e tutti i <strong className="text-amber-300">campi personalizzabili</strong> che aggiungi (obbligatori o opzionali, es. data inizio/fine corso, sede, ore).
            </p>
          </div>
        </div>
      </div>

      {/* Selettore Categorie (una scheda per ogni tipologia di corso) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {categorieDisponibili.map((tip) => {
          const mod = mappaModelli[tip] || creaModelloDefaultPerTipologia(tip);
          const selezionata = tip === categoriaSelezionata;
          const isAttivo = Boolean(mod.attivo && mod.hasPdfFile);
          const nextNum = getProssimoNumeroEffettivoCategoria(mod, corsi);
          const nextMat = formattaMatricolaDaModello(mod, nextNum);
          const emessi = contaAttestatiCategoria(tip);

          return (
            <button
              key={tip}
              type="button"
              onClick={() => setCategoriaSelezionata(tip)}
              className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                selezionata
                  ? 'bg-indigo-950/70 border-indigo-400 shadow-lg shadow-indigo-500/20 ring-1 ring-indigo-400/50'
                  : 'bg-slate-900/90 border-slate-800 hover:border-slate-600 hover:bg-slate-900'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="font-black text-xs text-white uppercase leading-tight">
                  {tip}
                </div>
                {isAttivo ? (
                  <span className="shrink-0 text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                    PDF Attivo
                  </span>
                ) : mod.hasPdfFile ? (
                  <span className="shrink-0 text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    PDF in Pausa
                  </span>
                ) : (
                  <span className="shrink-0 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700">
                    Standard
                  </span>
                )}
              </div>

              <div className="mt-2.5 flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Prossima matricola:</span>
                <span className="font-mono font-black text-amber-300 bg-slate-950 px-2 py-0.5 rounded-lg border border-slate-800">
                  {nextMat}
                </span>
              </div>

              <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                <span className="truncate max-w-[165px]">
                  {mod.hasPdfFile && mod.fileName ? `📄 ${mod.fileName}` : 'Nessun PDF caricato'}
                </span>
                <span className="shrink-0 font-bold text-slate-300">
                  {emessi} emessi
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {erroreLocale && (
        <div className="bg-red-950/70 border border-red-500/60 text-red-200 px-4 py-3 rounded-2xl text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{erroreLocale}</span>
        </div>
      )}

      {/* Pannello Configurazione Categoria Selezionata (2 colonne: controlli sx + anteprima live dx) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* COLONNA SINISTRA: Upload, Progressivo Matricola, Posizionamento Campi */}
        <div className="xl:col-span-7 space-y-4">
          {/* SEZIONE A: File PDF Prestampato di Categoria */}
          <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-400" />
                <h4 className="text-xs font-black text-white uppercase tracking-wide">
                  1. File PDF Prestampato — {categoriaSelezionata}
                </h4>
              </div>

              {draft.hasPdfFile && (
                <label className="flex items-center gap-2 text-xs font-bold cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={draft.attivo}
                    onChange={(e) => {
                      const attivo = e.target.checked;
                      salvaModelloCorrente(
                        { attivo },
                        attivo
                          ? `Prestampato PDF attivato per "${categoriaSelezionata}".`
                          : `Prestampato PDF disattivato per "${categoriaSelezionata}" (verrà usato il layout standard).`
                      );
                    }}
                    className="w-4 h-4 rounded accent-emerald-500"
                  />
                  <span className={draft.attivo ? 'text-emerald-300' : 'text-slate-400'}>
                    {draft.attivo ? 'Usa questo PDF Prestampato' : 'Prestampato disattivato'}
                  </span>
                </label>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-900/80 p-3.5 rounded-xl border border-slate-800">
              <div className="min-w-0">
                {draft.hasPdfFile ? (
                  <div className="space-y-0.5">
                    <div className="text-xs font-black text-emerald-300 flex items-center gap-1.5 truncate">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span className="truncate">{draft.fileName || 'prestampato.pdf'}</span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Dimensione: {formatBytes(draft.fileSize)}
                      {draft.updatedBy ? ` • Aggiornato da ${draft.updatedBy}` : ''}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-slate-200">
                      Nessun PDF prestampato caricato per questa categoria
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Attualmente viene utilizzato il modello regionale A4 standard. Carica un PDF (max 15 MB) per sostituirlo.
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handleUploadFile}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={caricamentoPdf}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-black text-xs uppercase flex items-center gap-1.5 shadow-md cursor-pointer"
                >
                  {caricamentoPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>{draft.hasPdfFile ? 'Sostituisci PDF' : 'Carica PDF'}</span>
                </button>

                {draft.hasPdfFile && !confermaRimozione && (
                  <button
                    type="button"
                    disabled={caricamentoPdf}
                    onClick={() => setConfermaRimozione(true)}
                    className="px-3 py-2 rounded-xl bg-red-950/70 hover:bg-red-900 text-red-300 border border-red-800/60 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                    title="Rimuovi il file PDF prestampato (la numerazione progressiva resta invariata)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Rimuovi</span>
                  </button>
                )}

                {draft.hasPdfFile && confermaRimozione && (
                  <div className="flex items-center gap-1.5 bg-red-950/90 border border-red-500/60 px-2.5 py-1.5 rounded-xl">
                    <span className="text-[11px] font-bold text-red-200">Confermi?</span>
                    <button
                      type="button"
                      onClick={handleRimuoviPdf}
                      className="px-2 py-0.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-black cursor-pointer"
                    >
                      Sì, elimina
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfermaRimozione(false)}
                      className="px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold cursor-pointer"
                    >
                      Annulla
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* SEZIONE B: Controllo & Modifica Numero Progressivo Matricola */}
          <div className="bg-slate-950 p-4 rounded-2xl border border-amber-500/30 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Hash className="w-4 h-4 text-amber-400" />
                <h4 className="text-xs font-black text-white uppercase tracking-wide">
                  2. Controllo & Modifica Numero Progressivo Matricola
                </h4>
              </div>
              <div className="flex items-center gap-2 bg-amber-500/15 border border-amber-500/40 px-3 py-1 rounded-xl">
                <span className="text-[10px] font-bold uppercase text-amber-200">Prossima Matricola:</span>
                <span className="font-mono text-sm font-black text-amber-300">
                  {prossimaMatricolaPreview}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  Prossimo Numero Progressivo *
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      aggiornaDraft({
                        prossimoProgressivo: Math.max(0, prossimoNumeroEffettivo - 1),
                        progressivoImpostatoManualmente: true
                      })
                    }
                    className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
                    title="Diminuisci di 1"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={prossimoNumeroEffettivo}
                    onChange={(e) => {
                      const val = Math.max(0, Math.floor(Number(e.target.value) || 0));
                      aggiornaDraft({
                        prossimoProgressivo: val,
                        progressivoImpostatoManualmente: true
                      });
                    }}
                    className="w-full p-2 rounded-xl bg-slate-900 border border-amber-500/50 text-amber-300 font-mono font-black text-center text-sm focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      aggiornaDraft({
                        prossimoProgressivo: prossimoNumeroEffettivo + 1,
                        progressivoImpostatoManualmente: true
                      })
                    }
                    className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
                    title="Aumenta di 1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  Si incrementa automaticamente di +1 ad ogni attestato rilasciato.
                </p>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  Prefisso Matricola
                </label>
                <input
                  type="text"
                  value={draft.prefissoMatricola}
                  onChange={(e) => aggiornaDraft({ prefissoMatricola: e.target.value })}
                  placeholder="es. GEV-, BLSD- o vuoto"
                  className="w-full p-2 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono font-bold text-xs focus:outline-none focus:border-indigo-500"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Lascia vuoto per stampare solo il numero.
                </p>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  Cifre Minime (Zeri)
                </label>
                <select
                  value={draft.cifrePadding}
                  onChange={(e) => aggiornaDraft({ cifrePadding: Number(e.target.value) || 3 })}
                  className="w-full p-2 rounded-xl bg-slate-900 border border-slate-700 text-white font-bold text-xs focus:outline-none focus:border-indigo-500"
                >
                  <option value={1}>1 cifra (es. 5)</option>
                  <option value={2}>2 cifre (es. 05)</option>
                  <option value={3}>3 cifre (es. 005)</option>
                  <option value={4}>4 cifre (es. 0005)</option>
                  <option value={5}>5 cifre (es. 00005)</option>
                  <option value={6}>6 cifre (es. 000005)</option>
                </select>
              </div>
            </div>

            {/* Info stato registro matricole */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/70 px-3 py-2 rounded-xl border border-slate-800 text-[11px]">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-300">
                <span>
                  Ultimo emesso:{' '}
                  <strong className="font-mono text-emerald-300">
                    {draft.ultimoNumeroEmesso || 'Nessuno'}
                  </strong>
                </span>
                <span>
                  Massimo registrato nei corsi:{' '}
                  <strong className="font-mono text-indigo-300">
                    {maxNeiCorsi > 0 ? maxNeiCorsi : 'Nessuno'}
                  </strong>
                </span>
              </div>
              {maxNeiCorsi > 0 && prossimoNumeroEffettivo !== maxNeiCorsi + 1 && (
                <button
                  type="button"
                  onClick={() =>
                    aggiornaDraft({
                      prossimoProgressivo: maxNeiCorsi + 1,
                      progressivoImpostatoManualmente: true
                    })
                  }
                  className="px-2.5 py-1 rounded-lg bg-indigo-900/60 hover:bg-indigo-800 text-indigo-200 border border-indigo-600/40 font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Allinea a {maxNeiCorsi + 1}</span>
                </button>
              )}
            </div>

            {/* Luogo e formato data/luogo */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
              <div>
                <label className="block text-slate-300 font-bold mb-1 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Luogo di Rilascio Predefinito (opzionale)</span>
                </label>
                <input
                  type="text"
                  value={draft.luogoRilascioDefault || ''}
                  onChange={(e) => {
                    aggiornaDraft({ luogoRilascioDefault: e.target.value });
                    if (e.target.value.trim()) setTestLuogo(e.target.value);
                  }}
                  placeholder="Vuoto = città sede prevalente del corso"
                  className="w-full p-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-bold mb-1">
                  Formato Data e Luogo
                </label>
                <select
                  value={draft.formatoDataLuogo || 'con_li'}
                  onChange={(e) =>
                    aggiornaDraft({
                      formatoDataLuogo: e.target.value === 'virgola' ? 'virgola' : 'con_li'
                    })
                  }
                  className="w-full p-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-bold focus:outline-none focus:border-indigo-500"
                >
                  <option value="con_li">Città, lì GG/MM/AAAA (es. Massa, lì 19/11/2026)</option>
                  <option value="virgola">Città, GG/MM/AAAA (es. Massa, 19/11/2026)</option>
                </select>
              </div>
            </div>
          </div>

          {/* SEZIONE C: Posizionamento campi base e personalizzati sul prestampato */}
          <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-indigo-400" />
                <h4 className="text-xs font-black text-white uppercase tracking-wide">
                  3. Posizionamento Campi sul Prestampato PDF
                </h4>
              </div>
              <button
                type="button"
                onClick={handleRipristinaPosizioni}
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Ripristina Base</span>
              </button>
            </div>

            {/* Sub-tab campi base + Logo Sezione */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'campoNomeCognome', label: '1. Nome e Cognome' },
                  { id: 'campoDataLuogo', label: '2. Data e Luogo' },
                  { id: 'campoMatricola', label: '3. Matricola' }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCampoAttivo(tab.id)}
                  className={`py-2 px-2.5 rounded-xl text-[11px] font-black uppercase transition-all cursor-pointer border ${
                    campoAttivo === tab.id
                      ? 'bg-indigo-600 text-white border-indigo-400 shadow-md'
                      : 'bg-slate-900 text-slate-400 hover:text-white border-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCampoAttivo('__logo_sezione__')}
                className={`py-2 px-2.5 rounded-xl text-[11px] font-black uppercase transition-all cursor-pointer border flex items-center justify-center gap-1.5 ${
                  campoAttivo === '__logo_sezione__'
                    ? 'bg-emerald-700 text-white border-emerald-400 shadow-md'
                    : 'bg-slate-900 text-slate-300 hover:text-white border-slate-800'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                <span>Logo Sezione</span>
                <span
                  className={`text-[9px] px-1 py-0.2 rounded font-black ${
                    draft.campoLogoSezione?.abilitato
                      ? 'bg-emerald-400/25 text-emerald-200 border border-emerald-400/40'
                      : 'bg-slate-800 text-slate-500'
                  }`}
                >
                  {draft.campoLogoSezione?.abilitato ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>

            {/* Campi Personalizzati (Obbligatori o Opzionali) */}
            <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-wide text-amber-300">
                  Campi Personalizzati ({campiCustom.length})
                </span>
                <span className="text-[10px] text-slate-400">
                  Aggiungi date, sede, ore o qualsiasi altro campo
                </span>
              </div>

              {campiCustom.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {campiCustom.map((c, idx) => {
                    const attivo = campoAttivo === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCampoAttivo(c.id)}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
                          attivo
                            ? 'bg-indigo-600 text-white border-indigo-400 shadow-md'
                            : 'bg-slate-950 text-slate-200 hover:border-slate-600 border-slate-700'
                        }`}
                      >
                        <span className="flex items-center gap-1">
                          {c.tipoInput === 'immagine' && <ImageIcon className="w-3 h-3 text-emerald-300 shrink-0" />}
                          <span>
                            {idx + 4}. {c.etichetta}
                          </span>
                        </span>
                        <span
                          className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded-md ${
                            c.obbligatorio
                              ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                              : 'bg-slate-800 text-slate-400 border border-slate-700'
                          }`}
                        >
                          {c.obbligatorio ? 'Obbl.' : 'Opz.'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[10px] font-bold text-slate-400 mr-1">Aggiungi:</span>
                {PRESET_CAMPI_ATTESTATO.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => aggiungiCampoPreset(preset.key)}
                    className="px-2 py-1 rounded-lg bg-slate-950 hover:bg-indigo-950 text-indigo-200 border border-indigo-500/40 text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{preset.labelBreve}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Configurazione proprietà campo personalizzato attivo */}
            {campoCustomAttivo && (
              <div className="bg-amber-950/25 border border-amber-500/35 p-3.5 rounded-xl space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase text-amber-300">
                    Proprietà Campo Personalizzato
                  </span>
                  <button
                    type="button"
                    onClick={() => rimuoviCampoCustom(campoCustomAttivo.id)}
                    className="px-2.5 py-1 rounded-lg bg-red-950/70 hover:bg-red-900 text-red-300 border border-red-800/60 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Elimina Campo</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-300 font-bold mb-1">
                      Nome / Etichetta Campo *
                    </label>
                    <input
                      type="text"
                      value={campoCustomAttivo.etichetta}
                      onChange={(e) =>
                        aggiornaMetaCampoCustom(campoCustomAttivo.id, {
                          etichetta: e.target.value
                        })
                      }
                      placeholder={campoCustomAttivo.tipoInput === 'immagine' ? 'es. Logo Ente Collaboratore' : 'es. Data Inizio Corso'}
                      className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-semibold text-xs focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  {campoCustomAttivo.tipoInput !== 'immagine' ? (
                    <div>
                      <label className="block text-slate-300 font-bold mb-1">
                        Origine del Dato
                      </label>
                      <select
                        value={campoCustomAttivo.sorgente}
                        onChange={(e) => {
                          const sorg = e.target.value as SorgenteCampoAttestato;
                          const isData = sorg === 'data_inizio_corso' || sorg === 'data_fine_corso';
                          const currPref = campoCustomAttivo.prefisso || '';
                          const shouldAutoPref =
                            !currPref.trim() ||
                            /^(dal|al)$/i.test(currPref.trim());
                          const nextPref =
                            sorg === 'data_inizio_corso'
                              ? 'dal '
                              : sorg === 'data_fine_corso'
                                ? 'al '
                                : shouldAutoPref && /^(dal|al)$/i.test(currPref.trim())
                                  ? ''
                                  : currPref;
                          aggiornaMetaCampoCustom(campoCustomAttivo.id, {
                            sorgente: sorg,
                            tipoInput: isData ? 'data' : 'testo',
                            ...(shouldAutoPref ? { prefisso: nextPref } : {})
                          });
                        }}
                        className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-xs focus:outline-none focus:border-amber-400"
                      >
                        {OPZIONI_SORGENTE_CAMPO_ATTESTATO.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-slate-300 font-bold mb-1">
                        Tipo Campo
                      </label>
                      <select
                        value={campoCustomAttivo.tipoInput || 'testo'}
                        onChange={(e) => {
                          const nextTipo = e.target.value as 'testo' | 'data' | 'immagine';
                          aggiornaMetaCampoCustom(campoCustomAttivo.id, {
                            tipoInput: nextTipo,
                            ...(nextTipo === 'immagine'
                              ? {
                                  larghezzaMm: campoCustomAttivo.larghezzaMm ?? 32,
                                  altezzaMm: campoCustomAttivo.altezzaMm ?? 22
                                }
                              : {})
                          });
                        }}
                        className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-xs"
                      >
                        <option value="testo">Testo</option>
                        <option value="data">Data</option>
                        <option value="immagine">Logo / Foto (Immagine)</option>
                      </select>
                    </div>
                  )}
                </div>

                {campoCustomAttivo.tipoInput !== 'immagine' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div>
                      <label className="block text-slate-300 font-bold mb-1">Tipo Campo</label>
                      <select
                        value={campoCustomAttivo.tipoInput || 'testo'}
                        onChange={(e) => {
                          const nextTipo = e.target.value as 'testo' | 'data' | 'immagine';
                          aggiornaMetaCampoCustom(campoCustomAttivo.id, {
                            tipoInput: nextTipo,
                            ...(nextTipo === 'immagine'
                              ? {
                                  larghezzaMm: campoCustomAttivo.larghezzaMm ?? 32,
                                  altezzaMm: campoCustomAttivo.altezzaMm ?? 22
                                }
                              : {})
                          });
                        }}
                        className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-xs"
                      >
                        <option value="testo">Testo</option>
                        <option value="data">Data</option>
                        <option value="immagine">Logo / Foto (Immagine)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-slate-300 font-bold mb-1">
                        Valore Predefinito (opz.)
                      </label>
                      <input
                        type={campoCustomAttivo.tipoInput === 'data' ? 'date' : 'text'}
                        value={campoCustomAttivo.valorePredefinito || ''}
                        onChange={(e) =>
                          aggiornaMetaCampoCustom(campoCustomAttivo.id, {
                            valorePredefinito: e.target.value
                          })
                        }
                        placeholder="Vuoto = usa dato corso"
                        className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs"
                      />
                    </div>

                    <label className="flex items-center gap-2 p-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(campoCustomAttivo.obbligatorio)}
                        onChange={(e) =>
                          aggiornaMetaCampoCustom(campoCustomAttivo.id, {
                            obbligatorio: e.target.checked
                          })
                        }
                        className="w-4 h-4 accent-amber-500"
                      />
                      <span className={campoCustomAttivo.obbligatorio ? 'text-amber-300' : 'text-slate-300'}>
                        {campoCustomAttivo.obbligatorio ? 'Campo Obbligatorio' : 'Campo Opzionale'}
                      </span>
                    </label>
                  </div>
                ) : (() => {
                  const assetAttivo = getAssetGalleriaById(campoCustomAttivo.galleriaAssetId, galleria);
                  return (
                    <div className="space-y-3 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-200 flex items-center gap-1.5">
                          <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Logo / Foto Collegato (Galleria Attestati)</span>
                        </span>
                        <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-[11px] font-bold cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(campoCustomAttivo.obbligatorio)}
                            onChange={(e) =>
                              aggiornaMetaCampoCustom(campoCustomAttivo.id, {
                                obbligatorio: e.target.checked
                              })
                            }
                            className="w-3.5 h-3.5 accent-amber-500"
                          />
                          <span className={campoCustomAttivo.obbligatorio ? 'text-amber-300' : 'text-slate-300'}>
                            {campoCustomAttivo.obbligatorio ? 'Obbligatorio' : 'Opzionale'}
                          </span>
                        </label>
                      </div>

                      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-slate-950/90 border border-slate-700 rounded-xl p-2.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-16 h-16 rounded-lg bg-white border border-slate-600 p-1 flex items-center justify-center shrink-0 overflow-hidden">
                            {assetAttivo ? (
                              <img
                                src={assetAttivo.dataUrl}
                                alt={assetAttivo.nome}
                                className="max-w-full max-h-full object-contain"
                              />
                            ) : (
                              <ImageIcon className="w-6 h-6 text-slate-400" />
                            )}
                          </div>
                          <div className="min-w-0 space-y-0.5">
                            {assetAttivo ? (
                              <>
                                <div className="text-xs font-bold text-emerald-300 truncate max-w-[220px]">
                                  {assetAttivo.nome}
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono">
                                  {formattaPesoKb(assetAttivo.sizeBytes)} • {assetAttivo.width}×{assetAttivo.height}px
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="text-xs font-bold text-slate-200">
                                  Nessuna immagine assegnata
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  Carica un logo/foto (compresso automaticamente) o sceglilo dalla Galleria qui sotto.
                                </div>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            ref={campoImgFileInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                            className="hidden"
                            onChange={(e) => {
                              void handleCaricaImmaginiGalleria(e.target.files, campoCustomAttivo.id);
                              e.target.value = '';
                            }}
                          />
                          <button
                            type="button"
                            disabled={uploadingGalleria}
                            onClick={() => campoImgFileInputRef.current?.click()}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            {uploadingGalleria ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                            <span>{assetAttivo ? 'Carica Nuova' : 'Carica Logo / Foto'}</span>
                          </button>
                          {assetAttivo && (
                            <button
                              type="button"
                              onClick={() =>
                                aggiornaMetaCampoCustom(campoCustomAttivo.id, {
                                  galleriaAssetId: undefined
                                })
                              }
                              className="px-2 py-1.5 rounded-lg bg-red-950/70 hover:bg-red-900 text-red-300 border border-red-800/60 text-[11px] font-bold cursor-pointer"
                              title="Rimuovi dal campo (resta salvato in Galleria)"
                            >
                              Rimuovi
                            </button>
                          )}
                        </div>
                      </div>

                      {galleria.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-bold uppercase text-slate-400">
                            Scegli rapidamente dalla Galleria ({galleria.length}):
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {galleria.map((asset) => {
                              const selected = campoCustomAttivo.galleriaAssetId === asset.id;
                              return (
                                <button
                                  key={asset.id}
                                  type="button"
                                  onClick={() =>
                                    aggiornaMetaCampoCustom(campoCustomAttivo.id, {
                                      galleriaAssetId: asset.id
                                    })
                                  }
                                  title={`${asset.nome} (${formattaPesoKb(asset.sizeBytes)})`}
                                  className={`p-1 rounded-lg bg-white border-2 transition-all cursor-pointer flex flex-col items-center w-14 ${
                                    selected
                                      ? 'border-emerald-400 ring-2 ring-emerald-400/50 scale-105'
                                      : 'border-slate-700 hover:border-indigo-400'
                                  }`}
                                >
                                  <img
                                    src={asset.dataUrl}
                                    alt={asset.nome}
                                    className="w-11 h-9 object-contain"
                                  />
                                  <span className="text-[8px] font-bold text-slate-800 truncate w-full text-center mt-0.5">
                                    {asset.nome}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {(campoCustomAttivo.tipoInput === 'data' ||
                  campoCustomAttivo.sorgente === 'data_inizio_corso' ||
                  campoCustomAttivo.sorgente === 'data_fine_corso') && (
                  <div className="pt-1">
                    <label className="block text-slate-300 font-bold mb-1.5">
                      Formato Data da Stampare
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'gg', label: 'Solo giorno', esempio: 'es. 10' },
                          { id: 'gg_mm', label: 'Giorno + mese', esempio: 'es. 10/11' },
                          { id: 'gg_mm_aaaa', label: 'Giorno + mese + anno', esempio: 'es. 10/11/2026' }
                        ] as const
                      ).map((opt) => {
                        const attivo = (campoCustomAttivo.formatoData || 'gg_mm_aaaa') === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              aggiornaMetaCampoCustom(campoCustomAttivo.id, { formatoData: opt.id })
                            }
                            className={`px-2.5 py-2 rounded-xl border text-left cursor-pointer transition-all ${
                              attivo
                                ? 'bg-amber-500/20 border-amber-400 text-amber-200 ring-1 ring-amber-400/50'
                                : 'bg-slate-950 border-slate-700 text-slate-300 hover:border-slate-500'
                            }`}
                          >
                            <div className="text-[11px] font-black leading-tight">{opt.label}</div>
                            <div className="text-[10px] opacity-80">{opt.esempio}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Controlli dedicati Logo Sezione oppure Sliders campi testuali */}
            {campoAttivo === '__logo_sezione__' ? (() => {
              const cfgLogo: PosizioneLogoPdfPrestampato = draft.campoLogoSezione || getPosizioneLogoDefaultPdf();
              const aggiornaLogo = (patch: Partial<PosizioneLogoPdfPrestampato>) => {
                aggiornaDraft({ campoLogoSezione: { ...cfgLogo, ...patch } });
              };
              const sediConLogo = (sedi || []).filter((s) => Boolean(s.logoSezioneBase64));
              return (
                <div className="bg-emerald-950/20 border border-emerald-500/40 p-3.5 rounded-xl space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 font-bold text-white cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(cfgLogo.abilitato)}
                        onChange={(e) => aggiornaLogo({ abilitato: e.target.checked })}
                        className="w-4 h-4 accent-emerald-500"
                      />
                      <span>Stampa automaticamente il logo della sezione prevalente del corso</span>
                    </label>
                    <span className="text-[10px] font-bold text-emerald-300">
                      {sediConLogo.length}/{sedi.length} sedi con logo caricato
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    Il sistema individua la sede che ha ospitato il maggior numero di lezioni del corso e recupera automaticamente il suo logo dalla scheda in <strong className="text-white">Database Anagrafiche Sedi Associative → Elenco Sedi Ufficiali</strong>.
                  </p>

                  {cfgLogo.abilitato && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-slate-300 font-bold">Posizione Orizzontale X (%)</label>
                            <span className="font-mono text-emerald-300 font-black">{cfgLogo.xPercent}%</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={0.5}
                              value={cfgLogo.xPercent}
                              onChange={(e) => aggiornaLogo({ xPercent: parseFloat(e.target.value) })}
                              className="flex-1 accent-emerald-500"
                            />
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step={0.5}
                              value={cfgLogo.xPercent}
                              onChange={(e) =>
                                aggiornaLogo({ xPercent: Math.max(0, Math.min(100, parseFloat(e.target.value) || 0)) })
                              }
                              className="w-16 p-1 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono text-center text-xs"
                            />
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-slate-300 font-bold">Posizione Verticale Y (% dall&apos;alto)</label>
                            <span className="font-mono text-emerald-300 font-black">{cfgLogo.yPercent}%</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={0.5}
                              value={cfgLogo.yPercent}
                              onChange={(e) => aggiornaLogo({ yPercent: parseFloat(e.target.value) })}
                              className="flex-1 accent-emerald-500"
                            />
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step={0.5}
                              value={cfgLogo.yPercent}
                              onChange={(e) =>
                                aggiornaLogo({ yPercent: Math.max(0, Math.min(100, parseFloat(e.target.value) || 0)) })
                              }
                              className="w-16 p-1 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono text-center text-xs"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                        <div>
                          <label className="block text-slate-300 font-bold mb-1">
                            Larghezza max (mm)
                          </label>
                          <input
                            type="number"
                            min={8}
                            max={120}
                            step={1}
                            value={cfgLogo.larghezzaMm}
                            onChange={(e) =>
                              aggiornaLogo({ larghezzaMm: Math.max(8, Math.min(120, Number(e.target.value) || 34)) })
                            }
                            className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-300 font-bold mb-1">
                            Altezza max (mm)
                          </label>
                          <input
                            type="number"
                            min={8}
                            max={90}
                            step={1}
                            value={cfgLogo.altezzaMm}
                            onChange={(e) =>
                              aggiornaLogo({ altezzaMm: Math.max(8, Math.min(90, Number(e.target.value) || 22)) })
                            }
                            className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold text-xs"
                          />
                        </div>
                        <label className="flex items-center gap-2 p-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(cfgLogo.sfondoBianco)}
                            onChange={(e) => aggiornaLogo({ sfondoBianco: e.target.checked })}
                            className="w-4 h-4 accent-emerald-500"
                          />
                          <span>Sfondo bianco</span>
                        </label>
                      </div>

                      {!sedeAnteprimaSelezionata?.logoSezioneBase64 && (
                        <div className="text-[11px] text-amber-200 bg-amber-950/50 border border-amber-500/40 rounded-lg px-2.5 py-1.5">
                          Nell&apos;anteprima vedi un riquadro segnaposto perché nessuna sede ha ancora un logo caricato. Appena caricherai i loghi nelle schede di <strong>Elenco Sedi Ufficiali</strong>, verranno stampati al suo posto.
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })() : campoCustomAttivo?.tipoInput === 'immagine' ? (
              <div className="bg-slate-900/80 p-3.5 rounded-xl border border-emerald-500/35 space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-slate-300 font-bold">Posizione Orizzontale X (%)</label>
                      <span className="font-mono text-emerald-300 font-black">{campoCustomAttivo.xPercent}%</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={0.5}
                        value={campoCustomAttivo.xPercent}
                        onChange={(e) =>
                          aggiornaCampo(campoAttivo, { xPercent: parseFloat(e.target.value) })
                        }
                        className="flex-1 accent-emerald-500"
                      />
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.5}
                        value={campoCustomAttivo.xPercent}
                        onChange={(e) =>
                          aggiornaCampo(campoAttivo, {
                            xPercent: Math.max(0, Math.min(100, parseFloat(e.target.value) || 0))
                          })
                        }
                        className="w-16 p-1 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono text-center text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-slate-300 font-bold">Posizione Verticale Y (% dall&apos;alto)</label>
                      <span className="font-mono text-emerald-300 font-black">{campoCustomAttivo.yPercent}%</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={0.5}
                        value={campoCustomAttivo.yPercent}
                        onChange={(e) =>
                          aggiornaCampo(campoAttivo, { yPercent: parseFloat(e.target.value) })
                        }
                        className="flex-1 accent-emerald-500"
                      />
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.5}
                        value={campoCustomAttivo.yPercent}
                        onChange={(e) =>
                          aggiornaCampo(campoAttivo, {
                            yPercent: Math.max(0, Math.min(100, parseFloat(e.target.value) || 0))
                          })
                        }
                        className="w-16 p-1 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono text-center text-xs"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-slate-300 font-bold mb-1">Larghezza max (mm)</label>
                    <input
                      type="number"
                      min={8}
                      max={180}
                      step={1}
                      value={campoCustomAttivo.larghezzaMm ?? 32}
                      onChange={(e) =>
                        aggiornaMetaCampoCustom(campoCustomAttivo.id, {
                          larghezzaMm: Math.max(8, Math.min(180, Number(e.target.value) || 32))
                        })
                      }
                      className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 font-bold mb-1">Altezza max (mm)</label>
                    <input
                      type="number"
                      min={8}
                      max={180}
                      step={1}
                      value={campoCustomAttivo.altezzaMm ?? 22}
                      onChange={(e) =>
                        aggiornaMetaCampoCustom(campoCustomAttivo.id, {
                          altezzaMm: Math.max(8, Math.min(180, Number(e.target.value) || 22))
                        })
                      }
                      className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold text-xs"
                    />
                  </div>
                  <label className="flex items-center gap-2 p-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(campoCustomAttivo.sfondoBianco)}
                      onChange={(e) =>
                        aggiornaCampo(campoAttivo, { sfondoBianco: e.target.checked })
                      }
                      className="w-4 h-4 accent-emerald-500"
                    />
                    <span>Sfondo bianco</span>
                  </label>
                </div>
              </div>
            ) : (
            <div className="bg-slate-900/80 p-3.5 rounded-xl border border-slate-800 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-slate-300 font-bold">Posizione Orizzontale X (%)</label>
                    <span className="font-mono text-indigo-300 font-black">{cfgCampoAttivo.xPercent}%</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={0.5}
                      value={cfgCampoAttivo.xPercent}
                      onChange={(e) =>
                        aggiornaCampo(campoAttivo, { xPercent: parseFloat(e.target.value) })
                      }
                      className="flex-1 accent-indigo-500"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      value={cfgCampoAttivo.xPercent}
                      onChange={(e) =>
                        aggiornaCampo(campoAttivo, {
                          xPercent: Math.max(0, Math.min(100, parseFloat(e.target.value) || 0))
                        })
                      }
                      className="w-16 p-1 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono text-center text-xs"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-slate-300 font-bold">Posizione Verticale Y (% dall&apos;alto)</label>
                    <span className="font-mono text-indigo-300 font-black">{cfgCampoAttivo.yPercent}%</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={0.5}
                      value={cfgCampoAttivo.yPercent}
                      onChange={(e) =>
                        aggiornaCampo(campoAttivo, { yPercent: parseFloat(e.target.value) })
                      }
                      className="flex-1 accent-indigo-500"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      value={cfgCampoAttivo.yPercent}
                      onChange={(e) =>
                        aggiornaCampo(campoAttivo, {
                          yPercent: Math.max(0, Math.min(100, parseFloat(e.target.value) || 0))
                        })
                      }
                      className="w-16 p-1 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono text-center text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">
                    Dimensione Testo (pt)
                  </label>
                  <input
                    type="number"
                    min={7}
                    max={48}
                    step={1}
                    value={cfgCampoAttivo.fontSize}
                    onChange={(e) =>
                      aggiornaCampo(campoAttivo, {
                        fontSize: Math.max(7, Math.min(48, Number(e.target.value) || 14))
                      })
                    }
                    className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold text-xs"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">Allineamento</label>
                  <select
                    value={cfgCampoAttivo.align}
                    onChange={(e) =>
                      aggiornaCampo(campoAttivo, {
                        align: e.target.value as 'left' | 'center' | 'right'
                      })
                    }
                    className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-xs"
                  >
                    <option value="left">Sinistra</option>
                    <option value="center">Centrato</option>
                    <option value="right">Destra</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">
                    Prefisso Testo (opz.)
                  </label>
                  <input
                    type="text"
                    value={cfgCampoAttivo.prefisso || ''}
                    onChange={(e) => aggiornaCampo(campoAttivo, { prefisso: e.target.value })}
                    placeholder={campoAttivo === 'campoMatricola' ? 'es. MATRICOLA: ' : 'Vuoto'}
                    className="w-full p-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-1.5 text-slate-200 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(cfgCampoAttivo.bold)}
                      onChange={(e) => aggiornaCampo(campoAttivo, { bold: e.target.checked })}
                      className="w-4 h-4 accent-indigo-500"
                    />
                    <span>Grassetto</span>
                  </label>

                  <label className="flex items-center gap-1.5 text-slate-200 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(cfgCampoAttivo.uppercase)}
                      onChange={(e) => aggiornaCampo(campoAttivo, { uppercase: e.target.checked })}
                      className="w-4 h-4 accent-indigo-500"
                    />
                    <span>Maiuscolo</span>
                  </label>

                  <label
                    className="flex items-center gap-1.5 text-slate-200 font-bold cursor-pointer"
                    title="Disegna un rettangolo bianco dietro il testo per coprire eventuali segnaposto già stampati sul PDF"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(cfgCampoAttivo.sfondoBianco)}
                      onChange={(e) =>
                        aggiornaCampo(campoAttivo, { sfondoBianco: e.target.checked })
                      }
                      className="w-4 h-4 accent-indigo-500"
                    />
                    <span>Sfondo bianco coprente</span>
                  </label>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 font-bold">Colore:</span>
                  {COLORI_PRESET.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => aggiornaCampo(campoAttivo, { colorHex: c.hex })}
                      className={`w-6 h-6 rounded-full border-2 cursor-pointer transition-transform ${
                        (cfgCampoAttivo.colorHex || '#000000').toLowerCase() === c.hex.toLowerCase()
                          ? 'border-amber-400 scale-110'
                          : 'border-slate-600'
                      }`}
                      style={{ backgroundColor: c.hex }}
                      title={c.label}
                    />
                  ))}
                  <input
                    type="color"
                    value={cfgCampoAttivo.colorHex || '#000000'}
                    onChange={(e) => aggiornaCampo(campoAttivo, { colorHex: e.target.value })}
                    className="w-7 h-6 rounded bg-transparent border border-slate-700 cursor-pointer"
                    title="Colore personalizzato"
                  />
                </div>
              </div>
            </div>
            )}

            {/* Barra Salvataggio */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="text-[11px] text-slate-400">
                {dirty ? (
                  <span className="text-amber-300 font-bold">
                    ● Modifiche non salvate per &ldquo;{categoriaSelezionata}&rdquo;
                  </span>
                ) : (
                  <span className="text-emerald-400 font-semibold">
                    ✓ Configurazione sincronizzata
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => salvaModelloCorrente()}
                className={`px-4 py-2.5 rounded-xl font-black text-xs uppercase flex items-center gap-2 shadow-lg transition-all cursor-pointer active:scale-95 ${
                  dirty
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white ring-2 ring-emerald-400/40'
                    : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                }`}
              >
                <Save className="w-4 h-4" />
                <span>Salva Progressivo & Posizioni</span>
              </button>
            </div>
          </div>
        </div>

        {/* COLONNA DESTRA: Anteprima Live del PDF Prestampato Compilato */}
        <div className="xl:col-span-5 bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-3 xl:sticky xl:top-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-amber-400" />
              <h4 className="text-xs font-black text-white uppercase tracking-wide">
                Anteprima Live Prestampato Compilato
              </h4>
            </div>
            {previewBytes && (
              <button
                type="button"
                onClick={handleScaricaProva}
                className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-black text-[11px] uppercase flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Scarica Prova</span>
              </button>
            )}
          </div>

          {draft.hasPdfFile ? (
            <>
              {/* Campi di prova per verificare il posizionamento */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                <div>
                  <label className="block text-slate-400 font-bold mb-0.5">Corsista di prova</label>
                  <input
                    type="text"
                    value={testNome}
                    onChange={(e) => setTestNome(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-0.5">Luogo di prova</label>
                  <input
                    type="text"
                    value={testLuogo}
                    onChange={(e) => setTestLuogo(e.target.value)}
                    placeholder="Massa"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-0.5">Data di prova</label>
                  <input
                    type="date"
                    value={testData}
                    onChange={(e) => setTestData(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-semibold"
                  />
                </div>
              </div>

              {campiCustom.some((c) => c.tipoInput !== 'immagine') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] pt-1">
                  {campiCustom
                    .filter((c) => c.tipoInput !== 'immagine')
                    .map((c) => {
                      const isData =
                        c.tipoInput === 'data' ||
                        c.sorgente === 'data_inizio_corso' ||
                        c.sorgente === 'data_fine_corso';
                      return (
                        <div key={c.id}>
                          <label className="block text-slate-400 font-bold mb-0.5 truncate">
                            {c.etichetta} (prova)
                            {c.obbligatorio ? (
                              <span className="text-amber-400 ml-1">*</span>
                            ) : null}
                          </label>
                          <input
                            type={isData ? 'date' : 'text'}
                            value={c.valoreAnteprima || ''}
                            onChange={(e) =>
                              aggiornaMetaCampoCustom(c.id, { valoreAnteprima: e.target.value })
                            }
                            placeholder={c.valorePredefinito || 'Valore di prova'}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-semibold"
                          />
                        </div>
                      );
                    })}
                </div>
              )}

              {draft.campoLogoSezione?.abilitato && sedi.length > 0 && (
                <div className="text-[11px] pt-1">
                  <label className="block text-slate-400 font-bold mb-0.5">
                    Sezione di prova per anteprima logo
                  </label>
                  <select
                    value={testSedeId}
                    onChange={(e) => setTestSedeId(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-semibold"
                  >
                    {sedi.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nome} ({s.comune}) {s.logoSezioneBase64 ? '— ✓ Logo caricato' : '— nessun logo'}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="relative rounded-xl overflow-hidden border border-slate-700 bg-slate-900 h-[520px] flex items-center justify-center">
                {(loadingBytes || compilingPreview) && (
                  <div className="absolute inset-0 z-10 bg-slate-950/70 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 text-xs text-slate-200 font-bold">
                    <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
                    <span>
                      {loadingBytes ? 'Caricamento file PDF...' : 'Aggiornamento anteprima...'}
                    </span>
                  </div>
                )}

                {previewBlobUrl ? (
                  <PdfCanvasViewer
                    pdfUrl={previewBlobUrl}
                    className="w-full h-full border-0 rounded-none"
                  />
                ) : (
                  <div className="p-6 text-center space-y-2 text-slate-400 text-xs">
                    <AlertTriangle className="w-7 h-7 mx-auto text-amber-400" />
                    <p className="font-bold text-slate-200">
                      File PDF non ancora disponibile nella cache locale.
                    </p>
                    <p>
                      Ricarica il file PDF usando il pulsante &ldquo;Sostituisci PDF&rdquo; per visualizzare l&apos;anteprima immediata.
                    </p>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                <Sparkles className="w-3.5 h-3.5 inline text-amber-400 mr-1" />
                Regola le coordinate <strong className="text-slate-200">X (%)</strong> e <strong className="text-slate-200">Y (%)</strong> a sinistra finché tutti i campi non combaciano esattamente con gli spazi del tuo PDF prestampato, poi clicca <strong className="text-emerald-300">Salva Progressivo &amp; Posizioni</strong>.
              </p>
            </>
          ) : (
            <div className="rounded-xl border-2 border-dashed border-slate-800 bg-slate-900/50 p-8 text-center space-y-3 h-[380px] flex flex-col items-center justify-center">
              <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 flex items-center justify-center">
                <Upload className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-xs">
                <div className="text-sm font-black text-white">
                  Carica il PDF Prestampato per &ldquo;{categoriaSelezionata}&rdquo;
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Una volta caricato, vedrai qui l&apos;anteprima reale del tuo PDF con i campi base (Nome e Cognome, Data e Luogo, Matricola <span className="font-mono text-amber-300">{prossimaMatricolaPreview}</span>) e gli eventuali campi personalizzati posizionabili al millimetro.
                </p>
              </div>
              <button
                type="button"
                disabled={caricamentoPdf}
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs uppercase flex items-center gap-2 shadow-lg cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>Seleziona File PDF</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* GALLERIA RIUTILIZZABILE LOGHI & FOTO PER I MODELLI PDF ATTESTATO */}
      <div className="bg-slate-950 rounded-2xl border border-slate-800 p-4 space-y-3 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-emerald-400 shrink-0" />
              <h4 className="text-sm font-black uppercase tracking-wide text-white">
                Galleria Loghi &amp; Foto Attestati
              </h4>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-slate-300">
                {galleria.length} {galleria.length === 1 ? 'file' : 'file'}
                {galleria.length > 0 ? ` • ${formattaPesoKb(galleriaTotaleBytes)} totali` : ''}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Tutti i loghi e le foto caricati nei campi personalizzati vengono compressi automaticamente (leggeri ma nitidi per i PDF) e raccolti qui per essere riutilizzati in qualsiasi modello attestato.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={galleriaFileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleCaricaImmaginiGalleria(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={uploadingGalleria}
              onClick={() => galleriaFileInputRef.current?.click()}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase flex items-center gap-1.5 shadow cursor-pointer"
            >
              {uploadingGalleria ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span>{uploadingGalleria ? 'Compressione...' : 'Carica Logo / Foto'}</span>
            </button>
          </div>
        </div>

        {galleriaErrore && (
          <div className="bg-red-950/60 border border-red-700/60 text-red-200 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{galleriaErrore}</span>
          </div>
        )}

        {galleria.length === 0 ? (
          <div className="border-2 border-dashed border-slate-800 rounded-xl p-6 text-center space-y-1.5">
            <ImageIcon className="w-7 h-7 mx-auto text-slate-600" />
            <div className="text-xs font-bold text-slate-300">
              Nessun logo o foto nella galleria
            </div>
            <p className="text-[11px] text-slate-500">
              Carica qui un logo o una foto (PNG, JPG o WEBP), oppure aggiungi un campo <strong className="text-slate-300">Logo / Foto</strong> nel modello sopra.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {galleria.map((asset) => {
              const isAssigned = campoCustomAttivo?.tipoInput === 'immagine' && campoCustomAttivo.galleriaAssetId === asset.id;
              const isRenaming = renameAssetId === asset.id;
              const isConfirmDelete = deleteConfirmId === asset.id;
              return (
                <div
                  key={asset.id}
                  className={`rounded-xl border p-2.5 bg-slate-900/90 flex flex-col justify-between gap-2 transition-all ${
                    isAssigned ? 'border-emerald-400 ring-1 ring-emerald-400/40' : 'border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setPreviewAsset(asset)}
                    title={`Anteprima "${asset.nome}"`}
                    className="aspect-[4/3] w-full rounded-lg bg-white border border-slate-700 hover:border-emerald-400 p-1.5 flex items-center justify-center overflow-hidden relative group cursor-pointer transition-colors"
                  >
                    <img
                      src={asset.dataUrl}
                      alt={asset.nome}
                      className="max-w-full max-h-full object-contain"
                    />
                    <span className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/45 flex items-center justify-center transition-colors">
                      <span className="opacity-0 group-hover:opacity-100 transition-opacity p-1.5 rounded-full bg-slate-950/85 text-emerald-300 border border-emerald-400/50">
                        <Eye className="w-4 h-4" />
                      </span>
                    </span>
                  </button>

                  <div className="space-y-1 min-w-0">
                    {isRenaming ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={renameAssetVal}
                          onChange={(e) => setRenameAssetVal(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRinominaAssetGalleria(asset.id);
                            if (e.key === 'Escape') setRenameAssetId(null);
                          }}
                          autoFocus
                          className="w-full px-1.5 py-1 rounded bg-slate-950 border border-indigo-400 text-[11px] text-white font-semibold"
                        />
                        <button
                          type="button"
                          onClick={() => handleRinominaAssetGalleria(asset.id)}
                          className="p-1 rounded bg-emerald-600 text-white cursor-pointer"
                          title="Conferma nome"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenameAssetId(null)}
                          className="p-1 rounded bg-slate-800 text-slate-300 cursor-pointer"
                          title="Annulla"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="text-[11px] font-bold text-white truncate" title={asset.nome}>
                        {asset.nome}
                      </div>
                    )}
                    <div className="text-[10px] font-mono text-slate-400">
                      {formattaPesoKb(asset.sizeBytes)} • {asset.width}×{asset.height}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    {campoCustomAttivo?.tipoInput === 'immagine' && (
                      <button
                        type="button"
                        onClick={() =>
                          aggiornaMetaCampoCustom(campoCustomAttivo.id, {
                            galleriaAssetId: asset.id
                          })
                        }
                        className={`flex-1 px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer transition-colors ${
                          isAssigned
                            ? 'bg-emerald-600/30 text-emerald-200 border border-emerald-400/50'
                            : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                        }`}
                      >
                        {isAssigned ? 'In uso' : 'Usa'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setPreviewAsset(asset)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-emerald-700 text-emerald-300 hover:text-white cursor-pointer transition-colors"
                      title="Anteprima immagine"
                    >
                      <Eye className="w-3 h-3" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setRenameAssetId(asset.id);
                        setRenameAssetVal(asset.nome);
                        setDeleteConfirmId(null);
                      }}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                      title="Rinomina"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>

                    {isConfirmDelete ? (
                      <button
                        type="button"
                        onClick={() => handleEliminaAssetGalleria(asset.id)}
                        className="px-2 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[10px] font-black cursor-pointer"
                        title="Conferma eliminazione definitiva"
                      >
                        Conferma
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteConfirmId(asset.id);
                          setRenameAssetId(null);
                        }}
                        className="p-1.5 rounded-lg bg-red-950/70 hover:bg-red-900 text-red-300 border border-red-800/50 cursor-pointer"
                        title="Elimina dalla galleria"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modale Anteprima Immagine Galleria */}
      {previewAsset && (
        <div
          className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewAsset(null)}
        >
          <div
            className="bg-slate-950 border border-slate-700 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-800 bg-slate-900/90">
              <div className="min-w-0 flex items-center gap-2.5">
                <ImageIcon className="w-5 h-5 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <h4 className="text-sm font-black text-white truncate">{previewAsset.nome}</h4>
                  <div className="text-[11px] text-slate-400 font-mono">
                    {previewAsset.mimeType === 'image/jpeg' ? 'JPEG' : 'PNG'} • {previewAsset.width}×{previewAsset.height}px • {formattaPesoKb(previewAsset.sizeBytes)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewAsset(null)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                aria-label="Chiudi anteprima"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 bg-slate-900 flex items-center justify-center min-h-[260px] max-h-[65vh] overflow-auto">
              <div className="rounded-xl bg-white border border-slate-700 p-4 shadow-inner flex items-center justify-center max-w-full">
                <img
                  src={previewAsset.dataUrl}
                  alt={previewAsset.nome}
                  className="max-w-full max-h-[55vh] object-contain"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3 border-t border-slate-800 bg-slate-950">
              {campoCustomAttivo?.tipoInput === 'immagine' && (
                <button
                  type="button"
                  onClick={() => {
                    aggiornaMetaCampoCustom(campoCustomAttivo.id, {
                      galleriaAssetId: previewAsset.id
                    });
                    setPreviewAsset(null);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black uppercase cursor-pointer"
                >
                  Usa nel campo attivo
                </button>
              )}
              <a
                href={previewAsset.dataUrl}
                download={`${previewAsset.nome.replace(/[^a-zA-Z0-9._-]+/g, '_')}.${previewAsset.mimeType === 'image/jpeg' ? 'jpg' : 'png'}`}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Scarica</span>
              </a>
              <button
                type="button"
                onClick={() => setPreviewAsset(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold uppercase cursor-pointer"
              >
                Chiudi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
