import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Upload,
  Eye,
  Download,
  Trash2,
  Pencil,
  Check,
  X,
  RefreshCw,
  Search,
  Loader2,
  AlertTriangle,
  Info,
  FolderOpen
} from 'lucide-react';
import { PdfCanvasViewer } from '../common/PdfCanvasViewer';
import { ModelloAttestatoCategoria, PrestampatoAttestatoArchivio } from '../../types/adminTypes';
import {
  EVENTO_MODELLI_ATTESTATI_UPDATED,
  getModelliAttestatiCategoria
} from '../../utils/modelliAttestatiStore';
import {
  EVENTO_PRESTAMPATI_ATTESTATI_UPDATED,
  archiviaPrestampatoSeNuovo,
  caricaPrestampatoArchivioBytes,
  eliminaPrestampatoArchivio,
  formattaPesoPdf,
  getPrestampatiAttestati,
  normalizzaNomeFilePdf,
  rinominaPrestampatoArchivio,
  sincronizzaPrestampatiDaModelli
} from '../../utils/prestampatiAttestatiStore';
import { eseguiDownloadSicuroPDF } from '../../utils/pdfAttestatoCorso';
import { realtime } from '../../services/realtime';

interface PannelloPrestampatiAttestatiProps {
  operatoreCorrente?: string;
  onAvviso?: (messaggio: string) => void;
}

