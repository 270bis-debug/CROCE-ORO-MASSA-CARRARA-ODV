import { ComunicazioneBacheca } from '../types/adminTypes';
import { APP_VERSION } from '../version';

export type ReleaseAudienceScope =
  | 'tutti'
  | 'volontario'
  | 'centrale'
  | 'admin'
  | 'direttivo'
  | 'mezzi'
  | 'turni'
  | 'tesoreria'
  | 'bacheca'
  | 'formazione'
  | 'magazzino'
  | 'soci';

export interface AppReleaseChangeItem {
  /** Descrizione chiara e leggibile della novità apportata */
  testo: string;
  /** Profili o sezioni abilitate che possono effettivamente vedere/usare questa modifica */
  scopes: ReleaseAudienceScope[];
  /** Intestazione opzionale per raggruppare le voci nel testo del post */
  gruppoLabel?: string;
}

export interface AppReleaseNoteEntry {
  version: string;
  dataPubblicazione: string; // YYYY-MM-DD
  oraPubblicazione: string; // HH:mm
  updatedAt: number;
  titolo: string;
  priorita?: 'Ordinaria' | 'Importante';
  changes: AppReleaseChangeItem[];
}

export interface AccountReleaseContext {
  /** Chiave stabile dell'account loggato (usata per deduplica notifica e archiviazione locale) */
  accountKey: string;
  /** Insieme degli ambiti visibili a questo specifico account */
  scopes: Set<ReleaseAudienceScope>;
  /** Etichetta leggibile del profilo (es. "Amministratore & Centrale", "Operatore Centrale", "Volontario") */
  audienceLabel: string;
  /** True solo quando esiste un utente autenticato (Admin, Centrale o Volontario) */
  isAuthenticated: boolean;
}

/**
 * Registro ufficiale degli aggiornamenti dell'app mostrati automaticamente in Bacheca.
 * Ogni voce è visibile SOLO agli account i cui permessi/ruoli includono almeno uno degli `scopes` indicati.
 * Se per un determinato account nessuna modifica di una versione è visibile, il post NON viene mostrato.
 */
