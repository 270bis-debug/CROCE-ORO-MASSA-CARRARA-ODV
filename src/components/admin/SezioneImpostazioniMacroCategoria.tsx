import React, { useMemo, useState } from 'react';
import {
  Settings,
  ArrowLeft,
  Plus,
  Search,
  Pencil,
  Trash2,
  ShieldCheck,
  Bell,
  Sliders,
  BookOpenCheck,
  Users,
  CheckCircle2,
  X,
  RotateCcw,
  Lock,
  Sparkles,
  Check,
  AlertTriangle,
  Database,
} from 'lucide-react';
import { MacroCategoriaId } from '../../constants/macroCategorie';
import { Volontario } from '../DatabaseVolontariModal';
import {
  CanaleNotificaMacro,
  ImpostazioniMacroCategorieStore,
  TipoVoceImpostazioneMacro,
  VoceImpostazioneMacro,
  applicaEffettiVoceSistema,
  getDefaultVociPerMacro,
  isVolontarioAdminOPresidente,
  utenteHaAccessoAMacroCategoria,
} from '../../utils/impostazioniMacroCategorieStore';
import {
  DEFAULT_LISTA_ANIMALI,
  saveListaAnimali,
  useListaAnimali,
} from '../../utils/animaliStore';
import {
  DEFAULT_CATEGORIE_DOTAZIONE_MEZZI,
  resetCategorieDotazioneMezzi,
  salvaCategorieDotazioneMezzi,
  useCategorieDotazioneMezzi,
} from '../../utils/categorieDotazioneMezziStore';
import { realtime } from '../../services/realtime';

interface SezioneImpostazioniMacroCategoriaProps {
  macroId: MacroCategoriaId;
  macroTitolo: string;
  macroIcona: string;
  store: ImpostazioniMacroCategorieStore;
  volontari: Volontario[];
  canManageDelegations: boolean; // true SOLO per Amministratore e Presidente
  operatoreNome: string;
  onSaveStore: (nextStore: ImpostazioniMacroCategorieStore, summaryLog?: string) => void;
  onChiudi: () => void;
  onApriBackupCategoria?: () => void;
}

