// Vercel Serverless Function: /api/maps/[action] (config, search-places, place-details, geocode, reverse-geocode)
// Powered exclusively by Google Maps Platform (Places API New + Geocoding API)
import type { IncomingMessage, ServerResponse } from 'http';

const GMP_SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

async function readJsonBody(req: IncomingMessage & { body?: any }): Promise<any> {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf-8'));
  } catch {
    return {};
  }
}

function extractItalianAddressParts(components: any[] = []) {
  const getComp = (types: string[], useShort = false): string => {
    for (const c of components) {
      const cTypes: string[] = Array.isArray(c?.types) ? c.types : [];
      if (types.some((t) => cTypes.includes(t))) {
        return String(
          useShort
            ? (c?.shortText || c?.short_name || c?.longText || c?.long_name || '')
            : (c?.longText || c?.long_name || c?.shortText || c?.short_name || '')
        ).trim();
      }
    }
    return '';
  };
  const route = getComp(['route', 'street_address']);
  const streetNumber = getComp(['street_number']);
  const via = [route, streetNumber].filter(Boolean).join(', ');
  const comune = getComp(['locality', 'administrative_area_level_3', 'postal_town']);
  const cap = getComp(['postal_code']);
  const provincia = getComp(['administrative_area_level_2'], true).toUpperCase().slice(0, 2);
  return {
    route,
    civico: streetNumber,
    via: via || route,
    comune,
    cap,
    provincia,
  };
}

