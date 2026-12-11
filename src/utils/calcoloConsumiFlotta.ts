import { MezzoFlotta, InterventoManutenzione } from '../types/adminTypes';
import {
  RifornimentoCarburante,
  StatisticheConsumoMezzo,
  StatisticheConsumoFlottaGlobale
} from '../types/consumiTypes';

function matchSiglaMezzo(mezzoVal: unknown, mezzoSigla: string): boolean {
  const target = String(mezzoSigla || '').trim().toUpperCase();
  const raw = String(mezzoVal || '').trim().toUpperCase();
  if (!target || !raw) return false;
  return raw === target || raw.startsWith(`${target} `) || raw.startsWith(`${target}-`) || raw.includes(`(${target})`);
}

function getMaxOdometerMezzo(
  mezzo: MezzoFlotta,
  rifMezzo: RifornimentoCarburante[],
  serviziArchivio: any[]
): number {
  let maxKm = Number(mezzo.chilometraggioAttuale || 0) || 0;
  for (const r of rifMezzo) {
    const km = Number(r.chilometraggio || 0);
    if (km > maxKm) maxKm = km;
  }
  for (const s of serviziArchivio || []) {
    if (!s || s.inAttesaInizio || s.inAttesaKm) continue;
    if (!matchSiglaMezzo(s.mezzo, mezzo.sigla)) continue;
    const kmFin = parseFloat(String(s.kmFine || '0')) || 0;
    if (kmFin > maxKm) maxKm = kmFin;
  }
  return maxKm;
}

/**
 * Calcola i chilometri registrati per ciascun mezzo dai servizi conclusi in archivio
 */
export function calcolaKmServiziPerMezzo(
  mezzoSigla: string,
  serviziArchivio: any[] = []
): number {
  return (serviziArchivio || []).reduce((tot, s) => {
    if (!s || s.inAttesaInizio || s.inAttesaKm) return tot;
    if (matchSiglaMezzo(s.mezzo, mezzoSigla)) {
      const kmTot = Number(s.kmTotali);
      if (Number.isFinite(kmTot) && kmTot > 0) {
        return tot + kmTot;
      }
      if (typeof s.kmPercorsi === 'number' && s.kmPercorsi > 0) {
        return tot + s.kmPercorsi;
      }
      const kmIniz = parseFloat(String(s.kmInizio || '0'));
      const kmFin = parseFloat(String(s.kmFine || '0'));
      if (kmFin > kmIniz && kmIniz > 0) {
        return tot + (kmFin - kmIniz);
      }
    }
    return tot;
  }, 0);
}

/**
 * Calcola le statistiche dettagliate di consumo e costo/km per un singolo mezzo.
 * L'analisi dei consumi, del costo/km e dell'efficienza si attiva SOLO a partire
 * dal primo pieno carburante registrato per quel mezzo (zero valori stimati fittizi).
 */
