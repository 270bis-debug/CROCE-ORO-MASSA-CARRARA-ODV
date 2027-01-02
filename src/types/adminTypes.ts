// Definizione tipi di dati per il Portale Gestionale Amministratore (8 Macro Categorie)
// Croce Oro Massa Carrara OdV

import { TagliaVestiario } from '../data/vestiarioDocumenti';

// ---------------------------------------------------------------------------
// 1. MACRO CATEGORIA 2: REGISTRO TIMBRATURE & PRESENZE VOLONTARI
// ---------------------------------------------------------------------------
export interface TimbraturaVolontario {
  id: string;
  volontarioId: string;
  volontarioNome: string;
  qualifica: string;
  data: string; // YYYY-MM-DD
  dataUscita?: string; // YYYY-MM-DD (data effettiva di uscita, utile per turni notturni o storico)
  orarioIngresso: string; // HH:mm:ss
  orarioUscita?: string; // HH:mm:ss
  oreTotali?: number; // es. 6.5
  mezzoAssegnato?: string; // es. T4606
  sede: string; // Luogo autorizzato di timbratura ingresso (es. Sede Operativa Le Jare)
  sedeUscita?: string; // Luogo autorizzato di timbratura uscita (può essere diverso dalla sede di entrata)
  coordinateIngresso?: { lat: number; lng: number };
  coordinateUscita?: { lat: number; lng: number };
  modificataDaAdmin: boolean;
  dataUltimaModifica?: string;
  operatoreModifica?: string;
  corsoId?: string;
  lezioneId?: string;
  turnoId?: string;
  oreEMinuti?: string; // es. "2h 30m 15s"
  attivitaSvolta?: string; // Cosa sta facendo il volontario/operatore (turno, corso o descrizione manuale)
  tipoAttivita?: 'turno' | 'corso' | 'manuale';
  metodoTimbratura?: 'app' | 'nfc' | 'manuale'; // Origine timbratura: App/GPS, Lettore NFC Raspberry o inserimento manuale
  autoChiusuraNfc24h?: boolean; // True se ingresso NFC >24h senza uscita: rimosso dai presenti/display, ma orarioUscita resta vuoto e non conta mai nei conteggi presenze o sul file timbrature
  autoChiusuraNfc24hAt?: string; // Timestamp ISO interno della chiusura automatica presenza >24h
  autoChiusuraUscita12h?: boolean; // True se il volontario/dipendente non ha timbrato uscita entro 12h dalla fine del turno: uscita timbrata in automatico dal sistema e non idonea al conteggio ore regolarmente timbrate
  autoChiusuraUscita12hAt?: string; // Timestamp ISO della chiusura automatica uscita (+12h da fine turno)
  nonIdoneaConteggioOre?: boolean; // True se la timbratura è esclusa dal conteggio delle ore regolarmente timbrate
  raspberrySedeId?: string; // ID sede riconosciuta automaticamente tramite codice univoco Raspberry
  raspberryCodiceMascherato?: string; // Codice mascherato del Raspberry di sede che ha validato la timbratura NFC
  note?: string;
}

export type TipoLuogoTimbratura =
  | 'sede_operativa'
  | 'presidio_sanitario'
  | 'evento_manifestazione'
  | 'postazione_esterna'
  | 'sede'
  | 'presidio'
  | 'ospedale'
  | 'evento'
  | 'postazione_estiva'
  | 'corso_formazione'
  | 'altro';

export interface LuogoTimbratura {
  id: string;
  nome: string; // es. Sede Operativa Le Jare, Presidio Ospedaliero NOA, Stadio, Piazza Eventi, etc.
  codice?: string; // es. TIMB-01
  indirizzo?: string;
  coordinate: {
    lat: number;
    lng: number;
  };
  raggioMetri: number; // Raggio di ampiezza di validità della timbratura a discrezione dell'operatore (es. 20, 50, 100, 200, 500m)
  tipo?: TipoLuogoTimbratura;
  attivo: boolean;
  descrizione?: string;
  creatoDa?: string;
  dataCreazione?: string;
}

// ---------------------------------------------------------------------------
// 2. MACRO CATEGORIA 3: DATABASE MEZZI, MANUTENZIONE & MAGAZZINO MEZZI
// ---------------------------------------------------------------------------
export type TipologiaMezzoStandard =
  | 'Ambulanza Emergenza'
  | 'Ambulanza Trasporto'
  | 'Fuoristrada 4x4'
  | 'Pulmino Disabili'
  | 'Furgone Logistico'
  | 'Automedica';

export interface TipologiaMezzoItem {
  id: string;
  nome: string;
  descrizione?: string;
  flottaDefault?: 'vet' | 'pc' | 'tutte';
  icona?: string;
  predefinita?: boolean;
  dataCreazione?: string;
}

export interface MezzoFlotta {
  id: string;
  sigla: string; // es. T4606, T4609, T4613...
  targa: string; // es. FX829AB
  modello: string; // es. Fiat Ducato Maxi 2.3 Multijet
  annoImmatricolazione: number;
  tipo: string; // Collegato al catalogo Tipologie Mezzo (default: TipologiaMezzoStandard)
  tipologiaMezzoId?: string; // ID immutabile della Tipologia Mezzo per resilienza alle rinomine
  flotta: 'vet' | 'pc'; // Veterinario / Emergenza o Protezione Civile
  stato: 'Operativo' | 'Fuori Servizio' | 'In Manutenzione' | 'In Sanificazione';
  chilometraggioAttuale: number;
  capacitaSerbatoio?: number; // Capacità massima serbatoio carburante in litri
  sedeStazionamento: string; // es. Massa (Le Jare)
  sedeId?: string; // ID immutabile della Sede associativa per resilienza alle rinomine
  scadenzaRevisione: string; // YYYY-MM-DD
  scadenzaAssicurazione: string; // YYYY-MM-DD
  scadenzaBollo: string; // YYYY-MM-DD
  motivoFuoriServizio?: string;
  operatoreSegnalazione?: string;
  dataSegnalazione?: string;
  note?: string;
  fotoDataUrl?: string; // Foto del mezzo (compressa ad alta qualità)
  fotoNome?: string; // Nome originale della foto
  fotoGalleriaAssetId?: string; // Collegamento opzionale alla Galleria Foto Mezzi & Flotta
}

export type CategoriaDocumentoMezzo =
  | 'Libretto di Circolazione'
  | 'Assicurazione / Polizza'
  | 'Revisione'
  | 'Bollo'
  | 'Omologazione / Allestimento'
  | 'Manuale / Scheda Tecnica'
  | 'Altro Documento';

