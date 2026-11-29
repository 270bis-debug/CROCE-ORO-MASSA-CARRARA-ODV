import React, { useEffect, useRef, useState } from 'react';
import {
  Database,
  Download,
  Upload,
  X,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  FileJson,
  Settings,
} from 'lucide-react';
import { MacroCategoriaId } from '../../constants/macroCategorie';
import { MacroBackupPreview } from '../../utils/macroCategoriaBackup';

interface BarraBackupMacroCategoriaProps {
  macroId: MacroCategoriaId;
  macroTitolo: string;
  macroIcona?: string;
  onEsporta: (macroId: MacroCategoriaId) => { fileName: string; totalRecords: number };
  onAnalizza: (
    macroId: MacroCategoriaId,
    jsonText: string,
    fileName: string
  ) => { ok: boolean; error?: string; preview?: MacroBackupPreview };
  onRipristina: (
    macroId: MacroCategoriaId,
    rawData: Record<string, any>
  ) => { ok: boolean; message: string };
  canOpenImpostazioni?: boolean;
  impostazioniAperte?: boolean;
  impostazioniCount?: number;
  isImpostazioniDelegato?: boolean;
  onToggleImpostazioni?: () => void;
  apriBackupTrigger?: number;
}

export const BarraBackupMacroCategoria: React.FC<BarraBackupMacroCategoriaProps> = ({
  macroId,
  macroTitolo,
  macroIcona = '📁',
  onEsporta,
  onAnalizza,
  onRipristina,
  canOpenImpostazioni = false,
  impostazioniAperte = false,
  impostazioniCount = 0,
  isImpostazioniDelegato = false,
  onToggleImpostazioni,
  apriBackupTrigger = 0,
}) => {
  const [modalAperta, setModalAperta] = useState(false);
  const [preview, setPreview] = useState<MacroBackupPreview | null>(null);
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'err'; testo: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (apriBackupTrigger > 0) {
      setFeedback(null);
      setPreview(null);
      setModalAperta(true);
    }
  }, [apriBackupTrigger]);

  const handleEsportaClick = () => {
    setFeedback(null);
    const res = onEsporta(macroId);
    setFeedback({
      tipo: 'ok',
      testo: `Backup esportato con successo: ${res.fileName} (${res.totalRecords} record).`,
    });
  };

  const handleFileSelezionato = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    setPreview(null);
    try {
      const text = await file.text();
      const res = onAnalizza(macroId, text, file.name);
      if (!res.ok || !res.preview) {
        setFeedback({ tipo: 'err', testo: res.error || 'File di backup non valido.' });
        return;
      }
      setPreview(res.preview);
    } catch {
      setFeedback({ tipo: 'err', testo: 'Errore nella lettura del file selezionato.' });
    }
  };

  const handleConfermaRipristino = () => {
    if (!preview) return;
    const res = onRipristina(macroId, preview.rawData);
    if (res.ok) {
      setFeedback({ tipo: 'ok', testo: res.message });
      setPreview(null);
    } else {
      setFeedback({ tipo: 'err', testo: res.message });
    }
  };

  return (
    <>
      <div className="w-full max-w-[1440px] mx-auto px-2 sm:px-3 lg:px-4 pt-2 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 min-w-0">
          <span>{macroIcona}</span>
          <span className="font-bold text-slate-300 truncate">{macroTitolo}</span>
          <span className="hidden sm:inline text-slate-500">
            • {impostazioniAperte ? 'Sezione Impostazioni, Regole & Notifiche' : 'Gestione Backup Dedicato'}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {canOpenImpostazioni && onToggleImpostazioni && (
            <button
              type="button"
              onClick={onToggleImpostazioni}
              className={`px-3 py-1.5 rounded-xl font-black text-[11px] uppercase inline-flex items-center gap-1.5 shadow-sm cursor-pointer active:scale-95 transition-all shrink-0 border ${
                impostazioniAperte
                  ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-amber-500/25'
                  : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-500/50'
              }`}
              title={`Gestisci impostazioni, regole e notifiche della macro categoria ${macroTitolo}`}
            >
              <Settings className={`w-3.5 h-3.5 shrink-0 ${impostazioniAperte ? 'text-slate-950 animate-[spin_6s_linear_infinite]' : 'text-amber-300'}`} />
              <span>{impostazioniAperte ? 'Chiudi Impostazioni' : 'Impostazioni'}</span>
              {impostazioniCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono leading-none ${
                    impostazioniAperte
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-amber-500/25 text-amber-100'
                  }`}
                >
                  {impostazioniCount}
                </span>
              )}
              {isImpostazioniDelegato && !impostazioniAperte && (
                <span className="hidden md:inline px-1.5 py-0.5 rounded-md text-[9px] bg-sky-500/20 text-sky-200 border border-sky-400/40 leading-none">
                  Delegato
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setPreview(null);
              setModalAperta(true);
            }}
            className="px-3 py-1.5 rounded-xl bg-purple-600/20 hover:bg-purple-600/35 text-purple-200 border border-purple-500/50 font-black text-[11px] uppercase inline-flex items-center gap-1.5 shadow-sm cursor-pointer active:scale-95 transition-all shrink-0"
            title={`Esporta o importa il backup della sola macro categoria ${macroTitolo}`}
          >
            <Database className="w-3.5 h-3.5 text-purple-300 shrink-0" />
            <span>Backup / Importa Categoria</span>
          </button>
        </div>
      </div>

      {modalAperta && (
        <div
          className="fixed inset-0 z-[90] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          onClick={() => setModalAperta(false)}
        >
          <div
            className="w-full max-w-xl bg-slate-900 border-2 border-purple-500/60 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Modale */}
            <div className="bg-gradient-to-r from-[#1d1a60] via-slate-900 to-purple-950 px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-purple-500/20 border border-purple-400/50 flex items-center justify-center text-lg shrink-0">
                  {macroIcona}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-black uppercase text-white truncate">
                    Backup &amp; Ripristino • {macroTitolo}
                  </h3>
                  <p className="text-[11px] text-purple-200/80">
                    Esporta o importa solo i dati di questa macro categoria senza alterare le altre sezioni.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalAperta(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
                aria-label="Chiudi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Corpo Modale */}
            <div className="p-4 space-y-4 overflow-y-auto">
              {feedback && (
                <div
                  className={`p-3 rounded-xl border text-xs font-bold flex items-start gap-2 ${
                    feedback.tipo === 'ok'
                      ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-200'
                      : 'bg-red-950/70 border-red-500/60 text-red-200'
                  }`}
                >
                  {feedback.tipo === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  )}
                  <span>{feedback.testo}</span>
                </div>
              )}

              {/* 1. Esporta */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Download className="w-4 h-4 text-emerald-400" />
                  <h4 className="text-xs font-black uppercase text-white">
                    1. Esporta Backup di "{macroTitolo}" (.JSON)
                  </h4>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Scarica un file JSON verificato con checksum contenente esclusivamente gli archivi di questa macro categoria.
                </p>
                <button
                  type="button"
                  onClick={handleEsportaClick}
                  className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase inline-flex items-center justify-center gap-2 shadow cursor-pointer active:scale-[0.99] transition-all"
                >
                  <Download className="w-4 h-4" />
                  <span>Scarica Backup "{macroTitolo}"</span>
                </button>
              </div>

              {/* 2. Importa */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Upload className="w-4 h-4 text-amber-400" />
                  <h4 className="text-xs font-black uppercase text-white">
                    2. Importa / Ripristina Backup (.JSON)
                  </h4>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Seleziona un file di backup di <strong>{macroTitolo}</strong> (oppure un Backup Completo Croce Oro: verranno estratti solo i dati di questa categoria). Prima del ripristino vedrai l'anteprima dei conteggi.
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileSelezionato}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase inline-flex items-center justify-center gap-2 shadow cursor-pointer active:scale-[0.99] transition-all"
                >
                  <FileJson className="w-4 h-4" />
                  <span>Seleziona File Backup (.JSON)</span>
                </button>

                {preview && (
                  <div className="mt-3 p-3 rounded-xl bg-slate-900 border-2 border-amber-500/60 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="text-xs font-black text-amber-300 truncate">{preview.fileName}</div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase inline-flex items-center gap-1 ${
                          preview.checksumOk
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                        }`}
                      >
                        <ShieldCheck className="w-3 h-3" />
                        {preview.checksumOk ? 'Checksum Valido' : 'File Legacy / Senza Checksum'}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
                      <span>Data: <strong className="text-slate-200">{preview.exportedAt}</strong></span>
                      <span>Versione: <strong className="text-slate-200">v{preview.appVersion}</strong></span>
                      <span>Operatore: <strong className="text-slate-200">{preview.exportedBy}</strong></span>
                      {preview.fromFullBackup && (
                        <span className="text-cyan-300 font-bold">Estratto da Backup Completo</span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                      {preview.summaryRows.map((row) => (
                        <div
                          key={row.label}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-[11px]"
                        >
                          <span className="text-slate-300 truncate">{row.label}</span>
                          <span className="font-mono font-black text-amber-300 shrink-0">{row.count}</span>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={handleConfermaRipristino}
                        className="flex-1 py-2 px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-black text-xs uppercase cursor-pointer shadow active:scale-[0.99]"
                      >
                        Conferma Importazione ({preview.totalRecords} record)
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreview(null)}
                        className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
                      >
                        Annulla
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
