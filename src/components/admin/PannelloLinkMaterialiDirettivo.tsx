import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit2,
  ExternalLink,
  FolderOpen,
  Globe,
  Link2,
  Lock,
  Plus,
  Power,
  Search,
  Shield,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { Volontario } from '../DatabaseVolontariModal';
import {
  CATEGORIE_LINK_RISORSA,
  LinkRisorsaEsterna,
  LivelloVisibilitaLink,
  buildLinkPubbliciUrl,
  sanitizzaUrlEsterno,
} from '../../utils/linkRisorseStore';
import { getConfiguredPublicUrl } from '../../utils/publicUrl';

interface PannelloLinkMaterialiDirettivoProps {
  linkRisorse: LinkRisorsaEsterna[];
  onSalvaLinkRisorse: (lista: LinkRisorsaEsterna[]) => void;
  volontari: Volontario[];
  operatoreCorrente: string;
  canAccessAdminOrPresident: boolean;
  onFeedback: (tipo: 'ok' | 'err', testo: string) => void;
}

export const PannelloLinkMaterialiDirettivo: React.FC<PannelloLinkMaterialiDirettivoProps> = ({
  linkRisorse,
  onSalvaLinkRisorse,
  volontari,
  operatoreCorrente,
  canAccessAdminOrPresident,
  onFeedback,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [titolo, setTitolo] = useState('');
  const [url, setUrl] = useState('');
  const [descrizione, setDescrizione] = useState('');
  const [categoria, setCategoria] = useState<string>(CATEGORIE_LINK_RISORSA[0]);
  const [visibilita, setVisibilita] = useState<LivelloVisibilitaLink>('direttivo');
  const [accessoTuttiVolontari, setAccessoTuttiVolontari] = useState<boolean>(true);
  const [volontariAbilitatiIds, setVolontariAbilitatiIds] = useState<string[]>([]);
  const [attivo, setAttivo] = useState<boolean>(true);

  const [ricercaVolontariPicker, setRicercaVolontariPicker] = useState('');
  const [ricercaLista, setRicercaLista] = useState('');
  const [filtroVis, setFiltroVis] = useState<'tutti' | LivelloVisibilitaLink>('tutti');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [copiatoLinkPubblico, setCopiatoLinkPubblico] = useState(false);

  const urlPaginaPubblica = useMemo(() => {
    const base = getConfiguredPublicUrl() || (typeof window !== 'undefined' ? window.location.origin : '');
    return buildLinkPubbliciUrl(base);
  }, []);

  const personeOrdinate = useMemo(() => {
    return [...(volontari || [])]
      .filter((v) => v && v.id && v.id !== 'admin-centrale-root')
      .sort((a, b) => {
        const cmp = (a.cognome || '').localeCompare(b.cognome || '', 'it', { sensitivity: 'base' });
        if (cmp !== 0) return cmp;
        return (a.nome || '').localeCompare(b.nome || '', 'it', { sensitivity: 'base' });
      });
  }, [volontari]);

  const personeFiltratePicker = useMemo(() => {
    const q = ricercaVolontariPicker.trim().toLowerCase();
    if (!q) return personeOrdinate;
    return personeOrdinate.filter((v) => {
      const full = `${v.cognome || ''} ${v.nome || ''} ${v.qualifica || ''} ${v.matricola || ''}`.toLowerCase();
      return full.includes(q);
    });
  }, [personeOrdinate, ricercaVolontariPicker]);

  const mappaNomiVolontari = useMemo(() => {
    const m = new Map<string, string>();
    for (const v of personeOrdinate) {
      m.set(v.id, `${v.cognome || ''} ${v.nome || ''}`.trim() || v.id);
    }
    return m;
  }, [personeOrdinate]);

  const resetForm = () => {
    setEditingId(null);
    setTitolo('');
    setUrl('');
    setDescrizione('');
    setCategoria(CATEGORIE_LINK_RISORSA[0]);
    setVisibilita('direttivo');
    setAccessoTuttiVolontari(true);
    setVolontariAbilitatiIds([]);
    setAttivo(true);
    setRicercaVolontariPicker('');
  };

  const iniziaModifica = (item: LinkRisorsaEsterna) => {
    setEditingId(item.id);
    setTitolo(item.titolo);
    setUrl(item.url);
    setDescrizione(item.descrizione || '');
    setCategoria(item.categoria || CATEGORIE_LINK_RISORSA[0]);
    setVisibilita(item.visibilita);
    setAccessoTuttiVolontari(
      item.visibilita === 'volontari' ? Boolean(item.accessoTuttiVolontari) : true
    );
    setVolontariAbilitatiIds(
      item.visibilita === 'volontari' && Array.isArray(item.volontariAbilitatiIds)
        ? [...item.volontariAbilitatiIds]
        : []
    );
    setAttivo(item.attivo !== false);
  };

  const toggleVolontarioAbilitato = (volId: string) => {
    setVolontariAbilitatiIds((prev) =>
      prev.includes(volId) ? prev.filter((id) => id !== volId) : [...prev, volId]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const titoloClean = titolo.trim();
    if (!titoloClean) {
      onFeedback('err', 'Inserisci il titolo del sito o della risorsa.');
      return;
    }
    const urlSicuro = sanitizzaUrlEsterno(url);
    if (!urlSicuro) {
      onFeedback('err', 'Inserisci un indirizzo web valido (es. https://www.dropbox.com/... o https://www.cfr.toscana.it).');
      return;
    }

    if (visibilita === 'volontari' && !accessoTuttiVolontari && volontariAbilitatiIds.length === 0) {
      onFeedback('err', 'Seleziona almeno un volontario/dipendente abilitato oppure attiva "Tutti i volontari e dipendenti".');
      return;
    }

    const nowIso = new Date().toISOString();
    if (editingId) {
      const esistente = linkRisorse.find((l) => l.id === editingId);
      const next = linkRisorse.map((item) => {
        if (item.id !== editingId) return item;
        const preserveAccess = !canAccessAdminOrPresident && item.visibilita === 'volontari';
        return {
          ...item,
          titolo: titoloClean,
          url: urlSicuro,
          descrizione: descrizione.trim() || undefined,
          categoria: categoria.trim() || 'Altro',
          visibilita: canAccessAdminOrPresident ? visibilita : item.visibilita,
          accessoTuttiVolontari:
            (canAccessAdminOrPresident ? visibilita : item.visibilita) === 'volontari'
              ? preserveAccess
                ? item.accessoTuttiVolontari
                : accessoTuttiVolontari
              : undefined,
          volontariAbilitatiIds:
            (canAccessAdminOrPresident ? visibilita : item.visibilita) === 'volontari'
              ? preserveAccess
                ? item.volontariAbilitatiIds || []
                : accessoTuttiVolontari
                ? []
                : volontariAbilitatiIds
              : [],
          attivo,
          modificatoDa: operatoreCorrente,
          updatedAt: nowIso,
          createdAt: esistente?.createdAt || item.createdAt || nowIso,
        };
      });
      onSalvaLinkRisorse(next);
      onFeedback('ok', `Link "${titoloClean}" aggiornato e sincronizzato.`);
    } else {
      const nuovo: LinkRisorsaEsterna = {
        id: `link-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        titolo: titoloClean,
        url: urlSicuro,
        descrizione: descrizione.trim() || undefined,
        categoria: categoria.trim() || 'Altro',
        visibilita,
        accessoTuttiVolontari: visibilita === 'volontari' ? accessoTuttiVolontari : undefined,
        volontariAbilitatiIds:
          visibilita === 'volontari' && !accessoTuttiVolontari ? volontariAbilitatiIds : [],
        attivo,
        ordine: 0,
        creatoDa: operatoreCorrente,
        modificatoDa: operatoreCorrente,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      onSalvaLinkRisorse([nuovo, ...linkRisorse]);
      onFeedback('ok', `Link "${titoloClean}" pubblicato e sincronizzato.`);
    }
    resetForm();
  };

  const handleCopiaUrlPubblico = async () => {
    try {
      await navigator.clipboard.writeText(urlPaginaPubblica);
      setCopiatoLinkPubblico(true);
      onFeedback('ok', 'Link della pagina pubblica copiato negli appunti.');
      setTimeout(() => setCopiatoLinkPubblico(false), 2500);
    } catch {
      onFeedback('err', 'Impossibile copiare automaticamente: seleziona manualmente il link.');
    }
  };

  const linkFiltrati = useMemo(() => {
    const q = ricercaLista.trim().toLowerCase();
    return linkRisorse.filter((l) => {
      if (filtroVis !== 'tutti' && l.visibilita !== filtroVis) return false;
      if (!q) return true;
      return (
        l.titolo.toLowerCase().includes(q) ||
        (l.descrizione || '').toLowerCase().includes(q) ||
        (l.categoria || '').toLowerCase().includes(q) ||
        l.url.toLowerCase().includes(q)
      );
    });
  }, [linkRisorse, filtroVis, ricercaLista]);

  const countDirettivo = linkRisorse.filter((l) => l.visibilita === 'direttivo').length;
  const countVolontari = linkRisorse.filter((l) => l.visibilita === 'volontari').length;
  const countPubblico = linkRisorse.filter((l) => l.visibilita === 'pubblico').length;

  const extractDomain = (rawUrl: string) => {
    try {
      return new URL(rawUrl).hostname.replace(/^www\./i, '');
    } catch {
      return rawUrl;
    }
  };

  return (
    <div className="space-y-4">
      {/* Banner Riepilogo 3 Livelli + Link Pagina Pubblica */}
      <div className="p-4 rounded-2xl bg-slate-900/90 border border-sky-500/40 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sky-300 font-black text-xs sm:text-sm uppercase">
              <Link2 className="w-4 h-4 shrink-0" />
              <span>Link Esterni &amp; Materiali dell&apos;Associazione (Dropbox, CFR Toscana, Portali)</span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-300 leading-relaxed">
              Pubblica collegamenti a siti esterni differenziati per visibilità: il <strong>Direttivo li vede tutti</strong>, i <strong>Volontari e Dipendenti vedono solo quelli abilitati da Admin/Presidente</strong>, e chi non ha credenziali vede <strong>solo i link Pubblici</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0 text-[11px] font-black">
            <span className="px-2.5 py-1 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300">
              Direttivo: {countDirettivo}
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-indigo-500/15 border border-indigo-500/40 text-indigo-300">
              Volontari: {countVolontari}
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300">
              Pubblici: {countPubblico}
            </span>
          </div>
        </div>

        {/* Barra Condivisione Pagina Pubblica Senza Login */}
        <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="text-[10px] font-black uppercase text-emerald-400 flex items-center gap-1">
              <Globe className="w-3.5 h-3.5" />
              <span>Link Pagina Pubblica (Accessibile senza credenziali • Mostra solo i link &quot;Pubblico&quot;)</span>
            </div>
            <div className="text-xs font-mono text-slate-200 truncate mt-0.5 select-all">
              {urlPaginaPubblica}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCopiaUrlPubblico}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[11px] uppercase flex items-center gap-1.5 cursor-pointer"
            >
              {copiatoLinkPubblico ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiatoLinkPubblico ? 'Copiato' : 'Copia Link'}</span>
            </button>
            <a
              href={urlPaginaPubblica}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold text-[11px] uppercase flex items-center gap-1"
            >
              <span>Apri</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Colonna Sinistra: Form Inserimento / Modifica Link & Abilitazioni */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3 h-fit"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <h3 className="text-xs font-black uppercase text-sky-300 flex items-center gap-1.5">
              <Plus className="w-4 h-4" />
              <span>{editingId ? 'Modifica Link / Risorsa' : 'Pubblica Nuovo Link Esterno'}</span>
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-[11px] font-bold text-slate-400 hover:text-white cursor-pointer"
              >
                Annulla
              </button>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              Titolo del sito / risorsa *
            </label>
            <input
              type="text"
              required
              maxLength={140}
              value={titolo}
              onChange={(e) => setTitolo(e.target.value)}
              placeholder="Es. Dropbox Materiali Associazione / CFR Toscana Allerte"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              Indirizzo Web (URL) *
            </label>
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.dropbox.com/... oppure https://www.cfr.toscana.it"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white font-mono focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              Categoria
            </label>
            <select
              value={categoria}
              onChange={(e) => setCategoria(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:border-sky-500 focus:outline-none"
            >
              {CATEGORIE_LINK_RISORSA.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              Descrizione breve (opzionale)
            </label>
            <textarea
              rows={2}
              maxLength={420}
              value={descrizione}
              onChange={(e) => setDescrizione(e.target.value)}
              placeholder="Es. Cartella condivisa con verbali, loghi, procedure e moduli scaricabili..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:border-sky-500 focus:outline-none resize-none"
            />
          </div>

          {/* Selettore Visibilità 3 Livelli */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-black uppercase text-slate-300">
              Chi può vedere questo link? *
            </label>
            <div className="grid grid-cols-1 gap-1.5">
              {(
                [
                  {
                    id: 'direttivo' as const,
                    label: '1. Solo Direttivo',
                    desc: 'Riservato a Consiglio Direttivo, Presidente e Amministratore',
                    icon: <Lock className="w-4 h-4 text-amber-400 shrink-0" />,
                    activeCls: 'bg-amber-500/15 border-amber-400 text-amber-200',
                  },
                  {
                    id: 'volontari' as const,
                    label: '2. Volontari & Dipendenti',
                    desc: 'Visibile al Direttivo + Volontari/Dipendenti abilitati',
                    icon: <Users className="w-4 h-4 text-indigo-400 shrink-0" />,
                    activeCls: 'bg-indigo-500/15 border-indigo-400 text-indigo-200',
                  },
                  {
                    id: 'pubblico' as const,
                    label: '3. Pubblico (Anche senza credenziali)',
                    desc: 'Visibile a Direttivo, Volontari e pagina pubblica senza login',
                    icon: <Globe className="w-4 h-4 text-emerald-400 shrink-0" />,
                    activeCls: 'bg-emerald-500/15 border-emerald-400 text-emerald-200',
                  },
                ]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!canAccessAdminOrPresident && editingId !== null && opt.id !== visibilita}
                  onClick={() => setVisibilita(opt.id)}
                  className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 transition-all cursor-pointer disabled:opacity-50 ${
                    visibilita === opt.id
                      ? opt.activeCls
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <div className="mt-0.5">{opt.icon}</div>
                  <div className="min-w-0">
                    <div className="text-xs font-black">{opt.label}</div>
                    <div className="text-[10.5px] opacity-80 leading-tight">{opt.desc}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Abilitazioni Volontari/Dipendenti (riservate ad Admin & Presidente) */}
          {visibilita === 'volontari' && (
            <div className="p-3 rounded-xl bg-indigo-950/30 border border-indigo-500/40 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase text-indigo-300 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Abilitazioni Volontari &amp; Dipendenti</span>
                </span>
                {!canAccessAdminOrPresident && (
                  <span className="text-[10px] font-bold text-amber-300">
                    Solo Admin / Presidente
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!canAccessAdminOrPresident}
                  onClick={() => setAccessoTuttiVolontari(true)}
                  className={`py-2 px-2.5 rounded-lg text-[11px] font-black border cursor-pointer disabled:opacity-50 ${
                    accessoTuttiVolontari
                      ? 'bg-indigo-600 text-white border-indigo-400'
                      : 'bg-slate-950 text-slate-300 border-slate-700'
                  }`}
                >
                  Tutti i volontari
                </button>
                <button
                  type="button"
                  disabled={!canAccessAdminOrPresident}
                  onClick={() => setAccessoTuttiVolontari(false)}
                  className={`py-2 px-2.5 rounded-lg text-[11px] font-black border cursor-pointer disabled:opacity-50 ${
                    !accessoTuttiVolontari
                      ? 'bg-indigo-600 text-white border-indigo-400'
                      : 'bg-slate-950 text-slate-300 border-slate-700'
                  }`}
                >
                  Solo abilitati ({volontariAbilitatiIds.length})
                </button>
              </div>

              {!accessoTuttiVolontari && (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={ricercaVolontariPicker}
                      onChange={(e) => setRicercaVolontariPicker(e.target.value)}
                      placeholder="Filtra volontario o dipendente..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:border-indigo-400 focus:outline-none"
                    />
                  </div>

                  {canAccessAdminOrPresident && (
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span className="text-slate-300 font-bold">
                        Selezionati: <strong className="text-indigo-300">{volontariAbilitatiIds.length}</strong> / {personeOrdinate.length}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setVolontariAbilitatiIds(personeOrdinate.map((v) => v.id))}
                          className="text-indigo-300 hover:underline font-bold cursor-pointer"
                        >
                          Tutti
                        </button>
                        <button
                          type="button"
                          onClick={() => setVolontariAbilitatiIds([])}
                          className="text-slate-400 hover:underline font-bold cursor-pointer"
                        >
                          Nessuno
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="max-h-44 overflow-y-auto rounded-lg bg-slate-950 border border-slate-800 divide-y divide-slate-800/70">
                    {personeFiltratePicker.map((v) => {
                      const checked = volontariAbilitatiIds.includes(v.id);
                      return (
                        <label
                          key={v.id}
                          className={`px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs cursor-pointer ${
                            checked ? 'bg-indigo-500/10 text-white' : 'text-slate-300 hover:bg-slate-900'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              disabled={!canAccessAdminOrPresident}
                              checked={checked}
                              onChange={() => toggleVolontarioAbilitato(v.id)}
                              className="w-3.5 h-3.5 accent-indigo-500 shrink-0"
                            />
                            <span className="truncate font-semibold">
                              {v.cognome} {v.nome}
                            </span>
                          </div>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {v.isDipendente ? 'Dipendente' : v.qualifica || 'Volontario'}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          <label className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 cursor-pointer">
            <span className="text-[11px] font-bold text-slate-200">
              Link attivo e visibile ai destinatari
            </span>
            <input
              type="checkbox"
              checked={attivo}
              onChange={(e) => setAttivo(e.target.checked)}
              className="w-4 h-4 accent-emerald-500"
            />
          </label>

          <button
            type="submit"
            className="w-full py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs uppercase flex items-center justify-center gap-1.5 shadow cursor-pointer active:scale-[0.99] transition-all"
          >
            <Link2 className="w-4 h-4" />
            <span>{editingId ? 'Salva Modifiche Link' : 'Pubblica Link Esterno'}</span>
          </button>
        </form>

        {/* Colonna Destra: Elenco Completo (Direttivo vede sempre tutto) */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={ricercaLista}
                onChange={(e) => setRicercaLista(e.target.value)}
                placeholder="Cerca tra tutti i link pubblicati..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: 'tutti', label: `Tutti (${linkRisorse.length})` },
                  { id: 'direttivo', label: `Direttivo (${countDirettivo})` },
                  { id: 'volontari', label: `Volontari (${countVolontari})` },
                  { id: 'pubblico', label: `Pubblici (${countPubblico})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFiltroVis(f.id)}
                  className={`px-2.5 py-1.5 rounded-xl text-[10.5px] font-black border cursor-pointer ${
                    filtroVis === f.id
                      ? 'bg-sky-600 text-white border-sky-400'
                      : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {linkFiltrati.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-900/70 border border-dashed border-slate-700 text-center space-y-2">
              <FolderOpen className="w-8 h-8 text-slate-500 mx-auto" />
              <div className="text-xs font-bold text-slate-300">
                {linkRisorse.length === 0
                  ? 'Nessun link esterno ancora pubblicato'
                  : 'Nessun link corrisponde al filtro selezionato'}
              </div>
              <p className="text-[11px] text-slate-400 max-w-md mx-auto">
                Usa il modulo a sinistra per pubblicare cartelle Dropbox, portali come CFR Toscana o risorse pubbliche con visibilità differenziata.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {linkFiltrati.map((item) => {
                const visBadge =
                  item.visibilita === 'direttivo'
                    ? {
                        cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
                        icon: <Shield className="w-3 h-3" />,
                        label: 'Solo Direttivo',
                      }
                    : item.visibilita === 'volontari'
                    ? {
                        cls: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
                        icon: <Users className="w-3 h-3" />,
                        label: item.accessoTuttiVolontari
                          ? 'Tutti i Volontari/Dipendenti'
                          : `Volontari Abilitati (${item.volontariAbilitatiIds?.length || 0})`,
                      }
                    : {
                        cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
                        icon: <Globe className="w-3 h-3" />,
                        label: 'Pubblico (Senza Login)',
                      };

                const nomiAbilitati =
                  item.visibilita === 'volontari' && !item.accessoTuttiVolontari && Array.isArray(item.volontariAbilitatiIds)
                    ? item.volontariAbilitatiIds
                        .map((id) => mappaNomiVolontari.get(id) || id)
                        .slice(0, 6)
                    : [];

                return (
                  <div
                    key={item.id}
                    className={`p-3.5 rounded-2xl border transition-all space-y-2 ${
                      item.attivo
                        ? 'bg-slate-900 border-slate-800 hover:border-sky-500/40'
                        : 'bg-slate-950/60 border-slate-800/70 opacity-70'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`px-2 py-0.5 rounded-lg border text-[10px] font-black uppercase flex items-center gap-1 ${visBadge.cls}`}>
                            {visBadge.icon}
                            <span>{visBadge.label}</span>
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-slate-950 border border-slate-800 text-[10px] font-bold text-slate-300">
                            {item.categoria || 'Altro'}
                          </span>
                          {!item.attivo && (
                            <span className="px-2 py-0.5 rounded-lg bg-red-500/20 border border-red-500/40 text-red-300 text-[10px] font-black uppercase">
                              Disattivato
                            </span>
                          )}
                        </div>

                        <h4 className="text-sm font-black text-white leading-snug">
                          {item.titolo}
                        </h4>

                        {item.descrizione && (
                          <p className="text-xs text-slate-300 leading-relaxed">
                            {item.descrizione}
                          </p>
                        )}

                        <div className="text-[11px] font-mono text-sky-400 truncate">
                          {extractDomain(item.url)} — <span className="text-slate-500">{item.url}</span>
                        </div>

                        {nomiAbilitati.length > 0 && (
                          <div className="text-[10.5px] text-indigo-200/90 bg-indigo-950/30 border border-indigo-500/30 rounded-lg px-2.5 py-1.5">
                            <strong className="text-indigo-300">Abilitati:</strong>{' '}
                            {nomiAbilitati.join(', ')}
                            {(item.volontariAbilitatiIds?.length || 0) > nomiAbilitati.length
                              ? ` + altri ${(item.volontariAbilitatiIds?.length || 0) - nomiAbilitati.length}`
                              : ''}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-black text-[11px] uppercase flex items-center gap-1"
                          title="Apri collegamento in una nuova scheda"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Apri</span>
                        </a>

                        <button
                          type="button"
                          onClick={() => iniziaModifica(item)}
                          className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                          title={
                            canAccessAdminOrPresident && item.visibilita === 'volontari'
                              ? 'Modifica link e abilitazioni volontari'
                              : 'Modifica link'
                          }
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const next = linkRisorse.map((l) =>
                              l.id === item.id
                                ? { ...l, attivo: !l.attivo, modificatoDa: operatoreCorrente, updatedAt: new Date().toISOString() }
                                : l
                            );
                            onSalvaLinkRisorse(next);
                            onFeedback('ok', `Link "${item.titolo}" ${item.attivo ? 'disattivato' : 'riattivato'}.`);
                          }}
                          className={`p-2 rounded-xl cursor-pointer ${
                            item.attivo
                              ? 'bg-emerald-950/70 hover:bg-emerald-900/70 text-emerald-300 border border-emerald-500/40'
                              : 'bg-slate-800 hover:bg-slate-700 text-slate-400'
                          }`}
                          title={item.attivo ? 'Disattiva link' : 'Riattiva link'}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>

                        {canAccessAdminOrPresident && (
                          deleteConfirmId === item.id ? (
                            <button
                              type="button"
                              onClick={() => {
                                const next = linkRisorse.filter((l) => l.id !== item.id);
                                onSalvaLinkRisorse(next);
                                if (editingId === item.id) resetForm();
                                setDeleteConfirmId(null);
                                onFeedback('ok', `Link "${item.titolo}" eliminato.`);
                              }}
                              className="px-2.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black text-[10px] uppercase cursor-pointer"
                            >
                              Conferma
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmId(item.id)}
                              className="p-2 rounded-xl bg-red-950/60 hover:bg-red-900/70 text-red-300 border border-red-500/30 cursor-pointer"
                              title="Elimina link"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
