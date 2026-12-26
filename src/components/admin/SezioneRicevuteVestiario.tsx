import React, { useMemo, useState } from 'react';
import {
  Shirt,
  FileDown,
  Search,
  CheckCircle2,
  XCircle,
  Ban,
  PenTool,
  Calendar,
} from 'lucide-react';
import type { RicevutaContabile } from '../../types/adminTypes';
import type { Volontario } from '../DatabaseVolontariModal';
import { getTesoriereAttivo } from '../../utils/pdfRicevutaTesseramento';
import { scaricaRicevutaContabilePDF } from '../../utils/pdfRicevutaContabile';
import { isRicevutaVestiario } from '../../utils/vestiarioCauzioneHelper';

interface SezioneRicevuteVestiarioProps {
  ricevute: RicevutaContabile[];
  volontari: Volontario[];
  puoGestire: boolean;
  onAnnullaRicevuta: (id: string, motivo: string) => void;
}

export const SezioneRicevuteVestiario: React.FC<SezioneRicevuteVestiarioProps> = ({
  ricevute,
  volontari,
  puoGestire,
  onAnnullaRicevuta,
}) => {
  const [ricerca, setRicerca] = useState('');
  const [filtroStato, setFiltroStato] = useState<'tutte' | 'Emessa' | 'Annullata'>('tutte');
  const [ricevutaInAnnullamento, setRicevutaInAnnullamento] = useState<string | null>(null);
  const [motivoAnnullamento, setMotivoAnnullamento] = useState('');

  const tesoriere = useMemo(() => getTesoriereAttivo(volontari), [volontari]);

  const ricevuteVestiario = useMemo(
    () =>
      (ricevute || [])
        .filter((r) => isRicevutaVestiario(r))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    [ricevute]
  );

  const valide = useMemo(
    () => ricevuteVestiario.filter((r) => r.stato !== 'Annullata'),
    [ricevuteVestiario]
  );
  const annullate = useMemo(
    () => ricevuteVestiario.filter((r) => r.stato === 'Annullata'),
    [ricevuteVestiario]
  );
  const totaleCauzioniValide = useMemo(
    () => valide.reduce((acc, r) => acc + Number(r.importoTotale || 0), 0),
    [valide]
  );

  const filtrate = useMemo(() => {
    const q = ricerca.trim().toLowerCase();
    return ricevuteVestiario.filter((r) => {
      if (filtroStato !== 'tutte' && r.stato !== filtroStato) return false;
      if (!q) return true;
      const hay = [
        r.numeroProgressivo,
        r.intestatario,
        r.codiceFiscalePartitaIva,
        r.causale,
        r.operatoreEmissione,
        r.metodoPagamento,
        ...(r.dettagliCapiVestiario || []),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [ricevuteVestiario, ricerca, filtroStato]);

  return (
    <div className="space-y-4">
      {/* KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-950 p-4 rounded-2xl border border-emerald-500/30">
          <span className="text-[10px] uppercase font-bold text-slate-400">
            Totale Cauzioni Incassate (Valide)
          </span>
          <div className="text-xl font-black text-emerald-400 font-mono mt-0.5">
            € {totaleCauzioniValide.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
        <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800">
          <span className="text-[10px] uppercase font-bold text-slate-400">
            Ricevute Vestiario Valide
          </span>
          <div className="text-xl font-black text-amber-300 font-mono mt-0.5">{valide.length}</div>
        </div>
        <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800">
          <span className="text-[10px] uppercase font-bold text-slate-400">
            Ricevute Annullate
          </span>
          <div className="text-xl font-black text-rose-400 font-mono mt-0.5">{annullate.length}</div>
        </div>
        <div className="bg-slate-950 p-4 rounded-2xl border border-indigo-500/30">
          <span className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
            <PenTool className="w-3 h-3 text-indigo-400" />
            <span>Firma Tesoriere su PDF</span>
          </span>
          <div className="text-xs font-black text-white mt-1 truncate">
            {tesoriere.nome} {tesoriere.cognome}
          </div>
          <div className="text-[10px] text-emerald-400 font-semibold mt-0.5">
            {tesoriere.firmaBase64 ? '✓ Firma autografa collegata' : 'Firma automatica ufficio'}
          </div>
        </div>
      </div>

      {/* Info regola automatica */}
      <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 flex items-start gap-2.5">
        <Calendar className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Le ricevute in questa sezione vengono <strong>generate automaticamente</strong> ogni volta che si consegna un capo di vestiario o DPI con cauzione e data di consegna successiva al <strong>27/12/2026</strong> (dal 28/12/2026 in poi). Ogni PDF riporta automaticamente la firma del Tesoriere attivo.
        </p>
      </div>

      {/* Header ricerca e filtro */}
      <div className="bg-slate-950 p-3.5 rounded-2xl border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <Shirt className="w-4 h-4 text-amber-400" />
          <h4 className="text-xs font-black uppercase tracking-wide text-white">
            Archivio Ricevute Cauzione Vestiario ({filtrate.length})
          </h4>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={ricerca}
              onChange={(e) => setRicerca(e.target.value)}
              placeholder="Cerca nome, N°, capo..."
              className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>
          <select
            value={filtroStato}
            onChange={(e) => setFiltroStato(e.target.value as 'tutte' | 'Emessa' | 'Annullata')}
            className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
          >
            <option value="tutte">Tutti gli stati</option>
            <option value="Emessa">Valide</option>
            <option value="Annullata">Annullate</option>
          </select>
        </div>
      </div>

      {/* Tabella */}
      {filtrate.length === 0 ? (
        <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
          Nessuna ricevuta vestiario presente. Verranno create automaticamente alla consegna di capi con cauzione dal 28/12/2026 in poi.
        </div>
      ) : (
        <div className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                  <th className="py-2.5 px-3">N° Ricevuta</th>
                  <th className="py-2.5 px-3">Data</th>
                  <th className="py-2.5 px-3">Volontario / Dipendente</th>
                  <th className="py-2.5 px-3">Capi &amp; Cauzione</th>
                  <th className="py-2.5 px-3">Incasso</th>
                  <th className="py-2.5 px-3 text-right">Importo</th>
                  <th className="py-2.5 px-3 text-center">Stato</th>
                  <th className="py-2.5 px-3 text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filtrate.map((r) => {
                  const inAnn = ricevutaInAnnullamento === r.id;
                  return (
                    <tr key={r.id} className="hover:bg-slate-900/50 transition-colors">
                      <td className="py-2.5 px-3 font-mono font-bold text-amber-300 whitespace-nowrap">
                        {r.numeroProgressivo}
                      </td>
                      <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap font-mono">
                        {r.dataEmissione}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-white">{r.intestatario}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {r.codiceFiscalePartitaIva || 'N/D'} • Op.: {r.operatoreEmissione || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-300 max-w-xs">
                        {r.dettagliCapiVestiario && r.dettagliCapiVestiario.length > 0 ? (
                          <div className="space-y-0.5">
                            {r.dettagliCapiVestiario.map((ln, idx) => (
                              <div key={idx} className="truncate">
                                • {ln}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="line-clamp-2">{r.causale}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                        {r.metodoPagamento || 'Contanti'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-black text-emerald-400 whitespace-nowrap">
                        € {Number(r.importoTotale || 0).toFixed(2).replace('.', ',')}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        {r.stato === 'Annullata' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/40 text-[10px] font-bold">
                            <XCircle className="w-3 h-3" /> Annullata
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold">
                            <CheckCircle2 className="w-3 h-3" /> Emessa
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => scaricaRicevutaContabilePDF(r, tesoriere)}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[10.5px] inline-flex items-center gap-1 cursor-pointer"
                            title="Scarica Ricevuta PDF con firma del Tesoriere"
                          >
                            <FileDown className="w-3 h-3" />
                            <span>PDF</span>
                          </button>
                          {puoGestire && r.stato !== 'Annullata' && !inAnn && (
                            <button
                              type="button"
                              onClick={() => {
                                setRicevutaInAnnullamento(r.id);
                                setMotivoAnnullamento('');
                              }}
                              className="px-2 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 text-rose-300 border border-rose-500/40 font-bold text-[10.5px] inline-flex items-center gap-1 cursor-pointer"
                              title="Annulla ricevuta"
                            >
                              <Ban className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        {inAnn && (
                          <div className="mt-2 p-2 rounded-xl bg-slate-900 border border-rose-500/40 flex flex-col gap-1.5 text-left min-w-[200px]">
                            <input
                              type="text"
                              value={motivoAnnullamento}
                              onChange={(e) => setMotivoAnnullamento(e.target.value)}
                              placeholder="Motivo annullamento..."
                              className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-[10.5px] text-white"
                            />
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setRicevutaInAnnullamento(null)}
                                className="px-2 py-1 rounded bg-slate-800 text-slate-300 text-[10px] font-bold cursor-pointer"
                              >
                                Annulla
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onAnnullaRicevuta(r.id, motivoAnnullamento.trim() || 'Annullata da Amministrazione');
                                  setRicevutaInAnnullamento(null);
                                  setMotivoAnnullamento('');
                                }}
                                className="px-2 py-1 rounded bg-rose-600 text-white text-[10px] font-black cursor-pointer"
                              >
                                Conferma
                              </button>
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