export default async function handler(
  req: IncomingMessage & { method?: string; url?: string; query?: Record<string, any>; body?: any },
  res: ServerResponse & { status?: (code: number) => any; json?: (data: any) => any }
) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-CroceOro-Vol-Id, X-CroceOro-Pin-Hash');

  const send = (code: number, data: any) => {
    if (typeof res.status === 'function' && typeof res.json === 'function') {
      return res.status(code).json(data);
    }
    res.statusCode = code;
    return res.end(JSON.stringify(data));
  };

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  const rawAction = String(req.query?.action || req.url?.split('?')[0]?.split('/').pop() || '').toLowerCase();
  const apiKey = (process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();

  if (rawAction === 'config') {
    return send(200, { success: true, hasGoogleMapsKey: Boolean(apiKey), apiKey });
  }

  const body = await readJsonBody(req);

  if (rawAction === 'search-places') {
    const query = String(body?.query || '').trim();
    const sessionToken = typeof body?.sessionToken === 'string' ? body.sessionToken.trim() : '';
    if (query.length < 2) {
      return send(200, { success: true, results: [], quotaExceeded: false, missingApiKey: false });
    }
    if (!apiKey) {
      return send(200, { success: true, results: [], quotaExceeded: false, missingApiKey: true });
    }

    let quotaExceeded = false;
    const results: any[] = [];

    // 1. Places API (New) Autocomplete — restituisce indirizzi italiani con numero civico esatto
    try {
      const acBody: Record<string, any> = {
        input: query,
        languageCode: 'it',
        regionCode: 'it',
        includedRegionCodes: ['it'],
        locationBias: {
          circle: { center: { latitude: 44.0365, longitude: 10.1415 }, radius: 45000.0 },
        },
      };
      if (sessionToken) {
        acBody.sessionToken = sessionToken;
      }

      const acRes = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask':
            'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat.mainText.text,suggestions.placePrediction.structuredFormat.secondaryText.text,suggestions.placePrediction.types',
          'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
        },
        body: JSON.stringify(acBody),
      });
      const acData: any = await acRes.json().catch(() => ({}));
      if (acRes.status === 429 || acData?.error?.status === 'RESOURCE_EXHAUSTED') {
        quotaExceeded = true;
      } else if (acRes.ok && Array.isArray(acData?.suggestions)) {
        for (const s of acData.suggestions) {
          const pred = s?.placePrediction;
          if (!pred) continue;
          const fullText = String(pred?.text?.text || '').trim();
          const mainText = String(pred?.structuredFormat?.mainText?.text || '').trim();
          const secondaryText = String(pred?.structuredFormat?.secondaryText?.text || '').trim();
          const formattedAddress = fullText || [mainText, secondaryText].filter(Boolean).join(', ');
          if (!formattedAddress) continue;
          const types: string[] = Array.isArray(pred?.types) ? pred.types : [];
          const isStreetAddress = types.includes('street_address') || types.includes('premise') || types.includes('subpremise');
          results.push({
            placeId: pred?.placeId,
            displayName: mainText || formattedAddress,
            formattedAddress,
            typeLabel: isStreetAddress ? 'Indirizzo con civico' : (secondaryText || undefined),
            needsDetails: Boolean(pred?.placeId),
            source: 'google_maps',
          });
        }
      }
    } catch {}

    // 2. Fallback Google Places Text Search (New) se Autocomplete non trova risultati
    if (results.length === 0 && !quotaExceeded) {
      try {
        const gRes = await fetch('https://places.googleapis.com/v1/places:searchText', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask':
              'places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.primaryTypeDisplayName',
            'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
          },
          body: JSON.stringify({
            textQuery: query,
            languageCode: 'it',
            regionCode: 'it',
            pageSize: 8,
            locationBias: {
              circle: { center: { latitude: 44.0365, longitude: 10.1415 }, radius: 45000.0 },
            },
          }),
        });
        const gData: any = await gRes.json().catch(() => ({}));
        if (gRes.status === 429 || gData?.error?.status === 'RESOURCE_EXHAUSTED') {
          quotaExceeded = true;
        } else if (gRes.ok && Array.isArray(gData?.places)) {
          for (const p of gData.places) {
            const formattedAddress = String(p?.formattedAddress || p?.displayName?.text || '').trim();
            if (!formattedAddress) continue;
            results.push({
              placeId: p?.id,
              displayName: String(p?.displayName?.text || '').trim(),
              formattedAddress,
              lat: typeof p?.location?.latitude === 'number' ? p.location.latitude : undefined,
              lng: typeof p?.location?.longitude === 'number' ? p.location.longitude : undefined,
              googleMapsUri: p?.googleMapsUri,
              typeLabel: p?.primaryTypeDisplayName?.text,
              needsDetails: false,
              source: 'google_maps',
            });
          }
        }
      } catch {}
    }

    return send(200, { success: true, results, quotaExceeded, missingApiKey: false });
  }

  if (rawAction === 'place-details') {
    const placeId = String(body?.placeId || '').trim();
    const sessionToken = typeof body?.sessionToken === 'string' ? body.sessionToken.trim() : '';
    if (!placeId) return send(200, { success: true, result: null, quotaExceeded: false });
    if (!apiKey) return send(200, { success: true, result: null, quotaExceeded: false, missingApiKey: true });

    try {
      const url = new URL(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`);
      url.searchParams.set('languageCode', 'it');
      url.searchParams.set('regionCode', 'it');
      if (sessionToken) url.searchParams.set('sessionToken', sessionToken);

      const gRes = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask':
            'id,displayName,formattedAddress,location,googleMapsUri,addressComponents,primaryTypeDisplayName',
          'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
        },
      });
      const gData: any = await gRes.json().catch(() => ({}));
      if (gRes.status === 429 || gData?.error?.status === 'RESOURCE_EXHAUSTED') {
        return send(200, { success: true, result: null, quotaExceeded: true });
      }
      if (gRes.ok && gData && (gData.formattedAddress || gData.location)) {
        return send(200, {
          success: true,
          quotaExceeded: false,
          result: {
            placeId: gData.id || placeId,
            displayName: String(gData?.displayName?.text || '').trim(),
            formattedAddress: String(gData?.formattedAddress || gData?.displayName?.text || '').trim(),
            lat: typeof gData?.location?.latitude === 'number' ? gData.location.latitude : undefined,
            lng: typeof gData?.location?.longitude === 'number' ? gData.location.longitude : undefined,
            googleMapsUri: gData?.googleMapsUri,
            typeLabel: gData?.primaryTypeDisplayName?.text,
            addressParts: extractItalianAddressParts(gData.addressComponents),
            source: 'google_maps',
          },
        });
      }
    } catch {}
    return send(200, { success: true, result: null, quotaExceeded: false });
  }

  if (rawAction === 'geocode') {
    const address = String(body?.address || '').trim();
    if (!address) return send(200, { success: true, result: null, quotaExceeded: false });
    if (!apiKey) return send(200, { success: true, result: null, quotaExceeded: false, missingApiKey: true });

    let quotaExceeded = false;
    let result: any = null;
    try {
      const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      url.searchParams.set('address', address);
      url.searchParams.set('language', 'it');
      url.searchParams.set('region', 'it');
      url.searchParams.set('components', 'country:IT');
      url.searchParams.set('key', apiKey);

      const gRes = await fetch(url.toString(), {
        method: 'GET',
        headers: { 'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID },
      });
      const gData: any = await gRes.json().catch(() => ({}));
      if (gRes.status === 429 || gData?.status === 'OVER_QUERY_LIMIT' || gData?.status === 'OVER_DAILY_LIMIT') {
        quotaExceeded = true;
      } else if (gRes.ok && Array.isArray(gData?.results) && gData.results[0]) {
        const first = gData.results[0];
        const loc = first?.geometry?.location;
        if (typeof loc?.lat === 'number' && typeof loc?.lng === 'number') {
          result = {
            formattedAddress: first.formatted_address || address,
            lat: loc.lat,
            lng: loc.lng,
            placeId: first.place_id,
            addressParts: extractItalianAddressParts(first.address_components),
            source: 'google_maps',
          };
        }
      }
    } catch {}
    return send(200, { success: true, result, quotaExceeded, missingApiKey: false });
  }

  if (rawAction === 'reverse-geocode') {
    const lat = Number(body?.lat);
    const lng = Number(body?.lng);
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      return send(400, { success: false, result: null, quotaExceeded: false });
    }
    if (!apiKey) return send(200, { success: true, result: null, quotaExceeded: false, missingApiKey: true });

    let quotaExceeded = false;
    let result: any = null;
    try {
      const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      url.searchParams.set('latlng', `${lat},${lng}`);
      url.searchParams.set('language', 'it');
      url.searchParams.set('region', 'it');
      url.searchParams.set('key', apiKey);

      const gRes = await fetch(url.toString(), {
        method: 'GET',
        headers: { 'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID },
      });
      const gData: any = await gRes.json().catch(() => ({}));
      if (gRes.status === 429 || gData?.status === 'OVER_QUERY_LIMIT' || gData?.status === 'OVER_DAILY_LIMIT') {
        quotaExceeded = true;
      } else if (gRes.ok && Array.isArray(gData?.results) && gData.results[0]) {
        const first = gData.results[0];
        result = {
          formattedAddress: first.formatted_address || `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
          lat,
          lng,
          placeId: first.place_id,
          addressParts: extractItalianAddressParts(first.address_components),
          source: 'google_maps',
        };
      }
    } catch {}
    return send(200, { success: true, result, quotaExceeded, missingApiKey: false });
  }

  return send(404, { success: false, error: 'Maps action not found' });
}