export const APP_RELEASE_NOTES: AppReleaseNoteEntry[] = [
  {
    version: '5.8.5',
    dataPubblicazione: '2026-12-09',
    oraPubblicazione: '16:55',
    updatedAt: 1796835300000,
    titolo: 'Novità Aggiornamento App v5.8.5 — Timbrature NFC & Auto-Uscita 12h, Tab Formazione in Scheda, Link Risorse ODV & Miglioramenti Radio',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Timbrature, Promemoria 20 min & Chiusura Automatica 12h',
        testo: 'Risolto l’abbinamento della timbratura manuale in uscita su turni aperti, aggiunto il promemoria automatico dopo 20 minuti dalla fine del turno per chi dimentica l’uscita e la chiusura automatica dopo 12 ore (segnata come non idonea al conteggio ore), configurabili nelle impostazioni di Gestione Volontari.',
        scopes: ['tutti', 'volontario', 'centrale', 'admin', 'direttivo', 'turni'],
      },
      {
        gruppoLabel: 'Timbratura NFC in Sede (Raspberry Pi)',
        testo: 'Aggiunto il supporto alla timbratura NFC avvicinando il cellulare al lettore collegato al Raspberry Pi della sede, con riconoscimento automatico della sede, geolocalizzazione certificata e identificativo NFC protetto in background.',
        scopes: ['tutti', 'volontario', 'centrale', 'admin', 'direttivo', 'turni'],
      },
      {
        gruppoLabel: 'Scheda Anagrafica — Tab Corsi & Formazione',
        testo: 'Inserita in ogni scheda anagrafica di volontari e dipendenti la nuova tab dedicata che raggruppa tutti i corsi e le qualifiche formative conseguite dal singolo operatore.',
        scopes: ['admin', 'direttivo', 'formazione', 'soci'],
      },
      {
        gruppoLabel: 'Centro Direttivo ODV & RUNTS — Link & Risorse Esterne',
        testo: 'Creata la nuova sezione per pubblicare link a portali e archivi esterni (DropBox, CFR Toscana, ecc.) con visibilità differenziata per Direttivo, Volontari abilitati e accesso pubblico.',
        scopes: ['tutti', 'volontario', 'admin', 'direttivo'],
      },
      {
        gruppoLabel: 'Notifica Presidente su Modifiche Movimentazioni Vestiario & DPI',
        testo: 'Ogni modifica effettuata nel Registro Movimentazioni di Vestiario & DPI invia ora notifica Email e Push in app al Presidente (regola gestibile nelle impostazioni della macrocategoria).',
        scopes: ['admin', 'direttivo', 'magazzino'],
      },
      {
        gruppoLabel: 'Radio VHF — Affidabilità Multi-Piattaforma (iPhone, Android, Web & PC)',
        testo: 'Migliorata la ripresa audio su iOS dopo chiamate/blocco schermo, risolti i blocchi del tasto PTT al cambio finestra, ottimizzata la compressione dei vocali lunghi, estese le notifiche Push Radio anche a volontari PIN e Telefoni di Servizio e rafforzata la compatibilità WebKit/APNs.',
        scopes: ['tutti', 'volontario', 'centrale', 'admin', 'direttivo'],
      },
    ],
  },
  {
    version: '5.8.4',
    dataPubblicazione: '2026-12-07',
    oraPubblicazione: '16:00',
    updatedAt: 1796659200000,
    titolo: 'Novità Aggiornamento App v5.8.4 — Personale Dipendente, Notifiche Push & Email Bacheca/Sondaggi, Timbratura Uscita 24h & Fix Conferma AppToMe',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Personale Dipendente & Multi-Sezioni Territoriali',
        testo: 'Creata la nuova sottosezione "Personale Dipendente" in Gestione Volontari con gestione anagrafica completa, assegnazione a una o più sezioni territoriali, inclusione in Vestiario & DPI e Corsi di Formazione, ed esclusione automatica da Tesseramento & Soci.',
        scopes: ['admin', 'direttivo', 'soci', 'formazione', 'magazzino', 'tesoreria'],
      },
      {
        gruppoLabel: 'Notifiche Push, Email e Pallino Rosso Non Lette',
        testo: 'Ogni nuova comunicazione in Bacheca e ogni nuovo Sondaggio/Convocazione invia ora sia notifica Push sia Email ai destinatari della sezione territoriale selezionata (o a tutti gli account attivi se non filtrato) e accende il pallino rosso sulle Notifiche non lette.',
        scopes: ['tutti', 'volontario', 'centrale', 'admin', 'direttivo', 'bacheca'],
      },
      {
        gruppoLabel: 'Timbratura in Uscita entro 24 ore & Esportazione Pulita',
        testo: 'Qualsiasi timbratura in uscita (turni o corsi) può ora essere effettuata fino a 24 ore dopo l’ingresso anche da un luogo autorizzato alla timbratura diverso; i report Excel e CSV non espongono mai indicazioni di timbrature modificate.',
        scopes: ['tutti', 'volontario', 'centrale', 'admin', 'direttivo', 'turni', 'formazione'],
      },
      {
        gruppoLabel: 'Risoluzione Definitiva Conferma Inserimento AppToMe',
        testo: 'Il riquadro "Servizi Compilati del Turno" considera solo i servizi odierni non ancora confermati e salva la conferma definitivamente sul cloud e sul dispositivo, impedendo qualsiasi riapparizione dopo la conferma.',
        scopes: ['tutti', 'volontario', 'centrale', 'admin', 'direttivo'],
      },
    ],
  },
  {
    version: '5.8.3',
    dataPubblicazione: '2026-12-07',
    oraPubblicazione: '14:30',
    updatedAt: 1796653800000,
    titolo: 'Novità Aggiornamento App v5.8.3 — Protezione Totale Servizio Autonomo in Standby & Salvataggio Bozza Automatico',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Servizio Autonomo — Bozza Persistente Anti-Standby',
        testo: 'Durante l’inserimento di un nuovo Servizio Autonomo tutti i campi digitati e lo stato di apertura della finestra vengono salvati automaticamente in tempo reale: anche se lo smartphone va in standby o ricarica l’app, al rientro tutti i dati sono recuperati senza perdere nulla.',
        scopes: ['tutti', 'volontario', 'centrale', 'admin', 'direttivo'],
      },
      {
        gruppoLabel: 'Protezione Anti-Cancellazione al Risveglio dallo Standby',
        testo: 'Un Servizio Autonomo avviato dal volontario non viene più cancellato dal risveglio della sincronizzazione: i dati vengono salvati subito sul dispositivo, inviati immediatamente al server (anche in chiusura/standby) e protetti con reinvio automatico finché il server non ne conferma la ricezione.',
        scopes: ['tutti', 'volontario', 'centrale', 'admin', 'direttivo'],
      },
      {
        gruppoLabel: 'Blocco Ricaricamento Automatico Durante Compilazione e Servizio Attivo',
        testo: 'Gli aggiornamenti automatici dell’app vengono ora sospesi automaticamente mentre è aperta la finestra del Servizio Autonomo o è presente un servizio attivo non ancora concluso.',
        scopes: ['tutti', 'volontario', 'centrale', 'admin', 'direttivo'],
      },
    ],
  },
  {
    version: '5.8.2',
    dataPubblicazione: '2026-12-05',
    oraPubblicazione: '23:20',
    updatedAt: 1796512800000,
    titolo: 'Novità Aggiornamento App v5.8.2 — Turni Multi-Sezione, Pubblicazione su Più Bacheche & Luogo Timbratura GPS per Entrata/Uscita',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Programmazione Turni Singoli e Ripetuti Multi-Sezione',
        testo: 'Nella creazione e modifica di turni singoli o ripetuti (serie) è ora possibile selezionare più sezioni per i volontari destinatari e pubblicare lo stesso turno contemporaneamente su più bacheche/tabelloni di sezione (inclusi i monitor dedicati).',
        scopes: ['tutti', 'admin', 'direttivo', 'centrale', 'volontario'],
      },
      {
        gruppoLabel: 'Scelta Luogo di Timbratura GPS (Entrata ed Uscita) sul Turno',
        testo: 'È ora possibile associare a ogni turno singolo o ripetuto il luogo GPS specifico per la timbratura di entrata e di uscita (anche due luoghi diversi). Il pannello timbratura del volontario applica automaticamente il luogo designato per il turno in corso.',
        scopes: ['tutti', 'admin', 'direttivo', 'centrale', 'volontario'],
      },
      {
        gruppoLabel: 'Creazione Luoghi di Timbratura GPS',
        testo: 'Corretta la finestra di creazione dei nuovi luoghi GPS (ora completamente scorrevole con avvisi chiari) e impedita la fusione dei luoghi personalizzati contenenti il nome di un comune con le sedi principali.',
        scopes: ['admin', 'direttivo', 'centrale'],
      },
    ],
  },
  {
    version: '5.8.1',
    dataPubblicazione: '2026-12-05',
    oraPubblicazione: '17:30',
    updatedAt: 1796488200000,
    titolo: 'Novità Aggiornamento App v5.8.1 — Google Maps Completo, Autocompletamento Indirizzi con Archivio e Civico & Protezione Automatica Dati tra Aggiornamenti',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Google Maps Platform & Ricerca Indirizzi con Archivio',
        testo: 'Sostituito integralmente OpenStreetMap/Nominatim/Leaflet con Google Maps Platform in tutta l’app (Mappa Operativa, Sedi Associative, Luoghi di Timbratura, Residenze e Indirizzi Collezionati). Durante la digitazione di un indirizzo vengono ora suggeriti subito tutti i luoghi già presenti negli archivi (Indirizzi Collezionati, Archivio Servizi, Rubrica Contatti, Sedi, Luoghi Timbratura e Strutture Veterinarie) e il numero civico digitato non viene più rimosso.',
        scopes: ['tutti', 'centrale', 'admin', 'direttivo', 'volontario'],
      },
      {
        gruppoLabel: 'Protezione Automatica Dati tra Aggiornamenti App',
        testo: 'Introdotto il Vault automatico su IndexedDB con salvataggio continuo e snapshot pre-aggiornamento: d’ora in avanti tutti i dati inseriti vengono preservati e ripristinati automaticamente a ogni futura versione dell’app senza più dover esportare o re-importare backup manuali.',
        scopes: ['tutti', 'admin', 'direttivo', 'centrale', 'volontario'],
      },
    ],
  },
  {
    version: '5.8.0',
    dataPubblicazione: '2026-12-04',
    oraPubblicazione: '16:40',
    updatedAt: 1796398800000,
    titolo: 'Novità Aggiornamento App v5.8.0 — Dotazione Mezzi, Contatti con Note di Debito/Ricevute, Donazioni Foglio di Viaggio, Bacheche di Sezione & Fix Condividi Posizione',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Mezzi & Flotta — Dotazione Mezzi, Guasti & Manutenzioni',
        testo: 'Rimossa definitivamente la voce bloccata in Dotazione Mezzi e aggiunte le Liste Categorie Dotazione personalizzabili (comprese le categorie predefinite) visibili in Nuova Dotazione Bordo; abilitati inserimento, modifica e cancellazione per chi ha accesso a Dotazione Mezzi, Guasti & Sinistri e Manutenzione Mezzi & Tagliandi.',
        scopes: ['admin', 'direttivo', 'mezzi'],
      },
      {
        gruppoLabel: 'Contatti Fornitori / Clienti / Enti',
        testo: 'Inclusi automaticamente in rubrica anche i destinatari di Note di Debito e Ricevute di Donazioni (anche già emesse), con elenco documenti in ogni scheda anagrafica completo di numero, data di emissione, importo e collegamento diretto all’eventuale servizio.',
        scopes: ['admin', 'direttivo', 'tesoreria', 'centrale'],
      },
      {
        gruppoLabel: 'Centrale Operativa — Archivio Fogli di Viaggio & Condividi Posizione',
        testo: 'Aggiunta la 6ª sezione "Donazioni & Offerte" in Modifica Scheda Foglio di Viaggio con i metodi configurati in Coordinate Bancarie & Postali, il pulsante "Dichiara Accettato" per rimuovere l’evidenziazione lilla dai servizi non confermati in app e corretto il modale Condividi Posizione (scorrimento completo su PC/mobile e rimozione tasto duplicato).',
        scopes: ['admin', 'direttivo', 'centrale', 'tesoreria'],
      },
      {
        gruppoLabel: 'Bacheca — Link Bacheche di Sezione (Schermo Diviso 20s)',
        testo: 'Creata la nuova sottosezione "3. Link Bacheche di Sezione" con link diretto per ogni sezione: parte superiore con le ultime 5 notizie generali non archiviate e parte inferiore con le ultime 5 notizie della sezione, una alla volta ogni 20 secondi con scorrimento automatico solo se necessario.',
        scopes: ['admin', 'direttivo', 'bacheca', 'volontario', 'tutti'],
      },
    ],
  },
  {
    version: '5.7.9',
    dataPubblicazione: '2026-12-03',
    oraPubblicazione: '17:30',
    updatedAt: 1796315400000,
    titolo: 'Novità Aggiornamento App v5.7.9 — Fix Cancellazione Definitiva Rifornimenti & Schede Carburante',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Consumi & Rifornimenti Carburante',
        testo: 'Risolto definitivamente il problema per cui cancellando l’ultimo rifornimento in archivio ricompariva dopo un secondo: rimosso il ripristino automatico dei dati di prova e resa autorevole la sincronizzazione cloud delle eliminazioni anche fino a zero registrazioni.',
        scopes: ['admin', 'direttivo', 'mezzi', 'tesoreria'],
      },
      {
        gruppoLabel: 'Sistemi di Pagamento Carburante',
        testo: 'Sbloccata la rimozione anche dell’ultima scheda/sistema di pagamento carburante memorizzata: l’elenco può restare completamente vuoto senza mai ripristinare in automatico i metodi predefiniti eliminati.',
        scopes: ['admin', 'direttivo', 'mezzi'],
      },
    ],
  },
  {
    version: '5.7.8',
    dataPubblicazione: '2026-12-03',
    oraPubblicazione: '14:55',
    updatedAt: 1796306100000,
    titolo: 'Novità Aggiornamento App v5.7.8 — Notifiche Email Dettagliate per Scadenze Mezzi, Attestati, Fiscale ODV e Operatività',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Notifiche Email Automatiche & Scadenziari',
        testo: 'Risolto definitivamente il testo generico nelle email automatiche inviate dal portale online: ogni notifica ora riporta in modo chiaro in oggetto e tabella il dettaglio completo dell’evento.',
        scopes: ['admin', 'direttivo', 'mezzi', 'formazione', 'tesoreria', 'turni'],
      },
      {
        gruppoLabel: 'Scadenze Flotta Mezzi & Ricambi',
        testo: 'Le email di scadenza mezzi indicano sigla, targa, modello, tipo di scadenza (Assicurazione, Bollo, Revisione, Tagliando, Collaudo), data, giorni rimanenti/scaduti, sede e officina, inviate correttamente a mezzi@croceoro.org e presidenza@croceoro.org.',
        scopes: ['admin', 'direttivo', 'mezzi'],
      },
      {
        gruppoLabel: 'Corsi, Brevetti & Scadenze Fiscali ODV',
        testo: 'Le notifiche di scadenza attestati/brevetti (formazione@croceoro.org e presidenza@croceoro.org) e le scadenze fiscali ODV includono ora nominativo volontario, corso, numero attestato, adempimento fiscale, normativa e giorni mancanti.',
        scopes: ['admin', 'direttivo', 'formazione', 'tesoreria'],
      },
      {
        gruppoLabel: 'Turni, Compleanni, Guasti & Audit',
        testo: 'Aggiunti modelli dedicati e instradamento mirato dei destinatari anche per turni scoperti, promemoria turni, compleanni, segnalazioni guasti, reintegro magazzino, convocazioni/sondaggi, cauzioni e modifiche amministrative.',
        scopes: ['admin', 'direttivo', 'turni', 'mezzi', 'magazzino', 'tesoreria'],
      },
    ],
  },
  {
    version: '5.7.7',
    dataPubblicazione: '2026-12-03',
    oraPubblicazione: '14:35',
    updatedAt: 1796304900000,
    titolo: 'Novità Aggiornamento App v5.7.7 — Fix Azzeramento Campi su Rifornimento Rapido & Segnalazione Guasti',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Terminale Bordo Mezzo & Gestione Mezzi',
        testo: 'Risolto il bug che azzerava automaticamente dopo un secondo i campi compilati o selezionati nelle schermate Rifornimento Rapido da Turno, Segnalazione Guasto/Sinistro e Rifornimenti Consumi Mezzi durante la sincronizzazione in background della flotta.',
        scopes: ['tutti', 'volontario', 'centrale', 'admin', 'mezzi'],
      },
    ],
  },
  {
    version: '5.7.6',
    dataPubblicazione: '2026-12-03',
    oraPubblicazione: '14:15',
    updatedAt: 1796303700000,
    titolo: 'Novità Aggiornamento App v5.7.6 — Fix Download/Visualizzazione PDF & Telefono su Ricevute e Note di Debito',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Contabilità — Ricevute & Note di Debito',
        testo: 'Risolto definitivamente il problema che sostituiva la schermata con la risposta JSON durante il download o la stampa PDF di ricevute, note di debito e attestati su Vercel: il download avviene ora direttamente nel browser senza mai abbandonare l\'app ed è stato attivato anche l\'endpoint dedicato su Vercel.',
        scopes: ['admin', 'direttivo', 'tesoreria', 'formazione'],
      },
      {
        gruppoLabel: 'Contabilità — Dati Intestatario PDF',
        testo: 'Aggiunto il campo Numero di Telefono per l\'intestatario sia in Emissione Ricevute che in Note di Debito, con compilazione automatica dal servizio collegato in archivio o dalla rubrica Contatti e stampa diretta nel riquadro Intestatario / Debitore del PDF generato.',
        scopes: ['admin', 'direttivo', 'tesoreria'],
      },
    ],
  },
  {
    version: '5.7.5',
    dataPubblicazione: '2026-12-03',
    oraPubblicazione: '12:40',
    updatedAt: 1796298000000,
    titolo: 'Novità Aggiornamento App v5.7.5 — Collegamento Ricevute ai Servizi in Archivio',
    priorita: 'Ordinaria',
    changes: [
      {
        gruppoLabel: 'Contabilità — Emissione Ricevute',
        testo: 'Nella sottosezione Emissione Ricevute è ora possibile collegare una ricevuta nuova o esistente a qualsiasi servizio effettuato presente in archivio (anche se il volontario non ha registrato correttamente i dati), con ricerca rapida, compilazione automatica di intestatario, CF/P.IVA, causale, importo e metodo di pagamento, avviso in caso di donazione/ricevuta già collegata, aggiornamento automatico della scheda servizio in archivio e riferimento stampato sul PDF della ricevuta.',
        scopes: ['admin', 'direttivo', 'tesoreria'],
      },
    ],
  },
  {
    version: '5.7.4',
    dataPubblicazione: '2026-12-03',
    oraPubblicazione: '11:30',
    updatedAt: 1796293800000,
    titolo: 'Novità Aggiornamento App v5.7.4 — Scheda Servizio Programmato, Dati Carte Carburante & Fix Sync PIN',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Terminale Volontari — Apertura Immediata "Apri Scheda Servizio"',
        testo: 'Risolto il blocco del pulsante "Apri Scheda Servizio" sui servizi programmati assegnati: la scheda si apre ora subito e resta protetta dagli azzeramenti automatici della sincronizzazione, con riconoscimento sia per ID sia per Nome/Cognome e scorrimento automatico in primo piano.',
        scopes: ['volontario', 'centrale', 'admin', 'direttivo'],
      },
      {
        gruppoLabel: 'Database Mezzi — Pagamenti Carburante con Dati Completi Carta',
        testo: 'Aggiunti i campi Numero Carta, Circuito Carta, Data di Scadenza (con avviso automatico di scadenza) e PIN Carta per ogni sistema di pagamento carburante, tutti visibili direttamente nell\'Elenco Sistemi di Pagamento per chi ha accesso alla sottosezione.',
        scopes: ['admin', 'direttivo', 'mezzi', 'tesoreria'],
      },
      {
        gruppoLabel: 'Sincronizzazione Cloud Solo con PIN & Protezione Dati Locali',
        testo: 'Migliorato il riconoscimento automatico del PIN aggiornato sul server Vercel (con verifica multi-candidato e separazione pulita dell\'account Amministratore Centrale), eliminato il blocco su "Invio..." e mantenuta attiva la protezione anti-sovrascrittura delle modifiche locali.',
        scopes: ['admin', 'direttivo', 'centrale', 'tesoreria', 'mezzi', 'magazzino', 'turni', 'soci'],
      },
    ],
  },
  {
    version: '5.7.3',
    dataPubblicazione: '2026-12-01',
    oraPubblicazione: '23:00',
    updatedAt: 1796162400000,
    titolo: 'Novità Aggiornamento App v5.7.3 — Link Monitor per Sezione & Firme Condizionali PDF',
    priorita: 'Ordinaria',
    changes: [
      {
        gruppoLabel: 'Calendario Turni — Nuova Sottosezione "Link Monitor & Tabelloni Sezioni"',
        testo: 'Creata la nuova sottosezione dedicata nella macrocategoria Calendario Turni contenente il Link Diretto Modalità Monitor generale (spostato dal calendario) e un link diretto senza login per il tabellone turni di ciascuna singola sezione.',
        scopes: ['admin', 'direttivo', 'centrale', 'turni'],
      },
      {
        gruppoLabel: 'PDF Foglio di Viaggio — Riquadri Firma Proprietario e Veterinario Condizionali',
        testo: 'Nel PDF generato, il riquadro "FIRMA PROPRIETARIO / INTESTATARIO ANIMALE" non viene più inserito se nessun animale è stato recuperato/trasportato o se l\'animale non è di proprietà; allo stesso modo "FIRMA MEDICO VETERINARIO / CLINICA RICEVENTE" viene omesso se nessun animale è stato recuperato/trasportato o se la destinazione non è una struttura veterinaria.',
        scopes: ['admin', 'direttivo', 'centrale', 'volontario'],
      },
      {
        gruppoLabel: 'PDF Nota di Debito — Impaginazione Multi-Riga Senza Sovrapposizioni',
        testo: 'Corrette le larghezze colonna e il wrapping multi-riga nella tabella voci, nella Causale Generale, negli sconti e nelle coordinate di pagamento del PDF Nota di Debito, eliminando ogni sovrapposizione tra descrizione voce e colonna Q.TA.',
        scopes: ['admin', 'direttivo', 'tesoreria'],
      },
    ],
  },
  {
    version: '5.7.2',
    dataPubblicazione: '2026-12-01',
    oraPubblicazione: '22:15',
    updatedAt: 1796159700000,
    titolo: 'Novità Aggiornamento App v5.7.2 — Eliminazione Anagrafiche Contatti al Tesoriere',
    priorita: 'Ordinaria',
    changes: [
      {
        gruppoLabel: 'Contatti — Eliminazione Anagrafiche estesa al Tesoriere',
        testo: 'Abilitata l\'eliminazione delle anagrafiche nella macrocategoria Contatti anche per il Tesoriere (oltre ad Amministratore e Presidente), con invio automatico della notifica all\'Amministratore ad ogni eliminazione.',
        scopes: ['admin', 'direttivo', 'tesoreria'],
      },
    ],
  },
  {
    version: '5.7.1',
    dataPubblicazione: '2026-12-01',
    oraPubblicazione: '09:15',
    updatedAt: 1796112900000,
    titolo: 'Novità Aggiornamento App v5.7.1 — Fix Riconoscimento PIN su Vercel',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Risolto "PIN non riconosciuto sul server" su Vercel',
        testo: 'Allineato il calcolo crittografico del PIN tra app e server Vercel, corretto il caricamento della rubrica di verifica su Vercel Serverless e data priorità al profilo Centrale/Dirigente attivo rispetto a eventuali sessioni volontario precedenti.',
        scopes: ['centrale', 'admin', 'direttivo', 'tesoreria', 'mezzi', 'magazzino', 'turni', 'soci'],
      },
    ],
  },
  {
    version: '5.7.0',
    dataPubblicazione: '2026-11-30',
    oraPubblicazione: '18:05',
    updatedAt: 1796058300000,
    titolo: 'Novità Aggiornamento App v5.7.0 — Sincronizzazione Cloud Solo con PIN',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Sincronizzazione Cloud Solo con PIN (senza Google e senza Email/Password)',
        testo: 'Introdotta la sincronizzazione multi-dispositivo diretta tramite il solo PIN personale (supporto PostgreSQL su Vercel e server locale), senza richiedere account Google o Email/Password: servizi, note di debito, contabilità, volontari, turni, mezzi e manutenzioni restano allineati automaticamente tra PC e smartphone.',
        scopes: ['centrale', 'admin', 'direttivo', 'tesoreria', 'mezzi', 'magazzino', 'turni', 'soci'],
      },
      {
        gruppoLabel: 'Ponte Non Distruttivo con i Dati Esistenti & Pannello Stato Connessione',
        testo: 'Tutti i dati già salvati vengono preservati e uniti in modo non distruttivo. Nel pannello Stato Connessione sono ora presenti lo stato live del Sync Solo PIN e i comandi rapidi Pubblica / Scarica senza login Google.',
        scopes: ['centrale', 'admin', 'direttivo', 'tesoreria'],
      },
    ],
  },
  {
    version: '5.6.6',
    dataPubblicazione: '2026-11-30',
    oraPubblicazione: '16:55',
    updatedAt: 1796054100000,
    titolo: 'Novità Aggiornamento App v5.6.6',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Foglio di Viaggio PDF — Firma Esatta del Capo Servizio',
        testo: 'Risolto il bug per cui sul Foglio di Viaggio veniva apposta la firma di un altro volontario quando il nome del Capo Servizio includeva la qualifica tra parentesi (e rimossa la doppia parentesi del ruolo). Ora viene sempre recuperata esclusivamente la firma reale del Capo Servizio indicato.',
        scopes: ['volontario', 'centrale', 'admin', 'direttivo'],
      },
      {
        gruppoLabel: 'Protezione Anti-Reset Database su Aggiornamenti App & Sync Manutenzioni Cloud',
        testo: 'Bloccata definitivamente la sovrascrittura dei database locali da parte dello stato iniziale del server Express al riavvio dopo un aggiornamento di versione, prima che Cloud Firestore completi il caricamento, ed estesa la sincronizzazione Cloud Firestore anche al database Manutenzioni Mezzi.',
        scopes: ['centrale', 'admin', 'direttivo', 'tesoreria', 'mezzi', 'magazzino'],
      },
    ],
  },
  {
    version: '5.6.5',
    dataPubblicazione: '2026-11-30',
    oraPubblicazione: '16:00',
    updatedAt: 1796050800000,
    titolo: 'Novità Aggiornamento App v5.6.5',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Contabilità — Reinvio Singole Note di Debito & Ricevute via Email / PEC',
        testo: 'Aggiunto il pulsante dedicato Reinvia su ogni singola Nota di Debito e Ricevuta per reinviare il PDF ufficiale scegliendo tra gli indirizzi Email e PEC già salvati oppure un nuovo indirizzo email diverso, sempre con noemiricci@virgilio.it in copia nascosta (CCN), Tesoriere in CC e mittente sistemiautomatizzati@croceoro.org. Aggiornate le regole nella sezione Impostazioni della macro categoria Contabilità.',
        scopes: ['tesoreria', 'admin', 'direttivo'],
      },
      {
        gruppoLabel: 'Sicurezza Accesso, Reset PIN Apple/iOS & Ripristino Archivio Cloud',
        testo: 'Risolto il blocco del pulsante Verifica durante il reset PIN su dispositivi Apple/iOS con salvataggio Cloud diretto e timeout protetto, aggiunta notifica immediata ad Amministratore e Presidente in caso di blocco profilo volontario e potenziato il recupero automatico dei servizi dall’archivio Cloud.',
        scopes: ['volontario', 'centrale', 'admin', 'direttivo'],
      },
    ],
  },
  {
    version: '5.6.4',
    dataPubblicazione: '2026-11-30',
    oraPubblicazione: '09:40',
    updatedAt: 1796028016842,
    titolo: 'Novità Aggiornamento App v5.6.4',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Centrale Operativa — Nuove Sottosezioni & Mappa Real-Time',
        testo: 'Terminali Volontari Loggati (ora visibili tutti i loggati, con mezzo mostrato solo a servizio avviato), Archivio Fogli di Viaggio & Database Servizi (con evidenziazione viola per i servizi inseriti in attesa avvio) e Mappa Operativa Real-Time (sagoma omino per volontari loggati, ambulanza in servizio, ambulanza ancorata su obiettivo/destinazione + omino oltre 10 metri, e condivisione posizione 1 ora per persona o mezzo anche non di turno) sono ora in sottosezioni dedicate della Centrale Operativa.',
        scopes: ['centrale', 'admin'],
      },
      {
        gruppoLabel: 'Servizi Programmati, Notifiche Cloud & Timbratura',
        testo: 'I servizi indirizzati a volontari specifici (anche non di turno) arrivano subito in cloud con tutti i dati e pulsante di presa visione, promemoria automatico -10 minuti prima dell’inizio e autocompilazione del campo Cosa stai facendo? in timbratura ingresso con Ambito e Sottocategoria Veterinaria fuori turno.',
        scopes: ['volontario', 'centrale', 'admin'],
      },
      {
        gruppoLabel: 'Servizio Veterinario & Lista Animali di Sistema',
        testo: 'Aggiunta selezione obbligatoria Servizio in convenzione / Servizio da privato per Soccorso, Trasporto e Recupero Animale, supporto a più animali con razza/taglia/condizioni per ciascuno e gestione completa della lista animali nelle Impostazioni della Centrale Operativa.',
        scopes: ['centrale', 'admin'],
      },
      {
        gruppoLabel: 'Contabilità, Mezzi & Sedi GPS',
        testo: 'Sincronizzazione automatica dei luoghi/PIN GPS di sezione con la macrocategoria Sedi, selezione obbligatoria e visualizzazione esclusiva dei metodi di pagamento scelti sulle Note di Debito, destinatari multipli A: e CCN: su ricevute e note di debito, richieste di modifica/rimozione verso Admin/Tesoriere su documenti contabili e fatture tagliandi, regole Contabilità bloccate a Admin/Presidente e aggiornamento globale Codice Fiscale / Partita IVA.',
        scopes: ['tesoreria', 'mezzi', 'admin', 'direttivo'],
      },
    ],
  },
  {
    version: '5.6.3',
    dataPubblicazione: '2026-11-29',
    oraPubblicazione: '13:20',
    updatedAt: 1795987200000,
    titolo: 'Novità Aggiornamento App v5.6.3',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Servizi Autonomi Protezione Civile',
        testo: 'Quando un volontario avvia un Servizio Autonomo di Protezione Civile ora compare il riquadro Dati Protezione Civile (Numero di Segreteria Soup_RT ed Eventuale allerta meteo in corso), con le stesse regole di stampa e compilazione sui fogli PDF della Centrale Operativa.',
        scopes: ['volontario', 'centrale', 'admin'],
      },
      {
        gruppoLabel: 'Impostazioni per Ogni Macro Categoria',
        testo: 'Introdotta una sezione dedicata IMPOSTAZIONI in ciascuna macro categoria che raccoglie impostazioni, regole operative e notifiche esistenti con possibilità di aggiungerne di nuove, modificarle, attivarle/disattivarle o eliminarle.',
        scopes: ['admin', 'direttivo'],
      },
      {
        gruppoLabel: 'Accesso Riservato & Deleghe Macro Categorie',
        testo: 'La sezione Impostazioni di ogni macro categoria è accessibile solo ad Amministratore e Presidente, che possono delegare l’accesso ad altri soggetti solo se già abilitati alla stessa macro categoria.',
        scopes: ['admin', 'direttivo'],
      },
    ],
  },
  {
    version: '5.6.2',
    dataPubblicazione: '2026-11-29',
    oraPubblicazione: '13:05',
    updatedAt: 1795954000000,
    titolo: 'Novità Aggiornamento App v5.6.2',
    priorita: 'Ordinaria',
    changes: [
      {
        gruppoLabel: 'Prestazioni Cloud & Risparmio Traffico',
        testo: 'Ottimizzazione profonda dei collegamenti real-time Cloud Firestore (riduzione di circa l’85-90% delle letture giornaliere): i 12 canali audio della Radio VHF si attivano ora solo quando la radio o un gruppo è acceso e vengono scollegati automaticamente a riposo.',
        scopes: ['tutti'],
      },
      {
        gruppoLabel: 'Prestazioni Cloud & Risparmio Traffico',
        testo: 'Eliminati i polling superflui su smartphone, PC Centrale, Monitor Turni e Display Raspberry: ogni schermata ascolta solo i dati necessari e i dispositivi autenticati disconnettono automaticamente i canali pubblici ridondanti.',
        scopes: ['centrale', 'admin', 'direttivo', 'turni'],
      },
      {
        gruppoLabel: 'GPS & Batteria',
        testo: 'Ottimizzati gli heartbeat di presenza e il ping GPS dei Telefoni di Servizio quando il mezzo è fermo in sede, mantenendo invariato il tracciamento rapido in movimento.',
        scopes: ['tutti'],
      },
    ],
  },
  {
    version: '5.6.1',
    dataPubblicazione: '2026-11-29',
    oraPubblicazione: '12:45',
    updatedAt: 1795952800000,
    titolo: 'Novità Aggiornamento App v5.6.1',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Radio Live PTT & Audio',
        scopes: ['tutti'],
        testo:
          'Risolto il problema dell’audio muto nella Radio Live PTT su PC, Android e iPhone: abilitata la trasmissione anche per gli Operatori di Centrale autenticati tramite PIN, ampliato il buffer di ricezione per i pacchetti 4G/5G ed eliminata l’interruzione accidentale dei primi frammenti vocali in arrivo.',
      },
      {
        gruppoLabel: 'Notifiche Push & Test Radio',
        scopes: ['centrale', 'admin', 'tutti'],
        testo:
          'Risolto l’errore di autenticazione del pulsante Test Push su PC/Vercel (con rinnovo automatico del token) e migliorata l’attivazione delle notifiche Push VAPID su rete mobile con diagnostica chiara in caso di chiavi VAPID non ancora impostate sul server.',
      },
    ],
  },
  {
    version: '5.6.0',
    dataPubblicazione: '2026-11-29',
    oraPubblicazione: '11:15',
    updatedAt: 1795947300000,
    titolo: 'Novità Aggiornamento App v5.6.0',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Radio VHF/UHF, PTT & Messaggi Vocali',
        scopes: ['tutti'],
        testo:
          'Eliminati i ritardi alla pressione dei pulsanti Radio su PC, Android e Apple iPhone/iPad: attivazione canale, gruppi, PTT e pulsante Emergenza rispondono subito senza blocchi audio e con microfono pronto tra chiamate consecutive.',
      },
      {
        gruppoLabel: 'Radio VHF/UHF, PTT & Messaggi Vocali',
        scopes: ['tutti'],
        testo:
          'Messaggi vocali asincroni esportati in formato universale riproducibile correttamente anche su Apple iPhone/iPad (Safari) oltre che su Android e PC, con invio automatico affidabile al limite di 45 secondi.',
      },
      {
        gruppoLabel: 'Radio VHF/UHF, PTT & Messaggi Vocali',
        scopes: ['tutti'],
        testo:
          'Sincronizzazione live completa di chat radio, clip vocali, gruppi radio e squilli anche per i volontari autenticati con solo PIN e per i Telefoni di Servizio.',
      },
      {
        gruppoLabel: 'Walkie-Talkie Background & Notifiche Push',
        scopes: ['tutti'],
        testo:
          'Unificato il pannello Walkie-Talkie Background nella finestra Radio (rimosso il doppio banner) con stato di attivazione e Test Push immediati, messaggi di diagnostica chiari per iPhone/iPad e supporto completo ai Telefoni di Servizio.',
      },
      {
        gruppoLabel: 'Centrale Operativa & Emergenza Radio',
        scopes: ['centrale', 'admin'],
        testo:
          'Pulsante EMERGENZA ottimizzato anche per Apple iPhone/iPad: il microfono viene autorizzato subito al tocco e aperto automaticamente al termine dell’annuncio vocale senza blocchi del browser.',
      },
    ],
  },
  {
    version: '5.5.0',
    dataPubblicazione: '2026-11-28',
    oraPubblicazione: '12:30',
    updatedAt: 1795869000000,
    titolo: 'Novità Aggiornamento App v5.5.0',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Centrale Operativa & Telefoni di Servizio',
        scopes: ['centrale', 'admin'],
        testo:
          'Nuova scheda dedicata "Telefoni di Servizio" dentro Centro Direttivo ODV & RUNTS (visibile solo a chi ha accesso alla Centrale Operativa), completamente separata dall’Anagrafica Volontari, con PIN fisso non modificabile 0000 e abbinamento opzionale a Sede e Mezzo.',
      },
      {
        gruppoLabel: 'Centrale Operativa & Telefoni di Servizio',
        scopes: ['centrale', 'admin'],
        testo:
          'Invio copia servizi ai Telefoni di Servizio sia con selezione manuale dalla Centrale sia automatico quando la Centrale assegna un servizio al mezzo abbinato; i telefoni ricevono copia in sola lettura, trasmettono GPS live continuo e dispongono di Radio VHF/UHF completa.',
      },
      {
        gruppoLabel: 'Gestione Archivi & Backup per Categoria',
        scopes: ['centrale', 'admin', 'direttivo', 'mezzi', 'turni', 'tesoreria', 'bacheca', 'formazione', 'magazzino', 'soci'],
        testo:
          'Nuovo pulsante "Backup / Importa Categoria" dentro ognuna delle 10 macro categorie per esportare o ripristinare il backup JSON verificato della singola sezione senza toccare gli altri archivi.',
      },
      {
        gruppoLabel: 'Guida Installazione & Strumenti',
        scopes: ['tutti'],
        testo:
          'Nuova guida illustrata per scaricare e installare l’app su Apple iPhone e Android (sia da Google Chrome che da Safari), sempre consultabile con PDF scaricabile in Archivio Documenti & Procedure Operative (SOP-00) e dal menù Strumenti.',
      },
      {
        gruppoLabel: 'Strumenti di Test & Simulazione',
        scopes: ['centrale', 'admin'],
        testo:
          'Aggiunta la vista Google Chrome anche nella simulazione Apple iPhone accanto ad App PWA e Safari.',
      },
    ],
  },
  {
    version: '5.4.0',
    dataPubblicazione: '2026-11-28',
    oraPubblicazione: '01:30',
    updatedAt: 1795829444123,
    titolo: 'Novità Aggiornamento App v5.4.0',
    priorita: 'Importante',
    changes: [
      {
        gruppoLabel: 'Terminale Volontario & Operatività in Turno',
        scopes: ['volontario', 'centrale', 'admin'],
        testo:
          'Timbrature, conferme e orari missione, chilometri, rifornimenti, segnalazioni guasti e voti assembleari ora si sincronizzano subito anche con accesso tramite solo PIN (risolto il blocco "operazioni in coda").',
      },
      {
        gruppoLabel: 'Terminale Volontario & Operatività in Turno',
        scopes: ['volontario', 'centrale', 'admin'],
        testo:
          'Posizione GPS in tempo reale e Radio VHF/UHF (sia in ascolto che in trasmissione PTT) pienamente operative anche da smartphone autenticati con solo PIN.',
      },
      {
        gruppoLabel: 'Terminale Volontario & Operatività in Turno',
        scopes: ['volontario', 'centrale', 'admin'],
        testo:
          'Nuovo interruttore opzionale "Ascolto Radio Continuo in Turno" nel pannello Radio (spento di default per zero fruscii a riposo) e schermo mantenuto automaticamente attivo durante una missione in corso.',
      },
      {
        gruppoLabel: 'Bacheca & Notifiche',
        scopes: ['tutti'],
        testo:
          'Foto e documenti protetti allegati ai post in Bacheca ora si caricano su richiesta anche sugli smartphone dei volontari con accesso PIN.',
      },
      {
        gruppoLabel: 'Bacheca & Notifiche',
        scopes: ['tutti'],
        testo:
          'Notifiche Push estese anche ad assegnazione missioni, squillo Centrale e aggiornamenti turni, con soppressione automatica dei doppioni quando l’app è già aperta in primo piano.',
      },
      {
        gruppoLabel: 'Bacheca & Notifiche',
        scopes: ['tutti'],
        testo:
          'Nuovi avvisi automatici in Bacheca ad ogni aggiornamento app, personalizzati in base alle funzioni effettivamente visibili al tuo profilo.',
      },
      {
        gruppoLabel: 'Centrale Operativa',
        scopes: ['centrale', 'admin'],
        testo:
          'Stato personale "Loggato" reso più affidabile: rimane visibile durante l’intero turno anche con app in background e scade automaticamente dopo 18 ore senza attività per eliminare sessioni fantasma.',
      },
      {
        gruppoLabel: 'Centrale Operativa',
        scopes: ['centrale', 'admin'],
        testo:
          'Ricezione automatica in tempo reale dalla coda cloud di tutte le timbrature, conferme missione, rifornimenti e guasti inviati dagli equipaggi su smartphone.',
      },
      {
        gruppoLabel: 'Amministrazione & Sicurezza',
        scopes: ['admin'],
        testo:
          'Tutte le rotte email SMTP e Push ora operano con verifica lato server del chiamante, protezione CORS sui soli domini autorizzati e gestione credenziali esclusivamente tramite variabili d’ambiente.',
      },
      {
        gruppoLabel: 'Amministrazione & Sicurezza',
        scopes: ['admin'],
        testo:
          'Aggiornate e pubblicate le regole di sicurezza database a supporto di radio live, geolocalizzazione, media bacheca su richiesta e operazioni volontari verificate tramite PIN.',
      },
    ],
  },
];

