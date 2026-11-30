export type AmbitoRichiestaDocumento = 'contabilita' | 'mezzi';
export type TipoDocumentoRichiesta = 'ricevuta' | 'nota_debito' | 'fattura_tagliando';
export type AzioneRichiestaDocumento = 'rimozione' | 'modifica';
export type StatoRichiestaDocumento = 'in_attesa' | 'approvata' | 'rifiutata';

export interface ElementoDocumentoRichiesta {
  id: string;
  codice?: string;
  etichetta?: string;
  descrizione?: string;
  importo?: number;
  data?: string;
  dettagli?: string;
}

export interface RichiestaModificaDocumento {
  id: string;
  ambito: AmbitoRichiestaDocumento;
  tipoDocumento: TipoDocumentoRichiesta;
  azione: AzioneRichiestaDocumento;
  elementi: ElementoDocumentoRichiesta[];
  motivazione: string;
  dettagliModificaRichiesta?: string;
  dettagliModifica?: string;
  richiedenteNome?: string;
  richiestaDa?: string;
  richiedenteId?: string;
  dataRichiesta: string;
  createdAt: number;
  stato: StatoRichiestaDocumento;
  gestitaDa?: string;
  dataGestione?: string;
  dataDecisione?: string;
  noteDecisione?: string;
}

export const RICHIESTE_MODIFICA_DOC_STORAGE_KEY = 'CROCE_ORO_RICHIESTE_MODIFICA_DOCUMENTI_V1';
export const RICHIESTE_MODIFICA_DOC_UPDATED_AT_KEY = 'CROCE_ORO_RICHIESTE_MODIFICA_DOCUMENTI_UPDATED_AT';
export const RICHIESTE_MODIFICA_DOC_EVENT = 'croceoro_richieste_modifica_documenti_updated';

export function isUtenteAdminOTesoriere(
  isAdmin: boolean,
  utente?: {
    caricaConsiglioDirettivo?: string;
    qualifica?: string;
    mansione?: string;
    mansioni?: string[];
  } | null,
  caricaDirettivoFallback?: string
): boolean {
  if (isAdmin) return true;
  const parts = [
    utente?.caricaConsiglioDirettivo || '',
    utente?.qualifica || '',
    utente?.mansione || '',
    Array.isArray(utente?.mansioni) ? utente.mansioni.join(' ') : '',
    caricaDirettivoFallback || '',
  ]
    .join(' ')
    .toLowerCase();
  return parts.includes('tesorier');
}

function sanitizeRichiesta(raw: any): RichiestaModificaDocumento | null {
  if (!raw || typeof raw !== 'object' || !raw.id) return null;
  const ambito: AmbitoRichiestaDocumento = raw.ambito === 'mezzi' ? 'mezzi' : 'contabilita';
  const tipoDocumento: TipoDocumentoRichiesta =
    raw.tipoDocumento === 'nota_debito' || raw.tipoDocumento === 'fattura_tagliando'
      ? raw.tipoDocumento
      : 'ricevuta';
  const azione: AzioneRichiestaDocumento = raw.azione === 'modifica' ? 'modifica' : 'rimozione';
  const stato: StatoRichiestaDocumento =
    raw.stato === 'approvata' || raw.stato === 'rifiutata' ? raw.stato : 'in_attesa';

  const elementiRaw = Array.isArray(raw.elementi) ? raw.elementi : [];
  const elementi: ElementoDocumentoRichiesta[] = elementiRaw
    .filter((el: any) => el && typeof el === 'object' && el.id)
    .map((el: any) => {
      const desc = String(el.descrizione || el.etichetta || '').slice(0, 300);
      const etich = String(el.etichetta || el.descrizione || '').slice(0, 300);
      return {
        id: String(el.id).slice(0, 120),
        ...(el.codice ? { codice: String(el.codice).slice(0, 120) } : {}),
        descrizione: desc,
        etichetta: etich,
        ...(typeof el.importo === 'number' && Number.isFinite(el.importo) ? { importo: el.importo } : {}),
        ...(el.data ? { data: String(el.data).slice(0, 60) } : {}),
        ...(el.dettagli ? { dettagli: String(el.dettagli).slice(0, 300) } : {}),
      };
    });

  if (elementi.length === 0) return null;

  const nomeRich = String(raw.richiedenteNome || raw.richiestaDa || 'Operatore').trim().slice(0, 140);
  const dettagliMod = String(raw.dettagliModificaRichiesta || raw.dettagliModifica || '').trim().slice(0, 1200);
  const dataGest = String(raw.dataGestione || raw.dataDecisione || '').trim().slice(0, 60);

  return {
    id: String(raw.id).slice(0, 120),
    ambito,
    tipoDocumento,
    azione,
    elementi,
    motivazione: String(raw.motivazione || '').trim().slice(0, 1000),
    ...(dettagliMod ? { dettagliModificaRichiesta: dettagliMod, dettagliModifica: dettagliMod } : {}),
    richiedenteNome: nomeRich,
    richiestaDa: nomeRich,
    ...(raw.richiedenteId ? { richiedenteId: String(raw.richiedenteId).slice(0, 100) } : {}),
    dataRichiesta: String(raw.dataRichiesta || new Date().toLocaleString('it-IT')).slice(0, 60),
    createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
    stato,
    ...(raw.gestitaDa ? { gestitaDa: String(raw.gestitaDa).slice(0, 140) } : {}),
    ...(dataGest ? { dataGestione: dataGest, dataDecisione: dataGest } : {}),
    ...(raw.noteDecisione ? { noteDecisione: String(raw.noteDecisione).trim().slice(0, 600) } : {}),
  };
}

