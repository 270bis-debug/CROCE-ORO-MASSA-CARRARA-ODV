export interface DropboxConfig {
  enabled: boolean;
  folderNote: string;
  folderRicevute: string;
  dividiPerAnno: boolean;
}

export interface DropboxStatus {
  configured: boolean;
  connected: boolean;
  accountEmail: string | null;
  accountName: string | null;
  config: DropboxConfig;
}

export const DEFAULT_DROPBOX_STATUS: DropboxStatus = {
  configured: false,
  connected: false,
  accountEmail: null,
  accountName: null,
  config: {
    enabled: true,
    folderNote: '/CroceOro_Contabilita/Note_Di_Debito',
    folderRicevute: '/CroceOro_Contabilita/Ricevute',
    dividiPerAnno: true,
  },
};

export function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export async function getDropboxStatus(): Promise<DropboxStatus> {
  const resp = await fetch('/api/auth/status', {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });
  if (!resp.ok) {
    throw new Error('Impossibile verificare lo stato di Dropbox.');
  }
  return (await resp.json()) as DropboxStatus;
}

export async function fetchDropboxAuthUrl(): Promise<string> {
  const resp = await fetch('/api/auth/url', {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });
  const data = (await resp.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!resp.ok || !data.url) {
    throw new Error(data.error || 'Impossibile avviare il collegamento a Dropbox.');
  }
  return data.url;
}

export async function disconnectDropbox(): Promise<void> {
  const resp = await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
  });
  if (!resp.ok) {
    throw new Error('Impossibile disconnettere Dropbox.');
  }
}

export async function saveDropboxConfig(config: DropboxConfig): Promise<DropboxConfig> {
  const resp = await fetch('/api/dropbox/config', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });
  const data = (await resp.json().catch(() => ({}))) as { config?: DropboxConfig; error?: string };
  if (!resp.ok || !data.config) {
    throw new Error(data.error || 'Impossibile salvare le impostazioni Dropbox.');
  }
  return data.config;
}

export async function uploadPdfToDropbox(params: {
  tipo: 'nota' | 'ricevuta';
  filename: string;
  pdfBytes: Uint8Array;
  anno?: string;
  overwrite?: boolean;
}): Promise<{ success: boolean; pathDisplay?: string; name?: string; error?: string }> {
  const resp = await fetch('/api/dropbox/upload', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tipo: params.tipo,
      filename: params.filename,
      pdfBase64: bytesToBase64(params.pdfBytes),
      anno: params.anno,
      overwrite: Boolean(params.overwrite),
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    success?: boolean;
    pathDisplay?: string;
    name?: string;
    error?: string;
  };
  if (!resp.ok || !data.success) {
    return {
      success: false,
      error: data.error || 'Caricamento su Dropbox non riuscito.',
    };
  }
  return {
    success: true,
    pathDisplay: data.pathDisplay,
    name: data.name,
  };
}