export interface DocumentoMezzoMeta {
  id: string;
  mezzoId: string;
  mezzoSigla: string;
  mezzoTarga?: string;
  mezzoModello?: string;
  categoria: CategoriaDocumentoMezzo;
  titolo: string;
  nomeFile: string;
  sizeBytes: number;
  note?: string;
  scadenza?: string; // YYYY-MM-DD opzionale
  createdAt: number;
  updatedAt: number;
  uploadedBy?: string;
}

export interface RicambioUtilizzatoManutenzione {
  articoloId: string;
  articoloCodice: string;
  articoloNome: string;
  quantita: number;
  unitaMisura: string;
  costoUnitario?: number;
  subtotale?: number;
}

export interface InterventoManutenzione {
  id: string;
  mezzoSigla: string;
  dataIntervento: string; // YYYY-MM-DD
  tipoIntervento: 'Tagliando Ordinario' | 'Revisione Ministeriale' | 'Freni / Dischi' | 'Pneumatici' | 'Riparazione Meccanica' | 'Allestimento Sanitario' | 'Sanificazione Straordinaria' | 'Altro';
  chilometraggioAlTagliando: number;
  officinaEsecutrice: string;
  costoTotale: number; // in euro
  descrizione: string;
  fatturaNumero?: string;
  eseguitoDa: string;
  scadenzaProssimoInterventoKm?: number;
  scadenzaProssimaData?: string;
  eseguitaInSede?: boolean;
  sedeEsecuzione?: string;
  ricambiUtilizzati?: RicambioUtilizzatoManutenzione[];
}

export interface DotazioneMagazzinoMezzo {
  id: string;
  mezzoSigla: string; // a quale mezzo è assegnato (oppure "Scorta Centrale")
  nomeOggetto: string; // es. "Bombola Ossigeno 5L", "Estintore Polvere 2kg", "Catene da Neve"
  categoria: string;
  matricola?: string;
  quantita: number;
  pressioneBar?: number; // per bombole O2
  dataScadenzaCollaudo?: string; // YYYY-MM-DD
  dataScadenzaRevisione?: string; // YYYY-MM-DD
  stato: 'Pronto all\'Uso' | 'Da Revisionare' | 'Scaricato' | 'In Collaudo';
  note?: string;
}

// Magazzino Mezzi: ricambi per tagliando, riparazioni, lampadine, olio motore, liquido refrigerante, ecc.
export interface ArticoloMagazzinoMezzi {
  id: string;
  codice: string;
  codiceArticolo?: string;
  nome: string; // es. "Olio Motore 5W-30 Sintetico", "Lampadina H7 12V 55W", "Liquido Refrigerante -35°C", "Filtro Olio Ducato"
  categoria:
    | 'Tagliando & Lubrificanti'
    | 'Illuminazione & Elettrico'
    | 'Freni & Sospensioni'
    | 'Filtri & Aria'
    | 'Liquidi & Additivi'
    | 'Riparazioni Varie'
    | 'Lubrificanti & Olio'
    | 'Liquidi & Refrigeranti'
    | 'Lampadine & Fusibili'
    | 'Filtri & Candele'
    | 'Freni & Pastiglie'
    | 'Tergicristalli & Spazzole'
    | 'Batterie & Elettrico';
  giacenza: number;
  quantitaGiacenza?: number;
  unitaMisura: 'Litri' | 'Pezzi' | 'Flaconi' | 'Kit' | 'Kg' | 'Coppie';
  scortaMinima: number;
  compatibilitaMezzi?: string;
  fornitore?: string;
  costoUnitario: number;
  prezzoUnitario?: number;
  ubicazioneScaffale?: string;
  note?: string;
  dataUltimoCarico?: string;
}

// ---------------------------------------------------------------------------
// 3. MACRO CATEGORIA 4: CONTABILITÀ, TESSERAMENTO & NOTE DI DEBITO
// ---------------------------------------------------------------------------
export interface TesseraAssociativa {
  id: string;
  numeroTessera: string; // es. "TO-2026/042"
  annoSociale: number;
  socioNome: string;
  socioCognome: string;
  socioCodiceFiscale: string;
  qualifica: 'Volontario Soccorritore' | 'Operatore Centrale' | 'Socio Sostenitore' | 'Socio Onorario';
  quotaVersata: number; // 5.00 o 10.00
  dataEmissione: string; // YYYY-MM-DD
  dataScadenza: string; // YYYY-MM-DD (es. 31/12/2026)
  stato: 'Attiva' | 'Rinnovata' | 'Annullata' | 'Scaduta';
  motivoAnnullamento?: string;
  ricevutaNumero?: string;
  timbroCartaceo?: boolean;
}

export interface ProprietarioImmobileData {
  nomeCognome: string;
  codiceFiscale: string;
  indirizzoResidenza: string;
}

export interface CategoriaCostoServizio {
  id: string;
  nome: string;
  unitaDefault?: string;
  descrizione?: string;
  predefinita?: boolean;
  dataCreazione?: string;
}

export interface TariffaCostoServizio {
  id: string;
  tipoVoce?: string;
  categoria?: string;
  siglaBreve: string;
  descrizioneSigla: string;
  nomeVoce: string;
  importoUnitario: number;
  unitaMisura: '€/km' | '€/servizio' | '€/ora' | '€ fisso' | string;
  attivo?: boolean;
  attiva?: boolean;
  note?: string;
}

export interface VoceNotaDiDebito {
  id: string;
  tariffaId?: string;
  siglaBreve?: string;
  sigla?: string;
  descrizioneSigla?: string;
  descrizioneVoce?: string;
  descrizione?: string;
  quantita: number;
  unitaMisura?: string;
  unita?: string;
  prezzoUnitario: number;
  subtotale?: number;
  totaleRiga?: number;
  editabile?: boolean;
  modificabile?: boolean;
  completamenteEditabile?: boolean;
}

export interface MetodoPagamentoSelezionatoNota {
  id: string;
  etichetta: string;
  tipo?: 'banca' | 'posta' | 'assegno' | 'contanti' | 'custom' | string;
  intestatario?: string;
  iban?: string;
  ccPostale?: string;
  dettagli?: string;
}

export type CategoriaContabilitaVeterinaria = 'privati' | 'enti_istituzioni' | 'escluso';