export function normalizzaRichiesteModificaDocumenti(rawList: any): RichiestaModificaDocumento[] {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set<string>();
  const out: RichiestaModificaDocumento[] = [];
  rawList.forEach((item) => {
    const clean = sanitizeRichiesta(item);
    if (!clean || seen.has(clean.id)) return;
    seen.add(clean.id);
    out.push(clean);
  });
  return out.sort((a, b) => b.createdAt - a.createdAt).slice(0, 250);
}

export function getRichiesteModificaDocumentiUpdatedAt(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(RICHIESTE_MODIFICA_DOC_UPDATED_AT_KEY);
    const num = raw ? Number(raw) : 0;
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

export function loadRichiesteModificaDocumenti(): RichiestaModificaDocumento[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RICHIESTE_MODIFICA_DOC_STORAGE_KEY);
    if (raw) {
      return normalizzaRichiesteModificaDocumenti(JSON.parse(raw));
    }
  } catch {}
  return [];
}

export function saveRichiesteModificaDocumenti(
  lista: RichiestaModificaDocumento[],
  dispatch = true,
  updatedAt?: number
): RichiestaModificaDocumento[] {
  const norm = normalizzaRichiesteModificaDocumenti(lista);
  const ts = typeof updatedAt === 'number' && Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : Date.now();
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(RICHIESTE_MODIFICA_DOC_STORAGE_KEY, JSON.stringify(norm));
      localStorage.setItem(RICHIESTE_MODIFICA_DOC_UPDATED_AT_KEY, String(ts));
      if (dispatch) {
        window.dispatchEvent(new CustomEvent(RICHIESTE_MODIFICA_DOC_EVENT, { detail: norm }));
      }
    } catch {}
  }
  return norm;
}

export function applicaRichiesteModificaDocumentiDaSync(
  incoming?: any[],
  updatedAt?: number
): boolean {
  if (typeof window === 'undefined' || !Array.isArray(incoming)) return false;
  const incomingTs =
    typeof updatedAt === 'number' && Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : 0;
  const localTs = getRichiesteModificaDocumentiUpdatedAt();
  if (localTs > 0 && (incomingTs === 0 || incomingTs < localTs)) {
    return false;
  }
  const norm = normalizzaRichiesteModificaDocumenti(incoming);
  const prevRaw = localStorage.getItem(RICHIESTE_MODIFICA_DOC_STORAGE_KEY);
  const nextRaw = JSON.stringify(norm);
  if (prevRaw === nextRaw) {
    if (incomingTs > localTs) {
      try {
        localStorage.setItem(RICHIESTE_MODIFICA_DOC_UPDATED_AT_KEY, String(incomingTs));
      } catch {}
    }
    return false;
  }
  saveRichiesteModificaDocumenti(norm, true, incomingTs || Date.now());
  return true;
}