const CANALI_OPTIONS: Array<{ id: CanaleNotificaMacro; label: string; badgeClass: string }> = [
  { id: 'in_app', label: 'In-App', badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40' },
  { id: 'push', label: 'Push', badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  { id: 'email', label: 'Email', badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
  { id: 'radio', label: 'Radio', badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40' },
];

export const SezioneImpostazioniMacroCategoria: React.FC<SezioneImpostazioniMacroCategoriaProps> = ({
  macroId,
  macroTitolo,
  macroIcona,
  store,
  volontari,
  canManageDelegations,
  operatoreNome,
  onSaveStore,
  onChiudi,
  onApriBackupCategoria,
}) => {
  const [tabAttiva, setTabAttiva] = useState<'tutte' | TipoVoceImpostazioneMacro | 'deleghe' | 'animali' | 'categorie_dotazione'>('tutte');
  const [ricerca, setRicerca] = useState('');
  const [ricercaDelegati, setRicercaDelegati] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confermaEliminaId, setConfermaEliminaId] = useState<string | null>(null);

  // Gestione Lista Animali di Sistema (solo macrocategoria Centrale Operativa)
  const listaAnimali = useListaAnimali();
  const [nuovoAnimaleInput, setNuovoAnimaleInput] = useState('');
  const [animaleEditIndex, setAnimaleEditIndex] = useState<number | null>(null);
  const [animaleEditValore, setAnimaleEditValore] = useState('');

  const salvaListaAnimaliAggiornata = (prossimaLista: string[], msg: string) => {
    const saved = saveListaAnimali(prossimaLista);
    realtime.syncListaAnimali(saved.lista, saved.updatedAt);
    mostraFeedback(msg);
  };

  // Gestione Liste Categorie Dotazione Bordo (solo macrocategoria Mezzi & Flotta)
  const categorieDotazione = useCategorieDotazioneMezzi();
  const [nuovaCatDotazioneInput, setNuovaCatDotazioneInput] = useState('');
  const [catDotazioneEditIndex, setCatDotazioneEditIndex] = useState<number | null>(null);
  const [catDotazioneEditValore, setCatDotazioneEditValore] = useState('');

  const salvaCategorieDotazioneAggiornate = (prossime: string[], msg: string) => {
    const saved = salvaCategorieDotazioneMezzi(prossime);
    realtime.syncCategorieDotazioneMezzi(saved.lista, saved.updatedAt);
    mostraFeedback(msg);
  };

  // Stato modale Creazione / Modifica Voce
  const [editorAperto, setEditorAperto] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formTipo, setFormTipo] = useState<TipoVoceImpostazioneMacro>('impostazione');
  const [formTitolo, setFormTitolo] = useState('');
  const [formDescrizione, setFormDescrizione] = useState('');
  const [formValore, setFormValore] = useState('');
  const [formAttiva, setFormAttiva] = useState(true);
  const [formCanali, setFormCanali] = useState<CanaleNotificaMacro[]>(['in_app']);
  const [formDestinatari, setFormDestinatari] = useState('');
  const [formSoloAdminOPresidente, setFormSoloAdminOPresidente] = useState(false);
  const [formErrore, setFormErrore] = useState<string | null>(null);

  const vociMacro = useMemo<VoceImpostazioneMacro[]>(
    () => (Array.isArray(store.vociPerMacro?.[macroId]) ? store.vociPerMacro[macroId] : []),
    [store.vociPerMacro, macroId]
  );

  const delegatiAttuali = useMemo<string[]>(
    () => (Array.isArray(store.delegatiPerMacro?.[macroId]) ? store.delegatiPerMacro[macroId] : []),
    [store.delegatiPerMacro, macroId]
  );

  // Solo i volontari approvati (NON già Admin/Presidente) che hanno accesso a QUESTA specifica macro categoria
  const volontariIdoneiDelega = useMemo(() => {
    return volontari
      .filter((v) => {
        if (!v || !v.id) return false;
        if (v.approvato === false) return false;
        if (isVolontarioAdminOPresidente(v)) return false;
        return utenteHaAccessoAMacroCategoria(v, macroId);
      })
      .sort((a, b) => `${a.cognome || ''} ${a.nome || ''}`.localeCompare(`${b.cognome || ''} ${b.nome || ''}`, 'it'));
  }, [volontari, macroId]);

  const volontariIdoneiFiltrati = useMemo(() => {
    const q = ricercaDelegati.trim().toLowerCase();
    if (!q) return volontariIdoneiDelega;
    return volontariIdoneiDelega.filter((v) =>
      `${v.nome || ''} ${v.cognome || ''} ${v.qualifica || ''} ${v.caricaConsiglioDirettivo || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [volontariIdoneiDelega, ricercaDelegati]);

  const delegatiAttiviValidiCount = useMemo(() => {
    const validIds = new Set(volontariIdoneiDelega.map((v) => v.id));
    return delegatiAttuali.filter((id) => validIds.has(id)).length;
  }, [delegatiAttuali, volontariIdoneiDelega]);

  const conteggi = useMemo(() => {
    let impostazioni = 0;
    let regole = 0;
    let notifiche = 0;
    vociMacro.forEach((v) => {
      if (v.tipo === 'impostazione') impostazioni++;
      else if (v.tipo === 'regola') regole++;
      else if (v.tipo === 'notifica') notifiche++;
    });
    return { tutte: vociMacro.length, impostazioni, regole, notifiche };
  }, [vociMacro]);

  const vociFiltrate = useMemo(() => {
    const q = ricerca.trim().toLowerCase();
    return vociMacro.filter((v) => {
      if (
        tabAttiva !== 'tutte' &&
        tabAttiva !== 'deleghe' &&
        tabAttiva !== 'animali' &&
        tabAttiva !== 'categorie_dotazione' &&
        v.tipo !== tabAttiva
      )
        return false;
      if (!q) return true;
      return (
        v.titolo.toLowerCase().includes(q) ||
        v.descrizione.toLowerCase().includes(q) ||
        (v.valore || '').toLowerCase().includes(q) ||
        (v.destinatari || '').toLowerCase().includes(q)
      );
    });
  }, [vociMacro, tabAttiva, ricerca]);

  const mostraFeedback = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => {
      setFeedback((curr) => (curr === msg ? null : curr));
    }, 4000);
  };

  const apriNuovaVoce = (tipoDefault?: TipoVoceImpostazioneMacro) => {
    setEditingId(null);
    setFormTipo(
      tipoDefault ||
        (tabAttiva === 'impostazione' || tabAttiva === 'regola' || tabAttiva === 'notifica'
          ? tabAttiva
          : 'impostazione')
    );
    setFormTitolo('');
    setFormDescrizione('');
    setFormValore('');
    setFormAttiva(true);
    setFormCanali(['in_app', 'push']);
    setFormDestinatari('');
    setFormSoloAdminOPresidente(false);
    setFormErrore(null);
    setEditorAperto(true);
  };

  const apriModificaVoce = (voce: VoceImpostazioneMacro) => {
    if (voce.soloAdminOPresidente && !canManageDelegations) {
      mostraFeedback('Questa regola/notifica è modificabile esclusivamente da Amministratore o Presidente.');
      return;
    }
    setEditingId(voce.id);
    setFormTipo(voce.tipo);
    setFormTitolo(voce.titolo);
    setFormDescrizione(voce.descrizione);
    setFormValore(voce.valore || '');
    setFormAttiva(voce.attiva);
    setFormCanali(
      voce.canaliNotifica && voce.canaliNotifica.length > 0
        ? voce.canaliNotifica
        : voce.tipo === 'notifica'
        ? ['in_app']
        : []
    );
    setFormDestinatari(voce.destinatari || '');
    setFormSoloAdminOPresidente(Boolean(voce.soloAdminOPresidente));
    setFormErrore(null);
    setEditorAperto(true);
  };

  const handleToggleCanale = (c: CanaleNotificaMacro) => {
    setFormCanali((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  };

  const handleSalvaVoce = (e: React.FormEvent) => {
    e.preventDefault();
    const titoloClean = formTitolo.trim();
    const descClean = formDescrizione.trim();
    if (!titoloClean) {
      setFormErrore('Inserisci un titolo per la voce.');
      return;
    }
    if (!descClean) {
      setFormErrore('Inserisci una descrizione operativa.');
      return;
    }

    const existing = editingId ? vociMacro.find((v) => v.id === editingId) : undefined;
    if (existing?.soloAdminOPresidente && !canManageDelegations) {
      setFormErrore('Questa voce è riservata e modificabile solo da Amministratore o Presidente.');
      return;
    }
    const now = Date.now();
    const voceSalvata: VoceImpostazioneMacro = {
      id: existing?.id || `imp-${macroId}-${now}-${Math.random().toString(36).slice(2, 6)}`,
      macroId,
      tipo: formTipo,
      titolo: titoloClean,
      descrizione: descClean,
      valore: formValore.trim() || undefined,
      attiva: formAttiva,
      ...(formTipo === 'notifica'
        ? {
            canaliNotifica: formCanali.length > 0 ? formCanali : ['in_app'],
            destinatari: formDestinatari.trim() || undefined,
          }
        : formTipo === 'regola'
        ? {
            ...(formCanali.length > 0 ? { canaliNotifica: formCanali } : {}),
            ...(formDestinatari.trim() || existing?.destinatari !== undefined || formCanali.includes('email')
              ? { destinatari: formDestinatari.trim() }
              : {}),
          }
        : {}),
      ...(existing?.chiaveSistema ? { chiaveSistema: existing.chiaveSistema } : {}),
      ...(existing?.predefinita ? { predefinita: true } : {}),
      ...(canManageDelegations
        ? formSoloAdminOPresidente
          ? { soloAdminOPresidente: true }
          : {}
        : existing?.soloAdminOPresidente
        ? { soloAdminOPresidente: true }
        : {}),
      creataDa: existing?.creataDa || operatoreNome,
      modificataDa: operatoreNome,
      updatedAt: now,
    };

    if (voceSalvata.chiaveSistema) {
      applicaEffettiVoceSistema(voceSalvata, operatoreNome);
    }

    const nextList = existing
      ? vociMacro.map((v) => (v.id === existing.id ? voceSalvata : v))
      : [voceSalvata, ...vociMacro];

    onSaveStore(
      {
        ...store,
        vociPerMacro: {
          ...store.vociPerMacro,
          [macroId]: nextList,
        },
        updatedAt: now,
      },
      `${existing ? 'Modificata' : 'Inserita'} voce "${titoloClean}" in Impostazioni ${macroTitolo}`
    );

    setEditorAperto(false);
    mostraFeedback(existing ? `Voce "${titoloClean}" aggiornata.` : `Nuova voce "${titoloClean}" aggiunta.`);
  };

  const handleToggleAttiva = (voce: VoceImpostazioneMacro) => {
    if (voce.soloAdminOPresidente && !canManageDelegations) {
      mostraFeedback('Questa regola/notifica è modificabile esclusivamente da Amministratore o Presidente.');
      return;
    }
    const now = Date.now();
    const aggiornata: VoceImpostazioneMacro = {
      ...voce,
      attiva: !voce.attiva,
      modificataDa: operatoreNome,
      updatedAt: now,
    };
    if (aggiornata.chiaveSistema) {
      applicaEffettiVoceSistema(aggiornata, operatoreNome);
    }
    const nextList = vociMacro.map((v) => (v.id === voce.id ? aggiornata : v));
    onSaveStore(
      {
        ...store,
        vociPerMacro: {
          ...store.vociPerMacro,
          [macroId]: nextList,
        },
        updatedAt: now,
      },
      `${aggiornata.attiva ? 'Attivata' : 'Disattivata'} voce "${voce.titolo}" in Impostazioni ${macroTitolo}`
    );
  };

  const handleEliminaVoce = (voce: VoceImpostazioneMacro) => {
    if (voce.soloAdminOPresidente && !canManageDelegations) {
      mostraFeedback('Questa regola/notifica è modificabile/eliminabile esclusivamente da Amministratore o Presidente.');
      setConfermaEliminaId(null);
      return;
    }
    const now = Date.now();
    const nextList = vociMacro.filter((v) => v.id !== voce.id);
    const prevEliminate = Array.isArray(store.vociSistemaEliminate) ? store.vociSistemaEliminate : [];
    const nextEliminate = voce.predefinita
      ? Array.from(new Set([...prevEliminate, voce.id]))
      : prevEliminate;
    onSaveStore(
      {
        ...store,
        vociPerMacro: {
          ...store.vociPerMacro,
          [macroId]: nextList,
        },
        vociSistemaEliminate: nextEliminate,
        updatedAt: now,
      },
      `Eliminata voce "${voce.titolo}" da Impostazioni ${macroTitolo}`
    );
    setConfermaEliminaId(null);
    mostraFeedback(`Voce "${voce.titolo}" eliminata.`);
  };

  const handleRipristinaPredefiniteMancanti = () => {
    const defaults = getDefaultVociPerMacro(macroId);
    const existingIds = new Set(vociMacro.map((v) => v.id));
    const mancanti = defaults.filter((d) => !existingIds.has(d.id));
    if (mancanti.length === 0) {
      mostraFeedback('Tutte le impostazioni, regole e notifiche predefinite di questa categoria sono già presenti.');
      return;
    }
    const restoredIds = new Set(mancanti.map((m) => m.id));
    const nextEliminate = (store.vociSistemaEliminate || []).filter((id) => !restoredIds.has(id));
    const now = Date.now();
    onSaveStore(
      {
        ...store,
        vociPerMacro: {
          ...store.vociPerMacro,
          [macroId]: [...vociMacro, ...mancanti],
        },
        vociSistemaEliminate: nextEliminate,
        updatedAt: now,
      },
      `Ripristinate ${mancanti.length} voci predefinite in Impostazioni ${macroTitolo}`
    );
    mostraFeedback(`Ripristinate ${mancanti.length} voci predefinite.`);
  };

  const handleToggleDelega = (vol: Volontario) => {
    if (!canManageDelegations) return;
    if (!utenteHaAccessoAMacroCategoria(vol, macroId)) return;
    const now = Date.now();
    const isAlready = delegatiAttuali.includes(vol.id);
    const nextDelegati = isAlready
      ? delegatiAttuali.filter((id) => id !== vol.id)
      : [...delegatiAttuali, vol.id];

    onSaveStore(
      {
        ...store,
        delegatiPerMacro: {
          ...store.delegatiPerMacro,
          [macroId]: nextDelegati,
        },
        updatedAt: now,
      },
      `${isAlready ? 'Revocata' : 'Concessa'} delega Impostazioni ${macroTitolo} a ${vol.nome} ${vol.cognome}`
    );
    mostraFeedback(
      isAlready
        ? `Accesso Impostazioni ${macroTitolo} revocato a ${vol.nome} ${vol.cognome}.`
        : `Accesso Impostazioni ${macroTitolo} abilitato per ${vol.nome} ${vol.cognome}.`
    );
  };

  const badgeTipo = (tipo: TipoVoceImpostazioneMacro) => {
    if (tipo === 'regola') {
      return {
        label: 'Regola',
        cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
        icon: BookOpenCheck,
      };
    }
    if (tipo === 'notifica') {
      return {
        label: 'Notifica',
        cls: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
        icon: Bell,
      };
    }
    return {
      label: 'Impostazione',
      cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
      icon: Sliders,
    };
  };

  return (
    <div className="w-full max-w-[1440px] mx-auto space-y-4 animate-in fade-in duration-200">
      {/* HEADER PRINCIPALE SEZIONE IMPOSTAZIONI */}
      <div className="bg-gradient-to-r from-[#1d1a60] via-slate-900 to-slate-950 border-2 border-amber-500/50 rounded-2xl p-4 sm:p-5 shadow-2xl space-y-3.5">
        <div className="flex flex-col gap-3">
          {/* Riga 1: Icona, Titolo completo, Badge ruolo e Descrizione */}
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-300 shrink-0 shadow-inner">
              <Settings className="w-6 h-6" />
            </div>
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-base shrink-0">{macroIcona}</span>
                <h2 className="text-base sm:text-lg font-black uppercase text-white tracking-wide leading-tight break-words">
                  Impostazioni • {macroTitolo}
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-amber-500/20 text-amber-300 border border-amber-500/40 inline-flex items-center gap-1 shrink-0">
                  <Lock className="w-3 h-3" />
                  <span>{canManageDelegations ? 'Admin / Presidente' : 'Accesso Delegato'}</span>
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Centro unificato di impostazioni attive, regole operative e notifiche dedicate esclusivamente a questa macro categoria.
              </p>
            </div>
          </div>

          {/* Riga 2: Pulsanti di Azione (sempre ordinati e senza sovrapposizioni) */}
          <div className="flex items-center gap-2 flex-wrap pt-1">
            <button
              type="button"
              onClick={() => apriNuovaVoce()}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase inline-flex items-center gap-1.5 shadow-lg shadow-amber-500/20 cursor-pointer active:scale-95 transition-all"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Nuova Voce</span>
            </button>

            {onApriBackupCategoria && (
              <button
                type="button"
                onClick={onApriBackupCategoria}
                className="px-3 py-2 rounded-xl bg-purple-600/25 hover:bg-purple-600/40 text-purple-200 border border-purple-500/50 font-black text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                title={`Esporta o importa il backup .JSON della sola macro categoria ${macroTitolo}`}
              >
                <Database className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                <span>Esporta / Importa Backup</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleRipristinaPredefiniteMancanti}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              title="Ripristina eventuali voci di sistema eliminate"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              <span>Ripristina Predefinite</span>
            </button>

            <button
              type="button"
              onClick={onChiudi}
              className="sm:ml-auto px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-slate-200 border border-slate-700 font-black text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Torna a {macroTitolo}</span>
            </button>
          </div>
        </div>

        {/* BARRA TAB DI NAVIGAZIONE INTERNA */}
        <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-slate-800/90">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setTabAttiva('tutte')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase transition-all cursor-pointer border ${
                tabAttiva === 'tutte'
                  ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                  : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
              }`}
            >
              Tutte ({conteggi.tutte})
            </button>
            <button
              type="button"
              onClick={() => setTabAttiva('impostazione')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase inline-flex items-center gap-1.5 transition-all cursor-pointer border ${
                tabAttiva === 'impostazione'
                  ? 'bg-sky-500 text-slate-950 border-sky-400 shadow'
                  : 'bg-slate-950 text-sky-300 border-slate-800 hover:border-sky-500/50'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Impostazioni ({conteggi.impostazioni})</span>
            </button>
            <button
              type="button"
              onClick={() => setTabAttiva('regola')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase inline-flex items-center gap-1.5 transition-all cursor-pointer border ${
                tabAttiva === 'regola'
                  ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                  : 'bg-slate-950 text-amber-300 border-slate-800 hover:border-amber-500/50'
              }`}
            >
              <BookOpenCheck className="w-3.5 h-3.5" />
              <span>Regole ({conteggi.regole})</span>
            </button>
            <button
              type="button"
              onClick={() => setTabAttiva('notifica')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase inline-flex items-center gap-1.5 transition-all cursor-pointer border ${
                tabAttiva === 'notifica'
                  ? 'bg-purple-500 text-white border-purple-400 shadow'
                  : 'bg-slate-950 text-purple-300 border-slate-800 hover:border-purple-500/50'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Notifiche ({conteggi.notifiche})</span>
            </button>

            {macroId === 'centrale' && (
              <button
                type="button"
                onClick={() => setTabAttiva('animali')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase inline-flex items-center gap-1.5 transition-all cursor-pointer border ${
                  tabAttiva === 'animali'
                    ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                    : 'bg-slate-950 text-amber-300 border-amber-500/40 hover:border-amber-400'
                }`}
              >
                <span>🐾</span>
                <span>Lista Animali ({listaAnimali.length})</span>
              </button>
            )}

            {macroId === 'mezzi' && (
              <button
                type="button"
                onClick={() => setTabAttiva('categorie_dotazione')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase inline-flex items-center gap-1.5 transition-all cursor-pointer border ${
                  tabAttiva === 'categorie_dotazione'
                    ? 'bg-sky-400 text-slate-950 border-sky-300 shadow'
                    : 'bg-slate-950 text-sky-300 border-sky-500/40 hover:border-sky-400'
                }`}
              >
                <span>📦</span>
                <span>Categorie Dotazione ({categorieDotazione.length})</span>
              </button>
            )}

            {canManageDelegations && (
              <button
                type="button"
                onClick={() => setTabAttiva('deleghe')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase inline-flex items-center gap-1.5 transition-all cursor-pointer border ${
                  tabAttiva === 'deleghe'
                    ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow'
                    : 'bg-slate-950 text-emerald-300 border-emerald-500/40 hover:border-emerald-400'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Deleghe Accesso ({delegatiAttiviValidiCount})</span>
              </button>
            )}
          </div>

          {tabAttiva !== 'deleghe' && tabAttiva !== 'animali' && tabAttiva !== 'categorie_dotazione' && (
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={ricerca}
                onChange={(e) => setRicerca(e.target.value)}
                placeholder="Cerca impostazione, regola, notifica..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:ring-2 focus:ring-amber-400 focus:outline-none"
              />
            </div>
          )}
        </div>
      </div>

      {/* FEEDBACK OPERATIVO */}
      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-950/80 border border-emerald-500/60 text-emerald-200 text-xs font-bold flex items-center gap-2 shadow">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* CONTENUTO TAB: LISTA ANIMALI DI SISTEMA (SOLO CENTRALE OPERATIVA) */}
      {tabAttiva === 'animali' && macroId === 'centrale' ? (
        <div className="bg-slate-900 border border-amber-500/40 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-black uppercase text-amber-300 flex items-center gap-2">
                <span>🐾</span>
                <span>Lista Animali Presenti a Sistema ({listaAnimali.length})</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Gestisci il catalogo degli animali selezionabili nei menù a tendina della Centrale Operativa (anche per servizi multi-animale). Le modifiche vengono sincronizzate in cloud su tutti i dispositivi.
              </p>
            </div>
            <button
              type="button"
              onClick={() => salvaListaAnimaliAggiornata([...DEFAULT_LISTA_ANIMALI], 'Lista animali predefinita ripristinata.')}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Ripristina Lista Predefinita</span>
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = nuovoAnimaleInput.trim();
              if (!clean) return;
              if (listaAnimali.some((a) => a.toLowerCase() === clean.toLowerCase())) {
                mostraFeedback(`"${clean}" è già presente nella lista animali.`);
                return;
              }
              const senzaAltro = listaAnimali.filter((a) => a.toLowerCase() !== 'altro');
              const haAltro = listaAnimali.some((a) => a.toLowerCase() === 'altro');
              const prossima = haAltro ? [...senzaAltro, clean, 'Altro'] : [...listaAnimali, clean];
              salvaListaAnimaliAggiornata(prossima, `Animale "${clean}" aggiunto alla lista di sistema.`);
              setNuovoAnimaleInput('');
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={nuovoAnimaleInput}
              onChange={(e) => setNuovoAnimaleInput(e.target.value)}
              placeholder="Aggiungi nuovo animale (es. Capriolo, Cinghiale, Volpe, Riccio, Rapace...)"
              className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:ring-2 focus:ring-amber-400 focus:outline-none"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Aggiungi Animale</span>
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {listaAnimali.map((animale, idx) => {
              const isEditing = animaleEditIndex === idx;
              return (
                <div
                  key={`${animale}-${idx}`}
                  className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                >
                  {isEditing ? (
                    <div className="flex items-center gap-1.5 flex-1 min-w-0">
                      <input
                        type="text"
                        value={animaleEditValore}
                        onChange={(e) => setAnimaleEditValore(e.target.value)}
                        className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-slate-900 border border-amber-500/60 text-xs text-white"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const clean = animaleEditValore.trim();
                          if (!clean) return;
                          const next = listaAnimali.map((a, i) => (i === idx ? clean : a));
                          salvaListaAnimaliAggiornata(next, `Voce aggiornata in "${clean}".`);
                          setAnimaleEditIndex(null);
                          setAnimaleEditValore('');
                        }}
                        className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                        title="Salva modifica"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAnimaleEditIndex(null);
                          setAnimaleEditValore('');
                        }}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                        title="Annulla"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="text-xs font-bold text-white truncate">🐾 {animale}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setAnimaleEditIndex(idx);
                            setAnimaleEditValore(animale);
                          }}
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-blue-950 text-blue-300 border border-slate-700 cursor-pointer"
                          title="Modifica nome animale"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (listaAnimali.length <= 1) {
                              mostraFeedback('Deve rimanere almeno un animale nella lista di sistema.');
                              return;
                            }
                            const next = listaAnimali.filter((_, i) => i !== idx);
                            salvaListaAnimaliAggiornata(next, `"${animale}" rimosso dalla lista animali.`);
                          }}
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-950 text-rose-300 border border-slate-700 cursor-pointer"
                          title="Rimuovi animale dalla lista"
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
      ) : tabAttiva === 'categorie_dotazione' && macroId === 'mezzi' ? (
        <div className="bg-slate-900 border border-sky-500/40 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-black uppercase text-sky-300 flex items-center gap-2">
                <span>📦</span>
                <span>Liste Categorie Dotazione Bordo ({categorieDotazione.length})</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Gestisci le categorie che compaiono nel menù &ldquo;Categoria Dotazione&rdquo; quando si clicca su Nuova Dotazione Bordo. Include le {DEFAULT_CATEGORIE_DOTAZIONE_MEZZI.length} categorie predefinite, tutte modificabili anche da chi ha accesso alla sottosezione Dotazione Mezzi.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const reset = resetCategorieDotazioneMezzi();
                realtime.syncCategorieDotazioneMezzi(reset.lista, reset.updatedAt);
                mostraFeedback('Categorie Dotazione predefinite ripristinate.');
              }}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Ripristina Predefinite</span>
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = nuovaCatDotazioneInput.trim();
              if (!clean) return;
              if (categorieDotazione.some((c) => c.toLowerCase() === clean.toLowerCase())) {
                mostraFeedback(`La categoria "${clean}" è già presente.`);
                return;
              }
              salvaCategorieDotazioneAggiornate(
                [...categorieDotazione, clean],
                `Categoria dotazione "${clean}" aggiunta al menù Nuova Dotazione Bordo.`
              );
              setNuovaCatDotazioneInput('');
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={nuovaCatDotazioneInput}
              onChange={(e) => setNuovaCatDotazioneInput(e.target.value)}
              placeholder="Nuova categoria dotazione (es. Elettromedicale, Protezione Civile, Kit Veterinario...)"
              className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:ring-2 focus:ring-sky-400 focus:outline-none"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Aggiungi Categoria</span>
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {categorieDotazione.map((categoria, idx) => {
              const isEditing = catDotazioneEditIndex === idx;
              return (
                <div
                  key={`${categoria}-${idx}`}
                  className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                >
                  {isEditing ? (
                    <div className="flex items-center gap-1.5 flex-1 min-w-0">
                      <input
                        type="text"
                        value={catDotazioneEditValore}
                        onChange={(e) => setCatDotazioneEditValore(e.target.value)}
                        className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-slate-900 border border-sky-500/60 text-xs text-white"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const clean = catDotazioneEditValore.trim();
                          if (!clean) return;
                          const next = categorieDotazione.map((c, i) => (i === idx ? clean : c));
                          salvaCategorieDotazioneAggiornate(next, `Categoria aggiornata in "${clean}".`);
                          setCatDotazioneEditIndex(null);
                          setCatDotazioneEditValore('');
                        }}
                        className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                        title="Salva modifica"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCatDotazioneEditIndex(null);
                          setCatDotazioneEditValore('');
                        }}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                        title="Annulla"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="text-xs font-bold text-white truncate">📦 {categoria}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setCatDotazioneEditIndex(idx);
                            setCatDotazioneEditValore(categoria);
                          }}
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-blue-950 text-blue-300 border border-slate-700 cursor-pointer"
                          title="Modifica nome categoria"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (categorieDotazione.length <= 1) {
                              mostraFeedback('Deve rimanere almeno una categoria dotazione attiva.');
                              return;
                            }
                            const next = categorieDotazione.filter((_, i) => i !== idx);
                            salvaCategorieDotazioneAggiornate(next, `Categoria "${categoria}" rimossa.`);
                          }}
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-950 text-rose-300 border border-slate-700 cursor-pointer"
                          title="Rimuovi categoria"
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
      ) : tabAttiva === 'deleghe' && canManageDelegations ? (
        <div className="bg-slate-900 border border-emerald-500/40 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xl">
          <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-500/40 space-y-1.5">
            <div className="flex items-center gap-2 text-emerald-300 font-black text-xs uppercase">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Gestione Deleghe Sezione Impostazioni — {macroTitolo}</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Questa sezione è visibile in modo predefinito <strong>solo ad Amministratore e Presidente</strong>. Qui puoi autorizzare altri account a visualizzare, creare, modificare o eliminare le impostazioni, regole e notifiche di <strong>{macroTitolo}</strong>.
            </p>
            <p className="text-[11px] text-amber-300 font-semibold flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                Vincolo di sicurezza: compaiono nell'elenco esclusivamente i soggetti che hanno già accesso alla macro categoria "{macroTitolo}". Se l'accesso alla macro categoria viene revocato, anche la delega alle impostazioni decade automaticamente.
              </span>
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="text-xs text-slate-300 font-bold">
              Utenti idonei con accesso a "{macroTitolo}":{' '}
              <span className="text-emerald-400 font-mono">{volontariIdoneiDelega.length}</span> • Delegati attivi:{' '}
              <span className="text-amber-300 font-mono">{delegatiAttiviValidiCount}</span>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={ricercaDelegati}
                onChange={(e) => setRicercaDelegati(e.target.value)}
                placeholder="Cerca volontario idoneo..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:ring-2 focus:ring-emerald-400 focus:outline-none"
              />
            </div>
          </div>

          {volontariIdoneiFiltrati.length === 0 ? (
            <div className="p-6 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-2">
              <Users className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm font-bold text-slate-300">
                Nessun altro account ha attualmente accesso alla macro categoria "{macroTitolo}".
              </p>
              <p className="text-xs text-slate-400 max-w-lg mx-auto">
                Per delegare un soggetto alle impostazioni di questa categoria, abilita prima il suo accesso a "{macroTitolo}" da <strong>Database Volontari → Accesso Database &amp; Permessi</strong>.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {volontariIdoneiFiltrati.map((vol) => {
                const abilitato = delegatiAttuali.includes(vol.id);
                return (
                  <div
                    key={vol.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition-all ${
                      abilitato
                        ? 'bg-emerald-950/35 border-emerald-500/60 shadow-sm'
                        : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-black text-white truncate">
                        {vol.nome} {vol.cognome}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {vol.qualifica || 'Volontario'}
                        {vol.caricaConsiglioDirettivo ? ` • ${vol.caricaConsiglioDirettivo}` : ''}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleDelega(vol)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-all border ${
                        abilitato
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-300'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                      }`}
                    >
                      {abilitato ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Autorizzato</span>
                        </>
                      ) : (
                        <span>Abilita</span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* CONTENUTO TAB: ELENCO IMPOSTAZIONI / REGOLE / NOTIFICHE */
        <div className="space-y-3">
          {vociFiltrate.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-3">
              <Settings className="w-9 h-9 text-slate-600 mx-auto" />
              <div className="text-sm font-bold text-slate-300">
                Nessuna voce trovata in questa sezione.
              </div>
              <button
                type="button"
                onClick={() => apriNuovaVoce()}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Inserisci Nuova Voce</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {vociFiltrate.map((voce) => {
                const meta = badgeTipo(voce.tipo);
                const IconTipo = meta.icon;
                const inConfermaElimina = confermaEliminaId === voce.id;
                const bloccataSoloAdminPres = Boolean(voce.soloAdminOPresidente && !canManageDelegations);
                return (
                  <div
                    key={voce.id}
                    className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-all shadow-md ${
                      voce.attiva
                        ? 'bg-slate-900 border-slate-700/80 hover:border-amber-500/50'
                        : 'bg-slate-950/70 border-slate-800/80 opacity-75'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded-lg border text-[10px] font-black uppercase inline-flex items-center gap-1 ${meta.cls}`}
                          >
                            <IconTipo className="w-3 h-3" />
                            <span>{meta.label}</span>
                          </span>
                          {voce.chiaveSistema && (
                            <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold inline-flex items-center gap-1">
                              <Sparkles className="w-3 h-3" />
                              <span>Live Sistema</span>
                            </span>
                          )}
                          {voce.soloAdminOPresidente && (
                            <span
                              className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/40 text-[10px] font-black uppercase inline-flex items-center gap-1"
                              title="Modificabile esclusivamente da Amministratore e Presidente"
                            >
                              <Lock className="w-3 h-3" />
                              <span>Solo Admin / Presidente</span>
                            </span>
                          )}
                          {!voce.attiva && (
                            <span className="px-2 py-0.5 rounded-lg bg-slate-800 text-slate-400 border border-slate-700 text-[10px] font-bold uppercase">
                              Disattivata
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={bloccataSoloAdminPres}
                          onClick={() => handleToggleAttiva(voce)}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border transition-colors shrink-0 ${
                            bloccataSoloAdminPres
                              ? 'cursor-not-allowed opacity-70 bg-slate-800 text-slate-400 border-slate-700'
                              : voce.attiva
                              ? 'cursor-pointer bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/40'
                              : 'cursor-pointer bg-slate-800 hover:bg-slate-700 text-slate-400 border-slate-700'
                          }`}
                          title={
                            bloccataSoloAdminPres
                              ? 'Modificabile solo da Amministratore o Presidente'
                              : voce.attiva
                              ? 'Clicca per disattivare'
                              : 'Clicca per attivare'
                          }
                        >
                          {voce.attiva ? 'Attiva' : 'Spenta'}
                        </button>
                      </div>

                      <h3 className="text-sm font-black text-white leading-snug">{voce.titolo}</h3>
                      <p className="text-xs text-slate-300 leading-relaxed">{voce.descrizione}</p>

                      {voce.valore && (
                        <div className="p-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-slate-400 font-bold uppercase text-[10px]">Parametro / Valore:</span>
                          <span className="font-mono font-bold text-amber-300 text-right break-all">{voce.valore}</span>
                        </div>
                      )}

                      {(voce.tipo === 'notifica' ||
                        (voce.canaliNotifica && voce.canaliNotifica.length > 0) ||
                        voce.destinatari !== undefined) && (
                        <div className="space-y-1.5 pt-1">
                          {voce.canaliNotifica && voce.canaliNotifica.length > 0 && (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] font-bold uppercase text-slate-400">Canali:</span>
                              {voce.canaliNotifica.map((c) => {
                                const opt = CANALI_OPTIONS.find((x) => x.id === c);
                                return (
                                  <span
                                    key={c}
                                    className={`px-2 py-0.5 rounded-md border text-[10px] font-black uppercase ${
                                      opt?.badgeClass || 'bg-slate-800 text-slate-300 border-slate-700'
                                    }`}
                                  >
                                    {opt?.label || c}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                          {voce.destinatari !== undefined && (
                            <div className="text-[11px] text-slate-300 bg-slate-950/70 border border-slate-800/80 rounded-lg px-2.5 py-1.5 break-all">
                              <span className="font-bold text-amber-300">
                                {voce.tipo === 'regola' ? 'Destinatari Email Regola:' : 'Destinatari:'}
                              </span>{' '}
                              {voce.destinatari ? voce.destinatari : <span className="italic text-slate-500">Nessun destinatario configurato</span>}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* FOOTER AZIONI CARD */}
                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-800/80">
                      <span className="text-[10px] text-slate-500 truncate">
                        {voce.modificataDa
                          ? `Aggiornato da ${voce.modificataDa}`
                          : voce.predefinita
                          ? 'Configurazione predefinita di categoria'
                          : 'Configurazione personalizzata'}
                      </span>

                      {bloccataSoloAdminPres ? (
                        <span className="px-2.5 py-1 rounded-lg bg-amber-950/50 border border-amber-500/30 text-amber-300 text-[10px] font-bold inline-flex items-center gap-1 shrink-0">
                          <Lock className="w-3 h-3" />
                          <span>Sola lettura (Admin/Presidente)</span>
                        </span>
                      ) : (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => apriModificaVoce(voce)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Pencil className="w-3 h-3 text-amber-400" />
                            <span>Modifica</span>
                          </button>

                          {inConfermaElimina ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleEliminaVoce(voce)}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black uppercase cursor-pointer"
                              >
                                Conferma
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfermaEliminaId(null)}
                                className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfermaEliminaId(voce.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 border border-rose-500/40 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Elimina</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODALE CREAZIONE / MODIFICA VOCE */}
      {editorAperto && (
        <div
          className="fixed inset-0 z-[135] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          onClick={() => setEditorAperto(false)}
        >
          <div
            className="w-full max-w-lg bg-slate-900 border-2 border-amber-500/60 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-gradient-to-r from-[#1d1a60] via-slate-900 to-slate-950 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Settings className="w-4 h-4 text-amber-400 shrink-0" />
                <h3 className="text-sm font-black uppercase text-white truncate">
                  {editingId ? 'Modifica Voce' : 'Nuova Voce'} • {macroTitolo}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditorAperto(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSalvaVoce} className="p-4 space-y-3.5 overflow-y-auto text-xs">
              {formErrore && (
                <div className="p-2.5 rounded-xl bg-rose-950/80 border border-rose-500/60 text-rose-200 font-bold">
                  {formErrore}
                </div>
              )}

              <div>
                <label className="block text-slate-300 font-bold uppercase text-[11px] mb-1.5">
                  Tipologia Voce
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'impostazione', label: 'Impostazione', icon: Sliders },
                      { id: 'regola', label: 'Regola', icon: BookOpenCheck },
                      { id: 'notifica', label: 'Notifica', icon: Bell },
                    ] as const
                  ).map((opt) => {
                    const IconOpt = opt.icon;
                    const sel = formTipo === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFormTipo(opt.id)}
                        className={`p-2.5 rounded-xl border-2 font-black uppercase text-[11px] flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                          sel
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        <IconOpt className="w-3.5 h-3.5" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-bold uppercase text-[11px] mb-1">
                  Titolo <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formTitolo}
                  onChange={(e) => setFormTitolo(e.target.value)}
                  placeholder="Es. Preavviso scadenza patente autisti, Regola conferma turno..."
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-semibold focus:ring-2 focus:ring-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold uppercase text-[11px] mb-1">
                  Valore / Parametro (Opzionale)
                </label>
                <input
                  type="text"
                  value={formValore}
                  onChange={(e) => setFormValore(e.target.value)}
                  placeholder="Es. 15 giorni, Obbligatorio, presidenza@croceoro.org..."
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-amber-300 font-mono font-bold focus:ring-2 focus:ring-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold uppercase text-[11px] mb-1">
                  Descrizione / Regola Operativa <span className="text-rose-400">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  value={formDescrizione}
                  onChange={(e) => setFormDescrizione(e.target.value)}
                  placeholder="Descrivi il comportamento, il criterio applicato o quando scatta la notifica..."
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white focus:ring-2 focus:ring-amber-400 focus:outline-none"
                />
              </div>

              {(formTipo === 'notifica' || formTipo === 'regola') && (
                <div className="p-3 rounded-xl bg-purple-950/30 border border-purple-500/40 space-y-2.5">
                  <div>
                    <label className="block text-purple-200 font-bold uppercase text-[11px] mb-1.5">
                      Canali di Invio Notifica {formTipo === 'regola' ? '(Opzionale)' : ''}
                    </label>
                    <div className="flex items-center gap-2 flex-wrap">
                      {CANALI_OPTIONS.map((c) => {
                        const checked = formCanali.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => handleToggleCanale(c.id)}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-black uppercase cursor-pointer transition-all ${
                              checked
                                ? c.badgeClass
                                : 'bg-slate-950 text-slate-500 border-slate-800 hover:text-slate-300'
                            }`}
                          >
                            {checked ? '✓ ' : ''}
                            {c.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-purple-200 font-bold uppercase text-[11px] mb-1">
                      {formTipo === 'regola'
                        ? 'Indirizzi Email Destinatari della Regola (separati da virgola)'
                        : 'Destinatari Notifica'}
                    </label>
                    <input
                      type="text"
                      value={formDestinatari}
                      onChange={(e) => setFormDestinatari(e.target.value)}
                      placeholder={
                        formTipo === 'regola'
                          ? 'Es. presidenza@croceoro.org, tesoreria@croceoro.org'
                          : 'Es. Presidente, Responsabile Mezzi, Volontari Sezione...'
                      }
                      className="w-full p-2 rounded-xl bg-slate-950 border border-purple-500/40 text-white font-mono focus:ring-2 focus:ring-purple-400 focus:outline-none"
                    />
                    {formTipo === 'regola' && (
                      <p className="text-[10.5px] text-purple-200/80 mt-1">
                        Quando questa regola prevede un invio automatico via email, l&apos;email verrà inviata{' '}
                        <strong>esclusivamente</strong> agli indirizzi scritti in questo campo.
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <span className="font-bold text-slate-200">Stato Voce</span>
                <button
                  type="button"
                  onClick={() => setFormAttiva((prev) => !prev)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-black uppercase border cursor-pointer ${
                    formAttiva
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  {formAttiva ? 'Attiva' : 'Disattivata'}
                </button>
              </div>

              {canManageDelegations && (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-amber-950/25 border border-amber-500/35">
                  <div className="min-w-0">
                    <div className="font-bold text-amber-200 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>Modificabile solo da Amministratore e Presidente</span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Se attivo, gli utenti delegati possono visualizzare questa voce ma non modificarla o eliminarla.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFormSoloAdminOPresidente((prev) => !prev)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-black uppercase border cursor-pointer shrink-0 ${
                      formSoloAdminOPresidente
                        ? 'bg-amber-500/25 text-amber-200 border-amber-400'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                  >
                    {formSoloAdminOPresidente ? 'Protetta' : 'Standard'}
                  </button>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditorAperto(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black uppercase cursor-pointer shadow"
                >
                  {editingId ? 'Salva Modifiche' : 'Aggiungi Voce'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