export interface NotaDiDebito {
  id: string;
  numeroProgressivo: string; // es. "ND-2026/001"
  dataEmissione: string; // YYYY-MM-DD
  debitoreIntestatario: string; // es. "Azienda USL Toscana Nord Ovest"
  partitaIvaCodiceFiscale: string;
  indirizzoDebitore: string;
  telefonoDebitore?: string;
  emailDestinatario?: string;
  emailNonDisponibile?: boolean; // Dichiarazione di non possesso indirizzo email al momento dell'emissione
  destinatariEmailAggiuntivi?: string[];
  destinatariCcnAggiuntivi?: string[];
  pecDestinatario?: string;
  pecNonDisponibile?: boolean; // Dichiarazione di non possesso indirizzo PEC al momento dell'emissione
  causale: string; // es. "Servizio Trasporto Paziente Dializzato codice ORO-412"
  codiceServizioRiferimento?: string;
  servizioCollegatoId?: string;
  kmPercorsiServizio?: number;
  oreImpiegoServizio?: number;
  vociDettaglio?: VoceNotaDiDebito[];
  imponibileLordo?: number;
  scontoTipo?: 'nessuno' | 'percentuale' | 'fisso';
  scontoValore?: number;
  scontoImportoCalcolato?: number;
  scontoDescrizione?: string;
  datiProprietarioImmobile?: ProprietarioImmobileData;
  proprietarioImmobile?: ProprietarioImmobileData;
  importoTotale: number; // in euro
  scadenzaPagamento: string; // YYYY-MM-DD
  metodoPagamento: string; // Riepilogo testuale del/i metodo/i selezionato/i
  metodiPagamentoSelezionati?: MetodoPagamentoSelezionatoNota[]; // Uno o più metodi esplicitamente selezionati all'emissione (minimo 1)
  contoAccredito?: 'Credit Agricole' | 'Poste Italiane' | 'Altro' | string;
  ibanAccredito?: string;
  ccPostaleAccredito?: string;
  stato: 'Emessa' | 'Sollecitata' | 'Saldata' | 'Annullata';
  dataIncasso?: string;
  operatoreEmissione: string;
  categoriaContabilitaVeterinaria?: CategoriaContabilitaVeterinaria;
  note?: string;
}

export interface RicevutaContabile {
  id: string;
  numeroProgressivo: string; // es. "RIC-2026/001"
  dataEmissione: string; // YYYY-MM-DD
  tipologia:
    | 'Erogazione Liberale / Donazione'
    | 'Rimborso Spese'
    | 'Contributo Associativo / Evento'
    | 'Quietanza di Pagamento'
    | 'Altra Ricevuta'
    | string;
  intestatario: string;
  codiceFiscalePartitaIva: string;
  indirizzoIntestatario: string;
  telefonoIntestatario?: string;
  emailDestinatario?: string;
  emailNonDisponibile?: boolean; // Dichiarazione di non possesso indirizzo email al momento dell'emissione
  destinatariEmailAggiuntivi?: string[];
  destinatariCcnAggiuntivi?: string[];
  pecDestinatario?: string;
  pecNonDisponibile?: boolean; // Dichiarazione di non possesso indirizzo PEC al momento dell'emissione
  causale: string;
  codiceServizioRiferimento?: string;
  servizioCollegatoId?: string;
  servizioCollegatoData?: string;
  categoriaContabilitaVeterinaria?: CategoriaContabilitaVeterinaria;
  servizioCollegatoMezzo?: string;
  aggiornaServizioArchivio?: boolean;
  importoTotale: number;
  metodoPagamento: string;
  contoAccredito?: string;
  ibanAccredito?: string;
  ccPostaleAccredito?: string;
  stato: 'Emessa' | 'Annullata';
  motivoAnnullamento?: string;
  operatoreEmissione: string;
  note?: string;
  createdAt?: number;
  origineDocumento?: 'standard' | 'vestiario_cauzione';
  volontarioCollegatoId?: string;
  dettagliCapiVestiario?: string[];
}

export interface MovimentoAltreEntrateUscite {
  id: string;
  data: string; // YYYY-MM-DD
  tipo: 'entrata' | 'uscita';
  descrizione: string;
  categoria?: string;
  importo: number;
  metodoPagamento: string;
  riferimentoDocumento?: string;
  controparte?: string;
  note?: string;
  operatoreRegistrazione?: string;
  createdAt?: number;
}

export interface VoceCostoGestione {
  id: string;
  data: string; // YYYY-MM-DD
  tipo: 'uscita' | 'entrata'; // Default 'uscita' (costo), opzionale 'entrata' (rimborso/storno/contributo)
  descrizione: string;
  categoria: string; // es. Utenze, Affitto/Sede, Assicurazioni, Carburante, Manutenzione, Cancelleria, Consulenze, Altro
  importo: number;
  metodoPagamento: string;
  fornitore?: string;
  numeroDocumento?: string;
  note?: string;
  operatoreRegistrazione?: string;
  rifornimentoId?: string;
  origineAutomatica?: 'rifornimento_carburante';
  createdAt?: number;
}

export type StatoScadenzaFiscale = 'Aperta' | 'Chiusa' | 'Annullata';

export type CategoriaScadenzaFiscaleODV =
  | 'RUNTS & Bilancio'
  | '5 per Mille'
  | 'Trasparenza'
  | 'Fiscale & Tributi'
  | 'Dipendenti & Collaboratori'
  | 'Altro';

export interface ScadenzaFiscaleODV {
  id: string;
  titolo: string;
  descrizione: string;
  categoria: CategoriaScadenzaFiscaleODV;
  dataScadenza: string; // YYYY-MM-DD
  ricorrenzaAnnuale?: boolean;
  attiva: boolean; // attivabile / disattivabile di volta in volta
  stato: StatoScadenzaFiscale; // 'Aperta' | 'Chiusa' | 'Annullata'
  giorniPreavvisoCustom?: number[]; // se definito, sovrascrive i giorni default [60, 30, 15]
  riferimentoNormativo?: string;
  note?: string;
  notificheInviate?: Record<string, string>; // es. { "60": "2026-05-01" }
  predefinita?: boolean;
  creataDa?: string;
  aggiornataIl?: string;
}

export interface ConfigScadenzeFiscaliODV {
  giorniPreavvisoDefault: number[]; // Default: [60, 30, 15]
  destinatariDefault: Array<'presidente' | 'tesoriere' | 'segretario'>;
  updatedAt?: number;
  updatedBy?: string;
}

