import {
  LuogoTimbratura,
  SedeAssociativaCompleta,
  TurnoSedeOperativa,
  CorsoFormazione,
  ComunicazioneBacheca
} from '../types/adminTypes';
import { sortComunicazioniBacheca } from './bachecaSort';
import { pulisciTurnoDaVolontariProva } from './rimozioneDatiProva';

export type CanonicalSedeKey = 'ronchi' | 'lejare' | 'carrara' | 'pietrasanta' | 'lunigiana';

export interface CanonicalSedeMeta {
  key: CanonicalSedeKey;
  sedeId: string;
  luogoId: string;
  codiceSede: string;
  codiceLuogo: string;
  nome: string;
  sezioneBreve: string;
  indirizzoBase: string;
  indirizzoCompletoConCap: string;
  coordinate: { lat: number; lng: number };
  staleCoords: { lat: number; lng: number }[];
}

export const SEDI_CANONICHE: Record<CanonicalSedeKey, CanonicalSedeMeta> = {
  ronchi: {
    key: 'ronchi',
    sedeId: 'sede-massa-ronchi',
    luogoId: 'luogo-ronchi',
    codiceSede: 'SEDE-01-RONCHI',
    codiceLuogo: 'TIMB-02-RONCHI',
    nome: 'Sede Legale & Direzione Generale Massa (Ronchi)',
    sezioneBreve: 'Massa (Ronchi)',
    indirizzoBase: 'Via Como, 12 Località Ronchi',
    indirizzoCompletoConCap: 'Via Como, 12 Località Ronchi, 54100 Marina di Massa (MS)',
    coordinate: { lat: 43.99419, lng: 10.12367 },
    staleCoords: [{ lat: 44.0185, lng: 10.1062 }]
  },
  lejare: {
    key: 'lejare',
    sedeId: 'sede-massa-lejare',
    luogoId: 'luogo-lejare',
    codiceSede: 'SEDE-02-LEJARE',
    codiceLuogo: 'TIMB-01-LEJARE',
    nome: 'Sede Operativa H24 & Autoparco Emergenze Massa (Le Jare)',
    sezioneBreve: 'Massa (Le Jare)',
    indirizzoBase: 'Via Delle Jare, 9',
    indirizzoCompletoConCap: 'Via Delle Jare, 9, 54100 Massa (MS)',
    coordinate: { lat: 44.01700, lng: 10.15121 },
    staleCoords: [{ lat: 44.0321, lng: 10.1345 }]
  },
  carrara: {
    key: 'carrara',
    sedeId: 'sede-carrara-fossone',
    luogoId: 'luogo-fossone',
    codiceSede: 'SEDE-03-FOSSONE',
    codiceLuogo: 'TIMB-03-FOSSONE',
    nome: 'Sezione Territoriale Carrara (Fossone / Monteverde)',
    sezioneBreve: 'Carrara (Fossone / Monteverde)',
    indirizzoBase: 'Strada Comunale di Monteverde, 49 Località Fossone',
    indirizzoCompletoConCap: 'Strada Comunale di Monteverde, 49 Località Fossone, 54033 Carrara (MS)',
    coordinate: { lat: 44.066716, lng: 10.049207 },
    staleCoords: [{ lat: 44.0532, lng: 10.0612 }]
  },
  pietrasanta: {
    key: 'pietrasanta',
    sedeId: 'sede-pietrasanta',
    luogoId: 'luogo-pietrasanta',
    codiceSede: 'SEDE-04-PIETRASANTA',
    codiceLuogo: 'TIMB-04-PIETRASANTA',
    nome: 'Presidio Territoriale Versilia (Marina di Pietrasanta)',
    sezioneBreve: 'Pietrasanta',
    indirizzoBase: 'Piazza Villeparisis, 14 Località Marina di Pietrasanta',
    indirizzoCompletoConCap: 'Piazza Villeparisis, 14 Località Marina di Pietrasanta, 55045 Pietrasanta (LU)',
    coordinate: { lat: 43.92771, lng: 10.20194 },
    staleCoords: [{ lat: 43.9572, lng: 10.2312 }]
  },
  lunigiana: {
    key: 'lunigiana',
    sedeId: 'sede-lunigiana',
    luogoId: 'luogo-aulla',
    codiceSede: 'SEDE-05-LUNIGIANA',
    codiceLuogo: 'TIMB-05-AULLA',
    nome: 'Sezione Territoriale Lunigiana (Aulla)',
    sezioneBreve: 'Lunigiana (Aulla)',
    indirizzoBase: 'Piazza Cavour / Piazza della Vittoria',
    indirizzoCompletoConCap: 'Piazza Cavour / Piazza della Vittoria, 54011 Aulla (MS)',
    coordinate: { lat: 44.21455, lng: 9.96779 },
    staleCoords: [{ lat: 44.2145, lng: 9.9682 }]
  }
};

function approxCoordEqual(
  a: { lat?: number; lng?: number } | null | undefined,
  b: { lat: number; lng: number },
  tol = 0.0006
): boolean {
  if (!a || typeof a.lat !== 'number' || typeof a.lng !== 'number') return false;
  return Math.abs(a.lat - b.lat) <= tol && Math.abs(a.lng - b.lng) <= tol;
}

export function isStaleIndirizzoSede(indirizzo?: string): boolean {
  if (!indirizzo) return false;
  const low = indirizzo.toLowerCase();
  return (
    low.includes('galilei 150') ||
    low.includes('starda monteverde') ||
    (low.includes('strada monteverde') && !low.includes('comunale')) ||
    low.includes('via le jare 45') ||
    low.includes('via ronchi 12') ||
    low.includes('viale roma 88') ||
    low.includes('piazza cavour 4')
  );
}

export function normalizzaNomeCarraraTesto(val?: string): string {
  if (!val) return '';
  let out = val.trim();
  if (/^sezione\s+territoriale\s+carrara\s*\(?\s*fossone\s*\)?$/i.test(out)) {
    return SEDI_CANONICHE.carrara.nome;
  }
  if (/^sede\s+croce\s+oro\s+carrara/i.test(out)) {
    return SEDI_CANONICHE.carrara.nome;
  }
  if (/^(sezione\s+)?carrara\s*[\(\s-]*fossone[\)\s]*$/i.test(out)) {
    return SEDI_CANONICHE.carrara.nome;
  }
  out = out.replace(
    /Sezione Territoriale Carrara \(Fossone\)/gi,
    SEDI_CANONICHE.carrara.nome
  );
  out = out.replace(/\bCarrara\s*\(Fossone\)/gi, 'Carrara (Fossone / Monteverde)');
  out = out.replace(/\bSezione\s+Carrara\s+Fossone\b/gi, 'Sezione Carrara (Fossone / Monteverde)');
  out = out.replace(/\bCarrara\s+Fossone\b/gi, 'Carrara (Fossone / Monteverde)');
  return out;
}

