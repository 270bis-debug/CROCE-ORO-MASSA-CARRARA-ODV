import { MacroCategoriaId, LISTA_MACRO_CATEGORIE } from '../constants/macroCategorie';
import { formatDateTimeItaly, formatISODateItaly } from './italianTime';
import { APP_VERSION } from '../version';

export const MACRO_BACKUP_SCHEMA = 'CROCE_ORO_MACRO_BACKUP_V1' as const;
export const FULL_BACKUP_SCHEMA = 'CROCE_ORO_FULL_BACKUP_V1' as const;

export interface MacroBackupPreview {
  fileName: string;
  schema: string;
  fromFullBackup: boolean;
  macroId: MacroCategoriaId;
  macroTitolo: string;
  exportedAt: string;
  appVersion: string;
  exportedBy: string;
  checksumOk: boolean;
  summaryRows: Array<{ label: string; count: number }>;
  totalRecords: number;
  rawData: Record<string, any>;
}

export function calcolaChecksumMacroBackup(payloadObj: any): string {
  const str = JSON.stringify(payloadObj);
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `CO-M-${(h >>> 0).toString(16).toUpperCase().padStart(8, '0')}-${str.length}`;
}

function calcolaChecksumLegacyFull(payloadObj: any): string {
  const str = JSON.stringify(payloadObj);
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `CO-${(h >>> 0).toString(16).toUpperCase().padStart(8, '0')}-${str.length}`;
}

export const MACRO_BACKUP_KEYS: Record<
  MacroCategoriaId,
  Array<{ key: string; label: string }>
> = {
  centrale: [
    { key: 'serviziArchivio', label: 'Archivio Servizi / Fogli di Viaggio' },
    { key: 'giornaleBordo', label: 'Giornale di Bordo / Brogliaccio' },
    { key: 'telefoniServizio', label: 'Telefoni di Servizio' },
    { key: 'rubricaNumeriUtili', label: 'Rubrica Numeri Utili' },
  ],
  volontari: [
    { key: 'volontari', label: 'Anagrafiche Volontari & Operatori' },
    { key: 'timbratureVolontari', label: 'Registro Timbrature' },
    { key: 'luoghiTimbratura', label: 'Luoghi di Timbratura GPS' },
    { key: 'catalogoMansioni', label: 'Catalogo Mansioni' },
    { key: 'categorieMansioni', label: 'Categorie Mansioni' },
  ],
  mezzi: [
    { key: 'mezziFlotta', label: 'Flotta Mezzi' },
    { key: 'manutenzioniMezzi', label: 'Manutenzioni & Tagliandi' },
    { key: 'magazzinoMezzi', label: 'Dotazione Mezzi' },
    { key: 'magazzinoParti', label: 'Magazzino Ricambi Mezzi' },
    { key: 'checklistsTemplates', label: 'Modelli Checklist Inizio Turno' },
    { key: 'checklistsCompilate', label: 'Checklist Compilate' },
    { key: 'tipologieMezzo', label: 'Tipologie Mezzo' },
    { key: 'rifornimentiMezzi', label: 'Rifornimenti Carburante' },
    { key: 'metodiPagamentoCarburante', label: 'Metodi Pagamento Carburante' },
    { key: 'segnalazioniGuastiMezzi', label: 'Segnalazioni Guasti & Sinistri' },
  ],
  contabilita: [
    { key: 'tessereAssociative', label: 'Tessere Associative' },
    { key: 'noteDiDebito', label: 'Note di Debito' },
    { key: 'costiServizio', label: 'Costi di Servizio & Preventivi' },
    { key: 'altreEntrateUscite', label: 'Altre Entrate / Uscite' },
    { key: 'costiGestione', label: 'Costi di Gestione' },
    { key: 'ricevuteContabilita', label: 'Ricevute Contabilità' },
  ],
  formazione: [
    { key: 'corsiFormazione', label: 'Corsi di Formazione, Iscritti & Presenze' },
  ],
  magazzino: [
    { key: 'magazzinoVestiario', label: 'Magazzino Vestiario & DPI' },
    { key: 'attrezzatureOperative', label: 'Attrezzature & Presidi Operativi' },
    { key: 'movimentiMagazzino', label: 'Registro Movimentazioni Magazzino' },
    { key: 'richiesteReintegroMagazzino', label: 'Richieste Reintegro Scorte' },
  ],
  sedi: [
    { key: 'sediAssociative', label: 'Sedi Associative & Territoriali' },
    { key: 'luoghiTimbratura', label: 'Luoghi di Timbratura GPS' },
  ],
  turni: [
    { key: 'turniSedi', label: 'Calendario Turni Sedi Operative' },
    { key: 'tipiTurno', label: 'Tipi di Turno' },
  ],
  bacheca: [
    { key: 'comunicazioniBacheca', label: 'Comunicazioni & Avvisi Bacheca' },
  ],
  contatti: [
    { key: 'contatti', label: 'Anagrafiche Fornitori, Officine, Clienti & Donatori' },
    { key: 'indirizziCollezionati', label: 'Indirizzi Collezionati (Mappa GPS)' },
  ],
};

