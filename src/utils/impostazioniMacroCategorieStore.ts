import {
  MacroCategoriaId,
  TUTTE_LE_MACRO_CATEGORIE,
  getAllowedSubtabsForDatabase,
} from '../constants/macroCategorie';
import {
  getRegolaNotificaScadenzeMezzi,
  salvaRegolaNotificaScadenzeMezzi,
  getEmailResponsabileMezzi,
  salvaEmailResponsabileMezzi,
} from './avvisiManutenzioneMezzi';
import {
  getScadenzeFiscaliOdv,
  getConfigScadenzeFiscaliOdv,
  salvaScadenzeFiscaliOdv,
  normalizzaGiorniPreavviso,
} from './scadenzeFiscaliOdv';

export type TipoVoceImpostazioneMacro = 'impostazione' | 'regola' | 'notifica';
export type CanaleNotificaMacro = 'in_app' | 'push' | 'email' | 'radio';

export interface VoceImpostazioneMacro {
  id: string;
  macroId: MacroCategoriaId;
  tipo: TipoVoceImpostazioneMacro;
  titolo: string;
  descrizione: string;
  valore?: string;
  attiva: boolean;
  canaliNotifica?: CanaleNotificaMacro[];
  destinatari?: string;
  chiaveSistema?: string;
  predefinita?: boolean;
  soloAdminOPresidente?: boolean;
  creataDa?: string;
  modificataDa?: string;
  updatedAt: number;
}

export interface ImpostazioniMacroCategorieStore {
  vociPerMacro: Record<MacroCategoriaId, VoceImpostazioneMacro[]>;
  delegatiPerMacro: Record<MacroCategoriaId, string[]>;
  vociSistemaEliminate?: string[];
  updatedAt: number;
}

export const IMPOSTAZIONI_MACRO_STORAGE_KEY = 'CROCE_ORO_IMPOSTAZIONI_MACRO_CATEGORIE_V1';
export const IMPOSTAZIONI_MACRO_UPDATED_AT_KEY = 'CROCE_ORO_IMPOSTAZIONI_MACRO_UPDATED_AT';
export const IMPOSTAZIONI_MACRO_EVENT = 'croceoro_impostazioni_macro_updated';

const BASE_SEED_TS = 1795950000000;

