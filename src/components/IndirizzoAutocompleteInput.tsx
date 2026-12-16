import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, Navigation, Search, PlusCircle, RefreshCw, Compass, AlertCircle } from 'lucide-react';
import { IndirizzoCollezionato } from '../types/adminTypes';
import { realtime } from '../services/realtime';

export interface AddressParts {
  route?: string;
  civico?: string;
  via?: string;
  comune?: string;
  cap?: string;
  provincia?: string;
}

export interface RisultatoSelezioneIndirizzo {
  indirizzo: string;
  nome?: string;
  lat?: number;
  lng?: number;
  placeId?: string;
  googleMapsUri?: string;
  addressParts?: AddressParts;
  isNewOnline: boolean;
}

export interface KnownAddressWithOrigin extends IndirizzoCollezionato {
  categoriaArchivio?: string;
}

interface IndirizzoAutocompleteInputProps {
  value: string;
  onChange: (value: string) => void;
  onSelectAddress?: (info: RisultatoSelezioneIndirizzo) => void;
  onClear?: () => void;
  onBlurCommit?: (value: string) => void;
  knownAddresses: KnownAddressWithOrigin[];
  vetStructures?: Array<{
    id: string;
    nome: string;
    indirizzoCompleto: string;
    comune?: string;
    h24?: boolean;
  }>;
  sediCroceOro?: Array<{
    id: string;
    nome: string;
    sezione?: string;
    indirizzoCompleto: string;
    coordinate?: { lat: number; lng: number };
  }>;
  placeholder?: string;
  accentTheme?: 'sky' | 'emerald' | 'amber';
  leftIcon?: 'pin' | 'nav';
  hasClearButton?: boolean;
  required?: boolean;
  onlyGoogleMaps?: boolean;
  skipOnChangeOnSelect?: boolean;
}

interface OnlinePlaceResult {
  placeId?: string;
  displayName: string;
  formattedAddress: string;
  lat?: number;
  lng?: number;
  googleMapsUri?: string;
  typeLabel?: string;
  needsDetails?: boolean;
  addressParts?: AddressParts;
  source: 'google_maps';
}