export function detectCanonicalSedeKey(input: {
  id?: string;
  codice?: string;
  nome?: string;
  indirizzo?: string;
  coordinate?: { lat?: number; lng?: number };
}): CanonicalSedeKey | null {
  const id = (input.id || '').toLowerCase().trim();
  const cod = (input.codice || '').toLowerCase().trim();
  const nome = (input.nome || '').toLowerCase().trim();
  const ind = (input.indirizzo || '').toLowerCase().trim();

  // I luoghi di timbratura personalizzati creati manualmente dall'operatore (id = "luogo-<timestamp>")
  // o le nuove sedi personalizzate ("sede-<timestamp>") non vanno mai fusi/deduplicati con le 5 sedi canoniche.
  if (/^luogo-\d{10,}$/.test(id) || /^sede-\d{10,}$/.test(id)) {
    return null;
  }

  const isNomeSedeUfficiale = /(sede|sezione|croce\s*oro|presidio\s+territoriale|direzione|autoparco)/i.test(nome);

  if (
    id === 'luogo-fossone' ||
    id === 'sede-carrara-fossone' ||
    id === 'sede-sede-carrara-fossone' ||
    id === 'sede-croce-oro-carrara' ||
    cod.includes('fossone') ||
    nome.includes('fossone') ||
    nome.includes('monteverde') ||
    nome === 'carrara' ||
    (isNomeSedeUfficiale && nome.includes('carrara')) ||
    ind.includes('monteverde') ||
    ind.includes('galilei 150') ||
    approxCoordEqual(input.coordinate, SEDI_CANONICHE.carrara.staleCoords[0]) ||
    approxCoordEqual(input.coordinate, SEDI_CANONICHE.carrara.coordinate, 0.0002)
  ) {
    // Esclude esplicitamente eventi a Marina di Carrara / CarraraFiere
    if (!nome.includes('carrarafiere') && !id.includes('carrarafiere')) {
      return 'carrara';
    }
  }
  if (
    id === 'luogo-lejare' ||
    id === 'sede-massa-lejare' ||
    id === 'sede-sede-massa-lejare' ||
    id === 'sede-croce-oro-massa-jare' ||
    cod.includes('lejare') ||
    nome.includes('le jare') ||
    ind.includes('jare') ||
    approxCoordEqual(input.coordinate, SEDI_CANONICHE.lejare.staleCoords[0])
  ) {
    return 'lejare';
  }
  if (
    id === 'luogo-ronchi' ||
    id === 'sede-massa-ronchi' ||
    id === 'sede-sede-massa-ronchi' ||
    id === 'sede-croce-oro-massa' ||
    cod.includes('ronchi') ||
    nome === 'ronchi' ||
    nome === 'massa (ronchi)' ||
    (isNomeSedeUfficiale && nome.includes('ronchi')) ||
    ind.includes('como, 12') ||
    ind.includes('como 12') ||
    ind.includes('via ronchi 12') ||
    approxCoordEqual(input.coordinate, SEDI_CANONICHE.ronchi.staleCoords[0])
  ) {
    return 'ronchi';
  }
  if (
    id === 'luogo-pietrasanta' ||
    id === 'sede-pietrasanta' ||
    id === 'sede-sede-pietrasanta' ||
    id === 'sede-croce-oro-pietrasanta' ||
    cod.includes('pietrasanta') ||
    nome === 'pietrasanta' ||
    nome === 'versilia' ||
    (isNomeSedeUfficiale && (nome.includes('pietrasanta') || nome.includes('versilia'))) ||
    ind.includes('villeparisis') ||
    approxCoordEqual(input.coordinate, SEDI_CANONICHE.pietrasanta.staleCoords[0])
  ) {
    return 'pietrasanta';
  }
  if (
    id === 'luogo-aulla' ||
    id === 'sede-lunigiana' ||
    id === 'sede-sede-lunigiana' ||
    id === 'sede-croce-oro-lunigiana' ||
    cod.includes('aulla') ||
    cod.includes('lunigiana') ||
    nome === 'aulla' ||
    nome === 'lunigiana' ||
    nome === 'lunigiana (aulla)' ||
    (isNomeSedeUfficiale && (nome.includes('lunigiana') || nome.includes('aulla')))
  ) {
    return 'lunigiana';
  }

  return null;
}

const CANONICAL_CAP_COMUNE: Record<CanonicalSedeKey, { cap: string; comune: string; provincia: string }> = {
  ronchi: { cap: '54100', comune: 'Massa', provincia: 'MS' },
  lejare: { cap: '54100', comune: 'Massa', provincia: 'MS' },
  carrara: { cap: '54033', comune: 'Carrara', provincia: 'MS' },
  pietrasanta: { cap: '55045', comune: 'Pietrasanta', provincia: 'LU' },
  lunigiana: { cap: '54011', comune: 'Aulla', provincia: 'MS' },
};

const CANONICAL_DEFAULT_RAGGIO_METRI: Record<CanonicalSedeKey, number> = {
  lejare: 35,
  ronchi: 30,
  carrara: 30,
  pietrasanta: 25,
  lunigiana: 30,
};

export function normalizzaRaggioMetri(val: unknown): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  const rounded = Math.round(val);
  if (rounded < 5) return undefined;
  return Math.min(5000, rounded);
}

/**
 * Restituisce la grandezza effettiva del pin geografico (raggio in metri) di una singola sede/sezione,
 * leggendo in ordine: raggioMetri impostato sulla scheda sede -> luogo di timbratura collegato -> default canonico/30m.
 */