export function getInfoMacroCategoria(macroId: MacroCategoriaId) {
  return (
    LISTA_MACRO_CATEGORIE.find((m) => m.id === macroId) || {
      id: macroId,
      numero: '',
      titolo: macroId,
      sottotitolo: '',
      descrizione: '',
      icona: '📁',
    }
  );
}

export function buildAndDownloadMacroBackup(
  macroId: MacroCategoriaId,
  dataPayload: Record<string, any>,
  exportedBy: string,
  customTitle?: string
): { fileName: string; totalRecords: number } {
  const info = getInfoMacroCategoria(macroId);
  const macroTitolo = customTitle || info.titolo;
  const keys = MACRO_BACKUP_KEYS[macroId] || [];

  const cleanData: Record<string, any> = {};
  let totalRecords = 0;
  for (const item of keys) {
    const val = dataPayload[item.key];
    if (Array.isArray(val)) {
      cleanData[item.key] = val;
      totalRecords += val.length;
    } else if (val !== undefined) {
      cleanData[item.key] = val;
    }
  }

  const checksum = calcolaChecksumMacroBackup(cleanData);
  const envelope = {
    schema: MACRO_BACKUP_SCHEMA,
    macroId,
    macroTitolo,
    appVersion: APP_VERSION,
    exportedAt: formatDateTimeItaly(),
    exportedAtIso: new Date().toISOString(),
    exportedBy: exportedBy || 'Operatore',
    checksum,
    data: cleanData,
  };

  const slug = macroId.replace(/[^a-z0-9_-]/gi, '');
  const fileName = `Backup_${slug}_CroceOro_${formatISODateItaly()}_v${APP_VERSION}.json`;
  const blob = new Blob([JSON.stringify(envelope, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1200);

  return { fileName, totalRecords };
}

export function analizzaFileMacroBackup(
  expectedMacroId: MacroCategoriaId,
  jsonText: string,
  fileName: string,
  customTitle?: string
): { ok: boolean; error?: string; preview?: MacroBackupPreview } {
  try {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Il file selezionato non ha un formato JSON valido.' };
    }

    const expectedInfo = getInfoMacroCategoria(expectedMacroId);
    const expectedTitolo = customTitle || expectedInfo.titolo;
    const isMacroFile = parsed.schema === MACRO_BACKUP_SCHEMA || Boolean(parsed.macroId);
    const isFullFile = parsed.schema === FULL_BACKUP_SCHEMA;

    // Blocco sicurezza: impedisce di importare il backup di una macro categoria diversa
    if (isMacroFile && parsed.macroId && parsed.macroId !== expectedMacroId) {
      const sourceInfo = getInfoMacroCategoria(parsed.macroId as MacroCategoriaId);
      return {
        ok: false,
        error: `Questo file appartiene alla macro categoria "${parsed.macroTitolo || sourceInfo.titolo}" e non può essere importato dentro "${expectedTitolo}". Apri la categoria corretta per ripristinarlo.`,
      };
    }

    const rawSource =
      parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
    const allowedDefs = MACRO_BACKUP_KEYS[expectedMacroId] || [];

    const extractedData: Record<string, any> = {};
    const summaryRows: Array<{ label: string; count: number }> = [];
    let totalRecords = 0;
    let foundAtLeastOneKey = false;

    for (const def of allowedDefs) {
      if (Object.prototype.hasOwnProperty.call(rawSource, def.key)) {
        const val = rawSource[def.key];
        if (Array.isArray(val)) {
          extractedData[def.key] = val;
          summaryRows.push({ label: def.label, count: val.length });
          totalRecords += val.length;
          foundAtLeastOneKey = true;
        }
      }
    }

    if (!foundAtLeastOneKey) {
      return {
        ok: false,
        error: `Nel file selezionato non sono stati trovati dati compatibili con "${expectedTitolo}".`,
      };
    }

    const checksumOk = isMacroFile
      ? Boolean(parsed.checksum && parsed.data && calcolaChecksumMacroBackup(parsed.data) === parsed.checksum)
      : isFullFile
      ? Boolean(parsed.checksum && parsed.data && calcolaChecksumLegacyFull(parsed.data) === parsed.checksum)
      : false;

    return {
      ok: true,
      preview: {
        fileName,
        schema: String(parsed.schema || 'LEGACY_JSON'),
        fromFullBackup: isFullFile,
        macroId: expectedMacroId,
        macroTitolo: expectedTitolo,
        exportedAt: String(parsed.exportedAt || 'Data non indicata'),
        appVersion: String(parsed.appVersion || 'Legacy'),
        exportedBy: String(parsed.exportedBy || 'Operatore'),
        checksumOk,
        summaryRows,
        totalRecords,
        rawData: extractedData,
      },
    };
  } catch {
    return { ok: false, error: 'Impossibile leggere il file: assicurati che sia un backup .JSON valido.' };
  }
}
