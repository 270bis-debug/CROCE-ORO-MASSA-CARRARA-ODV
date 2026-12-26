import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Shirt,
  PlusCircle,
  Trash2,
  Send,
  FileDown,
  CheckCircle2,
  AlertTriangle,
  Search,
  Package,
  Mail,
  Briefcase
} from 'lucide-react';
import type { Volontario } from './DatabaseVolontariModal';
import type { ArticoloVestiarioMagazzino, MovimentoMagazzino } from '../types/adminTypes';
import {
  CapoAggiuntivoVestiario,
  TAGLIE_DISPONIBILI,
  applicaEvidenziazioneUltimaConsegna,
  calcolaCauzioneTotale,
  creaDotazioneVuota
} from '../data/vestiarioDocumenti';
import {
  creaCatalogoVociVestiarioSistema,
  elaboraScaricoMagazzinoPerCapiAggiuntivi,
  inviaEmailConsegnaVestiarioAggiuntivo,
  trovaArticoloMagazzinoPerVoce
} from '../utils/vestiarioAggiuntivoHelper';
import { formatDateTimeItaly, formatISODateItaly } from '../utils/italianTime';
import { scaricaSchedaVestiarioPDF } from '../utils/pdfSchedaVestiario';
import { isVolontarioDipendente } from '../utils/tipiTurno';
import type { RicevutaContabile } from '../types/adminTypes';
import {
  calcolaVociDaCapiAggiuntiviPostCutoff,
  generaRicevutaCauzioneVestiario,
  scaricaPdfRicevutaVestiario,
} from '../utils/vestiarioCauzioneHelper';

interface ModalConsegnaUlterioriCapiVestiarioProps {
  isOpen: boolean;
  onClose: () => void;
  volontari: Volontario[];
  volontarioInizialeId?: string | null;
  magazzinoVestiario: ArticoloVestiarioMagazzino[];
  movimentiMagazzino: MovimentoMagazzino[];
  onAggiornaVolontari: (nuoviVolontari: Volontario[]) => void;
  onAggiornaMagazzinoVestiario?: (nuovi: ArticoloVestiarioMagazzino[]) => void;
  onAggiornaMovimentiMagazzino?: (nuovi: MovimentoMagazzino[]) => void;
  onNotificaRadio?: (testo: string, tipo?: 'centrale' | 'mezzo' | 'sistema' | 'allarme') => void;
  operatoreCorrente?: string;
  isAdminOrPresidente?: boolean;
  ricevuteContabilita?: RicevutaContabile[];
  onAggiornaRicevuteContabilita?: (ricevute: RicevutaContabile[]) => void;
}

const TAGLIE_CALZATURE = ['36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46'];

