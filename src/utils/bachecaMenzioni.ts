export interface AccountMenzione {
  id: string;
  nomeCompleto: string;
  ruolo?: string;
  matricola?: string;
  isTutti?: boolean;
}

export interface TokenMenzioneAttivo {
  startIndex: number;
  endIndex: number;
  query: string;
}

export interface RisultatoEstrazioneMenzioni {
  menzionatiIds: string[];
  menzionatiNomi: string[];
  taggaTutti: boolean;
}

export interface SegmentoTestoMenzione {
  tipo: 'testo' | 'menzione' | 'tutti';
  testo: string;
  accountId?: string;
}

const TUTTI_ALIASES = new Set(['tutti', 'all']);

function normText(val: unknown): string {
  return String(val ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Costruisce la lista ordinata e deduplicata di tutti gli account presenti in archivio
 * selezionabili con il carattere "@" nei commenti della Bacheca.
 */
export function costruisciListaAccountMenzionabili(
  volontari?: Array<Record<string, any>> | null,
  options?: { includiTutti?: boolean }
): AccountMenzione[] {
  const byKey = new Map<string, AccountMenzione>();

  if (Array.isArray(volontari)) {
    for (const v of volontari) {
      if (!v || typeof v !== 'object') continue;
      if (v.approvato === false) continue;
      const nomeCompleto = `${String(v.nome || '').trim()} ${String(v.cognome || '').trim()}`
        .trim()
        .replace(/\s+/g, ' ');
      if (!nomeCompleto) continue;
      const id = String(v.id || '').trim();
      const dedupKey = id || normText(nomeCompleto);
      if (byKey.has(dedupKey)) continue;
      byKey.set(dedupKey, {
        id: id || `nome:${normText(nomeCompleto)}`,
        nomeCompleto,
        ruolo: String(v.caricaConsiglioDirettivo || v.qualifica || (v.isAdmin ? 'Amministratore' : '')).trim() || undefined,
        matricola: String(v.matricola || '').trim() || undefined,
      });
    }
  }

  const accounts = Array.from(byKey.values()).sort((a, b) =>
    a.nomeCompleto.localeCompare(b.nomeCompleto, 'it', { sensitivity: 'base' })
  );

  if (options?.includiTutti !== false) {
    return [
      {
        id: '__tutti__',
        nomeCompleto: 'tutti',
        ruolo: 'Tutti gli account che visualizzano il post',
        isTutti: true,
      },
      ...accounts,
    ];
  }

  return accounts;
}

/**
 * Individua il token "@..." attivo in corrispondenza del cursore.
 * Permette di riaprire il menu ogni volta che si scrive nuovamente "@"
 * per taggare più account nello stesso commento.
 */
export function estraiTokenMenzioneAttivo(
  testo: string,
  cursorPos: number
): TokenMenzioneAttivo | null {
  const safeCursor = Math.max(0, Math.min(cursorPos, testo.length));
  const beforeCursor = testo.slice(0, safeCursor);
  const lastAt = beforeCursor.lastIndexOf('@');
  if (lastAt === -1) return null;

  // Il carattere prima di "@" deve essere inizio stringa, spazio o punteggiatura di separazione
  if (lastAt > 0) {
    const prevChar = beforeCursor[lastAt - 1];
    if (!/[\s([{"',;:!?\n]/.test(prevChar)) {
      return null;
    }
  }

  const query = beforeCursor.slice(lastAt + 1);
  // Evita di riaprire se c'è un a-capo o più di 2 parole complete già digitate dopo "@"
  if (/[\n\r]/.test(query)) return null;
  if (/\s{2,}/.test(query)) return null;
  if (query.length > 42) return null;

  return {
    startIndex: lastAt,
    endIndex: safeCursor,
    query,
  };
}

/**
 * Filtra gli account disponibili in base al testo scritto dopo "@".
 */
export function filtraAccountMenzionabili(
  accounts: AccountMenzione[],
  query: string
): AccountMenzione[] {
  const q = normText(query);
  if (!q) return accounts;

  return accounts.filter((acc) => {
    if (acc.isTutti) {
      return 'tutti'.startsWith(q) || 'tutti gli account'.includes(q) || 'all'.startsWith(q);
    }
    const nomeNorm = normText(acc.nomeCompleto);
    const parti = nomeNorm.split(' ');
    const matricolaNorm = normText(acc.matricola);
    return (
      nomeNorm.includes(q) ||
      parti.some((p) => p.startsWith(q)) ||
      (matricolaNorm && matricolaNorm.includes(q))
    );
  });
}

/**
 * Inserisce la menzione scelta al posto del token "@..." corrente e aggiunge uno spazio finale.
 */
export function inserisciMenzioneNelTesto(
  testo: string,
  token: TokenMenzioneAttivo,
  mentionLabel: string
): { testo: string; cursorPos: number } {
  const before = testo.slice(0, token.startIndex);
  const after = testo.slice(token.endIndex);
  const needsLeadingSpaceAfter = after.length === 0 || !/^\s/.test(after);
  const insertion = `@${mentionLabel}${needsLeadingSpaceAfter ? ' ' : ''}`;
  const nuovoTesto = `${before}${insertion}${after}`;
  return {
    testo: nuovoTesto,
    cursorPos: before.length + insertion.length,
  };
}

/**
 * Estrae tutti gli account taggati con "@Nome Cognome" e l'eventuale "@tutti" dal testo del commento.
 */
export function estraiMenzioniDalTesto(
  testo: string,
  accounts: AccountMenzione[],
  options?: { consentiTagAccount?: boolean; consentiTagTutti?: boolean }
): RisultatoEstrazioneMenzioni {
  const consentiTagAccount = options?.consentiTagAccount !== false;
  const consentiTagTutti = options?.consentiTagTutti !== false;

  const resultIds = new Set<string>();
  const resultNomi = new Set<string>();
  let taggaTutti = false;

  if (!testo || !testo.includes('@')) {
    return { menzionatiIds: [], menzionatiNomi: [], taggaTutti: false };
  }

  if (consentiTagTutti && /(?:^|[\s([{"',;:!?])@tutti(?=$|[\s)\]}"',;:!?.])/i.test(testo)) {
    taggaTutti = true;
  }

  if (consentiTagAccount && Array.isArray(accounts) && accounts.length > 0) {
    // Ordina per lunghezza decrescente per evitare corrispondenze parziali sui prefissi
    const reali = accounts
      .filter((a) => !a.isTutti && a.nomeCompleto.trim().length > 0)
      .sort((a, b) => b.nomeCompleto.length - a.nomeCompleto.length);

    let workingText = testo;
    for (const acc of reali) {
      const pattern = new RegExp(
        `(^|[\\s([{"',;:!?])@${escapeRegex(acc.nomeCompleto)}(?=$|[\\s)\\]}"',;:!?.])`,
        'gi'
      );
      if (pattern.test(workingText)) {
        if (acc.id && !acc.id.startsWith('nome:')) {
          resultIds.add(acc.id);
        }
        resultNomi.add(acc.nomeCompleto);
        // Maschera il tratto riconosciuto per evitare doppi match sullo stesso nome
        workingText = workingText.replace(pattern, (_, prefix: string) => `${prefix}${' '.repeat(acc.nomeCompleto.length + 1)}`);
      }
    }
  }

  return {
    menzionatiIds: Array.from(resultIds),
    menzionatiNomi: Array.from(resultNomi),
    taggaTutti,
  };
}

/**
 * Segmenta il testo di un commento in testo semplice e tag evidenziabili (@tutti / @Nome Cognome)
 * per il rendering sicuro in React (senza HTML grezzo).
 */
export function segmentaTestoConMenzioni(
  testo: string,
  accounts: AccountMenzione[]
): SegmentoTestoMenzione[] {
  if (!testo || !testo.includes('@')) {
    return [{ tipo: 'testo', testo }];
  }

  const reali = (accounts || [])
    .filter((a) => !a.isTutti && a.nomeCompleto.trim().length > 0)
    .sort((a, b) => b.nomeCompleto.length - a.nomeCompleto.length);

  const byNormName = new Map<string, AccountMenzione>();
  for (const a of reali) {
    byNormName.set(normText(a.nomeCompleto), a);
  }

  const nomiEscaped = reali.map((a) => escapeRegex(a.nomeCompleto));
  const patternBody = nomiEscaped.length > 0
    ? `tutti|${nomiEscaped.join('|')}`
    : `tutti`;
  const regex = new RegExp(
    `(^|[\\s([{"',;:!?])(@(?:${patternBody}))(?=$|[\\s)\\]}"',;:!?.])`,
    'gi'
  );

  const segments: SegmentoTestoMenzione[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(testo)) !== null) {
    const prefix = match[1] || '';
    const mentionText = match[2];
    const mentionStart = match.index + prefix.length;

    if (mentionStart > lastIndex) {
      segments.push({ tipo: 'testo', testo: testo.slice(lastIndex, mentionStart) });
    }

    const labelNorm = normText(mentionText.slice(1));
    if (TUTTI_ALIASES.has(labelNorm)) {
      segments.push({ tipo: 'tutti', testo: mentionText });
    } else {
      const matchedAcc = byNormName.get(labelNorm);
      segments.push({
        tipo: 'menzione',
        testo: mentionText,
        accountId: matchedAcc && !matchedAcc.id.startsWith('nome:') ? matchedAcc.id : undefined,
      });
    }

    lastIndex = mentionStart + mentionText.length;
  }

  if (lastIndex < testo.length) {
    segments.push({ tipo: 'testo', testo: testo.slice(lastIndex) });
  }

  return segments.length > 0 ? segments : [{ tipo: 'testo', testo }];
}