// ---------------------------------------------------------------------------
// 4. MACRO CATEGORIA 5: DATABASE FORMAZIONE / CORSI
// ---------------------------------------------------------------------------
export interface AulaFormazione {
  id: string;
  nome: string; // es. "Aula Magna Sede Ronchi"
  codice?: string; // es. "AULA-01"
  sedeRiferimentoId?: string;
  sedeRiferimentoNome?: string;
  indirizzo: string;
  coordinate: {
    lat: number;
    lng: number;
  };
  raggioMetri: number; // default 150m
  capienza?: number;
  attiva: boolean;
  note?: string;
  creataDa?: string;
  dataCreazione?: string;
}
export type TipologiaCorso =
  | 'Seminario PSV'
  | 'Formazione PSV'
  | 'Seminario Autisti'
  | 'BLSD'
  | 'Protezione Civile Corso 0'
  | 'Protezione Civile Corso Base';

export interface LezioneCorso {
  id: string;
  numero: number; // 1 .. 20
  titolo?: string; // es. "Incontro 1: Principi generali e normativa benessere animale"
  data: string; // YYYY-MM-DD
  orarioInizio: string; // HH:mm
  orarioFine: string; // HH:mm
  ore: number; // Durata ore lezione
  sedeSvolgimentoTipo?: 'sezione_salvata' | 'aula_formazione' | 'altro';
  sedeSvolgimentoSedeId?: string;
  aulaFormazioneId?: string;
  aulaFormazioneNome?: string;
  raggioMetriTimbratura?: number;
  sedeNome: string; // es. "Sede Legale Ronchi - Aula Magna" o "Polo Didattico Carrara"
  indirizzoCompleto: string;
  coordinate: {
    lat: number;
    lng: number;
  };
  docente?: string;
  note?: string;
}

export interface CorsoFormazione {
  id: string;
  codiceCorso: string; // es. "PSV-2026-01" o "CORSO-BLSD-2026-01"
  titolo: string; // es. "TUTELA, SOCCORSO E BENESSERE ANIMALE"
  sottotitolo?: string; // es. "“Dal Soccorso alla tutela degli animali”"
  tipologia: TipologiaCorso;
  descrizione: string;
  docenteFormatore: string;
  enteAccreditato: string; // es. "Regione Toscana / ANPAS"
  sedeCorso: string; // Sede organizzatrice principale
  dataInizio: string; // YYYY-MM-DD
  dataFine: string; // YYYY-MM-DD
  orarioInizioLezione?: string; // HH:mm
  orarioFineLezione?: string; // HH:mm
  oreTotali: number;
  oreMinimeFrequenza: number;
  percentualeMinimaPresenza?: number; // es. 80 (%)
  massimoPartecipanti: number;
  stato: 'Programmato' | 'In Corso' | 'Concluso' | 'Annullato';
  // Destinatari del corso per sezioni operative territoriali
  sezioniDestinatarieIds?: string[];
  sezioniDestinatarieNomi?: string[];
  // Sede di svolgimento predefinita per timbratura GPS
  sedeSvolgimentoTipo?: 'sezione_salvata' | 'aula_formazione' | 'altro';
  sedeSvolgimentoSedeId?: string;
  aulaFormazioneId?: string;
  aulaFormazioneNome?: string;
  raggioMetriTimbratura?: number;
  indirizzoCompleto?: string;
  coordinate?: {
    lat: number;
    lng: number;
  };
  // Link dedicato per timbratura partecipanti esterni senza account (nome, cognome, telefono)
  linkTimbraturaEsterniToken?: string;
  linkTimbraturaEsterniAttivo?: boolean;
  linkTimbraturaEsterniCreatoIl?: string;
  // Programma fino a 20 lezioni in giorni, orari e sedi diverse
  lezioni?: LezioneCorso[];
  // Mansione operativa rilasciata automaticamente al superamento del corso/esame
  mansioneRilasciata?: string;
  // Se è previsto un esame finale di valutazione
  prevedeEsame?: boolean;
  // Mansione prerequisito che il volontario deve già possedere per accedere al corso
  mansionePrerequisito?: string;
  iscritti: PartecipanteCorso[];
}

export interface DatiTimbraturaGPSCorso {
  orario: string; // HH:mm
  data: string; // YYYY-MM-DD
  coordinate?: { lat: number; lng: number };
  distanzaMetri?: number;
  confermata?: boolean;
}

export interface TimbraturaLezioneGPS {
  lezioneId: string;
  lezioneNumero: number;
  data: string;
  timbraturaEntrata?: DatiTimbraturaGPSCorso | string;
  timbraturaUscita?: DatiTimbraturaGPSCorso | string;
  sedeLezioneNome?: string;
  distanzaEntrataMetri?: number;
  distanzaUscitaMetri?: number;
  oreFrequentate?: number; // ore decimali, es. 2.5
  minutiFrequentati?: number; // minuti effettivi calcolati, es. 150
  oreEMinutiTesto?: string; // es. "2h 30m"
  confermata?: boolean;
}

export interface PartecipanteCorso {
  volontarioId: string;
  volontarioNome: string;
  qualifica: string;
  oreFrequentate: number; // ore totali calcolate
  minutiFrequentatiTotali?: number; // minuti totali calcolati
  oreEMinutiTesto?: string; // es. "5h 15m"
  esito: 'Iscritto' | 'In Frequenza' | 'Idoneo / Superato' | 'Non Idoneo' | 'Ritirato';
  // Esito esame specifico se il corso prevede esame finale
  esitoEsame?: 'Superato' | 'Non Superato' | 'In Attesa Esame' | 'Non Previsto';
  votoEsame?: string | number;
  mansioneAssegnataAutomatica?: boolean;
  tipoAttestato?: 'partecipazione' | 'idoneita';
  numeroAttestato?: string; // es. "GEV-099" per Seminario PSV, "AUT-PART-001" per Seminario Autisti
  dataRilascioAttestato?: string;
  luogoRilascioAttestato?: string; // es. "Massa", "Carrara"
  scadenzaBrevetto?: string; // es. +2 anni per BLSD
  // Timbrature GPS presenza per singola lezione
  timbratureLezioni?: TimbraturaLezioneGPS[];
  // Timbrature generali o prima lezione
  timbraturaEntrata?: DatiTimbraturaGPSCorso | string;
  timbraturaUscita?: DatiTimbraturaGPSCorso | string;
  // Partecipante esterno senza account (timbratura tramite link condiviso -> evidenziato in viola)
  isEsterno?: boolean;
  telefonoEsterno?: string;
  origineIscrizione?: 'account' | 'link_esterno';
  // Valori personalizzati salvati per eventuali campi custom degli attestati PDF prestampati
  valoriCampiAttestato?: Record<string, string>;
}

