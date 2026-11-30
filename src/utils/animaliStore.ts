import { useEffect, useState } from 'react';
import { LISTA_ANIMALI_DIFFUSI } from '../data/animali';

export const LISTA_ANIMALI_STORAGE_KEY = 'CROCE_ORO_LISTA_ANIMALI_SISTEMA_V1';
export const LISTA_ANIMALI_UPDATED_AT_KEY = 'CROCE_ORO_LISTA_ANIMALI_UPDATED_AT';
export const LISTA_ANIMALI_EVENT = 'croceoro_lista_animali_updated';

export const DEFAULT_LISTA_ANIMALI: string[] = Array.from(LISTA_ANIMALI_DIFFUSI);

export function normalizzaListaAnimali(raw: any): string[] {
  if (!Array.isArray(raw)) return [...DEFAULT_LISTA_ANIMALI];
  const seen = new Set<string>();
  const out: string[] = [];
  raw.forEach((item) => {
    const clean = typeof item === 'string' ? item.trim().slice(0, 80) : '';
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  });
  return out.length > 0 ? out : [...DEFAULT_LISTA_ANIMALI];
}

export function getListaAnimaliUpdatedAt(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(LISTA_ANIMALI_UPDATED_AT_KEY);
    const num = raw ? Number(raw) : 0;
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

export function loadListaAnimali(): string[] {
  if (typeof window === 'undefined') return [...DEFAULT_LISTA_ANIMALI];
  try {
    const raw = localStorage.getItem(LISTA_ANIMALI_STORAGE_KEY);
    if (raw) {
      return normalizzaListaAnimali(JSON.parse(raw));
    }
  } catch {}
  return [...DEFAULT_LISTA_ANIMALI];
}

export function saveListaAnimali(
  lista: string[],
  dispatch = true,
  updatedAt?: number
): { lista: string[]; updatedAt: number } {
  const norm = normalizzaListaAnimali(lista);
  const ts = typeof updatedAt === 'number' && Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : Date.now();
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LISTA_ANIMALI_STORAGE_KEY, JSON.stringify(norm));
      localStorage.setItem(LISTA_ANIMALI_UPDATED_AT_KEY, String(ts));
      if (dispatch) {
        window.dispatchEvent(new CustomEvent(LISTA_ANIMALI_EVENT, { detail: norm }));
      }
    } catch {}
  }
  return { lista: norm, updatedAt: ts };
}

export function applicaListaAnimaliDaSync(incoming?: any[], updatedAt?: number): boolean {
  if (typeof window === 'undefined' || !Array.isArray(incoming) || incoming.length === 0) return false;
  const incomingTs =
    typeof updatedAt === 'number' && Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : 0;
  const localTs = getListaAnimaliUpdatedAt();
  if (localTs > 0 && (incomingTs === 0 || incomingTs < localTs)) {
    return false;
  }
  const norm = normalizzaListaAnimali(incoming);
  const prevRaw = localStorage.getItem(LISTA_ANIMALI_STORAGE_KEY);
  const nextRaw = JSON.stringify(norm);
  if (prevRaw === nextRaw) {
    if (incomingTs > localTs) {
      try {
        localStorage.setItem(LISTA_ANIMALI_UPDATED_AT_KEY, String(incomingTs));
      } catch {}
    }
    return false;
  }
  saveListaAnimali(norm, true, incomingTs || Date.now());
  return true;
}

export function useListaAnimali(): string[] {
  const [animali, setAnimali] = useState<string[]>(() => loadListaAnimali());

  useEffect(() => {
    const onUpdate = () => setAnimali(loadListaAnimali());
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === LISTA_ANIMALI_STORAGE_KEY) {
        setAnimali(loadListaAnimali());
      }
    };
    window.addEventListener(LISTA_ANIMALI_EVENT, onUpdate);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(LISTA_ANIMALI_EVENT, onUpdate);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return animali;
}
