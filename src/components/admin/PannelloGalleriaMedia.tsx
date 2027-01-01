import React, { useEffect, useMemo, useState } from 'react';
import {
  Image as ImageIcon,
  Upload,
  Search,
  Eye,
  Trash2,
  X,
  Check,
  Loader2,
  AlertCircle
} from 'lucide-react';
import { AssetGalleriaMedia } from '../../types/adminTypes';
import { GalleriaMediaStore, formattaPesoImmagineKb } from '../../utils/galleriaMediaStore';

interface TemaGalleria {
  accentBorder: string;
  accentText: string;
  accentBg: string;
  accentBtn: string;
  badgeBg: string;
  focusBorder: string;
}

const TEMI: Record<'amber' | 'violet', TemaGalleria> = {
  amber: {
    accentBorder: 'border-amber-500/40',
    accentText: 'text-amber-300',
    accentBg: 'bg-amber-500/15',
    accentBtn: 'bg-amber-500 hover:bg-amber-400 text-slate-950',
    badgeBg: 'bg-amber-500/20 text-amber-200 border-amber-500/40',
    focusBorder: 'focus:border-amber-500'
  },
  violet: {
    accentBorder: 'border-violet-500/40',
    accentText: 'text-violet-300',
    accentBg: 'bg-violet-500/15',
    accentBtn: 'bg-violet-600 hover:bg-violet-500 text-white',
    badgeBg: 'bg-violet-500/20 text-violet-200 border-violet-500/40',
    focusBorder: 'focus:border-violet-500'
  }
};

export function useGalleriaMedia(store: GalleriaMediaStore) {
  const [items, setItems] = useState<AssetGalleriaMedia[]>(() => store.getAll());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const onUpdate = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (Array.isArray(detail?.lista)) {
        setItems(detail.lista);
      } else {
        setItems(store.getAll());
      }
    };
    window.addEventListener(store.config.eventName, onUpdate);
    store
      .hydrate()
      .then((hydrated) => {
        if (active) setItems(hydrated);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      window.removeEventListener(store.config.eventName, onUpdate);
    };
  }, [store]);

  return { items, setItems, loading };
}

interface PannelloGalleriaMediaProps {
  store: GalleriaMediaStore;
  titolo: string;
  descrizione: string;
  etichettaCarica: string;
  testoVuoto: string;
  tema?: 'amber' | 'violet';
  operatoreCorrente?: string;
  canUpload?: boolean;
  canDelete?: boolean;
  onNotifica?: (msg: string) => void;
}