export type SorgenteCampoAttestato =
  | 'manuale'
  | 'data_inizio_corso'
  | 'data_fine_corso'
  | 'sede_corso'
  | 'titolo_corso'
  | 'ore_corso'
  | 'docente_corso'
  | 'codice_corso'
  | 'ente_accreditato';

export interface PosizioneCampoPdfPrestampato {
  xPercent: number; // 0..100 da sinistra
  yPercent: number; // 0..100 dall'alto
  fontSize: number; // pt (es. 10..36)
  align: 'left' | 'center' | 'right';
  bold: boolean;
  uppercase?: boolean;
  colorHex?: string; // es. '#000000' o '#1d1a60'
  prefisso?: string; // es. 'MATRICOLA: ' oppure ''
  sfondoBianco?: boolean; // opzionale: rettangolo bianco dietro al testo se il prestampato ha un segnaposto
}

export type FormatoDataCampoAttestato = 'gg_mm_aaaa' | 'gg_mm' | 'gg';

export interface AssetGalleriaAttestati {
  id: string;
  nome: string;
  dataUrl: string; // immagine compressa automaticamente per attestati PDF
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  createdAt: number;
  updatedAt: number;
  updatedBy?: string;
}

export type AssetGalleriaMedia = AssetGalleriaAttestati;

export interface PrestampatoAttestatoArchivio {
  id: string;
  fileName: string; // nome originale del file PDF pulito (senza personalizzazioni)
  nomeNormalizzato: string; // fileName.trim().toLowerCase() per deduplica automatica
  slug: string; // chiave file su server / IndexedDB
  fileSize: number;
  tipologiaOrigine?: TipologiaCorso | string;
  pdfBase64Inline?: string; // solo se compatto per fallback/cloud
  createdAt: number;
  updatedAt: number;
  updatedBy?: string;
}

export interface CampoPersonalizzatoAttestato extends PosizioneCampoPdfPrestampato {
  id: string;
  etichetta: string; // es. 'Data Inizio Corso', 'Data Fine Corso', 'Sede Operativa', 'Logo Ente'
  obbligatorio: boolean;
  sorgente: SorgenteCampoAttestato;
  tipoInput?: 'testo' | 'data' | 'immagine';
  formatoData?: FormatoDataCampoAttestato; // solo giorno, giorno+mese, giorno+mese+anno
  galleriaAssetId?: string; // ID immagine selezionata dalla Galleria Loghi & Foto Attestati
  larghezzaMm?: number; // larghezza massima in mm (per campi immagine)
  altezzaMm?: number; // altezza massima in mm (per campi immagine)
  valorePredefinito?: string; // valore di fallback se il dato non è presente sul corso/partecipante
  valoreAnteprima?: string; // valore di prova visualizzato nell'editor
}

export interface PosizioneLogoPdfPrestampato {
  abilitato: boolean;
  xPercent: number; // 0..100 da sinistra (centro orizzontale)
  yPercent: number; // 0..100 dall'alto (centro verticale)
  larghezzaMm: number; // larghezza massima in mm
  altezzaMm: number; // altezza massima in mm
  sfondoBianco?: boolean; // opzionale: rettangolo bianco dietro il logo
}

export interface ModelloAttestatoCategoria {
  tipologia: TipologiaCorso;
  attivo: boolean; // true = usa il PDF prestampato caricato per questa categoria
  fileName?: string;
  fileSize?: number;
  pdfSlug?: string; // chiave file sul server (es. 'seminario-psv')
  hasPdfFile?: boolean; // true se esiste un file PDF caricato
  pdfBase64Inline?: string; // opzionale se il PDF è compatto (<350KB) per fallback/cloud
  updatedAt: number;
  updatedBy?: string;
  // Numerazione progressiva matricola per categoria
  prefissoMatricola: string; // es. 'GEV-', 'AUT-PART-', 'BLSD-', ecc. (modificabile, anche vuoto)
  cifrePadding: number; // es. 3 -> 001, 099, 100
  prossimoProgressivo: number; // si incrementa automaticamente di +1 ad ogni rilascio; sempre modificabile manualmente
  progressivoImpostatoManualmente?: boolean; // se true rispetta rigorosamente prossimoProgressivo senza ricalcoli max
  ultimoNumeroEmesso?: string; // es. 'GEV-099'
  // Luogo e formato data di rilascio
  luogoRilascioDefault?: string; // se vuoto usa la città prevalente del corso
  formatoDataLuogo?: 'con_li' | 'virgola'; // 'Massa, lì 19/11/2026' vs 'Massa, 19/11/2026'
  // Posizionamento dei 3 campi base compilati sul prestampato
  campoNomeCognome: PosizioneCampoPdfPrestampato;
  campoDataLuogo: PosizioneCampoPdfPrestampato;
  campoMatricola: PosizioneCampoPdfPrestampato;
  // Logo automatico della sezione che ha ospitato più lezioni
  campoLogoSezione?: PosizioneLogoPdfPrestampato;
  // Campi aggiuntivi personalizzabili (obbligatori o opzionali)
  campiPersonalizzati?: CampoPersonalizzatoAttestato[];
}

// ---------------------------------------------------------------------------
// 5. MACRO CATEGORIA 6: GESTIONE MAGAZZINO VESTIARIO ED ATTREZZATURE
// ---------------------------------------------------------------------------
export type ChiaveVestiarioAccount =
  | 'tshirt'
  | 'felpa'
  | 'pile'
  | 'pantaloni'
  | 'giubbetto'
  | 'giubbottoInvernale'
  | 'dpi';

export interface ArticoloVestiarioMagazzino {
  id: string;
  codiceArticolo: string;
  nome: string; // es. "Giacca Alta Visibilità 4 Stagioni"
  categoria: 'Giacche & Giubbotti' | 'Pantaloni Soccorso' | 'Polo & T-Shirt' | 'Felpe & Pile' | 'Calzature Antinfortunistiche' | 'DPI & Caschi';
  taglia: TagliaVestiario | string;
  giacenzaAttuale: number;
  scortaMinima: number;
  prezzoUnitarioFornitore?: number;
  cauzione?: number; // Eventuale deposito cauzionale previsto per il singolo articolo (€)
  chiaveVestiarioAccount?: ChiaveVestiarioAccount;
  fornitore?: string;
  ubicazioneScaffale: string;
}