export function getRaggioMetriSede(
  sede: SedeAssociativaCompleta,
  luoghiTimbratura?: LuogoTimbratura[]
): number {
  const fromSede = normalizzaRaggioMetri(sede?.raggioMetri);
  if (fromSede !== undefined) return fromSede;

  const sedeKey = detectCanonicalSedeKey({
    id: sede?.id,
    codice: sede?.codice,
    nome: sede?.nome,
    indirizzo: sede?.indirizzoCompleto,
    coordinate: sede?.coordinate,
  });

  if (Array.isArray(luoghiTimbratura) && luoghiTimbratura.length > 0) {
    const sedeNomeLow = String(sede?.nome || '').trim().toLowerCase();
    const matched = luoghiTimbratura.find((l) => {
      if (!l) return false;
      if (l.id === sede.id || l.id === `sede-${sede.id}` || (l.codice && l.codice === sede.id)) return true;
      if (sedeKey) {
        const lKey = detectCanonicalSedeKey({
          id: l.id,
          codice: l.codice,
          nome: l.nome,
          indirizzo: l.indirizzo,
          coordinate: l.coordinate,
        });
        if (lKey === sedeKey) return true;
      }
      return Boolean(sedeNomeLow && String(l.nome || '').trim().toLowerCase() === sedeNomeLow);
    });
    const fromLuogo = normalizzaRaggioMetri(matched?.raggioMetri);
    if (fromLuogo !== undefined) return fromLuogo;
  }

  if (sedeKey) return CANONICAL_DEFAULT_RAGGIO_METRI[sedeKey];
  return 30;
}

function ensureSafeSedeShape(
  s: SedeAssociativaCompleta,
  canonFallback?: { cap: string; comune: string; provincia: string; coordinate: { lat: number; lng: number } }
): SedeAssociativaCompleta {
  const safeCoord =
    s.coordinate &&
    typeof s.coordinate.lat === 'number' &&
    Number.isFinite(s.coordinate.lat) &&
    typeof s.coordinate.lng === 'number' &&
    Number.isFinite(s.coordinate.lng)
      ? s.coordinate
      : canonFallback
        ? { ...canonFallback.coordinate }
        : { lat: 44.01700, lng: 10.15121 };

  const safeRaggio = normalizzaRaggioMetri(s.raggioMetri);

  return {
    ...s,
    codice: typeof s.codice === 'string' ? s.codice : '',
    nome: typeof s.nome === 'string' ? s.nome : '',
    tipologia: s.tipologia || 'Sezione Territoriale',
    indirizzoCompleto: typeof s.indirizzoCompleto === 'string' ? s.indirizzoCompleto : '',
    comune: (typeof s.comune === 'string' && s.comune.trim()) ? s.comune : (canonFallback?.comune || ''),
    cap: (typeof s.cap === 'string' && s.cap.trim()) ? s.cap : (canonFallback?.cap || ''),
    provincia: (typeof s.provincia === 'string' && s.provincia.trim()) ? s.provincia : (canonFallback?.provincia || 'MS'),
    telefonoFisso: typeof s.telefonoFisso === 'string' ? s.telefonoFisso : '',
    cellulareEmergenza: typeof s.cellulareEmergenza === 'string' ? s.cellulareEmergenza : '',
    email: typeof s.email === 'string' ? s.email : '',
    responsabileSede: typeof s.responsabileSede === 'string' ? s.responsabileSede : '',
    telefonoResponsabile: typeof s.telefonoResponsabile === 'string' ? s.telefonoResponsabile : '',
    mezziAssegnati: Array.isArray(s.mezziAssegnati) ? s.mezziAssegnati.filter((m): m is string => typeof m === 'string') : [],
    dotazioniLocali: Array.isArray(s.dotazioniLocali) ? s.dotazioniLocali.filter((d): d is string => typeof d === 'string') : [],
    orariOperativita: typeof s.orariOperativita === 'string' ? s.orariOperativita : '',
    coordinate: safeCoord,
    ...(safeRaggio !== undefined ? { raggioMetri: safeRaggio } : {}),
  };
}

/**
 * Unisce le sedi ridotte provenienti dai feed pubblici Zero-PII (che omettono telefoni, email,
 * dotazioni, note e credenziali Wi-Fi) con le sedi complete già presenti in cache/locale,
 * evitando che un aggiornamento del feed pubblico cancelli i campi completi dell'anagrafica.
 */
