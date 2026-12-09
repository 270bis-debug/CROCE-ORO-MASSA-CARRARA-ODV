/**
 * tipologieSede.ts
 * Catalogo dinamico e sincronizzato delle Tipologie Sede per il Database Anagrafiche Sedi Associative.
 * Collegato in tempo reale con: Elenco Sedi, Modali Nuova/Modifica Sede, Filtri Elenco Sedi e Backup/Sync Cloud.
 */

import { useState, useEffect } from 'react';
import { TipologiaSedeItem } from '../types/adminTypes';

export type { TipologiaSedeItem };

export const TIPOLOGIE_SEDE_STORAGE_KEY = 'CROCE_ORO_TIPOLOGIE_SEDE';
export const TIPOLOGIE_SEDE_UPDATED_AT_KEY = 'CROCE_ORO_TIPOLOGIE_SEDE_UPDATED_AT';

export const TIPOLOGIE_SEDE_DEFAULT: TipologiaSedeItem[] = [
  {
    id: 'tipo-sede-legale-territoriale',
    nome: 'Sede Legale & Territoriale',
    descrizione: 'Sede legale istituzionale e direzione amministrativa dell’associazione',
    icona: '🏛️',
    predefinita: true,
    dataCreazione: '01/01/2026',
  },
  {
    id: 'tipo-sede-operativa-h24',
    nome: 'Sede Operativa H24 & Centrale',
    descrizione: 'Sede operativa attiva H24 con centrale radio, equipaggi e autoparco emergenze',
    icona: '🚑',
    predefinita: true,
    dataCreazione: '01/01/2026',
  },
  {
    id: 'tipo-sezione-territoriale',
    nome: 'Sezione Territoriale',
    descrizione: 'Sezione distaccata operativa sul territorio di competenza',
    icona: '🏥',
    predefinita: true,
    dataCreazione: '01/01/2026',
  },
  {
    id: 'tipo-polo-logistico',
    nome: 'Polo Logistico & Magazzino',
    descrizione: 'Deposito attrezzature, vestiario, DPI, ricambi e mezzi logistici',
    icona: '📦',
    predefinita: true,
    dataCreazione: '01/01/2026',
  },
  {
    id: 'tipo-postazione-118',
    nome: 'Postazione Convenzionata 118',
    descrizione: 'Postazione di emergenza sanitaria convenzionata 118 / emergenza territoriale',
    icona: '🚨',
    predefinita: true,
    dataCreazione: '01/01/2026',
  },
];

export function getTipologieSedeUpdatedAt(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(TIPOLOGIE_SEDE_UPDATED_AT_KEY);
    const num = raw ? Number(raw) : 0;
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

export function touchTipologieSedeUpdatedAt(ts?: number): number {
  const val = typeof ts === 'number' && Number.isFinite(ts) && ts > 0 ? ts : Date.now();
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(TIPOLOGIE_SEDE_UPDATED_AT_KEY, String(val));
    } catch {}
  }
  return val;
}

function emettiAggiornamentoTipologieSedeLocal(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent('croceoro_tipologie_sede_updated'));
  } catch {}
}

if (typeof window !== 'undefined') {
  try {
    window.addEventListener('storage', (e: StorageEvent) => {
      if (!e.key || e.key === TIPOLOGIE_SEDE_STORAGE_KEY) {
        emettiAggiornamentoTipologieSedeLocal();
      }
    });
  } catch {}
}

export function normalizzaListaTipologieSede(rawList: any[]): TipologiaSedeItem[] {
  const seenNomi = new Set<string>();
  const out: TipologiaSedeItem[] = [];
  rawList.forEach((item, idx) => {
    const nome = String(item?.nome || '').trim();
    if (!nome) return;
    const key = nome.toLowerCase();
    if (seenNomi.has(key)) return;
    seenNomi.add(key);
    out.push({
      id: String(item?.id || `tipo-sede-${Date.now()}-${idx}`),
      nome,
      descrizione: item?.descrizione ? String(item.descrizione).trim() : '',
      icona: item?.icona ? String(item.icona).trim() : '🏢',
      predefinita: Boolean(item?.predefinita),
      dataCreazione: item?.dataCreazione ? String(item.dataCreazione) : undefined,
    });
  });
  return out;
}

export function getTipologieSedeCatalogo(): TipologiaSedeItem[] {
  if (typeof window === 'undefined') return TIPOLOGIE_SEDE_DEFAULT;
  try {
    const saved = localStorage.getItem(TIPOLOGIE_SEDE_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return normalizzaListaTipologieSede(parsed);
      }
    }
  } catch {}
  return TIPOLOGIE_SEDE_DEFAULT;
}

export function salvaTipologieSedeCatalogo(lista: TipologiaSedeItem[], updatedAt?: number): TipologiaSedeItem[] {
  const norm = normalizzaListaTipologieSede(lista);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(TIPOLOGIE_SEDE_STORAGE_KEY, JSON.stringify(norm));
    } catch {}
    touchTipologieSedeUpdatedAt(updatedAt);
    emettiAggiornamentoTipologieSedeLocal();
  }
  return norm;
}

export function applicaTipologieSedeDaSync(tipologie?: any[], updatedAt?: number): boolean {
  if (!Array.isArray(tipologie) || tipologie.length === 0) return false;
  const localTs = getTipologieSedeUpdatedAt();
  if (typeof updatedAt === 'number' && Number.isFinite(updatedAt) && updatedAt > 0 && localTs > updatedAt) {
    return false;
  }
  salvaTipologieSedeCatalogo(tipologie, updatedAt || Date.now());
  return true;
}

export function getIconaTipologiaSede(nome: string, catalogo?: TipologiaSedeItem[]): string {
  const list = catalogo || getTipologieSedeCatalogo();
  const norm = String(nome || '').trim().toLowerCase();
  const match = list.find((t) => t.nome.toLowerCase() === norm);
  if (match?.icona) return match.icona;
  if (norm.includes('legale')) return '🏛️';
  if (norm.includes('operativa') || norm.includes('centrale')) return '🚑';
  if (norm.includes('sezione') || norm.includes('territoriale')) return '🏥';
  if (norm.includes('logistico') || norm.includes('magazzino')) return '📦';
  if (norm.includes('118') || norm.includes('postazione')) return '🚨';
  return '🏢';
}

export function useTipologieSede(): TipologiaSedeItem[] {
  const [tipologie, setTipologie] = useState<TipologiaSedeItem[]>(() => getTipologieSedeCatalogo());

  useEffect(() => {
    const refresh = () => {
      setTipologie(getTipologieSedeCatalogo());
    };
    window.addEventListener('croceoro_tipologie_sede_updated', refresh);
    return () => {
      window.removeEventListener('croceoro_tipologie_sede_updated', refresh);
    };
  }, []);

  return tipologie;
}