export interface AttrezzaturaOperativa {
  id: string;
  codice: string; // es. "ATTR-RAD-04"
  nome: string; // es. "Radio Ricetrasmittente DMR Motorola DP4800"
  categoria: 'Telecomunicazioni & Radio' | 'Presidi Sanitari & Zaini' | 'Immobilizzazione (Spinali/Collari)' | 'Attrezzature Veterinarie' | 'Protezione Civile & Idrovore' | 'Illuminazione & Gruppi Elettrogeni';
  matricola: string;
  quantita: number;
  ubicazione: string; // es. "Magazzino Centrale Massa", "Sede Carrara", "A Bordo Mezzo T4609"
  stato: 'Operativa al 100%' | 'In Uso' | 'In Manutenzione' | 'Da Revisionare' | 'Dismessa';
  dataUltimaRevisione?: string;
  dataProssimaScadenzaRevisione?: string;
  assegnataA?: string;
  note?: string;
}

export interface MovimentoMagazzino {
  id: string;
  data: string; // YYYY-MM-DD HH:mm
  tipo: 'Carico Fornitore' | 'Scarico / Assegnazione' | 'Reso a Magazzino' | 'Dismissione / Danneggiato';
  articoloNome: string;
  quantita: number;
  destinatarioOOrigine: string; // es. "Volontario In Servizio" o "Fornitore Siggi Group"
  operatore: string;
  note?: string;
  ultimaModificaDa?: string;
  ultimaModificaIl?: string;
  motivoModifica?: string;
}

// ---------------------------------------------------------------------------
// 6. MACRO CATEGORIA 7: DATABASE ANAGRAFICHE SEDI ASSOCIATIVE
// ---------------------------------------------------------------------------
export interface ContoCorrenteSede {
  id: string;
  banca: string; // es. "POSTE ITALIANE" o "Credit Agricole"
  iban: string; // es. "IT40P0760113600001007035676" o "IT79M0623024500000046980317"
  intestatario: string; // "CROCE ORO MASSA CARRARA ODV"
  numeroConto?: string; // es. C/C postale "00001007035676"
  tipo?: 'postale' | 'bancario';
  note?: string;
}

export interface TipologiaSedeItem {
  id: string;
  nome: string;
  descrizione?: string;
  icona?: string;
  predefinita?: boolean;
  dataCreazione?: string;
}

export interface SedeAssociativaCompleta {
  id: string;
  codice: string; // es. "SEDE-MASSA-LEJARE"
  nome: string;
  tipologia:
    | 'Sede Legale & Territoriale'
    | 'Sede Operativa H24 & Centrale'
    | 'Sezione Territoriale'
    | 'Polo Logistico & Magazzino'
    | 'Postazione Convenzionata 118'
    | (string & {});
  indirizzoCompleto: string;
  comune: string;
  cap: string;
  provincia: string;
  telefonoFisso: string;
  cellulareEmergenza: string;
  email: string;
  pec?: string;
  responsabileSede: string;
  telefonoResponsabile: string;
  mezziAssegnati: string[]; // es. ["T4606", "T4609", "T4613"]
  dotazioniLocali: string[]; // es. ["Centrale Radio Fissa", "Defibrillatore DAE", "Posto Riposo Equipaggi", "Box Coperto Ambulanze", "Locale Magazzino"]
  orariOperativita: string; // es. "H24 7 giorni su 7"
  note?: string;
  coordinate: {
    lat: number;
    lng: number;
  };
  /** Raggio del pin geografico / area GPS della singola sede o sezione espresso in metri */
  raggioMetri?: number;
  // Coordinate Bancarie e Postali ufficiali dell'Associazione
  intestatarioConti?: string;
  bancaPoste?: string;
  ibanPoste?: string;
  ccPostale?: string;
  bancaAppoggio?: string;
  ibanBanca?: string;
  contiCorrenti?: ContoCorrenteSede[];
  // Configurazione Wi-Fi associativo della singola sezione per Raspberry Pi (privata, MAI pubblicata su board pubbliche)
  wifiSsid?: string;
  wifiPassword?: string;
  wifiSicurezza?: 'WPA-PSK' | 'SAE' | 'NONE';
  wifiCountry?: string;
  // Riconoscimento automatico Raspberry Pi di sede + Lettore NFC (codice segreto privato, solo hash pubblicato sui display)
  raspberryCodiceSede?: string;
  raspberryCodiceHash?: string;
  raspberryNfcAttivo?: boolean;
  raspberryNfcModalitaLettore?: 'entrambi' | 'hid_usb' | 'pcsc_usb';
  // Logo grafico della singola sezione (usato automaticamente negli attestati PDF)
  logoSezioneBase64?: string;
  logoSezioneNome?: string;
  logoSezioneUpdatedAt?: number;
}

// ---------------------------------------------------------------------------
// 7. MACRO CATEGORIA 8: CALENDARIO TURNI DI TUTTE LE SEDI OPERATIVE
// ---------------------------------------------------------------------------
export type RuoloTurno =
  | 'autista'
  | 'caposervizio'
  | 'soccorritore2'
  | 'terzoSoccorritore'
  | 'operatoreCentrale'
  | 'centralinista'
  | 'osservatore';

export interface CandidaturaTurno {
  id: string;
  volontarioId: string;
  volontarioNome: string;
  qualificaVolontario?: string;
  ruoloRichiesto: RuoloTurno;
  stato: 'In Attesa' | 'Approvato' | 'Rifiutato';
  dataRichiesta: string; // ISO string o formato data ora
  approvatoDa?: string; // nome operatore di centrale o admin che ha validato
  dataDecisione?: string;
  durataParziale?: boolean; // true se disponibilità con durata inferiore al turno
  orarioInizioParziale?: string; // HH:mm
  orarioFineParziale?: string; // HH:mm
  note?: string;
}

export interface NotificheUtenteTipoTurno {
  volontarioId: string;
  volontarioNome?: string;
  suRichiestaTurno: boolean; // quando un volontario chiede di segnarsi di turno
  suFoglioServizio: boolean; // quando un volontario inserisce un foglio di servizio
  suCancellazioneTurno: boolean; // quando un volontario si cancella dal turno
}

export interface RegoleStrumentiTipoTurno {
  // Notifiche configurabili per singolo utente con accesso al database Turni
  notificheAbilitate: boolean;
  notifichePerUtente: NotificheUtenteTipoTurno[];
  destinatariNotifiche?: NotificheUtenteTipoTurno[];
  // Auto-cancellazione volontario dal turno
  consentiAutoCancellazioneVolontario: boolean;
  orePreavvisoCancellazione: number; // ore minime di preavviso prima dell'inizio del turno
  // Comportamento modifica orario
  annullaDisponibilitaSuModificaOrario: boolean;
  // Approvazione disponibilità
  richiedeApprovazioneStaffODirettivo: boolean;
  // Durata parziale
  consentiDisponibilitaDurataInferiore: boolean;
  // Nascondere dipendenti ai volontari nel calendario
  nascondiDipendentiAiVolontari: boolean;
  // Visibilità dei turni: cessione/scambio e modalità monitor
  consentiPropostaCessioneOScambio: boolean;
  visibileInModalitaMonitor: boolean;
}