export function mergeSediPubblicheConEsistenti(
  publicSedi: SedeAssociativaCompleta[],
  existingSedi: SedeAssociativaCompleta[]
): SedeAssociativaCompleta[] {
  if (!Array.isArray(publicSedi) || publicSedi.length === 0) {
    return normalizzaListaSediAssociative(existingSedi || []);
  }
  const existingList = Array.isArray(existingSedi) ? existingSedi : [];

  const findExisting = (pub: SedeAssociativaCompleta): SedeAssociativaCompleta | undefined => {
    if (!pub) return undefined;
    const byId = existingList.find((e) => e && e.id && pub.id && e.id === pub.id);
    if (byId) return byId;
    const pubKey = detectCanonicalSedeKey({
      id: pub.id,
      codice: pub.codice,
      nome: pub.nome,
      indirizzo: pub.indirizzoCompleto,
      coordinate: pub.coordinate,
    });
    if (pubKey) {
      return existingList.find(
        (e) =>
          e &&
          detectCanonicalSedeKey({
            id: e.id,
            codice: e.codice,
            nome: e.nome,
            indirizzo: e.indirizzoCompleto,
            coordinate: e.coordinate,
          }) === pubKey
      );
    }
    return undefined;
  };

  const merged = publicSedi.map((pub) => {
    const prev = findExisting(pub);
    if (!prev) return pub;
    return {
      ...prev,
      ...pub,
      codice: (typeof pub.codice === 'string' && pub.codice.trim()) ? pub.codice : prev.codice,
      nome: (typeof pub.nome === 'string' && pub.nome.trim()) ? pub.nome : prev.nome,
      tipologia: pub.tipologia || prev.tipologia,
      indirizzoCompleto: (typeof pub.indirizzoCompleto === 'string' && pub.indirizzoCompleto.trim()) ? pub.indirizzoCompleto : prev.indirizzoCompleto,
      comune: (typeof pub.comune === 'string' && pub.comune.trim()) ? pub.comune : prev.comune,
      cap: (typeof pub.cap === 'string' && pub.cap.trim()) ? pub.cap : prev.cap,
      provincia: (typeof pub.provincia === 'string' && pub.provincia.trim()) ? pub.provincia : prev.provincia,
      telefonoFisso: (typeof pub.telefonoFisso === 'string' && pub.telefonoFisso.trim()) ? pub.telefonoFisso : prev.telefonoFisso,
      cellulareEmergenza: (typeof pub.cellulareEmergenza === 'string' && pub.cellulareEmergenza.trim()) ? pub.cellulareEmergenza : prev.cellulareEmergenza,
      email: (typeof pub.email === 'string' && pub.email.trim()) ? pub.email : prev.email,
      pec: pub.pec ?? prev.pec,
      responsabileSede: (typeof pub.responsabileSede === 'string' && pub.responsabileSede.trim()) ? pub.responsabileSede : prev.responsabileSede,
      telefonoResponsabile: (typeof pub.telefonoResponsabile === 'string' && pub.telefonoResponsabile.trim()) ? pub.telefonoResponsabile : prev.telefonoResponsabile,
      mezziAssegnati: Array.isArray(pub.mezziAssegnati) ? pub.mezziAssegnati : prev.mezziAssegnati,
      dotazioniLocali: Array.isArray(pub.dotazioniLocali) ? pub.dotazioniLocali : prev.dotazioniLocali,
      orariOperativita: (typeof pub.orariOperativita === 'string' && pub.orariOperativita.trim()) ? pub.orariOperativita : prev.orariOperativita,
      note: pub.note !== undefined ? pub.note : prev.note,
      coordinate: pub.coordinate && typeof pub.coordinate.lat === 'number' ? pub.coordinate : prev.coordinate,
      raggioMetri: normalizzaRaggioMetri(pub.raggioMetri) ?? normalizzaRaggioMetri(prev.raggioMetri),
      intestatarioConti: pub.intestatarioConti || prev.intestatarioConti,
      bancaPoste: pub.bancaPoste || prev.bancaPoste,
      ibanPoste: pub.ibanPoste || prev.ibanPoste,
      ccPostale: pub.ccPostale || prev.ccPostale,
      bancaAppoggio: pub.bancaAppoggio || prev.bancaAppoggio,
      ibanBanca: pub.ibanBanca || prev.ibanBanca,
      contiCorrenti: Array.isArray(pub.contiCorrenti) && pub.contiCorrenti.length > 0 ? pub.contiCorrenti : prev.contiCorrenti,
      wifiSsid: pub.wifiSsid ?? prev.wifiSsid,
      wifiPassword: pub.wifiPassword ?? prev.wifiPassword,
      wifiSicurezza: pub.wifiSicurezza ?? prev.wifiSicurezza,
      wifiCountry: pub.wifiCountry ?? prev.wifiCountry,
      logoSezioneBase64: pub.logoSezioneBase64 === undefined ? prev.logoSezioneBase64 : pub.logoSezioneBase64,
      logoSezioneNome: pub.logoSezioneNome === undefined ? prev.logoSezioneNome : pub.logoSezioneNome,
      logoSezioneUpdatedAt: pub.logoSezioneUpdatedAt ?? prev.logoSezioneUpdatedAt,
    } as SedeAssociativaCompleta;
  });

  return normalizzaListaSediAssociative(merged);
}

/**
 * Evita che uno snapshot cloud/locale privo del campo `logoSezioneBase64` (es. alleggerito per limiti dimensione)
 * cancelli automaticamente i loghi delle sezioni già caricati. Se invece il logo è stato rimosso esplicitamente
 * dall'utente (`logoSezioneBase64: ''`), la rimozione viene rispettata tramite `logoSezioneUpdatedAt`.
 */
export function preservaLoghiSezioniLocali(
  incomingSedi: SedeAssociativaCompleta[],
  existingSedi: SedeAssociativaCompleta[]
): SedeAssociativaCompleta[] {
  if (!Array.isArray(incomingSedi) || incomingSedi.length === 0) return incomingSedi || [];
  if (!Array.isArray(existingSedi) || existingSedi.length === 0) return incomingSedi;

  const findExisting = (inc: SedeAssociativaCompleta): SedeAssociativaCompleta | undefined => {
    if (!inc) return undefined;
    const byId = existingSedi.find((e) => e && e.id && inc.id && e.id === inc.id);
    if (byId) return byId;
    const incKey = detectCanonicalSedeKey({
      id: inc.id,
      codice: inc.codice,
      nome: inc.nome,
      indirizzo: inc.indirizzoCompleto,
      coordinate: inc.coordinate,
    });
    if (incKey) {
      return existingSedi.find(
        (e) =>
          e &&
          detectCanonicalSedeKey({
            id: e.id,
            codice: e.codice,
            nome: e.nome,
            indirizzo: e.indirizzoCompleto,
            coordinate: e.coordinate,
          }) === incKey
      );
    }
    return undefined;
  };

  return incomingSedi.map((inc) => {
    const prev = findExisting(inc);
    if (!prev) return inc;
    const prevLogo = typeof prev.logoSezioneBase64 === 'string' && prev.logoSezioneBase64.trim()
      ? prev.logoSezioneBase64
      : '';
    const incTs = Number(inc.logoSezioneUpdatedAt || 0) || 0;
    const prevTs = Number(prev.logoSezioneUpdatedAt || 0) || 0;

    // Rimozione esplicita (stringa vuota) più recente o pari: rispetta la cancellazione
    if (inc.logoSezioneBase64 === '') {
      if (incTs >= prevTs) {
        return inc;
      }
      return {
        ...inc,
        logoSezioneBase64: prevLogo || undefined,
        logoSezioneNome: prevLogo ? prev.logoSezioneNome : undefined,
        logoSezioneUpdatedAt: prevTs || undefined,
      };
    }

    // Campo assente (undefined): preserva il logo locale esistente se presente
    if (inc.logoSezioneBase64 === undefined && prevLogo) {
      return {
        ...inc,
        logoSezioneBase64: prevLogo,
        logoSezioneNome: prev.logoSezioneNome,
        logoSezioneUpdatedAt: prevTs || undefined,
      };
    }

    // Entrambi presenti ma il locale è stato aggiornato più di recente
    if (prevLogo && prevTs > incTs) {
      return {
        ...inc,
        logoSezioneBase64: prevLogo,
        logoSezioneNome: prev.logoSezioneNome,
        logoSezioneUpdatedAt: prevTs,
      };
    }

    return inc;
  });
}