export function calcolaStatisticheMezzo(
  mezzo: MezzoFlotta,
  rifornimenti: RifornimentoCarburante[] = [],
  serviziArchivio: any[] = [],
  manutenzioni: InterventoManutenzione[] = []
): StatisticheConsumoMezzo {
  const rifMezzo = (rifornimenti || []).filter(r => matchSiglaMezzo(r.mezzoSigla, mezzo.sigla));
  const rifCarburante = rifMezzo.filter(r => r.tipoCarburante !== 'AdBlue');
  const manutMezzo = (manutenzioni || []).filter(m => matchSiglaMezzo(m.mezzoSigla, mezzo.sigla));

  const litriTotali = rifMezzo.reduce((acc, r) => acc + (Number(r.litri) || 0), 0);
  const litriCarburante = rifCarburante.reduce((acc, r) => acc + (Number(r.litri) || 0), 0);
  const spesaCarburanteTotale = rifMezzo.reduce((acc, r) => acc + (Number(r.costoTotale) || 0), 0);
  const spesaSoloCarburante = rifCarburante.reduce((acc, r) => acc + (Number(r.costoTotale) || 0), 0);
  const spesaManutenzioniTotale = manutMezzo.reduce((acc, m) => acc + (Number(m.costoTotale) || 0), 0);
  const spesaTotaleEsercizio = spesaCarburanteTotale + spesaManutenzioniTotale;

  const kmServizi = Math.round(calcolaKmServiziPerMezzo(mezzo.sigla, serviziArchivio));
  const odoAttuale = getMaxOdometerMezzo(mezzo, rifMezzo, serviziArchivio);

  // Ordine cronologico / odometrico di tutti i rifornimenti di autotrazione
  const sortedCarbTutti = [...rifCarburante].sort((a, b) => {
    const cmpDate = `${a.data} ${a.orario || ''}`.localeCompare(`${b.data} ${b.orario || ''}`);
    if (cmpDate !== 0) return cmpDate;
    return (Number(a.chilometraggio) || 0) - (Number(b.chilometraggio) || 0);
  });

  // Rifornimento in attesa di dichiarazione "Pieno Completo" da parte di un Operatore di Centrale
  const rifornimentoInAttesaDichiarazione = sortedCarbTutti.find(
    (r) => Boolean(r.inAttesaDichiarazionePienoCentrale)
  );

  // Trova il 1° pieno completo confermato (esclude parziali e in attesa di dichiarazione Centrale)
  const idxPrimoPieno = sortedCarbTutti.findIndex(
    (r) => !r.inAttesaDichiarazionePienoCentrale && r.pienoCompleto !== false
  );

  // L'analisi consumi si avvia solo dal 1° pieno completo confermato del mezzo
  const analisiAttiva = idxPrimoPieno !== -1;

  const prezzoMedioAlLitro = litriCarburante > 0
    ? Math.round((spesaSoloCarburante / litriCarburante) * 1000) / 1000
    : 0;

  if (!analisiAttiva) {
    return {
      mezzoSigla: mezzo.sigla,
      targa: mezzo.targa,
      modello: mezzo.modello,
      tipo: mezzo.tipo,
      flotta: mezzo.flotta,
      capacitaSerbatoio: mezzo.capacitaSerbatoio,
      analisiAttiva: false,
      datiConsumoPronti: false,
      inAttesaDichiarazionePrimoPieno: Boolean(rifornimentoInAttesaDichiarazione),
      rifornimentoInAttesaDichiarazione,
      kmTotaliRegistrati: odoAttuale,
      kmServiziPercorsi: kmServizi,
      litriTotaliRiforniti: Math.round(litriTotali * 10) / 10,
      spesaCarburanteTotale: Math.round(spesaCarburanteTotale * 100) / 100,
      spesaManutenzioniTotale: Math.round(spesaManutenzioniTotale * 100) / 100,
      spesaTotaleEsercizio: Math.round(spesaTotaleEsercizio * 100) / 100,
      prezzoMedioAlLitro,
      numeroRifornimenti: rifMezzo.length,
      consumoMedioKmL: 0,
      consumoMedioL100Km: 0,
      costoCarburanteAlKm: 0,
      costoTotaleAlKm: 0,
      efficienza: 'in_attesa',
      ultimoRifornimento: rifMezzo.length > 0
        ? [...rifMezzo].sort((a, b) => `${b.data} ${b.orario || ''}`.localeCompare(`${a.data} ${a.orario || ''}`))[0]
        : undefined
    };
  }

  // Sequenza valida dal 1° pieno completo in poi (escludendo eventuali rifornimenti ancora in attesa)
  const sortedCarb = sortedCarbTutti
    .slice(idxPrimoPieno)
    .filter((r) => !r.inAttesaDichiarazionePienoCentrale);
  const primoPieno = sortedCarb[0];
  const ultimoPieno = sortedCarb[sortedCarb.length - 1];

  const primoPienoKm = Number(primoPieno.chilometraggio) || 0;
  const deltaKmPostPrimoPieno = primoPienoKm > 0 && odoAttuale > primoPienoKm
    ? odoAttuale - primoPienoKm
    : 0;

  let kmCalcolati = 0;
  let litriPerConsumo = sortedCarb.reduce((acc, r) => acc + (Number(r.litri) || 0), 0);
  let spesaPerCostoKm = sortedCarb.reduce((acc, r) => acc + (Number(r.costoTotale) || 0), 0);

  if (sortedCarb.length >= 2) {
    const deltaKmTraPieni = Math.max(0, (Number(ultimoPieno.chilometraggio) || 0) - primoPienoKm);
    const litriDaSecondoPieno = sortedCarb.slice(1).reduce((acc, r) => acc + (Number(r.litri) || 0), 0);
    const spesaDaSecondoPieno = sortedCarb.slice(1).reduce((acc, r) => acc + (Number(r.costoTotale) || 0), 0);

    if (deltaKmTraPieni > 0 && litriDaSecondoPieno > 0) {
      // Calcolo pieno-su-pieno reale tra il 1° pieno completo (baseline) e l'ultimo rifornimento
      kmCalcolati = deltaKmTraPieni;
      litriPerConsumo = litriDaSecondoPieno;
      spesaPerCostoKm = spesaDaSecondoPieno;
    } else {
      kmCalcolati = Math.max(deltaKmPostPrimoPieno, kmServizi);
    }
  } else {
    // Al 1° pieno completo: usa subito i km reali percorsi dopo il 1° pieno o dai servizi conclusi
    kmCalcolati = Math.max(deltaKmPostPrimoPieno, kmServizi);
  }

  const datiConsumoPronti = kmCalcolati > 0 && litriPerConsumo > 0;

  const consumoKmL = datiConsumoPronti
    ? Math.round((kmCalcolati / litriPerConsumo) * 10) / 10
    : 0;

  const consumoL100Km = datiConsumoPronti && consumoKmL > 0
    ? Math.round((100 / consumoKmL) * 10) / 10
    : 0;

  const costoCarburanteAlKm = datiConsumoPronti && spesaPerCostoKm > 0
    ? Math.round((spesaPerCostoKm / kmCalcolati) * 100) / 100
    : 0;

  const costoTotaleAlKm = datiConsumoPronti && (spesaPerCostoKm + spesaManutenzioniTotale) > 0
    ? Math.round(((spesaPerCostoKm + spesaManutenzioniTotale) / kmCalcolati) * 100) / 100
    : costoCarburanteAlKm;

  let efficienza: 'ottima' | 'media' | 'bassa' | 'in_attesa' = 'in_attesa';
  if (datiConsumoPronti) {
    if (consumoKmL >= 10.5) efficienza = 'ottima';
    else if (consumoKmL < 8.5) efficienza = 'bassa';
    else efficienza = 'media';
  }

  const ultimoRifornimento = [...rifMezzo].sort((a, b) =>
    `${b.data} ${b.orario || ''}`.localeCompare(`${a.data} ${a.orario || ''}`)
  )[0];

  return {
    mezzoSigla: mezzo.sigla,
    targa: mezzo.targa,
    modello: mezzo.modello,
    tipo: mezzo.tipo,
    flotta: mezzo.flotta,
    capacitaSerbatoio: mezzo.capacitaSerbatoio,
    analisiAttiva: true,
    datiConsumoPronti,
    inAttesaDichiarazionePrimoPieno: false,
    primoPienoData: primoPieno.data,
    primoPienoKm: primoPienoKm || undefined,
    kmTotaliRegistrati: odoAttuale,
    kmServiziPercorsi: Math.max(kmCalcolati, kmServizi),
    litriTotaliRiforniti: Math.round(litriTotali * 10) / 10,
    spesaCarburanteTotale: Math.round(spesaCarburanteTotale * 100) / 100,
    spesaManutenzioniTotale: Math.round(spesaManutenzioniTotale * 100) / 100,
    spesaTotaleEsercizio: Math.round(spesaTotaleEsercizio * 100) / 100,
    prezzoMedioAlLitro,
    numeroRifornimenti: rifMezzo.length,
    consumoMedioKmL: consumoKmL,
    consumoMedioL100Km: consumoL100Km,
    costoCarburanteAlKm,
    costoTotaleAlKm,
    efficienza,
    ultimoRifornimento
  };
}

