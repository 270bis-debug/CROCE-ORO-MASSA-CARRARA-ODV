import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Car,
  Download,
  Eye,
  FileText,
  Loader2,
  PlusCircle,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CategoriaDocumentoMezzo, DocumentoMezzoMeta, MezzoFlotta } from '../../types/adminTypes';
import {
  CATEGORIE_DOCUMENTO_MEZZO,
  deleteDocumentoMezzo,
  formattaPesoDocumento,
  getDocumentoMezzoObjectUrl,
  scaricaDocumentoMezzo,
  uploadDocumentoMezzoPdf,
  useDocumentiMezzi,
} from '../../utils/documentiMezziStore';

const BADGE_CATEGORIA: Record<CategoriaDocumentoMezzo, string> = {
  'Libretto di Circolazione': 'bg-amber-950 text-amber-300 border-amber-500/50',
  'Assicurazione / Polizza': 'bg-emerald-950 text-emerald-300 border-emerald-500/50',
  Revisione: 'bg-sky-950 text-sky-300 border-sky-500/50',
  Bollo: 'bg-purple-950 text-purple-300 border-purple-500/50',
  'Omologazione / Allestimento': 'bg-indigo-950 text-indigo-300 border-indigo-500/50',
  'Manuale / Scheda Tecnica': 'bg-cyan-950 text-cyan-300 border-cyan-500/50',
  'Altro Documento': 'bg-slate-900 text-slate-300 border-slate-700',
};

function formatDataIt(iso?: string): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export const ModalAnteprimaDocumentoMezzo: React.FC<{
  documento: DocumentoMezzoMeta;
  onChiudi: () => void;
}> = ({ documento, onChiudi }) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let revokeFn: (() => void) | null = null;
    setLoading(true);
    setErrore(null);
    getDocumentoMezzoObjectUrl(documento.id)
      .then(({ url, revoke }) => {
        if (!active) {
          if (revoke) URL.revokeObjectURL(url);
          return;
        }
        setObjectUrl(url);
        if (revoke) revokeFn = () => URL.revokeObjectURL(url);
      })
      .catch((err: any) => {
        if (active) setErrore(err?.message || 'Impossibile aprire l’anteprima del PDF.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onChiudi();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKey);
      if (revokeFn) revokeFn();
    };
  }, [documento.id, onChiudi]);

  return (
    <div
      className="fixed inset-0 z-[90] bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 animate-in fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onChiudi();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border-2 border-amber-500/50 rounded-3xl w-full max-w-5xl h-[90vh] flex flex-col overflow-hidden shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-black text-white truncate">{documento.titolo}</h3>
              <p className="text-[11px] text-slate-400 truncate">
                {documento.mezzoSigla}
                {documento.mezzoTarga ? ` (${documento.mezzoTarga})` : ''} · {documento.categoria} ·{' '}
                {formattaPesoDocumento(documento.sizeBytes)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void scaricaDocumentoMezzo(documento)}
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Scarica</span>
            </button>
            <button
              type="button"
              onClick={onChiudi}
              className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
              title="Chiudi (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex-1 bg-slate-950 relative">
          {loading ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
              <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
              <span>Caricamento PDF...</span>
            </div>
          ) : errore ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-red-300 text-xs p-6 text-center">
              <AlertTriangle className="w-8 h-8 text-red-400" />
              <span className="font-bold">{errore}</span>
            </div>
          ) : objectUrl ? (
            <iframe
              src={objectUrl}
              title={documento.titolo}
              className="w-full h-full border-0 bg-white"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
};

interface SezioneDocumentiSingoloMezzoProps {
  mezzo: MezzoFlotta;
  operatoreCorrente?: string;
  onNotifica?: (msg: string) => void;
  compact?: boolean;
}