export function normalizzaListaSediAssociative(
  sedi: SedeAssociativaCompleta[]
): SedeAssociativaCompleta[] {
  if (!Array.isArray(sedi)) return [];
  const seenKeys = new Set<string>();
  const out: SedeAssociativaCompleta[] = [];

  for (const s of sedi) {
    if (!s) continue;
    const key = detectCanonicalSedeKey({
      id: s.id,
      codice: s.codice,
      nome: s.nome,
      indirizzo: s.indirizzoCompleto,
      coordinate: s.coordinate
    });

    if (key) {
      if (seenKeys.has(key)) {
        // Evita duplicati tipo "Carrara Fossone" + "Carrara (Fossone / Monteverde)"
        continue;
      }
      seenKeys.add(key);
      const canon = SEDI_CANONICHE[key];
      const capMeta = CANONICAL_CAP_COMUNE[key];
      const hasStaleInd = isStaleIndirizzoSede(s.indirizzoCompleto);
      const hasStaleCoord = canon.staleCoords.some((sc) => approxCoordEqual(s.coordinate, sc));
      const nomeNorm = key === 'carrara' ? normalizzaNomeCarraraTesto(s.nome) : s.nome;

      out.push(
        ensureSafeSedeShape(
          {
            ...s,
            id: s.id || canon.sedeId,
            codice: s.codice || canon.codiceSede,
            nome: nomeNorm || canon.nome,
            indirizzoCompleto: hasStaleInd || !s.indirizzoCompleto ? canon.indirizzoBase : s.indirizzoCompleto,
            coordinate:
              !s.coordinate ||
              typeof s.coordinate.lat !== 'number' ||
              typeof s.coordinate.lng !== 'number' ||
              hasStaleCoord
                ? { ...canon.coordinate }
                : s.coordinate
          },
          { ...capMeta, coordinate: canon.coordinate }
        )
      );
    } else {
      const dedupeKey = (s.id || s.nome || '').toLowerCase();
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      out.push(ensureSafeSedeShape(s));
    }
  }

  return out;
}

export function normalizzaListaLuoghiTimbratura(
  luoghi: LuogoTimbratura[],
  sedi?: SedeAssociativaCompleta[]
): LuogoTimbratura[] {
  if (!Array.isArray(luoghi)) return [];
  const sediNormalizzate = sedi ? normalizzaListaSediAssociative(sedi) : [];
  const seenKeys = new Set<string>();
  const out: LuogoTimbratura[] = [];

  for (const l of luoghi) {
    if (!l) continue;
    const key = detectCanonicalSedeKey({
      id: l.id,
      codice: l.codice,
      nome: l.nome,
      indirizzo: l.indirizzo,
      coordinate: l.coordinate
    });

    if (key) {
      if (seenKeys.has(key)) {
        // Deduplica luoghi appartenenti alla stessa sede (es. "Carrara Fossone" + "Carrara (Fossone / Monteverde)")
        continue;
      }
      seenKeys.add(key);
      const canon = SEDI_CANONICHE[key];
      const sedeMatch = sediNormalizzate.find(
        (s) =>
          s.id === canon.sedeId ||
          detectCanonicalSedeKey({ id: s.id, codice: s.codice, nome: s.nome }) === key
      );

      const hasStaleInd = isStaleIndirizzoSede(l.indirizzo);
      const hasStaleCoord = canon.staleCoords.some((sc) => approxCoordEqual(l.coordinate, sc));
      const isDefaultLuogoId = l.id === canon.luogoId || l.id === `sede-${canon.sedeId}`;

      // Se l'indirizzo/coordinata salvata corrisponde al vecchio refuso o al default non personalizzato,
      // aggiorna usando le coordinate reali della Sede (dalla mappa sedi) o i valori canonici ufficiali
      const targetCoords =
        !l.coordinate ||
        typeof l.coordinate.lat !== 'number' ||
        typeof l.coordinate.lng !== 'number' ||
        hasStaleCoord ||
        hasStaleInd ||
        (isDefaultLuogoId && sedeMatch?.coordinate && !approxCoordEqual(l.coordinate, sedeMatch.coordinate, 0.0001) && hasStaleCoord)
          ? (sedeMatch?.coordinate || canon.coordinate)
          : l.coordinate;

      // Se la sede ha coordinate aggiornate rispetto a staleCoords, usa sempre sedeMatch/canon se luogo era rimasto fermo su coord/ind vecchi
      const finalCoords =
        sedeMatch?.coordinate && (hasStaleCoord || hasStaleInd)
          ? { ...sedeMatch.coordinate }
          : { ...targetCoords };

      const targetIndirizzo =
        hasStaleInd || !l.indirizzo
          ? sedeMatch?.indirizzoCompleto
            ? `${sedeMatch.indirizzoCompleto}${sedeMatch.cap ? `, ${sedeMatch.cap}` : ''}${sedeMatch.comune ? ` ${sedeMatch.comune}` : ''}${sedeMatch.provincia ? ` (${sedeMatch.provincia})` : ''}`
            : canon.indirizzoCompletoConCap
          : l.indirizzo;

      const finalNome = key === 'carrara' ? normalizzaNomeCarraraTesto(l.nome) || canon.nome : l.nome;

      out.push({
        ...l,
        nome: finalNome,
        indirizzo: targetIndirizzo,
        coordinate: finalCoords
      });
    } else {
      const dedupeKey = (l.id || l.nome || '').toLowerCase();
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      out.push(l);
    }
  }

  return out;
}

/**
 * Quando un luogo di timbratura GPS collegato a una Sede di Sezione (es. SEDE_OPERATIVA
 * o corrispondente per ID/chiave canonica/nome) viene modificato (PIN coordinate GPS,
 * nome, indirizzo, descrizione/note o stato attivo), aggiorna automaticamente anche
 * la relativa scheda nella Macrocategoria Sedi Associative.
 */