export const PannelloGalleriaMedia: React.FC<PannelloGalleriaMediaProps> = ({
  store,
  titolo,
  descrizione,
  etichettaCarica,
  testoVuoto,
  tema = 'amber',
  operatoreCorrente,
  canUpload = true,
  canDelete = true,
  onNotifica
}) => {
  const t = TEMI[tema];
  const { items, setItems, loading } = useGalleriaMedia(store);
  const [ricerca, setRicerca] = useState('');
  const [caricando, setCaricando] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const [anteprima, setAnteprima] = useState<AssetGalleriaMedia | null>(null);
  const [daEliminare, setDaEliminare] = useState<AssetGalleriaMedia | null>(null);

  useEffect(() => {
    if (!anteprima) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAnteprima(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [anteprima]);

  const filtrati = useMemo(() => {
    const q = ricerca.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (a) =>
        a.nome.toLowerCase().includes(q) ||
        (a.updatedBy || '').toLowerCase().includes(q)
    );
  }, [items, ricerca]);

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setErrore(null);
    setCaricando(true);
    let aggiunti = 0;
    let duplicati = 0;
    try {
      for (const file of files) {
        const res = await store.addFromFile(file, { updatedBy: operatoreCorrente });
        setItems(res.lista);
        if (res.deduplicato) {
          duplicati += 1;
        } else {
          aggiunti += 1;
        }
      }
      if (onNotifica) {
        if (aggiunti > 0 && duplicati > 0) {
          onNotifica(`Caricate ${aggiunti} nuove immagini (${duplicati} già presenti in galleria).`);
        } else if (aggiunti > 0) {
          onNotifica(aggiunti === 1 ? 'Immagine salvata in galleria.' : `${aggiunti} immagini salvate in galleria.`);
        } else {
          onNotifica('Le immagini selezionate erano già presenti in galleria.');
        }
      }
    } catch (err: any) {
      setErrore(err?.message || 'Errore durante il caricamento delle immagini.');
    } finally {
      setCaricando(false);
    }
  };

  const confermaEliminazione = async () => {
    if (!daEliminare) return;
    const id = daEliminare.id;
    const nome = daEliminare.nome;
    setDaEliminare(null);
    const next = await store.deleteAsset(id);
    setItems(next);
    if (anteprima?.id === id) setAnteprima(null);
    onNotifica?.(`Immagine "${nome}" rimossa dalla galleria.`);
  };

  return (
    <div className="space-y-4 animate-in fade-in">
      <div className={`bg-slate-900 border ${t.accentBorder} rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3`}>
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <div className={`w-9 h-9 rounded-xl ${t.accentBg} ${t.accentText} flex items-center justify-center shrink-0`}>
              <ImageIcon className="w-5 h-5" />
            </div>
            <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wide">
              {titolo}
            </h3>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${t.badgeBg}`}>
              {items.length} {items.length === 1 ? 'file' : 'file'}
            </span>
          </div>
          <p className="text-xs text-slate-400 max-w-3xl leading-relaxed">
            {descrizione}
          </p>
        </div>

        {canUpload && (
          <label
            className={`px-4 py-2.5 rounded-xl font-black text-xs uppercase flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer shrink-0 ${t.accentBtn} ${
              caricando ? 'opacity-70 pointer-events-none' : 'active:scale-95'
            }`}
          >
            {caricando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            <span>{caricando ? 'Salvataggio...' : etichettaCarica}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/jpg,image/webp,image/bmp"
              multiple
              onChange={handleUploadFiles}
              className="hidden"
            />
          </label>
        )}
      </div>

      {errore && (
        <div className="bg-red-950/70 border border-red-500/60 text-red-200 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{errore}</span>
          <button
            type="button"
            onClick={() => setErrore(null)}
            className="ml-auto text-red-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            value={ricerca}
            onChange={(e) => setRicerca(e.target.value)}
            placeholder="Cerca per nome file..."
            className={`w-full pl-9 pr-4 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none ${t.focusBorder}`}
          />
        </div>
        <span className="text-[11px] text-slate-400 font-semibold">
          Archivio indipendente: compresso ad alta nitidezza e salvato automaticamente su server e dispositivo.
        </span>
      </div>

      {loading && items.length === 0 ? (
        <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-10 text-center text-slate-400 text-xs flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Caricamento galleria in corso...</span>
        </div>
      ) : filtrati.length === 0 ? (
        <div className="bg-slate-950/60 border border-dashed border-slate-700 rounded-2xl p-10 text-center space-y-2">
          <ImageIcon className="w-8 h-8 text-slate-600 mx-auto" />
          <div className="text-sm font-black text-slate-300">
            {ricerca.trim() ? 'Nessuna immagine trovata per la ricerca' : 'Nessuna immagine in galleria'}
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {ricerca.trim() ? 'Prova con un altro termine di ricerca.' : testoVuoto}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {filtrati.map((asset) => (
            <div
              key={asset.id}
              className="group bg-slate-950 border border-slate-800 hover:border-slate-600 rounded-2xl overflow-hidden flex flex-col shadow-lg transition-all"
            >
              <button
                type="button"
                onClick={() => setAnteprima(asset)}
                className="relative aspect-[4/3] w-full bg-slate-900 overflow-hidden cursor-pointer"
                title="Clicca per aprire l’anteprima"
              >
                <img
                  src={asset.dataUrl}
                  alt={asset.nome}
                  className="w-full h-full object-contain p-1.5 transition-transform duration-200 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors flex items-center justify-center">
                  <Eye className="w-6 h-6 text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow" />
                </div>
              </button>

              <div className="p-2.5 space-y-2 flex-1 flex flex-col justify-between">
                <div className="space-y-0.5">
                  <div className="text-[11px] font-bold text-white truncate" title={asset.nome}>
                    {asset.nome}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    {formattaPesoImmagineKb(asset.sizeBytes)}
                    {asset.width > 1 && asset.height > 1 ? ` • ${asset.width}×${asset.height}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 pt-1 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setAnteprima(asset)}
                    className="flex-1 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Eye className="w-3 h-3" />
                    <span>Anteprima</span>
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => setDaEliminare(asset)}
                      className="p-1.5 rounded-lg bg-red-950/60 hover:bg-red-900/80 border border-red-800/60 text-red-300 cursor-pointer"
                      title="Elimina immagine dalla galleria"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Anteprima a schermo intero */}
      {anteprima && (
        <div
          className="fixed inset-0 z-[70] bg-black/90 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setAnteprima(null)}
        >
          <div
            className="bg-slate-950 border border-slate-700 rounded-3xl max-w-4xl w-full p-4 sm:p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="min-w-0">
                <h4 className="text-sm font-black text-white truncate">{anteprima.nome}</h4>
                <p className="text-[11px] text-slate-400 font-mono">
                  {formattaPesoImmagineKb(anteprima.sizeBytes)}
                  {anteprima.width > 1 && anteprima.height > 1 ? ` • ${anteprima.width}×${anteprima.height} px` : ''}
                  {anteprima.updatedBy ? ` • Caricata da ${anteprima.updatedBy}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAnteprima(null)}
                className="p-2 rounded-full bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                title="Chiudi anteprima (ESC)"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-slate-900 rounded-2xl p-3 flex items-center justify-center max-h-[72vh] overflow-auto">
              <img
                src={anteprima.dataUrl}
                alt={anteprima.nome}
                className="max-h-[68vh] w-auto object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}

      {/* Conferma eliminazione in-app */}
      {daEliminare && (
        <div className="fixed inset-0 z-[75] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-slate-900 border-2 border-red-500 rounded-3xl max-w-md w-full p-5 shadow-2xl space-y-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-red-500/20 text-red-400 mx-auto flex items-center justify-center">
              <Trash2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h4 className="text-base font-black text-white uppercase">Elimina Immagine</h4>
              <p className="text-xs text-slate-300">
                Vuoi rimuovere definitivamente <strong>{daEliminare.nome}</strong> da questa galleria?
              </p>
            </div>
            <div className="flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setDaEliminare(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
              >
                Annulla
              </button>
              <button
                type="button"
                onClick={confermaEliminazione}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black text-xs uppercase cursor-pointer"
              >
                Sì, Elimina
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface ModalSelettoreGalleriaMediaProps {
  open: boolean;
  onClose: () => void;
  store: GalleriaMediaStore;
  titolo: string;
  tema?: 'amber' | 'violet';
  selectedId?: string;
  operatoreCorrente?: string;
  onSelect: (asset: AssetGalleriaMedia) => void;
}

export const ModalSelettoreGalleriaMedia: React.FC<ModalSelettoreGalleriaMediaProps> = ({
  open,
  onClose,
  store,
  titolo,
  tema = 'amber',
  selectedId,
  operatoreCorrente,
  onSelect
}) => {
  const t = TEMI[tema];
  const { items, setItems, loading } = useGalleriaMedia(store);
  const [ricerca, setRicerca] = useState('');
  const [caricando, setCaricando] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const filtrati = useMemo(() => {
    const q = ricerca.trim().toLowerCase();
    if (!q) return items;
    return items.filter((a) => a.nome.toLowerCase().includes(q));
  }, [items, ricerca]);

  if (!open) return null;

  const handleUploadNew = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrore(null);
    setCaricando(true);
    try {
      const res = await store.addFromFile(file, { updatedBy: operatoreCorrente });
      setItems(res.lista);
      onSelect(res.asset);
      onClose();
    } catch (err: any) {
      setErrore(err?.message || 'Errore nel caricamento dell’immagine.');
    } finally {
      setCaricando(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
      onClick={onClose}
    >
      <div
        className={`bg-slate-900 border-2 ${t.accentBorder} rounded-3xl max-w-3xl w-full p-4 sm:p-5 space-y-4 shadow-2xl max-h-[88vh] flex flex-col`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <ImageIcon className={`w-5 h-5 shrink-0 ${t.accentText}`} />
            <h3 className="text-sm sm:text-base font-black text-white uppercase truncate">
              {titolo}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={ricerca}
              onChange={(e) => setRicerca(e.target.value)}
              placeholder="Cerca immagine nella galleria..."
              className={`w-full pl-9 pr-4 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none ${t.focusBorder}`}
            />
          </div>
          <label
            className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase flex items-center justify-center gap-1.5 cursor-pointer shrink-0 ${t.accentBtn}`}
          >
            {caricando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>Carica Nuova</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/jpg,image/webp,image/bmp"
              onChange={handleUploadNew}
              className="hidden"
            />
          </label>
        </div>

        {errore && (
          <div className="bg-red-950/70 border border-red-500/60 text-red-200 px-3 py-2 rounded-xl text-xs font-bold">
            {errore}
          </div>
        )}

        <div className="overflow-y-auto flex-1 pr-1">
          {loading && items.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Caricamento galleria...</span>
            </div>
          ) : filtrati.length === 0 ? (
            <div className="py-10 text-center space-y-2 border border-dashed border-slate-700 rounded-2xl">
              <ImageIcon className="w-7 h-7 text-slate-600 mx-auto" />
              <div className="text-xs font-bold text-slate-300">
                {ricerca.trim() ? 'Nessun risultato trovato.' : 'La galleria è ancora vuota.'}
              </div>
              <p className="text-[11px] text-slate-500">
                Usa “Carica Nuova” qui sopra per aggiungere subito un’immagine e salvarla automaticamente in galleria.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
              {filtrati.map((asset) => {
                const isSelected = Boolean(selectedId && selectedId === asset.id);
                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => {
                      onSelect(asset);
                      onClose();
                    }}
                    className={`group relative rounded-2xl border overflow-hidden text-left bg-slate-950 transition-all cursor-pointer ${
                      isSelected
                        ? `${t.accentBorder} ring-2 ring-amber-400/50`
                        : 'border-slate-800 hover:border-slate-500'
                    }`}
                  >
                    <div className="aspect-[4/3] w-full bg-slate-900 overflow-hidden">
                      <img
                        src={asset.dataUrl}
                        alt={asset.nome}
                        className="w-full h-full object-contain p-1 group-hover:scale-105 transition-transform"
                      />
                    </div>
                    {isSelected && (
                      <div className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center shadow ${t.accentBtn}`}>
                        <Check className="w-3 h-3" />
                      </div>
                    )}
                    <div className="p-2">
                      <div className="text-[11px] font-bold text-white truncate">{asset.nome}</div>
                      <div className="text-[9.5px] text-slate-400 font-mono">
                        {formattaPesoImmagineKb(asset.sizeBytes)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