export const PannelloPrestampatiAttestati: React.FC<PannelloPrestampatiAttestatiProps> = ({
  operatoreCorrente = 'Amministratore',
  onAvviso
}) => {
  const [lista, setLista] = useState<PrestampatoAttestatoArchivio[]>(() => getPrestampatiAttestati());
  const [mappaModelli, setMappaModelli] = useState<Record<string, ModelloAttestatoCategoria>>(() =>
    getModelliAttestatiCategoria()
  );
  const [ricerca, setRicerca] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [avvisoLocale, setAvvisoLocale] = useState<{ tipo: 'info' | 'error'; testo: string } | null>(null);

  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Stato anteprima modale PDF pulito
  const [previewItem, setPreviewItem] = useState<PrestampatoAttestatoArchivio | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewBytes, setPreviewBytes] = useState<Uint8Array | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cleanupPreviewUrl = () => {
    if (previewUrlRef.current) {
      try {
        URL.revokeObjectURL(previewUrlRef.current);
      } catch {}
      previewUrlRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cleanupPreviewUrl();
    };
  }, []);

  const eseguiSincronizzazione = async (silenziosa = false) => {
    setSyncing(true);
    if (!silenziosa) setAvvisoLocale(null);
    try {
      const modelli = getModelliAttestatiCategoria();
      setMappaModelli(modelli);
      const res = await sincronizzaPrestampatiDaModelli(
        modelli,
        realtime.getApiBaseUrl(),
        operatoreCorrente
      );
      setLista(res.lista);
      if (res.aggiunti > 0) {
        realtime.syncPrestampatiAttestati(res.lista, res.updatedAt);
        const msg =
          res.aggiunti === 1
            ? '1 nuovo PDF prestampato pulito salvato automaticamente in archivio.'
            : `${res.aggiunti} nuovi PDF prestampati puliti salvati automaticamente in archivio.`;
        onAvviso?.(msg);
        if (!silenziosa) {
          setAvvisoLocale({ tipo: 'info', testo: msg });
        }
      } else if (!silenziosa) {
        setAvvisoLocale({
          tipo: 'info',
          testo: 'Tutti i PDF prestampati già presenti nei modelli sono già archiviati (nessun nuovo file).'
        });
      }
    } finally {
      setSyncing(false);
    }
  };

  // All'apertura sincronizza automaticamente i PDF puliti dai modelli esistenti e resta in ascolto live
  useEffect(() => {
    void eseguiSincronizzazione(true);
    const onPrestampatiUpdated = () => {
      setLista(getPrestampatiAttestati());
    };
    const onModelliUpdated = () => {
      const fresh = getModelliAttestatiCategoria();
      setMappaModelli(fresh);
      void sincronizzaPrestampatiDaModelli(fresh, realtime.getApiBaseUrl(), operatoreCorrente).then(
        (res) => {
          setLista(res.lista);
          if (res.aggiunti > 0) {
            realtime.syncPrestampatiAttestati(res.lista, res.updatedAt);
          }
        }
      );
    };
    window.addEventListener(EVENTO_PRESTAMPATI_ATTESTATI_UPDATED, onPrestampatiUpdated);
    window.addEventListener(EVENTO_MODELLI_ATTESTATI_UPDATED, onModelliUpdated);
    return () => {
      window.removeEventListener(EVENTO_PRESTAMPATI_ATTESTATI_UPDATED, onPrestampatiUpdated);
      window.removeEventListener(EVENTO_MODELLI_ATTESTATI_UPDATED, onModelliUpdated);
    };
  }, [operatoreCorrente]);

  // Chiudi anteprima con tasto Esc
  useEffect(() => {
    if (!previewItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        chiudiAnteprima();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewItem]);

  // Mappa nome file normalizzato -> elenco categorie corso che lo utilizzano
  const categoriePerNomeFile = useMemo(() => {
    const map = new Map<string, string[]>();
    Object.values(mappaModelli || {}).forEach((mod) => {
      if (!mod?.hasPdfFile || !mod.fileName) return;
      const key = normalizzaNomeFilePdf(mod.fileName);
      const arr = map.get(key) || [];
      if (!arr.includes(mod.tipologia)) arr.push(mod.tipologia);
      map.set(key, arr);
    });
    return map;
  }, [mappaModelli]);

  const listaFiltrata = useMemo(() => {
    const q = ricerca.trim().toLowerCase();
    if (!q) return lista;
    return lista.filter((item) => {
      const cats = categoriePerNomeFile.get(normalizzaNomeFilePdf(item.fileName)) || [];
      return (
        item.fileName.toLowerCase().includes(q) ||
        (item.tipologiaOrigine || '').toLowerCase().includes(q) ||
        cats.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [lista, ricerca, categoriePerNomeFile]);

  const totaleBytes = useMemo(
    () => lista.reduce((acc, item) => acc + (Number(item.fileSize) || 0), 0),
    [lista]
  );

  const apriAnteprima = async (item: PrestampatoAttestatoArchivio) => {
    cleanupPreviewUrl();
    setPreviewItem(item);
    setPreviewBlobUrl(null);
    setPreviewBytes(null);
    setPreviewError(null);
    setPreviewLoading(true);
    try {
      const bytes = await caricaPrestampatoArchivioBytes(item, realtime.getApiBaseUrl());
      if (!bytes || bytes.length < 100) {
        setPreviewError(
          'File PDF non disponibile nella cache locale o sul server. Ricaricalo dal modello del corso o dal pulsante "Carica PDF Pulito".'
        );
        return;
      }
      const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
        type: 'application/pdf'
      });
      const url = URL.createObjectURL(blob);
      previewUrlRef.current = url;
      setPreviewBytes(bytes);
      setPreviewBlobUrl(url);
    } catch (err: any) {
      setPreviewError(err?.message || 'Impossibile aprire l\'anteprima del PDF.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const chiudiAnteprima = () => {
    cleanupPreviewUrl();
    setPreviewItem(null);
    setPreviewBlobUrl(null);
    setPreviewBytes(null);
    setPreviewError(null);
    setPreviewLoading(false);
  };

  const handleScarica = async (item: PrestampatoAttestatoArchivio) => {
    setAvvisoLocale(null);
    const bytes =
      previewItem?.id === item.id && previewBytes
        ? previewBytes
        : await caricaPrestampatoArchivioBytes(item, realtime.getApiBaseUrl());
    if (!bytes || bytes.length < 100) {
      setAvvisoLocale({
        tipo: 'error',
        testo: `Impossibile scaricare "${item.fileName}": file non disponibile in cache locale o sul server.`
      });
      return;
    }
    eseguiDownloadSicuroPDF(bytes, item.fileName);
  };

  const handleUploadManuale = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setAvvisoLocale(null);
    const aggiuntiNomi: string[] = [];
    const saltatiNomi: string[] = [];
    const errori: string[] = [];

    try {
      let ultimaLista = lista;
      let ultimoTs = 0;

      for (const file of Array.from(files)) {
        try {
          const ab = await file.arrayBuffer();
          const bytes = new Uint8Array(ab);
          const res = await archiviaPrestampatoSeNuovo({
            fileName: file.name,
            pdfBytes: bytes,
            apiBaseUrl: realtime.getApiBaseUrl(),
            operatore: operatoreCorrente
          });
          ultimaLista = res.lista;
          ultimoTs = res.updatedAt;
          if (res.aggiunto) {
            aggiuntiNomi.push(res.item.fileName);
          } else {
            saltatiNomi.push(res.item.fileName);
          }
        } catch (err: any) {
          errori.push(`${file.name}: ${err?.message || 'errore lettura PDF'}`);
        }
      }

      setLista(ultimaLista);
      if (aggiuntiNomi.length > 0) {
        realtime.syncPrestampatiAttestati(ultimaLista, ultimoTs || Date.now());
      }

      const messaggi: string[] = [];
      if (aggiuntiNomi.length > 0) {
        messaggi.push(
          aggiuntiNomi.length === 1
            ? `"${aggiuntiNomi[0]}" aggiunto ai Prestampati Attestati.`
            : `${aggiuntiNomi.length} PDF aggiunti ai Prestampati Attestati.`
        );
      }
      if (saltatiNomi.length > 0) {
        messaggi.push(
          saltatiNomi.length === 1
            ? `"${saltatiNomi[0]}" non aggiunto perché già presente in elenco.`
            : `${saltatiNomi.length} file saltati perché già presenti con lo stesso nome.`
        );
      }
      if (errori.length > 0) {
        setAvvisoLocale({ tipo: 'error', testo: errori.join(' • ') });
      } else if (messaggi.length > 0) {
        const testo = messaggi.join(' ');
        setAvvisoLocale({ tipo: 'info', testo });
        onAvviso?.(testo);
      }
    } finally {
      setUploading(false);
    }
  };

  const handleRinomina = (id: string) => {
    const trimmed = renameVal.trim();
    if (!trimmed) {
      setRenameId(null);
      return;
    }
    const res = rinominaPrestampatoArchivio(id, trimmed, operatoreCorrente);
    if (!res.ok) {
      setAvvisoLocale({ tipo: 'error', testo: res.errore || 'Nome non valido o già presente.' });
      return;
    }
    setLista(res.lista);
    realtime.syncPrestampatiAttestati(res.lista, res.updatedAt);
    setRenameId(null);
    setRenameVal('');
    setAvvisoLocale(null);
  };

  const handleElimina = async (id: string) => {
    const res = await eliminaPrestampatoArchivio(id, realtime.getApiBaseUrl());
    setLista(res.lista);
    realtime.syncPrestampatiAttestati(res.lista, res.updatedAt);
    setDeleteConfirmId(null);
    if (previewItem?.id === id) chiudiAnteprima();
    onAvviso?.('File PDF rimosso dall\'archivio Prestampati Attestati.');
  };

  return (
    <div className="space-y-4">
      {/* Header / Barra Comandi */}
      <div className="bg-slate-950 rounded-2xl border border-slate-800 p-4 space-y-3 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <FolderOpen className="w-5 h-5 text-cyan-400 shrink-0" />
              <h3 className="text-base font-black uppercase tracking-wide text-white">
                Prestampati Attestati (File PDF Puliti)
              </h3>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-cyan-300">
                {lista.length} {lista.length === 1 ? 'PDF' : 'PDF'}
                {lista.length > 0 ? ` • ${formattaPesoPdf(totaleBytes)} totali` : ''}
              </span>
            </div>
            <p className="text-xs text-slate-400 max-w-3xl leading-relaxed">
              Qui vengono salvati <strong className="text-slate-200">in automatico</strong> tutti i file PDF prestampati caricati per i vari corsi e formazioni <strong className="text-slate-200">senza alcuna personalizzazione</strong> (senza nome, data, matricola, loghi o campi aggiuntivi). Se il nome del file è già presente in elenco, non viene creato alcun duplicato.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={syncing}
              onClick={() => void eseguiSincronizzazione(false)}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-500/40 font-black text-xs uppercase flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Sincronizzazione...' : 'Sincronizza da Modelli'}</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleUploadManuale(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-black text-xs uppercase flex items-center gap-1.5 shadow-lg cursor-pointer transition-colors"
            >
              {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              <span>{uploading ? 'Caricamento...' : 'Carica PDF Pulito'}</span>
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={ricerca}
            onChange={(e) => setRicerca(e.target.value)}
            placeholder="Cerca per nome file PDF o categoria corso..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-semibold focus:outline-none focus:border-cyan-400"
          />
        </div>

        {avvisoLocale && (
          <div
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 border ${
              avvisoLocale.tipo === 'error'
                ? 'bg-red-950/60 border-red-700/60 text-red-200'
                : 'bg-cyan-950/50 border-cyan-500/40 text-cyan-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {avvisoLocale.tipo === 'error' ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <Info className="w-4 h-4 shrink-0" />
              )}
              <span>{avvisoLocale.testo}</span>
            </div>
            <button
              type="button"
              onClick={() => setAvvisoLocale(null)}
              className="p-1 rounded hover:bg-white/10 cursor-pointer shrink-0"
              aria-label="Chiudi avviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Elenco PDF Prestampati */}
      {listaFiltrata.length === 0 ? (
        <div className="bg-slate-950 rounded-2xl border-2 border-dashed border-slate-800 p-10 text-center space-y-2">
          <FileText className="w-9 h-9 mx-auto text-slate-600" />
          <div className="text-sm font-black text-slate-200">
            {lista.length === 0
              ? 'Nessun PDF prestampato archiviato'
              : 'Nessun risultato per la ricerca inserita'}
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {lista.length === 0
              ? 'Carica un PDF prestampato nella sottosezione "Modelli PDF Prestampati & Matricole" (oppure direttamente qui sopra): comparirà automaticamente in questo archivio senza personalizzazioni.'
              : 'Prova a cambiare il testo di ricerca.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {listaFiltrata.map((item) => {
            const categorieAssociate =
              categoriePerNomeFile.get(normalizzaNomeFilePdf(item.fileName)) || [];
            const isRenaming = renameId === item.id;
            const isConfirmDelete = deleteConfirmId === item.id;
            const dataStr = new Date(item.createdAt).toLocaleDateString('it-IT', {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric'
            });

            return (
              <div
                key={item.id}
                className="bg-slate-950 rounded-2xl border border-slate-800 hover:border-cyan-500/40 p-4 flex flex-col justify-between gap-3 shadow-lg transition-all"
              >
                <div className="space-y-3">
                  {/* Intestazione cliccabile per aprire l'anteprima */}
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => void apriAnteprima(item)}
                      className="w-12 h-14 rounded-xl bg-red-500/15 border border-red-500/35 hover:border-cyan-400 hover:bg-cyan-500/15 text-red-300 hover:text-cyan-200 flex flex-col items-center justify-center shrink-0 transition-colors cursor-pointer"
                      title="Apri anteprima PDF"
                    >
                      <FileText className="w-5 h-5" />
                      <span className="text-[8px] font-black uppercase mt-0.5">PDF</span>
                    </button>

                    <div className="min-w-0 flex-1 space-y-1">
                      {isRenaming ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={renameVal}
                            onChange={(e) => setRenameVal(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleRinomina(item.id);
                              if (e.key === 'Escape') setRenameId(null);
                            }}
                            autoFocus
                            className="w-full px-2 py-1 rounded-lg bg-slate-900 border border-cyan-400 text-xs text-white font-semibold"
                          />
                          <button
                            type="button"
                            onClick={() => handleRinomina(item.id)}
                            className="p-1.5 rounded-lg bg-emerald-600 text-white cursor-pointer"
                            title="Conferma nome"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenameId(null)}
                            className="p-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer"
                            title="Annulla"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void apriAnteprima(item)}
                          className="text-left text-sm font-black text-white hover:text-cyan-300 transition-colors break-all leading-snug cursor-pointer"
                          title="Clicca per visualizzare l'anteprima del PDF"
                        >
                          {item.fileName}
                        </button>
                      )}

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400 font-mono">
                        <span>{formattaPesoPdf(item.fileSize)}</span>
                        <span>•</span>
                        <span>{dataStr}</span>
                        {item.updatedBy && (
                          <>
                            <span>•</span>
                            <span className="font-sans truncate max-w-[140px]">{item.updatedBy}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Categorie che usano questo prestampato */}
                  {(categorieAssociate.length > 0 || item.tipologiaOrigine) && (
                    <div className="flex flex-wrap gap-1.5">
                      {categorieAssociate.length > 0 ? (
                        categorieAssociate.map((cat) => (
                          <span
                            key={cat}
                            className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-950/70 border border-indigo-500/35 text-indigo-200"
                          >
                            {cat}
                          </span>
                        ))
                      ) : item.tipologiaOrigine ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-slate-300">
                          Origine: {item.tipologiaOrigine}
                        </span>
                      ) : null}
                    </div>
                  )}
                </div>

                {/* Azioni */}
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/80">
                  <button
                    type="button"
                    onClick={() => void apriAnteprima(item)}
                    className="flex-1 min-w-[96px] px-2.5 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-black uppercase flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Anteprima</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleScarica(item)}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                    title="Scarica PDF pulito"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setRenameId(item.id);
                      setRenameVal(item.fileName);
                      setDeleteConfirmId(null);
                    }}
                    className="p-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer"
                    title="Rinomina file"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>

                  {isConfirmDelete ? (
                    <button
                      type="button"
                      onClick={() => void handleElimina(item.id)}
                      className="px-2.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-[10px] font-black uppercase cursor-pointer"
                      title="Conferma eliminazione dall'archivio"
                    >
                      Conferma
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteConfirmId(item.id);
                        setRenameId(null);
                      }}
                      className="p-1.5 rounded-xl bg-red-950/70 hover:bg-red-900 text-red-300 border border-red-800/60 cursor-pointer"
                      title="Elimina dall'archivio"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modale Anteprima PDF Prestampato Pulito */}
      {previewItem && (
        <div
          className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
          onClick={chiudiAnteprima}
        >
          <div
            className="bg-slate-950 border border-slate-700 rounded-2xl w-full max-w-5xl h-[88vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-800 bg-slate-900/90">
              <div className="min-w-0 flex items-center gap-2.5">
                <FileText className="w-5 h-5 text-cyan-400 shrink-0" />
                <div className="min-w-0">
                  <h4 className="text-sm font-black text-white truncate">
                    Anteprima: {previewItem.fileName}
                  </h4>
                  <div className="text-[11px] text-slate-400 font-mono">
                    PDF pulito senza personalizzazioni • {formattaPesoPdf(previewItem.fileSize)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!previewBytes}
                  onClick={() => void handleScarica(previewItem)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Scarica</span>
                </button>
                <button
                  type="button"
                  onClick={chiudiAnteprima}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  aria-label="Chiudi anteprima"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 relative bg-slate-900 overflow-hidden flex items-center justify-center">
              {previewLoading && (
                <div className="flex flex-col items-center gap-2 text-slate-200 text-xs font-bold">
                  <Loader2 className="w-7 h-7 animate-spin text-cyan-400" />
                  <span>Caricamento anteprima PDF...</span>
                </div>
              )}

              {!previewLoading && previewError && (
                <div className="p-6 text-center max-w-md space-y-2">
                  <AlertTriangle className="w-8 h-8 mx-auto text-amber-400" />
                  <p className="text-sm font-bold text-white">Anteprima non disponibile</p>
                  <p className="text-xs text-slate-300 leading-relaxed">{previewError}</p>
                </div>
              )}

              {!previewLoading && !previewError && previewBlobUrl && (
                <PdfCanvasViewer
                  pdfUrl={previewBlobUrl}
                  className="w-full h-full border-0 rounded-none"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