export function sincronizzaSediDaLuoghiTimbratura(
  sediAttuali: SedeAssociativaCompleta[],
  nuoviLuoghi: LuogoTimbratura[],
  vecchiLuoghi: LuogoTimbratura[] = []
): {
  sediAggiornate: SedeAssociativaCompleta[];
  cambiato: boolean;
  sediToccateNomi: string[];
} {
  if (!Array.isArray(sediAttuali) || sediAttuali.length === 0 || !Array.isArray(nuoviLuoghi)) {
    return { sediAggiornate: sediAttuali || [], cambiato: false, sediToccateNomi: [] };
  }

  const prevById = new Map<string, LuogoTimbratura>();
  vecchiLuoghi.forEach((l) => {
    if (l?.id) prevById.set(l.id, l);
  });

  const parseIndirizzoLuogo = (rawInd: string, sedeFallback: SedeAssociativaCompleta) => {
    const clean = String(rawInd || '').trim();
    if (!clean) {
      return {
        indirizzoCompleto: sedeFallback.indirizzoCompleto,
        cap: sedeFallback.cap,
        comune: sedeFallback.comune,
        provincia: sedeFallback.provincia,
      };
    }
    // Esempio tipico: "Via Delle Jare, 9, 54100 Massa (MS)"
    const m = clean.match(/^(.*?)(?:,\s*)?(\d{5})\s+([^()]+?)(?:\s*\(([A-Za-z]{2})\))?$/);
    if (m) {
      return {
        indirizzoCompleto: (m[1] || clean).replace(/,\s*$/, '').trim() || sedeFallback.indirizzoCompleto,
        cap: m[2] || sedeFallback.cap,
        comune: (m[3] || '').trim() || sedeFallback.comune,
        provincia: (m[4] || sedeFallback.provincia || '').toUpperCase(),
      };
    }
    return {
      indirizzoCompleto: clean,
      cap: sedeFallback.cap,
      comune: sedeFallback.comune,
      provincia: sedeFallback.provincia,
    };
  };

  let cambiato = false;
  const sediToccateNomi: string[] = [];

  const sediAggiornate = sediAttuali.map((sede) => {
    const sedeKey = detectCanonicalSedeKey({
      id: sede.id,
      codice: sede.codice,
      nome: sede.nome,
      indirizzo: sede.indirizzoCompleto,
      coordinate: sede.coordinate,
    });
    const sedeNomeLow = String(sede.nome || '').trim().toLowerCase();

    const matchedLuogo = nuoviLuoghi.find((l) => {
      if (!l) return false;
      const prevL = prevById.get(l.id);
      if (l.id === sede.id || l.id === `sede-${sede.id}`) return true;
      const lKey = detectCanonicalSedeKey({
        id: l.id,
        codice: l.codice,
        nome: l.nome,
        indirizzo: l.indirizzo,
        coordinate: l.coordinate,
      });
      if (sedeKey && lKey && sedeKey === lKey) return true;
      if (prevL) {
        const prevKey = detectCanonicalSedeKey({
          id: prevL.id,
          codice: prevL.codice,
          nome: prevL.nome,
          indirizzo: prevL.indirizzo,
          coordinate: prevL.coordinate,
        });
        if (sedeKey && prevKey && sedeKey === prevKey) return true;
        if (String(prevL.nome || '').trim().toLowerCase() === sedeNomeLow) return true;
      }
      if (String(l.tipo || '').toLowerCase() === 'sede_operativa' && String(l.nome || '').trim().toLowerCase() === sedeNomeLow) {
        return true;
      }
      return false;
    });

    if (!matchedLuogo) return sede;

    const prevL = prevById.get(matchedLuogo.id);
    const hasCoordinateChange =
      Boolean(
        matchedLuogo.coordinate &&
          typeof matchedLuogo.coordinate.lat === 'number' &&
          typeof matchedLuogo.coordinate.lng === 'number'
      ) &&
      (!sede.coordinate ||
        Math.abs((sede.coordinate.lat || 0) - matchedLuogo.coordinate.lat) > 0.000001 ||
        Math.abs((sede.coordinate.lng || 0) - matchedLuogo.coordinate.lng) > 0.000001);

    const prevLuogoChanged =
      !prevL ||
      prevL.nome !== matchedLuogo.nome ||
      prevL.indirizzo !== matchedLuogo.indirizzo ||
      prevL.descrizione !== matchedLuogo.descrizione ||
      prevL.attivo !== matchedLuogo.attivo ||
      prevL.tipo !== matchedLuogo.tipo ||
      prevL.raggioMetri !== matchedLuogo.raggioMetri ||
      Math.abs((prevL.coordinate?.lat || 0) - (matchedLuogo.coordinate?.lat || 0)) > 0.000001 ||
      Math.abs((prevL.coordinate?.lng || 0) - (matchedLuogo.coordinate?.lng || 0)) > 0.000001;

    if (!prevLuogoChanged) return sede;

    const nextSede: SedeAssociativaCompleta = { ...sede };
    let sedeModificata = false;

    if (hasCoordinateChange && matchedLuogo.coordinate) {
      nextSede.coordinate = {
        lat: Number(matchedLuogo.coordinate.lat),
        lng: Number(matchedLuogo.coordinate.lng),
      };
      sedeModificata = true;
    }

    const raggioLuogoNorm = normalizzaRaggioMetri(matchedLuogo.raggioMetri);
    if (
      raggioLuogoNorm !== undefined &&
      normalizzaRaggioMetri(sede.raggioMetri) !== raggioLuogoNorm &&
      (!prevL || prevL.raggioMetri !== matchedLuogo.raggioMetri)
    ) {
      nextSede.raggioMetri = raggioLuogoNorm;
      sedeModificata = true;
    }

    if (prevL && prevL.nome !== matchedLuogo.nome && matchedLuogo.nome.trim()) {
      nextSede.nome = matchedLuogo.nome.trim();
      sedeModificata = true;
    }

    const indirizzoLuogoClean = String(matchedLuogo.indirizzo || '').trim();
    if (prevL && prevL.indirizzo !== matchedLuogo.indirizzo && indirizzoLuogoClean) {
      const parsed = parseIndirizzoLuogo(indirizzoLuogoClean, sede);
      nextSede.indirizzoCompleto = parsed.indirizzoCompleto;
      nextSede.cap = parsed.cap;
      nextSede.comune = parsed.comune;
      nextSede.provincia = parsed.provincia;
      sedeModificata = true;
    }

    if (prevL && (prevL.descrizione || '') !== (matchedLuogo.descrizione || '')) {
      nextSede.note = matchedLuogo.descrizione || '';
      sedeModificata = true;
    }

    if (prevL && prevL.attivo !== matchedLuogo.attivo) {
      nextSede.orariOperativita = matchedLuogo.attivo
        ? sede.orariOperativita === 'Sede Disattivata'
          ? 'H24 7 giorni su 7'
          : sede.orariOperativita
        : 'Sede Disattivata';
      sedeModificata = true;
    }

    if (sedeModificata) {
      cambiato = true;
      sediToccateNomi.push(nextSede.nome);
      return nextSede;
    }
    return sede;
  });

  return { sediAggiornate, cambiato, sediToccateNomi };
}