export function compareSemver(a: string, b: string): number {
  const pa = String(a || '0.0.0')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function buildAccountReleaseContext(params: {
  accountId?: string | null;
  ruolo: 'volontario' | 'admin' | null;
  isAdmin: boolean;
  isOperatoreCentrale: boolean;
  isVolontarioAttivo: boolean;
  caricaConsiglioDirettivo?: string | null;
  sezioniAbilitate?: string[];
}): AccountReleaseContext {
  const scopes = new Set<ReleaseAudienceScope>();
  const isAuthenticated = Boolean(
    params.isAdmin ||
      params.isOperatoreCentrale ||
      params.isVolontarioAttivo ||
      (params.accountId && params.accountId.trim())
  );

  if (!isAuthenticated) {
    return {
      accountKey: '',
      scopes,
      audienceLabel: '',
      isAuthenticated: false,
    };
  }

  scopes.add('tutti');

  const caricaNorm = String(params.caricaConsiglioDirettivo || '').toLowerCase();
  const isDirettivo =
    params.isAdmin ||
    Boolean(
      caricaNorm &&
        (caricaNorm.includes('presidente') ||
          caricaNorm.includes('segretar') ||
          caricaNorm.includes('tesorier') ||
          caricaNorm.includes('consiglier') ||
          caricaNorm.includes('direttiv'))
    );

  if (params.isAdmin) {
    scopes.add('admin');
    scopes.add('centrale');
    scopes.add('direttivo');
    scopes.add('volontario');
    scopes.add('mezzi');
    scopes.add('turni');
    scopes.add('tesoreria');
    scopes.add('bacheca');
    scopes.add('formazione');
    scopes.add('magazzino');
    scopes.add('soci');
  } else {
    if (params.isVolontarioAttivo || params.ruolo === 'volontario') {
      scopes.add('volontario');
    }
    if (params.isOperatoreCentrale) {
      scopes.add('centrale');
      scopes.add('volontario');
    }
    if (isDirettivo) {
      scopes.add('direttivo');
    }
    if (caricaNorm.includes('tesorier')) {
      scopes.add('tesoreria');
    }
    const secSet = new Set((params.sezioniAbilitate || []).map((s) => String(s).toLowerCase()));
    if (secSet.has('centrale')) scopes.add('centrale');
    if (secSet.has('mezzi')) scopes.add('mezzi');
    if (secSet.has('turni')) scopes.add('turni');
    if (secSet.has('tesoreria')) scopes.add('tesoreria');
    if (secSet.has('bacheca')) scopes.add('bacheca');
    if (secSet.has('formazione')) scopes.add('formazione');
    if (secSet.has('magazzino')) scopes.add('magazzino');
    if (secSet.has('soci')) scopes.add('soci');
  }

  const labelParts: string[] = [];
  if (params.isAdmin) {
    labelParts.push('Amministratore');
  } else {
    if (params.isOperatoreCentrale || scopes.has('centrale')) labelParts.push('Operatore Centrale');
    if (isDirettivo && !params.isAdmin) labelParts.push('Direttivo');
    if (scopes.has('volontario') && labelParts.length === 0) labelParts.push('Volontario');
  }
  const audienceLabel = labelParts.join(' & ') || 'Volontario';

  const cleanAccountId = String(params.accountId || '').trim();
  const accountKey = cleanAccountId || (params.isAdmin ? 'admin-centrale-root' : 'anon');

  return {
    accountKey,
    scopes,
    audienceLabel,
    isAuthenticated: true,
  };
}

export function getAutoReleaseNotePostId(version: string): string {
  return `release-note-v${String(version || '').trim()}`;
}

export function buildPersonalizedReleaseBachecaPosts(
  ctx: AccountReleaseContext,
  dismissedIds: string[] = [],
  currentAppVersion: string = APP_VERSION
): ComunicazioneBacheca[] {
  if (!ctx.isAuthenticated || ctx.scopes.size === 0) return [];
  const dismissedSet = new Set(dismissedIds);
  const posts: ComunicazioneBacheca[] = [];

  for (const entry of APP_RELEASE_NOTES) {
    // Mostra solo versioni già rilasciate fino alla versione corrente installata
    if (compareSemver(entry.version, currentAppVersion) > 0) continue;

    const postId = getAutoReleaseNotePostId(entry.version);
    if (dismissedSet.has(postId)) continue;

    // Filtra rigorosamente le sole modifiche che questo specifico account può vedere/usare
    const visibleChanges = entry.changes.filter((item) =>
      item.scopes.some((scope) => ctx.scopes.has(scope))
    );

    // Se nessuna modifica di questa versione riguarda questo account, NON creare alcun post
    if (visibleChanges.length === 0) continue;

    // Raggruppa in ordine preservando i titoli di sezione leggibili
    const groupsOrder: string[] = [];
    const grouped = new Map<string, string[]>();
    for (const ch of visibleChanges) {
      const grp = ch.gruppoLabel || 'Novità per il tuo profilo';
      if (!grouped.has(grp)) {
        grouped.set(grp, []);
        groupsOrder.push(grp);
      }
      grouped.get(grp)!.push(ch.testo);
    }

    const lines: string[] = [
      `L'app Croce Oro Massa Carrara è stata aggiornata alla versione ${entry.version}.`,
      `Di seguito trovi le novità attive per il tuo profilo (${ctx.audienceLabel}):`,
    ];

    for (const grp of groupsOrder) {
      const items = grouped.get(grp) || [];
      if (groupsOrder.length > 1) {
        lines.push('', `▸ ${grp}`);
      } else {
        lines.push('');
      }
      for (const txt of items) {
        lines.push(`• ${txt}`);
      }
    }

    posts.push({
      id: postId,
      titolo: entry.titolo || `Novità Aggiornamento App v${entry.version}`,
      contenuto: lines.join('\n'),
      sezioneTargetId: 'tutte',
      sezioneTargetNome: `Profilo: ${ctx.audienceLabel}`,
      priorita: entry.priorita || 'Ordinaria',
      categoria: 'Comunicazione Generale',
      dataPubblicazione: entry.dataPubblicazione,
      oraPubblicazione: entry.oraPubblicazione,
      autore: `Aggiornamento App v${entry.version}`,
      autoreId: 'system-release-notes',
      attiva: true,
      evidenziata: false,
      updatedAt: entry.updatedAt,
      isAutoReleaseNote: true,
      releaseVersion: entry.version,
      releaseAudienceLabel: ctx.audienceLabel,
    });
  }

  return posts;
}

export function mergeComunicazioniConReleaseNotes(
  comunicazioni: ComunicazioneBacheca[],
  ctx: AccountReleaseContext,
  dismissedIds: string[] = [],
  currentAppVersion: string = APP_VERSION
): ComunicazioneBacheca[] {
  const realPosts = (comunicazioni || []).filter((c) => !c.isAutoReleaseNote);
  const autoPosts = buildPersonalizedReleaseBachecaPosts(ctx, dismissedIds, currentAppVersion);
  if (autoPosts.length === 0) return realPosts;
  const existingIds = new Set(realPosts.map((c) => c.id));
  const uniqueAuto = autoPosts.filter((p) => !existingIds.has(p.id));
  return [...uniqueAuto, ...realPosts];
}