export interface PropostaScambioTurno {
  id: string;
  turnoId: string;
  tipo?: 'cessione' | 'scambio';
  modalita?: 'cessione' | 'scambio';
  ruolo?: RuoloTurno;
  ruoloProponente?: RuoloTurno;
  proponenteId: string;
  proponenteNome: string;
  destinatarioId: string;
  destinatarioNome: string;
  turnoContropartitaId?: string;
  turnoContropartitaLabel?: string;
  ruoloContropartita?: RuoloTurno;
  turnoDestinatarioId?: string;
  turnoDestinatarioDescrizione?: string;
  ruoloDestinatario?: RuoloTurno;
  stato:
    | 'In Attesa Collega'
    | 'In Attesa Approvazione Responsabile'
    | 'Approvato'
    | 'Approvata'
    | 'Rifiutato Collega'
    | 'Rifiutata Collega'
    | 'Rifiutato Responsabile'
    | 'Rifiutata Responsabile';
  dataProposta?: string;
  dataRichiesta?: string;
  dataRispostaCollega?: string;
  approvatoDa?: string;
  approvataDa?: string;
  dataApprovazione?: string;
  dataDecisioneResponsabile?: string;
  note?: string;
}

export interface MansioneTipoTurno {
  id: string; // ID univoco della mansione (es. 'ruolo-autista' o ID dal catalogo Mansioni & Competenze)
  nome: string; // Nome visualizzato della mansione
  emoji?: string; // Emoji / icona della mansione
  ruoloTurno?: RuoloTurno; // Mappatura opzionale ai ruoli base equipaggio
  mansioneCatalogoId?: string; // Riferimento opzionale al catalogo Gestione Volontari -> Mansioni & Competenze
  categoria?: string; // Categoria mansione
  minimo: number; // Numero minimo di persone (>= 0; se 0 la mansione è facoltativa e non blocca la copertura del turno)
  massimo: number; // Numero massimo di persone (>= max(1, minimo))
}

export interface TipoTurnoConfig {
  id: string;
  nome: string;
  descrizione?: string;
  icona?: string;
  mansioniObbligatorie: MansioneTipoTurno[];
  regoleStrumenti?: RegoleStrumentiTipoTurno;
  dataCreazione?: string;
  predefinito?: boolean;
}

export interface TurnoSedeOperativa {
  id: string;
  serieId?: string; // Identificativo condiviso tra i turni creati come serie ripetuta
  sedeId: string;
  sedeNome: string;
  /** ID delle sezioni i cui volontari sono destinatari/abilitati per questo turno (se assente, usa [sedeId]) */
  sezioniVolontariDestinatariIds?: string[];
  /** ID delle bacheche/tabelloni di sezione su cui visualizzare questo turno (se assente, usa [sedeId]) */
  sezioniBachecaVisibilitaIds?: string[];
  /** Luogo GPS designato per la timbratura di entrata del turno (opzionale) */
  luogoTimbraturaEntrataId?: string;
  luogoTimbraturaEntrataNome?: string;
  /** Luogo GPS designato per la timbratura di uscita del turno (opzionale; se omesso ma entrata è impostata, coincide con entrata) */
  luogoTimbraturaUscitaId?: string;
  luogoTimbraturaUscitaNome?: string;
  nomeTurno?: string; // Nome del turno (obbligatorio e sempre editabile)
  tipoTurnoId?: string; // ID del Tipo di Turno selezionato dalla sottosezione Tipi di Turni
  tipoTurnoNome?: string; // Nome del Tipo di Turno selezionato
  mansioniRichieste?: MansioneTipoTurno[]; // Mansioni previste dal tipo turno con numero minimo (>= 0) e massimo
  data: string; // YYYY-MM-DD
  fasciaOraria: 'Mattina (08:00 - 14:00)' | 'Pomeriggio (14:00 - 20:00)' | 'Notte (20:00 - 08:00)' | 'Reperibilità H24' | 'Servizio Ordinario Programmato' | string;
  orarioInizio: string; // HH:mm
  orarioFine: string; // HH:mm
  mezzoAssegnato?: string; // es. T4606
  statoCopertura: 'Coperto' | 'Parziale' | 'Scoperto';
  capoServizioBadge?: { id: string; nome: string }; // Badge Capo Servizio assegnabile a qualsiasi volontario segnato nel turno (indipendentemente dalla mansione)
  autista?: { id: string; nome: string };
  caposervizio?: { id: string; nome: string }; // Legacy: mantenuto solo per retrocompatibilità turni storici
  soccorritore2?: { id: string; nome: string };
  terzoSoccorritore?: { id: string; nome: string };
  operatoreCentrale?: { id: string; nome: string };
  centralinista?: { id: string; nome: string };
  osservatore?: { id: string; nome: string };
  richiesteIscrizione?: CandidaturaTurno[];
  proposteScambio?: PropostaScambioTurno[];
  orarioModificatoAvviso?:
    | string
    | {
        vecchioOrario: string;
        nuovoOrario: string;
        dataModifica: string;
        exPartecipanti: string[];
      };
  visibileInModalitaMonitor?: boolean;
  checklistObbligatoria?: boolean; // Default true (sempre obbligatoria); se false, annulla l'obbligatorietà della checklist per questo turno
  note?: string;
}

// ---------------------------------------------------------------------------
// 8. MACRO CATEGORIA 9: BACHECA DI SEZIONE / COMUNICAZIONI AI VOLONTARI
// ---------------------------------------------------------------------------
export interface CommentoBacheca {
  id: string;
  postPadreId: string;
  rispostaACommentoId?: string; // ID del commento a cui si risponde (annidamento risposte)
  rispostaANominativo?: string; // Nome della persona a cui si risponde
  rispostaAAutoreId?: string; // ID dell'account autore del commento a cui si risponde
  autoreId?: string;
  autoreNome: string;
  autoreRuolo?: string; // 'Amministratore', 'Presidente', 'Volontario'
  testo: string;
  dataOra: string; // HH:mm del DD/MM/YYYY
  timestamp: number;
  likes?: string[]; // Array di nominativi o ID degli utenti che hanno messo like al commento
  menzioniIds?: string[]; // ID degli account taggati con @nome
  menzioniNomi?: string[]; // Nominativi degli account taggati con @nome
  taggaTutti?: boolean; // True se il commento contiene @tutti
}