function normalizeSearchText(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[,.;:()/\\\-–—'"`]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function createSessionToken(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {}
  return `gmp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Estrae un eventuale numero civico digitato dall'utente dopo un nome di via/piazza
 * (es. "Via Cavaiola, 27 54033 Carrara" -> { street: "via cavaiola", civico: "27" }).
 * Esclude numeri a 5 cifre (CAP).
 */
function extractTypedStreetAndCivico(rawQuery: string): { streetNorm: string; civico: string } | null {
  const clean = rawQuery.trim();
  const match = clean.match(
    /^((?:via|viale|v\.le|piazza|p\.zza|p\.za|corso|largo|vicolo|strada|localit[aà]|loc\.|frazione|borgo|salita|lungomare|piazzale)\s+[a-zA-ZÀ-ÿ'’.\s-]+?)(?:,|\s+n\.?|\s+nr\.?|\s+)(\d{1,4}(?:\/[a-zA-Z0-9]+|[a-zA-Z])?)(?:\b|$)/i
  );
  if (!match) return null;
  const street = match[1].trim();
  const civico = match[2].trim();
  // Ignora se il numero sembra un CAP a 5 cifre
  if (/^\d{5}$/.test(civico)) return null;
  return { streetNorm: normalizeSearchText(street), civico };
}

/**
 * Se l'utente ha digitato esplicitamente un numero civico per quella via (es. "Via Cavaiola, 27")
 * e il suggerimento di Google Maps restituisce solo la via senza civico (es. "Via Cavaiola, 54033 Carrara MS, Italia"),
 * reinserisce il civico esatto subito dopo il nome della via così non va mai perso.
 */
function ensureTypedCivicoPreserved(suggestedAddress: string, rawQuery: string): string {
  const parsed = extractTypedStreetAndCivico(rawQuery);
  if (!parsed) return suggestedAddress;
  const normSug = normalizeSearchText(suggestedAddress);
  if (!normSug.includes(parsed.streetNorm)) return suggestedAddress;

  // Controlla se il suggerimento contiene già il civico (o un altro civico nella prima parte prima della virgola)
  const parts = suggestedAddress.split(',');
  const firstPart = (parts[0] || '').trim();
  const secondPart = (parts[1] || '').trim();
  const civicoRegex = new RegExp(`\\b${parsed.civico.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');

  if (civicoRegex.test(firstPart) || civicoRegex.test(secondPart)) {
    return suggestedAddress;
  }
  // Se nella prima o seconda parte c'è già un civico diverso (1-4 cifre non CAP), non sovrascrivere
  if (/\b\d{1,4}[a-zA-Z]?\b/.test(firstPart) || /^\d{1,4}[a-zA-Z]?$/.test(secondPart)) {
    return suggestedAddress;
  }

  if (parts.length > 1) {
    return `${firstPart}, ${parsed.civico}, ${parts.slice(1).join(',').trim()}`;
  }
  return `${firstPart}, ${parsed.civico}`;
}

export const IndirizzoAutocompleteInput: React.FC<IndirizzoAutocompleteInputProps> = ({
  value,
  onChange,
  onSelectAddress,
  onClear,
  onBlurCommit,
  knownAddresses,
  vetStructures = [],
  sediCroceOro = [],
  placeholder = 'Digita indirizzo o nome struttura...',
  accentTheme = 'sky',
  leftIcon = 'pin',
  hasClearButton = true,
  required = false,
  onlyGoogleMaps = false,
  skipOnChangeOnSelect = false
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sessionTokenRef = useRef<string>('');
  const lastQueriedRef = useRef<string>('');

  const [aperto, setAperto] = useState(false);
  const [cercaOnlineForzato, setCercaOnlineForzato] = useState(false);
  const [inRicercaOnline, setInRicercaOnline] = useState(false);
  const [inDettaglioLuogo, setInDettaglioLuogo] = useState(false);
  const [risultatiOnline, setRisultatiOnline] = useState<OnlinePlaceResult[]>([]);
  const [missingApiKey, setMissingApiKey] = useState(false);
  const [erroreRicercaOnline, setErroreRicercaOnline] = useState<string | null>(null);

  const query = value.trim();

  // Chiudi dropdown al clic esterno
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setAperto(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Suggerimenti da TUTTO l'archivio locale (Indirizzi Collezionati, Archivio Servizi, Rubrica Contatti, Sedi, Cliniche Vet)
  // con ricerca flessibile a token (ignora virgole, accenti, punteggiatura e ordine delle parole)
  const suggerimentiNoti = useMemo(() => {
    if (onlyGoogleMaps) return [];
    if (query.length < 2) return [];
    const normQuery = normalizeSearchText(query);
    if (!normQuery) return [];
    const tokens = normQuery.split(' ').filter(Boolean);
    if (tokens.length === 0) return [];

    const seen = new Set<string>();
    const out: Array<{
      key: string;
      titolo: string;
      indirizzo: string;
      categoria: string;
      lat?: number;
      lng?: number;
      placeId?: string;
      googleMapsUri?: string;
      score: number;
    }> = [];

    const matchesTokens = (haystackNorm: string): number => {
      for (const tok of tokens) {
        if (!haystackNorm.includes(tok)) return 0;
      }
      let score = 10;
      if (haystackNorm.startsWith(normQuery)) score += 30;
      else if (haystackNorm.includes(normQuery)) score += 15;
      return score;
    };

    for (const item of knownAddresses || []) {
      const ind = (item.indirizzo || '').trim();
      const nom = (item.nome || '').trim();
      if (!ind) continue;
      const hay = normalizeSearchText(`${nom} ${ind} ${item.note || ''}`);
      const baseScore = matchesTokens(hay);
      if (baseScore > 0) {
        const keyNorm = normalizeSearchText(ind);
        if (!seen.has(keyNorm)) {
          seen.add(keyNorm);
          const usageBoost = Math.min(20, Number(item.utilizzi || 0));
          out.push({
            key: `col-${item.id}`,
            titolo: nom || ind,
            indirizzo: ind,
            categoria: item.categoriaArchivio || 'Indirizzo in Archivio',
            lat: item.lat,
            lng: item.lng,
            placeId: item.placeId,
            googleMapsUri: item.googleMapsUri,
            score: baseScore + usageBoost + (item.lat ? 5 : 0)
          });
        }
      }
    }

    for (const s of sediCroceOro || []) {
      const full = `${s.nome}, ${s.indirizzoCompleto}`;
      const hay = normalizeSearchText(`${s.nome} ${s.sezione || ''} ${s.indirizzoCompleto}`);
      const baseScore = matchesTokens(hay);
      if (baseScore > 0) {
        const keyNorm = normalizeSearchText(full);
        if (!seen.has(keyNorm)) {
          seen.add(keyNorm);
          out.push({
            key: `sede-${s.id}`,
            titolo: s.nome,
            indirizzo: full,
            categoria: 'Sede Croce Oro',
            lat: s.coordinate?.lat,
            lng: s.coordinate?.lng,
            score: baseScore + 12
          });
        }
      }
    }

    for (const v of vetStructures || []) {
      const full = `${v.nome}, ${v.indirizzoCompleto}`;
      const hay = normalizeSearchText(`${v.nome} ${v.indirizzoCompleto} ${v.comune || ''}`);
      const baseScore = matchesTokens(hay);
      if (baseScore > 0) {
        const keyNorm = normalizeSearchText(full);
        if (!seen.has(keyNorm)) {
          seen.add(keyNorm);
          out.push({
            key: `vet-${v.id}`,
            titolo: v.nome,
            indirizzo: full,
            categoria: v.h24 ? 'Struttura Vet H24' : 'Struttura Veterinaria',
            score: baseScore + 10
          });
        }
      }
    }

    out.sort((a, b) => b.score - a.score);
    return out.slice(0, 10);
  }, [onlyGoogleMaps, query, knownAddresses, vetStructures, sediCroceOro]);

  // Ricerca su Google Maps Places API (New) con session token:
  // parte automaticamente se non ci sono corrispondenze in archivio oppure se forzata dall'operatore
  useEffect(() => {
    const shouldSearchOnline =
      aperto &&
      query.length >= 2 &&
      (suggerimentiNoti.length === 0 || cercaOnlineForzato);

    if (!shouldSearchOnline) {
      if (suggerimentiNoti.length > 0 && !cercaOnlineForzato) {
        setRisultatiOnline([]);
        lastQueriedRef.current = '';
      }
      return;
    }

    if (lastQueriedRef.current === query) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      lastQueriedRef.current = query;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = createSessionToken();
      }
      setInRicercaOnline(true);
      setErroreRicercaOnline(null);
      try {
        const baseUrl = realtime.getApiBaseUrl();
        const res = await fetch(`${baseUrl}/api/maps/search-places`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query,
            sessionToken: sessionTokenRef.current
          })
        });
        if (cancelled) return;
        const data = await res.json().catch(() => ({}));
        if (data?.quotaExceeded) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setErroreRicercaOnline('Quota giornaliera Google Maps esaurita.');
          setRisultatiOnline([]);
          return;
        }
        setMissingApiKey(Boolean(data?.missingApiKey));
        const rawList: OnlinePlaceResult[] = Array.isArray(data?.results) ? data.results : [];
        // Preserva sempre un eventuale civico digitato esplicitamente dall'utente
        const list = rawList.map((p) => ({
          ...p,
          formattedAddress: ensureTypedCivicoPreserved(p.formattedAddress, query)
        }));
        setRisultatiOnline(list);
      } catch {
        if (!cancelled) {
          setRisultatiOnline([]);
          setErroreRicercaOnline('Impossibile contattare Google Maps al momento.');
        }
      } finally {
        if (!cancelled) {
          setInRicercaOnline(false);
        }
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [aperto, query, suggerimentiNoti.length, cercaOnlineForzato]);

  const borderRingClass =
    accentTheme === 'emerald'
      ? 'border-emerald-500/30 focus:ring-emerald-500'
      : accentTheme === 'amber'
      ? 'border-amber-500/40 focus:ring-amber-500'
      : 'border-sky-500/30 focus:ring-sky-500';

  const iconColorClass =
    accentTheme === 'emerald'
      ? 'text-emerald-400'
      : accentTheme === 'amber'
      ? 'text-amber-400'
      : 'text-sky-400';

  const handleSelectKnown = (item: (typeof suggerimentiNoti)[number]) => {
    sessionTokenRef.current = '';
    onChange(item.indirizzo);
    onSelectAddress?.({
      indirizzo: item.indirizzo,
      nome: item.titolo !== item.indirizzo ? item.titolo : undefined,
      lat: item.lat,
      lng: item.lng,
      placeId: item.placeId,
      googleMapsUri: item.googleMapsUri,
      isNewOnline: false
    });
    setAperto(false);
    setCercaOnlineForzato(false);
  };

  const handleSelectOnlineCrea = async (place?: OnlinePlaceResult) => {
    if (!place) {
      sessionTokenRef.current = '';
      if (!skipOnChangeOnSelect) {
        onChange(query);
      }
      onSelectAddress?.({
        indirizzo: query,
        isNewOnline: true
      });
      setAperto(false);
      setCercaOnlineForzato(false);
      return;
    }

    let resolved: OnlinePlaceResult = place;

    // Se è una prediction da Places Autocomplete senza lat/lng o senza addressParts, risolvi con Place Details usando lo STESSO sessionToken
    if (
      place.placeId &&
      (place.needsDetails ||
        typeof place.lat !== 'number' ||
        typeof place.lng !== 'number' ||
        !place.addressParts)
    ) {
      setInDettaglioLuogo(true);
      try {
        const baseUrl = realtime.getApiBaseUrl();
        const res = await fetch(`${baseUrl}/api/maps/place-details`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            placeId: place.placeId,
            sessionToken: sessionTokenRef.current || undefined
          })
        });
        const data = await res.json().catch(() => ({}));
        if (data?.quotaExceeded) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        if (data?.result) {
          resolved = {
            ...place,
            displayName: data.result.displayName || place.displayName,
            formattedAddress: ensureTypedCivicoPreserved(
              data.result.formattedAddress || place.formattedAddress,
              query
            ),
            lat: typeof data.result.lat === 'number' ? data.result.lat : place.lat,
            lng: typeof data.result.lng === 'number' ? data.result.lng : place.lng,
            googleMapsUri: data.result.googleMapsUri || place.googleMapsUri,
            placeId: data.result.placeId || place.placeId,
            addressParts: data.result.addressParts || place.addressParts,
            source: 'google_maps'
          };
        }
      } catch {
        // Usa i dati della prediction se details fallisce
      } finally {
        setInDettaglioLuogo(false);
      }
    }

    // Consuma e resetta il sessionToken dopo la selezione
    sessionTokenRef.current = '';

    const chosenAddress = ensureTypedCivicoPreserved(resolved.formattedAddress || query, query);
    const chosenName =
      resolved.displayName &&
      normalizeSearchText(resolved.displayName) !== normalizeSearchText(chosenAddress) &&
      !normalizeSearchText(chosenAddress).startsWith(normalizeSearchText(resolved.displayName))
        ? resolved.displayName
        : undefined;

    const finalText =
      chosenName && !normalizeSearchText(chosenAddress).includes(normalizeSearchText(chosenName))
        ? `${chosenName}, ${chosenAddress}`
        : chosenAddress;

    if (!skipOnChangeOnSelect) {
      onChange(finalText);
    }
    onSelectAddress?.({
      indirizzo: finalText,
      nome: chosenName,
      lat: resolved.lat,
      lng: resolved.lng,
      placeId: resolved.placeId,
      googleMapsUri: resolved.googleMapsUri,
      addressParts: resolved.addressParts,
      isNewOnline: true
    });
    setAperto(false);
    setCercaOnlineForzato(false);
  };

  const mostraDropdown = aperto && query.length >= 2;

  return (
    <div ref={containerRef} className="relative">
      {leftIcon === 'nav' ? (
        <Navigation
          className={`w-4 h-4 ${iconColorClass} absolute left-3 top-3 pointer-events-none`}
        />
      ) : (
        <MapPin
          className={`w-4 h-4 ${iconColorClass} absolute left-3 top-3 pointer-events-none`}
        />
      )}

      <input
        type="text"
        required={required}
        value={value}
        onFocus={() => setAperto(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setAperto(true);
          setCercaOnlineForzato(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setAperto(false);
          }
        }}
        onBlur={() => {
          setTimeout(() => {
            if (containerRef.current && containerRef.current.contains(document.activeElement)) return;
            if (value.trim()) {
              onBlurCommit?.(value.trim());
            }
          }, 180);
        }}
        placeholder={placeholder}
        className={`w-full pl-9 ${hasClearButton && value ? 'pr-24' : 'pr-3'} py-2.5 rounded-xl bg-slate-950 border ${borderRingClass} text-slate-100 text-xs focus:ring-2 focus:outline-none placeholder:text-slate-500`}
      />

      {hasClearButton && value && (
        <button
          type="button"
          onClick={() => {
            onChange('');
            onClear?.();
            setRisultatiOnline([]);
            lastQueriedRef.current = '';
            sessionTokenRef.current = '';
            setErroreRicercaOnline(null);
          }}
          className="absolute right-2 top-2 text-[10px] px-2.5 py-1 rounded-md bg-red-950/70 hover:bg-red-900 text-red-300 border border-red-800/50 transition-colors cursor-pointer"
        >
          ✕ Cancella
        </button>
      )}

      {mostraDropdown && (
        <div className="absolute left-0 right-0 mt-1.5 z-50 rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden max-h-80 overflow-y-auto">
          {suggerimentiNoti.length > 0 && !cercaOnlineForzato && (
            <div>
              <div className="px-3 py-1.5 bg-slate-950/90 border-b border-slate-800 text-[11px] font-semibold text-slate-200 flex items-center justify-between gap-2">
                <span>Luoghi già in Archivio ({suggerimentiNoti.length})</span>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setCercaOnlineForzato(true);
                  }}
                  className="text-[11px] text-amber-300 hover:text-amber-200 underline cursor-pointer shrink-0"
                >
                  Cerca su Google Maps (CREA)
                </button>
              </div>
              <div className="divide-y divide-slate-800/80">
                {suggerimentiNoti.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectKnown(item);
                    }}
                    className="w-full text-left px-3 py-2.5 hover:bg-slate-800/90 transition-colors cursor-pointer flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {item.titolo}
                      </div>
                      {item.titolo !== item.indirizzo && (
                        <div className="text-[11px] text-slate-400 truncate">
                          {item.indirizzo}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5 tabular-nums flex-wrap">
                        <span className="text-sky-300 font-medium">{item.categoria}</span>
                        {typeof item.lat === 'number' && typeof item.lng === 'number' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-400 font-mono">
                              GPS {item.lat.toFixed(4)}, {item.lng.toFixed(4)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    <Compass className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {(suggerimentiNoti.length === 0 || cercaOnlineForzato) && (
            <div>
              <div className="px-3 py-1.5 bg-slate-950/90 border-b border-slate-800 text-[11px] font-semibold text-amber-300 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5" />
                  <span>
                    {onlyGoogleMaps
                      ? 'Suggerimenti Indirizzo (Google Maps)'
                      : 'Google Maps (CREA nuovo indirizzo)'}
                  </span>
                </span>
                {cercaOnlineForzato && suggerimentiNoti.length > 0 && (
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setCercaOnlineForzato(false);
                    }}
                    className="text-[11px] text-slate-300 hover:text-white underline cursor-pointer shrink-0"
                  >
                    Torna all&apos;Archivio ({suggerimentiNoti.length})
                  </button>
                )}
              </div>

              {(inRicercaOnline || inDettaglioLuogo) && (
                <div className="px-3 py-2.5 text-xs text-slate-300 flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400" />
                  <span>
                    {inDettaglioLuogo
                      ? 'Recupero dettagli indirizzo e coordinate da Google Maps...'
                      : 'Ricerca indirizzo con civico su Google Maps in corso...'}
                  </span>
                </div>
              )}

              {missingApiKey && !inRicercaOnline && (
                <div className="px-3 py-2 text-[11px] text-amber-300 bg-amber-950/30 border-b border-slate-800 flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                  <span>
                    {onlyGoogleMaps
                      ? 'Chiave Google Maps non ancora configurata: puoi comunque compilare manualmente i campi qui sotto.'
                      : 'Chiave Google Maps non ancora configurata: puoi comunque salvare l\'indirizzo esatto con "Salva così" qui sotto.'}
                  </span>
                </div>
              )}

              {erroreRicercaOnline && !inRicercaOnline && (
                <div className="px-3 py-2 text-[11px] text-amber-300 bg-amber-950/30 border-b border-slate-800 flex items-center gap-2">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                  <span>{erroreRicercaOnline}</span>
                </div>
              )}

              <div className="divide-y divide-slate-800/80">
                {risultatiOnline.map((place, idx) => (
                  <button
                    key={`${place.placeId || idx}`}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      void handleSelectOnlineCrea(place);
                    }}
                    className="w-full text-left px-3 py-2.5 hover:bg-amber-950/30 transition-colors cursor-pointer flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white">
                        {!onlyGoogleMaps && (
                          <span className="inline-block mr-1.5 px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-black text-[10px] tracking-wide">
                            CREA
                          </span>
                        )}
                        <span>{place.formattedAddress}</span>
                      </div>
                      {place.displayName &&
                        normalizeSearchText(place.displayName) !== normalizeSearchText(place.formattedAddress) && (
                          <div className="text-[11px] text-slate-300 mt-0.5 truncate">
                            {place.displayName}
                            {place.typeLabel ? ` · ${place.typeLabel}` : ''}
                          </div>
                        )}
                      <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5 tabular-nums">
                        <span className="text-emerald-300 font-medium">Google Maps</span>
                        {typeof place.lat === 'number' && typeof place.lng === 'number' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-emerald-400">
                              {place.lat.toFixed(4)}, {place.lng.toFixed(4)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    {onlyGoogleMaps ? (
                      <MapPin className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    ) : (
                      <PlusCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    )}
                  </button>
                ))}

                {onlyGoogleMaps &&
                  !inRicercaOnline &&
                  !inDettaglioLuogo &&
                  !missingApiKey &&
                  !erroreRicercaOnline &&
                  risultatiOnline.length === 0 && (
                    <div className="px-3 py-2.5 text-[11px] text-slate-400">
                      Nessun suggerimento Google Maps trovato. Puoi continuare a scrivere manualmente.
                    </div>
                  )}

                {/* Opzione diretta CREA <testo digitato> sempre disponibile quando archiviabili */}
                {!onlyGoogleMaps && (
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      void handleSelectOnlineCrea(undefined);
                    }}
                    className="w-full text-left px-3 py-2.5 bg-slate-950/60 hover:bg-amber-950/40 transition-colors cursor-pointer flex items-center justify-between gap-2"
                  >
                    <div className="text-xs text-amber-200 font-semibold truncate">
                      <span className="inline-block mr-1.5 px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-black text-[10px]">
                        CREA
                      </span>
                      <span>{query}</span>
                    </div>
                    <span className="text-[11px] text-amber-400 font-semibold whitespace-nowrap shrink-0">
                      Salva così
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
