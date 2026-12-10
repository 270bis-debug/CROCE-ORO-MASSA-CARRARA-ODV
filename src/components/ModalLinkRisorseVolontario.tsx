import React, { useMemo, useState } from 'react';
import {
  ExternalLink,
  FolderOpen,
  Globe,
  Link2,
  Lock,
  Search,
  Shield,
  Users,
  X,
} from 'lucide-react';
import {
  LinkRisorsaEsterna,
  filtraLinkVisibiliPerUtente,
} from '../utils/linkRisorseStore';

interface ModalLinkRisorseVolontarioProps {
  isOpen: boolean;
  onClose: () => void;
  linkRisorse: LinkRisorsaEsterna[];
  volontarioId?: string | null;
  volontarioNome?: string;
  isDirettivoOAdmin?: boolean;
}

export const ModalLinkRisorseVolontario: React.FC<ModalLinkRisorseVolontarioProps> = ({
  isOpen,
  onClose,
  linkRisorse,
  volontarioId,
  volontarioNome,
  isDirettivoOAdmin = false,
}) => {
  const [ricerca, setRicerca] = useState('');
  const [filtroVisibilita, setFiltroVisibilita] = useState<'tutti' | 'direttivo' | 'volontari' | 'pubblico'>('tutti');
  const [filtroCategoria, setFiltroCategoria] = useState<string>('Tutte');

  const linkAutorizzati = useMemo(
    () =>
      filtraLinkVisibiliPerUtente(linkRisorse, {
        autenticato: true,
        isDirettivoOAdmin,
        volontarioId,
      }),
    [linkRisorse, isDirettivoOAdmin, volontarioId]
  );

  const categorie = useMemo(() => {
    const set = new Set<string>();
    for (const l of linkAutorizzati) {
      set.add(l.categoria || 'Altro');
    }
    return ['Tutte', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'it'))];
  }, [linkAutorizzati]);

  const linkFiltrati = useMemo(() => {
    const q = ricerca.trim().toLowerCase();
    return linkAutorizzati.filter((l) => {
      if (filtroVisibilita !== 'tutti' && l.visibilita !== filtroVisibilita) return false;
      if (filtroCategoria !== 'Tutte' && (l.categoria || 'Altro') !== filtroCategoria) return false;
      if (!q) return true;
      return (
        l.titolo.toLowerCase().includes(q) ||
        (l.descrizione || '').toLowerCase().includes(q) ||
        (l.categoria || '').toLowerCase().includes(q) ||
        l.url.toLowerCase().includes(q)
      );
    });
  }, [linkAutorizzati, ricerca, filtroVisibilita, filtroCategoria]);

  if (!isOpen) return null;

  const extractDomain = (url: string) => {
    try {
      return new URL(url).hostname.replace(/^www\./i, '');
    } catch {
      return url;
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[130] flex items-center justify-center p-3 sm:p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-950/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-sky-500/20 border border-sky-400/40 text-sky-300 flex items-center justify-center shrink-0">
              <Link2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wide truncate">
                Link &amp; Materiali dell&apos;Associazione
              </h3>
              <p className="text-xs text-slate-400 truncate">
                {isDirettivoOAdmin
                  ? 'Accesso completo Direttivo: visualizzi tutti i link (Direttivo, Volontari e Pubblici)'
                  : `Risorse abilitate per ${volontarioNome || 'il tuo profilo'}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
            title="Chiudi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filtri */}
        <div className="p-3.5 sm:px-5 border-b border-slate-800 bg-slate-950/40 space-y-2.5 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={ricerca}
              onChange={(e) => setRicerca(e.target.value)}
              placeholder="Cerca Dropbox, CFR Toscana, modulistica, manuali..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFiltroVisibilita('tutti')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                filtroVisibilita === 'tutti'
                  ? 'bg-sky-600 text-white border-sky-400'
                  : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
              }`}
            >
              Tutti ({linkAutorizzati.length})
            </button>
            {isDirettivoOAdmin && (
              <button
                type="button"
                onClick={() => setFiltroVisibilita('direttivo')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 cursor-pointer ${
                  filtroVisibilita === 'direttivo'
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-950 text-amber-300 border-slate-800 hover:border-amber-500/50'
                }`}
              >
                <Shield className="w-3 h-3" />
                Direttivo ({linkAutorizzati.filter((l) => l.visibilita === 'direttivo').length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setFiltroVisibilita('volontari')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 cursor-pointer ${
                filtroVisibilita === 'volontari'
                  ? 'bg-indigo-600 text-white border-indigo-400'
                  : 'bg-slate-950 text-indigo-300 border-slate-800 hover:border-indigo-500/50'
              }`}
            >
              <Users className="w-3 h-3" />
              Volontari ({linkAutorizzati.filter((l) => l.visibilita === 'volontari').length})
            </button>
            <button
              type="button"
              onClick={() => setFiltroVisibilita('pubblico')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 cursor-pointer ${
                filtroVisibilita === 'pubblico'
                  ? 'bg-emerald-600 text-white border-emerald-400'
                  : 'bg-slate-950 text-emerald-300 border-slate-800 hover:border-emerald-500/50'
              }`}
            >
              <Globe className="w-3 h-3" />
              Pubblici ({linkAutorizzati.filter((l) => l.visibilita === 'pubblico').length})
            </button>

            {categorie.length > 2 && (
              <select
                value={filtroCategoria}
                onChange={(e) => setFiltroCategoria(e.target.value)}
                className="ml-auto px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-[11px] font-bold text-slate-200 focus:outline-none focus:border-sky-500"
              >
                {categorie.map((c) => (
                  <option key={c} value={c}>
                    Categoria: {c}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Lista Link */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-2.5">
          {linkFiltrati.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-950/60 border border-dashed border-slate-800 text-center space-y-2">
              <FolderOpen className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-xs font-bold text-slate-300">
                {linkAutorizzati.length === 0
                  ? 'Nessun link o materiale esterno attualmente abilitato per il tuo account.'
                  : 'Nessun link corrisponde ai filtri selezionati.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {linkFiltrati.map((link) => {
                const badgeVis =
                  link.visibilita === 'direttivo'
                    ? {
                        cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
                        icon: <Lock className="w-3 h-3" />,
                        label: 'Riservato Direttivo',
                      }
                    : link.visibilita === 'volontari'
                    ? {
                        cls: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
                        icon: <Users className="w-3 h-3" />,
                        label: link.accessoTuttiVolontari ? 'Volontari' : 'Volontari Abilitati',
                      }
                    : {
                        cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
                        icon: <Globe className="w-3 h-3" />,
                        label: 'Pubblico',
                      };

                return (
                  <a
                    key={link.id}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group p-3.5 rounded-2xl bg-slate-950/80 hover:bg-slate-950 border border-slate-800 hover:border-sky-500/60 transition-all flex flex-col justify-between gap-2.5"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1.5 flex-wrap">
                        <span className={`px-2 py-0.5 rounded-md border text-[10px] font-black uppercase flex items-center gap-1 ${badgeVis.cls}`}>
                          {badgeVis.icon}
                          {badgeVis.label}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-[10px] font-bold text-slate-300">
                          {link.categoria || 'Altro'}
                        </span>
                      </div>

                      <h4 className="text-sm font-black text-white group-hover:text-sky-300 transition-colors leading-snug">
                        {link.titolo}
                      </h4>
                      {link.descrizione && (
                        <p className="text-xs text-slate-400 leading-relaxed line-clamp-3">
                          {link.descrizione}
                        </p>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono text-slate-400 truncate">{extractDomain(link.url)}</span>
                      <span className="inline-flex items-center gap-1 font-black text-sky-400 group-hover:text-sky-300 shrink-0">
                        <span>Apri</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </a>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