export interface PresaVisioneBacheca {
  volontarioId: string;
  volontarioNome: string;
  dataOra: string;
  sezione?: string;
}

export interface ComunicazioneBacheca {
  id: string;
  titolo: string;
  contenuto: string;
  sezioneTargetId: string; // 'tutte' oppure id della sede (es. 'sede-massa-lejare')
  sezioneTargetNome: string; // 'Tutte le Sezioni' oppure nome della sede
  priorita: 'Ordinaria' | 'Importante' | 'Urgente';
  categoria: 'Comunicazione Generale' | 'Disposizioni Operative' | 'Formazione & Eventi' | 'Turni & Reperibilità' | 'Mezzi & Dotazioni';
  dataPubblicazione: string; // YYYY-MM-DD
  oraPubblicazione: string; // HH:mm
  autore: string;
  autoreId?: string;
  attiva: boolean;
  evidenziata?: boolean;
  updatedAt?: number;
  immaginePostDataUrl?: string;
  immaginePostNome?: string;
  allegatoNome?: string;
  allegatoDataUrl?: string;
  allegatoTipo?: 'pdf' | 'image' | 'word' | 'excel';
  allegatoMime?: string;
  allegatoDimensione?: number;
  likes?: string[]; // Array di nominativi o ID degli utenti che hanno messo like al post
  commenti?: CommentoBacheca[]; // Elenco commenti e risposte al post
  richiedePresaVisione?: boolean; // Conferma lettura obbligatoria per comunicazioni importanti
  preseVisione?: PresaVisioneBacheca[]; // Elenco volontari che hanno confermato la presa visione
  ultimoPromemoriaPresaVisione?: string; // Data/ora ultimo sollecito inviato ai mancanti
  isAutoReleaseNote?: boolean; // True per comunicazioni automatiche di aggiornamento app filtrate per profilo
  releaseVersion?: string; // Versione app associata (es. '5.4.0')
  releaseAudienceLabel?: string; // Profilo destinatario calcolato per l'account corrente
}

// ---------------------------------------------------------------------------
// 9. MACRO CATEGORIA 10: CONTATTI FORNITORI / CLIENTI / DONATORI / OFFICINE
// ---------------------------------------------------------------------------
export type TipoContattoEsterno =
  | 'fornitore'
  | 'officina'
  | 'cliente_ente'
  | 'donatore'
  | 'ente_collaborazione'
  | 'altro';

export interface ContattoEsterno {
  id: string;
  tipo: TipoContattoEsterno;
  ragioneSociale: string; // Ragione sociale ditta o Nome Cognome persona fisica
  referente?: string;
  partitaIvaCodiceFiscale: string;
  indirizzo: string;
  citta: string;
  cap: string;
  provincia: string;
  telefono: string;
  email: string;
  pec?: string;
  iban?: string;
  note?: string;
  // Dati donazione per persone che hanno effettuato una donazione all'associazione a seguito di intervento
  donazioneOrigineIntervento?: {
    codiceServizio?: string;
    dataIntervento: string;
    importo: number;
    metodoPagamento?: 'Contanti' | 'POS' | 'Bonifico' | string;
    mezzo?: string;
    note?: string;
  };
  dataCreazione: string;
}

export interface IndirizzoCollezionato {
  id: string;
  nome: string; // Nome assegnato all'indirizzo (campo distinto dal testo dell'indirizzo)
  indirizzo: string; // Testo completo dell'indirizzo
  lat?: number;
  lng?: number;
  placeId?: string;
  googleMapsUri?: string;
  origine?: 'partenza' | 'destinazione' | 'entrambi' | 'manuale';
  note?: string;
  dataCreazione: string;
  dataUltimaModifica?: string;
  ultimoUtilizzo?: string;
  utilizzi?: number;
}

// ---------------------------------------------------------------------------
// 10. NOTIFICHE RICEVUTE ARCHIVIATE DALL'ACCOUNT (ARCHIVIO PERMANENTE, MAI CANCELLATE)
// ---------------------------------------------------------------------------
export type CategoriaNotificaAccount =
  | 'servizio'
  | 'radio'
  | 'bacheca'
  | 'commento'
  | 'turno'
  | 'corso'
  | 'sistema';

export interface NotificaRicevutaAccount {
  id: string;
  dedupKey?: string;
  categoria: CategoriaNotificaAccount;
  titolo: string;
  messaggio: string;
  dataOra: string;
  timestamp: number;
  letta: boolean; // false = nuova / non letta (evidenziata), true = già letta
  priorita?: 'Urgente' | 'Importante' | 'Ordinaria';
  linkAzione?: {
    tipo: 'bacheca' | 'turno' | 'servizio' | 'corso' | 'radio' | 'sondaggio';
    idRiferimento?: string;
  };
}

export interface SollecitoFirmaPinCampaign {
  id: string;
  createdAt: number;
  dataOra: string;
  inviatoDa: string;
  titolo: string;
  messaggio: string;
  targetIds: string[];
  includiTuttiSenzaFirma: boolean;
  totaleDestinatari: number;
  emailsInviateCount?: number;
}

// ---------------------------------------------------------------------------
// 11. GIORNALE DI BORDO & BROGLIACCIO DI CENTRALE OPERATIVA
// ---------------------------------------------------------------------------
export type CategoriaGiornaleBordo =
  | 'ordinaria'
  | 'comunicazione_118'
  | 'guasto_mezzo'
  | 'passaggio_consegne'
  | 'chiamata_servizio'
  | 'disposizione'
  | 'urgente';

export interface PresaVisioneConsegna {
  operatoreNome: string;
  data: string;
  ora: string;
  timestamp: number;
}

export interface VoceGiornaleBordo {
  id: string;
  data: string; // GG/MM/AAAA (es. "12/11/2026")
  ora: string; // HH:mm:ss (orario automatico non modificabile)
  timestamp: number;
  operatoreId?: string;
  operatoreNome: string;
  testo: string;
  categoria: CategoriaGiornaleBordo;
  consegnaTurno?: boolean; // Se evidenziato come passaggio consegne per il turno successivo
  presaVisioneDa?: PresaVisioneConsegna[];
  mezzoCoinvolto?: string;
  allegatoCodiceServizio?: string;
}