/**
 * Calcola le statistiche aggregate dell'intera flotta Croce Oro,
 * includendo nel calcolo consumi e costo/km SOLO i mezzi che hanno già effettuato almeno il 1° pieno carburante.
 */
export function calcolaStatisticheFlottaGlobale(
  mezzi: MezzoFlotta[] = [],
  rifornimenti: RifornimentoCarburante[] = [],
  serviziArchivio: any[] = [],
  manutenzioni: InterventoManutenzione[] = []
): {
  statisticheMezzi: StatisticheConsumoMezzo[];
  globale: StatisticheConsumoFlottaGlobale;
} {
  const statisticheMezzi = mezzi.map(m =>
    calcolaStatisticheMezzo(m, rifornimenti, serviziArchivio, manutenzioni)
  );

  const mezziAttivi = statisticheMezzi.filter(s => s.analisiAttiva);
  const mezziConConsumo = statisticheMezzi.filter(s => s.analisiAttiva && s.datiConsumoPronti);

  const kmTotaliFlotta = mezziConConsumo.reduce((acc, s) => acc + s.kmServiziPercorsi, 0);
  const litriTotaliFlotta = statisticheMezzi.reduce((acc, s) => acc + s.litriTotaliRiforniti, 0);
  const spesaCarburanteTotaleFlotta = statisticheMezzi.reduce((acc, s) => acc + s.spesaCarburanteTotale, 0);
  const spesaManutenzioniTotaleFlotta = statisticheMezzi.reduce((acc, s) => acc + s.spesaManutenzioniTotale, 0);
  const spesaTotaleEsercizioFlotta = spesaCarburanteTotaleFlotta + spesaManutenzioniTotaleFlotta;

  const litriConConsumo = mezziConConsumo.reduce((acc, s) => acc + s.litriTotaliRiforniti, 0);
  const spesaCarbConConsumo = mezziConConsumo.reduce((acc, s) => acc + s.spesaCarburanteTotale, 0);
  const spesaTotConConsumo = mezziConConsumo.reduce((acc, s) => acc + s.spesaTotaleEsercizio, 0);

  const analisiAttiva = mezziConConsumo.length > 0 && kmTotaliFlotta > 0 && litriConConsumo > 0;

  const consumoMedioFlottaKmL = analisiAttiva
    ? Math.round((kmTotaliFlotta / litriConConsumo) * 10) / 10
    : 0;

  const consumoMedioFlottaL100Km = analisiAttiva && consumoMedioFlottaKmL > 0
    ? Math.round((100 / consumoMedioFlottaKmL) * 10) / 10
    : 0;

  const costoMedioCarburanteAlKm = analisiAttiva && spesaCarbConConsumo > 0
    ? Math.round((spesaCarbConConsumo / kmTotaliFlotta) * 100) / 100
    : 0;

  const costoMedioTotaleAlKm = analisiAttiva && spesaTotConConsumo > 0
    ? Math.round((spesaTotConConsumo / kmTotaliFlotta) * 100) / 100
    : 0;

  const rifCarburanteFlotta = (rifornimenti || []).filter(r => r.tipoCarburante !== 'AdBlue');
  const litriCarbFlotta = rifCarburanteFlotta.reduce((acc, r) => acc + (Number(r.litri) || 0), 0);
  const spesaCarbFlotta = rifCarburanteFlotta.reduce((acc, r) => acc + (Number(r.costoTotale) || 0), 0);
  const prezzoMedioFlottaAlLitro = litriCarbFlotta > 0
    ? Math.round((spesaCarbFlotta / litriCarbFlotta) * 1000) / 1000
    : 0;

  return {
    statisticheMezzi,
    globale: {
      analisiAttiva,
      kmTotaliFlotta,
      litriTotaliFlotta: Math.round(litriTotaliFlotta * 10) / 10,
      spesaCarburanteTotaleFlotta: Math.round(spesaCarburanteTotaleFlotta * 100) / 100,
      spesaManutenzioniTotaleFlotta: Math.round(spesaManutenzioniTotaleFlotta * 100) / 100,
      spesaTotaleEsercizioFlotta: Math.round(spesaTotaleEsercizioFlotta * 100) / 100,
      prezzoMedioFlottaAlLitro,
      consumoMedioFlottaKmL,
      consumoMedioFlottaL100Km,
      costoMedioCarburanteAlKm,
      costoMedioTotaleAlKm,
      mezziAnalizzati: mezziAttivi.length,
      mezziTotaliFlotta: mezzi.length,
      numeroTotaleRifornimenti: rifornimenti.length
    }
  };
}