export const SezioneDocumentiSingoloMezzo: React.FC<SezioneDocumentiSingoloMezzoProps> = ({
  mezzo,
  operatoreCorrente,
  onNotifica,
  compact = false,
}) => {
  const { items: tuttiDoc } = useDocumentiMezzi();
  const docsMezzo = useMemo(
    () => tuttiDoc.filter((d) => d.mezzoId === mezzo.id),
    [tuttiDoc, mezzo.id]
  );

  const [categoria, setCategoria] = useState<CategoriaDocumentoMezzo>('Libretto di Circolazione');
  const [titolo, setTitolo] = useState('');
  const [scadenza, setScadenza] = useState('');
  const [note, setNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const [confermaEliminaId, setConfermaEliminaId] = useState<string | null>(null);
  const [anteprimaDoc, setAnteprimaDoc] = useState<DocumentoMezzoMeta | null>(null);

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrore(null);
    setUploading(true);
    try {
      const saved = await uploadDocumentoMezzoPdf({
        file,
        mezzo,
        categoria,
        titolo: titolo.trim() || undefined,
        note: note.trim() || undefined,
        scadenza: scadenza || undefined,
        uploadedBy: operatoreCorrente,
      });
      setTitolo('');
      setScadenza('');
      setNote('');
      onNotifica?.(`PDF "${saved.titolo}" aggiunto al mezzo ${mezzo.sigla} e archiviato in Documenti Mezzi.`);
    } catch (err: any) {
      setErrore(err?.message || 'Errore durante il caricamento del PDF.');
    } finally {
      setUploading(false);
    }
  };

  const handleElimina = async (doc: DocumentoMezzoMeta) => {
    try {
      await deleteDocumentoMezzo(doc.id);
      setConfermaEliminaId(null);
      onNotifica?.(`Documento "${doc.titolo}" rimosso dal mezzo ${mezzo.sigla}.`);
    } catch (err: any) {
      setErrore(err?.message || 'Errore durante l’eliminazione del documento.');
    }
  };

  return (
    <div className={`${compact ? 'p-3.5' : 'p-4'} rounded-2xl bg-slate-950 border border-sky-500/35 space-y-3`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 text-slate-200 font-bold text-xs">
          <FileText className="w-4 h-4 text-sky-400 shrink-0" />
          <span>Documenti PDF del Mezzo (Libretto &amp; Allegati)</span>
          <span className="px-2 py-0.5 rounded-full bg-sky-950 border border-sky-500/40 text-sky-300 text-[10px] font-mono font-black">
            {docsMezzo.length}
          </span>
        </div>
      </div>

      <p className="text-[10.5px] text-slate-400 leading-snug">
        Carica il libretto di circolazione o altri documenti importanti in formato PDF (max 15 MB). Saranno automaticamente raggruppati anche nella sottosezione <strong className="text-sky-300">Documenti Mezzi</strong>.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <select
          value={categoria}
          onChange={(e) => setCategoria(e.target.value as CategoriaDocumentoMezzo)}
          className="p-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:outline-none focus:border-sky-500 cursor-pointer"
        >
          {CATEGORIE_DOCUMENTO_MEZZO.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={titolo}
          onChange={(e) => setTitolo(e.target.value)}
          placeholder="Titolo (es. Libretto aggiornato 2026)"
          className="p-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:outline-none focus:border-sky-500"
        />
        <input
          type="date"
          value={scadenza}
          onChange={(e) => setScadenza(e.target.value)}
          title="Scadenza opzionale"
          className="p-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-sky-500"
        />
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Note opzionali..."
          className="p-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:outline-none focus:border-sky-500"
        />
      </div>

      <label
        className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-sky-600/20 hover:bg-sky-600/30 border border-dashed border-sky-500/60 text-sky-200 font-bold text-xs cursor-pointer transition-colors ${
          uploading ? 'opacity-60 pointer-events-none' : ''
        }`}
      >
        {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
        <span>{uploading ? 'Caricamento PDF in corso...' : 'Seleziona e Carica File PDF'}</span>
        <input type="file" accept="application/pdf,.pdf" onChange={handleUploadFile} className="hidden" />
      </label>

      {errore && (
        <div className="text-[11px] text-red-300 bg-red-950/60 border border-red-700/60 px-2.5 py-1.5 rounded-lg font-semibold flex items-start gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-400" />
          <span>{errore}</span>
        </div>
      )}

      {docsMezzo.length > 0 ? (
        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
          {docsMezzo.map((d) => (
            <div
              key={d.id}
              className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-900 border border-slate-800"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-bold uppercase border ${BADGE_CATEGORIA[d.categoria] || BADGE_CATEGORIA['Altro Documento']}`}>
                    {d.categoria}
                  </span>
                  <span className="text-xs font-bold text-white truncate">{d.titolo}</span>
                </div>
                <div className="text-[10px] text-slate-400 truncate mt-0.5">
                  {d.nomeFile} · {formattaPesoDocumento(d.sizeBytes)}
                  {d.scadenza ? ` · Scad. ${formatDataIt(d.scadenza)}` : ''}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setAnteprimaDoc(d)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-sky-800 text-sky-300 hover:text-white cursor-pointer"
                  title="Visualizza PDF"
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void scaricaDocumentoMezzo(d)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-amber-600 text-amber-300 hover:text-slate-950 cursor-pointer"
                  title="Scarica PDF"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                {confermaEliminaId === d.id ? (
                  <button
                    type="button"
                    onClick={() => void handleElimina(d)}
                    className="px-2 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[10px] font-black cursor-pointer"
                  >
                    Conferma
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfermaEliminaId(d.id)}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-900 text-red-400 cursor-pointer"
                    title="Elimina PDF"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-[11px] text-slate-500 italic text-center py-2">
          Nessun documento PDF ancora caricato per questo mezzo.
        </div>
      )}

      {anteprimaDoc && (
        <ModalAnteprimaDocumentoMezzo documento={anteprimaDoc} onChiudi={() => setAnteprimaDoc(null)} />
      )}
    </div>
  );
};

