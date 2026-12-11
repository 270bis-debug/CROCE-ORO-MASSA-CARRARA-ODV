export interface RifornimentoCarburante {
  id: string;
  mezzoSigla: string;
  data: string; // YYYY-MM-DD
  orario?: string;
  litri: number;
  costoTotale: number; // in euro
  prezzoAlLitro?: number; // in euro/litro
  chilometraggio: number;
  distributore?: string;
  volontarioNome?: string;
  volontarioId?: string;
  sezione?: string;
  metodoPagamento?: string;
  tipoCarburante?: 'Gasolio / Diesel' | 'Benzina Verde' | 'AdBlue';
  fotoScontrinoBase64?: string;
  consumoAnomalo?: boolean;
  consumoAnomaloNota?: string;
  creatoDaTurno?: boolean;
  pienoCompleto?: boolean; // true = pieno completo confermato, false = rifornimento parziale, undefined = in attesa o legacy
  inAttesaDichiarazionePienoCentrale?: boolean; // true sul 1° rifornimento finché un operatore di centrale non dichiara se è pieno completo
  dichiarazionePienoOperatore?: string;
  dichiarazionePienoDataOra?: string;
  dichiarazionePienoAt?: number;
  updatedAt?: number;
  note?: string;
}

export interface StatisticheConsumoMezzo {
  mezzoSigla: string;
  targa?: string;
  modello?: string;
  tipo?: string;
  flotta?: 'vet' | 'pc';
  capacitaSerbatoio?: number; // Capacità massima serbatoio in litri
  analisiAttiva: boolean; // true dal 1° pieno completo carburante del mezzo in poi
  datiConsumoPronti: boolean; // true quando analisiAttiva e ci sono km reali > 0
  inAttesaDichiarazionePrimoPieno?: boolean; // true se c'è un 1° rifornimento in attesa di dichiarazione dall'Operatore di Centrale
  rifornimentoInAttesaDichiarazione?: RifornimentoCarburante;
  primoPienoData?: string;
  primoPienoKm?: number;
  kmTotaliRegistrati: number;
  kmServiziPercorsi: number;
  litriTotaliRiforniti: number;
  spesaCarburanteTotale: number;
  spesaManutenzioniTotale: number;
  spesaTotaleEsercizio: number;
  prezzoMedioAlLitro: number;
  numeroRifornimenti: number;
  consumoMedioKmL: number; // km / litro (0 finché non attivo/calcolabile)
  consumoMedioL100Km: number; // litri per 100 km (0 finché non attivo/calcolabile)
  costoCarburanteAlKm: number; // € per km carburante (0 finché non attivo/calcolabile)
  costoTotaleAlKm: number; // € per km carburante + manutenzioni (0 finché non attivo/calcolabile)
  efficienza: 'ottima' | 'media' | 'bassa' | 'in_attesa';
  ultimoRifornimento?: RifornimentoCarburante;
}

export interface StatisticheConsumoFlottaGlobale {
  analisiAttiva: boolean; // true appena almeno un mezzo ha consumi calcolati dal 1° pieno
  kmTotaliFlotta: number;
  litriTotaliFlotta: number;
  spesaCarburanteTotaleFlotta: number;
  spesaManutenzioniTotaleFlotta: number;
  spesaTotaleEsercizioFlotta: number;
  prezzoMedioFlottaAlLitro: number;
  consumoMedioFlottaKmL: number;
  consumoMedioFlottaL100Km: number;
  costoMedioCarburanteAlKm: number;
  costoMedioTotaleAlKm: number;
  mezziAnalizzati: number; // mezzi con almeno 1 pieno carburante
  mezziTotaliFlotta: number;
  numeroTotaleRifornimenti: number;
}