/**
 * Quando viene modificata la scheda di una sede o sezione nella Macrocategoria Sedi Associative
 * (coordinate GPS o grandezza del pin geografico in metri), aggiorna automaticamente anche
 * il corrispondente luogo di timbratura GPS se collegato.
 */
export function sincronizzaLuoghiTimbraturaDaSedi(
  luoghiAttuali: LuogoTimbratura[],
  nuoveSedi: SedeAssociativaCompleta[],
  vecchieSedi: SedeAssociativaCompleta[] = []
): {
  luoghiAggiornati: LuogoTimbratura[];
  cambiato: boolean;
} {
  if (!Array.isArray(luoghiAttuali) || luoghiAttuali.length === 0 || !Array.isArray(nuoveSedi) || nuoveSedi.length === 0) {
    return { luoghiAggiornati: luoghiAttuali || [], cambiato: false };
  }

  const prevSediById = new Map<string, SedeAssociativaCompleta>();
  vecchieSedi.forEach((s) => {
    if (s?.id) prevSediById.set(s.id, s);
  });

  let cambiato = false;

  const luoghiAggiornati = luoghiAttuali.map((luogo) => {
    if (!luogo) return luogo;
    const lKey = detectCanonicalSedeKey({
      id: luogo.id,
      codice: luogo.codice,
      nome: luogo.nome,
      indirizzo: luogo.indirizzo,
      coordinate: luogo.coordinate,
    });
    const luogoNomeLow = String(luogo.nome || '').trim().toLowerCase();

    const matchedSede = nuoveSedi.find((s) => {
      if (!s) return false;
      if (luogo.id === s.id || luogo.id === `sede-${s.id}` || (luogo.codice && luogo.codice === s.id)) return true;
      const sKey = detectCanonicalSedeKey({
        id: s.id,
        codice: s.codice,
        nome: s.nome,
        indirizzo: s.indirizzoCompleto,
        coordinate: s.coordinate,
      });
      if (lKey && sKey && lKey === sKey) return true;
      if (luogoNomeLow && String(s.nome || '').trim().toLowerCase() === luogoNomeLow) return true;
      return false;
    });

    if (!matchedSede) return luogo;

    const prevSede = prevSediById.get(matchedSede.id);
    const nextLuogo: LuogoTimbratura = { ...luogo };
    let luogoModificato = false;

    const raggioSedeNorm = normalizzaRaggioMetri(matchedSede.raggioMetri);
    const prevRaggioNorm = normalizzaRaggioMetri(prevSede?.raggioMetri);
    if (
      raggioSedeNorm !== undefined &&
      luogo.raggioMetri !== raggioSedeNorm &&
      (!prevSede || prevRaggioNorm !== raggioSedeNorm)
    ) {
      nextLuogo.raggioMetri = raggioSedeNorm;
      luogoModificato = true;
    }

    const coordChanged =
      Boolean(
        matchedSede.coordinate &&
          typeof matchedSede.coordinate.lat === 'number' &&
          typeof matchedSede.coordinate.lng === 'number'
      ) &&
      (!prevSede ||
        Math.abs((prevSede.coordinate?.lat || 0) - matchedSede.coordinate.lat) > 0.000001 ||
        Math.abs((prevSede.coordinate?.lng || 0) - matchedSede.coordinate.lng) > 0.000001) &&
      (!luogo.coordinate ||
        Math.abs((luogo.coordinate.lat || 0) - matchedSede.coordinate.lat) > 0.000001 ||
        Math.abs((luogo.coordinate.lng || 0) - matchedSede.coordinate.lng) > 0.000001);

    if (coordChanged && matchedSede.coordinate) {
      nextLuogo.coordinate = {
        lat: Number(matchedSede.coordinate.lat),
        lng: Number(matchedSede.coordinate.lng),
      };
      luogoModificato = true;
    }

    if (luogoModificato) {
      cambiato = true;
      return nextLuogo;
    }
    return luogo;
  });

  return { luoghiAggiornati, cambiato };
}

export function normalizzaTurniSedi(turni: TurnoSedeOperativa[]): TurnoSedeOperativa[] {
  if (!Array.isArray(turni)) return [];
  return turni.map((raw) => {
    if (!raw) return raw;
    const t = pulisciTurnoDaVolontariProva(raw);
    const isCarrara =
      t.sedeId === 'sede-carrara-fossone' ||
      (t.sedeNome || '').toLowerCase().includes('carrara');
    if (!isCarrara) return t;
    const nomeNorm = normalizzaNomeCarraraTesto(t.sedeNome);
    return nomeNorm && nomeNorm !== t.sedeNome ? { ...t, sedeNome: nomeNorm } : t;
  });
}

export function normalizzaComunicazioniBacheca(
  comunicazioni: ComunicazioneBacheca[]
): ComunicazioneBacheca[] {
  if (!Array.isArray(comunicazioni)) return [];
  return comunicazioni
    .filter((c): c is ComunicazioneBacheca => Boolean(c && typeof c === 'object' && c.id))
    .map((c) => {
      const titoloNorm = normalizzaNomeCarraraTesto(c.titolo || '');
      const contenutoNorm = normalizzaNomeCarraraTesto(c.contenuto || '');
      const targetNorm = c.sezioneTargetNome ? normalizzaNomeCarraraTesto(c.sezioneTargetNome) : 'Tutte le Sezioni Territoriali';
      const attivaNorm = c.attiva !== false;
      if (
        titoloNorm !== c.titolo ||
        contenutoNorm !== c.contenuto ||
        targetNorm !== c.sezioneTargetNome ||
        attivaNorm !== c.attiva
      ) {
        return {
          ...c,
          titolo: titoloNorm,
          contenuto: contenutoNorm,
          sezioneTargetNome: targetNorm,
          attiva: attivaNorm
        };
      }
      return c;
    });
}

/**
 * Unisce in modo sicuro due elenchi di comunicazioni bacheca (locale + remoto)
 * impedendo che snapshot stale sovrascrivano o facciano sparire post appena pubblicati,
 * rispettando al contempo le eliminazioni esplicite tramite `deletedIds`.
 */