export const ModalDocumentiSingoloMezzo: React.FC<{
  mezzo: MezzoFlotta;
  operatoreCorrente?: string;
  onNotifica?: (msg: string) => void;
  onChiudi: () => void;
}> = ({ mezzo, operatoreCorrente, onNotifica, onChiudi }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onChiudi();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onChiudi]);

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onChiudi();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border-2 border-sky-500/50 rounded-3xl w-full max-w-2xl p-5 shadow-2xl space-y-3.5 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-950 border border-sky-500/50 text-sky-400 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-white uppercase truncate">
                Documenti Mezzo {mezzo.sigla}
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                {mezzo.modello} · Targa <span className="font-mono text-slate-200">{mezzo.targa}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onChiudi}
            className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <SezioneDocumentiSingoloMezzo
          mezzo={mezzo}
          operatoreCorrente={operatoreCorrente}
          onNotifica={onNotifica}
        />
      </div>
    </div>
  );
};

interface PannelloDocumentiMezziProps {
  mezzi: MezzoFlotta[];
  operatoreCorrente?: string;
  onNotifica?: (msg: string) => void;
  filtroMezzoIniziale?: string;
}

export const PannelloDocumentiMezzi: React.FC<PannelloDocumentiMezziProps> = ({
  mezzi,
  operatoreCorrente,
  onNotifica,
  filtroMezzoIniziale = 'tutti',
}) => {
  const { items, loading } = useDocumentiMezzi();
  const [ricerca, setRicerca] = useState('');
  const [filtroMezzoId, setFiltroMezzoId] = useState<string>(filtroMezzoIniziale);
  const [filtroCategoria, setFiltroCategoria] = useState<string>('tutte');
  const [modaleCaricaAperta, setModaleCaricaAperta] = useState(false);
  const [uploadMezzoId, setUploadMezzoId] = useState<string>(mezzi[0]?.id || '');
  const [uploadCategoria, setUploadCategoria] = useState<CategoriaDocumentoMezzo>('Libretto di Circolazione');
  const [uploadTitolo, setUploadTitolo] = useState('');
  const [uploadScadenza, setUploadScadenza] = useState('');
  const [uploadNote, setUploadNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadErrore, setUploadErrore] = useState<string | null>(null);
  const [anteprimaDoc, setAnteprimaDoc] = useState<DocumentoMezzoMeta | null>(null);
  const [confermaEliminaId, setConfermaEliminaId] = useState<string | null>(null);

  useEffect(() => {
    setFiltroMezzoId(filtroMezzoIniziale);
  }, [filtroMezzoIniziale]);

  useEffect(() => {
    if (!uploadMezzoId && mezzi[0]?.id) {
      setUploadMezzoId(mezzi[0].id);
    }
  }, [mezzi, uploadMezzoId]);

  const docsFiltrati = useMemo(() => {
    const q = ricerca.trim().toLowerCase();
    return items.filter((d) => {
      if (filtroMezzoId !== 'tutti' && d.mezzoId !== filtroMezzoId) return false;
      if (filtroCategoria !== 'tutte' && d.categoria !== filtroCategoria) return false;
      if (!q) return true;
      return (
        (d.mezzoSigla || '').toLowerCase().includes(q) ||
        (d.mezzoTarga || '').toLowerCase().includes(q) ||
        (d.mezzoModello || '').toLowerCase().includes(q) ||
        (d.titolo || '').toLowerCase().includes(q) ||
        (d.nomeFile || '').toLowerCase().includes(q) ||
        (d.categoria || '').toLowerCase().includes(q) ||
        (d.note || '').toLowerCase().includes(q)
      );
    });
  }, [items, ricerca, filtroMezzoId, filtroCategoria]);

  const gruppiPerMezzo = useMemo(() => {
    const map = new Map<string, { mezzoId: string; sigla: string; targa?: string; modello?: string; docs: DocumentoMezzoMeta[] }>();
    for (const d of docsFiltrati) {
      const existing = map.get(d.mezzoId);
      const mezzoLive = mezzi.find((m) => m.id === d.mezzoId);
      if (existing) {
        existing.docs.push(d);
      } else {
        map.set(d.mezzoId, {
          mezzoId: d.mezzoId,
          sigla: mezzoLive?.sigla || d.mezzoSigla,
          targa: mezzoLive?.targa || d.mezzoTarga,
          modello: mezzoLive?.modello || d.mezzoModello,
          docs: [d],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.sigla.localeCompare(b.sigla, 'it'));
  }, [docsFiltrati, mezzi]);

  const numeroLibretti = items.filter((d) => d.categoria === 'Libretto di Circolazione').length;
  const mezziConDocumenti = new Set(items.map((d) => d.mezzoId)).size;

  const handleUploadFromModal = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const mezzoSel = mezzi.find((m) => m.id === uploadMezzoId);
    if (!mezzoSel) {
      setUploadErrore('Seleziona un mezzo prima di caricare il PDF.');
      return;
    }
    setUploadErrore(null);
    setUploading(true);
    try {
      const saved = await uploadDocumentoMezzoPdf({
        file,
        mezzo: mezzoSel,
        categoria: uploadCategoria,
        titolo: uploadTitolo.trim() || undefined,
        note: uploadNote.trim() || undefined,
        scadenza: uploadScadenza || undefined,
        uploadedBy: operatoreCorrente,
      });
      setUploadTitolo('');
      setUploadScadenza('');
      setUploadNote('');
      setModaleCaricaAperta(false);
      onNotifica?.(`Documento "${saved.titolo}" caricato per il mezzo ${mezzoSel.sigla}.`);
    } catch (err: any) {
      setUploadErrore(err?.message || 'Errore durante il caricamento del PDF.');
    } finally {
      setUploading(false);
    }
  };

  const handleEliminaDoc = async (doc: DocumentoMezzoMeta) => {
    try {
      await deleteDocumentoMezzo(doc.id);
      setConfermaEliminaId(null);
      onNotifica?.(`Documento "${doc.titolo}" eliminato.`);
    } catch (err: any) {
      onNotifica?.(err?.message || 'Impossibile eliminare il documento.');
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 flex items-center justify-between">
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-400">Totale Documenti PDF</span>
            <div className="text-xl font-black text-sky-400 font-mono mt-0.5">{items.length}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-950/80 border border-sky-500/40 text-sky-400 flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 flex items-center justify-between">
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-400">Libretti di Circolazione</span>
            <div className="text-xl font-black text-amber-400 font-mono mt-0.5">{numeroLibretti}</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-950/80 border border-amber-500/40 text-amber-400 flex items-center justify-center">
            <Car className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 flex items-center justify-between">
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-400">Mezzi con Documenti</span>
            <div className="text-xl font-black text-emerald-400 font-mono mt-0.5">
              {mezziConDocumenti} / {mezzi.length}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-400 flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Header */}
      <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-black text-white uppercase flex items-center gap-2">
            <FileText className="w-4 h-4 text-sky-400" />
            <span>Archivio Documenti Mezzi (PDF)</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Tutti i libretti di circolazione e gli altri documenti PDF caricati nelle schede dei singoli mezzi, raggruppati per veicolo.
          </p>
        </div>
        <button
          type="button"
          disabled={mezzi.length === 0}
          onClick={() => {
            setUploadErrore(null);
            setModaleCaricaAperta(true);
          }}
          className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-black text-xs uppercase flex items-center gap-1.5 shadow-md active:scale-95 cursor-pointer shrink-0"
        >
          <PlusCircle className="w-4 h-4" />
          <span>Carica Documento PDF</span>
        </button>
      </div>

      {/* Ricerca e Filtri */}
      <div className="bg-slate-950 p-3.5 rounded-2xl border border-slate-800 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={ricerca}
            onChange={(e) => setRicerca(e.target.value)}
            placeholder="Cerca per sigla, targa, modello, titolo documento o nome file..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-sky-500"
          />
        </div>
        <select
          value={filtroMezzoId}
          onChange={(e) => setFiltroMezzoId(e.target.value)}
          className="p-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-sky-500 cursor-pointer"
        >
          <option value="tutti">Tutti i mezzi</option>
          {mezzi.map((m) => (
            <option key={m.id} value={m.id}>
              {m.sigla} — {m.targa} ({m.modello})
            </option>
          ))}
        </select>
        <select
          value={filtroCategoria}
          onChange={(e) => setFiltroCategoria(e.target.value)}
          className="p-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-sky-500 cursor-pointer"
        >
          <option value="tutte">Tutte le categorie</option>
          {CATEGORIE_DOCUMENTO_MEZZO.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* Elenco raggruppato per mezzo */}
      {loading ? (
        <div className="bg-slate-950 rounded-2xl border border-slate-800 p-10 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
          <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
          <span>Caricamento documenti dei mezzi...</span>
        </div>
      ) : gruppiPerMezzo.length === 0 ? (
        <div className="bg-slate-950 rounded-2xl border border-slate-800 p-10 text-center space-y-2">
          <FileText className="w-10 h-10 text-slate-600 mx-auto" />
          <p className="text-sm font-bold text-slate-300">Nessun documento PDF presente</p>
          <p className="text-xs text-slate-500">
            Carica un libretto o altro PDF dalla scheda di un mezzo nella sezione Flotta Mezzi oppure dal pulsante qui sopra.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {gruppiPerMezzo.map((gruppo) => (
            <div key={gruppo.mezzoId} className="bg-slate-950 rounded-2xl border border-slate-800 overflow-hidden shadow-lg">
              <div className="px-4 py-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono font-black text-sm text-amber-400 bg-slate-950 px-2.5 py-1 rounded-xl border border-amber-500/40">
                    {gruppo.sigla}
                  </span>
                  <div>
                    <div className="text-xs font-black text-white">{gruppo.modello || 'Veicolo associativo'}</div>
                    {gruppo.targa && (
                      <div className="text-[10.5px] font-mono text-slate-400">Targa: {gruppo.targa}</div>
                    )}
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-sky-950 border border-sky-500/40 text-sky-300 text-[10px] font-black uppercase">
                  {gruppo.docs.length} {gruppo.docs.length === 1 ? 'documento' : 'documenti'}
                </span>
              </div>

              <div className="divide-y divide-slate-800/80">
                {gruppo.docs.map((d) => (
                  <div
                    key={d.id}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-900/50 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-300 flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${BADGE_CATEGORIA[d.categoria] || BADGE_CATEGORIA['Altro Documento']}`}>
                            {d.categoria}
                          </span>
                          <span className="text-xs font-black text-white">{d.titolo}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 flex flex-wrap gap-x-3 gap-y-0.5">
                          <span className="truncate max-w-xs">{d.nomeFile}</span>
                          <span className="font-mono">{formattaPesoDocumento(d.sizeBytes)}</span>
                          {d.scadenza && (
                            <span className="flex items-center gap-1 text-amber-300 font-mono">
                              <Calendar className="w-3 h-3" />
                              Scad. {formatDataIt(d.scadenza)}
                            </span>
                          )}
                          {d.uploadedBy && <span>Caricato da {d.uploadedBy}</span>}
                        </div>
                        {d.note && <div className="text-[11px] text-slate-300 italic">{d.note}</div>}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() => setAnteprimaDoc(d)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-sky-700 text-sky-200 hover:text-white text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                        title="Visualizza PDF"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Apri</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void scaricaDocumentoMezzo(d)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-amber-500 text-amber-300 hover:text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                        title="Scarica PDF"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Scarica</span>
                      </button>
                      {confermaEliminaId === d.id ? (
                        <button
                          type="button"
                          onClick={() => void handleEliminaDoc(d)}
                          className="px-2.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black cursor-pointer"
                        >
                          Conferma
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfermaEliminaId(d.id)}
                          className="p-1.5 rounded-xl bg-slate-800 hover:bg-red-900 text-red-400 cursor-pointer"
                          title="Elimina documento"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modale carica nuovo documento PDF */}
      {modaleCaricaAperta && (
        <div
          className="fixed inset-0 z-[75] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModaleCaricaAperta(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border-2 border-sky-500/50 rounded-3xl w-full max-w-lg p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Upload className="w-5 h-5 text-sky-400" />
                <h3 className="text-sm font-black text-white uppercase">Carica Documento PDF Mezzo</h3>
              </div>
              <button
                type="button"
                onClick={() => setModaleCaricaAperta(false)}
                className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Mezzo *</label>
                <select
                  value={uploadMezzoId}
                  onChange={(e) => setUploadMezzoId(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white cursor-pointer"
                >
                  {mezzi.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.sigla} — {m.targa} ({m.modello})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Categoria *</label>
                <select
                  value={uploadCategoria}
                  onChange={(e) => setUploadCategoria(e.target.value as CategoriaDocumentoMezzo)}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white cursor-pointer"
                >
                  {CATEGORIE_DOCUMENTO_MEZZO.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Titolo Documento</label>
                <input
                  type="text"
                  value={uploadTitolo}
                  onChange={(e) => setUploadTitolo(e.target.value)}
                  placeholder="es. Libretto di circolazione fronte/retro"
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Scadenza (opzionale)</label>
                  <input
                    type="date"
                    value={uploadScadenza}
                    onChange={(e) => setUploadScadenza(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Note (opzionale)</label>
                  <input
                    type="text"
                    value={uploadNote}
                    onChange={(e) => setUploadNote(e.target.value)}
                    placeholder="Eventuali dettagli..."
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </div>
              </div>

              {uploadErrore && (
                <div className="bg-red-950/70 border border-red-500/50 text-red-200 px-3 py-2 rounded-xl font-bold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{uploadErrore}</span>
                </div>
              )}

              <label
                className={`flex flex-col items-center justify-center gap-1.5 p-5 rounded-2xl border-2 border-dashed border-sky-500/50 bg-slate-950 hover:border-sky-400 text-sky-200 font-bold cursor-pointer transition-colors ${
                  uploading ? 'opacity-60 pointer-events-none' : ''
                }`}
              >
                {uploading ? (
                  <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
                ) : (
                  <Upload className="w-6 h-6 text-sky-400" />
                )}
                <span>{uploading ? 'Caricamento PDF in corso...' : 'Seleziona File PDF (max 15 MB)'}</span>
                <input type="file" accept="application/pdf,.pdf" onChange={handleUploadFromModal} className="hidden" />
              </label>
            </div>
          </div>
        </div>
      )}

      {anteprimaDoc && (
        <ModalAnteprimaDocumentoMezzo documento={anteprimaDoc} onChiudi={() => setAnteprimaDoc(null)} />
      )}
    </div>
  );
};