function buildDefaultVociMap(): Record<MacroCategoriaId, VoceImpostazioneMacro[]> {
  const regolaMezzi = getRegolaNotificaScadenzeMezzi();
  const emailMezzi = getEmailResponsabileMezzi();
  const configScadFiscali = getConfigScadenzeFiscaliOdv();
  const giorniPreavvisoFiscaleStr = configScadFiscali.giorniPreavvisoDefault.join(', ');

  return {
    centrale: [
      {
        id: 'sys-centrale-radio-live',
        macroId: 'centrale',
        tipo: 'impostazione',
        titolo: 'Radio Portatile VHF/UHF Diretta Live (HD-ADPCM 24kHz)',
        descrizione: 'Gestione canali radio live (Generale, Gruppi riservati ed Emergenza Prioritaria) con attivazione automatica dei 12 canali audio solo a radio accesa.',
        valore: 'Attiva su richiesta Centrale',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-centrale-gps-flotta',
        macroId: 'centrale',
        tipo: 'impostazione',
        titolo: 'Tracciamento GPS Flotta & Telefoni di Servizio',
        descrizione: 'Frequenza aggiornamento coordinate GPS dei mezzi operativi e dei Telefoni di Servizio su mappa Centrale.',
        valore: '6s in movimento / 75s a mezzo fermo',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-centrale-protezione-civile',
        macroId: 'centrale',
        tipo: 'impostazione',
        titolo: 'Dati Protezione Civile (Soup_RT & Allerta Meteo)',
        descrizione: 'Compilazione Numero di Segreteria Soup_RT ed Eventuale Allerta Meteo su schede Centrale e su Servizi Autonomi di Protezione Civile con esportazione PDF uniforme.',
        valore: 'Attivo su Centrale e Servizi Autonomi',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-centrale-regola-km-pdf',
        macroId: 'centrale',
        tipo: 'regola',
        titolo: 'Blocco Generazione PDF senza Chilometri Inizio/Fine',
        descrizione: 'Alla chiusura del servizio, se mancano i KM di partenza o rientro, la scheda resta in stato "In attesa KM" finché Centrale o volontario non completano il dato.',
        valore: 'Obbligatorio',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-centrale-regola-privacy-30m',
        macroId: 'centrale',
        tipo: 'regola',
        titolo: 'Countdown 30 Minuti & Oscuramento Privacy Post-Missione',
        descrizione: 'Al termine del servizio il terminale di bordo avvia il countdown di 30 minuti prima di oscurare automaticamente i dati sensibili della scheda.',
        valore: '30 minuti',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-centrale-notif-emergenza',
        macroId: 'centrale',
        tipo: 'notifica',
        titolo: 'Allerta Emergenza Radio & Priorità Assoluta',
        descrizione: 'Notifica prioritaria con interruzione audio e risveglio schermo spento su tutti i dispositivi in caso di emergenza radio.',
        valore: 'Priorità Massima',
        attiva: true,
        canaliNotifica: ['push', 'radio', 'in_app'],
        destinatari: 'Tutti i Volontari, Equipaggi e Centrale Operativa',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-centrale-notif-autonomo',
        macroId: 'centrale',
        tipo: 'notifica',
        titolo: 'Avvio Servizio Autonomo / Mezzo in Movimento',
        descrizione: 'Avvisa immediatamente la Centrale con sirena e messaggio radio quando un equipaggio avvia un servizio d\'istituto o di Protezione Civile autonomo.',
        valore: 'Immediata',
        attiva: true,
        canaliNotifica: ['radio', 'in_app', 'push'],
        destinatari: 'Operatori Centrale Operativa',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-centrale-notif-microchip',
        macroId: 'centrale',
        tipo: 'notifica',
        titolo: 'Rilevazione Microchip Animale & Chiamata ASL',
        descrizione: 'Segnala in Centrale il codice microchip rilevato a bordo mezzo per attivare la verifica anagrafe canina / veterinario ASL.',
        valore: 'Immediata',
        attiva: true,
        canaliNotifica: ['in_app', 'radio'],
        destinatari: 'Centrale Operativa',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-centrale-regola-vet-convenzione-privato',
        macroId: 'centrale',
        tipo: 'regola',
        titolo: 'Servizio Veterinario: Scelta Obbligatoria Convenzione o Privato',
        descrizione: 'Quando in Centrale Operativa viene selezionato Ambito "Servizio Veterinario" con Sottocategoria "Soccorso veterinario", "Trasporto animale" o "Recupero animale", è obbligatorio spuntare una delle due caselle esclusive: "Servizio in convenzione" oppure "Servizio da privato".',
        valore: 'Obbligatorio (1 su 2)',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-centrale-regola-animali-multipli',
        macroId: 'centrale',
        tipo: 'regola',
        titolo: 'Inserimento Opzionale Multipli Tipi di Animale & Dettagli',
        descrizione: 'In sede di inserimento servizio la Centrale Operativa può aggiungere opzionalmente più tipi di animale selezionandoli dal catalogo di sistema (personalizzabile in questa sezione Impostazioni) indicando per ciascuno Razza / Taglia / Condizioni eventuali.',
        valore: 'Multi-animale opzionale',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-centrale-notif-servizio-indirizzato',
        macroId: 'centrale',
        tipo: 'notifica',
        titolo: 'Notifica Servizio Programmato a Volontario Specifico + Promemoria 10 Minuti',
        descrizione: 'Quando la Centrale invia un servizio indirizzato a una o più persone specifiche (anche non di turno), invia subito una notifica in-app sincronizzata in cloud con tutti i dati della scheda e conferma "Letta". Invia una seconda notifica promemoria 10 minuti prima dell\'orario di inizio solo se il servizio non è ancora iniziato e mancano almeno 10 minuti all\'avvio. Il servizio compare subito evidenziato in viola nell\'Archivio Fogli di Viaggio fino all\'avvio da parte del volontario.',
        valore: 'Immediata + 10 min prima • Viola in Archivio',
        attiva: true,
        canaliNotifica: ['in_app', 'push'],
        destinatari: 'Volontario/i destinatario/i del servizio',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-centrale-regola-timbratura-servizio',
        macroId: 'centrale',
        tipo: 'regola',
        titolo: 'Autocompilazione "Cosa stai facendo?" alla Timbratura Ingresso',
        descrizione: 'Se il servizio ricade in un turno in cui il volontario è segnato e non ha ancora timbrato l\'ingresso, il campo "Cosa stai facendo?" si autocompila con il nome del turno; in caso contrario si autocompila con Ambito d\'Intervento seguito da Sottocategoria Veterinaria.',
        valore: 'Nome turno o Ambito + Sottocategoria',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-centrale-mappa-omino-ambulanza',
        macroId: 'centrale',
        tipo: 'impostazione',
        titolo: 'Mappa Real-Time: Sagoma Omino / Ambulanza (>10m) & Condivisione Posizione 1h',
        descrizione: 'I volontari loggati appaiono sulla mappa con la sagoma omino; all\'avvio del servizio la sagoma passa ad ambulanza. Al click su Arrivo su Obiettivo o Arrivo a Destinazione l\'ambulanza resta ancorata sul punto di arrivo e la sagoma omino compare se il volontario si allontana oltre 10 metri. "Condividi Posizione (1 ora)" permette di scegliere una persona (anche non di turno) o un mezzo.',
        valore: 'Soglia distacco >10m • Share 1h Persona/Mezzo',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-centrale-regola-donazioni-foglio-viaggio',
        macroId: 'centrale',
        tipo: 'impostazione',
        titolo: 'Sezione 6 "Donazioni & Offerte" in Modifica Scheda Foglio di Viaggio',
        descrizione: 'In Archivio Fogli di Viaggio, il pannello Modifica Scheda Foglio di Viaggio include una 6ª sezione dedicata alle donazioni effettuate, collegata ai metodi configurati in Database Contabilità → Coordinate Bancarie & Postali (C/C Bancario, C/C Postale e metodi personalizzati attivi), oltre a Contanti e POS.',
        valore: '6 sezioni • Sincronizzato con Coordinate Bancarie & Postali',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-centrale-regola-dichiara-accettato-archivio',
        macroId: 'centrale',
        tipo: 'regola',
        titolo: 'Dichiarazione Manuale Servizio Accettato da Archivio (Rimozione Evidenziazione Lilla)',
        descrizione: 'Chi ha accesso alla sottosezione Archivio Fogli di Viaggio può cliccare su "Dichiara Accettato" per confermare manualmente un servizio se il volontario ha dimenticato di premere la conferma o in caso di disallineamento app, rimuovendo immediatamente l\'evidenziazione di colore lilla.',
        valore: 'Abilitato a tutti gli utenti con accesso Archivio',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
    ],
    volontari: [
      {
        id: 'sys-volontari-sicurezza-pin',
        macroId: 'volontari',
        tipo: 'impostazione',
        titolo: 'Sicurezza Accesso PIN 4 Cifre & Passkey Biometrica',
        descrizione: 'Autenticazione volontari tramite PIN personale a 4 cifre con supporto Passkey (FaceID / Impronta) e procedura guidata di recupero PIN.',
        valore: 'PIN + Passkey',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-volontari-verifica-runts',
        macroId: 'volontari',
        tipo: 'impostazione',
        titolo: 'Verifica Conformità Anagrafiche RUNTS',
        descrizione: 'Controllo completezza dati obbligatori del Registro Volontari (CF, residenza, contatti, mansioni e stato approvazione).',
        valore: 'Attiva',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-volontari-regola-pin-firma',
        macroId: 'volontari',
        tipo: 'regola',
        titolo: 'Obbligo Cambio PIN 0000 & Firma Digitale al Primo Accesso',
        descrizione: 'Gli account con PIN provvisorio 0000 o privi di firma autografa digitale vengono guidati obbligatoriamente al completamento al login.',
        valore: 'Obbligatorio',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-volontari-regola-blocco-tentativi',
        macroId: 'volontari',
        tipo: 'regola',
        titolo: 'Blocco Sicurezza Tentativi PIN & Scadenza Sessione 18h',
        descrizione: 'Blocca temporaneamente l\'account dopo tentativi errati consecutivi e chiude automaticamente le sessioni inattive oltre 18 ore.',
        valore: 'Max 3 tentativi / 18 ore',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-volontari-regola-sync-luoghi-sedi',
        macroId: 'volontari',
        tipo: 'regola',
        titolo: 'Sincronizzazione Automatica Luoghi Timbratura GPS -> Macrocategoria Sedi',
        descrizione: 'Ogni modifica effettuata su un Luogo di Timbratura GPS relativo ad una sede di sezione (incluso spostamento PIN / coordinate GPS, nome, indirizzo, descrizione o stato) aggiorna automaticamente e istantaneamente anche i dati della corrispondente sede nella macrocategoria Sedi.',
        valore: 'Sincronizzazione bidirezionale attiva',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-volontari-notif-compleanni',
        macroId: 'volontari',
        tipo: 'notifica',
        titolo: 'Promemoria Compleanni Volontari',
        descrizione: 'Invia avviso automatico giornaliero per i compleanni dei soci e volontari attivi.',
        valore: 'Automatica giornaliera',
        attiva: true,
        canaliNotifica: ['in_app', 'email'],
        destinatari: 'Presidente, Direttivo e Amministratore',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-volontari-regola-auto-uscita-12h',
        macroId: 'volontari',
        tipo: 'regola',
        titolo: 'Chiusura Automatica Uscita dopo 12 Ore dalla Fine Turno (Non Idonea)',
        descrizione: 'Se il volontario o dipendente non effettua la timbratura in uscita entro 12 ore dal termine del turno, il sistema registra automaticamente la timbratura di uscita e considera la timbratura NON idonea al fine del conteggio delle ore regolarmente timbrate (resta comunque rettificabile manualmente dagli operatori abilitati a Timbrature).',
        valore: '12 ore dalla fine turno • Esclusa da conteggio ore',
        attiva: true,
        chiaveSistema: 'volontari_auto_uscita_12h',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-volontari-notif-promemoria-timbratura-20m',
        macroId: 'volontari',
        tipo: 'notifica',
        titolo: 'Promemoria Timbratura Entrata & Uscita Mancante (+20 Minuti)',
        descrizione: 'Ricorda automaticamente al volontario o dipendente di effettuare la timbratura in entrata se non risulta registrata dopo 20 minuti dall\'inizio del turno, e invia la stessa notifica promemoria per la timbratura in uscita se non risulta timbrata dopo 20 minuti dalla fine del turno.',
        valore: '+20 min inizio turno (Entrata) • +20 min fine turno (Uscita)',
        attiva: true,
        chiaveSistema: 'volontari_promemoria_timbratura_20m',
        canaliNotifica: ['push', 'in_app'],
        destinatari: 'Volontari e Personale Dipendente in turno',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-volontari-notif-sollecito-firma',
        macroId: 'volontari',
        tipo: 'notifica',
        titolo: 'Sollecito Firma Digitale, PIN 0000 & Nuove Domande',
        descrizione: 'Notifica i volontari sprovvisti di firma/PIN definitivo e segnala nuove domande di ammissione o reset PIN completati.',
        valore: 'Su evento / Sollecito manuale',
        attiva: true,
        canaliNotifica: ['in_app', 'email'],
        destinatari: 'Volontari interessati, Admin e Presidente',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-volontari-regola-vestiario-aggiuntivo-email',
        macroId: 'volontari',
        tipo: 'regola',
        titolo: 'Inserimento Illimitato Ulteriori Capi Vestiario & DPI con Email e Allegato PDF alla Presidenza',
        descrizione: 'Chi ha accesso alla sezione Vestiario & DPI della macro categoria Gestione Volontari può inserire ulteriori capi di vestiario e DPI consegnati a volontari e/o dipendenti infinite volte andando a scegliere tra le voci Vestiario & DPI già presenti a sistema. Ad ogni inserimento eseguito il sistema invia automaticamente una email di notifica a presidenza@croceoro.org con l\'azione eseguita ed in allegato la Scheda Vestiario & DPI aggiornata in formato PDF.',
        valore: 'Inserimenti illimitati • Email + Allegato PDF -> presidenza@croceoro.org',
        attiva: true,
        chiaveSistema: 'volontari_vestiario_aggiuntivo_email',
        canaliNotifica: ['email', 'in_app'],
        destinatari: 'presidenza@croceoro.org',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-volontari-regola-forzatura-vestiario-email',
        macroId: 'volontari',
        tipo: 'regola',
        titolo: 'Forzatura Importi / Esenzioni Cauzione Vestiario & DPI con Allegato PDF ai Destinatari Configurati',
        descrizione:
          'Ogni volta che viene effettuata una forzatura o esenzione manuale sugli importi di cauzione o rimborso del vestiario & DPI (in assegnazione o riconsegna), il sistema allega un verbale PDF con il dettaglio di cosa è stato forzato, su quale volontario/dipendente e chi ha eseguito la forzatura, inviando l\'email esclusivamente agli indirizzi email configurati in questa regola.',
        valore: 'Verbale PDF Forzatura allegato • Invio solo ai destinatari della regola',
        attiva: true,
        chiaveSistema: 'volontari_forzatura_vestiario_email',
        canaliNotifica: ['email', 'in_app'],
        destinatari: 'presidenza@croceoro.org, tesoreria@croceoro.org',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
    ],
    mezzi: [
      {
        id: 'sys-mezzi-scadenze-regola',
        macroId: 'mezzi',
        tipo: 'impostazione',
        titolo: 'Soglie Preavviso Scadenzario & Notifica Email Mezzi',
        descrizione: regolaMezzi.regolaTestuale,
        valore: `Scadenzario: ${regolaMezzi.giorniPreavvisoScadenzario} gg | Email: ${regolaMezzi.giorniSogliaNotificaEmail} gg`,
        attiva: regolaMezzi.invioAutomaticoAttivo,
        chiaveSistema: 'mezzi_scadenze_regola',
        predefinita: true,
        updatedAt: regolaMezzi.updatedAt || BASE_SEED_TS,
      },
      {
        id: 'sys-mezzi-email-responsabile',
        macroId: 'mezzi',
        tipo: 'impostazione',
        titolo: 'Email Responsabile Parco Mezzi & Presidenza',
        descrizione: 'Indirizzi email ufficiali destinatari di tutti gli avvisi su scadenze, guasti, sinistri e manutenzioni flotta.',
        valore: emailMezzi,
        attiva: true,
        chiaveSistema: 'mezzi_email_responsabile',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-mezzi-regola-fuori-servizio',
        macroId: 'mezzi',
        tipo: 'regola',
        titolo: 'Blocco Operativo Mezzi "Fuori Servizio"',
        descrizione: 'I mezzi contrassegnati come Fuori Servizio vengono evidenziati nel calendario turni e segnalati in Centrale Operativa per impedire assegnazioni improprie.',
        valore: 'Attiva',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-mezzi-regola-checklist-rifornimenti',
        macroId: 'mezzi',
        tipo: 'regola',
        titolo: 'Checklist Inizio Turno & Rifornimenti in Contabilità',
        descrizione: 'Registra la checklist di controllo mezzo ad inizio turno e sincronizza automaticamente i pagamenti carburante nella macro categoria Contabilità.',
        valore: 'Sincronizzazione automatica',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-mezzi-regola-modifica-rimozione-fatture-tagliandi',
        macroId: 'mezzi',
        tipo: 'regola',
        titolo: 'Inserimento, Modifica & Cancellazione Manutenzione Mezzi & Tagliandi',
        descrizione: 'Chi ha accesso alla sottosezione Manutenzione Mezzi & Tagliandi può inserire, modificare e cancellare direttamente gli interventi di manutenzione, tagliandi e relative fatture. Le operazioni eseguite da profili non amministrativi notificano automaticamente l\'Amministratore per tracciabilità.',
        valore: 'CRUD diretto abilitato per utenti con accesso alla sottosezione',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-mezzi-categorie-dotazione-bordo',
        macroId: 'mezzi',
        tipo: 'impostazione',
        titolo: 'Liste Categorie Dotazione Bordo Personalizzabili',
        descrizione: 'Chi ha accesso alla sottosezione Dotazione Mezzi (e alle Impostazioni di Mezzi & Flotta) può creare, rinominare o eliminare le Liste Categorie Dotazione (comprese le 5 categorie predefinite). Tutte le categorie compaiono automaticamente nel menù Categoria Dotazione in Nuova Dotazione Bordo.',
        valore: 'Gestione libera categorie • Sync cloud real-time',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-mezzi-regola-crud-guasti-manutenzione',
        macroId: 'mezzi',
        tipo: 'regola',
        titolo: 'Gestione Completa (Inserisci / Modifica / Cancella) in Guasti & Sinistri e Dotazione Mezzi',
        descrizione: 'Tutti gli utenti con accesso alle sottosezioni Guasti & Sinistri, Manutenzione Mezzi & Tagliandi e Dotazione Mezzi possono inserire, modificare ed eliminare definitivamente le registrazioni con sincronizzazione cloud autorevole delle cancellazioni.',
        valore: 'Abilitato a tutti gli utenti con accesso alla sottosezione',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-mezzi-notif-scadenze',
        macroId: 'mezzi',
        tipo: 'notifica',
        titolo: 'Avvisi Scadenze Assicurazioni, Revisioni, Tagliandi & Bombole',
        descrizione: 'Invia avvisi automatici per polizze, revisioni ministeriali, tagliandi, bolli, estintori e bombole ossigeno entro la soglia configurata.',
        valore: `Entro ${regolaMezzi.giorniSogliaNotificaEmail} giorni`,
        attiva: regolaMezzi.invioAutomaticoAttivo,
        canaliNotifica: ['email', 'in_app'],
        destinatari: emailMezzi,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-mezzi-notif-guasti',
        macroId: 'mezzi',
        tipo: 'notifica',
        titolo: 'Segnalazione Guasti, Anomalie & Sinistri da Bordo Mezzo',
        descrizione: 'Avvisa immediatamente Responsabile Mezzi, Centrale e Presidenza quando un equipaggio apre una segnalazione guasto o sinistro.',
        valore: 'Immediata',
        attiva: true,
        canaliNotifica: ['push', 'in_app', 'email'],
        destinatari: 'Responsabile Mezzi, Centrale e Presidenza',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
    ],
    contabilita: [
      {
        id: 'sys-contabilita-preavviso-fiscale',
        macroId: 'contabilita',
        tipo: 'impostazione',
        titolo: 'Giorni di Preavviso Scadenze Fiscali ODV',
        descrizione: 'Soglie di anticipo (in giorni separati da virgola) per l\'invio automatico degli avvisi sulle scadenze fiscali ODV, RUNTS e 5x1000.',
        valore: giorniPreavvisoFiscaleStr,
        attiva: true,
        chiaveSistema: 'contabilita_preavviso_fiscale',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-coordinate-metodi',
        macroId: 'contabilita',
        tipo: 'impostazione',
        titolo: 'Coordinate Bancarie, Metodi Pagamento & Categorie Costi',
        descrizione: 'Gestione conti correnti bancari/postali associativi, metodi di incasso/pagamento e listino costi di servizio e preventivi.',
        valore: 'Sincronizzato in Cloud',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-regola-donazione-pdf',
        macroId: 'contabilita',
        tipo: 'regola',
        titolo: 'Donazioni da Servizio: Invio Automatico Foglio di Viaggio PDF a Tesoreria',
        descrizione: 'Quando un servizio chiuso registra una donazione economica (Contanti o POS), il Foglio di Viaggio PDF ufficiale completo di attestazione donazione viene trasmesso automaticamente via email a tesoreria@croceoro.org.',
        valore: 'tesoreria@croceoro.org',
        attiva: true,
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-regola-donazioni-limiti-tracciabilita',
        macroId: 'contabilita',
        tipo: 'regola',
        titolo: 'Donazioni Manuali: Limiti Importo (€ 0,01 - € 10.000) & Tracciabilità Fiscale',
        descrizione: 'Le donazioni registrate manualmente in contabilità richiedono un importo valido superiore a € 0 e non superiore a € 10.000, con distinzione del metodo (Contanti vs tracciabile POS/Bonifico/Poste) e collegamento opzionale al servizio operativo.',
        valore: '€ 0,01 – € 10.000,00',
        attiva: true,
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-regola-nd-email-pec-obbligo',
        macroId: 'contabilita',
        tipo: 'regola',
        titolo: 'Note di Debito & Ricevute: Obbligo Email / PEC o Dichiarazione "Non in Possesso"',
        descrizione: 'All\'emissione di ogni Nota di Debito o Ricevuta Contabile è obbligatorio inserire Email ordinaria e PEC del destinatario, oppure spuntare esplicitamente la dichiarazione "Non in possesso", che viene riportata sul documento PDF.',
        valore: 'Email + PEC obbligatori salvo dichiarazione',
        attiva: true,
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-regola-nd-numerazione-esente-iva',
        macroId: 'contabilita',
        tipo: 'regola',
        titolo: 'Note di Debito: Numerazione Progressiva, Regime Fuori Campo IVA & Firma Tesoriere',
        descrizione: 'Le Note di Debito seguono numerazione progressiva annuale (ND-ANNO/NNN), recano dicitura di operazione fuori campo IVA OdV RUNTS (artt. 2 e 4 D.P.R. 633/1972; bollo art. 82 c. 5 D.Lgs. 117/2017) e firma ufficiale automatica del solo Tesoriere.',
        valore: 'ND-ANNO/NNN • Fuori Campo IVA • Firma Tesoriere',
        attiva: true,
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-regola-nd-servizio-atto-esecutivo',
        macroId: 'contabilita',
        tipo: 'regola',
        titolo: 'Note di Debito: Collegamento Servizio (KM/Ore), Tariffario & Proprietario Immobile',
        descrizione: 'Supporta il collegamento diretto a un servizio chiuso con calcolo automatico KM/Ore, voci tariffarie/editabili, scontistiche percentuali o fisse e sezione Proprietario Immobile per servizi di Assistenza Atto Esecutivo.',
        valore: 'Collegamento automatico scheda servizio',
        attiva: true,
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-regola-metodi-nota-debito',
        macroId: 'contabilita',
        tipo: 'regola',
        titolo: 'Note di Debito: Metodi di Pagamento Selezionati (Minimo 1 Obbligatorio)',
        descrizione: 'All\'emissione di ogni Nota di Debito è obbligatorio selezionare almeno 1 metodo di pagamento (uno o più) che indichi dove ricevere il saldo. Sul documento PDF e nell\'anteprima compaiono esclusivamente il/i metodo/i selezionato/i dall\'emittente.',
        valore: 'Minimo 1 metodo obbligatorio • Stampa selettiva',
        attiva: true,
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-regola-nd-scadenza-pagamento',
        macroId: 'contabilita',
        tipo: 'regola',
        titolo: 'Note di Debito: Termini di Scadenza Pagamento (Default 7gg o 15 / 30 / 60 / 90gg)',
        descrizione: 'Ogni volta che viene emessa una Nota di Debito, l\'account emittente ha come scadenza predefinita 7 giorni dalla data di emissione, ma può cambiare il termine scegliendo tra 15, 30, 60 o 90 giorni (oppure impostando una data manuale).',
        valore: 'Default 7gg • Opzioni: 7 / 15 / 30 / 60 / 90 giorni',
        attiva: true,
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-regola-cancellazione-nd',
        macroId: 'contabilita',
        tipo: 'regola',
        titolo: 'Tracciamento Obbligatorio Rimozione Note di Debito',
        descrizione: 'La cancellazione di una o più Note di Debito richiede obbligatoriamente una motivazione scritta registrata nei log di audit e trasmette notifica certificata a Presidenza e Tesoreria.',
        valore: 'Motivazione obbligatoria',
        attiva: true,
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-regola-ricevute-numerazione-firma',
        macroId: 'contabilita',
        tipo: 'regola',
        titolo: 'Ricevute Contabili & Tesseramento: Numerazione Progressiva, Firma Tesoriere & Esenzione Bollo',
        descrizione: 'Le Ricevute Contabili (RIC-ANNO/NNN) e di Tesseramento Soci applicano numerazione progressiva annuale, esenzione imposta di bollo OdV, firma automatica del Tesoriere e stampa del solo metodo di pagamento selezionato.',
        valore: 'RIC-ANNO/NNN • Firma Tesoriere • Esente Bollo OdV',
        attiva: true,
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-regola-workflow-anteprima-pdf',
        macroId: 'contabilita',
        tipo: 'regola',
        titolo: 'Workflow Obbligatorio Anteprima PDF prima del Salvataggio/Invio (Note, Ricevute & Tessere)',
        descrizione: 'Prima dell\'archiviazione definitiva e della trasmissione via email, Note di Debito, Ricevute Contabili e Ricevute Tesseramento passano attraverso la verifica in anteprima PDF con possibilità di tornare alla modifica.',
        valore: 'Anteprima obbligatoria prima di Salva/Invia',
        attiva: true,
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-regola-modifica-rimozione-doc',
        macroId: 'contabilita',
        tipo: 'regola',
        titolo: 'Modifica / Rimozione Ricevute & Note di Debito (Richiesta ad Admin o Tesoriere)',
        descrizione: 'Chi ha accesso alla macro categoria Contabilità può richiedere all\'Amministratore o al Tesoriere la modifica o rimozione di una o più Ricevute o Note di Debito, lasciando ad Admin/Tesoriere la decisione se attuare o rifiutare la richiesta. Amministratore e Tesoriere possono operare autonomamente.',
        valore: 'Autonomo: Admin & Tesoriere | Altri: Richiesta approvazione',
        attiva: true,
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-regola-email-multi-destinatari',
        macroId: 'contabilita',
        tipo: 'regola',
        titolo: 'Invio Email Ricevute & Note di Debito: Destinatari Multipli in A:, CC e CCN Fissi',
        descrizione: 'Durante l\'invio email di qualsiasi Ricevuta o Nota di Debito è possibile inserire facoltativamente più destinatari nel campo A: e ulteriori indirizzi in copia nascosta (CCN:), mantenendo sempre in automatico tesoreria@croceoro.org in CC e noemiricci@virgilio.it in CCN.',
        valore: 'A: multipli + CC fisso tesoreria@croceoro.org + CCN fisso noemiricci@virgilio.it',
        attiva: true,
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-regola-reinvio-email-doc',
        macroId: 'contabilita',
        tipo: 'regola',
        titolo: 'Reinvio Email Singola Nota di Debito / Ricevuta (Email + PEC o Nuovo Indirizzo) & CC/CCN Fissi',
        descrizione: 'Su ogni singola Nota di Debito e Ricevuta è presente il pulsante dedicato Reinvia Email che permette di scegliere tra: (1) reinvio contestuale agli indirizzi Email e PEC già inseriti sul documento, oppure (2) invio verso un nuovo indirizzo email diverso. In entrambe le modalità vengono sempre inseriti automaticamente tesoreria@croceoro.org in CC e noemiricci@virgilio.it in CCN.',
        valore: 'Email + PEC salvate oppure Nuovo Indirizzo | CC fisso: tesoreria@croceoro.org | CCN fisso: noemiricci@virgilio.it',
        attiva: true,
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-regola-mittente-smtp-contabilita',
        macroId: 'contabilita',
        tipo: 'impostazione',
        titolo: 'Mittente Ufficiale Email Contabilità & Server SMTP',
        descrizione: 'Tutte le email di Note di Debito, Ricevute e Reinvii partono dall\'indirizzo ufficiale sistemiautomatizzati@croceoro.org tramite server SMTP mail.tophost.it (porta 587 STARTTLS o 465 SSL). La password SMTP (SMTP_PASS) è custodita esclusivamente nelle variabili d\'ambiente del server.',
        valore: 'sistemiautomatizzati@croceoro.org (mail.tophost.it)',
        attiva: true,
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-notif-scadenze-odv',
        macroId: 'contabilita',
        tipo: 'notifica',
        titolo: 'Notifiche Scadenze Fiscali ODV / RUNTS / Bilancio',
        descrizione: 'Avvisa automaticamente Presidente, Tesoriere e Segretario al raggiungimento di ciascuna soglia di preavviso fiscale configurata.',
        valore: `Soglie: ${giorniPreavvisoFiscaleStr} gg`,
        attiva: true,
        canaliNotifica: ['email', 'in_app'],
        destinatari: 'Presidente, Tesoriere e Segretario',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-notif-eliminazione-nd',
        macroId: 'contabilita',
        tipo: 'notifica',
        titolo: 'Email Certificata Rimozione Nota di Debito',
        descrizione: 'Invia immediatamente notifica email con motivazione e dettagli completi a presidenza@croceoro.org e tesoreria@croceoro.org, oltre a notifica di sistema.',
        valore: 'Automatica',
        attiva: true,
        canaliNotifica: ['email', 'in_app', 'radio'],
        destinatari: 'presidenza@croceoro.org, tesoreria@croceoro.org',
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-notif-invio-doc-cc-tesoriere',
        macroId: 'contabilita',
        tipo: 'notifica',
        titolo: 'Invio & Reinvio Email Ricevute & Note di Debito (CC tesoreria@croceoro.org + CCN noemiricci@virgilio.it)',
        descrizione: 'Ogni invio o reinvio email di una Nota di Debito o di qualsiasi Ricevuta allega il PDF firmato, parte da sistemiautomatizzati@croceoro.org e inserisce sempre automaticamente in copia conoscenza (CC) tesoreria@croceoro.org e in copia nascosta (CCN) noemiricci@virgilio.it.',
        valore: 'CC fisso tesoreria@croceoro.org + CCN fisso noemiricci@virgilio.it + Allegato PDF',
        attiva: true,
        canaliNotifica: ['email', 'in_app'],
        destinatari: 'Destinatario/i (Email/PEC o nuovo indirizzo), tesoreria@croceoro.org (CC fisso), noemiricci@virgilio.it (CCN fisso)',
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-notif-stampa-ricevuta-tesseramento',
        macroId: 'contabilita',
        tipo: 'notifica',
        titolo: 'Email Automatica su Stampa Ricevuta Tesseramento (CC tesoreria@croceoro.org + CCN noemiricci@virgilio.it)',
        descrizione: 'Alla stampa di ogni Ricevuta ufficiale di Quota Associativa recante la firma automatica del Tesoriere, il sistema trasmette automaticamente una copia email al Tesoriere inserendo sempre tesoreria@croceoro.org (e presidenza@croceoro.org) in CC e noemiricci@virgilio.it in CCN.',
        valore: 'Automatica su stampa | CC: tesoreria@croceoro.org, presidenza@croceoro.org | CCN: noemiricci@virgilio.it',
        attiva: true,
        canaliNotifica: ['email', 'in_app'],
        destinatari: 'Tesoriere (A:), tesoreria@croceoro.org e presidenza@croceoro.org (CC), noemiricci@virgilio.it (CCN fisso)',
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-notif-donazione-servizio',
        macroId: 'contabilita',
        tipo: 'notifica',
        titolo: 'Notifica Email & Radio Donazione Economica su Servizio Chiuso',
        descrizione: 'Invia automaticamente il Foglio di Viaggio PDF con l\'importo e il metodo della donazione (Contanti o POS) a tesoreria@croceoro.org e pubblica un avviso di sistema in Centrale.',
        valore: 'Immediata alla chiusura servizio con donazione',
        attiva: true,
        canaliNotifica: ['email', 'in_app', 'radio'],
        destinatari: 'tesoreria@croceoro.org e Centrale Operativa',
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-notif-emissione-incasso-admin',
        macroId: 'contabilita',
        tipo: 'notifica',
        titolo: 'Notifica Admin su Emissione/Incasso Note di Debito, Ricevute & Donazioni da Operatori',
        descrizione: 'Quando un operatore non amministratore emette una Nota di Debito o una Ricevuta, registra un incasso (Saldata) o inserisce una Donazione, viene trasmessa una notifica di audit all\'Amministratore e nel log di sistema.',
        valore: 'Automatica su evento',
        attiva: true,
        canaliNotifica: ['in_app', 'radio'],
        destinatari: 'Amministratore & Tesoreria',
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contabilita-notif-richieste-modifica-doc',
        macroId: 'contabilita',
        tipo: 'notifica',
        titolo: 'Notifica Richieste Modifica / Rimozione Ricevute & Note di Debito',
        descrizione: 'Avvisa immediatamente Amministratore e Tesoriere quando un operatore di Contabilità richiede la modifica o rimozione di una o più Ricevute o Note di Debito, e registra l\'esito di approvazione o rifiuto.',
        valore: 'Immediata su richiesta ed esito',
        attiva: true,
        canaliNotifica: ['in_app', 'radio'],
        destinatari: 'Amministratore, Tesoriere e Operatore richiedente',
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
    ],
    formazione: [
      {
        id: 'sys-formazione-timbratura-gps',
        macroId: 'formazione',
        tipo: 'impostazione',
        titolo: 'Check-in Presenze Corsi con Verifica GPS in Aula',
        descrizione: 'Consente ai volontari e agli ospiti esterni di registrare la presenza in aula tramite link/QR dedicato con verifica coordinate della sede formativa.',
        valore: 'Attiva su Aule configurate',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-formazione-modelli-pdf',
        macroId: 'formazione',
        tipo: 'impostazione',
        titolo: 'Modelli PDF Prestampati & Registro Matricole Attestati',
        descrizione: 'Gestione template personalizzati per categoria corso e numerazione progressiva ufficiale degli attestati emessi.',
        valore: 'Numerazione automatica',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-formazione-regola-frequenza',
        macroId: 'formazione',
        tipo: 'regola',
        titolo: 'Soglia Minima Frequenza per Rilascio Attestato',
        descrizione: 'Il calcolo automatico della percentuale di frequenza determina l\'idoneità al rilascio dell\'attestato finale del corso.',
        valore: 'Verifica automatica ore/presenze',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-formazione-notif-nuovo-corso',
        macroId: 'formazione',
        tipo: 'notifica',
        titolo: 'Pubblicazione Nuovo Corso Formativo & Scadenza Brevetti',
        descrizione: 'Notifica i volontari all\'apertura di un nuovo corso in Bacheca e segnala i brevetti/attestati prossimi alla scadenza.',
        valore: 'Push + In-App + Email',
        attiva: true,
        canaliNotifica: ['push', 'in_app', 'email'],
        destinatari: 'Volontari Sezione Target & Responsabile Formazione',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
    ],
    magazzino: [
      {
        id: 'sys-magazzino-scorte-minime',
        macroId: 'magazzino',
        tipo: 'impostazione',
        titolo: 'Controllo Giacenze Vestiario, DPI & Attrezzature H24',
        descrizione: 'Monitoraggio giacenze per taglia/articolo, matricole radio portatili, lettori microchip e dotazioni operative.',
        valore: 'Tracciamento in tempo reale',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-magazzino-regola-verbale-divisa',
        macroId: 'magazzino',
        tipo: 'regola',
        titolo: 'Scheda Consegna & Verbale Restituzione Divisa PDF',
        descrizione: 'Ogni assegnazione o restituzione di capi DPI/divisa genera il registro movimentazione con relativa scheda PDF firmata.',
        valore: 'Obbligatoria su consegna/reso',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-magazzino-notif-reintegro',
        macroId: 'magazzino',
        tipo: 'notifica',
        titolo: 'Avvisi Sotto-Scorta & Richieste Reintegro Magazzino',
        descrizione: 'Segnala gli articoli sotto soglia minima e le richieste DPI/vestiario inserite dagli operatori.',
        valore: 'Su soglia minima',
        attiva: true,
        canaliNotifica: ['in_app', 'email'],
        destinatari: 'Responsabile Magazzino & Amministrazione',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-magazzino-notif-modifica-movimentazioni',
        macroId: 'magazzino',
        tipo: 'notifica',
        titolo: 'Modifica Registro Movimentazioni: Notifica Email & Push In-App al Presidente',
        descrizione:
          'Chi ha accesso alla sottosezione Registro Movimentazioni della macrocategoria Vestiario & DPI può modificare le movimentazioni registrate; ogni modifica effettuata viene notificata automaticamente via Email e tramite notifica Push / In-App (con avviso non letto) al Presidente con il dettaglio completo di autore, data/ora e variazioni apportate.',
        valore: 'Modifica abilitata • Notifica Email + Push In-App al Presidente',
        attiva: true,
        chiaveSistema: 'magazzino_notif_modifica_movimentazioni',
        canaliNotifica: ['email', 'push', 'in_app'],
        destinatari: 'Presidente (Email + Push In-App)',
        predefinita: true,
        soloAdminOPresidente: true,
        updatedAt: BASE_SEED_TS,
      },
    ],
    sedi: [
      {
        id: 'sys-sedi-display-raspberry',
        macroId: 'sedi',
        tipo: 'impostazione',
        titolo: 'Display Raspberry di Sezione & Configurazione Wi-Fi',
        descrizione: 'Gestione link dedicati per monitor di sede senza login, parametri bacheca live, timbrature NFC e rete Wi-Fi locale.',
        valore: 'Sync Pubblico Zero-PII',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-sedi-carta-intestata',
        macroId: 'sedi',
        tipo: 'impostazione',
        titolo: 'Carta Intestata Ufficiale & Intestazioni PDF ODV',
        descrizione: 'Dati istituzionali (denominazione, sede legale, CF/RUNTS, PEC, loghi) applicati automaticamente a tutti i documenti PDF generati dall\'app.',
        valore: 'Applicata a tutti i PDF',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-sedi-regola-referenti-gps',
        macroId: 'sedi',
        tipo: 'regola',
        titolo: 'Geolocalizzazione Sedi, Raggio Pin in Metri & Autoparco Locale',
        descrizione: 'Chi ha accesso alla macrocategoria Sedi Associative può aprire la scheda di ogni sezione o sede per impostare singolarmente coordinate GPS e grandezza del pin geografico in metri (da 5 m a 5000 m), oltre a referenti H24 e mezzi stazionati.',
        valore: 'Personalizzabile per singola sede (m)',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-sedi-regola-sync-luoghi-gps',
        macroId: 'sedi',
        tipo: 'regola',
        titolo: 'Sincronizzazione Bidirezionale PIN & Raggio (m) tra Sedi e Luoghi di Timbratura GPS',
        descrizione: 'Qualsiasi modifica alle coordinate o alla grandezza del pin geografico in metri effettuata nella scheda di una sede/sezione si aggiorna automaticamente nei Luoghi di Timbratura GPS (e viceversa).',
        valore: 'Sincronizzazione bidirezionale attiva',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-sedi-notif-aggiornamenti',
        macroId: 'sedi',
        tipo: 'notifica',
        titolo: 'Notifica Modifiche Configurazione Sede & Display',
        descrizione: 'Registra e notifica gli aggiornamenti della carta intestata, delle sedi operative o dei parametri Raspberry.',
        valore: 'Su modifica',
        attiva: true,
        canaliNotifica: ['in_app'],
        destinatari: 'Amministratore, Presidente e Segretario',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
    ],
    turni: [
      {
        id: 'sys-turni-monitor-pubblico',
        macroId: 'turni',
        tipo: 'impostazione',
        titolo: 'Modalità Monitor Turni Pubblico (TV / Postazione Sede)',
        descrizione: 'Visualizzazione live dei turni settimanali senza login tramite link dedicato /?view=monitor-turni con aggiornamento in tempo reale.',
        valore: 'Live Firestore + sicurezza 5 min',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-turni-tipi-fasce',
        macroId: 'turni',
        tipo: 'impostazione',
        titolo: 'Tipologie Turni, Fasce Orarie & Affinità Equipaggi',
        descrizione: 'Configurazione fasce orarie H24 (Mattina, Pomeriggio, Notturna, Reperibilità) e verifica compatibilità/affinità tra volontari.',
        valore: 'H24 per sede',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-turni-regola-mansioni',
        macroId: 'turni',
        tipo: 'regola',
        titolo: 'Idoneità Mansioni Minime & Copertura Equipaggio 100%',
        descrizione: 'Verifica che ogni volontario candidato possieda la mansione abilitata (Autista, Caposervizio, Soccorritore, Operatore Centrale) per il ruolo scelto.',
        valore: 'Controllo mansioni attivo',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-turni-notif-scoperti',
        macroId: 'turni',
        tipo: 'notifica',
        titolo: 'Allerta Turni Scoperti entro 24h / 48h & Promemoria Domani (09:00)',
        descrizione: 'Invia avvisi automatici ai volontari idonei quando un turno resta scoperto nelle 24/48 ore precedenti e ricorda i turni del giorno successivo.',
        valore: 'Finestre 48h / 24h + ore 09:00',
        attiva: true,
        canaliNotifica: ['push', 'in_app', 'email'],
        destinatari: 'Volontari idonei per ruolo scoperto & Turnisti del giorno seguente',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
    ],
    bacheca: [
      {
        id: 'sys-bacheca-sezioni-target',
        macroId: 'bacheca',
        tipo: 'impostazione',
        titolo: 'Pubblicazione Mirata per Sezione Territoriale & Media',
        descrizione: 'Consente di pubblicare avvisi e circolari per tutte le sezioni o per una singola sezione con allegati immagine/PDF e note di rilascio automatiche.',
        valore: 'Filtro per Sezione + Allegati',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-bacheca-regola-presa-visione',
        macroId: 'bacheca',
        tipo: 'regola',
        titolo: 'Registro Prese Visione & Commenti Volontari',
        descrizione: 'Traccia data/ora di presa visione per ogni volontario sugli avvisi ufficiali e consente commenti moderati sincronizzati anche da account PIN-only.',
        valore: 'Tracciamento attivo',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-bacheca-notif-nuovo-post',
        macroId: 'bacheca',
        tipo: 'notifica',
        titolo: 'Notifica Push & In-App Nuove Comunicazioni / Commenti',
        descrizione: 'Invia immediatamente notifica Web Push e avviso in-app ai volontari della sezione destinataria alla pubblicazione di nuovi post o commenti.',
        valore: 'Immediata',
        attiva: true,
        canaliNotifica: ['push', 'in_app'],
        destinatari: 'Volontari della Sezione Target & Display Raspberry',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-bacheca-link-sezioni-schermo-diviso',
        macroId: 'bacheca',
        tipo: 'impostazione',
        titolo: 'Link Bacheche di Sezione (Schermo Diviso 50/50 • Rotazione 20s)',
        descrizione: 'Nella sottosezione "3. Link Bacheche di Sezione" è disponibile un link dedicato per ogni sezione associativa: la parte superiore mostra le notizie per tutte le sezioni, la parte inferiore quelle dedicate alla singola sezione. Ognuna delle due metà mostra le ultime 5 notizie non archiviate, una notizia alla volta con aggiornamento automatico ogni 20 secondi e scorrimento verticale automatico solo se il testo eccede lo schermo.',
        valore: 'Ultime 5 non archiviate per fascia • 1 alla volta ogni 20s • Auto-scroll se necessario',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-bacheca-regola-tag-account',
        macroId: 'bacheca',
        tipo: 'regola',
        chiaveSistema: 'bacheca_tag_account',
        titolo: 'Tag @account Multipli nei Commenti Bacheca',
        descrizione: 'Scrivendo il carattere "@" in un commento o in una risposta appare automaticamente la lista di tutti gli account in archivio. Dopo ogni selezione è possibile scrivere nuovamente "@" per taggare più account nello stesso commento.',
        valore: 'Autocompletamento @ attivo • Tag multipli illimitati',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-bacheca-regola-tag-tutti',
        macroId: 'bacheca',
        tipo: 'regola',
        chiaveSistema: 'bacheca_tag_tutti',
        titolo: 'Tag @tutti nei Commenti Bacheca',
        descrizione: 'Scrivendo "@tutti" in un commento vengono taggati e notificati tutti gli account abilitati a visualizzare quel post, rispettando la sezione target configurata.',
        valore: 'Visibilità e notifica per tutti gli aventi diritto del post',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-bacheca-notif-menzioni-risposte',
        macroId: 'bacheca',
        tipo: 'notifica',
        chiaveSistema: 'bacheca_notif_menzioni_risposte',
        titolo: 'Notifica Mirata per Tag (@) e Risposte ai Commenti',
        descrizione: 'Quando un account viene taggato con "@", quando viene scritto "@tutti" oppure quando si riceve una risposta a un proprio commento, invia una notifica in-app mirata all\'account specifico (deduplicata per utente).',
        valore: 'In-app mirata • Esclude auto-notifiche',
        attiva: true,
        canaliNotifica: ['in_app', 'push'],
        destinatari: 'Account taggati (@nome), aventi diritto del post (@tutti) e autore del commento a cui si risponde',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-bacheca-notif-autore-commenti-like',
        macroId: 'bacheca',
        tipo: 'notifica',
        chiaveSistema: 'bacheca_notif_autore_commenti_like',
        titolo: 'Notifica all\'Autore del Post per Nuovi Commenti e Mi Piace',
        descrizione: 'Ogni volta che viene inserito un commento o un "Mi piace" su qualsiasi post della Bacheca, invia automaticamente una notifica via app all\'autore del post (escludendo le azioni dello stesso autore).',
        valore: 'Immediata in-app per commenti e like',
        attiva: true,
        canaliNotifica: ['in_app', 'push'],
        destinatari: 'Autore del post in Bacheca',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
    ],
    contatti: [
      {
        id: 'sys-contatti-categorie-gps',
        macroId: 'contatti',
        tipo: 'impostazione',
        titolo: 'Rubrica Unificata & Raccolta Indirizzi GPS Interventi',
        descrizione: 'Gestione anagrafiche Fornitori, Officine, Clienti/Enti, Donatori, Numeri Utili di Emergenza e mappa indirizzi collezionati.',
        valore: '5 categorie attive',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contatti-regola-dedup',
        macroId: 'contatti',
        tipo: 'regola',
        titolo: 'Collegamento Diretto con Mezzi, Magazzino & Contabilità',
        descrizione: 'Le officine, i fornitori DPI e gli enti debitori salvati in Contatti sono richiamabili direttamente da manutenzioni, ordini e note di debito.',
        valore: 'Integrazione cross-modulo',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contatti-regola-note-debito-ricevute',
        macroId: 'contatti',
        tipo: 'regola',
        titolo: 'Inclusione Automatica Destinatari Note di Debito & Ricevute di Donazioni',
        descrizione: 'La rubrica Contatti include automaticamente tutti i destinatari di Note di Debito e Ricevute di Donazioni (anche già emesse). Ogni scheda anagrafica mostra lo storico completo delle note di debito e ricevute collegate con numero documento, data di emissione, importo e collegamento diretto all\'eventuale servizio.',
        valore: 'Storico documenti + Link servizio attivo su ogni scheda',
        attiva: true,
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
      {
        id: 'sys-contatti-notif-modifiche',
        macroId: 'contatti',
        tipo: 'notifica',
        titolo: 'Notifica Aggiornamento Contatti & Numeri Utili',
        descrizione: 'Segnala in app eventuali modifiche alla rubrica numeri utili di emergenza o alle officine meccaniche autorizzate.',
        valore: 'Su modifica',
        attiva: true,
        canaliNotifica: ['in_app'],
        destinatari: 'Centrale Operativa, Admin e Presidente',
        predefinita: true,
        updatedAt: BASE_SEED_TS,
      },
    ],
  };
}

export function getDefaultVociPerMacro(macroId: MacroCategoriaId): VoceImpostazioneMacro[] {
  return buildDefaultVociMap()[macroId] || [];
}

function buildDefaultStore(): ImpostazioniMacroCategorieStore {
  const vociPerMacro = buildDefaultVociMap();
  const delegatiPerMacro = {} as Record<MacroCategoriaId, string[]>;
  TUTTE_LE_MACRO_CATEGORIE.forEach((id) => {
    delegatiPerMacro[id] = [];
  });
  return {
    vociPerMacro,
    delegatiPerMacro,
    vociSistemaEliminate: [],
    updatedAt: 0,
  };
}

function sanitizeVoce(raw: any, fallbackMacroId: MacroCategoriaId): VoceImpostazioneMacro | null {
  if (!raw || typeof raw !== 'object') return null;
  const titolo = String(raw.titolo || '').trim().slice(0, 180);
  if (!titolo) return null;
  const tipoRaw = String(raw.tipo || 'impostazione');
  const tipo: TipoVoceImpostazioneMacro =
    tipoRaw === 'regola' || tipoRaw === 'notifica' ? tipoRaw : 'impostazione';
  const validChannels: CanaleNotificaMacro[] = ['in_app', 'push', 'email', 'radio'];
  const canaliNotifica = Array.isArray(raw.canaliNotifica)
    ? (raw.canaliNotifica.filter((c: any) => validChannels.includes(c)) as CanaleNotificaMacro[])
    : undefined;
  return {
    id: String(raw.id || `imp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`).slice(0, 120),
    macroId: TUTTE_LE_MACRO_CATEGORIE.includes(raw.macroId) ? raw.macroId : fallbackMacroId,
    tipo,
    titolo,
    descrizione: String(raw.descrizione || '').trim().slice(0, 1200),
    valore: raw.valore !== undefined && String(raw.valore).trim() ? String(raw.valore).trim().slice(0, 260) : undefined,
    attiva: raw.attiva !== false,
    ...(canaliNotifica && canaliNotifica.length > 0 ? { canaliNotifica } : {}),
    ...(raw.destinatari !== undefined
      ? { destinatari: String(raw.destinatari ?? '').trim().slice(0, 500) }
      : {}),
    ...(raw.chiaveSistema ? { chiaveSistema: String(raw.chiaveSistema).slice(0, 80) } : {}),
    ...(raw.predefinita ? { predefinita: true } : {}),
    ...(raw.soloAdminOPresidente ? { soloAdminOPresidente: true } : {}),
    ...(raw.creataDa ? { creataDa: String(raw.creataDa).slice(0, 100) } : {}),
    ...(raw.modificataDa ? { modificataDa: String(raw.modificataDa).slice(0, 100) } : {}),
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
  };
}

export function normalizeImpostazioniMacroCategorieStore(raw: any): ImpostazioniMacroCategorieStore {
  const defaults = buildDefaultStore();
  if (!raw || typeof raw !== 'object') return defaults;

  const vociPerMacro = {} as Record<MacroCategoriaId, VoceImpostazioneMacro[]>;
  const delegatiPerMacro = {} as Record<MacroCategoriaId, string[]>;

  const rawVociMap = raw.vociPerMacro && typeof raw.vociPerMacro === 'object' ? raw.vociPerMacro : {};
  const rawDelegMap = raw.delegatiPerMacro && typeof raw.delegatiPerMacro === 'object' ? raw.delegatiPerMacro : {};
  const vociSistemaEliminate: string[] = Array.isArray(raw.vociSistemaEliminate)
    ? Array.from(new Set(raw.vociSistemaEliminate.map((id: any) => String(id || '').trim()).filter(Boolean)))
    : [];
  const eliminateSet = new Set(vociSistemaEliminate);

  TUTTE_LE_MACRO_CATEGORIE.forEach((macroId) => {
    if (Array.isArray(rawVociMap[macroId])) {
      const defaultMapById = new Map((defaults.vociPerMacro[macroId] || []).map((d) => [d.id, d]));
      const parsed = (rawVociMap[macroId] as any[])
        .map((item: any) => sanitizeVoce(item, macroId))
        .filter((v): v is VoceImpostazioneMacro => Boolean(v))
        .map((v: VoceImpostazioneMacro) => {
          const defMatch = defaultMapById.get(v.id);
          // Applica sempre il vincolo soloAdminOPresidente definito dal sistema sulle voci predefinite protette
          if (defMatch?.soloAdminOPresidente && !v.soloAdminOPresidente) {
            return { ...v, soloAdminOPresidente: true };
          }
          return v;
        });
      // Integra automaticamente eventuali nuove regole/impostazioni predefinite di sistema introdotte dagli aggiornamenti
      // (rispettando le voci esplicitamente eliminate dall'utente)
      const existingIds = new Set(parsed.map((v) => v.id));
      const nuovePredefinite = (defaults.vociPerMacro[macroId] || []).filter(
        (d) => d.predefinita && !existingIds.has(d.id) && !eliminateSet.has(d.id)
      );
      vociPerMacro[macroId] = nuovePredefinite.length > 0 ? [...parsed, ...nuovePredefinite] : parsed;
    } else {
      vociPerMacro[macroId] = defaults.vociPerMacro[macroId];
    }

    if (Array.isArray(rawDelegMap[macroId])) {
      delegatiPerMacro[macroId] = Array.from(
        new Set(
          rawDelegMap[macroId]
            .map((id: any) => String(id || '').trim())
            .filter(Boolean)
        )
      );
    } else {
      delegatiPerMacro[macroId] = [];
    }
  });

  // Aggiorna in tempo reale i valori letti dai moduli di sistema collegati (se presenti nelle voci)
  const regolaMezzi = getRegolaNotificaScadenzeMezzi();
  const emailMezzi = getEmailResponsabileMezzi();
  const configScadFiscali = getConfigScadenzeFiscaliOdv();
  const giorniPreavvisoStr = configScadFiscali.giorniPreavvisoDefault.join(', ');

  vociPerMacro.mezzi = vociPerMacro.mezzi.map((v) => {
    if (v.chiaveSistema === 'mezzi_scadenze_regola') {
      return {
        ...v,
        valore: `Scadenzario: ${regolaMezzi.giorniPreavvisoScadenzario} gg | Email: ${regolaMezzi.giorniSogliaNotificaEmail} gg`,
        attiva: regolaMezzi.invioAutomaticoAttivo,
      };
    }
    if (v.chiaveSistema === 'mezzi_email_responsabile') {
      return {
        ...v,
        valore: emailMezzi,
      };
    }
    return v;
  });

  const defaultContabById = new Map((defaults.vociPerMacro.contabilita || []).map((d) => [d.id, d]));
  const idsRegoleCcCcnFissi = new Set([
    'sys-contabilita-regola-email-multi-destinatari',
    'sys-contabilita-regola-reinvio-email-doc',
    'sys-contabilita-notif-invio-doc-cc-tesoriere',
    'sys-contabilita-notif-stampa-ricevuta-tesseramento',
  ]);
  vociPerMacro.contabilita = vociPerMacro.contabilita.map((v) => {
    if (v.chiaveSistema === 'contabilita_preavviso_fiscale') {
      return {
        ...v,
        valore: giorniPreavvisoStr,
      };
    }
    if (idsRegoleCcCcnFissi.has(v.id)) {
      const def = defaultContabById.get(v.id);
      const testoAttuale = `${v.titolo} ${v.descrizione} ${v.valore || ''} ${v.destinatari || ''}`;
      if (
        def &&
        (!testoAttuale.includes('tesoreria@croceoro.org') ||
          !testoAttuale.includes('noemiricci@virgilio.it') ||
          /fallback\s+tesoreria@croceoro\.org|CC\s+Tesoriere/i.test(testoAttuale))
      ) {
        return {
          ...v,
          titolo: def.titolo,
          descrizione: def.descrizione,
          valore: def.valore,
          ...(def.destinatari ? { destinatari: def.destinatari } : {}),
        };
      }
    }
    return v;
  });

  return {
    vociPerMacro,
    delegatiPerMacro,
    vociSistemaEliminate,
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
  };
}

/**
 * Propaga ai moduli di sistema collegati eventuali modifiche fatte su una voce di sistema
 * (es. soglie scadenze mezzi, email parco mezzi, preavviso scadenze fiscali ODV).
 */
export function applicaEffettiVoceSistema(voce: VoceImpostazioneMacro, operatoreNome?: string) {
  if (!voce.chiaveSistema) return;
  try {
    if (voce.chiaveSistema === 'mezzi_scadenze_regola') {
      const nums = (voce.valore || '').match(/\d+/g)?.map((n) => parseInt(n, 10)).filter((n) => n > 0) || [];
      const patch: Record<string, any> = {
        invioAutomaticoAttivo: voce.attiva,
        regolaTestuale: voce.descrizione,
        ultimoAggiornamentoDa: operatoreNome || 'Amministratore',
      };
      if (nums.length >= 2) {
        patch.giorniPreavvisoScadenzario = Math.max(nums[0], nums[1]);
        patch.giorniSogliaNotificaEmail = Math.min(nums[0], nums[1]);
      } else if (nums.length === 1) {
        patch.giorniSogliaNotificaEmail = nums[0];
      }
      salvaRegolaNotificaScadenzeMezzi(patch);
    } else if (voce.chiaveSistema === 'mezzi_email_responsabile' && voce.valore?.trim()) {
      salvaEmailResponsabileMezzi(voce.valore.trim());
    } else if (voce.chiaveSistema === 'contabilita_preavviso_fiscale' && voce.valore?.trim()) {
      const parsedDays = voce.valore
        .split(/[,;\s]+/)
        .map((s) => parseInt(s, 10))
        .filter((n) => Number.isFinite(n) && n > 0);
      if (parsedDays.length > 0) {
        const currentLista = getScadenzeFiscaliOdv();
        const currentConfig = getConfigScadenzeFiscaliOdv();
        const normDays = normalizzaGiorniPreavviso(parsedDays);
        salvaScadenzeFiscaliOdv(
          currentLista,
          {
            ...currentConfig,
            giorniPreavvisoDefault: normDays,
          },
          Date.now()
        );
      }
    }
  } catch {}
}

export function getImpostazioniMacroCategorieUpdatedAt(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(IMPOSTAZIONI_MACRO_UPDATED_AT_KEY);
    const num = raw ? Number(raw) : 0;
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

export function loadImpostazioniMacroCategorie(): ImpostazioniMacroCategorieStore {
  if (typeof window === 'undefined') return buildDefaultStore();
  try {
    const raw = localStorage.getItem(IMPOSTAZIONI_MACRO_STORAGE_KEY);
    if (raw) {
      return normalizeImpostazioniMacroCategorieStore(JSON.parse(raw));
    }
  } catch {}
  return buildDefaultStore();
}

export interface RegoleBachecaInterazioni {
  tagAccount: boolean;
  tagTutti: boolean;
  notifMenzioniRisposte: boolean;
  notifAutoreCommentiLike: boolean;
}

/**
 * Legge in tempo reale lo stato delle regole Bacheca per tag @account, @tutti
 * e notifiche mirate di menzioni, risposte, commenti e Mi Piace.
 */
export function getRegoleBachecaInterazioni(): RegoleBachecaInterazioni {
  const store = loadImpostazioniMacroCategorie();
  const voci = store.vociPerMacro?.bacheca || [];
  const isAttiva = (chiave: string, idFallback: string): boolean => {
    const voce = voci.find((v) => v.chiaveSistema === chiave || v.id === idFallback);
    return voce ? voce.attiva !== false : true;
  };
  return {
    tagAccount: isAttiva('bacheca_tag_account', 'sys-bacheca-regola-tag-account'),
    tagTutti: isAttiva('bacheca_tag_tutti', 'sys-bacheca-regola-tag-tutti'),
    notifMenzioniRisposte: isAttiva('bacheca_notif_menzioni_risposte', 'sys-bacheca-notif-menzioni-risposte'),
    notifAutoreCommentiLike: isAttiva('bacheca_notif_autore_commenti_like', 'sys-bacheca-notif-autore-commenti-like'),
  };
}

export function saveImpostazioniMacroCategorie(
  store: ImpostazioniMacroCategorieStore,
  dispatch = true,
  updatedAt?: number
): ImpostazioniMacroCategorieStore {
  const ts = typeof updatedAt === 'number' && Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : Date.now();
  const normalized: ImpostazioniMacroCategorieStore = {
    ...normalizeImpostazioniMacroCategorieStore(store),
    updatedAt: ts,
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(IMPOSTAZIONI_MACRO_STORAGE_KEY, JSON.stringify(normalized));
      localStorage.setItem(IMPOSTAZIONI_MACRO_UPDATED_AT_KEY, String(ts));
      if (dispatch) {
        window.dispatchEvent(new CustomEvent(IMPOSTAZIONI_MACRO_EVENT, { detail: normalized }));
      }
    } catch {}
  }
  return normalized;
}

export function applicaImpostazioniMacroCategorieDaSync(
  incoming?: any,
  updatedAt?: number
): boolean {
  if (typeof window === 'undefined') return false;
  if (!incoming || typeof incoming !== 'object') return false;
  const incomingTs =
    typeof updatedAt === 'number' && Number.isFinite(updatedAt) && updatedAt > 0
      ? updatedAt
      : typeof incoming.updatedAt === 'number' && Number.isFinite(incoming.updatedAt)
      ? incoming.updatedAt
      : 0;
  const localTs = getImpostazioniMacroCategorieUpdatedAt();
  if (localTs > 0 && (incomingTs === 0 || incomingTs < localTs)) {
    return false;
  }
  const normalized = normalizeImpostazioniMacroCategorieStore({ ...incoming, updatedAt: incomingTs || Date.now() });
  const prevRaw = localStorage.getItem(IMPOSTAZIONI_MACRO_STORAGE_KEY);
  const nextRaw = JSON.stringify(normalized);
  if (prevRaw === nextRaw) {
    if (incomingTs > localTs) {
      try {
        localStorage.setItem(IMPOSTAZIONI_MACRO_UPDATED_AT_KEY, String(incomingTs));
      } catch {}
    }
    return false;
  }
  saveImpostazioniMacroCategorie(normalized, true, incomingTs || Date.now());
  return true;
}

export function isVolontarioAdminOPresidente(
  utente?: {
    isAdmin?: boolean;
    pin?: string;
    caricaConsiglioDirettivo?: string;
    qualifica?: string;
  } | null
): boolean {
  if (!utente) return false;
  return Boolean(
    utente.isAdmin ||
      utente.pin === '4451' ||
      (utente.caricaConsiglioDirettivo && utente.caricaConsiglioDirettivo.toLowerCase().includes('presidente')) ||
      (utente.qualifica && utente.qualifica.toLowerCase().includes('presidente'))
  );
}

/**
 * Verifica se un utente ha effettivamente accesso alla macro categoria specificata
 * (requisito obbligatorio per poter ricevere la delega alla sezione Impostazioni di quella macro categoria).
 */
export function utenteHaAccessoAMacroCategoria(
  utente: Parameters<typeof getAllowedSubtabsForDatabase>[0],
  macroId: MacroCategoriaId
): boolean {
  if (!utente) return false;
  if (isVolontarioAdminOPresidente(utente as any)) return true;
  const allowed = getAllowedSubtabsForDatabase(utente, macroId);
  return allowed === null || allowed.length > 0;
}

/**
 * Controllo rigoroso accesso alla sezione IMPOSTAZIONI di una specifica macro categoria:
 * 1. Amministratore e Presidente: accesso SEMPRE garantito.
 * 2. Altro soggetto: accesso SOLO SE delegato espressamente per quella macro categoria
 *    E SOLO SE possiede tuttora accesso a quella macro categoria.
 */
export function canUserAccessMacroImpostazioni(
  utente: (Parameters<typeof getAllowedSubtabsForDatabase>[0] & { id?: string }) | null | undefined,
  isAdminOrPresidente: boolean,
  macroId: MacroCategoriaId,
  store: ImpostazioniMacroCategorieStore
): boolean {
  if (isAdminOrPresidente) return true;
  if (!utente || !utente.id) return false;
  if (!utenteHaAccessoAMacroCategoria(utente, macroId)) return false;
  const delegati = store?.delegatiPerMacro?.[macroId];
  return Array.isArray(delegati) && delegati.includes(utente.id);
}

export interface RegoleTimbraturaMacroConfig {
  autoUscitaAttiva: boolean;
  oreAutoUscitaDopoFineTurno: number;
  promemoriaRitardoAttivo: boolean;
  minutiPromemoriaEntrataUscita: number;
}

/**
 * Legge dalle impostazioni live della macrocategoria Gestione Volontari
 * le due regole operative su:
 * 1) Auto-chiusura uscita dopo 12 ore dalla fine del turno (non idonea al conteggio ore)
 * 2) Promemoria timbratura entrata/uscita mancante dopo 20 minuti da inizio/fine turno
 */
export function getRegoleTimbraturaDaImpostazioni(): RegoleTimbraturaMacroConfig {
  const defaults: RegoleTimbraturaMacroConfig = {
    autoUscitaAttiva: true,
    oreAutoUscitaDopoFineTurno: 12,
    promemoriaRitardoAttivo: true,
    minutiPromemoriaEntrataUscita: 20,
  };
  try {
    const store = loadImpostazioniMacroCategorie();
    const voci = store?.vociPerMacro?.volontari || [];
    const voceAuto = voci.find(
      (v) => v.chiaveSistema === 'volontari_auto_uscita_12h' || v.id === 'sys-volontari-regola-auto-uscita-12h'
    );
    const voceProm = voci.find(
      (v) =>
        v.chiaveSistema === 'volontari_promemoria_timbratura_20m' ||
        v.id === 'sys-volontari-notif-promemoria-timbratura-20m'
    );
    if (voceAuto) {
      defaults.autoUscitaAttiva = voceAuto.attiva !== false;
      const mOre = String(voceAuto.valore || '').match(/(\d{1,2})\s*or/i) || String(voceAuto.valore || '').match(/(\d{1,2})/);
      if (mOre) {
        const n = parseInt(mOre[1], 10);
        if (Number.isFinite(n) && n >= 1 && n <= 72) {
          defaults.oreAutoUscitaDopoFineTurno = n;
        }
      }
    }
    if (voceProm) {
      defaults.promemoriaRitardoAttivo = voceProm.attiva !== false;
      const mMin = String(voceProm.valore || '').match(/(\d{1,3})\s*min/i) || String(voceProm.valore || '').match(/(\d{1,3})/);
      if (mMin) {
        const n = parseInt(mMin[1], 10);
        if (Number.isFinite(n) && n >= 1 && n <= 180) {
          defaults.minutiPromemoriaEntrataUscita = n;
        }
      }
    }
  } catch {}
  return defaults;
}

export interface RegolaNotificaModificaMovimentiConfig {
  attiva: boolean;
  inviaEmail: boolean;
  inviaPush: boolean;
  inviaInApp: boolean;
}

/**
 * Legge dalle impostazioni live della macrocategoria Vestiario & DPI (magazzino)
 * la regola/notifica per la modifica delle movimentazioni nel Registro Movimentazioni.
 */
export function getRegolaNotificaModificaMovimentiMagazzino(): RegolaNotificaModificaMovimentiConfig {
  const defaults: RegolaNotificaModificaMovimentiConfig = {
    attiva: true,
    inviaEmail: true,
    inviaPush: true,
    inviaInApp: true,
  };
  try {
    const store = loadImpostazioniMacroCategorie();
    const voci = store?.vociPerMacro?.magazzino || [];
    const voce = voci.find(
      (v) =>
        v.chiaveSistema === 'magazzino_notif_modifica_movimentazioni' ||
        v.id === 'sys-magazzino-notif-modifica-movimentazioni'
    );
    if (voce) {
      defaults.attiva = voce.attiva !== false;
      if (Array.isArray(voce.canaliNotifica) && voce.canaliNotifica.length > 0) {
        defaults.inviaEmail = voce.canaliNotifica.includes('email');
        defaults.inviaPush = voce.canaliNotifica.includes('push');
        defaults.inviaInApp = voce.canaliNotifica.includes('in_app') || voce.canaliNotifica.includes('push');
      }
    }
  } catch {}
  return defaults;
}

export interface RegolaVestiarioAggiuntivoConfig {
  attiva: boolean;
  inviaEmail: boolean;
  inviaInApp: boolean;
  destinatari: string[];
}

function parseEmailsFromRuleField(rawText?: string): string[] {
  return Array.from(
    new Set(
      String(rawText || '')
        .split(/[,;\n\r\s]+/)
        .map((s) => s.trim().toLowerCase())
        .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))
    )
  );
}

/**
 * Legge dalle impostazioni live della macrocategoria Gestione Volontari
 * la regola per l'inserimento illimitato di ulteriori capi di vestiario & DPI
 * con notifica email ed allegato PDF esclusivamente agli indirizzi scritti nella regola.
 */
export function getRegolaVestiarioAggiuntivoDaImpostazioni(): RegolaVestiarioAggiuntivoConfig {
  const defaults: RegolaVestiarioAggiuntivoConfig = {
    attiva: true,
    inviaEmail: true,
    inviaInApp: true,
    destinatari: ['presidenza@croceoro.org'],
  };
  try {
    const store = loadImpostazioniMacroCategorie();
    const voci = store?.vociPerMacro?.volontari || [];
    const voce = voci.find(
      (v) =>
        v.chiaveSistema === 'volontari_vestiario_aggiuntivo_email' ||
        v.id === 'sys-volontari-regola-vestiario-aggiuntivo-email'
    );
    if (voce) {
      defaults.attiva = voce.attiva !== false;
      if (Array.isArray(voce.canaliNotifica) && voce.canaliNotifica.length > 0) {
        defaults.inviaEmail = voce.canaliNotifica.includes('email');
        defaults.inviaInApp = voce.canaliNotifica.includes('in_app') || voce.canaliNotifica.includes('push');
      }
      if (voce.destinatari !== undefined) {
        const parsedDest = parseEmailsFromRuleField(voce.destinatari);
        if (parsedDest.length > 0) {
          defaults.destinatari = parsedDest;
        } else {
          const fallbackVal = parseEmailsFromRuleField(voce.valore);
          defaults.destinatari = voce.destinatari.trim() === '' ? fallbackVal : [];
        }
      }
    }
  } catch {}
  return defaults;
}

export interface RegolaForzaturaVestiarioConfig {
  attiva: boolean;
  inviaEmail: boolean;
  inviaInApp: boolean;
  destinatari: string[];
}

/**
 * Legge dalle impostazioni live della macrocategoria Gestione Volontari
 * la regola per la forzatura/esenzione cauzioni vestiario & DPI:
 * invia l'email con allegato PDF ESCLUSIVAMENTE agli indirizzi email scritti nella regola.
 */
export function getRegolaForzaturaVestiarioDaImpostazioni(): RegolaForzaturaVestiarioConfig {
  const defaults: RegolaForzaturaVestiarioConfig = {
    attiva: true,
    inviaEmail: true,
    inviaInApp: true,
    destinatari: ['presidenza@croceoro.org', 'tesoreria@croceoro.org'],
  };
  try {
    const store = loadImpostazioniMacroCategorie();
    const voci = store?.vociPerMacro?.volontari || [];
    const voce = voci.find(
      (v) =>
        v.chiaveSistema === 'volontari_forzatura_vestiario_email' ||
        v.id === 'sys-volontari-regola-forzatura-vestiario-email'
    );
    if (voce) {
      defaults.attiva = voce.attiva !== false;
      if (Array.isArray(voce.canaliNotifica) && voce.canaliNotifica.length > 0) {
        defaults.inviaEmail = voce.canaliNotifica.includes('email');
        defaults.inviaInApp = voce.canaliNotifica.includes('in_app') || voce.canaliNotifica.includes('push');
      }
      if (voce.destinatari !== undefined) {
        const parsedDest = parseEmailsFromRuleField(voce.destinatari);
        if (parsedDest.length > 0) {
          defaults.destinatari = parsedDest;
        } else {
          const fallbackVal = parseEmailsFromRuleField(voce.valore);
          defaults.destinatari = voce.destinatari.trim() === '' ? fallbackVal : [];
        }
      }
    }
  } catch {}
  return defaults;
}