export function mergeComunicazioniBachecaSafe(
  base: ComunicazioneBacheca[] | null | undefined,
  incoming: ComunicazioneBacheca[] | null | undefined,
  deletedIds?: string[] | null
): ComunicazioneBacheca[] {
  const deletedSet = new Set(
    (Array.isArray(deletedIds) ? deletedIds : []).map((id) => String(id || '').trim()).filter(Boolean)
  );
  const byId = new Map<string, ComunicazioneBacheca>();

  const insertOrMerge = (item: ComunicazioneBacheca) => {
    if (!item || !item.id || deletedSet.has(item.id)) return;
    const prev = byId.get(item.id);
    if (!prev) {
      byId.set(item.id, item);
      return;
    }
    const prevTs = Number(prev.updatedAt || 0);
    const nextTs = Number(item.updatedAt || 0);
    // Unisci commenti e likes per non perdere interazioni concorrenti
    const commentsMap = new Map<string, any>();
    [...(prev.commenti || []), ...(item.commenti || [])].forEach((cm) => {
      if (cm && cm.id) commentsMap.set(cm.id, cm);
    });
    const mergedComments = Array.from(commentsMap.values()).sort(
      (a, b) => Number(a.timestamp || 0) - Number(b.timestamp || 0)
    );
    const mergedLikes = Array.from(new Set([...(prev.likes || []), ...(item.likes || [])]));

    const winner = nextTs >= prevTs ? item : prev;
    const other = nextTs >= prevTs ? prev : item;
    byId.set(item.id, {
      ...other,
      ...winner,
      immaginePostDataUrl: winner.immaginePostDataUrl ?? other.immaginePostDataUrl,
      immaginePostNome: winner.immaginePostNome ?? other.immaginePostNome,
      allegatoDataUrl: winner.allegatoDataUrl ?? other.allegatoDataUrl,
      allegatoNome: winner.allegatoNome ?? other.allegatoNome,
      allegatoTipo: winner.allegatoTipo ?? other.allegatoTipo,
      allegatoMime: winner.allegatoMime ?? other.allegatoMime,
      allegatoDimensione: winner.allegatoDimensione ?? other.allegatoDimensione,
      likes: mergedLikes,
      commenti: mergedComments,
      updatedAt: Math.max(prevTs, nextTs),
    });
  };

  normalizzaComunicazioniBacheca(Array.isArray(base) ? base : []).forEach(insertOrMerge);
  normalizzaComunicazioniBacheca(Array.isArray(incoming) ? incoming : []).forEach(insertOrMerge);

  return sortComunicazioniBacheca(Array.from(byId.values()));
}

export function normalizzaCorsiFormazione(
  corsi: CorsoFormazione[],
  sedi?: SedeAssociativaCompleta[]
): CorsoFormazione[] {
  if (!Array.isArray(corsi)) return [];
  const sediNorm = sedi ? normalizzaListaSediAssociative(sedi) : [];

  const healSedePayload = (
    sedeId?: string,
    sedeNome?: string,
    indirizzo?: string,
    coord?: { lat: number; lng: number }
  ) => {
    const key = detectCanonicalSedeKey({
      id: sedeId,
      nome: sedeNome,
      indirizzo,
      coordinate: coord
    });
    if (!key) return { sedeNome, indirizzo, coord };
    const canon = SEDI_CANONICHE[key];
    const sedeMatch = sediNorm.find((s) => s.id === canon.sedeId);
    const hasStaleInd = isStaleIndirizzoSede(indirizzo);
    const hasStaleCoord = canon.staleCoords.some((sc) => approxCoordEqual(coord, sc));
    return {
      sedeNome: key === 'carrara' && sedeNome ? normalizzaNomeCarraraTesto(sedeNome) : sedeNome,
      indirizzo: hasStaleInd ? canon.indirizzoCompletoConCap : indirizzo,
      coord: hasStaleCoord || hasStaleInd ? (sedeMatch?.coordinate || canon.coordinate) : coord
    };
  };

  const LEGACY_MOCK_IDS = new Set([
    'corso-psv-01',
    'corso-aut-01',
    'corso-blsd-01',
    'corso-pc0-01',
    'corso-pcbase-01',
    'corso-form-psv-01'
  ]);
  return corsi
    .filter((c) => Boolean(c && c.id && !LEGACY_MOCK_IDS.has(c.id)))
    .map((c) => {
    const main = healSedePayload(c.sedeSvolgimentoSedeId, c.sedeCorso, c.indirizzoCompleto, c.coordinate);
    const lezioniAgg = Array.isArray(c.lezioni)
      ? c.lezioni.map((l) => {
          const lz = healSedePayload(l.sedeSvolgimentoSedeId, l.sedeNome, l.indirizzoCompleto, l.coordinate);
          return {
            ...l,
            sedeNome: lz.sedeNome || l.sedeNome,
            indirizzoCompleto: lz.indirizzo ?? l.indirizzoCompleto ?? '',
            coordinate: lz.coord ?? l.coordinate
          };
        })
      : c.lezioni;
    const iscrittiAgg = Array.isArray(c.iscritti)
      ? c.iscritti.map((isc) => ({
          ...isc,
          timbratureLezioni: Array.isArray(isc.timbratureLezioni)
            ? isc.timbratureLezioni.map((tl) => ({
                ...tl,
                sedeLezioneNome: tl.sedeLezioneNome
                  ? normalizzaNomeCarraraTesto(tl.sedeLezioneNome)
                  : tl.sedeLezioneNome
              }))
            : isc.timbratureLezioni
        }))
      : c.iscritti;
    const sezioniDestNomiAgg = Array.isArray(c.sezioniDestinatarieNomi)
      ? c.sezioniDestinatarieNomi.map((n) => normalizzaNomeCarraraTesto(n))
      : c.sezioniDestinatarieNomi;

    return {
      ...c,
      sedeCorso: main.sedeNome || c.sedeCorso,
      indirizzoCompleto: main.indirizzo ?? c.indirizzoCompleto,
      coordinate: main.coord ?? c.coordinate,
      lezioni: lezioniAgg,
      iscritti: iscrittiAgg,
      sezioniDestinatarieNomi: sezioniDestNomiAgg
    };
  });
}
