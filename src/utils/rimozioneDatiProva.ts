/**
 * Rimozione centralizzata dei due profili di prova (Sara Ferretti e Alessandro Conti)
 * da tutti gli archivi locali, sync cloud e record storici collegati.
 */

const PROVA_VOLONTARIO_IDS = new Set(['vol-4', 'vol-104', 'vol-004']);
const PROVA_NOMI_COMPLETI = new Set(['sara ferretti', 'alessandro conti']);
const PROVA_CODICI_FISCALI = new Set(['FRRSRA92D50E625K', 'CNTLSN88C12E625M']);
const PROVA_EMAILS = new Set(['sara.ferretti@croceoromassacarrara.it']);
const PROVA_TESSERA_IDS = new Set(['tess-003', 'tess-004']);
const PROVA_TIMBRATURA_IDS = new Set(['timb-002', 'timb-004']);
const PROVA_RIFORNIMENTO_IDS = new Set(['rif-002']);

function norm(val: unknown): string {
  return String(val ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normUpper(val: unknown): string {
  return String(val ?? '').trim().toUpperCase();
}

export function isVolontarioProvaRimosso(v: any): boolean {
  if (!v || typeof v !== 'object') return false;
  const id = norm(v.id);
  if (id && PROVA_VOLONTARIO_IDS.has(id)) return true;
  const cf = normUpper(v.codiceFiscale);
  if (cf && PROVA_CODICI_FISCALI.has(cf)) return true;
  const email = norm(v.email);
  if (email && PROVA_EMAILS.has(email)) return true;
  const fullName = norm(`${v.nome || ''} ${v.cognome || ''}`);
  if (fullName && PROVA_NOMI_COMPLETI.has(fullName)) return true;
  return false;
}

export function filtraVolontariProvaRimossi<T>(lista: T[]): { lista: T[]; rimossi: boolean } {
  if (!Array.isArray(lista)) return { lista: [], rimossi: false };
  const filtrata = lista.filter((v) => !isVolontarioProvaRimosso(v));
  return { lista: filtrata, rimossi: filtrata.length !== lista.length };
}

export function isTesseraProvaRimossa(t: any): boolean {
  if (!t || typeof t !== 'object') return false;
  const id = norm(t.id);
  if (id && PROVA_TESSERA_IDS.has(id)) return true;
  const cf = normUpper(t.socioCodiceFiscale || t.codiceFiscale);
  if (cf && PROVA_CODICI_FISCALI.has(cf)) return true;
  const fullName = norm(`${t.socioNome || t.nome || ''} ${t.socioCognome || t.cognome || ''}`);
  if (fullName && PROVA_NOMI_COMPLETI.has(fullName)) return true;
  return false;
}

export function filtraTessereProvaRimosse<T>(lista: T[]): { lista: T[]; rimossi: boolean } {
  if (!Array.isArray(lista)) return { lista: [], rimossi: false };
  const filtrata = lista.filter((t) => !isTesseraProvaRimossa(t));
  return { lista: filtrata, rimossi: filtrata.length !== lista.length };
}

export function isTimbraturaProvaRimossa(t: any): boolean {
  if (!t || typeof t !== 'object') return false;
  const id = norm(t.id);
  if (id && PROVA_TIMBRATURA_IDS.has(id)) return true;
  const volId = norm(t.volontarioId);
  if (volId && PROVA_VOLONTARIO_IDS.has(volId)) return true;
  const volNome = norm(t.volontarioNome);
  if (volNome && PROVA_NOMI_COMPLETI.has(volNome)) return true;
  return false;
}

export function filtraTimbratureProvaRimosse<T>(lista: T[]): { lista: T[]; rimossi: boolean } {
  if (!Array.isArray(lista)) return { lista: [], rimossi: false };
  const filtrata = lista.filter((t) => !isTimbraturaProvaRimossa(t));
  return { lista: filtrata, rimossi: filtrata.length !== lista.length };
}

function isMembroTurnoProvaRimosso(slot: any): boolean {
  if (!slot || typeof slot !== 'object') return false;
  const id = norm(slot.id);
  if (id && PROVA_VOLONTARIO_IDS.has(id)) return true;
  const nome = norm(slot.nome);
  if (nome && PROVA_NOMI_COMPLETI.has(nome)) return true;
  return false;
}

export function pulisciTurnoDaVolontariProva<T extends Record<string, any>>(turno: T): T {
  if (!turno || typeof turno !== 'object') return turno;
  let modificato = false;
  const next: Record<string, any> = { ...turno };
  for (const chiave of ['autista', 'caposervizio', 'soccorritore2', 'operatoreCentrale']) {
    if (isMembroTurnoProvaRimosso(next[chiave])) {
      delete next[chiave];
      modificato = true;
    }
  }
  if (!modificato) return turno;

  const hasAutista = Boolean(next.autista?.nome || next.autista?.id);
  const hasCapo = Boolean(next.caposervizio?.nome || next.caposervizio?.id);
  const hasSocc2 = Boolean(next.soccorritore2?.nome || next.soccorritore2?.id);
  const hasOp = Boolean(next.operatoreCentrale?.nome || next.operatoreCentrale?.id);

  if (!hasAutista && !hasCapo && !hasSocc2 && !hasOp) {
    next.statoCopertura = 'Scoperto';
  } else if (next.statoCopertura === 'Coperto') {
    next.statoCopertura = 'Parziale';
  }
  return next as T;
}

export function isRifornimentoProvaRimosso(r: any): boolean {
  if (!r || typeof r !== 'object') return false;
  const id = norm(r.id);
  if (id && PROVA_RIFORNIMENTO_IDS.has(id)) return true;
  const volNome = norm(r.volontarioNome);
  if (volNome && PROVA_NOMI_COMPLETI.has(volNome)) return true;
  return false;
}

export function filtraRifornimentiProvaRimossi<T>(lista: T[]): { lista: T[]; rimossi: boolean } {
  if (!Array.isArray(lista)) return { lista: [], rimossi: false };
  const filtrata = lista.filter((r) => !isRifornimentoProvaRimosso(r));
  return { lista: filtrata, rimossi: filtrata.length !== lista.length };
}
