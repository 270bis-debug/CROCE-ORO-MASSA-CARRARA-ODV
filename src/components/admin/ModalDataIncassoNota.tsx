import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, Check, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { NotaDiDebito } from '../../types/adminTypes';
import { formatISODateItaly } from '../../utils/italianTime';

const MESI_ITALIANI = [
  'Gennaio',
  'Febbraio',
  'Marzo',
  'Aprile',
  'Maggio',
  'Giugno',
  'Luglio',
  'Agosto',
  'Settembre',
  'Ottobre',
  'Novembre',
  'Dicembre',
];

const GIORNI_SETTIMANA = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

function isoToDisplayIT(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || '').trim());
  if (!m) return '';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function parseDisplayITToIso(raw: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw.trim());
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatMaskedDateInput(nextRaw: string, prevRaw: string): string {
  // Consente cancellazione fluida quando si preme Backspace sullo slash
  if (nextRaw.length < prevRaw.length) {
    return nextRaw.replace(/[^0-9/]/g, '').slice(0, 10);
  }
  const digits = nextRaw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

interface ModalDataIncassoNotaProps {
  nota: NotaDiDebito;
  onAnnulla: () => void;
  onConferma: (dataIncassoIso: string) => void;
}

export const ModalDataIncassoNota: React.FC<ModalDataIncassoNotaProps> = ({
  nota,
  onAnnulla,
  onConferma,
}) => {
  const oggiIso = useMemo(() => formatISODateItaly(), []);
  const inizialeIso = useMemo(() => {
    if (nota.dataIncasso && /^\d{4}-\d{2}-\d{2}$/.test(nota.dataIncasso)) {
      return nota.dataIncasso;
    }
    return oggiIso;
  }, [nota.dataIncasso, oggiIso]);

  const [dataSelezionataIso, setDataSelezionataIso] = useState<string>(inizialeIso);
  const [testoData, setTestoData] = useState<string>(() => isoToDisplayIT(inizialeIso));
  const [errore, setErrore] = useState<string | null>(null);
  const [vistaAnno, setVistaAnno] = useState<number>(() => Number(inizialeIso.slice(0, 4)));
  const [vistaMese, setVistaMese] = useState<number>(() => Number(inizialeIso.slice(5, 7)) - 1);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onAnnulla();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onAnnulla]);

  const selezionaDataIso = (iso: string) => {
    setDataSelezionataIso(iso);
    setTestoData(isoToDisplayIT(iso));
    setErrore(null);
    setVistaAnno(Number(iso.slice(0, 4)));
    setVistaMese(Number(iso.slice(5, 7)) - 1);
  };

  const handleChangeInput = (val: string) => {
    const formatted = formatMaskedDateInput(val, testoData);
    setTestoData(formatted);
    if (!formatted.trim()) {
      setErrore('Inserisci una data nel formato DD/MM/YYYY.');
      return;
    }
    if (formatted.length === 10) {
      const iso = parseDisplayITToIso(formatted);
      if (iso) {
        setDataSelezionataIso(iso);
        setVistaAnno(Number(iso.slice(0, 4)));
        setVistaMese(Number(iso.slice(5, 7)) - 1);
        setErrore(null);
      } else {
        setErrore('Data non valida. Usa il formato DD/MM/YYYY (es. 24/12/2026).');
      }
    } else {
      setErrore(null);
    }
  };

  const handleConferma = (e: React.FormEvent) => {
    e.preventDefault();
    const iso = parseDisplayITToIso(testoData);
    if (!iso) {
      setErrore('Inserisci o seleziona una data valida nel formato DD/MM/YYYY.');
      return;
    }
    onConferma(iso);
  };

  const vaiMesePrecedente = () => {
    if (vistaMese === 0) {
      setVistaMese(11);
      setVistaAnno((y) => y - 1);
    } else {
      setVistaMese((m) => m - 1);
    }
  };

  const vaiMeseSuccessivo = () => {
    if (vistaMese === 11) {
      setVistaMese(0);
      setVistaAnno((y) => y + 1);
    } else {
      setVistaMese((m) => m + 1);
    }
  };

  const celleCalendario = useMemo(() => {
    const primoDelMese = new Date(vistaAnno, vistaMese, 1);
    const offsetLunedi = (primoDelMese.getDay() + 6) % 7; // 0 = Lun, 6 = Dom
    const giorniNelMese = new Date(vistaAnno, vistaMese + 1, 0).getDate();
    const giorniMesePrec = new Date(vistaAnno, vistaMese, 0).getDate();

    const cells: Array<{ iso: string; day: number; inMonth: boolean }> = [];

    for (let i = offsetLunedi - 1; i >= 0; i--) {
      const d = giorniMesePrec - i;
      const dt = new Date(vistaAnno, vistaMese - 1, d);
      cells.push({
        iso: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`,
        day: d,
        inMonth: false,
      });
    }

    for (let d = 1; d <= giorniNelMese; d++) {
      cells.push({
        iso: `${vistaAnno}-${String(vistaMese + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        day: d,
        inMonth: true,
      });
    }

    const resto = cells.length % 7 === 0 ? 0 : 7 - (cells.length % 7);
    for (let d = 1; d <= resto; d++) {
      const dt = new Date(vistaAnno, vistaMese + 1, d);
      cells.push({
        iso: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`,
        day: d,
        inMonth: false,
      });
    }

    return cells;
  }, [vistaAnno, vistaMese]);

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onAnnulla();
      }}
    >
      <form
        onSubmit={handleConferma}
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border-2 border-emerald-500/50 rounded-3xl w-full max-w-sm p-4 sm:p-5 shadow-2xl space-y-3.5 text-slate-200"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-950 border border-emerald-500/50 text-emerald-400 flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-white uppercase tracking-tight">
                Data di Incasso
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                {nota.numeroProgressivo} · € {Number(nota.importoTotale || 0).toFixed(2)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onAnnulla}
            className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
            title="Chiudi (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Input diretto DD/MM/YYYY */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="input-data-incasso-nota"
              className="text-[10px] font-bold uppercase text-slate-300"
            >
              Scrivi la data (DD/MM/YYYY)
            </label>
            <button
              type="button"
              onClick={() => selezionaDataIso(oggiIso)}
              className="text-[10px] font-bold text-emerald-400 hover:text-emerald-300 underline cursor-pointer"
            >
              Oggi ({isoToDisplayIT(oggiIso)})
            </button>
          </div>
          <input
            id="input-data-incasso-nota"
            type="text"
            inputMode="numeric"
            autoFocus
            placeholder="DD/MM/YYYY"
            maxLength={10}
            value={testoData}
            onChange={(e) => handleChangeInput(e.target.value)}
            className={`w-full px-3 py-2 rounded-xl bg-slate-950 border text-sm font-mono font-bold tracking-wider text-white focus:outline-none ${
              errore
                ? 'border-red-500 focus:border-red-400'
                : 'border-slate-700 focus:border-emerald-500'
            }`}
          />
          {errore && <p className="text-[11px] font-bold text-red-400">{errore}</p>}
        </div>

        {/* Calendario in miniatura */}
        <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3 space-y-2">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={vaiMesePrecedente}
              className="w-7 h-7 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
              title="Mese precedente"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-black uppercase text-white tracking-wide">
              {MESI_ITALIANI[vistaMese]} {vistaAnno}
            </span>
            <button
              type="button"
              onClick={vaiMeseSuccessivo}
              className="w-7 h-7 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
              title="Mese successivo"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {GIORNI_SETTIMANA.map((g) => (
              <div key={g} className="text-[10px] font-bold text-slate-500 uppercase py-0.5">
                {g}
              </div>
            ))}
            {celleCalendario.map((cell) => {
              const isSelected = cell.iso === dataSelezionataIso && parseDisplayITToIso(testoData) === cell.iso;
              const isToday = cell.iso === oggiIso;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => selezionaDataIso(cell.iso)}
                  className={`h-8 rounded-lg text-xs font-mono transition-all cursor-pointer flex items-center justify-center ${
                    isSelected
                      ? 'bg-emerald-600 text-white font-black ring-2 ring-emerald-300/60 shadow-sm'
                      : isToday
                        ? 'border border-cyan-400/70 text-cyan-300 font-bold hover:bg-slate-800'
                        : cell.inMonth
                          ? 'text-slate-200 hover:bg-slate-800 hover:text-white'
                          : 'text-slate-600 hover:bg-slate-900 hover:text-slate-400'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </div>

        {/* Azioni */}
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onAnnulla}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
          >
            Annulla
          </button>
          <button
            type="submit"
            disabled={!parseDisplayITToIso(testoData)}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black text-xs uppercase flex items-center gap-1.5 shadow-md cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Conferma Incasso</span>
          </button>
        </div>
      </form>
    </div>
  );
};