export const ModalConsegnaUlterioriCapiVestiario: React.FC<ModalConsegnaUlterioriCapiVestiarioProps> = ({
  isOpen,
  onClose,
  volontari,
  volontarioInizialeId = null,
  magazzinoVestiario,
  movimentiMagazzino,
  onAggiornaVolontari,
  onAggiornaMagazzinoVestiario,
  onAggiornaMovimentiMagazzino,
  onNotificaRadio,
  operatoreCorrente = 'Operatore Vestiario & DPI',
  isAdminOrPresidente = false,
  ricevuteContabilita = [],
  onAggiornaRicevuteContabilita
}) => {
  const catalogoVoci = useMemo(
    () => creaCatalogoVociVestiarioSistema(magazzinoVestiario),
    [magazzinoVestiario]
  );

  const [selectedVolId, setSelectedVolId] = useState<string>('');
  const [ricercaVolontario, setRicercaVolontario] = useState<string>('');
  const [selectedVoceId, setSelectedVoceId] = useState<string>('');
  const [filtroCategoria, setFiltroCategoria] = useState<string>('tutte');
  const [tagliaScelta, setTagliaScelta] = useState<string>('L');
  const [quantita, setQuantita] = useState<number>(1);
  const [dataConsegna, setDataConsegna] = useState<string>(() => formatISODateItaly());
  const [cauzioneTotaleRiga, setCauzioneTotaleRiga] = useState<string>('0');
  const [esenteCauzione, setEsenteCauzione] = useState<boolean>(false);
  const [noteCapo, setNoteCapo] = useState<string>('');
  const [metodoIncassoCauzione, setMetodoIncassoCauzione] = useState<string>('Contanti');
  const [capiInCoda, setCapiInCoda] = useState<CapoAggiuntivoVestiario[]>([]);
  const [invioInCorso, setInvioInCorso] = useState<boolean>(false);
  const [esitoSalvataggio, setEsitoSalvataggio] = useState<{
    volontario: Volontario;
    capiSalvati: CapoAggiuntivoVestiario[];
    emailInviata: boolean;
    destinatari: string[];
    erroreEmail?: string;
    ricevutaGenerata?: RicevutaContabile;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setEsitoSalvataggio(null);
    setCapiInCoda([]);
    setRicercaVolontario('');
    setDataConsegna(formatISODateItaly());
    setQuantita(1);
    setNoteCapo('');

    const targetId =
      volontarioInizialeId && volontari.some((v) => v.id === volontarioInizialeId)
        ? volontarioInizialeId
        : volontari[0]?.id || '';
    setSelectedVolId(targetId);

    if (catalogoVoci.length > 0) {
      const prima = catalogoVoci[0];
      setSelectedVoceId(prima.id);
      setTagliaScelta(prima.tagliaPredefinita || 'L');
      setCauzioneTotaleRiga(String(prima.cauzioneDefault || 0));
      setEsenteCauzione((prima.cauzioneDefault || 0) <= 0);
    }
  }, [isOpen, volontarioInizialeId, volontari, catalogoVoci]);

  const categorieDisponibili = useMemo(() => {
    const cats = Array.from(new Set(catalogoVoci.map((v) => v.categoria))).filter(Boolean);
    return cats;
  }, [catalogoVoci]);

  const vociFiltrate = useMemo(() => {
    if (filtroCategoria === 'tutte') return catalogoVoci;
    return catalogoVoci.filter((v) => v.categoria === filtroCategoria);
  }, [catalogoVoci, filtroCategoria]);

  const voceSelezionata = useMemo(
    () => catalogoVoci.find((v) => v.id === selectedVoceId) || vociFiltrate[0] || catalogoVoci[0],
    [catalogoVoci, vociFiltrate, selectedVoceId]
  );

  const volontariFiltrati = useMemo(() => {
    const q = ricercaVolontario.trim().toLowerCase();
    const sorted = [...volontari].sort((a, b) =>
      `${a.cognome} ${a.nome}`.localeCompare(`${b.cognome} ${b.nome}`)
    );
    if (!q) return sorted;
    return sorted.filter((v) =>
      `${v.nome} ${v.cognome} ${v.matricola || ''} ${v.qualifica || ''}`.toLowerCase().includes(q)
    );
  }, [volontari, ricercaVolontario]);

  const targetVolontario = useMemo(
    () => volontari.find((v) => v.id === selectedVolId) || null,
    [volontari, selectedVolId]
  );

  const articoloMagazzinoAbbinato = useMemo(() => {
    if (!voceSelezionata) return undefined;
    return trovaArticoloMagazzinoPerVoce(magazzinoVestiario, voceSelezionata, tagliaScelta);
  }, [magazzinoVestiario, voceSelezionata, tagliaScelta]);

  if (!isOpen) return null;

  const handleCambioVoce = (voceId: string) => {
    setSelectedVoceId(voceId);
    const v = catalogoVoci.find((item) => item.id === voceId);
    if (v) {
      setTagliaScelta(v.tagliaPredefinita || 'L');
      const baseCauz = v.cauzioneDefault || 0;
      setCauzioneTotaleRiga(String(baseCauz * Math.max(1, quantita)));
      setEsenteCauzione(baseCauz <= 0);
    }
  };

  const handleCambioQuantita = (newQty: number) => {
    const safeQty = Math.max(1, Math.min(99, Math.floor(newQty) || 1));
    setQuantita(safeQty);
    if (voceSelezionata && !esenteCauzione) {
      setCauzioneTotaleRiga(String((voceSelezionata.cauzioneDefault || 0) * safeQty));
    }
  };

  const handleAggiungiInCoda = () => {
    if (!voceSelezionata) return;
    const qty = Math.max(1, Math.floor(quantita) || 1);
    const cauzNum = esenteCauzione
      ? 0
      : Math.max(0, Number(String(cauzioneTotaleRiga).replace(',', '.')) || 0);

    const nuovoCapo: CapoAggiuntivoVestiario = {
      id: `capo-agg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      voceSistemaId: voceSelezionata.id,
      articoloMagazzinoId: articoloMagazzinoAbbinato?.id || voceSelezionata.articoloMagazzinoId,
      nome: voceSelezionata.nome,
      categoria: voceSelezionata.categoria,
      taglia: tagliaScelta.trim() || 'Taglia Unica',
      quantita: qty,
      dataConsegna: dataConsegna || formatISODateItaly(),
      cauzioneApplicata: cauzNum,
      esenteCauzione,
      isUltimaConsegna: true,
      note: noteCapo.trim() || undefined,
      operatoreConsegna: operatoreCorrente || 'Operatore Vestiario & DPI',
      dataOraInserimento: formatDateTimeItaly(undefined, false),
    };

    setCapiInCoda((prev) => [...prev, nuovoCapo]);
    setNoteCapo('');
    setQuantita(1);
    setEsitoSalvataggio(null);
  };

  const handleRimuoviDaCoda = (id: string) => {
    setCapiInCoda((prev) => prev.filter((c) => c.id !== id));
  };

  const handleConfermaConsegnaEInviaEmail = async () => {
    if (!targetVolontario || capiInCoda.length === 0 || invioInCorso) return;
    setInvioInCorso(true);

    try {
      const vestPrecedente = targetVolontario.vestiario;
      const baseVest = vestPrecedente
        ? JSON.parse(JSON.stringify(vestPrecedente))
        : creaDotazioneVuota();

      const nuovaVestRaw = {
        ...baseVest,
        capiAggiuntivi: [...(baseVest.capiAggiuntivi || []), ...capiInCoda],
      };

      const vestiarioAggiornato = applicaEvidenziazioneUltimaConsegna(nuovaVestRaw, vestPrecedente);
      const volontarioAggiornato: Volontario = {
        ...targetVolontario,
        vestiario: vestiarioAggiornato,
      };

      const nuoviVolontari = volontari.map((v) =>
        v.id === targetVolontario.id ? volontarioAggiornato : v
      );
      onAggiornaVolontari(nuoviVolontari);

      // Scarico magazzino e movimento registro
      if (onAggiornaMagazzinoVestiario && magazzinoVestiario.length > 0) {
        const { magazzinoAggiornato, movimentiAggiornati, numeroMovimentiCreati } =
          elaboraScaricoMagazzinoPerCapiAggiuntivi({
            capiInseriti: capiInCoda,
            magazzinoVestiario,
            movimentiMagazzino,
            destinatarioNome: `${targetVolontario.cognome} ${targetVolontario.nome}`.trim(),
            operatoreNome: operatoreCorrente || 'Operatore Vestiario & DPI',
          });
        if (numeroMovimentiCreati > 0) {
          onAggiornaMagazzinoVestiario(magazzinoAggiornato);
          if (onAggiornaMovimentiMagazzino) {
            onAggiornaMovimentiMagazzino(movimentiAggiornati);
          }
        }
      }

      // Ricevuta automatica cauzione vestiario per consegne con data > 27/12/2026
      let ricevutaGenerata: RicevutaContabile | undefined;
      const vociCauzPostCutoff = calcolaVociDaCapiAggiuntiviPostCutoff(capiInCoda);
      if (vociCauzPostCutoff.length > 0 && onAggiornaRicevuteContabilita) {
        ricevutaGenerata = generaRicevutaCauzioneVestiario({
          volontario: volontarioAggiornato,
          voci: vociCauzPostCutoff,
          ricevuteEsistenti: ricevuteContabilita || [],
          operatoreCorrente: operatoreCorrente || 'Operatore Vestiario & DPI',
          metodoPagamento: metodoIncassoCauzione || 'Contanti',
        });
        onAggiornaRicevuteContabilita([ricevutaGenerata, ...(ricevuteContabilita || [])]);
        scaricaPdfRicevutaVestiario(ricevutaGenerata, volontari);
        onNotificaRadio?.(
          `🧾 RICEVUTA CAUZIONE VESTIARIO: Emessa ${ricevutaGenerata.numeroProgressivo} (€ ${ricevutaGenerata.importoTotale.toFixed(2).replace('.', ',')}) per ${volontarioAggiornato.nome} ${volontarioAggiornato.cognome} in Contabilità > Ricevute Vestiario.`,
          'sistema'
        );
      }

      // Invio email automatica a presidenza@croceoro.org con Scheda PDF allegata
      const emailRes = await inviaEmailConsegnaVestiarioAggiuntivo({
        volontarioAggiornato,
        capiInseriti: capiInCoda,
        operatoreNome: operatoreCorrente || 'Operatore Vestiario & DPI',
        operatoreRuolo: isAdminOrPresidente
          ? 'Amministratore / Presidenza'
          : 'Operatore Sezione Vestiario & DPI',
        onNotificaRadio,
      });

      setEsitoSalvataggio({
        volontario: volontarioAggiornato,
        capiSalvati: capiInCoda,
        emailInviata: emailRes.inviataEmail,
        destinatari: emailRes.destinatari,
        erroreEmail: emailRes.error,
        ricevutaGenerata,
      });
      setCapiInCoda([]);
    } finally {
      setInvioInCorso(false);
    }
  };

  const isCalzatura =
    voceSelezionata?.categoria?.toLowerCase().includes('calzatur') ||
    voceSelezionata?.nome?.toLowerCase().includes('scarp');

  return (
    <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-[130] flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 border-2 border-amber-500/70 rounded-3xl max-w-4xl w-full my-auto max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden text-slate-200">
        {/* Header */}
        <div className="bg-slate-950 p-4 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center shrink-0">
              <Shirt className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wide">
                Consegna Ulteriori Capi Vestiario &amp; DPI (Inserimenti Illimitati)
              </h3>
              <p className="text-xs text-slate-400">
                Seleziona tra le voci Vestiario &amp; DPI a sistema. Ogni inserimento invia email e allegato PDF a{' '}
                <strong className="text-amber-300">presidenza@croceoro.org</strong>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {esitoSalvataggio && (
            <div className="p-4 rounded-2xl bg-emerald-950/40 border border-emerald-500/50 space-y-2.5 animate-in fade-in">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="flex-1 text-xs text-emerald-100 space-y-1">
                  <div className="font-black text-sm text-emerald-300">
                    Consegna registrata per {esitoSalvataggio.volontario.nome} {esitoSalvataggio.volontario.cognome} ({esitoSalvataggio.capiSalvati.length}{' '}
                    {esitoSalvataggio.capiSalvati.length === 1 ? 'voce' : 'voci'})
                  </div>
                  <div className="flex items-center gap-1.5 text-emerald-200">
                    <Mail className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span>
                      {esitoSalvataggio.emailInviata
                        ? `Email con Scheda Vestiario PDF allegata inviata a ${esitoSalvataggio.destinatari.join(', ')}.`
                        : `Notifica email predisposta verso ${esitoSalvataggio.destinatari.join(', ')}${esitoSalvataggio.erroreEmail ? ` (${esitoSalvataggio.erroreEmail})` : ''}.`}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => scaricaSchedaVestiarioPDF(esitoSalvataggio.volontario)}
                  className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>Scarica Scheda Vestiario PDF Allegata</span>
                </button>
                {esitoSalvataggio.ricevutaGenerata && (
                  <button
                    type="button"
                    onClick={() => scaricaPdfRicevutaVestiario(esitoSalvataggio.ricevutaGenerata!, volontari)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    <span>
                      Scarica Ricevuta Cauzione {esitoSalvataggio.ricevutaGenerata.numeroProgressivo} (PDF Tesoriere)
                    </span>
                  </button>
                )}
                <span className="text-[11px] text-slate-300">
                  Puoi aggiungere altri capi qui sotto infinite volte.
                </span>
              </div>
            </div>
          )}

          {/* 1. Scelta Assegnatario (Volontario o Dipendente) */}
          <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-black uppercase text-amber-300">
                1. Seleziona Volontario o Personale Dipendente
              </span>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={ricercaVolontario}
                  onChange={(e) => setRicercaVolontario(e.target.value)}
                  placeholder="Filtra per nome o matricola..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <select
              value={selectedVolId}
              onChange={(e) => {
                setSelectedVolId(e.target.value);
                setEsitoSalvataggio(null);
              }}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-bold focus:outline-none focus:border-amber-500"
            >
              {volontariFiltrati.map((v) => {
                const isDip = isVolontarioDipendente(v);
                const extraCount = v.vestiario?.capiAggiuntivi?.length || 0;
                return (
                  <option key={v.id} value={v.id}>
                    {v.cognome} {v.nome} — {isDip ? 'DIPENDENTE' : 'Volontario'} ({v.qualifica})
                    {v.matricola ? ` • ${v.matricola}` : ''}
                    {extraCount > 0 ? ` • [${extraCount} capi aggiuntivi già in scheda]` : ''}
                  </option>
                );
              })}
            </select>

            {targetVolontario && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-slate-900/80 px-3 py-2 rounded-xl border border-slate-800">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-white">
                    {targetVolontario.nome} {targetVolontario.cognome}
                  </span>
                  {isVolontarioDipendente(targetVolontario) && (
                    <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 text-[10px] font-black uppercase flex items-center gap-1">
                      <Briefcase className="w-3 h-3" /> Dipendente
                    </span>
                  )}
                  <span className="text-slate-400">
                    Ulteriori capi già assegnati:{' '}
                    <strong className="text-amber-300">
                      {targetVolontario.vestiario?.capiAggiuntivi?.length || 0}
                    </strong>
                  </span>
                </div>
                <span className="font-mono text-amber-300 font-bold">
                  Cauzione attuale: € {calcolaCauzioneTotale(targetVolontario.vestiario).totale.toFixed(2).replace('.', ',')}
                </span>
              </div>
            )}
          </div>

          {/* 2. Scelta Voce Vestiario & DPI a Sistema */}
          <div className="p-4 rounded-2xl bg-slate-950/70 border border-amber-500/30 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-black uppercase text-amber-300 flex items-center gap-1.5">
                <Package className="w-4 h-4 text-amber-400" />
                <span>2. Scegli Voce Vestiario &amp; DPI dal Sistema</span>
              </span>
              <select
                value={filtroCategoria}
                onChange={(e) => setFiltroCategoria(e.target.value)}
                className="px-2.5 py-1 rounded-xl bg-slate-900 border border-slate-700 text-[11px] text-slate-200 focus:outline-none focus:border-amber-500"
              >
                <option value="tutte">Tutte le categorie ({catalogoVoci.length})</option>
                {categorieDisponibili.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Articolo / Voce Vestiario &amp; DPI a Sistema *
              </label>
              <select
                value={voceSelezionata?.id || ''}
                onChange={(e) => handleCambioVoce(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-semibold focus:outline-none focus:border-amber-500"
              >
                {vociFiltrate.map((voce) => (
                  <option key={voce.id} value={voce.id}>
                    [{voce.categoria}] {voce.nome}
                    {voce.tagliaPredefinita ? ` • Tg. ${voce.tagliaPredefinita}` : ''}
                    {typeof voce.giacenzaAttuale === 'number' ? ` • Magazzino: ${voce.giacenzaAttuale} disp.` : ''}
                    {voce.cauzioneDefault > 0 ? ` • Cauz. € ${voce.cauzioneDefault.toFixed(2)}` : ''}
                  </option>
                ))}
              </select>
              {articoloMagazzinoAbbinato && (
                <div className="text-[10.5px] text-slate-400 mt-1 flex items-center gap-2">
                  <span>
                    Collegamento magazzino attivo: <strong className="text-slate-200">{articoloMagazzinoAbbinato.nome}</strong> (Tg. {articoloMagazzinoAbbinato.taglia}) — Giacenza attuale:{' '}
                    <strong
                      className={
                        articoloMagazzinoAbbinato.giacenzaAttuale <= articoloMagazzinoAbbinato.scortaMinima
                          ? 'text-red-400'
                          : 'text-emerald-400'
                      }
                    >
                      {articoloMagazzinoAbbinato.giacenzaAttuale} pz
                    </strong>
                  </span>
                </div>
              )}
            </div>

            {/* Taglia */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-slate-300">Taglia / Misura *</label>
                <input
                  type="text"
                  value={tagliaScelta}
                  onChange={(e) => setTagliaScelta(e.target.value)}
                  placeholder="Oppure digita taglia personalizzata"
                  className="w-48 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-amber-300 font-bold text-xs focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(isCalzatura ? TAGLIE_CALZATURE : [...TAGLIE_DISPONIBILI, 'Taglia Unica']).map((tg) => (
                  <button
                    key={tg}
                    type="button"
                    onClick={() => setTagliaScelta(tg)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      tagliaScelta === tg
                        ? 'bg-amber-500 text-slate-950 font-black shadow'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {tg}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Quantità Consegnata</label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={quantita}
                  onChange={(e) => handleCambioQuantita(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-mono font-bold focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Data Consegna</label>
                <input
                  type="date"
                  value={dataConsegna}
                  onChange={(e) => setDataConsegna(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-slate-300">Cauzione Riga (€)</label>
                  <label className="flex items-center gap-1 text-[10.5px] text-emerald-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={esenteCauzione}
                      onChange={(e) => {
                        setEsenteCauzione(e.target.checked);
                        if (e.target.checked) setCauzioneTotaleRiga('0');
                        else if (voceSelezionata) {
                          setCauzioneTotaleRiga(String((voceSelezionata.cauzioneDefault || 0) * quantita));
                        }
                      }}
                      className="w-3.5 h-3.5 accent-emerald-500"
                    />
                    <span>Esente</span>
                  </label>
                </div>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  disabled={esenteCauzione}
                  value={esenteCauzione ? '0' : cauzioneTotaleRiga}
                  onChange={(e) => setCauzioneTotaleRiga(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-amber-300 text-xs font-mono font-bold disabled:opacity-40 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Note / Motivazione Consegna (Opzionale)
              </label>
              <input
                type="text"
                value={noteCapo}
                onChange={(e) => setNoteCapo(e.target.value)}
                placeholder="Es. Fornitura integrativa / Sostituzione DPI usurato..."
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs placeholder-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={handleAggiungiInCoda}
                disabled={!voceSelezionata}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase flex items-center gap-1.5 shadow-md cursor-pointer active:scale-95"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Aggiungi Capo alla Consegna (Illimitato)</span>
              </button>
            </div>
          </div>

          {/* 3. Capi aggiunti pronti per la conferma */}
          {capiInCoda.length > 0 && (
            <div className="p-4 rounded-2xl bg-blue-950/30 border border-blue-500/40 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase text-blue-300">
                  Capi da Registrare e Notificare ({capiInCoda.length})
                </span>
                <span className="text-[11px] text-slate-400">
                  Puoi continuare ad aggiungere altri capi prima di confermare
                </span>
              </div>
              <div className="space-y-1.5">
                {capiInCoda.map((c, idx) => (
                  <div
                    key={c.id}
                    className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">
                        #{idx + 1} — {c.quantita}x {c.nome}{' '}
                        <span className="text-amber-300 font-mono">(Tg. {c.taglia})</span>
                      </div>
                      <div className="text-[10.5px] text-slate-400 flex flex-wrap gap-2">
                        <span>Consegna: {c.dataConsegna}</span>
                        <span>
                          Cauzione: {c.esenteCauzione ? 'Esente' : `€ ${(c.cauzioneApplicata || 0).toFixed(2)}`}
                        </span>
                        {c.note && <span>• Note: {c.note}</span>}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRimuoviDaCoda(c.id)}
                      className="p-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/30 text-red-400 border border-red-500/30 cursor-pointer shrink-0"
                      title="Rimuovi riga"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              {(() => {
                const vociCauz = calcolaVociDaCapiAggiuntiviPostCutoff(capiInCoda);
                if (vociCauz.length === 0) return null;
                const totCauz = vociCauz.reduce((s, v) => s + v.importoCauzione, 0);
                return (
                  <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-emerald-100">
                    <div>
                      <div className="font-black text-emerald-300 uppercase">
                        Promemoria: ritirare € {totCauz.toFixed(2).replace('.', ',')} di cauzione
                      </div>
                      <p className="text-[10.5px] text-emerald-100/90">
                        Alla conferma verrà emessa la ricevuta con firma del Tesoriere in <strong>Contabilità &gt; Ricevute Vestiario</strong> e scaricato il PDF.
                      </p>
                    </div>
                    <select
                      value={metodoIncassoCauzione}
                      onChange={(e) => setMetodoIncassoCauzione(e.target.value)}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-emerald-500/50 text-xs text-white font-semibold shrink-0"
                    >
                      <option value="Contanti">Contanti</option>
                      <option value="POS / Carta">POS / Carta</option>
                      <option value="Bonifico Bancario">Bonifico Bancario</option>
                    </select>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Storico capi aggiuntivi già presenti sulla persona */}
          {targetVolontario?.vestiario?.capiAggiuntivi &&
            targetVolontario.vestiario.capiAggiuntivi.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-2">
                <div className="text-[11px] font-black uppercase text-slate-400">
                  Storico Ulteriori Capi già in Scheda ({targetVolontario.vestiario.capiAggiuntivi.length})
                </div>
                <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                  {targetVolontario.vestiario.capiAggiuntivi.map((st, idx) => (
                    <div
                      key={st.id || idx}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800/80 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="text-slate-200 truncate">
                        <strong>{st.quantita}x</strong> {st.nome}{' '}
                        <span className="text-amber-300">(Tg. {st.taglia || '—'})</span>
                        {st.note ? ` — ${st.note}` : ''}
                      </span>
                      <span className="text-slate-400 font-mono shrink-0">{st.dataConsegna}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

          {capiInCoda.length === 0 && !esitoSalvataggio && (
            <div className="p-3 rounded-xl bg-slate-950/50 border border-slate-800 text-[11px] text-slate-400 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Seleziona una voce dal sistema e premi <strong>"Aggiungi Capo alla Consegna"</strong> una o più volte, poi conferma per salvare e inviare l'email con il PDF allegato a <strong>presidenza@croceoro.org</strong>.
              </span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3.5 sm:p-4 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
          >
            Chiudi
          </button>
          <button
            type="button"
            disabled={!targetVolontario || capiInCoda.length === 0 || invioInCorso}
            onClick={handleConfermaConsegnaEInviaEmail}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black text-xs uppercase flex items-center gap-2 shadow-lg cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>
              {invioInCorso
                ? 'Salvataggio & Invio Email PDF...'
                : `Conferma Consegna (${capiInCoda.length}) & Invia Email con Allegato PDF`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
