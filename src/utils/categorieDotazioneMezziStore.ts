import { useEffect, useState } from 'react';

const STORAGE_KEY = 'CROCE_ORO_CATEGORIE_DOTAZIONE_MEZZI_V1';
const UPDATED_AT_KEY = 'CROCE_ORO_CATEGORIE_DOTAZIONE_MEZZI_UPDATED_AT';
export const CATEGORIE_DOTAZIONE_MEZZI_UPDATED_EVENT = 'croce-oro-categorie-dotazione-mezzi-updated';

export const DEFAULT_CATEGORIE_DOTAZIONE_MEZZI: string[] = [
  'Ossigeno & Respirazione',
  'Antincendio',
  'Emergenza Stradale',
  'Attrezzi Bordo',
  'Sanitario Bordo',
];

function sanitizeCategorieDotazione(list: unknown): string[] {
  if (!Array.isArray(list)) return [...DEFAULT_CATEGORIE_DOTAZIONE_MEZZI];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const clean = String(item ?? '').trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out.length > 0 ? out : [...DEFAULT_CATEGORIE_DOTAZIONE_MEZZI];
}

export function getCategorieDotazioneMezzi(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [...DEFAULT_CATEGORIE_DOTAZIONE_MEZZI];
    return sanitizeCategorieDotazione(JSON.parse(raw));
  } catch {
    return [...DEFAULT_CATEGORIE_DOTAZIONE_MEZZI];
  }
}

export function getCategorieDotazioneMezziUpdatedAt(): number {
  try {
    const raw = localStorage.getItem(UPDATED_AT_KEY);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function salvaCategorieDotazioneMezzi(
  lista: string[],
  updatedAtOverride?: number,
  options?: { dispatchEvent?: boolean }
): { lista: string[]; updatedAt: number } {
  const clean = sanitizeCategorieDotazione(lista);
  const prevTs = getCategorieDotazioneMezziUpdatedAt();
  const updatedAt =
    typeof updatedAtOverride === 'number' && Number.isFinite(updatedAtOverride) && updatedAtOverride > 0
      ? updatedAtOverride
      : Math.max(Date.now(), prevTs + 1);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    localStorage.setItem(UPDATED_AT_KEY, String(updatedAt));
  } catch {}
  if (options?.dispatchEvent !== false && typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(CATEGORIE_DOTAZIONE_MEZZI_UPDATED_EVENT, { detail: { lista: clean, updatedAt } })
    );
  }
  return { lista: clean, updatedAt };
}

export function applicaCategorieDotazioneMezziDaSync(
  remoteList: unknown,
  remoteUpdatedAt?: number
): string[] | null {
  if (!Array.isArray(remoteList) || remoteList.length === 0) return null;
  const localTs = getCategorieDotazioneMezziUpdatedAt();
  const incomingTs =
    typeof remoteUpdatedAt === 'number' && Number.isFinite(remoteUpdatedAt) && remoteUpdatedAt > 0
      ? remoteUpdatedAt
      : 0;
  if (localTs > 0 && incomingTs > 0 && incomingTs < localTs) {
    return null;
  }
  if (localTs > 0 && incomingTs === 0) {
    return null;
  }
  const { lista } = salvaCategorieDotazioneMezzi(
    remoteList as string[],
    incomingTs > 0 ? incomingTs : Date.now()
  );
  return lista;
}

export function resetCategorieDotazioneMezzi(): { lista: string[]; updatedAt: number } {
  return salvaCategorieDotazioneMezzi([...DEFAULT_CATEGORIE_DOTAZIONE_MEZZI]);
}

export function useCategorieDotazioneMezzi(): string[] {
  const [lista, setLista] = useState<string[]>(() => getCategorieDotazioneMezzi());

  useEffect(() => {
    const refresh = () => setLista(getCategorieDotazioneMezzi());
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY || e.key === UPDATED_AT_KEY) refresh();
    };
    window.addEventListener(CATEGORIE_DOTAZIONE_MEZZI_UPDATED_EVENT, refresh as EventListener);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CATEGORIE_DOTAZIONE_MEZZI_UPDATED_EVENT, refresh as EventListener);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return lista;
}
