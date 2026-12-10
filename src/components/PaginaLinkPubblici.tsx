import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  FolderOpen,
  Globe,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { CroceOroLogo } from './CroceOroLogo';
import { APP_VERSION_LABEL } from '../version';
import {
  LinkPubblicoZeroPii,
  estraiLinkPubbliciZeroPii,
  getLinkRisorse,
  normalizzaListaLinkPubbliciZeroPii,
} from '../utils/linkRisorseStore';
import {
  listenPublicRaspberryBoardFirestore,
  readPublicRaspberryBoardFromServer,
} from '../services/firebase';
import { realtime } from '../services/realtime';

interface PaginaLinkPubbliciProps {
  /** Se fornita (es. apertura dalla schermata di accesso), mostra il pulsante Torna all'Accesso */
  onTornaAccesso?: () => void;
}

export const PaginaLinkPubblici: React.FC<PaginaLinkPubbliciProps> = ({ onTornaAccesso }) => {
  const [linkPubblici, setLinkPubblici] = useState<LinkPubblicoZeroPii[]>(() =>
    estraiLinkPubbliciZeroPii(getLinkRisorse())
  );
  const [caricamento, setCaricamento] = useState<boolean>(true);
  const [ricerca, setRicerca] = useState('');
  const [categoriaAttiva, setCategoriaAttiva] = useState<string>('Tutte');

  const caricaDaServer = async () => {
    setCaricamento(true);
    try {
      const res = await readPublicRaspberryBoardFromServer();
      const rawCfg = res.exists && res.data && res.data.config ? (res.data.config as Record<string, any>) : null;
      if (rawCfg && Array.isArray(rawCfg.linkPubblici)) {
        setLinkPubblici(normalizzaListaLinkPubbliciZeroPii(rawCfg.linkPubblici));
      } else {
        setLinkPubblici(estraiLinkPubbliciZeroPii(getLinkRisorse()));
      }
    } catch {
      setLinkPubblici(estraiLinkPubbliciZeroPii(getLinkRisorse()));
    } finally {
      setCaricamento(false);
    }
  };

  useEffect(() => {
    let active = true;
    caricaDaServer();

    let unsubFirestore: (() => void) | null = null;
    try {
      unsubFirestore = listenPublicRaspberryBoardFirestore(
        (exists, docData) => {
          if (!active) return;
          const cfg = exists && docData && docData.config ? (docData.config as Record<string, any>) : null;
          if (cfg && Array.isArray(cfg.linkPubblici)) {
            setLinkPubblici(normalizzaListaLinkPubbliciZeroPii(cfg.linkPubblici));
            setCaricamento(false);
          }
        },
        () => {}
      );
    } catch {}

    const unsubRt = realtime.on('LINK_PUBBLICI_UPDATED', (data: any) => {
      if (!active) return;
      if (Array.isArray(data?.linkPubblici)) {
        setLinkPubblici(normalizzaListaLinkPubbliciZeroPii(data.linkPubblici));
        setCaricamento(false);
      }
    });

    return () => {
      active = false;
      try {
        unsubFirestore?.();
      } catch {}
      try {
        unsubRt?.();
      } catch {}
    };
  }, []);

  const categorie = useMemo(() => {
    const set = new Set<string>();
    for (const l of linkPubblici) {
      set.add(l.categoria || 'Altro');
    }
    return ['Tutte', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'it'))];
  }, [linkPubblici]);

  const linkFiltrati = useMemo(() => {
    const q = ricerca.trim().toLowerCase();
    return linkPubblici.filter((l) => {
      if (categoriaAttiva !== 'Tutte' && (l.categoria || 'Altro') !== categoriaAttiva) return false;
      if (!q) return true;
      return (
        l.titolo.toLowerCase().includes(q) ||
        (l.descrizione || '').toLowerCase().includes(q) ||
        (l.categoria || '').toLowerCase().includes(q) ||
        l.url.toLowerCase().includes(q)
      );
    });
  }, [linkPubblici, ricerca, categoriaAttiva]);

  const extractDomain = (url: string) => {
    try {
      return new URL(url).hostname.replace(/^www\./i, '');
    } catch {
      return url;
    }
  };

  return (
    <div className="min-h-[100dvh] bg-slate-950 text-slate-100 flex flex-col">
      {/* Header Istituzionale */}
      <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <CroceOroLogo size="md" className="w-11 h-11 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm sm:text-base font-black uppercase tracking-wide text-amber-400 truncate">
                  Croce Oro Massa Carrara OdV
                </h1>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-black uppercase flex items-center gap-1">
                  <Globe className="w-3 h-3" />
                  Area Pubblica
                </span>
              </div>
              <p className="text-xs text-slate-300 truncate">
                Link Utili, Portali Istituzionali &amp; Materiali Pubblici dell&apos;Associazione
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={caricaDaServer}
              disabled={caricamento}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Aggiorna elenco link pubblici"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${caricamento ? 'animate-spin' : ''}`} />
              <span>Aggiorna</span>
            </button>
            {onTornaAccesso ? (
              <button
                type="button"
                onClick={onTornaAccesso}
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Torna all&apos;App</span>
              </button>
            ) : (
              <a
                href="/"
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black uppercase flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Accesso App</span>
              </a>
            )}
          </div>
        </div>
      </header>

      {/* Contenuto Principale */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-6 space-y-5">
        {/* Avviso informativo trasparenza */}
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-black text-white">
                Risorse e Link Esterni ad Accesso Libero
              </h2>
              <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                Questa pagina mostra esclusivamente i collegamenti pubblici autorizzati dal Consiglio Direttivo (es. portali istituzionali, CFR Toscana, cartelle pubbliche e modulistica aperta). Non sono richieste credenziali.
              </p>
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className="inline-block px-3 py-1 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono font-bold text-emerald-300">
              {linkPubblici.length} {linkPubblici.length === 1 ? 'link attivo' : 'link attivi'}
            </span>
          </div>
        </div>

        {/* Ricerca e filtri categoria */}
        {linkPubblici.length > 0 && (
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={ricerca}
                onChange={(e) => setRicerca(e.target.value)}
                placeholder="Cerca un sito, cartella Dropbox, CFR Toscana, documento..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
              />
            </div>

            {categorie.length > 2 && (
              <div className="flex flex-wrap gap-1.5">
                {categorie.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoriaAttiva(cat)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      categoriaAttiva === cat
                        ? 'bg-emerald-600 text-white border-emerald-400 shadow'
                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Griglia Link Pubblici */}
        {caricamento && linkPubblici.length === 0 ? (
          <div className="p-10 rounded-2xl bg-slate-900/60 border border-slate-800 text-center space-y-2">
            <RefreshCw className="w-7 h-7 text-emerald-400 animate-spin mx-auto" />
            <p className="text-xs font-bold text-slate-300">Caricamento risorse pubbliche in corso...</p>
          </div>
        ) : linkFiltrati.length === 0 ? (
          <div className="p-10 rounded-2xl bg-slate-900/60 border border-dashed border-slate-700 text-center space-y-2">
            <FolderOpen className="w-9 h-9 text-slate-500 mx-auto" />
            <h3 className="text-sm font-black text-white">
              {linkPubblici.length === 0
                ? 'Nessun link pubblico pubblicato al momento'
                : 'Nessun collegamento corrisponde alla ricerca'}
            </h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              {linkPubblici.length === 0
                ? 'I link pubblici inseriti dal Consiglio Direttivo nella sezione Link & Materiali compariranno automaticamente in questa pagina.'
                : 'Prova a cambiare parola chiave o categoria.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {linkFiltrati.map((link) => (
              <a
                key={link.id}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group p-4 rounded-2xl bg-slate-900/90 hover:bg-slate-900 border border-slate-800 hover:border-emerald-500/60 transition-all flex flex-col justify-between gap-3 shadow-md"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-black uppercase">
                      {link.categoria || 'Risorsa'}
                    </span>
                    <span className="w-8 h-8 rounded-xl bg-slate-800 group-hover:bg-emerald-500 text-slate-300 group-hover:text-slate-950 flex items-center justify-center transition-colors shrink-0">
                      <ExternalLink className="w-4 h-4" />
                    </span>
                  </div>

                  <div>
                    <h3 className="text-sm sm:text-base font-black text-white group-hover:text-emerald-300 transition-colors leading-snug">
                      {link.titolo}
                    </h3>
                    {link.descrizione && (
                      <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                        {link.descrizione}
                      </p>
                    )}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono text-slate-400 truncate">{extractDomain(link.url)}</span>
                  <span className="font-black uppercase text-emerald-400 group-hover:text-emerald-300 shrink-0">
                    Apri sito →
                  </span>
                </div>
              </a>
            ))}
          </div>
        )}
      </main>

      <footer className="border-t border-slate-800/80 py-3 px-4 text-center text-[11px] text-slate-400 font-mono">
        Croce Oro Massa Carrara OdV • Risorse Pubbliche • {APP_VERSION_LABEL}
      </footer>
    </div>
  );
};
